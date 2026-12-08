#!/usr/bin/env node
// Landmark groups (?lm=<g>, default the A group): screenshots in the real game (İstanbul map, terrain + city), free camera around each
// model at a few distances (LOD0 / LOD1 / LOD2 views), plus the LOD and triangle state the runtime reports.
// usage: PERF_BASE=http://localhost:5202/ node tools/geo/landmarks_ist_shots_a.mjs --ids beylerbeyi_sarayi:270,kucuksu_kasri
//          [--group a] [--out .cache/lm_shots] [--dists 350,1200,4000] [--off] (also the same shots without ?lm=<g>;
//          for --group ty, a default group on İstanbul, the "off" shots use ?lm=old, the old mosque models)
//          --el <rise/dist> overrides the per-distance camera elevation (e.g. 0.06 for a low view under the semi-domes)
//          --group <g>: ids from assets/ist/landmarks/index_<g>.json, game opened with ?lm=<g> (default a)
import { launch, openGame, setPose, settle, arg, flag, POSES } from '../perf/lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

// --ids a:270,b,c:130:o (optional per-id azimuth in degrees: 0 = camera north of the model, 90 = east; :o = aim at the site origin)
const spec = arg('--ids', '').split(',').filter(Boolean).map((s) => s.split(':'));
const ids = spec.map((s) => s[0]);
const azOf = Object.fromEntries(spec.filter((s) => s[1] != null && s[1] !== '').map((s) => [s[0], Number(s[1])]));
const out = path.resolve(arg('--out', '.cache/lm_shots'));
const dists = arg('--dists', '350,1200,4000').split(',').map(Number);
const group = arg('--group', 'a');
fs.mkdirSync(out, { recursive: true });
const idx = JSON.parse(fs.readFileSync(`assets/ist/landmarks/index_${group}.json`, 'utf8'));
const defs = Object.fromEntries(idx.landmarks.map((d) => [d.id, d]));
const { browser, page, log } = await launch({ width: 1600, height: 900, gl: 'light' });
const res = {};
// the "off" pass: without the group; a default group (ty) is on without a flag, so its fallback is ?lm=old
const offLm = group === 'ty' ? 'old' : '';
for (const lm of flag('--off') ? [group, offLm] : [group]) {
  await openGame(page, { aircraft: 'a320neo', spawn: 'IST-AIR-HALIC', quality: 'high', extra: `&map=ist&telemetry=0${lm ? `&lm=${lm}` : ''}` });
  await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
  for (const id of ids) {
    const d = defs[id];
    if (!d) { console.log('no', id, `in index_${group}.json`); continue; }
    const b = d.bounds;
    // id:az:o aims at the site origin (e.g. Galataport: the Paket Postanesi) instead of the bounds centre
    const atOrigin = spec.some((q) => q[0] === id && q[2] === 'o');
    const c = atOrigin ? [0, 0] : [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2];
    // model local -> world (group rotation.y = -heading)
    const h = d.heading, cs = Math.cos(-h), sn = Math.sin(-h);
    const wx = d.origin.x + c[0] * cs + c[1] * sn, wz = d.origin.z - c[0] * sn + c[1] * cs;
    const gy = await page.evaluate(([x, z]) => window.__game.world.getGroundHeight ? window.__game.world.getGroundHeight(x, z) || 0 : 0, [wx, wz]);
    const hgt = b.max[1] - b.min[1];
    const az = Number(azOf[id] ?? arg('--az', 210)) * Math.PI / 180;
    for (const dist of dists) {
      const el = Number(arg('--el', dist < 600 ? 0.32 : dist < 2000 ? 0.25 : 0.18));   // --el: camera rise / distance (low angle e.g. 0.06)
      const pos = [wx + Math.sin(az) * dist, gy + hgt * 0.4 + dist * el, wz - Math.cos(az) * dist];
      const name = `${id}${atOrigin ? '_o' : ''}_${dist}${lm === group ? '' : '_off'}`;
      POSES[name] = { map: 'ist', ac: { x: wx + 20000, z: wz + 20000, alt: 3000, hdg: 0 }, free: { pos, look: [wx, gy + hgt * 0.3, wz], fov: dist < 600 ? 50 : dist < 2000 ? 30 : 24 } };
      await setPose(page, name);
      await settle(page, { minMs: 3500, maxMs: 40000, quietMs: 2000 });
      const p = path.join(out, `${name}.png`);
      await page.screenshot({ path: p });
      res[name] = p;
      console.log(p);
    }
  }
}
fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify({ res, errors: log.errors.slice(0, 30) }, null, 1));
if (log.errors.length) console.log('page errors:', log.errors.slice(0, 10));
await browser.close();

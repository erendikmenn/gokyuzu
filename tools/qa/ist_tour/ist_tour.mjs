#!/usr/bin/env node
// İstanbul city tour: named camera poses over the whole map (poses.json, lon / lat), one browser, one screenshot each.
//
//   PERF_BASE=http://localhost:5192/ node tools/qa/ist_tour/ist_tour.mjs [--poses a,b | --group bogaz] [--out .cache/tur/x]
//        [--night] [--map ist|tr] [--extra '&lm=a'] [--quality high] [--size 1600x900] [--list]
//
// A pose: { id, group, cam: [lon, lat, m above the ground / sea], look: [lon, lat, m MSL], fov }. On &map=tr the same
// lon / lat are projected into that map's frame, so a pair of runs compares the two maps. The aircraft waits 25 km away.
import { launch, openGame, setPose, settle, sleep, arg, flag, POSES } from '../../perf/lib.mjs';
import { createUtm } from '../../../src/maps/utm.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const map = arg('--map', 'ist'), night = flag('--night');
const region = JSON.parse(fs.readFileSync(path.join(HERE, `../../../data/${map}/region.json`), 'utf8'));
const utm = createUtm(region.crs), [E0, N0] = region.originUTM || utm.fwd(region.origin.lon, region.origin.lat);
const local = (lon, lat) => { const [e, n] = utm.fwd(lon, lat); return [e - E0, N0 - n]; };
const all = JSON.parse(fs.readFileSync(arg('--file', path.join(HERE, 'poses.json')), 'utf8')).poses;
const ids = arg('--poses', '').split(',').filter(Boolean), groups = arg('--group', '').split(',').filter(Boolean);
const list = all.filter((p) => (ids.length ? ids.includes(p.id) : groups.length ? groups.includes(p.group) : true));
if (flag('--list')) { for (const p of list) console.log(p.group, p.id, p.label || ''); process.exit(0); }
const out = path.resolve(arg('--out', '.cache/tur/son'));
const [width, height] = arg('--size', '1600x900').split('x').map(Number);
fs.mkdirSync(out, { recursive: true });

const { browser, page, log } = await launch({ width, height, gl: 'light' });
try {
  const spawn = map === 'tr' ? arg('--spawn', 'TR-LTBA-05') : arg('--spawn', 'IST-AIR-HALIC');
  await openGame(page, { aircraft: 'a320neo', spawn, quality: arg('--quality', 'high'),
    extra: `&map=${map}&telemetry=0&look=cinema&ground=1${night ? '&night=1' : ''}${arg('--extra', '')}` });
  await page.addStyleTag({ content: '#hud, #ui, .hud { display: none !important; }' });
  for (const p of list) {
    const [cx, cz] = local(p.cam[0], p.cam[1]), [lx, lz] = local(p.look[0], p.look[1]);
    POSES[p.id] = { map, ac: { x: cx + 25000, z: cz + 2000, alt: 3000, hdg: 0 }, free: { pos: [cx, p.cam[2], cz], agl: !p.msl, look: [lx, p.look[2] || 0, lz], fov: p.fov || 50 } };
    await setPose(page, p.id);
    if (!p.msl) { await sleep(1500); await setPose(page, p.id); }   // (again once the ground height has streamed in)
    const st = await settle(page, { minMs: 2500, maxMs: 25000, quietMs: 1200 });
    const file = path.join(out, `${p.id}${night ? '_gece' : ''}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    console.log(p.id, st.idle ? '' : 'NOT SETTLED', st.ms);
  }
  if (log.errors.length) console.log('page errors:', [...new Set(log.errors)].slice(0, 8));
} finally { await browser.close(); }

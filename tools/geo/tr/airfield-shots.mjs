#!/usr/bin/env node
// Pictures of the airfields in the real game with a free camera: a whole-field oblique, the terminal or main apron,
// its land side, the short final of one runway end, and the threshold from the ground; front and gate are close pictures
// of one building's two long sides (the largest terminal, or --hall <building id>).
//   node tools/geo/tr/airfield-shots.mjs --base http://localhost:5196/ --only ltac,ltai [--night] [--views air,apron,final,ground]
//     [--out renders/airports/tr] [--map tr] [--device phone] [--suffix _once] [--serve: its own server of this folder]
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { launch, openGame, setPose, settle, arg, flag, POSES } from '../../perf/lib.mjs';

/** A port nobody has: other sessions run servers of their own copies here. */
function freePort() {
  return new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
}
const map = arg('--map', 'tr'), port = flag('--serve') && await freePort();
const base = port ? `http://localhost:${port}/` : arg('--base', 'http://localhost:5196/');
const server = port && spawn('node', ['tools/serve.mjs', String(port), '--loopback'], { stdio: 'ignore' });
if (server) { process.on('exit', () => server.kill()); await new Promise(r => setTimeout(r, 1200)); }
const out = arg('--out', 'renders/airports/tr'), night = flag('--night'), suffix = arg('--suffix', '');
const views = arg('--views', 'air,apron,final,ground').split(',');
const runways = JSON.parse(readFileSync(`data/${map}/runways.json`)).airports;
const only = arg('--only', runways.map(a => a.icao).join(',')).toUpperCase().split(',');
mkdirSync(out, { recursive: true });
const metaOf = icao => [`assets/${map}/airports/`, 'assets/ist/airports/'].map(d => d+icao.toLowerCase()+'.json').find(existsSync);

/** The four cameras of a field, in map metres. */
function cameras(a) {
  const file = metaOf(a.icao), meta = file ? JSON.parse(readFileSync(file)) : { buildings: [], stands: [] };
  const [ox, oz] = meta.origin || [a.center.x, a.center.z];
  const main = [...a.runways].sort((p, q) => q.length-p.length)[0];
  const end = { elevation: main.elevation ?? a.elevation, ...main.ends[0] }, h = end.headingTrue*Math.PI/180, dx = Math.sin(h), dz = -Math.cos(h);
  const area = b => b.obb ? b.obb[2]*b.obb[3] : 0;
  const hall = meta.buildings.find(b => b.id === arg('--hall', '')) || meta.buildings.filter(b => b.kind === 'terminal' || b.kind === 'pier').sort((p, q) => area(q)-area(p))[0]
    || meta.buildings.filter(b => /hangar|has/.test(b.kind)).sort((p, q) => area(q)-area(p))[0] || meta.buildings[0];
  const at = hall ? [hall.obb[0]+ox, hall.obb[1]+oz] : [a.center.x, a.center.z];
  // side of the runway where the buildings are; look at them from the runway
  const [mx, mz] = [main.center.x, main.center.z];
  const side = Math.sign((at[0]-mx)*-dz + (at[1]-mz)*dx) || 1;
  const nx = -dz*side, nz = dx*side, y = a.elevation;
  const back = Math.max(260, Math.min(520, (hall?.obb?.[2] || 100)*1.5));
  const L = main.length, turn = hall?.obb ? (hall.obb[4]-90)*Math.PI/180 : h, wide = hall?.obb?.[2] || 80, near = Math.min(330, wide*.62+50);
  let ax = -Math.sin(turn), az = Math.cos(turn);                                   // across the building, away from the runway
  if (ax*nx+az*nz < 0) { ax = -ax; az = -az; }
  const by = (s, t) => ({ pos: [at[0]+ax*near*s+Math.cos(turn)*near*t, y+near*.2+6, at[1]+az*near*s+Math.sin(turn)*near*t], look: [at[0], y+7, at[1]], fov: 48 });
  return {
    air: { pos: [mx-dx*L*.55-nx*L*.35, y+L*.34, mz-dz*L*.55-nz*L*.35], look: [mx+nx*L*.12, y, mz+nz*L*.12], fov: 50 },
    apron: { pos: [at[0]-nx*back-dx*back*.55, y+back*.28, at[1]-nz*back-dz*back*.55], look: [at[0], y+8, at[1]], fov: 45 },
    land: { pos: [at[0]+nx*back*.8+dx*back*.45, y+back*.24, at[1]+nz*back*.8+dz*back*.45], look: [at[0], y+8, at[1]], fov: 45 },
    front: by(1, .5), gate: by(-1, -.5),
    final: { pos: [end.x-dx*620, end.elevation+36, end.z-dz*620], look: [end.x+dx*500, end.elevation, end.z+dz*500], fov: 45 },
    ground: { pos: [end.x-dx*4+nx*3, end.elevation+4.5, end.z-dz*4+nz*3], look: [end.x+dx*400, end.elevation+1, end.z+dz*400], fov: 55 },
  };
}

const { browser, page, log } = await launch({ width: 1600, height: 900, gl: 'light' });
const missing = new Set();
page.on('response', r => { if (r.status() === 404) missing.add(new URL(r.url()).pathname); });
try {
  await openGame(page, { base, aircraft: 'a320neo', spawn: arg('--spawn', 'TR-AIR-ANK'), quality: arg('--quality', 'high'),
    extra: `&map=${map}&telemetry=0&sim=main${night ? '&night=1' : ''}${arg('--device', '') ? '&device='+arg('--device', '') : ''}` });
  await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
  for (const icao of only) {
    const a = runways.find(f => f.icao === icao);
    if (!a) { console.log('yok', icao); continue; }
    for (const [view, free] of Object.entries(cameras(a))) {
      if (!views.includes(view)) continue;
      const name = icao+'_'+view;
      POSES[name] = { map, ac: { x: a.center.x, z: a.center.z, alt: a.elevation+5000, hdg: 0 }, free };
      await setPose(page, name);
      await page.waitForFunction(id => window.__game.world.layers.find(l => l.airports)?.airports.some(p => p.meta.icao === id && p.buildings),
        icao, { timeout: 45000 }).catch(() => console.log(icao, 'binalar gelmedi'));
      await settle(page, { minMs: 1500, maxMs: 25000, quietMs: 1200 });
      // the field lies on the finest ground: its last pass over the heights moved nothing
      await page.waitForFunction(id => { const p = window.__game.world.layers.find(l => l.airports)?.airports.find(p => p.meta.icao === id); return !p?.draper || p.drapeSig !== undefined && !p.drapeMoved && !p.draper.busy; },
        icao, { timeout: 20000, polling: 250 }).catch(() => console.log(icao, view, 'zemine oturma bitmedi'));
      const file = `${out}/${icao.toLowerCase()}_${view}${night ? '_gece' : ''}${suffix}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    }
  }
  if (log.errors.length) console.log('sayfa hataları:', log.errors.slice(0, 8));
  if (missing.size) console.log('bulunamayan dosyalar:', [...missing].join(' '));
} finally { await browser.close(); if (server) server.kill(); }

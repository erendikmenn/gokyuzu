#!/usr/bin/env node
// Across the whole country in one page: the camera goes from place to place without a stop, far faster than any aircraft
// (default 2 km/s, 1,500 m above the ground), so the tiles must come, go and be freed. Every 5 s: the level of the ground
// under the camera and 6 km ahead (5: 8 m a texel, the finest outside the first cities; phones stop at 4), tiles and memory held, failed requests, how far a tile lagged behind.
//   PERF_BASE=http://localhost:5195/ node tools/qa/tr_cross.mjs [--device phone] [--speed 2000] [--route edirne-igdir | trabzon-ercan | x:z,x:z,…] [--night]
import { launch, openGame, setPose, settle, sleep, POSES, arg } from '../perf/lib.mjs';
const phone = arg('--device', '') === 'phone', speed = Number(arg('--speed', 2000)), night = process.argv.includes('--night');
const ROUTES = { 'edirne-igdir': [[-203000, -71000], [350000, 90000], [776000, 120000], [1000000, 60000], [1279000, -21000]], 'trabzon-ercan': [[911000, -74000], [640000, 170000], [560000, 420000], [426000, 634000]] };
const named = arg('--route', 'edirne-igdir'), route = ROUTES[named] || named.split(',').map((p) => p.split(':').map(Number)), bad = [];   // (or x:z,x:z,…)
const { browser, page } = await launch({ width: phone ? 844 : 1280, height: phone ? 390 : 720, dpr: phone ? 3 : 1, hasTouch: phone, isMobile: phone, gl: 'off', clock: 'real' });
try {
  page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + new URL(r.url()).pathname); });
  page.on('pageerror', (e) => bad.push(e.message));
  await openGame(page, { spawn: 'TR-LTAC-03R', quality: phone ? 'auto' : 'high', base: process.env.PERF_BASE || 'http://localhost:5195/', extra: '&map=tr&look=cinema&ground=1&telemetry=0' + (night ? '&night=1' : '') + (phone ? '&device=phone&touch=1' : '') });
  const [x, z] = route[0], cdp = await page.context().newCDPSession(page);
  POSES.cross = { map: 'tr', ac: { x, z, alt: 6000, hdg: 90 }, free: { pos: [x, 1500, z], hdg: 90, pitch: -12, fov: 60, agl: true } };
  await setPose(page, 'cross'); await settle(page, { minMs: 4000, maxMs: 30000 });
  await page.evaluate(([route, speed]) => {
    const g = window.__game, c = g.camera, legs = route.slice(1).map((b, i) => ({ a: route[i], b, l: Math.hypot(b[0] - route[i][0], b[1] - route[i][1]) })), all = legs.reduce((s, l) => s + l.l, 0);
    let y = c.position.y, last = performance.now(); const C = window.__cross = { s: 0, all, done: false, frames: 0, worst: 0 };
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); C.worst = Math.max(C.worst, now - last); last = now; C.frames++;
      C.s = Math.min(all, C.s + speed * dt); let s = C.s, l = legs[0]; for (l of legs) { if (s <= l.l) break; s -= l.l; } s = Math.min(s, l.l);
      const x = l.a[0] + (l.b[0] - l.a[0]) * s / l.l, z = l.a[1] + (l.b[1] - l.a[1]) * s / l.l;
      y += (Math.max(0, g.world.getGroundHeight(x, z) || 0) + 1500 - y) * Math.min(1, dt * 2);
      c.position.set(x, y, z); c.lookAt(x + (l.b[0] - l.a[0]) / l.l * 1000, y - 210, z + (l.b[1] - l.a[1]) / l.l * 1000); c.updateMatrixWorld(true);
      if (C.s < all) requestAnimationFrame(tick); else C.done = true;
    };
    requestAnimationFrame(tick);
  }, [route, speed]);
  let done = false; const heap = [], held = [], low = [], seen = {};
  while (!done) {
    await sleep(5000);
    const r = await page.evaluate(() => { const g = window.__game, t = g.world.terrain, c = g.camera, C = window.__cross, i = g.renderer.info.memory, f = c.getWorldDirection(new c.position.constructor()), at = (d) => t.levelAt(c.position.x + f.x * d, c.position.z + f.z * d);
      const o = { km: Math.round(C.s / 1000), done: C.done, under: at(0), ahead: at(6000), ground: Math.round(g.world.getGroundHeight(c.position.x, c.position.z)), agl: Math.round(c.position.y - g.world.getGroundHeight(c.position.x, c.position.z)), loaded: t.stats.loaded, inflight: t.stats.inflight, textures: i.textures, geometries: i.geometries, fps: Math.round(C.frames / 5), worst: Math.round(C.worst), night: window.__gkNightGround?.rings?.busy }; C.frames = 0; C.worst = 0; return o; });
    if (r.done || heap.length % 6 === 0) await cdp.send('HeapProfiler.collectGarbage');
    r.heap = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6);
    done = r.done; heap.push(r.heap); held.push(r.loaded); seen[r.under] = (seen[r.under] || 0) + 1; if (r.under < (phone ? 4 : 5) && r.ground > 0) low.push(r.km);
    if (heap.length % 6 === 1 || done) console.log(JSON.stringify(r));
  }
  await sleep(8000); await cdp.send('HeapProfiler.collectGarbage');
  console.log(`end: heap ${Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6)} MB, tiles held at most ${Math.max(...held)}, samples by level under the camera ${JSON.stringify(seen)}, coarser ground at km ${low.slice(0, 20).join(' ') || 'none'}; faults: ${bad.length ? [...new Set(bad)].slice(0, 8).join(' | ') : 'none'}`);
} finally { await browser.close(); }

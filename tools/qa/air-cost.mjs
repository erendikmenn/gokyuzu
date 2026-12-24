#!/usr/bin/env node
// What the other aircraft of the alert force's missions cost a frame: the same still frame with and without them, in one page, by
// the wall clock (render, then readPixels waits for the card), short bursts in a random order, paired.
//   node tools/qa/air-cost.mjs http://127.0.0.1:5201/ [mission …] [--quality medium] [--size 1600x900] [--rounds 24] [--shots dir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const quality = opt('quality', 'medium'), [W, H] = opt('size', '1600x900').split('x').map(Number), rounds = Number(opt('rounds', 24)), shots = opt('shots', ''), [base, ...only] = args;
const ALL = ['tr-alarm', 'tr-kim', 'tr-refakat', 'tr-gece-alarm'];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const id of only.length ? only : ALL) {
  const page = await newSilentPage(browser, { viewport: { width: W, height: H } });
  await page.goto(new URL(`index.html?map=tr&mission=${id}&telemetry=0&look=cinema&quality=${quality}`, base).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.mission && window.__game.readyAt, null, { timeout: 150000, polling: 250 });
  await page.waitForTimeout(6000);
  for (const [name, d] of [['yanında', 95], ['çok yakın', 35], ['uzakta', 900]]) {
    const r = await page.evaluate(async ([rounds, dist, shot]) => {
      const g = window.__game, R = g.renderer, gl = R.getContext(), px = new Uint8Array(4), sync = () => { R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      const air = g.mission.systems.air, F = air.fleet, cam = g.camera, dir = cam.position.clone().set(0, 0, -1).applyQuaternion(cam.quaternion), rgt = cam.position.clone().set(1, 0, 0).applyQuaternion(cam.quaternion);
      const raf = window.requestAnimationFrame; let next = null; window.requestAnimationFrame = (f) => { next = f; return 0; }; await new Promise((f) => setTimeout(f, 120));
      const was = air.crafts.map((c) => c.pos.clone());
      air.crafts.forEach((c, i) => c.pos.copy(cam.position).addScaledVector(dir, dist).addScaledVector(rgt, (i - (air.crafts.length - 1) / 2) * dist * 0.5 + dist * 0.2));
      F.update(0.016, air.crafts, cam, air.player.pos, innerHeight);
      const root = F.root, frame = () => { R.shadowMap.needsUpdate = true; R.render(g.scene, cam); }, burst = (on) => { root.visible = on; frame(); sync(); const t = performance.now(); for (let i = 0; i < 12; i++) frame(); sync(); return (performance.now() - t) / 12; };
      const diff = [], bare = []; for (let i = 0; i < rounds; i++) { let x, y; if (Math.random() < 0.5) { x = burst(true); y = burst(false); } else { y = burst(false); x = burst(true); } diff.push(x - y); bare.push(y); await new Promise((f) => setTimeout(f, 4)); }
      root.visible = true; R.info.reset(); frame(); const c0 = R.info.render.calls, t0 = R.info.render.triangles, pic = shot ? R.domElement.toDataURL('image/jpeg', 0.88) : null; root.visible = false; R.info.reset(); frame(); const c1 = R.info.render.calls, t1 = R.info.render.triangles; root.visible = true;
      let us = Infinity; for (let k = 0; k < 8; k++) { const t = performance.now(); for (let i = 0; i < 200; i++) F.update(0.016, air.crafts, cam, air.player.pos, innerHeight); us = Math.min(us, (performance.now() - t) * 5); }
      air.crafts.forEach((c, i) => c.pos.copy(was[i])); window.requestAnimationFrame = raf; if (next) raf(next);
      const at = (q, k) => q.sort((x, y) => x - y)[Math.floor(q.length * k)];
      return { d: at(diff, 0.5), lo: at(diff, 0.25), hi: at(diff, 0.75), a: at(bare, 0.5), calls: c0 - c1, tris: t0 - t1, n: air.crafts.length, us, pic };
    }, [rounds, d, !!shots]);
    if (r.pic) writeFileSync(`${shots}/${id}-${name.replace(/[^a-zç-ı0-9]+/gi, '')}.jpg`, Buffer.from(r.pic.split(',')[1], 'base64'));
    console.log(`${id.padEnd(14)} ${name.padEnd(9)} kare ${r.a.toFixed(2)} ms, ${r.n} uçak +${r.d.toFixed(2)} ms (${r.lo.toFixed(2)} … ${r.hi.toFixed(2)}), +${r.calls} çizim, +${(r.tris / 1000).toFixed(1)} bin üçgen, dizme ${r.us.toFixed(0)} µs`);
  }
  await page.context().close();
}
await browser.close();

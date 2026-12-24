#!/usr/bin/env node
// What the pictures of a rescue mission cost a frame: the same still frame with and without them, in one page, by the wall clock
// (render, then readPixels waits for the card), short bursts in a random order, paired.
//   node tools/qa/rescue-cost.mjs http://127.0.0.1:5203/ [mission …] [--quality medium] [--size 1600x900] [--rounds 24] [--split 1] [--phone 1]
// --phone 1: a telephone on its side (844x390 at 2x, touch).
// --shots <dir>: a picture of each place as well; --sun -12: at that height of the sun (night).
// --split 1: one line for each of their meshes, from the first and the last place (what the frame saves without it).
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { newSilentPage } from './silent-page.mjs';
import { MISSIONS } from '../../src/missions/tr/rescue.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const quality = opt('quality', 'medium'), [W, H] = opt('size', '1600x900').split('x').map(Number), rounds = Number(opt('rounds', 24)), split = !!opt('split', ''), phone = !!opt('phone', ''), shots = opt('shots', ''), sun = opt('sun', ''), [base, ...only] = args;
/** Where to look from: [distance m, height m over the place] */
const FROM = [['yanında', 90, 45], ['içinde', 30, 60], ['1,5 km', 1500, 260]];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const m of MISSIONS.filter((x) => !only.length || only.some((q) => x.id.includes(q)))) {
  const page = await newSilentPage(browser, phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: W, height: H } });
  // (a mission brings its own sun: another one goes in where it is read)
  if (sun) await page.route(/\/src\/missions\/tr\/rescue\.js/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${await a.text()}\nfor (const m of MISSIONS) { const b = m.build; m.build = (p) => { const x = b(p); x.sun = { ...x.sun, el: ${Number(sun)} }; return x; }; }` }); });
  await page.goto(new URL(`index.html?map=tr&mission=${m.id}&telemetry=0&look=cinema&quality=${quality}`, base).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.mission && window.__game.readyAt, null, { timeout: 150000, polling: 250 });
  const scene = m.build(m.params), P = scene.rescue.fire || scene.rescue.scene;
  await page.evaluate(([x, z]) => { const g = window.__game; window.__at = [x, g.world.getGroundHeight(x, z), z]; const up = g.cameraRig.update.bind(g.cameraRig); g.cameraRig.update = (...a) => { up(...a); const c = window.__cam; if (c) { g.camera.position.set(...c.p); g.camera.lookAt(...c.l); g.camera.updateMatrixWorld(true); } }; }, [P.x, P.z]);
  for (const [name, d, h] of split ? [FROM[0], FROM[2]] : FROM) {
    await page.evaluate(([d, h]) => { const [x, y, z] = window.__at; window.__cam = { p: [x + d * 0.6, y + h, z + d * 0.8], l: [x, y + 20, z] }; }, [d, h]);
    await page.waitForTimeout(7000);                                        // (tiles)
    if (shots) await page.addStyleTag({ content: 'body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }' });
    if (shots) await page.screenshot({ path: `${shots}/${m.id}-${name.replace(/[^a-zç-ü0-9]+/gi, '')}${sun ? '-gece' : ''}.jpg`, type: 'jpeg', quality: 88 });
    const r = await page.evaluate(async ([rounds, split]) => {
      const g = window.__game, R = g.renderer, gl = R.getContext(), px = new Uint8Array(4), sync = () => { R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      const mine = []; g.scene.traverse((o) => { if (['forest_fire', 'rescue_site', 'rescue_craft', 'rescue-veil', 'mission-markers'].includes(o.name)) mine.push(o); });
      const raf = window.requestAnimationFrame; let next = null; window.requestAnimationFrame = (f) => { next = f; return 0; }; await new Promise((f) => setTimeout(f, 120));
      const was = mine.map((o) => o.visible), show = (on) => mine.forEach((o, i) => { o.visible = on && was[i]; }), burst = (on) => { show(on); R.render(g.scene, g.camera); sync(); const t = performance.now(); for (let i = 0; i < 12; i++) R.render(g.scene, g.camera); sync(); return (performance.now() - t) / 12; };
      const d = [], a = []; for (let i = 0; i < rounds; i++) { let x, y; if (Math.random() < 0.5) { x = burst(true); y = burst(false); } else { y = burst(false); x = burst(true); } d.push(x - y); a.push(y); await new Promise((f) => setTimeout(f, 4)); }
      const parts = []; if (split) {
        show(true); const leaf = new Map(); for (const o of mine) o.traverseVisible((q) => { if (q.isMesh || q.isPoints) { const k = q.name || q.material.name || q.type; (leaf.get(k) || leaf.set(k, []).get(k)).push(q); } });
        const time = () => { R.render(g.scene, g.camera); sync(); const t = performance.now(); for (let i = 0; i < 10; i++) R.render(g.scene, g.camera); sync(); return (performance.now() - t) / 10; };
        for (const [k, L] of leaf) { const v = [], hide = (h) => L.forEach((q) => { q.visible = !h; }); for (let i = 0; i < rounds; i++) { let x, y; if (i & 1) { x = time(); hide(true); y = time(); hide(false); } else { hide(true); y = time(); hide(false); x = time(); } v.push(x - y); } v.sort((x, y) => x - y); parts.push([k, L.length, v[v.length >> 1], v[v.length >> 2]]); await new Promise((f) => setTimeout(f, 4)); }
        parts.sort((x, y) => y[2] - x[2]);
      }
      show(true); const c0 = (R.info.reset(), R.render(g.scene, g.camera), R.info.render.calls), t0 = R.info.render.triangles; show(false); R.info.reset(); R.render(g.scene, g.camera); const c1 = R.info.render.calls, t1 = R.info.render.triangles; show(true);
      window.requestAnimationFrame = raf; if (next) raf(next); const med = (q) => q.sort((x, y) => x - y)[q.length >> 1];
      return { d: med(d), lo: d[Math.floor(d.length * 0.25)], hi: d[Math.floor(d.length * 0.75)], a: med(a), calls: c0 - c1, tris: t0 - t1, parts };
    }, [rounds, split]);
    console.log(`${m.id.padEnd(18)} ${name.padEnd(8)} kare ${r.a.toFixed(2)} ms, görev +${r.d.toFixed(2)} ms (${r.lo.toFixed(2)} … ${r.hi.toFixed(2)}) = %${(100 * r.d / r.a).toFixed(0)}, +${r.calls} çizim, +${Math.round(r.tris / 1000)} bin üçgen`);
    for (const [k, n, v, lo] of r.parts) if (v > 0.004) console.log(`    ${k.padEnd(26)} ×${n}  ${v.toFixed(3)} ms (${lo.toFixed(3)})`);
  }
  await page.context().close();
}
await browser.close();

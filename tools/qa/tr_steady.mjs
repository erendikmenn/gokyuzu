#!/usr/bin/env node
// Does the ground stand still far from the map's origin? The camera slides 1 cm at a time, 3 m above the grass; the picture
// must change by little, less than its own grain. Where 32-bit steps show, the pattern breaks into blocks that flicker.
// Each place twice: as it is, and (control) with the patterns read at their world position again: uSfAnchor at 0.
//   PERF_BASE=http://localhost:5195/ node tools/qa/tr_steady.mjs [places: name:x:z,…] [--out DIR]
import fs from 'node:fs';
import { launch, openGame, setPose, settle, POSES, arg } from '../perf/lib.mjs';
const out = arg('--out', ''), places = (process.argv[2]?.includes(':') ? process.argv[2] : 'ankara:341000:98000,trabzon:884700:44500,igdir:1276300:-20300').split(',').map((p) => { const [name, x, z] = p.split(':'); return [name, +x, +z]; });
const { browser, page } = await launch({ width: 900, height: 500, gl: 'off', clock: 'virtual' });
try {
  await openGame(page, { spawn: 'TR-LTAC-03R', extra: '&map=tr&look=cinema&ground=1', quality: 'high', base: process.env.PERF_BASE || 'http://localhost:5195/' });
  for (const [name, x, z] of places) {
    POSES['tr-steady'] = { map: 'tr', ac: { x: x - 9000, z: z + 9000, alt: 7000, hdg: 0 }, free: { pos: [x, 3, z], hdg: 0, pitch: -35, fov: 40, agl: true } };
    for (const minMs of [5000, 3000]) { await setPose(page, 'tr-steady'); await settle(page, { minMs, maxMs: 40000 }); }   // (twice: the ground under the camera is finer the second time)
    await page.evaluate(() => window.__perf.hold(true));
    for (const control of [false, true]) {
    const { d, rest, grain, png } = await page.evaluate((control) => {
      const g = window.__game, c = g.camera, x0 = c.position.x, anchor = g.world.terrain.shared.uSfAnchor.value;
      if (control) { anchor.set(0, 0); anchor.set = () => anchor; } else delete anchor.set;
      const canvas = document.createElement('canvas'), W = canvas.width = 900, H = canvas.height = 200, k2 = canvas.getContext('2d', { willReadFrequently: true });
      const shot = (x) => {
        c.position.x = x; c.updateMatrixWorld(true); g.world.update(0, c); g.renderer.render(g.scene, c);
        const v = g.renderer.domElement; k2.drawImage(v, 0, v.height * 0.6, v.width, v.height * 0.4, 0, 0, W, H);
        return k2.getImageData(0, 0, W, H).data;
      };
      const change = (p, q) => { let sum = 0; for (let i = 1; i < p.length; i += 4) sum += Math.abs(p[i] - q[i]); return sum / (W * H); };
      shot(x0); let last = shot(x0); const rest = change(last, shot(x0)), d = [];
      for (let k = 1; k < 40; k++) { const p = shot(x0 + k * 0.01); d.push(change(p, last)); last = p; }
      const png = g.renderer.domElement.toDataURL('image/png');
      c.position.x = x0; delete anchor.set; const p = shot(x0), grain = Math.sqrt(p.reduce((a, v, i) => a + (i % 4 === 1 && i > 7 ? (v - p[i - 8]) ** 2 : 0), 0) / (W * H));   // (between pixels 2 apart: is there a pattern at all)
      return { d, rest, grain, png };
    }, control);
    if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(`${out}/${name}${control ? '-control' : ''}.png`, Buffer.from(png.split(',')[1], 'base64')); }
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    console.log(`${(name + (control ? ' (control)' : '')).padEnd(20)} grain ${grain.toFixed(2)}, at rest ${rest.toFixed(3)}, per cm ${mean.toFixed(3)} = ${(mean / grain).toFixed(2)} of the grain  ${grain < 0.5 ? 'NO PATTERN' : mean < grain ? 'STEADY' : 'FLICKERS'}`);
    }
    await page.evaluate(() => window.__perf.hold(false));
  }
} finally { await browser.close(); }

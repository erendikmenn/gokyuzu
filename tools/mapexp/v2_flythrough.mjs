#!/usr/bin/env node
// Map v2 sample: a short fly-through (orbit around Sultanahmet, the same path for every variant) as frames → MP4 / GIF.
// usage: PERF_BASE=http://localhost:5197/ node tools/mapexp/v2_flythrough.mjs --variant a|g0|g1|g2 [--frames 120]
//          [--out .cache/v2/fly]
// Frames are rendered with the game paused and a frozen sun; the camera moves along the path and every frame waits for
// the streaming to calm down a little (a capture, not a real-time recording: no frame timing is measured here).
import { launch, openGame, attach, setPose, settle, sleep, arg, POSES } from '../perf/lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const variant = arg('--variant', 'g2');
const frames = Number(arg('--frames', 120));
const out = path.resolve(arg('--out', '.cache/v2/fly'), variant);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const T = [420, 2050], H = 35;   // Sultanahmet target (capture.mjs REGIONS.sultanahmet)
const path_ = (k) => {
  const u = k / (frames - 1);
  const a = (200 + 110 * u) * Math.PI / 180;   // orbit from south-west over south to east of the target
  const r = 900 - 350 * u, alt = 380 - 180 * u;
  return { pos: [T[0] + Math.sin(a) * r, H + alt, T[1] - Math.cos(a) * r], look: [T[0] + 60 * u, H, T[1] - 80 * u] };
};

const { browser, page } = await launch({ width: 1280, height: 720, dpr: 1, gl: 'mem', clock: 'virtual' });
await openGame(page, { aircraft: 'a320neo', spawn: 'IST-AIR-HALIC', quality: 'high', extra: `&map=ist&telemetry=0${variant !== 'a' ? `&mapexp=${variant}` : ''}` });
if (variant !== 'a') await page.waitForFunction((g) => window.__mapexpReady && (!g || window.__mapexpV2), /^g\d/.test(variant), { timeout: 90000, polling: 200 }).catch(() => console.log('mapexp not ready'));
await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });
await attach(page, { gpu: false, subs: false });
POSES.fly0 = { map: 'ist', ac: { x: 30000, z: 20000, alt: 3000, hdg: 0 }, free: { ...path_(0), fov: 55 } };
await setPose(page, 'fly0');
await settle(page, { minMs: 5000, maxMs: 45000, quietMs: 2500 });
for (let k = 0; k < frames; k++) {
  const p = path_(k);
  await page.evaluate(([p]) => {
    const c = window.__game.camera;
    c.position.set(...p.pos); c.lookAt(...p.look); c.updateMatrixWorld();
    const w = window.__game.world;
    if (w.terrain && w.terrain.shared && w.terrain.shared.uTime) w.terrain.shared.uTime.value = 1000;
  }, [p]);
  await page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 6 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  await sleep(120);
  await page.screenshot({ path: `${out}/f${String(k).padStart(4, '0')}.png` });
}
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '24', '-i', `${out}/f%04d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', `${out}.mp4`]);
console.log('saved', `${out}.mp4`);

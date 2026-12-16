#!/usr/bin/env node
// Reference shots of the Ada island game (ada.html / ada-gpu.html) for the node-path port (docs/perf/webgpu-port.md):
// fixed camera poses on a deterministic clock (Playwright's fake clock drives requestAnimationFrame, so water, clouds
// and wind advance by the same frames on every backend), HUD and start card hidden. Compare with tools/perf/ssim.py.
//
//   node tools/perf/ada-shots.mjs --out <dir> [--page ada.html | ada-gpu.html] [--extra '&renderer=webgl2n']
//        [--base http://localhost:5177/] [--width 1280 --height 720] [--only fields,coast] [--hide ada-water,ada-sky]
// --hide: hide the meshes whose material carries that userData.nodeKey (a debugging aid for one layer at a time)
import { newSilentPage } from '../qa/silent-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { GPU_ARGS, arg } from './lib.mjs';

// [name, camera position, look-at] in Ada world metres (spawn: runway 36 south end, facing −Z)
export const ADA_POSES = [
  ['runway', [0, 0, 0], null],                                // the game's own chase camera at the spawn
  ['runway-low', [-30, 26, 760], [0, 20, -200]],              // along the runway (elevation 20 m): markings, lights
  ['fields', [600, 380, 600], [1600, 40, -400]],              // farmland fields and forest from 380 m
  ['coast', [-1500, 220, 1500], [-3500, 0, 4500]],            // water: shallows, foam, sun glint, horizon
  ['clouds', [0, 600, 0], [2000, 1100, -3000]],               // cumulus layer against the sky
];

const out = arg('--out', null);
if (!out) { console.error('usage: ada-shots.mjs --out <dir> [--page ada-gpu.html] [--extra &renderer=webgl2n]'); process.exit(2); }
const base = arg('--base', 'http://localhost:5177/');
const page0 = arg('--page', 'ada.html');
const extra = arg('--extra', '');
const width = +arg('--width', 1280), height = +arg('--height', 720);
const only = arg('--only', '') ? arg('--only', '').split(',') : null;
const hide = arg('--hide', '') ? arg('--hide', '').split(',') : [];
const evalJs = arg('--eval', '');   // (debugging: a statement run in the page once loaded, e.g. 'window.__game.scene.fog.far = 1000')
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: [...GPU_ARGS, '--enable-unsafe-webgpu'] });
const page = await newSilentPage(browser, { viewport: { width, height }, deviceScaleFactor: 1 });
const log = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' || m.type() === 'info') log.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => log.push(`[pageerror] ${e.message}`));
await page.clock.install({ time: new Date('2026-06-01T12:00:00Z') });
await page.clock.pauseAt(new Date('2026-06-01T12:00:01Z'));
await page.goto(`${base}${page0}?x=1${extra}`);
// let the page load and initialise (module evaluation, WebGPU init) on the paused clock, stepping frames
for (let i = 0; i < 400; i++) {
  if (await page.evaluate(() => !!(window.__game && window.__game.cameraRig))) break;
  await page.clock.runFor(50);
}
await page.addStyleTag({ content: '#hud, #overlay, #loading { display: none !important; }' });
await page.clock.runFor(2000);
if (hide.length) await page.evaluate((hide) => {
  window.__game.scene.traverse((o) => { const k = o.material && o.material.userData && o.material.userData.nodeKey; if (k && hide.includes(k)) o.visible = false; });
}, hide);
if (evalJs) await page.evaluate(evalJs);
const meta = { page: page0, extra, hide, poses: {} };
for (const [name, pos, look] of ADA_POSES) {
  if (only && !only.includes(name)) continue;
  await page.evaluate(([pos, look]) => {
    const g = window.__game;
    if (!g.__rigUpdate) g.__rigUpdate = g.cameraRig.update;
    if (!look) { g.cameraRig.update = g.__rigUpdate; return; }
    g.cameraRig.update = () => { g.camera.position.set(pos[0], pos[1], pos[2]); g.camera.lookAt(look[0], look[1], look[2]); g.camera.updateMatrixWorld(); };
  }, [pos, look]);
  await page.clock.runFor(1500);   // ~90 frames: streaming-free scene, shadows and sorting settle
  const file = path.join(out, `ada-${name}.png`);
  await page.screenshot({ path: file });
  meta.poses[name] = { file: path.basename(file) };
  console.log('shot', name);
}
meta.backend = await page.evaluate(() => { const b = window.__game.backend; return b ? { kind: b.kind, api: b.api, depth: b.depth, stats: b.stats } : null; });
meta.log = [...new Set(log)];
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta, null, 1));
console.log(JSON.stringify(meta.backend), '\n' + meta.log.join('\n'));
await browser.close();

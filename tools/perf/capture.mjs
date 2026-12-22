#!/usr/bin/env node
// Quality harness, step 1: screenshots of fixed camera poses with time frozen (tools/perf/probe.js virtual clock: water,
// clouds, fog and animations stop), HUD hidden, streaming settled. Capture a baseline twice (the second capture is the
// run-to-run noise floor), then the candidate, and compare with tools/perf/ssim.py:
//   node tools/perf/capture.mjs --out base  --preset high
//   node tools/perf/capture.mjs --out noise --preset high
//   node tools/perf/capture.mjs --out cand  --preset high --page perf-exp.html --extra "&exp=revz"   (or another server)
//   .venv/bin/python tools/perf/ssim.py --dirs $OUT/cap/base $OUT/cap/cand --noise $OUT/cap/noise --heatmaps $OUT/cap/heat
// usage: node tools/perf/capture.mjs --out <name> [--map sf|ist] [--poses a,b] [--preset high] [--size 1920x1080] [--base URL]
//          [--page index.html] [--extra '&time=12:00'] [--qs '&x=y' (appended after --extra)] [--aircraft f16] [--patch nofogbank] [--webkit]
// --map ist: the page opens at LTFM-35L with &map=ist and the default poses are the İstanbul ones (tools/perf/matrix.mjs
// MAPS.ist plus the free cameras and the airport / landmark poses); poses of the other map are skipped.
// capture.json per pose: settle state, running quality, and camera / aircraft height above the ground (pose validation).
import { launch, openGame, setPose, frozenShot, arg, flag, OUT, POSES, poseMap } from './lib.mjs';
import { PATCHES } from './patches.mjs';
import fs from 'node:fs';

const map = arg('--map', 'sf');
const DEFAULT_POSES = {
  sf: 'sfo-ground,downtown-300,golden-gate,bay-3000,birdseye,cockpit,free-downtown,free-ggb,free-sfo',
  ist: 'ist-ltfm-ground,ist-ltfm-apron,ist-ltfm-final-35l,ist-ltfj-apron,ist-ltba-apron,ist-bogaz-low,ist-sultanahmet-300,ist-peninsula,ist-free-ltfm,ist-free-15temmuz,ist-free-sultanahmet',
};
const SPAWN = { sf: 'KSFO-28R', ist: 'LTFM-35L' };
if (!SPAWN[map]) throw new Error(`unknown map ${map}`);
const name = arg('--out', 'base');
const poses = arg('--poses', DEFAULT_POSES[map]).split(',');
const preset = arg('--preset', 'high');
const [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const extra = `${map === 'sf' ? '' : `&map=${map}`}${arg('--extra', '')}${arg('--qs', '')}`;
const dir = `${OUT}/cap/${name}`;
fs.mkdirSync(dir, { recursive: true });
const { browser, page, log } = await launch({ engine: flag('--webkit') ? 'webkit' : 'chromium', width, height, gl: 'off', clock: 'virtual' });
await openGame(page, { aircraft: arg('--aircraft', 'f16'), spawn: SPAWN[map], quality: preset, pageName: arg('--page', 'index.html'), extra, base: arg('--base', undefined) });
// HUD hidden with CSS only: hud.setVisible() persists the HUD mode through saveSettings(), and the broadcast settings
// carry the stored/detected quality, which replaces a ?quality= preset (would turn every capture into the detected one)
await page.addStyleTag({ content: '#hud, #ui { display: none !important; }' });   // HUD, hints and messages are DOM: not part of the 3D comparison
const patch = arg('--patch', '');
const meta = {};
for (const pose of poses) {
  if (!POSES[pose]) { console.log('skip unknown pose', pose); continue; }
  if (poseMap(pose) !== map) { console.log(`skip ${pose} (map ${poseMap(pose)}, page opened with ${map})`); continue; }
  await page.evaluate(() => window.__perf.freeze(false));
  await setPose(page, pose);
  if (patch) for (const p of patch.split('+')) await page.evaluate(`(${PATCHES[p].toString()})()`);
  const q = await frozenShot(page, `${dir}/${pose}.png`);
  meta[pose] = q;
  console.log(`${pose}: settled ${q.settled} in ${q.ms} ms, quality ${q.quality}, meter ${q.meterMB} MB, camera ${q.cam.agl} m above ground (${q.cam.pos.join(', ')}), aircraft ${q.ac.agl} m AGL${q.ac.onGround ? ' (on ground)' : ''}`);
}
fs.writeFileSync(`${dir}/capture.json`, JSON.stringify({ map, preset, extra, base: arg('--base', ''), poses: meta, errors: log.errors.slice(0, 10) }, null, 1));
if (log.errors.length) console.log('errors:', log.errors.slice(0, 5));
await browser.close();
console.log(`saved ${dir}`);

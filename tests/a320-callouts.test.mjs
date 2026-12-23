// The A320's spoken heights (src/audio/alertlogic.js, fwcA320): a slow descent through every height below 440 ft asks only for
// recordings the game has. Players' logs, 9 Nov – 23 Dec 2026: 96 requests for v_i410, a height nobody recorded (405–410 ft).
// Run: node tests/a320-callouts.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fwcA320 } from '../src/audio/alertlogic.js';

/** Descends from ft0 at fpm, dt at a time, and returns what was said: [{ ft, file }]. */
function descend({ ft0, fpm, end = 30, dt = 0.1, gear = 0 }) {
  const m = fwcA320('a'), said = [];
  let now = 100, ft = ft0;
  const io = { get now() { return now; }, say: (tag, file) => said.push({ ft, file }), tone: () => {}, loop: () => {}, stop: () => {}, speaking: () => false, speakingSystem: () => false, endedAt: () => -99 };
  const s = { dt, kt: 140, thr: 0.4, rev: 0, onGround: false, gear, w: {}, wHas: {}, vlsKt: 0, flapsIndex: 0, landIdx: 4, n1max: 0.4, speedbrake: 0, apOn: false, athr: false, apMode: '', gs: 70, f: {} };
  for (; ft > end; ft -= fpm / 60 * dt, now += dt) m.update(new Proxy({ ...s, ft, fpm: -fpm }, { get: (o, k) => o[k] }), new Proxy(io, { get: (o, k) => (k in o ? o[k] : () => {}) }), null);
  return { said, files: new Set(m.files) };
}

let n = 0;
for (const fpm of [20, 40, 60, 90, 150]) for (let ft0 = 405; ft0 <= 440; ft0 += 1) {
  const { said, files } = descend({ ft0, fpm });
  for (const x of said) assert(files.has(x.file), `${x.file} at ${x.ft.toFixed(1)} ft (from ${ft0} ft at ${fpm} ft/min) has no recording`);
  n += said.length;
}
assert(n > 1000, `the descents say something (${n})`);
// … and every height it declares is in the package of recordings
const pack = new URL('../assets/audio/manifest.json', import.meta.url);
if (existsSync(pack)) {
  const has = JSON.parse(readFileSync(pack, 'utf8')), all = fwcA320('a320neo').files.filter((f) => f.includes('/v_'));
  assert(all.length > 20);
  assert.deepEqual(all.filter((f) => !has[f]), [], 'heights without a recording');
}
// the intermediate heights are still spoken
const slow = descend({ ft0: 440, fpm: 60, end: 250 }).said.map((x) => x.file);
assert(slow.some((f) => /v_i3\d0$/.test(f)) && slow.includes('a/v_400') && slow.includes('a/v_300'), slow.join(' '));
console.log(`a320-callouts: PASS (${n} callouts, all recorded)`);

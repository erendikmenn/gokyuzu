// One kind of streaming work a frame, the one that has waited longest (src/core/work-purse.js); bounds in slices equal three's (src/core/bounds-slices.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createPurse, usualPace } from '../src/core/work-purse.js';
import { boundsInSlices } from '../src/core/bounds-slices.js';

const OWN = { ground: 3, city: 3, trees: 2 };
/** Runs frames; work[name]: ms waiting at the start, more[name]: ms that arrive a frame. A piece of work takes `piece` ms and may overrun. */
function run(purse, { frames, dt = 1 / 60, work = {}, more = {}, piece = 1, flying = true, longAt = -1 }) {
  const left = { ground: 0, city: 0, trees: 0, ...work }, out = [], done = { ground: 0, city: 0, trees: 0 }, waits = {};
  for (let f = 0; f < frames; f++) {
    const d = f === longAt ? 0.05 : dt; purse.frame(d, flying); let ms = 0, kinds = 0;
    for (const n of ['ground', 'city', 'trees']) {
      left[n] += more[n] || 0;
      const b = purse.ask(n, OWN[n], left[n] > 1e-9); let spent = 0;
      while (left[n] > 1e-9 && spent < b) { const s = Math.min(piece, left[n]); left[n] -= s; spent += s; }
      if (spent) kinds++; ms += spent; done[n] += spent; if (left[n] <= 1e-9 && waits[n] === undefined) waits[n] = f;
    }
    out.push({ ms, kinds });
  }
  return { out, left, done, waits, worst: Math.max(...out.map((x) => x.ms)), kinds: Math.max(...out.map((x) => x.kinds)) };
}
// all three have a lot to do: before, 8 ms a frame and more; now one of them at a time, 2 ms and the piece that overruns
const all = { ground: 40, city: 40, trees: 40 };
const before = run(createPurse({ shared: false }), { frames: 60, work: all }), now = run(createPurse(), { frames: 60, work: all });
assert.ok(before.worst >= 8 && before.kinds === 3, `${before.worst}`);
assert.ok(now.worst <= 3 && now.kinds === 1, `${now.worst} ms, ${now.kinds} kinds`);
// each gets its turn, nobody starves; alone, a kind has every frame
const share = run(createPurse(), { frames: 30, work: { ground: 999, city: 999, trees: 999 } }).done;
assert.ok(share.ground === share.city && share.trees >= share.ground * 0.6, JSON.stringify(share));
assert.ok(run(createPurse(), { frames: 30, work: { city: 999 } }).out.every((x) => x.ms > 0));
// what a flight needs (0.25, 0.42 and 0.06 ms a frame, measured over San Francisco) never piles up, at 60, 30 and 20 frames a second
for (const dt of [1 / 60, 1 / 30, 1 / 20]) { const k = dt * 60, r = run(createPurse(), { frames: 1200, dt, more: { ground: 0.25 * k, city: 0.42 * k, trees: 0.06 * k } }); assert.ok(r.left.ground + r.left.city + r.left.trees < 4 * k, JSON.stringify(r.left)); }
// three times as much: the queue grows, so do the budgets, and it is kept in check
const heavy = run(createPurse(), { frames: 1200, more: { ground: 0.75, city: 1.26, trees: 0.18 } });
assert.ok(heavy.left.city < 12 && heavy.worst <= 5, `${JSON.stringify(heavy.left)} ${heavy.worst}`);
// a long frame does not make the next one long: before, three times the budget each
const hit = (shared) => run(createPurse({ shared }), { frames: 40, work: { ground: 999, city: 999, trees: 999 }, longAt: 20 }).out[20].ms;
assert.ok(hit(false) >= 24, `${hit(false)}`); assert.ok(hit(true) <= 4, `${hit(true)}`);
// 30 frames a second: twice as much a frame, as before
const p30 = createPurse(); for (let i = 0; i < 120; i++) p30.frame(1 / 30); assert.ok(Math.abs(p30.rate - 2) < 0.01); assert.equal(usualPace(1 / 60, 1 / 60), 1 / 60);
// behind the loading screen everything has its whole budget at once
const load = run(createPurse(), { frames: 5, work: all, flying: false }); assert.ok(load.kinds === 3 && load.worst >= 8);
// a kind that says it has nothing to do does not hold up the others
const q = createPurse(); q.frame(1 / 60); assert.ok(q.ask('ground', 3, true) > 0); assert.equal(q.ask('city', 3, true), 0); q.frame(1 / 60); assert.equal(q.ask('ground', 3, true), 0); assert.equal(q.ask('city', 3, false), 0); q.frame(1 / 60); assert.ok(q.ask('ground', 3, true) > 0);

let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const n of [1, 3, 500, 16384, 40001]) for (const slice of [7, 512, 16384, 1e9]) {
  const P = new Float32Array(n * 3).map((_, i) => (rnd() - 0.4) * [500, 80, 700][i % 3]), g = new THREE.BufferGeometry(); if (slice === 7 && n > 1000) continue;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.computeBoundingBox(); g.computeBoundingSphere();
  const b = boundsInSlices(P); let steps = 1; while (!b.next(slice)) steps++;
  assert.equal(steps, 2 * Math.ceil(n / slice)); assert.deepEqual(b.box, g.boundingBox); assert.deepEqual(b.sphere, g.boundingSphere);
}
// the city asks for time for all it does in that place: its tiles, and the far batch's buffers on their way up (with no tile waiting they stopped, and the
// far buildings stayed away until the next tile). processJobs must send those first and be reached whenever some are left.
const city = readFileSync(new URL('../src/world-sf/city.js', import.meta.url), 'utf8'), asks = /purse\.ask\('city', [^,]+, (.+?)\) :/.exec(city)?.[1];
const wants = new Function('jobs', 'farBatch', `return ${asks};`);
assert.equal(wants([], null), false); assert.equal(wants([], { up: null }), false); assert.equal(wants([], { up: [1] }), true); assert.equal(wants([1], null), true);
assert.match(city, /function processJobs\([^)]*\) \{\s*if \(uploadFarPart\(\)\) return;/);
console.log(`work-purse: ok (all at once ${before.worst} -> ${now.worst} ms a frame, after a long frame ${hit(false)} -> ${hit(true).toFixed(1)})`);

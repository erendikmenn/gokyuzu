// The light pools under the floodlight masts lie on the ground they stand on, leaning with it: when the field is built, and just the same
// when finer ground arrives later (src/world-sf/airports_extras.js poolJob in the Draper of airports_drape.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
const pen = new Proxy({}, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };
const { buildFloodPools, poolJob } = await import('../src/world-sf/airports_extras.js');
const { Draper } = await import('../src/world-sf/airports_drape.js');

let seed = +(process.argv[2] || 1);
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const origin = [1200, -3400], meta = { origin, floods: Array.from({ length: 60 }, () => [2000 * rnd() - 1000, 2000 * rnd() - 1000, 0]) };
const flat = () => 3, slope = (x, z) => 5 + 0.03 * (x - origin[0]) - 0.02 * (z - origin[1]), hills = (x, z) => 40 + 6 * Math.sin(x / 90) + 4 * Math.cos(z / 70);
const make = (h) => buildFloodPools(meta, { terrain: { getHeight: h } });
/** The pool's own height at (dx, dz) from its middle. */
const top = (im, i, dx, dz) => { const m = im.instanceMatrix.array, k = 16 * i; return m[k + 13] + dx * m[k + 1] + dz * m[k + 9]; };
const lay = (im, h, budget = 1e9) => { const d = new Draper({ getHeight: h }); d.add(poolJob(im, origin)); let n = 0; while (!d.step(budget)) n++; return { d, n }; };

assert.equal(buildFloodPools({ origin, floods: [] }, {}), null);
const on = make(slope);
assert.equal(on.count, 60);
meta.floods.forEach(([x, z], i) => { for (const [dx, dz] of [[0, 0], [40, 0], [-40, 10], [0, 45], [20, -40]]) assert.ok(Math.abs(top(on, i, dx, dz) - slope(x + origin[0] + dx, z + origin[1] + dz) - 0.12) < 0.01, 'on a slope: 12 cm above it everywhere'); });

for (const [name, first, then] of [['level ground, then the slope', flat, slope], ['the slope, then hills', slope, hills], ['hills, then level', hills, flat]]) {
  const im = make(first), want = make(then);
  im.instanceMatrix.version = 0;
  const { d } = lay(im, then, 7);   // (a pool's five samples over several frames)
  assert.equal(d.changed, true);
  for (let k = 0; k < im.instanceMatrix.array.length; k++) assert.ok(Math.abs(im.instanceMatrix.array[k] - want.instanceMatrix.array[k]) < 0.031, `${name}: as if it had been built on it (${k})`);
  assert.ok(im.instanceMatrix.version > 0);
  im.instanceMatrix.version = 0;
  assert.equal(lay(im, then).d.changed, false); assert.equal(im.instanceMatrix.version, 0, 'and nothing to do the next time');
}
// built and laid again on the same ground: not moved (it was put 12 cm above its middle: part of the light went under the apron)
const im = make(hills), was = im.instanceMatrix.array.slice(); lay(im, hills);
assert.deepEqual(im.instanceMatrix.array, was);
assert.ok(im.boundingSphere.radius > 1000 && im.boundingSphere.center.y > 20);
console.log('PASS the light pools lie on the ground, also on the finer one that comes later');

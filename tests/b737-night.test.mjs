// The 737-800 at night (src/aircraft/b737/night.js): lit windows at the painted ones, the logo lights on the fin, strobes that flash once.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NIGHT_SKIN, cabinWindows } from '../src/aircraft/b737/night.js';

test('the cabin: panes on both sides in the skin, warm, some dark, each faces outwards', () => {
  const o = cabinWindows(), p = o.geometry.attributes.position, c = o.geometry.attributes.color, ix = o.geometry.index, v = (i) => new THREE.Vector3().fromBufferAttribute(p, i), at = new Set(); assert.equal(p.count % 13, 0); const panes = p.count / 13;
  assert.ok(panes > 60 && panes < 84, panes); let left = 0;
  for (let i = 0; i < p.count; i++) { const q = v(i); assert.ok(Math.abs(q.x) > 1.72 && Math.abs(q.x) < 1.90 && q.y > .57 && q.y < .88 && Math.abs(q.z) < 11.7, q.toArray()); left += q.x < 0; at.add(`${Math.sign(q.x)}${v(i - i % 13 + 12).z.toFixed(2)}`); assert.ok(c.getX(i) > c.getY(i) && c.getY(i) > c.getZ(i) && c.getX(i) <= 1.02); }
  assert.equal(at.size, panes); assert.ok(left > .4 * p.count && left < .6 * p.count);
  for (let i = 0; i < ix.count; i += 3) { const [a, b, d] = [0, 1, 2].map((k) => v(ix.getX(i + k))); assert.ok(b.sub(a).cross(d.sub(a)).x * a.x > 0, 'outwards'); }
  assert.deepEqual(cabinWindows().geometry.attributes.color.array, c.array, 'the same windows in every flight');
});

test('its lamps: the logo lights look up at the fin, the wing lights back at the leading edge', () => {
  const [logo, wing] = NIGHT_SKIN.lamps, way = ({ at, aim }) => at.map((x, i) => aim[i] - x); assert.ok(way(logo)[1] > 2 && way(logo)[0] < -2); assert.ok(way(wing)[2] > 2 && way(wing)[0] > 1);
});

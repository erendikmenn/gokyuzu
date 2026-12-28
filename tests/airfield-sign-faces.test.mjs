import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildSigns } from '../src/world-sf/airports_signs.js';
import { readArrays } from '../src/world-sf/airports_ground.js';
import { restoreEast } from '../src/world-sf/ltfj-east.js';

const labels = [];
const ink = {
  fillRect() {}, measureText(t) { return { width: parseInt(this.font.split(' ')[1]) * t.length * .64 }; },
  fillText(t, x, y, w) { labels.push({ t, x, y, w, colour: this.fillStyle }); },
};
globalThis.document = { createElement: () => ({ getContext: () => ink }) };
const ctx = { terrain: { getHeight: (x, z) => 10 + x * .02 - z * .001 } };
const pair = [{ s: 'mand', h: 0, x: 18, z: -1, t: '24L-06R' }, { s: 'loc', h: 0, x: 21.2, z: -1, t: 'A11' }];
const arrays = { 'lights.type': [13, 13, 12, 12], 'lights.pos': [15, -3, .6, -15, -3, .6, 0, -16, 0, 0, -46, 0] };
function inspect(meta, a) {
  labels.length = 0;
  const mesh = buildSigns(meta, ctx, a);
  const { position: p, normal, uv } = mesh.geometry.attributes;
  const index = mesh.geometry.index, { width, height } = mesh.material.map.image;
  assert.equal(mesh.userData.drapeGroups.length, meta.signs.length);
  assert.equal(index.count / 3, meta.signs.length * 18);
  assert.equal(width, 2048);
  for (const e of labels) {
    assert.ok(e.x - e.w/2 > 0 && e.x + e.w/2 < width && e.y < height);
    if (e.t.includes('↑')) assert.equal(e.colour, '#111111');
  }
  for (const { ax, az, g, ranges: [[, start, count]] } of mesh.userData.drapeGroups) {
    assert.equal(g, ctx.terrain.getHeight(ax, az));
    assert.equal(count, 36);
    for (let j = start; j < start + count; j += 4) {
      const v = k => new THREE.Vector3().fromBufferAttribute(p, j + k);
      const n = v(1).sub(v(0)).cross(v(2).sub(v(0))).normalize();
      assert.ok(n.dot(new THREE.Vector3().fromBufferAttribute(normal, j)) > .9999, 'winding follows the outward normal');
    }
    assert.ok(Math.abs(p.getY(start + 20) - g) < .001);
    assert.ok(p.getY(start + 2) - g <= 1.36);
  }
  function face(i, back) {
    const start = mesh.userData.drapeGroups[i].ranges[0][1] + (back ? 4 : 0);
    const left = uv.getX(start)*width, right = uv.getX(start+1)*width;
    const upper = (1 - uv.getY(start + 2))*height, lower = (1 - uv.getY(start))*height;
    return labels.find(l => l.x > left && l.x < right && l.y > upper && l.y < lower)?.t;
  }
  for (const [i, s] of meta.signs.entries()) {
    assert.equal(face(i, false), s.t);
    if (s.s === 'mand') assert.notEqual(face(i, true), s.t);
  }
  return face;
}
for (const h of [0, 90, 180, 270]) {
  const r = h * Math.PI/180, c = Math.cos(r), d = Math.sin(r);
  const turns = (x,z) => ({ x: x*c - z*d, z: x*d + z*c });
  const signs = pair.map(s => ({ ...s, ...turns(s.x, s.z), h }));
  const points = arrays['lights.pos'].slice();
  for (let i = 0; i < points.length; i += 3) {
    const { x, z } = turns(points[i], points[i+1]); points[i] = x; points[i+1] = z;
  }
  const meta = { signs, origin: [74000, -32400] };
  const face = inspect(meta, { ...arrays, 'lights.pos': points });
  assert.equal(face(0, true), 'A11 ↑');
  assert.equal(face(1, true), undefined);
  for (const bad of [[13, 13, 12], [13, 11, 12, 12], [11, 11, 12, 12]]) {
    const noDirection = inspect(meta, { 'lights.type': bad, 'lights.pos': points });
    assert.equal(noDirection(0, true), undefined);
    assert.equal(noDirection(1, true), 'A11');
  }
  // Slightly skewed panel, three aligned centres. Two scattered lamps
  // or a row that turns at the middle must not imply a straight exit.
  const skew = middle => {
    const centres = [[1, -18], [middle, -48], [3.1, -75]].map(([u, v]) => turns(u, v));
    return inspect(meta, {
      'lights.type': [13,13,12,12,12],
      'lights.pos': [...points.slice(0, 6), ...centres.flatMap(p => [p.x, p.z, 0])],
    })(0, true);
  };
  assert.equal(skew(2.1), 'A11 ↑');
  assert.equal(skew(3.6), undefined);
  assert.equal(skew(9), undefined);
}
console.log('PASS four reciprocal legend pairs, seated supports, outward winding and missing-survey fallback');
for (const [region, id] of [['ist','ltfj'], ['ist','ltfm'], ['sf','ksfo'], ['sf','koak']]) {
  const file = new URL('../assets/' + region + '/airports/' + id + '.bin', import.meta.url);
  if (!existsSync(file)) continue;
  const b = readFileSync(file);
  const raw = JSON.parse(readFileSync(new URL(id + '.json', file)));
  const a = readArrays(raw, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const meta = restoreEast(raw, a);
  const face = inspect(meta, a);
  if (id === 'ltfj') for (const [ref, legend] of [
    ['J', '24R-06L'], ['E', '24R-06L'],
    ['A2', '24L-06R'], ['A10', '24L-06R'], ['A11', '24L-06R'],
  ]) {
    const i = meta.signs.findIndex(s => s.t === ref);
    assert.equal(face(i-1, false), legend);
    assert.equal(face(i-1, true), ref + ' ↑');
  }
  if (id === 'ltfj') {
    const i = meta.signs.findIndex(s => s.t === 'C11');
    assert.equal(face(i-1, false), '06L-24R');
    assert.equal(face(i-1, true), undefined);
    assert.equal(face(i, true), 'C11');
  }
  console.log('PASS', id, meta.signs.length, 'surveyed panels,', labels.filter(s => s.t.includes('↑')).length, 'unique straight exits');
}

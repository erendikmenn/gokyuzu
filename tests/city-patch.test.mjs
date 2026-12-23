// Removing single buildings from finished city tiles (tools/geo/city_patch.mjs): which one goes, and that nothing else does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inside, bounds, buildingsOf, dropSolids, greyOut } from '../tools/geo/city_patch.mjs';

const box = (x, z, r, y0, y1, first) => {   // four corners, low and high: two triangles per side are enough here
  const P = [], I = [];
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(x + a * r, y0, z + b * r, x + a * r, y1, z + b * r);
  for (let s = 0; s < 4; s++) { const a = s * 2, b = ((s + 1) % 4) * 2; I.push(a, b, a + 1, b, b + 1, a + 1); }
  return { P, I: I.map((v) => v + first) };
};

test('a patch area is a circle or a polygon', () => {
  assert.ok(inside({ circle: [10, 20, 5] }, 13, 23));
  assert.ok(!inside({ circle: [10, 20, 5] }, 15, 25));
  const L = { poly: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]] };
  assert.ok(inside(L, 2, 8) && inside(L, 8, 2) && !inside(L, 8, 8));
  assert.deepEqual(bounds(L), [0, 0, 10, 10]);
});

test('buildings are told apart by their anchor, merged blocks by their corners', () => {
  const a = box(0, 0, 5, 0, 30, 0), b = box(20, 0, 5, 0, 12, 8), P = Float32Array.from([...a.P, ...b.P]), I = Uint32Array.from([...a.I, ...b.I]);
  const A = Float32Array.from({ length: 32 }, (_, i) => (i % 2 ? 0 : i < 16 ? 0 : 20));
  for (const anchors of [A, null]) {
    const g = buildingsOf({ P, A: anchors, L: null, I, tx: 100, tz: -50 }).sort((p, q) => p.x - q.x);
    assert.equal(g.length, 2);
    assert.deepEqual(g.map((o) => [o.x, o.z, o.maxY, o.tris.length]), [[100, -50, 30, 8], [120, -50, 12, 8]]);
  }
});

test('an obstacle solid goes with its cells, the others keep their rows', () => {
  const w = 250, n = 2, buf = Buffer.alloc(24 + n * 12 + w * w * 2);
  buf.write('OBS1'); buf.writeInt32LE(1, 4); buf.writeInt32LE(-2, 8); buf.writeUInt32LE(n, 12); buf.writeFloatLE(4, 16); buf.writeUInt16LE(w, 20); buf.writeUInt16LE(w, 22);
  [[1022, -1978, 160], [1102, -1978, 20]].forEach((s, k) => s.forEach((v, j) => buf.writeFloatLE(v, 24 + k * 12 + j * 4)));
  const cell = (c, r) => 24 + n * 12 + (r * w + c) * 2;
  for (const c of [4, 5]) buf.writeUInt16LE(1, cell(c, 5));
  buf.writeUInt16LE(2, cell(25, 5));
  const r = dropSolids(buf, (x, z, top) => Math.hypot(x - 1020, z + 1978) < 10 && top > 40);
  assert.equal(r.removed, 1);
  assert.deepEqual([r.buf.readUInt16LE(cell(4, 5)), r.buf.readUInt16LE(cell(5, 5)), r.buf.readUInt16LE(cell(25, 5))], [0, 0, 2]);
  assert.equal(dropSolids(r.buf, (x, z, top) => Math.hypot(x - 1020, z + 1978) < 10 && top > 40 && false).removed, 0);
});

test('a roof that took its tint from the broken photo turns grey, the ones around it stay', () => {
  const C = new Float32Array([0.5, 0.9, 0.6, 1, 0.5, 0.52, 0.5, 1, 0.5, 0.9, 0.6, 1]), P = [0, 9, 0, 1, 9, 1, 500, 9, 0];
  assert.equal(greyOut(C, 4, P, 100, 100, [{ poly: [[90, 90], [120, 90], [120, 120], [90, 120]] }]), 1);
  assert.deepEqual([...C].map((v) => +v.toFixed(2)), [0.5, 0.55, 0.6, 1, 0.5, 0.52, 0.5, 1, 0.5, 0.9, 0.6, 1]);
});

test('the San Francisco patch file is well formed', () => {
  const { patches } = JSON.parse(fs.readFileSync(new URL('../tools/geo/city_patches_sf.json', import.meta.url), 'utf8'));
  assert.equal(new Set(patches.map((p) => p.id)).size, patches.length);
  for (const p of patches) assert.ok(p.id && p.why && (p.circle?.length === 3 || p.poly?.length >= 3), p.id);
});

// The San Mateo–Hayward Bridge (blender/landmarks/san_mateo.py): it reaches from shore to shore, leaves the published
// clearance under its main span, and stays out of the runways' way.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url).pathname, file = root + 'assets/sf/landmarks/index.json', J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const parts = fs.existsSync(file) ? J(file).landmarks.filter((d) => d.id.startsWith('smb_')) : [], skip = !parts.length && 'no modelled bridge here';
const boxes = parts.flatMap((d) => d.collision.filter((c) => c.t === 'box').map((c) => ({ n: c.n ?? d.name, x: d.origin.x + c.c[0], z: d.origin.z + c.c[2], y: c.c[1], h: c.h, yaw: c.yaw || 0 })));

test('three models, one draw call each, far detail for the distance', { skip }, () => {
  assert.deepEqual(parts.map((d) => d.id).sort(), ['smb_east', 'smb_high', 'smb_mid']);
  for (const d of parts) {   // (the middle copy keeps every row of piles: 9 700 triangles)
    assert.ok(d.heading === 0 && d.base === 'absolute' && d.lods.length === 3, d.id);
    assert.ok(d.tris[0] < 30000 && d.tris[1] < 10000 && d.tris[2] < 1500, `${d.id} ${JSON.stringify(d.tris)}`);
  }
});

test('the deck runs without a gap from San Mateo to Hayward (11.3 km published)', { skip }, () => {
  const deck = boxes.filter((b) => b.n === 'San Mateo Köprüsü' && b.h[2] > 20), end = (b, s) => [b.x + Math.sin(b.yaw) * b.h[2] * s, b.z + Math.cos(b.yaw) * b.h[2] * s];
  const P = deck.flatMap((b) => [end(b, -1), end(b, 1)]);
  let span = 0;
  for (const p of P) for (const q of P) span = Math.max(span, Math.hypot(p[0] - q[0], p[1] - q[1]));
  assert.ok(span > 9500 && span < 11600, `${span.toFixed(0)} m from end to end`);
  const xs = deck.map((b) => [b.x - Math.abs(Math.sin(b.yaw)) * b.h[2], b.x + Math.abs(Math.sin(b.yaw)) * b.h[2]]).sort((a, b) => a[0] - b[0]);
  let to = xs[0][1];
  for (const [a, b] of xs) { assert.ok(a < to + 3, `gap at x ${to.toFixed(0)}`); to = Math.max(to, b); }
});

test('the main span leaves its published clearance, without a pier in the middle', { skip }, () => {
  const top = Math.max(...boxes.filter((b) => b.n === 'San Mateo Köprüsü').map((b) => b.y + b.h[1]));
  const main = boxes.filter((b) => b.n === 'San Mateo Köprüsü' && b.h[2] > 20 && b.y + b.h[1] > top - 1.5);
  assert.ok(main.length, 'no deck at its highest');
  const m = main[main.length >> 1], under = m.y - m.h[1];
  assert.ok(under >= 40 && under < 44, `${under.toFixed(1)} m of clearance (41 published)`);
  assert.ok(boxes.every((b) => b === m || Math.hypot(b.x - m.x, b.z - m.z) > 40 || b.y - b.h[1] > 38 || b.n !== m.n), 'a pier under the middle of the main span');
});

test('nothing of it stands in the 3 km before a runway', { skip: skip || (!fs.existsSync(root + 'data/sf/runways.json') && 'no runway data here') }, () => {
  for (const a of J(root + 'data/sf/runways.json').airports) for (const r of a.runways) {
    const [p, q] = r.ends, L = Math.hypot(q.x - p.x, q.z - p.z);
    for (const b of boxes) {
      const u = ((b.x - p.x) * (q.x - p.x) + (b.z - p.z) * (q.z - p.z)) / L, v = Math.abs((b.x - p.x) * (q.z - p.z) - (b.z - p.z) * (q.x - p.x)) / L;
      assert.ok(u < -3000 || u > L + 3000 || v > 150, `${a.icao} ${r.id}: ${b.n} at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
    }
  }
});

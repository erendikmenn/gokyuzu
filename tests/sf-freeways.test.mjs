// San Francisco's elevated freeways (tools/geo/freeways_osm.py, blender/landmarks/freeways.py): decks clear of the ground,
// drivable grades, joined ends, none inside the bridges' own models, and collision boxes one can fly under.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url).pathname, J = (f) => JSON.parse(fs.readFileSync(root + f, 'utf8'));
const { decks } = J('blender/landmarks/freeways.json'), file = root + 'assets/sf/landmarks/index.json';
const models = (fs.existsSync(file) ? J('assets/sf/landmarks/index.json').landmarks : []).filter((d) => /^fw_/.test(d.id)), skip = !models.length && 'no freeway models here';

test('decks lie above the ground and climb like roads', () => {
  let n = 0, steep = 0;
  for (const d of decks) d.p.forEach((q, i) => {
    assert.ok(q[2] >= q[3] + 0.2 && q[2] - q[3] < 32, `${q}`);
    const a = d.p[i - 1], L = a ? Math.hypot(q[0] - a[0], q[1] - a[1]) : 0;
    if (L > 5) { n++; if (Math.abs(q[2] - a[2]) / L > 0.08) steep++; }
  });
  assert.ok(n > 6000 && steep / n < 0.03, `${steep} of ${n} steps steeper than 8 %`);
});

test('where two decks meet they have one height', () => {
  const at = new Map();
  let joints = 0;
  for (const d of decks) for (const q of [d.p[0], d.p.at(-1)]) {
    const k = `${q[0]},${q[1]}`;
    if (at.has(k)) { joints++; assert.ok(Math.abs(at.get(k) - q[2]) < 0.02, k); } else at.set(k, q[2]);
  }
  assert.ok(joints > 200, `${joints}`);
});

test('the models hold every district, get simpler with distance, and leave the way under them open', { skip }, () => {
  assert.ok(models.length > 25);
  let boxes = 0, open = 0;
  for (const d of models) {
    assert.equal(d.base, 'absolute');
    assert.ok(d.tris[0] < 20000 && d.tris[0] > d.tris[1] && d.tris[1] > d.tris[2], `${d.id} ${JSON.stringify(d.tris)}`);
    for (const b of d.collision) { boxes++; if (b.h[1] < 1.5) open++; }
  }
  assert.ok(boxes < 4000 && open / boxes > 0.5, `${open} of ${boxes}`);
});

test('the main lanes have lamps at night, above the road and not too many', { skip }, () => {
  let n = 0;
  for (const d of models) for (const l of d.lights) {
    n++;
    assert.equal(l.k, 'lamp');
    const x = l.p[0] + d.origin.x, z = l.p[2] + d.origin.z;
    assert.ok(decks.some((k) => k.n >= 3 && k.p.some((q) => Math.hypot(q[0] - x, q[1] - z) < k.w && l.p[1] - q[2] > 6 && l.p[1] - q[2] < 12)), `${d.id} ${l.p}`);
  }
  assert.ok(n > 400 && n < 900, `${n}`);
});

test('no deck ends high in the air, but for the airport terminal and the bridges', () => {
  const n = new Map(), k = (q) => `${q[0]},${q[1]}`;
  for (const d of decks) for (const q of d.p) n.set(k(q), (n.get(k(q)) || 0) + 1);
  const high = decks.flatMap((d) => [d.p[0], d.p.at(-1)]).filter((q) => n.get(k(q)) === 1 && q[2] - q[3] > 9);
  // [x, z] of the terminal's departures level and of the ramps that join the Bay Bridge on Yerba Buena Island
  assert.deepEqual(high.filter((q) => ![[-1688, 447], [800, -21450]].some(([x, z]) => Math.hypot(q[0] - x, q[1] - z) < 60)), []);
});

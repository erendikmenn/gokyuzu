// San Francisco's tree pack (tools/geo/city_trees.py, trees_canopy.py): the list matches the files, no built-up district
// and no island is bare, and nothing grows on a runway or right before it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url).pathname, dir = root + 'assets/sf/city/', have = fs.existsSync(dir + 'trees/trees.json');
const skip = !have && 'no tree pack here', J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const pack = have ? J(dir + 'trees/trees.json') : { tiles: [] };
const file = (t) => fs.readFileSync(`${dir}trees/${t.i}_${t.j}.bin`);

test('every tile holds the trees that the list says, inside its square', { skip }, () => {
  for (const t of pack.tiles) {
    const b = file(t);
    assert.equal(b.toString('latin1', 0, 4), 'TRE1');
    assert.deepEqual([b.readInt32LE(4), b.readInt32LE(8), b.readInt32LE(12), b.length], [t.i, t.j, t.n, 16 + 12 * t.n], `${t.i}_${t.j}`);
    for (const k of [0, t.n >> 1, t.n - 1]) {
      const x = b.readFloatLE(16 + 12 * k), z = b.readFloatLE(20 + 12 * k);
      assert.ok(x >= t.i * 2000 - 1 && x <= t.i * 2000 + 2001 && z >= t.j * 2000 - 1 && z <= t.j * 2000 + 2001 && b[24 + 12 * k] < pack.species.length, `${t.i}_${t.j} #${k}`);
    }
  }
  assert.equal(pack.tiles.reduce((s, t) => s + t.n, 0), Object.values(pack.counts).reduce((s, n) => s + n, 0));
});

test('no district of a thousand houses is bare, nor Alcatraz or Treasure Island', { skip }, () => {
  const houses = new Map(), n = new Map(pack.tiles.map((t) => [`${t.i}_${t.j}`, t.n]));
  for (const t of J(dir + 'index.json').levels[0].tiles) {
    const k = `${Math.floor(t.i / 4)}_${Math.floor(t.j / 4)}`;
    houses.set(k, (houses.get(k) ?? 0) + (t.buildings ?? 0));
  }
  const bare = [...houses].filter(([k, h]) => h >= 1000 && (n.get(k) ?? 0) < 0.3 * h).map(([k, h]) => `${k}: ${h} houses, ${n.get(k) ?? 0} trees`);
  assert.deepEqual(bare, []);
  assert.ok(n.get('-3_-12') > 60, 'Alcatraz');
  assert.ok((n.get('-1_-12') ?? 0) + (n.get('0_-12') ?? 0) > 300, 'Treasure Island');
});

const runways = root + 'data/sf/runways.json';
test('no tree stands on a runway or in the 600 m before its ends', { skip: skip || (!fs.existsSync(runways) && 'no runway data here') }, () => {
  const list = J(runways).airports.flatMap((a) => a.runways.map((r) => ({ id: `${a.icao} ${r.id}`, w: r.width / 2 + 15, a: r.ends[0], b: r.ends[1] })));
  assert.ok(list.length >= 7);
  for (const t of pack.tiles) {
    const near = list.filter((r) => Math.min(r.a.x, r.b.x) < t.i * 2000 + 2650 && Math.max(r.a.x, r.b.x) > t.i * 2000 - 650 && Math.min(r.a.z, r.b.z) < t.j * 2000 + 2650 && Math.max(r.a.z, r.b.z) > t.j * 2000 - 650);
    if (!near.length) continue;
    const b = file(t);
    for (let k = 0; k < t.n; k++) {
      const x = b.readFloatLE(16 + 12 * k), z = b.readFloatLE(20 + 12 * k);
      for (const r of near) {
        const dx = r.b.x - r.a.x, dz = r.b.z - r.a.z, L = Math.hypot(dx, dz), u = ((x - r.a.x) * dx + (z - r.a.z) * dz) / L, v = Math.abs((x - r.a.x) * dz - (z - r.a.z) * dx) / L;
        assert.ok(u < -60 || u > L + 60 || v > r.w, `${r.id}: tree at ${x.toFixed(0)}, ${z.toFixed(0)}`);
        assert.ok(u < -590 || u > L + 590 || v > 149, `${r.id}: tree on the approach, ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
    }
  }
});

test('a tile cut off on the way is seen as such, whatever is missing', async () => {
  const { wholeTreeTile } = await import('../src/world-sf/city_trees.js'), b = new ArrayBuffer(16 + 3 * 12); new DataView(b).setUint32(12, 3, true);
  assert.deepEqual([b, b.slice(0, 51), b.slice(0, 16), b.slice(0, 9), new ArrayBuffer(0)].map(wholeTreeTile), [true, false, false, false, false]);
});

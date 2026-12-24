// tools/geo/airport_refine.mjs: pavement and paint fitted to the terrain mesh.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { refine, refineAirport, packArrays, samplePoints, surfaceIndex, terrainSurface, waterMask, OFF } from '../tools/geo/airport_refine.mjs';

const area = (V, T) => T.reduce((s, [a, b, c]) => s + ((V[b][0] - V[a][0]) * (V[c][1] - V[a][1]) - (V[c][0] - V[a][0]) * (V[b][1] - V[a][1])) / 2, 0);
const square = { verts: [[0, 0, 0], [64, 0, 64], [64, 64, 128], [0, 64, 64]], tris: [[0, 1, 2], [0, 2, 3]] };   // third value: x + z

test('a flat surface is left alone, a bad triangle is split without T-junctions', () => {
  assert.equal(refine(square.verts, square.tris, () => false).tris.length, 2);
  const near = (a, b, c) => { let hit = false; samplePoints(a, b, c, 2, (x, z) => { if (Math.hypot(x - 20, z - 12) < 4) hit = true; }); return hit; };
  const r = refine(square.verts, square.tris, near);
  assert.ok(r.tris.length > 10 && r.tris.length < 400, String(r.tris.length));
  assert.ok(Math.abs(area(r.verts, r.tris) - 64 * 64) < 1e-6);
  assert.ok(r.tris.every((t) => area(r.verts, [t]) > 0), 'the winding is kept');
  assert.ok(r.verts.every((v) => Math.abs(v[2] - v[0] - v[1]) < 1e-9), 'attributes are interpolated');
  const count = new Map();   // inner edges belong to two triangles, only the outline to one
  for (const t of r.tris) for (let e = 0; e < 3; e++) { const k = [t[e], t[(e + 1) % 3]].sort((a, b) => a - b).join(); count.set(k, (count.get(k) || 0) + 1); }
  for (const [k, n] of count) { const [a, b] = k.split(',').map((i) => r.verts[i]); const rim = [0, 1].some((w) => a[w] === b[w] && (a[w] === 0 || a[w] === 64)); assert.equal(n, rim ? 1 : 2, k); }
});

test('pavement ends above the ground and paint above the pavement, over a bump and a dip', () => {
  const ground = (x, z) => 0.4 * Math.exp(-((x - 20) ** 2 + (z - 12) ** 2) / 60) - 0.3 * Math.exp(-((x - 45) ** 2 + (z - 40) ** 2) / 80);
  const A = { 'surf.taxiway.p': new Float32Array([0, 0, 64, 0, 64, 64, 0, 64]), 'surf.taxiway.i': new Uint16Array([0, 1, 2, 0, 2, 3]),
    'marks.p': new Float32Array([0, 11.5, 64, 11.5, 64, 12.5, 0, 12.5]), 'marks.i': new Uint16Array([0, 1, 2, 0, 2, 3]), 'marks.c': new Uint8Array([1, 1, 1, 1]), 'marks.e16': new Int16Array([0, 0, 0, 0, 640, 0, 0, 0, 640, 10, 0, 0, 0, 10, 0, 0]) };
  const R = refineAirport(A, ground), s = surfaceIndex(), m = surfaceIndex();
  const put = (ix, p, i, off) => { for (let k = 0; k < i.length; k += 3) { const q = [0, 1, 2].map((w) => [p[2 * i[k + w]], p[2 * i[k + w] + 1]]); ix.add(...q, ...q.map((v) => ground(...v) + off)); } };
  put(s, R['surf.taxiway.p'], R['surf.taxiway.i'], OFF.taxiway); put(m, R['marks.p'], R['marks.i'], OFF.marks);
  for (let x = 1; x < 64; x += 1.3) for (let z = 1; z < 64; z += 1.3) assert.ok(s.at(x, z) > ground(x, z) - 0.005, `${x} ${z}`);
  for (let x = 1; x < 64; x += 0.7) assert.ok(m.at(x, 12) > s.at(x, 12) - 0.005, `paint at ${x}`);
  assert.ok(R['marks.c'].every((c) => c === 1) && R['marks.e16'].length === R['marks.p'].length * 2);
  const { table, bin } = packArrays(R);
  for (const [off, n, t] of Object.values(table)) assert.ok(off % 4 === 0 && off + n * { f32: 4, u32: 4, u16: 2, i16: 2, u8: 1 }[t] <= bin.length);
});

/** The most the paint's edges hang over ground(x, z), m. */
const hanging = (p, i, ground) => {
  let most = 0;
  for (let k = 0; k < i.length; k += 3) for (let e = 0; e < 3; e++) {
    const a = 2 * i[k + e], b = 2 * i[k + (e + 1) % 3], n = Math.ceil(Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1])), ya = ground(p[a], p[a + 1]), yb = ground(p[b], p[b + 1]);
    if (n > 2.5) for (let q = 1; q < n; q++) most = Math.max(most, ya + (yb - ya) * q / n - ground(p[a] + (p[b] - p[a]) * q / n, p[a + 1] + (p[b + 1] - p[a + 1]) * q / n));
  }
  return most;
};

test('paint goes down into a dip, also the slivers without area on its outline', () => {
  const ground = (x) => -2 * Math.exp(-((x - 30) ** 2) / 100);
  // a 64 m line and on its rim a sliver whose middle corner stands in the dip: seen from the side it was a wall 2 m high
  const A = { 'marks.p': new Float32Array([0, 0, 64, 0, 64, 0.3, 0, 0.3, 30, 0]), 'marks.i': new Uint16Array([0, 1, 2, 0, 2, 3, 0, 4, 1]), 'marks.c': new Uint8Array(5).fill(1), 'marks.e16': new Int16Array(20) };
  assert.ok(hanging(A['marks.p'], A['marks.i'], ground) > 1.5);
  const R = refineAirport(A, ground);
  assert.ok(hanging(R['marks.p'], R['marks.i'], ground) < 0.12);
  assert.ok(R['marks.i'].length / 3 < 200);
});

const dir = new URL('../assets/sf/', import.meta.url);
for (const [name, dir, fields] of [['San Francisco', new URL('../assets/sf/', import.meta.url), ['ksfo', 'koak', 'kngz']], ['Istanbul', new URL('../assets/ist/', import.meta.url), ['ltfm', 'ltfj', 'ltba']]])
test(name + ': no ground through runways, taxiways and aprons, no paint in the air', { skip: !fs.existsSync(new URL('airports/' + fields[0] + '.bin', dir)) || !fs.existsSync(new URL('terrain/hz', dir)) }, () => {
  const g = terrainSurface(new URL('terrain', dir).pathname);
  for (const id of fields) {
    const meta = JSON.parse(fs.readFileSync(new URL(`airports/${id}.json`, dir))), raw = fs.readFileSync(new URL(`airports/${id}.bin`, dir)), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), [ox, oz] = meta.origin;
    const arr = (k) => { const [o, n, t] = meta.arrays[k]; return new ({ f32: Float32Array, u16: Uint16Array, u32: Uint32Array })[t](buf, o, n); };
    for (const s of ['taxiway', 'apron', 'runway']) {
      const p = arr(`surf.${s}.p`), i = arr(`surf.${s}.i`); let n = 0, bad = 0;
      for (let k = 0; k < i.length; k += 3) {
        const q = [0, 1, 2].map((w) => [p[2 * i[k + w]] + ox, p[2 * i[k + w] + 1] + oz]), x = (q[0][0] + q[1][0] + q[2][0]) / 3, z = (q[0][1] + q[1][1] + q[2][1]) / 3;
        n++; if (g(x, z) > (g(...q[0]) + g(...q[1]) + g(...q[2])) / 3 + OFF[s] + 0.03) bad++;
      }
      assert.ok(bad <= n * 0.002, `${id} ${s}: ${bad} of ${n}`);
    }
    const over = hanging(arr('marks.p'), arr('marks.i'), (x, z) => g(x + ox, z + oz));
    assert.ok(over < 0.15, `${id}: paint ${over.toFixed(2)} m over the ground`);
  }
});

test("Alameda's pavement ends before the bay and its fence goes round it", { skip: !fs.existsSync(new URL('airports/kngz.bin', dir)) || !fs.existsSync(new URL('terrain/hz', dir)) }, () => {
  const wet = waterMask(new URL('terrain', dir).pathname), meta = JSON.parse(fs.readFileSync(new URL('airports/kngz.json', dir))), raw = fs.readFileSync(new URL('airports/kngz.bin', dir));
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), [ox, oz] = meta.origin, paved = surfaceIndex();
  const arr = (k) => { const [o, n, t] = meta.arrays[k]; return new ({ f32: Float32Array, u16: Uint16Array, u32: Uint32Array })[t](buf, o, n); };
  for (const s of ['shoulder', 'blast', 'taxiway', 'apron', 'runway']) {
    const p = arr(`surf.${s}.p`), i = arr(`surf.${s}.i`), at = (k) => [p[2 * k], p[2 * k + 1]];
    let n = 0; for (let k = 0; k < p.length / 2; k++) if (wet(p[2 * k] + ox, p[2 * k + 1] + oz)) n++;
    assert.equal(n, 0, `${s}: corners in the water`);
    for (let k = 0; k < i.length; k += 3) paved.add(at(i[k]), at(i[k + 1]), at(i[k + 2]), 0, 0, 0);
  }
  let over = 0;
  for (const ring of meta.fence) for (let k = 1; k < ring.length; k++) {
    const [a, b] = [ring[k - 1], ring[k]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 0; d < L; d += 1) if (paved.at(a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L) === 0) over++;
  }
  assert.equal(over, 0, 'metres of fence on the pavement');
});

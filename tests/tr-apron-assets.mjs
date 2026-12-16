// Run on the pre-delta LTBA fixture in a checkout with Türkiye terrain.
// This reads the files in place and builds the new payload in memory.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { apronDelta } from '../tools/geo/tr/apron/build.mjs';
import { refineApron } from '../tools/geo/tr/apron/refine.mjs';
import { loadRegionalTerrain } from './tr-data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const base = 'assets/ist/airports/ltba';
const src = file => readFileSync(new URL('../' + base + file, import.meta.url));
const { files, stats } = apronDelta(root);
const raw = src('.bin'), data = files[base + '.bin'];
const before = JSON.parse(src('.json')), after = JSON.parse(files[base + '.json']);
assert.deepEqual(Object.keys(files).sort(), [base + '.bin', base + '.json']);
assert.deepEqual({ ...after, arrays: before.arrays }, before);
assert.deepEqual(Object.keys(before.arrays), Object.keys(after.arrays));
const stride = { f32: 4, u32: 4, u16: 2, i16: 2, u8: 1 };
const bytes = (buffer, [offset, n, type]) => buffer.subarray(offset, offset + n * stride[type]);
for (const [name, def] of Object.entries(after.arrays)) {
  const [offset, n, type] = def;
  assert.ok(offset % stride[type] === 0 && offset + n * stride[type] <= data.length);
  if (name === 'surf.apron.p' || name === 'surf.apron.i') continue;
  const initial = before.arrays[name];
  assert.deepEqual([n, type], initial.slice(1));
  assert.ok(bytes(raw, initial).equals(bytes(data, def)), name + ' is byte-identical');
}
assert.ok(raw.subarray(0, before.arrays['surf.apron.p'][0]).equals(data.subarray(0, after.arrays['surf.apron.p'][0])));
assert.ok(raw.subarray(before.arrays['marks.p'][0]).equals(data.subarray(after.arrays['marks.p'][0])));
assert.equal(stats.contacts, 263);
assert.ok(stats.transitions < 90 && stats.extraBytes < 45_000);
assert.ok(stats.triangles[1] - stats.triangles[0] < 4500);

function geometry(meta, bin) {
  const read = (type, Constructor) => {
    const [at, n] = meta.arrays['surf.apron.' + type];
    return new Constructor(bin.buffer, bin.byteOffset + at, n);
  };
  const positions = read('p', Float32Array), indices = read('i', Uint16Array);
  const faces = new Set(), edges = new Map(), inverted = [], vertices = new Set();
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    const x = j => positions[j*2], z = j => positions[j*2 + 1];
    const d = ((z(b) - z(a)) * (x(c) - x(a)) - (x(b) - x(a)) * (z(c) - z(a))) / 2;
    assert.ok(Number.isFinite(d) && d !== 0);
    const face = [a, b, c].join(',');
    if (d < 0) inverted.push(face);
    area += Math.abs(d);
    faces.add(face);
    for (const [u, v] of [[a,b], [b,c], [c,a]]) {
      vertices.add(u);
      const edge = [Math.min(u, v), Math.max(u, v)].join(',');
      const e = edges.get(edge) || { length: Math.hypot(x(u) - x(v), z(u) - z(v)), count: 0, dir: 0 };
      e.count++;
      e.dir += u < v ? 1 : -1;
      edges.set(edge, e);
    }
  }
  assert.equal(vertices.size, positions.length / 2);
  const rim = [...edges.values()].filter(e => e.count === 1).reduce((n, e) => n + e.length, 0);
  const irregular = [...edges.entries()].filter(([, e]) => e.count > 2 || (e.count > 1 && e.dir !== 0));
  return { positions, indices, area, rim, inverted, irregular, faces };
}
const old = geometry(before, raw), updated = geometry(after, data);
assert.deepEqual(updated.positions.slice(0, old.positions.length), old.positions);
assert.ok(Math.abs(updated.area - old.area) < .02, 'unchanged footprint area within float packing precision');
assert.ok(Math.abs(updated.rim - old.rim) < .01, 'no new open interior edges');
assert.deepEqual(updated.inverted, old.inverted);
assert.deepEqual(updated.irregular, old.irregular);
assert.equal([...old.faces].filter(f => !updated.faces.has(f)).length, stats.contacts + stats.transitions);

// Exercise the independent regional height paths, including the two places
// where terrain was visible through the old pavement in the inspection view.
const { fly } = loadRegionalTerrain(), origin = after.origin;
function gap({ positions: p, indices: t }, x, z) {
  const point = i => [origin[0] + p[2*i], origin[1] + p[2*i + 1]];
  for (let i = 0; i < t.length; i += 3) {
    const [x0, z0] = point(t[i]), [x1, z1] = point(t[i+1]), [x2, z2] = point(t[i+2]);
    const d = (x1-x0)*(z2-z0) - (x2-x0)*(z1-z0);
    const u = ((x-x0)*(z2-z0) - (x2-x0)*(z-z0)) / d;
    const v = ((x1-x0)*(z-z0) - (x-x0)*(z1-z0)) / d;
    if (u >= 0 && v >= 0 && u + v <= 1)
      return (1-u-v)*fly(x0,z0) + u*fly(x1,z1) + v*fly(x2,z2) + .05 - fly(x,z);
  }
  throw new Error('Missing apron at recorded location');
}
for (const point of [[-14487.88, 3854.51], [-14506.37, 3821.61]]) {
  assert.ok(gap(old, ...point) < -.06);
  assert.ok(gap(updated, ...point) >= 0);
}
const repeat = refineApron({ ...updated, origin, step: 8, sample: fly });
assert.equal(repeat.contacts, 0);
assert.deepEqual(repeat.indices, updated.indices);
assert.deepEqual(repeat.positions, updated.positions);
console.log('PASS LTBA apron continuity and terrain clearance, runway / taxiway / markings / lights unchanged', stats);

// The tanker's fields (src/refuel/bases.js) against the airport data: every taxi route from every possible landing roll
// keeps its wheels on pavement and its wing clear of buildings, masts, towers and parked aircraft.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { BASES, chooseBase, openBases, taxiRoute } from '../src/refuel/bases.js';
import { taxiLine } from '../src/refuel/taxi.js';
import spec from '../src/refuel/kc135-spec.js';

const file = (p) => new URL('../' + p, import.meta.url);
const read = (p) => JSON.parse(readFileSync(file(p), 'utf8'));
const HALF = spec.span / 2, TRACK = Math.abs(spec.contacts[1].position.x) + 0.6;
const DATA = { KNGZ: 'sf', LTBL: 'tr', LTAG: 'tr', LTBA: 'ist', LTAC: 'tr' };
const SIZE = { fighter: 8, narrow: 19, wide: 33, ga: 7, heli: 9, trainer: 7, transport: 21 };

// ---- which field
const maps = Object.fromEntries(['sf', 'ist', 'tr'].map((m) => [m, read(`data/${m}/runways.json`)]));
assert.deepEqual(openBases(maps.sf).map((b) => b.icao), ['KNGZ']);
assert.deepEqual(openBases(maps.ist).map((b) => b.icao), ['LTBA']);
assert.deepEqual(openBases(maps.tr).map((b) => b.icao).sort(), ['LTAC', 'LTAG', 'LTBA', 'LTBL']);
assert.equal(chooseBase(maps.sf, 20000, -20000).icao, 'KNGZ');
assert.equal(chooseBase(maps.ist, 0, 0).icao, 'LTBA');
assert.equal(chooseBase(maps.tr, -160000, 250000).icao, 'LTBL', 'İzmir: the military field');
assert.equal(chooseBase(maps.tr, 0, 0).icao, 'LTBA', 'İstanbul: Çiğli is some 330 km away');
assert.equal(chooseBase(maps.tr, 340000, 60000).icao, 'LTAC');
assert.equal(chooseBase(maps.tr, 570000, 470000).icao, 'LTAG', 'Adana: the tankers\' own base');

// ---- the pavement and what stands on it
function pavement(id) {
  const base = `assets/${DATA[id]}/airports/${id.toLowerCase()}`;
  if (!existsSync(file(base + '.json'))) return null;
  const j = read(base + '.json'), b = readFileSync(file(base + '.bin'));
  const arr = (k) => { const [o, n, t] = j.arrays[k], T = { f32: Float32Array, u16: Uint16Array, u32: Uint32Array }[t]; return new T(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * T.BYTES_PER_ELEMENT)); };
  const cell = 40, grid = new Map();
  for (const k of ['runway', 'taxiway', 'apron', 'shoulder']) {
    if (!j.arrays[`surf.${k}.p`]) continue;
    const p = arr(`surf.${k}.p`), i = arr(`surf.${k}.i`);
    for (let n = 0; n < i.length; n += 3) {
      const t = [0, 1, 2].flatMap((m) => [p[i[n + m] * 2], p[i[n + m] * 2 + 1]]);
      const x0 = Math.min(t[0], t[2], t[4]), x1 = Math.max(t[0], t[2], t[4]), z0 = Math.min(t[1], t[3], t[5]), z1 = Math.max(t[1], t[3], t[5]);
      for (let a = Math.floor(x0 / cell); a <= Math.floor(x1 / cell); a++) for (let c = Math.floor(z0 / cell); c <= Math.floor(z1 / cell); c++) {
        const key = a + ',' + c; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(t);
      }
    }
  }
  const on = (x, z) => (grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) || []).some((t) => {
    const e = (a, b, c, d) => (c - a) * (z - b) - (d - b) * (x - a);
    const p = e(t[0], t[1], t[2], t[3]), q = e(t[2], t[3], t[4], t[5]), r = e(t[4], t[5], t[0], t[1]);
    return (p >= -1e-3 && q >= -1e-3 && r >= -1e-3) || (p <= 1e-3 && q <= 1e-3 && r <= 1e-3);
  });
  const things = [];
  for (const s of j.stands) if (s.occ) things.push({ x: s.x, z: s.z, r: SIZE[s.cls] ?? 20, name: `stand ${s.ref} (${s.cls})` });
  for (const p of j.props) if (p.t === 'floodlight') things.push({ x: p.x, z: p.z, r: 0.6, name: 'light mast' });
  for (const s of j.structures) if (s.collide) things.push({ x: s.collide[0], z: s.collide[1], r: s.collide[2], name: s.name || s.kind });
  return { on, things, buildings: j.buildings, origin: j.origin };
}
function toPolygon(x, z, poly) {
  let d = Infinity, inside = false;
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const [ax, az] = poly[k], [bx, bz] = poly[i], L = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = L ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L)) : 0;
    d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside ? 0 : d;
}

let checked = 0;
for (const id of Object.keys(BASES)) {
  const field = pavement(id);
  if (!field) { console.log(id, 'airport data not present, skipped'); continue; }
  const base = openBases(maps[DATA[id]]).find((b) => b.icao === id), L = base.ref.length / 2;
  assert.ok(base.ends.length === 2 && base.ref.length > 2400, id + ': runway long enough both ways');
  const seen = new Set();
  let least = Infinity, name = '';
  for (const dir of [1, -1]) for (let s = -L + 700; s <= L - 120; s += 50) {
    const way = taxiRoute(base, s * dir, dir, 60);
    const key = way.ids.join('>') + (way.points.length > way.ids.length ? ' (turning back)' : '');
    if (seen.has(key + dir)) continue; seen.add(key + dir);
    const start = base.at(s * dir, 0), near = base.at((s + 40) * dir, 0);
    const line = taxiLine([start, near, ...way.points]);
    for (let i = 0; i < line.n; i++) {
      const x = line.x[i] - field.origin[0], z = line.z[i] - field.origin[1];
      const a = Math.max(0, i - 1), b = Math.min(line.n - 1, i + 1), l = Math.hypot(line.x[b] - line.x[a], line.z[b] - line.z[a]);
      const nx = -(line.z[b] - line.z[a]) / l, nz = (line.x[b] - line.x[a]) / l;
      for (const o of [-TRACK, 0, TRACK]) assert.ok(field.on(x + nx * o, z + nz * o), `${id} ${key}: wheels off the pavement at local ${x.toFixed(0)}, ${z.toFixed(0)} (${o.toFixed(1)} m)`);
      for (const t of field.things) { const d = Math.hypot(t.x - x, t.z - z) - t.r; if (d < least) { least = d; name = t.name; } }
      for (const q of field.buildings) { const d = toPolygon(x, z, q.poly); if (d < least) { least = d; name = q.name || q.kind; } }
    }
    checked++;
    // it turns no tighter than the aircraft can and arrives lined up with the last leg
    assert.ok(line.length < 5200 && line.v[line.n - 1] === 0);
  }
  assert.ok(least > HALF + 2, `${id}: the wing passes ${(least - HALF).toFixed(1)} m from ${name}`);
  console.log(`${id}: ${seen.size} routes on pavement, nearest obstacle ${name} ${(least - HALF).toFixed(1)} m past the wing tip`);
}
console.log(`refuel-base: ${checked} taxi routes ok`);

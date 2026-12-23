// tools/geo/city_shapes.mjs + city_towers_sf.json: every tower gives clean geometry on every level and the right collision.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TileMesh, addBuilding, area, simplify, solidsOf } from '../tools/geo/city_shapes.mjs';
import { addSolids, emptyRaster, trisWithin } from '../tools/geo/city_patch.mjs';

const { towers } = JSON.parse(fs.readFileSync(new URL('../tools/geo/city_towers_sf.json', import.meta.url), 'utf8'));
const names = ['glass_blue', 'glass_dark', 'glass_green', 'office_concrete', 'blank_stucco', 'hvac', 'gf_lobby', 'roof_gravel', 'roof_metal', 'piers_light', 'grid_precast', 'ribbon_light', 'glass_sky', 'glass_res', 'deco_stone'];
const layers = names.map((name, index) => ({ name, index, W: 6, H: 8, floors: name.startsWith('roof') ? 0 : 2 }));
const mesh = (b, level) => { const m = new TileMesh(layers); addBuilding(m, b, level); return m; };
const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

test('every tower: finite numbers, unit normals, its own height, on all four levels', () => {
  assert.ok(towers.length >= 90);
  for (const t of towers) for (const level of [0, 1, 2, 3]) {
    const m = mesh(t, level), roof = Math.max(...t.parts.filter((p) => Math.abs(area(p.r)) > 180).map((p) => p.z1));
    let y = -1e9;
    for (let v = 0; v < m.P.length; v += 3) { y = Math.max(y, m.P[v + 1]); assert.ok(Math.abs(Math.hypot(m.N[v], m.N[v + 1], m.N[v + 2]) - 1) < 1e-6, t.id); }
    if (level < 2) assert.ok(y >= roof - 1.2, `${t.id} L${level}: ${y} < ${roof}`);
    else assert.ok(y > t.h * 0.85, `${t.id} L${level}: ${y}, roof at ${t.h}`);
    assert.ok(m.I.length > 0 && Math.max(...m.I) < m.P.length / 3);
  }
});

test('walls look outwards, roofs look up', () => {
  const m = mesh({ id: 'a', parts: [{ r: box(-10, -10, 10, 10), z0: 0, z1: 50, s: 'grid_precast', t: [1, 1, 1] }] }, 1);
  for (let k = 0; k < m.I.length; k += 3) {
    const v = m.I[k] * 3, c = [0, 1, 2].map((q) => m.I[k + q] * 3).reduce((a, q) => [a[0] + m.P[q] / 3, a[1] + m.P[q + 2] / 3], [0, 0]);
    if (Math.abs(m.N[v + 1]) > 0.9) assert.ok(m.N[v + 1] > 0); else assert.ok(m.N[v] * c[0] + m.N[v + 2] * c[1] > 0);
  }
});

test('a tier without height is left out and cannot spoil the texture coordinates', () => {
  const m = mesh({ id: 'a', parts: [{ r: box(-10, -10, 10, 10), z0: 0, z1: 50, s: 'grid_precast', t: [1, 1, 1] }, { r: box(-9, -9, 9, 9), z0: 50, z1: 50, s: 'grid_precast', t: [1, 1, 1] }] }, 0);
  assert.ok(m.UV.every(Number.isFinite));
  assert.throws(() => mesh({ id: 'bad', parts: [{ r: box(-10, -10, 10, 10), z0: 0, z1: 50, s: 'grid_precast', t: [1, NaN, 1] }] }, 0), /not finite/);
});

test('simplify keeps the plan area', () => {
  for (const t of towers) for (const p of t.parts) assert.ok(Math.abs(area(simplify(p.r, 0.8)) - area(p.r)) < Math.max(16, Math.abs(area(p.r)) * 0.08), t.id);
});

test('collision: the raster holds the tallest tier above every cell', () => {
  const b = { x: 100, z: 100, parts: [{ r: box(-40, -40, 40, 40), z0: 0, z1: 14 }, { r: box(-12, -12, 12, 12), z0: 14, z1: 120 }] };
  const r = addSolids(emptyRaster(0, 0, 125, 4), solidsOf(b).map((s) => ({ ...s, x: b.x, z: b.z }))), n = r.readUInt32LE(12);
  const top = (x, z) => { const v = r.readUInt16LE(24 + n * 12 + (Math.floor(z / 4) * 125 + Math.floor(x / 4)) * 2); return v ? r.readFloatLE(24 + (v - 1) * 12 + 8) : 0; };
  assert.equal(n, 2);
  assert.equal(top(100, 100), 120); assert.equal(top(130, 100), 14); assert.equal(top(150, 100), 0); assert.equal(top(100, 200), 0);
});

test('far blocks: only the triangles inside the outline and at its height go', () => {
  const P = [0, 0, 0, 10, 0, 0, 0, 100, 0, /* neighbour, same wall, lower */ 0, 0, 0, 10, 0, 0, 0, 20, 0, /* same height, outside */ 40, 0, 0, 50, 0, 0, 40, 100, 0];
  assert.deepEqual(trisWithin({ P, I: [0, 1, 2, 3, 4, 5, 6, 7, 8] }, [box(-5, -5, 15, 5)], 90, 110), [0]);
});

test('every named tower reaches its published height, and none stands twice', () => {
  const { towers } = JSON.parse(fs.readFileSync(new URL('../tools/geo/city_towers_sf.json', import.meta.url), 'utf8')), at = new Set();
  for (const t of towers) {
    const top = Math.max(...t.parts.map((p) => p.z1), ...(t.beams || []).flatMap((b) => [b.a[2], b.b[2]]));
    assert.ok(top > t.h - 1 && top < t.h + 6, `${t.id}: ${top} m for ${t.h} m`);   // (a plant room stands up to 5 m above the roof)
    const k = `${Math.round(t.x)},${Math.round(t.z)}`;
    assert.ok(!at.has(k), `${t.id} on another tower`);
    at.add(k);
  }
});

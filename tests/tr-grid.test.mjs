// The grid of the Türkiye map from Edirne to the eastern border and Cyprus: projection, compass, scale, tile addresses.
import assert from 'node:assert/strict';
import { createUtm } from '../src/maps/utm.js';
import { gridVariation, gridScale, groundDistance, terrainInset } from '../src/maps/tr-grid.js';
import { terrainKey } from '../src/world-sf/terrain-address.js';

const utm = createUtm('EPSG:32635');
const E0 = 665970.929, N0 = 4543471.274;
// lon, lat, easting, northing and convergence from PROJ; declination from NOAA's WMM2025 for 2027.0 (tools/geo/tr/variation.py)
const places = [
  ['Galata', 28.974167, 41.025556, 665970.9291, 4543471.2739, 1.2961, 6.092],
  ['Edirne', 26.5557, 41.6771, 463018.6518, 4614021.3621, -0.2954, 5.964],
  ['Ankara', 32.8537, 39.9208, 1000401.2494, 4435402.1104, 3.7643, 6.179],
  ['Izmir', 27.1287, 38.4189, 511234.9406, 4252302.3482, 0.0800, 5.533],
  ['Ercan', 33.4961, 35.1547, 1092091.6064, 3909574.2474, 3.7513, 5.417],
  ['Trabzon', 39.7897, 40.9951, 1576917.5529, 4617773.1840, 8.4708, 6.708],
  ['Igdir', 43.8767, 39.9766, 1944531.5935, 4564046.1094, 11.0317, 6.468],
  ['Yuksekova', 44.2333, 37.5497, 2027975.8989, 4298349.7567, 10.7077, 5.798],
  ['Dilucu', 44.8167, 39.6583, 2032702.2417, 4544671.3028, 11.5939, 6.368],
];
for (const [name, lon, lat, e, n, convergence, declination] of places) {
  const p = utm.fwd(lon, lat), q = utm.inv(e, n);
  assert.ok(Math.hypot(p[0] - e, p[1] - n) < 0.002, `${name}: ${Math.hypot(p[0] - e, p[1] - n)} m from PROJ`);
  assert.ok(Math.hypot((q.lon - lon) * 88000, (q.lat - lat) * 111000) < 0.002, `${name}: inverse`);
  const v = gridVariation(e - E0, N0 - n);
  assert.ok(Math.abs(v - (declination - convergence)) < 0.02, `${name}: compass ${v}`);
}

// A line due (true) north, read on the grid: its heading is −convergence and its length the scale.
for (const [name, lon, lat, , , convergence] of places) {
  const a = utm.fwd(lon, lat - 0.005), b = utm.fwd(lon, lat + 0.005), dx = b[0] - a[0], dn = b[1] - a[1];
  assert.ok(Math.abs(Math.atan2(dx, dn) * 180 / Math.PI + convergence) < 0.01, `${name}: north on the grid`);
  const p = lat * Math.PI / 180, e2 = 0.00669438, metres = 6378137 * (1 - e2) / (1 - e2 * Math.sin(p) ** 2) ** 1.5 * 0.01 * Math.PI / 180;
  const scale = Math.hypot(dx, dn) / metres;
  assert.ok(Math.abs(scale / gridScale((a[0] + b[0]) / 2 - E0) - 1) < 4e-4, `${name}: scale ${scale}`);
}

// Tiles keep the numbers they had before the root grew: a file's level L is the tree's level L + 1.
const root = { x: -325632, z: -335872, size: 2097152 };
const s = root.size / 2 ** terrainInset.level;
assert.equal(s, 131072);
assert.equal(root.x + terrainInset.i * s, -63488);
assert.equal(root.z + terrainInset.j * s, -73728);
for (const [name, , , e, n] of places) {
  const x = e - E0, z = N0 - n;
  assert.ok(x > root.x && x < root.x + root.size && z > root.z && z < root.z + root.size, `${name} lies inside the root`);
}
const seen = new Set();
for (let L = 0; L <= 12; L++) for (const i of [0, 1, 2 ** L - 1]) for (const j of [0, 2 ** L - 1]) if (i < 2 ** L) seen.add(terrainKey(L, i, j) + ':' + L + ':' + i + ':' + j);
assert.equal(new Set([...seen].map((k) => k.split(':')[0])).size, seen.size, 'every tile address has its own key');

// Vertices and uniforms are float32: the coarsest step on the map stays below a wheel's width.
assert.ok(Math.fround(1366500.0625) - Math.fround(1366500) <= 0.125);
console.log('PASS Türkiye grid: PROJ within 2 mm, compass within 0.02°, scale and tile addresses out to the eastern border');

// distances shown between fields: the great circle, not the grid's longer line
{
  const rad = Math.PI / 180, R = 6371008.8, [e0, n0] = utm.fwd(28.974167, 41.025556);
  const at = ([lon, lat]) => { const [e, n] = utm.fwd(lon, lat); return { x: e - e0, z: n0 - n }; };
  const sphere = ([a, b], [c, d]) => 2 * R * Math.asin(Math.sqrt(Math.sin((d - b) * rad / 2) ** 2 + Math.cos(b * rad) * Math.cos(d * rad) * Math.sin((c - a) * rad / 2) ** 2));
  for (const [from, to] of [[[26.56, 41.68], [43.88, 39.98]], [[39.79, 40.99], [33.50, 35.15]], [[28.74, 41.26], [32.99, 40.13]], [[43.33, 38.47], [44.23, 37.55]]]) {
    const got = groundDistance(at(from), at(to)), want = sphere(from, to);
    assert.ok(Math.abs(got / want - 1) < 4e-3, `${from} ${to}: ${got} ${want}`);   // (the sphere itself is 0.3 % off the ellipsoid)
  }
  console.log('PASS distances between places are those on the ground');
}

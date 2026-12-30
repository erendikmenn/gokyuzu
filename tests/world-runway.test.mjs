// node tests/world-runway.test.mjs [--snapshot]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import wide from '../src/aircraft/a350/spec.js';
import spec from '../src/aircraft/a320neo/spec.js';
import { runwayEnds, approachGeometry } from '../src/flight/fixedwing-autopilot.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { searchAirports } from '../src/maps/world/catalog.js';
import { chooseStrip } from '../src/maps/world/runway.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const a = { lat: 0, lon: 179.985 }, b = { lat: 0, lon: -179.985 };
const r = { a, b, aIdent: '08', bIdent: '26', geometry: 'precise', widthM: 45, lengthM: 3340,
  surface: 'ASP', lengthSource: 'reported' };
const f = { ...a, id: 'TEST', type: 'medium_airport', elevationM: 0, runways: [r] };
const choose = (change = {}, field = {}) => chooseStrip({ ...f, runways: [{ ...r, ...change }], ...field }, spec);
assert.ok(chooseStrip(f, wide).strip);
assert.match(chooseStrip({ ...f, runways: [{ ...r, widthM: 44.9 }] }, wide).reason, /45 m/);
assert.ok(choose({ widthM: 40 }).strip);
assert.ok(chooseStrip({ ...f, runways: [{ ...r, lengthM: 1800 }] }, wide).reason);
const { strip } = choose();
const { ends, length, world } = strip;
near(length, 6378137 * Math.sin(.03 * Math.PI / 180));
near(ends[0].headingTrue, 90);
near(ends[1].headingTrue, 270);
near(ends[1].x, length);
near(ends[1].z, 0);
assert.equal(strip.elevation, 0);
assert.equal(strip.runwayHeight, false);
assert.equal(choose({ elevationM: -6 }, { elevationM: null }).strip.elevation, -6);
assert.equal(choose({ elevationM: 44 }).strip.runwayHeight, true);
const [approach, back] = runwayEnds(world.runways);
near(approach.aimX, 300);
near(back.aimX, length - 300);
near(approachGeometry(approach, -1700, 9).gsAlt, 2000 * Math.tan(Math.PI / 60));
for (const [s, right, paved, patch] of [[0, 0, true, true], [55, 22.49, true, true],
  [100, -22.51, false, true], [length + 1, 0, false, true], [-301, 0, false, false], [100, 125, false, false]]) {
  const { x, z } = strip.at(s, right);
  near(strip.station(x, z), s);
  near(strip.offset(x, z), right);
  assert.equal(world.isOnRunway(x, z), paved);
  assert.equal(strip.inside(x, z), patch);
  assert.equal(world.getGroundHeight(x, z) === 0, patch);
}
for (const change of [{ geometry: 'estimated' }, { estimatedEnd: 'a' }, { geometry: 'unknown' }, { b: a },
  { a: null }, { widthM: null }, { widthM: 25 }, { lengthM: 8000 }, { lengthSource: 'endpoints' },
  { aIdent: null }, { surface: 'WATER' }, { surface: ['ASP'] }, { elevationM: Infinity }]) {
  assert.ok(choose(change).reason, JSON.stringify(change));
}
for (const field of [{ type: 'heliport' }, { type: 'seaplane_base' }, { elevationM: null }, { elevationM: NaN }, { runways: null },
  { runways: [], unlocated: [r] }]) assert.ok(choose({}, field).reason);
assert.match(choose({ lengthM: 1669, b: { lat: 0, lon: 180 } }).reason, /kısa/);
// Northbound near the equator: 2,302 m on the directory sphere, only 2,289 m in the tangent frame.
assert.match(choose({ lengthM: 2302, b: { lat: .0207, lon: a.lon } }).reason, /kısa/);
console.log('PASS  date line, WGS84 axes, bounded patch, glide geometry, elevation and exclusions');

if (process.argv.includes('--snapshot')) {
  const db = createWorldAirports({ baseURL: '.cache/world-airports',
    loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
  for (const [id, name, metres, bearing, elevation] of [
    ['LTFM', '17R', 4098.59, 179.064, 99.06], ['KJFK', '04R', 2555.71, 30.651, 3.962],
    ['RJTT', '16L', 3360.21, 149.900, 10.668], ['YSSY', '16R', 3963.25, 167.808, 6.401],
    ['LTCG', '11', 2632.61, 112.041, 31.699],
  ]) {
    const [field] = await searchAirports(id, db);
    const { strip } = chooseStrip(field, spec);
    assert.equal(strip.field, field);
    assert.equal(field.source, 'OurAirports');
    assert.equal(strip.ends[0].ident, name);
    near(strip.length, metres, .01);
    near(strip.ends[0].headingTrue, bearing, .001);
    near(strip.elevation, elevation);
    for (const s of [0, strip.length]) for (const side of [-1, 1]) {
      const corner = strip.at(s, side * strip.width / 2);
      assert.ok(strip.world.isOnRunway(corner.x, corner.z));
      const outside = strip.at(s, side * (strip.width / 2 + .001));
      assert.ok(!strip.world.isOnRunway(outside.x, outside.z));
    }
    const p = strip.at(55, -4);
    near(strip.station(p.x, p.z), 55);
    near(strip.offset(p.x, p.z), -4);
    console.log('PASS ', id, name, metres, bearing);
  }
  for (const code of ['EGLC', 'LTFD']) assert.ok(chooseStrip((await searchAirports(code, db))[0], spec).reason);
}

// WORLD field selection with real game specs and a synthetic runway crossing 180 degrees.
import assert from 'node:assert/strict';
import airliner from '../src/aircraft/a320neo/spec.js';
import fighter from '../src/aircraft/f16/spec.js';
import f22 from '../src/aircraft/f22/spec.js';
import helicopter from '../src/aircraft/uh60/spec.js';
import { RUNWAY_NEED } from '../src/maps/tr-fields.js';
import { distanceM, runwayStart, runwaySuitability } from '../src/maps/world-airports/index.js';

const strip = { id: '1', aIdent: '09', bIdent: '27', geometry: 'precise', lengthSource: 'reported', surface: 'ASP',
  a: { lat: 0, lon: 179.9998 }, b: { lat: 0, lon: -179.9777 }, lengthM: 2500, widthM: 45 };
const airport = { id: 'XX', elevationM: 0, runways: [strip] };
const withStrip = edits => ({ ...airport, runways: [{ ...strip, ...edits }] });
for (const spec of [airliner, fighter]) {
  const lengthM = RUNWAY_NEED[spec.category];
  assert.equal(runwaySuitability(withStrip({ lengthM }), { spec }).status, 'ok');
  const short = runwaySuitability(withStrip({ lengthM: lengthM - 1 }), spec);
  assert.equal(short.status, 'short');
  assert.match(short.warnings[0], /Pist kısa/);
}
for (const surface of ['PEM', 'pem', 'CONC/ASP', 'Asphalt']) {
  assert.equal(runwaySuitability(withStrip({ surface }), airliner).status, 'ok', surface);
  assert.ok(runwayStart(withStrip({ surface }), airliner));
}
for (const surface of ['PEMM', 'OTHER', 'GRASS', null]) {
  assert.equal(runwaySuitability(withStrip({ surface }), airliner).status, 'warning', surface);
}
assert.equal(runwaySuitability(withStrip({ widthM: 25 }), airliner).status, 'warning');
assert.equal(runwaySuitability(withStrip({ widthM: 25 }), fighter).status, 'ok');
for (const spec of [airliner, f22]) {
  assert.equal(runwaySuitability(withStrip({ widthM: spec.span }), spec.category).status, 'ok');
  assert.equal(runwayStart(withStrip({ widthM: spec.span - 0.1 }), spec.category), null);
}
assert.equal(runwaySuitability(withStrip({ widthM: 12 }), fighter).status, 'ok');
assert.equal(runwaySuitability(withStrip({ b: { lat: 0, lon: -179.99 } }), fighter).status, 'short');
assert.equal(runwaySuitability({ ...airport, runways: [] }, helicopter).status, 'not-required');
assert.equal(runwaySuitability(airport, 'unknown').status, 'unknown');
assert.equal(runwaySuitability(null, null).status, 'unknown');
assert.match(runwaySuitability({ ...airport, runways: [], unlocated: [{}] }, fighter).warnings[0], /belirsiz/);
const unknown = { ...airport, runways: [], unlocated: [{ lengthM: 2000 }] };
assert.equal(runwaySuitability(unknown, fighter).warnings.length, 1);
assert.match(runwaySuitability(unknown, airliner).warnings[1], /kısa/);
assert.equal(runwayStart(unknown, fighter), null);
console.log('PASS  category lengths, span, actual separation, helicopter and unknown data');

for (const edits of [{ geometry: 'estimated' }, { geometry: 'unknown' }, { widthM: null }, { surface: 'TURF' },
  { surface: null }, { lengthSource: 'endpoints' }, { lengthM: null }, { a: null }, { b: strip.a }]) {
  assert.ok(runwaySuitability(withStrip(edits), fighter).warnings.length);
  assert.equal(runwayStart(withStrip(edits), fighter), null);
}
assert.equal(runwayStart({ ...airport, elevationM: null }, airliner), null);
const options = { ...airport, runways: [{ ...strip, id: '2', widthM: 8, lengthM: 2600 }, strip] };
assert.equal(runwaySuitability(options, airliner).runway.id, '1');
assert.equal(runwayStart(options, helicopter), null);
console.log('PASS  only a complete, adequate strip can supply a fixed-wing start');

const east = runwayStart(airport, fighter), west = runwayStart(airport, airliner, 'b');
assert.ok(east.lon < -179 && Math.abs(distanceM(east, strip.a) - 55) < 0.001);
assert.ok(Math.abs(distanceM(west, strip.b) - 55) < 0.001);
assert.deepEqual([east.headingDeg, east.endIdent, west.headingDeg, west.endIdent], [90, '09', 270, '27']);
assert.throws(() => runwayStart(airport, airliner, 'c'), RangeError);
console.log('PASS  reciprocal geographic starts across the date line');

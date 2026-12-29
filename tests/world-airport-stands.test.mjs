// Offline. --assets also checks the painted nose-wheel marks in the regional pack.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gatePositions } from '../data/world/airfield-gates.js';
import { distanceM } from '../src/maps/world-airports/geo.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { worldGate } from '../src/maps/world/game-gate.js';

// International terminal. Departure must back west, away from the pier.
assert.deepEqual(gatePositions.KLAX?.slice(0, 2), ['156', true]);
const [, , stopLon, stopLat, leadLon, leadLat] = gatePositions.KLAX;
assert.ok(distanceM({lon:-118.4103558,lat:33.9394545},{lon:stopLon,lat:stopLat}) < 1);
assert.ok(leadLon < stopLon && leadLat < stopLat && distanceM(
  {lon:stopLon,lat:stopLat}, {lon:leadLon,lat:leadLat}) > 100);

// EHAM APDC-1, 26 NOV 2026. The OSM way runs out of stand E20.
assert.deepEqual(gatePositions.EHAM.slice(0,2),['E20',true]);
const [, , sx, sy, tx, ty]=gatePositions.EHAM;
assert.ok(distanceM({lat:52+18/60+46.73/3600,lon:4+46/60+8.10/3600},{lat:sy,lon:sx})<1.4);
assert.ok(tx>sx && ty<sy,'push towards A13, not the terminal');

// DHMİ AD 2 LTBJ PRKG-A, 24 DEC 26. The INS reference and the end
// of the painted lead-in on OSM way 739787824 are 1.78 m apart.
const ins = { lat: 38 + 17 / 60 + 23.46 / 3600, lon: 27 + 9 / 60 + 3.65 / 3600 };
assert.deepEqual(gatePositions.LTBJ?.slice(0, 2), ['42', true]);
const [, , lon, lat] = gatePositions.LTBJ;
assert.ok(distanceM(ins, { lon, lat }) < 2);
// DHMİ AD 2 LTBU PRKG-1, 26 NOV 26. 6A is a wide stand on apron 1,
// between the two narrow positions 6 and 7. There is no bridge.
const corlu = { lat: 41 + 7 / 60 + 41.34 / 3600, lon: 27 + 54 / 60 + 33.94 / 3600 };
assert.deepEqual(gatePositions.LTBU?.slice(0, 2), ['6A', false]);
// LTCL PRKG 03/26. Enter from A on the west, park parallel to 06/24,
// leave via B. The generic stand facing towards the terminal is off-axis.
const siirt = { lat: 37 + 58 / 60 + 42.48 / 3600, lon: 41 + 50 / 60 + 30.05 / 3600 };

// LTAC PRKG-2. The old regional "16" is 116 on apron 1. Today's 16
// appears on PRKG-1, over 1.6 km from that bridge.
assert.deepEqual(gatePositions.LTAC.slice(0, 2), ['116', true]);
assert.ok(distanceM({ lat: 40.1166056, lon: 32.9936694 },
  { lat: gatePositions.LTAC[3], lon: gatePositions.LTAC[2] }) < 4);

// Check the published apron as well as the number. Çanakkale has two 1s.
for (const [icao, ref, lat, lon, tolerance] of [
  ['LCEN', '109', 35 + 9 / 60 + .72 / 3600, 33 + 30 / 60 + 3.36 / 3600, .01],
  ['LTAL', '2', 41.3167889, 33.7995389, .02],
  ['LTAI', '233', 36.8985444, 30.79785, 2],
  ['LTAN', '7', 37.9859833, 32.5758972, 6],
  ['LTFG', '6', 36.2979861, 32.3043306, 2],
  ['LTBH', '1', 40.1385028, 26.4238528, 7],
  ['LTBR', '5', 40.2558528, 29.5439444, 6],
  ['LTCM', '3', 42.0191111, 35.07855, 3],
  ['LTCU', '2', 38.85935, 40.5906389, 7],
]) {
  const [number, bridge, x, y] = gatePositions[icao];
  assert.deepEqual([number, bridge], [ref, false], icao);
  assert.ok(distanceM({ lat, lon }, { lat: y, lon: x }) < tolerance, icao);
}

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const grid = regionalGrid(read('data/tr/region.json'));
const utm = { fwd(lon, lat) {
  const { x, z } = grid.position({ lon, lat });
  return [x, -z];
} };
const fields = read('data/tr/runways.json').airports;
for (const icao of ['LCEN', 'LTAC', 'LTAL', 'LTBJ', 'LTBU', 'LTCL', 'LTCT', 'LTCV', 'LTDA', 'LTDB', 'LTFD', 'LTBH', 'LTBR', 'LTCM', 'LTCU']) {
  const field = fields.find(f => f.icao === icao);
  const gate = worldGate(field, utm);
  assert.ok(gate?.mapped, icao);
  if (icao === 'LCEN') {
    // OSM 1301298736. The tow starts northeast towards the apron line.
    const [, , lon, lat, backLon, backLat] = gatePositions.LCEN;
    const [x, north] = freeGrid({ lon, lat }).fwd(backLon, backLat);
    assert.equal(gate.label, 'Park 109');
    assert.ok(Math.abs(Math.atan2(x, north) * 180 / Math.PI - 21.76) < .05);
  }
  if (icao === 'LTBJ') {
    assert.equal(gate.label, 'Kapı 42');
    assert.ok(Math.abs(gate.headingDeg - 255.6) < .1);
    assert.ok(distanceM(ins, grid.point(gate.stop.x, gate.stop.z)) < 2);
  }
  if (icao === 'LTBU') {
    assert.equal(gate.label, 'Park 6A');
    assert.ok(Math.abs(gate.headingDeg - 137.7) < .1);
    assert.ok(distanceM(corlu, grid.point(gate.stop.x, gate.stop.z)) < 3);
  }
  if (icao === 'LTCL') {
    assert.equal(gate.label, 'Park 1');
    assert.ok(distanceM(siirt, grid.point(gate.stop.x, gate.stop.z)) < .01);
    assert.ok(Math.abs(gate.headingDeg - field.runways[0].ends[0].headingTrue) < .01);
  }
  if (icao === 'LTCU') {
    const [, , lon, lat, backLon, backLat] = gatePositions.LTCU;
    const [x, north] = freeGrid({ lon, lat }).fwd(backLon, backLat);
    const course = (Math.atan2(-x, -north) * 180 / Math.PI + 360) % 360;
    assert.ok(Math.abs(course - 254.85) < .05, 'LTCU apron A stand 2 inbound line');
  }
  if (!process.argv.includes('--assets')) continue;
  const { origin, stands, jetbridges } = read('assets/tr/airports/' + icao.toLowerCase() + '.json');
  const matches = stands.filter(s => Math.hypot(origin[0] + s.x - gate.stop.x, origin[1] + s.z - gate.stop.z) < .02);
  assert.equal(matches.length, 1, icao);
  const [s] = matches;
  if (!['LCEN', 'LTCL', 'LTCU'].includes(icao)) assert.ok(Math.abs(s.h - gate.headingDeg) < .1, icao);
  if (icao === 'LTBJ') {
    assert.ok(s.jb && s.cls === 'wide');
    assert.ok(jetbridges.some(j => j.sp?.[0] === s.x && j.sp[1] === s.z && !j.fixed && !j.occ));
  } else if (icao === 'LTAC') {
    assert.ok(s.jb && s.cls === 'wide' && s.ref === '16');
    assert.equal(gate.label, 'Kapı 116');
  } else if (icao === 'LTBU') assert.ok(!s.jb && s.cls === 'wide');
  else assert.equal(s.ref, gate.id, icao);
}
console.log('PASS  surveyed Türkiye parking positions including İzmir 42, Çorlu 6A and Siirt 1');

// node tests/world-continuous.test.mjs [--snapshot]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import spec from '../src/aircraft/a350/spec.js';
import { wrap180 } from '../src/flight/fixedwing-util.js';
import { createWorldAirports, distanceM } from '../src/maps/world-airports/index.js';
import { searchAirports } from '../src/maps/world/catalog.js';
import { createContinuous } from '../src/maps/world/continuous.js';
import { greatCircle } from '../src/maps/world/geo.js';

function field(id, lat, lon, elevationM = 126) {
  const a = { lat, lon }, b = { lat: lat + .03, lon };
  return { id, ...a, type: 'medium_airport', elevationM, runways: [
    { a, b, aIdent: '36', bIdent: '18', geometry: 'precise', surface: 'ASP',
      lengthM: 3336, widthM: 45, lengthSource: 'reported' },
  ] };
}

const pair = [field('WEST', 41, 178), field('EAST', 38, -177, 980)];
const [from, to] = pair;
for (const bad of [[from, from], [from, field('NEAR', 41.1, 178)], [from, { ...to, runways: [] }],
  [{ ...from, runways: [] }, to], [null, to]]) assert.ok(createContinuous(bad).error);

function fly(fields, mode = 'full', short = false) {
  const f = createContinuous(fields, mode);
  assert.ok(!f.error, f.error);
  assert.equal(f.remainingM, f.distanceM);
  const phases = new Set();
  let metres = 0, braking = false, airborne = false;
  for (let i = 0; i < 100000 && !f.arrived; i++) {
    const { point: p, phase, remainingM, strip, physical } = f;
    assert.ok(Number.isFinite(p.headingDeg) && Math.abs(p.bankRad) <= .381);
    assert.ok(p.gear >= 0 && p.gear <= 1 && p.flap >= 0 && p.flap <= 1);
    if (physical) {
      assert.ok(!physical.crashed);
      assert.ok(physical.getVisualState().gearCompression.length === spec.contacts.length);
      assert.ok(Math.abs(strip.offset(physical.position.x, physical.position.z)) < .1);
      if (phase === 'takeoff') airborne ||= !physical.onGround;
      if (phase === 'final' && f.touchdown && physical.brakes > .25) braking = true;
    } else assert.ok(['climb', 'cruise', 'descent'].includes(phase));
    if (!phases.has(phase)) {
      phases.add(phase);
      if (phase === 'final') {
        assert.equal(strip.field, fields[1]);
        assert.ok(physical.autopilot.on);
        assert.equal(physical.flapsIndex, spec.landingFlapIndex);
        assert.ok(Math.abs(strip.station(physical.position.x, physical.position.z) + 1800) < 80);
      }
      if (phase === 'descent' && !short) {
        assert.ok(Math.abs(distanceM(p, strip.origin) - 80000) < 250);
      }
    }
    if (phase === 'cruise') {
      assert.equal(p.speedMps, 240);
      assert.equal(p.altitudeM, 10668);
      assert.ok(Math.abs(wrap180(p.headingDeg - greatCircle(p, fields[1].runways[0].a).at(0).headingDeg)) < 1e-6);
    }
    const dt = physical ? 1 / 60 : 1;
    const moved = f.step(dt), next = f.point;
    assert.ok(moved >= 0 && moved <= dt * 241, moved);
    assert.ok(f.remainingM <= remainingM && f.remainingM >= 0);
    assert.ok(Math.abs(distanceM(p, next) - moved) < 2, phase + ' horizontal discontinuity');
    assert.ok(Math.abs(next.altitudeM - p.altitudeM) < 26 * dt + .1);
    assert.ok(Math.abs(next.speedMps - p.speedMps) < 5 * dt + .1);
    assert.ok(Math.abs(wrap180(next.headingDeg - p.headingDeg)) < 3 * dt + .1);
    if (phase === 'climb' || phase === 'descent' || phase === 'cruise') assert.ok(moved > 65);
    metres += moved;
  }
  const expected = mode === 'arrival' ? ['descent', 'final'] :
    short ? ['takeoff', 'climb', 'descent', 'final'] : ['takeoff', 'climb', 'cruise', 'descent', 'final'];
  assert.deepEqual([...phases], expected);
  assert.equal(f.phase, 'complete', f.result);
  assert.equal(f.result, 'İniş tamamlandı');
  assert.equal(f.remainingM, 0);
  assert.equal(airborne, mode === 'full');
  assert.ok(f.touchdown.onRunway && f.touchdown.offsetM < .1);
  assert.ok(f.touchdown.stationM > 0 && f.touchdown.stationM < 900);
  assert.ok(f.touchdown.verticalSpeed < 0 && f.touchdown.verticalSpeed > -spec.gear.maxSink);
  assert.ok(braking && f.physical.onGround && f.point.speedMps < .25);
  assert.equal(f.snapshot(), null);
  assert.equal(f.step(60), 0);
  console.log('PASS', mode, fields.map(x => x.id).join('–'), Math.round(metres), 'm', f.result);
}

fly(pair);
fly([{ ...from, runways: [] }, to], 'arrival');

const flight = createContinuous(pair);
for (const seconds of [25.125, 160, 920]) {
  flight.step(seconds);
  const saved = JSON.parse(JSON.stringify(flight.snapshot()));
  const restored = createContinuous(pair, 'full', saved);
  assert.deepEqual(restored.point, flight.point);
  assert.equal(restored.phase, flight.phase);
  assert.ok(Math.abs(restored.remainingM - flight.remainingM) < 1e-6);
  assert.ok(Math.abs(restored.step(.25) - flight.step(.25)) < 1e-6);
  assert.deepEqual(restored.point, flight.point);
}
assert.equal(flight.phase, 'cruise');
const saved = flight.snapshot();
for (const ticks of [-1, NaN, Infinity, 1e12, '1']) assert.ok(createContinuous(pair, 'full', { ...saved, ticks }).error);
assert.ok(createContinuous(pair, 'arrival', saved).error);
assert.ok(createContinuous([to, from], 'full', saved).error);
assert.equal(flight.step(NaN), 0);
assert.equal(flight.step(-1), 0);
assert.ok(flight.step(86400) > 0);
assert.equal(flight.phase, 'complete');

if (process.argv.includes('--snapshot')) {
  const db = createWorldAirports({ baseURL: '.cache/world-airports',
    loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
  const get = async code => (await searchAirports(code, db))[0];
  const ist = await get('LTFM');
  for (const code of ['LTAC', 'KJFK', 'LTFJ']) fly([ist, await get(code)], 'full', code === 'LTFJ');
  fly([ist, await get('LTAC')], 'arrival');
}

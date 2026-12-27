// node tests/world-arrival.test.mjs [--snapshot]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import spec from '../src/aircraft/a350/spec.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { advance, bearing, distanceM, RAD } from '../src/maps/world-airports/geo.js';
import { createArrival } from '../src/maps/world/arrival.js';
import { searchAirports } from '../src/maps/world/catalog.js';
import { localFrame } from '../src/maps/world/geo.js';
import { createJourney } from '../src/maps/world/journey.js';
import { chooseStrip } from '../src/maps/world/runway.js';
import { createTrial } from '../src/maps/world/runway-trial.js';

const delta = (a, b) => (a - b + 540) % 360 - 180;
const near = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const a = { lat: 32, lon: 179.94 }, b = advance(a, Math.PI / 2, 3200);
const synthetic = { ...a, id: 'TEST', elevationM: 210, type: 'large_airport', runways: [
  { a, b, aIdent: '09', bIdent: '27', geometry: 'precise', surface: 'ASP',
    lengthM: 3200, widthM: 60, lengthSource: 'reported' },
] };
const { strip } = chooseStrip(synthetic, spec);
function inbound(field, degrees, metres) {
  const p = advance(field, degrees * RAD, metres);
  return { ...p, headingDeg: (bearing(p, field) / RAD + 360) % 360, altitudeM: 10668 };
}

function verify(point, strip, land = false) {
  const plan = createArrival(Object.freeze(point), strip);
  assert.ok(plan && plan.durationS > 0 && plan.distanceM > 0);
  const { sample, durationS, distanceM: length } = plan;
  const start = sample(0), end = sample(durationS);
  assert.deepEqual(start, sample(-100));
  assert.deepEqual(start, sample(NaN));
  assert.deepEqual(end, sample(Infinity));
  for (const key of ['lat', 'lon', 'altitudeM', 'headingDeg']) near(start[key], point[key]);
  assert.equal(start.speedMps, 240);
  assert.equal(start.alongM, 0);
  assert.equal(start.flap + start.gear, 0);
  assert.equal(start.bankRad, 0);
  assert.equal(end.alongM, length);
  assert.equal(end.bankRad, 0);
  const flight = createFixedWingModel(spec, { contacts: spec.contacts });
  const trial = createTrial(strip, flight, spec.contacts, true);
  assert.ok(flight.autopilot.on);
  near(strip.station(flight.position.x, flight.position.z), -1800);
  const target = localFrame(strip.origin).toGlobal(flight.position);
  near(distanceM(end, target), 0);
  near(end.headingDeg, flight.heading);
  near(end.altitudeM, flight.position.y);
  near(end.speedMps, flight.groundSpeed);
  near(end.altitudeM - sample(durationS - 1).altitudeM, flight.verticalSpeed);
  near(Math.hypot(end.speedMps, flight.verticalSpeed), flight.velocity.length());
  const final = sample(durationS - 10);
  near(distanceM(final, end), 10 * flight.groundSpeed, .001);
  near(end.altitudeM - final.altitudeM, 10 * flight.verticalSpeed);
  near(final.speedMps, end.speedMps);
  near(final.flap, 1);
  near(final.gear, 1);
  near(end.flap, flight.getVisualState().flaps);
  near(end.gear, flight.gear);

  let prev = start, travelled = 0;
  const n = Math.ceil(durationS * 2), dt = durationS / n;
  for (let i = 1; i <= n; i++) {
    const p = sample(i * dt);
    assert.ok(p.headingDeg >= 0 && p.headingDeg < 360);
    assert.ok(p.lat >= -90 && p.lat <= 90 && Math.abs(p.lon) <= 180);
    assert.ok(p.flap >= prev.flap && p.flap <= 1 && p.gear >= prev.gear && p.gear <= 1);
    assert.ok(p.speedMps <= prev.speedMps && p.speedMps > 0);
    assert.ok((prev.speedMps - p.speedMps) / dt < 1.55);
    assert.ok(p.altitudeM <= prev.altitudeM && (prev.altitudeM - p.altitudeM) / dt <= 25);
    assert.ok(Math.abs(p.bankRad) <= .38 && Math.abs(p.bankRad - prev.bankRad) / dt < .08);
    near((p.alongM - prev.alongM) / dt, (p.speedMps + prev.speedMps) / 2, .001);
    const step = distanceM(prev, p);
    travelled += step;
    near(step, p.alongM - prev.alongM, .00015 * (p.alongM - prev.alongM));
    const rate = delta(p.headingDeg, prev.headingDeg) / dt;
    near(delta(bearing(prev, p) / RAD, prev.headingDeg), rate * dt / 2, .005);
    assert.ok(Math.abs(rate) < 1.8);
    if (Math.abs(rate) > .1) assert.ok(rate * p.bankRad < 0);
    if (length - p.alongM < 5700) near(p.bankRad, 0);
    prev = p;
  }
  near(travelled, length, .4);
  assert.deepEqual(sample(0), start);
  if (land) {
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0 };
    for (let i = 0; i < 75 * 60 && !trial.result; i++) {
      input.throttle = flight.pendingThrottle ?? input.throttle;
      flight.pendingThrottle = null;
      trial.step(1 / 60, input);
    }
    assert.equal(trial.result, 'İniş tamamlandı');
    assert.ok(trial.touchdown.onRunway && trial.touchdown.offsetM < .1);
    assert.ok(flight.groundSpeed < .25);
  }
  return plan;
}

const point = inbound(a, 90, 80000);
assert.ok(point.lon < 0);
for (const d of [25000, 50000, 80000]) {
  for (const direction of [0, 90, 180, 270]) verify(inbound(a, direction, d), strip);
}
assert.ok(verify(inbound(a, 270, 80000), strip).distanceM < 80000);
verify({ ...point, altitudeM: 1000, headingDeg: 1 }, strip);
verify({ ...point, altitudeM: 18000, headingDeg: 355 }, strip);
for (const bad of [null, {}, { ...point, lat: 91 }, { ...point, lon: NaN }, { ...point, headingDeg: Infinity },
  { ...point, altitudeM: 10 }, { ...point, ...a }, inbound(a, 0, 250000)]) assert.equal(createArrival(bad, strip), null);
for (const bad of [null, {}, { ...strip, world: null }, { ...strip, heading: strip.heading + Math.PI },
  { ...strip, at: () => ({ x: 0, z: 0 }) }]) assert.equal(createArrival(point, bad), null);
console.log('PASS  short, aligned, opposite and date-line arrivals to A350 JS final');

// A restored manual heading can point anywhere, even directly away from the field.
function sweep(field, strip) {
  let count = 0;
  for (const altitudeM of [1000, 10668, 18000]) {
    for (const d of [25000, 50000, 80000]) {
      for (let theta = 0; theta < 360; theta += 30) {
        const pos = advance(field, theta * RAD, d);
        for (let headingDeg = 0; headingDeg < 360; headingDeg += 30) {
          const plan = createArrival({ ...pos, altitudeM, headingDeg }, strip);
          assert.ok(plan, [altitudeM, d, theta, headingDeg].join('/'));
          let prev = plan.sample(0);
          for (let t = 1; t <= plan.durationS; t++) {
            const p = plan.sample(t);
            assert.ok(p.altitudeM <= prev.altitudeM && prev.altitudeM - p.altitudeM <= 25);
            assert.ok(Math.abs(p.bankRad) <= .38 && Math.abs(p.bankRad - prev.bankRad) < .08);
            assert.ok(Math.abs(delta(p.headingDeg, prev.headingDeg)) < 1.8);
            const ds = p.alongM - prev.alongM;
            near(distanceM(prev, p), ds, .00015 * ds);
            prev = p;
          }
          count++;
        }
      }
    }
  }
  console.log('PASS ', field.id, count, 'arrival geometries at 1 Hz');
}

if (process.argv.includes('--snapshot')) {
  const db = createWorldAirports({ baseURL: '.cache/world-airports',
    loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
  for (const [src, dst] of [['LTFM', 'KJFK'], ['KJFK', 'LTFM'], ['LTFM', 'LTAC'], ['LTAC', 'LTFM'],
    ['RJAA', 'RJTT'], ['RJTT', 'RJAA']]) {
    const [from] = await searchAirports(src, db), [to] = await searchAirports(dst, db);
    const { strip, reason } = chooseStrip(to, spec);
    assert.ok(strip, reason);
    if (dst === 'KJFK') {
      assert.equal(strip.ends[0].ident, '04R');
      sweep(to, strip);
    }
    const journey = createJourney(from, to);
    for (const range of [80000, 50000, 25000]) {
      journey.seek(journey.route.distanceM - range);
      verify({ ...journey.point }, strip, range === 80000);
    }
    console.log('PASS ', src, dst, strip.ends[0].ident, 'A350 JS handoff and autoland');
  }
}

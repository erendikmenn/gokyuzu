// Also GK_FDM=wasm. --snapshot uses the local directory instead of the synthetic strip.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFixedWingModel, FDM } from './fdm.mjs';
import { glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';
import narrow from '../src/aircraft/a320neo/spec.js';
import wide from '../src/aircraft/a350/spec.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { searchAirports } from '../src/maps/world/catalog.js';
import { chooseStrip } from '../src/maps/world/runway.js';
import { createTrial } from '../src/maps/world/runway-trial.js';

const spec = process.argv.includes('--wide') ? wide : narrow;
const db = createWorldAirports({ baseURL: '.cache/world-airports',
  loadJSON: async path => JSON.parse(await readFile(path, 'utf8')) });
const a = { lat: 41, lon: 29 }, b = { lat: 41.023, lon: 29.005 };
const synthetic = { id: 'TEST', ...a, type: 'medium_airport', elevationM: 126, runways: [
  { a, b, aIdent: '01', bIdent: '19', geometry: 'precise', surface: 'ASP',
    lengthM: 2590, widthM: 45, lengthSource: 'reported' },
] };
const snapshot = process.argv.includes('--snapshot');
let contacts = spec.contacts;
if (snapshot) {
  const nodes = nodePositions(glbJson(await readFile('assets/aircraft/' + spec.id + '/' + spec.id + '.glb')));
  contacts = spec.contacts.map(c => {
    const [x, y, z] = nodes[c.name], p = c.position;
    assert.ok(Math.hypot(x - p.x, y - p.y, z - p.z) <= .02, c.name);
    return { ...c, position: { x, y, z } };
  });
}
for (const code of snapshot ? ['LTFM', 'KJFK', 'RJTT', 'YSSY', 'LTCG'] : ['TEST']) {
  const field = snapshot ? (await searchAirports(code, db))[0] : synthetic;
  const { strip, reason } = chooseStrip(field, spec);
  assert.ok(strip, code + ' ' + reason);
  for (const final of [false, true]) {
    const flight = createFixedWingModel(spec, { contacts });
    try {
      const trial = createTrial(strip, flight, contacts, final);
      const station = () => strip.station(flight.position.x, flight.position.z);
      const wheels = () => flight.getVisualState().gearCompression;
      const input = { throttle: flight.pendingThrottle, brake: 0, pitch: 0, roll: 0, yaw: 0 };
      flight.pendingThrottle = null;
      assert.ok(Math.abs(station() - (final ? -1800 : 55)) < .001);
      assert.equal(flight.onGround, !final);
      assert.equal(flight.autopilot.on, final);
      assert.equal(flight.gear, 1);
      assert.equal(flight.flapsIndex, final ? spec.landingFlapIndex : spec.takeoffFlapIndex);
      assert.ok(wheels().every(c => final ? c === 0 : c > 0));
      assert.ok(Math.abs(flight.heading - strip.ends[0].headingTrue) < .001);
      let roll = false, braked = false, touchAt;
      for (let tick = 0; tick < 60 * 75 && !trial.result; tick++) {
        if (flight.pendingThrottle != null) {
          input.throttle = flight.pendingThrottle;
          flight.pendingThrottle = null;
        }
        if (!final) {
          input.throttle = 1;
          input.brake = tick < 180 ? 1 : 0;
          if (tick === 179) assert.ok(flight.groundSpeed < .1 && flight.brakes > .9);
          if (flight.ias >= flight.vSpeeds.vr && !trial.liftoff) input.pitch = Math.min(1, input.pitch + .03);
          if (flight.pitch > 10 || trial.liftoff) input.pitch = 0;
        }
        trial.step(1 / 60, input);
        if (trial.touchdown && !touchAt) touchAt = station();
        if (flight.onGround && wheels().every(c => c > 0) && flight.getVisualState().wheelSpeed > 25) {
          roll = true;
          if (flight.brakes > .25) braked = true;
        }
        assert.ok(!flight.crashed, flight.crashReason);
        assert.ok(Math.abs(strip.offset(flight.position.x, flight.position.z)) < .1);
      }
      assert.equal(trial.result, final ? 'İniş tamamlandı' : 'Kalkış tamamlandı');
      assert.ok(roll && station() < strip.length);
      if (final) {
        assert.ok(trial.touchdown.onRunway && touchAt > 0 && touchAt < 900);
        assert.ok(trial.touchdown.offsetM < .1 && trial.touchdown.stationM > 0 && trial.touchdown.stationM < 900);
        assert.ok(trial.touchdown.verticalSpeed < 0 && trial.touchdown.verticalSpeed > -spec.gear.maxSink);
        assert.ok(flight.groundSpeed < .25 && braked && station() > touchAt + 300);
      } else {
        assert.ok(trial.liftoff && !flight.onGround && wheels().every(c => !c));
      }
      console.log('PASS ', FDM, code, trial.result, Math.round(station()), 'm', final ? 'touch ' + Math.round(touchAt) : '');
      const end = station();
      trial.step(.1, input);
      assert.equal(station(), end);
      trial.reset();
      assert.ok(!trial.touchdown && !trial.liftoff && !trial.result);
      if (!snapshot) {
        if (final) flight.command('autopilot');
        for (let i = 0; i < 1800 && !trial.result; i++) {
          trial.step(1 / 60, { throttle: +!final, pitch: final ? -1 : 0, yaw: +!final, brake: 0, roll: 0 });
        }
        assert.ok(final ? flight.crashed || trial.result === 'Yerel deneme alanı bitti' : trial.result === 'Pist dışına çıktın');
      }
    } finally {
      flight.dispose?.();
    }
  }
}

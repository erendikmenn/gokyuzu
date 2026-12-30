// Synthetic page + actual regional cruise UI, flight model, recorder and anonymous transport.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
const { document } = setupPage({ host: 'localhost', search: '?telemetry=1' });
const sent = [];
globalThis.fetch = async url => { sent.push(new URLSearchParams(url.split('?')[1])); };
Object.assign(globalThis, { innerWidth: 1024, innerHeight: 768, devicePixelRatio: 1, setInterval: () => 1 });
const { trackEvent, trackFlight, startTelemetry } = await import('../src/core/telemetry.js');
const { createLegMetrics } = await import('../src/core/leg-metrics.js');
const { mountCruise } = await import('../src/ui/long-haul.js');
const { createRecorder } = await import('../src/flight/long-haul-store.js');
const { createInThreadHost } = await import('../src/sim/host.js');
const { createFixedWingModel } = await import('./fdm.mjs');
const { default: spec } = await import('../src/aircraft/a320neo/spec.js');
const { createRoute } = await import('../src/nav/route.js');

const world = { playable: true, terrain: { levelAt: () => 5, stats: {} }, getGroundHeight: () => 0, isWater: () => false, hitTest: () => null };
const simHost = createInThreadHost({ world });
const view = simHost.attach(createFixedWingModel(spec, { failureSeed: 7 }));
view.reset({ x: 0, z: 0, heading: 0, altitude: 6096, speed: 200 }, world);
view.command('autopilot');
const input = { state: { throttle: view.throttle, pitch: 0, roll: 0, yaw: 0, brake: 0 } };
const pause = document.createElement('div');
pause.className = 'gkh-pause';
document.body.appendChild(pause);
const hud = { element: document.body, mountLayer: el => document.body.appendChild(el), showMessage() {} };
const state = { simHost, view, input, world, hud, def: { id: spec.id, spec }, navRoute: createRoute(), readyAt: 1, paused: true,
  choice: { map: 'sf', aircraftId: spec.id, spawnId: 'AIR-CITY' } };
const metrics = createLegMetrics({ state, map: { id: 'sf' }, send: trackEvent });
let writable = true;
const recorder = createRecorder(state, { write: () => writable, clear() {} });
const { cruise, refresh } = mountCruise(state, recorder, metrics);
startTelemetry({ build: { version: 'test' }, renderer: null, state: () => null, quality: 'low' });
trackFlight(spec.id, state.choice.spawnId, 1, 'low');
metrics.start();
const button = text => [...pause.querySelectorAll('button')].find(b => b.textContent === text);
refresh();
button('16×').click();
assert.ok(recorder.active);
assert.equal(cruise.clock.rate, 16);
state.paused = false;
function step() {
  const dt = cruise.elapsed = 1 / 30;
  const flown = cruise.advance(dt, input.state);
  simHost.frame();
  metrics.frame(dt, flown, false);
}
for (let i = 0; i < 30; i++) step();
input.state.roll = .01;
step(); // manual override at 1×
assert.equal(state.cruise, null);
state.paused = true;
recorder.flush(); // automatic writes do not count as user saves
writable = false;
button('Uçuşu kaydet').click();
writable = true;
button('Uçuşu kaydet').click();
metrics.pagehide(false);
recorder.end();

assert.deepEqual(sent.map(q => q.get('t')), ['open', 'fly', 'leg', 'leg', 'leg', 'leg', 'leg', 'leg']);
assert.equal(sent[1].get('sp'), 'AIR-CITY');
assert.equal(sent[1].get('ac'), spec.id);
const legs = sent.slice(2);
assert.deepEqual(legs.map(q => q.get('st')), ['start', 'rate', 'save', 'rate', 'save', 'end']);
assert.deepEqual(legs.map(q => q.get('rate')), ['1', '16', '16', '1', '1', '1']);
assert.ok(legs.every(q => q.get('leg') === '1' && q.get('mp') === 'sf' && !q.has('src') && q.get('s') === sent[1].get('s')));
assert.equal(legs.at(-1).get('real'), '1');
assert.equal(legs.at(-1).get('sim'), '16');
assert.equal(+legs.at(-1).get('km'), Math.round(Math.abs(view.position.z) / 100) / 10);
assert.ok(+legs.at(-1).get('km') > 3);
console.log('PASS synthetic cruise UI → 16× integration, manual cutoff, successful saves only, launch and leg beacons');

// node tests/long-haul-store.test.mjs
import assert from 'node:assert/strict';
import { createFixedWingModel } from './fdm.mjs';
import spec from '../src/aircraft/a320neo/spec.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createRoute } from '../src/nav/route.js';
import { openCruiseStore, createRecorder, offerCheckpoint, SAVE_KEY } from '../src/flight/long-haul-store.js';

const data = new Map(), timers = new Set();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
globalThis.setInterval = (cb) => { timers.add(cb); return cb; };
globalThis.clearInterval = (cb) => timers.delete(cb);
globalThis.document = { hidden: false };
const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => null };
const simHost = createInThreadHost({ world });
const view = simHost.attach(createFixedWingModel(spec));
const reset = () => view.reset({ x: 100, z: 200, heading: 0, altitude: 6096, speed: 195 }, world);
reset();
const state = { simHost, view, world, navRoute: createRoute(), def: { id: spec.id, spec }, readyAt: 1,
  input: { state: { throttle: view.throttle } }, choice: { map: 'sf', spawnId: 'AIR-CITY' } };
const r = createRecorder(state, openCruiseStore());
assert.equal(r.flush(), undefined);
assert.equal(timers.size, 0);
assert.equal(data.size, 0);
assert.equal(r.save(), 'saved');
assert.ok(state.longHaulUsed);
assert.equal(timers.size, 1);
const oldTab = openCruiseStore();
for (const q of ['', 'aircraft=a320neo&spawn=AIR-CITY', 'map=sf']) assert.ok(offerCheckpoint(new URLSearchParams(q), oldTab.latest));
for (const q of ['map=ist', 'mission=fly', 'mode=dogfight', 'aircraft=f16', 'sim=worker', 'daily=20261227']) {
  assert.ok(!offerCheckpoint(new URLSearchParams(q), oldTab.latest));
}
assert.ok(!offerCheckpoint(new URLSearchParams('map=sf&oda=x'), oldTab.latest), 'an invitation to an online room comes first');
simHost.step(0.1, state.input.state); simHost.frame();
for (const tick of timers) tick();
const nextDay = openCruiseStore();
assert.equal(nextDay.latest.z, view.position.z);
assert.equal(nextDay.backup.z, 200);
// A different deep link must not replace an unclaimed save just by choosing a speed.
assert.equal(createRecorder(state, openCruiseStore()).save(), 'occupied');
// A contextually invalid primary (e.g. runway no longer available) must not rotate over the good copy.
nextDay.rolledBack();
assert.ok(nextDay.write(nextDay.backup));
assert.equal(openCruiseStore().backup.z, 200);
assert.equal(oldTab.write(oldTab.latest), false);
assert.equal(oldTab.clear(), false);
data.set(SAVE_KEY, JSON.stringify({ ...nextDay.latest, ended: true }));
assert.equal(openCruiseStore().latest, null);
data.set(SAVE_KEY, '{');
assert.ok(openCruiseStore().recovered);
assert.equal(openCruiseStore().latest.z, 200);
const recovered = createRecorder(state, openCruiseStore(), true);
assert.equal(recovered.flush(), 'saved');
r.end();   // stale tab
assert.ok(openCruiseStore().latest);
const put = localStorage.setItem;
localStorage.setItem = () => { throw new Error('quota'); };
assert.equal(recovered.save(), 'storage');
assert.equal(openCruiseStore().latest.z, view.position.z);
localStorage.setItem = put;
reset();
assert.equal(recovered.flush(), 'ended');
assert.equal(data.size, 0);
assert.equal(timers.size, 0);
for (const key of ['crashed', 'onGround', 'ditched']) {
  const owner = createRecorder(state, openCruiseStore());
  assert.equal(owner.save(), 'saved');
  view[key] = true;
  owner.flush();
  assert.equal(openCruiseStore().latest, null);
  assert.equal(timers.size, 0);
  view[key] = false;
}
// The game's own "Ana menü" ends the flight. Browser close / refresh keeps it for another day.
const { guardUnload, goToMenu } = await import('../src/core/leave.js');
let before;
globalThis.window = { addEventListener: (event, cb) => { if (event === 'beforeunload') before = cb; } };
globalThis.location = { pathname: '/', replace() {} };
globalThis.sessionStorage = { removeItem() {} };
const closing = createRecorder(state, openCruiseStore());
assert.equal(closing.save(), 'saved');
guardUnload(() => true, closing.end);
before({ preventDefault() {} });
assert.ok(openCruiseStore().latest);
goToMenu();
before({});
assert.equal(openCruiseStore().latest, null);
Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked'); } });
assert.equal(openCruiseStore().latest, null);
assert.equal(r.save(), 'storage');
console.log('PASS long-haul storage rotation, stale tabs, terminal states, quota and denied storage');

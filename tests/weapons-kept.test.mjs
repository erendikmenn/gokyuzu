// A load that is kept: in a saved cruise (src/flight/long-haul-save.js), in the flight that comes back after a lost picture
// (src/core/gpu-resume.js) and on the way into the simulation worker (src/sim/worker-host.js → worker-core.js). And one that goes: at
// the next load on the same rig, on a display team's aircraft, in missions and duels.
// Run: node tests/weapons-kept.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import clean from '../src/aircraft/f16/spec.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createSimWorker } from '../src/sim/worker-core.js';
import { startWorkerHost } from '../src/sim/worker-host.js';
import { createRoute } from '../src/nav/route.js';
import { checkpoint, restoreCheckpoint, validCheckpoint } from '../src/flight/long-haul-save.js';
import { flightSnapshot } from '../src/core/gpu-resume.js';
import { flightLoad, readLoad, writeLoad } from '../src/weapons/carry.js';
import { loadedSpec } from '../src/weapons/loaded-spec.js';
import { hang } from '../src/weapons/hang.js';
import { piecesOf } from '../src/weapons/mounts.js';
import { carriesStores } from '../src/aircraft/display-options.js';

const runways = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url)));
const world = { runways, getGroundHeight: () => 4, isWater: () => false, isOnRunway: () => false, hitTest: () => null, getObstacleHeight: () => -Infinity };
const START = { x: -2000, z: -3000, heading: 0, altitude: 6096, speed: 230 };
const loaded = (text) => loadedSpec(clean, flightLoad('f16', readLoad('f16', text)));

function flight(text) {
  const load = text && readLoad('f16', text), spec = text ? loaded(text) : clean;
  const simHost = createInThreadHost({ world }), navRoute = createRoute(), view = simHost.attach(createFixedWingModel(spec, { failureSeed: 7 }));
  view.setRoute(navRoute);
  const input = { state: { throttle: 0.6 }, setThrottle(t) { this.state.throttle = t; } };
  const state = { simHost, world, input, navRoute, view, def: { spec, id: 'f16' }, readyAt: 1, paused: true,
    stores: load ? { text: writeLoad(load) } : null, choice: { map: 'sf', aircraftId: 'f16', spawnId: 'AIR-CITY' } };
  const reset = () => view.reset(START, world, { gearDown: false, flapIndex: 0, approach: false });
  reset();
  return { state, view, simHost, input, reset };
}

// a cruise with tanks, saved after some of their fuel is burnt
const TANKS = 'yerli', from = flight(TANKS);
from.view.command('autopilot');
for (let i = 0; i < 600; i++) from.simHost.step(1 / 60, from.input.state);
from.simHost.frame();
const s = JSON.parse(JSON.stringify(checkpoint(from.state)));
assert.ok(s && validCheckpoint(s));
assert.equal(s.stores, from.state.stores.text);
assert.ok(s.fuel > clean.mass.fuelCapacity && s.fuel < from.state.def.spec.mass.fuelCapacity, 'more fuel than the clean aircraft holds, some of it burnt');
const back = flight(TANKS);
assert.equal(restoreCheckpoint(back.state, s, back.reset), true);
assert.deepEqual([back.view.fuel, back.view.mass], [s.fuel, s.mass]);
// not with another load, not without one, not with one written into the save, and the flight that waited is left as it was
const light = { ...s, fuel: 1500, mass: loaded(TANKS).mass.empty + 1500 };   // (one that fits every load by its numbers)
for (const [text, save] of [[null, light], ['mk82', light], [TANKS, { ...light, stores: undefined }], [TANKS, { ...light, stores: '1:aim9x' }],
  [TANKS, { ...light, stores: '<b>' }], [TANKS, { ...light, stores: 5 }], [TANKS, { ...s, mass: 1e5 }], [TANKS, { ...s, fuel: s.fuel + 5000 }]]) {
  const f = flight(text), before = [f.view.fuel, f.view.mass];
  assert.equal(restoreCheckpoint(f.state, save, f.reset), false, `${text} ← ${save.stores}`);
  assert.deepEqual([f.view.fuel, f.view.mass], before);
}
for (const stores of ['<b>', 5, '', 'x'.repeat(201)]) assert.ok(!validCheckpoint({ ...s, stores }), `no text of a load: ${stores}`);
// a save from before there were stores belongs to the clean aircraft
const old = flight(null);
old.view.command('autopilot'); for (let i = 0; i < 5; i++) old.simHost.step(1 / 60, old.input.state);
old.simHost.frame();
const plain = JSON.parse(JSON.stringify(checkpoint(old.state)));
assert.ok(!('stores' in plain));
const again = flight(null);
assert.equal(restoreCheckpoint(again.state, plain, again.reset), true);

// after a lost picture
assert.equal(flightSnapshot(from.state).stores, from.state.stores.text);
assert.ok(!('stores' in flightSnapshot(old.state)));
assert.equal(s.ammo, undefined);
const unlimited = { ...from.state, stores: { ...from.state.stores, unlimited: true } };
assert.equal(flightSnapshot(unlimited).ammo, 'unlimited');
assert.equal(checkpoint(unlimited).ammo, 'unlimited');
assert.ok(validCheckpoint({ ...s, ammo: 'unlimited' }));
assert.ok(!validCheckpoint({ ...s, ammo: true }));
assert.ok(!validCheckpoint({ ...s, ammo: 'unlimited', stores: undefined }));

// in the worker: the same flight as on the page's thread
{
  const spec = loaded(TANKS), a = createFixedWingModel(spec, { failureSeed: 1 });
  const fake = { onmessage: null, postMessage(m) { queueMicrotask(() => core.onMessage(structuredClone(m))); }, terminate() {} };
  const core = createSimWorker((m) => queueMicrotask(() => fake.onmessage?.({ data: structuredClone(m) })), { loadSpec: async () => clean, loadWorld: async () => world });
  const host = await startWorkerHost({ worker: fake, world: null, testWorld: { stand: 'in' }, shared: false });
  const v = await host.create({ id: 'f16', spec }, { failureSeed: 1 });
  host.setFailureHost('off', true); a.failures.random.setHost({ mode: 'off', hold: true });
  v.reset(START, world); await host.flush(); a.reset(START, world);
  for (let i = 0; i < 300; i++) {
    const input = { pitch: 0.3 * Math.sin(i / 60), roll: 0.4 * Math.sin(i / 90), yaw: 0, throttle: 0.95, brake: 0, trim: 0 };
    a.step(1 / 60, { ...input }, world); host.step(1 / 60, input); await host.flush();
  }
  assert.ok(a.mass > clean.mass.typical + 1000);
  assert.deepEqual([v.mass, v.fuel, ...v.position.toArray()], [a.mass, a.fuel, ...a.position.toArray()]);
  host.stop();
}
// one load after another on one rig: only the last hangs there, and what was merged for the ones before is given back
{
  const skin = Object.assign(new THREE.MeshStandardMaterial(), { name: 'skin', aoMap: new THREE.Texture() });
  const rig = { object: new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), skin)) }, loads = [readLoad('f4', 'mk82'), readLoad('f4', 'hgk84'), { 3: 'aim7' }], scene = new THREE.Group();
  for (const { model } of loads.flatMap((l) => piecesOf('f4', l))) if (!scene.getObjectByName(model)) scene.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), { name: model }));
  const hung = () => rig.object.children.filter((o) => o.name === 'stores_lod').length;
  let made = 0, gone = 0;
  for (let i = 0; i < 10; i++) {
    for (const { object } of hang(rig, 'f4', loads[i % 2], { scene }).levels) { made++; object.geometry.addEventListener('dispose', () => gone++); }
    assert.equal(hung(), 1);
  }
  assert.deepEqual([made, gone], [20, 18]);
  // without its tanks the F-4's skin loses the shade they threw, and has it again when the load goes
  hang(rig, 'f4', loads[2], { scene });
  assert.match(skin.customProgramCacheKey(), /^open-shade/);
  assert.equal(hang(rig, 'f4', null, { scene }), null);
  assert.equal(hung(), 0);
  assert.equal(skin.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
}

// who carries none
for (const [id, paint, may] of [['f16', '', true], ['f4', '', true], ['kaan', '', true], ['f16', 'soloturk', false], ['f22', '', true], ['f35', '', true], ['nf5', '', false], ['a320neo', '', false]]) assert.equal(carriesStores(id, paint), may, `${id} ${paint}`);
const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
assert.match(main, /stores: plan \|\| choice\.duel \|\| !armed \? '' : choice\.stores \|\| '',/, 'missions and duels are flown clean, and only what was chosen hangs there');
assert.match(main, /ammo: roomClient \|\| plan \|\| choice\.duel \? 'limited' : choice\.ammo/, 'unlimited ammunition belongs to solo free flight');
assert.match(main, /livery: params\.has\('livery'\) \? params\.get\('livery'\) : null, stores: params\.get\('stores'\) \|\| '', ammo: params\.get\('ammo'\) \};/, 'a link brings its load and supply mode');
assert.match(main, /if \(state\.stores\) def\.spec = loadedSpec\(def\.spec, state\.stores\.flight\);/, 'the flight has its weight and drag');
assert.match(main, /if \(state\.stores === s && s\.rig\) hangStores\(s\.rig, true\);/, 'a model that comes late is hung on the aircraft that flies');
console.log('PASS a load is kept in saves, after a lost picture and in the worker');

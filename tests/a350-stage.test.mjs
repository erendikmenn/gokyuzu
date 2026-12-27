// Exercise the original game's lazy definition, simulation host and display factory.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Scene } from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createInThreadHost } from '../src/sim/host.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { parseSkeleton } from '../src/app/aircraft-lod.js';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';

const original = await import('../src/aircraft/registry.js');
await assert.rejects(original.loadAircraftDefinition('a350'), /unknown aircraft/);
globalThis.irtifaStageGame = 'true';
const disabled = await import('../src/aircraft/registry.js?disabled');
assert.deepEqual(disabled.AIRCRAFT, original.AIRCRAFT);
const normal = await import('../src/avionics/index.js?disabled');
assert.ok(!normal.DISPLAY_TYPES.some(t => t.startsWith('a350.')));

globalThis.irtifaStageGame = true;
const { AIRCRAFT, loadAircraftDefinition } = await import('../src/aircraft/registry.js?stage');
const { createDisplay, draw } = await import('./small-canvas.mjs');
const def = await loadAircraftDefinition('a350');
assert.deepEqual(AIRCRAFT.slice(0, -1), original.AIRCRAFT);
assert.equal(AIRCRAFT.at(-1).id, def.spec.id);
assert.equal(def.category, 'airliner');
assert.equal(def.defaultSpawn, 'KSFO-28R');
assert.match(def.model.url, /\/a350\/a350\.glb$/);
assert.match(def.model.cockpitUrl, /\/a350\/a350_cockpit\.glb$/);
assert.ok(!def.model.lodUrl);
assert.equal(def.spec.contacts.length, 5);
assert.equal(Object.keys(def.model.displays).length, 8);

let rig;
if (existsSync(new URL(def.model.url))) {
  // Use the loader's actual hierarchy and pivots, omitting only Draco mesh buffers.
  const load = url => parseSkeleton(glbJson(readFileSync(new URL(url))), { preload() {} });
  const body = await load(def.model.url), deck = await load(def.model.cockpitUrl);
  rig = def.createRig(body);
  assert.deepEqual(rig.contacts.map(c => c.name), def.spec.contacts.map(c => c.name));
  rig.attachCockpit(deck);
  assert.deepEqual(Object.keys(rig.screens), Object.keys(def.model.displays));
  const scene = new Scene();
  scene.add(rig.object);
  const spot = rig.object.getObjectByName('landing_spot');
  assert.ok(spot.isSpotLight && spot.target.parent === rig.object);
  assert.ok(spot.target.position.z < spot.position.z && spot.target.position.y < spot.position.y);
  const landing = { lights: { landing: true }, gear: 1 };
  rig.update(0, landing);
  const day = spot.intensity;
  assert.ok(day > 0);
  rig.setView('cockpit');
  assert.ok(deck.visible && !body.visible);
  scene.userData.nightK = 1;
  rig.update(0, landing);
  assert.ok(spot.parent === rig.object && spot.visible && spot.intensity > day);
  rig.update(0, { ...landing, gear: 0 });
  assert.ok(spot.visible && spot.intensity === 0);
  rig.update(0, { gear: 1, lights: { taxi: true } });
  assert.ok(spot.intensity > 0);
  rig.update(0, { gear: 1, lights: {} });
  assert.equal(spot.intensity, 0);
  scene.userData.nightK = 0;
  rig.setView('exterior');
  assert.ok(!deck.visible && body.visible);
}

const panels = Object.fromEntries(Object.values(def.model.displays).map(type => [type, createDisplay(type)]));
for (const [map, id] of [['sf', 'KSFO-28R'], ['ist', 'LTFM-35L'], ['tr', 'TR-LTAC-03R']]) {
  const { buildSpawns } = await import(map === 'sf' ? '../src/app/spawns.js' : '../src/maps/' + map + '.js');
  const runways = JSON.parse(readFileSync(new URL('../data/' + map + '/runways.json', import.meta.url)));
  const start = buildSpawns(runways).find(s => s.id === id);
  const rw = runwayEnds(runways).find(r => r.name === id.replace(/^TR-/, '').replace('-', ' '));
  const world = { runways, getGroundHeight: () => rw.elevation, isOnRunway: () => true,
    isWater: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
  const host = createInThreadHost({ world });
  const view = host.attach(createFixedWingModel(def.spec, { contacts: rig?.contacts, failureSeed: 1 }));
  view.reset(start, world);
  const vis = host.frame();
  assert.equal(vis.gearCompression.length, 5);
  rig?.update(0, vis);
  const words = type => draw(panels['a350.' + type], view, world, .5).words;
  for (const [type, expected] of Object.entries({ capt: rw.name, fo: rw.name, mfd: rw.name,
    chart: rw.ident, ecam: 'PARK BRK', data: '205000', isis: '1013 HPA', fcu: 'FD' })) {
    const labels = words(type);
    assert.ok(labels.includes(expected), map + ' ' + type + ' ' + labels.join(' '));
    assert.doesNotMatch(labels.join(' '), /TEST |NO DATA|NaN|undefined|Infinity/);
  }
  const input = { throttle: 1, roll: 0, yaw: 0, pitch: 0, brake: 0 };
  for (let i = 0; i < 60 * 30; i++) {
    input.pitch = view.ias >= view.vSpeeds.vr && view.pitch < 11 ? .85 : 0;
    if (view.agl > 12 && view.gearHandleDown) view.command('gear');
    host.step(1 / 30, input);
    const state = host.frame();
    rig?.update(1 / 30, state);
    assert.ok(!view.crashed && !view.tailStrike, view.crashReason);
  }
  assert.ok(!view.onGround && view.agl > 100 && view.gear === 0, id);
  assert.ok(words('ecam').includes('F/CTL'));
  console.log('PASS staged A350', id, 'eight displays, five axles, takeoff and retraction');
}

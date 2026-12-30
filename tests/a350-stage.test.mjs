// Exercise the original game's lazy definition, simulation host and display factory.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Scene } from 'three';
import { createFixedWingModel } from './fdm.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import { createRoute } from '../src/nav/route.js';
import { approachGeometry, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { deviation } from '../src/aircraft/a350/efis.js';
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
for (const [map, id, finalId, arrival] of [
  ['sf', 'KSFO-28R', 'AIR-SFO-FINAL', 'KSFO 28L'],
  ['ist', 'LTFM-35L', 'IST-AIR-LTFJ-FINAL', 'LTFJ 06L'],
  ['tr', 'TR-LTAC-03R', 'TR-FINAL-ANK', 'LTAC 03R'],
]) {
  const { buildSpawns } = await import(map === 'sf' ? '../src/app/spawns.js' : '../src/maps/' + map + '.js');
  const runways = JSON.parse(readFileSync(new URL('../data/' + map + '/runways.json', import.meta.url)));
  const spawns = buildSpawns(runways), start = spawns.find(s => s.id === id);
  let rw = runwayEnds(runways).find(r => r.name === id.replace(/^TR-/, '').replace('-', ' '));
  const world = { runways, getGroundHeight: () => rw.elevation,
    isOnRunway(x, z) {
      const { distThreshold, lateral } = approachGeometry(rw, x, z);
      const along = rw.displaced - distThreshold;
      return along >= 0 && along <= rw.length && Math.abs(lateral) <= rw.width / 2;
    },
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
  const route = createRoute();
  route.setPosition(view.position.x, view.position.z, rw.course);
  route.add(view.position.x + rw.dx * 4000, view.position.z + rw.dz * 4000);
  view.setRoute(route);
  for (const panel of ['capt', 'fo', 'mfd']) assert.ok(words(panel).includes('WPT01'), panel);
  view.setRoute(null);
  assert.ok(!words('mfd').includes('WPT01'));
  console.log('PASS staged A350', id, 'eight displays, five axles, takeoff and retraction');

  // Restart on the map's own final. The FDM flies the glide path while the
  // avionics independently select the runway, including among parallel strips.
  rw = runwayEnds(runways).find(r => r.name === arrival);
  const final = spawns.find(s => s.id === finalId);
  assert.ok(final?.airborne);
  view.reset({ ...final, speed: def.spec.spawnSpeed }, world);
  view.command('autopilot');
  let touchdown;
  view.on('touchdown', e => { touchdown ??= { ...e }; });
  input.pitch = 0;
  for (let i = 0; i < 180 * 30; i++) {
    if (view.pendingThrottle != null) {
      input.throttle = view.pendingThrottle;
      view.clearPendingThrottle();
    }
    host.step(1 / 30, input);
    const state = host.frame();
    rig?.update(1 / 30, state);
    assert.ok(!view.crashed && !view.tailStrike, view.crashReason);
    if (i !== 30 * 60) continue;
    const labels = words('capt');
    for (const value of [arrival, 'AP 1', 'LOC', 'G/S', 'FLAPS FULL']) assert.ok(labels.includes(value), value);
    assert.ok(words('mfd').includes(arrival));
    const s = createFlightState();
    readFlight(s, view, world, .03);
    const path = deviation(s, rw);
    assert.ok(Math.abs(path.lateral) < .01 && Math.abs(path.vertical) < .1);
    const highRight = deviation({ ...s, x: s.x - 100 * rw.dz, z: s.z + 100 * rw.dx, alt: s.alt + 100 }, rw);
    assert.ok(highRight.lateral < 0 && highRight.vertical < 0);
  }
  assert.ok(touchdown?.onRunway && Math.abs(touchdown.verticalSpeed) < 2, arrival);
  assert.ok(view.onGround && view.groundSpeed < 1 && world.isOnRunway(view.position.x, view.position.z));
  host.model.dispose?.();
  console.log('PASS staged A350', arrival, 'localizer, glide slope and autoland');
}

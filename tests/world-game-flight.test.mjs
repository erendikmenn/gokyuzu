// The page's map and scene factories with the real JS or WASM model.
// Play both ends of a World flight without drawing frames or loading audio.
import assert from 'node:assert/strict';
import * as T from 'three';
import { card, net, quality } from './small-world.mjs';
import { gameDirectory } from './world-game-directory.mjs';

globalThis.irtifaStageGame = true;
globalThis.matchMedia = () => ({ matches: false });
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null };
location.search = '?map=world&from=LTFM&to=YSSY&telemetry=0';
document.baseURI = location.href;
const directory = gameDirectory(), local = fetch;
globalThis.fetch = (url, options) => {
  const path = new URL(url, document.baseURI).pathname;
  if (path.startsWith('/js/dunya-2712-v1/')) {
    if (path.includes('/atlas/')) return Promise.resolve(new Response(null, { status: 204 }));
    return directory.respond(path, options.headers?.Range);
  }
  return local(url, options);
};
T.TextureLoader.prototype.load = () => new T.Texture();
for (const name of ['detail', 'waves']) net.files.set('assets/sf/terrain/' + name + '.png', new Uint8Array(8));
const { loadMap, pickMap, useMap } = await import('../src/maps/index.js');
const { createSFWorld } = await import('../src/world-sf/index.js');
const { createFixedWingModel, FDM } = await import('./fdm.mjs');
const { default: spec } = await import('../src/aircraft/a320neo/spec.js');
const id = pickMap(new URLSearchParams(location.search));
assert.equal(id, 'world');
const { map } = await loadMap(id);
useMap(id);
assert.deepEqual(map.fields.map(f => f.id), ['LTFM', 'YSSY']);

for (const final of [false, true]) {
  if (final) await map.selectAirport('YSSY');
  const { spawns, runways } = await loadMap(id);
  const spawn = final ? spawns.find(s => s.final) : spawns.find(s => !s.airborne && !s.gate);
  assert.equal(spawn.id, final ? 'WORLD-FINAL-YSSY' : 'WORLD-LTFM-17L');
  const renderer = card(), camera = new T.PerspectiveCamera(55, 1.6, .5, 100000), scene = new T.Scene();
  renderer.capabilities.maxTextureSize = 1024;
  renderer.copyTextureToTexture = () => {};
  const world = await createSFWorld({ renderer, camera, scene, map, runways, focus: spawn,
    quality: quality('low', 14, { shadows: false }), slowLine: null });
  assert.equal(world.runways, map.runways);
  assert.equal(world.terrain.object.parent, scene);
  assert.equal(world.terrain.object.children[0].material.name, 'sf-terrain');
  const strip = runways.airports[0].runways[0], [end] = strip.ends;
  assert.ok(scene.getObjectByName(map.field.id + ' ' + strip.id));
  assert.ok(Math.abs(Math.hypot(spawn.x - end.x, spawn.z - end.z) - (final ? 9000 : 55)) < .001);
  const start = map.module.practiceStart(spawn, world.terrain);
  const flight = createFixedWingModel(spec, { contacts: spec.contacts });
  const reset = () => {
    flight.reset(start, world, { approach: final });
    if (final) flight.command('autopilot');
  };
  try {
    reset();
    assert.equal(flight.onGround, !final);
    assert.equal(flight.autopilot.on, final);
    if (final) {
      flight.command('autopilot');
      assert.ok(!flight.autopilot.on);
      reset();
      assert.ok(flight.autopilot.on);
    }
    const initial = flight.position.clone();
    const wheels = () => flight.getVisualState().gearCompression.filter(c => c > 0).length;
    assert.equal(wheels(), final ? 0 : 3);
    const input = { throttle: 0, pitch: 0, roll: 0, yaw: 0, brake: 0 };
    let event, braked = false;
    flight.on(final ? 'touchdown' : 'takeoff', value => { event = value; });
    world.setPlayable();
    for (let t = 0; t < 60 * (final ? 240 : 75); t++) {
      if (flight.pendingThrottle != null) {
        input.throttle = flight.pendingThrottle;
        flight.pendingThrottle = null;
      }
      if (!final) {
        input.brake = t < 180 ? 1 : 0;
        input.throttle = 1;
        if (t === 179) assert.ok(flight.groundSpeed < .1 && flight.brakes > .9);
        if (flight.ias >= flight.vSpeeds.vr && !event) input.pitch = Math.min(1, input.pitch + .03);
        if (event) input.pitch = 0;
      }
      flight.step(1 / 60, input, world);
      assert.ok(!flight.crashed && !flight.ditched, flight.crashReason);
      if (t % 60 === 0) {
        camera.position.copy(flight.position);
        world.update(.1, camera);
      }
      if (event && flight.brakes > .25) braked = true;
      if (event && (final ? flight.groundSpeed < .25 : flight.agl > 35)) break;
    }
    assert.ok(event);
    if (final) {
      assert.ok(event.onRunway && braked && flight.groundSpeed < .25);
      assert.equal(wheels(), 3);
      assert.ok(world.isOnRunway(flight.position.x, flight.position.z));
    } else {
      assert.ok(!flight.onGround && flight.agl > 35);
      assert.equal(wheels(), 0);
    }
    reset();
    assert.ok(flight.position.distanceTo(initial) < .001);
    assert.equal(flight.onGround, !final);
    assert.equal(flight.autopilot.on, final);
    assert.equal(wheels(), final ? 0 : 3);
    console.log('PASS', FDM, spawn.id, final ? 'manual, AP, touchdown, braking, stop and reset' : 'brakes, liftoff, climb and reset');
  } finally {
    flight.dispose?.();
    world.terrain.dispose();
  }
}
assert.ok(!net.asked('/_e'));
process.exit(0); // small-world's independent clock keeps running

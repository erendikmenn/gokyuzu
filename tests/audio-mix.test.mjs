// Which slider moves which loop, room for the warnings in an airliner's cockpit, the angle of a passing jet, and the asset pack behind the code's loops.
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { ctx, flight, listen, net, sources, tick, wait } from './small-audio.mjs';
import { LOOPS } from '../src/audio/loops/index.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';

const spec = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
const profile = async (id) => (await import(`../src/audio/profiles/${id}.js`)).default;
const layer = (a, id) => a.debug().layers.find((l) => l.id.split('#')[0] === id);

for (const id of new Set([...AIRCRAFT_IDS, 'a350'])) {      // ---- every loop of an engine follows the engines' slider
  const p = await profile(id), a = await listen(id, { engine: 0, ambient: 1 }), f = flight(await spec(id), { rotorRPM: 1, torque: 0.5 });
  for (let i = 0; i < 4; i++) tick(a, f);
  const own = p.layers.filter((l) => l.perEngine).map((l) => l.id);
  for (const l of own) assert.equal(layer(a, l).g, 0, `${id}: ${l} sounds with the engines turned down`);
  assert.ok(id === 'uh60' || own.includes('cabin'), id);
  assert.ok(a.debug().layers.some((l) => l.g > 0), id + ': the wind stays');
}

{ // ---- an airliner's engines make room while the stick shaker runs, and come back
  const a = await listen('b737'), f = flight(await spec('b737')), cabin = () => layer(a, 'cabin').g;
  for (let i = 0; i < 60; i++) tick(a, f);
  const quiet = cabin();
  f.warnings = { stall: true };
  for (let i = 0; i < 20; i++) tick(a, f);
  assert.ok(a.debug().alerts.loops.length, 'the shaker runs');
  assert.ok(cabin() < 0.7 * quiet, `${cabin()} of ${quiet}`);
  f.warnings = {};
  for (let i = 0; i < 80; i++) tick(a, f);
  assert.ok(Math.abs(cabin() / quiet - 1) < 0.03);
  for (let i = 0; i < 60; i++) tick(a, f, 'exterior');
  const out = cabin(); f.warnings = { stall: true };
  for (let i = 0; i < 20; i++) tick(a, f, 'exterior');
  assert.equal(cabin(), out, 'outside nothing gives way');
}

{ // ---- the gain that follows the angle is the one of the place where the sound leaves: the delay line carries it from there
  const camera = new PerspectiveCamera(), world = { getGroundHeight: () => -200, isWater: () => false, isOnRunway: () => false, runways: { airports: [] } };
  const s = await spec('f16'), abeam = async (v) => {
    const a = await listen('f16'), f = flight(s, { throttle: 0.9, airspeed: v, ias: v, mach: v / 340, velocity: { x: 0, y: 0, z: -v }, engines: [{ n1: 1 }] });
    // (the jet passes 600 m beside the camera)
    for (let i = 40; i >= 0; i--) { f.position = { x: 600, y: 0, z: i * v * 0.05 - 6.8 }; ctx.currentTime += 0.05; a.update(0.05, f, { view: 'exterior', camera, world }); }
    return layer(a, 'roar_hi').ext;
  };
  const slow = await abeam(1), fast = await abeam(200);
  assert.ok(slow > 0 && Math.abs(fast / slow - 1) < 0.02, `beside the listener: ${fast} at 200 m/s, ${slow} at walking pace`);
}

{ // ---- a loop of the code that is gone: the asset pack's file of the same name plays
  const key = 'f16/roar_hi', file = `loops/${key}.m4a`;
  const playing = () => sources.filter((x) => x.loop && x.started !== undefined && x.buffer?.file?.includes(key));
  sources.length = net.asked.length = 0; net.gone = new RegExp(file);
  globalThis.Audio = class { canPlayType() { return 'probably'; } };
  await listen('f16'); await wait(200);
  assert.equal(net.asked.filter((u) => u.includes(file)).length, 1, 'asked for once');
  assert.ok(playing().length === 1 && playing()[0].buffer.file.includes(`assets/audio/${key}.wav`), JSON.stringify(net.asked.filter((u) => u.includes(key))));
  assert.ok(LOOPS[key]); net.gone = null;
}
console.log('PASS engine slider, room for warnings, angle of a passing jet, pack behind the code');

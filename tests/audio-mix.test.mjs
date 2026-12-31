// Which slider moves which loop, room for the warnings in an airliner's cockpit, the angle of a passing jet, and the asset pack behind the code's loops.
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { ctx, flight, listen, net, sources, tick, wait } from './small-audio.mjs';
import { LOOPS } from '../src/audio/loops/index.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';

const spec = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
const profile = async (id) => (await import(`../src/audio/profiles/${id}.js`)).default;
Math.random = () => 0.5;      // (no gusts)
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
  assert.ok(cabin() < 0.7 * quiet && cabin() > 0.55 * quiet, `${cabin()} of ${quiet}`);
  f.warnings = {};
  for (let i = 0; i < 80; i++) tick(a, f);
  assert.ok(Math.abs(cabin() / quiet - 1) < 0.03);
  a.play('v_minimums'); await wait(5);
  for (let i = 0; i < 12; i++) tick(a, f);
  assert.ok(cabin() < 0.7 * quiet, 'and for a word');
  for (let i = 0; i < 80; i++) tick(a, f);
  for (let i = 0; i < 60; i++) tick(a, f, 'exterior');
  const out = cabin(); f.warnings = { stall: true };
  for (let i = 0; i < 20; i++) tick(a, f, 'exterior');
  assert.equal(cabin(), out, 'outside nothing gives way');
  f.warnings = {}; for (let i = 0; i < 160; i++) tick(a, f);
  a.play('apDisconnect'); await wait(5);
  tick(a, f); assert.ok(cabin() < 0.95 * quiet && cabin() > 0.7 * quiet, 'it gives way gently, not at once');
  for (let i = 0; i < 12; i++) tick(a, f);
  assert.ok(a.debug().apd && cabin() < 0.7 * quiet, 'room for the autopilot warning too');
  for (let i = 0; i < 160; i++) tick(a, f);
  assert.ok(!a.debug().apd && Math.abs(cabin() / quiet - 1) < 0.03, `back after it: ${cabin()} of ${quiet}`);
  f.warnings = { stall: true }; a.setVolumes({ voice: 0 });
  for (let i = 0; i < 80; i++) tick(a, f);
  assert.ok(Math.abs(cabin() / quiet - 1) < 0.03, 'nor for a warning turned down to nothing');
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
  const key = 'f16/roar_hi', cabin = 'f16/cabin', real = globalThis.fetch;
  globalThis.fetch = async (url) => (/audio\/manifest\.json/.test(url) ? { ok: true, json: async () => ({ [key]: { lufs: -20 } }) } : real(url));
  const file = `loops/${key}.m4a`;
  const playing = () => sources.filter((x) => x.loop && x.started !== undefined && x.buffer?.file?.includes(key));
  sources.length = net.asked.length = 0; net.gone = new RegExp(`${file}|loops/${cabin}`);
  globalThis.Audio = class { canPlayType() { return 'probably'; } };
  const a = await listen('f16'); await wait(200);
  assert.ok(playing().length === 2 && playing()[0].buffer.file.includes(`assets/audio/${key}.wav`), JSON.stringify(net.asked.filter((u) => u.includes(key))));
  assert.ok(!net.asked.some((u) => u.includes(`assets/audio/${cabin}`)), 'the pack is not asked for what it does not have');
  await a.loadAircraft('uh60'); await a.loadAircraft('f16'); await wait(200);
  assert.equal(net.asked.filter((u) => u.includes(file)).length, 1, 'asked for once, also after a change of aircraft');
  assert.ok(LOOPS[key] && LOOPS[cabin]); net.gone = null; globalThis.fetch = real;
}
{ // ---- a browser that cannot play AAC, or fails at it: the cabin, which the asset pack lacks, comes as MP3, with its loop and its level
  const file = 'loops/f16/cabin', decode = AudioContext.prototype.decodeAudioData;
  for (const can of ['', 'probably']) {
    globalThis.Audio = class { canPlayType() { return can; } };
    AudioContext.prototype.decodeAudioData = function (d) { return /\.m4a/.test(d.file) ? Promise.reject(new Error('no AAC')) : decode.call(this, d); };
    sources.length = net.asked.length = 0;
    const a = await listen('f16'), f = flight(await spec('f16')); await wait(200); for (let i = 0; i < 20; i++) tick(a, f);
    const own = sources.filter((s) => s.loop && s.started !== undefined && s.buffer?.file?.includes(file));
    assert.ok(own.length === 1 && own[0].buffer.file.endsWith(`${file}.mp3?v=${LOOPS['f16/cabin'].mp3}`), JSON.stringify(net.asked.filter((u) => u.includes('cabin'))));
    assert.ok(own[0].loopStart === 0.1 && Math.abs(own[0].loopEnd - 6.1) < 1e-6 && layer(a, 'cabin').g > 0.05);
    assert.equal(net.asked.some((u) => u.includes(`${file}.m4a`)), !!can);
  }
  AudioContext.prototype.decodeAudioData = decode; globalThis.Audio = class { canPlayType() { return 'probably'; } };
}
{ // ---- … and a word of the code that is gone: the pack's
  const key = 'b737/v_pullup', real = globalThis.fetch;
  globalThis.fetch = async (url) => (/audio\/manifest\.json/.test(url) ? { ok: true, json: async () => ({ [key]: { m4a: true } }) } : real(url));
  net.asked.length = 0; net.gone = /src\/audio\/voices\/b737\/v_pullup/;
  await listen('b737'); await wait(200);
  assert.deepEqual(net.asked.filter((u) => u.includes(key)).map((u) => u.replace(/^.*\/(src|assets)\//, '$1/').replace(/\?.*/, '')), [`src/audio/voices/${key}.mp3`, `assets/audio/${key}.m4a`]);
  net.gone = null; globalThis.fetch = real;
}
{ // ---- every loop of the code plays the window between its guards, and what is silent sleeps
  sources.length = 0; const a = await listen('f22'), f = flight(await spec('f22')); await wait(200);
  const own = sources.filter((x) => x.loop && x.buffer?.file?.includes('/src/audio/loops/'));
  assert.ok(own.length > 20);
  for (const x of own) { const l = LOOPS[x.buffer.file.replace(/^.*\/loops\/|\.m4a.*$/g, '')]; assert.ok(x.loopStart === l.loopStart && Math.abs(x.loopEnd - l.loopStart - l.loopDur) < 1e-6, x.buffer.file); }
  for (let i = 0; i < 60; i++) tick(a, f, 'exterior');
  for (const l of a.debug().layers.filter((l) => /^ab/.test(l.id))) assert.ok(l.asleep, l.id);
}
{ // ---- a jet that comes closer is louder ahead of it, by 6 dB at most
  const camera = new PerspectiveCamera(), world = { getGroundHeight: () => -200, isWater: () => false, isOnRunway: () => false, runways: { airports: [] } }, s = await spec('f16');
  const ahead = async (mach) => { const a = await listen('f16'), f = flight(s, { throttle: 0.9, mach, velocity: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 400 }, engines: [{ n1: 1 }] }); for (let i = 0; i < 20; i++) { ctx.currentTime += 0.05; a.update(0.05, f, { view: 'exterior', camera, world }); } return layer(a, 'roar_hi').ext; };
  const still = await ahead(0), fast = await ahead(0.9);
  assert.ok(fast / still > 1.9 && fast / still < 2.05, `${(fast / still).toFixed(2)} times`);
}
{ // ---- the gusts of a jet at full power: heard, but no wah-wah
  const camera = new PerspectiveCamera(), world = { getGroundHeight: () => -200, isWater: () => false, isOnRunway: () => false, runways: { airports: [] } };
  let seed = 7; const still = Math.random; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const a = await listen('f16'), f = flight(await spec('f16'), { velocity: { x: 0, y: 0, z: 0 }, position: { x: 500, y: 0, z: 0 }, throttle: 0.9, engines: [{ n1: 1 }] }), gains = [];
  for (let i = 0; i < 600; i++) { ctx.currentTime += 0.05; a.update(0.05, f, { view: 'exterior', camera, world }); if (i > 60) gains.push(20 * Math.log10(layer(a, 'roar_hi').ext)); }
  const swing = Math.max(...gains) - Math.min(...gains);
  assert.ok(swing > 3 && swing < 9, `${swing.toFixed(1)} dB between the strongest and the weakest gust`);
  Math.random = still;
}

{ // ---- from outside into the cockpit: the delay line stays where it is until the outside has faded
  const camera = new PerspectiveCamera(), world = { getGroundHeight: () => -200, isWater: () => false, isOnRunway: () => false, runways: { airports: [] } };
  const delays = [], make = AudioContext.prototype.createDelay;
  AudioContext.prototype.createDelay = function () { const d = make.call(this), p = d.delayTime, set = p.setValueAtTime; p.setValueAtTime = function (x) { delays.push(ctx.currentTime); return set.call(this, x); }; return d; };
  const a = await listen('f16'), f = flight(await spec('f16'), { velocity: { x: 0, y: 0, z: 0 }, position: { x: 60, y: 0, z: 0 } });
  const go = (view, n) => { for (let i = 0; i < n; i++) { ctx.currentTime += 0.05; a.update(0.05, f, { view, camera, world }); } };
  go('exterior', 40); camera.position.set(60, 1, 0); camera.updateMatrixWorld(); delays.length = 0;
  const at = ctx.currentTime; go('cockpit', 30);
  assert.ok(delays.every((t) => t > at + 0.35), `delay lines moved ${delays.map((t) => (t - at).toFixed(2))} s after the switch`);
  AudioContext.prototype.createDelay = make;
}
console.log('PASS engine slider, room for warnings, angle of a passing jet, pack behind the code');

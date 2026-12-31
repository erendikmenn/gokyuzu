// Real profiles and dispatcher, local transport and Web Audio stand-ins.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { flight, sources, tick } from './small-audio.mjs';
import { createAudioSystem } from '../src/audio/index.js';
import { LOOPS } from '../src/audio/loops/index.js';
import a350 from '../src/aircraft/a350/spec.js';
import { AIRCRAFT_IDS } from '../src/sim/schema.js';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
performance.now = Date.now;
Math.random = () => .5;
const flush = () => new Promise(resolve => setImmediate(resolve));
async function advance(ms) {
  mock.timers.tick(ms);
  await flush();
}

const base = new URL('../assets/audio/', import.meta.url).href, code = new URL('../src/audio/loops/', import.meta.url).href;   // (the engine loops come with the code)
const short = url => url.slice((url.startsWith(code) ? code : base).length);
const requests = [], decoded = [], warnings = [];
const attempts = key => requests.filter(file => file.startsWith(key + '.'));
const starts = key => sources.filter(s => s.started !== undefined && (s.buffer?.file?.startsWith(base + key + '.') || s.buffer?.file?.startsWith(code + key + '.')));
const decode = AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData = function (data) {
  decoded.push(short(data.file));
  return decode.call(this, data);
};
console.warn = (...args) => warnings.push(args.join(' '));
const refused = status => new Response(null, { status });
const aac = { m4a: 1, h: { m4a: 'compressed', wav: 'master' } };
const compressed = key => key + '.m4a?v=compressed';
function missOnce(...files) {
  const pending = new Set(files);
  return file => pending.delete(file) ? refused(502) : null;
}

async function begin(id, manifest, respond, { slow = false } = {}) {
  await import(`../src/audio/profiles/${id}.js`);
  requests.length = decoded.length = sources.length = warnings.length = 0;
  globalThis.Audio = class { canPlayType() { return 'probably'; } };
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/runways.json')) return Response.json({ airports: [] });
    if (url === base + 'manifest.json') return Response.json(manifest);
    const file = short(url);
    requests.push(file);
    return await respond(file, init) || {
      ok: true, status: 200, arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { file: url }),
    };
  };
  const audio = createAudioSystem({ settings: false });
  audio.start();
  const ready = audio.loadAircraft(id, { slow });
  await flush();
  assert.equal(audio.debug().aircraft, id);
  return { audio, ready };
}
async function load(...args) {
  const { audio, ready } = await begin(...args);
  await ready;
  return audio;
}

const flap = 'a350/flap_lever', tyre = 'a350/touchdown_light';
{
  const file = compressed(flap);
  const audio = await load('a350', { [flap]: aac }, missOnce(file));
  assert.deepEqual(attempts(flap), [file]);
  await advance(499);
  assert.deepEqual(attempts(flap), [file], 'wait before retrying');
  await advance(1);
  assert.deepEqual(attempts(flap), [file, file], 'retry the preload before the first detent');
  assert.equal(decoded.filter(f => f === file).length, 1);
  assert.equal(starts(flap).length, 0);
  const f = flight(a350);
  tick(audio, f);
  f.flapsIndex = 1;
  tick(audio, f);
  await flush();
  assert.equal(starts(flap).length, 1);
  assert.equal(attempts(flap).length, 2, 'first detent plays from cache');
  assert.deepEqual(warnings, []);
}

{ // Contact can repeat every few frames. A failed sample must not poll the server.
  const file = compressed(tyre);
  let down = true, cancelled = 0;
  const audio = await load('a350', { [tyre]: aac }, name => {
    if (name === file && down) return { ok: false, status: 502, body: { async cancel() { cancelled++; } } };
  });
  const pending = audio.buffer(tyre);
  await advance(500);
  assert.equal(audio.buffer(tyre), pending, 'same promise through backoff');
  await advance(1500);
  assert.equal(await pending, null);
  for (let i = 0; i < 60; i++) { audio.play('touchdown'); await flush(); }
  assert.deepEqual(attempts(tyre), [file, file, file]);
  assert.equal(cancelled, 3);
  assert.equal(warnings.filter(w => w.includes(tyre)).length, 1);
  down = false;
  await advance(60000);
  assert.equal(attempts(tyre).length, 3);
  assert.equal(starts(tyre).length, 0);
  audio.play('touchdown');
  await flush();
  assert.equal(attempts(tyre).length, 4);
  assert.equal(starts(tyre).length, 1);
}

{
  const audio = await load('a350', { [flap]: aac, [tyre]: aac }, file => {
    if (file === compressed(flap) || file === compressed(tyre)) return refused(404);
    if (file.startsWith(tyre + '.wav')) return refused(403);
    if (file.startsWith(flap + '.wav') && attempts(flap).length === 2) return refused(502);
  });
  await advance(500);
  audio.play('flapLever');
  audio.play('touchdown');
  await flush();
  assert.equal(starts(flap).length, 1);
  assert.equal(starts(tyre).length, 0);
  await audio.loadAircraft('f4');
  await audio.loadAircraft('a350');
  await flush();
  const wav = flap + '.wav?v=master';
  assert.deepEqual(attempts(flap), [compressed(flap), wav, wav, wav], 'stay on WAV across aircraft changes');
  assert.deepEqual(attempts(tyre), [compressed(tyre), tyre + '.wav?v=master']);
}

{ // Three stalled preloads, one live slot. Repeated calls promote a single queued job.
  const held = [];
  const audio = await load('a350', {}, file => {
    if ((held.length < 3 && file.startsWith('a350/v_')) || file === flap + '.wav') return new Promise(resolve => held.push(resolve));
  });
  assert.equal(held.length, 3);
  audio.play('flapLever');
  audio.play('flapLever');
  audio.play('touchdown');
  await flush();
  assert.equal(held.length, 4);
  assert.deepEqual(attempts(flap), [flap + '.wav']);
  assert.deepEqual(attempts(tyre), []);
  held.pop()();
  await flush();
  assert.equal(starts(flap).length, 1);
  assert.equal(starts(tyre).length, 1);
  held.forEach(resolve => resolve());
  await flush();
  assert.equal(attempts(flap).length, 1);
  assert.equal(attempts(tyre).length, 1);
}

for (const reset of ['late', 'suspended clock', 'worker', 'flight', 'pause', 'mute']) {
  const boom = 'common/sonic_boom';
  const audio = await load('a350', {}, missOnce(flap + '.wav', boom + '.wav'));
  const f = flight(a350);
  tick(audio, f);
  audio.play('flapLever');
  audio.play('sonicBoom');
  if (reset === 'late') audio.context.currentTime += .6;
  if (reset === 'worker') { audio.update(.05, f, { resetting: true }); tick(audio, f); }
  if (reset === 'flight') { f.resets++; tick(audio, f); }
  if (reset === 'pause') { audio.setPaused(true); audio.setPaused(false); tick(audio, f); }
  if (reset === 'mute') { audio.setMuted(true); audio.setMuted(false); tick(audio, f); }
  await advance(reset === 'suspended clock' ? 600 : 500);
  for (const key of [flap, boom]) {
    assert.equal(attempts(key).length, 2);
    assert.equal(starts(key).length, 0, reset + ' retires ' + key);
  }
  audio.play('flapLever');
  audio.play('sonicBoom');
  await flush();
  for (const key of [flap, boom]) assert.equal(starts(key).length, 1, 'fresh event uses recovered buffer');
}

{ // Release during backoff, then request the same file again before the old timer fires.
  const audio = await load('a350', {}, missOnce(flap + '.wav'));
  audio.play('flapLever');
  const old = audio.buffer(flap);
  audio.forget(flap);
  const fresh = audio.buffer(flap);
  assert.notEqual(old, fresh);
  assert.equal(await old, null);
  assert.ok(await fresh);
  await advance(5000);
  assert.equal(audio.buffer(flap), fresh);
  assert.equal(attempts(flap).length, 2);
  assert.equal(starts(flap).length, 0);
  assert.deepEqual(warnings, []);
}

{ // A late body from A must not replace the second A's cached job.
  let finish, signal;
  const audio = await load('a350', {}, (file, init) => {
    if (file === flap + '.wav' && !signal) {
      signal = init.signal;
      return new Promise(resolve => { finish = resolve; });
    }
  });
  audio.play('flapLever');
  const old = audio.buffer(flap);
  await audio.loadAircraft('f4');
  assert.ok(signal.aborted);
  await audio.loadAircraft('a350');
  const fresh = audio.buffer(flap);
  assert.ok(await fresh);
  finish(refused(502));
  await advance(5000);
  assert.equal(await old, null);
  assert.equal(audio.buffer(flap), fresh);
  assert.equal(attempts(flap).length, 2);
  assert.equal(decoded.filter(f => f === flap + '.wav').length, 1);
  assert.equal(starts(flap).length, 0);
  assert.deepEqual(warnings, []);
}

{ // A short gear movement can be over before the old layer timer runs.
  const gear = 'a350/gear_motor', file = compressed(gear);
  const { audio, ready } = await begin('a350', { [gear]: { ...aac, loopStart: .1, loopDur: .6 } }, missOnce(file));
  const f = flight(a350);
  tick(audio, f);
  f.gear = .1;
  tick(audio, f);
  assert.deepEqual(attempts(gear), [file]);
  await advance(500);
  assert.deepEqual(attempts(gear), [file, file], 'gear motor recovers during first use');
  await ready;
  assert.equal(starts(gear).length, 1);
  assert.equal(starts(gear)[0].loopStart, .1);
  assert.equal(starts(gear)[0].loopEnd, .7);
  f.gear = .2;
  tick(audio, f);
  const motor = () => audio.debug().layers.find(l => l.id === 'gear_motor');
  assert.ok(motor().loaded && motor().g > 0);
  f.gear = 1;
  tick(audio, f);
  await advance(6000);
  assert.equal(motor().g, 0);
  assert.equal(starts(gear).length, 1);
  assert.deepEqual(warnings, []);
}

{ // A live mechanism gets the single reserved slot even when every initial GET stalls.
  const held = [];
  let blocked = true;
  const { audio, ready } = await begin('a350', {}, () => {
    if (blocked) return new Promise(resolve => held.push(resolve));
  });
  assert.equal(requests.length, 3, 'background limit includes engine layers');
  const f = flight(a350, { gear: .05 }); // already unlocked, only the motor is needed
  tick(audio, f);
  f.gear = .1;
  tick(audio, f);
  await flush();
  assert.equal(requests.length, 4);
  assert.equal(requests.at(-1), 'a350/gear_motor.wav');
  audio.play('flapLever');
  await flush();
  assert.equal(requests.length, 4, 'a second live cue waits');
  blocked = false;
  held.forEach(resolve => resolve());
  await ready;
  await flush();
  assert.equal(starts('a350/gear_motor').length, 1);
  assert.equal(starts(flap).length, 1);
}

{ // No extra layer timer after the retry budget. Motion can ask again after backoff.
  const gear = 'a350/gear_motor', file = compressed(gear);
  let down = true;
  const { audio, ready } = await begin('a350', { [gear]: aac }, name => name === file && down && refused(502));
  await advance(500);
  await advance(1500);
  await ready;
  const f = flight(a350);
  tick(audio, f);
  for (let i = 0; i < 60; i++) { f.gear += .005; tick(audio, f); await flush(); }
  assert.deepEqual(attempts(gear), [file, file, file]);
  assert.equal(warnings.filter(w => w.includes(gear)).length, 1);
  f.gear = 1;
  tick(audio, f);
  down = false;
  await advance(60000);
  tick(audio, f);
  await flush();
  assert.equal(attempts(gear).length, 3, 'no idle polling');
  f.gear = .95;
  tick(audio, f);
  await flush();
  assert.equal(attempts(gear).length, 4);
  assert.equal(starts(gear).length, 1);
}

{ // The response starts, but its body breaks. Changing aircraft during
  // backoff must retire both engines' pending callbacks and the old GET.
  const fan = 'a350/fan_lo';
  let signal;
  const { audio, ready } = await begin('a350', {}, (file, init) => {
    if (file === `${fan}.m4a?v=${LOOPS[fan].h}` && !signal) {
      signal = init.signal;
      return { ok: true, async arrayBuffer() { throw new TypeError('Error in body stream'); } };
    }
  });
  const old = audio.buffer(fan);
  await audio.loadAircraft('f4');
  assert.ok(signal.aborted);
  await ready;
  assert.equal(await old, null);
  await audio.loadAircraft('a350');
  await advance(10000);
  assert.equal(attempts(fan).length, 2);
  assert.equal(decoded.filter(f => f.startsWith(fan + '.m4a')).length, 1);
  assert.equal(starts(fan).length, 2);
  assert.deepEqual(warnings, []);
}

{ // Refusals survive eviction. A missing AAC with a working master stays on WAV.
  const gear = 'a350/gear_motor', roll = 'a350/roll';
  const audio = await load('a350', { [gear]: aac, [roll]: aac }, file => {
    if (file.startsWith(gear + '.')) return refused(404);
    if (file === compressed(roll)) return refused(410);
  });
  await audio.loadAircraft('f4');
  await audio.loadAircraft('a350');
  await advance(60000);
  assert.deepEqual(attempts(gear), [compressed(gear), gear + '.wav?v=master']);
  const wav = roll + '.wav?v=master';
  assert.deepEqual(attempts(roll), [compressed(roll), wav, wav]);
  assert.equal(starts(gear).length, 0);
  assert.equal(starts(roll).length, 2);
}

{ // Slow preload and a demand arriving before it share the body retry.
  const file = flap + '.wav';
  const audio = await load('a350', {}, name => {
    if (name === file && attempts(flap).length === 1) {
      return { ok: true, async arrayBuffer() { throw new TypeError('Error in body stream'); } };
    }
  }, { slow: true });
  await advance(2900);
  assert.deepEqual(attempts(flap), []);
  audio.play('flapLever');
  await flush();
  const pending = audio.buffer(flap);
  await advance(100);
  assert.deepEqual(attempts(flap), [file]);
  assert.equal(audio.buffer(flap), pending);
  audio.play('flapLever');
  await advance(400);
  assert.ok(await pending);
  assert.deepEqual(attempts(flap), [file, file]);
  assert.equal(starts(flap).length, 1);
  assert.equal(decoded.filter(f => f === file).length, 1);
}

// The wire IDs currently exclude the A350. Use each profile's actual file
// mapping (including shared banks), with and without a published AAC version.
const fleet = new Set([...AIRCRAFT_IDS, 'a350']);
for (const id of fleet) {
  const { default: p } = await import(`../src/audio/profiles/${id}.js`);
  const engine = p.layers.find(l => /^(fan_lo|whine_lo|rotor)$/.test(l.id));
  const roll = p.layers.find(l => l.id === 'roll');
  const shot = p.mech.helicopter ? 'noseTouch' : 'touchdownLight';
  const keys = [engine.file, roll.file, p.shots[shot]];
  for (const m4a of [true, false]) {
    const manifest = m4a ? Object.fromEntries(keys.map(k => [k, aac])) : {};
    const files = keys.map(k => LOOPS[k] ? `${k}.m4a?v=${LOOPS[k].h}` : m4a ? compressed(k) : k + '.wav');
    const { audio, ready } = await begin(id, manifest, missOnce(...files));
    for (const [i, key] of keys.entries()) assert.deepEqual(attempts(key), [files[i]], id + ' preloads ' + key);
    const pending = audio.buffer(engine.file);
    assert.equal(audio.buffer(engine.file), pending);
    await advance(500);
    for (const [i, key] of keys.entries()) {
      assert.deepEqual(attempts(key), [files[i], files[i]], id + ' retries ' + key);
      assert.equal(decoded.filter(f => f === files[i]).length, 1);
    }
    await ready;
    assert.equal(audio.buffer(engine.file), pending);
    assert.equal(starts(engine.file).length, engine.perEngine ? p.engines : 1);
    assert.ok(starts(engine.file).every(s => s.loop && s.buffer === starts(engine.file)[0].buffer));
    assert.equal(starts(roll.file).length, 1);
    assert.equal(starts(p.shots[shot]).length, 0);
    audio.play(shot);
    await flush();
    assert.equal(starts(p.shots[shot]).length, 1);
    assert.equal(attempts(p.shots[shot]).length, 2);
    assert.deepEqual(warnings, []);
  }
}
console.log(`PASS ${fleet.size} aircraft M4A/WAV layers and effects, bounded retries, live priority and cancellation`);

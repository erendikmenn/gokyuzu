// Exercise the flight's actual dispatcher and buffer cache. No device, media or network.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { flight, sources, tick } from './small-audio.mjs';
import { SCENARIOS } from './audio-fleet-calls.mjs';
import { createAudioSystem } from '../src/audio/index.js';
import { VOICES } from '../src/audio/voices/index.js';
import a350 from '../src/aircraft/a350/spec.js';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
performance.now = Date.now;
Math.random = () => .5; // deterministic backoff jitter
const flush = () => new Promise(resolve => setImmediate(resolve));
async function advance(ms) {
  mock.timers.tick(ms);
  await flush();
}

const base = new URL('../assets/audio/', import.meta.url).href, voices = new URL('../src/audio/voices/', import.meta.url).href;
const short = url => url.slice((url.startsWith(voices) ? voices : base).length);
const requests = [], decoded = [], warnings = [];
const decode = AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData = function (data) {
  decoded.push(short(data.file));
  return decode.call(this, data);
};
console.warn = (...args) => warnings.push(args.join(' '));
const started = () => sources.filter(s => s.started !== undefined && s.buffer?.file && !s.loop)
  .map(s => short(s.buffer.file));

async function load(id, manifest, respond, { muted = false, slow = false, aac = true } = {}) {
  requests.length = decoded.length = sources.length = warnings.length = 0;
  globalThis.Audio = class { canPlayType() { return aac ? 'probably' : ''; } };
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/runways.json')) return Response.json({ airports: [] });
    if (url === base + 'manifest.json') return Response.json(manifest);
    const file = short(url);
    requests.push(file);
    const failure = await respond(file, init);
    if (failure) return failure;
    return { ok: true, status: 200, arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { file: url }) };
  };
  const audio = createAudioSystem({ settings: false });
  if (muted) audio.setMuted(true);
  audio.start();
  await audio.loadAircraft(id, { slow });
  await flush();
  return audio;
}

const keys = ['a350/v_terrain2', 'a350/v_terrain', 'a350/v_toolow_flaps'];
const manifest = Object.fromEntries(keys.map((key, i) => [key, { m4a: 10, h: { m4a: 'aac' + i, wav: 'wav' + i } }]));
const files = keys.map((key, i) => key + '.m4a?v=aac' + i);
const attempts = key => requests.filter(file => file.startsWith(key + '.'));
function missOnce(...names) {
  const unavailable = new Set(names);
  return file => unavailable.delete(file) ? new Response(null, { status: 502 }) : undefined;
}

{
  const audio = await load('a350', manifest, missOnce(...files));
  for (const [i, key] of keys.entries()) assert.deepEqual(attempts(key), [files[i]], key + ' is preloaded');
  assert.ok(files.every(file => !decoded.includes(file)));
  await advance(1000);
  for (const [i, key] of keys.entries()) {
    assert.deepEqual(attempts(key), [files[i], files[i]], key + ' recovers before the first warning');
    assert.equal(decoded.filter(f => f === files[i]).length, 1);
  }
  assert.deepEqual(warnings, []);
  assert.deepEqual(started(), [], 'a retry alone never speaks');

  // Closing terrain with and without landing flaps (Mode 2), then low with gear down and flaps up (Mode 4B).
  for (const [i, [height, flaps, tag]] of [[1200, 0, 'm2'], [750, 5, 't1'], [190, 0, 'toolowflaps']].entries()) {
    const f = flight(a350, { gear: 1, gearHandleDown: true, flapsIndex: flaps, flaps: flaps ? 1 : 0,
      ias: 72, airspeed: 72, verticalSpeed: .3, agl: height * .3048 });
    for (let k = 0; k < 55; k++) {
      if (i < 2 && k >= 34) f.agl -= 6 * .3048;
      tick(audio, f);
    }
    await flush();
    assert.equal(audio.trace.findLast(e => e.kind === 'voice')?.id, 'gpws:' + tag);
    assert.deepEqual(started(), files.slice(0, i + 1), 'each warning starts once');
    assert.equal(attempts(keys[i]).length, 2, 'no demand fetch after recovery');
  }
}

{ // If every warning stalls, an actual call still gets through, ahead of the backlog.
  let unblock;
  const stalled = new Promise(resolve => { unblock = resolve; });
  const audio = await load('a350', manifest, file => {
    if (file.startsWith('a350/v_') && file !== files[2]) return stalled;
  });
  const waiting = requests.filter(f => f.startsWith('a350/v_'));
  assert.ok(waiting.length > 0 && waiting.length <= 3, 'bounded background requests: ' + waiting.length);
  assert.deepEqual(attempts(keys[2]), []);
  audio.play('v_toolow_flaps');
  audio.play('v_toolow_flaps');
  await flush();
  assert.deepEqual(started(), [files[2]], 'demand bypasses stalled background work');
  unblock();
  await flush();
  assert.deepEqual(attempts(keys[2]), [files[2]]);
  assert.equal(decoded.filter(f => f === files[2]).length, 1);
  assert.deepEqual(started(), [files[2]], 'draining the preload cannot replay a call');
}

{ // A persistent gateway failure is not a reason to ask for WAV, or to retry on every frame.
  let down = true, cancelled = 0;
  const audio = await load('a350', manifest, file => {
    if (file === files[0] && down) return { ok: false, status: 502, body: { async cancel() { cancelled++; } } };
  });
  assert.deepEqual(attempts(keys[0]), [files[0]]);
  await advance(500);
  assert.equal(attempts(keys[0]).length, 2);
  await advance(1500);
  assert.deepEqual(attempts(keys[0]), [files[0], files[0], files[0]]);
  assert.equal(cancelled, 3, 'release failed responses');
  assert.equal(warnings.filter(w => w.includes(keys[0])).length, 1);
  for (let i = 0; i < 60; i++) {
    audio.play('v_terrain2');
    await flush();
  }
  assert.equal(attempts(keys[0]).length, 3, 'no hot retry loop after the last attempt');
  assert.equal(audio.trace.filter(e => e.kind === 'voice').length, 0, 'failed calls do not occupy the channel every frame');
  assert.deepEqual(started(), []);
  assert.ok(!decoded.includes(files[0]));
  down = false;
  await advance(60000);
  assert.equal(attempts(keys[0]).length, 3, 'no perpetual timer');
  audio.play('v_terrain2');
  await flush();
  assert.deepEqual(started(), [files[0]], 'a new call after backoff can recover');
}

{ // One try per missing format, including the existing WAV fallback, even after repeated calls.
  const audio = await load('a350', manifest, file => {
    if (file.startsWith(keys[0] + '.')) return new Response(null, { status: 403 });
    if (file.startsWith(keys[1] + '.')) return new Response(null, { status: 404 });
  });
  for (let i = 0; i < 3; i++) {
    await advance(60000);
    assert.equal(await audio.buffer(keys[0]), null);
    assert.equal(await audio.buffer(keys[1]), null);
  }
  await audio.loadAircraft('f4');
  await audio.loadAircraft('a350');
  await flush();
  for (const i of [0, 1]) assert.deepEqual(attempts(keys[i]), [files[i], keys[i] + '.wav?v=wav' + i]);
}

{ // If the fallback also fails, only its transient status may be retried later.
  let offline = true;
  const wav = keys[1] + '.wav?v=wav1';
  const audio = await load('a350', manifest, file => {
    if (file === files[1]) return new Response(null, { status: 403 });
    if (file === wav && offline) return new Response(null, { status: 502 });
  });
  await advance(500);
  await advance(1500);
  assert.deepEqual(attempts(keys[1]), [files[1], wav, wav, wav]);
  offline = false;
  await advance(3000);
  audio.play('v_terrain');
  await flush();
  assert.deepEqual(attempts(keys[1]), [files[1], wav, wav, wav, wav]);
  assert.deepEqual(started(), [wav]);
}

{ // A silent, failed A/P warning must not suppress other radio traffic for the 30 s safety cap.
  const audio = await load('a350', {}, file => file === 'a350/cavalry.wav' ? new Response(null, { status: 502 }) : null);
  audio.play('apDisconnect');
  assert.ok(audio.apdActive);
  await advance(500);
  await advance(1500);
  assert.equal(attempts('a350/cavalry').length, 3);
  assert.equal(audio.apdActive, false);
  assert.equal(audio.alertActive, false);
  assert.deepEqual(started(), []);
}

{ // Leave one GET in backoff and another in flight, then change aircraft.
  let finish, inFlight;
  const audio = await load('a350', manifest, (file, init) => {
    if (file === files[0]) return new Response(null, { status: 502 });
    if (file === files[1]) {
      inFlight = init?.signal;
      return new Promise(resolve => { finish = resolve; });
    }
  });
  audio.play('v_terrain');
  const old = audio.buffer(keys[1]);
  await audio.loadAircraft('f4');
  assert.ok(inFlight?.aborted, 'cancel the request for the old aircraft');
  finish(); // a late response from a transport that ignored abort
  await advance(30000);
  assert.equal(await old, null);
  assert.deepEqual(attempts(keys[0]), [files[0]]);
  assert.deepEqual(attempts(keys[1]), [files[1]]);
  assert.ok(!decoded.includes(files[1]));
  assert.deepEqual(started(), []);
  assert.deepEqual(warnings, []);
}

// The public name lookup can try aircraft/name, aircraft/v_name, then common/name.
for (const hold of ['aircraft', 'mute', 'alternate', 'live']) {
  const waitingForVoice = hold === 'alternate' || hold === 'live';
  const missVoice = missOnce(files[1]);
  let finish;
  const audio = await load('a350', manifest, file => {
    if (file === 'a350/terrain.wav') {
      if (waitingForVoice) return new Response(null, { status: 404 });
      return new Promise(resolve => { finish = () => resolve(new Response(null, { status: 404 })); });
    }
    if (waitingForVoice) return missVoice(file);
  });
  audio.play('terrain');
  await flush();
  if (hold === 'mute') { audio.setMuted(true); audio.setMuted(false); }
  else if (hold !== 'live') await audio.loadAircraft('f4');
  finish?.();
  await advance(500);
  assert.deepEqual(attempts('a350/terrain'), ['a350/terrain.wav']);
  assert.deepEqual(attempts(keys[1]), hold === 'live' ? [files[1], files[1]] : [files[1]], hold);
  assert.deepEqual(attempts('common/terrain'), []);
  assert.deepEqual(started(), hold === 'live' ? [files[1]] : [], hold);
}

{ // An explicit release also retires work in backoff, even if the same name is requested again.
  const audio = await load('a350', manifest, missOnce(files[0]));
  const old = audio.buffer(keys[0]);
  audio.forget(keys[0]);
  const fresh = await audio.buffer(keys[0]);
  await advance(5000);
  assert.equal(await old, null);
  assert.ok(fresh && fresh === await audio.buffer(keys[0]));
  assert.deepEqual(attempts(keys[0]), [files[0], files[0]]);
  assert.equal(decoded.filter(f => f === files[0]).length, 1);
}

{ // A retired backlog must not take all the next profile's slots.
  const held = [];
  const audio = await load('a350', manifest, file => {
    if (file.startsWith('a350/v_')) return new Promise(resolve => held.push(resolve));
  });
  assert.equal(held.length, 3);
  await audio.loadAircraft('f4');
  await flush();
  assert.ok(decoded.includes(`f16/v_pullup.mp3?v=${VOICES['f16/v_pullup'].h}`), 'the F-4 uses the F-16 warning bank');
  held.forEach(resolve => resolve());
  await flush();
  assert.equal(requests.filter(f => f.startsWith('a350/v_')).length, 3);
  assert.equal(decoded.filter(f => f.startsWith('a350/v_')).length, 0);
  assert.deepEqual(warnings, []);
}

for (const control of ['mute', 'pause', 'master', 'voice']) {
  const audio = await load('a350', manifest, missOnce(files[0]));
  const hold = value => {
    if (control === 'mute') audio.setMuted(value);
    else if (control === 'pause') audio.setPaused(value);
    else audio.setVolumes({ [control]: value ? 0 : 1 });
  };
  audio.play('v_terrain2');
  hold(true);
  await advance(550);
  audio.play('v_terrain2');
  await flush();
  assert.deepEqual(attempts(keys[0]), [files[0]], control + ' holds the retry');
  assert.deepEqual(started(), []);
  hold(false);
  await flush();
  assert.deepEqual(attempts(keys[0]), [files[0], files[0]]);
  assert.deepEqual(started(), [], control + ' does not resurrect a stale warning');
  audio.play('v_terrain2');
  await flush();
  assert.deepEqual(started(), [files[0]]);
  assert.equal(decoded.filter(file => file === files[0]).length, 1);
}

{ // Cached audio is useful after a short mute, an obsolete chime or A/P warning is not.
  const tones = ['a350/single_chime.wav', 'a350/cavalry.wav'];
  const audio = await load('a350', {}, missOnce(...tones));
  audio.play('chime');
  audio.play('apDisconnect');
  audio.setMuted(true);
  await advance(550);
  audio.setMuted(false);
  await flush();
  assert.equal(audio.apdActive, false);
  assert.deepEqual(started(), []);
  for (const tone of tones) assert.equal(decoded.filter(file => file === tone).length, 1);
}

{ // The worker can announce a reset before the new flight snapshot arrives.
  const audio = await load('a350', manifest, missOnce(files[0]));
  const f = flight(a350);
  tick(audio, f);
  audio.play('v_terrain2');
  audio.update(.05, f, { resetting: true });
  await advance(500);
  assert.deepEqual(started(), [], 'no old warning behind the reset');
}

{ // Muted before the first gesture. Activation must reuse buffers decoded offline.
  globalThis.OfflineAudioContext = class { decodeAudioData = AudioContext.prototype.decodeAudioData; };
  navigator.userActivation.hasBeenActive = false;
  const audio = await load('a350', manifest, missOnce(files[1]), { muted: true });
  await advance(15000);
  assert.equal(audio.context, null);
  assert.deepEqual(attempts(keys[1]), []);
  audio.setMuted(false);
  await flush();
  await advance(500);
  assert.deepEqual(attempts(keys[1]), [files[1], files[1]]);
  assert.ok(decoded.includes(files[1]));
  assert.equal(audio.context, null, 'preloading never opens an output device');
  navigator.userActivation.hasBeenActive = true;
  audio.setMuted(false);
  audio.play('v_terrain');
  await flush();
  assert.deepEqual(started(), [files[1]]);
  assert.equal(decoded.filter(f => f === files[1]).length, 1);
  delete globalThis.OfflineAudioContext;
}

{ // A late download can be reused by a new call, never by a stale one.
  const audio = await load('a350', manifest, missOnce(files[2]));
  audio.play('v_toolow_flaps');
  audio.context.currentTime += 2.1;
  await advance(2100);
  assert.deepEqual(started(), []);
  audio.play('v_toolow_flaps');
  await flush();
  assert.deepEqual(started(), [files[2]]);
}

{ // Turning down spoken alerts must not strand unrelated cockpit effects.
  const audio = await load('a350', manifest, () => null, { slow: true });
  audio.setVolumes({ voice: 0 });
  await advance(3000);
  assert.deepEqual(attempts(keys[0]), []);
  assert.ok(decoded.includes('a350/gear_lever.wav'), 'the gear lever still preloads');
  audio.setVolumes({ voice: 1 });
  await flush();
  assert.deepEqual(attempts(keys[0]), [files[0]]);
}

{ // Real flight inputs and each profile's bank, including the fighters that share a warning system.
  const fleet = {
    a320neo: 'a320neo/v_500', a350: 'a350/v_500', b737: 'b737/v_500', uh60: 'uh60/v_lowrotor',
    f16: 'f16/v_pullup', f4: 'f16/v_pullup', nf5: 'f16/v_pullup', f35: 'f35/v_pullup',
    f22: 'f22/v_pullup', kaan: 'f22/v_pullup',
  };
  const camera = { position: { set() {} }, updateMatrixWorld() {} };
  for (const [id, key] of Object.entries(fleet)) {
    const { default: spec } = await import(`../src/aircraft/${id}/spec.js`);
    for (const aac of [true, false]) {
      const file = key + (VOICES[key] ? `.mp3?v=${VOICES[key].h}` : aac ? '.m4a?v=compressed' : '.wav?v=master');
      const map = { [key]: { m4a: 10, h: { m4a: 'compressed', wav: 'master' } } };
      const audio = await load(id, map, missOnce(file), { aac });
      await advance(500);
      assert.deepEqual(attempts(key), [file, file], id + ' recovers before the flight');
      assert.deepEqual(warnings, []);
      const scene = SCENARIOS.calls(spec);
      for (let i = 0; i < scene.dur * 20; i++) {
        scene.at(i / 20, .05, camera, audio);
        tick(audio, scene.flight);
        await Promise.resolve();
      }
      await flush();
      const calls = audio.trace.filter(e => e.kind === 'voice' && e.rel === key);
      assert.ok(calls.length, id + ' triggered ' + key);
      assert.deepEqual(started().filter(f => f.includes('/v_')), calls.map(() => file), id + ' one source per call');
      assert.equal(decoded.filter(f => f === file).length, 1, id + ' shares the decode across repeated alerts');
      assert.equal(attempts(key).length, 2, id + ' plays from cache');
    }
  }
}

{ // A live alert joins a preload even when the body, rather than the GET, was interrupted.
  const audio = await load('a350', manifest, file => {
    if (file === files[0] && attempts(keys[0]).length === 1) {
      return { ok: true, status: 200, async arrayBuffer() { throw new TypeError('Error in body stream'); } };
    }
  });
  const pending = audio.buffer(keys[0]);
  audio.play('v_terrain2');
  audio.play('v_terrain2');
  await advance(500);
  assert.ok(await pending);
  assert.deepEqual(attempts(keys[0]), [files[0], files[0]]);
  assert.deepEqual(started(), [files[0]]);
  assert.equal(decoded.filter(f => f === files[0]).length, 1);
}

{ // Layers already recover via retryIn, with a longer wait. Do not stack two policies.
  const loop = 'a350/crc.wav';
  await load('a350', {}, missOnce(loop));
  await advance(2500);
  assert.deepEqual(attempts('a350/crc'), [loop]);
  await advance(500);
  assert.deepEqual(attempts('a350/crc'), [loop, loop]);
  const attached = sources.filter(s => s.loop && s.buffer?.file === base + loop && s.started !== undefined);
  assert.equal(attached.length, 1);
}

{ // A dropped connection during preload must not start a retry timer for each of 62 voices.
  let offline = true, drop;
  const disconnected = new Promise(resolve => { drop = resolve; });
  await load('a350', {}, async file => {
    if (offline && file.startsWith('a350/v_')) {
      await disconnected;
      throw new TypeError('Failed to fetch');
    }
  });
  // No successful reply from an earlier request after the connection drops.
  drop();
  await flush();
  const voices = () => requests.filter(file => file.startsWith('a350/v_'));
  assert.equal(voices().length, 3);
  await advance(500);
  assert.equal(voices().length, 6);
  await advance(1500);
  assert.equal(voices().length, 6, 'the shared offline backoff holds the next wave');
  offline = false;
  await advance(10000);
  assert.equal(new Set(voices()).size, 62, 'the rest of the queue drains when connectivity returns');
  assert.equal(decoded.filter(f => f.startsWith('a350/v_')).length, 62);
  assert.deepEqual(warnings, []);
}
console.log('PASS aircraft alert recovery, fleet M4A/WAV calls, cancellation, silence and offline backoff');

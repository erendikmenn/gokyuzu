// Exercise the flight's actual dispatcher and buffer cache. No device, media or network.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { flight, sources, tick } from './small-audio.mjs';
import { createAudioSystem } from '../src/audio/index.js';
import a350 from '../src/aircraft/a350/spec.js';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
performance.now = Date.now;
Math.random = () => .5; // deterministic backoff jitter
const flush = () => new Promise(resolve => setImmediate(resolve));
async function advance(ms) {
  mock.timers.tick(ms);
  await flush();
}

const base = new URL('../assets/audio/', import.meta.url).href;
const requests = [], decoded = [], warnings = [];
const decode = AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData = function (data) {
  decoded.push(data.file.slice(base.length));
  return decode.call(this, data);
};
console.warn = (...args) => warnings.push(args.join(' '));
const started = () => sources.filter(s => s.started !== undefined && s.buffer?.file && !s.loop)
  .map(s => s.buffer.file.slice(base.length));

async function load(id, manifest, respond) {
  requests.length = decoded.length = sources.length = warnings.length = 0;
  globalThis.Audio = class { canPlayType() { return 'probably'; } };
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/runways.json')) return Response.json({ airports: [] });
    if (url === base + 'manifest.json') return Response.json(manifest);
    const file = url.slice(base.length);
    requests.push(file);
    const failure = await respond(file, init);
    if (failure) return failure;
    return { ok: true, status: 200, arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { file: url }) };
  };
  const audio = createAudioSystem({ settings: false });
  audio.start();
  await audio.loadAircraft(id);
  await flush();
  return audio;
}

const keys = ['a350/v_terrain2', 'a350/v_terrain', 'a350/v_toolow_flaps'];
const manifest = Object.fromEntries(keys.map((key, i) => [key, { m4a: 10, h: { m4a: 'aac' + i, wav: 'wav' + i } }]));
const files = keys.map((key, i) => key + '.m4a?v=aac' + i);
const attempts = key => requests.filter(file => file.startsWith(key + '.'));
{
  const failed = new Set();
  const audio = await load('a350', manifest, file => {
    if (files.includes(file) && !failed.has(file)) {
      failed.add(file);
      return new Response(null, { status: 502 });
    }
  });
  assert.equal(failed.size, 3, 'the three EGPWS files are in the preload');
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
  for (const i of [0, 1]) assert.deepEqual(attempts(keys[i]), [files[i], keys[i] + '.wav?v=wav' + i]);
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
  assert.ok(inFlight?.aborted, 'cancel the old aircraft’s request');
  finish(); // a late response from a transport that ignored abort
  await advance(30000);
  assert.equal(await old, null);
  assert.deepEqual(attempts(keys[0]), [files[0]]);
  assert.deepEqual(attempts(keys[1]), [files[1]]);
  assert.ok(!decoded.includes(files[1]));
  assert.deepEqual(started(), []);
  assert.deepEqual(warnings, []);
}

{ // An explicit release also retires work in backoff, even if the same name is requested again.
  let first = true;
  const audio = await load('a350', manifest, file => {
    if (file === files[0] && first) { first = false; return new Response(null, { status: 502 }); }
  });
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
  assert.ok(decoded.includes('f16/v_pullup.wav'), 'the F-4 uses the F-16 warning bank');
  held.forEach(resolve => resolve());
  await flush();
  assert.equal(requests.filter(f => f.startsWith('a350/v_')).length, 3);
  assert.equal(decoded.filter(f => f.startsWith('a350/v_')).length, 0);
  assert.deepEqual(warnings, []);
}

// Real profiles and dispatcher, local transport and Web Audio stand-ins.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { flight, sources, tick } from './small-audio.mjs';
import { createAudioSystem } from '../src/audio/index.js';
import a350 from '../src/aircraft/a350/spec.js';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
performance.now = Date.now;
Math.random = () => .5;
const flush = () => new Promise(resolve => setImmediate(resolve));
async function advance(ms) {
  mock.timers.tick(ms);
  await flush();
}

const base = new URL('../assets/audio/', import.meta.url).href;
const requests = [], decoded = [], warnings = [];
const attempts = key => requests.filter(file => file.startsWith(key + '.'));
const starts = key => sources.filter(s => s.started !== undefined && s.buffer?.file?.startsWith(base + key + '.'));
const decode = AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData = function (data) {
  decoded.push(data.file.slice(base.length));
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

async function load(id, manifest, respond, { slow = false } = {}) {
  requests.length = decoded.length = sources.length = warnings.length = 0;
  globalThis.Audio = class { canPlayType() { return 'probably'; } };
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/runways.json')) return Response.json({ airports: [] });
    if (url === base + 'manifest.json') return Response.json(manifest);
    const file = url.slice(base.length);
    requests.push(file);
    return await respond(file, init) || {
      ok: true, status: 200, arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { file: url }),
    };
  };
  const audio = createAudioSystem({ settings: false });
  audio.start();
  await audio.loadAircraft(id, { slow });
  await flush();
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

for (const reset of ['late', 'suspended clock', 'worker', 'flight', 'pause']) {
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
console.log('PASS aircraft one-shot preload and demand, bounded retries, stale cues, abort and aircraft changes');

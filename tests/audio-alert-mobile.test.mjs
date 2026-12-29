// A phone fetches the remaining callouts in sequence at 10 s. A live call can get there first.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { sources } from './small-audio.mjs';
import { createAudioSystem } from '../src/audio/index.js';

globalThis.location = { search: '?device=phone' };
mock.timers.enable({ apis: ['setTimeout', 'Date'] });
performance.now = Date.now;
Math.random = () => .5;
async function advance(ms) {
  mock.timers.tick(ms);
  await new Promise(resolve => setImmediate(resolve));
}

const keys = ['a350/v_terrain2', 'a350/v_terrain', 'a350/v_toolow_flaps'];
const manifest = Object.fromEntries(keys.map((rel, i) => [rel, { m4a: 1, h: { m4a: 'aac' + i, wav: 'master' + i } }]));
const files = keys.map((rel, i) => new URL(`../assets/audio/${rel}.wav?v=master${i}`, import.meta.url).href);
const asked = [], decoded = [];
const read = globalThis.fetch, decode = AudioContext.prototype.decodeAudioData;
globalThis.Audio = class { canPlayType() { return ''; } };
globalThis.fetch = async url => {
  if (url.endsWith('/audio/manifest.json')) return Response.json(manifest);
  if (files.includes(url)) {
    const first = !asked.includes(url);
    asked.push(url);
    if (first) return new Response(null, { status: 502 });
  }
  return read(url);
};
AudioContext.prototype.decodeAudioData = function (data) {
  if (files.includes(data.file)) decoded.push(data.file);
  return decode.call(this, data);
};

const audio = createAudioSystem({ settings: false });
audio.start();
await audio.loadAircraft('a350');
await advance(9800);
assert.deepEqual(asked, [], 'no early warning preload on mobile');
audio.play('v_terrain2');
await advance(0);
assert.deepEqual(asked, [files[0]]);
await advance(200);
assert.deepEqual(asked, [files[0]], 'the scheduled preload joins the live call');
await advance(300);
assert.deepEqual(decoded, [files[0]]);
assert.deepEqual(asked, [files[0], files[0], files[1]], 'only one background warning at a time');
await advance(500);
assert.deepEqual(decoded, files.slice(0, 2));
await advance(500);
assert.deepEqual(asked, files.flatMap(f => [f, f]));
assert.deepEqual(decoded, files);
const played = sources.filter(s => s.started !== undefined && files.includes(s.buffer?.file));
assert.deepEqual(played.map(s => s.buffer.file), [files[0]]);
console.log('PASS staggered mobile WAV alerts share the live request and play once');

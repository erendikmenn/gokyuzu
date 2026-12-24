// What goes to the card beside a flight goes a piece a frame, however long the frames are (src/core/next-picture.js): strips of a picture and bands of
// its blocks (core/gpu-bc.js), programs and textures of what is about to show (world-sf/warm-queue.js), the landmarks' common pictures (landmarks.js).
//   node tests/next-picture.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import * as THREE from 'three';

// a clock that this test moves: timers and frames of `long` ms (0: a hidden tab, no frames)
mock.timers.enable({ apis: ['setTimeout'] });
let t = 0, frame = 0, long = 0, due = 0, waiting = [];
globalThis.requestAnimationFrame = (f) => { waiting.push(f); return waiting.length; };
const settle = async () => { for (let i = 0; i < 40; i++) await null; };
async function pass(ms) {
  for (const end = t + ms; t < end;) { t++; mock.timers.tick(1); await settle(); if (long && t >= due) { due = t + long; frame++; const all = waiting; waiting = []; for (const f of all) f(t); await settle(); } }
}
const begin = (ms) => { long = ms; due = t + ms; waiting = []; frame = 0; };
const { nextPicture } = await import('../src/core/next-picture.js'), { uploadPicture } = await import('../src/core/gpu-bc.js'), { createWarmQueue } = await import('../src/world-sf/warm-queue.js'), { sendAhead } = await import('../src/world-sf/landmarks.js');

/** `n` pieces, each after the one before: when and in which frame. */
async function pieces(ms, n, over) { begin(ms); const at = [], from = t; (async () => { for (let i = 0; i < n; i++) { await nextPicture(); at.push([t - from, frame]); } })(); await pass(over); assert.equal(at.length, n, `${n} pieces at frames of ${ms} ms`); return at; }
const gaps = (at) => at.map(([a], i) => a - (i ? at[i - 1][0] : 0));

{ const at = await pieces(87, 6, 700); assert.equal(new Set(at.map((x) => x[1])).size, 6, 'long frames: one in each, none with two'); }
{ const at = await pieces(17, 20, 420); assert.ok(gaps(at).every((g) => g === 17), `60 a second: as many as before (${gaps(at)})`); }
{ const at = await pieces(7, 20, 480); assert.ok(gaps(at).every((g) => g >= 16 && g <= 22), `144 a second: not faster than before (${gaps(at)})`); }
{ const at = await pieces(0, 3, 800); assert.ok(gaps(at).every((g) => g === 250), `a covered window goes on, slowly (${gaps(at)})`); }
{ globalThis.document = { hidden: true }; const at = await pieces(0, 5, 100); delete globalThis.document; assert.ok(gaps(at).every((g) => g === 16), `a hidden tab: by the clock (${gaps(at)})`); }

const gl = (log) => new Proxy({}, { get: (_, k) => (k === 'texSubImage2D' ? () => log.push(frame) : k === 'isContextLost' ? () => false : k === 'getProgramParameter' ? () => true : typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : 1) });
{   // a picture of 2048² in flight: 8 strips, 8 frames (it was one frame for all of them if that took 200 ms)
  const log = [], g = gl(log); globalThis.createImageBitmap = async (of, x, y, width, height) => ({ width, height, close() {} });
  const renderer = { initTexture() {}, getContext: () => g, properties: { get: () => ({ __webglTexture: {} }) }, state: { activeTexture() {}, bindTexture() {}, pixelStorei() {} } };
  begin(200); let done = false; uploadPicture(renderer, { width: 2048, height: 2048, close() {} }, {}, true).then(() => { done = true; }); await pass(1900);
  assert.ok(done); assert.equal(log.length, 8); assert.equal(new Set(log).size, 8, `strips in the frames ${log}`);
}
{   // programs and textures of something about to show
  const log = [], props = new Map(), g = gl([]), of = (o) => props.get(o) ?? props.set(o, {}).get(o), group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const map = new THREE.Texture({ width: 1024, height: 1024 }); map.needsUpdate = true; const m = new THREE.MeshBasicMaterial({ map });
    of(m).currentProgram = { program: {}, isReady: () => true, getUniforms() { log.push(frame); const end = performance.now() + 1.2; while (performance.now() < end); } }; group.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  }
  const renderer = { isWebGLRenderer: true, getContext: () => g, properties: { get: of }, info: { programs: [] }, initTexture(x) { log.push(frame); of(x).__webglTexture = {}; } };
  begin(100); let done = false; createWarmQueue(renderer, { active: () => true, textures: () => true }).warm(group, true).then(() => { done = true; }); await pass(1300);
  assert.ok(done); assert.equal(log.length, 10); assert.equal(new Set(log).size, 10, `programs and textures in the frames ${log}`);
}
{   // the pictures of the landmarks' common draws, before a building shows for the first time
  const log = [], sent = [], batches = Array.from({ length: 5 }, (_, i) => ({ material: { lmPictures: i === 2 ? null : { i } } })), renderer = { getContext: () => gl([]), initTexture: (x) => log.push([x.i, frame]) }, into = { send: async (b) => { sent.push(b); } };
  begin(100); let done = false; sendAhead({ renderer, playable: true }, into, batches).then(() => { done = true; }); await pass(600);
  assert.ok(done); assert.deepEqual(log.map((x) => x[0]), [0, 1, 3, 4]); assert.equal(new Set(log.map((x) => x[1])).size, 4, `one in each frame: ${log.map((x) => x[1])}`); assert.deepEqual(sent, batches);
  log.length = sent.length = 0; await sendAhead({ renderer, playable: false }, into, batches); assert.ok(!log.length && !sent.length, 'behind the loading screen: nothing ahead, and no wait');
}
// (the bands of a big picture's blocks need a real card: at least that they ask for the same pace in flight, and keep the clock behind the loading screen)
assert.match(readFileSync(new URL('../src/core/gpu-bc.js', import.meta.url), 'utf8'), /if \(bands\.length\) \{ if \(gentle\) nextPicture\(\)\.then\(next\); else setTimeout\(next, 16\); \}/);
console.log('PASS a piece a frame, however long the frames are');
process.exit();

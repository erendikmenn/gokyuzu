// Downloaded pictures are decoded and copied by a worker (src/core/bitmap.js) and come back whole; where there is no worker, or it
// does not start, or dies, the page does it, and no picture is lost.
import assert from 'node:assert/strict';
import { browserEngine, detectDevice } from '../src/core/gpu-device.js';

const asked = [];
const make = (where) => async (from, how = {}) => {
  asked.push([where, how]);
  if (from.bad) throw new Error('not a picture');
  const w = how.resizeWidth || from.width || 2048, h = how.resizeHeight || from.height || 1024, p = { width: w, height: h, where, closed: 0, close() { p.closed++; } };
  return p;
};
globalThis.createImageBitmap = make('page');
const agent = (ua) => { detectDevice().engine = browserEngine(ua); };      // (asked once a page)
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36', FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:155.0) Gecko/20100101 Firefox/155.0';
let sources = [], alive = [], mute = false;
URL.createObjectURL = (b) => { sources.push(b); return `blob:${sources.length}`; };
/** A worker that runs the real script it was given. */
class FakeWorker {
  constructor(url) {
    alive.push(this); this.ready = sources[Number(url.slice(5)) - 1].text().then((text) => {
      const self = { createImageBitmap: make('worker'), postMessage: (data, list) => { assert.deepEqual(list || [], data[1] ? [data[1]] : [], 'handed over, not copied'); if (!mute) this.onmessage({ data }); } };
      return new Function('self', `with (self) { let onmessage; ${text}; return onmessage; }`)(self);
    });
  }
  postMessage(data) { this.ready.then((f) => { if (!this.over) f({ data }); }); }
  terminate() { this.over = true; }
}
let n = 0;
const fresh = async (ua, search, worker) => {
  agent(ua); globalThis.location = { search, href: 'https://example.org/' + search }; globalThis.Worker = worker; asked.length = 0; alive = [];
  return import(`../src/core/bitmap.js?${++n}`);
};
const HOW = { imageOrientation: 'flipY', premultiplyAlpha: 'none' };

for (const [name, ua, search, worker, where] of [
  ['Chrome', CHROME, '', FakeWorker, 'worker'], ['?decode=page', CHROME, '?decode=page', FakeWorker, 'page'], ['?off=decode', CHROME, '?off=decode', FakeWorker, 'page'], ['Firefox', FIREFOX, '', FakeWorker, 'page'],
  ['no workers', CHROME, '', undefined, 'page'], ['workers forbidden', CHROME, '', class { constructor() { throw new Error('policy'); } }, 'page'],
]) {
  const { decodePicture, decodeCapped } = await fresh(ua, search, worker);
  const p = await decodePicture({}, HOW);
  assert.equal(p.where, where, name); assert.deepEqual(asked, [[where, HOW]], `${name}: decoded once, as it was asked for`);
  const [a, b] = await Promise.all([decodeCapped({ width: 4096, height: 1000 }, HOW, 1024), decodeCapped({ width: 300, height: 200 }, HOW, 1024)]);
  assert.deepEqual([a.image.width, a.image.height, a.from], [1024, 250, [4096, 1000]], `${name}: the longer side fits`);
  assert.deepEqual([b.image.width, b.image.height, b.from], [300, 200, [300, 200]], `${name}: a small one stays as it is`);
  await assert.rejects(decodePicture({ bad: true }, HOW), /not a picture/);
  assert.ok(alive.length <= 1, `${name}: one worker for all`);
}
{ // the worker dies with pictures on the way: the page decodes them, and everything after
  const { decodePicture } = await fresh(CHROME, '', FakeWorker);
  mute = true; const owed = [decodePicture({}, HOW), decodePicture({}, HOW), decodePicture({ bad: true }, HOW).catch((e) => e.message)];
  await new Promise((r) => setTimeout(r, 5)); alive[0].onerror({}); mute = false;
  const got = await Promise.all(owed);
  assert.deepEqual([got[0].where, got[1].where, got[2]], ['page', 'page', 'not a picture']); assert.ok(alive[0].over);
  assert.equal((await decodePicture({}, HOW)).where, 'page'); assert.equal(alive.length, 1);
}
{ // it is ended without a word (no memory): after ten seconds of silence the page takes over; an answer now and then is no silence
  const real = globalThis.setTimeout, off = globalThis.clearTimeout; let clock = null;
  const { decodePicture } = await fresh(CHROME, '', FakeWorker);
  globalThis.setTimeout = (f, ms) => (ms === 2500 ? (clock = { f }) : real(f, ms)); globalThis.clearTimeout = (t) => { if (t && t === clock) clock = null; else off(t); };
  await decodePicture({}, HOW); assert.equal(clock, null, 'nothing owed: nobody watches');
  mute = true; const owed = [decodePicture({}, HOW), decodePicture({}, HOW)], first = clock; assert.ok(first);
  await new Promise((r) => real(r, 5)); assert.equal(clock, first, 'one clock for all that wait'); mute = false;
  const third = decodePicture({}, HOW); assert.equal((await third).where, 'worker'); assert.ok(clock && clock !== first, 'an answer starts it again');
  clock.f(); await new Promise((r) => real(r, 5)); assert.ok(clock && !alive[0].over, 'the computer has slept: the time is over at once, the worker gets another moment');
  clock.f(); clock.f(); await decodePicture({}, HOW); assert.ok(clock); clock.f(); clock.f(); clock.f(); assert.ok(!alive[0].over, 'an answer in between: the looks are counted from it');
  clock.f(); assert.deepEqual((await Promise.all(owed)).map((p) => p.where), ['page', 'page']); assert.ok(alive[0].over);
  assert.equal((await decodePicture({}, HOW)).where, 'page'); globalThis.setTimeout = real; globalThis.clearTimeout = off;
}
console.log('bitmap: ok');

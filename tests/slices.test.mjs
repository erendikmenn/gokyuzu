// Long work of a flight's first seconds in slices (src/core/slices.js): the same result as in one go, with places to stop that are close enough
// together. Shadow triangles (caster-batch.js), an airport's buildings (airports_buildings.js), its packed arrays (airport-pack.js), and the
// clearing zones a tile of trees asks (clear-zones.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drain, inSlices, paced } from '../src/core/slices.js';
import { createAssetLoader } from '../src/core/assets.js';
import { cutCasters, cutSteps } from '../src/core/caster-batch.js';
import { groundAndMerge, mergeSteps } from '../src/world-sf/airports_buildings.js';
import { packArrays, unpackArrays, unpackSteps } from '../src/world-sf/airport-pack.js';
import { createClearZones } from '../src/world-sf/clear-zones.js';
import { partsOf } from '../src/world-sf/airports_props.js';
import { collapseLod, collapseSteps } from '../src/world-sf/landmarks.js';

globalThis.ProgressEvent ||= class { constructor(type, o) { Object.assign(this, { type }, o); } };   // (three's FileLoader; node has none)
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Every step counted. */
const counted = (steps) => { let n = 0; for (;;) { const r = steps.next(); if (r.done) return { n, value: r.value }; n++; } };

test('drain and inSlices give what the generator returns; inSlices pauses when its time is over, not before', async () => {
  const work = function* () { for (let k = 0; k < 6; k++) { const t = performance.now(); while (performance.now() - t < 2); yield; } return 'done'; };
  assert.equal(drain(work()), 'done');
  let pauses = 0; const pause = async () => { pauses++; };
  assert.equal(await inSlices(work(), pause, 5), 'done');
  assert.ok(pauses >= 1 && pauses <= 3, `${pauses} pauses`);
  pauses = 0; await inSlices(work(), pause, 1000); assert.equal(pauses, 0);
  await assert.rejects(inSlices(work(), async () => { throw new Error('unloaded'); }, 1), /unloaded/, 'a pause may end it');
});

test('the shadow triangles: a place to stop at least every 4,096, the same index and pieces', () => {
  const n = 30000, P = new Float32Array(n * 9).map(() => rnd() * 900), I = new Uint32Array(n * 3).map((_, i) => i);
  const whole = cutCasters(P, I, 250), { n: steps, value } = counted(cutSteps(P, I, 250));
  assert.ok(steps >= 2 * Math.floor(n / 4096), `${steps} steps`);
  assert.deepEqual(value.index, whole.index); assert.deepEqual(value.pieces, whole.pieces);
});

test('an airport: a place to stop after every building and around every merge, the same meshes and ranges', () => {
  const mats = [new THREE.MeshStandardMaterial({ name: 'wall' }), new THREE.MeshStandardMaterial({ name: 'roof' })];
  const scene = () => { const s = new THREE.Group(); for (let k = 0; k < 9; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(10, 5 + k, 10), k % 3 ? mats[k % 2] : [mats[0], mats[1], mats[0], mats[1], mats[0], mats[1]]); m.position.set(k * 40, 0, k * 7); s.add(m); } return s; };
  const ctx = { terrain: { getHeight: (x, z) => x * 0.01 + z * 0.02 } }, meta = { icao: 'TEST', origin: [100, 200] };
  const A = [], B = [], one = groundAndMerge(scene(), meta, ctx, { groups: A, proxy: false }), { n: steps, value: two } = counted(mergeSteps(scene(), meta, ctx, { groups: B, proxy: false }));
  assert.ok(steps >= 9 + 2 * 2, `${steps} steps`);
  assert.equal(two.length, one.length); assert.equal(one.length, 2);
  one.forEach((m, k) => { assert.equal(two[k].name, m.name); for (const name of Object.keys(m.geometry.attributes)) assert.deepEqual(two[k].geometry.attributes[name].array, m.geometry.attributes[name].array); });
  assert.deepEqual(B.map((g) => [g.ax, g.az, g.g, g.ranges.map(([, s, c]) => [s, c])]), A.map((g) => [g.ax, g.az, g.g, g.ranges.map(([, s, c]) => [s, c])]));
});

test('the packed arrays of an airport: a place to stop at least every 65,536 values, the same bytes', () => {
  const p = new Float32Array(150000).map((_, k) => Math.sin(k / 90) * 400), i = new Uint16Array(70001).map((_, k) => k % 65535);
  const bin = new ArrayBuffer(p.byteLength + i.byteLength + 2); new Float32Array(bin, 0, p.length).set(p); new Uint16Array(bin, p.byteLength, i.length).set(i);
  const meta = { arrays: { p: [0, p.length, 'f32'], i: [p.byteLength, i.length, 'u16'] } }, packed = packArrays(meta, bin, [2, 1]).buffer;
  const { n: steps, value } = counted(unpackSteps(meta, packed));
  assert.ok(steps >= 2 + 1 + 2, `${steps} steps`);
  assert.deepEqual(new Uint8Array(value), new Uint8Array(bin)); assert.deepEqual(new Uint8Array(unpackArrays(meta, packed)), new Uint8Array(bin));
});

test('a landmark: a place to stop at least every 4,096 vertices, the same mesh, and the model whole at every stop', () => {
  const make = () => { const g = new THREE.Group(); g.name = 'lm'; for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(5 + k, 120, 90), new THREE.MeshStandardMaterial({ color: 0x112233 * (k + 1), roughness: k / 4 })); m.position.set(k * 20, 3, k); g.add(m); } return g; };
  const one = make(), two = make(), saved = collapseLod(one, null), it = collapseSteps(two, null); let n = 0, r;
  for (;;) { r = it.next(); if (r.done) break; n++; assert.ok(two.children.length === 4 || (two.children.length === 1 && two.children[0].userData.lmFar), 'never half of it'); }
  assert.equal(r.value, saved); assert.equal(saved, 3); assert.ok(n >= 4 * Math.floor(121 * 91 / 4096), `${n} steps`);
  const a = one.children[0].geometry, b = two.children[0].geometry;
  for (const name of Object.keys(a.attributes)) assert.deepEqual(b.attributes[name].array, a.attributes[name].array); assert.deepEqual(b.index.array, a.index.array);
});

test('a parked aircraft: a place to stop after every part, hidden parts and the cabin left out, every part on its nose wheel', () => {
  const s = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: 0x336699 }), skin = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  const add = (name, mat, to = s) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat); m.name = name; to.add(m); return m; };
  for (let k = 0; k < 6; k++) add(`part${k}`, k % 2 ? paint : skin).position.set(k * 10, 3, 0);
  add('prop_blur', paint); add('off', paint).visible = false;
  const cabin = new THREE.Group(); cabin.name = 'interior'; s.add(cabin); add('seat', paint, cabin); s.updateMatrixWorld(true);
  const { n, value } = counted(partsOf('test', s, new THREE.Vector3(0, 2, 0)));
  assert.ok(n >= 6 + 1 + 3 + 1, `${n} steps`); assert.equal(value.tris, 6 * 12);
  assert.deepEqual(value.parts.map((p) => p.mat), [value.parts[0].mat, skin]); assert.equal(value.parts[0].mat.name, 'apt-test-flat');
  value.parts.forEach((p, k) => { p.geo.computeBoundingBox(); assert.deepEqual([p.geo.boundingBox.min.toArray(), p.geo.boundingBox.max.toArray()], [[k ? -1 : 9, 0, -1], [k ? 41 : 51, 2, 1]]); assert.ok(p.geo.userData.shared); });
});

test('clearing zones: the zones of a tile answer for its trees as all the zones of the map do', () => {
  const cz = createClearZones(), ring = (x, z, r, n) => Array.from({ length: n }, (_, k) => [x + r * Math.cos(k / n * 6.283), z + r * Math.sin(k / n * 6.283)]);
  cz.set('landmarks', Array.from({ length: 200 }, () => ring(rnd() * 8000, rnd() * 8000, 20 + rnd() * 300, 5 + Math.floor(rnd() * 9))));
  for (const [i, j] of [[0, 0], [3, 1], [7, 7]]) {
    const near = cz.within(i * 1000 - 1, i * 1000 + 1001, j * 1000 - 1, j * 1000 + 1001); let hits = 0;
    assert.ok(near.length > 0 && near.length < cz.zones.length / 3, `${near.length} zones`);
    for (let k = 0; k < 4000; k++) { const x = (i + rnd()) * 1000, z = (j + rnd()) * 1000, all = cz.contains(x, z); hits += all; assert.equal(cz.contains(x, z, near), all); }
    assert.ok(hits > 0);
  }
  assert.deepEqual(cz.within(-500, -400, -500, -400), []);
});

test('paced: all of it in order, no more than its time a frame with what the promises do, and an error stays with its piece', async () => {
  let frame = 0; const pause = async () => { frame++; }, spin = (ms) => { const t = performance.now(); while (performance.now() - t < ms); };
  const at = [], run = paced(pause, 3), all = [...Array(12).keys()].map((k) => run(() => Promise.resolve().then(() => { spin(1); at.push([k, frame]); if (k === 5) throw new Error('five'); return k * 2; })));
  const r = await Promise.allSettled(all);
  assert.deepEqual(at.map(([k]) => k), [...Array(12).keys()]);
  r.forEach((x, k) => (k === 5 ? assert.match(x.reason.message, /five/) : assert.equal(x.value, k * 2)));
  for (let f = 1; f <= frame; f++) assert.ok(at.filter(([, g]) => g === f).length <= 4, `frame ${f}`);
  assert.ok(frame >= 3, `${frame} frames`);
  assert.equal(await run(() => 'again'), 'again');
  const gone = paced(async () => { throw new Error('unloaded'); }), two = await Promise.allSettled([gone(() => 1), gone(() => 2)]);
  assert.ok(two.every((x) => /unloaded/.test(x.reason?.message)), 'a pause may end it');
});

test('a model read with a pause: its meshes over several frames, the same scene; without one no pause is asked', async () => {
  const n = 40, bin = new Float32Array(n * 9).map((_, k) => k), buffer = { byteLength: bin.byteLength, uri: 'data:application/octet-stream;base64,' + Buffer.from(bin.buffer).toString('base64') };
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [...Array(n).keys()] }], buffers: [buffer], materials: [{ name: 'wall' }], bufferViews: [{ buffer: 0, byteLength: bin.byteLength }],
    nodes: [...Array(n).keys()].map((k) => ({ name: `b${k}`, mesh: k, translation: [k, 0, 0] })), meshes: [...Array(n).keys()].map((k) => ({ primitives: [{ attributes: { POSITION: k }, material: 0 }] })),
    accessors: [...Array(n).keys()].map((k) => ({ bufferView: 0, byteOffset: k * 36, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1e4, 1e4, 1e4] })) };
  const url = 'data:model/gltf+json;base64,' + Buffer.from(JSON.stringify(json)).toString('base64'), loader = createAssetLoader(null);
  const shape = (g) => g.scene.children.map((o) => [o.name, o.position.x, o.material.name, [...o.geometry.attributes.position.array]]);
  let frames = 0; const slow = async () => { frames++; const t = performance.now(); while (performance.now() - t < 1); };
  const [whole, turns] = await Promise.all([loader.loadGLTF(url, { cache: false }), loader.loadGLTF(url, { cache: false, pause: slow })]);
  assert.equal(whole.scene.children.length, n); assert.deepEqual(shape(turns), shape(whole)); assert.ok(frames >= 1, `${frames} frames`);
  const before = frames; await loader.loadGLTF(url, { cache: false }); assert.equal(frames, before);
});

// Long work of a flight's first seconds in slices (src/core/slices.js): the same result as in one go, with places to stop that are close enough
// together. Shadow triangles (caster-batch.js), an airport's buildings (airports_buildings.js), its packed arrays (airport-pack.js), and the
// clearing zones a tile of trees asks (clear-zones.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drain, inSlices, paced } from '../src/core/slices.js';
import { createAssetLoader } from '../src/core/assets.js';
import { cutCasters, cutSteps } from '../src/core/caster-batch.js';
import { groundAndMerge, loadBuildings, mergeSteps } from '../src/world-sf/airports_buildings.js';
import { packArrays, unpackArrays, unpackSteps } from '../src/world-sf/airport-pack.js';
import { createClearZones } from '../src/world-sf/clear-zones.js';
import { partsOf } from '../src/world-sf/airports_props.js';
import { buildFence, fenceSteps } from '../src/world-sf/airports_extras.js';
import { Draper, fenceJob, meshJob, rigidJob } from '../src/world-sf/airports_drape.js';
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
  assert.ok(pauses >= 1, `${pauses} pauses`);   // (no upper bound: a busy machine makes every step longer)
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

/** performance.now() goes on by a ms each time it is read, and only then. */
const byTheClock = async (f) => { const own = performance.now; let t = own.call(performance); performance.now = () => ++t; try { return await f(); } finally { performance.now = own; } };

test('paced: all of it in order, some of it every frame however full that is, what the promises do counted, an error stays with its piece', async () => {
  let frame = 0, open = null, early = 0; const at = [], seen = [];
  // (the frame's own turn: nothing else runs until the pieces of this frame are through)
  const pause = () => new Promise((r) => { open = () => { frame++; r(); }; });
  await byTheClock(async () => {
    const run = paced(pause, 3), all = Promise.allSettled([...Array(12).keys()].map((k) => run(() => { early += at.length < k; return Promise.resolve().then(() => 0).then(() => performance.now()).then(() => { at.push([k, frame]); if (k === 5) throw new Error('five'); return k * 2; }); })));
    for (let turns = 0; at.length < 12 && turns < 12; turns++) { const n = at.length; open(); await new Promise((r) => process.nextTick(r)); for (let k = 0; k < 200; k++) await null; seen.push(at.length - n); }
    assert.equal(at.length, 12); const r = await all;
    r.forEach((x, k) => (k === 5 ? assert.match(x.reason.message, /five/) : assert.equal(x.value, k * 2)));
    setTimeout(() => open()); const again = run(() => 'again'); assert.equal(await again, 'again');
  });
  assert.deepEqual(at.map(([k]) => k), [...Array(12).keys()]);
  assert.deepEqual(seen, [2, 2, 2, 2, 2, 2], 'two a frame (a ms each, and a ms to look), without a task in between'); assert.equal(early, 0, 'the next one starts when this one has had its three turns');
  const gone = paced(async () => { throw new Error('unloaded'); }), two = await Promise.allSettled([gone(() => 1), gone(() => 2)]);
  assert.ok(two.every((x) => /unloaded/.test(x.reason?.message)), 'a pause may end it');
});

test('a model read with a pause: its meshes over many frames, the same scene; the files read beside it do not wait for its frames', async () => {
  const n = 40, bin = new Float32Array(n * 9).map((_, k) => k), buffer = { byteLength: bin.byteLength, uri: 'data:application/octet-stream;base64,' + Buffer.from(bin.buffer).toString('base64') };
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [...Array(n).keys()] }], buffers: [buffer], materials: [{ name: 'wall' }], bufferViews: [{ buffer: 0, byteLength: bin.byteLength }],
    nodes: [...Array(n).keys()].map((k) => ({ name: `b${k}`, mesh: k, translation: [k, 0, 0] })), meshes: [...Array(n).keys()].map((k) => ({ primitives: [{ attributes: { POSITION: k }, material: 0 }] })),
    accessors: [...Array(n).keys()].map((k) => ({ bufferView: 0, byteOffset: k * 36, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1e4, 1e4, 1e4] })) };
  const url = 'data:model/gltf+json;base64,' + Buffer.from(JSON.stringify(json)).toString('base64'), loader = createAssetLoader(null), load = (pause) => loader.loadGLTF(url, { cache: false, pause });
  const shape = (g) => g.scene.children.map((o) => [o.name, o.position.x, o.material.name, [...o.geometry.attributes.position.array]]);
  let frames = 0, open = null; const slow = load(() => new Promise((r) => { frames++; open = r; }));
  for (let k = 0; !open && k < 800; k++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(open, 'it asks for its first frame, which has not come yet');
  assert.equal((await Promise.race([loader.gltf.parseAsync(JSON.stringify(json), ''), new Promise((_, no) => { setTimeout(() => no(new Error('it waits for the frames of the other file')), 4000).unref(); })])).scene.children.length, n, 'who uses three\'s loader itself (the tiles of the city)');
  const whole = await load(null); assert.equal(whole.scene.children.length, n); assert.equal(frames, 1);
  let done = false; slow.then(() => { done = true; });
  await byTheClock(async () => { for (let k = 0; !done && k < 2 * n; k++) { open(); await new Promise((r) => setTimeout(r)); } });
  assert.deepEqual(shape(await slow), shape(whole)); assert.equal(frames, Math.ceil(n / 3));
});

test("an airport's buildings: their file is read with the pause of the flight", async () => {
  const asked = [], pause = async () => {}, scene = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshStandardMaterial({ name: 'wall' })); scene.add(box);
  const ctx = { terrain: { getHeight: () => 0 }, loader: { loadJSON: async () => ({ buildings: { test: 'test_buildings.glb' } }), loadGLTF: async (url, o) => { asked.push([url.split('/').pop(), o]); return { scene }; } } };
  const b = await loadBuildings({ icao: 'TEST', origin: [0, 0] }, ctx, { again: true, pause });
  assert.equal(asked[0][0], 'test_buildings.glb'); assert.equal(asked[0][1].pause, pause); assert.equal(asked[0][1].cache, false); assert.equal(b.object.children.length, 1);
});

test("a field's fence: a place to stop at least every 256 pieces, the same fence", () => {
  const own = globalThis.document, pen = new Proxy({}, { get: () => () => {}, set: () => true }); globalThis.document = { createElement: () => ({ getContext: () => pen }) };
  try {
    const ring = [...Array(41).keys()].map((k) => [900 * Math.cos(k / 40 * 2 * Math.PI), 700 * Math.sin(k / 40 * 2 * Math.PI)]), meta = { icao: 'TEST', origin: [100, 200], fence: [ring], gate: [900, 0] }, ctx = { terrain: { getHeight: (x, z) => x * 0.01 + z * 0.02, isWater: (x) => x < -700 } };
    const one = buildFence(meta, ctx), { n: steps, value: two } = counted(fenceSteps(meta, ctx)), posts = one.children[1].all.length / 32;
    assert.ok(posts > 1200 && steps >= posts / 128 + 2 * posts / 256, `${steps} steps for ${posts} posts`);
    assert.equal(two.children.length, one.children.length); assert.equal(two.userData.lodDist, 2500);
    for (const name of ['position', 'uv', 'normal']) assert.deepEqual(two.children[0].geometry.attributes[name].array, one.children[0].geometry.attributes[name].array);
    one.children.slice(1).forEach((im, k) => assert.deepEqual(two.children[k + 1].all, im.all));
  } finally { globalThis.document = own; }
});

test('ground that moves under a field: its pavement, fence and buildings stay inside the ball they are drawn by', () => {
  let lift = 0; const terrain = { getHeight: (x, z) => lift * Math.sin(x / 90 + z / 70) }, flat = (n) => { const g = new THREE.PlaneGeometry(600, 400, n, n).rotateX(-Math.PI / 2); g.computeBoundingSphere(); return new THREE.Mesh(g); };
  const ground = flat(30), fence = flat(9), house = flat(6), count = house.geometry.attributes.position.count, groups = [0, 1].map((k) => ({ ax: k * 200, az: 50, g: 0, ranges: [[house.geometry, k * 20, 20]] })), dr = new Draper(terrain);
  dr.add(meshJob(ground, [0, 0], 0.05)); dr.add(fenceJob(fence, [0, 0], 2.4)); dr.add(rigidJob(groups)); assert.ok(count >= 40);
  const v = new THREE.Vector3();
  for (const h of [3, -40, 12, 12, 0]) {
    lift = h; for (let k = 0; !dr.step(500) && k < 50; k++);
    for (const m of [ground, fence, house]) { const b = m.geometry.boundingSphere, p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) assert.ok(v.fromBufferAttribute(p, i).distanceTo(b.center) <= b.radius + 1e-3, `${h} m, vertex ${i}`); assert.ok(b.radius < 361 + 2 * 100); }
  }
  assert.ok(Math.abs(ground.geometry.attributes.position.array[1] - 0.05) < 0.01 && groups.every((g) => g.g === 0), 'and back on the ground');
});

test('new parts come in the middle of a pass: what the old jobs had moved so far still goes to the card', () => {
  const plane = new THREE.PlaneGeometry(600, 400, 30, 30).rotateX(-Math.PI / 2), group = { ax: 0, az: 0, g: 0, ranges: [[new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), 0, 4]] };
  plane.computeBoundingSphere(); group.ranges[0][0].computeBoundingSphere();
  const old = new Draper({ getHeight: () => 12 }), pos = plane.attributes.position, house = group.ranges[0][0].attributes.position, v = new THREE.Vector3(), sent = pos.version, sent2 = house.version;
  old.add(rigidJob([group])); old.add(meshJob({ geometry: plane }, [0, 0], 0));
  old.step(300);
  assert.equal(pos.array[1], 12); assert.equal(pos.version, sent, 'moved, not yet sent'); assert.equal(house.version, sent2 + 1);
  old.leave();
  assert.equal(pos.version, sent + 1, 'sent'); assert.equal(house.version, sent2 + 1, 'the finished one not twice');
  for (let i = 0; i < pos.count; i++) assert.ok(v.fromBufferAttribute(pos, i).distanceTo(plane.boundingSphere.center) <= plane.boundingSphere.radius + 1e-3);
  old.leave(); assert.equal(pos.version, sent + 1);
});

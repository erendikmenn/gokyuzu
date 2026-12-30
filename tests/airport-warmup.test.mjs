import assert from 'node:assert/strict';
import { Texture } from 'three';
import { createAirportWarmup } from '../src/world-sf/airport-warmup.js';

const uploads = [], links = [], reflections = [];
let lost = false, resolveLink;
const renderer = {
  isWebGLRenderer: true,
  getContext: () => ({ isContextLost: () => lost }),
  extensions: { has: name => name === 'KHR_parallel_shader_compile' },
  properties: { get: material => ({ currentProgram: { getUniforms() { reflections.push(material); } } }) },
  initTexture(t) { uploads.push(t); },
};
const precompile = async m => { links.push(m); await new Promise(resolve => { resolveLink = resolve; }); };
const ctx = { renderer, precompile, quality: { gpuBudgetMB: 1700 } };
assert.equal(createAirportWarmup({ ...ctx, renderer: {} }), null);
assert.equal(createAirportWarmup({ ...ctx, renderer: { ...renderer, extensions: { has: () => false } } }), null);
assert.equal(createAirportWarmup({ renderer }), null);

const texture = name => Object.assign(new Texture({ width: 1024 }), { name, version: 1 });
const map = texture('map'), normal = texture('normal'), mask = texture('macro');
const pending = new Texture();
const uniforms = { extra: { value: mask }, scalar: { value: 1 }, pending: { value: pending },
  dropped: { value: Object.assign(texture('released'), { image: null }) },
  empty: { value: Object.assign(texture('ktx'), { isCompressedTexture: true, mipmaps: [] }) } };
const ground = [{ material: { map, normalMap: normal, userData: { uniforms } } }, { material: { map, userData: { uniforms } } }];
const post = { material: {}, isInstancedMesh: true, userData: {} };
const fixtures = { isInstancedMesh: true, userData: { lodDist: 500 } };
const apt = { ground: { children: ground }, lights: { material: {} }, pools: { material: {} }, structs: { children: [fixtures, post] } };

const warm = createAirportWarmup(ctx);
warm.enqueue(apt);
lost = true;
warm.step();
assert.deepEqual(links, []);
lost = false;
for (const mesh of [...ground, apt.lights, post]) {
  const count = links.length;
  warm.step();
  warm.step();
  assert.equal(links.length, count + 1, 'at most one program in flight');
  assert.equal(links.at(-1), mesh);
  assert.equal(uploads.length, 0);
  assert.equal(reflections.length, count, 'never query a program before it is linked');
  resolveLink();
  await new Promise(r => setImmediate(r));
  assert.equal(reflections.at(-1), mesh.material);
}
for (const tex of [map, normal, mask]) {
  const n = uploads.length;
  warm.step();
  assert.equal(uploads.length, n + 1);
  assert.equal(uploads.at(-1), tex);
}
for (let i = 0; i < 10; i++) warm.step();
assert.equal(uploads.length, 3, 'deduplicate ground maps and skip unavailable images');
assert.equal(links.length, 4);
assert.ok(!('visible' in apt.lights), 'warm-up must not change layer visibility');
{ // the wait for a program has an end (index.js precompile): one that is not linked by then is not asked for anything, the page would stand still for it
  let ready = false, asked = 0; const slow = { ...renderer, properties: { get: () => ({ currentProgram: { isReady: () => ready, getUniforms() { asked++; } } }) } }, w = createAirportWarmup({ ...ctx, renderer: slow, precompile: async () => {} });
  const one = () => ({ ground: { children: [{ material: { userData: {} } }] }, lights: { material: {} }, pools: null, structs: { children: [] } });
  w.enqueue(one()); w.step(); await new Promise(r => setImmediate(r)); assert.equal(asked, 0, 'not linked: left alone');
  ready = true; w.enqueue(one()); w.step(); await new Promise(r => setImmediate(r)); assert.ok(asked > 0);
}

const night = [];
const phone = createAirportWarmup({ ...ctx, nightK: 1, quality: { gpuBudgetMB: 900 },
  precompile: async mesh => { night.push(mesh); if (mesh === apt.lights) throw Error('link failed'); } });
phone.enqueue(apt);
for (let i = 0; i < 12; i++) { phone.step(); await new Promise(r => setImmediate(r)); }
assert.deepEqual(night, [...ground, apt.lights, post, apt.pools], 'one failed program must not strand later work');
assert.equal(reflections.filter(m => m === apt.lights.material).length, 1, 'do not inspect failed programs');
assert.equal(uploads.length, 3, 'no extra uploads on a memory-limited device');

for (const t of [map, pending]) {
  t.image = { width: 2048 };
  t.needsUpdate = true;
  t.dispatchEvent({ type: 'groundready' });
}
assert.equal(uploads.length, 3, 'decoding never uploads synchronously');
phone.step();
assert.equal(uploads.length, 3, 'the phone never subscribed to upgrades');
warm.step();
assert.equal(uploads.length, 4);
warm.step();
warm.step();
assert.deepEqual(uploads.slice(3), [map, pending], 'upgrade and late decode each get their own frame');
// fence, signs and light fittings: one mesh of every material and kind, once for all fields that share it
{
  const { Group, Mesh, InstancedMesh, BufferGeometry, MeshBasicMaterial } = await import('three');
  const asked = [], w = createAirportWarmup({ ...ctx, precompile: async (m) => { asked.push(m); } }), geo = new BufferGeometry(), wire = new MeshBasicMaterial(), steel = new MeshBasicMaterial();
  const field = () => { const fence = new Group(), net = new Mesh(geo, wire), posts = new InstancedMesh(geo, steel, 2), arms = new InstancedMesh(geo, steel, 2), gate = new Mesh(geo, steel); fence.add(net, posts, arms, gate); return { fixtures: [fence], all: { net, posts, gate } }; };
  const a = field(), b = field();
  w.small(a); w.small(b); w.small({});
  for (let i = 0; i < 12; i++) { w.step(); await new Promise((r) => setImmediate(r)); }
  assert.deepEqual(asked, [a.all.net, a.all.posts, a.all.gate]);
}
console.log('PASS airport materials linked in sequence with shared, staggered ground textures');

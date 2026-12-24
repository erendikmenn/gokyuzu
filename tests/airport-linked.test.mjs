// An airport reached in the air: nothing of it may be drawn whose shader program was not linked before. The first field's parked aircraft and
// lamps were (Türkiye, on the way to Erzurum: two frames of 350 ms on an integrated card). The real src/world-sf/airports.js, real layouts.
//   node tests/airport-linked.test.mjs [LTCE ist/LTFM sf/KOAK …]     (without the built assets: skipped)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { seconds } from './small-world.mjs';

let dir = new URL('../assets/tr/airports/', import.meta.url);
if (!fs.existsSync(new URL('ltce.json', dir))) { console.log('SKIP the built airports are not here'); process.exit(0); }
for (const k of ['info', 'warn', 'error']) console[k] = process.env.LOUD ? console.log : () => {};
globalThis.window = globalThis; globalThis.requestAnimationFrame = (f) => setImmediate(f);
const pen = new Proxy({}, { get: (t, k) => (k === 'measureText' ? (s) => ({ width: 40 * s.length }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }) : k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) };

const box = (...n) => { const s = new THREE.Group(); for (const name of n) { const g = new THREE.Group(), parts = [name]; g.name = name; if (name === 'floodlight') parts.push('floodlight_lamp');
  for (const p of parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 30), new THREE.MeshStandardMaterial({ side: /_lamp/.test(p) ? THREE.DoubleSide : THREE.FrontSide })); m.name = p; m.material.name = p; g.add(m); } s.add(g); } return { scene: s }; };
const name = (u) => String(u).split('?')[0].split('/').pop();
const loader = {
  loadJSON: async (u) => JSON.parse(fs.readFileSync(new URL(name(u), dir))),
  loadBinary: async (u) => { const b = fs.readFileSync(new URL(name(u), dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
  loadGLTF: async (u) => (/buildings/.test(u) ? box('b0') : /_lod/.test(u) ? box('body') : box('airliner_narrow', 'airliner_wide', 'ga_high', 'ga_low', 'bizjet', 'fighter', 'floodlight', 'van', 'windsock', 'family_car')),
  loadTexture: async () => new THREE.Texture(),
};
/** What decides the program of a mesh here (three's getProgramCacheKey, as far as these materials differ): the material's features and the kind of mesh. */
const kind = (o, m) => [m.type, m.customProgramCacheKey(), JSON.stringify(m.defines || 0), ...Object.keys(m).filter((k) => /[mM]ap$/.test(k) && m[k]?.isTexture), m.side, m.vertexColors, m.alphaTest > 0, m.alphaToCoverage, m.transparent, m.flatShading, m.fog, m.vertexColors && o.geometry.attributes.color?.itemSize,
  o.isInstancedMesh ? 'many' : '', o.instanceColor ? '+colour' : '', o.isBatchedMesh ? 'batch' : '', o.isBatchedMesh && o._colorsTexture ? '+colour' : ''].join(' ');
const each = (root, fn) => root.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && o.material) for (const m of [].concat(o.material)) fn(o, m); });
const shown = (root, fn) => { if (!root.visible) return; if ((root.isMesh || root.isPoints || root.isLine) && root.material && !(root.isInstancedMesh && !root.count)) for (const m of [].concat(root.material)) if (m.visible) fn(root, m); for (const c of root.children) shown(c, fn); };

const path = (o) => { const a = []; for (let p = o; p && a.length < 4; p = p.parent) if (p.name) a.unshift(p.name); return `${a.join('/')}${o.name ? '' : `/${o.type}`}${o.isInstancedMesh ? ` x${o.count}` : ''}${o.userData.lodDist ? ` lod ${o.userData.lodDist}` : ''}`; };
const { createAirports } = await import('../src/world-sf/airports.js');
const { Draper } = await import('../src/world-sf/airports_drape.js');
const waits = [], timer = globalThis.setTimeout, step = Draper.prototype.step;
let lift = 0;
async function approach(site, night, from, never = false) {
  const [icao, map = 'tr'] = site.split('/').reverse(); dir = new URL(`../assets/${map}/airports/`, import.meta.url);
  const meta = JSON.parse(fs.readFileSync(new URL(`${icao.toLowerCase()}.json`, dir))), [ox, oz] = meta.origin, linked = new Set(), held = [], asked = new Set(); let free = false, most = 0;
  const camera = new THREE.PerspectiveCamera(60, 1.6, 1, 80000), place = (d) => { camera.position.set(ox - d, 600, oz); camera.lookAt(ox, 0, oz); camera.updateMatrixWorld(true); };
  place(60000);
  const layer = await createAirports({ scene: new THREE.Scene(), terrain: { getHeight: () => 3 + lift, isWater: () => false, ready: Promise.resolve() }, quality: { id: 'medium', deviceClass: 'desktop', airportLodScale: 1, shadows: true, gpuBudgetMB: 1700 },
    runways: { airports: [{ icao, center: { x: ox, z: oz }, runways: [] }] }, assets: `assets/${map}/`, packs: {}, focus: { x: ox - 60000, z: oz }, playable: true, camera, nightK: night ? 1 : 0,
    map: { id: map, assets: `assets/${map}/`, airportStreamRadius: 45000, airports: [icao.toLowerCase()] },
    renderer: { isWebGLRenderer: true, properties: { get: () => ({}) }, extensions: { has: () => true }, capabilities: { getMaxAnisotropy: () => 8 }, initTexture() {}, getDrawingBufferSize: (v) => v.set(1920, 1080), getContext: () => ({ getExtension: () => null, isContextLost: () => false }) },
    precompile: async (o) => { let all = 0, first = 0; each(o, (x, m) => { const k = kind(x, m); all++; if (!asked.has(k)) { asked.add(k); first++; } }); most = Math.max(most, first); if (!free) await new Promise((r) => held.push(r)); else await new Promise((r) => setImmediate(r)); each(o, (x, m) => linked.add(kind(x, m))); return o; }, loader });
  await layer.ready;
  place(from);
  for (let k = 0; k < 400 && !held.length; k++) { layer.update(0.6, camera); await seconds(0.05); }
  assert.ok(held.length, `${icao}: the field was not prepared`);
  const late = new Map(); let seen = 0;
  const look = (d) => shown(layer.object, (o, m) => { seen++; const k = kind(o, m); if (!linked.has(k) && !late.has(k)) late.set(k, `${path(o)} [${m.name || m.type}] at ${d} m`); });   // (as in the game: drawn right after the step)
  await seconds(1); layer.update(0.6, camera); let there = 0; layer.object.traverse((o) => { if (o.name === `airport-${icao}`) there++; });
  assert.equal(there, 0, `${icao}: the field is in the scene while its programs are still being linked`);
  assert.ok(held.length > 4 && most < 9, `${icao}: its programs are not asked for all in one frame (${held.length} parts, ${most} at most)`);
  if (never) {   // the card says of no program that it is ready
    assert.equal(waits.length, 1, `${icao}: one limit on the wait`);
    waits.pop()();
    for (let k = 0; k < 400 && !layer.airports.length; k++) { layer.update(0.6, camera); await seconds(0.05); }
    assert.equal(layer.airports.length, 1, `${icao}: the field never comes when a program never gets ready`);
    console.log(`PASS ${icao}: comes after half a minute when its programs never get ready`);
    return;
  }
  free = true; for (const go of held) go();
  for (let k = 0; k < 4000 && !layer.airports.length; k++) { layer.update(0.6, camera); look(from); await seconds(0.05); }
  for (let d = from; d > -3000; d -= 150) { place(Math.abs(d) < 1 ? 1 : d); layer.update(0.6, camera); look(d); await seconds(0.05); }
  assert.ok(layer.airports.length === 1 && seen > 500, `${icao}: the field came (${seen} meshes drawn)`);
  const how = `${icao}${night ? ' at night' : ''}${from < 33000 ? ', in sight when it comes' : ''}`;
  assert.deepEqual([...late.values()], [], `${how}: drawn before its program was linked`);
  console.log(`PASS ${how}: nothing drawn before its program was linked (${linked.size} kinds, ${most} at once)`);
}
// (43 km: the way there in flight. 20 km: a start, or a jump, with the field already in the picture)
for (const icao of process.argv[2] ? process.argv.slice(2) : ['LTCE', 'LTFO', 'LTAC']) for (const [night, from] of [[false, 43000], [true, 43000], [false, 20000]]) await approach(icao, night, from);
{   // the ground under it gets finer, and its buildings come in the middle of the pass that follows: what that has moved goes to the card all the same
  const load = loader.loadGLTF, unsent = (d) => d.jobs.filter((j) => j.dirty).length; let go, was = null, moved = 0, sent = 0; const held = new Promise((r) => { go = r; });
  loader.loadGLTF = async (u) => { await held; return load(u); };
  Draper.prototype.step = function (n) {
    if (this === was) return false;   // (as far as it gets)
    lift = 5; const done = step.call(this, was ? n : 300);
    if (!was && unsent(this)) { was = this; moved = unsent(this); for (const j of this.jobs) if (j.dirty) { const done = j.done; j.done = () => { sent++; done?.call(j); }; } go(); }
    return done;
  };
  await approach(process.argv[2] || 'LTCE', false, 20000);
  Draper.prototype.step = step; loader.loadGLTF = load; lift = 0;
  assert.ok(moved > 0, 'a pass was under way'); assert.deepEqual([unsent(was), sent], [0, moved], 'ground was moved and never sent');
  console.log('PASS what an unfinished pass over the ground has moved is sent');
}
globalThis.setTimeout = (f, ms, ...a) => (ms === 30000 ? (waits.push(f), 0) : timer(f, ms, ...a));
await approach(process.argv[2] || 'LTCE', false, 43000, true);
process.exit(0);

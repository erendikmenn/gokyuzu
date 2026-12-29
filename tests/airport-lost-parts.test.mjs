// A field built while the connection was away gets what it is missing once it is back: the parked aircraft and vehicles (one GLB for all
// fields), the detailed models of the aircraft types, the buildings. The real src/world-sf/airports.js on a made-up field.
//   node tests/airport-lost-parts.test.mjs [case]     (without a case: every one, each in its own process: the files are kept per page)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as THREE from 'three';
import { seconds } from './small-world.mjs';
import { AssetLoadError } from '../src/core/assets.js';

const CASES = ['bay', 'bayretry', 'bayarrival', 'whole', 'props', 'stands', 'missing', 'models', 'light', 'nolight', 'buildings', 'left', 'releases', 'edge', 'edgeleft', 'never'], which = process.argv[2];
if (!which) {
  const codes = await Promise.all(CASES.map((c) => new Promise((done) => {
    let out = ''; const p = spawn(process.execPath, [process.argv[1], c]);
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
    p.on('close', (code) => { process.stdout.write(out); done(code); });
  })));
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
}
for (const k of ['info', 'warn', 'error']) console[k] = process.env.LOUD ? console.log : () => {};
globalThis.window = globalThis; globalThis.requestAnimationFrame = (f) => setImmediate(f);
const pen = new Proxy({}, { get: (t, k) => (k === 'measureText' ? (s) => ({ width: 40 * s.length }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }) : k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) };

// ---- a field: an apron, its paint, eight stands (six taken), a lamp, a van
const STANDS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: 60 * k, z: 200, h: 180, cls: k === 5 ? 'ga' : 'narrow', occ: k < 6, model: k % 2 ? 'b737' : 'a320neo' }));
const field = (icao, x) => {
  const p = new Float32Array([-500, -500, 500, -500, 500, 500, -500, 500]), i = new Uint32Array([0, 2, 1, 0, 3, 2]), buf = new ArrayBuffer(p.byteLength + i.byteLength);
  new Float32Array(buf, 0, 8).set(p); new Uint32Array(buf, 32, 6).set(i);
  return { icao, buf, meta: { icao, name: icao, origin: [x, 0], bin: `${icao.toLowerCase()}.bin`, arrays: { 'surf.apron.p': [0, 8, 'f32'], 'surf.apron.i': [32, 6, 'u32'] },
    stands: STANDS, props: [{ t: 'floodlight', x: -40, z: 260, h: 0 }, { t: 'van', x: -60, z: 260, h: 0 }], buildings: [], signs: [], structures: [], jetbridges: [] } };
};
const FIELDS = [field('KSFO', 0)];
const box = (...n) => { const s = new THREE.Group(); for (const name of n) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 30), new THREE.MeshStandardMaterial()); g.name = m.name = name; g.add(m); s.add(g); } return { scene: s }; };
const FILES = { 'props.glb': () => box('airliner_narrow', 'floodlight', 'van'), 'light.glb': () => box('ga_high', 'ga_low', 'bizjet'), 'a320neo_lod.glb': () => box('body'), 'b737_lod.glb': () => box('body'), 'ksfo_buildings.glb': () => box('b0') };
const again = [], old = { browser: false, edge: 0 };
const LOST = () => new TypeError('Failed to fetch'), asked = {}, bad = {};
const name = (u) => String(u).split('?')[0].split('/').pop();
const get = (u, make) => { const n = name(u); asked[n] = (asked[n] || 0) + 1; if (bad[n] > 0) { bad[n]--; throw LOST(); } if (bad[n] === 'none') throw new AssetLoadError(n, 404); return make(n); };
const loader = {
  loadJSON: async (u, init) => get(u, (n) => (init && again.push(init.cache), n === 'manifest.json' ? { buildings: { ksfo: 'ksfo_buildings.glb' }, ...(/light/.test(which) && { propsExtra: 'assets/sf/airports/light.glb', airports: ['ksfo'] }) } : structuredClone(FIELDS.find((f) => n === `${f.icao.toLowerCase()}.json`).meta))),
  loadBinary: async (u, init) => get(u, (n) => {   // old: how many answers still hold the last release's file: in the browser's cache, or in one on the way
    const buf = FIELDS.find((f) => n === f.meta.bin).buf;
    if (init) again.push(init.cache);
    return (old.browser && init?.cache !== 'reload') || old.edge-- > 0 ? buf.slice(0, buf.byteLength - 4) : buf.slice(0);
  }),
  loadGLTF: async (u) => get(u, (n) => { if (!FILES[n]) throw new AssetLoadError(n, 404); return FILES[n](); }),
  loadTexture: async () => new THREE.Texture(),
};
const camera = new THREE.PerspectiveCamera(60, 1.6, 1, 80000);
const place = (x, y, z) => { camera.position.set(x, y, z); camera.updateMatrixWorld(true); };
const { createAirports } = await import('../src/world-sf/airports.js');
/** The layer, after `s` seconds of the flight. */
async function fly(s, extra = {}) {
  const layer = await createAirports({ scene: new THREE.Scene(), terrain: { getHeight: () => 3, isWater: () => false, ready: Promise.resolve() }, quality: { id: 'high', deviceClass: 'desktop', airportLodScale: 1, shadows: true },
    runways: { airports: FIELDS.map((f) => ({ icao: f.icao, center: { x: f.meta.origin[0], z: 0 }, runways: [] })) }, assets: 'assets/sf/', packs: {}, focus: { x: 0, z: 0 }, playable: true, camera, map: null,
    renderer: { capabilities: { getMaxAnisotropy: () => 8 }, initTexture() {}, getContext: () => ({ getExtension: () => null }) }, loader, ...extra });
  layer.go = async (n) => { for (let t = 0; t < n; t += 0.25) { layer.update(0.25, camera); await seconds(0.25); } };
  await layer.ready;
  layer.start = seen(layer);
  await layer.go(s);
  return layer;
}
const seen = (layer) => {
  const a = layer.airports[0], p = a?.props, boxes = layer.colliders.items.filter((i) => /^park halindeki/.test(i.name));
  return { props: p ? p.items.length : 0, near: p ? p.nearSets.map((e) => e.near.map((n) => n.id).sort().join('+')).join() : '', boxes: boxes.length, solid: boxes.filter((b) => !b.off).length, groups: a ? a.root.children.filter((o) => /^apt-props/.test(o.name)).length : 0, buildings: !!a?.buildings, hit: !!layer.hitTest(0, 5, 200, 2) };
};
const FULL = { props: 8, near: 'a320neo+b737', boxes: 12, solid: 12, groups: 1, buildings: true, hit: true }, BARE = { props: 0, near: '', boxes: 0, solid: 0, groups: 0, buildings: false, hit: false };
const say = (what) => console.log(`PASS ${what}`), over = async (layer) => { let done = false; layer.allReady.then(() => { done = true; }); await seconds(0.1); return done; };
place(0, 60, -400);   // (on the runway side: no stand within 150 m)

if (which.startsWith('bay')) {
  // A cold city start has one nearby layout. The aircraft heads to a
  // different field while the other two files are being prepared.
  FIELDS.push(field('KNGZ',11000), field('KOAK',24000));
  const seq = [];
  const who = { x: 23900, z: 0 };
  const regionFrame = {};
  const arrival = which === 'bayarrival';
  if (arrival) regionFrame.approachOrder = list => list.slice().sort((a,b) => b.x-a.x);
  if (which === 'bayretry') bad['koak.bin'] = 1;
  const w = await fly(75, {
    player: () => who, regionFrame, map: { id: 'sf', assets: 'assets/sf/' },
    focus: { x: arrival ? -35000 : 0, z: 0 },
    airportGround(meta) { seq.push('ground '+meta.icao); },
    airportTerminal(meta) { seq.push('terminal '+meta.icao); },
  });
  assert.equal(await over(w),true);
  assert.equal(w.airports.length,3);
  assert.equal(new Set(w.airports.map(a=>a.meta.icao)).size,3);
  assert.equal(asked['koak.bin'],which === 'bayretry' ? 2 : 1);
  assert.equal(asked['ksfo.bin'],1);
  assert.equal(asked['kngz.bin'],1);
  if (which !== 'bayretry') {
    assert.equal(seq[arrival ? 0 : 1],'ground KOAK');
    assert.deepEqual(seq.slice(0,3).map(t=>t.split(' ')[0]),['ground','ground','ground']);
    assert.equal(seq[3],'terminal KOAK');
  }
  say(which+' all Bay layouts and selected airport before distant terminal assets');
}
if (which === 'whole') {
  const w = await fly(20);
  assert.deepEqual(seen(w), FULL);
  assert.equal(await over(w), true);
  assert.equal(asked['props.glb'], 1);
  say('a field with everything there: each file once');
}
if (which === 'props') {   // the start and two later rounds lose it
  bad['props.glb'] = 4;
  const w = await fly(1);
  assert.deepEqual(w.start, BARE, 'the flight starts without them');
  assert.equal(seen(w).buildings, true, 'the rest of the field is not kept waiting');
  await w.go(60);
  assert.deepEqual(seen(w), FULL, 'there, solid, with their detailed models, and once');
  assert.equal(await over(w), true);
  const n = asked['props.glb'];
  await w.go(120);
  assert.equal(asked['props.glb'], n, 'not asked for again after that');
  // the light presets show fewer of them; the hidden ones are not solid
  w.setQuality({ airportLodScale: 0.6, shadows: false });
  assert.ok(seen(w).solid < 12 && seen(w).solid > 0);
  say(`the parked aircraft lost with the connection come once it is back (${n} requests)`);
}
if (which === 'stands') {   // solid aircraft must not appear on a player who taxies there
  let who = null;
  bad['props.glb'] = 3;   // (the early request, the start's, the first one in flight)
  const w = await fly(0.5, { player: () => who });
  assert.equal(asked['props.glb'], 3);
  place(100, 5, 180);
  await w.go(90);
  assert.equal(seen(w).props, 0); assert.equal(seen(w).boxes, 0, 'nor an invisible box');
  place(0, 60, -400); who = { x: 100, y: 5, z: 180 };   // the tower view: the camera is away, the aircraft is not
  await w.go(90);
  assert.equal(seen(w).props, 0); assert.equal(seen(w).boxes, 0, 'nor while only the camera is somewhere else');
  who = { x: 0, y: 60, z: -400 };
  await w.go(90);
  assert.deepEqual(seen(w), FULL);
  say('not while the player is among the stands');
}
if (which === 'missing') {
  bad['props.glb'] = 'none';
  const w = await fly(60);
  assert.deepEqual(seen(w), { ...BARE, buildings: true });
  assert.equal(asked['props.glb'], 1, 'a file that is not there is asked for once');
  assert.equal(await over(w), true);
  say('a map without them is complete without them');
}
if (which === 'models') {   // one of the two types' detailed models
  bad['a320neo_lod.glb'] = 2;
  const w = await fly(1.5);
  assert.equal(seen(w).near, 'b737', 'the other one is used meanwhile');
  await w.go(60);
  assert.deepEqual(seen(w), FULL);
  assert.equal(asked['b737_lod.glb'], 1); assert.equal(asked['props.glb'], 1);
  assert.equal(await over(w), true);
  say('a detailed model lost with the connection is asked for again, the other one not');
}
if (which === 'light') {   // the light aircraft of a country: a second file, tried twice at a time
  bad['light.glb'] = 3;
  const w = await fly(60, { map: { id: 'deneme', assets: 'assets/sf/' } });
  const list = [...w.airports[0].props.aircraft].map(([t, l]) => `${t} ${l.length}`).sort();
  assert.equal(list.length, 2); assert.equal(list[0], 'airliner_narrow 5');
  assert.equal(seen(w).groups, 1); assert.equal(asked['props.glb'], 1);
  assert.equal(await over(w), true);
  say('light aircraft lost with the connection come too');
}
if (which === 'nolight') {   // … and when only that file never comes, the field has the rest
  bad['light.glb'] = 1e9;
  const w = await fly(600, { map: { id: 'deneme', assets: 'assets/sf/' } });
  assert.deepEqual([...w.airports[0].props.aircraft].map(([t, l]) => `${t} ${l.length}`), ['airliner_narrow 5'], 'only its own stand stays empty');
  assert.equal(seen(w).groups, 1); assert.equal(asked['props.glb'], 1);
  say(`without the light aircraft when their file never comes (${asked['light.glb']} requests)`);
}
if (which === 'buildings') {
  bad['ksfo_buildings.glb'] = 2;
  const w = await fly(60);
  assert.deepEqual(seen(w), FULL);
  assert.equal(asked['props.glb'], 1); assert.equal(asked['a320neo_lod.glb'], 1);
  say('lost buildings come back, the aircraft are not built twice');
}
if (which === 'left') {   // a country gives a field back when it is left behind: also one that still waits for a part
  bad['props.glb'] = bad['ksfo_buildings.glb'] = 1e9;
  const w = await fly(30, { map: { id: 'deneme', assets: 'assets/sf/', airportStreamRadius: 30000 } });
  assert.equal(w.airports.length, 1); assert.equal(seen(w).props, 0);
  place(80000, 900, 0); await w.go(5);
  assert.equal(w.airports.length, 0, 'given back');
  bad['props.glb'] = bad['ksfo_buildings.glb'] = 0; place(0, 60, -400); await w.go(120);
  assert.equal(w.airports.length, 1); assert.deepEqual(seen(w), { ...FULL });
  say('a field left behind while it waits gives its memory back and is whole on the next visit');
}
if (which === 'releases') {   // just after a deploy: the arrays of the last release are still in the browser's cache
  old.browser = true;
  const w = await fly(20);
  assert.equal(w.start.props, 8, 'there when the flight starts');
  assert.deepEqual(seen(w), FULL); assert.equal(asked['ksfo.bin'], 2); assert.deepEqual(again, ['reload', 'reload'], 'both files past the browser\'s cache');
  say('a layout with the arrays of the last release: asked for again past the browser\'s cache');
}
if (which === 'edge') {   // … or in a cache on the way, which answers with them for some more minutes
  old.edge = 9;
  const w = await fly(1);
  assert.equal(w.airports.length, 0, 'the flight starts without the field, not with nonsense');
  await w.go(200);
  assert.deepEqual(seen(w), FULL);
  assert.equal(await over(w), true);
  say(`a field of two releases comes once the old file is gone (${asked['ksfo.bin']} requests)`);
}
if (which === 'never') {   // a cache that never lets go of it: some minutes of tries, not megabytes a minute for the whole flight
  old.edge = 1e9;
  const w = await fly(600), n = asked['ksfo.bin'];
  assert.equal(w.airports.length, 0); assert.equal(await over(w), true, 'given up');
  await w.go(1800);
  assert.equal(asked['ksfo.bin'], n); assert.ok(n <= 20, `${n} requests`);
  say(`a field that stays two releases is given up after some minutes (${n} requests)`);
}
if (which === 'edgeleft') {   // the same on a map that loads its fields on the way
  old.edge = 9;
  const w = await fly(200, { map: { id: 'deneme', assets: 'assets/sf/', airportStreamRadius: 30000 } });
  assert.deepEqual(seen(w), FULL);
  say('also where the fields are loaded on the way');
}
process.exit(0);

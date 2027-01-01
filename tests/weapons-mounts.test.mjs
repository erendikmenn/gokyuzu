// What hangs where (src/weapons/mounts.js): the lists are whole, the sums are right, and on the real models everything fits, touches
// what holds it and stays clear of the rest. The models' part is skipped where assets/aircraft/ is not there (it is not in git).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { PRESETS, stationsOf, stationOf, storeOf, piecesOf, checkLoad, loadMass, loadFuel, loadDrag, loadList, countOf } from '../src/weapons/mounts.js';
import { openShade } from '../src/aircraft/open-shade.js';
import { cutParts } from '../src/aircraft/cut-parts.js';
import { clearBaked, hang, mergePieces } from '../src/weapons/hang.js';
import { applyLivery } from '../src/aircraft/livery.js';
import { graftLod } from '../src/app/aircraft-lod.js';
import { modelFile, readRig, readScene } from '../tools/visual/rig-meshes.mjs';
import { between, fit, measure, solids, storeModels } from '../tools/visual/stores-fit.mjs';

const IDS = Object.keys(PRESETS);

test('stations: left is negative, both wings alike, every store known', () => {
  for (const id of IDS) {
    const all = stationsOf(id);
    assert.equal(new Set(all.map((s) => s.id)).size, all.length);
    for (const s of all) {
      assert.equal(s.side, Math.sign(s.x), `${id} ${s.id}`);
      assert.ok(s.label && s.takes.length && s.takes.every(storeOf), `${id} ${s.id}`);
      if (s.side) assert.ok(all.some((t) => t.x === -s.x && t.y === s.y && t.z === s.z && t.takes.join() === s.takes.join()), `${id} ${s.id} has no twin`);
    }
  }
  assert.deepEqual(['9', '8', '7', '6'].map((s) => stationOf('f16', s).x), [4.678, 3.988, 3.048, 1.803]);
});

test('loads: presets fit, wrong ones are named', () => {
  for (const id of IDS) for (const p of PRESETS[id]) {
    assert.deepEqual(checkLoad(id, p.load), [], `${id} ${p.id}`);
    assert.ok(loadMass(id, p.load) > 0 && loadDrag(id, p.load) >= 0, `${id} ${p.id}`);
    assert.equal(loadList(id, p.load).length, Object.keys(p.load).length);
  }
  assert.equal(checkLoad('f16', { 1: 'mk82' })[0].problem, 'does not fit here');
  assert.equal(checkLoad('f16', { 12: 'mk82' })[0].problem, 'no such station');
  assert.equal(checkLoad('f16', { 1: 'nothing' })[0].problem, 'no such store');
});

test('weight and drag: the sum of the parts, less what the clean aircraft counts already', () => {
  const kg = (id) => storeOf(id).massKg;
  assert.equal(countOf(stationOf('f16', '3'), 'mk82'), 3);
  assert.equal(loadMass('f16', { 3: 'mk82', 4: 'tank370' }), 3 * kg('mk82') + kg('ter') + 2 * kg('pylon') + kg('tank370') - 170);
  assert.equal(loadFuel('f16', { 4: 'tank370', 6: 'tank370' }), 2 * storeOf('tank370').fuelKg);
  for (const f of [loadMass, loadFuel, loadDrag]) for (const load of [null, {}, { 3: null }]) assert.equal(f('f16', load), 0);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`), tank = storeOf('tank600').dragArea;
  near(loadDrag('f4', { 5: 'tank600' }), tank);
  near(loadDrag('f4', { 4: 'aim7', 5: 'tank600' }), tank);          // (the clean aircraft's drag holds what is in the wells)
  assert.equal(loadDrag('kaan', PRESETS.kaan[0].load), 0, 'what is in a bay is out of the wind');
  assert.deepEqual(piecesOf('kaan', PRESETS.kaan[0].load), [], 'the model has no bay to look into');
});

test('cutParts takes out whole parts and gives them back', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0], 3)).setIndex([0, 1, 2, 3, 4, 5]);
  const mesh = new THREE.Mesh(g);
  cutParts(mesh, [{ box: [[4, -1, -1], [7, 2, 1]] }]);
  assert.equal(mesh.geometry.index.count, 3);
  cutParts(mesh, null);
  assert.equal(mesh.geometry, g);
});

test('what lies side by side in a bay has room', () => {
  for (const id of IDS) {
    const all = stationsOf(id).filter((s) => s.bay);
    for (const a of all) for (const b of all) if (a.x < b.x && a.z === b.z) for (const p of a.takes) for (const q of b.takes) assert.ok(b.x - a.x > (storeOf(p).width + storeOf(q).width) / 2, `${p} in ${a.label} against ${q} in ${b.label}`);
  }
});

test('a station turns as a whole: nose down on the F-16, but not on the level wingtip rail', () => {
  const [rack, first] = piecesOf('f16', { 7: 'mk82' }).slice(1), pylon = piecesOf('f16', { 7: 'mk82' })[0], s = stationOf('f16', '7');
  assert.ok([rack, first, pylon].every((p) => p.pitch === s.pitch) && s.pitch < 0);
  assert.ok(Math.abs(Math.hypot(pylon.y - s.y, pylon.z - s.z) - 0.42) < 1e-9 && pylon.z > s.z, 'the pylon keeps its length, its foot goes aft');
  assert.equal(piecesOf('f16', { 9: 'aim9x' })[0].pitch, 0);
});

test('the shade of a tank goes and comes back with it', () => {
  const m = new THREE.MeshStandardMaterial({ name: 'skin', aoMap: new THREE.Texture() }), root = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), m)), key = m.customProgramCacheKey();
  openShade(root, /^skin$/, [{ x: 0, half: 1, z: [-1, 1], y: 0 }]);
  const sh = { uniforms: {}, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh);
  assert.ok(sh.uniforms.uOpenView && sh.fragmentShader.includes('openP.x') && m.customProgramCacheKey() !== key);
  openShade(root, /^skin$/, []);
  assert.equal(m.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
  assert.equal(m.customProgramCacheKey(), key);
  const night = m.onBeforeCompile = () => {};
  openShade(root, /^skin$/, [{ x: 0, half: 1, z: [-1, 1], y: 0 }]);
  assert.equal(m.onBeforeCompile, night, "another's patch stays");
});

const measured = new Map(), rowsOf = (id) => {
  if (!measured.has(id)) measured.set(id, Promise.all([fit(id), ...PRESETS[id].map((p) => measure(id, [p.load]))]).then((r) => r.flat()));
  return measured.get(id);
};
for (const id of IDS.filter((id) => stationsOf(id).some((s) => !s.bay))) {
  const skip = !fs.existsSync(modelFile(id)) && 'no model here';
  test(`${id}: everything fits on the real model`, { skip }, async () => {
    const wrong = new Set(), rows = await rowsOf(id);
    assert.ok(rows.length);
    for (const e of rows) {
      const s = stationOf(id, e.p.station), what = `station ${s.id}, ${e.load[s.id]}: ${e.p.model}`;
      const cut = Object.entries(e.parts).filter(([part, d]) => d < 0.005);
      for (const [part] of cut) wrong.add(`${what} cuts ${part}`);
      if (e.ground < 0.2 || e.tail < 0.1) wrong.add(`${what} is ${e.ground.toFixed(2)} m above the ground, ${e.tail.toFixed(2)} m with the nose up`);
      // a rail hangs on its adapter, a bomb on its pylon or rack: that is measured below; the rest must meet the aircraft
      if ((['pylon', 'adapter'].includes(e.p.model) || s.tip != null || s.well || (s.foot === 0 && (e.p.carrier || e.p.model !== 'mk82'))) && e.wing.d > 0.003) wrong.add(`${what} hangs ${Math.round(e.wing.d * 1000)} mm off the aircraft`);
    }
    assert.deepEqual([...wrong], []);
  });
}

test('a store touches what holds it, and leaves its neighbours alone', async () => {
  const models = await storeModels();
  for (const id of IDS) {
    const right = stationsOf(id).filter((s) => s.side >= 0 && !s.bay), hung = new Map(right.map((s) => [s, s.takes.map((t) => solids(models, id, { [s.id]: t }))]));
    for (const [s, list] of hung) for (const [i, all] of list.entries()) {
      for (let k = 1; k < all.length; k++) assert.ok(Math.min(...all.slice(0, k).map((p) => between([p], [all[k]]))) < 0.003, `${id} station ${s.id}, ${s.takes[i]}: ${all[k].model} touches nothing`);
      for (const pad of all.filter((p) => p.model.startsWith('brace'))) assert.ok(['pylon', s.takes[i]].every((m) => between([pad], all.filter((p) => p.model === m)) < 0.003), `${id} station ${s.id}, ${s.takes[i]}: a sway brace does not reach`);
    }
    // three on one rack: each hangs clear of the other two
    for (const [s, list] of hung) for (const [i, all] of list.entries()) {
      const same = all.filter((p) => !p.carrier && p.model === s.takes[i]);
      for (let k = 1; k < same.length; k++) for (let j = 0; j < k; j++) assert.ok(between([same[j]], [same[k]]) > 0.01, `${id} station ${s.id}: two ${s.takes[i]} on one rack cut into each other`);
    }
    for (const [a, A] of hung) for (const [b, B] of hung) {
      if (Number(b.id) <= Number(a.id) || (a.flank && b.flank)) continue;   // (the two rails of a pylon: their standoffs meet inside it)
      for (const [i, p] of A.entries()) for (const [j, q] of B.entries()) assert.ok(between(p, q) > 0.02, `${id}: ${a.takes[i]} on ${a.id} against ${b.takes[j]} on ${b.id}`);
    }
  }
});

test('a missile in its well leaves its upper wings out: their tips came through the body above the wing', async () => {
  const scene = await readScene(fileURLToPath(new URL('../src/weapons/models/stores.glb', import.meta.url))), y = stationOf('f4', '7').y;
  for (const coarse of [false, true]) {
    const g = mergePieces(piecesOf('f4', { 7: 'aim7' }), scene, coarse), P = g.attributes.position, seen = [...g.index.array].map((i) => P.getY(i));
    assert.ok(Math.max(...seen) < y + 0.2 && Math.min(...seen) < y - 0.3, `${coarse ? 'far' : 'near'}: ${Math.max(...seen)}`);
  }
});

test('stores that are part of the model make room', { skip: ['f16', 'f4'].some((id) => !fs.existsSync(modelFile(id))) && 'no models here' }, async () => {
  const size = (rig, name) => { let n = 0; rig.object.getObjectByName(name).traverse((o) => { n += o.geometry?.index?.count ?? 0; }); return n; };
  const { rig: f16 } = await readRig('f16'), trim = size(f16, 'trim_body');
  applyLivery(f16, null, { bare: true });
  assert.ok(size(f16, 'trim_body') < trim, 'the nozzles of the wingtip missiles are still there');
  const { rig: f4 } = await readRig('f4'), tanks = size(f4, 'stores');
  hang(f4, 'f4', { 2: 'mk82' }, null);
  assert.ok(size(f4, 'stores') < tanks && size(f4, 'centre_tank') === 0, 'the tanks are still there');
  hang(f4, 'f4', { 1: 'tank370', 9: 'tank370', 5: 'tank600' }, null);
  const hides = { spec: { id: 'x', hide: ['centre_tank'] }, maps: new Map() }, shown = () => f4.object.getObjectByName('centre_tank').visible;
  applyLivery(f4, hides);
  assert.ok(shown(), 'a paint hides the tank that was chosen');
  assert.ok(size(f4, 'stores') === tanks && size(f4, 'centre_tank') > 0, 'the tanks are gone');
  hang(f4, 'f4', null, null);
  applyLivery(f4, hides);
  assert.ok(!shown(), 'the paint without its tank shows it');
  // the stand-in a flight begins with: its meshes are copies on the full model's skeleton
  const object = new THREE.Group(), count = () => { let n = 0; object.traverse((o) => { n += o.geometry?.index?.count ?? 0; }); return n; };
  graftLod(object, await readScene(modelFile('f4', 'f4_lod')));
  const all = count();
  clearBaked({ object }, 'f4', { 2: 'mk82' });
  const less = count();
  clearBaked({ object }, 'f4', { 1: 'tank370', 9: 'tank370', 2: 'mk82' });
  assert.ok(less < count() && count() < all, 'the stand-in keeps its tanks');
});

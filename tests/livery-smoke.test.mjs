// Liveries (src/aircraft/livery.js) and the display-smoke trails (src/app/smoke.js).
// Run: node tests/livery-smoke.test.mjs
import * as THREE from 'three';
import { applyLivery, defaultLivery, liveryIds, liverySpec, loadLiveryIndex } from '../src/aircraft/livery.js';
import { createSmoke, SMOKE_PRESETS } from '../src/app/smoke.js';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

// ---- liveries
const f16 = await loadAircraftDefinition('f16');
check('F-16: liveries come from an asset index the asset build writes, not from the game code',
  typeof f16.model.liveriesUrl === 'string' && !('liveries' in f16.model));
const bare = { model: {} };
check('no index: the standard paint only', (await loadLiveryIndex(bare)) && liveryIds(bare).join() === '');
// a definition with a loaded index (what the asset build writes, see blender/aircraft/f16/textures.py --livery)
const def = { model: {}, liveries: { show: { name: 'Gösteri', url: 'x.glb', materials: { skin: { roughness: 0.62 }, skin_plain: { color: 0x141517, roughness: 0.4 } },
  hideMaterials: ['band_yellow'], smoke: { color: 'white', points: [[-4.8, 0, 2.4], [4.8, 0, 2.4]] } } } };
check('index ids: the standard paint first', liveryIds(def).join() === ',show', liveryIds(def));
check('unknown / empty id: standard paint', liverySpec(def, '') === null && liverySpec(def, 'nope') === null);
check('no default flag: the standard paint is the default', defaultLivery(def) === '' && defaultLivery(bare) === '');
check('an entry marked default: true is the default livery', defaultLivery({ liveries: { a: { url: 'a.glb' }, real: { url: 'r.glb', default: true } } }) === 'real');
check('default must be literally true', defaultLivery({ liveries: { a: { url: 'a.glb', default: 'yes' } } }) === '');
const spec = liverySpec(def, 'show');
check('the spec carries its id and smoke points', spec && spec.id === 'show' && spec.smoke.points.length === 2);

const origMap = new THREE.Texture(); origMap.anisotropy = 8;
const skin = new THREE.MeshStandardMaterial({ name: 'skin', map: origMap, roughness: 0.5, metalness: 0.3 });
const plain = new THREE.MeshStandardMaterial({ name: 'skin_plain', color: 0x888888, roughness: 0.7 });
const other = new THREE.MeshStandardMaterial({ name: 'glass' });
const missile = new THREE.MeshStandardMaterial({ name: 'band_yellow' });
const root = new THREE.Group();
root.add(new THREE.Mesh(new THREE.BufferGeometry(), skin), new THREE.Mesh(new THREE.BufferGeometry(), plain),
  new THREE.Mesh(new THREE.BufferGeometry(), other));
const mMesh = new THREE.Mesh(new THREE.BufferGeometry(), missile); root.add(mMesh);
const rig = { object: root };
const paint = new THREE.Texture();
const livery = { spec, maps: new Map([['skin', paint]]) };

applyLivery(rig, livery);
check('the base-colour map is swapped', skin.map === paint && paint.anisotropy === 8);
check('material overrides apply', skin.roughness === 0.62 && plain.color.getHex() === 0x141517 && plain.roughness === 0.4);
check('untouched materials stay', !other.userData.liveryOrig);
check('hidden materials hide their mesh', mMesh.visible === false);
check('rig.livery names it', rig.livery === 'show');

applyLivery(rig, livery);   // a second rig sharing the (cached) materials: same result, nothing compounds
check('re-applying is idempotent', skin.map === paint && plain.color.getHex() === 0x141517);

applyLivery(rig, null);
check('null restores the map', skin.map === origMap, skin.map && skin.map.uuid);
check('null restores colour / roughness / metalness', plain.color.getHex() === 0x888888 && plain.roughness === 0.7 && skin.roughness === 0.5 && skin.metalness === 0.3);
check('null shows hidden meshes again', mMesh.visible === true && mMesh.userData.liveryVis === undefined);
check('null: rig.livery is the standard paint', rig.livery === '');
{
  const gun = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: 'missile' })); root.add(gun);
  applyLivery(rig, livery, { bare: true }); const a = [gun.visible, mMesh.visible, root.children[0].visible, skin.map === paint];
  applyLivery(rig, null, { bare: true }); const b = [gun.visible, mMesh.visible]; applyLivery(rig, livery); const c = gun.visible;
  check('a commemorative flight carries no missiles, in any paint; the next flight has them again', a.join() === 'false,false,true,true' && b.join() === 'false,false' && c, [a, b, c].join(' '));
}

// ---- smoke ring buffer
const scene = new THREE.Scene();
const sm = createSmoke(scene, { preset: 'phone', maxEmitters: 2 });
const P = SMOKE_PRESETS.phone;
const e = sm.emitter();
const aCol = sm.mesh.geometry.getAttribute('aCol');
const alive = () => { let k = 0; for (let i = 0; i < P.perEmitter; i++) k += aCol.array[i * 4 + 3]; return k; };
const pos = new THREE.Vector3();
let t = 0;
for (let i = 0; i < 60; i++) { pos.z -= 5; e.emit(pos, true); t += 1 / 60; sm.update(t); }
check('smoke on: segments appear, the mesh shows', alive() > 0 && sm.mesh.visible, alive());
const before = alive();
for (let i = 0; i < 60; i++) { e.emit(pos, false); t += 1 / 60; sm.update(t); }
check('smoke off: no new segments', alive() === before, `${before} → ${alive()}`);
for (let i = 0; i < 4000; i++) { pos.z -= 5; e.emit(pos, true); t += 1 / 60; sm.update(t); }
check('the ring buffer never exceeds its budget', alive() <= P.perEmitter, alive());
pos.z -= 5000; e.emit(pos, true);
const p1 = sm.mesh.geometry.getAttribute('aP1'), p0 = sm.mesh.geometry.getAttribute('aP0');
let maxLen = 0;
for (let i = 0; i < P.perEmitter; i++) if (aCol.array[i * 4 + 3]) maxLen = Math.max(maxLen, Math.hypot(p1.array[i * 3] - p0.array[i * 3], p1.array[i * 3 + 1] - p0.array[i * 3 + 1], p1.array[i * 3 + 2] - p0.array[i * 3 + 2]));
check('a teleport draws no strip across the map', maxLen < 200, maxLen);
sm.clear();
check('clear drops the trail', alive() === 0);
let threw = false; sm.emitter(); try { sm.emitter(); } catch { threw = true; }
check('emitter budget enforced', threw);
// two rings: one update range each (not one span over the buffer); ranges kept until the mesh is drawn
{
  const s2 = createSmoke(new THREE.Scene(), { preset: 'phone', maxEmitters: 2 });
  const a = s2.emitter(), b = s2.emitter(), q = new THREE.Vector3(), r = new THREE.Vector3(100, 0, 0);
  let tt = 0;
  for (let i = 0; i < 30; i++) { q.z -= 5; r.z -= 5; a.emit(q, true); b.emit(r, true); tt += 1 / 60; s2.update(tt); s2.mesh.onAfterRender(); }
  const g = s2.mesh.geometry.getAttribute('aP0');
  check('one update range per ring', g.updateRanges.length === 2 && g.updateRanges.every((u) => u.count <= 3 * 3), JSON.stringify(g.updateRanges));
  q.z -= 5; a.emit(q, true); tt += 1 / 60; s2.update(tt);   // updated, not drawn
  q.z -= 5; a.emit(q, true); tt += 1 / 60; s2.update(tt);
  check('ranges of an undrawn frame are kept', g.updateRanges.length >= 2, g.updateRanges.length);
  for (let i = 0; i < 40; i++) { q.z -= 5; a.emit(q, true); tt += 1 / 60; s2.update(tt); }   // many updates, no draw
  check('ranges piling up without a draw: a full upload (empty list), kept until the draw', g.updateRanges.length === 0, g.updateRanges.length);
  s2.mesh.onAfterRender(); q.z -= 5; a.emit(q, true); tt += 1 / 60; s2.update(tt);
  check('after the draw: ranges again', g.updateRanges.length === 1, g.updateRanges.length);
}
check('fog uniforms present (fog: true materials need them)', 'fogColor' in sm.material.uniforms && 'fogDensity' in sm.material.uniforms);
sm.dispose();

let fail = 0;
for (const r of results) { console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.ok ? '' : ` — ${r.detail}`}`); if (!r.ok) fail++; }
console.log(`${results.length - fail}/${results.length} passed`);
if (fail) process.exit(1);

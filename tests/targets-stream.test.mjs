// The targets in a flight (src/targets/stream.js): nothing is asked for far away, one draw for a place, all of it gone again afterwards.
import * as THREE from 'three';
import { targetStream, LOAD, DROP } from '../src/targets/stream.js';
import { PLACES } from '../src/targets/places.js';
import { TARGETS } from '../src/targets/index.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

let failed = 0;
const check = (name, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`); if (!ok) failed++; };
const tick = () => new Promise((r) => setTimeout(r, 0));

/** The model file's names with boxes of the right size; counts what is thrown away. */
function file() {
  const scene = new THREE.Group(), material = new THREE.MeshStandardMaterial(), gone = new Set();
  material.addEventListener('dispose', () => gone.add('material'));
  for (const [kind, { size: [w, h, l], dish }] of Object.entries(TARGETS)) for (const name of [kind, `${kind}_hurt`, ...(dish ? [`${kind}_dish`] : [])]) for (const end of ['', '_lod']) {
    const g = new THREE.BoxGeometry(w, h, l, end ? 1 : 3).translate(0, kind === 'drone' ? 0 : h / 2, 0), m = new THREE.Mesh(g, material);
    g.addEventListener('dispose', () => gone.add(name + end)); m.name = name + end; scene.add(m);
  }
  return { gltf: { scene }, gone, all: scene.children.length + 1 };
}
function flight(place, { height = () => 0, nightK = 0, fail = 0, ...more } = {}) {
  const f = file(), asked = [], group = new THREE.Group(), utm = freeGrid({ lat: place.lat + 0.1, lon: place.lon + 0.2 });
  const ctx = { nightK, quality: { cityShadows: true }, loader: { loadGLTF(url, o) { asked.push([url, o]); return asked.length <= fail ? Promise.reject(new Error('x')) : Promise.resolve(f.gltf); } }, ...more };
  const stream = targetStream(group, utm, height, ctx, [place]), [x, north] = utm.fwd(place.lon, place.lat);
  return { ...f, asked, group, stream, utm, x, z: -north, at: async (d, altitudeM = 300, dt = 0.02, n = 4) => { for (let i = 0; i < n; i++) { stream.update({ x: x + d, z: -north, altitudeM }, dt); await tick(); } } };
}
/** What would be drawn: meshes with every parent visible. */
function seen(group) { const out = []; group.traverseVisible((o) => { if (o.isMesh) out.push(o); }); return out; }

for (const place of PLACES) {
  const f = flight(place);
  await f.at(LOAD + 2000);
  check(`${place.id}: nothing is asked for from afar`, f.asked.length === 0 && f.group.children.length === 0);
  await f.at(LOAD - 1000);
  check(`${place.id}: the file is asked for once on the way`, f.asked.length === 1 && f.asked[0][1].cache === false, f.asked.length);
  await f.at(9000);
  const far = seen(f.group);
  check(`${place.id}: one draw from afar, no shadow`, far.length === 1 && !far[0].castShadow, far.map((m) => m.name).join(' '));
  await f.at(500);
  f.group.updateMatrixWorld(true);
  const moves = place.things.filter(([kind, , , , up]) => up || TARGETS[kind].dish).length, near = seen(f.group);
  check(`${place.id}: near by one draw and one for each that moves`, near.filter((m) => m.name.startsWith('targets-')).length === 1 && f.group.getObjectByName(`targets-${place.id}`).children.filter((o) => o.visible).length === 1 + moves, moves);
  check(`${place.id}: whole ones only`, near.every((m) => !/_hurt/.test(m.name) && !/_hurt/.test(m.parent.name)));
  // where things stand, back in degrees: east and north of the place as places.js says
  const box = new THREE.Box3().setFromObject(f.group.getObjectByName(`targets-${place.id}`)), sizes = place.things.filter((t) => !t[4]);
  const corners = sizes.map(([, e, n]) => { const [x, y] = f.utm.fwd(place.lon + e / (111320 * Math.cos(place.lat * Math.PI / 180)), place.lat + n / 110800); return new THREE.Vector3(x, 1, -y); });
  check(`${place.id}: every thing is where the list says`, corners.every((c) => box.containsPoint(c)) && corners.every((c) => near.some((m) => m.name.startsWith('targets-') && inside(m, c))));
  await f.at(DROP + 1000);
  check(`${place.id}: all of it is gone again`, f.group.children.length === 0 && f.gone.size === f.all, `${f.gone.size} of ${f.all}`);
  f.stream.dispose();
}
/** Is a vertex of the mesh within 45 m of the point? */
function inside(mesh, p) { const P = mesh.geometry.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) if (v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).setY(p.y).distanceTo(p) < 45) return true; return false; }

const land = PLACES.find((p) => !p.sea), sea = PLACES.find((p) => p.sea);
{
  let base = 300; const f = flight(land, { height: (x) => base + x * 0.01 });
  await f.at(500, 800);
  const low = () => { f.group.updateMatrixWorld(true); const m = f.group.getObjectByName(`targets-${land.id}`).children.find((o) => o.visible && o.isMesh), P = m.geometry.attributes.position, v = new THREE.Vector3(); let gap = 0, n = 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); const h = v.y - (base + v.x * 0.01); if (h < 1) { gap = Math.max(gap, Math.abs(h)); n++; } } return [gap, n]; };
  const [gap, n] = low(); check('they stand on the slope, not in it or over it', n > 0 && gap < 0.05, `${gap.toFixed(3)} m`);
  base = 320; await f.at(500, 800, 1.1, 4);
  const [later, k] = low(); check('they follow when the ground comes in finer', k === n && later < 0.05, `${later.toFixed(3)} m`);
  f.stream.dispose(); check('dispose frees the file', f.group.children.length === 0 && f.gone.size === f.all);
}
{
  const f = flight(land, { height: () => NaN }); await f.at(5000);
  check('without a height nothing is put anywhere', f.group.children.length === 0); f.stream.dispose();
}
{
  const f = flight(land, { fail: 1 }); await f.at(5000, 300, 0.02, 8);
  check('a failed download is not asked for again at once, and nothing breaks', f.asked.length === 1 && f.group.children.length === 0); f.stream.dispose();
}
{
  const f = flight(sea); await f.at(1500, 300, 0.1, 10);
  const o = f.group.getObjectByName('target-drone'), a = o.position.clone(), t = new THREE.Vector3(0, 0, -1);
  f.stream.update({ x: f.x + 1500, z: f.z, altitudeM: 300 }, 0.1); const step = o.position.clone().sub(a), long = step.length();
  check('the drone flies its circle, nose ahead', Math.abs(long - 7) < 0.1 && t.applyQuaternion(o.quaternion).normalize().dot(step.normalize()) > 0.99, `${long.toFixed(2)} m`);
  f.stream.reproject(); check('a new grid takes them down first', f.group.children.length === 0);
  await f.at(1500); check('and they come back without a second download', f.group.children.length === 1 && f.asked.length === 1); f.stream.dispose();
}
{
  const f = flight(land, { nightK: 1 }); await f.at(500, 300);
  const all = seen(f.group); check('at night no shadows, and the night air on the paint', all.length > 1 && all.every((m) => !m.castShadow) && all[0].material.customProgramCacheKey().includes('night')); f.stream.dispose();
}
{
  let let_go; const wait = new Promise((r) => { let_go = r; }), f = flight(land, { playable: true, renderer: { isWebGLRenderer: true }, precompile: () => wait });
  await f.at(5000); const before = f.group.children.length; let_go(); await tick(); await f.at(5000);
  check('in flight they are shown when their program is linked', before === 0 && f.group.children.length === 1); f.stream.dispose();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

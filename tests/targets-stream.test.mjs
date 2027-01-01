// The targets in a flight (src/targets/stream.js): nothing is asked for far away, one draw for a place, everything where the list says and
// its front where it says, moved along with the grid, all of it freed once; and the World terrain that runs it. Run: node tests/targets-stream.test.mjs
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as streaming from '../src/targets/stream.js';
import { PLACES } from '../src/targets/places.js';
import { TARGETS } from '../src/targets/index.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { createGameTerrain } from '../src/maps/world/game-terrain.js';

const { targetStream, LOAD, DROP } = streaming, NEAR = 1100, SHOW = 15000, RAD = Math.PI / 180;
let failed = 0, clock = 1e6, said = 0;
console.warn = () => { said++; };
performance.now = () => clock;
const check = (name, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`); if (!ok) failed++; };
const tick = () => new Promise((r) => setTimeout(r, 0));

/** The model file's names with wedges of the right size, narrow in front; counts how often each thing is thrown away. */
function file() {
  const scene = new THREE.Group(), map = new THREE.Texture(), material = new THREE.MeshStandardMaterial({ map }), gone = new Map(), all = new Set();
  const watch = (o, name) => { all.add(name); o.addEventListener('dispose', () => gone.set(name, (gone.get(name) || 0) + 1)); };
  watch(material, 'material'); watch(map, 'texture');
  for (const [kind, { size: [w, h, l], dish }] of Object.entries(TARGETS)) for (const name of [kind, ...(dish ? [`${kind}_dish`] : [])]) for (const end of ['', '_lod']) {
    const g = new THREE.BoxGeometry(w, h, l, end ? 1 : 2).translate(0, kind === 'drone' ? 0 : h / 2, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) p.setX(i, p.getX(i) * 0.01);
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from({ length: 4 * p.count }, (_, i) => (i % 4 === 3 ? 255 : 50 * (1 + i % 4) + (i >> 2) % 7)), 4, true));
    const m = new THREE.Mesh(g, material); m.name = name + end; watch(g, m.name); scene.add(m);
  }
  return { gltf: { scene }, gone, all, watch, once: () => [...all].every((n) => gone.get(n) === 1) };
}
/** A flight whose grid begins 8 degrees east: its north is some degrees off. shift: a new origin, and a north turned by `turn`. */
function flight(place, { nightK = 0, fail = 0, wait = null, before = [], after = [], ...more } = {}) {
  const f = file(), asked = [], group = new THREE.Group(), grid = { ...freeGrid({ lat: place.lat + 1, lon: place.lon + 8 }) }, shift = { x: 0, turn: 0 };
  const utm = { fwd: (lon, lat) => { const [x, n] = grid.fwd(lon, lat), c = Math.cos(shift.turn), s = Math.sin(shift.turn); return [x * c - n * s + shift.x, x * s + n * c]; } };
  const ctx = { nightK, quality: { cityShadows: true }, loader: { loadGLTF(url, o) { asked.push([url, o]); return asked.length <= fail ? Promise.reject(new Error('x')) : wait ? wait.then(() => f.gltf) : Promise.resolve(f.gltf); } }, ...more };
  const stream = targetStream(group, utm, ctx, [...before, place, ...after]), known = new Set(), where = () => { const [x, n] = utm.fwd(place.lon, place.lat); return [x, -n]; };
  return { ...f, asked, group, stream, utm, shift, where, root: () => group.getObjectByName(`targets-${place.id}`),
    /** n frames at d metres east of it; whatever is built meanwhile is watched. */
    at: async (d, altitudeM = 0, { dt = 0.02, n = 14 } = {}) => {
      for (let i = 0; i < n; i++) {
        const [x, z] = where(); stream.update({ x: x + d, z, altitudeM }, dt); await tick();
        group.traverse((o) => { if (/^targets-/.test(o.name) && o.isMesh && !known.has(o.geometry)) { known.add(o.geometry); f.watch(o.geometry, `built ${known.size}`); } });
      }
      group.updateMatrixWorld(true);
    } };
}
/** What would be drawn: meshes with every parent visible; of a LOD its first. */
function seen(group) { const out = []; group.traverseVisible((o) => { if (o.isMesh && !(o.parent.isLOD && o.parent.children[0] !== o)) out.push(o); }); return out; }
const names = (group) => seen(group).map((m) => (m.parent.isLOD ? m.parent.name : m.name)).sort().join();
/** Where a thing's middle and its front are, and where they should be: metres between the two. `o`: the first vertex of it in the mesh. */
function astray(f, place, mesh, [kind, e, n, heading], o, count) {
  const P = mesh.geometry.attributes.position, v = new THREE.Vector3(), local = new THREE.Vector3(), l = TARGETS[kind].size[2], g = f.gltf.scene.getObjectByName(kind + (mesh.name.endsWith('_lod') ? '_lod' : '')).geometry.attributes.position;
  const front = new THREE.Vector3(), all = new THREE.Vector3(); let k = 0;
  for (let i = 0; i < count; i++) { v.fromBufferAttribute(P, o + i).applyMatrix4(mesh.matrixWorld); all.add(v); local.fromBufferAttribute(g, i); if (local.z < -l / 2 + 0.01) { front.add(v); k++; } }
  all.divideScalar(count); front.divideScalar(k);
  const to = (east, north) => { const [x, y] = f.utm.fwd(place.lon + east / (111412.84 * Math.cos(place.lat * RAD) - 93.5 * Math.cos(3 * place.lat * RAD)), place.lat + north / (111132.92 - 559.82 * Math.cos(2 * place.lat * RAD))); return [x, -y]; };
  const [x, z] = to(e, n), [a, b] = to(e + Math.sin(heading * RAD) * l / 2, n + Math.cos(heading * RAD) * l / 2);
  return Math.max(Math.hypot(all.x - x, all.z - z), Math.hypot(front.x - a, front.z - b)) / (1 + 0.015 * Math.hypot(e, n));
}
/** Every thing of a mesh in turn: where it stands, how high its foot is, and that nothing else is in there. */
function standing(f, place, mesh) {
  const end = mesh.name.endsWith('_lod') ? '_lod' : '', P = mesh.geometry.attributes.position, deck = TARGETS[place.things[0][0]].deck || 0; let o = 0, off = 0, foot = 0;
  for (const t of place.things.filter((x) => !x[4])) {
    const count = f.gltf.scene.getObjectByName(t[0] + end).geometry.attributes.position.count; off = Math.max(off, astray(f, place, mesh, t, o, count));
    let low = Infinity; for (let i = 0; i < count; i++) low = Math.min(low, P.getY(o + i)); foot = Math.max(foot, Math.abs(low - (TARGETS[t[0]].deck ? 0 : deck)));
    o += count;
  }
  return { ok: off < 1.5 && foot < 1e-3 && o === P.count && Array.from({ length: P.count }, (_, i) => mesh.geometry.boundingSphere.distanceToPoint(new THREE.Vector3().fromBufferAttribute(P, i))).every((d) => d < 0.01) && mesh.geometry.boundingSphere.radius < 900, note: `${off.toFixed(2)} m, ${foot.toFixed(2)} m, ${P.count - o}` };
}

check('it tells nobody where they are', Object.keys(streaming).sort().join() === 'DROP,LOAD,targetStream');
for (const place of PLACES) {
  const f = flight(place), still = place.things.filter((t) => !t[4]), reach = Math.max(...still.map(([, e, n]) => Math.hypot(e, n))), drones = place.things.filter((t) => t[4]).map(() => 'drone'), dishes = still.filter(([k]) => TARGETS[k].dish).map(([k]) => `${k}_dish`);      // (the dish turns from 4 km on)
  const coarse = `targets-${place.id}_lod`, fine = `targets-${place.id}`, draws = (...l) => [...l, ...drones, ...dishes].sort().join();
  await f.at(LOAD + 2000);
  check(`${place.id}: nothing is asked for from afar`, f.asked.length === 0 && f.group.children.length === 0 && Object.keys(f.stream).join() === 'update,reproject,dispose' && f.stream.update({ x: 0, z: 0 }, 0) === undefined);
  await f.at(LOAD - 1000);
  check(`${place.id}: the file is asked for once on the way, its meshes over several frames`, f.asked.length === 1 && f.asked[0][1].cache === false && typeof f.asked[0][1].pause === 'function' && f.group.children.length === 0, f.asked.length);
  await f.at(SHOW + 300); const before = names(f.group); await f.at(SHOW - 300);
  const far = seen(f.group);
  check(`${place.id}: from 15 km on one draw, no shadow`, before === '' && names(f.group) === coarse && !far[0].castShadow && far[0].receiveShadow, `${before} ${names(f.group)}`);
  const s = standing(f, place, far[0]); check(`${place.id}: every thing is where the list says and looks where it says, from afar`, s.ok, s.note);
  await f.at(NEAR + reach + 60); const still_coarse = names(f.group); await f.at(50, NEAR + reach + 60); const above = names(f.group);
  check(`${place.id}: coarse until the near models are worth it, from the side and from above`, still_coarse === draws(coarse) && above === draws(coarse), `${still_coarse} ${above}`);
  await f.at(NEAR + reach - 60, 0, { n: 1 }); const first = names(f.group); await f.at(NEAR + reach - 60, 0, { n: Math.max(0, still.length - 2) }); const last = names(f.group); await f.at(NEAR + reach - 60, 0, { n: 2 });
  check(`${place.id}: the near one is put together one thing a frame, the coarse one stays until then`, first === draws(coarse) && (still.length < 3 || last === draws(coarse)) && names(f.group) === draws(fine), `${first} ${names(f.group)}`);
  const near = seen(f.group).find((m) => m.name === fine), t = near && standing(f, place, near);
  check(`${place.id}: and near by, with shadows`, t?.ok && near.castShadow && near.receiveShadow, t?.note);
  await f.at(NEAR + reach + 60); const held = names(f.group); await f.at((NEAR + reach) * 1.15 + 60);
  check(`${place.id}: it is not left again at the same line`, held === draws(fine) && names(f.group) === draws(coarse), held);
  check(`${place.id}: whole ones only`, !/_hurt/.test(JSON.stringify(f.group.toJSON().object)));
  await f.at(LOAD + 5000); check(`${place.id}: after a jump nothing is drawn, the file stays for the way back`, seen(f.group).length === 0 && f.gone.size === 0);
  await f.at(DROP + 1000); check(`${place.id}: farther on all of it is gone, each freed once`, f.group.children.length === 0 && f.once(), [...f.all].filter((n) => f.gone.get(n) !== 1).join());
  f.stream.dispose(); check(`${place.id}: and not a second time`, f.once());
}

{
  const p = PLACES.find((q) => q.things.filter((t) => !t[4] && t[3] % 90).length > 1 && q.things.length > 4), f = flight(p); await f.at(300, 50, { n: 30 }); const mesh = seen(f.group).find((m) => m.name === `targets-${p.id}`).geometry;
  const whole = mergeGeometries(p.things.filter((t) => !t[4]).map(([k, e, n, h]) => { const g = f.gltf.scene.getObjectByName(k).geometry.clone(); return g.applyMatrix4(new THREE.Matrix4().makeRotationY(-h * RAD).setPosition(e, TARGETS[k].deck ? 0 : TARGETS[p.things[0][0]].deck || 0, -n)); }));
  const same = (a, b, by) => a.count === b.count && a.itemSize === b.itemSize && Array.from({ length: a.count * a.itemSize }, (_, i) => Math.abs(a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize) - b.getComponent(Math.floor(i / a.itemSize), i % a.itemSize))).every((d) => d < by);
  check('the geometry of a place is that of its things: faces, normals, texture places, colours', same(mesh.index, whole.index, 0.5) && [['position', 1e-3], ['normal', 0.01], ['uv', 1e-4], ['color', 1e-3]].every(([k, by]) => same(mesh.attributes[k], whole.attributes[k], by))); f.stream.dispose();
}

const land = PLACES.find((p) => p.things[0][0] === 'platform' && p.things.some((t) => t[4])), sea = PLACES.find((p) => p.things[0][0] === 'ship'), place = (f) => seen(f.group).find((m) => m.name.startsWith('targets-'));
{
  const f = flight(land); await f.at(500, 100); f.stream.dispose();
  check('the end of the flight close by: all freed once', f.group.children.length === 0 && f.once(), [...f.all].filter((n) => f.gone.get(n) !== 1).join());
}
{
  const f = flight(land); await f.at(500, 100, { n: 4 }); f.stream.dispose(); await f.at(500); check('the end while it is being put together', f.group.children.length === 0 && f.once());
}
{
  let let_go; const f = flight(land, { wait: new Promise((r) => { let_go = r; }) }); await f.at(5000); f.stream.dispose(); let_go(); await tick(); await tick();
  check('a file that comes after the end is freed', f.group.children.length === 0 && f.once());
}
{
  const f = flight(land, { fail: 1 }); await f.at(5000); const once = f.asked.length; clock += 29000; await f.at(5000); const soon = f.asked.length; clock += 2000; await f.at(5000);
  check('a failed download is asked for again after half a minute, not before', once === 1 && soon === 1 && f.asked.length === 2 && !!place(f)); f.stream.dispose();
}
{
  const f = flight(land); await f.at(500, 100); const mesh = place(f), [x] = f.where(); f.shift.x = 70000; f.shift.turn = 0.05; f.stream.reproject(); await f.at(500, 100, { n: 1 }); const [to, z] = f.where(), { position: o } = f.root();
  check('a new grid moves and turns them along, nothing is built again', place(f) === mesh && standing(f, land, mesh).ok && Math.abs(to - x) > 60000 && Math.hypot(o.x - to, o.z - z) < 1 && f.asked.length === 1 && f.gone.size === 0); f.stream.dispose();
}
{
  const f = flight(land); await f.at(3000, 50, { dt: 0.1 }); const quiet = f.root().getObjectByName('radar_dish').rotation.y; check('the dish turns from 4 km on', quiet < 0); await f.at(300, 50, { n: 30 }); const d = f.root().children.find((o) => o.name === 'target-radar'), dish = d.getObjectByName('radar_dish'), a = dish.rotation.y, p = new THREE.Vector3(); await f.at(300, 50, { dt: 0.1, n: 5 });
  dish.getWorldPosition(p); const [, e, n] = land.things.find(([k]) => k === 'radar'), q = new THREE.Vector3(e, TARGETS.platform.deck + TARGETS.radar.dish[1], -n).applyMatrix4(f.root().matrixWorld);
  check('the radar turns, on its tower', Math.abs(a - dish.rotation.y - 2 * Math.PI / 10 * 0.5) < 1e-6 && p.distanceTo(q) < 1e-3); f.stream.dispose();
}
{
  const f = flight(sea); await f.at(1500, 300, { dt: 0.1 });
  const o = f.group.getObjectByName('target-drone'), a = o.position.clone(), nose = new THREE.Vector3(0, 0, -1), wing = new THREE.Vector3(1, 0, 0), [, e, n, , up] = sea.things.find((t) => t[4]);
  await f.at(1500, 300, { dt: 0.1, n: 1 }); const step = o.position.clone().sub(a), long = step.length();
  check('the drone flies its circle, nose ahead, leaning into the turn', Math.abs(long - 7) < 0.1 && nose.applyQuaternion(o.quaternion).dot(step.normalize()) > 0.99 && wing.applyQuaternion(o.quaternion).y > 0.4 && Math.abs(Math.hypot(o.position.x - e, o.position.z + n) - 900) < 1 && o.position.y === up, `${long.toFixed(2)} m`);
  f.stream.dispose();
}
{
  const f = flight(land, { nightK: 1 }); await f.at(300, 50, { n: 30 });
  const all = seen(f.group); check('at night no shadows, and the night air on the paint', all.some((m) => m.name === `targets-${land.id}`) && all.every((m) => !m.castShadow) && all.every((m) => m.material.customProgramCacheKey().includes('night'))); f.stream.dispose();
}
for (const [how, precompile] of [['is linked', () => Promise.resolve()], ['could not be linked', () => Promise.reject(new Error('x'))], ['throws', () => { throw new Error('x'); }]]) {
  let let_go; const wait = new Promise((r) => { let_go = r; }), f = flight(land, { playable: true, renderer: { isWebGLRenderer: true }, precompile: () => (how === 'throws' ? precompile() : wait.then(precompile)) });
  await f.at(5000); const before = f.group.children.length; let_go(); await tick(); await f.at(5000);
  check(`in flight they are shown when their program ${how}`, before === (how === 'throws' ? 1 : 0) && f.group.children.length === 1 && !!place(f)); f.stream.dispose(); check(`and freed (${how})`, f.once());
}
{
  let let_go; const wait = new Promise((r) => { let_go = r; }), f = flight(land, { playable: true, renderer: { isWebGLRenderer: true }, precompile: () => wait });
  await f.at(5000); f.stream.dispose(); let_go(); await tick(); await tick(); check('the end while its program is linked: it does not come up afterwards', f.group.children.length === 0);
}
{
  const go = [], f = flight(land, { playable: true, renderer: { isWebGLRenderer: true }, precompile: () => new Promise((r) => { go.push(r); }) });
  await f.at(5000); await f.at(DROP + 1000); await f.at(5000); go[0](); await tick(); await tick(); const early = f.group.children.length; go[1](); await tick(); await tick();
  check('away and back while it is linked: only the new one comes up', go.length === 2 && early === 0 && f.group.children.length === 1); f.stream.dispose();
}
{
  const f = flight(land, { quality: { cityShadows: false } }); await f.at(300, 50, { n: 30 }); check('no shadows where the setting has none', seen(f.group).length > 1 && seen(f.group).every((m) => !m.castShadow)); f.stream.dispose();
}
{
  check('nothing was wrong with the models so far', said === 0, said);
  for (const [what, lost, left] of [['coarse', 'hangar_lod', ''], ['near', 'hangar', `targets-${land.id}_lod`], ['dish', 'radar_dish', '']]) {
    const f = flight(land), m = f.gltf.scene.getObjectByName(lost), whole = m.geometry; said = 0; if (what === 'near') m.geometry = new THREE.BufferGeometry(); else m.name = 'x';
    await f.at(300, 50, { n: 60 }); const here = seen(f.group).filter((o) => o.name.startsWith('targets-')).map((o) => o.name).join();
    check(`a ${what} model that cannot be read is said once, the rest goes on`, said === 1 && here === left && f.asked.length === 1, `${said} ${here}`);
    m.name = lost; m.geometry = whole; await f.at(DROP + 1000); await f.at(300, 50, { n: 30 }); check(`and with the next download it is tried again (${what})`, f.asked.length === 2 && place(f)?.name === `targets-${land.id}`); f.stream.dispose();
  }
}
for (const order of ['before', 'after']) {
  const ship = PLACES.find((p) => p.id === 'atlas'), f = flight(land, { [order]: [ship] }); f.gltf.scene.getObjectByName('hangar_lod').name = 'x'; const text = []; const warn = console.warn; console.warn = (...a) => text.push(a.join(' '));
  await f.at(300, 50, { n: 60 }); console.warn = warn;
  check(`a broken place does not take its neighbour away (${order}), and the model is named`, !f.root() && seen(f.group).some((o) => o.name === `targets-${ship.id}_lod`) && text.length === 1 && text[0].includes('hangar_lod'), text.join()); f.stream.dispose();
}
{
  const f = flight(land), dish = () => f.root().getObjectByName('radar_dish'), casts = () => seen(f.group).filter((o) => o.parent.name === 'radar_dish' || o.name === 'radar_dish').some((o) => o.castShadow), near = () => place(f).name === `targets-${land.id}`;
  await f.at(4050, 0, { n: 30 }); const far = seen(f.group).some((o) => o.name === 'radar_dish' || o.parent.name === 'radar_dish'); await f.at(3950, 0, { n: 1 }); const there = seen(f.group).some((o) => o.name === 'radar_dish' || o.parent.name === 'radar_dish');
  check('the dish comes at 4 km', !far && there);
  let worst = 0, swaps = 0, alone = false, angle = dish().rotation.y, was = near();
  for (const d of [...Array.from({ length: 80 }, (_, i) => 1700 - i * 15), ...Array.from({ length: 80 }, (_, i) => 515 + i * 15)]) {
    await f.at(d, 0, { n: 1 }); const now = dish().rotation.y; worst = Math.max(worst, Math.abs(angle - now - 2 * Math.PI / 10 * 0.02)); angle = now; if (near() !== was) { was = !was; swaps++; } alone ||= casts() !== near();
  }
  check('the dish turns on evenly where the near models come and go', swaps === 2 && worst < 1e-6, `${swaps} ${worst}`);
  check('and throws a shadow only together with them', !alone); f.stream.dispose();
}

// ---- the World terrain
{
  globalThis.fetch = async () => new Response(null, { status: 204 }); THREE.TextureLoader.prototype.load = () => new THREE.Texture(); globalThis.irtifaStage = {}; globalThis.irtifaSurface = () => null; globalThis.OffscreenCanvas = class { getContext() { return null; } };
  const f = file(), grid = freeGrid({ lat: land.lat + 0.2, lon: land.lon }); let shift = 0;
  const utm = { ...grid, fwd: (lon, lat) => { const [a, b] = grid.fwd(lon, lat); return [a + shift, b]; }, inv: (a, b) => grid.inv(a - shift, b) }, [x, n] = utm.fwd(land.lon, land.lat);
  const terrain = createGameTerrain({ renderer: { capabilities: { maxTextureSize: 1024 }, initTexture() {}, copyTextureToTexture() {} }, map: { id: 'world', utm, fields: [], field: { id: 'TEST' } }, runways: { airports: [] }, focus: { x: x + 60000, y: 600, z: -n }, quality: { id: 'low' }, nightK: 0,
    loader: { loadGLTF: (url) => (url.endsWith('/targets.glb') ? Promise.resolve(f.gltf) : new Promise(() => {})), loadJSON: () => new Promise(() => {}), loadBinary: () => new Promise(() => {}) } });
  const fly = async (at) => { for (let i = 0; i < 30; i++) { terrain.update(0.1, { position: { x: at, y: 100, z: -n } }); await tick(); } }, root = () => terrain.object.getObjectByName(`targets-${land.id}`);
  try {
    await fly(x + 60000); const before = root(); await fly(x + 500); const here = root(), turned = here?.getObjectByName('radar_dish')?.rotation.y;
    check('the World terrain brings them up where the flight comes near', !before && Math.abs(here.position.x - x) < 1 && turned < 0);
    shift = 5000; terrain.reproject({ x: x + 5500, z: -n }); check('moves them along with its grid', Math.abs(root().position.x - x - 5000) < 1);
  } finally { terrain.dispose(); }
  check('and takes them down at the end', !root() && f.once(), [...f.all].filter((k) => f.gone.get(k) !== 1).join());
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

// The targets (src/targets/): every model is there, whole and damaged and coarse, within its budget and as large as index.js says; the
// switch between them; that the places lie far from the holy places, landmarks, towns and airports in our lists; and that only stream.js
// brings them into a flight. Run: node tests/targets.test.mjs
import * as THREE from 'three';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createTarget, HURT_URL, TARGETS, TARGETS_URL } from '../src/targets/index.js';
import { PLACES } from '../src/targets/places.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { cells } from '../src/maps/world/chart-cities-data.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { distanceM } from '../src/maps/world-airports/geo.js';

let fail = 0;
const V = () => new THREE.Vector3(), check = (name, ok, note = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };

// ---- the file
const NEAR = 9000, FAR = 1600, scene = new THREE.Group(), box = new Map(), material = new THREE.MeshStandardMaterial(), light = new Map();
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
for (const [url, count] of [[TARGETS_URL, 18], [HURT_URL, 14]]) {
  const name = url.split('/').pop();
  const file = readFileSync(new URL(url)), jsonEnd = 20 + file.readUInt32LE(12), gltf = JSON.parse(file.subarray(20, jsonEnd).toString());
  const binary = file.subarray(jsonEnd + 8), views = gltf.bufferViews;
  check(`${name}: what belongs in it, near and far`, gltf.nodes.length === count && gltf.nodes.every((n) => n.name.includes('_hurt') === (url === HURT_URL)), `${gltf.nodes.length}`);
  check(`${name}: at most 2 MB`, file.length <= 2 * 1024 * 1024, `${(file.length / 1048576).toFixed(2)} MB`);
  check(`${name}: nothing is cut off`, file.toString('latin1', 0, 4) === 'glTF' && file.readUInt32LE(4) === 2 && file.readUInt32LE(8) === file.length && file.readUInt32LE(jsonEnd) === binary.length && gltf.buffers[0].byteLength === binary.length && views.every((v) => v.byteOffset % 4 === 0 && v.byteOffset + v.byteLength <= binary.length));
  check(`${name}: one material with one texture, seen from both sides`, gltf.materials.length === 1 && gltf.images.length === 1 && gltf.materials[0].doubleSided === true && gltf.materials[0].pbrMetallicRoughness.baseColorTexture?.index === 0);
  check(`${name}: nothing the loader would need a decoder for`, (gltf.extensionsRequired || []).join() === 'KHR_mesh_quantization', (gltf.extensionsRequired || []).join());
  /** An accessor as numbers, [x, y, ...] of each, normalized ones as 0..1 or -1..1. */
  const read = (i) => {
    const a = gltf.accessors[i], v = views[a.bufferView], T = TYPES[a.componentType], w = WIDE[a.type], step = (v.byteStride || w * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT, top = { 5120: 127, 5121: 255, 5123: 65535 }[a.componentType];
    if (!Number.isInteger(step) || step < w || (v.byteStride || 4) % 4 || (a.count - 1) * step * T.BYTES_PER_ELEMENT + w * T.BYTES_PER_ELEMENT > v.byteLength) return null;
    const all = new T(binary.buffer.slice(binary.byteOffset + v.byteOffset, binary.byteOffset + v.byteOffset + v.byteLength)), out = new Float32Array(a.count * w);
    for (let n = 0; n < a.count; n++) for (let k = 0; k < w; k++) out[n * w + k] = a.normalized ? all[n * step + k] / top : all[n * step + k];
    return out;
  };
  for (const node of gltf.nodes) {
    const p = gltf.meshes[node.mesh].primitives, at = gltf.accessors[p[0].attributes.POSITION], n = gltf.accessors[p[0].indices].count / 3, coarse = node.name.endsWith('_lod');
    check(`${node.name}: one part in its own frame, triangles`, p.length === 1 && !node.translation && !node.rotation && !node.scale && n <= (coarse ? FAR : NEAR), `${n}`);
    const { POSITION, NORMAL, TEXCOORD_0, COLOR_0 } = p[0].attributes, pos = read(POSITION), nor = read(NORMAL), uv = read(TEXCOORD_0), col = read(COLOR_0), index = read(p[0].indices), N = at.count, geometry = new THREE.BufferGeometry();
    check(`${node.name}: its data can be read`, !!(pos && nor && uv && col && index) && nor.length === 3 * N && uv.length === 2 * N && col.length >= 3 * N && index.every((i) => i < N) && uv.every((v) => v >= 0 && v <= 1) && p[0].material === 0); if (!pos || !nor || !uv || !col || !index) continue;
    let along = 0, area = 0, unit = 0, plain = 0, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], sum = 0; const A = V(), B = V(), C = V(), D = V(), wide = col.length / N, spread = new Set();
    for (let i = 0; i < N; i++) { if (Math.abs(Math.hypot(nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]) - 1) < 0.02) unit++; for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], pos[3 * i + k]); high[k] = Math.max(high[k], pos[3 * i + k]); } spread.add(`${uv[2 * i].toFixed(2)},${uv[2 * i + 1].toFixed(2)}`); }
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.subarray(i, i + 3); A.fromArray(pos, 3 * a); B.fromArray(pos, 3 * b).sub(A); C.fromArray(pos, 3 * c).sub(A); B.cross(C); const s = B.length() / 2; area += s; D.fromArray(nor, 3 * a); if (B.dot(D) > 0) along += s;
      sum += s * (col[wide * a] + col[wide * a + 1] + col[wide * a + 2]) / 3; if (!s) plain++;
    }
    check(`${node.name}: normals one long and on the side of the faces, a skin with a texture`, unit === N && along > 0.97 * area && plain < n * 0.02 && (spread.size > 8 || node.name.startsWith('drone')), `${(100 * along / area).toFixed(1)} %`);
    check(`${node.name}: as large as its header says`, low.every((v, k) => Math.abs(v - at.min[k]) < 1e-3) && high.every((v, k) => Math.abs(v - at.max[k]) < 1e-3));
    light.set(node.name, sum / area); box.set(node.name, { min: at.min, max: at.max, size: at.max.map((v, i) => v - at.min[i]) });
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setIndex([...index]); const mesh = new THREE.Mesh(geometry, material); mesh.name = node.name; scene.add(mesh);
  }
}
for (const [kind, { size, dish, wholeOnly }] of Object.entries(TARGETS)) {
  const names = [kind, `${kind}_lod`, ...(wholeOnly ? [] : [`${kind}_hurt`, `${kind}_hurt_lod`]), ...(dish ? [`${kind}_dish`, `${kind}_dish_lod`] : [])], have = names.every((n) => box.has(n)); check(`${kind}: all its models`, have); if (!have) continue;
  const b = box.get(kind), far = box.get(`${kind}_lod`), hurt = box.get(`${kind}_hurt`), top = dish ? dish[1] + box.get(`${kind}_dish`).max[1] : b.max[1];
  const own = [b.size[0], kind === 'drone' ? b.size[1] : top, b.size[2]];
  check(`${kind}: as large as it says`, own.every((v, i) => Math.abs(v - size[i]) <= 0.1 + size[i] * 0.01), own.map((v) => v.toFixed(2)).join(' × '));
  check(`${kind}: the coarse copy fills the same place`, [0, 2].every((i) => Math.abs(far.min[i] - b.min[i]) < 0.1 + size[i] * 0.1 && Math.abs(far.max[i] - b.max[i]) < 0.1 + size[i] * 0.1));
  if (!wholeOnly) check(`${kind}: the damaged one stands where the whole one did`, [0, 2].every((i) => Math.abs(hurt.min[i] + hurt.max[i] - b.min[i] - b.max[i]) / 2 < 0.5 + size[i] * 0.06), hurt.size.map((v) => v.toFixed(1)).join(' × '));
}

// ---- the switch
const NAME = new Map(scene.children.map((m) => [m.geometry, m.name])), eye = new THREE.PerspectiveCamera();
/** The models that are drawn from so far away. */
const seen = (t, away) => { eye.position.set(away, 0, 0); eye.updateMatrixWorld(); t.object.updateMatrixWorld(true); const out = []; t.object.traverse((o) => { if (o.isLOD) o.update(eye); }); t.object.traverseVisible((m) => { if (m.isMesh) out.push(NAME.get(m.geometry)); }); return out.sort().join(); };
for (const [kind, { far, dish, wholeOnly }] of Object.entries(TARGETS)) {
  if (wholeOnly) { const t = createTarget({ scene }, kind, { scene }); t.hurt = true; check(`${kind}: whole whatever it is told, coarse from afar`, !t.hurt && seen(t, far * 0.9) === kind && seen(t, far * 1.1) === `${kind}_lod`); continue; }
  const t = createTarget({ scene }, kind, { scene }), u = createTarget({ scene }, kind, { scene }), whole = (e) => [kind, ...(dish ? [`${kind}_dish`] : [])].map((n) => n + e).sort().join(), first = [seen(t, far * 0.9), seen(t, far * 1.1)];
  t.hurt = true; const then = [seen(t, far * 0.9), seen(t, far * 1.1)], on = t.hurt; t.hurt = false;
  check(`${kind}: whole at first, damaged when told, coarse from afar`, first[0] === whole('') && first[1] === whole('_lod') && then[0] === `${kind}_hurt` && then[1] === `${kind}_hurt_lod` && on && !t.hurt && seen(t, 1) === whole(''), [...first, ...then].join(' '));
  const parts = (o) => { const out = []; o.object.traverse((m) => { if (m.isMesh) out.push(m); }); return out; }, a = parts(t), b = parts(u);
  check(`${kind}: two of them share geometry and material, and throw shadows`, a.length === (dish ? 6 : 4) && a.every((m, i) => m !== b[i] && m.geometry === b[i].geometry && NAME.has(m.geometry) && m.material === material && m.castShadow && m.receiveShadow));
  check(`${kind}: far enough for a coarse copy`, far >= 8 * Math.max(...TARGETS[kind].size), `${far} m`);
  check(`${kind}: the damaged one is darker, near and far, and the coarse ones as bright as the near`, light.get(`${kind}_hurt`) < light.get(kind) && light.get(`${kind}_hurt_lod`) < light.get(`${kind}_lod`) && ['', '_hurt'].every((e) => Math.abs(light.get(kind + e + '_lod') - light.get(kind + e)) < 0.08), ['', '_lod', '_hurt', '_hurt_lod'].map((e) => light.get(kind + e).toFixed(2)).join(' '));
}
{
  const t = createTarget({ scene }, 'radar', { scene }); let d = null; t.object.traverse((o) => { if (o.isLOD && o.name === 'radar_dish') d = o; }); t.object.updateMatrixWorld(true); const foot = d.getWorldPosition(V());
  check('radar: the dish stands on the tower', Math.abs(foot.y - box.get('radar').max[1]) < 1 && Math.abs(foot.y - 6.6) < 1e-6 && foot.x === 0 && foot.z === 0);
  t.turn(1); const a = d.rotation.y; t.hurt = true; t.turn(1); check('radar: the dish turns clockwise from above, a fallen one does not', a < 0 && d.rotation.y === a);
}
{ const t = createTarget({ scene }, 'truck'); t.hurt = true; check('without the damaged file it stays whole, and has no damaged model at all', !t.hurt && seen(t, 1) === 'truck' && t.object.children.length === 1); }
let threw = 0; for (const k of ['tower', '', 'constructor']) try { createTarget({ scene }, k); } catch (e) { threw += e instanceof RangeError; } check('an unknown kind is an error', threw === 3);

// ---- the places
const KM = 1000, far = (p, o) => distanceM(p, o) / KM, towns = Object.values(cells).flat().map(([, lon, lat, name]) => ({ lon: lon / 1e5, lat: lat / 1e5, name }));
const near = (p, list) => list.reduce((best, o) => { const d = far(p, o); return d < best.d ? { d, o } : best; }, { d: Infinity });
const say = ({ d, o }) => `${Math.round(d)} km ${o.id || o.name || o.ident}`;
/** Holy and memorial places of many faiths that have no model of their own: [name, lat, lon]. Well-known ones, not all there are. */
const HOLY = [['Jerusalem', 31.78, 35.23], ['Bethlehem', 31.7, 35.21], ['Karbala', 32.62, 44.03], ['Najaf', 32, 44.31], ['Samarra', 34.2, 43.87], ['Mashhad', 36.29, 59.62], ['Qom', 34.64, 50.88], ['Turkistan', 43.3, 68.27], ['Konya', 37.87, 32.5], ['Kairouan', 35.68, 10.1], ['Fez', 34.06, -4.97], ['Touba', 14.86, -15.88],
  ['Chinguetti', 20.46, -12.36], ['Ouadane', 20.93, -11.62], ['Tichitt', 18.45, -9.49], ['Oualata', 17.3, -7.02], ['Timbuktu', 16.77, -3.01], ['Araouane', 18.9, -3.53], ['Vatican', 41.9, 12.45], ['Mount Athos', 40.16, 24.33], ['Patmos', 37.31, 26.55], ['Santiago de Compostela', 42.88, -8.54], ['Fatima', 39.63, -8.67], ['Lourdes', 43.1, -0.05], ['Sinai', 28.54, 33.97],
  ['Lalibela', 12.03, 39.04], ['Etchmiadzin', 40.16, 44.29], ['Lalish', 36.77, 43.3], ['Varanasi', 25.32, 83.01], ['Dwarka', 22.24, 68.97], ['Bodh Gaya', 24.7, 84.99], ['Amritsar', 31.62, 74.88], ['Lumbini', 27.47, 83.28], ['Kandy', 7.29, 80.64], ['Lhasa', 29.66, 91.12], ['Kailash', 31.07, 81.31], ['Ise', 34.46, 136.73], ['Borobudur', -7.61, 110.2],
  ['Uluru', -25.34, 131.04], ['Kubu Island', -20.89, 25.83], ['Tsodilo', -18.75, 21.73], ['Mauna Kea', 19.82, -155.47], ['Mount Shasta', 41.41, -122.19], ['Auschwitz', 50.03, 19.18], ['Gallipoli', 40.24, 26.28], ['Hiroshima', 34.4, 132.45], ['Srebrenica', 44.16, 19.3]].map(([name, lat, lon]) => ({ name, lat, lon }));
check('places: ids of their own', new Set(PLACES.map((p) => p.id)).size === PLACES.length, `${PLACES.length}`);
/** Is there a line between two rectangles, along a side of one of them? */
const apart = (a, b) => [a, b].some((q) => [0, 1].some((i) => { const x = q[i + 1][0] - q[i][0], y = q[i + 1][1] - q[i][1], along = (r) => r.map(([u, v]) => u * x + v * y), A = along(a), B = along(b); return Math.max(...A) < Math.min(...B) || Math.max(...B) < Math.min(...A); }));
for (const p of PLACES) {
  const holy = near(p, landmarkSites.filter((s) => s.sacred)), other = near(p, HOLY), site = near(p, landmarkSites), town = near(p, towns);
  check(`${p.id}: 500 km from Mecca, Medina and the other sacred sites of the map`, holy.d > 500, say(holy));
  check(`${p.id}: 200 km from other holy and memorial places`, other.d > 200, say(other));
  check(`${p.id}: 100 km from landmarks with a model`, site.d > 100, say(site));
  check(`${p.id}: 50 km from towns`, town.d > 50, say(town));
  const deck = p.things[0][0] === 'platform', P = TARGETS.platform.size;
  check(`${p.id}: kinds that are there, ships on the sea, the things of the land on a platform`, p.things.every(([k, e, n, h, up = 0], i) => TARGETS[k] && [e, n, h, up].every(Number.isFinite) && (k === 'drone' ? up >= 300 : up === 0 && (k === 'ship' ? !deck : k === 'platform' ? i === 0 && !e && !n && !h : deck))));
  // (the corners of each, turned as it stands, half a metre inside the railing)
  if (deck) check(`${p.id}: nothing reaches over the deck's edge`, p.things.slice(1).filter((t) => !t[4]).every(([k, e, n, h]) => { const b = box.get(k), a = h * Math.PI / 180; return [b.min[0], b.max[0]].every((x) => [b.min[2], b.max[2]].every((z) => Math.abs(e + x * Math.cos(a) - z * Math.sin(a)) < P[0] / 2 - 0.5 && Math.abs(n - x * Math.sin(a) - z * Math.cos(a)) < P[2] / 2 - 0.5)); }));
  const flat = p.things.filter(([k, , , , up]) => !up && k !== 'platform').map(([k, x, n, h]) => { const b = box.get(k), a = h * Math.PI / 180; return [[b.min[0], b.min[2]], [b.max[0], b.min[2]], [b.max[0], b.max[2]], [b.min[0], b.max[2]]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), -n + u * Math.sin(a) + v * Math.cos(a)]); });
  check(`${p.id}: nothing stands in another`, flat.every((a, i) => flat.every((b, j) => j <= i || apart(a, b))));
}
const airports = process.env.WORLD_AIRPORTS ? new URL(`file://${process.env.WORLD_AIRPORTS}/`) : new URL('../.cache/world-airports/', import.meta.url);
if (existsSync(new URL('manifest.json', airports))) {
  const db = createWorldAirports({ baseURL: airports, loadJSON: async (url) => JSON.parse(readFileSync(new URL(url))) });
  for (const p of PLACES) { const [f] = await db.nearby({ lat: p.lat, lon: p.lon, radiusKm: 30, limit: 1 }); check(`${p.id}: no airport within 30 km`, !f, f ? say({ d: far(p, f), o: f }) : ''); }
} else console.log('SKIP  airports within 30 km: .cache/world-airports (tools/geo/world/build.py) is not here');

// ---- picture only
const text = readFileSync(new URL('../src/targets/index.js', import.meta.url), 'utf8');
check('the models know nothing of the effects, nor the effects of them', (text.match(/\bimport\b[^.]/g) || []).length === 1 && !/weapons|places\.js'/.test(text.replace(/\/\/.*/g, '')) && !/targets\//.test(readFileSync(new URL('../src/weapons/fx/index.js', import.meta.url), 'utf8')));

const root = new URL('../', import.meta.url), code = [...readdirSync(root).filter((f) => f.endsWith('.html')), ...readdirSync(new URL('src/', root), { recursive: true }).map((f) => `src/${f.replaceAll('\\', '/')}`).filter((f) => /\.(m?js|html)$/.test(f) && !f.startsWith('src/targets/'))];
const naming = (what) => code.filter((f) => what.test(readFileSync(new URL(f, root), 'utf8'))).join();
check('no page and no module of the game names the models, the places or their files', code.length > 300 && naming(/\btargets\/(index|places)\b|targets(-hurt)?\.glb/) === '', naming(/\btargets\/(index|places)\b|targets(-hurt)?\.glb/));
check('only the World terrain brings them into a flight, through stream.js', naming(/\btargets\/stream\b/) === 'src/maps/world/game-terrain.js', naming(/\btargets\/stream\b/));
const flown = readFileSync(new URL('../src/targets/stream.js', import.meta.url), 'utf8');
check('in a flight they are a picture: whole, and nothing there knows of weapons or effects', !/\.hurt\b|_hurt|HURT_URL|weapons/.test(flown.replace(/\/\/.*/g, '')));

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);

// The targets (src/targets/): every model is there, whole and damaged and coarse, within its budget and as large as index.js says; the
// switch between them; and that the places lie far from everything that matters to people. Run: node tests/targets.test.mjs
import * as THREE from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { createTarget, TARGETS } from '../src/targets/index.js';
import { PLACES } from '../src/targets/places.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { cells } from '../src/maps/world/chart-cities-data.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { distanceM } from '../src/maps/world-airports/geo.js';

let fail = 0;
const check = (name, ok, note = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };

// ---- the file
const file = readFileSync(new URL('../src/targets/models/targets.glb', import.meta.url)), gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
check('file at most 3 MB', file.length <= 3 * 1024 * 1024, `${(file.length / 1048576).toFixed(2)} MB`);
check('one material with one texture, seen from both sides', gltf.materials.length === 1 && gltf.images.length === 1 && gltf.materials[0].doubleSided === true);
check('nothing the loader would need a decoder for', (gltf.extensionsRequired || []).join() === 'KHR_mesh_quantization', (gltf.extensionsRequired || []).join());
const NEAR = 9000, FAR = 900, scene = new THREE.Group(), box = new Map();
for (const node of gltf.nodes) {
  const p = gltf.meshes[node.mesh].primitives, at = gltf.accessors[p[0].attributes.POSITION], n = gltf.accessors[p[0].indices].count / 3, coarse = node.name.endsWith('_lod');
  check(`${node.name}: one part in its own frame, triangles`, p.length === 1 && !node.translation && !node.rotation && !node.scale && n <= (coarse ? FAR : NEAR), `${n}`);
  box.set(node.name, { min: at.min, max: at.max, size: at.max.map((v, i) => v - at.min[i]) });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.Material()); mesh.name = node.name; scene.add(mesh);
}
for (const [kind, { size, dish }] of Object.entries(TARGETS)) {
  const names = [kind, `${kind}_lod`, `${kind}_hurt`, `${kind}_hurt_lod`, ...(dish ? [`${kind}_dish`, `${kind}_dish_lod`] : [])], have = names.every((n) => box.has(n)); check(`${kind}: all its models`, have); if (!have) continue;
  const b = box.get(kind), far = box.get(`${kind}_lod`), hurt = box.get(`${kind}_hurt`), top = dish ? dish[1] + box.get(`${kind}_dish`).max[1] : b.max[1];
  const own = [b.size[0], kind === 'drone' ? b.size[1] : top, b.size[2]];
  check(`${kind}: as large as it says`, own.every((v, i) => Math.abs(v - size[i]) <= 0.1 + size[i] * 0.01), own.map((v) => v.toFixed(2)).join(' × '));
  check(`${kind}: the coarse copy fills the same place`, [0, 2].every((i) => Math.abs(far.min[i] - b.min[i]) < 0.1 + size[i] * 0.1 && Math.abs(far.max[i] - b.max[i]) < 0.1 + size[i] * 0.1));
  check(`${kind}: the damaged one stands where the whole one did`, [0, 2].every((i) => Math.abs(hurt.min[i] + hurt.max[i] - b.min[i] - b.max[i]) / 2 < 0.5 + size[i] * 0.06), hurt.size.map((v) => v.toFixed(1)).join(' × '));
}

// ---- the switch
const seen = (o) => { const out = []; o.traverseVisible((m) => { if (m.isMesh) out.push(m.name); }); return out; };
for (const kind of Object.keys(TARGETS)) {
  const t = createTarget({ scene }, kind), lods = []; t.object.traverse((o) => { if (o.isLOD) lods.push(o); });
  const meshes = () => { let n = 0; t.object.traverseVisible((o) => { if (o.isLOD) n++; }); return n; };
  const before = meshes(); t.hurt = true; const after = meshes(), on = t.hurt; t.hurt = false;
  check(`${kind}: whole at first, one model of each at a time`, before === (TARGETS[kind].dish ? 2 : 1) && after === 1 && on && !t.hurt && meshes() === before && lods.every((l) => l.levels.length === 2));
}
{ const t = createTarget({ scene }, 'radar'), d = t.object.children[0].children[1]; t.turn(1); const a = d.rotation.y; t.hurt = true; t.turn(1); check('radar: the dish turns, a fallen one does not', a < 0 && d.rotation.y === a); }
let threw = 0; for (const k of ['tower', '']) try { createTarget({ scene }, k); } catch (e) { threw += e instanceof RangeError; } check('an unknown kind is an error', threw === 2);

// ---- the places
const KM = 1000, far = (p, o) => distanceM(p, o) / KM, towns = Object.values(cells).flat().map(([, lon, lat, name]) => ({ lon: lon / 1e5, lat: lat / 1e5, name }));
const near = (p, list) => list.reduce((best, o) => { const d = far(p, o); return d < best.d ? { d, o } : best; }, { d: Infinity });
const say = ({ d, o }) => `${Math.round(d)} km ${o.id || o.name || o.ident}`;
check('places: ids of their own', new Set(PLACES.map((p) => p.id)).size === PLACES.length, `${PLACES.length}`);
for (const p of PLACES) {
  const holy = near(p, landmarkSites.filter((s) => s.sacred)), site = near(p, landmarkSites), town = near(p, towns);
  check(`${p.id}: 500 km from the holy places`, holy.d > 500, say(holy));
  check(`${p.id}: 100 km from landmarks and bridges`, site.d > 100, say(site));
  check(`${p.id}: 50 km from towns`, town.d > 50, say(town));
  check(`${p.id}: kinds that are there, ships at sea and the rest on land`, p.things.every(([k, e, n, h, up = 0]) => TARGETS[k] && [e, n, h, up].every(Number.isFinite) && (k === 'drone' ? up >= 300 : up === 0 && (k === 'ship') === !!p.sea)));
  check(`${p.id}: level ground, or the sea`, p.sea ? p.ground === undefined : p.ground > 0 && p.rise <= 15, p.sea ? 'sea' : `${p.ground} m, ${p.rise} m up and down`);
  check(`${p.id}: nothing stands in another`, p.things.every((a, i) => p.things.every((b, j) => j <= i || Math.hypot(a[1] - b[1], a[2] - b[2]) > (Math.hypot(TARGETS[a[0]].size[0], TARGETS[a[0]].size[2]) + Math.hypot(TARGETS[b[0]].size[0], TARGETS[b[0]].size[2])) / 2)));
}
const airports = process.env.WORLD_AIRPORTS ? new URL(`file://${process.env.WORLD_AIRPORTS}/`) : new URL('../.cache/world-airports/', import.meta.url);
if (existsSync(new URL('manifest.json', airports))) {
  const db = createWorldAirports({ baseURL: airports, loadJSON: async (url) => JSON.parse(readFileSync(new URL(url))) });
  for (const p of PLACES) { const [f] = await db.nearby({ lat: p.lat, lon: p.lon, radiusKm: 30, limit: 1 }); check(`${p.id}: no airport within 30 km`, !f, f ? say({ d: far(p, f), o: f }) : ''); }
} else console.log('SKIP  airports within 30 km: .cache/world-airports (tools/geo/world/build.py) is not here');

// ---- picture only
const text = readFileSync(new URL('../src/targets/index.js', import.meta.url), 'utf8');
check('the models know nothing of the effects, nor the effects of them', !/from '.*weapons/.test(text) && !/targets\//.test(readFileSync(new URL('../src/weapons/fx/index.js', import.meta.url), 'utf8')));

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);

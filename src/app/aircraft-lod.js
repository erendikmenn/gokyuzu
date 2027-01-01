// LOD-first aircraft start (docs/perf/plan.md, change #2): on a cold start the game starts with the aircraft's small
// `_lod.glb` (0.4–0.6 MB) instead of the full exterior GLB (2.7–6.6 MB) and swaps the full model in after the first
// playable frame (main.js).
//
// The stand-in must behave exactly like the full rig for everything but the look of the mesh: the flight model takes
// its gear contacts from the rig once (they must be the full model's), the camera its eye point and bounds, the rig
// code its animated nodes, lights and the afterburner/rotor effects. So the stand-in is the aircraft's own createRig()
// run on a *skeleton* of the full GLB: its JSON chunk (the first 45–110 KB of the file, fetched with a Range request)
// parsed by GLTFLoader with meshes replaced by invisible placeholders (same node tree, names, extras and transforms;
// each placeholder carries the bounding box GLTFLoader would give the real primitive, from the accessor min/max), and
// the LOD meshes grafted onto it (a LOD mesh under a node that the full model also has, e.g. the UH-60 rotor blades,
// moves with that node). Eye points, contacts and bounds therefore come out bit-identical to the full rig's.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetFetch, assetUrl } from '../core/assets.js';

// Returning players: a full model this browser has already downloaded (same versioned URL) is most likely still in its
// HTTP cache and loads as fast as the LOD, so the game starts with it directly. Remembered in localStorage (asking the
// cache itself with fetch(…, { cache: 'only-if-cached' }) logs a console error on every miss).
const SEEN_KEY = 'gokyuzu.models';
const modelKey = (url) => { try { return new URL(url, document.baseURI).pathname; } catch { return String(url); } };
function seenModels() { try { const s = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); return s && typeof s === 'object' ? s : {}; } catch { return {}; } }
/** True when this browser downloaded exactly this version of the model before. */
export function modelSeen(url) { return seenModels()[modelKey(url)] === assetUrl(url); }
/** Remember a completed download of the model (see modelSeen). */
export function noteModelLoaded(url) {
  try { const s = seenModels(); s[modelKey(url)] = assetUrl(url); localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}

/**
 * Download rate (Mbit/s) seen by this page so far (Resource Timing: bytes over the time any response body was
 * arriving), or null with too little data (everything from the cache). On a fast connection the full model costs well
 * under a second: the game then starts with it (no LOD phase, no swap after the start).
 */
export function measuredMbps() {
  if (typeof performance === 'undefined' || !performance.getEntriesByType) return null;
  let bytes = 0;
  const spans = [];
  for (const e of performance.getEntriesByType('resource')) {
    // bodies that came over the network only: a revalidated copy (304) reports its cached body in encodedBodySize but
    // moves only its headers (transferSize ≈ 300 B), in a few ms, and read as hundreds of Mbit/s (a returning player
    // whose copies had expired and whose first visit ended before the full model arrived then started with the full
    // model: F-16 +4.9 MB before the first frame, 4G 6.1 s instead of ~2 s)
    if (!(e.transferSize > 0) || !(e.transferSize > (e.encodedBodySize || 0)) || !(e.responseEnd > e.responseStart)) continue;
    bytes += e.encodedBodySize || e.transferSize;
    spans.push([e.responseStart, e.responseEnd]);
  }
  if (bytes < 300e3) return null;
  spans.sort((a, b) => a[0] - b[0]);
  let busy = 0, s = spans[0][0], t = spans[0][1];
  for (const [a, b] of spans) { if (a > t) { busy += t - s; s = a; t = b; } else if (b > t) t = b; }
  busy += t - s;
  return busy > 0 ? (bytes * 8) / (busy * 1000) : null;
}

const GLB_MAGIC = 0x46546c67, CHUNK_JSON = 0x4e4f534a;

/** The glTF JSON of a GLB, read from the start of the file (Range request; a server that ignores Range is cut short). */
export async function loadGlbJson(url, guess = 128 * 1024) {
  let buf = new Uint8Array(0), need = 20;
  const append = (v) => { const b = new Uint8Array(buf.length + v.length); b.set(buf); b.set(v, buf.length); buf = b; };
  const header = () => {
    const dv = new DataView(buf.buffer, buf.byteOffset, 20);
    if (dv.getUint32(0, true) !== GLB_MAGIC || dv.getUint32(16, true) !== CHUNK_JSON) throw new Error(`not a GLB ${url}`);
    need = 20 + dv.getUint32(12, true);
  };
  for (let attempt = 0; attempt < 3 && buf.length < need; attempt++) {
    const from = buf.length, to = Math.max(need, from + guess) - 1;
    const r = await assetFetch(url, { headers: { Range: `bytes=${from}-${to}` } });
    if (!r.ok) { if (r.body) r.body.cancel().catch(() => {}); throw new Error(`HTTP ${r.status} ${url}`); }
    if (from > 0 && r.status !== 206) { if (r.body) r.body.cancel().catch(() => {}); throw new Error(`no range support ${url}`); }
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      append(value);
      if (need === 20 && buf.length >= 20) header();
      if (buf.length >= need) { reader.cancel().catch(() => {}); break; }
    }
  }
  if (buf.length < need) throw new Error(`short GLB header ${url}`);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, need)));
}

// Placeholder geometry: empty vertex attributes with the real primitive's names and sizes (a material the rig puts on a
// placeholder then compiles the same shader variant as on the real mesh, and draws nothing), and GLTFLoader's
// computeBounds (boundingBox/Sphere from the POSITION accessor min/max).
const NORM = { 5120: 1 / 127, 5121: 1 / 255, 5122: 1 / 32767, 5123: 1 / 65535 };
const ATTR = { POSITION: 'position', NORMAL: 'normal', TANGENT: 'tangent', TEXCOORD_0: 'uv', TEXCOORD_1: 'uv1', TEXCOORD_2: 'uv2', TEXCOORD_3: 'uv3', COLOR_0: 'color' };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function placeholderGeometry(json, prim) {
  const geo = new THREE.BufferGeometry();
  for (const [k, i] of Object.entries(prim.attributes || {})) {
    const name = ATTR[k], acc = json.accessors[i];
    if (name && acc) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(0), SIZE[acc.type] || 3));
  }
  const a = prim.attributes && prim.attributes.POSITION !== undefined ? json.accessors[prim.attributes.POSITION] : null;
  if (!a || !a.min || !a.max) return geo;
  const box = new THREE.Box3(new THREE.Vector3().fromArray(a.min), new THREE.Vector3().fromArray(a.max));
  if (a.normalized && NORM[a.componentType]) { box.min.multiplyScalar(NORM[a.componentType]); box.max.multiplyScalar(NORM[a.componentType]); }
  if (prim.targets) {
    const d = new THREE.Vector3(), v = new THREE.Vector3();
    for (const t of prim.targets) {
      const ta = t.POSITION !== undefined ? json.accessors[t.POSITION] : null;
      if (!ta || !ta.min || !ta.max) continue;
      v.set(Math.max(Math.abs(ta.min[0]), Math.abs(ta.max[0])), Math.max(Math.abs(ta.min[1]), Math.abs(ta.max[1])), Math.max(Math.abs(ta.min[2]), Math.abs(ta.max[2])));
      if (ta.normalized && NORM[ta.componentType]) v.multiplyScalar(NORM[ta.componentType]);
      d.max(v);
    }
    box.expandByVector(d);
  }
  geo.boundingBox = box;
  const sphere = new THREE.Sphere();
  box.getCenter(sphere.center);
  sphere.radius = box.min.distanceTo(box.max) / 2;
  geo.boundingSphere = sphere;
  return geo;
}

/** GLTFLoader plugin: every mesh becomes an invisible placeholder (no buffers, materials or textures are loaded). */
class SkeletonMeshes {
  constructor(parser) { this.parser = parser; this.name = 'gokyuzu_skeleton'; this.materials = new Map(); }
  material(index) {
    let m = this.materials.get(index);
    if (!m) {
      const def = index !== undefined ? this.parser.json.materials[index] : null;
      m = new THREE.MeshBasicMaterial({ visible: false });
      m.name = (def && def.name) || '';
      this.materials.set(index, m);
    }
    return m;
  }
  loadMesh(meshIndex) {
    const parser = this.parser, json = parser.json, def = json.meshes[meshIndex];
    const meshes = def.primitives.map((p, i) => {
      const mesh = new THREE.Mesh(placeholderGeometry(json, p), this.material(p.material));
      mesh.name = parser.createUniqueName(def.name || `mesh_${meshIndex}`);
      if (def.extras && typeof def.extras === 'object') Object.assign(mesh.userData, def.extras);
      mesh.userData.placeholder = true;
      parser.associations.set(mesh, { meshes: meshIndex, primitives: i });
      return mesh;
    });
    if (meshes.length === 1) return Promise.resolve(meshes[0]);
    const group = new THREE.Group();
    parser.associations.set(group, { meshes: meshIndex });
    for (const m of meshes) group.add(m);
    return Promise.resolve(group);
  }
}

/**
 * The node tree of a GLB from its JSON (GLTFLoader, so names, extras and transforms are exactly what a full load gives),
 * meshes as invisible placeholders with the real bounding boxes. Rejects for files it cannot represent (skins).
 */
export function parseSkeleton(json, dracoLoader) {
  if ((json.skins && json.skins.length) || (json.nodes || []).some((n) => n.skin !== undefined)) return Promise.reject(new Error('skinned GLB'));
  const j = { ...json, animations: undefined };   // animation clips would read buffers (none of the aircraft has any)
  const loader = new GLTFLoader();
  if (dracoLoader) loader.setDRACOLoader(dracoLoader);   // required by files that list KHR_draco_mesh_compression; nothing is decoded
  loader.register((parser) => new SkeletonMeshes(parser));
  return new Promise((resolve, reject) => loader.parse(j, '', (g) => resolve(g.scene), reject));
}

// Parked airliners are flattened by material. Reconnect the player's copy to
// the original pivots, using the primitive bounds already in the GLB header.
// Both wheels on each axle share the same spin about X, so they take one
// draw per material. No extra assets or per-frame geometry updates.
function airlinerGear(skeleton, named, lodScene) {
  const airbus = lodScene.getObjectByName('a320neo_lod');
  if (!airbus && !lodScene.getObjectByName('b737_lod')) return null;
  const joints = new Map();
  for (const leg of ['nose', 'main_L', 'main_R']) {
    const base = 'gear_' + leg;
    const wheels = leg === 'nose' ? ['L', 'R'] : airbus ? ['in', 'out'] : ['1', '2'];
    const axle = named.get('wheel_' + leg + '_' + wheels[0]);
    if (!axle || !named.has(base) || !named.has(base + '_piston')) return null;
    for (const side of wheels) {
      const wheel = named.get('wheel_' + leg + '_' + side);
      if (!wheel) return null;
      joints.set(wheel, axle);
    }
    for (const suffix of ['', '_piston', '_stay_up', '_stay_lo', '_brace', '_brace_up', '_brace_lo']) {
      const node = named.get(base + suffix);
      if (node) joints.set(node, node);
    }
  }
  const parts = new Map();
  skeleton.traverse((m) => {
    if (!m.userData.placeholder || !m.geometry?.boundingBox) return;
    let node = m;
    while (node && !joints.has(node)) node = node.parent;
    if (!node) return;
    const box = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
    const size = box.getSize(new THREE.Vector3());
    const name = m.material.name;
    if (!parts.has(name)) parts.set(name, []);
    parts.get(name).push({ box, target: joints.get(node), volume: size.x * size.y * size.z });
  });
  // Smaller nested parts take precedence over their enclosing strut.
  for (const list of parts.values()) list.sort((a, b) => a.volume - b.volume);
  return parts;
}

// The F-16, F-22 and F-4 LODs have their legs down and their bay doors as they stand on the ground (the F-22's are open,
// the F-4's partly, the F-16's shut) as part of one mesh: for a start in the air the surfaces inside the boxes of
// the full model's legs and wheels become parts of their own, shown while the gear is down (a start on final approach) and
// left out otherwise, until the full model comes. The doors hang on the skeleton's.
const STOWED = {};
export const LEG_PAINT = /^(gear_(strut|piston)|tire|wheel_hub|f22_(gear|tire|hub|chrome))$/;      // (rods and struts that reach past the boxes of the legs)
function gearBoxes(skeleton) {
  const boxes = [];
  skeleton.traverse((m) => {
    if (!m.userData.placeholder || !m.geometry?.boundingBox) return;
    let node = m;
    while (node && !/^(gear|wheel|leg|brace|link)_/.test(node.name)) node = node.parent;
    if (!node) return;
    const box = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld), size = box.getSize(new THREE.Vector3());
    boxes.push({ box, target: node.name.startsWith('gear_door_') ? node : STOWED, volume: size.x * size.y * size.z });
  });
  return boxes;
}
/** Is the gear of this LOD a part of its one mesh? (Not: F-35, KAAN, NF-5, UH-60, with gear nodes of their own, which the rig folds; the airliners of airlinerGear.) */
function gearInOneMesh(lodScene) {
  let moves = !!(lodScene.getObjectByName('a320neo_lod') || lodScene.getObjectByName('b737_lod'));
  lodScene.traverse((o) => { if (/^gear_/.test(o.name)) moves = true; });
  return !moves;
}
function stowedGear(skeleton, lodScene) {
  if (!gearInOneMesh(lodScene)) return null;
  // (a door's box can hold a piece of the leg next to it, not the other way round: the small ones first)
  const boxes = gearBoxes(skeleton).sort((a, b) => a.volume - b.volume);
  return boxes.length ? boxes : null;
}

// New compact attributes belong only to the temporary rig. Keeping the
// original attributes would also keep the full bounds on every split part.
function indexedPart(source, faces) {
  const vertices = new Map();
  for (let i = 0; i < faces.length; i++) {
    const v = faces[i];
    if (!vertices.has(v)) vertices.set(v, vertices.size);
    faces[i] = vertices.get(v);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(source.attributes)) {
    const n = attr.itemSize, stride = attr.isInterleavedBufferAttribute ? attr.data.stride : n;
    const dest = new attr.array.constructor(vertices.size * n);
    for (const [v, to] of vertices) {
      const from = v * stride + (attr.offset || 0);
      for (let i = 0; i < n; i++) dest[to * n + i] = attr.array[from + i];
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(dest, n, attr.normalized));
  }
  geometry.setIndex(faces);
  return geometry;
}

function splitGear(mesh, candidates, root) {
  const g = mesh.geometry, pos = g.attributes.position, index = g.index?.array;
  // Keep each connected surface rigid. Per-face tests can tear the same
  // strut across two joints where a piston and its housing overlap.
  const parent = new Int32Array(pos.count);
  const strut = mesh.material.name === 'gear' || mesh.material.name === 'gear_paint';
  const corners = strut ? new Map() : null;
  const knees = strut ? candidates.filter(p => p.target.name.endsWith('_stay_lo')).map(p => p.target.getWorldPosition(new THREE.Vector3())) : [];
  const point = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    parent[i] = i;
    if (!strut) continue;
    // The two folding links of the main stay share their rest-position
    // seam. Leave its separately indexed rims free to rotate.
    if (knees.length) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (knees.some(p => point.distanceToSquared(p) < .01)) continue;
    }
    const key = pos.getX(i) + ',' + pos.getY(i) + ',' + pos.getZ(i);
    if (!corners.has(key)) corners.set(key, i);    // normals and UV seams duplicate shared corners
    parent[i] = corners.get(key);
  }
  function find(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  const count = index ? index.length : pos.count;
  const vertex = (i) => index ? index[i] : i;
  for (let i = 0; i < count; i += 3) {
    const a = find(vertex(i));
    parent[find(vertex(i + 1))] = a;
    parent[find(vertex(i + 2))] = a;
  }
  const islands = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = find(i);
    if (!islands.has(key)) islands.set(key, new THREE.Box3());
    islands.get(key).expandByPoint(point.fromBufferAttribute(pos, i));
  }
  const groups = new Map(), faces = new Map();
  for (const [key, bounds] of islands) {
    bounds.applyMatrix4(mesh.matrixWorld);
    // Shared paint (e.g. engine metal) outside the gear stays on the body.
    let best = .06, target = root;
    for (const part of candidates) {
      const d = Math.max(part.box.distanceToPoint(bounds.min), part.box.distanceToPoint(bounds.max));
      if (d < best) { target = part.target; best = d; }
      if (d === 0) break;
    }
    if (!groups.has(target)) groups.set(target, []);
    faces.set(key, groups.get(target));
  }
  for (let i = 0; i < count; i++) faces.get(find(vertex(i))).push(vertex(i));
  return groups;
}

const STANDING = { gear: 1, gearCompression: [0.35, 0.35, 0.35, 0.35, 0.35], wheelSpeed: 0, airspeed: 0, canopy: 0, engines: [{ n1: 0 }, { n1: 0 }], lights: {}, rotor: { rpm: 0, collective: 0, cyclicX: 0, cyclicY: 0, pedal: 0 } };
/** Stand a rig on its gear (1) or put the gear and its doors away (0), without the way between. */
export function standRig(rig, root, gear = 1) {
  for (let i = 0; i < 4; i++) rig.update(1, { ...STANDING, gear });
  root.updateMatrixWorld(true);
}

/**
 * graftLod for a start in the air, before the skeleton has its rig. The full files have their bay doors shut, the LOD has
 * some of them open: only the type's own rig knows how those stand, so a second skeleton (`posed`) is put on its gear and lends its pose
 * for the graft. The skeleton itself is at rest again afterwards (its rig takes the rest pose from it).
 */
function graftLodInAir(skeleton, posed, createRig, lodScene) {
  standRig(createRig(posed), posed);
  const from = new Map(), rest = [];
  posed.traverse((o) => { if (o.name && !from.has(o.name)) from.set(o.name, o); });
  skeleton.traverse((o) => {
    const p = o.name && from.get(o.name);
    if (!p) return;
    from.delete(o.name);
    rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
    o.position.copy(p.position); o.quaternion.copy(p.quaternion); o.scale.copy(p.scale);
  });
  const parts = graftLod(skeleton, lodScene, { airborne: true });
  for (const [o, position, quaternion, scale] of rest) { o.position.copy(position); o.quaternion.copy(quaternion); o.scale.copy(scale); }
  skeleton.updateMatrixWorld(true);
  return parts;
}

/**
 * Hang the LOD model's meshes onto the skeleton: a mesh below a node that the skeleton also has (same name) is attached
 * to that node, so the rig animates it (UH-60 rotor blades, discs). Airliner wheels and legs are split by joint. The LOD
 * and the full GLB share the frame (origin = CG, nose −Z) and the rest poses of common nodes.
 * The LOD file is shared with the airports' parked aircraft (same cached load): the stand-in gets its own copies of the
 * materials (rigs change lens / light materials by name). Textures and unchanged geometries stay shared.
 * airborne: the flight starts in the air: the legs of a LOD without moving gear are parts of their own (stowedGear).
 * Their bay doors hang on the skeleton's own, to be shut: it has to stand on its gear as they do on the ground (graftLodInAir).
 * Returns the copied materials, the temporary gear geometries to dispose after the swap, and those legs.
 */
export function graftLod(skeleton, lodScene, { airborne = false } = {}) {
  skeleton.updateMatrixWorld(true);
  lodScene.updateMatrixWorld(true);
  const named = new Map();
  skeleton.traverse((o) => { if (o.name && !named.has(o.name)) named.set(o.name, o); });
  const meshes = [];
  lodScene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
  const copies = new Map();
  const own = (mat) => { if (!mat) return mat; let c = copies.get(mat); if (!c) { c = mat.clone(); copies.set(mat, c); } return c; };
  const gear = airlinerGear(skeleton, named, lodScene), geometries = [];
  const stowed = airborne && !gear ? stowedGear(skeleton, lodScene) : null;
  const legs = [];
  function attach(m, geometry, anchor, target) {
    const copy = new THREE.Mesh(geometry, Array.isArray(m.material) ? m.material.map(own) : own(m.material));
    rel.multiplyMatrices(inv.copy(anchor.matrixWorld).invert(), m.matrixWorld);
    rel.decompose(copy.position, copy.quaternion, copy.scale);
    copy.renderOrder = m.renderOrder;
    copy.frustumCulled = m.frustumCulled;
    copy.userData.lod = true;
    copy.userData.lodOf = [m.name, m.parent?.name];   // (its node, or the group of a node with several materials; not as its name, which the skeleton has too: ../weapons/hang.js)
    target.add(copy);
    return copy;
  }
  for (const m of meshes) {
    const candidates = gear?.get(m.material?.name);
    if (candidates) {
      for (const [joint, faces] of splitGear(m, candidates, skeleton)) {
        const geometry = indexedPart(m.geometry, faces);
        geometries.push(geometry);
        attach(m, geometry, joint, joint);
      }
      continue;
    }
    let geometry = m.geometry;
    const groups = stowed && splitGear(m, stowed, skeleton);
    let anchor = m, target = null;
    for (; anchor && anchor !== lodScene; anchor = anchor.parent) if (anchor.name && named.has(anchor.name)) { target = named.get(anchor.name); break; }
    if (!target) { anchor = lodScene; target = skeleton; }
    if (groups) {
      for (const [part, faces] of groups) {
        if (part === skeleton && !LEG_PAINT.test(m.material?.name)) continue;
        const piece = indexedPart(m.geometry, faces);
        geometries.push(piece);
        if (part === STOWED || part === skeleton) legs.push(attach(m, piece, anchor, target)); else attach(m, piece, part, part);
      }
      if (!groups.has(skeleton) || LEG_PAINT.test(m.material?.name)) continue;
      if (groups.size > 1) geometries.push(geometry = indexedPart(m.geometry, groups.get(skeleton)));
    }
    attach(m, geometry, anchor, target);
  }
  return { materials: new Set(copies.values()), geometries, legs };
}

/** The stand-in: the LOD on a skeleton with the type's own rig. `skeleton()`: a promise of a new one. */
export async function rigStandIn(skeleton, createRig, lodScene, airborne = false) {
  const root = await skeleton();
  const lodParts = airborne && gearInOneMesh(lodScene) ? graftLodInAir(root, await skeleton(), createRig, lodScene) : graftLod(root, lodScene, { airborne });
  const rig = createRig(root), { legs } = lodParts;
  if (legs.length) {
    // (these legs are stiff: in the air and on touching down the rig would move its struts, and the F-4's leg doors with them, off the wheels.
    // What the wheels really carry stays in `loads`: the F-4's brake chute waits for the nose wheel)
    const update = rig.update, state = {};
    rig.update = (dt, v, ...rest) => {
      for (const m of legs) m.visible = v.gear > 0.02;
      Object.assign(state, v, { loads: v.gearCompression, gearCompression: STANDING.gearCompression });
      return update.call(rig, dt, state, ...rest);
    };
  }
  return { rig, lodParts };
}

/** Deep copy of a VisualState (the flight models reuse one object), for replaying it into the full rig. */
export function copyVisual(v) {
  if (typeof structuredClone === 'function') { try { return structuredClone(v); } catch { /* fall through */ } }
  return JSON.parse(JSON.stringify(v));
}

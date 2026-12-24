// An aircraft's moving parts of one material in one draw. merge-static.js bakes what stands still into one mesh; flaps, rudder, doors, legs and
// links stay meshes of their own (18 of the F-16's `skin`), each a draw call with three's bookkeeping, 15-30 us on a slow laptop, and as much
// again in the browser's graphics process. Here they are the instances of a THREE.BatchedMesh (WEBGL_multi_draw) in the frame of the aircraft:
// each has its place in a small texture that is written when it has moved, and is left out when it is hidden or out of the view. The material is
// the parts' own object, so liveries, night and damage reach it as before; the parts stay in the graph for the rig, picking and the shadow pass.
// A material is batched only when all that is drawn with it can be: three looks a material's program up again (0.1 ms) whenever the next
// object is batched and the last was not.
// Parts without any texture (tyres, struts, frames, the crew: up to 25 materials, most with one part) share a material made here, "paint": colour,
// roughness and metalness come with the vertices instead of as numbers of the material, so they are one draw per face side and no change of
// material. A lamp that lights up, or a colour the rig changes, takes its part out of the batch while it differs.
// Behind the loading screen three links a program for every mesh, drawn or not: compileSeen() (shadow-programs.js) leaves out the parts that only
// the batch draws. ?acbatch=0: a draw per part, as before. ?acbatch=all: the parts' own programs are linked too.
import * as THREE from 'three';
import { proxiesSupported, shadowOnly } from './shadow-proxy.js';
import { detectDevice } from './gpu-device.js';
import { switchedOff } from './switches.js';

const FEW = 3;        // parts that are worth a batch
const EPS = 2e-6;     // (what the inversion of the aircraft's place leaves behind: not a movement)
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const plainHook = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender, plainPatch = THREE.Material.prototype.onBeforeCompile, plainLook = THREE.Material.prototype.onBeforeRender;

export function rigBatchSupported(renderer, search = typeof location === 'undefined' ? '' : location.search) {
  return new URLSearchParams(search).get('acbatch') !== '0' && !switchedOff('parts', detectDevice(), { search }) && !!renderer && !renderer.isWebGPURenderer
    && !!renderer.extensions && renderer.extensions.has('WEBGL_multi_draw') && proxiesSupported(renderer);
}

/** Can the material be drawn by a batch as by a mesh? (patched ones may read modelMatrix: only with a word of whoever patched them, userData.batchable = true; see-through ones are sorted one by one) */
const plainMaterial = (m) => !Array.isArray(m) && !m.transparent && !(m.transmission > 0) && m.blending === THREE.NormalBlending && (m.onBeforeCompile === plainPatch || m.userData.batchable === true)
  && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshBasicMaterial) && !m.isShaderMaterial;
const plainMesh = (o) => !Array.isArray(o.material) && o.frustumCulled && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && o.onBeforeRender === plainHook && o.onAfterRender === plainAfter
  && o.geometry.drawRange.count === Infinity && !Object.keys(o.geometry.morphAttributes).length && !o.geometry.isInstancedBufferGeometry && !rewritten(o.geometry.attributes.position);
/** Does the rig write these vertices anew as it flies? (airshow-rig.js petals) */
const rewritten = (p) => (p?.isInterleavedBufferAttribute ? p.data : p)?.usage === THREE.DynamicDrawUsage;
const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap', 'envMap', 'displacementMap'];
const lit = (m) => m.emissiveIntensity > 0 && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0);
/** Is a material nothing but colour, roughness and metalness? (A patch goes into the common paint too, but only parts with the very same function come together.) */
const isPaint = (m) => plainMaterial(m) && m.onBeforeRender === plainLook && m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !(m.alphaTest > 0) && !m.alphaToCoverage && !m.flatShading && !m.wireframe && !m.polygonOffset
  && m.depthTest && m.depthWrite && m.colorWrite && !m.stencilWrite && !m.clippingPlanes?.length && SLOTS.every((k) => !m[k]);
/** (not envMapIntensity: three takes the scene's for a material without an envMap of its own) */
const lookOf = (m) => [m.color.r, m.color.g, m.color.b, m.roughness, m.metalness, m.side, +m.vertexColors, +m.transparent, +m.fog, +m.toneMapped];
const sameLook = (m, was) => { const now = lookOf(m); for (let i = 0; i < was.length; i++) if (now[i] !== was[i]) return false; return true; };
function paintMaterial(like) {
  const m = new THREE.MeshStandardMaterial({ name: 'rig_paint', vertexColors: true, roughness: 1, metalness: 1, side: like.side, fog: like.fog, toneMapped: like.toneMapped });
  const patch = like.onBeforeCompile === plainPatch ? null : like.onBeforeCompile, key = patch ? 'rig-paint|' + like.customProgramCacheKey() : 'rig-paint';
  m.onBeforeCompile = (sh, r) => {
    patch?.call(like, sh, r);
    sh.vertexShader = 'attribute vec2 aPbr;\nvarying vec2 vPbr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPbr = aPbr;');
    sh.fragmentShader = 'varying vec2 vPbr;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;');
  };
  m.customProgramCacheKey = () => key;
  return m;
}
/** A part's shape with the numbers of its material on every vertex. */
function painted(g, m) {
  const out = new THREE.BufferGeometry(), n = g.attributes.position.count, C = m.vertexColors ? g.attributes.color : null, col = new Float32Array(n * 3), pbr = new Float32Array(n * 2);
  const { r, g: gr, b } = m.color;
  for (let i = 0; i < n; i++) {
    col[i * 3] = C ? C.getX(i) * r : r; col[i * 3 + 1] = C ? C.getY(i) * gr : gr; col[i * 3 + 2] = C ? C.getZ(i) * b : b;
    pbr[i * 2] = m.roughness; pbr[i * 2 + 1] = m.metalness;
  }
  out.setAttribute('position', floats(g.attributes.position)); out.setAttribute('normal', floats(g.attributes.normal));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));
  if (g.index) out.setIndex(g.index); else { const I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; out.setIndex(new THREE.BufferAttribute(I, 1)); }
  return out;
}
/** The attribute itself if it is plain floats, else a copy of them. */
function floats(a) {
  if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) return a;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return new THREE.BufferAttribute(out, 3);
}
/** What a batch must have in common: attributes, their types, an index, and how the parts are drawn. */
const kindOf = (o) => [o.receiveShadow, o.renderOrder, o.layers.mask, ...Object.entries(o.geometry.attributes).map(([n, a]) => `${n}:${a.itemSize}${a.normalized ? 'n' : ''}${a.array.constructor.name}`).sort()].join();

/** A mirrored part's geometry with the mirror baked in and its triangles wound the other way (its instance matrix takes the mirror back out). */
function unmirrored(g) {
  const out = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) {
    const b = a.clone();
    if (n === 'position' || n === 'normal' || n === 'tangent') for (let i = 0; i < b.count; i++) { b.setX(i, -b.getX(i)); if (n === 'tangent') b.setW(i, -b.getW(i)); }
    out.setAttribute(n, b);
  }
  const ix = g.index.clone(), I = ix.array;
  for (let i = 0; i + 2 < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  return out.setIndex(ix);
}

/** Goes up when a rig writes the part's vertices anew. */
const versionOf = (o) => { const p = o.geometry.attributes.position; return p.isInterleavedBufferAttribute ? p.data.version : p.version; };
/** Is this mesh shown all the way up to root? null: it is not under root any more. */
function shownUnder(root, o) {
  if (!o.visible) return false;
  for (let p = o.parent; p !== root; p = p.parent) { if (!p) return null; if (!p.visible) return false; }
  return true;
}

/**
 * Batch the opaque parts under `root` that share a material. Call it once the rig is built, before the host wraps the parts' frustum tests
 * (src/app/main.js setupShadows). Returns the batches (children of root).
 */
export function batchRigParts(root, renderer, search) {
  if (!rigBatchSupported(renderer, search)) return [];
  const linkAll = new URLSearchParams(search ?? (typeof location === 'undefined' ? '' : location.search)).get('acbatch') === 'all';
  const shadowPass = shadowOnly(new THREE.Object3D(), renderer, THREE.FrontSide).intersectsFrustum;   // (true while the shadow map is drawn)
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const byMat = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.layers.mask === 0 || o.userData.placeholder || o.userData.shadowProxy || !o.geometry?.attributes.position) return;
    for (const m of [].concat(o.material)) { if (!byMat.has(m)) byMat.set(m, []); byMat.get(m).push(o); }
  });
  const batches = [], paints = new Map(), patches = [];
  for (const [mat, all] of byMat) {
    if (!mat || !isPaint(mat) || lit(mat)) continue;
    if (!patches.includes(mat.onBeforeCompile)) patches.push(mat.onBeforeCompile);
    for (const o of all) if (plainMesh(o) && o.geometry.attributes.normal) { const k = [patches.indexOf(mat.onBeforeCompile), mat.side, mat.fog, mat.toneMapped, o.receiveShadow, o.renderOrder, o.layers.mask].join(); if (!paints.has(k)) paints.set(k, []); paints.get(k).push(o); }
  }
  for (const parts of paints.values()) {
    if (parts.length < FEW || (parts[0].material.onBeforeCompile !== plainPatch && parts.every((o) => o.material === parts[0].material))) continue;   // (one patched material alone: its own batch, below)
    parts.sort((a, b) => a.material.id - b.material.id);   // (surfaces at one depth: the later one shows, as in three's own order)
    makeBatch(parts, null);
    for (const o of parts) { const all = byMat.get(o.material); all.splice(all.indexOf(o), 1); }
  }
  for (const [mat, all] of byMat) {
    if (all.length < FEW || !plainMaterial(mat) || !all.every(plainMesh)) continue;
    const kinds = new Map();
    for (const o of all) { const k = kindOf(o); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(o); }
    if (all.length - kinds.size < FEW - 1) continue;
    if (all.some((o) => !o.geometry.index)) continue;
    for (const parts of kinds.values()) makeBatch(parts, mat);
  }
  return batches;

  /** (mat: the one they share; null: paint) */
  function makeBatch(parts, mat) {
    const flipped = parts.map((o) => _m.multiplyMatrices(_inv, o.matrixWorld).determinant() < 0), mats = parts.map((o) => o.material);
    const looks = mat ? null : new Map(mats.map((m) => [m, lookOf(m)])), as = new Map();   // (as: material → drawn as it was baked, this frame)
    const geos = new Map();   // (wheels, doors: several parts with one geometry)
    let nV = 0, nI = 0;
    const own = parts.map((o, k) => {
      const key = `${o.geometry.id}${flipped[k] ? 'm' : ''}${mat ? '' : `,${o.material.id}`}`;
      if (!geos.has(key)) { let g = mat ? o.geometry : painted(o.geometry, o.material); if (flipped[k]) g = unmirrored(g); geos.set(key, { g, id: -1 }); nV += g.attributes.position.count; nI += g.index.count; }
      return geos.get(key);
    });
    const batch = new THREE.BatchedMesh(parts.length, nV, nI, mat || paintMaterial(mats[0]));
    batch.name = `parts_${batch.material.name || 'rig'}`;
    batch.sortObjects = false; batch.perObjectFrustumCulled = false;   // (each part's own test, below)
    batch.matrixAutoUpdate = false;
    batch.receiveShadow = parts[0].receiveShadow; batch.renderOrder = parts[0].renderOrder; batch.layers.mask = parts[0].layers.mask;
    batch.raycast = () => {};              // (picking sees the parts)
    batch.userData.ownGeometry = true;     // (the host frees it with the rig)
    Object.defineProperty(batch, 'castShadow', { get: () => false, set() {} });   // (the parts cast)
    for (const e of geos.values()) e.id = batch.addGeometry(e.g);
    const place = (k) => { _m.multiplyMatrices(_inv, parts[k].matrixWorld); return flipped[k] ? _m.multiply(MIRROR) : _m; };
    const at = parts.map((o, k) => { const i = batch.addInstance(own[k].id); batch.setMatrixAt(i, place(k)); return i; });
    batch.off = false;
    const test = parts.map((o) => o.intersectsFrustum), geo = parts.map((o) => o.geometry), made = parts.map(versionOf), shown = parts.map(() => false);
    // The parts that will not leave the batch: not those without a picture that have a colour to glow with (a lamp that is lit draws itself).
    const lamp = mats.map((m) => !mat && m.emissive.getHex() !== 0);
    // Nor one whose colour is another now: it is drawn by itself.
    batch.settled = () => (linkAll || batch.off || !batch._matricesTexture ? [] : parts.filter((o, k) => !lamp[k] && o.material === mats[k] && (mat || sameLook(o.material, looks.get(o.material))) && o.geometry === geo[k] && versionOf(o) === made[k]));
    let seen = -1;
    // once per render: which parts are shown, and where they are (null: drawn by itself, it has another shape, material or place in the scene now, or
    // takes no shadows where the others do; deck-mask.js moves the draw order of all by thousands and a fraction for the time of a render)
    const look = () => {
      const n = renderer.info.render.frame;
      if (seen === n) return;
      seen = n;
      if (batch.off || !batch._matricesTexture) { shown.fill(null); return; }   // (test hook, or disposed: the parts draw themselves)
      _inv.copy(root.matrixWorld).invert();
      const T = batch._matricesTexture.image.data;
      if (looks) for (const [m, was] of looks) as.set(m, !lit(m) && sameLook(m, was));
      for (let k = 0; k < parts.length; k++) {
        const o = parts[k];
        shown[k] = o.geometry !== geo[k] || versionOf(o) !== made[k] || o.material !== mats[k] || (looks && !as.get(mats[k])) || o.receiveShadow !== batch.receiveShadow || Math.abs(o.renderOrder - batch.renderOrder) > 0.5
          || (o.layers.mask !== batch.layers.mask && o.layers.mask !== 0) ? null : o.layers.mask === 0 ? false : (mats[k].visible && shownUnder(root, o));
        if (!shown[k]) continue;
        const e = place(k).elements, j = at[k] * 16;
        for (let i = 0; i < 16; i++) if (Math.abs(T[j + i] - e[i]) > EPS * (1 + Math.abs(e[i]))) { batch.setMatrixAt(at[k], _m); break; }
      }
    };
    batch.intersectsFrustum = (frustum) => {
      if (shadowPass()) return false;
      look();
      let any = false;
      for (let k = 0; k < parts.length; k++) { const on = shown[k] === true && test[k].call(parts[k], frustum); batch.setVisibleAt(at[k], on); any ||= on; }
      return any;
    };
    parts.forEach((o, k) => { o.intersectsFrustum = function (frustum) { if (!shadowPass()) { look(); if (shown[k] !== null) return false; } return test[k].call(this, frustum); }; });
    root.add(batch);
    batch.updateMatrixWorld(true);
    batches.push(batch);
  }
}

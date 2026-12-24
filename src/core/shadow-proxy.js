// Shadow-only proxies (WebGL path): the shadow pass draws every casting mesh once per cascade with the same depth
// material, whatever its own material is (texture, colour, roughness play no part in an opaque caster's depth). A group
// of opaque casters (an airport's buildings merged per material: 12–19 meshes) can therefore cast through ONE mesh that
// holds all their triangles: the same shadow map, one draw call per cascade instead of one per material. The proxy is
// never drawn by the view: its frustum test passes only inside the shadow pass (three.js tests `intersectsFrustum` per
// object in both passes; the view pass of a frustum-culled object skips it when the test fails).
// Node path (WebGPURenderer): its shadow pass is not WebGLShadowMap.render, so no proxy is made there (callers keep
// their meshes casting).
import * as THREE from 'three';
import { drain } from './slices.js';

const PASS = new WeakMap();   // renderer → { in: boolean, n: passes so far, camera: the view's, renderer }
let HOST = null;              // the game's renderer (setShadowRenderer), for proxies made where no renderer is at hand

/** The game's WebGLRenderer (src/app/main.js; not on the node path): rigs build their proxies against it. */
export function setShadowRenderer(renderer) { HOST = renderer && !renderer.isWebGPURenderer ? renderer : null; if (HOST) keepDepthKinds(HOST); }
/** Is the game drawing with WebGLRenderer (GLSL material patches apply)? false on the node path and in model previews. */
export function webglHost() { return !!HOST; }

function passFlag(renderer) {
  let f = PASS.get(renderer);
  if (f) return f;
  f = { in: false, n: 0, camera: null, renderer };
  const sm = renderer.shadowMap, render = sm.render;
  sm.render = function (...a) { f.in = true; f.n++; f.camera = a[2]; try { return render.apply(this, a); } finally { f.in = false; } };
  PASS.set(renderer, f);
  return f;
}

/** The shadow pass of this renderer (null: the host): { in, n, camera, renderer }, see PASS. */
export const casterPass = (renderer) => passFlag(renderer || HOST);
const grouped = new WeakSet();
/** Does a rigid group's proxy cast for this mesh? */
export const isGrouped = (o) => grouped.has(o);

// three draws every opaque caster with one depth material. Its program differs for plain, instanced and batched meshes, so each time the kind changes
// from one caster to the next three looks the program up again: it lists some 100 parameters and joins them to a key, dozens of times a frame. Here
// instanced and batched casters have a depth material of their own, seen in the shadow pass alone (elsewhere customDepthMaterial stays undefined).
const kinds = new Map();
/** Is its shadow only a matter of its triangles? (cut-outs and the like: three makes a depth material per material for them) */
const solid = (m) => !!m && !Array.isArray(m) && !(m.alphaTest > 0) && m.alphaToCoverage !== true && !m.alphaMap && !(m.displacementMap && m.displacementScale !== 0) && !(m.clippingPlanes && m.clippingPlanes.length);
export const depthKinds = { on: true };   // (A/B)
function keepDepthKinds(renderer) {
  const flag = passFlag(renderer);
  const give = (Class, kind) => Object.defineProperty(Class.prototype, 'customDepthMaterial', {
    configurable: true,
    get() {
      if (!flag.in || !depthKinds.on || !solid(this.material)) return undefined;
      const k = kind(this);
      let m = kinds.get(k);
      if (!m) kinds.set(k, m = new THREE.MeshDepthMaterial());
      return m;
    },
    set(v) { if (v !== undefined) Object.defineProperty(this, 'customDepthMaterial', { value: v, writable: true, configurable: true, enumerable: true }); },
  });
  give(THREE.InstancedMesh, (o) => (o.instanceColor ? 1 : 0) + (o.morphTexture ? 2 : 0));
  give(THREE.BatchedMesh, (o) => (o._colorsTexture ? 5 : 4));
}

/** Can this mesh's shadow come from a proxy? (opaque, no alpha cut-out / displacement / custom depth material;
 *  instanced: true lets an InstancedMesh through, for a proxy with the same instances) */
export function proxyCaster(mesh, { instanced = false } = {}) {
  const m = mesh.material;
  if (!mesh.isMesh || (mesh.isInstancedMesh && !instanced) || mesh.isBatchedMesh || mesh.isSkinnedMesh || Array.isArray(m) || !m) return false;
  if (mesh.customDepthMaterial || Object.keys(mesh.geometry.morphAttributes || {}).length) return false;
  if (m.alphaTest > 0 || m.alphaToCoverage || m.transparent || m.transmission > 0 || m.blending === THREE.AdditiveBlending) return false;
  if (m.displacementMap && m.displacementScale !== 0) return false;
  if (m.clippingPlanes && m.clippingPlanes.length) return false;
  return m.visible !== false && !m.wireframe;
}

/** The shadow-pass face side a material gives three's depth material (shadowSide, else the side flipped; Double stays).
 *  (PCF / basic shadow maps, the game's; VSM would use the side unflipped.) */
export function shadowSideOf(m) {
  if (m.shadowSide !== null && m.shadowSide !== undefined) return m.shadowSide;
  return m.side === THREE.FrontSide ? THREE.BackSide : m.side === THREE.BackSide ? THREE.FrontSide : THREE.DoubleSide;
}

const proxyMats = new Map();   // shadow side → material (its own side is never used for drawing the view)
function proxyMaterial(side) {
  let m = proxyMats.get(side);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ colorWrite: false });
    m.name = 'shadow-proxy';
    m.shadowSide = side;
    proxyMats.set(side, m);
  }
  return m;
}

/**
 * A mesh drawn only by the shadow pass, for `geometry` (positions in the frame of the object it is added to) cast with
 * face side `side` (shadowSideOf); an InstancedMesh with room for `instances` when > 0 (the caller writes its matrices and
 * count). Returns null on the node path. The caller turns its own meshes' castShadow off.
 */
export function shadowProxy(renderer, geometry, side, instances = 0) {
  renderer = renderer || HOST;
  if (!proxiesSupported(renderer)) return null;
  const flag = passFlag(renderer);
  const mesh = instances > 0 ? new THREE.InstancedMesh(geometry, proxyMaterial(side), instances) : new THREE.Mesh(geometry, proxyMaterial(side));
  const test = mesh.intersectsFrustum;
  mesh.name = 'shadow-proxy';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.userData.shadowProxy = true;
  mesh.raycast = () => {};   // (not a surface: picking and collision see the real meshes)
  mesh.intersectsFrustum = function (frustum) { return flag.in && test.call(this, frustum); };
  return mesh;
}

/** Would shadowProxy make a proxy on this renderer (null: the host)? Callers test it before building the proxy's
 *  geometry (proxyGeometry copies every position: wasted work on the node path). */
export function proxiesSupported(renderer) {
  const r = renderer || HOST;
  return !!r && !r.isWebGPURenderer && !!r.shadowMap;
}

/** An aircraft's shadow copies are written into their arrays at once; `whole` false (?cast=0): number by number through three's accessors, as until
 *  24 December 2026. The arrays are the same ones to the last bit (tests/rig-shadow-batch.test.mjs). */
export const copies = { whole: true };

const IDENTITY = new THREE.Matrix4();
/** The positions of attribute P times the matrix M (affine) into `out` (xyz, floats) from vertex v0 on. A bridge has 200,000:
 *  read from the array itself, vertex by vertex through three's accessors they took 35 ms. */
export function bakePositions(out, v0, P, M = IDENTITY) {
  const e = M.elements, inter = P.isInterleavedBufferAttribute, A = inter ? P.data.array : P.array;
  const step = inter ? P.data.stride : P.itemSize, off = inter ? P.offset : 0, n = P.count;
  // (three's denormalize: signed integers / their largest value, not below -1)
  const k = !P.normalized || A instanceof Float32Array ? 1 : 1 / (2 ** (8 * A.BYTES_PER_ELEMENT - (/^Int/.test(A.constructor.name) ? 1 : 0)) - 1), low = k === 1 ? -Infinity : -1;
  for (let i = 0, a = off, o = v0 * 3; i < n; i++, a += step, o += 3) {
    const x = Math.max(A[a] * k, low), y = Math.max(A[a + 1] * k, low), z = Math.max(A[a + 2] * k, low);
    out[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
}

/** Positions + indices of several geometries in one (each geometry's vertices keep their order, one after another), each
 *  times its matrix if there are any. */
export const proxyGeometry = (geos, matrices = null) => drain(proxyGeometrySteps(geos, matrices));
/** The same as a generator (slices.js): a place to stop after every geometry, and before what it ends in is measured. */
export function* proxyGeometrySteps(geos, matrices = null) {
  let nV = 0, nI = 0;
  for (const g of geos) { nV += g.attributes.position.count; nI += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nV * 3), idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
  let v0 = 0, i0 = 0;
  for (let k = 0; k < geos.length; k++) {
    const g = geos[k], P = g.attributes.position, I = g.index;
    bakePositions(pos, v0, P, matrices ? matrices[k] : IDENTITY);
    if (I) { const A = I.array, n = I.count; for (let j = 0; j < n; j++) idx[i0 + j] = A[j] + v0; i0 += n; }
    else { for (let j = 0; j < P.count; j++) idx[i0 + j] = v0 + j; i0 += P.count; }
    v0 += P.count;
    yield;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Make an object (a Mesh or a BatchedMesh of position-only copies) shadow-only: the shadow-proxy material (`side`: the
 * shadow side of the meshes it stands for, shadowSideOf), never drawn by the view, always tested in for the shadow pass
 * (a BatchedMesh then culls its instances per cascade camera itself, onBeforeShadow). WebGL path only.
 */
export function shadowOnly(obj, renderer, side) {
  const flag = passFlag(renderer);
  obj.material = proxyMaterial(side);
  obj.castShadow = true;
  obj.receiveShadow = false;
  obj.userData.shadowProxy = true;
  obj.raycast = () => {};
  obj.frustumCulled = true;
  obj.intersectsFrustum = () => flag.in;
  return obj;
}

/**
 * Rigid groups of a model (an aircraft rig): every mesh belongs to the nearest node at or above it that the rig moves or
 * shows / hides (`moving`, `toggles`), else to `root`; the opaque casting meshes of a group (2 or more) cast through one
 * proxy child of that node, in its frame. While any of a group's meshes (or a node between it and the group's node) is
 * hidden, not casting or off every layer, the proxy stands down and the others cast themselves; otherwise the meshes skip
 * the shadow pass. Call it after the host has set the meshes' shadow flags (src/app/main.js setupShadows): meshes that
 * do not cast are left out, and the proxy casts into a shadow frustum only where one of its meshes' own frustum tests
 * (the host's mobile far-cascade rule included) would; meshes the host keeps out of the far cascade (`__farSmall`) get a
 * proxy of their own. Mirrored meshes and meshes without a frustum test keep casting (three flips a mirrored mesh's
 * faces, a baked copy would not; an untested one would be drawn anyway); meshes off every layer or without positions are
 * left out (never drawn). Returns the proxies (none on the node path,
 * without a host renderer or with its shadows off).
 */
export function rigidShadowProxies(root, { moving = new Set(), toggles = new Set(), renderer = null } = {}) {
  const r = renderer || HOST;
  if (!r || r.isWebGPURenderer || !r.shadowMap || !r.shadowMap.enabled) return [];
  const flag = passFlag(r);
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse((o) => {
    // (meshes off every layer are never drawn: ../aircraft/merge-static.js leaves its originals so, with empty geometry)
    if (!o.isMesh || !o.castShadow || !o.frustumCulled || o.userData.shadowProxy || o.userData.placeholder || o.layers.mask === 0
      || !o.geometry.attributes.position || !proxyCaster(o)) return;
    let a = o;
    while (a !== root && !moving.has(a) && !toggles.has(a)) a = a.parent;
    if (a === o) return;   // (the mesh itself moves or toggles: nothing rigid to share)
    if (!groups.has(a)) groups.set(a, new Map());
    const k = `${shadowSideOf(o.material)}${o.__farSmall ? 'f' : ''}`, bySide = groups.get(a);
    if (!bySide.has(k)) bySide.set(k, []);
    bySide.get(k).push(o);
  });
  const out = [], M = new THREE.Matrix4(), inv = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const [node, bySide] of groups) {
    inv.copy(node.matrixWorld).invert();
    for (const all of bySide.values()) {
      const list = all.filter((o) => M.multiplyMatrices(inv, o.matrixWorld).determinant() > 0);
      if (list.length < 2) continue;
      const geo = proxyGeometry(list.map((o) => o.geometry), copies.whole ? list.map((o) => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)) : null);
      if (!copies.whole) {
        const pos = geo.attributes.position;
        let v0 = 0;
        for (const o of list) {
          M.multiplyMatrices(inv, o.matrixWorld);
          const P = o.geometry.attributes.position;
          for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(M); pos.setXYZ(v0 + i, p.x, p.y, p.z); }
          v0 += P.count;
        }
        geo.computeBoundingSphere();
      }
      const proxy = shadowProxy(r, geo, shadowSideOf(list[0].material));
      proxy.name = `${node.name || 'rig'}_shadow`;
      // all of the group's meshes casting and on screen (each up to the group's node): the proxy casts, they do not
      // (worked out once per shadow pass)
      let seen = -1, shown = false;
      const allShown = () => {
        if (seen === flag.n) return shown;
        seen = flag.n; shown = true;
        for (const o of list) {
          if (!o.castShadow || o.layers.mask === 0) { shown = false; break; }
          for (let q = o; q !== node; q = q.parent) if (!q.visible) { shown = false; break; }
          if (!shown) break;
        }
        return shown;
      };
      const own = list.map((o) => o.intersectsFrustum);
      const test = proxy.intersectsFrustum;
      proxy.intersectsFrustum = function (frustum) {
        if (!flag.in || !allShown() || !test.call(this, frustum)) return false;
        for (let i = 0; i < list.length; i++) if (own[i].call(list[i], frustum)) return true;
        return false;
      };
      list.forEach((o, i) => {
        grouped.add(o);
        o.intersectsFrustum = function (frustum) { return !(flag.in && allShown()) && own[i].call(this, frustum); };
      });
      node.add(proxy);
      out.push(proxy);
    }
  }
  return out;
}

// Shadow-only proxies (WebGL path): the shadow pass draws every casting mesh once per cascade with the same depth
// material, whatever its own material is (texture, colour, roughness play no part in an opaque caster's depth). A group
// of opaque casters (an airport's buildings merged per material: 12–19 meshes) can therefore cast through ONE mesh that
// holds all their triangles: the same shadow map, one draw call per cascade instead of one per material. The proxy is
// never drawn by the view: its frustum test passes only inside the shadow pass (three.js tests `intersectsFrustum` per
// object in both passes; the view pass of a frustum-culled object skips it when the test fails).
// Node path (WebGPURenderer): its shadow pass is not WebGLShadowMap.render, so no proxy is made there (callers keep
// their meshes casting).
import * as THREE from 'three';

const PASS = new WeakMap();   // renderer → { in: boolean }

let HOST = null;              // the game's renderer (setShadowRenderer), for proxies made where no renderer is at hand

/** The game's WebGLRenderer (src/app/main.js; not on the node path): rigs build their proxies against it. */
export function setShadowRenderer(renderer) { HOST = renderer && !renderer.isWebGPURenderer ? renderer : null; }
/** Is the game drawing with WebGLRenderer (GLSL material patches apply)? false on the node path and in model previews. */
export function webglHost() { return !!HOST; }

function passFlag(renderer) {
  let f = PASS.get(renderer);
  if (f) return f;
  f = { in: false };
  const sm = renderer.shadowMap, render = sm.render;
  sm.render = function (...a) { f.in = true; try { return render.apply(this, a); } finally { f.in = false; } };
  PASS.set(renderer, f);
  return f;
}

/** Can this mesh's shadow come from a proxy? (opaque, no alpha cut-out / displacement / custom depth material;
 *  instanced: true lets an InstancedMesh through, for a proxy with the same instances) */
export function proxyCaster(mesh, { instanced = false } = {}) {
  const m = mesh.material;
  if (!mesh.isMesh || (mesh.isInstancedMesh && !instanced) || mesh.isBatchedMesh || mesh.isSkinnedMesh || Array.isArray(m) || !m) return false;
  if (mesh.customDepthMaterial || Object.keys(mesh.geometry.morphAttributes || {}).length) return false;
  if (m.alphaTest > 0 || m.alphaToCoverage || m.transparent || (m.displacementMap && m.displacementScale !== 0)) return false;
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
  if (!renderer || renderer.isWebGPURenderer || !renderer.shadowMap) return null;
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

/** Positions + indices of several geometries in one (each geometry's vertices keep their order, one after another). */
export function proxyGeometry(geos) {
  let nV = 0, nI = 0;
  for (const g of geos) { nV += g.attributes.position.count; nI += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nV * 3), idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
  let v0 = 0, i0 = 0;
  const p = new THREE.Vector3();
  for (const g of geos) {
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); pos[(v0 + i) * 3] = p.x; pos[(v0 + i) * 3 + 1] = p.y; pos[(v0 + i) * 3 + 2] = p.z; }
    if (g.index) { const I = g.index; for (let j = 0; j < I.count; j++) idx[i0 + j] = I.getX(j) + v0; i0 += I.count; }
    else { for (let j = 0; j < P.count; j++) idx[i0 + j] = v0 + j; i0 += P.count; }
    v0 += P.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

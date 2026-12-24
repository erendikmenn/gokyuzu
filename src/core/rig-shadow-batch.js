// All of an aircraft's shadow casters in one draw per cascade. rigidShadowProxies (shadow-proxy.js) leaves one caster for every part that moves on
// its own: 22 of the F-16's, in both cascades 44 draws, nine of ten in the whole shadow pass over a city. On a slow processor a draw is 40-50 µs of
// three's bookkeeping. Here the parts are the instances of a shadow-only BatchedMesh in the frame of the aircraft: each has its place in a small texture
// that is written when it has moved, and is drawn where its own frustum test (the phones' rule for the far cascade included) lets it. The parts
// stay as they are for everybody else; in the shadow pass they say no.
import * as THREE from 'three';
import { bakePositions, casterPass, copies, isGrouped, proxiesSupported, proxyCaster, proxyGeometry, shadowOnly, shadowSideOf } from './shadow-proxy.js';
import { drain } from './slices.js';

const FEW = 3;   // casters that are not worth a batch
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();
const EPS = 2e-6;   // (what the inversion of the aircraft's place leaves behind: not a movement)
const built = new WeakMap();   // root → undo
const versionOf = (g) => { const p = g.attributes.position; return p.isInterleavedBufferAttribute ? p.data.version : p.version; };

/** Take the batches of `root` away and give the parts their own tests back (before others wrap those: rigShadowProxies in main.js). */
export function unbatchRigCasters(root) { built.get(root)?.(); }

/** Is this mesh shown all the way up to root, and does the camera see its layers? null: it is not under root any more. */
function shownUnder(root, o, camera) {
  if (!o.castShadow || !o.visible || !(camera ? o.layers.test(camera.layers) : o.layers.mask !== 0)) return false;
  for (let p = o.parent; p !== root; p = p.parent) { if (!p) return null; if (!p.visible) return false; }
  return true;
}

/** Vertices and indices of `geos` together. */
const sizeOf = (geos) => { let nV = 0, nI = 0; for (const { index, attributes: { position } } of geos) { nV += position.count; nI += index ? index.count : position.count; } return [nV, nI]; };
/**
 * The positions and indices of `geos` as the geometries 0, 1, 2 … of a new BatchedMesh, exactly as addGeometry would lay them down. That goes through
 * three's accessors number by number and needs a copy of each geometry with floats in it first: 10 to 20 ms for an aircraft with its cockpit, all of
 * it in the frame the cockpit arrives in. A part's bounding sphere is left to three, which works it out when somebody asks (nobody here does).
 * (Written against three r187; the test holds it to three's own.) A place to stop after every geometry.
 */
function* fillBatch(batch, geos) {
  const [nV, nI] = sizeOf(geos), pos = new Float32Array(nV * 3), idx = nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI);
  let v0 = 0, i0 = 0;
  for (const { index, attributes: { position } } of geos) {
    const nv = position.count, n = index ? index.count : nv;
    bakePositions(pos, v0, position);
    if (index) { const A = index.array; for (let j = 0; j < n; j++) idx[i0 + j] = A[j] + v0; } else for (let j = 0; j < n; j++) idx[i0 + j] = v0 + j;
    batch._geometryInfo.push({ vertexStart: v0, vertexCount: nv, reservedVertexCount: nv, indexStart: i0, indexCount: n, reservedIndexCount: n, start: i0, count: n, boundingBox: null, boundingSphere: null, active: true });
    v0 += nv; i0 += n;
    yield;
  }
  batch.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  batch.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  batch._geometryInitialized = true; batch._visibilityChanged = true;
  batch._geometryCount = geos.length; batch._nextVertexStart = v0; batch._nextIndexStart = i0;
}

/**
 * Collect the casters under `root` (again: call it once more when parts were added). Returns the batches, one per shadow side; none on the node path,
 * with shadows off, or for a handful of parts. Mirrored parts, cut-outs, skins and the like keep casting by themselves (proxyCaster).
 */
export function batchRigCasters(root, renderer = null) {
  unbatchRigCasters(root);
  return drain(rigCasterSteps(root, renderer))?.place() ?? [];
}
/**
 * The same in two parts, for a cockpit that arrives in flight: a generator (slices.js) that lays the copies down, 10 to 20 ms of work, while everything
 * goes on casting as it does. What it returns has the `batches`, for their depth programs to be linked, and `place()`: from then on they cast. null: there
 * is nothing to batch. Dropped on the way it leaves nothing behind.
 */
export function* rigCasterSteps(root, renderer = null) {
  const pass = proxiesSupported(renderer) ? casterPass(renderer) : null;
  if (!pass || !pass.renderer.shadowMap.enabled) return null;
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const bySide = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.castShadow || !o.frustumCulled || o.layers.mask === 0 || o.isBatchedMesh || isGrouped(o) || o.userData.placeholder) return;
    if (!o.geometry?.attributes.position || !proxyCaster(o) || o.geometry.drawRange.count !== Infinity) return;
    if (_m.multiplyMatrices(_inv, o.matrixWorld).determinant() <= 0) return;
    const side = shadowSideOf(o.material);
    if (!bySide.has(side)) bySide.set(side, []);
    bySide.get(side).push(o);
  });
  const made = [];
  for (const [side, parts] of bySide) {
    if (parts.length < FEW) continue;
    const geos = [...new Set(parts.map((o) => o.geometry))];   // (wheels, doors: several parts with one geometry)
    const batch = new THREE.BatchedMesh(parts.length, ...sizeOf(geos), null);
    batch.sortObjects = false; batch.perObjectFrustumCulled = false;   // (each part's own test, below)
    batch.name = 'rig_shadow_batch';
    shadowOnly(batch, pass.renderer, side);
    const ids = new Map(geos.map((g, i) => [g, i]));
    const geo = parts.map((o) => o.geometry), version = geo.map(versionOf);   // (as copied: one that gets another shape before its place is taken casts by itself)
    if (copies.whole) yield* fillBatch(batch, geos); else for (const g of geos) { const copy = proxyGeometry([g]); ids.set(g, batch.addGeometry(copy)); copy.dispose(); yield; }
    made.push({ batch, parts, ids, geo, version });
  }
  return made.length ? { batches: made.map((m) => m.batch), place: () => placeBatches(root, pass, made) } : null;
}

/** The parts cast through their batches from now on. */
function placeBatches(root, pass, made) {
  unbatchRigCasters(root);
  if (!pass.renderer.shadowMap.enabled) return [];   // (turned off while the copies were made)
  const undo = [], batches = made.map((m) => m.batch);
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  for (const { batch, parts, ids, geo, version } of made) {
    const at = parts.map((o, k) => { const i = batch.addInstance(ids.get(geo[k])); batch.setMatrixAt(i, _m.multiplyMatrices(_inv, o.matrixWorld)); return i; });
    const own = parts.map((o) => o.intersectsFrustum), was = parts.map((o) => Object.prototype.hasOwnProperty.call(o, 'intersectsFrustum')), shown = parts.map(() => false);
    let seen = -1;
    // once per shadow pass: which parts are shown, and where they are
    const look = () => {
      if (seen === pass.n) return;
      seen = pass.n;
      if (!batch._matricesTexture) { shown.fill(null); return; }   // (disposed with its aircraft while a part lives on in another one)
      _inv.copy(root.matrixWorld).invert();
      const T = batch._matricesTexture.image.data;
      for (let k = 0; k < parts.length; k++) {
        shown[k] = parts[k].geometry === geo[k] && versionOf(geo[k]) === version[k] ? shownUnder(root, parts[k], pass.camera) : null;   // (null: not this batch's any more)
        if (!shown[k]) continue;
        const e = _m.multiplyMatrices(_inv, parts[k].matrixWorld).elements, o = at[k] * 16;
        for (let i = 0; i < 16; i++) if (Math.abs(T[o + i] - e[i]) > EPS * (1 + Math.abs(e[i]))) { batch.setMatrixAt(at[k], _m); break; }
      }
    };
    batch.intersectsFrustum = (frustum) => {
      if (!pass.in) return false;
      look();
      let any = false;
      for (let k = 0; k < parts.length; k++) { const on = shown[k] === true && own[k].call(parts[k], frustum); batch.setVisibleAt(at[k], on); any ||= on; }
      return any;
    };
    // (a part handed on to another rig, the stand-in's cockpit, or with another shape casts by its own rule again: so do KAAN's nozzle flaps, bent on
    // the processor, from the first time they move)
    const test = parts.map((o, k) => o.intersectsFrustum = function (frustum) { if (pass.in) { look(); if (shown[k] !== null) return false; } return own[k].call(this, frustum); });
    undo.push(() => {
      parts.forEach((o, k) => { if (o.intersectsFrustum !== test[k]) return; if (was[k]) o.intersectsFrustum = own[k]; else delete o.intersectsFrustum; });   // (else another aircraft's batch has it now)
      batch.removeFromParent(); batch.dispose();
    });
  }
  for (const b of batches) root.add(b);
  built.set(root, () => { built.delete(root); for (const f of undo) f(); });
  return batches;
}

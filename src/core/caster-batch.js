// Shadow casters drawn without the triangles that cannot leave a mark in the shadow map. The depth pass of a one-sided
// material draws the faces turned away from the sun (three flips FrontSide for it: less acne), so every roof and every
// sunlit wall is transformed and thrown away: two thirds of a city. The casters' indices are sorted by the way the
// triangles face and by place (cutCasters), and each cascade draws only the pieces that
//   - can turn their back to the sun (one-sided casters only),
//   - lie in the cascade's box, and
//   - whose shadow can reach the view (widened: the far cascade is redrawn every second frame, the camera turns).
// The shadow map is the same, texel for texel, wherever the view reads it. One multi-draw call per cascade, as before.
import * as THREE from 'three';
import { proxiesSupported, shadowOnly, shadowProxy } from './shadow-proxy.js';
import { drain } from './slices.js';

const WALLS = 16, SLOPES = 8, FACES = 1 + SLOPES + 1 + WALLS;   // up · slopes by azimuth · down and the rest · walls by azimuth
const N = 12;   // numbers per piece: start, count, centre xyz, radius, height, axis xyz, sine of the widest deviation, cell
const TAU = Math.PI * 2;

/**
 * Sort an index so that triangles of one cell (`cell` m squares; 0: no split) and one direction lie together.
 * @returns {{ index: Uint16Array | Uint32Array, pieces: Float32Array }} the sorted index (triangles without area left out)
 *   and N numbers per piece
 */
export const cutCasters = (P, I, cell = 0) => drain(cutSteps(P, I, cell));

const STEP = 4096;   // triangles between two places to stop: an airport's were 24-37 ms in one go on a laptop
/** cutCasters as a generator (slices.js). */
export function* cutSteps(P, I, cell = 0) {
  const nT = I.length / 3, key = new Uint32Array(nT), nrm = new Float32Array(nT * 3);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  if (cell) for (let i = 0; i < I.length; i++) { const v = I[i] * 3, x = P[v], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const nx = cell ? Math.max(1, Math.ceil((x1 - x0) / cell)) : 1, nz = cell ? Math.max(1, Math.ceil((z1 - z0) / cell)) : 1;
  const count = new Uint32Array(nx * nz * FACES), sum = new Float64Array(count.length * 3);
  for (let t = 0; t < nT; t++) {
    if (t % STEP === STEP - 1) yield;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const s = Math.hypot(x, y, z);
    if (!(s > 0)) { key[t] = 0xffffffff; continue; }
    x /= s; y /= s; z /= s;
    nrm[t * 3] = x; nrm[t * 3 + 1] = y; nrm[t * 3 + 2] = z;
    const turn = Math.atan2(z, x) / TAU + 0.5;
    const f = y > 0.97 ? 0 : y > 0.15 ? 1 + Math.min(SLOPES - 1, Math.floor(turn * SLOPES)) : y < -0.15 ? 1 + SLOPES : 2 + SLOPES + Math.min(WALLS - 1, Math.floor(turn * WALLS));
    let q = 0;
    if (cell) q = Math.min(nz - 1, Math.floor(((P[a + 2] + P[b + 2] + P[c + 2]) / 3 - z0) / cell)) * nx + Math.min(nx - 1, Math.floor(((P[a] + P[b] + P[c]) / 3 - x0) / cell));
    const k = q * FACES + f;
    key[t] = k; count[k]++;
    sum[k * 3] += x; sum[k * 3 + 1] += y; sum[k * 3 + 2] += z;
  }
  let n = 0, kept = 0;
  const at = new Uint32Array(count.length), id = new Int32Array(count.length).fill(-1);
  for (let k = 0; k < count.length; k++) { at[k] = kept; kept += count[k]; if (count[k]) id[k] = n++; }
  const index = new I.constructor(kept * 3), pieces = new Float32Array(n * N), box = new Float64Array(nx * nz * 6);
  for (let q = 0; q < nx * nz; q++) box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], q * 6);
  for (let k = 0; k < count.length; k++) {
    if (!count[k]) continue;
    const o = id[k] * N, s = Math.hypot(sum[k * 3], sum[k * 3 + 1], sum[k * 3 + 2]) || 1;
    pieces[o] = at[k] * 3; pieces[o + 1] = count[k] * 3;
    pieces[o + 7] = sum[k * 3] / s; pieces[o + 8] = sum[k * 3 + 1] / s; pieces[o + 9] = sum[k * 3 + 2] / s;
    pieces[o + 10] = 1;   // (below: the smallest cosine to the axis)
    pieces[o + 11] = Math.floor(k / FACES);
  }
  yield;
  for (let t = 0; t < nT; t++) {
    if (t % STEP === STEP - 1) yield;
    const k = key[t];
    if (k === 0xffffffff) continue;
    const o = id[k] * N, to = at[k]++ * 3, b = Math.floor(k / FACES) * 6;
    const d = nrm[t * 3] * pieces[o + 7] + nrm[t * 3 + 1] * pieces[o + 8] + nrm[t * 3 + 2] * pieces[o + 9];
    if (d < pieces[o + 10]) pieces[o + 10] = d;
    for (let j = 0; j < 3; j++) {
      const v = I[t * 3 + j];
      index[to + j] = v;
      for (let c = 0; c < 3; c++) { const p = P[v * 3 + c]; if (p < box[b + c]) box[b + c] = p; if (p > box[b + 3 + c]) box[b + 3 + c] = p; }
    }
  }
  for (let o = 0; o < pieces.length; o += N) {
    const b = pieces[o + 11] * 6, sx = box[b + 3] - box[b], sy = box[b + 4] - box[b + 1], sz = box[b + 5] - box[b + 2];
    pieces[o + 2] = box[b] + sx / 2; pieces[o + 3] = box[b + 1] + sy / 2; pieces[o + 4] = box[b + 2] + sz / 2;
    pieces[o + 5] = Math.hypot(sx, sy, sz) / 2; pieces[o + 6] = sy;
    const cos = pieces[o + 10];
    pieces[o + 10] = cos > 0 ? Math.sqrt(Math.max(0, 1 - cos * cos)) : 2;   // (2: wider than a half space, never all lit)
  }
  return { index, pieces };
}

/** Can the triangles of a piece turn their back to the light? (light: unit vector towards the sun, in the piece's frame) */
export const facesAway = (pieces, o, lx, ly, lz) => pieces[o + 7] * lx + pieces[o + 8] * ly + pieces[o + 9] * lz <= pieces[o + 10] + 0.004;

const WIDER = THREE.MathUtils.degToRad(14), SLACK = 30, BELOW = 200;   // m: ground lower than the caster's own foot
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _light = new THREE.Vector3(), _pv = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _to = new THREE.Matrix4();
const _view = new THREE.Frustum();
/** The view's four side planes (inward normals), each turned outwards by WIDER about the eye: [nx, ny, nz, constant] × 4. */
export function widerSides(camera, out = new Float64Array(16)) {
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _view.setFromProjectionMatrix(_pv, camera.coordinateSystem, camera.reversedDepth);
  const e = camera.matrixWorld.elements, c = Math.cos(WIDER), s = Math.sin(WIDER);
  _f.set(-e[8], -e[9], -e[10]).normalize();
  _v.setFromMatrixPosition(camera.matrixWorld);
  for (let p = 0; p < 4; p++) {   // (three's order: right, left, bottom, top, then the depth planes)
    const m = _view.planes[p].normal, along = m.dot(_f);
    if (camera.isPerspectiveCamera) m.addScaledVector(_f, -along).normalize().multiplyScalar(Math.cos(Math.asin(Math.min(1, along)) + WIDER)).addScaledVector(_f, Math.sin(Math.asin(Math.min(1, along)) + WIDER));
    out[p * 4] = m.x; out[p * 4 + 1] = m.y; out[p * 4 + 2] = m.z;
    out[p * 4 + 3] = camera.isPerspectiveCamera ? -m.dot(_v) : _view.planes[p].constant;
  }
  return out;
}
/** Can a ball's shadow, falling `fall` m along the light, touch the space inside the planes? */
export function shadowReaches(sides, x, y, z, r, lx, ly, lz, fall) {
  for (let p = 0; p < 16; p += 4) {
    const a = sides[p] * x + sides[p + 1] * y + sides[p + 2] * z + sides[p + 3] + r + SLACK;
    if (a < 0 && a - fall * (sides[p] * lx + sides[p + 1] * ly + sides[p + 2] * lz) < 0) return false;
  }
  return true;
}

const _sides = new Float64Array(16), _ball = new THREE.Sphere();
/** A shadow-only BatchedMesh (src/core/shadow-proxy.js shadowOnly) that draws the pieces of its instances that count. */
export class CasterBatch extends THREE.BatchedMesh {
  constructor(maxInstances, maxVertices, maxIndices, renderer, side, maxPieces = maxInstances) {
    super(Math.max(maxInstances, maxPieces), maxVertices, maxIndices, null);   // (its draw list has one entry per instance)
    this.sortObjects = false;
    this.perObjectFrustumCulled = false;
    shadowOnly(this, renderer, side);
    this.oneSided = side === THREE.BackSide;
    this.cuts = new Map();   // instance → { gid, pieces }
    this.stats = { drawn: 0, all: 0 };
    this.inPass = this.intersectsFrustum;
    this.intersectsFrustum = (frustum) => this.inPass() && this.touches(frustum);
  }
  /** Does a shown instance lie in the cascade? (a batch without one costs no draw call and no program change) */
  touches(frustum) {
    for (const [iid, { pieces }] of this.cuts) {
      if (!this.getVisibleAt(iid)) continue;
      this.getMatrixAt(iid, _to).premultiply(this.matrixWorld);
      for (let o = 0, cell = -1; o < pieces.length; o += N) {
        if (pieces[o + 11] === cell) continue;
        cell = pieces[o + 11];
        _ball.center.set(pieces[o + 2], pieces[o + 3], pieces[o + 4]); _ball.radius = pieces[o + 5];
        if (frustum.intersectsSphere(_ball.applyMatrix4(_to))) return true;
      }
    }
    return false;
  }
  /** The pieces of an instance whose geometry was added with the index of the same cutCasters call. */
  setPieces(iid, gid, pieces) { this.cuts.set(iid, { gid, pieces }); }
  deleteInstance(iid) { this.cuts.delete(iid); return super.deleteInstance(iid); }
  /** (a copy of a model that carries a proxy: a stand-in to throw away, as the copies' users do) */
  clone() { const o = new THREE.Object3D(); o.userData.shadowProxy = true; return o; }

  onBeforeShadow(renderer, object, camera, shadowCamera) {
    const list = this._multiDrawStarts, counts = this._multiDrawCounts, which = this._indirectTexture.image.data, room = list.length;
    const bytes = this.geometry.index.array.BYTES_PER_ELEMENT, E = shadowCamera.matrixWorld.elements;
    _pv.multiplyMatrices(shadowCamera.projectionMatrix, shadowCamera.matrixWorldInverse);
    const planes = _frustum.setFromProjectionMatrix(_pv, shadowCamera.coordinateSystem, shadowCamera.reversedDepth).planes;
    widerSides(camera, _sides);
    const wx = E[8], wy = E[9], wz = E[10], steep = Math.max(0.02, wy);   // (the shadow camera looks along -Z: +Z is the sun)
    let n = 0, drawn = 0, all = 0;
    for (const [iid, { gid, pieces }] of this.cuts) {
      if (!this.getVisibleAt(iid)) continue;
      this.getMatrixAt(iid, _to).premultiply(this.matrixWorld);
      const m = _to.elements, start = this.getGeometryRangeAt(gid).start, scale = _to.getMaxScaleOnAxis();
      _light.set(m[0] * wx + m[1] * wy + m[2] * wz, m[4] * wx + m[5] * wy + m[6] * wz, m[8] * wx + m[9] * wy + m[10] * wz).normalize();
      let cell = -1, seen = false, end = -1;
      for (let o = 0; o < pieces.length; o += N) {
        const count = pieces[o + 1];
        all += count;
        if (pieces[o + 11] !== cell) {
          cell = pieces[o + 11];
          _v.set(pieces[o + 2], pieces[o + 3], pieces[o + 4]).applyMatrix4(_to);
          const r = pieces[o + 5] * scale;
          seen = true;
          for (let p = 0; seen && p < 6; p++) if (planes[p].distanceToPoint(_v) < -r) seen = false;
          if (seen) seen = shadowReaches(_sides, _v.x, _v.y, _v.z, r, wx, wy, wz, Math.min(8000, (pieces[o + 6] * scale + BELOW) / steep));
        }
        if (!seen || (this.oneSided && !facesAway(pieces, o, _light.x, _light.y, _light.z))) continue;
        const from = start + pieces[o];
        if (end >= 0 && (from === end || n === room)) counts[n - 1] += from - end + count;   // (goes on where the last one ended; no room left: with what lies between)
        else { list[n] = from * bytes; counts[n] = count; which[n] = iid; n++; }
        end = from + count;
        drawn += count;
      }
    }
    this._multiDrawCount = n;
    this._multiDrawBytesPerElement = bytes;
    this._indirectTexture.needsUpdate = true;
    this._visibilityChanged = true;   // (a view pass, if any, builds its own list)
    this.stats.drawn = drawn / 3; this.stats.all = all / 3;
  }
}

const RANGES = 512;
const RESTED = 20;   // m: the ground under a caster gets finer and moves its vertices, the pieces' balls stay
/**
 * shadowProxy (src/core/shadow-proxy.js) for a wide caster: an airport's buildings, a bridge. `geometry`: positions and
 * index in the frame of the object the result is added to; its position attribute is the one drawn, so writing to it
 * moves the caster. recut() sorts the triangles: once after the positions are in, and again when they have turned (not
 * merely risen or sunk); until then nothing is cast. cut() is the long half of it, for a caller that does the two in different
 * frames: recut(cut()), or cutSteps() in slices. Cells of `cell` m. A plain proxy (no recut) where there is no multi-draw, null where there are no
 * proxies (node path).
 */
export function casterProxy(renderer, geometry, side, cell = 250) {
  if (!proxiesSupported(renderer)) return null;
  const pos = geometry.attributes.position;
  if (!renderer || !renderer.extensions || !renderer.extensions.has('WEBGL_multi_draw')) return shadowProxy(renderer, geometry, side);
  const mesh = new CasterBatch(1, pos.count, geometry.index.count, renderer, side, RANGES);
  const gid = mesh.addGeometry(geometry), iid = mesh.addInstance(gid);
  mesh.geometry.setAttribute('position', pos);
  mesh.setMatrixAt(iid, _to.identity());
  mesh.cut = () => cutCasters(pos.array, geometry.index.array, cell);
  mesh.cutSteps = () => cutSteps(pos.array, geometry.index.array, cell);
  mesh.recut = ({ index, pieces } = mesh.cut()) => {
    const to = mesh.geometry.index;
    to.array.fill(0); to.array.set(index); to.needsUpdate = true;
    for (let o = 5; o < pieces.length; o += N) pieces[o] += RESTED;
    mesh.setPieces(iid, gid, pieces);
  };
  const ball = new THREE.Sphere();
  mesh.intersectsFrustum = (frustum) => {
    if (!mesh.inPass()) return false;
    const own = mesh.geometry.boundingSphere || geometry.boundingSphere || (geometry.computeBoundingSphere(), geometry.boundingSphere);
    return frustum.intersectsSphere(ball.copy(own).applyMatrix4(mesh.matrixWorld));
  };
  return mesh;
}

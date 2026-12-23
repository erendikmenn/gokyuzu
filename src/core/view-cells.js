// A wide, flat mesh of small things (the paint of an airfield) of which a view needs only a part: what lies behind the camera, and
// lines so narrow at their distance that they cover a few hundredths of a pixel, need not be drawn. Its triangles are sorted by
// place and width, and each pass draws the pieces that count, in one multi-draw call. Where paint of another kind touches (a red
// field over a yellow line) the last one drawn wins: such triangles keep their order (cutCells).
import * as THREE from 'three';

const N = 7;                // numbers per piece: start, count, centre xyz, radius, width of its widest triangle (0: always drawn)
const NEAR = 2;             // m: paint of another kind this close counts as touching
const RUN = 256;            // triangles per piece among those that keep their order
const RESTED = 20;          // m: the ground gets finer and moves the vertices; the pieces' balls stay
const YIELD = 256;          // triangles between two looks at the clock
const STINT = 2;            // ms of work between two pauses

/**
 * Sort an index: triangles that touch no other kind by squares of `cell` m and by width (`widths`: upper limits in metres,
 * ascending; wider ones have no limit), the others behind them in their old order. A generator: it yields now and then.
 * @param {ArrayLike<number>} P positions (xyz) @param {ArrayLike<number>} I index @param {(vertex: number) => number} kind 0 … 15
 * @returns {{ index: Uint16Array | Uint32Array, pieces: Float32Array }}
 */
export function* cutCells(P, I, kind, cell = 500, widths = [0.2, 0.4]) {
  const nT = I.length / 3, C = widths.length + 1, BITS = 18, seen = new Uint16Array(1 << BITS), key = new Int32Array(nT);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < I.length; i++) {
    const v = I[i] * 3, x = P[v], z = P[v + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (i % 12288 === 12287) yield;
  }
  yield;
  /** The squares of NEAR m a triangle touches: `mark` them, or tell whether a kind other than `bit` was there. (Two squares may
   *  share a place in the table: then a triangle keeps its order without need.) */
  const touch = (a, b, c, bit, mark) => {
    const lo = Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) / NEAR), hi = Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) / NEAR);
    for (let r = lo; r <= hi; r++) {
      const r0 = r * NEAR + z0, r1 = r0 + NEAR;
      let from = Infinity, to = -Infinity;
      for (let e = 0; e < 3; e++) {
        const u = e === 0 ? a : e === 1 ? b : c, v = e === 0 ? b : e === 1 ? c : a, uz = P[u + 2], vz = P[v + 2];
        if ((uz < r0 && vz < r0) || (uz > r1 && vz > r1)) continue;
        // Where the edge enters and leaves the row; one that runs along it, whole.
        const ux = P[u], vx = P[v], k = (vx - ux) / (vz - uz), s = uz === vz ? ux : ux + k * ((uz < r0 ? r0 : uz > r1 ? r1 : uz) - uz), t = uz === vz ? vx : ux + k * ((vz < r0 ? r0 : vz > r1 ? r1 : vz) - uz);
        if (s < from) from = s;
        if (s > to) to = s;
        if (t < from) from = t;
        if (t > to) to = t;
      }
      for (let q = Math.floor((from - x0) / NEAR), end = Math.floor((to - x0) / NEAR); q <= end; q++) {
        const h = (Math.imul(q, 73856093) ^ Math.imul(r, 19349663)) >>> (32 - BITS);
        if (mark) seen[h] |= bit; else if (seen[h] & ~bit) return true;
      }
    }
    return false;
  };
  for (let t = 0; t < nT; t++) { touch(I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3, 1 << kind(I[t * 3]), true); if (t % YIELD === YIELD - 1) yield; }
  const nx = Math.floor((x1 - x0) / cell) + 1, runs = new Map();
  let mixed = 0;
  for (let t = 0; t < nT; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    let k = widths.length;
    if (touch(a, b, c, 1 << kind(I[t * 3]), false)) key[t] = 0x40000000 + Math.floor(mixed++ / RUN);
    else {
      const ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vz = P[c + 2] - P[a + 2], longest = Math.sqrt(Math.max(ux * ux + uz * uz, vx * vx + vz * vz, (vx - ux) ** 2 + (vz - uz) ** 2));
      const w = longest > 0 ? Math.abs(ux * vz - uz * vx) / longest : 0;
      k = 0; while (k < widths.length && w > widths[k]) k++;
      const q = Math.floor(((P[a + 2] + P[b + 2] + P[c + 2]) / 3 - z0) / cell) * nx + Math.floor(((P[a] + P[b] + P[c]) / 3 - x0) / cell);
      key[t] = q * C + k;
    }
    let r = runs.get(key[t]);
    if (!r) runs.set(key[t], r = { n: 0, at: 0, width: widths[k] || 0, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
    r.n++;
    const box = r.box;
    for (let j = 0; j < 3; j++) for (let e = 0; e < 3; e++) { const v = P[(e === 0 ? a : e === 1 ? b : c) + j]; if (v < box[j]) box[j] = v; if (v > box[j + 3]) box[j + 3] = v; }
    if (t % YIELD === YIELD - 1) yield;
  }
  const index = new I.constructor(I.length), pieces = new Float32Array(runs.size * N);
  let at = 0, o = 0;
  for (const k of [...runs.keys()].sort((a, b) => a - b)) {
    const r = runs.get(k), b = r.box;
    pieces.set([at, r.n * 3, (b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2, r.width], o);
    r.at = at; at += r.n * 3; o += N;
  }
  yield;
  for (let t = 0; t < nT; t++) {
    const r = runs.get(key[t]);
    for (let j = 0; j < 3; j++) index[r.at++] = I[t * 3 + j];
    if (t % YIELD === YIELD - 1) yield;
  }
  return { index, pieces };
}

const _pv = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _eye = new THREE.Vector3();
const ROOM = 1024;
/** The mesh (one instance, its geometry's attributes are the ones given: writing to them moves it). Whole until cut() is through. */
export class ViewCells extends THREE.BatchedMesh {
  constructor(geometry, material) {
    super(ROOM, geometry.attributes.position.count, geometry.index.count, material);
    this.sortObjects = false;
    this.perObjectFrustumCulled = false;
    this.faintPx = 0.06;                 // a line narrower than this is not drawn
    this.pieces = null;
    this._source = geometry.index.array;
    this.addInstance(this.addGeometry(geometry));
    for (const k in geometry.attributes) this.geometry.setAttribute(k, geometry.attributes[k]);
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    this.geometry.boundingSphere = this.boundingSphere = geometry.boundingSphere;   // (one object: whoever moves the vertices renews it)
  }
  computeBoundingSphere() { this.geometry.computeBoundingSphere(); this.boundingSphere = this.geometry.boundingSphere; }
  /** Sort the triangles; kind: see cutCells; pause: () => Promise, after every `stint` ms of the work. */
  async cut(kind, pause, stint = STINT) {
    const work = cutCells(this.geometry.attributes.position.array, this._source, kind);
    let step = work.next(), since = performance.now();
    while (!step.done) {
      if (pause && performance.now() - since >= stint) { await pause(); since = performance.now(); }
      step = work.next();
    }
    const { index, pieces } = step.value, to = this.geometry.index;
    if (pieces.length / N > ROOM || !to) return;
    for (let o = 5; o < pieces.length; o += N) pieces[o] += RESTED;
    to.array.set(index); to.needsUpdate = true;
    this._indirectTexture.needsUpdate = true;   // (all zero: every piece belongs to the one instance; three writes it in its own onBeforeRender only)
    this.pieces = pieces; this._source = null;
  }
  onBeforeRender(renderer, scene, camera) {
    const P = this.pieces;
    if (!P) { super.onBeforeRender(renderer, scene, camera, this.geometry, this.material); return; }
    const target = renderer.getRenderTarget(), h = target ? target.height : renderer.domElement.height;
    _eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_inv.copy(this.matrixWorld).invert());
    const planes = _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld), camera.coordinateSystem, camera.reversedDepth).planes;
    const perMetre = camera.isPerspectiveCamera ? camera.projectionMatrix.elements[5] * h / 2 / this.faintPx : Infinity, ex = _eye.x, ey = _eye.y, ez = _eye.z;
    const starts = this._multiDrawStarts, counts = this._multiDrawCounts, bytes = this.geometry.index.array.BYTES_PER_ELEMENT;
    let n = 0, end = -1;
    for (let o = 0; o < P.length; o += N) {
      const x = P[o + 2], y = P[o + 3], z = P[o + 4], r = P[o + 5], w = P[o + 6];
      if (w && Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - r > w * perMetre) continue;
      let seen = true;
      for (let p = 0; seen && p < 6; p++) { const q = planes[p], m = q.normal; if (m.x * x + m.y * y + m.z * z + q.constant < -r) seen = false; }
      if (!seen) continue;
      if (P[o] === end) counts[n - 1] += P[o + 1]; else { starts[n] = P[o] * bytes; counts[n] = P[o + 1]; n++; }
      end = P[o] + P[o + 1];
    }
    this._multiDrawCount = n;
    this._multiDrawBytesPerElement = bytes;
  }
}

/** ViewCells where the renderer has multi-draw, else a plain mesh (Firefox, node path). */
export function viewCells(renderer, geometry, material) {
  return renderer?.isWebGLRenderer && renderer.extensions?.has('WEBGL_multi_draw') ? new ViewCells(geometry, material) : new THREE.Mesh(geometry, material);
}

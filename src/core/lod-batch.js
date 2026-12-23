// A BatchedMesh whose instances are drawn in as many triangles as the pass at hand can show: the view takes the coarsest
// copy whose error stays under `errorPx` pixels at the instance's distance, a shadow cascade the coarsest one whose error
// stays under `errorTexels` of its texels. Still one draw call per pass; an instance outside the pass's frustum, or
// smaller than a pixel, is left out (three's own per-instance culling is off: the spheres here are kept, not rebuilt from
// the matrices in every pass). Without coarser copies (addLevels) it draws the full ones.
import * as THREE from 'three';

const _pv = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _eye = new THREE.Vector3(), _ball = new THREE.Sphere(), _all = new THREE.Box3(), _b = new THREE.Box3();

/** The coarsest entry of `levels` ([{ gid, error }], finest first) allowed at `limit` metres of error, else the full copy. */
export function levelFor(levels, limit, full) {
  let gid = full;
  for (const l of levels) { if (l.error > limit) break; gid = l.gid; }
  return gid;
}

export class LodBatch extends THREE.BatchedMesh {
  constructor(maxInstances, maxVertices, maxIndices, material) {
    super(maxInstances, maxVertices, maxIndices, material);
    this.sortObjects = false;
    this.perObjectFrustumCulled = false;
    this.errorPx = 0.4;
    this.errorTexels = 0.5;
    this.smallestPx = 0.7;              // an instance less wide than this is not drawn
    this._full = new Int32Array(maxInstances);
    this._on = new Uint8Array(maxInstances);         // what setVisibleAt asked for
    this._balls = new Float32Array(maxInstances * 4);   // in the batch's own frame
    this._levels = new Map();           // full geometry → { view: [{ gid, error }], shadow: [...], drawn: boolean }
  }
  addInstance(gid) {
    const id = super.addInstance(gid);
    this._full[id] = gid; this._on[id] = 1;
    return id;
  }
  setMatrixAt(id, matrix) {
    super.setMatrixAt(id, matrix);
    this.getBoundingSphereAt(this._full[id], _ball).applyMatrix4(matrix);
    this._balls.set([_ball.center.x, _ball.center.y, _ball.center.z, _ball.radius], id * 4);
    return this;
  }
  setVisibleAt(id, visible) { this._on[id] = visible ? 1 : 0; return this; }
  getVisibleAt(id) { return this._on[id] === 1; }
  computeBoundingSphere() {
    _all.makeEmpty();
    for (let i = 0, B = this._balls; i < this.instanceCount; i++) { _ball.center.fromArray(B, i * 4); _ball.radius = B[i * 4 + 3]; _all.union(_ball.getBoundingBox(_b)); }
    (this.boundingSphere ||= new THREE.Sphere());
    _all.getBoundingSphere(this.boundingSphere);
  }
  /** Coarser copies of a geometry already in the batch: `view` and `shadow`, each [{ error, geo }], finest first. */
  addLevels(sets) {
    let nV = 0, nI = 0;
    for (const s of sets) for (const l of [...s.view, ...s.shadow]) { nV += l.geo.attributes.position.count; nI += l.geo.index.count; }
    if (this.unusedVertexCount < nV || this.unusedIndexCount < nI) this.setGeometrySize(this._maxVertexCount - this.unusedVertexCount + nV, this._maxIndexCount - this.unusedIndexCount + nI);
    const put = (l) => ({ error: l.error, gid: this.addGeometry(l.geo) });
    for (const s of sets) this._levels.set(s.gid, { view: s.view.map(put), shadow: s.shadow.map(put) });
  }

  /** limit(distance² to the eye): metres of error allowed there; small(distance²): the radius below which nothing shows. */
  _choose(camera, kind, perMetre) {
    _inv.copy(this.matrixWorld).invert();
    _eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_inv);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld);
    const planes = _frustum.setFromProjectionMatrix(_pv, camera.coordinateSystem, camera.reversedDepth).planes;
    const B = this._balls, view = kind === 'view', flat = camera.isOrthographicCamera, ex = _eye.x, ey = _eye.y, ez = _eye.z;
    const allowed = (view ? this.errorPx : this.errorTexels) / perMetre, least = view ? this.smallestPx / 2 / perMetre : 0;
    for (let i = 0, k = 0, n = this.instanceCount; i < n; i++, k += 4) {
      let seen = this._on[i] === 1, gid = -1;
      const x = B[k], y = B[k + 1], z = B[k + 2], r = B[k + 3];
      for (let p = 0; seen && p < 6; p++) { const q = planes[p], m = q.normal; if (m.x * x + m.y * y + m.z * z + q.constant < -r) seen = false; }
      if (seen) {
        const d = flat ? 1 : Math.max(0.1, Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - r);
        const full = this._full[i], levels = this._levels.get(full);
        gid = r < least * d ? -1 : levels ? levelFor(levels[kind], allowed * d, full) : full;
        if (gid >= 0) { if (this.getGeometryIdAt(i) !== gid) this.setGeometryIdAt(i, gid); } else seen = false;
      }
      super.setVisibleAt(i, seen);
    }
  }
  onBeforeRender(renderer, scene, camera, geometry, material, group) {
    const target = renderer.getRenderTarget(), h = target ? target.height : renderer.domElement.height;
    this._choose(camera, 'view', camera.projectionMatrix.elements[5] * h / 2);   // (pixels per metre, one metre ahead)
    super.onBeforeRender(renderer, scene, camera, geometry, material, group);
  }
  onBeforeShadow(renderer, object, camera, shadowCamera, geometry, material, group) {
    const target = renderer.getRenderTarget(), h = target ? target.height : 2048;   // (the cascades lie side by side)
    this._choose(shadowCamera, 'shadow', shadowCamera.projectionMatrix.elements[5] * h / 2);
    super.onBeforeShadow(renderer, object, camera, shadowCamera, geometry, material, group);
  }
}

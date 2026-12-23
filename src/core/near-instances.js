// Many small things that nobody can see from afar (light fixtures, fence posts, wires): an InstancedMesh that draws only those
// within `reach` metres of the camera. `all` holds every matrix; near(camera position) copies the ones in reach into the drawn
// buffer when the camera has moved on or something was written to `all` (touched()). None in reach: no draw call.
// `from`: not the nearer ones, which a finer mesh with that reach draws (a few at the seam are drawn by both, none by neither).
import * as THREE from 'three';

const STEP = 0.05;   // of the reach (or of `from`): how far the camera moves before the choice is made again
const WIDE = Math.tan(Math.PI / 6);   // the reaches are for a view 60° high
/** How much farther a camera sees a small thing than the game's usual views: 1, or 2, 4 .. 16 through a long lens (tower, fly-by). */
export function zoomOf(camera) {
  const z = camera.isPerspectiveCamera ? camera.projectionMatrix.elements[5] * WIDE : 1;
  return z < 1.5 ? 1 : Math.min(16, 2 ** Math.ceil(Math.log2(z)));   // (in steps: every new value goes through all the things once)
}

export class NearInstances extends THREE.InstancedMesh {
  constructor(geometry, material, count, reach, from = 0) {
    super(geometry, material, count);
    this.reach = reach; this.from = from;
    this.all = new Float32Array(count * 16);
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boundingSphere = new THREE.Sphere();
    this._at = new THREE.Vector3(Infinity, 0, 0);
    this._scale = 0;
    this.count = 0;
  }
  // (three's constructor writes the identity `count` times, before `all` is there: toArray would then fill a plain array of its
  // own, far from its start, and the engine keeps Matrix4.toArray slow for everything in the game from then on)
  setMatrixAt(i, matrix) { if (this.all) { matrix.toArray(this.all, i * 16); this._scale = 0; } return this; }
  touched() { this._scale = 0; }
  computeBoundingSphere() {}   // (near() keeps it)
  /** x, y, z: the camera in the mesh's own frame (it is neither turned nor scaled); scale: of the reach (graphics preset). */
  near(x, y, z, scale = 1) {
    const reach = this.reach * scale, from = this.from * scale, step = (from || reach) * STEP, at = this._at;
    if (scale === this._scale && (x - at.x) ** 2 + (y - at.y) ** 2 + (z - at.z) ** 2 < step * step) { this.visible = this.count > 0; return; }
    at.set(x, y, z); this._scale = scale;
    const A = this.all, D = this.instanceMatrix.array, far = (reach + step) ** 2, close = from ? (from - step) ** 2 : 0;
    let n = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let o = 0; o < A.length; o += 16) {
      const px = A[o + 12], py = A[o + 13], pz = A[o + 14];
      const d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
      if (d > far || d < close) continue;
      for (let k = 0; k < 16; k++) D[n * 16 + k] = A[o + k];
      n++;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
    }
    this.count = n;
    this.visible = n > 0;
    if (!n) return;
    this.instanceMatrix.clearUpdateRanges(); this.instanceMatrix.addUpdateRange(0, n * 16); this.instanceMatrix.needsUpdate = true;
    this.boundingSphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.boundingSphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 5;   // (5 m: the things themselves)
  }
}

/** `width` m wide things cast no shadow into a cascade with texels four times as wide: that would be a row of loose dots. */
export function thinCaster(mesh, width) {
  let kept = 0;
  mesh.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
    const target = renderer.getRenderTarget(), texels = width * shadowCamera.projectionMatrix.elements[5] * (target ? target.height : 2048) / 2;   // (the cascades lie side by side)
    kept = mesh.count;
    if (texels < 0.25) mesh.count = 0;   // (no instances: no draw call)
  };
  mesh.onAfterShadow = () => { mesh.count = kept; };
}

/** A cylinder standing on the ground: no lid at the bottom, nobody sees it (lid: one on top). */
export function standing(rTop, rBottom, height, sides, lid = true) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, sides).translate(0, height / 2, 0);
  g.setIndex([...g.index.array].slice(0, g.groups[lid ? 2 : 1].start)); g.clearGroups();
  return g;
}

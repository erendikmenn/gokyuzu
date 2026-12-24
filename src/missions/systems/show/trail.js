// The smoke of a figure in the sky: what the display smoke (src/app/smoke.js) leaves for good. That one lives 26 s; a heart
// takes a minute and a half to draw and is looked at from five kilometres above. One mesh with a plain basic material (both
// renderers draw it): two strips crossed along the flown line, so it has a width from every side, a cloudy texture made here.
// A new piece comes in as the display smoke fades out. Written once per piece; only the youngest are touched again (opacity).
import * as THREE from 'three';
import { clamp } from '../../util.js';

const STEP = 32, W = 7.5;              // m between points; half the width
const IN = [5, 20];                    // s: a piece fades in between these ages

function cloud() {
  const w = 256, h = 32, a = new Uint8Array(w * h * 4), g = [];
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (const n of [8, 24, 64]) g.push(Float32Array.from({ length: n * 9 }, rnd));
  const at = (k, u, v) => {            // value noise, whole turns round in u
    const n = g[k].length / 9, x = u * n, y = v * 8, i = Math.floor(x), j = Math.min(7, Math.floor(y)), s = (t) => t * t * (3 - 2 * t), fx = s(x - i), fy = s(y - j), G = g[k], p = (ii, jj) => G[(ii % n) + jj * n];
    return (p(i, j) * (1 - fx) + p(i + 1, j) * fx) * (1 - fy) + (p(i, j + 1) * (1 - fx) + p(i + 1, j + 1) * fx) * fy;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = (y + 0.5) / h, n = 0.5 * at(0, u, v) + 0.3 * at(1, u, v) + 0.2 * at(2, u, v), e = Math.abs(v * 2 - 1);
    a.set([255, 255, 255, 255 * clamp((1 - e * e) * 1.5 - (1 - n) * (0.35 + e), 0, 1)], (y * w + x) * 4);
  }
  const t = new THREE.DataTexture(a, w, h);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** trail.at(x, y, z) sets its origin · trail.add(x, y, z, t, rgb | null) every frame · trail.widen(k) · trail.clear() */
export function createTrail(scene, { points = 1100 } = {}) {
  const N = points, pos = new Float32Array(N * 12), col = new Float32Array(N * 16), uv = new Float32Array(N * 8), idx = [];
  for (let i = 0; i < N - 1; i++) for (const o of [0, 2]) { const a = i * 4 + o, b = a + 4; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const geo = new THREE.BufferGeometry();
  const put = (name, a, n) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, b); return b; };
  const aPos = put('position', pos, 3), aCol = put('color', col, 4), aUv = put('uv', uv, 2);
  geo.setIndex(idx);
  const map = cloud(), mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mission-figure'; mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.castShadow = mesh.receiveShadow = false;
  scene.add(mesh);
  const P = new Float64Array(N * 3), D = new Float32Array(N * 2), born = new Float32Array(N), on = new Uint8Array(N);
  let n = 0, young = 0, len = 0, wide = 1;
  const flush = (a, k, lo, hi) => { a.clearUpdateRanges(); a.addUpdateRange(lo * k, (hi - lo) * k); a.needsUpdate = true; };
  /** The four corners at point i: left and right of the line, above and below it. */
  const corners = (i) => {
    const w = W * wide * (0.85 + 0.3 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.61))), x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], rx = -D[2 * i + 1] * w, rz = D[2 * i] * w;
    pos.set([x - rx, y, z - rz, x + rx, y, z + rz, x, y - w, z, x, y + w, z], 12 * i);
  };
  const t = {
    mesh,
    get count() { return n; },
    light(rgb) { mat.color.setRGB(rgb[0], rgb[1], rgb[2]); },
    at(x, y, z) { mesh.position.set(x, y, z); mesh.updateMatrixWorld(); },
    clear() { n = young = 0; len = 0; wide = 1; geo.setDrawRange(0, 0); },
    /** The aircraft at (x, y, z), t s: rgb the smoke's colour, null none. */
    add(x, y, z, time, rgb) {
      const o = mesh.position, lx = x - o.x, ly = y - o.y, lz = z - o.z;
      const j = n - 1, d = n ? Math.hypot(lx - P[3 * j], ly - P[3 * j + 1], lz - P[3 * j + 2]) : Infinity;
      if (d >= STEP && n < N && (n || rgb)) {
        P[3 * n] = lx; P[3 * n + 1] = ly; P[3 * n + 2] = lz; born[n] = time; on[n] = rgb ? 1 : 0;
        let dx = 0, dz = -1;
        if (n) { const h = Math.hypot(lx - P[3 * j], lz - P[3 * j + 2]) || 1; dx = (lx - P[3 * j]) / h; dz = (lz - P[3 * j + 2]) / h; len += d; }
        D[2 * n] = dx; D[2 * n + 1] = dz;
        if (n === 1) { D[0] = dx; D[1] = dz; corners(0); }
        corners(n);
        const u = len / 260;
        uv.set([u, 0, u, 1, u + 0.37, 0, u + 0.37, 1], 8 * n);
        const c = rgb || WHITE;
        for (let k = 0; k < 4; k++) { const q = 16 * n + 4 * k; col[q] = c[0]; col[q + 1] = c[1]; col[q + 2] = c[2]; col[q + 3] = 0; }
        n++;
        flush(aPos, 3, 4 * Math.max(0, n - 2), 4 * n); flush(aUv, 2, 4 * (n - 1), 4 * n);
        geo.setDrawRange(0, Math.max(0, n - 1) * 12);
      }
      if (young < n) {
        const lo = young;
        for (let i = young; i < n; i++) {
          const k = clamp((time - born[i]) / (IN[1] - IN[0]) - IN[0] / (IN[1] - IN[0]), 0, 1), a = on[i] ? k * 0.9 : 0;
          for (let v = 0; v < 4; v++) col[16 * i + 4 * v + 3] = a;
          if (k >= 1 && i === young) young++;
        }
        flush(aCol, 4, 4 * lo, 4 * n);
      }
    },
    /** For the picture from above: k times as wide, all of it there at once. */
    widen(k) {
      wide = k;
      for (let i = 0; i < n; i++) { corners(i); for (let v = 0; v < 4; v++) col[16 * i + 4 * v + 3] = on[i] ? 0.95 : 0; }
      young = n;
      flush(aPos, 3, 0, 4 * n); flush(aCol, 4, 0, 4 * n);
    },
  };
  t.clear();
  return t;
}
const WHITE = [1, 1, 1];

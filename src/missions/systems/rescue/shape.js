// A small workshop for the rescue missions' own models: tubes through rings, boxes, cones, all with colours at the vertices,
// merged into one mesh each. Metres; y up, forward is -z (like the aircraft).
import * as THREE from 'three';

const _c = new THREE.Color();
const rgb = (hex) => { if (Array.isArray(hex)) return hex; _c.set(hex); return [_c.r, _c.g, _c.b]; };

export function workshop() {
  const pos = [], col = [], ski = [], skw = [], idx = [];
  const vert = (p, c, b) => { pos.push(p[0], p[1], p[2]); col.push(c[0], c[1], c[2]); ski.push(b[0], b[1], 0, 0); skw.push(1 - b[2], b[2], 0, 0); return pos.length / 3 - 1; };
  const w = {
    /** rings: [{ at: [x, y, z], r: [a, b], c (hex or (x, y, z) → hex), bone: [i, j, share of j], up? }], each an ellipse across `axis` ('y' or 'z'); seg corners */
    tube(rings, { seg = 10, axis = 'y', caps = true } = {}) {
      const at = [];
      for (const g of rings) {
        const row = [], b = g.bone || [0, 0, 0];
        for (let i = 0; i < seg; i++) {
          const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = g.sq ? 1 / Math.max(Math.abs(c), Math.abs(s)) * g.sq + (1 - g.sq) : 1;
          const p = axis === 'y' ? [g.at[0] + c * g.r[0] * k, g.at[1], g.at[2] + s * g.r[1] * k] : [g.at[0] + c * g.r[0] * k, g.at[1] + s * g.r[1] * k, g.at[2]];
          row.push(vert(p, rgb(typeof g.c === 'function' ? g.c(p[0] - g.at[0], p[1], p[2] - g.at[2]) : g.c), b));
        }
        at.push(row);
      }
      const up = (axis === 'y' ? rings[rings.length - 1].at[1] > rings[0].at[1] : rings[rings.length - 1].at[2] < rings[0].at[2]);
      const tri = (a, b, c) => (up ? idx.push(a, b, c) : idx.push(a, c, b));
      for (let k = 0; k + 1 < at.length; k++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, A = at[k][i], B = at[k][j], C = at[k + 1][i], D = at[k + 1][j]; tri(A, C, B); tri(B, C, D); }
      if (caps) for (const [k, s] of [[0, 1], [at.length - 1, -1]]) {
        const g = rings[k], m = vert(g.at, rgb(typeof g.c === 'function' ? g.c(0, g.at[1], 0) : g.c), g.bone || [0, 0, 0]);
        for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; if (s > 0) tri(m, at[k][i], at[k][j]); else tri(m, at[k][j], at[k][i]); }
      }
      return w;
    },
    /** A box, its corners sharp. m: a Matrix4 to place it. */
    box(cx, cy, cz, sx, sy, sz, c, { bone = [0, 0, 0], m = null, top = 1, topz = top } = {}) {
      const C = rgb(c), v = new THREE.Vector3();
      for (const [n, u, r] of [[[1, 0, 0], [0, 1, 0], [0, 0, -1]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, -1], [1, 0, 0]], [[0, -1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [1, 0, 0]], [[0, 0, -1], [0, 1, 0], [-1, 0, 0]]]) {
        const q = [];
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = [0, 1, 2].map((k) => n[k] + r[k] * a + u[k] * b), t = p[1] > 0 ? [top, topz] : [1, 1];
          v.set(cx + p[0] * sx / 2 * t[0], cy + p[1] * sy / 2, cz + p[2] * sz / 2 * t[1]); if (m) v.applyMatrix4(m);
          q.push(vert([v.x, v.y, v.z], C, bone));
        }
        idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      }
      return w;
    },
    /** A flat triangle fan or strip given by points (both faces are the material's business). */
    poly(points, c, bone = [0, 0, 0]) { const C = rgb(c), q = points.map((p) => vert(p, C, bone)); for (let i = 1; i + 1 < q.length; i++) idx.push(q[0], q[i], q[i + 1]); return w; },
    build({ skin = false } = {}) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      if (skin) { g.setAttribute('skinIndex', new THREE.Float32BufferAttribute(ski, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skw, 4)); }
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      return g;
    },
  };
  return w;
}

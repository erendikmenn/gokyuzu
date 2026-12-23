// Runway paint drawn in pieces (src/core/view-cells.js).
import * as THREE from 'three';
import { cutCells, ViewCells, viewCells } from '../src/core/view-cells.js';
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${ok ? '' : more}`); };
const run = (g) => { let s = g.next(), n = 0; while (!s.done) { n++; s = g.next(); } return { ...s.value, yields: n }; };

// a field: rows of taxi lines (0.15 m), stripes (1.8 m), and red fields laid over some of the lines
const P = [], I = [], K = [];
const quad = (x, z, w, l, kind) => { const b = P.length / 3; P.push(x, 0, z, x + w, 0, z, x + w, 0, z + l, x, 0, z + l); I.push(b, b + 2, b + 1, b, b + 3, b + 2); K.push(kind, kind, kind, kind); };
for (let r = 0; r < 40; r++) for (let s = 0; s < 60; s++) quad(r * 50, s * 40, 0.15, 40, 1);
for (let r = 0; r < 30; r++) quad(r * 60 + 5, 1200, 1.8, 30, 0);
for (let r = 0; r < 40; r += 4) { quad(r * 50 - 2, 700, 4, 3, 3); quad(r * 50 - 0.5, 701, 1, 1, 0); }   // red over yellow, white over red
const pos = Float32Array.from(P), idx = Uint16Array.from(I), kind = (v) => K[v];
const { index, pieces, yields } = run(cutCells(pos, idx, kind, 500));
const tri = (A) => { const s = []; for (let t = 0; t < A.length; t += 3) s.push(`${A[t]},${A[t + 1]},${A[t + 2]}`); return s; };
const was = tri(idx), now = tri(index), at = new Map(now.map((t, i) => [t, i]));
check('every triangle once, in pieces without gaps', [...was].sort().join() === [...now].sort().join() && pieces.length % 7 === 0 && (() => { let e = 0; for (let o = 0; o < pieces.length; o += 7) { if (pieces[o] !== e) return false; e += pieces[o + 1]; } return e === idx.length; })());
{
  let turned = 0, over = 0; const box = (t) => { const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]].map((k) => [P[k * 3], P[k * 3 + 2]]); return [Math.min(...v.map((q) => q[0])), Math.max(...v.map((q) => q[0])), Math.min(...v.map((q) => q[1])), Math.max(...v.map((q) => q[1]))]; };
  const B = was.map((_, t) => box(t)), top = was.map((_, t) => t).filter((t) => K[I[t * 3]] !== 1);
  for (const b of top) for (let a = 0; a < b; a++) { const p = B[a], q = B[b]; if (K[I[a * 3]] === K[I[b * 3]] || p[0] > q[1] || q[0] > p[1] || p[2] > q[3] || q[2] > p[3]) continue; over++; if (at.get(was[a]) > at.get(was[b])) turned++; }
  check('paint over other paint stays over it', over > 40 && turned === 0, `${turned} of ${over}`);
}
{
  let loose = 0, wrong = 0;
  for (let o = 0; o < pieces.length; o += 7) for (let i = pieces[o]; i < pieces[o] + pieces[o + 1]; i++) {
    const v = index[i] * 3; if (Math.hypot(pos[v] - pieces[o + 2], pos[v + 1] - pieces[o + 3], pos[v + 2] - pieces[o + 4]) > pieces[o + 5] + 1e-3) loose++;
    if (pieces[o + 6] && Math.abs(pieces[o + 6] - 0.2) < 1e-6 && K[index[i]] !== 1) wrong++;
  }
  check('the ball of a piece holds it, narrow pieces hold only narrow paint; a look at the clock every 256 triangles', loose === 0 && wrong === 0 && yields >= 3 * was.length / 256 - 3, `${loose} ${wrong} ${yields}`);
}
// the mesh: whole until cut, then what the camera needs
const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); geo.setIndex(new THREE.BufferAttribute(idx.slice(), 1)); geo.computeBoundingSphere();
const m = new ViewCells(geo, new THREE.MeshBasicMaterial()), renderer = { getRenderTarget: () => null, domElement: { height: 900 } };
const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 80000);
const drawn = (x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); m.updateMatrixWorld(); m.onBeforeRender(renderer, null, cam); const l = []; for (let i = 0; i < m._multiDrawCount; i++) l.push([m._multiDrawStarts[i] / 2, m._multiDrawCounts[i]]); return l; };
const sum = (l) => l.reduce((a, r) => a + r[1], 0) / 3;
check('drawn whole before the cut, the attributes are the ones given', sum(drawn(1000, 5, 1200, 1000, 0, 3000)) === was.length && m.geometry.attributes.position === geo.attributes.position && m.boundingSphere === geo.boundingSphere);
let pauses = 0; await m.cut(kind, async () => { pauses++; }, 0);
{ const fresh = new ViewCells(geo.clone(), m.material); await fresh.cut(kind); check('cut before its first frame: the table of instances still reaches the GPU', fresh._indirectTexture.version > 0 && fresh._matricesTexture.version > 0 && fresh._indirectTexture.image.data.every((v) => v === 0)); }
const all = drawn(1000, 1500, 1200, 1001, 0, 1200), ahead = drawn(1000, 5, 1200, 1000, 0, 3000), far = drawn(1000, 3500, 1200, 1001, 0, 1200), away = drawn(1000, 5, -5000, 1000, 0, -9000);
check('after it: all from above, half looking along the field, no narrow line from afar, nothing looking away', pauses >= 3 * was.length / 256 - 3 && sum(all) === was.length && sum(ahead) < was.length * 0.62 && sum(ahead) > was.length * 0.3 && sum(far) < was.length * 0.2 && sum(far) >= 100 && away.length === 0, JSON.stringify([pauses, was.length, sum(all), sum(ahead), sum(far), away.length]));
{
  // no triangle in view is missing, whatever the camera
  let lost = 0; const pv = new THREE.Matrix4(), f = new THREE.Frustum(), q = new THREE.Vector3(); m.faintPx = 1e-9;
  for (let k = 0; k < 40; k++) { const l = drawn(k * 53 % 2000, 5 + k * 9, k * 131 % 2400, k * 97 % 2000, 0, k * 211 % 2400), on = new Uint8Array(index.length); for (const [s, n] of l) on.fill(1, s, s + n);
    f.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const J = m.geometry.index.array; for (let i = 0; i < J.length; i++) if (!on[i] && f.containsPoint(q.fromArray(pos, J[i] * 3))) lost++; }
  check('no vertex in view is left out', lost === 0, `${lost}`);
}
check('a plain mesh without multi-draw', viewCells(undefined, geo, m.material).isBatchedMesh !== true && viewCells({ isWebGLRenderer: true, extensions: { has: () => false } }, geo, m.material).isBatchedMesh !== true && viewCells({ isWebGLRenderer: true, extensions: { has: () => true } }, geo, m.material).isBatchedMesh === true);

console.log(`\nview-cells: ${bad ? bad + ' failed' : 'all passed'}`); process.exit(bad ? 1 : 0);

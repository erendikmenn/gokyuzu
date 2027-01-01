// Takes single parts out of a mesh they share with others, and puts them back: a drop tank merged with the pylons, a missile's
// nozzle merged with the airframe's trim (the asset builds join what has one material). Used where a load or a bare aircraft must
// not show what its model was built with: src/weapons/hang.js, livery.js. The files stay as they are.
//
//   cutParts(mesh, [{ box: [[x, y, z], [x, y, z]], below?, above? }])   an empty list, or null: the whole mesh again
//
// A part = triangles that hang together. It goes when it lies inside a box (the mesh's own frame) and, with below / above, when
// it reaches under / over that height (a small plate of the wing may lie in a tank's box, but does not reach as low). A box of null: the
// whole mesh. Work is done once for each different list; the vertices are shared, only the index is new.
import * as THREE from 'three';

/** Which part each triangle belongs to: { of: Uint32Array, boxes: Map(part → [x0, y0, z0, x1, y1, z1]) }. */
function partsOf(geometry) {
  const P = geometry.attributes.position, I = geometry.index, n = I ? I.count : P.count, at = (i) => (I ? I.getX(i) : i);
  const weld = new Map(), id = new Uint32Array(P.count), up = [];
  const root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < P.count; i++) {      // (the same point has several vertices where normals or colours change)
    const k = `${Math.round(P.getX(i) * 4000)},${Math.round(P.getY(i) * 4000)},${Math.round(P.getZ(i) * 4000)}`;
    let w = weld.get(k);
    if (w === undefined) { w = up.length; weld.set(k, w); up.push(w); }
    id[i] = w;
  }
  for (let t = 0; t < n; t += 3) { const a = root(id[at(t)]); up[root(id[at(t + 1)])] = a; up[root(id[at(t + 2)])] = a; }
  const of = new Uint32Array(n / 3), boxes = new Map();
  for (let t = 0; t < n; t += 3) {
    const r = of[t / 3] = root(id[at(t)]);
    let b = boxes.get(r);
    if (!b) boxes.set(r, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let k = 0; k < 3; k++) for (let c = 0, v = at(t + k); c < 3; c++) { const x = P.getComponent(v, c); if (x < b[c]) b[c] = x; if (x > b[3 + c]) b[3 + c] = x; }
  }
  return { of, boxes };
}

const inside = (b, { box, below, above }) => !box || (box[0].every((x, i) => b[i] >= x) && box[1].every((x, i) => b[3 + i] <= x) && (below === undefined || b[1] < below) && (above === undefined || b[4] > above));

export function cutParts(mesh, cuts) {
  if (!mesh?.isMesh || !(mesh.userData.whole ?? mesh.geometry).attributes.position) return false;   // (a stand-in's nodes are empty)
  const u = mesh.userData;
  if (!cuts?.length) { if (u.whole) mesh.geometry = u.whole; return true; }
  const whole = u.whole ??= mesh.geometry, key = JSON.stringify(cuts), made = u.cut ??= new Map();
  if (!made.has(key)) {
    const g = new THREE.BufferGeometry(), I = whole.index, keep = [];
    for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, a);
    if (cuts.every((c) => c.box)) {
      const { of, boxes } = partsOf(whole), gone = new Set();
      for (const [part, b] of boxes) if (cuts.some((c) => inside(b, c))) gone.add(part);
      for (let t = 0; t < of.length; t++) if (!gone.has(of[t])) for (let k = 0; k < 3; k++) keep.push(I ? I.getX(3 * t + k) : 3 * t + k);
    }
    g.setIndex(keep);
    g.boundingBox = whole.boundingBox; g.boundingSphere = whole.boundingSphere;
    made.set(key, g);
  }
  mesh.geometry = made.get(key);
  return true;
}

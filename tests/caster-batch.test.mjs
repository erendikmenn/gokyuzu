// Shadow casters without the triangles that leave no mark (src/core/caster-batch.js): the same shadow, fewer triangles.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CasterBatch, casterProxy, cutCasters, facesAway, shadowReaches, widerSides } from '../src/core/caster-batch.js';

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// a town: boxes turned any way, some with a gabled roof (a squashed cone of four sides), one ball (every direction)
const town = [];
for (let k = 0; k < 120; k++) {
  const w = 6 + rnd() * 20, h = 4 + rnd() * 40, d = 6 + rnd() * 20, M = new THREE.Matrix4().makeRotationY(rnd() * 7).setPosition(rnd() * 480, h / 2, rnd() * 480);
  town.push(new THREE.BoxGeometry(w, h, d).applyMatrix4(M));
  if (k % 3 === 0) town.push(new THREE.ConeGeometry(w * 0.7, 4, 4).toNonIndexed().applyMatrix4(M.clone().setPosition(M.elements[12], h + 2, M.elements[14])));
}
town.push(new THREE.SphereGeometry(12, 24, 16).translate(240, 40, 240));
for (const g of town) { g.deleteAttribute('uv'); g.deleteAttribute('normal'); if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); }
const geo = mergeGeometries(town), P = geo.attributes.position.array, I = geo.index.array;
const key = (ix, i) => [ix[i], ix[i + 1], ix[i + 2]].join();
const area = (ix, i) => { const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(P, ix[i + k] * 3)); return b.sub(a).cross(c.sub(a)); };

for (const cell of [0, 150]) {
  const { index, pieces } = cutCasters(P, I, cell);
  const all = new Set(); for (let i = 0; i < I.length; i += 3) if (area(I, i).length() > 0) all.add(key(I, i));
  const got = new Set(); for (let i = 0; i < index.length; i += 3) got.add(key(index, i));
  assert.deepEqual(got, all, 'every triangle with an area is there, its winding kept');
  assert.equal(index.length, all.size * 3, 'once');
  let next = 0; for (let o = 0; o < pieces.length; o += 12) { assert.equal(pieces[o], next); next += pieces[o + 1]; }
  assert.equal(next, index.length, 'the pieces cover the index without a gap');
  let out = 0, whole = 0;
  for (let s = 0; s < 40; s++) {   // whatever the sun: a triangle that turns its back to it is never in a piece left out
    const L = new THREE.Vector3(rnd() - 0.5, rnd() * 0.8 + 0.01, rnd() - 0.5).normalize();
    let left = 0, backs = 0, kept = 0;
    for (let o = 0; o < pieces.length; o += 12) {
      const on = facesAway(pieces, o, L.x, L.y, L.z);
      for (let i = pieces[o]; i < pieces[o] + pieces[o + 1]; i += 3) {
        const back = area(index, i).normalize().dot(L) < 0;
        backs += back; if (on) kept++; else { left++; assert.ok(!back, 'a back face was left out'); }
      }
    }
    out += left; whole += left + kept;
    assert.ok(kept >= backs);
  }
  assert.ok(out > whole * 0.3, `a good part is left out: ${out} of ${whole}`);
}

// ---- which shadows can reach the view
const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 20000);
cam.position.set(100, 50, 200); cam.lookAt(100, 40, -800); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
const sides = widerSides(cam);
const low = new THREE.Vector3(1, 0.3, 0).normalize();
const reach = (x, y, z, fall = 700, l = low) => shadowReaches(sides, x, y, z, 20, l.x, l.y, l.z, fall);
assert.ok(reach(100, 10, -500), 'in the view');
assert.ok(!reach(100, 10, 700), 'behind the camera, the sun abeam');
assert.ok(reach(1500, 10, -500, 900), 'right of the view, its shadow falls into it');
assert.ok(!reach(-1500, 10, -500, 900), 'left of the view, its shadow falls away from it');
assert.ok(!reach(1500, 10, -500, 100), 'too low for its shadow to get there');
assert.ok(reach(100, 10, 700, 900, new THREE.Vector3(0, 0.3, 1).normalize()), 'behind the camera with the sun behind it');
// turning by up to the margin until the far cascade is drawn again: what comes into the view was there already
for (const turn of [-13, 13]) {
  const c2 = cam.clone(); c2.rotateY(turn * Math.PI / 180); c2.updateMatrixWorld();
  const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c2.projectionMatrix, c2.matrixWorldInverse));
  for (let k = 0; k < 4000; k++) { const p = new THREE.Vector3(rnd() * 4000 - 2000, 40 + rnd() * 5, rnd() * 4000 - 2000); if (f.containsPoint(p)) assert.ok(shadowReaches(sides, p.x, p.y, p.z, 1, 0, 1, 0, 1), `turned ${turn}: ${p.toArray()}`); }
}

// ---- the batch: one draw list per cascade
const renderer = { shadowMap: { render() {} } };
const { index, pieces } = cutCasters(P, I), g = new THREE.BufferGeometry();
g.setAttribute('position', geo.attributes.position); g.setIndex(new THREE.BufferAttribute(index, 1));
const b = new CasterBatch(8, geo.attributes.position.count * 3, I.length * 3, renderer, THREE.BackSide), tiles = [];
for (const [x, z] of [[-140, -900], [-140, 900], [9000, -900]]) { const gid = b.addGeometry(g), iid = b.addInstance(gid); b.setMatrixAt(iid, new THREE.Matrix4().makeTranslation(x, 0, z)); b.setPieces(iid, gid, pieces); tiles.push({ iid, gid }); }
assert.equal(b.intersectsFrustum(), false, 'never in the view');
const sun = new THREE.OrthographicCamera(-1900, 1900, 1900, -1900, 1, 9000);
sun.position.copy(low).multiplyScalar(4000).add(new THREE.Vector3(100, 0, -800)); sun.lookAt(100, 0, -800); sun.updateMatrixWorld(); sun.updateProjectionMatrix();
b.onBeforeShadow(renderer, b, cam, sun);
const ranges = () => Array.from({ length: b._multiDrawCount }, (_, k) => [b._multiDrawStarts[k] / b.geometry.index.array.BYTES_PER_ELEMENT, b._multiDrawCounts[k], b._indirectTexture.image.data[k]]);
const first = ranges();
assert.ok(first.length > 0 && first.length <= 4, `few ranges: ${first.length}`);
assert.ok(first.every(([, , iid]) => iid === tiles[0].iid), 'only the tile ahead: the one behind the camera and the one outside the box are left out');
assert.ok(b.stats.drawn < b.stats.all / 3 * 0.8, `${b.stats.drawn} of ${b.stats.all / 3}`);
const r0 = b.getGeometryRangeAt(tiles[0].gid);
assert.ok(first.every(([s, c]) => s >= r0.start && s + c <= r0.start + r0.count && c % 3 === 0));
b.setVisibleAt(tiles[0].iid, false); b.onBeforeShadow(renderer, b, cam, sun);
assert.equal(b._multiDrawCount, 0, 'hidden tiles cast nothing');
b.setVisibleAt(tiles[0].iid, true); b.deleteInstance(tiles[1].iid);
b.onBeforeShadow(renderer, b, cam, sun);
assert.deepEqual(ranges(), first);
// a part of the batch without a shown tile in the cascade is not drawn at all (city.js keeps the tiles in several parts)
{
  const box = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)), r2 = { shadowMap: { render() { out = part.intersectsFrustum(box); } } };
  let out = null;
  const part = new CasterBatch(8, geo.attributes.position.count * 3, I.length * 3, r2, THREE.BackSide), add = (x, z) => { const gid = part.addGeometry(g), iid = part.addInstance(gid); part.setMatrixAt(iid, new THREE.Matrix4().makeTranslation(x, 0, z)); part.setPieces(iid, gid, pieces); return iid; };
  const inside = () => { r2.shadowMap.render(); return out; };
  assert.equal(inside(), false, 'an empty part');
  add(9000, -900); assert.equal(inside(), false, 'its only tile lies outside');
  const t = add(-140, -900); assert.equal(inside(), true);
  part.setVisibleAt(t, false); assert.equal(inside(), false, 'hidden');
  part.setVisibleAt(t, true); part.deleteInstance(t); assert.equal(inside(), false, 'unloaded');
  assert.equal(part.intersectsFrustum(box), false, 'never in the view');
}
const both = new CasterBatch(1, geo.attributes.position.count, I.length, renderer, THREE.DoubleSide), gb = both.addGeometry(g), ib = both.addInstance(gb);
both.setMatrixAt(ib, new THREE.Matrix4().makeTranslation(-140, 0, -900)); both.setPieces(ib, gb, pieces); both.onBeforeShadow(renderer, both, cam, sun);
assert.equal(both._multiDrawCounts[0], index.length, 'two-sided casters: every triangle, in one range');

// ---- a wide caster: its own cells, positions shared with whoever moves it
renderer.extensions = { has: (n) => n === 'WEBGL_multi_draw' };
const wide = new THREE.BufferGeometry(); wide.setAttribute('position', geo.attributes.position.clone()); wide.setIndex(geo.index.clone()); wide.computeBoundingSphere();
const px = casterProxy(renderer, wide, THREE.DoubleSide, 120), at = wide.attributes.position;
assert.equal(px.geometry.attributes.position, at, 'the buildings are moved by writing to the source');
px.recut();
const close = new THREE.OrthographicCamera(-60, 60, 60, -60, 1, 9000);
close.position.set(240, 4000, 240); close.lookAt(240, 0, 240); close.updateMatrixWorld(); close.updateProjectionMatrix();
const over = new THREE.PerspectiveCamera(60, 1, 0.5, 5000); over.position.set(240, 900, 240); over.lookAt(240, 0, 240); over.updateMatrixWorld(); over.updateProjectionMatrix();
px.onBeforeShadow(renderer, px, over, close);
assert.ok(px.stats.drawn > 0 && px.stats.drawn < px.stats.all * 0.8, `a narrow cascade: the cells it touches (${px.stats.drawn} of ${px.stats.all})`);
const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(close.projectionMatrix, close.matrixWorldInverse));
assert.equal(px.intersectsFrustum(f), false, 'outside the shadow pass: never');
let seen = null;
{ const r2 = { shadowMap: { render() { seen = [p2.intersectsFrustum(f), (wide.boundingSphere.center.x += 9000, p2.intersectsFrustum(f))]; } }, extensions: renderer.extensions }; const p2 = casterProxy(r2, wide, THREE.DoubleSide); r2.shadowMap.render(); }
assert.deepEqual(seen, [true, false], 'in it: where the caster is now');
assert.ok(new THREE.Group().add(px).clone().children[0].userData.shadowProxy, 'a copied model gets a stand-in, not a second set of buffers');
assert.equal(casterProxy({ shadowMap: { render() {} }, extensions: { has: () => false } }, wide, THREE.BackSide).isBatchedMesh, undefined, 'no multi-draw: the plain proxy');
assert.equal(casterProxy({ isWebGPURenderer: true, shadowMap: {} }, wide, THREE.BackSide), null);
console.log('caster-batch: tamam');

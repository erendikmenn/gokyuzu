// Props drawn in as many triangles as the pass can show (src/core/lod-batch.js, src/core/simplify.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LodBatch, levelFor } from '../src/core/lod-batch.js';
import { coarser, loadSimplifier, lostVertices, strays } from '../src/core/simplify.js';
import { addPropLevels } from '../src/world-sf/airports_props.js';

const S = await loadSimplifier();
assert.ok(S, 'the simplifier runs here');
const coloured = (g, r, gr, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 4); for (let i = 0; i < n; i++) c.set([r, gr, b, 1], i * 4); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g; };
const tris = (g) => g.index.count / 3;

// ---- coarser copies: fewer triangles, inside the error, the mean colour kept
const hull = mergeGeometries([coloured(new THREE.SphereGeometry(10, 48, 32), 0.9, 0.9, 0.9), coloured(new THREE.TorusGeometry(10, 0.05, 8, 64), 0.05, 0.05, 0.1)]);
const view = await coarser(S, hull, [0.05, 0.15, 0.4]), shadow = await coarser(S, hull, [0.1, 0.25, 0.45], { shadow: true });
assert.ok(view.length >= 2 && shadow.length >= 2);
for (const levels of [view, shadow]) for (let i = 0; i < levels.length; i++) assert.ok(tris(levels[i].geo) <= (i ? tris(levels[i - 1].geo) : tris(hull)) * 0.9, 'every level saves something');
assert.ok(tris(view.at(-1).geo) < tris(hull) / 4);
for (const { geo, error } of view) {
  assert.deepEqual(Object.keys(geo.attributes).sort(), ['color', 'normal', 'position']);
  assert.ok(Math.max(...geo.index.array) === geo.attributes.position.count - 1, 'no vertex is carried along unused');
  geo.computeBoundingBox();
  assert.ok(Math.abs(geo.boundingBox.max.y - 10) <= error * 2, `the silhouette stays: ${geo.boundingBox.max.y}`);
}
assert.deepEqual(await coarser(S, coloured(new THREE.BoxGeometry(3, 3, 0.3), 1, 0, 0), [0.4]), [], 'a simple part (a tail fin) is left alone');
const mast = coloured(new THREE.CylinderGeometry(0.15, 0.15, 25, 16, 6), 0.5, 0.5, 0.5);
assert.ok((await coarser(S, mast, [0.4])).every(({ geo }) => { geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3()); return s.x > 0.15 && s.y > 24; }), 'a thin mast never collapses into nothing');

// ---- what hangs on it or lies beside it stays: a thin winglet, a wheel (the simplifier alone lets go of both)
{
  const part = (w, h, d, x, y, z) => coloured(new THREE.BoxGeometry(w, h, d, 6, 6, 6).translate(x, y, z), 0.9, 0.9, 0.9);
  const wheel = coloured(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 24).rotateZ(Math.PI / 2).translate(0, -2.2, 0), 0.1, 0.1, 0.1);
  const plane = mergeGeometries([part(4, 4, 30, 0, 0, 0), part(30, 0.3, 4, 0, 0, 0), part(0.12, 2.4, 1.2, 15, 1.3, 0), part(0.12, 2.4, 1.2, -15, 1.3, 0), wheel]);
  const P = plane.attributes.position.array, every = [...Array(P.length / 3).keys()];
  for (const opts of [{}, { shadow: true }]) {
    const levels = await coarser(S, plane, [0.15, 0.4], opts);
    assert.ok(levels.length && tris(levels.at(-1).geo) < tris(plane) / 4, `${levels.map((l) => tris(l.geo))} of ${tris(plane)}`);
    for (const { error, geo } of levels) {
      const n = geo.attributes.position.count, all = new Float32Array(P.length + n * 3);
      all.set(P); all.set(geo.attributes.position.array, P.length);
      assert.deepEqual(lostVertices(all, every, geo.index.array.map((i) => i + P.length / 3), error * (opts.shadow ? 1.501 : 1.001)), [], `nothing farther than allowed from the ${error} m copy`);
    }
  }
  assert.deepEqual(lostVertices(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0.2, 0.2, 3, 0.2, 0.2, 0.1]), [3, 4], [0, 1, 2], 0.5), [[3, 3]]);
}

// ---- and nothing is filled in: no copy covers ground the original leaves free (a parked airliner's wing shadow grew by
// 0.9 m where the root of the wing was filled in)
{
  const P = new Float32Array([0, 0, 0, 10, 0, 0, 10, 1, 0, 1, 1, 0, 1, 10, 0, 0, 10, 0]), L = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5], twin = [0, 1, 2, 3, 4, 5];   // an L of two bars
  assert.equal(await strays(P, L, L, twin, 0.2, 0.5), false);
  assert.equal(await strays(P, [0, 1, 2, 0, 2, 4, 0, 4, 5], L, twin, 0.2, 0.5), true, 'the corner of the L filled in');
  assert.equal(await strays(P, [0, 1, 2, 0, 2, 4, 0, 4, 5], L, twin, 5, 0.5), false, 'within the limit');
  const wing = new THREE.Shape([[0, 0], [2, 0], [2.6, 3], [4, 5], [18, 9], [18, 11], [4, 9], [2, 10], [0, 10]].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = coloured(new THREE.ExtrudeGeometry(wing, { depth: 0.4, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.1, bevelSegments: 6, curveSegments: 4 }), 1, 1, 1);
  g.setIndex([...Array(g.attributes.position.count).keys()]);
  const Q = g.attributes.position.array, same = S.generatePositionRemap(Q, 3), I = Array.from(g.index.array);
  for (const { error, geo } of await coarser(S, g, [0.1, 0.25, 0.45], { shadow: true })) {
    const n = Q.length / 3, all = new Float32Array(Q.length + geo.attributes.position.array.length); all.set(Q); all.set(geo.attributes.position.array, Q.length);
    assert.equal(await strays(all, Array.from(geo.index.array, (i) => i + n), I, [...same, ...Array.from({ length: all.length / 3 - n }, (_, i) => n + i)], error * 1.5, error), false, `the ${error} m copy stays on the wing`);
  }
}

// ---- the choice by error
const L = [{ gid: 1, error: 0.05 }, { gid: 2, error: 0.15 }, { gid: 3, error: 0.4 }];
assert.deepEqual([0.01, 0.05, 0.1, 0.2, 5].map((e) => levelFor(L, e, 0)), [0, 1, 1, 2, 3]);

// ---- the batch: per pass its own geometry, one draw list, what the airport hides stays hidden
const b = new LodBatch(4, hull.attributes.position.count, hull.index.count, new THREE.MeshStandardMaterial());
const gid = b.addGeometry(hull), ids = [-50, -2000, -2200, 500].map((z) => { const i = b.addInstance(gid); b.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, z)); return i; });
b.computeBoundingSphere();
assert.ok(b.boundingSphere.containsPoint(new THREE.Vector3(0, 0, -2209)) && b.boundingSphere.containsPoint(new THREE.Vector3(0, 0, 509)));
const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);
cam.updateMatrixWorld();
const renderer = { domElement: { height: 900 }, target: null, getRenderTarget() { return this.target; } };
const drawn = () => Array.from(b._multiDrawCounts.slice(0, b._multiDrawCount), (n) => n / 3);
const look = () => { b.onBeforeRender(renderer, null, cam, b.geometry, b.material); return drawn(); };
assert.deepEqual(look(), [tris(hull), tris(hull), tris(hull)], 'without levels everything in the view is drawn in full; behind the camera nothing');
b.addLevels([{ gid, view, shadow }]);
assert.deepEqual(look(), [tris(hull), tris(view.at(-1).geo), tris(view.at(-1).geo)]);
b.setVisibleAt(ids[1], false);
assert.equal(b.getVisibleAt(ids[1]), false);
assert.deepEqual(look(), [tris(hull), tris(view.at(-1).geo)]);
b.smallestPx = 40;   // 20 m at 2.2 km: 9 px
assert.deepEqual(look(), [tris(hull)]);
b.smallestPx = 0.7;
// a cascade of 0.25 m per texel, one of 1 m per texel
const sun = (half, z) => { const c = new THREE.OrthographicCamera(-half, half, half, -half, 1, 6000); c.position.set(0, 3000, z); c.lookAt(0, 0, z); c.updateMatrixWorld(); return c; };
renderer.target = { height: 4096 };
const cast = (c) => { b.onBeforeShadow(renderer, b, cam, c, b.geometry, b.material); return drawn(); };
assert.deepEqual(cast(sun(2048, -1000)), Array(3).fill(tris(shadow.at(-1).geo)), 'a coarse cascade: the coarsest copy, also of what stands behind the camera');
const fine = shadow.filter((l) => l.error <= 0.125).at(-1);
b.setVisibleAt(ids[1], true);
assert.deepEqual(cast(sun(512, -400)), [tris(fine.geo)], 'a fine cascade: the finer copy, and only what lies in it');
renderer.target = null;
assert.deepEqual(look(), [tris(hull), tris(view.at(-1).geo), tris(view.at(-1).geo)], 'the view has its own again');
// ---- a field unloaded while its copies are made: its batch gets nothing more; the copies already there serve the next field
{
  const part = { g: hull, gid: 0, pt: {} }, got = [], props = () => ({ batch: { addLevels: (sets) => got.push(sets) }, parts: [part] });
  let gone = false;
  const pause = async () => { if (gone) throw new Error('unloaded'); };
  await addPropLevels(props(), pause);
  assert.equal(got.length, 1); assert.ok(got[0][0].view.length && got[0][0].shadow.length);
  gone = true;
  await assert.rejects(addPropLevels(props(), pause), /unloaded/);
  assert.equal(got.length, 1);
}
console.log('lod-batch: tamam');

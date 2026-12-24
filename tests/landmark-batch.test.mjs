// The far batch of the landmarks (src/world-sf/landmark-batch.js): every far mesh keeps its own data, place and visibility in
// the shared draw, also after the buffers have grown and after a terrain re-snap; no batch without WEBGL_multi_draw.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFarBatch, farBatchSupported } from '../src/world-sf/landmark-batch.js';
import { collapseLod, StandingGroup } from '../src/world-sf/landmarks.js';

const gl = { extensions: { has: (n) => n === 'WEBGL_multi_draw' } };
assert.equal(farBatchSupported(gl, ''), true);
assert.equal(farBatchSupported(gl, '?lmbatch=0'), false);
assert.equal(farBatchSupported({ extensions: { has: () => false } }, ''), false, 'no multi-draw: one call per building as before');
assert.equal(farBatchSupported({ ...gl, isWebGPURenderer: true }, ''), false);
assert.equal(farBatchSupported(null, ''), false);

const building = (k, anchored) => {
  const holder = new THREE.Group();
  const g = new THREE.BoxGeometry(10 + k, 20 + k, 8, 1 + (k % 3), 2, 1);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.2 + k / 100), 3));
  if (anchored) g.setAttribute('_anchor', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  holder.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, name: 'flat' })));
  collapseLod(holder, null, 1);
  return holder.children[0];
};
const root = new THREE.Group();
let made = 0;
const batch = createFarBatch(root, (side) => { made++; return new THREE.MeshStandardMaterial({ side }); }, { vertices: 1 << 13, instances: 2 });
const N = 40, meshes = [];
for (let k = 0; k < N; k++) {
  const m = building(k, k % 2 === 0), group = new THREE.Group();
  assert.ok(m.userData.lmFar, 'a single untextured mesh joins too');
  group.position.set(k * 100, k, -k * 50); group.rotation.y = k / 7;
  group.add(m); group.updateMatrixWorld(true);
  const was = { P: m.geometry.attributes.position.array.slice(), I: m.geometry.index.array.slice() };
  batch.add(m); meshes.push({ m, group, was });
}
assert.equal(root.children.length, 1); assert.equal(made, 1, 'one mesh, one material');
const b = root.children[0];
const heights = (h) => { const r = b.getGeometryRangeAt(h.geo), P = b.geometry.attributes.position; return Array.from({ length: r.vertexCount }, (_, i) => P.getY(r.vertexStart + i)); };
const check = () => meshes.forEach(({ m, group, was }) => {
  const own = !!m.geometry.attributes._anchor, h = batch.handle(m), P = own ? m.geometry.attributes.position : new THREE.BufferAttribute(was.P, 3), r = b.getGeometryRangeAt(h.geo);
  assert.deepEqual(Object.keys(m.geometry.attributes).sort(), own ? ['_anchor', 'normal', 'position'] : ['normal', 'position'], 'the mesh keeps only what follows the terrain'); assert.ok(own || !m.geometry.attributes.position.count);
  assert.equal(m.geometry.attributes.normal.count, 0, 'no normals of its own, but the attribute: without it three links the shared material flat-shaded, for the near buildings too');
  assert.equal(m.visible, false, 'never drawn twice');
  assert.equal(r.vertexCount, P.count);
  assert.deepEqual(heights(h), Array.from({ length: P.count }, (_, i) => P.getY(i)));
  for (let i = 0; i < r.indexCount; i++) assert.equal(b.geometry.index.getX(r.indexStart + i), was.I[i] + r.vertexStart);
  const M = new THREE.Matrix4(); b.getMatrixAt(h.id, M);
  M.elements.forEach((v, i) => assert.ok(Math.abs(v - group.matrixWorld.elements[i]) < 1e-4));
});
check();
assert.ok(!('_anchor' in b.geometry.attributes));
assert.ok(JSON.stringify(meshes[0].m.userData).length < 200, 'a copy of a far mesh does not serialise the batch (Object3D.clone)');
assert.ok(!b.visible && meshes.every(({ m }) => !b.getVisibleAt(batch.handle(m).id)), 'hidden until shown');
batch.show(meshes[3].m, true); assert.ok(b.visible);
assert.deepEqual(meshes.filter(({ m }) => b.getVisibleAt(batch.handle(m).id)).length, 1);
// finer terrain: an anchored building moves its vertices, every building its base
for (const { m, group } of meshes) {
  group.position.y += 3; group.updateMatrixWorld(true);
  if (m.geometry.attributes._anchor) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) - 2); P.needsUpdate = true; }
  batch.refresh(m);
}
check();
// only what the camera sees is drawn, and the draw list is uploaded only when that changes (not in every render)
{
  const cam = new THREE.PerspectiveCamera(60, 1.6, 1, 1e5), at = (m) => new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
  const look = (m) => { cam.position.copy(at(m)).add(new THREE.Vector3(0, 40, 300)); cam.lookAt(at(m)); cam.updateMatrixWorld(true); };
  const sees = () => b.intersectsFrustum(new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)));   // (three asks before it draws)
  const draw = () => { if (sees()) b.onBeforeRender({ isWebGPURenderer: false }, null, cam, b.geometry, b.material); return b._indirectTexture.version; };
  look(meshes[3].m);
  const v = draw();
  assert.equal(b._multiDrawCount, 1);
  cam.rotation.y += 0.05; cam.updateMatrixWorld(true);
  assert.equal(draw(), v, 'still in the view: no upload when the camera turns a little');
  cam.rotation.y += Math.PI; cam.updateMatrixWorld(true);
  assert.equal(sees(), false, 'behind the camera: no draw at all'); assert.equal(draw(), v);
  batch.show(meshes[3].m, false); batch.show(meshes[4].m, true); look(meshes[4].m); draw();
  assert.equal(b._multiDrawCount, 1, 'hidden stays hidden in the view');
  batch.show(meshes[3].m, true); draw();
  assert.equal(b._multiDrawCount, 2, 'shown again while it is in the view');
}
// a full batch stays as it is on the card: the next buildings open another, with the same material (and program)
{
  const root = new THREE.Group(), few = createFarBatch(root, (side) => new THREE.MeshStandardMaterial({ side }), { vertices: 200, instances: 2 }), own = [];
  for (let k = 0; k < 12; k++) { const m = building(k, false); own.push([m, few.add(m)]); }
  const parts = root.children; assert.ok(parts.length > 2 && new Set(parts.map((p) => p.material)).size === 1);
  for (const p of parts) assert.ok(p.geometry.attributes.position.count === 200, 'never made larger');
  for (const [m, p] of own) assert.ok(few.handle(m).b === p && !p.visible);
  few.show(own[0][0], true); assert.deepEqual(parts.map((p) => p.visible), parts.map((p) => p === own[0][1]), 'only a part that shows something is drawn');
  const mate = own.find(([m, p]) => p === own[0][1] && m !== own[0][0]); assert.ok(mate); few.show(mate[0], true);
  few.show(own[0][0], false); assert.ok(own[0][1].visible, 'the first one hidden does not take its neighbours with it');
  few.show(mate[0], false); assert.ok(parts.every((p) => !p.visible));
  const again = building(0, false), g = again.geometry, room = parts.find((p) => p.unusedVertexCount >= g.attributes.position.count && p.unusedIndexCount >= g.index.count);
  assert.ok(room && few.add(again, true) === room, 'room left in an earlier one is used'); assert.ok(g.index && g.attributes.color, 'one that others copy keeps its vertices');
  // the buffers of a new batch go up in a frame that draws nothing of it
  const nothing = new THREE.Frustum(); for (const p of nothing.planes) p.setComponents(0, 1, 0, -1e9);
  let there = 0; const p = parts[parts.length - 1], up = few.send(p).then(() => there++), too = few.send(p).then(() => there++);
  assert.ok(p.visible && p.intersectsFrustum(nothing), 'listed once, wherever the camera looks'); p.onBeforeRender({ isWebGPURenderer: false }, null, new THREE.PerspectiveCamera(), p.geometry, p.material); assert.equal(p._multiDrawCount, 0);
  await null; assert.equal(there, 0, 'the second one waits for the same frame'); p.onAfterRender(); await Promise.all([up, too]); assert.ok(there === 2 && !p.visible && !p.intersectsFrustum(nothing), 'and hidden again');
  await few.send(p); assert.ok(!p.visible, 'once');
  const q = parts[0]; const t0 = performance.now(); await few.send(q, 30); assert.ok(!q.visible && performance.now() - t0 >= 25, 'no frame comes: not waited for');
}
// far from the middle of the map a batch stands among its buildings: a float has steps of 3 cm at Ankara (the middle models' batch asks for it)
{
  const at = (k, x, z) => { const m = building(k, false); m.position.set(x, 900.25, z); m.rotation.y = 0.4; m.updateMatrixWorld(true); return m; };
  const root = new THREE.Group(), b = createFarBatch(root, (side) => new THREE.MeshStandardMaterial({ side }), { vertices: 1 << 13, near: true }), plain = createFarBatch(new THREE.Group(), (side) => new THREE.MeshStandardMaterial({ side }), { vertices: 1 << 13 });
  const spots = [[5000, -2300], [334571.337, 109823.771], [335120.113, 108400.219], [-155300.41, 291004.87], [46000, 29000]], meshes = spots.map(([x, z], k) => at(k, x, z)), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  const worst = (batch, m, b0) => {   // the shader's sums in 32 bits, for a camera 300 m away: the building's place from the camera
    const h = b0.handle(m), P = m.matrixWorld.elements, cam = [P[12] + 211.37, P[13] + 80.11, P[14] - 190.53]; batch.getMatrixAt(h.id, I); const e = I.elements, O = batch.position, f = Math.fround;
    return Math.max(...[0, 1, 2].map((i) => { const o = O.getComponent(i), from = O.lengthSq() ? f(o - cam[i]) : -f(cam[i]); return Math.abs(f(f(e[12 + i]) + from) - (P[12 + i] - cam[i])); }));
  };
  const own = meshes.map((m) => b.add(m)), other = at(1, ...spots[1]), old = plain.add(other);
  assert.deepEqual(own[0].position.toArray(), [0, 0, 0], 'the middle of the map as before'); assert.equal(own[4], own[0], 'and 54 km around it');
  assert.ok(own[1] === own[2] && own[1] !== own[0] && own[3] !== own[1], 'a place per town'); assert.equal(new Set(own.map((p) => p.material)).size, 1);
  assert.ok(own[1].geometry.attributes.position.count < own[0].geometry.attributes.position.count, 'with less room: few buildings stand there');
  for (const [k, m] of meshes.entries()) {
    const h = b.handle(m); own[k].getMatrixAt(h.id, M); M.premultiply(own[k].matrixWorld); assert.ok(M.elements.every((v, i) => Math.abs(v - m.matrixWorld.elements[i]) < 5e-3), 'it stands where it stood');
    assert.ok(worst(own[k], m, b) < 5e-3 && h.ball.center.distanceTo(m.geometry.boundingSphere?.center.clone().applyMatrix4(m.matrixWorld) ?? h.ball.center) < 1e-6);
  }
  { const [was, now] = [worst(old, other, plain), worst(own[1], meshes[1], b)]; assert.ok(was > 5e-3 && now < 1e-4, `${was} m before, ${now} m now`); console.log(`place of a building at Ankara: ${(was * 1000).toFixed(2)} mm off → ${(now * 1000).toFixed(3)} mm`); }
  meshes[1].position.y += 4; meshes[1].updateMatrixWorld(true); b.refresh(meshes[1]); own[1].getMatrixAt(b.handle(meshes[1]).id, M); assert.ok(Math.abs(M.elements[13] - 904.25) < 1e-3 && Math.abs(M.elements[12]) < 1024, 'placed again on new ground');
}
// a landmark stands still: nothing under it is recomposed by the render's matrix walk, settle() moves it all
{
  const scene = new THREE.Scene(), g = new StandingGroup(), holder = new THREE.Group(), m = new THREE.Object3D();
  g.position.set(10, 0, 0); g.settle(); scene.add(g);
  holder.position.y = 2; holder.add(m); g.add(holder); holder.updateMatrixWorld(true);   // (as load() adds an LOD)
  const at = () => new THREE.Vector3().setFromMatrixPosition(m.matrixWorld).toArray();
  assert.deepEqual(at(), [10, 2, 0]);
  let walked = 0; const own = m.updateMatrixWorld; m.updateMatrixWorld = function (f) { walked++; own.call(this, f); };
  scene.updateMatrixWorld(); assert.equal(walked, 0); assert.deepEqual(at(), [10, 2, 0]);
  g.position.x = 25; g.settle(); assert.equal(walked, 1); assert.deepEqual(at(), [25, 2, 0]);
}
console.log(`PASS far batch: ${N} buildings, 1 mesh, ${b.geometry.attributes.position.count} vertices reserved`);

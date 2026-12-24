// All moving parts of an aircraft in one shadow draw (src/core/rig-shadow-batch.js): in the shadow pass the same triangles reach the map as when every
// part casts by itself, whatever moves, hides or leaves.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { copies, rigidShadowProxies, setShadowRenderer } from '../src/core/shadow-proxy.js';
import { batchRigCasters, rigCasterSteps, unbatchRigCasters } from '../src/core/rig-shadow-batch.js';
import { drain } from '../src/core/slices.js';

const view = new THREE.PerspectiveCamera(), renderer = { shadowMap: { enabled: true, render(lights, scene, camera, frustums) { return frustums.map((f) => cast(scene, camera, f)); } } };
setShadowRenderer(renderer);
/** What WebGLShadowMap.renderObject draws, as sorted world positions; also the number of draws. */
function cast(scene, camera, frustum) {
  const pts = []; let draws = 0; const v = new THREE.Vector3(), M = new THREE.Matrix4();
  const add = (g, start, count, m) => { for (let i = start; i < start + count; i++) { v.fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(i) : i).applyMatrix4(m); pts.push(v.toArray()); } };
  (function walk(o) {
    if (o.visible === false) return;
    if (o.isMesh && o.layers.test(camera.layers) && o.castShadow && (!o.frustumCulled || o.intersectsFrustum(frustum))) {
      draws++;
      if (o.isBatchedMesh) { o.onBeforeShadow(renderer, o, camera, camera, o.geometry, o.material); for (let k = 0; k < o._multiDrawCount; k++) { const id = o._indirectTexture.image.data[k]; add(o.geometry, o._multiDrawStarts[k] / o.geometry.index.array.BYTES_PER_ELEMENT, o._multiDrawCounts[k], o.getMatrixAt(id, M).premultiply(o.matrixWorld)); } }
      else add(o.geometry, 0, o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count, o.matrixWorld);
    }
    for (const c of o.children) walk(c);
  })(scene);
  return { pts, draws };
}
/** The same points, each as often, to 2 mm (the batch's matrices are floats)? */
function match(a, b) {
  if (a.length !== b.length) return `${a.length} points, not ${b.length}`;
  const cells = new Map(), key = (p, d = [0, 0, 0]) => p.map((x, i) => Math.floor(x / 0.01) + d[i]).join();
  for (const p of b) { const k = key(p); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  for (const p of a) { let ok = false; for (let i = 0; i < 27 && !ok; i++) { const c = cells.get(key(p, [i % 3 - 1, Math.floor(i / 3) % 3 - 1, Math.floor(i / 9) - 1])); if (!c) continue; const j = c.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.002); if (j >= 0) { c.splice(j, 1); ok = true; } } if (!ok) return `${p} is nowhere`; }
  return '';
}
const box = (x, y, z) => { const f = new THREE.Frustum(); f.planes.forEach((p, i) => { p.normal.set(i === 0 ? 1 : i === 1 ? -1 : 0, i === 2 ? 1 : i === 3 ? -1 : 0, i === 4 ? 1 : i === 5 ? -1 : 0); p.constant = [-x[0], x[1], -y[0], y[1], -z[0], z[1]][i]; }); return f; };
const wide = box([-1e6, 1e6], [-1e6, 1e6], [-1e6, 1e6]);

function aircraft(seed = 1) {
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, root = new THREE.Group(), moving = new Set(), parts = {}, shared = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 7);
  const mesh = (name, parent, geo, mat = {}) => { const m = new THREE.Mesh(geo || new THREE.BoxGeometry(0.2 + rand(), 0.2 + rand(), 0.2 + rand()), new THREE.MeshStandardMaterial(mat)); m.name = name; m.castShadow = true; m.position.set(rand() * 8 - 4, rand() * 2 - 1, rand() * 12 - 6); m.quaternion.set(rand(), rand(), rand(), 1).normalize(); parent.add(m); parts[name] = m; return m; };
  for (let i = 0; i < 4; i++) mesh('body' + i, root);
  for (const n of ['flap', 'aileron', 'rudder', 'door']) moving.add(mesh(n, root));
  for (const n of ['wheel1', 'wheel2']) moving.add(mesh(n, root, shared));
  const leg = new THREE.Group(); leg.name = 'leg'; leg.position.set(0, -1, 1); root.add(leg); moving.add(leg); parts.leg = leg;
  for (let i = 0; i < 2; i++) mesh('strut' + i, leg);
  mesh('glass', root, null, { alphaTest: 0.5 });
  mesh('mirrored', root).scale.x = -1;
  mesh('gear_l', root, null, { side: THREE.DoubleSide });
  return { root, parts, moving };
}
let n = 0;
const same = (what, scene, a, b, frustums, less = true) => {   // a, b: roots in the scene in turn
  scene.updateMatrixWorld(true);
  a.visible = true; b.visible = false; const x = renderer.shadowMap.render(null, scene, view, frustums);
  a.visible = false; b.visible = true; const y = renderer.shadowMap.render(null, scene, view, frustums);
  frustums.forEach((_, i) => { assert.equal(match(y[i].pts, x[i].pts), '', `${what}, frustum ${i}`); if (less) assert.ok(y[i].draws <= x[i].draws, `${what}: ${y[i].draws} draws for ${x[i].draws}`); }); n++;
  return [x, y];
};

const scene = new THREE.Scene(), A = aircraft(), B = aircraft();
for (const R of [A, B]) { scene.add(R.root); rigidShadowProxies(R.root, { moving: R.moving }); }
const batches = batchRigCasters(B.root);
assert.equal(batches.length, 1, 'one batch: the double-sided part is alone and stays by itself');
const [x0, y0] = same('at rest', scene, A.root, B.root, [wide]);
assert.ok(x0[0].draws === 11 && y0[0].draws === 4, `${x0[0].draws} draws -> ${y0[0].draws}`);

// far from the origin, turning, every part moving; the frusta cut through the aircraft
let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, both = (f) => { f(A.parts, A.root); f(B.parts, B.root); };
for (let k = 0; k < 60; k++) {
  const p = [rnd() * 9e3, rnd() * 900, rnd() * -9e3], q = [rnd(), rnd(), rnd(), rnd()], a = [rnd(), rnd(), rnd()], hide = ['flap', 'leg', 'body1', 'wheel2', 'rudder', null, null][k % 7], off = k % 5 === 0;
  both((P, R) => { R.position.set(...p); R.quaternion.set(...q).normalize(); P.flap.rotation.x = a[0]; P.leg.rotation.z = a[1]; P.wheel1.rotation.y = a[2] * 9; P.door.position.y = a[0]; for (const o of Object.values(P)) o.visible = o.name !== hide; P.aileron.castShadow = !off; });
  const c = (i, w) => [p[i] - w * rnd(), p[i] + w * rnd()];
  same(`flight ${k}`, scene, A.root, B.root, [wide, box(c(0, 5), c(1, 3), c(2, 6)), box(c(0, 2), c(1, 2), c(2, 2))]);
}
both((P) => { for (const o of Object.values(P)) o.visible = true; P.aileron.castShadow = true; });

// nothing is written while nothing moves inside the aircraft, however it flies
scene.updateMatrixWorld(true); renderer.shadowMap.render(null, scene, view, [wide]);
const written = batches[0]._matricesTexture.version;
for (let k = 0; k < 20; k++) { both((P, R) => { R.position.x += 13.7; R.rotateY(0.03); }); same('steady', scene, A.root, B.root, [wide]); }
assert.equal(batches[0]._matricesTexture.version, written, 'a steady flight uploads no matrices');
both((P) => { P.rudder.rotation.y += 0.001; }); same('a touch of rudder', scene, A.root, B.root, [wide]);
assert.ok(batches[0]._matricesTexture.version > written);

// a part of a layer the view does not see, a part with another shape, a part handed on to another aircraft
both((P) => { P.flap.layers.set(3); }); same('layer', scene, A.root, B.root, [wide]); both((P) => { P.flap.layers.set(0); });
both((P) => { P.door.geometry = new THREE.SphereGeometry(0.4, 6, 5); }); same('another shape', scene, A.root, B.root, [wide], false);
// a part whose vertices are written anew in flight (KAAN's nozzle flaps): its shadow follows
for (let k = 1; k < 4; k++) { both((P) => { const p = P.rudder.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * 1.2 + 0.1); p.needsUpdate = true; }); same(`bent ${k}`, scene, A.root, B.root, [wide], false); }
const A2 = new THREE.Group(), B2 = new THREE.Group(); A.root.add(A2); B.root.add(B2);   // (their own frame, outside the first batch's reach once re-parented)
{ const S = new THREE.Scene(), a = new THREE.Group(), b = new THREE.Group(); S.add(a, b); a.attach(A.parts.leg); b.attach(B.parts.leg);
  same('what is left', scene, A.root, B.root, [wide], false); same('what was handed on', S, a, b, [wide], false);
  batchRigCasters(b); same('and collected again', S, a, b, [wide], false); }
// the stand-in's cockpit: its parts sit in the batch of the first aircraft, move to the second and are collected there; the first one's batch is given
// back or simply disposed with its aircraft, before or after. Nothing throws, nothing is lost, and the second one's batch keeps them in one draw
for (const end of ['given back', 'disposed']) for (const early of [true, false]) {
  const S = new THREE.Scene(), a = new THREE.Group(), b = new THREE.Group(), from = new THREE.Group(), made = (seed) => { let r = seed; return Array.from({ length: 5 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.3 + (r = (r * 7) % 11) / 20, 0.4, 0.5), new THREE.MeshStandardMaterial()); m.castShadow = true; m.position.set(r / 5, 1, r / 9); return m; }); };
  const P = made(3), Q = made(3); S.add(a, b, from); a.add(...P); from.add(...Q); S.updateMatrixWorld(true);
  const [first] = batchRigCasters(from), stop = () => { if (end === 'given back') unbatchRigCasters(from); else first.dispose(); };
  if (early) stop();
  for (const o of Q) b.attach(o);
  same(`${end}, ${early}: moved over`, S, a, b, [wide], false);
  batchRigCasters(b); if (!early) stop(); S.remove(from);
  assert.equal(same(`${end}, ${early}: collected`, S, a, b, [wide])[1][0].draws, 1);
}

// taken away: every part casts by itself again; collected twice: once; outside the pass nothing of it is seen
unbatchRigCasters(B.root); let left = 0; B.root.traverse((o) => { if (o.isBatchedMesh) left++; }); assert.equal(left, 0);
assert.equal(same('without the batch', scene, A.root, B.root, [wide])[1][0].draws, same('again', scene, B.root, A.root, [wide])[1][0].draws);
batchRigCasters(B.root); batchRigCasters(B.root); left = 0; B.root.traverse((o) => { if (o.isBatchedMesh) { left++; assert.equal(o.intersectsFrustum(wide), false, 'never in the view'); } }); assert.equal(left, 1);
same('collected twice', scene, A.root, B.root, [wide]); assert.equal(B.parts.rudder.intersectsFrustum(wide), true, 'the part itself is seen in the view');
{ const few = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.castShadow = true; few.add(m); assert.equal(batchRigCasters(few).length, 0); assert.ok(!Object.hasOwn(m, 'intersectsFrustum')); }
// the copies written in one go are three's own to the last bit: arrays, table, instances (a part's bounding sphere is worked out when somebody asks for it). Vertices of every kind: floats, whole numbers, interleaved, no index
{ const kinds = [(g) => g, (g) => g.toNonIndexed(), (g) => { g.setAttribute('position', new THREE.BufferAttribute(Int16Array.from(g.attributes.position.array, (v) => v * 30000), 3, true)); return g; },
    (g) => { const P = g.attributes.position, d = new Float32Array(P.count * 5); for (let i = 0; i < P.count; i++) for (let k = 0; k < 3; k++) d[i * 5 + 1 + k] = P.getComponent(i, k); g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(d, 5), 3, 1)); return g; }];
  const make = (whole, big) => { copies.whole = whole; const { root, parts, moving } = aircraft(5), leg = parts.leg; kinds.forEach((f, i) => { for (const p of [root, leg]) { const m = new THREE.Mesh(f(new THREE.SphereGeometry(0.3 + i / 9, big ? 150 : 9, big ? 130 : 7)), new THREE.MeshStandardMaterial()); m.castShadow = true; m.position.set(i, 1, 2 * i); m.rotation.set(i, i / 2, 1); p.add(m); if (p === root) moving.add(m); } });
    return [...rigidShadowProxies(root, { moving }), ...batchRigCasters(root)].map((m) => ({ name: m.name, position: m.geometry.attributes.position.array, index: m.geometry.index.array, sphere: m.geometry.boundingSphere, table: m._geometryInfo?.map(({ boundingSphere, ...t }) => t), spheres: (m._geometryInfo || []).map((_, i) => { const S = m.getBoundingSphereAt(i, new THREE.Sphere()); return [...S.center, S.radius].map((v) => +v.toFixed(5)); }), at: m._matricesTexture?.image.data, rest: [m._geometryCount, m._nextVertexStart, m._nextIndexStart, m._geometryInitialized, m._visibilityChanged, m._maxVertexCount, m._maxIndexCount, m._instanceInfo] })); };
  for (const big of [false, true]) { const now = make(true, big), three = make(false, big); assert.ok(now.length >= 3 && now.some((m) => m.index instanceof (big ? Uint32Array : Uint16Array))); assert.deepEqual(now, three); }
  copies.whole = true; }
renderer.shadowMap.enabled = false; assert.equal(batchRigCasters(B.root).length, 0); renderer.shadowMap.enabled = true;
// the same in pieces, for a cockpit that arrives in flight: until the last step everything casts as it did, with the batch of before; what changed on
// the way casts as it is then; dropped half way it leaves nothing
{ const C = aircraft(9), D = aircraft(9), S = new THREE.Scene(); S.add(C.root, D.root); for (const R of [C, D]) rigidShadowProxies(R.root, { moving: R.moving });
  const [old] = batchRigCasters(D.root), late = (R) => { for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1 + i / 10, 6, 5), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })); m.castShadow = true; m.name = `deck${i}`; m.position.x = i; R.root.add(m); R.parts[m.name] = m; } };
  late(C); late(D); same('with its cockpit', S, C.root, D.root, [wide]);
  let stops = 0; const steps = rigCasterSteps(D.root); let r;
  while (!(r = steps.next()).done) { stops++; const [, y] = same(`in piece ${stops}`, S, C.root, D.root, [wide]); assert.ok(old.parent === D.root && y[0].draws > 5, 'the batch of before is there'); if (stops === 2) break; }
  steps.return(); same('dropped', S, C.root, D.root, [wide]); assert.equal(D.root.children.filter((o) => o.isBatchedMesh).length, 1);
  const again = rigCasterSteps(D.root); stops = 0; while (!(r = again.next()).done) stops++;
  assert.ok(stops >= 8 && r.value.batches.length === 2 && r.value.batches.every((b) => !b.parent && b.castShadow && b.userData.shadowProxy) && old.parent === D.root, `${stops} stops, ${r.value.batches.length} batches`);
  for (const R of [C, D]) { R.parts.deck1.geometry = new THREE.BoxGeometry(1, 2, 3); R.parts.deck2.position.y = 4; R.parts.deck3.removeFromParent(); R.parts.rudder.visible = false; }
  assert.equal(r.value.place().length, 2); assert.equal(old.parent, null);
  const [x, y] = same('in their places', S, C.root, D.root, [wide]); assert.ok(y[0].draws < x[0].draws, `${x[0].draws} -> ${y[0].draws}`);
  renderer.shadowMap.enabled = false; assert.equal(drain(rigCasterSteps(D.root)), null); renderer.shadowMap.enabled = true; const off = drain(rigCasterSteps(D.root)); renderer.shadowMap.enabled = false; assert.equal(off.place().length, 0, 'shadows turned off meanwhile'); renderer.shadowMap.enabled = true;
  same('and by themselves again', S, C.root, D.root, [wide]); }
console.log(`rig-shadow-batch: ok (${n} comparisons, ${x0[0].draws} -> ${y0[0].draws} draws)`);

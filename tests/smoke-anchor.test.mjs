// Smoke, flares and rotor dust far from a map's origin (Türkiye: up to 1,280 km): what the card gets is small numbers next to a mesh
// near the aircraft, so a 32-bit float does not move a point by centimetres from one frame to the next.
//   node tests/smoke-anchor.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSmoke } from '../src/app/smoke.js';
import { createFlares } from '../src/app/flares.js';
import { createWash } from '../src/aircraft/uh60/wash.js';

const VAN = new THREE.Vector3(1263022.37, 2100.13, 165047.81), MM = 1e-3;
const world = (mesh, attr, i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute(attr), i).add(mesh.position);

{ // a trail from the origin's side to Van and on: every point in the air stays where it was put, over each new anchor
  const scene = new THREE.Scene(), smoke = createSmoke(scene, { maxEmitters: 2 }), a = smoke.emitter(), b = smoke.emitter();
  const p = VAN.clone(), q = new THREE.Vector3(), put = new Map(), v = new THREE.Vector3(181.3, 4.1, -77.7); let moves = 0; const at = smoke.mesh.position.clone();
  for (let f = 0; f < 4200; f++) {
    p.addScaledVector(v, 1 / 60); q.copy(p).x += 3.1;
    const head = a.head; a.emit(p, true); b.emit(q, f < 4000); smoke.update(f / 60);
    if (!smoke.mesh.position.equals(at)) { moves++; at.copy(smoke.mesh.position); }
    if (a.head !== head && head >= 0) put.set(head, p.clone());
    if (put.size > 200 && f % 97 === 0) for (const [i, w] of [...put].slice(-120)) if (i !== a.head) assert.ok(world(smoke.mesh, 'aP1', i).distanceTo(w) < 2 * MM, `frame ${f}, segment ${i}: ${world(smoke.mesh, 'aP1', i).distanceTo(w)}`);
  }
  assert.ok(moves >= 3 && moves <= 5, `${moves} anchors in 14 km`);
  assert.ok(smoke.mesh.position.distanceTo(p) < 7000);
  const before = smoke.mesh.position.clone(); a.emit(new THREE.Vector3(NaN, 0, 0), true); assert.ok(smoke.mesh.position.equals(before), 'a broken position moves nothing');
}
{ // flares: heads
  const scene = new THREE.Scene(), fx = createFlares(scene, {}), craft = new THREE.Object3D(); craft.position.copy(VAN); craft.updateMatrixWorld();
  fx.salvo(craft, new THREE.Vector3(200, 0, 0), [[-1, -0.4, 2], [1, -0.4, 2]]);
  for (let f = 1; f < 60; f++) fx.update(1 / 60, f / 60);
  const g = fx.heads.geometry.getAttribute('aPos'); let n = 0;
  for (let i = 0; i < g.count; i++) if (g.getW(i) > 0) { n++; assert.ok(Math.hypot(g.getX(i), g.getY(i), g.getZ(i)) < 500); assert.ok(world(fx.heads, 'aPos', i).distanceTo(VAN) < 1000); }
  assert.ok(n >= 2, `${n} heads`);
}
{ // dust: the mesh stands on the ground under the rotor
  const wash = createWash(), parent = new THREE.Object3D(); parent.position.set(5, 5, 5); parent.add(wash.mesh);
  wash.update(1 / 60, { getGroundHeight: () => 2095 }, VAN.clone(), new THREE.Vector3(), { rpm: 1, collective: 0.6, speed: 0 });
  parent.updateMatrixWorld(true);
  assert.ok(wash.mesh.visible); assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(wash.mesh.matrixWorld).toArray(), [VAN.x, 2095, VAN.z]);
}
// no shader of these takes a world position through the view matrix
import fs from 'node:fs';
for (const f of ['src/app/smoke.js', 'src/app/flares.js', 'src/aircraft/uh60/wash.js']) assert.ok(!/viewMatrix \* vec4\(p/.test(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/modelViewMatrix/g, '')), f);
console.log('PASS smoke, flares and dust: small numbers for the card, points in the air stay put');

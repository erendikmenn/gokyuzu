// The moving parts of a cockpit share one draw per material and still follow their nodes (src/aircraft/cockpit-parts.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchParts, movingParts } from '../src/aircraft/cockpit-parts.js';
import { bindArms } from '../src/aircraft/cockpit-arms.js';

const crew = new THREE.MeshStandardMaterial({ name: 'crew', vertexColors: true }), panel = new THREE.MeshStandardMaterial({ name: 'ck_baked' });
const box = (tinted) => { const g = new THREE.BoxGeometry(.02, .02, .1); if (tinted) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(.5), 3)); return g; };
const put = (name, parent, x, y, z, material) => {
  const o = material ? new THREE.Mesh(box(material === crew), material) : new THREE.Object3D();
  o.name = name; o.position.set(x, y, z); parent.add(o); return o;
};
const cabin = new THREE.Object3D(), body = put('ck_main', cabin, 0, 0, 0, panel);
const stick = put('stick', cabin, .3, .5, -.6, panel), hand = put('hand_R', stick, 0, .1, 0, crew);
put('wrist_R', stick, 0, .12, .05);
const lever = put('throttle', cabin, -.3, .4, -.6, panel), left = put('hand_L', lever, 0, .1, 0, crew);
put('wrist_L', lever, 0, .12, .05);
const sleeves = [put('sleeve_R', cabin, .34, .55, -.2, crew), put('sleeve_L', cabin, -.34, .55, -.2, crew)];
put('crew_thigh_R', cabin, .1, .3, -.3, crew);
cabin.position.set(9000, 700, -12000); cabin.rotation.set(.3, 1, -.2);

const arms = bindArms(cabin), parts = batchParts(cabin, movingParts(cabin, ['stick', 'throttle']));
assert.equal(parts.meshes.length, 2, 'one draw for the crew, one for the controls');
assert.deepEqual(parts.meshes.map((m) => m.instanceCount).sort(), [2, 5]);
assert.equal(body.material, panel, 'the fixed cockpit is left alone');
const drawn = []; cabin.traverseVisible((o) => { if (o.isMesh && o.material.visible) drawn.push(o.name); });
assert.deepEqual(drawn.sort(), ['ck_main', 'moving_ck_baked', 'moving_crew']);

const uploads = () => parts.meshes.map((m) => m._matricesTexture.version);
const place = (o) => { cabin.updateMatrixWorld(true); return cabin.matrixWorld.clone().invert().multiply(o.matrixWorld); };
for (const [pitch, throttle] of [[0, 0], [.2, .4], [-.15, 1.1]]) {
  stick.rotation.x = pitch; lever.rotation.x = throttle; arms(); parts.update();
  const at = new THREE.Matrix4(), all = [];
  for (const m of parts.meshes) for (let i = 0; i < m.instanceCount; i++) { m.getMatrixAt(i, at); all.push(at.toArray()); }
  for (const o of [stick, lever, hand, left, ...sleeves]) {
    const want = place(o).toArray();
    assert.ok(all.some((a) => a.every((v, i) => Math.abs(v - want[i]) < 1e-5)), `${o.name} is drawn where its node is`);
  }
}
const before = uploads(); arms(); parts.update();
assert.deepEqual(uploads(), before, 'nothing is uploaded while the controls stand still');
assert.equal(batchParts(new THREE.Object3D(), []), null);
// the stand-in's cockpit moves on to the full aircraft: the nodes go back to rest and everything is bound again
stick.rotation.x = 0; lever.rotation.x = 0;
const arms2 = bindArms(cabin), again = batchParts(cabin, movingParts(cabin, ['stick', 'throttle']));
assert.equal(again, parts, 'the same batches, not a second set');
assert.equal(cabin.children.filter((o) => o.isBatchedMesh).length, 2);
stick.rotation.x = .3; arms2(); again.update();
{
  const at = new THREE.Matrix4(), want = place(hand).toArray(), all = [];
  for (const m of again.meshes) for (let i = 0; i < m.instanceCount; i++) { m.getMatrixAt(i, at); all.push(at.toArray()); }
  assert.ok(all.some((a) => a.every((v, i) => Math.abs(v - want[i]) < 1e-5)), 'the hand still follows the stick after the second binding');
}
parts.dispose();
assert.equal(batchParts(cabin, movingParts(cabin, ['stick', 'throttle'])), null, 'disposed: nothing is left to join');
assert.equal(cabin.children.some((o) => o.isBatchedMesh), false);
console.log('PASS moving cockpit parts: one draw per material, in place');

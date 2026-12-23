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

{ // a material shared with the fixed cockpit: the batch has a twin with the same shader and, always, the same light
  const twin = parts.meshes.find((m) => m.name === 'moving_ck_baked').material;
  assert.notEqual(twin, panel, 'one material for a batch and for single meshes would change its program twice a frame');
  assert.equal(parts.meshes.find((m) => m.name === 'moving_crew').material, crew, 'nothing else wears it: no twin');
  assert.equal(twin.onBeforeCompile, panel.onBeforeCompile); assert.equal(twin.customProgramCacheKey(), panel.customProgramCacheKey());
  panel.emissiveIntensity = .37; panel.color.setScalar(.2);
  assert.equal(twin.emissiveIntensity, .37); assert.equal(twin.color.r, panel.color.r);
  twin.emissiveIntensity = .5; assert.equal(panel.emissiveIntensity, .5);
  assert.ok(twin.userData.twin && !panel.userData.twin, 'the night lighting dims every material once: it leaves the twin out');
}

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

// a fast start: the stand-in's rig has bound this file, now the full model binds it again (nodes back at rest, meshes empty)
stick.rotation.x = 0; lever.rotation.x = 0;
const arms2 = bindArms(cabin), parts2 = batchParts(cabin, movingParts(cabin, ['stick', 'throttle']));
assert.equal(cabin.children.filter((o) => o.isBatchedMesh).length, 2, 'the second rig adds no draw');
stick.rotation.x = .3; arms2(); parts2.update();
{
  const at = new THREE.Matrix4(), all = [];
  for (const m of parts2.meshes) for (let i = 0; i < m.instanceCount; i++) { m.getMatrixAt(i, at); all.push(at.toArray()); }
  for (const o of [stick, hand, ...sleeves]) assert.ok(all.some((a) => a.every((v, i) => Math.abs(v - place(o).elements[i]) < 1e-5)), `${o.name} follows the second rig`);
}
parts.dispose();
assert.equal(cabin.children.some((o) => o.isBatchedMesh), false);
console.log('PASS moving cockpit parts: one draw per material, in place');

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildGround } from '../src/world-sf/airports_ground.js';
import { fieldReceiver, updateFieldView } from '../src/world-sf/airfield-night.js';
import spec from '../src/aircraft/a350/spec.js';

globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
globalThis.fetch = async () => new Response(new Uint8Array(1));
const p = new Float32Array([0, 0, 0, 11, 15, 0]), i = new Uint16Array([0, 1, 2]);
const a = {
  'surf.apron.p': p, 'surf.apron.i': i,
  'surf.runway.p': p, 'surf.runway.i': i, 'surf.runway.e': new Float32Array(12),
  'marks.p': p, 'marks.i': i, 'marks.c': new Uint8Array([1, 1, 1]), 'marks.e': new Float32Array(12),
};
const ground = async (nightK, isWebGPURenderer = false) => (await buildGround(
  { icao: 'TEST', origin: [200, 0] }, a,
  { nightK, renderer: isWebGPURenderer ? { isWebGPURenderer } : null, terrain: { getHeight: (x, z) => 35 + z * .016 } }
)).meshes;
const compile = material => {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
};
const day = await ground(0), night = await ground(1), node = await ground(1, true);
assert.deepEqual(Object.keys(day), Object.keys(night));
for (const key of ['marks', 'apron', 'runway']) {
  const base = compile(day[key].material), lit = compile(night[key].material);
  assert.equal(base.fragmentShader, compile(node[key].material).fragmentShader);
  assert.equal(lit.vertexShader, base.vertexShader);
  assert.ok(!base.fragmentShader.includes('fieldSpot'));
  assert.equal(lit.fragmentShader.includes('#define FIELD_BEADS'), key === 'marks');
  assert.equal(night[key].material.customProgramCacheKey().includes('/beads'), key === 'marks');
  assert.match(lit.fragmentShader, /#define getSpotLightInfo fieldSpot/);
  assert.match(lit.fragmentShader, /fieldVisibility\(fieldP\)/);
  assert.match(lit.fragmentShader, /rubberAmount/);
  assert.match(lit.fragmentShader, /gl_FragDepth/);
  assert.notEqual(day[key].material.customProgramCacheKey(), night[key].material.customProgramCacheKey());
  assert.deepEqual(day[key].geometry.index.array, night[key].geometry.index.array);
  for (const [name, attr] of Object.entries(day[key].geometry.attributes))
    assert.deepEqual(attr.array, night[key].geometry.attributes[name].array, key + '/' + name);
}
const u = compile(fieldReceiver(new THREE.MeshStandardMaterial())).uniforms;
const object = new THREE.Group(), camera = new THREE.PerspectiveCamera();
const light = new THREE.SpotLight(0xffffff, 6000);
const state = light.userData.forwardLights = {
  nose: new THREE.Vector3(0, -3.82, -26.15), wing: new THREE.Vector3(4.5, -1.31, -10.12),
  taxi: true, landing: false, steer: .2,
};
const rig = { object, contacts: spec.contacts, __lights: [light] };
const tmp = new THREE.Vector3();
for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  for (const [alt, pitch, roll] of [[0, 0, 0], [2, .14, 0], [31, .05, .04], [0, .11, -.05]]) {
    object.position.set(1123456.76, 85 + alt, -7654321.94);
    object.rotation.set(pitch, -yaw, roll, 'YXZ');
    camera.position.set(0, 9, 84).applyQuaternion(object.quaternion).add(object.position);
    camera.lookAt(object.position);
    updateFieldView(rig, spec, camera);
    const local = new THREE.Vector3(5.3, -5.54 - alt, 2.75);
    tmp.copy(local).applyMatrix4(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    tmp.applyMatrix4(u.uFieldView.value);
    assert.ok(tmp.distanceTo(local) < 1e-7);
    assert.equal(u.uFieldNose.value.z, .2);
    assert.equal(u.uFieldOptics.value, 1);
    assert.ok(u.uFieldNose.value.w > 0 && u.uFieldWing.value.w === 0);
    assert.ok(Math.abs(u.uFieldGear.value.y - 2.75) < 1e-8);
    assert.equal(u.uFieldBody.value.x, spec.span / 2);
    assert.equal(u.uFieldStructure.value.x, spec.structure.nacelle.x);
    assert.equal(u.uFieldStructure.value.z, spec.structure.nacelle.clearance);
    assert.equal(u.uFieldStructure.value.w, spec.structure.wingtip.z);
  }
}
updateFieldView(rig, spec, camera, 0);
assert.equal(u.uFieldWheels.value, 0);
updateFieldView(rig, spec, camera, .8);
assert.ok(u.uFieldWheels.value > 0 && u.uFieldWheels.value < 1);
state.landing = true;
light.intensity = 30000;
updateFieldView(rig, spec, camera);
assert.equal(u.uFieldWheels.value, 1);
assert.ok(Math.abs(u.uFieldNose.value.w * light.intensity - 11000) < 1e-8);
assert.ok(Math.abs(u.uFieldWing.value.w * light.intensity - 68000) < 1e-8);
light.intensity = 0;
updateFieldView(rig, spec, camera);
assert.equal(u.uFieldNose.value.w + u.uFieldWing.value.w, 0);
updateFieldView({ object, contacts: spec.contacts, __lights: [new THREE.SpotLight()] }, spec, camera);
assert.equal(u.uFieldOptics.value, 0);
for (const id of ['f16', 'f4', 'f22', 'f35', 'nf5', 'kaan']) {
  const { default: fighter } = await import('../src/aircraft/' + id + '/spec.js');
  const lamp = new THREE.SpotLight(0xfff4e0, 120, 245);
  const jet = { object, contacts: fighter.contacts, __lights: [lamp] };
  updateFieldView(jet, fighter, camera);
  assert.equal(u.uFieldOptics.value, 2, id);
  assert.equal(u.uFieldBody.value.x, fighter.span / 2);
  assert.equal(lamp.intensity, 120);
  assert.equal(lamp.distance, 245);
}
updateFieldView({ object, contacts: [] }, { category: 'helicopter' }, camera);
assert.equal(u.uFieldBody.value.x, 0);
assert.equal(u.uFieldOptics.value, 0);
console.log('PASS receiver geometry, day/stock paths, light budget, A350 datum and 16 approach/ground transforms');

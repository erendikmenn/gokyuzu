// Use the production node hierarchy and paint names. No image, decoder or GPU required.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { glbJson } from '../tools/assets/lib/glb-contacts.mjs';
import { parseSkeleton } from '../src/app/aircraft-lod.js';
import { setShadowRenderer } from '../src/core/shadow-proxy.js';

globalThis.irtifaStageGame = true;
const { model, createRig } = await import('../src/aircraft/a350/model.js');
const body = new URL(model.url);
if (!existsSync(body)) {
  console.log('SKIP A350 exterior asset unavailable');
  process.exit(0);
}
const json = glbJson(readFileSync(body));
const shell = await parseSkeleton(json, { preload() {} });
const materials = new Map(json.materials.map(m => [m.name, new THREE.MeshStandardMaterial({ name: m.name })]));
shell.traverse(o => { if (o.isMesh) o.material = materials.get(o.material.name); });
const rig = createRig(shell), scene = new THREE.Scene();
scene.add(rig.object);
const lamps = shell.getObjectByName('a350_lamps'), paint = materials.get('a350_paint');
const daylight = paint.onBeforeCompile;
const v = { time: .42, gear: 1, onGround: true, lights: { nav: true, taxi: true } };
rig.update(.016, v);
assert.equal(lamps.geometry.drawRange.count, 4);
assert.equal(daylight, THREE.Material.prototype.onBeforeCompile);
assert.equal(typeof rig.nightLamps, 'function', 'the A350 must participate in the night lighting pass');
setShadowRenderer({ isWebGPURenderer: true });
rig.nightLamps();
assert.equal(paint.onBeforeCompile, daylight);
setShadowRenderer({ shadowMap: { enabled: false, render() {} } });
scene.userData.nightK = 1;
rig.nightLamps();
const patch = paint.onBeforeCompile;
rig.nightLamps();
assert.notEqual(patch, daylight);
assert.equal(paint.onBeforeCompile, patch);
assert.equal(materials.get('a350_glass').onBeforeCompile, daylight);
assert.ok(paint.userData.batchable);
const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
paint.onBeforeCompile(shader);
assert.match(shader.fragmentShader, /uNightSky/);
assert.equal(shader.fragmentShader.match(/lampB =/g).length, 2, 'fin and wing wash');
const points = { ...THREE.ShaderLib.points, uniforms: {} };
lamps.material.onBeforeCompile(points);
assert.match(points.vertexShader, /sector/);
assert.match(points.vertexShader, /#include <logdepthbuf_vertex>/);
// At LTFJ in World the local-to-camera correction changes the homogeneous
// row. A strict perspective comparison collapses every light to one texel.
assert.match(points.vertexShader, /projectionMatrix\[2\]\.w < -\.5 \? scale \/ max\(1\., gl_Position\.w\)/);
assert.match(points.vertexShader, /gl_PointSize = clamp\(size \* lensScale/);
const diameter = (w, z) => THREE.MathUtils.clamp(lamps.material.size * (w < -.5 ? 450 / Math.max(1, w*z) : 1) * 1.1, 3, 42);
for (const z of [-62, -88, -119, -250]) {
  assert.ok(Math.abs(diameter(-1.00007688, z) - diameter(-1, z)) < .002);
  assert.ok(diameter(-1, z) > 4);
}
assert.equal(diameter(0, -62), 3, 'orthographic view');
assert.equal(diameter(-1, -2), 42, 'close-up limit');
assert.ok(lamps.material.depthTest && !lamps.material.depthWrite);
const { position, color, sector } = lamps.geometry.attributes;
assert.equal(position.count, 10);
assert.equal(sector.array.byteLength, 10);
rig.update(.016, v);
assert.equal(shader.uniforms.uLamp.value, 1);
assert.equal(lamps.geometry.drawRange.count, 6, 'port, starboard, tail, two aft whites and taxi');
const versions = () => [position.version, color.version, sector.version];
const parked = versions();
rig.update(.016, v);
assert.deepEqual(versions(), parked, 'no upload while steady');
for (const [i, name] of ['nav_L', 'nav_R', 'tail', 'strobe_L', 'strobe_R', 'taxi'].entries()) {
  const socket = shell.getObjectByName('light_' + name);
  const p = new THREE.Vector3().fromBufferAttribute(position, i);
  assert.ok(p.distanceTo(socket.getWorldPosition(new THREE.Vector3())) < 1e-5, name);
}
const camera = new THREE.PerspectiveCamera();
rig.object.position.set(2500000, 4, -3000000);
for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  rig.object.rotation.y = angle;
  for (const side of [1, -1]) {
    camera.position.set(0, 15, side * 100).applyQuaternion(rig.object.quaternion).add(rig.object.position);
    camera.updateMatrixWorld();
    rig.object.updateMatrixWorld();
    paint.onBeforeRender(null, scene, camera);
    const e = shader.uniforms.uLampView.value.elements;
    assert.ok(Math.abs(e[14] - side * 100) < 1e-6 && Math.abs(e[12]) < 1e-6);
    assert.equal(shader.uniforms.uNightView.value.y > 0, side > 0);
  }
}
for (const time of [.03, .17, .55]) {
  rig.update(.016, { ...v, time, lights: { ...v.lights, landing: true, strobe: true, beacon: true } });
  assert.equal(lamps.geometry.drawRange.count, time < .15 ? 10 : 8);
  assert.equal(sector.getX(3), time < .2 ? 0 : 2, 'strobe shares the aft outlet');
}
rig.update(.016, { ...v, gear: 0, onGround: false });
assert.equal(shader.uniforms.uLamp.value, 0, 'cruise');
assert.equal(lamps.geometry.drawRange.count, 5);
rig.update(.016, { ...v, lights: {} });
assert.equal(shader.uniforms.uLamp.value, 0);
assert.equal(lamps.visible, false);
rig.setView('cockpit');
rig.update(.016, v);
assert.equal(shell.visible, false);
const spots = [];
scene.traverseVisible(o => { if (o.isLight) spots.push(o); });
assert.ok(spots.length === 1 && spots[0].isSpotLight && spots[0].intensity > 0);
console.log('PASS A350 night skin, lens positions and sectors, controls, four headings and steady uploads');

// node tests/world-pilot-seat.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pilotSeat } from '../src/maps/world/pilot-seat.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48, 16/9, .5, 118000);
const object = new THREE.Group(), pilot = new THREE.Vector3(-.57, 1.37, -29.07);
const rig = { object, eye: { pilot } };
const point = { lat: 41, lon: 29, headingDeg: 130, altitudeM: 10668 };
scene.add(object);
object.position.set(0, point.altitudeM, 0);
object.rotation.set(.07, -point.headingDeg * Math.PI / 180, -.32, 'YXZ');
const projection = camera.projectionMatrix.clone();
const seat = pilotSeat(scene, {});
let requests = 0;
const pending = Promise.withResolvers();
globalThis.irtifaCockpit = () => { requests++; return pending.promise; };
const frame = enabled => seat.update(rig, camera, point, 1/60, enabled);

frame(false);
assert.equal(requests, 0);
assert.equal(object.visible, true);
frame(true);
assert.equal(requests, 1);
assert.equal(object.visible, false);
assert.ok(camera.near > 0 && camera.near < .1);
assert.equal(camera.far, 118000);
assert.ok(camera.fov > 60 && camera.fov < 100);
assert.ok(camera.position.distanceTo(object.localToWorld(pilot.clone())) < 1e-8);
assert.ok(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).distanceTo(camera.position) < 1e-8);
// The captain looks forward with a slight dip. The camera's right vector
// follows the wing even in a bank, which a world-up lookAt would lose.
const right = new THREE.Vector3(1, 0, 0).applyQuaternion(object.quaternion);
assert.ok(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).distanceTo(right) < 1e-8);
const local = camera.getWorldDirection(new THREE.Vector3()).applyQuaternion(object.quaternion.clone().invert());
assert.ok(local.z < -.95 && local.y < 0);
const projected = (x, y, z) => object.localToWorld(new THREE.Vector3(x, y, z)).project(camera);
// From the generated A350: upper and lower edges of the captain's EFIS.
for (const y of [projected(-.48, 1, -29.79).y, projected(-.48, .79, -29.72).y]) {
  assert.ok(y > -1 && y < 0, 'primary instruments in frame');
}
assert.ok(projected(-.57, 1.37, -300).y < .6, 'sky above the horizon');
object.position.y += 105;
object.rotation.z = .23;
frame(true);
assert.equal(requests, 1);
assert.ok(camera.position.distanceTo(object.localToWorld(pilot.clone())) < 1e-8);

// The route has already placed the next exterior camera before disabling.
camera.position.set(39, 105, 105);
camera.lookAt(0, 6, -17);
camera.updateMatrixWorld();
const exterior = camera.matrixWorld.clone();
frame(false);
assert.ok(camera.matrixWorld.equals(exterior));
assert.ok(camera.projectionMatrix.equals(projection));
assert.equal(object.visible, true);
frame(true);
assert.equal(requests, 1);
seat.dispose();
assert.equal(object.visible, true);
assert.ok(camera.projectionMatrix.equals(projection));
pending.resolve(new ArrayBuffer(0));
await new Promise(resolve => setImmediate(resolve));
frame(true);
assert.deepEqual(scene.children, [object]);
assert.equal(object.visible, true);
assert.equal(requests, 1);
delete globalThis.irtifaCockpit;
console.log('PASS A350 pilot eye, bank, framing, lazy loading, switching and in-flight disposal');

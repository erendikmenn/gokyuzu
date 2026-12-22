// The pilot's forearms follow the hands on the controls (src/aircraft/cockpit-arms.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bindArms, bindSleeve } from '../src/aircraft/cockpit-arms.js';

const at = (name, parent, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };
const cabin = new THREE.Object3D();
// a side stick (one hinge) and an airliner's yoke (column, then wheel)
const stick = at('stick', cabin, .3, .5, -.6); at('wrist_R', stick, 0, .12, .05);
const column = at('column', cabin, -.4, .1, -.5), wheel = at('wheel', column, 0, .6, .05); at('wrist_yoke', wheel, -.17, .03, .04);
const elbow = { R: at('sleeve_R', cabin, .34, .55, -.2), yoke: at('sleeve_yoke', cabin, -.6, .55, -.1) };
elbow.R.scale.setScalar(.5);       // (a quantized mesh keeps its size on the node)
cabin.position.set(3, -2, 7); cabin.rotation.set(.2, .5, -.1); cabin.updateMatrixWorld(true);

const rest = {};
for (const tag of ['R', 'yoke']) rest[tag] = cabin.getObjectByName('wrist_' + tag).getWorldPosition(new THREE.Vector3()).distanceTo(elbow[tag].getWorldPosition(new THREE.Vector3()));
const arms = bindArms(cabin);
assert.ok(arms, 'both arms found');
const cuff = (tag, size) => elbow[tag].localToWorld(new THREE.Vector3(0, 0, -rest[tag] / size));     // end of the sleeve as drawn
for (const [s, c, w] of [[0, 0, 0], [.2, .15, 1.2], [-.24, -.2, -1.4], [-.24, -.2, -1.4], [0, 0, 0]]) {
  stick.rotation.set(s, 0, -s); column.rotation.x = c; wheel.rotation.z = w; arms(); cabin.updateMatrixWorld(true);
  for (const [tag, size] of [['R', .5], ['yoke', 1]]) {
    const gap = cuff(tag, size).distanceTo(cabin.getObjectByName('wrist_' + tag).getWorldPosition(new THREE.Vector3()));
    assert.ok(gap < 1e-6, `${tag}: cuff ${gap} m from the hand`);
    assert.equal(elbow[tag].scale.x, size, 'the arm keeps its thickness');
  }
}
assert.equal(bindArms(new THREE.Object3D()), null, 'no arms, no work');
const loose = new THREE.Object3D(); at('wrist_L', loose, 0, 0, 0); at('sleeve_L', loose, 0, 0, .3);
assert.equal(bindSleeve(loose, 'L'), null, 'a wrist that hangs on no control is left alone');
console.log('PASS pilot forearms follow stick, throttle and yoke');

import assert from 'node:assert/strict';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, Quaternion } from 'three';
import { createRig } from '../src/aircraft/b737/model.js';

// The captain's arms on a small stand-in for the flight deck: the hand is part of the thrust lever, the forearm and the upper
// arm stand beside it. They have to follow, also in the joined draw (cockpit-parts.js), whichever rig gets the deck.
const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
globalThis.location = { search: '' };

const crew = new MeshStandardMaterial({ name: 'crew' });
function node(parent, name, at, mesh = true) {
  const o = mesh ? new Mesh(new BoxGeometry(0.05, 0.05, 0.05), crew) : new Group();
  o.name = name;
  o.position.set(...at);
  parent.add(o);
  return o;
}
function deck() {
  const scene = new Group(), cabin = node(scene, 'interior', [0, 0, 0], false);
  const lever = node(cabin, 'lever_thrust_1', [0, 0, -0.5]);
  const grip = node(lever, 'grip_R', [0, 0.3, 0], false);      // (the hand turns about the knob of the lever)
  node(grip, 'hand_R', [0, 0, 0]);
  node(grip, 'wrist_R', [0, 0, 0.08], false);
  const sleeve = node(cabin, 'sleeve_R', [0.1, 0.2, -0.16]), upper = node(cabin, 'crew_upper_R', [0.1, 0.2, -0.16]);
  const shoulder = node(cabin, 'shoulder_R', [0.1, 0.4, 0.03], false);
  return { scene, cabin, lever, grip, sleeve, upper, shoulder };
}
const state = (throttle) => ({ onGround: true, gear: 1, aileron: 0, elevator: 0, rudder: 0, engines: [{ throttle }, { throttle }] });
const at = (o) => new Vector3().setFromMatrixPosition(o.matrix);

const place = (o) => [o.position.clone(), o.quaternion.clone(), o.scale.clone()];
const d = deck(), loaded = [d.lever, d.grip, d.sleeve, d.upper, d.shoulder].map((o) => [o, ...place(o)]);
const first = createRig(new Group()), second = createRig(new Group());
const bent = [];
for (const rig of [first, second]) {              // the stand-in hands the same deck to the final model, every node as loaded
  for (const [o, p, q, k] of loaded) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(k); }        // (restoreNodes() in app/main.js)
  rig.attachCockpit(d.scene);
  rig.setView('cockpit');
  const elbows = [];
  for (const throttle of [1, 0, 0.5, 1]) {        // (the second rig begins with the levers where the first one left them)
    rig.update(1 / 60, state(throttle));
    const wrist = new Vector3(0, 0, 0.08).applyQuaternion(d.grip.quaternion).add(d.grip.position).applyQuaternion(d.lever.quaternion).add(d.lever.position);
    assert.ok(d.grip.quaternion.clone().premultiply(d.lever.quaternion).angleTo(new Quaternion()) < 0.13, 'the hand stays nearly level');
    assert.ok(at(d.sleeve).distanceTo(d.sleeve.position) < 1e-6, 'the forearm\'s matrix follows its place');
    assert.ok(at(d.upper).distanceTo(d.sleeve.position) < 1e-6, 'upper arm and forearm meet at the elbow');
    const cuff = new Vector3(0, 0, -1).applyQuaternion(d.sleeve.quaternion), way = wrist.clone().sub(d.sleeve.position).normalize();
    assert.ok(cuff.angleTo(way) < 1e-3, 'the forearm points at the cuff');
    elbows.push(d.sleeve.position.clone());
  }
  bent.push(place(d.sleeve), place(d.upper));
  assert.ok(elbows[0].distanceTo(elbows[3]) < 1e-6, 'the arm is bent at once, also with the hand where it was before the hand-over');
  assert.ok(elbows[1].distanceTo(elbows[3]) > 0.05, 'the elbow moves with the lever');
}
for (const i of [0, 1]) assert.ok(bent[i][0].distanceTo(bent[i + 2][0]) < 1e-6 && bent[i][1].angleTo(bent[i + 2][1]) < 1e-3, 'both rigs bend the arm alike');
const joined = d.cabin.children.filter((o) => o.isBatchedMesh);
assert.equal(joined.length, 1, 'lever, hand and arm are one draw');
const m = new Matrix4(), places = [];
for (let i = 0; i < 4; i++) { joined[0].getMatrixAt(i, m); places.push(new Vector3().setFromMatrixPosition(m)); }
assert.ok(places.some((p) => p.distanceTo(d.sleeve.position) < 1e-5), 'the joined draw has the forearm where the elbow is');

// Gear handle and trim wheels are worked out in the rig: a flight that begins with the gear up has the handle at OFF, the wheels
// stand still without a load on the elevator and stop at the end of the range.
{
  const scene = new Group(), cabin = node(scene, 'interior', [0, 0, 0], false);
  const handle = node(cabin, 'lever_gear', [0, 0, -0.5]), wheel = node(cabin, 'trim_wheel_L', [0.1, 0, -0.4]);
  const rig = createRig(new Group());
  rig.attachCockpit(scene);
  rig.setView('cockpit');
  const turn = (o) => 2 * Math.atan2(o.quaternion.x, o.quaternion.w);
  const fly = (s, v) => { for (let i = 0; i < s * 30; i++) rig.update(1 / 30, { ...state(0.5), onGround: false, ...v }); };
  rig.update(1 / 30, { ...state(0.5), onGround: false, gear: 0 });
  assert.ok(Math.abs(turn(handle) + Math.PI / 4) < 1e-6, 'OFF in the first frame');
  fly(1, { gear: 0.5 });
  assert.ok(Math.abs(turn(handle)) < 1e-6, 'down while the gear comes down');
  const still = wheel.quaternion.clone();
  fly(5, { elevator: 0.01 });
  assert.ok(wheel.quaternion.angleTo(still) < 1e-9, 'no load, no trim');
  fly(1, { elevator: -0.4 });
  assert.ok(wheel.quaternion.angleTo(still) > 0.5, 'a load turns the wheels');
  fly(40, { elevator: -0.4 });
  const end = wheel.quaternion.clone();
  fly(2, { elevator: -0.4 });
  assert.ok(wheel.quaternion.angleTo(end) < 1e-9, 'they stop at the end of the range');
}
console.log('PASS B737 captain: arms follow the thrust levers, in one draw, and again after the hand-over; gear handle and trim wheels');

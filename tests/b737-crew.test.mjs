import assert from 'node:assert/strict';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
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
  node(lever, 'hand_R', [0, 0.3, 0]);
  node(lever, 'wrist_R', [0, 0.3, 0.08], false);
  const sleeve = node(cabin, 'sleeve_R', [0.1, 0.2, -0.16]), upper = node(cabin, 'crew_upper_R', [0.1, 0.2, -0.16]);
  const shoulder = node(cabin, 'shoulder_R', [0.1, 0.4, 0.03], false);
  return { scene, cabin, lever, sleeve, upper, shoulder };
}
const state = (throttle) => ({ onGround: true, gear: 1, aileron: 0, elevator: 0, rudder: 0, engines: [{ throttle }, { throttle }] });
const at = (o) => new Vector3().setFromMatrixPosition(o.matrix);

const d = deck(), first = createRig(new Group()), second = createRig(new Group());
for (const rig of [first, second]) {              // the stand-in hands the same deck to the final model
  rig.attachCockpit(d.scene);
  rig.setView('cockpit');
  const elbows = [];
  for (const throttle of [0, 0.5, 1]) {
    rig.update(1 / 60, state(throttle));
    const wrist = new Vector3(0, 0.3, 0.08).applyQuaternion(d.lever.quaternion).add(d.lever.position);
    assert.ok(at(d.sleeve).distanceTo(d.sleeve.position) < 1e-6, 'the forearm\'s matrix follows its place');
    assert.ok(at(d.upper).distanceTo(d.sleeve.position) < 1e-6, 'upper arm and forearm meet at the elbow');
    const cuff = new Vector3(0, 0, -1).applyQuaternion(d.sleeve.quaternion), way = wrist.clone().sub(d.sleeve.position).normalize();
    assert.ok(cuff.angleTo(way) < 1e-3, 'the forearm points at the cuff');
    elbows.push(d.sleeve.position.clone());
  }
  assert.ok(elbows[0].distanceTo(elbows[2]) > 0.05, 'the elbow moves with the lever');
}
const joined = d.cabin.children.filter((o) => o.isBatchedMesh);
assert.equal(joined.length, 1, 'lever, hand and arm are one draw');
const m = new Matrix4(), places = [];
for (let i = 0; i < 4; i++) { joined[0].getMatrixAt(i, m); places.push(new Vector3().setFromMatrixPosition(m)); }
assert.ok(places.some((p) => p.distanceTo(d.sleeve.position) < 1e-5), 'the joined draw has the forearm where the elbow is');
console.log('PASS B737 captain: arms follow the thrust levers, in one draw');

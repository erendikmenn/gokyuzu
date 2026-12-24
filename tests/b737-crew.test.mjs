import assert from 'node:assert/strict';
import { BoxGeometry, Group, Line3, Matrix4, Mesh, MeshStandardMaterial, Vector3, Quaternion } from 'three';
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
    const end = new Vector3(0, 0, -0.30 * d.upper.scale.z).applyQuaternion(d.upper.quaternion).add(d.upper.position);
    assert.ok(end.distanceTo(d.shoulder.position) < 1e-6, `the upper arm ends in the shoulder at thrust ${throttle}: ${(end.distanceTo(d.shoulder.position) * 100).toFixed(1)} cm off`);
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

// The left hand on the wheel (places as in the cockpit GLB): it goes round with the horn, but neither it nor the forearm may end up
// in the captain's thigh, a rod of 7 to 8 cm from the hip to the knee. Before the hand slid round the horn the forearm ran right through.
{
  const scene = new Group(), cabin = node(scene, 'interior', [0, 0, 0], false);
  const col = node(cabin, 'yoke_col_L', [-0.53, -0.24, -15.88]), wheel = node(col, 'yoke_L', [0, 0.616, 0.138]);
  const grip = node(wheel, 'grip_L', [-0.1755, 0.058, 0.012], false);
  node(grip, 'hand_L', [0, 0, 0]);
  const wrist = node(grip, 'wrist_L', [-0.0477, 0.0075, 0.0533], false);
  const sleeve = node(cabin, 'sleeve_L', [-0.8091, 0.3965, -15.406]);
  node(cabin, 'crew_upper_L', [-0.8091, 0.3965, -15.406]);
  node(cabin, 'shoulder_L', [-0.716, 0.6051, -15.2115], false);
  const thigh = new Line3(new Vector3(-0.625, 0.169, -15.29), new Vector3(-0.805, 0.18, -15.665));
  const rig = createRig(new Group());
  rig.attachCockpit(scene);
  rig.setView('cockpit');
  const near = new Vector3(), p = new Vector3(), cuff = new Vector3();
  const gap = (aileron, elevator) => {
    rig.update(1 / 60, { ...state(0.5), aileron, elevator });
    cuff.copy(wrist.position);
    for (let o = grip; o !== cabin; o = o.parent) cuff.applyQuaternion(o.quaternion).add(o.position);
    let least = Infinity;
    for (let k = 0; k <= 1; k += 0.05) { p.lerpVectors(sleeve.position, cuff, k); least = Math.min(least, p.distanceTo(thigh.closestPointToPoint(p, true, near))); }
    return least;
  };
  gap(0, 0);
  assert.ok(grip.quaternion.angleTo(new Quaternion()) < 1e-9, 'level: the hand as modelled');
  for (let a = -1; a <= 1; a += 0.1) for (const e of [-1, 0, 0.5]) assert.ok(gap(a, e) > 0.118, `forearm clear of the thigh at aileron ${a.toFixed(1)}, elevator ${e}: ${gap(a, e).toFixed(3)} m`);
}

// Gear handle and trim wheels are worked out in the rig: a flight that begins with the gear up has the handle at OFF, the wheels
// follow the stabilizer from mark to mark, for as long as their sound plays (src/audio/mechanics.js).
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
  fly(5, { elevator: 0.4, trim: 0.015 });
  assert.ok(wheel.quaternion.angleTo(still) < 1e-9, 'less than a mark: they stand, whatever the load on the elevator');
  const { clearMechanics, newFlight, updateMotion } = await import('../src/audio/mechanics.js');
  const I = { profile: { mech: { trimWheel: true } } }, s = { t: 0, dt: 1 / 30, gear: 0, flaps: 0, onGround: 0 };
  clearMechanics(I); newFlight(I);
  let seen = 0, heard = 0, apart = 0;
  for (let i = 0; i < 60 * 30; i++) {
    const trim = 0.13 * Math.min(1, i / 1200), was = wheel.quaternion.clone();
    s.trim = trim; s.t += s.dt; updateMotion(I, s, { ...s }, () => {});
    fly(1 / 30, { trim });
    const turns = wheel.quaternion.angleTo(was) > 1e-6, sounds = s.trimMoving === 1;
    seen += turns; heard += sounds; apart += turns !== sounds;
  }
  assert.ok(seen > 45 && seen < 75, `three bursts of two thirds of a second in a minute: ${seen} frames`);
  assert.ok(heard > 45 && apart <= 3, `seen and heard alike, but for the last bit of a burst: ${apart} frames apart`);
}
console.log('PASS B737 captain: arms follow the thrust levers, in one draw, and again after the hand-over; gear handle and trim wheels');

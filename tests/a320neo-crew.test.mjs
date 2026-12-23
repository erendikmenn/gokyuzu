import assert from 'node:assert/strict';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PointLight, Vector3 } from 'three';
import { createRig, leverAngle } from '../src/aircraft/a320neo/model.js';

// The A320 flight deck on a small stand-in: levers stand in the marks that the GLB carries, the captain's hand is part of the
// thrust lever, forearm and upper arm follow it, also in the joined draw, whichever rig gets the deck.
const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
globalThis.location = { search: '' };

const THRUST = [30, 16, 10, -15, -25, -35], FLAP = [-23, -11, 2, 14, 26], BRAKE = [-16, 6, 27], D = Math.PI / 180;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
assert.equal(leverAngle(THRUST, 0), 10, 'idle stop');
near(leverAngle(THRUST, 0.9), -15);                    // CL
assert.equal(leverAngle(THRUST, 0.92), -25, 'FLX/MCT detent');
assert.equal(leverAngle(THRUST, 1), -35, 'TO/GA stop');
assert.equal(leverAngle(THRUST, 0, 1), 16, 'reverse idle: behind the idle stop, however far the sleeve is open');
near(leverAngle(THRUST, 0.5, 1), 23); near(leverAngle(THRUST, 1, 1), 30);      // full reverse
assert.equal(leverAngle(THRUST, 1, 0, true), -15, 'the levers stay at CL while the autothrust flies');

const crew = new MeshStandardMaterial({ name: 'crew' }), hard = new MeshStandardMaterial({ name: 'ck_controls' });
function node(parent, name, at, mat = crew) {
  const o = mat ? new Mesh(new BoxGeometry(0.05, 0.05, 0.05), mat) : new Group();
  o.name = name;
  o.position.set(...at);
  parent.add(o);
  return o;
}
const scene = new Group(), cabin = node(scene, 'interior', [0, 0, 0], null);
Object.assign(cabin.userData, { thrustLever: THRUST, flapLever: FLAP, speedbrakeLever: BRAKE });
const thr = [1, 2].map((i) => node(cabin, 'ck_thr_' + i, [0.05 * i, 0, -0.5], hard));
const flap = node(cabin, 'ck_flap_lever', [0.3, 0, 0], hard), brake = node(cabin, 'ck_sb_lever', [-0.3, 0, 0], hard), wheel = node(cabin, 'ck_trimwheels', [0, 0, 0.3], hard);
const mate = node(cabin, 'ck_stick_fo', [1, 0, 0], hard), stick = node(cabin, 'ck_stick_capt', [-1, 0, 0], hard);
const grip = node(thr[0], 'grip_R', [0, 0.3, 0], null);        // (the hand turns about the knob of the lever)
node(grip, 'hand_R', [0, 0, 0]);
node(grip, 'wrist_R', [0, 0, 0.08], null);
const sleeve = node(cabin, 'sleeve_R', [0.1, 0.2, -0.16]), upper = node(cabin, 'crew_upper_R', [0.1, 0.2, -0.16]);
const pedal = node(cabin, 'ck_pedal_capt_L', [-0.1, -0.5, -0.9], hard), shin = node(cabin, 'sleeve_foot_L', [-0.1, -0.1, -0.5]);
node(pedal, 'boot_L', [0, 0.1, 0]);
node(pedal, 'wrist_foot_L', [0, 0.1, 0.05], null);
node(cabin, 'crew_body', [0, 0, 0]);
for (const n of ['ck_panelsA', 'ck_panelsB', 'ck_shell', 'ck_switches']) node(cabin, n, [0, 0, 0], new MeshStandardMaterial({ name: n }));
const shoulder = node(cabin, 'shoulder_R', [0.1, 0.4, 0.03], null);
const lengths = [shoulder.position.distanceTo(sleeve.position), sleeve.position.distanceTo(new Vector3(0.05, 0.3, -0.42))];

const state = (o = {}) => ({ onGround: false, athr: false, gear: 0, aileron: 0, elevator: 0, rudder: 0, flaps: 0, slats: 0, ...o, engines: [0, 1].map(() => ({ throttle: o.throttle || 0, reverser: o.reverser || 0 })) });
const tilt = (o) => 2 * Math.atan2(o.quaternion.x, o.quaternion.w) / D;
const first = [];
scene.traverse((o) => first.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
for (const rig of [createRig(new Group()), createRig(new Group())]) {      // the stand-in hands the same deck to the final model
  for (const [o, p, q, s] of first) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); }      // (src/app/main.js restoreNodes)
  rig.attachCockpit(scene);
  rig.setView('cockpit');
  const run = (o, n = 240) => { for (let i = 0; i < n; i++) rig.update(1 / 60, state(o)); };
  const lamp = new PointLight(), elbows = [];
  rig.illuminateCockpit(lamp, 1); near(crew.color.r, 0.45);      // (white shirts at night, whichever rig has the deck)
  rig.illuminateCockpit(lamp, 0); near(crew.color.r, 1);
  run({}, 1); near(tilt(thr[0]), 10, 0.05);                      // a deck that arrives in flight: levers at their marks at once
  for (const [throttle, want] of [[0, 10], [0.45, -2.5], [0.93, -25], [1, -35]]) {
    run({ throttle });
    for (const t of thr) near(tilt(t), want, 0.05);
    near(tilt(grip) / tilt(thr[0]), -0.8, 1e-3);                            // the hand stays nearly level, whatever the lever does
    const wrist = new Vector3(0, 0, 0.08).applyQuaternion(grip.quaternion).add(grip.position).applyQuaternion(thr[0].quaternion).add(thr[0].position);
    assert.ok(new Vector3().setFromMatrixPosition(upper.matrix).distanceTo(sleeve.position) < 1e-6, 'upper arm and forearm meet at the elbow');
    const cuff = new Vector3(0, 0, -1).applyQuaternion(sleeve.quaternion);
    assert.ok(cuff.angleTo(wrist.clone().sub(sleeve.position)) < 1e-3, 'the forearm points at the cuff');
    near(wrist.distanceTo(sleeve.position), lengths[1], 1e-3);              // neither bone gets longer
    elbows.push(sleeve.position.clone());
  }
  assert.ok(elbows[0].distanceTo(elbows[3]) > 0.05, 'the elbow moves with the lever');
  run({ throttle: 1, athr: true }); near(tilt(thr[0]), -15, 0.05);
  run({ throttle: 0, athr: true, onGround: true }); near(tilt(thr[0]), 10, 0.05);      // (autoland: idle on the runway)
  // flap lever: at the new mark as soon as the surfaces start, in both directions
  run({ flaps: 0, slats: 0 }); near(tilt(flap), FLAP[0], 0.05);
  run({ flaps: 0, slats: 0.02 }, 1); run({ flaps: 0, slats: 0.03 }); near(tilt(flap), FLAP[1], 0.05);
  run({ flaps: 0.29, slats: 0.67 }); run({ flaps: 0.30, slats: 0.68 }, 1); near(tilt(flap), FLAP[1], 6);
  run({ flaps: 0.31, slats: 0.69 }); near(tilt(flap), FLAP[2], 0.05);
  run({ flaps: 1, slats: 1 }); near(tilt(flap), FLAP[4], 0.05);
  run({ flaps: 0.98, slats: 0.99 }); near(tilt(flap), FLAP[3], 0.05);
  // speedbrake lever: the ground spoilers leave it alone
  run({ spoilers: 1 }); near(tilt(brake), BRAKE[0], 0.05);
  run({ speedbrake: 0.5 }); near(tilt(brake), BRAKE[1], 0.05);
  run({ speedbrake: 1 }); near(tilt(brake), BRAKE[2], 0.05);
  const still = mate.quaternion.clone();
  run({ elevator: 1, trim: 1 });
  assert.ok(stick.quaternion.angleTo(still) > 0.1 && mate.quaternion.equals(still), 'the two side sticks are not connected');
  assert.ok(Math.abs(wheel.quaternion.x) > 1e-3, 'the trim wheels turn with the stabilizer');
  run({ elevator: 1, athr: true });
  assert.ok(stick.quaternion.angleTo(still) < 1e-3, 'the autopilot flies: the side stick is locked upright');
  // pedals: the boot goes with the pedal, the shin points at the ankle (in the matrix that is drawn, not only in the pose)
  for (const rudder of [1, -1]) {
    run({ rudder });
    const ankle = new Vector3(0, 0.1, 0.05).applyQuaternion(pedal.quaternion).add(pedal.position).sub(shin.position).normalize();
    assert.ok(new Vector3(0, 0, -1).transformDirection(shin.matrix).angleTo(ankle) < 1e-3, 'the shin follows the pedal');
  }
  run({});
}
const joined = cabin.children.filter((o) => o.isBatchedMesh);
assert.equal(joined.length, 2, 'levers one draw, crew one draw; joined once, though two rigs had the deck');
const m = new Matrix4(), places = [], arm = joined.find((b) => b.material === crew);
for (let i = 0; i < arm.instanceCount; i++) { arm.getMatrixAt(i, m); places.push(new Vector3().setFromMatrixPosition(m)); }
assert.ok(places.some((p) => p.distanceTo(sleeve.position) < 1e-5), 'the joined draw has the forearm where the elbow is');

console.log('PASS A320 flight deck: levers in their marks, arms follow, one draw per material');

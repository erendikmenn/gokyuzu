// Moving parts of the real aircraft files: what hangs together stays together, and a lever goes the way it goes in the aircraft.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { build, have, place, settle } from './real-rigs.mjs';

if (!have('a320neo')) { console.log('SKIP the aircraft files are not here'); process.exit(0); }
const D = Math.PI / 180, cm = (m) => `${(m * 100).toFixed(1)} cm`;

// ---- A320neo: the nose gear's torque links hold the piston, so they turn with the wheels
for (const phone of ['', '.phone']) {
  const rig = await build('a320neo', { phone }), node = (n) => rig.object.getObjectByName(n);
  const link = node('gear_nose_tl_lo'), end = node('gear_nose_tl_end');
  assert.ok(link && end, 'the nose gear has its torque links');
  settle(rig, { steer: 0 });
  const tip = link.worldToLocal(place(end));
  for (const [deg, c] of [[10, 0.35], [30, 0.35], [-60, 0.35], [30, 0], [30, 0.7], [75, 0.35], [0, 0.35]]) {
    settle(rig, { steer: deg * D, gearCompression: [c, c, c] });
    const gap = link.localToWorld(tip.clone()).distanceTo(place(end));
    assert.ok(gap < 0.03, `a320neo${phone}: at ${deg}° of steering the torque link is ${cm(gap)} from the piston`);
  }
}

// ---- the gear lever: up for wheels up
for (const [id, name] of [['f16', 'cockpit_gear_handle'], ['f22', 'cockpit_gear'], ['f35', 'cockpit_gear'], ['f4', 'cockpit_gear'], ['nf5', 'cockpit_gear'], ['a320neo', 'ck_gear_lever'], ['b737', 'lever_gear']]) {
  const rig = await build(id, { cockpit: true }), lever = rig.object.getObjectByName(name);
  assert.ok(lever, `${id} has ${name}`);
  let mesh = lever;
  lever.traverse((m) => { if (m.isMesh && m.geometry.boundingBox) mesh = m; });
  const b = mesh.geometry.boundingBox, knob = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z);
  const at = (over) => { settle(rig, over); return knob.clone().applyMatrix4(mesh.matrixWorld).y; };
  const down = at({ gear: 1 }), up = at({ gear: 0, onGround: false, airspeed: 120 });
  assert.ok(up - down > 0.03, `${id}: the lever moves ${cm(up - down)} up when the gear comes up`);
}

console.log('PASS torque links hold, gear levers go up with the wheels');

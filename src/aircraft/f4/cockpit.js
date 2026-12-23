// The front cockpit while it is looked at (f4_cockpit.glb, blender/aircraft/f4/cockpit.py): live dials, moving controls and the
// hands and feet on them. Two things here are pictures of their own: the gear handle leads the legs, the drag chute handle
// follows the chute of model.js.
import * as THREE from 'three';
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts } from '../cockpit-parts.js';
import { dialQuads } from './instruments.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** Radians about the hinge (stick, throttles, handles) and metres (pedals) at full travel. Estimates: T.O. gives no travel. */
export const TRAVEL = { pitch: .17, roll: .15, throttle: .20, pedal: .045, gear: .42, chute: .62 };
const PARTS = ['cockpit_stick', 'cockpit_throttle', 'cockpit_pedal_L', 'cockpit_pedal_R', 'cockpit_gear', 'cockpit_chute'];

// Unseen until the host has given it a picture
const blank = new THREE.MeshBasicMaterial({ visible: false, transparent: true });

/** One mesh with a square per dial, on the planes the file marks (nodes dials_*, `places` in their extras). */
function dials(cabin) {
  const position = [], normal = [], uv = [], index = [], p = new THREE.Vector3(), into = new THREE.Matrix4();
  cabin.updateWorldMatrix(true, true);
  cabin.traverse((o) => {
    if (!o.userData.places) return;
    const q = dialQuads(JSON.parse(o.userData.places)), first = position.length / 3;
    into.copy(cabin.matrixWorld).invert().multiply(o.matrixWorld);
    for (let i = 0; i < q.position.length; i += 3) {
      position.push(...p.fromArray(q.position, i).applyMatrix4(into));
      normal.push(...p.fromArray(q.normal, i).transformDirection(into));
    }
    uv.push(...q.uv);
    for (const i of q.index) index.push(first + i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, blank);
  mesh.name = 'screen_instruments';
  cabin.add(mesh);
  return mesh;
}

// A cockpit that came with the stand-in moves over to the full model (src/app/main.js): put together only once
const known = new WeakMap();

/** { screens, update(dt, v, chute) } of the loaded cockpit. */
export function livingCockpit(cabin) {
  if (known.has(cabin)) known.get(cabin).hold();          // (its nodes were put back where the file has them)
  else known.set(cabin, bring(cabin));
  return known.get(cabin);
}

function bring(cabin) {
  const screens = { screen_instruments: dials(cabin) };
  for (const n of ['screen_hud', 'screen_mfd_L', 'screen_rwr']) {
    const o = cabin.getObjectByName(n);
    if (o?.isMesh) { screens[n] = o; o.castShadow = false; if (n === 'screen_hud') { o.material = blank; o.renderOrder = 2; } }
  }
  const [stick, lever, left, right, gear, chute] = PARTS.map((n) => {
    const node = cabin.getObjectByName(n);
    return node && { node, z: node.position.z, rest: node.quaternion.clone() };
  });
  let arms = bindArms(cabin);
  const parts = batchParts(cabin, movingParts(cabin, PARTS));
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  const turn = (a, x, z = 0) => { if (a) a.node.quaternion.copy(a.rest).multiply(q.setFromEuler(e.set(x, 0, z))); };
  let was = null, want = 1, handle = 1, pull = 0;
  return {
    screens, parts,
    hold() { arms = bindArms(cabin); },
    update(dt, v, chuteOut) {
      turn(stick, TRAVEL.pitch * clamp(v.elevator ?? 0, -1, 1), -TRAVEL.roll * clamp(v.aileron ?? 0, -1, 1));
      turn(lever, TRAVEL.throttle * (1 - 2 * clamp(v.engines?.[0]?.throttle ?? 0, 0, 1)));
      const push = TRAVEL.pedal * clamp(v.rudder ?? 0, -1, 1);
      if (right) right.node.position.z = right.z - push;
      if (left) left.node.position.z = left.z + push;
      const g = clamp(v.gear ?? 1, 0, 1);
      want = g >= 1 ? 1 : g <= 0 ? 0 : was === null || g === was ? want : g > was ? 1 : 0;
      handle = was === null ? want : handle + clamp(want - handle, -4 * dt, 4 * dt);
      was = g;
      turn(gear, TRAVEL.gear * (2 * handle - 1));              // down with the wheels down
      pull += clamp(+!!chuteOut - pull, -3 * dt, 3 * dt);
      turn(chute, -TRAVEL.chute * pull);
      arms?.();
      parts?.update();
    },
  };
}

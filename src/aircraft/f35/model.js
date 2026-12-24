import * as THREE from 'three';
import { createAirshowRig } from '../airshow-rig.js';
import { batchParts, movingParts } from '../cockpit-parts.js';
import { addHelmet } from './helmet.js';
import { NIGHT } from './night.js';
import spec from './spec.js';

const asset = name => new URL(`../../../assets/aircraft/f35/${name}.glb`, import.meta.url).href;

// Everything that moves in the cockpit, drawn in one call per material.
const CONTROLS = ['cockpit_stick', 'cockpit_throttle', 'cockpit_gear', 'cockpit_arch', 'sleeve_L', 'sleeve_R'];

export const model = {
  url: asset('f35'),
  lodUrl: asset('f35_lod'),
  cockpitUrl: asset('f35_cockpit'),
  displays: { screen_wide: 'f35.panorama', screen_helmet: 'f35.hud' },
  thumbnail: 'renders/aircraft/f35/thumb.jpg',
};

const { length, span, height } = spec;

// The nozzle's flaps lean about their front edge, all in one draw: the exit is modelled half open and a morph target
// moves every vertex away from the axis in proportion to its distance from the hinge.
const LEAN = .062;
function nozzleFlaps(group) {
  const meshes = [];
  group?.updateMatrixWorld(true);
  group?.traverse(o => { if (o.isMesh) meshes.push(o); });
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    if (!geo.morphAttributes.position) {
      const to = group.matrixWorld.clone().invert().multiply(mesh.matrixWorld), back = to.clone().invert();
      const at = geo.attributes.position, shift = new Float32Array(at.count * 3), p = new THREE.Vector3(), q = new THREE.Vector3();
      for (let i = 0; i < at.count; i++) {
        p.fromBufferAttribute(at, i);
        q.copy(p).applyMatrix4(to);
        const k = LEAN * Math.max(0, q.z) / (Math.hypot(q.x, q.y) || 1);
        q.x *= 1 + k; q.y *= 1 + k;
        q.applyMatrix4(back).sub(p).toArray(shift, i * 3);
      }
      geo.morphAttributes.position = [new THREE.BufferAttribute(shift, 3)];
      geo.morphTargetsRelative = true;
    }
    mesh.material = mesh.material.clone();     // (one with a morph target takes its own program)
    mesh.updateMorphTargets();
  }
  return open => { for (const mesh of meshes) mesh.morphTargetInfluences[0] = 2 * open - 1; };
}

// A main leg does more than swing about one axis: it leans in while it folds forward and turns a quarter about itself on
// the way, so that the wheel passes the door opening on edge and then lies flat in the flank.
const smooth = t => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const LEG = { offset: .28, stowed: [-.28, -.16, -.96], turn: [.35, .95] };
function mainLeg(scene, s, side) {
  const leg = scene.getObjectByName('gear_main_' + side), wheel = scene.getObjectByName('wheel_main_' + side);
  const cover = scene.getObjectByName('gear_door_wheel_' + side);
  const down = new THREE.Vector3(), folded = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const hinge = new THREE.Vector3(0, s * .045, s).normalize();
  if (leg && wheel) {
    down.copy(wheel.position); down.x -= s * LEG.offset; down.normalize();
    folded.setFromUnitVectors(down, new THREE.Vector3(...LEG.stowed).setX(s * LEG.stowed[0]).normalize());
  }
  return gear => {
    if (leg?.visible && wheel) {
      const up = 2 * Math.asin(Math.min(1, Math.max(0, leg.quaternion.x)));     // (the shared rig's angle: 0 down, 1 up)
      leg.quaternion.identity().slerp(folded, up)
        .multiply(turn.setFromAxisAngle(down, -s * Math.PI / 2 * smooth((up - LEG.turn[0]) / (LEG.turn[1] - LEG.turn[0]))));
    }
    // The long door over the wheel is open only while the leg passes.
    cover?.quaternion.setFromAxisAngle(hinge, 1.75 * smooth(gear / .17) * (1 - smooth((gear - .9) / .1)));
  };
}

/** At night (../night-skin.js). Formation strips, green, outboard on each fin along its leading edge and in two pieces on the edge above each intake:
 *  places and colour from a photograph of an F-35A that takes off at night (DVIDS 7385681, 17 August 2022; 7385683 shows them again); it shows none
 *  on the wing tips. Their brightness is chosen by eye. */
export const NIGHT_SKIN = {
  type: 'f35', skin: /^skin/, leave: /^(canopy|visor|shell|metal|soft|glow|cloth|atlas)/,
  look: { paint: .30, edge: .5 },
  burner: { at: [0, .02, 7.9], power: 12, exit: [0, .02, 6.4, .46] },
  plates: { color: [.24, .62, .13], on: [
    [[1.736, .27, -2.85], [1.752, .27, -2.42], [.97, .25, -.03]],
    [[1.756, .27, -2.28], [1.757, .27, -1.85], [.97, .25, 0]],
    [[1.80, 1.11, 4.51], [2.044, 1.78, 5.08], [.955, -.29, -.07], .06],
  ] },
};

export function createRig(scene) {
  const rig = createAirshowRig(scene, {
    id: spec.id,
    bounds: { length, span, height, radius: 8.22 },
    mainRadius: .393, noseRadius: .277,
    night: NIGHT,
    gear: { nose: 1.545, main: 1, noseDoor: 1.62, mainDoor: .92 },
    nozzle: { radius: .46, throat: .5, depth: .72 },
    coat: NIGHT_SKIN,
    // A force-sensing side stick: it only leans a little.
    stickTravel: [.15, .16],
    axes: {
      // The belly rises towards the nose, and the door hinges with it.
      gear_door_nose_L: [0, .075, -1], gear_door_nose_R: [0, -.075, 1],
      ctl_lef_L: [1, 0, -.54], ctl_lef_R: [1, 0, .54],
      ctl_rudder_L: [-.38, 1, .62], ctl_rudder_R: [.38, 1, .62],
    },
  });
  // The F-35A has one flaperon on each wing instead of a flap and an aileron. There is no brake panel either: both
  // flaperons rise and the rudders spread (deflections by eye).
  const flaperons = [[-1, 'L'], [1, 'R']].map(([s, side]) => [s, scene.getObjectByName('ctl_flaperon_' + side), new THREE.Vector3(1, 0, -s * .02).normalize()]);
  const legs = [[-1, 'L'], [1, 'R']].map(([s, side]) => mainLeg(scene, s, side));
  const flaps = nozzleFlaps(scene.getObjectByName('nozzle_flaps'));
  let open = .5;
  let helmet = null, handle = null, parts = null, inside = false, down = 1, last = 1;
  // Nozzle, probes, sensor window and nose doors: in the camera's cone, but out of the pilot's sight. The first three are
  // one mesh of the fixed airframe: only its material goes, or the airframe would no longer cast its shadow in one piece.
  const unseen = ['L', 'R'].map(side => scene.getObjectByName('gear_door_nose_' + side)).filter(Boolean), hot = [];
  scene.traverse(o => { if (o.isMesh && o.material.name === 'titanium') hot.push(o); });
  const { update, attachCockpit, illuminateCockpit, setView } = rig;
  rig.setView = view => {
    setView(view);
    inside = view === 'cockpit';
    for (const part of unseen) part.visible = view !== 'cockpit';
    for (const part of hot) part.material.visible = view !== 'cockpit';
  };
  rig.attachCockpit = root => {
    if (root && !helmet) helmet = addHelmet(root);
    attachCockpit(root);
    handle = root?.getObjectByName('cockpit_gear') || null;
    parts = root ? batchParts(root, movingParts(root, CONTROLS)) : null;
  };
  rig.illuminateCockpit = (light, night) => {
    illuminateCockpit(light, night);
    helmet?.dim(Math.min(1, Math.max(0, night || 0)));
  };
  rig.update = (dt, v) => {
    update(dt, v);
    for (const leg of legs) leg(v.gear ?? 1);
    for (const [s, part, hinge] of flaperons) {
      part?.quaternion.setFromAxisAngle(hinge, .46 * (v.flaps || 0) - s * .38 * (v.aileron || 0) - .4 * (v.speedbrake || 0));
    }
    const target = Math.min(1, Math.max(0, v.engines?.[0]?.nozzle ?? .5));
    open += Math.max(-dt * 1.1, Math.min(dt * 1.1, target - open));
    flaps(open);
    helmet?.follow();
    if (handle) {
      // The handle leads: it is thrown as soon as the gear begins to move.
      const gear = v.gear ?? 1;
      if (gear !== last) { down = gear > last ? 1 : 0; last = gear; } else if (gear === 0 || gear === 1) down = gear;
      const to = down ? .52 : -.52;
      handle.rotation.x += Math.max(-dt * 6, Math.min(dt * 6, to - handle.rotation.x));
    }
    if (inside) parts?.update();
  };
  return rig;
}

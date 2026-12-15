// Flight-only rig for the game's original airshow models. The offline builds put
// rigid groups at their pivots in the aircraft frame. No per-frame name lookups.
import * as THREE from 'three';
import { rigidShadowProxies } from '../core/shadow-proxy.js';

const X = [1, 0, 0], Y = [0, 1, 0];
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const empty = {};
const forearmAxis = new THREE.Vector3(0, 0, -1);

// The hand mesh rides on a moving grip. Link its wrist marker back to the
// jacket elbow. The cuff compresses along the sleeve without stretching the
// hand or the diameter of the forearm. No skinning or per-frame allocations.
function bindSleeve(cabin, grip, side) {
  const arm = cabin.getObjectByName('sleeve_' + side);
  const wrist = grip?.getObjectByName('wrist_' + side);
  if (!arm || !wrist || arm.parent !== grip.parent || wrist.parent !== grip) return null;
  const delta = new THREE.Vector3(), previous = new THREE.Vector3();
  const length = delta.copy(wrist.position).add(grip.position).distanceTo(arm.position);
  if (length < 1e-4) return null;
  return () => {
    delta.copy(wrist.position).applyQuaternion(grip.quaternion).add(grip.position).sub(arm.position);
    if (previous.equals(delta)) return;
    previous.copy(delta);
    arm.scale.z = delta.length() / length;
    arm.quaternion.setFromUnitVectors(forearmAxis, delta.normalize());
  };
}

function gradient(w, h, ink) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; ++y) for (let x = 0; x < w; ++x) {
    data.set(ink((x + .5) / w, (y + .5) / h), 4 * (y * w + x));
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };

function lighting(root, node) {
  const glow = gradient(48, 48, (u, v) => {
    const r = 4 * ((u - .5) ** 2 + (v - .5) ** 2);
    return [255, 255, 255, 255 * clamp(Math.exp(-34 * r) + .32 * Math.exp(-5 * r))];
  });
  function bulb(name, color, size) {
    const socket = node('light_' + name);
    if (!socket) return null;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, color, map: glow }));
    sprite.scale.setScalar(size);
    sprite.visible = false;
    sprite.renderOrder = 12;
    socket.add(sprite);
    return sprite;
  }
  const red = 0xff3324, white = 0xfff7de;
  const navL = bulb('nav_L', red, .84), navR = bulb('nav_R', 0x43ff94, .84), tail = bulb('tail', white, .52);
  const beacon = bulb('beacon_top', red, 1.18), beaconLow = bulb('beacon_bottom', red, 1.18);
  const flashL = bulb('strobe_L', white, 1.35), flashR = bulb('strobe_R', white, 1.35);
  const landing = bulb('landing', white, 1.05);
  // Keep the light count stable even with the nose leg hidden. Vary intensity only.
  let beam;
  if (landing) {
    beam = new THREE.SpotLight(white, 0, 245, .23, .66, 1.64);
    beam.position.copy(node('light_landing').getWorldPosition(new THREE.Vector3()));
    beam.target.position.copy(beam.position).add(new THREE.Vector3(0, -.13, -3));
    root.add(beam, beam.target);
  }
  return (t, lights, down) => {
    const nav = !!lights.nav;
    if (navL) navL.visible = nav;
    if (navR) navR.visible = nav;
    if (tail) tail.visible = nav;
    const pulse = !!lights.beacon && t % 1.15 < .12;
    if (beacon) beacon.visible = pulse;
    if (beaconLow) beaconLow.visible = pulse;
    const phase = t % 1.36;
    const strobe = !!lights.strobe && (phase < .05 || (phase > .13 && phase < .18));
    if (flashL) flashL.visible = strobe;
    if (flashR) flashR.visible = strobe;
    if (beam) {
      beam.intensity = down ? (lights.landing ? 410 : lights.taxi ? 120 : 0) : 0;
      landing.visible = beam.intensity > 0;
    }
  };
}

// Vertex-free gradient animation on a tapered mesh. One translucent pass per
// engine in the outside views, zero with idle engines or from inside.
function exhaust(node, radius) {
  const map = gradient(2, 128, (_, v) => {
    const a = (1 - v) ** 1.65 * (.6 + .16 * Math.cos(29 * v) + .24 * Math.exp(-20 * v));
    return [255 - 96 * v, 166 - 56 * v, 112 + 140 * v, 255 * a];
  });
  const geo = new THREE.CylinderGeometry(.13 * radius, .89 * radius, 1, 24, 1, true);
  geo.translate(0, .5, 0).rotateX(Math.PI / 2);
  const parts = [];
  for (let i = 1; i <= 2; i++) {
    const anchor = node('nozzle_' + i);
    if (!anchor) continue;
    const material = new THREE.MeshBasicMaterial({ ...additive, map, side: THREE.DoubleSide });
    material.forceSinglePass = true;
    const flame = new THREE.Mesh(geo, material);
    flame.visible = false;
    anchor.add(flame);
    parts.push(flame);
  }
  return (v, t, inside) => {
    for (let i = 0; i < parts.length; ++i) {
      const flame = parts[i], level = v.engines?.[i]?.afterburner || 0;
      flame.visible = !inside && level > .004;
      if (!flame.visible) continue;
      flame.scale.z = radius * (1 + 6 * level) * (1 + .028 * Math.sin(57 * t + i));
      flame.material.opacity = (.8 + .13 * Math.cos(29 * t + i)) * level;
    }
  };
}

export function createAirshowRig(scene, {
  id, bounds, axes = {}, noseRadius = .32, mainRadius = .45, canopyAngle = -.65, plumeRadius = .54,
} = {}) {
  const object = new THREE.Group();
  object.name = id + '_rig';
  object.add(scene);
  object.updateMatrixWorld(true);
  const node = name => scene.getObjectByName(name);
  const pos = name => node(name).getWorldPosition(new THREE.Vector3());
  const contacts = ['contact_nose', 'contact_main_L', 'contact_main_R'].map((name, i) =>
    ({ name, position: pos(name), kind: i ? 'main' : 'nose' }));
  const eye = { pilot: pos('eye_pilot') };
  const moving = new Set();
  function hinge(name, axis = X) {
    const part = node(name);
    if (!part) return () => {};
    moving.add(part);
    const a = new THREE.Vector3(...(axes[name] || axis)).normalize();
    return radians => part.quaternion.setFromAxisAngle(a, radians);
  }
  const canopy = hinge('canopy');
  const steer = hinge('gear_nose_steer', Y);
  const wings = ['L', 'R'].map((suffix, i) => {
    const s = i ? 1 : -1;
    const aileron = hinge('ctl_aileron_' + suffix), flap = hinge('ctl_flaperon_' + suffix);
    const stab = hinge('ctl_stabilator_' + suffix), rudder = hinge('ctl_rudder_' + suffix, Y);
    const leading = hinge('ctl_lef_' + suffix);
    const noseDoor = hinge('gear_door_nose_' + suffix, [0, 0, s]);
    const door = hinge('gear_door_main_' + suffix, [0, 0, s]);
    return (v, doors) => {
      const a = v.aileron || 0, brake = v.speedbrake || 0;
      aileron(-s * a * .39 - .42 * brake);
      flap(.46 * (v.flaps || 0) - s * a * .22 + .33 * brake);
      stab(-.38 * (v.elevator || 0) - s * a * .08);
      leading(-.32 * (v.slats || 0));
      rudder(.4 * (v.rudder || 0) + s * .27 * brake);
      noseDoor(doors * 1.43);
      door(doors * 1.48);
    };
  });
  const wheels = ['nose', 'main_L', 'main_R'].map((name, i) => {
    const group = node('gear_' + name);
    const wheel = node('wheel_' + name);
    const swing = hinge('gear_' + name, i ? [0, 0, i === 1 ? 1 : -1] : [-1, 0, 0]);
    const spin = hinge('wheel_' + name);
    const restY = wheel?.position.y, radius = i ? mainRadius : noseRadius;
    let angle = 0;
    return (dt, v, extension) => {
      if (group) group.visible = extension > 0;
      if (!extension) return;
      swing((1 - extension) * 1.56);
      if (wheel) {
        angle = (angle - dt * (v.wheelSpeed || 0) / radius) % (2 * Math.PI);
        spin(angle);
        wheel.position.y = restY + .09 * ((v.gearCompression?.[i] ?? .35) - .35);
      }
    };
  });
  const lit = lighting(object, node), glow = exhaust(node, plumeRadius);
  const lite = node('interior_lite'), pilot = node('pilot');
  const panes = [];
  scene.traverse(o => {
    if (o.isMesh && o.material.name === 'canopy_glass') {
      o.material = o.material.clone();
      o.material.depthWrite = false;
      o.material.forceSinglePass = true;
      panes.push([o, o.material.opacity]);
    }
  });
  const screens = {};
  const legends = new Set();
  const daylight = new THREE.Color(0xfff5ea), instrumentLight = new THREE.Color(0x88ccde);
  let previousLight = null;
  // Reuse the host's permanent cabin fill. The blue-green bounce from the
  // displays falls off toward the rails. No extra dynamic lights or passes.
  function illuminateCockpit(light, night) {
    if (light !== previousLight) {
      light.position.copy(eye.pilot);
      light.position.x -= .076;
      light.position.y += .145;
      light.position.z += .098;
      previousLight = light;
    }
    const t = clamp(night || 0);
    light.intensity = inside ? 2.04 - .72*t : 0;
    if (!inside) return;
    light.color.copy(daylight).lerp(instrumentLight, t);
    for (const m of legends) m.emissiveIntensity = .015 + .62*t;
    const screen = screens.screen_wide?.material;
    if (screen?.isMeshBasicMaterial && screen.map) screen.color.setScalar(1 - .43*t);
  }
  let inside = false, cabin, stick, lever, arch, t = 0;
  let sleeveL, sleeveR;
  function visibility() {
    if (lite) lite.visible = !(inside && cabin);
    if (pilot) pilot.visible = !inside;
    if (cabin) cabin.visible = inside;
    for (const [pane, opacity] of panes) pane.material.opacity = inside ? .025 : opacity;
  }
  function attachCockpit(root) {
    if (!root || cabin) return;
    cabin = root;
    object.add(cabin);
    cabin.traverse(o => {
      if (!o.isMesh) return;
      const mat = o.material;
      if (mat?.map && mat.emissive && (mat.name === 'placards' || mat.name === 'atlas')) {
        // The printed labels and the backlight share the same GPU texture.
        if (mat.emissiveMap !== mat.map) {
          mat.emissiveMap = mat.map;
          mat.emissive.setRGB(.22,.78,.68);
          mat.emissiveIntensity = .015;
          mat.needsUpdate = true;
        }
        legends.add(mat);
      }
      if (o.name.startsWith('screen_')) {
        screens[o.name] = o;
        if (o.name === 'screen_hud') o.renderOrder = 6;
      }
    });
    stick = cabin.getObjectByName('cockpit_stick');
    lever = cabin.getObjectByName('cockpit_throttle');
    arch = cabin.getObjectByName('cockpit_arch');
    sleeveL = bindSleeve(cabin, lever, 'L');
    sleeveR = bindSleeve(cabin, stick, 'R');
    visibility();
  }
  function update(dt, v) {
    t += dt;
    const gear = clamp(v.gear ?? 1);
    const down = ease((gear - .15) / .78);
    const doors = ease(gear / .17);
    wings[0](v, doors);
    wings[1](v, doors);
    const angle = (v.canopy || 0) * canopyAngle;
    canopy(angle);
    if (arch) arch.rotation.x = angle;
    steer(-(v.steer || 0));
    for (const wheel of wheels) wheel(dt, v, down);
    lit(t, v.lights || empty, down > .95);
    glow(v, t, inside);
    if (inside && stick) stick.rotation.set(.26 * (v.elevator || 0), 0, -.24 * (v.aileron || 0));
    if (inside && lever) lever.rotation.x = .35 - .66 * (v.engines?.[0]?.throttle || 0);
    if (inside) {
      sleeveL?.();
      sleeveR?.();
    }
  }
  let shadows = typeof location !== 'undefined' && new URLSearchParams(location.search).get('acshadow') === '0';
  function shadowProxies() {
    if (shadows) return [];
    const result = rigidShadowProxies(scene, { moving, toggles: new Set([lite, pilot].filter(Boolean)) });
    if (result.length) shadows = true;
    return result;
  }
  return {
    object, eye, bounds, contacts, screens, update, attachCockpit, shadowProxies, illuminateCockpit,
    get cockpitReady() { return !!cabin; },
    setView(view) {
      const next = view === 'cockpit';
      if (inside !== next) { inside = next; visibility(); }
    },
  };
}

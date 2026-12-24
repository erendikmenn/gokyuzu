// Boeing 737-800 (CFM56-7B, blended winglets) — runtime rig for the Blender-built GLB.
// Node names follow CONTRACTS-SF.md §5.1. Pivot nodes have their local +X on the hinge line; a positive
// rotation about local X moves a trailing edge DOWN (wing surfaces), the rudder trailing edge RIGHT,
// and gear legs towards RETRACTED. Fans spin about their local Z (engine axis).
import * as THREE from 'three';
import { singlePassFlatGlass } from '../glass.js';
import { rigidShadowProxies, webglHost } from '../../core/shadow-proxy.js';
import { cacheRigidParts } from '../static-parts.js';
import { stowedParts } from '../stowed.js';
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts as crewAnd } from '../cockpit-parts.js';
import { nightSkin } from '../night-skin.js';
import { nightCockpit } from '../cockpit-night.js';
import { NIGHT, NIGHT_SKIN, cabinWindows } from './night.js';

// URLs resolve against the repo root whatever page imports this module (index.html or dev/*.html).
const repo = (p) => new URL(`../../../${p}`, import.meta.url).href;

// Flight deck: everything the pilots move, and the captain's arms (blender/aircraft/b737/flightcrew.py).
const DECK_PARTS = ['yoke_col_L', 'yoke_col_R', 'lever_thrust_1', 'lever_thrust_2', 'lever_speedbrake', 'lever_flap', 'lever_gear',
  'trim_wheel_L', 'trim_wheel_R', 'rudder_pedal_L', 'rudder_pedal_R', 'tiller'];
const UPPER_ARM = 0.30, AHEAD = new THREE.Vector3(0, 0, -1);
const POLE = { L: new THREE.Vector3(-0.45, -0.70, 0.55), R: new THREE.Vector3(0.10, -0.60, 0.80) };   // where the elbows point
const ELBOW_OUT = new THREE.Vector3(-1, 0, 0.30);        // the left one with the wheel turned

/**
 * The captain's left hand on a turned wheel. It keeps its hold but slides round the horn (`turn`, radians about grip_L), else the
 * forearm would come up through the thigh when that horn goes down; the elbow swings outboard (`out`, 0..1), sooner with the column pulled.
 */
export function leftHand(ail, elev, to) {
  const left = -ail, pull = Math.max(elev, 0), step = THREE.MathUtils.smoothstep;
  to.turn = step(left, 0.35, 0.75) * (40 + 30 * elev) * Math.PI / 180;
  to.out = Math.max(step(left, 0.5 - 0.3 * pull, 0.9 - 0.4 * pull), 0.4 * pull * step(ail, 0.3, 0.9));
  return to;
}

/**
 * One arm with fixed lengths: the hand sits on its control, the shoulder in the seat, the elbow goes where the two bones meet
 * (reach() in flightcrew.py, the same solution). Farther than the arm is long (thrust levers forward of half way): a longer sleeve.
 * The upper arm always ends in the shoulder, which is the body's and stays: moved ahead of it, it was an open tube in the pilot's view.
 * Moves the forearm's elbow and the upper arm; bindArms() then points the forearm at the cuff.
 */
function bindReach(cabin, side, hold) {
  const [fore, upper, wrist, shoulder] = ['sleeve_', 'crew_upper_', 'wrist_', 'shoulder_'].map((n) => cabin.getObjectByName(n + side));
  if (!fore || !upper || !wrist || !shoulder) return null;
  const chain = [];
  for (let o = wrist; o && o !== fore.parent; o = o.parent) chain.push(o);
  const hand = (out) => {
    out.copy(chain[0].position);
    for (let i = 1; i < chain.length; i++) out.applyQuaternion(chain[i].quaternion).add(chain[i].position);
    return out;
  };
  const w = new THREE.Vector3(), last = new THREE.Vector3(), from = new THREE.Vector3(), way = new THREE.Vector3(), out = new THREE.Vector3();
  const lower = hand(w).distanceTo(fore.position), far = 0.985 * (UPPER_ARM + lower), pole = POLE[side].clone();
  return () => {
    hand(w);
    if (w.equals(last)) return;
    last.copy(w);
    from.copy(shoulder.position);
    way.subVectors(w, from);
    let d = way.length();
    way.divideScalar(d);
    if (d > far) { from.copy(w).addScaledVector(way, -far); d = far; }
    const a = (UPPER_ARM ** 2 - lower ** 2 + d * d) / (2 * d);
    if (hold) pole.lerpVectors(POLE[side], ELBOW_OUT, hold.out);
    out.copy(pole).addScaledVector(way, -pole.dot(way)).normalize().multiplyScalar(Math.sqrt(Math.max(UPPER_ARM ** 2 - a * a, 0)));
    fore.position.copy(from).addScaledVector(way, a).add(out);
    upper.position.copy(fore.position);
    out.copy(shoulder.position).sub(fore.position);
    upper.scale.z = out.length() / UPPER_ARM;
    upper.quaternion.setFromUnitVectors(AHEAD, out.normalize());
  };
}

// A deck is handed from the stand-in's rig to the final one: its moving parts are joined once, by whichever has it first. The arms
// are bound again: the app puts every node back as loaded in between, also when the hands stay where they were.
const JOINED = new WeakMap();
function deckMotion(cabin, hold) {
  const reach = [bindReach(cabin, 'L', hold), bindReach(cabin, 'R')].filter(Boolean), arms = bindArms(cabin);
  if (!JOINED.has(cabin)) JOINED.set(cabin, batchParts(cabin, crewAnd(cabin, DECK_PARTS)));
  const parts = JOINED.get(cabin);
  return () => { for (const f of reach) f(); arms?.(); parts?.update(); };
}

/**
 * The flight deck's own light: the host's one cockpit lamp as a flood under the ceiling by day and a low lamp over the controls at night,
 * with one neutral finish for every look of the game. Absolute values, so a deck handed from the stand-in to the final rig is the same.
 * `burn`: the deck has lamps of its own on a night page (night.js); the host's is out then.
 */
function deckLighting(interior, eye, burn) {
  const mats = {};
  interior.traverse((o) => { if (o.isMesh && !Array.isArray(o.material)) mats[o.material.name] ??= o.material; });
  const panel = mats.fd_panel, body = mats.fd_body, parts = mats.fd_parts, crew = mats.crew;
  if (!panel || !body || !parts) return undefined;                  // (a deck without the parts in one material: the host's own light)
  const panelDay = new THREE.Color(1.42, 1.43, 1.42), bodyDay = new THREE.Color(1.44, 1.45, 1.43);
  const panelNight = new THREE.Color(.80, .84, .91), bodyNight = new THREE.Color(.62, .64, .67);
  const day = new THREE.Color(0xfff1e0), night = new THREE.Color(0xffeadb);
  const flood = new THREE.Vector3(.53, -.08, .02).add(eye), lamp = new THREE.Vector3(.26, -.10, -.24).add(eye);
  let lastLight = null, lastNight = -1;
  return (light, darkness) => {
    if (!interior.visible) { light.intensity = 0; return; }
    const t = clamp01(darkness || 0);
    light.intensity = 1.7 - (burn ? 1.7 : 1.1) * t;
    burn?.(t);
    if (light === lastLight && t === lastNight) return;
    lastLight = light; lastNight = t;
    light.color.copy(day).lerp(night, t);
    light.position.copy(flood).lerp(lamp, t);
    panel.color.copy(panelDay).lerp(panelNight, t);
    panel.roughness = .60;
    panel.emissiveIntensity = .80 + .80 * t;
    body.color.copy(bodyDay).lerp(bodyNight, t);
    parts.color.setScalar(1 - .30 * t);
    if (crew) crew.color.setScalar(.84 - .40 * t);                 // (white shirts close to the lamp)
  };
}

export const model = {
  url: repo('assets/aircraft/b737/b737.glb'),
  lodUrl: repo('assets/aircraft/b737/b737_lod.glb'),
  // detailed flight deck (CONTRACTS-SF.md 6.2.1): streamed after the exterior, root node `interior`, same frame
  cockpitUrl: repo('assets/aircraft/b737/b737_cockpit.glb'),
  displays: {
    screen_pfd_capt: 'b737.pfd',
    screen_nd_capt: 'b737.nd',
    screen_eicas_upper: 'b737.eicas',
    screen_eicas_lower: 'b737.lower',
    screen_nd_fo: 'b737.nd',
    screen_pfd_fo: 'b737.pfd',
    screen_cdu_capt: 'b737.cdu',
    screen_cdu_fo: 'b737.cdu',
    // integrated standby flight display: no 'b737.isfd' type exists; the Airbus ISIS draws the same page
    // (attitude, speed / altitude tapes, baro) and is visually a close match
    screen_isfd: 'a320.isis',
  },
  thumbnail: repo('renders/aircraft/b737/thumb.jpg'),
};

const D = Math.PI / 180;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const NO_ENGINES = [];
const NO_LIGHTS = {};
const IDLE_ENGINE = { n1: 0, throttle: 0, reverser: 0 };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const approach = (cur, target, rate, dt) => cur + Math.max(-rate * dt, Math.min(rate * dt, target - cur));

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.12, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function blurTexture() {
  // fan blur disc: faint radial streaks, transparent hub
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    g.strokeStyle = `rgba(150,155,165,${0.05 + 0.05 * Math.random()})`;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
    g.lineTo(Math.cos(a + 0.35) * 126, Math.sin(a + 0.35) * 126);
    g.stroke();
  }
  const grd = g.createRadialGradient(0, 0, 40, 0, 0, 128);
  grd.addColorStop(0, 'rgba(120,125,135,0.55)');
  grd.addColorStop(0.9, 'rgba(110,115,125,0.45)');
  grd.addColorStop(1, 'rgba(90,95,105,0.0)');
  g.fillStyle = grd;
  g.beginPath(); g.arc(0, 0, 128, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Main gear, as built by blender/aircraft/b737/gear.py: swing of the leg, the lower link's share of the side strut, and how far
// the belly's part of the strut door hangs folded against the leg with the gear down.
const MAIN_FOLD = 75, STRUT_SHARE = 0.64, INNER_DOOR = 40;

export function createRig(gltfScene) {
  const root = gltfScene || new THREE.Group();
  root.name = root.name || 'b737';
  root.updateMatrixWorld(true);
  const byName = new Map();
  root.traverse((o) => { if (o.name && !byName.has(o.name)) byName.set(o.name, o); });
  singlePassFlatGlass(root);
  const get = (n) => byName.get(n) || null;
  const localPos = (name, fallback) => {
    const o = get(name);
    if (!o) return fallback.clone();
    const v = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    return root.worldToLocal(v);
  };

  // ---------------------------------------------------------------- pivots
  const tmpQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();
  function pivot(name) {
    const o = get(name);
    if (!o) return null;
    return { o, q0: o.quaternion.clone(), p0: o.position.clone() };
  }
  function setRot(p, angle, axis = X_AXIS) {
    if (!p || (p.angle === angle && p.axis === axis)) return;
    p.angle = angle; p.axis = axis;
    p.o.quaternion.copy(p.q0).multiply(tmpQ.setFromAxisAngle(axis, angle));
  }
  function setOffset(p, x, y, z) {
    if (!p || (p.x === x && p.y === y && p.z === z)) return;
    p.x = x; p.y = y; p.z = z;
    // offset expressed in the node's own (neutral) local frame
    p.o.position.copy(p.p0).add(tmpV.set(x, y, z).applyQuaternion(p.q0));
  }

  /** Side strut of a main leg: two links between the leg and the wing root, straight with the gear down, the elbow folding
   *  upwards as the leg swings in. Returns (leg angle) → [lower link's angle on the leg, upper link's angle], or null when
   *  the model has no upper link. All in the hinge frame shared by the three nodes: Y up, Z across. */
  function strutFold(s) {
    const leg = get(`gear_main_${s}`), low = get(`gear_main_${s}_brace`), up = get(`gear_main_${s}_brace_up`);
    if (!leg || !low || !up) return null;
    const flat = (o) => { const v = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyQuaternion(up.getWorldQuaternion(new THREE.Quaternion()).invert()); return [v.y, v.z]; };
    const [ty, tz] = flat(leg), [ay, az] = flat(low), [fy, fz] = flat(up);
    const len = Math.hypot(fy - ay, fz - az), a1 = len * STRUT_SHARE, a2 = len - a1, dir0 = Math.atan2(fz - az, fy - ay), out = [0, 0];
    return (angle) => {
      const c = Math.cos(angle), n = Math.sin(angle), y = ay - ty, z = az - tz;
      const py = ty + y * c - z * n, pz = tz + y * n + z * c;                   // the lug on the leg
      const dy = fy - py, dz = fz - pz, d = Math.hypot(dy, dz), x = (d * d + a1 * a1 - a2 * a2) / (2 * d), h = Math.sqrt(Math.max(0, a1 * a1 - x * x));
      const k = (dz > 0 ? -1 : 1) * h / d;                                      // the elbow's side: up
      const ey = py + dy * x / d - k * dz, ez = pz + dz * x / d + k * dy;
      out[0] = Math.atan2(ez - pz, ey - py) - dir0 - angle;
      out[1] = Math.atan2(fz - ez, fy - ey) - dir0;
      return out;
    };
  }

  const P = {};
  for (const s of ['L', 'R']) {
    P['ail' + s] = pivot(`ctl_aileron_${s}`);
    P['elev' + s] = pivot(`ctl_elevator_${s}`);
    for (const i of [1, 2]) {
      P[`flap${s}${i}`] = pivot(`ctl_flap_${s}_${i}`);
      P[`flap${s}${i}fore`] = pivot(`flap_${s}_${i}_fore`);
      P[`flap${s}${i}aft`] = pivot(`flap_${s}_${i}_aft`);
    }
    for (let i = 1; i <= 6; i++) P[`spl${s}${i}`] = pivot(`ctl_spoiler_${s}_${i}`);
    for (let i = 1; i <= 4; i++) P[`slat${s}${i}`] = pivot(`ctl_slat_${s}_${i}`);
    for (const k of ['K1', 'K2']) P[`kr${s}${k}`] = pivot(`ctl_slat_${s}_${k}`);
    for (let i = 1; i <= 3; i++) P[`canoe${s}${i}`] = pivot(`canoe_${s}_${i}`);
    P['mg' + s] = pivot(`gear_main_${s}`);
    P['mgBrace' + s] = pivot(`gear_main_${s}_brace`);
    P['mgStrut' + s] = pivot(`gear_main_${s}_brace_up`);
    P['mgInner' + s] = pivot(`gear_door_main_${s}_in`);
    P['mgPiston' + s] = pivot(`gear_main_${s}_piston`);
    P['ngDoor' + s] = pivot(`gear_door_nose_${s}`);
  }
  P.rudder = pivot('ctl_rudder');
  P.ng = pivot('gear_nose');
  P.ngBrace = pivot('gear_nose_brace');
  P.ngPiston = pivot('gear_nose_piston');
  // flat part lists (update() is allocation-free)
  const SIDES = ['L', 'R'];
  const flapList = [];
  for (const s of SIDES) for (const i of [1, 2]) {
    if (P[`flap${s}${i}`]) flapList.push({ main: P[`flap${s}${i}`], fore: P[`flap${s}${i}fore`], aft: P[`flap${s}${i}aft`], chord: i === 1 ? 1.6 : 1.25 });
  }
  const canoeList = [], slatList = [], kruegerList = [], spoilerList = [];
  for (const s of SIDES) {
    for (let i = 1; i <= 3; i++) if (P[`canoe${s}${i}`]) canoeList.push(P[`canoe${s}${i}`]);
    for (let i = 1; i <= 4; i++) if (P[`slat${s}${i}`]) slatList.push(P[`slat${s}${i}`]);
    for (const k of ['K1', 'K2']) if (P[`kr${s}${k}`]) kruegerList.push(P[`kr${s}${k}`]);
    for (let i = 1; i <= 6; i++) if (P[`spl${s}${i}`]) spoilerList.push({ p: P[`spl${s}${i}`], right: s === 'R', flight: i >= 2 && i <= 5 });
  }
  const mainGear = SIDES.map((s) => ({ leg: P['mg' + s], brace: P['mgBrace' + s], strut: P['mgStrut' + s], fold: strutFold(s), inner: P['mgInner' + s], door: P['ngDoor' + s] }));
  // The closed nose bay covers both tyres. The outer main wheels remain
  // visible in the circular cut-outs under the fuselage.
  const bayGear = stowedParts(root, ['gear_nose']);
  const wheels = [];
  for (const n of ['wheel_nose_L', 'wheel_nose_R']) { const p = pivot(n); if (p) wheels.push({ p, r: 0.343, a: 0 }); }
  for (const s of ['L', 'R']) for (const i of [1, 2]) { const p = pivot(`wheel_main_${s}_${i}`); if (p) wheels.push({ p, r: 0.565, a: 0 }); }

  // ---------------------------------------------------------------- engines
  const blurTex = blurTexture();
  const engines = [1, 2].map((i) => {
    const fan = pivot(`fan_${i}`);
    const rev = pivot(`reverser_${i}`);
    let blur = null;
    if (fan) {
      const mat = new THREE.MeshBasicMaterial({ map: blurTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
      blur = new THREE.Mesh(new THREE.CircleGeometry(0.77, 48), mat);
      blur.name = `fan_blur_${i}`;
      blur.position.set(0, 0, -0.02);         // just ahead of the blades (fan local frame: -Z = forward)
      blur.renderOrder = 2;
      blur.visible = false;
      fan.o.add(blur);
    }
    return { fan, rev, blur, angle: 0 };
  });

  // ---------------------------------------------------------------- materials & view
  // the detailed interior arrives later (attachCockpit); the exterior GLB carries the light stand-in interior_lite
  let interior = get('interior');
  let cabin = get('interior_cabin');
  const lite = get('interior_lite');
  let glassMat = null;
  const lensMats = {};
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.name === 'glass_cockpit') glassMat = m;
      if (m.name && m.name.startsWith('lens_')) lensMats[m.name] = m;
      if (m.name && m.name.startsWith('screen')) { m.toneMapped = false; }
    }
  });
  if (glassMat) {
    glassMat.transparent = true;
    glassMat.depthWrite = false;
    glassMat.roughness = 0.03;
    glassMat.metalness = 0.0;
    glassMat.envMapIntensity = 1.6;
  }
  root.traverse((o) => { if (o.isMesh && o.material === glassMat) o.renderOrder = 5; });
  // the enclosed flight deck gets far less sky light than the image-based environment implies (ambient occlusion and
  // soft window light are baked into the cockpit textures; this only tones down the unoccluded environment map)
  function tuneInteriorMaterials(node) {
    if (!node) return;
    const seen = new Set();
    node.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        if ((m.name || '').startsWith('screen')) { m.toneMapped = false; continue; }
        m.envMapIntensity = 0.55;
      }
    });
  }
  tuneInteriorMaterials(interior);
  tuneInteriorMaterials(lite);

  const LENS_COL = { lens_red: 0xff2010, lens_green: 0x20ff60, lens_clear: 0xfff6e8, lens_beacon: 0xff1808 };
  for (const [n, m] of Object.entries(lensMats)) { if (LENS_COL[n] !== undefined) m.emissive = new THREE.Color(LENS_COL[n]); m.emissiveIntensity = 0; }
  function setLens(n, k) { const m = lensMats[n]; if (m && m.emissiveIntensity !== k) m.emissiveIntensity = k; }
  // ---------------------------------------------------------------- lights (sprites + one spot)
  const glowTex = glowTexture();
  const lights = [];
  function addGlow(name, color, size, kind, fallbackPos) {
    const anchor = get(name);
    const mat = new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(size);
    s.renderOrder = 10;
    s.visible = false;
    if (anchor) anchor.add(s);
    else { s.position.copy(fallbackPos || new THREE.Vector3()); root.add(s); }
    const l = { s, kind, size, name };
    lights.push(l);
    return l;
  }
  addGlow('light_nav_L', 0xff2a1a, 0.9, 'nav');
  addGlow('light_nav_R', 0x22ff66, 0.9, 'nav');
  addGlow('light_tail_L', 0xffffff, 0.8, 'nav');
  addGlow('light_tail_R', 0xffffff, 0.8, 'nav');
  addGlow('light_strobe_L', 0xf4f8ff, 3.2, 'strobe');
  addGlow('light_strobe_R', 0xf4f8ff, 3.2, 'strobe');
  addGlow('light_strobe_tail', 0xf4f8ff, 2.6, 'strobe');
  addGlow('light_beacon_top', 0xff2010, 1.6, 'beaconTop');
  addGlow('light_beacon_bottom', 0xff2010, 1.6, 'beaconBottom');
  addGlow('light_landing_L', 0xfff4e0, 2.4, 'landing');
  addGlow('light_landing_R', 0xfff4e0, 2.4, 'landing');
  addGlow('light_turnoff_L', 0xfff4e0, 1.4, 'landing');
  addGlow('light_turnoff_R', 0xfff4e0, 1.4, 'landing');
  addGlow('light_taxi', 0xfff4e0, 1.3, 'taxi');
  addGlow('light_logo_L', 0xffffff, 0.7, 'logo');
  addGlow('light_logo_R', 0xffffff, 0.7, 'logo');

  // one SpotLight for the landing lights: below the nose (nose-gear bay), aimed forward-down so that its cone never
  // reaches the flight deck or the wings (no shadow casting)
  const spot = new THREE.SpotLight(0xfff1dc, 0, 700, 0.26, 0.5, 1.6);
  spot.castShadow = false;
  const nosePos = localPos('contact_nose', new THREE.Vector3(0, -2.9, -13.85));
  spot.position.set(0, nosePos.y + 1.25, nosePos.z - 0.8);
  spot.target.position.copy(spot.position).add(new THREE.Vector3(0, -6.5, -60));
  root.add(spot);
  root.add(spot.target);

  // ---------------------------------------------------------------- geometry info
  const eye = {
    pilot: localPos('eye_pilot', new THREE.Vector3(-0.53, 0.9, -15.39)),
    copilot: localPos('eye_copilot', new THREE.Vector3(0.53, 0.9, -15.39)),
  };
  const contacts = [
    { name: 'contact_nose', position: localPos('contact_nose', new THREE.Vector3(0, -2.9, -13.85)), kind: 'nose' },
    { name: 'contact_main_L', position: localPos('contact_main_L', new THREE.Vector3(-2.86, -2.9, 1.7)), kind: 'main' },
    { name: 'contact_main_R', position: localPos('contact_main_R', new THREE.Vector3(2.86, -2.9, 1.7)), kind: 'main' },
  ];
  const screens = {};
  root.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) screens[o.name] = o; });

  // yokes and levers live in the cockpit GLB: (re)bound in attachCockpit
  const yokes = [];
  const levers = {};
  let deck = null;                                         // arms and joined parts of the detailed flight deck
  const hold = { turn: 0, out: 0 };                             // the captain's left hand on the wheel
  const hand = { gear: null, up: 0, at: 0, off: 0, trim: 0 };   // gear handle and trim wheels, worked out from what they move
  function bindControls() {
    yokes.length = 0;
    for (const s of ['L', 'R']) yokes.push({ col: pivot(`yoke_col_${s}`), wheel: pivot(`yoke_${s}`) });
    Object.assign(levers, { thr1: pivot('lever_thrust_1'), grip: pivot('grip_R'), gripL: pivot('grip_L'), thr2: pivot('lever_thrust_2'), sb: pivot('lever_speedbrake'), flap: pivot('lever_flap'),
      gear: pivot('lever_gear'), trimL: pivot('trim_wheel_L'), trimR: pivot('trim_wheel_R'), pedalL: pivot('rudder_pedal_L'), pedalR: pivot('rudder_pedal_R'),
      tiller: pivot('tiller') });
  }
  bindControls();

  // ---------------------------------------------------------------- state
  const st = { flapDeg: 0, slat: 0, gear: 1, t: 0, view: null, flagsApplied: false };
  let dark = null;                   // a night page: { skin, cabin } (./night.js)

  function update(dt, v) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    st.t += dt;
    const t = v && Number.isFinite(v.time) ? v.time : st.t;
    const ail = v.aileron || 0, elev = v.elevator || 0, rud = v.rudder || 0;
    // ---- primary surfaces
    setRot(P.ailR, -ail * 20 * D);
    setRot(P.ailL, ail * 20 * D);
    const ee = elev >= 0 ? -elev * 26 * D : -elev * 18 * D;
    setRot(P.elevL, ee); setRot(P.elevR, ee);
    setRot(P.rudder, rud * 26 * D);
    // ---- flaps: 40 deg at 1; fowler travel saturates around flaps 15
    const fdeg = clamp01(v.flaps || 0) * 40;
    for (const f of flapList) {
      const travel = f.chord * 0.42 * Math.pow(Math.min(1, fdeg / 15), 0.75);
      // three local: +Z = aft, +Y = up
      setOffset(f.main, 0, -0.18 * travel, travel);
      setRot(f.main, fdeg * 0.55 * D);
      if (f.fore) { setOffset(f.fore, 0, 0.02 * (fdeg / 40), -0.06 * travel); setRot(f.fore, -fdeg * 0.18 * D); }
      if (f.aft) { setOffset(f.aft, 0, -0.04 * travel, 0.26 * travel); setRot(f.aft, fdeg * 0.45 * D); }
    }
    for (const c of canoeList) setRot(c, fdeg * 0.42 * D);
    // ---- leading edge: slats (2-stage) + krueger flaps
    const sl = clamp01(v.slats ?? v.flaps ?? 0);
    const slatExt = Math.min(1, sl * 3);
    for (const p of slatList) {
      setOffset(p, 0, -0.10 * slatExt, -0.22 * slatExt);
      setRot(p, -(8 + 12 * sl) * slatExt * D);
    }
    const kr = 105 * smooth(0, 0.35, sl) * D;
    for (const p of kruegerList) setRot(p, kr);
    // ---- spoilers: 1 & 6 ground only, 2..5 flight (speedbrake + roll assist on the up-aileron side)
    const ground = clamp01(v.spoilers || 0);
    const sb = clamp01(v.speedbrake || 0);
    const rollR = Math.max(0, ail - 0.1) / 0.9, rollL = Math.max(0, -ail - 0.1) / 0.9;
    for (const sp of spoilerList) {
      let a = ground * 60;
      if (sp.flight) a = Math.max(a, sb * 38, (sp.right ? rollR : rollL) * 38);
      setRot(sp.p, -a * D);
    }
    // ---- landing gear sequence (1 = down & locked)
    const g = clamp01(v.gear ?? 1);
    const legMain = 1 - smooth(0.12, 0.92, g);      // 0 down .. 1 retracted
    const legNose = 1 - smooth(0.2, 0.95, g);
    const doorN = smooth(0.0, 0.18, g);             // nose doors open whenever the gear is not up & locked
    for (const m of mainGear) {
      setRot(m.leg, legMain * MAIN_FOLD * D);
      if (m.fold && m.at !== legMain) { const f = m.fold(legMain * MAIN_FOLD * D); setRot(m.brace, f[0]); setRot(m.strut, f[1]); m.at = legMain; }
      setRot(m.inner, (1 - legMain) * INNER_DOOR * D);
      setRot(m.door, doorN * 84 * D);
    }
    setRot(P.ng, legNose * 109 * D);
    setRot(P.ngBrace, legNose * 57 * D);
    bayGear.set(g <= 0);              // back on the first frame of an extension (the nose doors open from g > 0)
    // strut compression (0 = extended; ~0.35 at static load where the model sits)
    const comp = v.gearCompression || [];
    const cN = g > 0.99 ? clamp01(comp[0] ?? 0.35) : 0, cL = g > 0.99 ? clamp01(comp[1] ?? 0.35) : 0, cR = g > 0.99 ? clamp01(comp[2] ?? 0.35) : 0;
    // Follow the bays of the shipped model: with the airborne extension carried through the fold the nose tyres
    // swept past the front lip. The main legs stay at full length; their wells are where that puts the wheels.
    const foldN = smooth(0.20, 0.78, legNose);
    setOffset(P.ngPiston, 0, (cN - 0.35 + 0.72 * foldN) * 0.30, 0);
    // nose-wheel steering (VisualState.steer, rad, + = right): lower strut + wheels turn about the strut axis
    const steer = g > 0.98 ? Math.max(-1.3, Math.min(1.3, v.steer || 0)) : 0;
    setRot(P.ngPiston, -steer, Y_AXIS);
    setOffset(P.mgPistonL, 0, (cL - 0.35) * 0.34, 0);
    setOffset(P.mgPistonR, 0, (cR - 0.35) * 0.34, 0);
    // wheels
    const ws = g > 0.5 ? (v.wheelSpeed || 0) : 0;
    for (const w of wheels) {
      w.a -= (ws / w.r) * dt;
      setRot(w.p, w.a);
    }
    // ---- engines
    const eng = v.engines || NO_ENGINES;
    for (let i = 0; i < engines.length; i++) {
      const e = engines[i];
      const en = eng[i] || eng[0] || IDLE_ENGINE;
      const n1 = clamp01(en.n1 || 0);
      if (e.fan) {
        e.angle += n1 * 38 * Math.PI * 2 * dt;
        setRot(e.fan, e.angle % (Math.PI * 2), Z_AXIS);
        const b = smooth(0.12, 0.35, n1);
        e.blur.visible = b > 0.01;
        e.blur.material.opacity = 0.85 * b;
        e.blur.rotation.z = -e.angle * 0.13;
      }
      if (e.rev) setOffset(e.rev, 0, 0, 0.58 * clamp01(en.reverser || 0));
    }
    // ---- lights
    const L = v.lights || NO_LIGHTS;
    const strobePhase = t % 1.2;
    const strobeOn = !!L.strobe && (strobePhase < 0.05 || (!dark && strobePhase > 0.14 && strobePhase < 0.19));      // (a Boeing's flash once, an Airbus's twice: put right for the night, the day stays as it is)
    const beaconPhase = (t * 1.1) % 1;
    for (const l of lights) {
      let on = false, k = 1;
      switch (l.kind) {
        case 'nav': on = !!L.nav; break;
        case 'logo': on = !!L.nav; break;
        case 'strobe': on = strobeOn; break;
        case 'beaconTop': on = !!L.beacon && beaconPhase < 0.18; k = 1 - beaconPhase / 0.18; break;
        case 'beaconBottom': { const ph = (beaconPhase + 0.5) % 1; on = !!L.beacon && ph < 0.18; k = 1 - ph / 0.18; break; }
        case 'landing': on = !!L.landing; break;
        case 'taxi': on = !!L.taxi && g > 0.98; break;
      }
      l.s.visible = on;
      if (on) l.s.scale.setScalar(l.size * (0.6 + 0.4 * k));
    }
    if (dark) { dark.skin(!!L.nav, 0, dt, 0, v.onGround); dark.cabin.visible = st.view !== 'cockpit'; }
    if (L.landing) {                                        // by day as on the A320neo (not brighter than the sun on the runway), at night a beam that shows the runway
      let top = root; while (top.parent) top = top.parent;
      const night = top.userData.nightK > 0;                // (src/world-sf/environment.js)
      spot.intensity = night ? 30000 : 380; spot.decay = night ? 2 : 1.6;
    } else spot.intensity = 0;
    setLens('lens_red', L.nav ? 3 : 0);
    setLens('lens_green', L.nav ? 3 : 0);
    setLens('lens_clear', (L.landing || L.taxi || L.nav) ? 3 : 0);
    setLens('lens_beacon', (L.beacon && (beaconPhase < 0.2 || (beaconPhase > 0.5 && beaconPhase < 0.7))) ? 5 : 0);
    // ---- flight deck controls
    for (const y of yokes) {
      setRot(y.col, elev * 9 * D);
      setRot(y.wheel, -ail * 70 * D, Z_AXIS);
    }
    setRot(levers.gripL, leftHand(ail, elev, hold).turn, Y_AXIS);
    const e0 = eng[0] || IDLE_ENGINE, e1 = eng[1] || e0;
    // travel matches the quadrant slots: thrust idle -> full 29 deg, speed brake DOWN -> UP 31 deg, flaps UP -> 40 over 40 deg
    if (levers.thr1) setRot(levers.thr1, -clamp01(e0.throttle ?? e0.n1 ?? 0) * 29 * D);
    setRot(levers.grip, clamp01(e0.throttle ?? e0.n1 ?? 0) * 22 * D);      // (the hand turns about the lever's knob and stays nearly level)
    if (levers.thr2) setRot(levers.thr2, -clamp01(e1.throttle ?? e1.n1 ?? 0) * 29 * D);
    if (levers.sb) setRot(levers.sb, Math.max(sb, ground) * 31 * D);
    if (levers.flap) setRot(levers.flap, (fdeg / 40) * 40 * D);
    // gear handle: down, up while the gear travels, then OFF; there from the start when the flight begins with the gear up
    if (hand.gear === null) { if (dt > 0) { hand.gear = g; if (g <= 0) hand.up = hand.at = 0.5; } }
    else if (g !== hand.gear) { hand.up = g < hand.gear ? 1 : 0; hand.off = 0; hand.gear = g; }
    if (g <= 0 && (hand.off += dt) > 6) hand.up = 0.5;
    hand.at += Math.max(-3 * dt, Math.min(3 * dt, hand.up - hand.at));
    setRot(levers.gear, -hand.at * 90 * D);
    // Trim wheels. VisualState has no trim, so they follow what trimming answers to, the load on the elevator: as fast as the load
    // is large, at most the 0.06 a second of assistTrimRate (spec.js), and only to the ends of the range (-1..1). Four turns to
    // either end (an estimate).
    if (!v.onGround && Math.abs(elev) > 0.02) hand.trim = Math.max(-1, Math.min(1, hand.trim + Math.max(-0.06, Math.min(0.06, elev * 0.2)) * dt));
    setRot(levers.trimL, hand.trim * 8 * Math.PI); setRot(levers.trimR, hand.trim * 8 * Math.PI);
    setRot(levers.pedalL, -rud * 13 * D); setRot(levers.pedalR, rud * 13 * D);
    setRot(levers.tiller, -steer * 1.2);
    if (deck && st.view === 'cockpit') deck();
  }

  function setView(view) {
    if (!st.flagsApplied) {
      // The shell bundled with a model is distinct from the detailed deck.
      // The host sets the latter's shadow flags after attachCockpit().
      if (interior) interior.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
      root.traverse((o) => { if (o.isMesh && (o.material === glassMat || o.name.startsWith('screen_'))) { o.castShadow = false; } });
      for (const e of engines) if (e.blur) { e.blur.castShadow = false; e.blur.receiveShadow = false; }
      st.flagsApplied = true;
    }
    if (view === st.view) return;
    st.view = view;
    const cockpit = view === 'cockpit';
    if (interior) interior.visible = cockpit;
    // the stand-in shows from outside, and in the cockpit view until the detailed interior is attached
    if (lite) lite.visible = !cockpit || !interior;
    if (cabin) cabin.visible = false;
    if (glassMat) {
      glassMat.opacity = cockpit ? 0.08 : 0.9;
      glassMat.color.setRGB(cockpit ? 0.03 : 0.02, cockpit ? 0.04 : 0.025, cockpit ? 0.045 : 0.03);
      glassMat.envMapIntensity = cockpit ? 0.5 : 1.6;
      glassMat.needsUpdate = true;
    }
  }

  /** Detailed flight deck (second GLB, root node `interior`, exported from the same scene frame as the exterior). */
  let burn = null;
  function attachCockpit(gltfScene) {
    if (!gltfScene || rig.cockpitReady) return;
    root.add(gltfScene);
    gltfScene.updateMatrixWorld(true);
    gltfScene.traverse((o) => { if (o.name && !byName.has(o.name)) byName.set(o.name, o); });
    singlePassFlatGlass(gltfScene);
    interior = byName.get('interior') || gltfScene;
    cabin = byName.get('interior_cabin') || null;
    gltfScene.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) screens[o.name] = o; });
    tuneInteriorMaterials(interior);
    rig.illuminateCockpit = deckLighting(interior, eye.pilot, burn);
    bindControls();
    deck = deckMotion(interior, hold);
    cacheRigidParts(gltfScene, movingParts());
    rig.cockpitReady = true;
    const v = st.view || 'exterior';
    st.view = null;
    setView(v);
  }

  // shadow casters: each rigid group (the airframe, every moving node's own parts, every part the rig shows and hides) casts
  // through one shadow-only proxy (../../core/shadow-proxy.js) instead of one draw per mesh and cascade; ?acshadow=0 keeps
  // every mesh casting (A/B). Built by the host once it has set the meshes' shadow flags (src/app/main.js setupShadows →
  // rig.shadowProxies(); once, none while shadows are off). The gear hidden in
  // the bay stands its group down while stowed.
  function movingParts() {
    const moving = new Set([...Object.values(P), ...wheels.map(w => w.p), ...engines.flatMap(e => [e.fan, e.rev]),
      ...yokes.flatMap(y => [y.col, y.wheel]), ...Object.values(levers)].filter(Boolean).map(p => p.o));
    for (const e of engines) if (e.blur) moving.add(e.blur);
    interior?.traverse(o => { if (/^(sleeve_|crew_upper_)/.test(o.name)) moving.add(o); });       // the captain's limbs
    return moving;
  }
  cacheRigidParts(root, movingParts());
  // ?deckshadow=0 compares only the new deck pass. ?acshadow=0 leaves
  // both the airframe and the flight deck with their original casters.
  const flags = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const deckShadows = flags.get('acshadow') !== '0' && flags.get('deckshadow') !== '0' && flags.get('shadows') !== '0';
  let shadowProxies = null, deckDone = false;
  if (flags.get('acshadow') !== '0') shadowProxies = () => {
    const moving = movingParts();
    // Low → High can be the first shadow pass, with the deck already in
    // the aircraft. Keep that subtree out of this airframe-only batch.
    interior?.traverse(o => { if (o.isMesh) moving.add(o); });
    const toggles = new Set([lite].filter(Boolean));
    const made = rigidShadowProxies(root, { moving, toggles });
    if (made.length) shadowProxies = null;
    return made;
  };
  function cockpitShadowProxies() {
    if (!deckShadows || deckDone || !interior) return [];
    const moving = movingParts();
    // Batch only the nine opaque display faces. The controls and the
    // captain are joined already (deckMotion) and cast as they are drawn.
    // Copying all the static fittings would cost another 1.9 MiB.
    // As in the airframe batch, a mesh marked as its own pivot casts alone.
    interior.traverse(o => {
      if (!o.isMesh || o.name.startsWith('screen_')) return;
      for (let p = o.parent; p && p !== interior; p = p.parent) if (moving.has(p)) return;
      moving.add(o);
    });
    const made = rigidShadowProxies(interior, { moving });
    if (made.length) deckDone = true;
    return made;
  }

  const rig = {
    shadowProxies: () => (shadowProxies ? shadowProxies() : []),
    cockpitShadowProxies,
    object: root,
    eye,
    contacts,
    screens,
    bounds: { length: 39.47, span: 35.79, height: 12.55, radius: 21.5 },
    update,
    setView,
    attachCockpit,
    /** On a night page, before attachCockpit. */
    nightCockpit(cabin) { burn = nightCockpit(cabin, { object: root, eye }, NIGHT); },
    cockpitReady: !!interior,
    stowed: [bayGear],   // (test hook)
    /** A night page: the air and its own lamps light the skin, the cabin its windows. Once, after the livery. */
    nightLamps() {
      if (dark || !webglHost()) return;
      dark = { skin: nightSkin(root, NIGHT_SKIN, lights.filter((l) => l.kind === 'nav').map((l) => l.s)), cabin: cabinWindows() }; root.add(dark.cabin);
    },
  };
  update(0, { aileron: 0, elevator: 0, rudder: 0, flaps: 0, slats: 0, spoilers: 0, speedbrake: 0, gear: 1, gearCompression: [0.35, 0.35, 0.35], wheelSpeed: 0, engines: [{ n1: 0 }, { n1: 0 }], lights: {} });
  setView('exterior');
  return rig;
}

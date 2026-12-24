// Airbus A320neo (CFM LEAP-1A) — fictional "Gökyüzü" livery TC-GKA by default. Geometry/textures: blender/aircraft/a320neo/build.py.
// Rig: control surfaces, Fowler flaps + slats, spoilers (speedbrake / ground spoilers / roll), gear sequence with
// doors + folding side stays, strut compression, wheel spin + nose-wheel steering, fan spin + blur disc,
// translating-sleeve reversers, lights (nav, double-flash strobes, beacons, landing spot), cockpit view.
// The detailed flight deck is a second GLB (CONTRACTS-SF.md 6.2.1): the exterior carries a light stand-in
// `interior_lite` (seen through the windows); attachCockpit() adds `interior` with the screens and the animated
// thrust levers, side-sticks, speed brake / flap / gear levers and rudder pedals.
import * as THREE from 'three';
import { NIGHTFX } from '../../world-sf/night.js';
import { singlePassFlatGlass } from '../glass.js';
import { mergeStatic } from '../merge-static.js';
import { cacheRigidParts } from '../static-parts.js';
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts as crewAnd } from '../cockpit-parts.js';
import { nightCockpit } from '../cockpit-night.js';
import { NIGHT } from './night.js';
import { matName, stowedParts } from '../stowed.js';
import { nightSkin } from '../night-skin.js';
import { rigidShadowProxies, webglHost } from '../../core/shadow-proxy.js';
import { uploadContext } from '../../core/canvas-upload.js';

// URLs resolved against this module so they work from index.html and from dev/*.html alike.
const repo = (p) => new URL(`../../../${p}`, import.meta.url).href;
export const model = {
  url: repo('assets/aircraft/a320neo/a320neo.glb'),
  cockpitUrl: repo('assets/aircraft/a320neo/a320neo_cockpit.glb'),
  lodUrl: repo('assets/aircraft/a320neo/a320neo_lod.glb'),
  displays: {
    screen_pfd_capt: 'a320.pfd', screen_nd_capt: 'a320.nd', screen_ewd: 'a320.ewd', screen_sd: 'a320.sd',
    screen_nd_fo: 'a320.nd', screen_pfd_fo: 'a320.pfd', screen_isis: 'a320.isis', screen_fcu: 'a320.fcu',
  },
  thumbnail: repo('renders/aircraft/a320neo/thumb.jpg'),
};

const D = THREE.MathUtils.DEG2RAD;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const approach = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// ---- motion tables (A320: ailerons ±25°, elevator +30/-17°, rudder ±25°, ground spoilers 50°, speedbrake 40° / 20° on panel 2, flaps 40°, slats 27°)
const AIL_UP = 25 * D, AIL_DN = 25 * D, ELEV_UP = 30 * D, ELEV_DN = 17 * D, RUD = 25 * D;
const SPOILER_MAX = 50 * D, SPEEDBRAKE_MAX = 40 * D, ROLL_SPOILER = 35 * D;
const THS_UP = 13.5 * D, THS_DN = 4 * D;    // trimmable stabilizer, nose up / nose down (A320 FCOM)
const FLAP_MAX = 40 * D, SLAT_MAX = 27 * D;
// Fowler travel aft / down (m) at full flaps: the nose stays under the edge of the wing, a slot without a view to the ground
const FLAP_TRAVEL = { 1: [0.40, 0.10], 2: [0.36, 0.08] };
const FTF_FOLLOW = 0.62;   // the aft part of a flap-track fairing swings down with the flap, by less than the flap itself
const MLG_RETRACT = 83 * D, NLG_RETRACT = 95 * D, MAIN_DOOR_OPEN = 84 * D, NOSE_DOOR_OPEN = 82 * D;
// the forward nose doors stand clear of the tyres, which pass between them: goose-neck hinges swing them outwards as they open
const NOSE_DOOR_FWD = 95 * D, NOSE_DOOR_OUT = 0.055;
// fixedwing.js: gearCompression 0.35 = the static load, spec.gear.staticCompression below the extended strut. With the same stroke here the
// tyres stay on the runway from the first touch to the parked aircraft.
const C_STATIC = 0.35, STROKE = 0.25 / C_STATIC;
const REV_TRAVEL = 0.48;
const TRIM_WHEEL = 14;    // degrees of trim wheel per degree of stabilizer (estimate from the scale beside the wheel on photographs)
// surfaces at the flap lever's marks 0, 1, 2, 3, FULL (spec.js flapDetents; mark 1 is slats only or 1+F)
const FLAP_TO = [0, 0.29, 0.43, 0.57, 1], FLAP_FROM = [0, 0, 0.43, 0.57, 1], SLAT_AT = [0, 0.67, 0.81, 0.81, 1];
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Angle of a thrust lever in degrees from the marks of the quadrant: [full reverse, reverse idle, idle, CL, FLX/MCT, TO/GA] (-20, -6,
 * 0, 25, 35, 45 degrees of lever, A320 AMM 76-11-00; written into the GLB by cockpit.py). Up to CL the lever is free, above it stands
 * in a detent; the limits are those of the E/WD (src/avionics/airbus.js). With the autothrust flying the levers stay at CL. In reverse the
 * throttle is the travel behind the reverse idle stop.
 */
export function leverAngle(m, throttle, reverser = 0, autothrust = false) {
  if (reverser > 0.05) return lerp(m[1], m[0], throttle);
  if (autothrust) return m[3];
  return throttle > 0.95 ? m[5] : throttle > 0.9 ? m[4] : lerp(m[2], m[3], throttle / 0.9);
}

// ---- the captain's arms: elbow and shoulder as in reach() of blender/aircraft/a320neo/flightcrew.py
const UPPER_ARM = 0.300, AHEAD = new THREE.Vector3(0, 0, -1);
const POLE = { L: new THREE.Vector3(-0.45, -0.75, 0.55), R: new THREE.Vector3(0.55, -0.80, 0.25) };
/**
 * Two-bone arm: the forearm alone cannot follow the thrust levers. Moves the elbow end of sleeve_<side> and the upper arm;
 * bindArms() then points the forearm at the cuff. Farther than the arm is long: the shoulder leans in.
 */
function bindReach(cabin, side) {
  const [fore, upper, wrist, shoulder] = ['sleeve_', 'crew_upper_', 'wrist_', 'shoulder_'].map((n) => cabin.getObjectByName(n + side));
  if (!fore || !upper || !wrist || !shoulder) return null;
  const chain = [];
  for (let o = wrist; o && o !== fore.parent; o = o.parent) chain.push(o);
  const hand = (out) => {
    out.copy(chain[0].position);
    for (let i = 1; i < chain.length; i++) out.applyQuaternion(chain[i].quaternion).add(chain[i].position);
    return out;
  };
  const w = new THREE.Vector3(), last = new THREE.Vector3(), put = new THREE.Vector3(), from = new THREE.Vector3(), way = new THREE.Vector3(), out = new THREE.Vector3();
  const lower = hand(w).distanceTo(fore.position), far = 0.985 * (UPPER_ARM + lower), pole = POLE[side];
  return () => {
    hand(w);
    if (w.equals(last) && fore.position.equals(put)) return;      // (put: a deck handed to the next rig starts from its rest pose)
    last.copy(w);
    from.copy(shoulder.position);
    way.subVectors(w, from);
    let d = way.length();
    way.divideScalar(d);
    if (d > far) { from.copy(w).addScaledVector(way, -far); d = far; }
    const a = (UPPER_ARM ** 2 - lower ** 2 + d * d) / (2 * d);
    out.copy(pole).addScaledVector(way, -pole.dot(way)).normalize().multiplyScalar(Math.sqrt(Math.max(UPPER_ARM ** 2 - a * a, 0)));
    put.copy(fore.position.copy(from).addScaledVector(way, a).add(out));
    upper.position.copy(fore.position);
    out.subVectors(shoulder.position, fore.position);
    upper.scale.z = out.length() / UPPER_ARM;
    upper.quaternion.setFromUnitVectors(AHEAD, out.normalize());
  };
}

// The deck passes from the stand-in's rig to the final one: its moving parts are joined once, by whichever has it first.
const DECK_PARTS = ['ck_thr_1', 'ck_thr_2', 'ck_flap_lever', 'ck_sb_lever', 'ck_gear_lever', 'ck_trimwheels', 'ck_stick_capt', 'ck_stick_fo',
  'ck_pedal_capt_L', 'ck_pedal_capt_R', 'ck_pedal_fo_L', 'ck_pedal_fo_R'];
const DECKS = new WeakMap();
function deckMotion(cabin) {
  let deck = DECKS.get(cabin);
  if (!deck) {
    const u = cabin.userData;
    if (!u.thrustLever || !u.flapLever || !u.speedbrakeLever) return null;      // (a cached deck from before the crew: controls at rest)
    const reach = [bindReach(cabin, 'L'), bindReach(cabin, 'R')].filter(Boolean);
    const parts = batchParts(cabin, crewAnd(cabin, DECK_PARTS));
    deck = { thrust: u.thrustLever, flap: u.flapLever, brake: u.speedbrakeLever, arms: null, move() { for (const f of reach) f(); deck.arms?.(); parts?.update(); } };
    DECKS.set(cabin, deck);
  }
  deck.arms = bindArms(cabin);      // (anew for each rig: the deck comes at rest, and a forearm turns only when its hand has moved)
  return deck;
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = uploadContext(c);
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function fanBlurTexture() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = uploadContext(c), m = s / 2;
  g.clearRect(0, 0, s, s);
  // hub-to-tip smeared blades: darker ring with faint radial streaks
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const k = 0.35 + 0.25 * Math.sin(i * 0.7) * Math.sin(i * 0.13);
    g.strokeStyle = `rgba(40,42,46,${0.10 + 0.08 * k})`; g.lineWidth = 3;
    g.beginPath(); g.moveTo(m + Math.cos(a) * m * 0.40, m + Math.sin(a) * m * 0.40);
    g.lineTo(m + Math.cos(a + 0.35) * m * 0.99, m + Math.sin(a + 0.35) * m * 0.99); g.stroke();
  }
  const r = g.createRadialGradient(m, m, m * 0.38, m, m, m);
  r.addColorStop(0, 'rgba(30,32,36,0.0)'); r.addColorStop(0.05, 'rgba(30,32,36,0.55)');
  r.addColorStop(0.9, 'rgba(45,47,52,0.45)'); r.addColorStop(1, 'rgba(45,47,52,0)');
  g.fillStyle = r; g.beginPath(); g.arc(m, m, m, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Use the host's one existing point light. The new panel artwork carries
// lit legends in its emissive atlas, separate from the seven live displays.
// Absolute values also make reattaching the stand-in deck lossless.
// `burn`: on a night page the deck has lamps of its own (night.js) and the host's is out.
function deckLighting(nodes, interior, burn) {
  const a = nodes.get('ck_panelsA')?.material, b = nodes.get('ck_panelsB')?.material;
  const shell = nodes.get('ck_shell')?.material, dome = nodes.get('ck_static_ck_dome')?.material;
  const crew = (interior.getObjectByName('moving_crew') || nodes.get('crew_body'))?.material;      // (joined once the first rig has had the deck)
  if (!a || !b || !shell || !nodes.has('ck_switches')) return;
  // One neutral finish for every look of the game: a blue filter here made paint, cloth and leather the same navy.
  const panelDay = new THREE.Color(.58, .585, .585), shellDay = new THREE.Color(.84, .805, .765);
  const panelNight = new THREE.Color(.50, .525, .57), shellNight = new THREE.Color(.58, .59, .605);
  const day = new THREE.Color(0xfff1e0), night = new THREE.Color(0xffeadb);
  const flood = new THREE.Vector3(-.30, .90, -13.875), downlight = new THREE.Vector3(-.26, .76, -14.20);
  const intensity = 1.9;
  let previousLight, previousLevel;
  return (light, darkness) => {
    if (!interior.visible) { light.intensity = 0; return; }
    const t = clamp01(darkness || 0);
    light.intensity = intensity + ((burn ? 0 : .86) - intensity) * t;
    burn?.(t);
    if (light === previousLight && t === previousLevel) return;
    previousLight = light; previousLevel = t;
    light.color.copy(day).lerp(night, t);
    light.position.copy(flood).lerp(downlight, t);
    a.color.copy(panelDay).lerp(panelNight, t);
    b.color.copy(a.color);
    a.roughness = b.roughness = .62;
    a.emissiveIntensity = b.emissiveIntensity = .69 + (burn ? 1.9 : 1.09) * t;
    shell.color.copy(shellDay).lerp(shellNight, t);
    shell.roughness = .72;
    if (dome) dome.emissiveIntensity = .29 - .256 * t;
    if (crew) crew.color.setScalar(1 - .55 * t);      // (white shirts under the flood light)
  };
}

/**
 * The logo lights: two lamps in the tailplane that shine across onto the fin and the rudder. Drawn as the paint once more, brightened
 * where the lamps reach, just above the surface: no light source, whose cost every material would carry, and nothing at all by day.
 */
export function logoGlow(part, lamps) {
  const g = part.geometry, P = g.attributes.position, NN = g.attributes.normal;
  const at = new Float32Array(P.count * 3), light = new Float32Array(P.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), way = new THREE.Vector3(), aim = new THREE.Vector3();
  const turn = new THREE.Matrix3().getNormalMatrix(part.matrixWorld);
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i); n.fromBufferAttribute(NN, i);
    at.set([p.x + n.x * 0.004, p.y + n.y * 0.004, p.z + n.z * 0.004], i * 3);
    p.applyMatrix4(part.matrixWorld); n.applyMatrix3(turn).normalize();
    let e = 0;
    for (const lamp of lamps) {
      way.subVectors(p, lamp); const d = way.length(); way.divideScalar(d);
      aim.set(-lamp.x, 2.6, -0.8).normalize();                   // (at the lower half of the fin)
      e += Math.max(0, -n.dot(way)) * Math.max(0, way.dot(aim)) ** 5 * 9 / (d * d);
    }
    e = Math.min(0.8, e);
    light.set([e, e * 0.93, e * 0.80], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(light, 3));
  if (g.attributes.uv) geometry.setAttribute('uv', g.attributes.uv);
  geometry.setIndex(g.index);
  const material = new THREE.MeshBasicMaterial({ name: 'logo_glow', map: part.material.map || null, vertexColors: true,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const o = new THREE.Mesh(geometry, material);
  o.name = part.name + '_logo';
  o.position.copy(part.position); o.quaternion.copy(part.quaternion); o.scale.copy(part.scale);
  o.visible = false;
  return o;
}

/** At night (../night-skin.js): the wing lights on either side of the fuselage shine on the leading edge and the engine's intake ("wing and engine
 *  scan lights", A321). They burn with the position lights here; the logo lights have their own rule (logoGlow above). */
export const NIGHT_SKIN = {
  type: 'a320neo', skin: /^(fuselage|belly|wing|tail|htail|nacelle)$/, leave: /^(lens|light_|lite_|ck_|crew|cabin_glow|cockpit|logo)/, look: { paint: 0.75, edge: 0.6 },
  lamps: [{ at: [2.18, 0, -7.53], aim: [5.3, -0.9, -4.0], power: 9, floor: -2.6, front: -7.4, on: /^(wing|nacelle)$/ }],
};

export function createRig(gltfScene) {
  const object = new THREE.Group();
  object.name = 'a320neo_rig';
  object.add(gltfScene);
  gltfScene.updateMatrixWorld(true);
  const byName = new Map();
  gltfScene.traverse((o) => { if (o.name && !byName.has(o.name)) byName.set(o.name, o); });
  singlePassFlatGlass(gltfScene);
  // ---- night: the lit cabin behind the windows (a mesh of the GLB) and the logo lights (before the fin is merged)
  const cabinGlow = byName.get('cabin_glow') || null, logo = [];
  if (cabinGlow) { cabinGlow.material = new THREE.MeshBasicMaterial({ name: 'cabin_glow', vertexColors: true }); cabinGlow.visible = false; }
  const lamps = ['light_logo_L', 'light_logo_R'].map((n) => byName.get(n)).filter(Boolean).map((o) => o.getWorldPosition(new THREE.Vector3()));
  for (const n of ['fin', 'ctl_rudder']) {
    const part = byName.get(n);
    if (!part?.isMesh || !part.geometry.index || lamps.length < 2) continue;
    const glow = logoGlow(part, lamps);
    glow.userData.paint = part.material;                   // (a livery changes its map later)
    if (n === 'fin') part.parent.add(glow); else { glow.position.set(0, 0, 0); glow.quaternion.identity(); glow.scale.set(1, 1, 1); part.add(glow); }
    logo.push(glow);
  }
  // static parts by material (../merge-static.js): wings, fin and wing roots, the two engines' nacelle parts —
  // 19 meshes drawn as 9: 10 fewer draw calls per frame and per shadow cascade; ?acmerge=0 keeps them separate (A/B)
  const merged = typeof location !== 'undefined' && new URLSearchParams(location.search).get('acmerge') === '0' ? null
    : mergeStatic(gltfScene, ['wing_L', 'wing_R', 'fin', 'nacelle_1', 'nacelle_2']);
  const N = (n) => byName.get(n) || null;
  const localPos = (n) => { const o = N(n); const v = new THREE.Vector3(); if (o) o.getWorldPosition(v); return object.worldToLocal(v); };

  // ---------------------------------------------------------------- hinged parts (rest quaternion * axis rotation)
  const hinges = [];
  function hinge(name, axis, lookup = N) {
    const o = lookup(name); if (!o) return null;
    const h = { o, q0: o.quaternion.clone(), p0: o.position.clone(), axis, q: new THREE.Quaternion(), angle: 0 };
    hinges.push(h); return h;
  }
  function setHinge(h, angle, dx = 0, dy = 0, dz = 0) {
    if (!h) return;
    if (h.angle !== angle) {
      h.angle = angle;
      h.q.setFromAxisAngle(h.axis, angle);
      h.o.quaternion.copy(h.q0).multiply(h.q);
    }
    if (dx || dy || dz || h.moved) { h.o.position.set(h.p0.x + dx, h.p0.y + dy, h.p0.z + dz); h.moved = !!(dx || dy || dz); }
  }
  const ail = { L: hinge('ctl_aileron_L', X), R: hinge('ctl_aileron_R', X) };
  const elev = { L: hinge('ctl_elevator_L', X), R: hinge('ctl_elevator_R', X) }, stabilizer = hinge('htail', X);
  const stabAngle = (trim) => Math.max(trim * (trim > 0 ? THS_UP : 0.5 * ELEV_DN), -THS_DN);   // trim units: full elevator = 1 (fixedwing.js)
  const rudder = hinge('ctl_rudder', Y);
  const flaps = [];
  for (const s of ['L', 'R']) for (const i of [1, 2]) { const h = hinge(`ctl_flap_${s}_${i}`, X); if (h) { h.idx = i; flaps.push(h); } }
  const fairings = [];
  for (const s of ['L', 'R']) for (const i of [1, 2, 3]) { const h = hinge(`ftf_${s}_${i}`, X); if (h) fairings.push(h); }
  const slats = [];
  for (const s of ['L', 'R']) for (let i = 1; i <= 5; i++) { const h = hinge(`ctl_slat_${s}_${i}`, X); if (h) slats.push(h); }
  const spoilers = [];
  for (const s of ['L', 'R']) for (let i = 1; i <= 5; i++) { const h = hinge(`ctl_spoiler_${s}_${i}`, X); if (h) { h.side = s; h.idx = i; spoilers.push(h); } }

  // ---------------------------------------------------------------- flight-deck controls (local frames = aircraft axes)
  // bound when the detailed cockpit is attached (they live in a320neo_cockpit.glb)
  const ck = { thr: [null, null], flap: null, sb: null, gearLever: null, stickC: null, trim: null, pedals: [] };
  function bindControls(lookup) {
    ck.thr = [hinge('ck_thr_1', X, lookup), hinge('ck_thr_2', X, lookup)];
    ck.grip = hinge('grip_R', X, lookup);
    ck.flap = hinge('ck_flap_lever', X, lookup); ck.sb = hinge('ck_sb_lever', X, lookup);
    ck.gearLever = hinge('ck_gear_lever', X, lookup);
    ck.gearLights = lookup('light_gear_down');
    ck.stickC = hinge('ck_stick_capt', X, lookup);      // (the two side sticks are not connected: the other pilot's stays upright)
    ck.trim = hinge('ck_trimwheels', X, lookup);
    ck.pedals = ['capt', 'fo'].flatMap((s) => [hinge(`ck_pedal_${s}_L`, X, lookup), hinge(`ck_pedal_${s}_R`, X, lookup)]);
  }
  bindControls(N);
  const ckQ = new THREE.Quaternion(), ckQ2 = new THREE.Quaternion();
  let gearLeverDown = true, lastGear = 1, deck = null, deckNew = false;
  // flap lever: the surfaces travel for seconds, the lever is already at the mark they are going to
  let flapAt = 0, flapSum = -1;
  function flapStep(f = 0, s = 0) {
    const sum = f + s;
    if (sum < flapSum - 1e-5) { flapAt = 4; while (flapAt && (FLAP_FROM[flapAt] > f + 0.005 || SLAT_AT[flapAt] > s + 0.005)) flapAt--; }
    else if (sum > flapSum + 1e-5) { flapAt = 0; while (flapAt < 4 && (FLAP_TO[flapAt] < f - 0.005 || SLAT_AT[flapAt] < s - 0.005)) flapAt++; }
    flapSum = sum;
    return flapAt;
  }
  function setStick(h, pitch, roll) {
    if (!h) return;
    ckQ.setFromAxisAngle(X, pitch); ckQ2.setFromAxisAngle(Z, roll);
    h.o.quaternion.copy(h.q0).multiply(ckQ).multiply(ckQ2);
  }

  // ---------------------------------------------------------------- gear
  // Pivot towards the front as the legs swing in. A straight fore-aft
  // hinge clips the trailing lip of the wheel bay by 10 cm.
  const mainAxis = (side) => new THREE.Vector3(-side * 0.063, 0, 1).normalize();
  const gear = {
    mainL: hinge('gear_main_L', mainAxis(-1)), mainR: hinge('gear_main_R', mainAxis(1)), nose: hinge('gear_nose', X),
    doorL: hinge('gear_door_main_L', Z), doorR: hinge('gear_door_main_R', Z),
    nfL: hinge('gear_door_nose_fwd_L', Z), nfR: hinge('gear_door_nose_fwd_R', Z),
    naL: hinge('gear_door_nose_aft_L', Z), naR: hinge('gear_door_nose_aft_R', Z),
    pistL: hinge('gear_main_L_piston', Y), pistR: hinge('gear_main_R_piston', Y), pistN: hinge('gear_nose_piston', Y),
  };
  // nose strut axis (raked) in the leg frame
  const noseAxis = new THREE.Vector3();
  if (gear.pistN) noseAxis.copy(gear.pistN.p0).normalize();
  // two-link chains (side stays, nose drag brace) solved in a plane: A fixed on the structure, B = end marker on the leg
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  const rootPos = (o, out) => { o.getWorldPosition(out); return gltfScene.worldToLocal(out); };
  function chain(upName, loName, endName, plane, leg) {
    const up = N(upName), lo = N(loName), end = N(endName); if (!up || !lo || !end) return null;
    const A = rootPos(up, new THREE.Vector3()), K0 = rootPos(lo, new THREE.Vector3()), B0 = rootPos(end, new THREE.Vector3());
    return { up, lo, end, leg, plane, A, K0, B0, L1: A.distanceTo(K0), L2: K0.distanceTo(B0), q0u: up.quaternion.clone(), q0l: lo.quaternion.clone() };
  }
  const stays = ['L', 'R'].map((s) => chain(`gear_main_${s}_stay_up`, `gear_main_${s}_stay_lo`, `gear_main_${s}_stay_end`, 'xy', s === 'L' ? gear.mainL : gear.mainR)).filter(Boolean);
  const brace = chain('gear_nose_brace_up', 'gear_nose_brace_lo', 'gear_nose_brace_end', 'yz', gear.nose);
  const inBay = stowedParts(gltfScene, [
    'gear_main_L', 'gear_main_R', 'gear_nose', 'gear_main_L_stay_up', 'gear_main_R_stay_up', 'gear_nose_brace_up',
  ], (m) => matName(m) !== 'leg_door');
  function solveChain(c) {
    c.leg.o.updateMatrixWorld(true);
    const B = rootPos(c.end, tmpV);
    const [i, j] = c.plane === 'xy' ? ['x', 'y'] : ['y', 'z'];
    const dx = B[i] - c.A[i], dy = B[j] - c.A[j];
    const projected = Math.hypot(dx, dy) || 1e-6;
    const dist = B.distanceTo(c.A);
    const d = Math.min(Math.max(dist, Math.abs(c.L1 - c.L2) + 1e-4), c.L1 + c.L2 - 1e-6);
    const a = (c.L1 * c.L1 - c.L2 * c.L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(c.L1 * c.L1 - a * a, 0));
    const ux = dx / projected, uy = dy / projected;
    const Bi = c.A[i] + ux * d, Bj = c.A[j] + uy * d;
    // bend direction: the side stay's knee drops inboard (upwards it would come out of the wing), the nose brace's
    // folds up into the bay
    const side = c.plane === 'xy' ? (c.A.x > 0 ? -1 : 1) : -1;
    const Ki = c.A[i] + ux * a - uy * h * side, Kj = c.A[j] + uy * a + ux * h * side;
    const ang0u = Math.atan2(c.K0[j] - c.A[j], c.K0[i] - c.A[i]), angU = Math.atan2(Kj - c.A[j], Ki - c.A[i]);
    const ang0l = Math.atan2(c.B0[j] - c.K0[j], c.B0[i] - c.K0[i]), angL = Math.atan2(Bj - Kj, Bi - Ki);
    const axis = c.plane === 'xy' ? Z : X;
    const du = angU - ang0u;
    c.up.quaternion.copy(c.q0u).multiply(tmpQ.setFromAxisAngle(axis, du));
    c.lo.quaternion.copy(c.q0l).multiply(tmpQ.setFromAxisAngle(axis, angL - ang0l - du));
    // The tilted main pivot draws the lug forwards. Turn the entire solved
    // chain into that plane so the lower end stays attached through travel.
    if (c.plane === 'xy' && projected > 1e-6) {
      c.up.quaternion.premultiply(tmpQ.setFromUnitVectors(tmpV2.set(ux, uy, 0), B.sub(c.A).normalize()));
    }
  }

  // torque links: two arms between the leg (nose: the steering collar) and the piston, closed and opened by the stroke. The
  // triangle is solved in the leg's own y/z plane from the piston's offset along the strut.
  function torqueLinks(name, piston, frame) {
    const up = N(`${name}_tl_up`), lo = N(`${name}_tl_lo`), end = N(`${name}_tl_end`); if (!up || !lo || !end || !piston) return null;
    const by = piston.p0.y + end.position.y - (frame?.p0.y || 0) - up.position.y, bz = piston.p0.z + end.position.z - (frame?.p0.z || 0) - up.position.z;
    const ky = lo.position.y, kz = lo.position.z;
    return { up, lo, by, bz, L1: Math.hypot(ky, kz), L2: Math.hypot(by - ky, bz - kz), bend: Math.sign(by * kz - bz * ky),
      a1: Math.atan2(kz, ky), a2: Math.atan2(bz - kz, by - ky) };
  }
  function solveTorqueLinks(c, dy, dz) {
    const y = c.by + dy, z = c.bz + dz, d = Math.min(Math.hypot(y, z), c.L1 + c.L2 - 1e-6);
    const at = Math.atan2(z, y), a = at + c.bend * Math.acos((c.L1 * c.L1 + d * d - c.L2 * c.L2) / (2 * c.L1 * d));
    const b = Math.atan2(z - c.L1 * Math.sin(a), y - c.L1 * Math.cos(a));
    c.up.quaternion.setFromAxisAngle(X, a - c.a1);
    c.lo.quaternion.setFromAxisAngle(X, b - c.a2 - (a - c.a1));
  }
  const noseSteer = hinge('gear_nose_steer', noseAxis);
  const links = { L: torqueLinks('gear_main_L', gear.pistL), R: torqueLinks('gear_main_R', gear.pistR), N: torqueLinks('gear_nose', gear.pistN, noseSteer) };
  // lock stays: from the leg to the knee of the side stay while the gear is down; they swing in along the leg first of all
  const locks = ['L', 'R'].map((s, i) => {
    const h = hinge(`gear_main_${s}_lock`, Z), c = stays[i]; if (!h || !c) return null;
    const p = rootPos(h.o, new THREE.Vector3());
    return { h, a: Math.atan2(c.K0.x - p.x, p.y - c.K0.y) };
  }).filter(Boolean);

  // wheels
  const wheels = [];
  for (const n of ['wheel_nose_L', 'wheel_nose_R', 'wheel_main_L_in', 'wheel_main_L_out', 'wheel_main_R_in', 'wheel_main_R_out']) {
    const o = N(n); if (!o) continue;
    wheels.push({ o, q0: o.quaternion.clone(), r: n.startsWith('wheel_nose') ? 0.375 : 0.56, a: 0 });
  }

  // ---------------------------------------------------------------- engines
  const blurTex = fanBlurTexture();
  const engines = [1, 2].map((i) => {
    const fan = N(`fan_${i}`), rev = N(`reverser_${i}`);
    let disc = null;
    if (fan) {
      disc = new THREE.Mesh(new THREE.CircleGeometry(0.985, 48),
        new THREE.MeshBasicMaterial({ map: blurTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
      disc.position.set(0, 0, -0.05); disc.renderOrder = 2; disc.visible = false; disc.name = `fan_blur_${i}`;
      fan.add(disc);
    }
    return { fan, q0: fan ? fan.quaternion.clone() : null, rev, p0: rev ? rev.position.clone() : null, disc, a: 0, n1: 0 };
  });

  // ---------------------------------------------------------------- lights
  const glow = glowTexture();
  const sprites = [];
  function sprite(name, color, size, kind) {
    const o = N(name); if (!o) return null;
    const m = new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 1 });
    const sp = new THREE.Sprite(m); sp.scale.setScalar(size); sp.renderOrder = 3; sp.name = `${name}_glow`;
    sp.userData = { size, kind }; o.add(sp); sprites.push(sp);
    // keep a minimum apparent size so lights stay visible from far away (strobes/beacons more so): a share of the picture, not of the distance,
    // or the zoom of the tower camera would turn them into white balls over the aircraft
    const minAng = kind === 'strobe' ? 0.006 : kind === 'beacon' ? 0.004 : kind === 'landing' ? 0.005 : 0.0025;
    sp.onBeforeRender = (renderer, scene, camera) => {
      // The renderer has already updated the full parent chain for this sprite.
      tmpV2.setFromMatrixPosition(sp.matrixWorld);
      const d = camera.position.distanceTo(tmpV2);
      const s = Math.max(size, d * minAng * Math.min(1, 1.732 / camera.projectionMatrix.elements[5]));   // 1.732: the view of 60° in which minAng was chosen
      if (Math.abs(sp.scale.x - s) > 1e-3) { sp.scale.setScalar(s); sp.updateMatrixWorld(); }
    };
    return sp;
  }
  const L = {
    navL: sprite('light_nav_L', 0xff2a1a, 0.9, 'nav'), navR: sprite('light_nav_R', 0x22ff66, 0.9, 'nav'),
    navAL: sprite('light_navaft_L', 0xffffff, 0.6, 'nav'), navAR: sprite('light_navaft_R', 0xffffff, 0.6, 'nav'),
    tail: sprite('light_tail', 0xffffff, 0.7, 'nav'),
    strL: sprite('light_strobe_L', 0xf4f7ff, 4.0, 'strobe'), strR: sprite('light_strobe_R', 0xf4f7ff, 4.0, 'strobe'),
    strT: sprite('light_strobe_tail', 0xf4f7ff, 3.2, 'strobe'),
    bcT: sprite('light_beacon_top', 0xff2010, 2.2, 'beacon'), bcB: sprite('light_beacon_bottom', 0xff2010, 2.2, 'beacon'),
    landL: sprite('light_landing_L', 0xfff4e0, 2.6, 'landing'), landR: sprite('light_landing_R', 0xfff4e0, 2.6, 'landing'),
    taxi: sprite('light_taxi', 0xfff4e0, 1.6, 'taxi'), toL: sprite('light_turnoff_L', 0xfff4e0, 1.1, 'taxi'),
    toR: sprite('light_turnoff_R', 0xfff4e0, 1.1, 'taxi'),
    logoL: sprite('light_logo_L', 0xfff0d8, 0.5, 'logo'), logoR: sprite('light_logo_R', 0xfff0d8, 0.5, 'logo'),
    wingL: sprite('light_wing_L', 0xfff4e0, 0.6, 'nav'), wingR: sprite('light_wing_R', 0xfff4e0, 0.6, 'nav'),
  };
  const spot = new THREE.SpotLight(0xfff2dd, 0, 900, 16 * D, 0.45, 1.6);
  spot.name = 'landing_spot';
  const wingMount = localPos('light_landing_L').add(localPos('light_landing_R')).multiplyScalar(.5);
  const noseMount = localPos('contact_nose');
  noseMount.set(0, noseMount.y + 1.25, noseMount.z - .8);
  const aim = new THREE.Vector3(0, -.07, -1).normalize().multiplyScalar(60);
  object.add(spot, spot.target);
  let spotNight = 0;   // (0 = not checked yet, 1 = night position, -1 = day)
  // This shadowless beam would shine through the aircraft from behind the
  // pilot and wash out the whole panel on final, even in daylight. Reuse
  // the night mount under the nose while the detailed interior is visible.
  function placeLandingLight(inDeck) {
    spot.position.copy(inDeck || spotNight > 0 ? noseMount : wingMount);
    spot.target.position.copy(spot.position).add(aim);
  }
  placeLandingLight(false);

  // ---------------------------------------------------------------- interior / cockpit view
  // `interior_lite` (exterior GLB) is shown from outside and until the detailed `interior` is attached
  let interior = N('interior');
  const lite = N('interior_lite');
  const wipers = N('wipers');
  const glass = N('cockpit_glass');
  const glassMats = [];
  if (glass) glass.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); glassMats.push(o.material); } });
  for (const m of glassMats) { m.transparent = true; m.depthWrite = false; }
  let view = 'exterior';
  let interiorFix = !!interior;     // shadow / material tweaks applied on the next update (after the host's setup)
  function applyView() {
    const inCk = view === 'cockpit';
    if (interior) interior.visible = inCk;
    placeLandingLight(inCk && interior);
    if (lite) lite.visible = !(inCk && interior);
    // The detailed deck puts the blades at rest along the curved lower seal.
    // The outside model and older cached interiors retain their original pair.
    if (wipers && interior?.userData.parkedWipers) wipers.visible = !inCk;
    for (const m of glassMats) {
      m.opacity = inCk ? 0.10 : 0.62; m.side = inCk ? THREE.DoubleSide : THREE.FrontSide;
      m.roughness = inCk ? 0.02 : 0.05; m.needsUpdate = true;
    }
  }
  // In WebGL the transparent windscreen needs both the back and front face
  // programs in the cockpit. Three visits both synchronously for DoubleSide,
  // then waits for the driver. Restore the exterior before that wait, without
  // changing cameras, lights, opacity or the visibility of the interior.
  function compileBothGlassSides(compile) {
    if (view === 'cockpit' || !glassMats.length) return compile();
    for (const m of glassMats) m.side = THREE.DoubleSide;
    try { return compile(); }
    finally { for (const m of glassMats) { m.side = THREE.FrontSide; m.needsUpdate = true; } }
  }
  // flight-deck parts that cast shadows (sun through the windows): glareshield, panel boxes, seats
  const CK_CAST = /^ck_shell_cast/;
  function fixInterior() {
    if (!interior) return;
    interior.traverse((o) => {
      if (!o.isMesh || o.userData.shadowProxy) return;   // (shadow-only proxies keep their own flags and material)
      o.castShadow = CK_CAST.test(o.name);
      if (o.castShadow) o.material.shadowSide = THREE.DoubleSide;      // the file holds only the faces the pilot sees
      o.receiveShadow = !o.name.startsWith('screen_');
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      // lighting is baked into the colour textures; the sky IBL only lifts it (it ignores the fuselage occlusion)
      for (const m of ms) if (m && 'envMapIntensity' in m && !o.name.startsWith('screen_')) m.envMapIntensity = 0.55;
    });
  }

  // ---------------------------------------------------------------- screens (UV orientation follows the texture flipY)
  const screens = {};
  gltfScene.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) { screens[o.name] = o; o.userData.uvFlipped = false; } });
  function syncScreenUV() {
    for (const k in screens) {
      const m = screens[k], map = m.material && m.material.map;
      if (!map) continue;
      const want = !!map.flipY;
      if (want !== m.userData.uvFlipped) {
        const uv = m.geometry.attributes.uv;
        if (uv) { for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); uv.needsUpdate = true; }
        m.userData.uvFlipped = want;
      }
    }
  }

  // ---------------------------------------------------------------- eye, contacts, bounds
  const eye = { pilot: localPos('eye_pilot'), copilot: localPos('eye_copilot') };
  const contacts = [
    { name: 'contact_nose', position: localPos('contact_nose'), kind: 'nose' },
    { name: 'contact_main_L', position: localPos('contact_main_L'), kind: 'main' },
    { name: 'contact_main_R', position: localPos('contact_main_R'), kind: 'main' },
  ];
  const bounds = { length: 37.57, span: 35.8, height: 11.76, radius: 21 };

  // the light stand-in and tiny parts do not cast shadows (main.js enables shadows on every mesh after createRig: run on
  // the first update, and also before the shadow proxies are built, which happens before the first update); damp the
  // image-based ambient inside the fuselage (env maps ignore its occlusion)
  function quietCasters() {
    if (lite) lite.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) if (m && 'envMapIntensity' in m) m.envMapIntensity = 0.35;
    });
    if (glass) glass.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    for (const o of [...sprites, ...logo, cabinGlow]) if (o) o.castShadow = false;
    if (interior) fixInterior();   // (an exterior GLB with its own flight deck: its flags before the proxies are built)
  }

  // ---------------------------------------------------------------- state
  const st = { ail: 0, elev: 0, rud: 0, flaps: 0, slats: 0, spoil: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], rev: [0, 0], first: true, steer: 0, thr: [0, 0], flapLever: 0, hand: 1 };
  let tStrobe = 0, tBeacon = 0;

  function update(dt, v) {
    if (!v) return;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    if (st.first) {
      st.first = false;
      quietCasters();
      applyView();
    }
    // --- primary controls (small actuator lag)
    st.ail = approach(st.ail, v.aileron || 0, 18, dt);
    st.elev = approach(st.elev, v.elevator || 0, 18, dt);
    setHinge(stabilizer, -stabAngle(v.trim || 0));       // (nose up: the tailplane's leading edge goes down)
    st.rud = approach(st.rud, v.rudder || 0, 14, dt);
    const a = st.ail;
    setHinge(ail.R, a > 0 ? -a * AIL_UP : -a * AIL_DN);
    setHinge(ail.L, a > 0 ? a * AIL_DN : a * AIL_UP);
    const e = st.elev, eAng = e > 0 ? -e * ELEV_UP : -e * ELEV_DN;
    setHinge(elev.L, eAng); setHinge(elev.R, eAng);
    setHinge(rudder, st.rud * RUD);
    // --- high lift: Fowler flaps (translate aft/down, rotate), slats (droop + extend)
    st.flaps = approach(st.flaps, clamp01(v.flaps || 0), 3, dt);
    st.slats = approach(st.slats, clamp01(v.slats ?? v.flaps ?? 0), 3, dt);
    const f = st.flaps;
    const tr = Math.pow(f, 0.65), rot = Math.pow(f, 1.35);
    for (const h of flaps) {
      const [aft, down] = FLAP_TRAVEL[h.idx];
      setHinge(h, rot * FLAP_MAX, 0, -down * tr, aft * tr);
    }
    for (const h of fairings) setHinge(h, -rot * FLAP_MAX * (1 - FTF_FOLLOW));
    const sl = st.slats;
    for (const h of slats) setHinge(h, -sl * SLAT_MAX, 0, -0.10 * sl, -0.26 * sl);
    // --- spoilers: ground spoilers / speedbrake (all panels) + roll spoilers 2-5 on the down-going wing
    const ground = clamp01(v.spoilers || 0), sb = clamp01(v.speedbrake || 0);
    for (let k = 0; k < spoilers.length; k++) {
      const h = spoilers[k];
      // A320: speedbrake uses spoilers 2-4 (VisualState.speedbrake: 1 = lever full)
      let ang = Math.max(ground * SPOILER_MAX, h.idx > 1 && h.idx < 5 ? sb * SPEEDBRAKE_MAX * (h.idx === 2 ? 0.5 : 1) : 0);
      const roll = h.side === 'R' ? a : -a;
      if (h.idx > 1 && roll > 0.1) ang = Math.max(ang, (roll - 0.1) / 0.9 * ROLL_SPOILER);
      st.spoil[k] = approach(st.spoil[k], ang, 8, dt);
      setHinge(h, -st.spoil[k]);
    }
    // --- gear sequence: doors open (0..0.2), legs travel (0.18..0.85), doors close (0.86..1)
    // The simulation already animates the extension. Following that position
    // directly also seats the wheels on the very first frame after a reset.
    const g = clamp01(v.gear ?? 1);
    inBay.set(g === 0);
    const legT = smooth(0.18, 0.85, g);
    const doorOpen = smooth(0.0, 0.18, g) * (1 - smooth(0.86, 1.0, g));
    const mlgA = (1 - legT) * MLG_RETRACT, nlgA = (1 - legT) * NLG_RETRACT;
    setHinge(gear.mainL, mlgA); setHinge(gear.mainR, -mlgA); setHinge(gear.nose, nlgA);
    setHinge(gear.doorL, doorOpen * MAIN_DOOR_OPEN); setHinge(gear.doorR, -doorOpen * MAIN_DOOR_OPEN);
    const doorOut = NOSE_DOOR_OUT * smooth(0.15, 0.7, doorOpen);
    setHinge(gear.nfL, -doorOpen * NOSE_DOOR_FWD, -doorOut); setHinge(gear.nfR, doorOpen * NOSE_DOOR_FWD, doorOut);
    const aftOpen = smooth(0.0, 0.18, g);
    setHinge(gear.naL, -aftOpen * NOSE_DOOR_OPEN); setHinge(gear.naR, aftOpen * NOSE_DOOR_OPEN);
    // the side stays / brace follow the legs, which only move with the gear: solved again only when it moves (each solve
    // re-computes the world matrices of the leg subtree)
    // The doors keep moving after the legs hit their stops.
    if (legT !== st.chainLeg) {
      st.chainLeg = legT;
      for (const c of stays) solveChain(c);
      if (brace) solveChain(brace);
      for (const l of locks) setHinge(l.h, -l.a * smooth(0, .12, 1 - legT));
    }
    // --- struts (compression per contact: nose, main L, main R) + nose-wheel steering
    const comp = v.gearCompression || [];
    const down = legT > 0.999;
    const cn = down ? (comp[0] ?? C_STATIC) : 0, cl = down ? (comp[1] ?? C_STATIC) : 0, cr = down ? (comp[2] ?? C_STATIC) : 0;
    // VisualState.steer: nose-wheel angle in rad (+ = right), fixedwing.js; fall back to pedal steering
    const steerT = down ? -(Number.isFinite(v.steer) ? v.steer : (v.onGround ? (v.rudder || 0) * 7 * D : 0)) : 0;
    st.steer = approach(st.steer, steerT, 6, dt);
    if (gear.pistN) {
      // Slide the oleo back into its sleeve before the tyre reaches the
      // forward edge of the doors. Full stroke and steering at touchdown.
      const off = (C_STATIC - cn) * STROKE - 0.366 * smooth(0.20, 0.76, 1 - legT);
      setHinge(gear.pistN, st.steer, noseAxis.x * off, noseAxis.y * off, noseAxis.z * off);
      setHinge(noseSteer, -st.steer);            // (its axis points the other way: the collar and the torque links turn with the wheels)
      if (links.N) solveTorqueLinks(links.N, noseAxis.y * off, noseAxis.z * off);
    }
    // The main struts shorten too, so the stowed wheels lie between the door hinge and the wing root.
    const tuckM = 0.30 * smooth(0.10, 0.70, 1 - legT);
    const offL = tuckM - (C_STATIC - cl) * STROKE, offR = tuckM - (C_STATIC - cr) * STROKE;
    setHinge(gear.pistL, 0, 0, offL, 0);
    setHinge(gear.pistR, 0, 0, offR, 0);
    if (links.L) solveTorqueLinks(links.L, offL, 0);
    if (links.R) solveTorqueLinks(links.R, offR, 0);
    // --- wheels
    const ws = down ? (v.wheelSpeed || 0) : 0;
    for (const w of wheels) {
      w.a -= (ws / w.r) * dt; w.a %= Math.PI * 2;
      w.o.quaternion.copy(w.q0).multiply(tmpQ.setFromAxisAngle(X, w.a));
    }
    // --- engines: fan spin (visual speed capped, blur disc fades in), reversers
    const eng = v.engines || [];
    for (let i = 0; i < 2; i++) {
      const E = engines[i]; if (!E.fan) continue;
      const n1 = clamp01(eng[i] ? eng[i].n1 : 0);
      E.n1 = approach(E.n1, n1, 4, dt);
      const w = Math.min(E.n1 * 408, 9.0 + E.n1 * 6);          // rad/s (real max ~408 rad/s)
      E.a = (E.a - w * dt) % (Math.PI * 2);
      E.fan.quaternion.copy(E.q0).multiply(tmpQ.setFromAxisAngle(Z, E.a));
      if (E.disc) {
        const o = smooth(0.06, 0.4, E.n1) * 0.9;
        E.disc.visible = o > 0.01; E.disc.material.opacity = o;
        E.disc.material.color.setScalar(1 - 0.94 * clamp01(nightLevel()));      // (unlit: as dark as the blades at night)
      }
      if (E.rev) {
        st.rev[i] = approach(st.rev[i], clamp01(eng[i] ? eng[i].reverser : 0), 2.5, dt);
        E.rev.position.set(E.p0.x, E.p0.y, E.p0.z + st.rev[i] * REV_TRAVEL);
      }
    }
    // --- flight-deck controls: thrust levers in their detents, flap lever ahead of the surfaces, speedbrake lever (the ground
    //     spoilers leave it alone; pulled up = armed while the gear is down), trim wheels, gear lever, side stick, pedals
    const deckStart = deckNew; deckNew = false;
    if (deck) {
      const snap = deckStart;
      for (let i = 0; i < 2; i++) {
        const e = eng[i] || {};
        const a = leverAngle(deck.thrust, clamp01(e.throttle ?? 0), clamp01(e.reverser ?? 0), !!v.athr && !v.onGround);
        st.thr[i] = snap ? a : approach(st.thr[i], a, 12, dt);
        setHinge(ck.thr[i], st.thr[i] * D);
      }
      setHinge(ck.grip, st.thr[0] * D * -.8);      // (the hand turns about the levers' knobs, else it is bent back into its cuff at full power)
      const k = flapStep(v.flaps, v.slats);
      st.flapLever = snap ? deck.flap[k] : approach(st.flapLever, deck.flap[k], 8, dt);
      setHinge(ck.flap, st.flapLever * D);
      setHinge(ck.sb, (sb < 0.5 ? lerp(deck.brake[0], deck.brake[1], sb * 2) : lerp(deck.brake[1], deck.brake[2], sb * 2 - 1)) * D, 0, sb < 0.01 && g > 0.5 ? 0.010 : 0, 0);
      setHinge(ck.trim, stabAngle(v.trim || 0) * TRIM_WHEEL);
    }
    if (g > lastGear + 1e-4) gearLeverDown = true; else if (g < lastGear - 1e-4) gearLeverDown = false;
    else if (g > 0.999) gearLeverDown = true; else if (g < 0.001) gearLeverDown = false;
    lastGear = g;
    setHinge(ck.gearLever, gearLeverDown ? 64 * D : 0);
    if (ck.gearLights) ck.gearLights.visible = g > .999;
    // (with the autopilot, which always has the autothrust with it, the side stick is locked upright)
    st.hand = deckStart ? +!v.athr : approach(st.hand, v.athr ? 0 : 1, 6, dt);
    setStick(ck.stickC, st.elev * st.hand * 16 * D, -st.ail * st.hand * 16 * D);
    ck.pedals.forEach((h, k) => setHinge(h, (k % 2 ? 1 : -1) * st.rud * 12 * D));
    if (deck && view === 'cockpit') deck.move();
    // --- lights
    const lt = v.lights || {};
    tStrobe = (tStrobe + dt) % 1.0; tBeacon = (tBeacon + dt) % 1.0;
    const strobeOn = lt.strobe && (tStrobe < 0.05 || (tStrobe > 0.13 && tStrobe < 0.18));
    const bc = lt.beacon ? Math.max(0, 1 - Math.abs(tBeacon - 0.1) / 0.12) : 0;
    const bc2 = lt.beacon ? Math.max(0, 1 - Math.abs(tBeacon - 0.6) / 0.12) : 0;
    // NAV & LOGO switch: the logo lights burn only with the slats out or the main gear compressed
    const logoOn = !!lt.nav && (st.slats > 0.5 || !!v.onGround), dark = nightLevel() > 0.15;
    if (cabinGlow) cabinGlow.visible = dark && view !== 'cockpit';
    for (const o of logo) {
      o.visible = dark && logoOn && view !== 'cockpit';
      if (o.visible && o.material.map !== o.userData.paint.map) { o.material.map = o.userData.paint.map; o.material.needsUpdate = true; }
    }
    for (const sp of sprites) {
      const k = sp.userData.kind;
      let on = 0;
      if (k === 'nav') on = lt.nav ? 1 : 0;
      else if (k === 'logo') on = logoOn ? 1 : 0;
      else if (k === 'strobe') on = strobeOn ? 1 : 0;
      else if (k === 'landing') on = lt.landing && legT > 0.5 ? 1 : 0;
      else if (k === 'taxi') on = lt.taxi && legT > 0.98 ? 1 : 0;
      if (k === 'beacon') on = sp === L.bcT ? bc : bc2;
      sp.visible = on > 0.01;
      sp.material.opacity = on;
    }
    air?.(!!lt.nav, 0, dt);
    spot.intensity = lt.landing && legT > 0.5 ? 380 : 0;
    spot.visible = spot.intensity > 0;
    if (spot.visible && !spotNight) {
      let root = object; while (root.parent) root = root.parent;
      spotNight = root.userData && root.userData.nightK > 0 && NIGHTFX.cockpit ? 1 : -1;
      placeLandingLight(view === 'cockpit' && interior);
    }
    if (interiorFix) { interiorFix = false; fixInterior(); }
    syncScreenUV();
  }

  let world = object, air = null;       // (air: a night page's light on the skin)
  function nightLevel() {               // the environment's night factor (src/world-sf/environment.js), 0 by day and in previews
    while (world.parent) world = world.parent;
    return world.userData?.nightK || 0;
  }

  function setView(v) {
    if (v === view) return;
    view = v; applyView();
  }

  // shadow casters: each rigid group (the airframe, every moving node's own parts, every part the rig shows and hides) casts
  // through one shadow-only proxy (../../core/shadow-proxy.js) instead of one draw per mesh and cascade; ?acshadow=0 keeps
  // every mesh casting (A/B). Built by the host once it has set the meshes' shadow flags (src/app/main.js setupShadows →
  // rig.shadowProxies(); once, none while shadows are off). The detailed cockpit (attachCockpit) is not under gltfScene.
  const limbs = () => { const out = []; interior?.traverse((o) => { if (/^(sleeve|crew_upper)_/.test(o.name)) out.push(o); }); return out; };
  const movingParts = () => new Set([...hinges.map(h => h.o), ...limbs(),      // (limbs: arms and shins, bindArms and bindReach)
    ...[...stays, brace, links.L, links.R, links.N].filter(Boolean).flatMap(c => [c.up, c.lo]),
    ...wheels.map(w => w.o), ...engines.flatMap(e => [e.fan, e.rev])].filter(Boolean));
  cacheRigidParts(gltfScene, movingParts());
  let shadowProxies = null;
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('acshadow') !== '0') shadowProxies = () => {
    quietCasters();
    const moving = movingParts();
    const toggles = new Set([interior, lite, glass, wipers].filter(Boolean));
    const made = rigidShadowProxies(gltfScene, { moving, toggles });
    if (made.length) shadowProxies = null;
    return made;
  };

  const rig = { object, eye, contacts, screens, bounds, update, setView, attachCockpit,
    nightCockpit(cabin) { burn = nightCockpit(cabin, { object, eye }, NIGHT); },      // (on a night page, before attachCockpit)
    cockpitReady: !!interior, merged,   // (merged: test hook)
    compileBothGlassSides, shadowProxies: () => (shadowProxies ? shadowProxies() : []),
    nightLamps() { if (!air && webglHost()) air = nightSkin(object, NIGHT_SKIN); } };

  // detailed flight deck (a320neo_cockpit.glb, same frame as the exterior: origin = CG, nose -Z)
  let burn = null;
  function attachCockpit(cockpitScene) {
    if (!cockpitScene || rig.cockpitReady) return;
    object.add(cockpitScene);
    cockpitScene.updateMatrixWorld(true);
    singlePassFlatGlass(cockpitScene);
    const map = new Map();
    cockpitScene.traverse((o) => { if (o.name && !map.has(o.name)) map.set(o.name, o); });
    interior = map.get('interior') || cockpitScene;
    rig.illuminateCockpit = deckLighting(map, interior, burn);
    bindControls((n) => map.get(n) || null);
    deck = deckMotion(interior); deckNew = true;
    cacheRigidParts(cockpitScene, movingParts());
    cockpitScene.traverse((o) => {
      if (o.isMesh && o.name.startsWith('screen_')) { screens[o.name] = o; o.userData.uvFlipped = false; }
    });
    interiorFix = true;
    rig.cockpitReady = true;
    applyView();
  }

  return rig;
}

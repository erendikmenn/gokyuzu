// Fixed-wing flight model (P1): a 6-DOF rigid body parameterized entirely by `spec` (src/aircraft/<id>/spec.js).
//
//   createFixedWingModel(spec, { contacts, failureSeed }) -> FlightModel (CONTRACTS-SF.md §6.3; failureSeed: the sim host's
//   seed for the random-failure scheduler, src/flight/failures.js hostSeed)
//
// Physics: body-axis forces and moments integrated with fixed sub-steps (spec.substep, default 1/240 s; semi-implicit
// Euler, frames of up to 0.25 s are split, the rendered pose is interpolated between the last two sub-steps).
//   - ISA atmosphere, CAS/Mach, lift curve with flap/slat increments, rounded stall, post-stall toward the flat plate,
//     drag polar (Mach tables, transonic wave drag, leading-edge suction loss at high AoA, gear/spoilers/speedbrake),
//     ground effect, sideslip, stability & damping derivatives (fixedwing-aero.js)
//   - turbofans with spool dynamics, thrust lapse tables, afterburner, reversers, fuel flow (fixedwing-engine.js)
//   - flight control laws: F-16 / F-22 FBW, A320 normal law, 737 conventional + assist (fixedwing-fcs.js)
//   - autopilot / autothrust / ILS approach & autoland (fixedwing-autopilot.js); route following (LNAV, src/nav/lnav.js):
//     setRoute(route) attaches a src/nav/route.js Route, `nav` is the guidance (active leg, distance, bearing…)
//   - systems here: gear, flaps (real detents), slats, spoilers (flight + auto ground spoilers), speedbrake, brakes,
//     parking brake, autobrake (landing + RTO), reversers, nose-wheel steering, canopy, lights
//   - ground contact: per-contact spring-damper struts (from the rig contacts), tire friction, static friction hold,
//     tail skid; crash detection (hard touchdown, attitude, water, structure strike, world.hitTest obstacles)
//   - warnings: stall, overspeed (VMO/MMO/VFE/VLE), gear, bank, sink rate, pull up (terrain + obstacle look-ahead);
//     A320 FAC low energy + alpha floor (A.FLOOR / TOGA LK); fighters low speed / high AoA; crash cause (crashCause)
//   - failures (failures.js API, effects in fixedwing-failures.js): engine / engineAll / fire / hydraulic / gear; flags
//     engineFail, engineFire, hydraulic, gearUnsafe; belly / nacelle skids with a gear failure; airliner ditching
//
// Body axes (Three.js): nose -Z, up +Y, right wing +X. Internally p = -omega.z (roll right), q = omega.x (nose up),
// r = -omega.y (yaw right). No DOM access: runs in Node (tests/fixedwing.test.mjs).
import * as THREE from 'three';
import { changeLoad } from '../weapons/loaded-spec.js';
import { DEG, KT, G0, clamp, lerp, smoothstep, moveToward, wrap360, turkishDative } from './fixedwing-util.js';
import { isa, casFromTas, tasFromCas, RHO0 } from './fixedwing-atmosphere.js';
import { createAero, flapConfig } from './fixedwing-aero.js';
import { createPowerplant } from './fixedwing-engine.js';
import { createFCS } from './fixedwing-fcs.js';
import { createAutopilot, findApproach, approachGeometry, runwayEnds, navTargetsForSave } from './fixedwing-autopilot.js';
import { createLnav } from '../nav/lnav.js';
import { FailureManager } from './failures.js';
import { createFixedWingFailures, createFx } from './fixedwing-failures.js';
import { normalizeWeather, makeWeather, weatherReset, weatherAdvance, windAt, oatThrustFactor, airStart, airAdvance } from './weather.js';
import { createAssist } from './assist.js';

const MAX_FRAME_DT = 0.25;
const FT = 0.3048;
// A320 FAC: alpha-floor phase advance (s of the present deceleration) and the low-energy speed-trend term (s)
const FLOOR_LEAD = 3.5;
const LE_TREND = 10;
// drag of a full load of rime (a fifth of a clean airframe's: it is felt, it brings nobody down)
const RIME_CD = 0.004;

// scratch (no allocations in the hot loop)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _vb = new THREE.Vector3(), _Fb = new THREE.Vector3(), _Tb = new THREE.Vector3(), _wv = new THREE.Vector3();
const _Fw = new THREE.Vector3(), _Tw = new THREE.Vector3(), _Ffric = new THREE.Vector3(), _Tfric = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _n = new THREE.Vector3(), _pw = new THREE.Vector3(), _rw = new THREE.Vector3(), _vc = new THREE.Vector3();
const _wf = new THREE.Vector3(), _wl = new THREE.Vector3(), _omegaW = new THREE.Vector3();
const _qInv = new THREE.Quaternion(), _dq = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _air = {};

function groundAt(world, x, z) {
  const g = world && world.getGroundHeight ? world.getGroundHeight(x, z) : 0;
  return Number.isFinite(g) ? g : 0;
}
function isWater(world, x, z) { return !!(world && world.isWater && world.isWater(x, z)); }
function guessKind(name = '') { return /nose/i.test(name) ? 'nose' : /tail/i.test(name) ? 'tail' : 'main'; }

export function createFixedWingModel(spec, { contacts, failureSeed } = {}) {
  const m = new FixedWingModel(spec, contacts);
  if (Number.isFinite(failureSeed)) m.failures.random.hostSeed(failureSeed);   // sim host's seed (src/sim, worker replay)
  return m;
}

export class FixedWingModel {
  constructor(spec, contacts) {
    this.spec = spec;
    this.category = spec.category;
    this.fighter = spec.category === 'fighter';
    this.H = spec.substep ?? 1 / 240;
    this.aero = createAero(spec);
    this.pp = createPowerplant(spec);

    // ---- public readable state (CONTRACTS-SF.md §6.3) ----
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();   // body rad/s (three axes)
    this.airspeed = 0; this.ias = 0; this.mach = 0; this.altitude = 0; this.agl = 0;
    this.heading = 0; this.pitch = 0; this.roll = 0; this.verticalSpeed = 0; this.gForce = 1; this.aoa = 0; this.sideslip = 0;
    this.throttle = 0; this.onGround = true; this.stalled = false; this.crashed = false; this.crashReason = '';
    this.aileron = 0; this.elevator = 0; this.rudder = 0; this.trim = 0;
    this.engines = this.pp.engines;
    this.gear = 1; this.gearHandleDown = true; this.flaps = 0; this.flapsIndex = 0; this.flapsLabel = '';
    this.slats = 0; this.spoilers = 0; this.speedbrake = 0; this.reverser = 0; this.brakes = 0; this.fuel = 0;
    this.parkingBrake = false; this.autobrake = ''; this.groundSpeed = 0; this.mass = spec.mass.typical;
    this.warnings = { stall: false, overspeed: false, gear: false, bank: false, sinkRate: false, pullUp: false,
      engineFail: false, engineFire: false, hydraulic: false, gearUnsafe: false };   // failure flags (fixedwing-failures.js)
    // A320 FAC / A-THR: low-energy warning ("SPEED SPEED SPEED"), alpha floor active (A.FLOOR), TOGA thrust locked
    // after alpha floor (TOGA LK); fighters: low speed / high AoA (see _updateWarnings)
    if (spec.fcs.law === 'airbus') Object.assign(this.warnings, { lowEnergy: false, alphaFloor: false, togaLock: false });
    if (this.fighter) this.warnings.lowSpeed = false;
    this.athrMode = '';             // '' | 'A.FLOOR' | 'TOGA LK' (A320 thrust mode forced by alpha floor)
    this.crashCause = '';           // '' | 'stall' | 'lowspeed' (what led to the crash, see _crash)
    this.autopilot = { on: false, altitude: 0, heading: 0, speed: 0, mode: '', athr: false };
    this.rotorRPM = 0; this.collective = 0; this.torque = 0;
    this.canopy = 0; this.tvc = { pitch: 0, yaw: 0 }; this.buffet = 0;
    this.vSpeeds = { vs1g: 0, vls: 0, vapp: 0, vr: 0, v2: 0, vref: 0, vmo: spec.limits.vmo, mmo: spec.limits.mmo, vfe: 0, vfeNext: 0, vle: spec.limits.vle ?? 0 };
    this.pendingThrottle = null;    // lever value the input module should adopt (reset / autopilot disconnect)
    this.law = spec.fcs.law;
    this.tailStrike = false;
    this.ditched = false;           // airliner ditching: floating on the water after a survivable water landing
    this.fx = createFx();           // failure effects read by the physics / control laws (fixedwing-failures.js)

    // ---- internal state ----
    this._pos = new THREE.Vector3(); this._quat = new THREE.Quaternion();
    this._prevPos = new THREE.Vector3(); this._prevQuat = new THREE.Quaternion();
    this._omega = this.angularVelocity;
    this._acc = 0;
    this._handlers = {};
    this.I = { pitch: 1, yaw: 1, roll: 1 };
    this.ad = { V: 0, alpha: 0, beta: 0, M: 0, qbar: 0, ias: 0, p: 0, q: 0, r: 0, phi: 0, theta: 0, psi: 0, gamma: 0, vs: 0, nz: 1, h: 0, rho: RHO0, a: 340, sigma: 1, theta0: 1, delta: 1, sigmaIsa: 1 };
    this.cfg = {}; this.lp = {}; this.co = {}; this.cd = {};
    this.mom = { Mbase: 0, Mde: 1, MalphaDim: -1, Lbase: 0, Lda: 1, Nbase: 0, Ndr: 1 };
    this.act = { elevator: 0, aileron: 0, rudder: 0, trim: 0, tvc: 0 };
    this.apOut = { active: false, nCmd: null, pCmd: null, power: null, pedal: null, groundPitch: null };
    this.sys = {
      gearHandleDown: true, gear: 1, flapIndex: 0, flapPos: 0, speedbrakeCmd: false, speedbrake: 0, spoilers: 0,
      groundSpoilers: false, gsArmed: false, reverserCmd: false, canopyCmd: false, canopy: 0, altFlaps: false,
      autobrake: '', autobrakeActive: false, rtoArmed: false, lightsOn: true, brake: 0, parkingBrake: false,
    };
    this.wow = true;               // weight on (main) wheels
    this.flapIndexTarget = 0; this.flapIndexActual = 0;
    this._buildGeometry(contacts);
    this.fcs = createFCS(this);
    this.ap = createAutopilot(this);
    // failures (CONTRACTS-SF.md §12): flight.failures API + per-type effects
    this.failures = new FailureManager(this);
    this._fl = createFixedWingFailures(this);
    // route following (src/nav): the host attaches a Route with setRoute(); `nav` = LNAV guidance (null without a route)
    this.route = null;
    this.nav = null;
    this._lnav = createLnav();
    this.assist = null;             // assisted flight layer (src/flight/assist.js), created by setAssist(true)
    this._wx = null;                // weather state (src/flight/weather.js), null = still standard air
    this._navIn = { x: 0, z: 0, vx: 0, vz: 0, alt: 0, hdg: 0, category: spec.category, bankMax: (spec.autopilot?.bankMax ?? (this.fighter ? 45 : 25)) * DEG, onGround: true,
      rollTime: (spec.autopilot?.bankMax ?? (this.fighter ? 45 : 25)) / (spec.autopilot?.rollRate ?? (this.fighter ? 30 : 5)),
      headingGain: this.fighter ? 3.5 : (spec.autopilot?.Khdg ?? 2.0) };
    this._visual = {
      time: 0, airspeed: 0, mach: 0, onGround: true, aoa: 0, aileron: 0, elevator: 0, rudder: 0, trim: 0, athr: false, flaps: 0, slats: 0,
      spoilers: 0, speedbrake: 0, gear: 1, gearCompression: this._wheels.map(() => 0), wheelSpeed: 0,
      engines: this.engines.map(() => ({ n1: 0, throttle: 0, afterburner: 0, nozzle: 0, reverser: 0 })),
      tvc: { pitch: 0, yaw: 0 }, rotor: null, canopy: 0, lights: { nav: true, strobe: false, beacon: true, landing: false, taxi: false },
    };
    this._time = 0;
    this._resetInternals();
    this.flapsLabel = spec.flapDetents[0].label;
  }

  // ------------------------------------------------------------------------------------------ geometry
  _buildGeometry(contacts) {
    const spec = this.spec, G = spec.gear;
    const src = contacts && contacts.length >= 2 ? contacts : spec.contacts;
    const list = src.map((c) => {
      const p = c.position || c;
      return { name: c.name || '', kind: c.kind || guessKind(c.name), x: p.x, y: p.y, z: p.z };
    });
    const s0 = G.staticCompression ?? 0.2;
    this._s0 = s0;
    this._bump = G.bumpStop ?? 0.3;
    // Optional tyre curve. The peak is specified in degrees of slip in the wheel's own frame.
    this._peakSlipTan = Number.isFinite(G.peakSlipDeg) && G.peakSlipDeg > 0 && G.peakSlipDeg < 90 ? Math.tan(G.peakSlipDeg * DEG) : 0;
    this._wheels = list.map((c) => ({
      name: c.name, kind: c.kind, r0: new THREE.Vector3(c.x, c.y, c.z), r: new THREE.Vector3(c.x, c.y - s0, c.z),
      k: 1, c: 1, steer: c.kind !== 'main', brake: c.kind === 'main', contact: false, load: 0, comp: 0, share: 0,
    }));
    const mains = this._wheels.filter((w) => w.kind === 'main');
    const others = this._wheels.filter((w) => w.kind !== 'main');
    const zm = mains.length ? mains.reduce((a, w) => a + w.r0.z, 0) / mains.length : 1;
    const zn = others.length ? others.reduce((a, w) => a + w.r0.z, 0) / others.length : -5;
    const noseShare = others.length ? clamp(zm / (zm - zn), 0.04, 0.4) : 0;
    for (const w of mains) w.share = (1 - noseShare) / Math.max(mains.length, 1);
    for (const w of others) w.share = noseShare / others.length;
    this._zMain = zm;
    const yG = Math.min(...list.map((c) => c.y));   // static ground plane in body coordinates
    // sideways g that rolls it over its outer main wheel: from the centre of gravity to the line main wheel - nose wheel, over its height (F-16 0.59, A320 1.03)
    this._tipG = mains.length && others.length ? Math.abs(mains[0].r0.x) * (-zn) / (zm - zn) / Math.max(0.1, -yG) : 9;
    this._yGround = yG;
    this.gearHeight = -yG;
    // structure points (body coordinates) that must never touch the ground
    const T = spec.structure || {};
    const pts = [];
    const add = (x, y, z, kind, reason) => pts.push({ r: new THREE.Vector3(x, y, z), kind, reason });
    if (T.tail) add(0, yG + (T.tail.z - zm) * Math.tan(T.tail.strikeDeg * DEG), T.tail.z, 'tail', 'Kuyruk yere çarptı');
    // tail surfaces off the centerline (NF-5 stabilator tips): tail-strike points too, at their own static angle (in a
    // banked rotation / flare the low tip touches before the center point)
    if (T.tailTips) for (const s of [-1, 1]) add(s * T.tailTips.x, yG + (T.tailTips.z - zm) * Math.tan(T.tailTips.strikeDeg * DEG), T.tailTips.z, 'tail', 'Kuyruk yere çarptı');
    if (T.nose) add(0, yG + T.nose.height, T.nose.z, 'nose', 'Burun yere çarptı');
    if (T.belly) { add(0, yG + T.belly.height, T.belly.z, 'belly', 'Gövde yere çarptı'); add(0, yG + T.belly.height + 0.2, (T.nose ? T.nose.z : -5) * 0.5, 'belly', 'Gövde yere çarptı'); }
    if (T.nacelle) for (const s of [-1, 1]) add(s * T.nacelle.x, yG + T.nacelle.clearance, T.nacelle.z, 'nacelle', 'Motor yere çarptı');
    if (T.wingtip) for (const s of [-1, 1]) add(s * T.wingtip.x, yG + T.wingtip.height, T.wingtip.z, 'wing', 'Kanat ucu yere çarptı');
    if (T.top) add(0, yG + T.top.height, T.top.z ?? 0, 'top', 'Uçak ters döndü ve yere çakıldı');
    this._structure = pts;
    this.tailStrikeDeg = T.tail ? T.tail.strikeDeg : 15;
    this._reach = Math.max(spec.span / 2, (spec.length || 20) / 2) + 2;
    // obstacle collision spheres (body): nose, center, tail, wing halves
    const L = spec.length || 20, B = spec.span, R = spec.fuselageRadius || 2;
    this._hitSpheres = [
      { r: new THREE.Vector3(0, 0, -L * 0.33), rad: R * 1.1 }, { r: new THREE.Vector3(0, 0, 0), rad: R * 1.2 },
      { r: new THREE.Vector3(0, R * 0.8, L * 0.36), rad: R * 1.2 },
      { r: new THREE.Vector3(-B * 0.3, 0, L * 0.05), rad: B * 0.14 }, { r: new THREE.Vector3(B * 0.3, 0, L * 0.05), rad: B * 0.14 },
    ];
    this._hitRadius = Math.max(L, B) * 0.55;
  }

  _setupStruts() {
    const G = this.spec.gear;
    const W = this.mass * G0;
    const s0 = this._s0, bump = this._bump;
    for (const w of this._wheels) {
      w.k = (w.share * W) / (s0 * (1 + (s0 / bump) ** 2));
      w.c = 2 * (G.damping ?? 0.7) * Math.sqrt(w.k * w.share * this.mass);
    }
  }

  _updateInertia() {
    const I0 = this.spec.inertia, mr = this.mass / (I0.mass ?? this.spec.mass.typical);
    const f = 0.35 + 0.65 * mr;
    this.I.pitch = I0.pitch * f; this.I.yaw = I0.yaw * f; this.I.roll = I0.roll * f;
  }

  on(event, cb) { (this._handlers[event] ||= []).push(cb); }
  // failures.js hooks
  _failNormalize(kind, o) { return this._fl.normalize(kind, o); }
  _failApply(kind, o, on) { this._fl.apply(kind, o, on); }
  _failPhase() { return this._fl.phase(); }
  _failRandomOpts(kind, rng, phase) { return this._fl.randomOpts(kind, rng, phase); }
  _emit(event, info) { for (const cb of this._handlers[event] || []) { try { cb(info); } catch (e) { console.error(e); } } }

  // ------------------------------------------------------------------------------------------ reset
  _resetInternals() {
    this.velocity.set(0, 0, 0); this._omega.set(0, 0, 0); this._acc = 0;
    this.crashed = false; this.crashReason = ''; this.stalled = false; this.tailStrike = false;
    this._airTime = 0; this._noContactTime = 0; this._groundTime = 0; this._fastRoll = false; this._takeoffArmed = true;
    this._liftoff = null; this._contact = true; this._wheelWas = true; this._gSmooth = 1; this._loadAcc = 0; this._loadN = 0; this._aglCG = 0; this._onWheels = 1;
    this._tailWas = false; this._hitTimer = 0; this._warnTimer = 0; this._runwayTimer = 0; this._onRunway = true;
    this._leverRef = null; this._leverTarget = 0; this._leverLatched = false; this._lastBrakeIn = 0; this._abLatched = false;
    this._floor = ''; this._floorLever0 = 0; this._floorLeverMax = 0; this.athrMode = ''; this.crashCause = '';
    this._iasPrev = null; this._iasRate = 0; this._lowSpeedAt = -1e9; this._stallAt = -1e9;
    this._climbout = false; this._takeoffMode = false;
    for (const w of this._wheels) { w.contact = false; w.load = 0; w.comp = 0; }
    for (const k in this.warnings) this.warnings[k] = false;
    const act = this.act; act.elevator = 0; act.aileron = 0; act.rudder = 0; act.trim = 0; act.tvc = 0;
    this.ap.reset && this.ap.reset();
    this.autopilot.on = false; this.autopilot.mode = '';
    if (this._lnav) this._lnav.reset();
  }

  /**
   * start: { x, z, heading (rad), altitude? (m MSL → airborne), speed? (m/s TAS) }.
   * opts (tests / tools): { mass, fuel, flapIndex, gearDown, throttle, verticalSpeed, approach: bool, bank (deg) }.
   */
  reset(start, world, opts = {}) {
    const spec = this.spec;
    this.failures.reset();          // a new flight: no failures (missions inject after the reset)
    this.ditched = false;
    this._resetInternals();
    this.fuel = clamp(opts.fuel ?? spec.mass.fuelTypical, 0, spec.mass.fuelCapacity);
    this._fuelUnlimited = false;    // (the menu's "Sınırsız yakıt": the caller sends 'unlimitedFuel' again after a reset)
    this.mass = opts.mass ?? spec.mass.typical;
    this._zfw = this.mass - this.fuel;
    this._updateInertia();
    this._setupStruts();
    const heading = start.heading ?? 0;
    const sys = this.sys;
    sys.speedbrakeCmd = false; sys.speedbrake = 0; sys.spoilers = 0; sys.groundSpoilers = false; sys.gsArmed = false;
    sys.reverserCmd = false; sys.canopyCmd = false; sys.canopy = 0; sys.altFlaps = false; sys.autobrake = ''; sys.autobrakeActive = false;
    sys.rtoArmed = false; sys.brake = 0;
    for (const e of this.pp.engines) e.out = false;   // also clear a normal apron shutdown
    this.pp.setSpool(0);
    if (this._wx) weatherReset(this._wx);
    if (this._wx && this._wx.air) this._lowSpeedT = 0;
    const airborne = start.altitude != null && Number.isFinite(start.altitude);
    if (!airborne) this._resetGround(start, world, heading, opts);
    else this._resetAir(start, world, heading, opts);
    // Long-haul restore: use the trim above but put back the measured attitude and motion, including drift.
    if (airborne && opts.motion) {
      this._quat.fromArray(opts.motion);
      this.velocity.fromArray(opts.motion, 4);
      this._omega.fromArray(opts.motion, 7);
    }
    this._prevPos.copy(this._pos); this._prevQuat.copy(this._quat);
    if (!airborne && this._wx && this._wx.air) airStart(this._wx, this._pos, this._aglCG);
    this._airData(world);
    this._updateVSpeeds();
    this._updateReadouts(world, 1);
    this.pendingThrottle = this._leverTarget;
    // airborne: keep the trimmed lever until the input lever is synced / moved (see _frameInput)
    this._leverLatched = airborne; this._leverRef = null;
    // an attached route is flown again from the new position
    if (this.route) { this.route.restart(this._pos.x, this._pos.z, heading); this._updateNav(0); }
    if (this.assist) this.assist.reset();
  }

  /** Assisted flight (src/flight/assist.js) on / off; returns the layer (null when never switched on). */
  setAssist(on) {
    if (on && !this.assist) this.assist = createAssist(this);
    if (this.assist) this.assist.setEnabled(!!on);
    return this.assist;
  }

  /**
   * Weather (src/flight/weather.js): { windFromDeg, windKt, gustKt, turbulence, oatDevC, seed, clouds }; null = off.
   * Kept across resets (a reset re-seeds the turbulence). Returns the normalized settings (null when off).
   */
  setWeather(cfg) {
    const n = normalizeWeather(cfg);
    this.weatherConfig = n;   // normalized inputs for long-haul saves, without the mutable gust field
    this._wx = n ? makeWeather(n, 0.5 * this.spec.span + 3 * this.spec.chord, this._wx) : null;
    this.pp.oatK = n ? oatThrustFactor(n.oatDevC, this.fighter) : 1;
    return n;
  }

  /** Current wind at the aircraft (world m/s: the velocity of the air, gust included); zero without weather. */
  windAt(out = { x: 0, y: 0, z: 0 }) {
    if (!this._wx) { out.x = 0; out.y = 0; out.z = 0; return out; }
    return windAt(this._wx, this._aglCG, out);
  }

  _fitStand(start, world, heading) {
    // Find the resting plane through the actual loaded tyre contacts.
    // r0 is at the specified static strut compression. Re-sample after
    // each tilt because the feet move horizontally about the CG. Symmetric
    // left/right gear and share = static load fraction put the weighted
    // wheel centroid on the CG, decoupling height, pitch and roll.
    let y = this._pos.y, pitch = 0, roll = 0;
    for (let k = 0; k < 5; k++) {
      _euler.set(pitch, -heading, roll, 'YXZ');
      _qInv.setFromEuler(_euler);
      let dy = 0, dp = 0, dr = 0, pp = 0, rr = 0;
      for (const w of this._wheels) {
        const r = w.r0, p = -r.z, b = r.x;
        _v1.copy(r).applyQuaternion(_qInv);
        const e = groundAt(world, start.x + _v1.x, start.z + _v1.z) - y - _v1.y;
        // A discontinuity can leave a wheel out of reach. Fall back to
        // the original high point instead of stretching a strut to it.
        if (k === 4 && Math.abs(e) >= this._s0) return;
        dy += w.share * e;
        dp += w.share * e * p; pp += w.share * p * p;
        dr += w.share * e * b; rr += w.share * b * b;
      }
      if (!(pp > 0 && rr > 0)) return;
      y += dy; pitch += dp / pp; roll += dr / rr;
      // Reject extreme tilts on steep or corrupt terrain (> ~9 degrees).
      if (!(pitch * pitch + roll * roll < .16 * .16)) return;
    }
    this._quat.setFromEuler(_euler.set(pitch, -heading, roll, 'YXZ'));
    this._pos.y = y;
  }

  _resetGround(start, world, heading, opts) {
    const spec = this.spec, sys = this.sys;
    sys.gearHandleDown = true; sys.gear = 1;
    const to = opts.flapIndex ?? spec.takeoffFlapIndex ?? 0;
    sys.flapIndex = to; sys.flapPos = to;
    sys.parkingBrake = opts.parkingBrake ?? true;
    // attitude: both nose and main contacts on the ground
    const nose = this._wheels.find((w) => w.kind !== 'main'), main = this._wheels.find((w) => w.kind === 'main');
    const pitch = nose && main && Math.abs(nose.r0.z - main.r0.z) > 0.1 ? Math.atan((nose.r0.y - main.r0.y) / (nose.r0.z - main.r0.z)) : 0;
    _euler.set(pitch, -heading, 0, 'YXZ');
    this._quat.setFromEuler(_euler);
    let g = groundAt(world, start.x, start.z), low = Infinity;
    for (const w of this._wheels) {
      _v1.copy(w.r0).applyQuaternion(this._quat);
      g = Math.max(g, groundAt(world, start.x + _v1.x, start.z + _v1.z));
      low = Math.min(low, _v1.y);
    }
    this._pos.set(start.x, g - low, start.z);
    if (opts.atStand && sys.parkingBrake) this._fitStand(start, world, heading);
    this.velocity.set(0, 0, 0);
    this._contact = true; this._wheelWas = true; this.wow = true;
    this.act.trim = spec.fcs.takeoffTrim ?? 0;
    this._leverTarget = 0; this._effLever = 0;
    this.fcs.reset({ airborne: false });
    for (const w of this._wheels) { w.contact = true; w.load = w.share * this.mass * G0; w.comp = 0.35; }
  }

  _resetAir(start, world, heading, opts) {
    const spec = this.spec, sys = this.sys;
    // approach configuration when the start lies on a runway's final approach (e.g. AIR-SFO-FINAL) or the speed is
    // too low for the clean wing
    const rw = world && world.runways ? findApproach(world.runways, start.x, start.z, heading, 25000) : null;
    let onFinal = false;
    if (rw) {
      const g = approachGeometry(rw, start.x, start.z);
      const dAlt = start.altitude - g.gsAlt;
      onFinal = Math.abs(g.lateral) < 300 && Math.abs(dAlt) < 150 && Math.abs(wrap360((heading - rw.course) / DEG + 180) - 180) < 20;
    }
    this.mass = this._zfw + this.fuel;
    const vsClean = this._vs1g(0, 0.3);
    let speed = start.speed ?? spec.spawnSpeed;
    const tooSlow = speed < vsClean * (this.fighter ? 1.25 : 1.3);
    const approach = opts.approach ?? (onFinal || tooSlow);
    let flapIndex = 0, gearDown = false;
    if (approach) {
      flapIndex = spec.landingFlapIndex ?? spec.flapDetents.length - 1;
      gearDown = true;
      const vapp = this._vs1g(flapIndex, 0.2) * (spec.vlsFactor ?? (this.fighter ? 1.2 : 1.23)) + 5 * KT;
      if (onFinal || !(start.speed > vapp)) speed = tasFromCas(vapp, start.altitude, this._wx ? this._wx.oatDevC : 0);
    }
    if (opts.flapIndex != null) flapIndex = opts.flapIndex;
    if (opts.gearDown != null) gearDown = opts.gearDown;
    sys.flapIndex = flapIndex; sys.flapPos = flapIndex;
    sys.gearHandleDown = gearDown; sys.gear = gearDown ? 1 : 0;
    sys.parkingBrake = false;
    if (gearDown && spec.category === 'airliner') { sys.gsArmed = true; sys.autobrake = spec.autobrake?.landing ?? 'MED'; }
    const vs = opts.verticalSpeed ?? (onFinal ? -speed * rw.gsTan : 0);
    const gamma = Math.asin(clamp(vs / speed, -0.5, 0.5));
    // trim: alpha for 1 g on the path, thrust for the drag, elevator for the moment
    this._pos.set(start.x, start.altitude, start.z);
    this._aglCG = start.altitude - groundAt(world, start.x, start.z) - this.gearHeight;
    const bank = (opts.bank ?? 0) * DEG;
    this.velocity.set(Math.sin(heading) * Math.cos(gamma), Math.sin(gamma), -Math.cos(heading) * Math.cos(gamma)).multiplyScalar(speed);
    if (this._wx && this._wx.air) airStart(this._wx, this._pos, this._aglCG);
    if (this._wx) this.velocity.add(windAt(this._wx, this._aglCG, _wv));   // speed is through the air
    let alpha = 3 * DEG, T = 0;
    _euler.set(alpha + gamma, -heading, -bank, 'YXZ');
    this._quat.setFromEuler(_euler);
    this._contact = false; this._wheelWas = false; this.wow = false; this._onWheels = 0;
    for (let it = 0; it < 8; it++) {
      this._airData(world);
      const n = Math.cos(gamma) / Math.cos(bank);
      this.pp.st.thrust = T;
      alpha = this.alphaForN(n);
      _euler.set(alpha + gamma, -heading, -bank, 'YXZ');
      this._quat.setFromEuler(_euler);
      this._airData(world);
      const D = this.ad.qbar * spec.wingArea * this.cd.CD;
      T = (D + this.mass * G0 * Math.sin(gamma)) / Math.max(Math.cos(alpha), 0.5);
    }
    // engines
    this.pp.limits(this.ad.h, this.ad.M, this.ad.sigmaIsa);
    const count = spec.engines || 1;
    const Te = T / count;
    let power = this.pp.powerFor(Te), ab = 0;
    if (power >= 1 && this.pp.hasAB) {
      const st = this.pp.st;
      ab = clamp((Te - st.tmil) / Math.max(st.twet - st.tmil, 1), 0, 1);
    }
    this.pp.setSpool(this.pp.spoolFor(power), ab);
    this.pp.st.thrust = this.pp.thrustAt(this.pp.st.x, ab, 0) * count;
    this._leverTarget = opts.throttle ?? this._leverFromPower(power, ab);
    this._effLever = this._leverTarget;
    // elevator trim for zero pitching moment
    this._airData(world);
    this._airMoments(this.pp.st.thrust);
    const u = clamp(-this.mom.Mbase / Math.max(this.mom.Mde, 1), -2, 2);
    if (spec.fcs.trimRange) { this.act.trim = clamp(u, spec.fcs.trimRange[0], spec.fcs.trimRange[1]); this.act.elevator = clamp(u - this.act.trim, -1, 1); }
    else { this.act.trim = 0; this.act.elevator = clamp(u, -1, 1); }
    this._omega.set(0, 0, 0);
    this.fcs.reset({ airborne: true, gamma, phi: bank });
    this._airTime = 10; this._noContactTime = 10; this._fastRoll = false; this._takeoffArmed = false;
    for (const w of this._wheels) { w.contact = false; w.load = 0; w.comp = 0; }
  }

  // ------------------------------------------------------------------------------------------ helpers
  _vs1g(flapIndex, M = 0.2) {
    const cfg = flapConfig(this.spec.flapDetents, flapIndex, {});
    const lp = this.aero.liftParams(M, cfg, {});
    return Math.sqrt((2 * this.mass * G0) / (RHO0 * this.spec.wingArea * lp.CLmax));
  }

  _leverFromPower(power, ab) {
    const det = this.spec.abDetent;
    if (this.pp.hasAB && det) return ab > 0 ? det + ab * (1 - det) : power * det;
    return power;
  }
  /** Current dry power fraction commanded (for autothrust initialization). */
  _leverPower() { return clamp(Math.pow(this.pp.st.x, this.spec.engine.thrustExp ?? 1.5), 0, 1); }
  /** Lever position equivalent to the thrust the engines are commanded to (A/THR, alpha floor). */
  _effectiveLever() { return this._effLever ?? this.throttle; }

  /** Total lift coefficient incl. ground effect and spoilers at alpha for the current air data. */
  _CLtotal(alpha) {
    const cl = this.aero.CL(alpha, this.lp);
    const sp = this.sys.spoilers;
    return cl * this._geLift - (cl > 0 ? (this.spec.aero.spoilerCL ?? 0.6) * sp * sp : 0);
  }
  nForAlpha(alpha) {
    const ad = this.ad;
    const T = this.pp.st.thrust;
    return (ad.qbar * this.spec.wingArea * this._CLtotal(alpha) + T * Math.sin(alpha)) / (this.mass * G0);
  }
  alphaForN(n) {
    let lo = this.lp.alphaStallNeg, hi = this.lp.alphaStall;
    if (this.ad.qbar < 1) return n >= 0 ? hi : lo;
    if (this.nForAlpha(hi) <= n) return hi;
    if (this.nForAlpha(lo) >= n) return lo;
    for (let i = 0; i < 18; i++) {
      const mid = 0.5 * (lo + hi);
      if (this.nForAlpha(mid) < n) lo = mid; else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  // ------------------------------------------------------------------------------------------ commands
  // Command-only apron changes (same checks in fixedwing.rs). An intentional fuel cut
  // uses the powerplant's normal run-down without injecting or clearing a failure.
  _groundService({ op, value, curvature = 0 } = {}) {
    if (this.fighter || !Number.isFinite(value)) return false;
    const engines = this.pp.engines;
    if (op === 'engines' && value === 1) {
      for (const e of engines) if (!e.failed && !e.fire) { e.out = false; e.startN1 = -1; }
      this.pp.refresh();
      return true;
    }
    if (!this.onGround || this.ditched || this.groundSpeed > 0.35 || this.throttle > 0.08) return false;
    if (op === 'brake') {
      if (value !== 0 && value !== 1) return false;
      this._lastBrakeIn = 0;
      this.parkingBrake = this.sys.parkingBrake = !!value;
      return true;
    }
    if (engines.some((e) => e.fire || e.failed)) return false;
    if (op === 'engines' && value === 0 && this.sys.parkingBrake) {
      for (const e of engines) { e.out = true; e.startN1 = -1; }
      this.pp.refresh();
      return true;
    }
    if (op === 'starter' && this.sys.parkingBrake && value >= 0 && value <= .35 && engines.every(e => e.out)) {
      for (const e of engines) e.startN1 = value;
      return true;
    }
    if (engines.some((e) => !e.out || e.n1 > 0.05)) return false;
    if (op === 'tow') {
      // Signed heading change per metre of reverse travel at the main axle.
      // Integrate the arc exactly, then put the CG back ahead of the axle.
      if (this.sys.parkingBrake || value <= 0 || value > 0.75 ||
          !Number.isFinite(curvature) || Math.abs(curvature) > .06) return false;
      const h = this.heading * DEG, yaw = curvature * value;
      const chord = yaw ? 2 * Math.sin(yaw / 2) / curvature : value;
      const dx = -Math.sin(h + yaw / 2) * chord + this._zMain * (Math.sin(h + yaw) - Math.sin(h));
      const dz = Math.cos(h + yaw / 2) * chord - this._zMain * (Math.cos(h + yaw) - Math.cos(h));
      for (const p of [this._pos, this._prevPos, this.position]) { p.x += dx; p.z += dz; }
      if (yaw) {
        _dq.setFromAxisAngle(_up.set(0, 1, 0), -yaw);
        for (const q of [this._quat, this._prevQuat, this.quaternion]) q.premultiply(_dq).normalize();
        this.heading = wrap360(this.heading + yaw / DEG);
      }
      return true;
    }
    if (!this.sys.parkingBrake) return false;
    const limits = this.spec.mass;
    if (op === 'fuel' && !this._fuelUnlimited && value >= this.fuel && value <= limits.fuelCapacity && this._zfw + value <= limits.mtow) this.fuel = value;
    else if (op === 'zfw' && value >= limits.empty && value <= limits.mzfw && value + this.fuel <= limits.mtow) this._zfw = value;
    else return false;
    this.mass = this._zfw + this.fuel;
    this._updateInertia();
    this._setupStruts();
    this._updateVSpeeds();
    return true;
  }

  command(action, fraction = 1) {
    const spec = this.spec, sys = this.sys;
    if (action === 'stores' || action === 'rearm') {
      const rearm = action === 'rearm', before = spec.mass.empty;
      if (rearm && (!this.onGround || this.ditched || this.crashed || this.groundSpeed > 1)) return false;
      if (!changeLoad(spec, fraction, null, rearm)) return false;
      this._zfw += spec.mass.empty - before;
      this.fuel = Math.min(this.fuel, spec.mass.fuelCapacity);
      this.mass = this._zfw + this.fuel;
      this._updateInertia();
      this._setupStruts();
      this._updateVSpeeds();
      return true;
    }
    if (this.crashed && action !== 'lights') return;
    switch (action) {
      case 'emergency': case 'fireHandle': case 'engineRestart': case 'apuStart': case 'gearAlternate':
        // one press per frame (the key may reach the model through two routes)
        if (this._emergAt === this._time && action === 'emergency') return false;
        if (action === 'emergency') this._emergAt = this._time;
        return this._fl.command(action);
      case 'gear': {
        if (sys.gearHandleDown && (this.wow || this.onGround)) { this._emit('warning', { type: 'gearLocked', on: true }); return; }
        if (sys.gearHandleDown && this.fx.gearNoRetract) { this._emit('warning', { type: 'gearAltDown', on: true }); return; }
        sys.gearHandleDown = !sys.gearHandleDown;
        this._emit('gear', { down: sys.gearHandleDown });
        break;
      }
      case 'flapsDown': case 'flapsUp': {
        this.ap.st.departureFlaps = 0;  // manual selection cancels departure cleanup
        const n = spec.flapDetents.length;
        if (this.fighter) {
          // fighters: automatic LEF/TEF schedule; the key toggles the alternate (landing) flaps
          sys.altFlaps = action === 'flapsDown';
        } else {
          const i = clamp(sys.flapIndex + (action === 'flapsDown' ? 1 : -1), 0, n - 1);
          if (i === sys.flapIndex) return;
          sys.flapIndex = i;
        }
        const idx = this.fighter ? (sys.altFlaps ? 1 : 0) : sys.flapIndex;
        this._emit('flaps', { index: idx, label: spec.flapDetents[Math.min(idx, n - 1)].label });
        break;
      }
      case 'speedbrake': case 'speedbrakeHold': case 'speedbrakeRelease': {
        const st = this.ap.st;
        // The first manual input retracts an automatic deployment and owns
        // the lever until NAV is explicitly re-engaged.
        sys.speedbrakeCmd = action === 'speedbrake' ? !sys.speedbrakeCmd && !st.drag : action === 'speedbrakeHold';
        st.manualDrag = true; st.drag = 0;
        break;
      }
      case 'reverser': {
        if (!this.pp.hasRev) return;
        if (!this.fx.reverser && !sys.reverserCmd) { this._emit('warning', { type: 'reverserInhibit', on: true }); return; }
        if (!sys.reverserCmd) {
          if (!this.wow || this._lever > 0.06) { this._emit('warning', { type: 'reverserInhibit', on: true }); return; }
          sys.reverserCmd = true;
        } else { sys.reverserCmd = false; this._leverToIdle(); }
        this._emit('reverser', { on: sys.reverserCmd });
        break;
      }
      case 'canopy': {
        if (!this.fighter) return;
        if (!this.onGround || this.groundSpeed > 5) return;
        sys.canopyCmd = !sys.canopyCmd;
        break;
      }
      case 'lights': sys.lightsOn = !sys.lightsOn; break;
      case 'autopilot':
        if (!this.fx.apAvail && !this.autopilot.on) { this._emit('warning', { type: 'apUnavailable', on: true }); this._emit('autopilot', { on: false, mode: null, refused: true }); return; }
        this.ap.toggle(); break;
      case 'nav': this.engageNav(); break;
      case 'ground': return this._groundService(fraction || {});
      case 'unlimitedFuel': this._fuelUnlimited = true; return true;   // (until the next reset)
      case 'refill':
        // Each confirmed game tick supplies a fraction of the space still
        // available. Recompute against live fuel so consumption is included.
        if (!this.fighter || this.onGround || this._fuelUnlimited ||
            !Number.isFinite(fraction) || fraction <= 0 || fraction > 1) return false;
        this.fuel = fraction === 1 ? spec.mass.fuelCapacity :
          this.fuel + (spec.mass.fuelCapacity - this.fuel) * fraction;
        this.mass = this._zfw + this.fuel;
        return true;
      default: break;
    }
    // readouts that change immediately with the lever / switch
    this.gearHandleDown = sys.gearHandleDown;
    const det = spec.flapDetents;
    this.flapsIndex = this.fighter ? (sys.altFlaps || sys.gearHandleDown ? 1 : 0) : sys.flapIndex;
    this.flapsLabel = det[Math.min(this.flapsIndex, det.length - 1)].label;
  }

  // ------------------------------------------------------------------------------------------ route (LNAV)
  /** Attach a src/nav/route.js Route (or null). The autopilot flies it in NAV; `nav` carries the guidance. */
  setRoute(route) {
    this.route = route || null;
    this._lnav.reset();
    this.nav = null;
    if (!route) { this.autopilot.approachRunway = null; if (this.autopilot.lnav) this.autopilot.lnav = false; }
    else this._updateNav(0);
  }

  /** Fly the route: engage the autopilot in NAV (or switch HDG → NAV). false when there is nothing to fly / on the ground. */
  engageNav() { return this.crashed ? false : this.ap.engageNav(); }

  /** Long-haul NAV checkpoint. A null request leaves speed with the route. */
  navTargets() { return navTargetsForSave(this, this.ap.st); }
  restoreNavTargets(altitude, speed, request, lever) { return this.ap.restoreNavTargets(altitude, speed, request, lever); }

  _updateNav(dt) {
    if (!this.route) return;
    const S = this._navIn;
    S.x = this._pos.x; S.z = this._pos.z; S.vx = this.velocity.x; S.vz = this.velocity.z; S.alt = this._pos.y;
    S.hdg = this.ad.psi; S.onGround = this.wow;
    this.nav = this._lnav.update(this.route, S, dt);
    this.autopilot.approachRunway = this.route.approach ? this.route.approach.name : null;
  }

  // ------------------------------------------------------------------------------------------ step
  step(dt, input, world) {
    if (this.crashed) return;
    if (this.ditched) { this._floatStep(dt, world); return; }
    const as = this.assist;
    const inp = as && as.on ? as.input(clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_FRAME_DT), input || {}, world) : (input || {});
    this._acc += clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_FRAME_DT);
    this._loadAcc = 0; this._loadN = 0;
    this._frameInput(inp);
    this._updateNav(dt);
    const h = this.H;
    while (this._acc >= h) {
      this._prevPos.copy(this._pos); this._prevQuat.copy(this._quat);
      this._substep(h, inp, world);
      this._acc -= h;
      this._time += h;
      if (this.crashed || this.ditched) { this._acc = 0; break; }
    }
    if (this._loadN > 0) {
      const g = this._loadAcc / this._loadN;
      this._gSmooth += (g - this._gSmooth) * clamp(dt / 0.1, 0, 1);
    }
    this._frameSystems(dt, inp, world);
    if (!this.crashed) { this._fl.frame(dt); this.failures.frame(dt); }
    if (this.route) this.ap.frame(dt);
    this._updateReadouts(world, this.crashed ? 1 : this._acc / h);
  }

  /** Lever pickup: after a reset the model keeps its own (trimmed) lever until the input lever moves. */
  _frameInput(inp) {
    const x = clamp(Number.isFinite(inp.throttle) ? inp.throttle : 0, 0, 1);
    if (this._leverLatched) {
      if (this._leverRef == null) this._leverRef = x;
      if (Math.abs(x - this._leverRef) > 1e-4 || Math.abs(x - this._leverTarget) < 0.02) this._leverLatched = false;
    }
    this._lever = this._leverLatched ? this._leverTarget : x;
  }

  /** Reversers stowed: the lever goes back to idle (the input module follows), wherever it stood for reverse thrust. */
  _leverToIdle() {
    this.pendingThrottle = 0;
    this._leverTarget = 0; this._leverLatched = true; this._leverRef = null; this._lever = 0;
  }

  _substep(h, inp, world) {
    const spec = this.spec, sys = this.sys, ad = this.ad;
    this._systems(h, inp);
    if (this._wx) weatherAdvance(this._wx, h, this._aglCG, ad.V, ad.psi);
    const air = this._wx ? this._wx.air : null;   // the air of the clouds
    if (air) airAdvance(this._wx, h, this._pos, this.velocity, this._aglCG, ad.V);
    this._airData(world);
    // IAS trend (m/s², 1 s filter): FAC low-energy warning and alpha-floor phase advance
    if (this._iasPrev != null) this._iasRate += ((ad.ias - this._iasPrev) / h - this._iasRate) * (h / 1.0);
    this._iasPrev = ad.ias;
    // autopilot → demands; engines; control laws
    this.ap.update(h, inp, world);
    const thrust = this._engines(h, inp);
    this._airMoments(thrust);
    this.fcs.update(h, inp, this.apOut);
    const act = this.act;

    // ---- aerodynamic forces (body) ----
    const S = spec.wingArea, b = spec.span, c = spec.chord;
    const qS = ad.qbar * S;
    _Fb.set(0, 0, 0); _Tb.set(0, 0, 0);
    const V = ad.V;
    if (V > 0.5) {
      const CL = this._CLtotal(ad.alpha);
      const CD = this.cd.CD;
      const co = this.co;
      const CY = co.CY + co.CYdr * act.rudder;
      const dx = _vb.x / V, dy = _vb.y / V, dz = _vb.z / V;
      const ln = Math.hypot(dy, dz) || 1;
      const L = qS * CL, D = air ? qS * (CD + RIME_CD * air.rime) : qS * CD, Y = qS * CY;
      _Fb.x += -dx * D + Y;
      _Fb.y += -dy * D + L * (-dz / ln);
      _Fb.z += -dz * D + L * (dy / ln);
      const Cm = co.Cm + co.Cmde * (act.elevator + act.trim);
      const Cl = co.Cl + co.Clda * act.aileron + co.Cldr * act.rudder;
      const Cn = co.Cn + co.Cndr * act.rudder + co.Cnda * act.aileron;
      _Tb.x += qS * c * Cm;
      _Tb.z += -qS * b * Cl;
      _Tb.y += -qS * b * Cn;
      if (air) {
        // air that rises more under one wing, or under the nose, turns the aircraft as a roll or pitch rate of its own would (the p and q gusts of MIL-F-8785C:
        // p, q gusts); the control laws see only what the gyros measure of it
        const Vs = 2 * Math.max(V, 20);
        _Tb.z += -qS * b * (spec.aero.Clp ?? -0.4) * ((air.gx * _right.x + air.gz * _right.z) * b) / Vs;
        _Tb.x += -qS * c * (spec.aero.Cmq ?? -10) * ((air.gx * _fwd.x + air.gz * _fwd.z) * c) / Vs;
      }
    }
    // ---- thrust (+ pitch thrust vectoring) ----
    const E = spec.engine;
    const dT = spec.fcs.tvc ? act.tvc * spec.fcs.tvc.max * DEG : 0;
    const Tc = thrust * Math.cos(dT), Ts = thrust * Math.sin(dT);
    _Fb.z -= Tc; _Fb.y -= Ts;
    _Tb.x += -(E.thrustLineY ?? 0) * Tc + (spec.fcs.tvc ? spec.fcs.tvc.arm : 0) * Ts;
    if (this.pp.degraded) _Tb.y += this.pp.st.yaw;      // engine out: the live engine yaws the nose toward the dead one

    // ---- to world ----
    const pos = this._pos, quat = this._quat, vel = this.velocity, omega = this._omega;
    _Fw.copy(_Fb).applyQuaternion(quat);
    _Tw.set(0, 0, 0);
    // non-gravitational load factor (aero + thrust), for the FBW hold capture
    _up.set(0, 1, 0).applyQuaternion(quat);

    // ---- ground contact ----
    if (this._ground(h, inp, world)) return;
    const m = this.mass;
    this._loadAcc += _Fw.dot(_up) / (m * G0); this._loadN++;
    ad.nz = _Fw.dot(_up) / (m * G0);

    // ---- integrate ----
    vel.addScaledVector(_Fw, h / m);
    vel.y -= G0 * h;
    if (this._stuck) {
      vel.x = 0; vel.z = 0;
      _omegaW.copy(omega).applyQuaternion(quat); _omegaW.y = 0;
      _qInv.copy(quat).invert();
      omega.copy(_omegaW.applyQuaternion(_qInv));
    }
    pos.addScaledVector(vel, h);
    _qInv.copy(quat).invert();
    _Tw.applyQuaternion(_qInv);
    _Tb.add(_Tw);
    const I = this.I;
    const Ix = I.pitch, Iy = I.yaw, Iz = I.roll;
    const wx = omega.x, wy = omega.y, wz = omega.z;
    const gx = wy * wz * (Iz - Iy), gy = wz * wx * (Ix - Iz), gz = wx * wy * (Iy - Ix);
    const dampK = 0.02;
    omega.x += ((_Tb.x - gx) / Ix - dampK * wx) * h;
    omega.y += ((_Tb.y - gy) / Iy - dampK * wy) * h;
    omega.z += ((_Tb.z - gz) / Iz - dampK * wz) * h;
    if (omega.lengthSq() > 144) omega.setLength(12);
    if (this._stuck && this._wx) {   // held by the tires: the wind's weathervane moment does not turn it (= the zeroing above)
      _omegaW.copy(omega).applyQuaternion(quat); _omegaW.y = 0;
      omega.copy(_omegaW.applyQuaternion(_qInv));
    }
    const ang = omega.length() * h;
    if (ang > 1e-12) { _dq.setFromAxisAngle(_v1.copy(omega).normalize(), ang); quat.multiply(_dq).normalize(); }

    // ---- fuel ----
    if (this.fuel > 0 && !this._fuelUnlimited) {   // unlimited: the fuel (and mass) stay as they are; fuel flow is still shown
      this.fuel = Math.max(0, this.fuel - this.pp.st.fuelFlow * h);
      this.mass = this._zfw + this.fuel;
    }
    // ---- obstacles (bridges, buildings, towers) ----
    this._hitTimer -= h;
    if (this._hitTimer <= 0 && world && world.hitTest) {
      this._hitTimer = 1 / 60;
      if (this._obstacleHit(world)) return;
    }
    if (!Number.isFinite(pos.x + pos.y + pos.z + vel.x + vel.y + vel.z + quat.w)) this._crash('Sayısal hata', 'num');
  }

  // ------------------------------------------------------------------------------------------ air data
  _airData(world) {
    const spec = this.spec, ad = this.ad, sys = this.sys;
    const quat = this._quat, vel = this.velocity, omega = this._omega;
    _qInv.copy(quat).invert();
    // air-relative velocity: the inertial velocity less the wind (weather.js), in body axes
    _vb.copy(vel);
    if (this._wx) _vb.sub(windAt(this._wx, this._aglCG, _wv));
    _vb.applyQuaternion(_qInv);
    const V = _vb.length();
    const h = this._pos.y;
    const dT = this._wx ? this._wx.oatDevC : 0;
    isa(h, _air, dT);
    ad.h = h; ad.rho = _air.rho; ad.a = _air.a; ad.sigma = _air.sigma; ad.theta0 = _air.theta; ad.delta = _air.delta;
    ad.sigmaIsa = _air.sigmaIsa;
    ad.V = V; ad.M = V / _air.a; ad.qbar = 0.5 * _air.rho * V * V;
    ad.ias = casFromTas(V, h, dT);
    if (V > 0.5) { ad.alpha = Math.atan2(-_vb.y, -_vb.z); ad.beta = Math.asin(clamp(_vb.x / V, -1, 1)); }
    else { ad.alpha = 0; ad.beta = 0; }
    ad.p = -omega.z; ad.q = omega.x; ad.r = -omega.y;
    _fwd.set(0, 0, -1).applyQuaternion(quat);
    _right.set(1, 0, 0).applyQuaternion(quat);
    _up.set(0, 1, 0).applyQuaternion(quat);
    ad.theta = Math.asin(clamp(_fwd.y, -1, 1));
    ad.phi = Math.atan2(-_right.y, _up.y);
    ad.psi = Math.atan2(_fwd.x, -_fwd.z);
    ad.vs = vel.y;
    ad.gamma = V > 1 ? Math.asin(clamp(vel.y / V, -1, 1)) : 0;
    // configuration and aero coefficients
    flapConfig(spec.flapDetents, sys.flapPos, this.cfg);
    this.aero.liftParams(ad.M, this.cfg, this.lp);
    const wingH = Math.max(this._aglCG + this.gearHeight * 0.6, 0.3);
    const phiGE = this.aero.groundEffect(wingH);
    this._phiGE = phiGE;
    this._geLift = 1 + (spec.aero.groundEffectLift ?? 0.1) * (1 - phiGE);
    const Vs = Math.max(V, 1);
    const st = this._aeroSt || (this._aeroSt = {});
    st.alpha = ad.alpha; st.beta = ad.beta; st.M = ad.M; st.cfg = this.cfg; st.lp = this.lp; st.qbar = ad.qbar;
    st.phat = (ad.p * spec.span) / (2 * Vs); st.qhat = (ad.q * spec.chord) / (2 * Vs); st.rhat = (ad.r * spec.span) / (2 * Vs);
    st.CL = this._CLtotal(ad.alpha); st.phiGE = phiGE;
    st.gear = sys.gear; st.spoilers = sys.spoilers; st.speedbrake = sys.speedbrake;
    this.aero.drag(st, this.cd);
    this.aero.moments(st, this.co);
  }

  /** Dimensional base moments and control powers for the NDI laws. */
  _airMoments(thrust) {
    const spec = this.spec, ad = this.ad, co = this.co, mom = this.mom, act = this.act;
    const qS = ad.qbar * spec.wingArea;
    const E = spec.engine;
    mom.Mbase = qS * spec.chord * co.Cm - (E.thrustLineY ?? 0) * thrust;
    mom.Mde = qS * spec.chord * co.Cmde;
    mom.MalphaDim = qS * spec.chord * (typeof spec.aero.Cmalpha === 'number' ? spec.aero.Cmalpha : -0.5);
    mom.Lbase = qS * spec.span * (co.Cl + co.Cldr * act.rudder);
    mom.Lda = qS * spec.span * co.Clda;
    mom.Nbase = qS * spec.span * (co.Cn + co.Cnda * act.aileron);
    if (this.pp.degraded && this.fx.thrustYawComp) mom.Nbase -= this.pp.st.yaw;   // FBW fighters know the thrust asymmetry
    mom.Ndr = qS * spec.span * co.Cndr;
  }

  // ------------------------------------------------------------------------------------------ engines
  _engines(h, inp) {
    const spec = this.spec, sys = this.sys, ad = this.ad, fcs = this.fcs.st;
    const lever = this._lever;
    const det = this.pp.hasAB ? spec.abDetent ?? 0.9 : 1;
    let power = Math.min(lever / det, 1);
    let ab = this.pp.hasAB && lever > det + 0.004 ? (lever - det) / (1 - det) : 0;
    // autothrust
    if (this.apOut.active && this.apOut.power != null) { power = Math.min(this.apOut.power, 1); ab = clamp(this.apOut.power - 1, 0, 1); }   // (1..2: afterburner)
    // alpha floor (airbus): TOGA thrust whatever the lever position (A.FLOOR, then TOGA LK)
    if (this.law === 'airbus') {
      if (this.fx.law === 'normal') this._alphaFloor(lever, inp);
      else this._floor = '';           // alternate / direct law: no alpha floor
    }
    if (this._floor) { power = 1; ab = 0; }
    fcs.alphaFloor = !!this._floor;
    this._effLever = this._leverFromPower(power, ab);
    const reverse = sys.reverserCmd;
    return this.pp.update(h, { power: reverse ? lever : power, ab, reverse, fuel: this.fuel }, { h: ad.h, M: ad.M, sigma: ad.sigmaIsa, theta: ad.theta0, delta: ad.delta });
  }

  /**
   * A320 alpha floor (FAC → A/THR, FCOM DSC-22_30): TOGA thrust whatever the thrust lever position when
   *   - the AoA passes the alpha-floor threshold (between alpha prot and alpha max); the signal is phase advanced with
   *     the deceleration (the AoA the present speed decay leads to FLOOR_LEAD s later), or
   *   - the sidestick is more than 14° of its 16° nose up with the AoA or pitch-attitude protection active.
   * Available from lift-off down to 100 ft RA in approach. "A.FLOOR" while the condition lasts, then "TOGA LK": the thrust
   * stays at TOGA until the pilot takes it back (A/THR disconnect; in the game: the thrust lever pulled back, or moved
   * into the CL…TOGA range, or the autopilot / A-THR engaged).
   */
  _alphaFloor(lever, inp) {
    const ad = this.ad, fcs = this.fcs.st, F = this.spec.fcs;
    if (this.wow) { this._floor = ''; return; }
    const aF = fcs.alphaFloorA;
    // flight law fully engaged (not during the ground → flight mode blend after lift-off, where a keyboard rotation
    // overshoots the AoA for a moment)
    const avail = (this._aglCG > 30.5 || this._climbout) && fcs.blend > 0.99 && aF > 0 && aF < 1;
    const decel = Math.max(0, -this._iasRate);
    const CL = Math.max(this.aero.CL(ad.alpha, this.lp), 0);
    // constant load factor: CL ∝ 1/V², so dα/dt = 2 CL (−dV/dt) / (V CLα)
    const lead = Math.min(FLOOR_LEAD * (2 * CL * decel) / (Math.max(ad.ias, 20) * Math.max(this.lp.CLa, 1)), 3 * DEG);
    const s = inp && Number.isFinite(inp.pitch) ? inp.pitch : 0;
    const prot = fcs.alphaProt || ad.theta > ((F.pitchMaxLow ?? F.pitchMax ?? 25) - 3) * DEG;
    if (avail && (ad.alpha + lead > aF || (s > 14 / 16 && prot))) {
      if (this._floor !== 'A.FLOOR') { this._floor = 'A.FLOOR'; this._floorLever0 = lever; this._floorLeverMax = lever; }
      this._floorLeverMax = Math.max(this._floorLeverMax, lever);
      return;
    }
    if (!this._floor) return;
    this._floorLeverMax = Math.max(this._floorLeverMax, lever);
    if (this._floor === 'A.FLOOR' && (!avail || ad.alpha + lead < aF - 0.5 * DEG)) this._floor = 'TOGA LK';
    if (this._floor === 'TOGA LK') {
      const moved = Math.abs(lever - this._floorLever0) > 0.02;
      if ((moved && lever >= 0.85) || lever < this._floorLeverMax - 0.02 || (this.apOut.active && this.apOut.power != null)) this._floor = '';
    }
  }

  // ------------------------------------------------------------------------------------------ systems
  _systems(h, inp) {
    const spec = this.spec, sys = this.sys;
    // gear (refuses to retract with weight on wheels: the handle is locked in command())
    const G = spec.gear;
    const fx = this.fx;
    if (fx.gearPath) this._fl.gear(h);   // failed legs / no hydraulic pressure / alternate extension
    else sys.gear = moveToward(sys.gear, sys.gearHandleDown ? 1 : 0, h / (sys.gearHandleDown ? (G.extendTime ?? 8) : (G.retractTime ?? 8)));
    // flaps: fighters schedule automatically; airliners move between detents at the detent's travel time
    let target;
    if (this.fighter) target = (sys.gearHandleDown || sys.altFlaps) && this.ad.ias < (spec.limits.vfeAuto ?? 190) ? 1 : 0;
    else {
      // flap load relief / automatic retraction: above a detent's VFE (+3 kt) the flaps are commanded to the highest
      // detent still within its limit (A320 1+F → 1 at ~210 kt, 737 blow-back). The selected position follows
      // (label + 'flaps' event), so the pilot re-selects the flaps once slow enough.
      const det = spec.flapDetents, ias = this.ad.ias;
      target = sys.flapIndex;
      // A320 CONF 1+F retracts to 1 at 210 kt, below its VFE (FCOM): no VFE overspeed warning on a normal acceleration
      const relief = (i) => det[i].vfe + (this.law === 'airbus' && i === spec.takeoffFlapIndex ? -5 : 3) * KT;
      while (target > 0 && det[target].vfe && ias > relief(target)) target--;
      if (target !== sys.flapIndex) {
        sys.flapIndex = target;
        this.flapsIndex = target; this.flapsLabel = det[target].label;
        this._emit('flaps', { index: target, label: det[target].label, auto: true });
      }
    }
    if (target > fx.flapMax) target = fx.flapMax;   // 737 alternate (electric) flaps: flaps 15 at most
    const from = sys.flapPos;
    if (from !== target) {
      const seg = target > from ? Math.floor(from) + 1 : Math.ceil(from);
      const det = spec.flapDetents[clamp(seg, 0, spec.flapDetents.length - 1)];
      const time = det.time ?? spec.flapTime ?? 5;
      sys.flapPos = moveToward(from, target, (h / time) * fx.flapRate);   // hydraulic loss: slow / frozen
    }
    this.flapIndexTarget = target; this.flapIndexActual = sys.flapPos;
    // speedbrake / spoilers
    const onGround = this.wow;
    // with autothrust engaged the thrust the engines are commanded to counts as the lever position
    const lever = this.apOut.active && this.apOut.power != null ? (this._effLever ?? 0) : (this._lever ?? 0);
    const idle = lever < 0.06 || sys.reverserCmd;
    if (spec.category === 'airliner') {
      if (!onGround && sys.gearHandleDown) sys.gsArmed = true;
      if (onGround && this.groundSpeed > 25 && sys.gsArmed && idle) sys.groundSpoilers = true;
      if (sys.rtoArmed && onGround && idle && this.groundSpeed > 36) sys.groundSpoilers = true;
      if (sys.groundSpoilers && ((lever > 0.2 && !sys.reverserCmd) || !onGround && this._airTime > 1)) { sys.groundSpoilers = false; if (lever > 0.2) sys.gsArmed = false; }
      if (sys.groundSpoilers && this.groundSpeed < 0.3 && onGround) { sys.groundSpoilers = false; sys.gsArmed = false; }
      const leverSB = sys.speedbrakeCmd ? 1 : this.apOut.active ? this.ap.st.drag : 0;
      const flight = leverSB * (spec.speedbrakeMax ?? 0.5) * fx.speedbrakeScale;
      const tgt = sys.groundSpoilers ? fx.groundSpoilerScale : onGround ? 0 : flight;
      sys.spoilers = moveToward(sys.spoilers, tgt, h / (sys.groundSpoilers ? 0.8 : 2));
      sys.speedbrake = leverSB;
      // autobrake: landing (armed by gear down in flight) and RTO (armed on the takeoff roll)
      if (!onGround && sys.gearHandleDown && !sys.autobrake) sys.autobrake = spec.autobrake?.landing ?? 'MED';
      if (onGround && lever > 0.7 && !sys.reverserCmd && this.groundSpeed < 30) { sys.rtoArmed = true; sys.autobrake = 'RTO'; }   // (full reverse is no take-off)
      if (!onGround && this._airTime > 5) { sys.rtoArmed = false; if (sys.autobrake === 'RTO') sys.autobrake = ''; }
    } else {
      const sb = sys.speedbrakeCmd ? 1 : this.apOut.active ? this.ap.st.drag : 0;   // the autopilot's, unless the pilot's is out
      sys.speedbrake = moveToward(sys.speedbrake, sb * fx.speedbrakeScale, h / (spec.speedbrakeTime ?? 1.5));
      sys.spoilers = 0;
      if (!onGround && this._airTime > 5) sys.autobrake = '';   // (set by the autopilot at its touchdown)
    }
    // canopy
    if (this.fighter) {
      if (sys.canopyCmd && (this.groundSpeed > 15 || !onGround)) sys.canopyCmd = false;
      sys.canopy = moveToward(sys.canopy, sys.canopyCmd ? 1 : 0, h / 4);
    }
    // brakes: pedal brake (analog), parking brake, autobrake
    const pedal = clamp(Number(inp.brake) || 0, 0, 1);
    if (sys.parkingBrake && (lever > 0.08 || (this._lastBrakeIn > 0.3 && pedal < 0.05))) sys.parkingBrake = false;
    this._lastBrakeIn = pedal;
    let brake = pedal;
    if (sys.parkingBrake) brake = 1;
    sys.autobrakeActive = false;
    if (onGround && sys.autobrake && !sys.parkingBrake && fx.autobrake) {
      const rto = sys.autobrake === 'RTO';
      if (pedal > 0.6 || (!rto && lever > 0.2 && !sys.reverserCmd)) { sys.autobrake = ''; this._abLatched = false; }
      else {
        // landing: brakes with the ground spoilers; RTO: full braking when the levers come back to idle above 70 kt
        if (!this._abLatched) this._abLatched = rto ? (idle && this.groundSpeed > 36) : sys.groundSpoilers || this.fighter;
        if (rto && lever > 0.2 && !sys.reverserCmd) this._abLatched = false;
        if (this._abLatched) {
          sys.autobrakeActive = true;
          const decel = rto ? 20 : (spec.autobrake?.decel?.[sys.autobrake] ?? 3);
          const a = this._decel ?? 0;
          this._abI = clamp((this._abI ?? 0.3) + (decel - a) * 0.4 * h, 0, 1);
          // below taxi speed the autobrake brings the aircraft to a firm stop and holds it
          brake = Math.max(brake, rto || this.groundSpeed < 8 ? 1 : clamp(this._abI + (decel - a) * 0.05, 0, 1));
        }
      }
    }
    if (!sys.autobrakeActive) this._abI = 0.25;
    if (!onGround || !sys.autobrake) this._abLatched = false;
    sys.brake = brake;
  }

  /** Slower systems, warnings and look-ahead (once per frame). */
  _frameSystems(dt, inp, world) {
    const spec = this.spec, sys = this.sys, ad = this.ad;
    this._updateVSpeeds();
    // runway check (for friction and events)
    this._runwayTimer -= dt;
    if (this._runwayTimer <= 0) { this._runwayTimer = 0.1; this._onRunway = world && world.isOnRunway ? !!world.isOnRunway(this._pos.x, this._pos.z) : true; }
    // afterburner event
    const abOn = this.pp.st.ab > 0.02;
    if (abOn !== !!this._abWas) { this._abWas = abOn; this._emit('afterburner', { on: abOn }); }
    // stall event
    if (this.stalled !== !!this._stallWas) { this._stallWas = this.stalled; this._emit('stall', { on: this.stalled }); }
    // warnings
    this._warnTimer -= dt;
    if (this._warnTimer <= 0) { this._warnTimer = 0.2; this._updateWarnings(world); }
    // take-off phase: lift-off → the EGPWS Mode 4 upper limit (500–1000 ft RA); alpha floor climb-out: lift-off → 100 ft
    if (this._climbout && this._aglCG > 30.5) this._climbout = false;
    if (this._takeoffMode && this.agl / FT > clamp(-1083 + 8.333 * (ad.ias / KT), 500, 1000)) this._takeoffMode = false;
    // low-speed states the pilot flew into (crash cause, see _crash)
    const w = this.warnings;
    if (!this.wow && this.agl > 3) {
      // (the stallWarner jets' warning comes ahead of the stall, at any speed: not a low-speed state by itself)
      if ((w.stall && !this.spec.fcs.stallWarner) || w.lowEnergy || w.lowSpeed || w.alphaFloor || this.stalled || (this.law === 'airbus' && this.fcs.st.alphaProt)) this._lowSpeedAt = this._time;
      if (this.stalled || (w.stall && this.law === 'conventional')) this._stallAt = this._time;
    }
  }

  _updateVSpeeds() {
    const spec = this.spec, v = this.vSpeeds, sys = this.sys;
    const idx = Math.round(sys.flapPos);
    v.vs1g = this._vs1g(sys.flapPos, 0.2);
    v.vls = v.vs1g * (spec.vlsFactor ?? (this.fighter ? 1.2 : 1.23));
    v.vapp = v.vls + 5 * KT;
    const r = Math.sqrt(this.mass / (spec.vSpeedMass ?? spec.mass.typical));
    v.vr = spec.vRotate * r; v.v2 = (spec.v2 ?? spec.vRotate * 1.05) * r; v.vref = spec.vRef * r;
    const det = spec.flapDetents;
    v.vfe = det[clamp(idx, 0, det.length - 1)].vfe ?? 0;
    v.vfeNext = det[clamp(idx + 1, 0, det.length - 1)].vfe ?? 0;
    v.greenDot = this._vs1g(0, 0.3) * 1.28;
  }

  _updateWarnings(world) {
    const spec = this.spec, ad = this.ad, sys = this.sys, w = this.warnings, L = spec.limits;
    const air = !this.wow && this.agl > 3;
    const set = (k, on) => { if (w[k] !== on) { w[k] = on; this._emit('warning', { type: k, on }); } };
    // stall: 737 stick shaker ahead of the stall (and the jets whose law lets the wing past CLmax, fcs.stallWarner:
    // the NF-5's full aft stick, on at shakerCL, off 1° of AoA lower: no chatter in turbulence; with an AoA-rate lead
    // from the law's AoA tracking, α + ½ (commanded − α) ≈ the AoA ≈ 0.35 s ahead, so a fast pull warns before the
    // stall); the other FBW jets only when actually stalled
    let stall = this.stalled;
    if ((this.law === 'conventional' || spec.fcs.stallWarner || this.fx.stallWarn) && air) {
      let aWarn = this.fcs.st.alphaForCL((spec.fcs.shakerCL ?? 0.9) * this.lp.CLmax);
      let a = ad.alpha;
      if (spec.fcs.stallWarner) {
        if (w.stall) aWarn -= 1 * DEG;
        const ac = this.fcs.st.aCmd;      // NaN after a reset until the law's first AoA command: the measured AoA
        if (ac > ad.alpha) a += 0.5 * (ac - ad.alpha);
      }
      stall = stall || a > aWarn;
    }
    set('stall', air && stall);
    // overspeed: VMO/MMO, flaps VFE, gear VLE
    const vfe = this.vSpeeds.vfe;
    const over = ad.ias > L.vmo + 1 || ad.M > L.mmo + 0.004 || (vfe > 0 && sys.flapPos > 0.05 && ad.ias > vfe + 2) || (sys.gear > 0.02 && L.vle && ad.ias > L.vle + 2);
    set('overspeed', over && !this.wow);
    // gear not down (like EGPWS Mode 4A: not in the take-off phase, from lift-off to the Mode 4 upper limit)
    const landingFlaps = !this.fighter && sys.flapIndex >= (spec.landingFlapIndex ?? 99) - 1;
    const lowIdle = this.agl < 230 && this._lever < 0.15 && ad.vs < -1 && ad.ias < (this.fighter ? 110 : 95);
    set('gear', air && !this._takeoffMode && sys.gear < 0.98 && (landingFlaps || lowIdle));
    // bank angle (airliners)
    set('bank', air && !this.fighter && Math.abs(ad.phi) > 35 * DEG);
    // sink rate (GPWS mode 1 like), fighters only with the gear down
    const sinkLim = 5 + this.agl * 0.035;
    const sink = air && this.agl < 750 && -ad.vs > sinkLim && (!this.fighter || sys.gearHandleDown);
    set('sinkRate', sink);
    // pull up: predicted terrain / obstacle impact along the flight path, or an extreme sink rate close to the ground
    set('pullUp', air && (this._lookAhead(world) || (this.agl < 600 && -ad.vs > sinkLim * 1.6 + 3)));
    // A320: alpha floor / TOGA LK (A/THR) and the FAC low-energy warning; fighters: low speed / high AoA
    if (this.law === 'airbus') {
      set('alphaFloor', this._floor === 'A.FLOOR');
      set('togaLock', this._floor === 'TOGA LK');
      // (in the gusts of a cloud it has to last for 2 s: a stable approach there is below the line for a moment now and then)
      const le = this._lowEnergy(); this._lowSpeedT = le ? (this._lowSpeedT ?? 0) + 0.2 : 0;
      set('lowEnergy', le && (this.warnings.lowEnergy || !(this._wx && this._wx.air) || this._lowSpeedT >= 2));
    }
    this._fl.warnings(set);          // engineFail, engineFire, hydraulic, gearUnsafe
    if (this.fighter) {
      // confirmed for 1 s (a keyboard rotation briefly overshoots 15° AoA with the gear down)
      const ls = this._fighterLowSpeed(air);
      this._lowSpeedT = ls ? (this._lowSpeedT ?? 0) + 0.2 : 0;
      set('lowSpeed', ls && (w.lowSpeed || this._lowSpeedT >= 1));
    }
  }

  /**
   * A320 FAC low-energy warning ("SPEED SPEED SPEED", FCOM DSC-22_40): the energy is going below the level from which a
   * positive flight path can be regained with pitch alone, so thrust must be added. Available in CONF 1…FULL between 100
   * and 2000 ft RA; inhibited with TOGA thrust, alpha floor or a GPWS alert. The FAC computes it from the configuration,
   * the deceleration rate and the flight path angle: here a speed threshold halfway between VαPROT and VLS (1.13 VS1g
   * in the take-off CONF 1+F), raised by the speed trend (LE_TREND s of the present deceleration) and 1 kt per degree of
   * descent (lowered 1 kt per degree of climb).
   */
  _lowEnergy() {
    const ad = this.ad, sys = this.sys, spec = this.spec, w = this.warnings;
    const ft = this.agl / FT;
    if (this.wow || sys.flapIndex < 1 || ft < 100 || ft > 2000) return false;
    if (this._floor || this._effectiveLever() >= 0.97 || w.pullUp || w.sinkRate || w.gear) return false;
    const vs1g = this.vSpeeds.vs1g;
    const vls = vs1g * (sys.flapIndex === spec.takeoffFlapIndex ? 1.13 : (spec.vlsFactor ?? 1.23));
    const vProt = vs1g / Math.sqrt(spec.fcs.clAlphaProt ?? 0.8);
    const base = Math.max(vProt, 0.5 * (vProt + vls));
    const thr = base - clamp(ad.gamma / DEG, -10, 10) * KT + LE_TREND * clamp(-this._iasRate, 0, 3 * KT);
    return ad.ias < thr + (w.lowEnergy ? 3 * KT : 0);
  }

  /**
   * Fighters: honest low-speed / high-AoA indication (no stall horn: the F-16 FLCS limits AoA and g). Gear handle down:
   * AoA above the approach band (F-16 AoA indexer 11–15°, low-speed warning tone above 15°). Gear up: at the FLCS AoA
   * limiter without load factor (out of energy, not a hard turn) below 1.5 VS1g, or nose high and slow (pitch 45–90°
   * with KIAS < 2.22 × pitch).
   */
  _fighterLowSpeed(air) {
    const ad = this.ad, F = this.spec.fcs, w = this.warnings;
    if (!air || this.agl < 15) return false;
    const aoa = ad.alpha / DEG, hys = w.lowSpeed ? 2 : 0;
    if (this.sys.gearHandleDown) {
      // above the aircraft's own approach AoA band (1 g AoA at VAPP + 1.5°: F-16 ≈ 15°, F-22 ≈ 16°)
      const v = this.vSpeeds;
      const aApp = v.vs1g > 0 && v.vapp > v.vs1g ? this.fcs.st.alphaForCL(this.lp.CLmax / (v.vapp / v.vs1g) ** 2) / DEG : 13;
      return aoa > Math.max(15, aApp + 1.5) - hys;
    }
    const aHold = Math.min(F.alphaLimit ?? 25, this.lp.alphaStall / DEG) - (F.alphaHoldMargin ?? 5);
    const slow = ad.ias < 1.5 * this._vs1g(0, 0.2);
    const limiter = slow && aoa > aHold - 3 - hys && this.gForce < 1.6;
    const pitch = ad.theta / DEG, kt = ad.ias / KT;
    return limiter || (pitch >= 45 - hys && kt < 2.22 * Math.min(pitch, 90) + (hys ? 10 : 0));
  }

  _lookAhead(world) {
    if (!world) return false;
    const ad = this.ad;
    if (this.agl > 2500 || ad.V < 20) return false;
    const T = this.fighter ? 8 : 14;
    const vel = this.velocity, p = this._pos;
    const landing = this.sys.gear > 0.9;
    const rw = landing && world.runways ? runwayEnds(world.runways) : null;
    for (let t = 1; t <= T; t += 1) {
      const x = p.x + vel.x * t, z = p.z + vel.z * t, y = p.y + vel.y * t - this.gearHeight;
      let g = groundAt(world, x, z);
      const terrainHit = y < g;
      let obstacleHit;
      if (world.getObstacleSpan) {
        // spans ({ bottom, top }, bottom = -Infinity for solids): passing well below a bridge deck is not a threat
        const sp = world.getObstacleSpan(x, z);
        obstacleHit = !!sp && Number.isFinite(sp.top) && y < sp.top + 10 && !(y < sp.bottom - 10);
      } else {
        const obs = world.getObstacleHeight ? world.getObstacleHeight(x, z) : -Infinity;
        obstacleHit = Number.isFinite(obs) && y < obs + 10;
      }
      if (!terrainHit && !obstacleHit) continue;
      if (terrainHit && !obstacleHit && landing) {
        // landing: an impact point on or just short of a runway is the touchdown, not terrain
        if (world.isOnRunway && world.isOnRunway(x, z)) return false;
        if (rw) for (const r of rw) {
          const g2 = approachGeometry(r, x, z, this._geoTmp || (this._geoTmp = {}));
          if (Math.abs(g2.lateral) < 150 && g2.distThreshold > -3000 && g2.distThreshold < 1500) return false;
        }
      }
      return true;
    }
    return false;
  }

  /**
   * Share of the player's pedal (0..1) that the nose wheel and the rudder follow with the wheels on the ground at V (m/s): it fades as the sideways g of
   * the turn it makes comes near the one that rolls the aircraft onto its wing tip, sooner while the wings still carry it after the touchdown. A 0.3 s tap
   * at 100 kt rolled the F-16 over. Nothing changes below 15 kt, against a swing (the pedal the other way), in assisted flight and for the autopilot's pedal;
   * and the pedal that lines the nose up with the way it goes, after a touchdown with the crab on, takes the tyres' side load off: it gets more.
   * Only for those whose spec says so (gear.tipsOver): the F-4 stands wide and keeps the whole pedal; the NF-5 goes over with full brake only. An airliner does not go over in the
   * same way, it rolls an engine onto the runway: with the throttle pulled its spoilers put the weight on the wheels and one second of E is enough. Landed with
   * the thrust still on (the spoilers armed, not up) its wings carry it and it needs the whole pedal against a strong cross wind (the air's sideslip tells: from 3° on, a light wind's tap of a key is still held);
   * drifting with the wind it gets more to either side as well: held back, it stays longer across its way and leans on the outer wheels. The A320 so
   * (gear.slidesOver) with the throttle pulled too; the 737's spoilers are up then, and there it would put more of them over (12 kt: 6 of 60, else 19).
   */
  _pedalShare(pedal, V) {
    if (!this.spec.gear.tipsOver || (this.assist && this.assist.on) || (this.apOut.active && this.apOut.pedal != null)) return 1;
    const kt = V / KT, tip = this._tipG * clamp(this._onWheels, 0.2, 1), side = Math.sign(pedal), psi = this.ad.psi, v = this.velocity;
    const thrust = this.sys.gsArmed && !this.sys.groundSpoilers;      // an airliner landed with the thrust still on
    const over = (v.x * Math.cos(psi) + v.z * Math.sin(psi)) * side, slip = thrust || this.spec.gear.slidesOver ? Math.abs(over) : Math.max(0, over);   // over: m/s it goes to the pedal's side of its nose
    const g = Math.max(0, V * this.ad.r * side - 2 * slip) / G0;
    const top = tip * (0.6 - 0.15 * smoothstep(25, 60, kt));
    const free = thrust ? smoothstep(3, 6, Math.abs(this.ad.beta) / DEG) : 0;      // in a strong cross wind
    return 1 + (clamp((top - g) / (0.21 * tip), 0, 1) - 1) * smoothstep(15, 25, kt) * (1 - free);
  }

  // ------------------------------------------------------------------------------------------ ground contact
  _ground(h, inp, world) {
    const spec = this.spec, G = spec.gear, sys = this.sys, ad = this.ad;
    const pos = this._pos, quat = this._quat, vel = this.velocity, omega = this._omega;
    const m = this.mass;
    const gCG = groundAt(world, pos.x, pos.z);
    this._aglCG = pos.y - gCG - this.gearHeight;
    this._stuck = false;
    const near = pos.y - gCG < this._reach + 8 || this._contact;
    let carried = 0; for (const w of this._wheels) carried += w.load;      // share of the weight on the wheels, over about 1/8 s
    this._onWheels += (carried / (m * G0) - this._onWheels) * Math.min(1, h * 8);
    let anyContact = false, wheelContact = false, wheelsDown = 0, mainLoad = 0, capLong = 0, capLat = 0;
    _omegaW.copy(omega).applyQuaternion(quat);
    _Ffric.set(0, 0, 0); _Tfric.set(0, 0, 0);
    _fwd.set(0, 0, -1).applyQuaternion(quat);
    if (!near) {
      for (const w of this._wheels) { w.contact = false; w.load = 0; w.comp = 0; }
      this._tailWas = false;
    } else {
      if (this._checkStructure(world, h)) return true;
      const gs = Math.hypot(vel.x, vel.z);
      const onRunway = this._onRunway;
      // nose wheel steering: tiller at taxi speeds, pedal range at speed
      const tiller = (G.steerMax ?? 70) * DEG / (1 + (gs / 6) ** 2);
      const air = this._wx ? this._wx.air : null;
      const steerMax = Math.max(tiller, (G.steerPedal ?? 7) * DEG);
      const pedal = this.apOut.active && this.apOut.pedal != null ? this.apOut.pedal : clamp(inp.yaw ?? 0, -1, 1), pedalIn = pedal * this._pedalShare(pedal, gs);
      const fx = this.fx, legs = fx.gearPath;
      const locked = sys.gear > 0.98;
      const steer = (legs ? this._noseLegDown() : locked) && fx.steer ? pedalIn * steerMax : 0;
      this._steer = steer;
      for (const w of this._wheels) {
        w.contact = false; w.load = 0; w.comp = 0;
        if (legs ? !(w.leg > 0.98) : !locked) continue;     // a leg that is not down and locked never touches
        _rw.copy(w.r).applyQuaternion(quat);
        _pw.copy(pos).add(_rw);
        const gh = groundAt(world, _pw.x, _pw.z);
        const pen = gh - _pw.y;
        if (pen <= 0) continue;
        if (isWater(world, _pw.x, _pw.z)) { if (!this._tryDitch(world)) this._crash('Uçak suya düştü'); return true; }
        this._groundNormal(world, _pw.x, _pw.z, gh, _n);
        if (_n.y < 0.6) { this._crash('Uçak araziye çarptı'); return true; }
        const d = pen * _n.y;
        _vc.crossVectors(_omegaW, _rw).add(vel);
        const vn = _vc.dot(_n);
        if (!this._wheelWas && vn < -(G.maxSink ?? 4.5)) { this._crash(vn < -8 ? 'Uçak yere çakıldı' : 'Çok sert iniş: iniş takımı kırıldı'); return true; }
        if (d > this._s0 + (G.stroke ?? 0.35) + 0.15) { this._crash('İniş takımı kırıldı'); return true; }
        let N = w.k * d * (1 + (d / this._bump) ** 2) - w.c * vn;
        N = clamp(N, 0, 20 * m * G0);
        // VisualState.gearCompression: 0 = fully extended, 0.35 at the static load, 1 ≈ bottomed
        w.contact = true; w.load = N; w.comp = clamp((0.35 * d) / this._s0, 0, 1);
        anyContact = true; wheelContact = true; wheelsDown++;
        if (w.kind === 'main') mainLoad += N;
        // tire frame
        _wf.copy(_fwd).addScaledVector(_n, -_fwd.dot(_n)).normalize();
        if (w.steer && steer !== 0) _wf.applyAxisAngle(_n, -steer);
        _wl.crossVectors(_wf, _n);
        const vLong = _vc.dot(_wf), vLat = _vc.dot(_wl);
        let mu = onRunway ? (G.rollingFriction ?? 0.015) : (G.rollingFrictionGrass ?? 0.05);
        if (w.brake) mu += (G.brakeFriction ?? 0.45) * (onRunway ? 1 : 0.6) * sys.brake * fx.brakeScale;
        let muLat = onRunway ? (G.lateralFriction ?? 0.7) : 0.5;
        if (air) { muLat *= air.grip; if (w.brake) mu -= (G.brakeFriction ?? 0.45) * (onRunway ? 1 : 0.6) * sys.brake * fx.brakeScale * (1 - air.grip); }   // rain on it
        const kLong = N / 0.08, kLat = N / 0.06;
        const fLong = -clamp(vLong * kLong, -mu * N, mu * N);
        let fLat = -clamp(vLat * kLat, -muLat * N, muLat * N);
        if (this._peakSlipTan && Math.abs(vLong) > 15 * KT) {
          // The low-speed damper saturates at just 0.042 m/s on dry pavement. At speed use
          // tan(slip) / tan(peak) with a parabolic rise to the same grip limit, flat at the peak.
          // Blend out of taxi steering where slip angle becomes well defined.
          const speed = Math.abs(vLong);
          const s = clamp(vLat / (speed * this._peakSlipTan), -1, 1);
          const side = -muLat * N * s * (2 - Math.abs(s));
          fLat = speed >= 30 * KT ? side : lerp(fLat, side, smoothstep(15 * KT, 30 * KT, speed));
        }
        const muS = mu + (w.brake ? 0 : 0) + (Math.abs(vLong) < 0.3 ? (G.breakaway ?? 0.012) : 0);
        capLong += muS * N; capLat += muLat * N;
        _v1.copy(_n).multiplyScalar(N);
        _Fw.add(_v1); _Tw.add(_v2.crossVectors(_rw, _v1));
        _v1.copy(_wf).multiplyScalar(fLong).addScaledVector(_wl, fLat);
        _Ffric.add(_v1); _Tfric.add(_v2.crossVectors(_rw, _v1));
      }
      // tail skids (soft structure contact: tail strike): the center point, then the tail tips where the spec has them
      this.tailStrike = false;
      let hasTail = false;
      for (const tail of this._structure) {
        if (tail.kind !== 'tail') continue;
        hasTail = true;
        _rw.copy(tail.r).applyQuaternion(quat);
        _pw.copy(pos).add(_rw);
        const ght = groundAt(world, _pw.x, _pw.z);
        const pent = ght - _pw.y;
        if (pent > 0) {
          _vc.crossVectors(_omegaW, _rw).add(vel);
          if (isWater(world, _pw.x, _pw.z)) { if (!this._tryDitch(world)) this._crash('Uçak suya düştü'); return true; }
          if ((!this._tailWas && _vc.y < -2.5) || pent > 0.6) { this._crash(sys.gear < 0.98 ? 'İniş takımları açılmadan gövde üzerine inildi' : 'Kuyruk yere sert çarptı'); return true; }
          let N = 8 * m * G0 * pent - 0.5 * m * _vc.y;
          if (N < 0) N = 0;
          _v1.set(0, N, 0);
          _v3.set(_vc.x, 0, _vc.z);
          const sp = _v3.length();
          if (sp > 1e-4) _v1.addScaledVector(_v3, -Math.min(0.5 * N, sp * m) / sp);
          _Fw.add(_v1); _Tw.add(_v2.crossVectors(_rw, _v1));
          anyContact = true; this.tailStrike = true;
        }
      }
      if (hasTail) {
        if (this.tailStrike && !this._tailWas) this._emit('warning', { type: 'tailStrike', on: true });
        this._tailWas = this.tailStrike;
      }
      // gear failure: belly / nacelle / nose skids (a landing on them is survivable, see _skids)
      if (fx.skid) {
        const r = this._skids(world, h, onRunway);
        if (r < 0) return true;
        if (r > 0) anyContact = true;
      }
    }
    this.wow = mainLoad > 0.05 * m * G0 || (wheelContact && this._contact && this.groundSpeed < 1);

    // ---- touchdown / takeoff events ----
    const V = ad.V;
    if (wheelContact && !this._wheelWas) {   // wheel edge, not any contact: a tail-first landing still gets its touchdown checks and event
      const vs = vel.y;
      const e = _euler.setFromQuaternion(quat, 'YXZ');
      const pitchDeg = e.x / DEG, rollDeg = -e.z / DEG;
      if (vs < -(G.maxSink ?? 4.5)) { this._crash('Çok sert iniş'); return true; }
      if (Math.abs(rollDeg) > (spec.structure?.maxTouchdownBank ?? 20)) { this._crash('Yatış açısı çok fazlaydı, kanat yere vurdu'); return true; }
      if (pitchDeg < -8) { this._crash('Burun tekerleği önce yere çarptı'); return true; }
      if (this._airTime > 1) {
        this._takeoffArmed = true;
        this._emit('touchdown', { verticalSpeed: vs, onRunway: world && world.isOnRunway ? !!world.isOnRunway(pos.x, pos.z) : false, pitch: pitchDeg, roll: rollDeg });
      }
      this._airTime = 0;
    }
    if (anyContact) {
      this._noContactTime = 0; this._groundTime += h;
      if (this._groundTime > 2) this._takeoffArmed = true;
      this._liftoff = null;
      if (V > 25 && wheelContact) this._fastRoll = true;
    } else {
      if (this._noContactTime === 0 && this._fastRoll) this._liftoff = { x: pos.x, z: pos.z, airspeed: V, ias: ad.ias };
      this._noContactTime += h; this._groundTime = 0;
      if (this._aglCG > 1) this._airTime += h;
      if (this._fastRoll && this._noContactTime > 0.5 && this._liftoff) {
        this._fastRoll = false;
        if (this._takeoffArmed) { this._takeoffArmed = false; this._climbout = true; this._takeoffMode = true; this._emit('takeoff', { ...this._liftoff }); }
      }
    }
    this._contact = anyContact; this._wheelWas = wheelContact;

    // ---- static friction: hold still when the tires can take everything ----
    // (over the ground: in wind the airspeed never falls to 0; = V without weather)
    const Vst = this._wx ? vel.length() : V;
    if (wheelsDown >= 2 && Vst < 0.05 && omega.lengthSq() < 0.0025) {
      _v1.copy(_Fw); _v1.y -= m * G0;
      _wf.copy(_fwd); _wf.y = 0; _wf.normalize();
      _wl.set(-_wf.z, 0, _wf.x);
      this._stuck = Math.abs(_v1.dot(_wf)) < capLong && Math.abs(_v1.dot(_wl)) < capLat;
    }
    if (!this._stuck) { _Fw.add(_Ffric); _Tw.add(_Tfric); }
    // deceleration along the track (autobrake feedback)
    const gsNow = Math.hypot(vel.x, vel.z);
    if (gsNow > 0.5) this._decel = lerp(this._decel ?? 0, -(_Fw.x * vel.x + _Fw.z * vel.z) / (gsNow * m), 0.05);
    this.groundSpeed = gsNow;
    return false;
  }

  _noseLegDown() {
    for (const w of this._wheels) if (w.kind !== 'main') return w.leg > 0.98;
    return true;
  }

  /**
   * Gear failure: structure points under a leg that is not down (belly, nacelles, nose) slide on the ground like skids
   * (friction 0.3 on a runway, 0.45 elsewhere) instead of ending the flight. Returns -1 crashed / ditched, 1 in
   * contact, 0 clear. First contact emits 'touchdown' with belly: true.
   */
  _skids(world, h, onRunway) {
    const pos = this._pos, quat = this._quat, vel = this.velocity, m = this.mass;
    let hit = 0;
    for (const s of this._structure) {
      if (!s.skid) continue;
      _rw.copy(s.r).applyQuaternion(quat);
      _pw.copy(pos).add(_rw);
      const pen = groundAt(world, _pw.x, _pw.z) - _pw.y;
      if (pen <= 0) continue;
      if (isWater(world, _pw.x, _pw.z)) { if (!this._tryDitch(world)) this._crash('Uçak suya düştü'); return -1; }
      _vc.crossVectors(_omegaW, _rw).add(vel);
      if ((!this._contact && _vc.y < -3.5) || pen > 0.8) { this._crash('Gövde yere sert çarptı'); return -1; }
      let N = 10 * m * G0 * pen - 4 * m * _vc.y;
      if (N < 0) N = 0;
      _v1.set(0, N, 0);
      _v3.set(_vc.x, 0, _vc.z);
      const sp = _v3.length();
      if (sp > 1e-4) _v1.addScaledVector(_v3, -Math.min((onRunway ? 0.3 : 0.45) * N, sp * m * 2) / sp);
      _Fw.add(_v1); _Tw.add(_v2.crossVectors(_rw, _v1));
      hit = 1;
    }
    if (hit && !this._contact && this._airTime > 1) {
      const e = _euler.setFromQuaternion(quat, 'YXZ');
      this._takeoffArmed = true;
      this._emit('touchdown', { verticalSpeed: vel.y, onRunway: world && world.isOnRunway ? !!world.isOnRunway(pos.x, pos.z) : false,
        pitch: e.x / DEG, roll: -e.z / DEG, belly: true });
      this._airTime = 0;
    }
    return hit;
  }

  /**
   * Airliner water landing with the gear up: survivable inside a ditching envelope (US Airways 1549: 125 KIAS, 9.5° nose
   * up, 12.5 ft/s sink, wings level; Airbus: ≈11° pitch, minimum sink; beyond ≈900 ft/min the fuselage breaks up).
   * Sink ≤ 4.6 m/s (900 fpm), pitch 2–16°, bank ≤ 10°, ≤ 190 KIAS. true = ditched: the aircraft floats from now on
   * (flight.ditched, events 'ditch' { verticalSpeed, pitch, roll, ias } and 'touchdown' { water: true, ditched: true }).
   */
  _tryDitch(world) {
    if (this.spec.category !== 'airliner' || this.sys.gear > 0.05 || this.ditched || this.crashed) return false;
    const vel = this.velocity, e = _euler.setFromQuaternion(this._quat, 'YXZ');
    const pitch = e.x / DEG, roll = -e.z / DEG, vs = vel.y;
    const ias = this.ad.ias;
    if (!(vs > -4.6 && pitch > 2 && pitch < 16 && Math.abs(roll) <= 10 && ias < 190 * KT)) return false;
    this.ditched = true;
    this._floatY = (this.spec.fuselageRadius || 2) * 0.35;
    this._contact = true; this._wheelWas = true; this.onGround = true; this.stalled = false; this.wow = false;
    for (const en of this.pp.engines) { en.n1 = 0; en.thrust = 0; en.fuelFlow = 0; en.afterburner = 0; }   // water ingestion
    this.pp.st.thrust = 0;
    for (const k in this.warnings) if (this.warnings[k]) { this.warnings[k] = false; this._emit('warning', { type: k, on: false }); }
    if (this.autopilot.on) this.ap.disengage('ditch');
    this._emit('ditch', { verticalSpeed: vs, pitch, roll, ias });
    this._emit('touchdown', { verticalSpeed: vs, onRunway: false, pitch, roll, water: true, ditched: true });
    return true;
  }

  /** Ditched: water drag slows the aircraft to a stop, it settles nose slightly up and wings level, floating. */
  _floatStep(dt, world) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_FRAME_DT);
    if (dt <= 0) return;
    const vel = this.velocity, pos = this._pos;
    this._prevPos.copy(pos); this._prevQuat.copy(this._quat);
    const gs = Math.hypot(vel.x, vel.z);
    const k = gs > 1e-6 ? Math.max(0, gs - (0.0025 * gs * gs + 0.8) * dt) / gs : 0;
    vel.x *= k; vel.z *= k; vel.y = 0;
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    pos.y += (groundAt(world, pos.x, pos.z) + this._floatY - pos.y) * Math.min(1, dt / 1.5);
    const e = _euler.setFromQuaternion(this._quat, 'YXZ');
    const kk = Math.min(1, dt / 2.5);
    _euler.set(e.x + (2 * DEG - e.x) * kk, e.y, e.z * (1 - kk), 'YXZ');
    this._quat.setFromEuler(_euler);
    this._omega.set(0, 0, 0);
    this._time += dt;
    this._contact = true; this._wheelWas = true;
    this._updateReadouts(world, 1);
  }

  _groundNormal(world, x, z, h0, out) {
    const hx = groundAt(world, x + 0.5, z) - h0;
    const hz = groundAt(world, x, z + 0.5) - h0;
    return out.set(-hx / 0.5, 1, -hz / 0.5).normalize();
  }

  _checkStructure(world, h) {
    const skid = this.fx.skid;
    for (const s of this._structure) {
      if (s.kind === 'tail' || (skid && s.skid)) continue;
      _pw.copy(s.r).applyQuaternion(this._quat).add(this._pos);
      const g = groundAt(world, _pw.x, _pw.z);
      if (_pw.y < g) {
        const water = isWater(world, _pw.x, _pw.z);
        if (water && this._tryDitch(world)) return true;
        let reason = s.reason;
        if (water) reason = 'Uçak suya düştü';
        else if (s.kind === 'belly' && this.sys.gear < 0.98) reason = 'İniş takımları açılmadan gövde üzerine inildi';
        else if (this.ad.V > 40 && this._airTime > 2 && (s.kind === 'nose' || s.kind === 'top')) reason = 'Uçak yere çakıldı';
        this._crash(reason);
        return true;
      }
    }
    return false;
  }

  _obstacleHit(world) {
    const p = this._pos;
    // broad phase: bounding sphere; narrow phase: fuselage / wing spheres
    const coarse = world.hitTest(p.x, p.y, p.z, this._hitRadius);
    if (!coarse) return false;
    for (const s of this._hitSpheres) {
      _pw.copy(s.r).applyQuaternion(this._quat).add(p);
      const hit = world.hitTest(_pw.x, _pw.y, _pw.z, s.rad);
      if (hit) { this._crash(`${turkishDative(hit)} çarptı`, 'obstacle'); return true; }
    }
    return false;
  }

  /** kind: 'ground' (terrain / water / runway contact), 'obstacle' (world.hitTest), 'num'. */
  _crash(reason, kind = 'ground') {
    if (this.crashed) return;
    // an impact (ground, water, or sinking into a building) out of a low-speed state (stall warning, stall, alpha
    // protection, low energy, AoA limiter in the last 20 s) names the real cause first: "Hız çok düştü (stall), uçak yere
    // çakıldı", "Hız çok düştü, binaya çarptı" (src/ui/hints.js explains it; obstacle names keep their capitals)
    let cause = '';
    const t = this._time;
    if (kind !== 'num' && t - this._lowSpeedAt < 20 && (this.velocity.y < -3 || t - this._stallAt < 3)) {
      cause = t - this._stallAt < 15 ? 'stall' : 'lowspeed';
      const r = kind === 'obstacle' ? reason : reason.charAt(0).toLocaleLowerCase('tr') + reason.slice(1);
      reason = `Hız çok düştü${cause === 'stall' ? ' (stall)' : ''}, ${r}`;
    }
    this.crashed = true;
    this.crashReason = reason;
    this.crashCause = cause;
    this.velocity.set(0, 0, 0);
    this._omega.set(0, 0, 0);
    if (this.autopilot.on) { this.autopilot.on = false; this.autopilot.mode = ''; this.apOut.active = false; }
    this._emit('crash', { reason, cause, position: this._pos.clone() });
  }

  // ------------------------------------------------------------------------------------------ readouts
  _updateReadouts(world, t) {
    const spec = this.spec, ad = this.ad, sys = this.sys;
    this.position.lerpVectors(this._prevPos, this._pos, t);
    this.quaternion.slerpQuaternions(this._prevQuat, this._quat, t);
    this._airData(world);
    this.airspeed = ad.V; this.ias = ad.ias; this.mach = ad.M;
    this.altitude = this.position.y;
    const g = groundAt(world, this.position.x, this.position.z);
    this.agl = Math.max(0, this.position.y - this.gearHeight - g);
    const e = _euler.setFromQuaternion(this._quat, 'YXZ');
    this.heading = wrap360(-e.y / DEG);
    this.pitch = e.x / DEG;
    this.roll = -e.z / DEG;
    this.verticalSpeed = this.velocity.y;
    this.gForce = this._gSmooth;
    this.aoa = ad.alpha / DEG;
    this.sideslip = ad.beta / DEG;
    this.groundSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.throttle = this._effectiveLever();
    this.athrMode = this._floor;
    this.onGround = this._contact;
    this.aileron = this.act.aileron; this.elevator = this.act.elevator; this.rudder = this.act.rudder; this.trim = this.act.trim;
    this.gear = sys.gear; this.gearHandleDown = sys.gearHandleDown;
    this.flaps = this.cfg.flap; this.slats = this.cfg.slats;
    const det = spec.flapDetents;
    this.flapsIndex = this.fighter ? (sys.altFlaps || sys.gearHandleDown ? 1 : 0) : sys.flapIndex;
    this.flapsLabel = det[Math.min(this.flapsIndex, det.length - 1)].label;
    this.spoilers = sys.spoilers; this.speedbrake = sys.speedbrake;
    this.reverser = this.pp.st.rev; this.brakes = sys.brake; this.parkingBrake = sys.parkingBrake;
    this.autobrake = sys.autobrake;
    this.canopy = sys.canopy;
    this.tvc.pitch = this.act.tvc;
    // buffet 0..1 (extra readout for camera shake / audio): approach to the stall, Mach buffet, speedbrake
    const stallBuf = smoothstep(this.lp.alphaStall - 4 * DEG, this.lp.alphaStall + 2 * DEG, ad.alpha);
    const machBuf = this.fighter ? 0.25 * smoothstep(0.93, 1.0, ad.M) * (1 - smoothstep(1.05, 1.15, ad.M)) : smoothstep(spec.limits.mmo, spec.limits.mmo + 0.05, ad.M);
    const sbBuf = (sys.speedbrake * 0.25 + sys.spoilers * 0.15) * smoothstep(60, 160, ad.V);
    this.buffet = this._contact ? 0 : clamp(Math.max(stallBuf, machBuf, sbBuf), 0, 1);
    // stall state (hysteresis)
    const as = this.lp.alphaStall;
    if (this._contact || ad.V < 5) this.stalled = false;
    else if (!this.stalled && ad.alpha > as + 0.5 * DEG) this.stalled = true;
    else if (this.stalled && ad.alpha < as - 1 * DEG) this.stalled = false;
  }

  getVisualState() {
    const v = this._visual, sys = this.sys, spec = this.spec;
    // VisualState follows the contract unit rule (radians); the readable flight.aoa / pitch / roll are degrees
    v.time = this._time; v.airspeed = this.airspeed; v.mach = this.mach; v.onGround = this.onGround; v.aoa = this.ad.alpha;
    v.aileron = this.act.aileron; v.elevator = clamp(this.act.elevator + (this.fighter ? 0 : 0), -1, 1); v.rudder = this.act.rudder; v.trim = this.act.trim; v.athr = this.autopilot.athr;
    v.flaps = this.cfg.flap; v.slats = this.cfg.slats;
    if (this.fighter) {
      // leading-edge flaps: F-16 schedule 1.38 alpha - 9.05 qbar/ps + 1.45 (deg), 0..25°
      const ad = this.ad;
      const lef = clamp(1.38 * (ad.alpha / DEG) - 9.05 * (ad.qbar / Math.max(ad.delta * 101325, 1)) + 1.45, 0, 25) / 25;
      v.slats = this.wow && ad.V < 30 ? 0 : lef;
    }
    v.spoilers = sys.spoilers; v.speedbrake = sys.speedbrake; v.gear = sys.gear;
    for (let i = 0; i < this._wheels.length; i++) v.gearCompression[i] = this._wheels[i].comp;
    v.wheelSpeed = this.onGround ? this.groundSpeed : v.wheelSpeed * 0.995;
    const lever = this._effectiveLever();
    for (let i = 0; i < this.engines.length; i++) {
      const e = this.engines[i], o = v.engines[i];
      o.n1 = e.n1; o.throttle = lever; o.afterburner = e.afterburner; o.nozzle = e.nozzle; o.reverser = e.reverser;
    }
    v.tvc.pitch = this.act.tvc; v.tvc.yaw = 0;
    v.canopy = sys.canopy;
    v.buffet = this.buffet;
    v.steer = this.onGround && sys.gear > 0.98 ? (this._steer ?? 0) : 0;     // nose-wheel angle (rad, + = right), extra
    const L = v.lights, on = sys.lightsOn;
    L.nav = on; L.beacon = on;
    L.strobe = on && (!this.onGround || this.groundSpeed > 15 || this._lever > 0.5);
    L.landing = on && sys.gear > 0.5 && (this.altitude < 3050 || this.onGround) && (!this.onGround || this.groundSpeed > 10 || this._lever > 0.5);
    L.taxi = on && this.onGround && sys.gear > 0.9;
    return v;
  }
}

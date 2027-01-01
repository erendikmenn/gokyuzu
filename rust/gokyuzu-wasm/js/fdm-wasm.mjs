// Loader + thin adapter for the Rust FDM core (rust/gokyuzu-wasm, raw extern "C" exports; see docs/arch/rust-core.md).
//
//   const fdm = await loadFdmWasm(wasmBytes);            // ArrayBuffer / Uint8Array / WebAssembly.Module
//   const fw = fdm.createFixedWing(spec, { seed, contacts }); // spec = the aircraft JSON object (createHelicopter: UH-60)
//   fw.setWorld(world);                                  // the same world object the JS model gets (or null)
//   fw.reset(start, opts); fw.step(dt, input);           // like FixedWingModel.reset / step
//   fw.state[FW_STATE.IAS]                               // Float64Array view of the state block
//   fw.visual()[FW_VIS.GEAR]                             // getVisualState() into the visual block (once per frame)
//   fw.eventCount, fw.eventAt(i)                         // events of the LAST call (drain after every call)
//
// A steady step does not allocate. Fixed-wing calls first check the live runway ends, transferring them only
// when the world or survey changes. Read `fw.state` again after calls that can grow WASM memory, including a
// new survey. World queries call back into the bound JS world object. Events are cleared at the start of every call
// (reset / step / command / inject / clear): read them before the next call. The JS model calls its listeners during
// the call instead.
// The WASM must be built with `--features host-math`: it imports the JS engine's own Math.* (bit-exact with the JS models).
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';

/** State block slots (rust/gokyuzu-wasm/src/lib.rs `fw_slot`). */
export const FW_STATE = Object.freeze({
  POS: 0, QUAT: 3, VEL: 7, OMEGA: 10, AIRSPEED: 13, IAS: 14, MACH: 15, ALTITUDE: 16, AGL: 17, HEADING: 18, PITCH: 19,
  ROLL: 20, VS: 21, G: 22, AOA: 23, SIDESLIP: 24, THROTTLE: 25, GROUND_SPEED: 26, BUFFET: 27, FLAGS: 28,
  CRASH_REASON: 29, CRASH_CAUSE: 30, CRASH_HIT: 31, AILERON: 32, ELEVATOR: 33, RUDDER: 34, TRIM: 35, GEAR: 36,
  FLAPS: 37, FLAPS_INDEX: 38, FLAPS_LABEL: 39, SLATS: 40, SPOILERS: 41, SPEEDBRAKE: 42, REVERSER: 43, BRAKES: 44,
  FUEL: 45, MASS: 46, WARNINGS: 47, AP_ALTITUDE: 48, AP_HEADING: 49, AP_SPEED: 50, AP_MODE: 51, CANOPY: 52,
  TVC_PITCH: 53, ENG_COUNT: 54, ENG: 55,
  // assist (NaN = layer never created): +0 on, +1 phase, +2 cue, +3 prot, approach (NaN = none): +4 runway end id, +5 via,
  // +6 stage, +7 dist, +8 lateral, +9 vert, +10 glide, +11 cueRoll, +12 cuePitch; auto thrust: +13 on, +14 tgt
  ASSIST: 63, PENDING_THROTTLE: 78,
  // route guidance (NAV_SLOT offsets from NAV) + the autopilot's approach runway end id (-1 = null)
  NAV: 79, AP_APPROACH_RUNWAY: 112,
  // state v2: FLAGS2 bits (FW_FLAG2), autobrake code, athrMode (ATHR_MODES), controlLaw (CONTROL_LAWS), apu (APU_STATES),
  // hydraulics bits (hydSystems order), vSpeeds (12: VSPEED_KEYS), failInfo (8: FAIL_INFO_KEYS), per engine (max 4) 7 values
  // (ENG2_KEYS)
  FLAGS2: 113, AUTOBRAKE: 114, ATHR_MODE: 115, CONTROL_LAW: 116, APU: 117, HYD: 118, VSPEEDS: 119, FAIL_INFO: 131, ENG2: 139,
  ENG2_N: 7,
  // failures.random: +0 mode (RANDOM_MODES), +1 suspended, +2 source (0 auto / 1 manual), +3 count, +4 elapsed;
  // failures.active per kind (FAIL_KINDS order, FAIL_N each, NaN = not active): +0 index, +1 restartable, +2 cause
  // (FAIL_CAUSES), +3 delay, +4 systems (mask over hydSystems), +5 which (FAIL_WHICH), +6 alternate, +7 mode, +8 random
  RANDOM: 167, FAIL_ACTIVE: 172, FAIL_N: 9,
  // assist readouts beyond ASSIST (NaN: no layer / no approach): +0 climbout, +1 landedApp, +2 manualApp, +3 app.gateDist,
  // +4 app.along, +5 app.dir, +6 app.trackCmd, +7 app.t
  ASSIST2: 226,
  // at the last touchdown event (what a JS handler reads then): position x y z, velocity x y z, heading, pitch, roll,
  // verticalSpeed, ias, airspeed, groundSpeed; the warnings bits at the crash event
  TD_SNAP: 234, CRASH_WARN: 247,
  // the attached route's sequencing state (route.rs publish_dyn): +0 present, +1 version, +2 seq, +3 active, +4 finished,
  // +5 originX, +6 originZ, +7 px, +8 pz, +9 ptrack, +10 pValid
  ROUTE_DYN: 248, LEN: 259,
});
/** failures.rs FailCause / Which codes → strings (FailCause 5 = a cause string the caller gave: not kept by the core). */
export const FAIL_CAUSES = Object.freeze(['', 'failure', 'flameout', 'fire', 'shutdown', null]);
export const FAIL_WHICH = Object.freeze(['all', 'nose', 'left', 'right']);
/** autopilot.rs ApReason → the 'autopilot' event's reason. */
export const AP_REASONS = Object.freeze(['', 'pilot', 'limit', 'ground', 'stick', 'touchdown', 'rollout', 'failure', 'ditch', 'assist']);
export const NAV_EVENTS = Object.freeze(['athr', 'end', 'hdg', 'unstable', 'hold', 'down']);
/** FW_STATE.FLAGS2 bits. */
export const FW_FLAG2 = Object.freeze({ DITCHED: 1, TAIL_STRIKE: 2, RAT: 4, EPU: 8, REVERSER_CMD: 16 });
export const ATHR_MODES = Object.freeze(['', 'A.FLOOR', 'TOGA LK']);
export const CONTROL_LAWS = Object.freeze(['normal', 'alternate', 'direct', 'manual', 'degraded']);
export const APU_STATES = Object.freeze(['off', 'start', 'on']);
export const VSPEED_KEYS = Object.freeze(['vs1g', 'vls', 'vapp', 'vr', 'v2', 'vref', 'vmo', 'mmo', 'vfe', 'vfeNext', 'vle', 'greenDot']);
/** failInfo keys (booleans except fireIndex, glideKt). */
export const FAIL_INFO_KEYS = Object.freeze(['fireUnhandled', 'fireIndex', 'restartable', 'relighting', 'gearAlt', 'gearAltOk', 'apuAvail', 'glideKt']);
export const ENG2_KEYS = Object.freeze(['afterburner', 'fuelFlow', 'nozzle', 'reverser', 'failed', 'fire', 'out']);
/** Visual block slots (lib.rs `fw_vis`, gk_fw_visual: getVisualState()). LIGHTS bits: 1 nav, 2 strobe, 4 beacon, 8 landing, 16 taxi. */
export const FW_VIS = Object.freeze({
  TIME: 0, AIRSPEED: 1, MACH: 2, ON_GROUND: 3, AOA: 4, AILERON: 5, ELEVATOR: 6, RUDDER: 7, FLAPS: 8, SLATS: 9, SPOILERS: 10,
  SPEEDBRAKE: 11, GEAR: 12, WHEEL_SPEED: 13, TVC_PITCH: 14, TVC_YAW: 15, CANOPY: 16, BUFFET: 17, STEER: 18, LIGHTS: 19,
  GEAR_COUNT: 20, GEAR_COMP: 21, ENG_COUNT: 37, ENG: 38, LEN: 58,
});
/** FW_STATE.FLAGS bits. */
export const FW_FLAG = Object.freeze({ ON_GROUND: 1, STALLED: 2, CRASHED: 4, GEAR_HANDLE_DOWN: 8, PARKING_BRAKE: 16, AP_ON: 32, ATHR: 64, LNAV: 128 });
/** Helicopter state block slots (lib.rs `he_slot`). */
export const HE_STATE = Object.freeze({
  POS: 0, QUAT: 3, VEL: 7, OMEGA: 10, AIRSPEED: 13, IAS: 14, MACH: 15, ALTITUDE: 16, AGL: 17, HEADING: 18, PITCH: 19,
  ROLL: 20, VS: 21, G: 22, AOA: 23, SIDESLIP: 24, THROTTLE: 25, FLAGS: 26, CRASH_REASON: 27, CRASH_CAUSE: 28,
  CRASH_HIT: 29, AILERON: 30, ELEVATOR: 31, RUDDER: 32, BRAKES: 33, FUEL: 34, MASS: 35, WARNINGS: 36,
  AP_ALTITUDE: 37, AP_HEADING: 38, AP_SPEED: 39, AP_MODE: 40, ROTOR_RPM: 41, COLLECTIVE: 42, TORQUE: 43,
  STABILATOR: 44, VIBRATION: 45, THRUST: 46, POWER: 47, DOORS: 48, PENDING_THROTTLE: 49, LEVER_OUT: 50, ENG: 51,
  // assist (NaN = never created): +0 on, +1 phase, +2 cue, +3 prot, approach: +4 stage, +5 dist, +6 vert, +7 lateral, +8 glide, +9 water
  ASSIST: 61,
  // route guidance (NAV_SLOT offsets from NAV), then afcs.navHover
  NAV: 71, NAV_HOVER: 104,
  // ---- state v2: lights bits (1 nav, 2 strobe, 4 beacon, 8 landing, 16 taxi), per-engine FailCause, failInfo (8),
  // failures.random (5) and .active (6 × FAIL_N) as FW_STATE, assist app t / blocked (NaN: no key), the touchdown snapshot
  // (position xyz, velocity xyz, heading, pitch, roll, verticalSpeed, ias, airspeed), the crash warnings bits (HE_WARN_NAMES
  // order), the attached route's sequencing state (as FW_STATE.ROUTE_DYN)
  LIGHTS: 105, ENG_CAUSE: 106, FAIL_INFO: 108, RANDOM: 116, FAIL_ACTIVE: 121, FAIL_N: 9, ASSIST2: 175, TD_SNAP: 177,
  CRASH_WARN: 189, ROUTE_DYN: 190, LEN: 201,
});
/** Helicopter visual block slots (lib.rs `he_vis`, gk_he_visual: getVisualState()). ENG: per engine (2) n1, throttle;
 *  ROTOR: rpm, collective, cyclicX, cyclicY, pedal, omega, tailOmega, coning, tiltLon, tiltLat. */
export const HE_VIS = Object.freeze({
  TIME: 0, AIRSPEED: 1, MACH: 2, ON_GROUND: 3, AOA: 4, AILERON: 5, ELEVATOR: 6, RUDDER: 7, WHEEL_SPEED: 8, CANOPY: 9,
  STABILATOR: 10, VIBRATION: 11, LIGHTS: 12, GEAR_COUNT: 13, GEAR_COMP: 14, ENG: 30, ROTOR: 34, LEN: 44,
});
/** Offsets in the NAV region (route.rs `nav_slot`): lnav.js `out` (NaN while model.nav is null), then the route header. */
export const NAV_SLOT = Object.freeze({
  PRESENT: 0, VALID: 1, INDEX: 2, COUNT: 3, KIND: 4, DIST: 5, BRG: 6, COURSE: 7, XTK: 8, ALONG: 9, LEG_LENGTH: 10,
  TRACK_CMD: 11, ALT: 12, SPEED: 13, PHASE: 14, APP_ARM: 15, RW: 16, HOVER: 17, HX: 18, HZ: 19, H_ALT: 20, REMAINING: 21,
  SEQ: 22, FINISHED: 23, TURN_RADIUS: 24, LEG_SPEED: 25, SPD_MACH: 26, SPD_AUTO: 27,
  // the route (held, else attached): +0 present, +1 version, +2 seq, +3 active, +4 finished
  RT: 28, LEN: 33,
});
/** nav::WpKind / NavPhase / NavCat codes → route.js / lnav.js strings. */
export const WP_KINDS = ['wpt', 'base', 'if', 'faf', 'thr', 'hov'];
export const NAV_PHASES = ['', 'enroute', 'approach', 'final', 'hover', 'done'];
export const NAV_CATEGORIES = ['airliner', 'fighter', 'helicopter'];
/** Route methods (route.rs `call`): name → code. */
export const ROUTE_CALLS = { add: 0, move: 1, remove: 2, setAlt: 3, setDefaultAlt: 4, setSpeed: 5, setDefaultSpeed: 6, directTo: 7,
  directToPoint: 8, setApproach: 9, clearApproach: 10, clear: 11, setPosition: 12, restart: 13 };
/** f64 argument: a number, else NaN (null / undefined = absent). */
const fnum = (v) => (typeof v === 'number' ? v : NaN);
/** Route mirror block (route.rs `mirror`): header length, values per waypoint. */
export const ROUTE_MIRROR = Object.freeze({ HDR: 14, WP: 10, CAP: 128 });
/** assist.rs BACKUP_RUNWAYS (assist.js): a runway end's `backup` flag. */
const BACKUP_NAMES = new Set(['LTFM 16L', 'LTFM 34R', 'LTFM 17R', 'LTFM 35L']);
/** route_load buffer (route.rs `load_slot`): header offsets; then the waypoints × ROUTE_MIRROR.WP. */
export const ROUTE_LOAD = Object.freeze({ VERSION: 0, CATEGORY: 1, DEFAULT_ALT: 2, ACTIVE: 5, FINISHED: 6, SEQ: 7, ORIGIN: 8, P: 10,
  N_USER: 14, N_APP: 15, APP_CAT: 16, RW: 17, FROM: 35, HDR: 39 });
const END_LEN = ROUTE_LOAD.FROM - ROUTE_LOAD.RW;
const NO_ENDS = [];
// Match objects, not slots, across surveys. While an end is absent, its key
// doubles as the route_load id. Weak keys don't retain evicted airfields.
export const OFF_WORLD = 0x80000000;
const offIds = new WeakMap();
let offNext = OFF_WORLD;
export function offWorldId(rw) {
  let id = offIds.get(rw);
  if (id === undefined) {
    offIds.set(rw, (id = offNext));
    offNext = offNext >= 0xfffffffd ? OFF_WORLD : offNext + 1;
  }
  return id;
}

// route.rs read_end. Both a route and the live world use the page's exact
// threshold, glide path and slope, including independently resurveyed ends.
function writeEnd(d, o, r, id) {
  d[o] = id; d[o + 1] = r.x; d[o + 2] = r.z; d[o + 3] = r.course; d[o + 4] = r.dx; d[o + 5] = r.dz;
  d[o + 6] = r.elevation; d[o + 7] = r.length; d[o + 8] = r.width; d[o + 9] = r.aimX; d[o + 10] = r.aimZ;
  d[o + 11] = r.landing === false ? 0 : 1; d[o + 12] = r.px; d[o + 13] = r.pz; d[o + 14] = r.displaced;
  d[o + 15] = BACKUP_NAMES.has(r.name) ? 1 : 0; d[o + 16] = r.gsTan; d[o + 17] = r.slope || 0;
}

// moveGuidance writes through the very same references. Compare to the last
// numeric transfer, without allocating, serialising or touching WASM memory.
// Use Float64Array's conversion even for an incomplete measurement (undefined → NaN).
const sameNumber = (stored, value) => Object.is(stored, +value);
function sameEnd(d, o, r) {
  return sameNumber(d[o + 1], r.x) && sameNumber(d[o + 2], r.z) && sameNumber(d[o + 3], r.course)
    && sameNumber(d[o + 4], r.dx) && sameNumber(d[o + 5], r.dz) && sameNumber(d[o + 6], r.elevation)
    && sameNumber(d[o + 7], r.length) && sameNumber(d[o + 8], r.width) && sameNumber(d[o + 9], r.aimX)
    && sameNumber(d[o + 10], r.aimZ) && d[o + 11] === (r.landing === false ? 0 : 1)
    && sameNumber(d[o + 12], r.px) && sameNumber(d[o + 13], r.pz) && sameNumber(d[o + 14], r.displaced)
    && d[o + 15] === (BACKUP_NAMES.has(r.name) ? 1 : 0) && sameNumber(d[o + 16], r.gsTan) && sameNumber(d[o + 17], r.slope || 0);
}
/** HE_STATE.FLAGS bits. */
export const HE_FLAG = Object.freeze({ ON_GROUND: 1, STALLED: 2, CRASHED: 4, AP_ON: 8, AP_RADAR: 16, LNAV: 32, AFCS: 64, STABILATOR_AUTO: 128 });
/** Event type codes (gokyuzu-fdm events.rs `Ev`), index = code. */
export const EVENT_TYPES = [null, 'warning', 'gear', 'flaps', 'reverser', 'autopilot', 'afterburner', 'stall', 'touchdown', 'takeoff', 'ditch', 'crash', 'failure', 'nav', 'afcs', 'assist'];
/** 'assist' events: code → e.type (events.rs ASSIST_EV_NAMES); assist.rs readout enums → assist.js strings. */
export const ASSIST_EVENTS = ['power', 'overspeed', 'pullUp', 'gear', 'flaps', 'speedbrake', 'atOff', 'approach', 'noRunway', 'goAround',
  'landed', 'hover', 'rotate', 'takeoffPower', 'water', 'obstacle', 'forward'];
export const ASSIST_PHASES = ['ground', 'takeoff', 'initial', 'flight', 'rollout', 'lift', 'hover'];
export const ASSIST_CUES = ['', 'thr', 'rotate', 'gearUp', 'approach', 'lift'];
export const ASSIST_PROTS = ['', 'stall', 'overspeed', 'pullUp', 'terrain', 'sink', 'bank', 'pitch'];
export const ASSIST_STAGES = ['gate', 'in', 'out', 'final', 'rollout', 'slow', 'descend', 'water', 'blocked'];
export const ASSIST_VIAS = Object.freeze(['button', 'gear', 'lever']);
/** Warning names (events.rs `WARN_NAMES`), index = Warn code: warning events' code, bits of FW_STATE.WARNINGS. */
export const WARN_NAMES = ['stall', 'overspeed', 'gear', 'bank', 'sinkRate', 'pullUp', 'engineFail', 'engineFire', 'hydraulic', 'gearUnsafe',
  'lowEnergy', 'alphaFloor', 'togaLock', 'lowSpeed',
  'gearLocked', 'gearAltDown', 'reverserInhibit', 'apUnavailable', 'tailStrike', 'apu', 'rat', 'epu', 'fireHandle',
  'restartUnavailable', 'restartEnvelope', 'relight', 'apuEnvelope', 'noEmergency', 'tailRotor',
  'lowRotor', 'highRotor', 'overtorque', 'vrs', 'lowFuel', 'engine'];
/** HE_STATE.WARNINGS bit i (helicopter.rs `HWARN`). */
export const HE_WARN_NAMES = ['stall', 'overspeed', 'gear', 'bank', 'sinkRate', 'pullUp', 'lowRotor', 'highRotor', 'overtorque', 'vrs',
  'lowFuel', 'engineFail', 'engineFire', 'tailRotor'];
/** The kinds of clouds by number, from 1 (weather.js CLOUD_KINDS). */
export const CLOUD_KINDS = ['parcali', 'kapali', 'yagmur', 'firtina'];
/** helicopter.rs `HAction` order (gk_he_command). */
export const HE_ACTIONS = ['nav', 'autopilot', 'lights', 'canopy', 'sas', 'afcs', 'stabilator', 'emergency', 'fireHandle', 'unlimitedFuel'];
/** fixedwing.rs `Action` order. */
export const FW_ACTIONS = ['emergency', 'fireHandle', 'engineRestart', 'apuStart', 'gearAlternate', 'gear', 'flapsDown', 'flapsUp',
  'speedbrake', 'reverser', 'canopy', 'lights', 'autopilot', 'nav', 'unlimitedFuel', 'refill', 'speedbrakeHold', 'speedbrakeRelease'];
/** failures.rs `Kind` order. */
export const FAIL_KINDS = ['engine', 'engineAll', 'fire', 'hydraulic', 'gear', 'tailRotor'];
/** failures.random.mode codes. */
export const RANDOM_MODES = ['off', 'rare', 'realistic'];
const CAUSES = new Map([['failure', 1], ['flameout', 2], ['fire', 3], ['shutdown', 4]]);
const CAP = { ground: 1, water: 2, onRunway: 4, hitTest: 8, obstacleSpan: 16, obstacleHeight: 32, runways: 64 };

const enc = new TextEncoder();
// JS truthiness → 0/1, absent (undefined / null) → NaN; numbers: absent → NaN
const optBool = (v) => (v === undefined || v === null ? NaN : v ? 1 : 0);
const optNum = (v) => (v === undefined || v === null ? NaN : +v);

export async function loadFdmWasm(source) {
  const spanScratch = { bottom: -Infinity, top: -Infinity };
  const poison = (e) => { if (cur) cur.poisoned = true; return e; };
  let cur = null;                // the model whose call is in progress (world callbacks, hits)
  let ex = null;
  let f64 = null;
  const mem = () => (f64 && f64.buffer === ex.memory.buffer ? f64 : (f64 = new Float64Array(ex.memory.buffer)));
  const imports = {
    gokyuzu_math: {
      gk_sin: Math.sin, gk_cos: Math.cos, gk_tan: Math.tan, gk_asin: Math.asin, gk_acos: Math.acos, gk_atan: Math.atan,
      gk_atan2: Math.atan2, gk_exp: Math.exp, gk_log: Math.log, gk_log2: Math.log2, gk_tanh: Math.tanh, gk_pow: Math.pow,
    },
    // A world callback that throws unwinds through the Rust frames without their cleanup: the core's state is undefined
    // from then on, so the model is marked poisoned (model.poisoned; the hosts drop it) before the error goes on.
    gokyuzu_world: {
      gk_ground: (x, z) => { try { return cur._world.getGroundHeight(x, z); } catch (e) { throw poison(e); } },
      gk_water: (x, z) => { try { return cur._world.isWater(x, z) ? 1 : 0; } catch (e) { throw poison(e); } },
      gk_on_runway: (x, z) => { try { return cur._world.isOnRunway(x, z) ? 1 : 0; } catch (e) { throw poison(e); } },
      // hit objects of the call in progress; slots are reused (no allocation once the array has grown)
      gk_hit: (x, y, z, r) => {
        try { const h = cur._world.hitTest(x, y, z, r); if (!h) return -1; cur._hits[cur._nHits] = h; return cur._nHits++; } catch (e) { throw poison(e); }
      },
      gk_span: (x, z, out) => {
        // (a scratch for the world to fill, both fields: no object per query; the returned one is read, whichever it is)
        let s;
        try { s = cur._world.getObstacleSpan(x, z, spanScratch); } catch (e) { throw poison(e); }
        if (!s) return 0;
        const m = mem(); m[out >> 3] = s.bottom; m[(out >> 3) + 1] = s.top;
        return 1;
      },
      gk_obstacle_height: (x, z) => { try { return cur._world.getObstacleHeight(x, z); } catch (e) { throw poison(e); } },
    },
  };
  const mod = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  // JSON omits nearby runways. Without both exports a route attached before reset can keep a stale end id.
  const exports = WebAssembly.Module.exports(mod);
  for (const name of ['gk_fw_set_world_ends', 'gk_fw_route_search', 'gk_fw_stores']) {
    if (!exports.some(e => e.name === name && e.kind === 'function')) throw new Error(`gokyuzu-wasm: missing function ${name}`);
  }
  ex = (await WebAssembly.instantiate(mod, imports)).exports;

  function withBytes(str, fn) {
    if (str == null || str === '') return fn(0, 0);
    const b = enc.encode(str);
    const p = ex.gk_alloc(b.length);
    new Uint8Array(ex.memory.buffer, p, b.length).set(b);
    try { return fn(p, b.length); } finally { ex.gk_free(p, b.length); }
  }

  /** Exports of one model kind: `gk_<prefix>_<name>` → f.name. */
  const table = (prefix) => {
    const f = {};
    for (const k of Object.keys(ex)) if (k.startsWith(`gk_${prefix}_`)) f[k.slice(prefix.length + 4)] = ex[k];
    return f;
  };
  const FW = table('fw'), HE = table('he');

  class WasmModel {
    constructor(f, S, actions, spec, { seed = (Date.now() ^ 0x9e3779b9) >>> 0, contacts } = {}) {
      this._f = f; this._S = S; this._actions = actions;
      this.poisoned = false;   // (a world callback threw through the core: see gokyuzu_world)
      // rig contacts: { name, kind, position } (worker-host.js sends the same plain copy); none = spec.contacts
      const c = contacts && contacts.length ? JSON.stringify(contacts.map((k) => {
        const p = k.position || k;
        return { name: k.name, kind: k.kind, position: { x: p.x, y: p.y, z: p.z } };
      })) : '';
      this.h = withBytes(JSON.stringify(spec), (p, n) => withBytes(c, (cp, cn) => f.new(p, n, cp, cn, seed >>> 0)));
      if (!this.h) throw new Error('gokyuzu-wasm: invalid spec');
      this._world = null;
      this._state = null;
      this._hits = [];
      this._nHits = 0;
      /** The object world.hitTest returned for the crash (JS: crashReason's obstacle); kept until reset. */
      this.crashHit = null;
      this._rand = new Float64Array(5);
    }
    /** Float64Array view of the state block (cached; re-created only after the WASM memory grew). */
    get state() {
      if (!this._state || this._state.buffer !== ex.memory.buffer) {
        const p = this._f.state_ptr(this.h) >> 3;
        this._state = mem().subarray(p, p + this._S.LEN);
      }
      return this._state;
    }
    /** Fixed wing supplies live numeric ends. Helicopters use the JSON ABI. */
    setWorld(w, rows) {
      this._check();
      let caps = 0;
      if (w) {
        if (w.getGroundHeight) caps |= CAP.ground;
        if (w.isWater) caps |= CAP.water;
        if (w.isOnRunway) caps |= CAP.onRunway;
        if (w.hitTest) caps |= CAP.hitTest;
        if (w.getObstacleSpan) caps |= CAP.obstacleSpan;
        if (w.getObstacleHeight) caps |= CAP.obstacleHeight;
        if (w.runways) caps |= CAP.runways;
      }
      if (rows) {
        const p = rows.length ? ex.gk_alloc(rows.byteLength) : 0;
        try {
          if (p) mem().set(rows, p >> 3);
          this._f.set_world_ends(this.h, w ? 1 : 0, caps, p, rows.length);
        } finally { if (p) ex.gk_free(p, rows.byteLength); }
      } else {
        withBytes(w && w.runways ? JSON.stringify(w.runways) : '', (p, n) => this._f.set_world(this.h, w ? 1 : 0, caps, p, n));
      }
      this._world = w || null;
    }
    _check() { if (!this.h) throw new Error('gokyuzu-wasm: model disposed'); }
    /** Enter a call: one model call at a time (a world callback must not call into a model again). */
    _enter(world) {
      this._check();
      if (cur) throw new Error('gokyuzu-wasm: re-entrant call (a world callback called a model)');
      if (this._autoWorld) this.syncWorld(world);
      else if (world !== undefined && world !== this._world) this.setWorld(world);
      cur = this; this._nHits = 0;
    }
    _leave() {
      cur = null;
      const s = this.state;
      if (this.crashHit === null && !Number.isNaN(s[this._S.CRASH_HIT])) this.crashHit = this._hits[s[this._S.CRASH_HIT]] ?? null;
      this._hits.fill(null, 0, this._nHits);
    }
    _resetFw(start, o, world) {
      o = o || {};
      this._enter(world);
      try {
        this.crashHit = null;
        this._f.reset(this.h, optNum(start.x), optNum(start.z), optNum(start.heading), optNum(start.altitude), optNum(start.speed),
          optNum(o.mass), optNum(o.fuel), optNum(o.flapIndex), optBool(o.gearDown), optNum(o.throttle), optNum(o.verticalSpeed),
          optBool(o.approach), optNum(o.bank), optBool(o.parkingBrake), optBool(o.atStand));
        // Optional extension: a stale core must fail the restore, never silently lose the saved motion.
        if (Number.isFinite(start.altitude) && o.motion) this._f.motion(this.h, ...o.motion);
      } finally { this._leave(); }
    }
    step(dt, i, world) {
      i = i || {};
      this._enter(world);
      let lever;
      try { lever = this._f.step(this.h, dt, i.pitch ?? 0, i.roll ?? 0, i.yaw ?? 0, i.throttle ?? 0, i.brake ?? 0); } finally { this._leave(); }
      // helicopter: the model writes the lever back into the input (helicopter.js `inp.throttle = v`)
      if (lever !== undefined && lever !== (i.throttle ?? 0)) i.throttle = lever;
    }
    /** Model.command(action): true / false / undefined like the JS. */
    command(action, fraction = 1) {
      const k = this._actions.indexOf(action);
      const apron = action === 'ground' && this._actions === FW_ACTIONS;
      if (k < 0 && !apron && this._actions === FW_ACTIONS) return undefined;   // (the helicopter's default branch handles unknown actions)
      this._enter();
      let r;
      try {
        if (apron) {
          const op = fraction?.op === 'starter' ? 6 : ['brake', 'engines', 'tow', 'fuel', 'zfw'].indexOf(fraction?.op);
          const bend = op === 2 ? fraction.curvature ?? 0 : 0;
          r = op >= 0 && Number.isFinite(fraction.value) && Number.isFinite(bend) && this._f.ground
            ? this._f.ground(this.h, bend ? 5 : op, fraction.value, bend) : 0;
        } else if (action === 'refill' && this._actions === FW_ACTIONS && fraction !== 1) {
          r = Number.isFinite(fraction) && this._f.refill ? this._f.refill(this.h, fraction) : 0;
        } else r = this._f.command(this.h, k < 0 ? 255 : k);
      } finally { this._leave(); }
      return r === 1 ? true : r === 0 ? false : undefined;
    }
    /** failures.inject(kind, opts) → boolean. */
    inject(kind, o) {
      o = o || {};
      const k = FAIL_KINDS.indexOf(kind);
      if (k < 0) return false;
      const num = (v) => (typeof v === 'number' ? v : NaN);
      const cause = o.cause ? CAUSES.get(o.cause) ?? 5 : 0;
      this._enter();
      try {
        return withBytes(o.systems ? String(o.systems) : '', (sp, sn) => withBytes(o.which || '', (wp, wn) => withBytes(o.mode || '', (mp, mn) =>
          this._f.inject(this.h, k, num(o.index), optBool(o.restartable), cause, num(o.delay), optBool(o.alternate), o.random ? 1 : 0, sp, sn, wp, wn, mp, mn) === 1)));
      } finally { this._leave(); }
    }
    /** failures.clear(kind): undefined / null = all, an unknown kind = nothing (like the JS). */
    clear(kind) {
      let k = 255;
      if (kind !== undefined && kind !== null) { k = FAIL_KINDS.indexOf(kind); if (k < 0) return; }
      this._enter();
      try { this._f.clear(this.h, k); } finally { this._leave(); }
    }
    /** failures.has(kind). */
    has(kind) { this._check(); const k = FAIL_KINDS.indexOf(kind); return k >= 0 && (this._f.failures_active(this.h) & (1 << k)) !== 0; }
    /** Bit mask of the active failures (bit k = FAIL_KINDS[k]). */
    get activeMask() { this._check(); return this._f.failures_active(this.h); }
    /** failures.random: { mode, suspended, source, count, elapsed } (allocates: not for per-frame use). */
    get random() {
      this._check();
      const p = ex.gk_alloc(40);
      try { this._f.random_get(this.h, p); this._rand.set(mem().subarray(p >> 3, (p >> 3) + 5)); } finally { ex.gk_free(p, 40); }
      const r = this._rand;
      return { mode: RANDOM_MODES[r[0]], suspended: r[1] === 1, source: r[2] === 1 ? 'manual' : 'auto', count: r[3], elapsed: r[4] };
    }
    /** failures.random writes: { mode?, suspended?, source? } (absent = unchanged). */
    setRandom({ mode, suspended, source } = {}) {
      this._check();
      this._f.random_set(this.h, mode === undefined ? -1 : RANDOM_MODES.indexOf(mode), suspended === undefined ? -1 : suspended ? 1 : 0,
        source === undefined ? -1 : source === 'manual' ? 1 : 0);
    }
    /** failures.random.seed(n). */
    seedRandom(n) { this._check(); this._f.random_seed(this.h, n >>> 0); }
    /** The game host's failure settings (failures.js _readHost); null = no game host. */
    setRandomHost(host) {
      this._check();
      if (!host) this._f.random_host(this.h, 0, 0, 0);
      else this._f.random_host(this.h, 1, Math.max(0, RANDOM_MODES.indexOf(host.mode)), host.hold ? 1 : 0);
    }
    /** Events of the last call: count, dropped (buffer overflow), `eventAt(i)` → Float64Array [type, code, a0..a5] view. */
    get eventCount() { this._check(); return this._f.events_len(this.h); }
    get eventsDropped() { this._check(); return this._f.events_dropped(this.h); }
    /** Autopilot target writes (commands.js apTargets); undefined / null leaves a target alone. Fixed wing only. */
    apSet(altitude, heading, speed) { this._check(); this._f.ap_set(this.h, optNum(altitude), optNum(heading), optNum(speed)); }
    /** `pendingThrottle = null` (input.js adopted the lever sync request; PENDING_THROTTLE slot). */
    clearPendingThrottle() { this._check(); this._f.clear_pending_throttle(this.h); }
    /** createRoute() for this model (route.env from the bound world; bounds { minX, maxX, minZ, maxZ } or null);
     *  firstId: the id the next waypoint gets (route.js `nextId`). Replaces a detached route. */
    newRoute(firstId, bounds = null) {
      this._enter();
      try { this._f.route_new(this.h, firstId >>> 0, bounds ? 1 : 0, fnum(bounds && bounds.minX), fnum(bounds && bounds.maxX), fnum(bounds && bounds.minZ), fnum(bounds && bounds.maxZ)); }
      finally { this._leave(); }
    }
    /** The runway data setApproach indexes (runways.json; null = the bound world's runways): the map's runways, which
     *  a helicopter's world does not carry. */
    setRouteRunways(runways) { this._check(); withBytes(runways ? JSON.stringify(runways) : '', (p, n) => this._f.route_runways(this.h, p, n)); }
    /** model.setRoute(route) (true) / setRoute(null) (false: the route stays, detached, for the map's edits). */
    setRoute(on) { this._enter(); try { this._f.set_route(this.h, on ? 1 : 0); } finally { this._leave(); } }
    /** A Route method by name (ROUTE_CALLS); null / undefined arguments → NaN. Returns the JS value: a waypoint id,
     *  true / false, or null. setApproach(runwayEndIndex, category) takes the index into setRouteRunways' ends, else the
     *  bound world's. The NAV block's RW and the mirror's approach id are the end's id: that index, or after routeLoad
     *  the id its endId gave (>= 2^31 for an end outside the world). `add(x, z, index, alt)`: a
     *  null index appends (route.js inserts at 0 for an explicit null), so pass undefined / null for "append" only. */
    routeCall(name, a0, a1, a2, a3) {
      const code = ROUTE_CALLS[name];
      if (code === undefined) throw new Error(`gokyuzu-wasm: unknown route method ${name}`);
      const arg = (x) => (typeof x === 'string' ? NAV_CATEGORIES.indexOf(x) : fnum(x));
      this._enter();
      let v;
      try { v = this._f.route_call(this.h, code, arg(a0), arg(a1), arg(a2), arg(a3)); } finally { this._leave(); }
      if (Number.isNaN(v)) return null;
      if (name === 'setApproach' && this._f.route_search) this._syncSearch(this._order[a0], a0);
      if (name === 'add' || name === 'directToPoint') return v;
      return name === 'setApproach' ? true : v === 1;
    }
    /** The route's waypoints (mirror block, refreshed now): { count, header: Float64Array, wp(i): Float64Array } or null.
     *  The views are valid until the next model call (a route edit can grow memory; the next routeMirror() overwrites
     *  them): copy what you keep. header[0] > count when the route is longer than ROUTE_MIRROR.CAP. */
    routeMirror() {
      this._check();
      if (this._autoWorld) this.syncWorld();
      const n = this._f.route_mirror(this.h);
      if (n < 0) return null;
      const p = this._f.route_mirror_ptr(this.h) >> 3, M = ROUTE_MIRROR, m = mem();
      return { count: n, header: m.subarray(p, p + M.HDR), wp: (i) => m.subarray(p + M.HDR + i * M.WP, p + M.HDR + (i + 1) * M.WP) };
    }
    /** The page's Route (src/nav/route.js object) into the model as it stands: into the attached route, else the
     *  held one (attach it with setRoute(true)). endId(rw): the runway end's index in the bound world's ends, or for an
     *  missing end, offWorldId(rw). A fixed-wing host's private high id (2^31 .. 2^32-2) is resolved through
     *  that same allocator so an independent sequence cannot name a different runway after a survey refresh.
     *  -1 still reads as "not there" (u32::MAX, one id for all such ends). Not per frame: call it when the route changed. */
    routeLoad(route, endId) {
      this._check();
      // endId already addresses the new survey. Finish remapping the old
      // route first, so the next step cannot remap a newly loaded id twice.
      if (this._autoWorld) this.syncWorld();
      const L = ROUTE_LOAD, W = ROUTE_MIRROR.WP, A = route.approach, user = route.user, pts = A ? A.points : [];
      const nu = user.length, n = L.HDR + (nu + pts.length) * W;
      const d = new Float64Array(n);
      const cat = (c) => Math.max(0, NAV_CATEGORIES.indexOf(c));
      d[L.VERSION] = route.version; d[L.CATEGORY] = cat(route.category);
      d[L.DEFAULT_ALT] = fnum(route.defaultAlt); d[L.DEFAULT_ALT + 1] = fnum(route.defaultSpd); d[L.DEFAULT_ALT + 2] = fnum(route.defaultMach);
      d[L.ACTIVE] = route.active; d[L.FINISHED] = route.finished ? 1 : 0; d[L.SEQ] = route.seq;
      d[L.ORIGIN] = route.origin.x; d[L.ORIGIN + 1] = route.origin.z;
      d[L.P] = route.px; d[L.P + 1] = route.pz; d[L.P + 2] = route.ptrack; d[L.P + 3] = route.pValid ? 1 : 0;
      d[L.N_USER] = nu; d[L.N_APP] = A ? pts.length : -1; d[L.APP_CAT] = A ? cat(A.category) : NaN;
      let id = -1;
      if (A) {
        const r = A.rw;
        id = endId(r);
        // A resumed plan can hold an independent survey of the same named
        // end. The search addresses the world, NAV follows the plan's object.
        if (this._f.route_search && ((id >= OFF_WORLD && id < 0xffffffff) ||
            (this._order[id] && this._order[id] !== r))) id = offWorldId(r);
        writeEnd(d, L.RW, r, id);
        const f = A.from;
        if (f) d.set([1, f.x, f.z, fnum(f.track)], L.FROM);
      }
      const wp = (w, i) => {
        d.set([w.id, w.x, w.z, fnum(w.alt), fnum(w.spd), fnum(w.mach), Math.max(0, WP_KINDS.indexOf(w.kind)), w.fixedAlt ? 1 : 0,
          w.fixedSpd ? 1 : 0, w.hover ? 1 : 0], L.HDR + i * W);
      };
      user.forEach(wp);
      pts.forEach((w, k) => wp(w, nu + k));
      const p = ex.gk_alloc(n * 8);
      try {
        mem().set(d, p >> 3);
        if (this._f.route_load(this.h, p, n) !== 1) throw new Error('gokyuzu-wasm: route_load refused the route');
        if (A && this._f.route_search) this._syncSearch(A.rw, id);
      } finally { ex.gk_free(p, n * 8); }
    }
    /** engageNav() ("Rotayı uç"). */
    engageNav() { this._enter(); try { return this._f.engage_nav(this.h) === 1; } finally { this._leave(); } }
    /** model.setWeather(n): n = weather.js normalizeWeather() settings (numbers and `clouds`), or null = off. */
    setWeather(n) {
      this._enter();
      try {
        if (!n) return void this._f.set_weather(this.h, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        const c = n.clouds, k = c ? c.keepClear.length * 4 : 0, p = k ? ex.gk_alloc(k * 8) : 0;
        try {
          if (k) c.keepClear.forEach((q, i) => mem().set([q.x, q.z, q.r, q.y], (p >> 3) + i * 4));
          this._f.set_weather(this.h, 1, n.windFromDeg, n.windKt, n.gustKt, n.turbulence, n.oatDevC, n.seed, c ? CLOUD_KINDS.indexOf(c.kind) + 1 : 0, c ? c.seed : 0, c ? c.share : 0, p, k);
        } finally { if (k) ex.gk_free(p, k * 8); }
      } finally { this._leave(); }
    }
    /** model.setAssist(on): the layer is created on first use; true once the layer exists, also after setAssist(false) (JS returns the layer or null). */
    setAssist(on) { this._enter(); try { return this._f.set_assist(this.h, on ? 1 : 0) === 1; } finally { this._leave(); } }
    /** assist.requestApproach(want) / cancelApproach(silent). want: ids of the runway ends asked for (fixed wing), or null. */
    requestApproach(want = null) {
      const n = want ? want.length : 0;
      this._enter();
      try {
        if (!n) return this._f.assist_request_approach(this.h, 0, 0) === 1;
        const p = ex.gk_alloc(n * 8);
        try { mem().set(want, p >> 3); return this._f.assist_request_approach(this.h, p, n) === 1; } finally { ex.gk_free(p, n * 8); }
      } finally { this._leave(); }
    }
    cancelApproach(silent = false) { this._enter(); try { this._f.assist_cancel_approach(this.h, silent ? 1 : 0); } finally { this._leave(); } }
    eventAt(i) { const p = (this._f.events_ptr(this.h) >> 3) + i * 8; return mem().subarray(p, p + 8); }
    dispose() { if (this.h) { this._f.free(this.h); this.h = 0; this._state = null; } }
  }

  class FixedWingWasm extends WasmModel {
    constructor(spec, opts) {
      super(FW, FW_STATE, FW_ACTIONS, spec, opts);
      // wasm-model.js calls syncWorld itself before binding route / assist ids.
      this._autoWorld = !opts?.manualWorld;
      this._runways = null;
      this._live = NO_ENDS;
      this._rows = new Float64Array(0);
      this._order = [];
      this._searchNames = new Map();
    }
    setStores(delta, curve, tanks = 0) {
      this._enter();
      try {
        const bytes = curve.length * 8, p = ex.gk_alloc(bytes);
        try {
          mem().set(curve, p >> 3);
          return !!this._f.stores(this.h, delta, p, curve.length, tanks);
        } finally { ex.gk_free(p, bytes); }
      } finally { this._leave(); }
    }
    // Only an attached or held approach needs its name across eviction. A
    // new object of that name is searchable, without changing the NAV end.
    _syncSearch(rw, id) {
      if (rw && id >= 0) this._searchNames.set(id >= OFF_WORLD ? id : offWorldId(rw), rw.name);
      for (const [key, name] of this._searchNames) {
        const slot = this._order.findIndex(e => e.name === name);
        if (!this._f.route_search(this.h, key, slot)) this._searchNames.delete(key);
      }
    }
    /** A stable snapshot of the slots used by the core, renewed only on a world or survey change. */
    syncWorld(w = this._world) {
      const ends = this._live;
      if (this._world === w && this._runways === (w && w.runways) && this._order.length === ends.length) {
        let i = 0;
        while (i < ends.length && this._order[i] === ends[i] && sameEnd(this._rows, i * END_LEN, ends[i])) i++;
        if (i === ends.length) return this._order;
      }
      this.setWorld(w);
      return this._order;
    }
    setWorld(w) {
      const runways = w && w.runways, ends = runways ? runwayEnds(runways) : NO_ENDS;
      const n = ends.length * END_LEN;
      if (this._rows.length !== n) this._rows = new Float64Array(n);
      for (let i = 0; i < ends.length; i++) writeEnd(this._rows, i * END_LEN, ends[i], offWorldId(ends[i]));
      super.setWorld(w, this._rows);
      this._runways = runways;
      this._live = ends;
      this._order = ends.slice();
      if (this._searchNames.size) this._syncSearch();
    }
    reset(start, o, world) { this._resetFw(start, o, world); }
    /** Long-haul saves only. An older core cannot report the pilot's NAV selection. */
    navTargetState() {
      this._check();
      if (!this._f.nav_target_state) return null;
      const p = ex.gk_alloc(64);
      try {
        this._f.nav_target_state(this.h, p);
        const s = mem().subarray(p >> 3, (p >> 3) + 8);
        return { navId: s[0], navSeq: s[1], navVer: s[2], navAlt: s[3], navSpeed: s[4], navMach: s[5],
          navAuto: s[6] === 1, hold: s[6] === 2, speedSelected: !Number.isNaN(s[7]), speedRequest: s[7] };
      } finally { ex.gk_free(p, 64); }
    }
    restoreNavTargets(altitude, speed, request, lever) {
      this._check();
      return this._f.restore_nav_targets?.(this.h, altitude, speed, optNum(request), lever) === 1;
    }
    /** getVisualState() → Float64Array view of the visual block (FW_VIS). Valid until the next call
     *  that can grow the memory; the call has the JS model's side effects (wheelSpeed decays per call). */
    visual() {
      this._check();
      const p = this._f.visual(this.h) >> 3;   // (the block lives in the handle: its address does not change)
      if (!this._vis || this._vis.buffer !== ex.memory.buffer) this._vis = mem().subarray(p, p + FW_VIS.LEN);
      return this._vis;
    }
  }

  class HelicopterWasm extends WasmModel {
    constructor(spec, opts) { super(HE, HE_STATE, HE_ACTIONS, spec, opts); }
    /** reset({ x, z, heading, altitude?, speed }): absent / non-number = NaN; the core falls back to 0 (helicopter.js
     *  `|| 0`), altitude absent = on the ground. */
    reset(start, world) {
      this._enter(world);
      try {
        this.crashHit = null;
        this._f.reset(this.h, optNum(start.x), optNum(start.z), optNum(start.heading), optNum(start.altitude), optNum(start.speed));
      } finally { this._leave(); }
    }
    setMass(kg) { this._enter(); try { this._f.set_mass(this.h, kg); } finally { this._leave(); } }
    /** failEngine(i, failed): i an integer engine index, or 'both' (engineAll). */
    failEngine(i, failed = true) {
      this._enter();
      try { this._f.fail_engine(this.h, i === 'both' ? NaN : Number.isInteger(i) ? i : 0, failed ? 1 : 0); } finally { this._leave(); }
    }
    /** getVisualState() → Float64Array view of the visual block (HE_VIS); no side effects on the model. */
    visual() {
      this._check();
      const p = this._f.visual(this.h) >> 3;
      if (!this._vis || this._vis.buffer !== ex.memory.buffer) this._vis = mem().subarray(p, p + HE_VIS.LEN);
      return this._vis;
    }
  }

  return {
    exports: ex,
    createFixedWing: (spec, opts) => new FixedWingWasm(spec, opts),
    createHelicopter: (spec, opts) => new HelicopterWasm(spec, opts),
  };
}

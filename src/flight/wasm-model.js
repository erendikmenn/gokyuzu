// WASM flight model behind ?fdm=wasm (docs/arch/rust-core.md "Game-side adapter"): the Rust core
// (rust/gokyuzu-wasm, built with --features host-math, bit-exact with src/flight) wrapped in the FixedWingModel
// interface the sim hosts use (src/sim: publisher, commands, host / worker-core). Not a new host: the in-thread and
// the worker host take it unchanged.
//
//   const fdm = await loadFdmWasm(moduleOrBytes)                 // rust/gokyuzu-wasm/js/fdm-wasm.mjs
//   const m = createWasmFixedWing(fdm, spec, { contacts, failureSeed })
//   m.reset(start, world, opts); m.step(dt, input, world)        // as FixedWingModel
//
// Reads: the model is a plain object whose own keys are a JS model's, in the same order (a template FixedWingModel is
// built once per instance for that: the publisher's shapes are the key order, and it differs per aircraft). After
// every call the values the WASM state block carries are copied into those properties (position / quaternion /
// velocity / angularVelocity stay the same THREE objects). Keys the state block does not carry yet keep the template's
// initial values: tests/sim-wasm.test.mjs lists them (MISSING) and the next steps fill them in.
import { createFixedWingModel } from './fixedwing.js';
import { runwayEnds } from './fixedwing-autopilot.js';
import { FW_STATE as S, FW_FLAG, FW_FLAG2, FW_VIS as V, WARN_NAMES, ATHR_MODES, CONTROL_LAWS, APU_STATES, VSPEED_KEYS,
  FAIL_INFO_KEYS, ENG2_KEYS } from '../../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

const LAT = ['HDG', 'NAV', 'LOC'], VERT = ['ALT', 'CLB', 'DES', 'G/S'];
// autopilot.rs ApMode codes: 0 = '', 1 + lateral * 8 + vertical * 2 + app, 100 LAND / 101 FLARE / 102 ROLLOUT
const AP_MODES = [''];
for (let k = 0; k < 24; k++) AP_MODES.push(`${LAT[k >> 3]} ${VERT[(k >> 1) & 3]}${k & 1 ? ' APP' : ''}`);
AP_MODES[100] = 'LAND'; AP_MODES[101] = 'FLARE'; AP_MODES[102] = 'ROLLOUT';
/** autopilot.rs ApMode code → fixedwing-autopilot.js A.mode string (no allocation: a table). */
export function apModeName(c) { return AP_MODES[c] ?? ''; }

/** A part of the JS model the WASM model does not drive yet: any call throws instead of answering for a model that is
 *  not flying (the template's own objects would accept a failure injection and report it). */
function notWired(what) { return () => { throw new Error(`wasm-model: ${what} is not wired to the WASM core yet`); }; }

// root number fields copied from the state block as they are
const NUM = [
  ['airspeed', S.AIRSPEED], ['ias', S.IAS], ['mach', S.MACH], ['altitude', S.ALTITUDE], ['agl', S.AGL], ['heading', S.HEADING],
  ['pitch', S.PITCH], ['roll', S.ROLL], ['verticalSpeed', S.VS], ['gForce', S.G], ['aoa', S.AOA], ['sideslip', S.SIDESLIP],
  ['throttle', S.THROTTLE], ['groundSpeed', S.GROUND_SPEED], ['buffet', S.BUFFET], ['aileron', S.AILERON], ['elevator', S.ELEVATOR],
  ['rudder', S.RUDDER], ['trim', S.TRIM], ['gear', S.GEAR], ['flaps', S.FLAPS], ['flapsIndex', S.FLAPS_INDEX], ['slats', S.SLATS],
  ['spoilers', S.SPOILERS], ['speedbrake', S.SPEEDBRAKE], ['reverser', S.REVERSER], ['brakes', S.BRAKES], ['fuel', S.FUEL],
  ['mass', S.MASS], ['canopy', S.CANOPY],
];
const FLAG = [['onGround', FW_FLAG.ON_GROUND], ['stalled', FW_FLAG.STALLED], ['crashed', FW_FLAG.CRASHED],
  ['gearHandleDown', FW_FLAG.GEAR_HANDLE_DOWN], ['parkingBrake', FW_FLAG.PARKING_BRAKE]];
const FLAG2 = [['ditched', FW_FLAG2.DITCHED], ['tailStrike', FW_FLAG2.TAIL_STRIKE], ['rat', FW_FLAG2.RAT], ['epu', FW_FLAG2.EPU]];
// failInfo slots that are numbers (the rest are booleans)
const INFO_NUM = new Set(['fireIndex', 'glideKt']);
// visual block → VisualState numbers
const VIS_NUM = [['time', V.TIME], ['airspeed', V.AIRSPEED], ['mach', V.MACH], ['aoa', V.AOA], ['aileron', V.AILERON],
  ['elevator', V.ELEVATOR], ['rudder', V.RUDDER], ['flaps', V.FLAPS], ['slats', V.SLATS], ['spoilers', V.SPOILERS],
  ['speedbrake', V.SPEEDBRAKE], ['gear', V.GEAR], ['wheelSpeed', V.WHEEL_SPEED], ['canopy', V.CANOPY], ['buffet', V.BUFFET]];
const VIS_LIGHTS = ['nav', 'strobe', 'beacon', 'landing', 'taxi'];
const VIS_ENG = ['n1', 'throttle', 'afterburner', 'nozzle', 'reverser'];

const hidden = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: false, configurable: true });

export class WasmFixedWing {
  constructor(fdm, spec, { contacts, failureSeed } = {}) {
    const tpl = createFixedWingModel(spec, { contacts, failureSeed });
    const w = fdm.createFixedWing(spec, Number.isFinite(failureSeed) ? { seed: failureSeed, contacts } : { contacts });
    hidden(this, '_w', w);
    hidden(this, '_tpl', tpl);
    hidden(this, '_listeners', new Map());
    hidden(this, '_world', null);
    hidden(this, '_ends', []);
    hidden(this, '_pending', null);
    hidden(this, '_vsGreenDot', false);   // vSpeeds.greenDot: the JS model adds it at the first reset / step
    // autobrake codes (fixedwing.rs ab_code): 0 '', 1 'RTO', 2 + i decel key i, 1000 'MED', 1001 the landing key
    const ab = spec.autobrake || {};
    hidden(this, '_abNames', ['', 'RTO', ...Object.keys(ab.decel || {})]);
    hidden(this, '_abLanding', ab.landing ?? 'MED');
    // getVisualState(): the template's VisualState object, copied (key order; steer is added at the first call, as in JS)
    hidden(this, '_visual', structuredClone(tpl._visual));
    // the JS model's keys, in its order; objects the state block fills get their own copies (same key order)
    for (const k of Object.keys(tpl)) {
      if (k === 'pendingThrottle') {
        // commands.js / the input sync write `pendingThrottle = null` (adopted): clear it in the core too
        Object.defineProperty(this, k, { enumerable: true, configurable: true, get: () => this._pending,
          // (only the adoption is a write the hosts make: a number is ignored, as the core owns the request)
          set: (v) => { if (v === null || v === undefined) { this._w.clearPendingThrottle(); this._pending = null; } } });
        continue;
      }
      this[k] = tpl[k];
    }
    // the template's failure manager would accept injections the core never sees: until the adapter wires them
    // (step 3), a façade with the same shape (the published groups read `active` / `random`) that refuses changes
    const tf = tpl.failures;
    this.failures = { active: new Map(), random: tf.random, supports: (kind) => tf.supports(kind),
      inject: notWired('failures.inject'), clear: notWired('failures.clear'), setRandom: notWired('failures.setRandom') };
    this.warnings = { ...tpl.warnings };
    // autopilot targets written by commands.js (apTargets) are not passed to the core yet: refuse them (step 3)
    const ap = { ...tpl.autopilot };
    hidden(this, '_ap', { altitude: 0, heading: 0, speed: 0 });
    for (const k of ['altitude', 'heading', 'speed']) {
      Object.defineProperty(ap, k, { enumerable: true, configurable: true, get: () => this._ap[k], set: notWired(`autopilot.${k} =`) });
    }
    this.autopilot = ap;
    this.engines = tpl.engines.map((e) => ({ ...e }));
    if (tpl.tvc) this.tvc = { ...tpl.tvc };
    this.vSpeeds = { ...tpl.vSpeeds };
    if (tpl.hydraulics) this.hydraulics = { ...tpl.hydraulics };
    if (tpl.failInfo) this.failInfo = { ...tpl.failInfo };
    // sys: the publisher's DERIVED.reverserCmd reads sys.reverserCmd (the core fills that one field; the rest of the
    // template's sys is the initial state and is not read by the hosts)
    this.sys = { ...tpl.sys };
    hidden(this, '_hydKeys', this.hydraulics ? Object.keys(this.hydraulics) : []);
    hidden(this, '_warnKeys', Object.keys(this.warnings).map((k) => {
      const i = WARN_NAMES.indexOf(k);
      if (i < 0) throw new Error(`wasm-model: warning ${k} has no WARNINGS bit`);
      return [k, 1 << i];
    }));
    this._pull();
  }

  /** Copy the state block into the JS-shaped properties (after every call into the core). */
  _pull() {
    const s = this._w.state;
    this.position.set(s[S.POS], s[S.POS + 1], s[S.POS + 2]);
    this.quaternion.set(s[S.QUAT], s[S.QUAT + 1], s[S.QUAT + 2], s[S.QUAT + 3]);
    this.velocity.set(s[S.VEL], s[S.VEL + 1], s[S.VEL + 2]);
    this.angularVelocity.set(s[S.OMEGA], s[S.OMEGA + 1], s[S.OMEGA + 2]);
    for (let i = 0; i < NUM.length; i++) this[NUM[i][0]] = s[NUM[i][1]];
    const fl = s[S.FLAGS];
    for (let i = 0; i < FLAG.length; i++) this[FLAG[i][0]] = (fl & FLAG[i][1]) !== 0;
    this.flapsLabel = this.spec.flapDetents[s[S.FLAPS_LABEL]].label;   // (the core's detent index of the label)
    const wm = s[S.WARNINGS];
    for (const [k, bit] of this._warnKeys) this.warnings[k] = (wm & bit) !== 0;
    const A = this.autopilot;
    A.on = (fl & FW_FLAG.AP_ON) !== 0;
    this._ap.altitude = s[S.AP_ALTITUDE]; this._ap.heading = s[S.AP_HEADING]; this._ap.speed = s[S.AP_SPEED];
    A.mode = apModeName(s[S.AP_MODE]); A.athr = (fl & FW_FLAG.ATHR) !== 0; A.lnav = (fl & FW_FLAG.LNAV) !== 0;
    // the core's id of the runway end (runway_ends_from_json over the bound world's runways: same order and skips as
    // runwayEnds). Open (adapter step 5): a route approach to an end set with setRouteRunways indexes that table, and
    // an end the world does not know (u32::MAX) carries the route approach's own name in JS
    const ar = s[S.AP_APPROACH_RUNWAY];
    A.approachRunway = ar >= 0 && this._ends[ar] ? this._ends[ar].name : null;
    const n = Math.min(s[S.ENG_COUNT], this.engines.length);
    for (let i = 0; i < n; i++) { this.engines[i].n1 = s[S.ENG + 2 * i]; this.engines[i].thrust = s[S.ENG + 2 * i + 1]; }
    if (this.tvc) this.tvc.pitch = s[S.TVC_PITCH];
    const pt = s[S.PENDING_THROTTLE];
    this._pending = Number.isNaN(pt) ? null : pt;
    // ---- state v2
    const f2 = s[S.FLAGS2];
    for (let i = 0; i < FLAG2.length; i++) this[FLAG2[i][0]] = (f2 & FLAG2[i][1]) !== 0;
    this.sys.reverserCmd = (f2 & FW_FLAG2.REVERSER_CMD) !== 0;
    const abc = s[S.AUTOBRAKE];
    this.autobrake = abc === 1000 ? 'MED' : abc === 1001 ? this._abLanding : (this._abNames[abc] ?? '');
    this.athrMode = ATHR_MODES[s[S.ATHR_MODE]];
    this.controlLaw = CONTROL_LAWS[s[S.CONTROL_LAW]];
    this.apu = APU_STATES[s[S.APU]];
    if (this.hydraulics) { const hb = s[S.HYD]; for (let i = 0; i < this._hydKeys.length; i++) this.hydraulics[this._hydKeys[i]] = (hb & (1 << i)) !== 0; }
    const v = this.vSpeeds;
    for (let i = 0; i < 11; i++) v[VSPEED_KEYS[i]] = s[S.VSPEEDS + i];
    if (this._vsGreenDot) v.greenDot = s[S.VSPEEDS + 11];
    if (this.failInfo) {
      const fi = this.failInfo;
      for (let i = 0; i < FAIL_INFO_KEYS.length; i++) { const k = FAIL_INFO_KEYS[i], x = s[S.FAIL_INFO + i]; fi[k] = INFO_NUM.has(k) ? x : x !== 0; }
    }
    for (let i = 0; i < n; i++) {
      const e = this.engines[i], o = S.ENG2 + S.ENG2_N * i;
      e.afterburner = s[o]; e.fuelFlow = s[o + 1]; e.nozzle = s[o + 2]; e.reverser = s[o + 3];
      e.failed = s[o + 4] !== 0; e.fire = s[o + 5] !== 0; e.out = s[o + 6] !== 0;
    }
  }

  _bind(world) {
    if (world === undefined || world === this._world) return;
    this._world = world || null;
    this._ends = runwayEnds(world && world.runways);
  }

  reset(start, world, opts) { this._bind(world); this._w.reset(start, opts, world); this._vsGreenDot = true; this._pull(); }
  step(dt, input, world) { this._bind(world); this._w.step(dt, input, world); this._vsGreenDot = true; this._pull(); }
  command(action) { const r = this._w.command(action); this._pull(); return r; }
  /** Event listeners (kept; the core's events are delivered from step 3 of the adapter on). */
  on(type, cb) { let l = this._listeners.get(type); if (!l) this._listeners.set(type, (l = [])); l.push(cb); return this; }
  /** VisualState (CONTRACTS-SF.md §6.2): the core's getVisualState() into the same object every call, as the JS model. */
  getVisualState() {
    const b = this._w.visual(), v = this._visual;
    for (let i = 0; i < VIS_NUM.length; i++) v[VIS_NUM[i][0]] = b[VIS_NUM[i][1]];
    v.onGround = b[V.ON_GROUND] !== 0;
    const gc = v.gearCompression, ng = Math.min(b[V.GEAR_COUNT], gc.length);
    for (let i = 0; i < ng; i++) gc[i] = b[V.GEAR_COMP + i];
    const ne = Math.min(b[V.ENG_COUNT], v.engines.length);
    for (let i = 0; i < ne; i++) { const o = v.engines[i]; for (let k = 0; k < 5; k++) o[VIS_ENG[k]] = b[V.ENG + 5 * i + k]; }
    v.tvc.pitch = b[V.TVC_PITCH]; v.tvc.yaw = b[V.TVC_YAW];
    v.steer = b[V.STEER];
    const lb = b[V.LIGHTS];
    for (let i = 0; i < 5; i++) v.lights[VIS_LIGHTS[i]] = (lb & (1 << i)) !== 0;
    return v;
  }
  dispose() { this._w.dispose(); }
}

/** createFixedWingModel's signature over a loaded core. */
export function createWasmFixedWing(fdm, spec, opts) { return new WasmFixedWing(fdm, spec, opts); }

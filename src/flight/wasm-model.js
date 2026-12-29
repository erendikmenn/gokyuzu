// WASM flight model behind ?fdm=wasm (docs/arch/rust-core.md "Game-side adapter"): the Rust core
// (rust/gokyuzu-wasm, built with --features host-math, bit-exact with src/flight) wrapped in the FixedWingModel
// interface the sim hosts use (src/sim: publisher, commands, host / worker-core). Not a new host: the in-thread and
// the worker host take it unchanged.
//
//   const fdm = await loadFdmWasm(moduleOrBytes)                 // rust/gokyuzu-wasm/js/fdm-wasm.mjs
//   const m = createWasmFixedWing(fdm, spec, { contacts, failureSeed })
//   m.reset(start, world, opts); m.step(dt, input, world)        // as FixedWingModel
//   const h = createWasmHelicopter(fdm, spec, { contacts, failureSeed }) // as HelicopterModel (reset(start, world))
//
// Reads: the model is a plain object whose own keys are a JS model's, in the same order (a template FixedWingModel is
// built once per instance for that: the publisher's shapes are the key order, and it differs per aircraft). After
// every call the values the WASM state block carries are copied into those properties (position / quaternion /
// velocity / angularVelocity stay the same THREE objects). Keys the state block does not carry yet keep the template's
// initial values: tests/sim-wasm.test.mjs lists them (MISSING) and the next steps fill them in.
//
// Events: the core records them during a call; they are delivered to the listeners after the call (the JS model calls
// them during it), with the same info objects (types, keys, key order). A listener that reads the model sees its state
// at the end of the call, except `touchdown` / `crash`: their handlers see the model as at the emit (touchdown: the
// readouts sampleTouchdown reads, groundSpeed, autopilot.on, crashed; crash: warnings), then the end-of-call state again.
// Route: setRoute(route) takes the page's src/nav/route.js object; the core flies a copy, loaded (route_load) before a
// call when the page edited it, and its sequencing state (active, seq, finished, origin, px…) is written back into the
// object after every call (the restart on reset: route._changed('restart'), as route.restart does in JS).
// Known differences: gear / flaps handlers see the new gearHandleDown / flapsIndex (the JS readouts lag a step; nothing in
// src subscribes to 'gear' / 'flaps'). assist.requestApproach() uses the bound world (JS: the world of the last step with
// the layer on, so before the first such step the JS answers noRunway 'none' and the core starts the approach). failures: a façade over the core's manager (active / random as the JS objects publish them).
// Helicopter (createWasmHelicopter(fdm, spec, { contacts, failureSeed }), the HelicopterModel interface): the same scheme;
// touchdown handlers see position, velocity, heading, pitch, roll, verticalSpeed, ias, airspeed, autopilot.on as at
// the emit, crash handlers the warnings. Differences: model.afcs is a { enabled, navHover } readout (the controller
// runs in the core; nothing outside src/flight reads more), trim() throws (not wired), assist.app has no clearT. A
// throwing listener propagates (as helicopter.js; the fixed wing logs it), after the call: the rest of its events are dropped.
import { createFixedWingModel } from './fixedwing.js';
import { createHelicopterModel } from './helicopter.js';
import { runwayEnds, navTargetsForSave } from './fixedwing-autopilot.js';
import { turkishDative } from './fixedwing-util.js';
import { FAILURE_KINDS } from './failures.js';
import { normalizeWeather } from './weather.js';
import { FW_STATE as S, FW_FLAG, FW_FLAG2, FW_VIS as V, WARN_NAMES, ATHR_MODES, CONTROL_LAWS, APU_STATES, VSPEED_KEYS,
  FAIL_INFO_KEYS, FW_ACTIONS, EVENT_TYPES, RANDOM_MODES, FAIL_CAUSES, FAIL_WHICH, AP_REASONS, NAV_EVENTS, ASSIST_EVENTS, ASSIST_PHASES,
  ASSIST_CUES, ASSIST_PROTS, ASSIST_STAGES, ASSIST_VIAS,
  NAV_SLOT as NS, WP_KINDS, NAV_PHASES, HE_STATE as HS, HE_VIS as HV, HE_FLAG, HE_WARN_NAMES, HE_ACTIONS } from '../../rust/gokyuzu-wasm/js/fdm-wasm.mjs';

/** Runway end ids of route approaches to ends the bound world does not have: one per end object, from 2^31 up (world
 *  ends are indices), so two such ends never compare equal in the core's re-arm test (autopilot.rs `ap.app != rw.id`)
 *  where JS compares the objects (fixedwing-autopilot.js `st.app !== nav.rw`). No world end matches one, as no world
 *  end has the name of an off-world end (fixedwing.js approachRunway). Shared by all models of the page. */
const OFF_WORLD = 0x80000000;
const offIds = new WeakMap();
let offNext = OFF_WORLD;
function offWorldId(rw) {
  let id = offIds.get(rw);
  if (id === undefined) { offIds.set(rw, (id = offNext)); offNext = offNext >= 0xfffffffd ? OFF_WORLD : offNext + 1; }   // (ids 0x80000000..0xfffffffd; u32::MAX stays route.rs's "none")
  return id;
}
// fixedwing.rs Reason → fixedwing.js _crash texts (Obstacle: `${turkishDative(hit)} çarptı`); Cause → crashCause
const CRASH_TEXTS = ['', 'Sayısal hata', 'Uçak suya düştü', 'Uçak araziye çarptı', 'Uçak yere çakıldı', 'Çok sert iniş: iniş takımı kırıldı',
  'İniş takımı kırıldı', 'İniş takımları açılmadan gövde üzerine inildi', 'Kuyruk yere sert çarptı', 'Çok sert iniş',
  'Yatış açısı çok fazlaydı, kanat yere vurdu', 'Burun tekerleği önce yere çarptı', 'Gövde yere sert çarptı', 'Kuyruk yere çarptı',
  'Burun yere çarptı', 'Gövde yere çarptı', 'Motor yere çarptı', 'Kanat ucu yere çarptı', 'Uçak ters döndü ve yere çakıldı'];
const CRASH_OBSTACLE = 19;
const CRASH_CAUSES = ['', 'stall', 'lowspeed'];
/** fixedwing.js _crash's text for the core's reason / cause codes (hit: the object world.hitTest returned). */
export function crashText(code, causeCode, hit) {
  let reason = code === CRASH_OBSTACLE ? `${turkishDative(hit)} çarptı` : CRASH_TEXTS[code] ?? '';
  const cause = CRASH_CAUSES[causeCode] ?? '';
  if (cause) {
    const r = code === CRASH_OBSTACLE ? reason : reason.charAt(0).toLocaleLowerCase('tr') + reason.slice(1);
    reason = `Hız çok düştü${cause === 'stall' ? ' (stall)' : ''}, ${r}`;
  }
  return reason;
}
const normMode = (m) => (m === 'off' || m === 'rare' || m === 'realistic' ? m : m === true ? 'rare' : 'off');   // failures.js

const LAT = ['HDG', 'NAV', 'LOC'], VERT = ['ALT', 'CLB', 'DES', 'G/S'];
// autopilot.rs ApMode codes: 0 = '', 1 + lateral * 8 + vertical * 2 + app, 100 LAND / 101 FLARE / 102 ROLLOUT
const AP_MODES = [''];
for (let k = 0; k < 24; k++) AP_MODES.push(`${LAT[k >> 3]} ${VERT[(k >> 1) & 3]}${k & 1 ? ' APP' : ''}`);
AP_MODES[100] = 'LAND'; AP_MODES[101] = 'FLARE'; AP_MODES[102] = 'ROLLOUT';
/** autopilot.rs ApMode code → fixedwing-autopilot.js A.mode string (no allocation: a table). */
export function apModeName(c) { return AP_MODES[c] ?? ''; }

/** A part of the JS model the WASM model does not drive: any call throws instead of answering for a model that is not
 *  flying (the template's own objects would accept it and report it). */
function notWired(what) { return () => { throw new Error(`wasm-model: ${what} is not wired to the WASM core`); }; }
// (a prototype stub, not enumerable: the publisher walks the groups with for…in)
const stub = (C, k, what) => Object.defineProperty(C.prototype, k, { value: notWired(what), writable: true, configurable: true });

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

/** failures.random over the core (failures.js RandomFailures: the published keys read the state block). */
class WasmRandom {
  constructor(m) {
    hidden(this, '_m', m);
    hidden(this, '_host', null);
    hidden(this, '_hostOut', { mode: 'off', hold: false });
    // (the JS object's published keys, in its order; `last` is not carried by the core)
    for (const k of ['mode', 'suspended', 'source', 'elapsed']) {
      Object.defineProperty(this, k, { enumerable: true, configurable: true, get: () => this._get(k), set: (v) => this._set(k, v) });
    }
    this.last = null;
    Object.defineProperty(this, 'count', { enumerable: true, configurable: true, get: () => this._get('count'), set: notWired('failures.random.count =') });
  }
  _get(k) {
    const s = this._m._w.state, o = this._m._S.RANDOM;
    switch (k) {
      case 'mode': return RANDOM_MODES[s[o]];
      case 'suspended': return s[o + 1] !== 0;
      case 'source': return s[o + 2] === 1 ? 'manual' : 'auto';
      case 'count': return s[o + 3];
      default: return s[o + 4];
    }
  }
  _set(k, v) {
    const w = this._m._w;
    if (k === 'mode') w.setRandom({ mode: normMode(v) });
    else if (k === 'suspended') w.setRandom({ suspended: !!v });
    else if (k === 'source') w.setRandom({ source: v === 'auto' ? 'auto' : 'manual' });   // (tick tests === 'auto')
    else throw new Error(`wasm-model: failures.random.${k} is read-only here`);
  }
  seed(n) { this._m._w.seedRandom(n); }
  /** The sim host's seed: the RNG only (`source` is kept). */
  hostSeed(n) { const src = this.source; this._m._w.seedRandom(n); this._m._w.setRandom({ source: src }); }
  setHost(h) { this._host = h || null; }
  /** What _readHost would see now (pushed to the core before every step: it reads it once a second, as the JS). */
  _pushHost() {
    const h = this._host, o = this._hostOut, g = globalThis.__game;
    if (h) { o.mode = normMode(h.mode); o.hold = !!h.hold; }
    else if (g && g.flight === this._m) { o.mode = normMode(g.settings && g.settings.failures); o.hold = !!(g.onboarding && g.onboarding.tutorialActive); }
    else { this._m._w.setRandomHost(null); return; }
    this._m._w.setRandomHost(o);
  }
}
stub(WasmRandom, 'reset', 'failures.random.reset');
stub(WasmRandom, 'fire', 'failures.random.fire');

/** model.failures over the core (failures.js FailureManager): active = a Map rebuilt from the state block when it changes. */
class WasmFailures {
  constructor(m, tpl) {
    hidden(this, '_m', m);
    hidden(this, '_tf', tpl.failures);
    hidden(this, '_hyd', tpl._fl && tpl._fl.T ? tpl._fl.T.hydSystems : []);
    hidden(this, '_sig', new Float64Array(6 * m._S.FAIL_N).fill(NaN));
    hidden(this, '_cause', [null, null, null, null, null, null]);   // a cause string the caller gave (FailCause 5)
    this.active = new Map();
    this.random = new WasmRandom(m);
  }
  supports(kind) { return this._tf.supports(kind); }
  has(kind) { return this.active.has(kind); }
  inject(kind, opts) {
    const k = FAILURE_KINDS.indexOf(kind);
    if (k < 0) return false;   // (the core is not called: no events)
    const r = this._m._w.inject(kind, opts);
    if (r) {
      // (before the events are decoded) a cause string of the caller's; re-injecting replaces: the new one goes last
      this._cause[k] = opts && opts.cause && !FAIL_CAUSES.includes(opts.cause) ? String(opts.cause) : null;
      this.active.delete(kind);
    }
    this._m._after();
    return r;
  }
  clear(kind) {
    if (kind !== undefined && kind !== null && !FAILURE_KINDS.includes(kind)) return;   // (as the JS: nothing, no events)
    this._m._w.clear(kind);
    this._m._after();
  }
  /** failures.active.get(kind)-shaped object (normalize's keys, then random) from the state slots at `o`. */
  _opts(k, s, o) {
    const random = s[o + 8] === 1;
    let r;
    switch (FAILURE_KINDS[k]) {
      case 'engine': r = { index: s[o], restartable: s[o + 1] === 1, cause: this._causeName(k, s[o + 2]) }; break;
      case 'engineAll': r = { restartable: s[o + 1] === 1, cause: this._causeName(k, s[o + 2]) }; break;
      case 'fire': r = { index: s[o], delay: s[o + 3] }; break;
      case 'hydraulic': r = { systems: this._systems(s[o + 4]) }; break;
      case 'gear': r = { which: FAIL_WHICH[s[o + 5]], alternate: s[o + 6] === 1 }; break;
      default: r = { mode: s[o + 7] === 1 ? 'fixed' : 'drive' };
    }
    if (random) r.random = true;
    return r;
  }
  _causeName(k, c) { return c === 5 ? this._cause[k] : FAIL_CAUSES[c]; }
  _systems(mask) { const out = []; for (let i = 0; i < this._hyd.length; i++) if (mask & (1 << i)) out.push(this._hyd[i]); return out.join('+'); }
  /** After a call: rebuild the changed kinds of `active` (no allocation when nothing changed). */
  _sync() {
    const S = this._m._S, s = this._m._w.state, sig = this._sig, N = S.FAIL_N;
    for (let k = 0; k < 6; k++) {
      const o = S.FAIL_ACTIVE + N * k;
      let same = true;
      for (let j = 0; j < N; j++) if (!Object.is(s[o + j], sig[k * N + j])) { same = false; break; }
      const kind = FAILURE_KINDS[k], on = !Number.isNaN(s[o + 8]);   // (an active kind's slots are all numbers)
      if (same && on === this.active.has(kind)) continue;
      for (let j = 0; j < N; j++) sig[k * N + j] = s[o + j];
      if (!on) this.active.delete(kind);
      else this.active.set(kind, this._opts(k, s, o));
    }
  }
}
stub(WasmFailures, 'setRandom', 'failures.setRandom');

/** model.assist over the core (assist.js FixedWingAssist: the published keys, in its order; the readouts are copied in
 *  after every call). */
class WasmAssist {
  constructor(m) {
    hidden(this, '_m', m);
    this.kind = 'fixedwing';
    this.cat = m.spec.category === 'fighter' ? 'fighter' : 'airliner';
    this.on = false;
    this.app = null;
    this.at = { on: false, tgt: 0 };
    this.phase = 'ground'; this.cue = ''; this.prot = '';
    this.climbout = false; this.landedApp = false; this.manualApp = false;
  }
  /** "İnişe geç" (the bound world's runways; want: names of the ends a mission's step asks for, as assist.js). */
  requestApproach(world, want = null) {
    const ends = this._m._ends, r = this._m._w.requestApproach(want && want.map((n) => ends.findIndex((e) => e.name === n)).filter((i) => i >= 0));
    this._m._after(); return r;
  }
  cancelApproach(silent = false) { this._m._w.cancelApproach(silent); this._m._after(); }
  setEnabled(on) { this._m.setAssist(on); }
  /** (the core's layer → these keys; app: a new object when the runway changes or after none) */
  _pull(s, ends) {
    const o = S.ASSIST, o2 = S.ASSIST2;
    this.on = s[o] === 1; this.phase = ASSIST_PHASES[s[o + 1]]; this.cue = ASSIST_CUES[s[o + 2]]; this.prot = ASSIST_PROTS[s[o + 3]];
    this.climbout = s[o2] === 1; this.landedApp = s[o2 + 1] === 1; this.manualApp = s[o2 + 2] === 1;
    this.at.on = s[o + 13] === 1; this.at.tgt = s[o + 14];
    if (Number.isNaN(s[o + 6])) { this.app = null; return; }
    const rw = ends[s[o + 4]] ?? null;
    let a = this.app;
    if (!a || a.rw !== rw) {
      // (gT / phiT / cfgT / sb / gearSet: shape only, the core's values are not published)
      a = this.app = { rw, name: rw ? rw.name : '', via: '', stage: '', gateDist: 0, gT: 0, phiT: 0, trackCmd: 0, along: 0, lateral: 0,
        dist: 0, vert: 0, dir: 0, glide: 0, cfgT: 1, sb: false, gearSet: false, t: 0 };
    }
    a.via = ASSIST_VIAS[s[o + 5]]; a.stage = ASSIST_STAGES[s[o + 6]]; a.gateDist = s[o2 + 3]; a.trackCmd = s[o2 + 6];
    a.along = s[o2 + 4]; a.lateral = s[o + 8]; a.dist = s[o + 7]; a.vert = s[o + 9]; a.dir = s[o2 + 5]; a.glide = s[o + 10]; a.t = s[o2 + 7];
  }
}
stub(WasmAssist, 'reset', 'assist.reset');

/** What the fixed wing and helicopter adapters share: the template's shape, listeners and event delivery, the world's
 *  runway ends, the route (load + write-back) and nav. `S`: the model's state slot table (FW_STATE / HE_STATE; the
 *  failure façades read RANDOM / FAIL_ACTIVE / FAIL_N from it, the route write-back ROUTE_DYN). A subclass provides
 *  _pull, _eventInfo and `failures`; _emitArgs (pushes exactly two numbers), _emitSnap and _showAtEmit default to none. */
class WasmBase {
  constructor(w, tpl, S) {
    hidden(this, '_w', w);
    hidden(this, '_tpl', tpl);
    hidden(this, '_S', S);
    hidden(this, '_listeners', new Map());
    hidden(this, '_world', null);
    hidden(this, '_ends', []);
    hidden(this, '_pending', null);
    hidden(this, '_dropWarned', false);
    hidden(this, '_endWarned', false);
    // route (src/nav/route.js object, as the JS model holds it): the core flies a copy, loaded when the page edited it
    // (version / waypoints / the bound world's ends changed), its sequencing state written back after every call
    hidden(this, '_routeVer', -1);
    hidden(this, '_routeWps', null);
    hidden(this, '_routeEnds', null);
    hidden(this, '_navRan', false);   // the call ran LNAV (lnav.js update: nav.name is set then)
    // nav: lnav.js's out object (one per model, key order of its literal), null while no route is attached
    hidden(this, '_navOut', { ...tpl._lnav.out });
    hidden(this, '_navApName', null);       // _updateNav: approachRunway = route.approach.name (then)
    hidden(this, '_routeRestart', null);   // route.restart in the call: route._changed('restart') after the events
  }

  /** nav (lnav.js out) from the NAV slots; the route's sequencing state back into the page's Route. */
  _pullNav(s) {
    const S = this._S, N = S.NAV, r = this.route;
    if (s[N + NS.PRESENT] !== 1) this.nav = null;
    else {
      const o = this._navOut;
      o.valid = s[N + NS.VALID] === 1; o.index = s[N + NS.INDEX]; o.count = s[N + NS.COUNT];
      // (lnav.js sets the name with the leg it computes: from the route's waypoint, when LNAV ran in this call)
      // (and rw: lnav.js writes both on its valid path only, the invalid ones keep the old values)
      if (this._navRan && o.valid && r && r.waypoints[o.index]) {
        o.name = r.waypoints[o.index].name;
        o.rw = s[N + NS.RW] === -1 ? null : r.approach ? r.approach.rw : null;
      }
      const k = s[N + NS.KIND];
      o.kind = k < 0 ? '' : WP_KINDS[k];
      o.dist = s[N + NS.DIST]; o.brg = s[N + NS.BRG]; o.course = s[N + NS.COURSE]; o.xtk = s[N + NS.XTK]; o.along = s[N + NS.ALONG];
      o.legLength = s[N + NS.LEG_LENGTH]; o.trackCmd = s[N + NS.TRACK_CMD]; o.alt = s[N + NS.ALT]; o.speed = s[N + NS.SPEED];
      o.phase = NAV_PHASES[s[N + NS.PHASE]]; o.appArm = s[N + NS.APP_ARM] === 1;
      o.hover = s[N + NS.HOVER] === 1; o.hx = s[N + NS.HX]; o.hz = s[N + NS.HZ]; o.hAlt = s[N + NS.H_ALT];
      o.remaining = s[N + NS.REMAINING]; o.seq = s[N + NS.SEQ]; o.finished = s[N + NS.FINISHED] === 1; o.route = r;
      o.turnRadius = s[N + NS.TURN_RADIUS]; o.legSpeed = s[N + NS.LEG_SPEED]; o.spdMach = s[N + NS.SPD_MACH]; o.spdAuto = s[N + NS.SPD_AUTO] === 1;
      this.nav = o;
    }
    if (this._navRan && r) this._navApName = r.approach ? r.approach.name : null;
    this._navRan = false;
    // write-back: only while the page's route is the one loaded (an edit since then is loaded by the next call)
    const d = S.ROUTE_DYN;
    if (d === undefined || !r || s[d] !== 1 || this._routeStale(r)) return;
    r.seq = s[d + 2]; r.active = s[d + 3]; r.finished = s[d + 4] === 1; r.origin.x = s[d + 5]; r.origin.z = s[d + 6];
    r.px = s[d + 7]; r.pz = s[d + 8]; r.ptrack = s[d + 9]; r.pValid = s[d + 10] === 1;
    // route.restart() (reset with a route) is an edit in JS: version + 1, the listeners (the map) told
    // (its listeners are told at the end of _after, once the call's events are out: one may call the model)
    if (s[d + 1] !== r.version) { this._routeVer = s[d + 1]; this._routeRestart = r; }
  }

  /** Before a call that may fly / sequence the route: load the page's route when it changed since the last load. */
  _syncRoute() {
    const r = this.route;
    if (r && this._routeStale(r)) this._loadRoute(r);
  }
  /** The page edited the route since the last load (or the world's runway ends changed). */
  _routeStale(r) { return r.version !== this._routeVer || r.waypoints !== this._routeWps || this._ends !== this._routeEnds; }
  _loadRoute(r) {
    const ends = this._ends;
    this._w.routeLoad(r, (rw) => {
      const i = ends.findIndex((e) => e.name === rw.name);
      if (i < 0) return offWorldId(rw);
      // (the core compares ends by this index, JS by object: one end object per world keeps them equal. An end of the
      // same name from another runways object, e.g. the map's shared.runways before the world was bound: when the
      // gear / flap search already armed the world's end, JS re-arms on the route's object and sets routeApp, the core
      // sees the same index and keeps route_app false (mode name, auto gear, heading gain then differ; after an
      // approach restart the search arming the world's end before the FAF is the airliners' normal path). An off-world id
      // instead would break the by-name approachRunway restriction, hence only the warning)
      if (ends[i] !== rw && !this._endWarned) { this._endWarned = true; console.warn('[fdm] route approach end is not the bound world\'s object:', rw.name); }
      return i;
    });
    this._routeVer = r.version; this._routeWps = r.waypoints; this._routeEnds = ends;
  }

  /** setRoute(route | null): attach the page's Route (the core flies a copy of it) or detach. */
  setRoute(route) {
    route = route || null;
    if (route) this._loadRoute(route);
    this._w.setRoute(!!route);
    this.route = route;
    if (!route) this._routeVer = -1;
    this._navRan = !!route;
    this._after();
  }
  /** Fly the route (engage the autopilot in NAV, or HDG → NAV). */
  engageNav() { this._syncRoute(); const r = this._w.engageNav(); this._after(); return r; }

  _bind(world) {
    if (world === undefined || world === this._world) return;
    this._world = world || null;
    this._ends = runwayEnds(world && world.runways);
  }

  on(type, cb) { let l = this._listeners.get(type); if (!l) this._listeners.set(type, (l = [])); l.push(cb); return this; }

  /** After a call into the core (only then: the event buffer is the call's): copy the state, rebuild failures.active,
   *  deliver the call's events. */
  _after() {
    this._pull();
    this.failures._sync();
    try { this._deliver(); } finally {
      const r = this._routeRestart;
      if (r) { this._routeRestart = null; r._changed('restart'); }   // (version + 1: the core's, set at the load / write-back)
    }
  }
  _deliver() {
    const w = this._w, n = w.eventCount;
    if (!n) return;
    if (w.eventsDropped && !this._dropWarned) { this._dropWarned = true; console.warn(`wasm-model: ${w.eventsDropped} events of one call dropped (buffer full)`); }
    // decode them all first: a listener may call the model, and the next call clears the core's buffer
    let out = null;
    for (let i = 0; i < n; i++) {
      const e = w.eventAt(i), type = EVENT_TYPES[e[0]];
      if (!this._listeners.has(type)) continue;
      const info = this._eventInfo(type, e);
      // touchdown / crash: what a JS handler reads then (the model's _emitArgs: values the record carries; _emitSnap: the
      // snapshot slots). Landing scoring, mission scoring and telemetry read them: shown to the handlers during delivery
      if (info) { out || (out = []); out.push(type, info); this._emitArgs(type, e, out); }
    }
    if (!out) return;
    let snap = null;   // (copied before any handler runs: a later call overwrites the slots)
    for (let i = 0; i < out.length; i += 4) {
      const type = out[i], at = type === 'touchdown' || type === 'crash';
      if (at && !snap) snap = this._emitSnap(w.state);
      // (shown again before every listener: one that calls the model pulls the state of now)
      for (const cb of this._listeners.get(type)) {
        if (at) this._showAtEmit(type, snap, out[i + 2], out[i + 3]);
        // a throwing listener: fixedwing.js logs it and goes on; helicopter.js lets it propagate (here after the call:
        // the state of now first, the rest of the call's events are not delivered)
        try { cb(out[i + 1]); } catch (err) { if (this._listenerThrows) { this._pull(); throw err; } console.error(err); }
      }
      if (at) this._pull();   // (the state now: a handler may also have called the model)
    }
  }

  _emitArgs(type, e, out) { out.push(NaN, NaN); }
  _emitSnap() { return null; }
  _showAtEmit() {}
  dispose() { this._w.dispose(); }
  /** The core's state is undefined (a world callback threw through it): the hosts drop the model. */
  get poisoned() { return this._w.poisoned === true; }
}

export class WasmFixedWing extends WasmBase {
  constructor(fdm, spec, { contacts, failureSeed } = {}) {
    const tpl = createFixedWingModel(spec, { contacts, failureSeed });
    super(fdm.createFixedWing(spec, Number.isFinite(failureSeed) ? { seed: failureSeed, contacts } : { contacts }), tpl, S);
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
    // failures: the core's manager behind the JS FailureManager's shape (the published groups read active / random)
    this.failures = new WasmFailures(this, tpl);
    hidden(this, '_crashKey', -1);
    this.warnings = { ...tpl.warnings };
    // autopilot targets (commands.js apTargets writes them): passed to the core
    const ap = { ...tpl.autopilot };
    hidden(this, '_ap', { altitude: 0, heading: 0, speed: 0 });
    for (const k of ['altitude', 'heading', 'speed']) {
      Object.defineProperty(ap, k, { enumerable: true, configurable: true, get: () => this._ap[k], set: (v) => {
        this._w.apSet(k === 'altitude' ? v : NaN, k === 'heading' ? v : NaN, k === 'speed' ? v : NaN);
        this._pull();
      } });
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
    this._pullNav(s);
    // the core's id of the runway end (runway_ends_from_json over the bound world's runways: same order and skips as
    // runwayEnds). A route approach to an end the world does not have (an OFF_WORLD id): the approach's own name, as
    // _updateNav last wrote it (_pullNav, above, updates _navApName first)
    const ar = s[S.AP_APPROACH_RUNWAY];
    A.approachRunway = ar >= 0 && this._ends[ar] ? this._ends[ar].name
      : ar >= OFF_WORLD ? this._navApName : null;
    const n = Math.min(s[S.ENG_COUNT], this.engines.length);
    for (let i = 0; i < n; i++) { this.engines[i].n1 = s[S.ENG + 2 * i]; this.engines[i].thrust = s[S.ENG + 2 * i + 1]; }
    if (this.tvc) this.tvc.pitch = s[S.TVC_PITCH];
    const pt = s[S.PENDING_THROTTLE];
    this._pending = Number.isNaN(pt) ? null : pt;
    // crash text: built when the reason changes (the obstacle's name comes from the object world.hitTest returned)
    const ck = s[S.CRASH_REASON] * 4 + s[S.CRASH_CAUSE];
    if (ck !== this._crashKey) {
      this._crashKey = ck;
      this.crashReason = crashText(s[S.CRASH_REASON], s[S.CRASH_CAUSE], this._w.crashHit);
      this.crashCause = CRASH_CAUSES[s[S.CRASH_CAUSE]] ?? '';
    }
    if (this.assist) this.assist._pull(s, this._ends);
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

  reset(start, world, opts) {
    this._bind(world); this._syncRoute();
    this._w.reset(start, opts, world); this._vsGreenDot = true; this._navRan = true; this._after();
  }
  /** The active NAV selection belongs to the core. The JS template never flies the route. */
  navTargets() { return navTargetsForSave(this, this._w.navTargetState()); }
  restoreNavTargets(altitude, speed, request, lever) {
    const ok = this._w.restoreNavTargets(altitude, speed, request, lever);
    this._pull();
    return ok;
  }
  step(dt, input, world) {
    this._bind(world); this._syncRoute();
    this._navRan = !this.crashed && !this.ditched;   // (fixedwing.js step: no _updateNav when crashed / ditched)
    this.failures.random._pushHost();
    this._w.step(dt, input, world);
    this._vsGreenDot = true;
    this._after();
  }
  /** setAssist(on): the layer is created on first use (then model.assist); returns it, or null (never created). */
  setAssist(on) {
    this._syncRoute();
    const exists = this._w.setAssist(on);
    if (exists && !this.assist) this.assist = new WasmAssist(this);
    this._after();
    return this.assist;
  }
  /** setWeather(cfg): src/flight/weather.js settings (null = off); returns the normalized settings, as fixedwing.js. */
  setWeather(cfg) {
    const n = normalizeWeather(cfg);
    this._w.setWeather(n);
    this.weatherConfig = n;
    this._after();
    return n;
  }
  command(action, fraction) {
    if (action !== 'ground' && !FW_ACTIONS.includes(action)) return undefined;   // (the JS switch's default: the core is not called, no events)
    this._syncRoute();
    const r = this._w.command(action, fraction);
    this._after();
    return r;
  }
  /** touchdown: autopilot.on / crashed at the emit (record a4, a5). */
  _emitArgs(type, e, out) { if (type === 'touchdown') out.push(e[6], e[7]); else out.push(NaN, NaN); }
  _emitSnap(s) { return { td: Array.from(s.subarray(S.TD_SNAP, S.TD_SNAP + 13)), warn: s[S.CRASH_WARN] }; }
  /** The model as a JS handler sees it at a touchdown / crash emit inside the step (until the next _pull): only what the src
   *  handlers read (touchdown: position, velocity, heading, pitch, roll, verticalSpeed, ias, airspeed, groundSpeed,
   *  autopilot.on, crashed; crash: warnings). Everything else (quaternion, altitude, agl, onGround, aoa, crashReason …)
   *  stays at the end of the call while the handlers run. */
  _showAtEmit(type, snap, apOn, crashed) {
    if (type === 'crash') {
      for (const [k, bit] of this._warnKeys) this.warnings[k] = (snap.warn & bit) !== 0;
      return;
    }
    const t = snap.td;
    this.position.set(t[0], t[1], t[2]); this.velocity.set(t[3], t[4], t[5]);
    this.heading = t[6]; this.pitch = t[7]; this.roll = t[8]; this.verticalSpeed = t[9]; this.ias = t[10]; this.airspeed = t[11];
    this.groundSpeed = t[12];
    this.autopilot.on = apOn === 1; this.crashed = crashed === 1;
  }

  /** The JS model's info object of a core event record [type, code, a0..a5] (fixedwing.js _emit sites). */
  _eventInfo(type, e) {
    const c = e[1], a0 = e[2], a1 = e[3], a2 = e[4], a3 = e[5], a4 = e[6], a5 = e[7];
    switch (type) {
      case 'warning': return Number.isNaN(a1) ? { type: WARN_NAMES[c], on: a0 === 1 } : { type: WARN_NAMES[c], on: a0 === 1, index: a1 };
      case 'gear': return a1 === 1 ? { down: a0 === 1, alternate: true } : { down: a0 === 1 };
      case 'flaps': {
        const label = this.spec.flapDetents[a1].label;
        return a2 === 1 ? { index: a0, label, auto: true } : { index: a0, label };
      }
      case 'reverser': case 'afterburner': case 'stall': return { on: a0 === 1 };
      case 'autopilot':
        if (a0 === 1) return { on: true, mode: apModeName(a1) };
        if (a1 === -1) return a2 === 1 ? { on: false, mode: null, refused: true } : { on: false, mode: null };
        return { on: false, reason: AP_REASONS[c] ?? '' };
      case 'touchdown':
        if (c & 2) return { verticalSpeed: a0, onRunway: false, pitch: a2, roll: a3, water: true, ditched: true };
        if (c & 1) return { verticalSpeed: a0, onRunway: a1 === 1, pitch: a2, roll: a3, belly: true };
        return { verticalSpeed: a0, onRunway: a1 === 1, pitch: a2, roll: a3 };
      case 'takeoff': return { x: a0, z: a1, airspeed: a2, ias: a3 };
      case 'ditch': return { verticalSpeed: a0, pitch: a1, roll: a2, ias: a3 };
      case 'crash': return { reason: this.crashReason, cause: this.crashCause, position: this.position.clone().set(a1, a2, a3) };
      case 'failure': {
        const f = this.failures, kind = FAILURE_KINDS[c];
        const info = { kind, on: a0 === 1 };
        switch (kind) {
          case 'engine': info.index = a1; info.restartable = a2 === 1; info.cause = f._causeName(c, a3); break;
          case 'engineAll': info.restartable = a2 === 1; info.cause = f._causeName(c, a3); break;
          case 'fire': info.index = a1; info.delay = a4; break;
          case 'hydraulic': info.systems = f._systems(a3); break;
          case 'gear': info.which = FAIL_WHICH[a3]; info.alternate = a2 === 1; break;
          default: info.mode = a3 === 1 ? 'fixed' : 'drive';
        }
        if (a5 & 1) info.random = true;
        if (a5 & 2) info.extinguished = true;
        if (a5 & 4) info.restarted = true;
        return info;
      }
      case 'nav': return Number.isNaN(a0) ? { type: NAV_EVENTS[c] } : { type: NAV_EVENTS[c], on: a0 === 1 };
      case 'assist': {   // assist.js _emit: { type, ...extra } (events.rs AssistEv payloads)
        const t = ASSIST_EVENTS[c], name = (id) => (Number.isNaN(id) ? '' : this._ends[id] ? this._ends[id].name : '');
        switch (t) {
          case 'noRunway': return { type: t, why: ['ground', 'none', 'sea'][a0] };
          case 'approach': return a2 === 1 ? { type: t, off: true } : { type: t, runway: name(a0), via: ASSIST_VIAS[a1] };
          case 'gear': return { type: t, down: a0 === 1 };
          case 'flaps': return { type: t, label: this.spec.flapDetents[a0].label };
          case 'speedbrake': return { type: t, on: a0 === 1 };
          case 'landed': return { type: t, runway: name(a0) };
          default: return { type: t };
        }
      }
      default: return null;
    }
  }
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
    v.steer = b[V.STEER]; v.trim = this.trim; v.athr = this.autopilot.athr;
    const lb = b[V.LIGHTS];
    for (let i = 0; i < 5; i++) v.lights[VIS_LIGHTS[i]] = (lb & (1 << i)) !== 0;
    return v;
  }
}

/** createFixedWingModel's signature over a loaded core. */
export function createWasmFixedWing(fdm, spec, opts) { return new WasmFixedWing(fdm, spec, opts); }

// ---------------------------------------------------------------------------------------------------------------------
// helicopter (src/flight/helicopter.js)

// helicopter.rs HReason → helicopter.js _crash texts (19..22: world.hitTest's answer appended, `${text}: ${hit}`)
const HE_CRASH_TEXTS = ['', 'Sayısal hata', 'Burun yere çarptı', 'Gövde yere çarptı', 'Kuyruk konisi yere çarptı', 'Kuyruk rotoru yere çarptı',
  'Stabilatör yere çarptı', 'Helikopter ters döndü', 'Helikopter suya düştü', 'Helikopter devrildi (dinamik devrilme)',
  'Ana rotor suya çarptı', 'Ana rotor binaya çarptı', 'Ana rotor yere çarptı', 'Helikopter yamaca çarptı',
  'İniş takımı çöktü', 'Çok sert iniş', 'Yan yatarak yere çarptı (dinamik devrilme)', 'Kuyruk yere çarptı',
  'Burun yere çarptı', 'Ana rotor çarpması', 'Gövde çarpması', 'Kuyruk çarpması', 'Kuyruk rotoru çarpması'];
/** helicopter.js _crash's text for the core's reason / cause codes (hit: the object world.hitTest returned). */
export function heliCrashText(code, causeCode, hit) {
  let r = HE_CRASH_TEXTS[code] ?? '';
  if (code >= 19) r = `${r}: ${hit}`;
  return causeCode === 1 ? `Kolektif çok düşük, ${r.charAt(0).toLocaleLowerCase('tr')}${r.slice(1)}` : r;
}
// autopilot mode: state slot (heli_afcs HMode) and event code (helicopter.rs mode_code: -1 null)
const HE_AP_MODES = [null, 'hover', 'cruise', 'nav'];
const HE_EV_MODES = ['hover', 'cruise', 'nav'];
const HE_NUM = [
  ['airspeed', HS.AIRSPEED], ['ias', HS.IAS], ['mach', HS.MACH], ['altitude', HS.ALTITUDE], ['agl', HS.AGL], ['heading', HS.HEADING],
  ['pitch', HS.PITCH], ['roll', HS.ROLL], ['verticalSpeed', HS.VS], ['gForce', HS.G], ['aoa', HS.AOA], ['sideslip', HS.SIDESLIP],
  ['throttle', HS.THROTTLE], ['aileron', HS.AILERON], ['elevator', HS.ELEVATOR], ['rudder', HS.RUDDER], ['brakes', HS.BRAKES],
  ['fuel', HS.FUEL], ['mass', HS.MASS], ['rotorRPM', HS.ROTOR_RPM], ['collective', HS.COLLECTIVE], ['torque', HS.TORQUE],
  ['stabilator', HS.STABILATOR], ['vibration', HS.VIBRATION], ['thrust', HS.THRUST], ['power', HS.POWER], ['doors', HS.DOORS],
];
const HE_VIS_NUM = [['time', HV.TIME], ['airspeed', HV.AIRSPEED], ['mach', HV.MACH], ['aoa', HV.AOA], ['aileron', HV.AILERON],
  ['elevator', HV.ELEVATOR], ['rudder', HV.RUDDER], ['wheelSpeed', HV.WHEEL_SPEED], ['canopy', HV.CANOPY], ['stabilator', HV.STABILATOR],
  ['vibration', HV.VIBRATION]];
const HE_ROTOR = ['rpm', 'collective', 'cyclicX', 'cyclicY', 'pedal', 'omega', 'tailOmega', 'coning', 'tiltLon', 'tiltLat'];

/** model.assist over the core (assist.js HelicopterAssist: the published keys, in its order). */
class WasmHeliAssist {
  constructor(m) {
    hidden(this, '_m', m);
    this.kind = 'helicopter';
    this.cat = 'helicopter';
    this.on = false;
    this.at = { on: false };
    this.phase = 'ground'; this.cue = ''; this.prot = '';
    this.app = null;
  }
  requestApproach() { const r = this._m._w.requestApproach(); this._m._after(); return r; }
  cancelApproach(silent = false) { this._m._w.cancelApproach(silent); this._m._after(); }
  setEnabled(on) { this._m.setAssist(on); }
  /** (the core's layer → these keys; app: a new object for a new approach, as assist.js's literal; `blocked` is added
   *  by the first clearance check) */
  _pull(s) {
    const o = HS.ASSIST, o2 = HS.ASSIST2;
    this.on = s[o] === 1; this.phase = ASSIST_PHASES[s[o + 1]]; this.cue = ASSIST_CUES[s[o + 2]]; this.prot = ASSIST_PROTS[s[o + 3]];
    if (Number.isNaN(s[o + 4])) { this.app = null; return; }
    const bl = s[o2 + 1];
    let a = this.app;
    if (!a || (Number.isNaN(bl) && 'blocked' in a)) a = this.app = { stage: '', name: '', t: 0, dist: 0, dir: 0, glide: 0, vert: 0, lateral: 0, water: false };
    a.stage = ASSIST_STAGES[s[o + 4]]; a.t = s[o2]; a.dist = s[o + 5]; a.glide = s[o + 8]; a.vert = s[o + 6]; a.lateral = s[o + 7];
    a.water = s[o + 9] === 1;
    if (!Number.isNaN(bl)) a.blocked = bl === 1;
  }
}
stub(WasmHeliAssist, 'reset', 'assist.reset');

export class WasmHelicopter extends WasmBase {
  constructor(fdm, spec, { contacts, failureSeed } = {}) {
    const tpl = createHelicopterModel(spec, { contacts, failureSeed });
    super(fdm.createHelicopter(spec, Number.isFinite(failureSeed) ? { seed: failureSeed, contacts } : { contacts }), tpl, HS);
    hidden(this, '_listenerThrows', true);   // (helicopter.js _emit: no try / catch around the handlers)
    hidden(this, '_apLnav', false);   // autopilot.lnav: helicopter.js adds the key at its first _syncAutopilot (reset / step)
    hidden(this, '_crashKey', -1);
    const vis = structuredClone(tpl.getVisualState());
    for (const k of Object.keys(tpl)) {
      if (k === 'pendingThrottle') {
        Object.defineProperty(this, k, { enumerable: true, configurable: true, get: () => this._pending,
          set: (v) => { if (v === null || v === undefined) { this._w.clearPendingThrottle(); this._pending = null; } } });
        continue;
      }
      this[k] = tpl[k];
    }
    this.failures = new WasmFailures(this, tpl);
    this.warnings = { ...tpl.warnings };
    // (apTargets writes land here until the next call, as on the JS readout until its next _syncAutopilot)
    this.autopilot = { ...tpl.autopilot };
    this.engines = tpl.engines.map((e) => ({ ...e }));
    this.lights = { ...tpl.lights };
    // getVisualState(): the template's VisualState shape, own copy (after the key copy, which brought the template's
    // object; an own enumerable key, as helicopter.js); lights: the model's own object, as helicopter.js
    this._visual = vis;
    vis.lights = this.lights;
    this.failInfo = { ...tpl.failInfo };
    // afcs: not published; the two readouts the hosts could ask for (the controller runs in the core)
    this.afcs = { enabled: false, navHover: false };
    hidden(this, '_warnKeys', Object.keys(this.warnings).map((k) => {
      const i = HE_WARN_NAMES.indexOf(k);
      if (i < 0) throw new Error(`wasm-model: helicopter warning ${k} has no WARNINGS bit`);
      return [k, 1 << i];
    }));
    this._pull();
  }

  _pull() {
    const s = this._w.state;
    this.position.set(s[HS.POS], s[HS.POS + 1], s[HS.POS + 2]);
    this.quaternion.set(s[HS.QUAT], s[HS.QUAT + 1], s[HS.QUAT + 2], s[HS.QUAT + 3]);
    this.velocity.set(s[HS.VEL], s[HS.VEL + 1], s[HS.VEL + 2]);
    this.angularVelocity.set(s[HS.OMEGA], s[HS.OMEGA + 1], s[HS.OMEGA + 2]);
    for (let i = 0; i < HE_NUM.length; i++) this[HE_NUM[i][0]] = s[HE_NUM[i][1]];
    const fl = s[HS.FLAGS];
    this.onGround = (fl & HE_FLAG.ON_GROUND) !== 0; this.stalled = (fl & HE_FLAG.STALLED) !== 0; this.crashed = (fl & HE_FLAG.CRASHED) !== 0;
    this.stabilatorAuto = (fl & HE_FLAG.STABILATOR_AUTO) !== 0;
    this.afcs.enabled = (fl & HE_FLAG.AFCS) !== 0; this.afcs.navHover = s[HS.NAV_HOVER] === 1;
    const wm = s[HS.WARNINGS];
    for (const [k, bit] of this._warnKeys) this.warnings[k] = (wm & bit) !== 0;
    const A = this.autopilot;
    A.on = (fl & HE_FLAG.AP_ON) !== 0; A.altitude = s[HS.AP_ALTITUDE]; A.heading = s[HS.AP_HEADING]; A.speed = s[HS.AP_SPEED];
    A.mode = HE_AP_MODES[s[HS.AP_MODE]] ?? null; A.radar = (fl & HE_FLAG.AP_RADAR) !== 0;
    if (this._apLnav) A.lnav = (fl & HE_FLAG.LNAV) !== 0;
    for (let i = 0; i < 2; i++) {
      const e = this.engines[i], o = HS.ENG + 5 * i;
      e.n1 = s[o]; e.power = s[o + 1]; e.torque = s[o + 2]; e.fuelFlow = s[o + 3]; e.running = s[o + 4] !== 0;
      const c = s[HS.ENG_CAUSE + i];
      e.cause = c === 5 ? this._engineCause(i) : FAIL_CAUSES[c] ?? '';
    }
    const pt = s[HS.PENDING_THROTTLE];
    this._pending = Number.isNaN(pt) ? null : pt;
    const ck = s[HS.CRASH_REASON] * 4 + s[HS.CRASH_CAUSE];
    if (ck !== this._crashKey) {
      this._crashKey = ck;
      this.crashReason = heliCrashText(s[HS.CRASH_REASON], s[HS.CRASH_CAUSE], this._w.crashHit);
      this.crashCause = s[HS.CRASH_CAUSE] === 1 ? 'collective' : '';
    }
    const lb = s[HS.LIGHTS], L = this.lights;
    L.nav = (lb & 1) !== 0; L.strobe = (lb & 2) !== 0; L.beacon = (lb & 4) !== 0; L.landing = (lb & 8) !== 0; L.taxi = (lb & 16) !== 0;
    const fi = this.failInfo;
    for (let i = 0; i < FAIL_INFO_KEYS.length; i++) { const k = FAIL_INFO_KEYS[i], x = s[HS.FAIL_INFO + i]; fi[k] = INFO_NUM.has(k) ? x : x !== 0; }
    if (this.assist) this.assist._pull(s);
    this._pullNav(s);
  }
  /** An engine's failure cause the caller named (FailCause 5): the engine failure's when it is on engine i with a named
   *  cause, else the all-engines one. From the FAIL_ACTIVE slots, not failures.active (synced only after this pull). */
  _engineCause(i) {
    const s = this._w.state, o = HS.FAIL_ACTIVE, c = this.failures._cause;   // (kind 0: engine)
    return !Number.isNaN(s[o + 8]) && s[o] === i && s[o + 2] === 5 ? c[0] : c[1] ?? '';
  }

  reset(start, world) {
    this._bind(world); this._syncRoute();
    this._w.reset(start || {}, world); this._navRan = true; this._apLnav = true; this._after();
  }
  step(dt, input, world) {
    this._bind(world); this._syncRoute();
    this._navRan = !this.crashed;   // (helicopter.js step: returns at once when crashed)
    if (!this.crashed) this._apLnav = true;
    this.failures.random._pushHost();
    this._w.step(dt, input, world);   // (the caller's input: the core's lever is written back into it)
    this._after();
  }
  command(action) {
    if (!HE_ACTIONS.includes(action)) return undefined;   // (the JS switch's default: nothing, no events)
    this._syncRoute();
    if (action === 'nav') this._navRan = !this.crashed && !!this.route;
    const wasCrashed = this.crashed, apWas = this.autopilot.on;
    const r = this._w.command(action);
    // helicopter.js runs _syncAutopilot (adds autopilot.lnav) on sas / afcs and an autopilot toggle that was not refused
    if (!wasCrashed && (action === 'sas' || action === 'afcs' ||
        (action === 'autopilot' && (apWas || (this._w.state[HS.FLAGS] & HE_FLAG.AP_ON) !== 0)) ||
        (action === 'nav' && this._w.state[HS.AP_MODE] === 3))) this._apLnav = true;   // ('nav': a successful engageNav)
    this._after();
    return r;
  }
  engageNav() {
    this._navRan = !this.crashed && !!this.route;
    this._syncRoute();
    const r = this._w.engageNav();
    if (r) this._apLnav = true;   // (a successful engage runs _syncAutopilot)
    this._after();
    return r;
  }
  /** setWeather(cfg): src/flight/weather.js settings (null = off); returns the normalized settings, as helicopter.js. */
  setWeather(cfg) {
    const n = normalizeWeather(cfg);
    this._w.setWeather(n);
    this._after();
    return n;
  }
  setAssist(on) {
    this._syncRoute();
    const exists = this._w.setAssist(on);
    if (exists && !this.assist) this.assist = new WasmHeliAssist(this);
    this._after();
    return this.assist;
  }
  setMass(kg) { this._w.setMass(kg); this._after(); }
  /** failEngine(i, failed = true): engine i (0 / 1) or 'both'; failed = false restores. */
  failEngine(i, failed = true) {
    if (failed) {
      const idx = Number.isInteger(i) ? i : 0, kind = i === 'both' ? 'engineAll' : 'engine';
      // (a valid inject replaces the kind: the Map gets it last, as the JS re-inject; no cause given)
      if (i === 'both' || idx === 0 || idx === 1) { this.failures._cause[FAILURE_KINDS.indexOf(kind)] = null; this.failures.active.delete(kind); }
    }
    this._w.failEngine(i, failed);
    this._after();
  }

  _emitArgs(type, e, out) { if (type === 'touchdown') out.push(e[7], 0); else out.push(NaN, NaN); }
  _emitSnap(s) { return { td: Array.from(s.subarray(HS.TD_SNAP, HS.TD_SNAP + 12)), warn: s[HS.CRASH_WARN] }; }
  /** The model as a JS handler sees it at a touchdown / crash emit (what the src handlers read; the rest stays at the
   *  end of the call): touchdown position, velocity, heading, pitch, roll, verticalSpeed, ias, airspeed, autopilot.on,
   *  crashed (false: the crash checks come first); crash: warnings. */
  _showAtEmit(type, snap, apOn, crashed) {
    if (type === 'crash') {
      for (const [k, bit] of this._warnKeys) this.warnings[k] = (snap.warn & bit) !== 0;
      return;
    }
    const t = snap.td;
    this.position.set(t[0], t[1], t[2]); this.velocity.set(t[3], t[4], t[5]);
    this.heading = t[6]; this.pitch = t[7]; this.roll = t[8]; this.verticalSpeed = t[9]; this.ias = t[10]; this.airspeed = t[11];
    this.autopilot.on = apOn === 1; this.crashed = crashed === 1;
  }

  /** The JS model's info object of a core event record (helicopter.js _emit sites; failure / warning / crash / nav /
   *  assist records decode as the fixed wing's). */
  _eventInfo(type, e) {
    const a0 = e[2], a1 = e[3], a2 = e[4], a3 = e[5], a4 = e[6];
    switch (type) {
      case 'autopilot':
        if (a0 === 1) return { on: true, mode: HE_EV_MODES[a1] ?? null };
        return a2 === 1 ? { on: false, mode: null, refused: true } : { on: false, mode: a1 === -1 ? null : HE_EV_MODES[a1] ?? null };
      case 'afcs': return { on: a0 === 1 };
      case 'touchdown': return { verticalSpeed: a0, onRunway: a1 === 1, pitch: a2, roll: a3, groundSpeed: a4 };
      case 'takeoff': return { x: a0, z: a1, airspeed: a2 };
      case 'warning': case 'crash': case 'failure': case 'nav': case 'assist': return WasmFixedWing.prototype._eventInfo.call(this, type, e);
      default: return null;
    }
  }
  /** VisualState: the core's getVisualState() into the same object every call (lights: the model's object). */
  getVisualState() {
    const b = this._w.visual(), v = this._visual;
    for (let i = 0; i < HE_VIS_NUM.length; i++) v[HE_VIS_NUM[i][0]] = b[HE_VIS_NUM[i][1]];
    v.onGround = b[HV.ON_GROUND] !== 0;
    const gc = v.gearCompression, ng = Math.min(b[HV.GEAR_COUNT], gc.length);
    for (let i = 0; i < ng; i++) gc[i] = b[HV.GEAR_COMP + i];
    for (let i = 0; i < 2 && i < v.engines.length; i++) { v.engines[i].n1 = b[HV.ENG + 2 * i]; v.engines[i].throttle = b[HV.ENG + 2 * i + 1]; }
    const r = v.rotor;
    for (let i = 0; i < 10; i++) r[HE_ROTOR[i]] = b[HV.ROTOR + i];
    return v;
  }
}
stub(WasmHelicopter, 'trim', 'trim');

/** createHelicopterModel's signature over a loaded core. */
export function createWasmHelicopter(fdm, spec, opts) { return new WasmHelicopter(fdm, spec, opts); }

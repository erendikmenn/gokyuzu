// Loader + thin adapter for the Rust FDM core (rust/gokyuzu-wasm, raw extern "C" exports; see docs/arch/rust-core.md).
//
//   const fdm = await loadFdmWasm(wasmBytes);            // ArrayBuffer / Uint8Array / WebAssembly.Module
//   const fw = fdm.createFixedWing(spec, { seed });      // spec = the aircraft JSON object
//   fw.setWorld(world);                                  // the same world object the JS model gets (or null)
//   fw.reset(start, opts); fw.step(dt, input);           // like FixedWingModel.reset / step
//   fw.state[FW_STATE.IAS]                               // Float64Array view of the state block
//   fw.eventCount, fw.eventAt(i)                         // events of the LAST call (drain after every call)
//
// Per step nothing is allocated on either side: inputs are call arguments, the state is a view into WASM memory
// (re-created only when memory grows: don't keep `fw.state` across calls that can allocate: new model, setWorld,
// inject). World queries call back into the bound JS world object. Events are cleared at the start of every call
// (reset / step / command / inject / clear): read them before the next call. The JS model calls its listeners during
// the call instead.
// The WASM must be built with `--features host-math`: it imports the JS engine's own Math.* (bit-exact with the JS models).

/** State block slots (rust/gokyuzu-wasm/src/lib.rs `fw_slot`). */
export const FW_STATE = Object.freeze({
  POS: 0, QUAT: 3, VEL: 7, OMEGA: 10, AIRSPEED: 13, IAS: 14, MACH: 15, ALTITUDE: 16, AGL: 17, HEADING: 18, PITCH: 19,
  ROLL: 20, VS: 21, G: 22, AOA: 23, SIDESLIP: 24, THROTTLE: 25, GROUND_SPEED: 26, BUFFET: 27, FLAGS: 28,
  CRASH_REASON: 29, CRASH_CAUSE: 30, CRASH_HIT: 31, AILERON: 32, ELEVATOR: 33, RUDDER: 34, TRIM: 35, GEAR: 36,
  FLAPS: 37, FLAPS_INDEX: 38, FLAPS_LABEL: 39, SLATS: 40, SPOILERS: 41, SPEEDBRAKE: 42, REVERSER: 43, BRAKES: 44,
  FUEL: 45, MASS: 46, WARNINGS: 47, AP_ALTITUDE: 48, AP_HEADING: 49, AP_SPEED: 50, AP_MODE: 51, CANOPY: 52,
  TVC_PITCH: 53, ENG_COUNT: 54, ENG: 55, LEN: 63,
});
/** FW_STATE.FLAGS bits. */
export const FW_FLAG = Object.freeze({ ON_GROUND: 1, STALLED: 2, CRASHED: 4, GEAR_HANDLE_DOWN: 8, PARKING_BRAKE: 16, AP_ON: 32, ATHR: 64, LNAV: 128 });
/** Event type codes (gokyuzu-fdm events.rs `Ev`), index = code. */
export const EVENT_TYPES = [null, 'warning', 'gear', 'flaps', 'reverser', 'autopilot', 'afterburner', 'stall', 'touchdown', 'takeoff', 'ditch', 'crash', 'failure', 'nav'];
/** fixedwing.rs `Action` order. */
export const FW_ACTIONS = ['emergency', 'fireHandle', 'engineRestart', 'apuStart', 'gearAlternate', 'gear', 'flapsDown', 'flapsUp',
  'speedbrake', 'reverser', 'canopy', 'lights', 'autopilot', 'nav'];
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
  let cur = null;                // the model whose call is in progress (world callbacks, hits)
  let ex = null;
  let f64 = null;
  const mem = () => (f64 && f64.buffer === ex.memory.buffer ? f64 : (f64 = new Float64Array(ex.memory.buffer)));
  const imports = {
    gokyuzu_math: {
      gk_sin: Math.sin, gk_cos: Math.cos, gk_tan: Math.tan, gk_asin: Math.asin, gk_acos: Math.acos, gk_atan: Math.atan,
      gk_atan2: Math.atan2, gk_exp: Math.exp, gk_log: Math.log, gk_log2: Math.log2, gk_tanh: Math.tanh, gk_pow: Math.pow,
    },
    gokyuzu_world: {
      gk_ground: (x, z) => cur._world.getGroundHeight(x, z),
      gk_water: (x, z) => (cur._world.isWater(x, z) ? 1 : 0),
      gk_on_runway: (x, z) => (cur._world.isOnRunway(x, z) ? 1 : 0),
      // hit objects of the call in progress; slots are reused (no allocation once the array has grown)
      gk_hit: (x, y, z, r) => { const h = cur._world.hitTest(x, y, z, r); if (!h) return -1; cur._hits[cur._nHits] = h; return cur._nHits++; },
      gk_span: (x, z, out) => {
        const s = cur._world.getObstacleSpan(x, z);
        if (!s) return 0;
        const m = mem(); m[out >> 3] = s.bottom; m[(out >> 3) + 1] = s.top;
        return 1;
      },
      gk_obstacle_height: (x, z) => cur._world.getObstacleHeight(x, z),
    },
  };
  const mod = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  ex = (await WebAssembly.instantiate(mod, imports)).exports;

  function withBytes(str, fn) {
    if (str == null || str === '') return fn(0, 0);
    const b = enc.encode(str);
    const p = ex.gk_alloc(b.length);
    new Uint8Array(ex.memory.buffer, p, b.length).set(b);
    try { return fn(p, b.length); } finally { ex.gk_free(p, b.length); }
  }

  class FixedWingWasm {
    constructor(spec, { seed = (Date.now() ^ 0x9e3779b9) >>> 0 } = {}) {
      this.h = withBytes(JSON.stringify(spec), (p, n) => ex.gk_fw_new(p, n, seed >>> 0));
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
        const p = ex.gk_fw_state_ptr(this.h) >> 3;
        this._state = mem().subarray(p, p + FW_STATE.LEN);
      }
      return this._state;
    }
    /** Bind the world (capabilities and runways are read now; step(dt, input, world) rebinds when the object changes). */
    setWorld(w) {
      this._check();
      this._world = w || null;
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
      withBytes(w && w.runways ? JSON.stringify(w.runways) : '', (p, n) => ex.gk_fw_set_world(this.h, w ? 1 : 0, caps, p, n));
    }
    _check() { if (!this.h) throw new Error('gokyuzu-wasm: model disposed'); }
    /** Enter a call: one model call at a time (a world callback must not call into a model again). */
    _enter(world) {
      this._check();
      if (cur) throw new Error('gokyuzu-wasm: re-entrant call (a world callback called a model)');
      if (world !== undefined && world !== this._world) this.setWorld(world);
      cur = this; this._nHits = 0;
    }
    _leave() {
      cur = null;
      const s = this.state;
      if (this.crashHit === null && !Number.isNaN(s[FW_STATE.CRASH_HIT])) this.crashHit = this._hits[s[FW_STATE.CRASH_HIT]] ?? null;
      this._hits.fill(null, 0, this._nHits);
    }
    reset(start, o, world) {
      o = o || {};
      this._enter(world);
      try {
        this.crashHit = null;
        ex.gk_fw_reset(this.h, optNum(start.x), optNum(start.z), optNum(start.heading), optNum(start.altitude), optNum(start.speed),
          optNum(o.mass), optNum(o.fuel), optNum(o.flapIndex), optBool(o.gearDown), optNum(o.throttle), optNum(o.verticalSpeed),
          optBool(o.approach), optNum(o.bank), optBool(o.parkingBrake));
      } finally { this._leave(); }
    }
    step(dt, i, world) {
      i = i || {};
      this._enter(world);
      try { ex.gk_fw_step(this.h, dt, i.pitch ?? 0, i.roll ?? 0, i.yaw ?? 0, i.throttle ?? 0, i.brake ?? 0); } finally { this._leave(); }
    }
    /** Model.command(action): true / false / undefined like the JS. */
    command(action) {
      const k = FW_ACTIONS.indexOf(action);
      if (k < 0) return undefined;
      this._enter();
      let r;
      try { r = ex.gk_fw_command(this.h, k); } finally { this._leave(); }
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
          ex.gk_fw_inject(this.h, k, num(o.index), optBool(o.restartable), cause, num(o.delay), optBool(o.alternate), o.random ? 1 : 0, sp, sn, wp, wn, mp, mn) === 1)));
      } finally { this._leave(); }
    }
    /** failures.clear(kind): undefined / null = all, an unknown kind = nothing (like the JS). */
    clear(kind) {
      let k = 255;
      if (kind !== undefined && kind !== null) { k = FAIL_KINDS.indexOf(kind); if (k < 0) return; }
      this._enter();
      try { ex.gk_fw_clear(this.h, k); } finally { this._leave(); }
    }
    /** failures.has(kind). */
    has(kind) { this._check(); const k = FAIL_KINDS.indexOf(kind); return k >= 0 && (ex.gk_fw_failures_active(this.h) & (1 << k)) !== 0; }
    /** Bit mask of the active failures (bit k = FAIL_KINDS[k]). */
    get activeMask() { this._check(); return ex.gk_fw_failures_active(this.h); }
    /** failures.random: { mode, suspended, source, count, elapsed } (allocates: not for per-frame use). */
    get random() {
      this._check();
      const p = ex.gk_alloc(40);
      try { ex.gk_fw_random_get(this.h, p); this._rand.set(mem().subarray(p >> 3, (p >> 3) + 5)); } finally { ex.gk_free(p, 40); }
      const r = this._rand;
      return { mode: RANDOM_MODES[r[0]], suspended: r[1] === 1, source: r[2] === 1 ? 'manual' : 'auto', count: r[3], elapsed: r[4] };
    }
    /** failures.random writes: { mode?, suspended?, source? } (absent = unchanged). */
    setRandom({ mode, suspended, source } = {}) {
      this._check();
      ex.gk_fw_random_set(this.h, mode === undefined ? -1 : RANDOM_MODES.indexOf(mode), suspended === undefined ? -1 : suspended ? 1 : 0,
        source === undefined ? -1 : source === 'manual' ? 1 : 0);
    }
    /** failures.random.seed(n). */
    seedRandom(n) { this._check(); ex.gk_fw_random_seed(this.h, n >>> 0); }
    /** The game host's failure settings (failures.js _readHost); null = no game host. */
    setRandomHost(host) {
      this._check();
      if (!host) ex.gk_fw_random_host(this.h, 0, 0, 0);
      else ex.gk_fw_random_host(this.h, 1, Math.max(0, RANDOM_MODES.indexOf(host.mode)), host.hold ? 1 : 0);
    }
    /** Events of the last call: count, dropped (buffer overflow), `eventAt(i)` → Float64Array [type, code, a0..a5] view. */
    get eventCount() { this._check(); return ex.gk_fw_events_len(this.h); }
    get eventsDropped() { this._check(); return ex.gk_fw_events_dropped(this.h); }
    eventAt(i) { const p = (ex.gk_fw_events_ptr(this.h) >> 3) + i * 8; return mem().subarray(p, p + 8); }
    dispose() { if (this.h) { ex.gk_fw_free(this.h); this.h = 0; this._state = null; } }
  }

  return { exports: ex, createFixedWing: (spec, opts) => new FixedWingWasm(spec, opts) };
}

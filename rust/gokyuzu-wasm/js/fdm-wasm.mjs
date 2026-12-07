// Loader + thin adapter for the Rust FDM core (rust/gokyuzu-wasm, raw extern "C" exports; see docs/arch/rust-core.md).
//
//   const fdm = await loadFdmWasm(wasmBytes);            // ArrayBuffer / Uint8Array / WebAssembly.Module
//   const fw = fdm.createFixedWing(spec, { seed });      // spec = the aircraft JSON object
//   fw.setWorld(world);                                  // the same world object the JS model gets (or null)
//   fw.reset(start, opts); fw.step(dt, input);           // like FixedWingModel.reset / step
//   fw.state[FW_STATE.IAS], fw.events()                  // Float64Array view of the state block, decoded events
//
// Per step nothing is allocated on either side: inputs are call arguments, the state is a view into WASM memory
// (re-created only when memory grows). The world queries call back into the bound JS world object.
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
const CAUSES = { failure: 1, flameout: 2, fire: 3, shutdown: 4 };
const CAP = { ground: 1, water: 2, onRunway: 4, hitTest: 8, obstacleSpan: 16, obstacleHeight: 32, runways: 64 };

const enc = new TextEncoder();

export async function loadFdmWasm(source) {
  let world = null;              // the world of the call in progress
  let spanPtr = 0;               // its handle's span scratch (f64 × 2)
  let hits = [];                 // hitTest results of the call in progress (index = handle)
  let ex = null;
  let f64 = null;
  const mem = () => (f64 && f64.buffer === ex.memory.buffer ? f64 : (f64 = new Float64Array(ex.memory.buffer)));
  const imports = {
    gokyuzu_math: {
      gk_sin: Math.sin, gk_cos: Math.cos, gk_tan: Math.tan, gk_asin: Math.asin, gk_acos: Math.acos, gk_atan: Math.atan,
      gk_atan2: Math.atan2, gk_exp: Math.exp, gk_log: Math.log, gk_log2: Math.log2, gk_tanh: Math.tanh, gk_pow: Math.pow,
    },
    gokyuzu_world: {
      gk_ground: (x, z) => world.getGroundHeight(x, z),
      gk_water: (x, z) => (world.isWater(x, z) ? 1 : 0),
      gk_on_runway: (x, z) => (world.isOnRunway(x, z) ? 1 : 0),
      gk_hit: (x, y, z, r) => { const h = world.hitTest(x, y, z, r); if (!h) return -1; hits.push(h); return hits.length - 1; },
      gk_span: (x, z) => {
        const s = world.getObstacleSpan(x, z);
        if (!s) return 0;
        const m = mem(); m[spanPtr >> 3] = s.bottom; m[(spanPtr >> 3) + 1] = s.top;
        return 1;
      },
      gk_obstacle_height: (x, z) => world.getObstacleHeight(x, z),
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
      this.h = withBytes(JSON.stringify(spec), (p, n) => ex.gk_fw_new(p, n, seed));
      if (!this.h) throw new Error('gokyuzu-wasm: invalid spec');
      this._span = ex.gk_fw_span_ptr(this.h);
      this._world = null;
      this._state = null;
      this.hits = [];              // hitTest objects referenced by FW_STATE.CRASH_HIT / crash events (last call)
    }
    /** Float64Array view of the state block (cached; re-created only after the WASM memory grew). */
    get state() {
      if (!this._state || this._state.buffer !== ex.memory.buffer) {
        const p = ex.gk_fw_state_ptr(this.h) >> 3;
        this._state = mem().subarray(p, p + FW_STATE.LEN);
      }
      return this._state;
    }
    /** Bind the world (capabilities and runways are read now; call again when the world object changes). */
    setWorld(w) {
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
    _enter() { world = this._world; spanPtr = this._span; hits = this.hits; hits.length = 0; }
    reset(start, o = {}) {
      this._enter();
      const n = (v) => (v === undefined || v === null ? NaN : +v);
      const b = (v) => (typeof v === 'boolean' ? +v : NaN);
      ex.gk_fw_reset(this.h, start.x ?? 0, start.z ?? 0, n(start.heading), n(start.altitude), n(start.speed),
        n(o.mass), n(o.fuel), n(o.flapIndex), b(o.gearDown), n(o.throttle), n(o.verticalSpeed), b(o.approach), n(o.bank), b(o.parkingBrake));
    }
    step(dt, i) {
      this._enter();
      ex.gk_fw_step(this.h, dt, i.pitch ?? 0, i.roll ?? 0, i.yaw ?? 0, i.throttle ?? 0, i.brake ?? 0);
    }
    command(action) {
      this._enter();
      const k = FW_ACTIONS.indexOf(action);
      return k < 0 ? undefined : ex.gk_fw_command(this.h, k);
    }
    inject(kind, o = {}) {
      this._enter();
      const k = FAIL_KINDS.indexOf(kind);
      if (k < 0) return false;
      const num = (v) => (typeof v === 'number' ? v : NaN);
      const bool = (v) => (typeof v === 'boolean' ? +v : NaN);
      const cause = o.cause ? CAUSES[o.cause] ?? 5 : 0;
      return withBytes(o.systems ? String(o.systems) : '', (sp, sn) => withBytes(o.which || '', (wp, wn) => withBytes(o.mode || '', (mp, mn) =>
        ex.gk_fw_inject(this.h, k, num(o.index), bool(o.restartable), cause, num(o.delay), bool(o.alternate), o.random ? 1 : 0, sp, sn, wp, wn, mp, mn) === 1)));
    }
    clear(kind) { this._enter(); const k = FAIL_KINDS.indexOf(kind); ex.gk_fw_clear(this.h, k < 0 ? 255 : k); }
    /** Events of the last call: number of records; `eventAt(i)` → Float64Array [type, code, a0..a5] (view, no copy). */
    get eventCount() { return ex.gk_fw_events_len(this.h); }
    eventAt(i) { const p = (ex.gk_fw_events_ptr(this.h) >> 3) + i * 8; return mem().subarray(p, p + 8); }
    dispose() { if (this.h) { ex.gk_fw_free(this.h); this.h = 0; } }
  }

  return { exports: ex, createFixedWing: (spec, opts) => new FixedWingWasm(spec, opts) };
}

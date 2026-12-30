// FlightView (docs/arch/sim-split.md): the render side's flight. Same property names as the flight model
// (CONTRACTS-SF.md §6.3), read from the snapshot (src/sim/schema.js) by one view.sync() per frame into persistent
// mirror objects: position / quaternion / velocity / angularVelocity are THREE objects that are never replaced, the
// nested objects (warnings, autopilot, engines[i], nav, assist …) keep their identity across frames and their key order
// follows the model's (main.js warnMask iterates warnings). The methods that change the flight (command, reset,
// setAssist, engageNav, setRoute, failures.inject / clear …) go to the host as commands; on() subscribes to the
// simulation's events.
//
// In-thread host (src/sim/host.js, the default): commands run at once and return the model's value, events are
// delivered synchronously from inside the step after a fresh publish + sync (handlers see the state the model has at
// that moment), so every consumer behaves exactly as with the model. Worker host: commands are queued (return values
// are the last acknowledged ones), events arrive with the next snapshot.
import * as THREE from 'three';
import { SLOT, H, loadIndex } from './schema.js';

export class FlightView {
  constructor({ layout, f64, strings, refs, host }) {
    Object.defineProperties(this, {
      _L: { value: layout }, _f64: { value: f64 }, _strings: { value: strings }, _refs: { value: refs },
      _host: { value: host, writable: true },
      _fuelUnlimited: { value: false, writable: true },   // the menu's "Sınırsız yakıt" (setUnlimitedFuel)
      _resets: { value: 0, writable: true },   // reset() calls (src/core/flight-stats.js: a new crash-context segment)
      _i32: { value: new Int32Array(f64.buffer, f64.byteOffset + H.activeI32 * 8, 2) },
      _seq: { value: -1, writable: true }, _shapeSeq: { value: -1, writable: true }, _slot: { value: -1, writable: true },
      _handlers: { value: {} },
      _m: { value: layout.groups.map(() => null), writable: true },   // mirror per group (object, array, Map)
      _ops: { value: layout.groups.map(() => null), writable: true }, // per group: decoded shape (fields in key order)
      _keys: { value: layout.groups.map(() => ''), writable: true },  // per group: shape signature (rebuild check)
      _elemMask: { value: layout.groups.map(() => null), writable: true },
      _pool: { value: layout.groups.map(() => []) },                   // map groups: one record object per kind
      spec: { value: null, writable: true, enumerable: false },
      visual: { value: {}, writable: true, enumerable: false },
      // the simulation time this pose belongs to, exact to the frame (visual.time counts whole sub-steps); what moves
      // beside the aircraft in the same air (the tanker) has to follow this clock
      simTime: { value: 0, writable: true, enumerable: false },
    });
    // persistent THREE objects (never replaced: the camera rig, the rig sync and the audio keep references)
    this.position = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();
    this.failures = makeFailures(this);
    const G = layout.groups;
    for (let gi = 0; gi < G.length; gi++) {
      const g = G[gi];
      if (g.id === 'root') this._m[gi] = this;
      else if (g.source === 'visual' && g.parentIndex < 0) this._m[gi] = this.visual;
      else if (g.array) this._m[gi] = [];
      else if (g.map) { this._m[gi] = this.failures.active; this._elemMask[gi] = new Array(g.elements).fill(-1); }
      else if (g.key === 'failures.random') this._m[gi] = this.failures._randomRaw;
      else this._m[gi] = {};
      if (g.id === 'assist') decorateAssist(this, this._m[gi]);
    }
  }

  // ------------------------------------------------------------------------------------------------- reading
  /** Copy the active snapshot into the mirror objects (no-op when nothing new was published). true = updated. */
  sync() {
    // seqlock (src/sim/publisher.js): a slot whose seq changed (or is -1) during the copy was being rewritten → again
    for (let tries = 0; tries < 4; tries++) {
      const slot = loadIndex(this._i32, 0), base = this._L.slotBase[slot];
      const seq = this._f64[base + SLOT.seq];
      if (seq === this._seq) return false;
      if (seq < 0) continue;
      this._copy(base);
      if (this._f64[base + SLOT.seq] === seq) { this._seq = seq; this._slot = slot; return true; }
    }
    return false;
  }

  _copy(base) {
    const f64 = this._f64, L = this._L;
    this.simTime = f64[base + SLOT.simTime];
    if (f64[base + SLOT.shapeSeq] !== this._shapeSeq) { this._shapeSeq = f64[base + SLOT.shapeSeq]; this._reshape(base); }
    const G = L.groups, M = this._m;
    for (let gi = 0; gi < G.length; gi++) {
      const g = G[gi];
      const present = f64[base + g.present];
      let mirror = M[gi];
      if (g.parentIndex >= 0) {
        const pg = G[g.parentIndex];
        if (f64[base + pg.present] !== 1 && pg.parentIndex >= 0) continue;   // parent missing: its own key says so
        const parent = M[g.parentIndex];
        if (g.map || g.key === 'failures.random') {
          if (g.key === 'failures.random') { this.failures.random = present === 1 ? this.failures._random : null; }
        } else if (present === 1) { if (parent[g.key] !== mirror) parent[g.key] = mirror; }
        else if (present === 0) { if (parent[g.key] !== null) parent[g.key] = null; }
        else if (g.key in parent && parent[g.key] !== undefined) parent[g.key] = undefined;
      }
      if (present !== 1) continue;
      let ops = this._ops[gi];
      if (ops === null) ops = this._shapeOf(gi, base);   // (absent at the last reshape)
      if (g.array) {
        const n = f64[base + g.count];
        while (mirror.length < n) mirror.push({});
        if (mirror.length !== n) mirror.length = n;
        for (let e = 0; e < n; e++) {
          const el = mirror[e];
          if (el.__shape !== this._keys[gi]) shapeObject(el, ops, this._keys[gi]);
          this._read(g, ops, el, base + g.data + e * g.elemSize);
        }
      } else if (g.map) {
        const bits = f64[base + g.count], masks = this._elemMask[gi];
        for (let e = 0; e < g.elements; e++) {
          const kind = g.map[e];
          if (!(bits & (1 << e))) { if (mirror.has(kind)) mirror.delete(kind); masks[e] = -1; continue; }
          const eb = base + g.data + e * g.elemSize;
          const fm = f64[eb + g.elemSize - 1];
          let el = this._pool[gi][e];
          if (!el || masks[e] !== fm) {   // a new failure (or other options): a new record object, as inject() makes
            el = this._pool[gi][e] = {};
            for (const f of g.fields) if (fm & (1 << f.index)) el[f.name] = undefined;
            masks[e] = fm;
            if (mirror.has(kind)) mirror.delete(kind);
          }
          this._readMap(g, el, eb, fm);
          if (mirror.get(kind) !== el) mirror.set(kind, el);
        }
      } else if (g.key === 'failures.random') {
        this._read(g, ops, mirror, base + g.data);
        this.failures._syncRandom(mirror);
      } else {
        if (g.parentIndex >= 0 && mirror.__shape !== this._keys[gi]) shapeObject(mirror, ops, this._keys[gi]);
        this._read(g, ops, mirror, base + g.data);
      }
    }
  }

  /** New shapes: rebuilt now for the groups this slot has, on their next appearance for the others. */
  _reshape(base) {
    const f64 = this._f64, G = this._L.groups;
    for (let gi = 0; gi < G.length; gi++) this._ops[gi] = null;
    for (let gi = 0; gi < G.length; gi++) if (f64[base + G[gi].present] === 1) this._shapeOf(gi, base);
  }
  _shapeOf(gi, base) {
    const f64 = this._f64, g = this._L.groups[gi];
    const n = f64[base + g.shapeLen];
    const ops = [];
    for (let j = 0; j < n; j++) ops.push(g.fields[f64[base + g.shape + j]]);
    this._ops[gi] = ops;
    this._keys[gi] = ops.map((f) => f.name).join(',');
    return ops;
  }

  _read(g, ops, obj, eb) {
    const f64 = this._f64, vals = eb + g.words;
    for (let j = 0; j < ops.length; j++) {
      const f = ops[j];
      const o = vals + f.val;
      switch (f.type) {
        case 'f': obj[f.name] = f64[o]; break;
        case 'b': obj[f.name] = (f64[eb + (f.bit >> 5)] & (1 << (f.bit & 31))) !== 0; break;
        case 'n': {
          const w = f64[eb + (f.bit >> 5)], b = f.bit & 31;
          obj[f.name] = (w & (1 << b)) !== 0 ? null : (w & (1 << (b + 1))) !== 0 ? undefined : f64[o];
          break;
        }
        case 's': obj[f.name] = this._strings.str(f64[o]); break;
        case 'r': obj[f.name] = this._refs.ref(f64[o]); break;
        case 'v3': obj[f.name].set(f64[o], f64[o + 1], f64[o + 2]); break;
        case 'q4': obj[f.name].set(f64[o], f64[o + 1], f64[o + 2], f64[o + 3]); break;
        default: {   // aN: persistent array
          const n = f64[o];
          let a = obj[f.name];
          if (n < 0) { if (a !== undefined) obj[f.name] = undefined; break; }
          if (!Array.isArray(a)) a = obj[f.name] = [];
          if (a.length !== n) a.length = n;
          for (let i = 0; i < n; i++) a[i] = f64[o + 1 + i];
        }
      }
    }
  }

  _readMap(g, el, eb, mask) {
    const f64 = this._f64, vals = eb + g.words;
    for (const f of g.fields) {
      if (!(mask & (1 << f.index))) continue;
      const o = vals + f.val;
      const v = f.type === 'b' ? (f64[eb + (f.bit >> 5)] & (1 << (f.bit & 31))) !== 0 : f.type === 's' ? this._strings.str(f64[o]) : f64[o];
      if (el[f.name] !== v) el[f.name] = v;
    }
  }

  /** Snapshot sequence number of the last sync (tests). */
  get seq() { return this._seq; }
  /** Number of reset() calls so far (R, the automatic reset, mission retries, "Son yaklaşmaya git"). */
  get resets() { return this._resets; }
  /**
   * VisualState (the same object every frame, like the model's). In-thread the host calls the model's
   * getVisualState() as the caller did before the split (it advances the fixed-wing wheel-speed decay); a remote host
   * answers with the frame's snapshot.
   */
  getVisualState() { return this._host && this._host.visual ? this._host.visual() : this.visual; }

  // ------------------------------------------------------------------------------------------------- events
  // In-thread every handler is its own subscription on the model (host.listen), at its own place in the model's
  // listener list: handlers still on the model and handlers on the view keep today's order while consumers move over,
  // and each one sees the model's state as of its turn (an earlier handler may have changed it). A host without
  // listen() (the worker) delivers events from its ring through _dispatch, in the view's subscription order.
  on(event, cb) {
    const list = this._handlers[event] || (this._handlers[event] = []);
    const h = this._host;
    if (h && h.listen) list.push({ cb, sub: h.listen(event, cb) });
    else { if (!list.length && h && h.subscribe) h.subscribe(event); list.push({ cb, sub: null }); }
  }
  off(event, cb) {
    const l = this._handlers[event];
    if (!l) return;
    const i = l.findIndex((e) => e.cb === cb);
    if (i < 0) return;
    if (l[i].sub) l[i].sub.dead = true;   // (the model has no off(): its wrapper stays, inert)
    l.splice(i, 1);
  }
  /** Host → view: one event (handlers run in subscription order; a throwing handler does not stop the others). */
  _dispatch(event, info) {
    const l = this._handlers[event];
    if (!l) return;
    for (let i = 0; i < l.length; i++) { try { l[i].cb(info); } catch (e) { console.error(e); } }
  }

  // ------------------------------------------------------------------------------------------------- commands
  command(action, fraction) {
    return fraction === undefined ? this._host.exec('command', action) : this._host.exec('command', action, fraction);
  }
  reset(start, world, opts) {   // (the world is the host's)
    // The first contact/ground query runs synchronously, before the camera
    // moves. A restart may be thousands of kilometres from the last frame.
    world?.terrain?.preparePosition?.(start);
    this._resets++;
    const r = this._host.exec('reset', start, opts);
    if (this._fuelUnlimited) this._host.exec('command', 'unlimitedFuel');   // (the model clears it at every reset)
    return r;
  }
  /** The menu's "Sınırsız yakıt" (free flight): no fuel burn from now on, kept across resets (missions, gpu-resume, R).
   *  Off takes effect at the next reset (the model has no action that turns it off: main.js decides once per flight). */
  setUnlimitedFuel(on) {
    this._fuelUnlimited = !!on;
    if (on) this._host.exec('command', 'unlimitedFuel');
    return this._fuelUnlimited;
  }
  setAssist(on) { this._host.exec('setAssist', on); return this.assist; }
  /** Weather (src/flight/weather.js settings, null = off); returns the normalized settings. */
  setWeather(cfg) { return this._host.exec('setWeather', cfg ?? null); }
  /** Gross weight, kg (the helicopter: water taken on and dropped, people aboard; a model without it ignores this). About
   *  3 ms of the simulation each time (the hover trim table): in steps, never every frame. A reset keeps the last value. */
  setMass(kg) { this._host.exec('setMass', kg); }
  engageNav() { return this._host.exec('engageNav'); }
  setRoute(route) {   // (a reference: the route stays a main-thread object; a worker host mirrors it)
    return this._host.setRoute ? this._host.setRoute(route) : this._host.exec('setRoute', route ? this._refs.id(route) : -1);
  }
  failEngine(i, failed = true) { return this._host.exec('failEngine', i, failed); }
  /** Autopilot targets (gpu-resume: re-engaged with the saved altitude / heading / speed). */
  setAutopilotTargets(t) { return this._host.exec('apTargets', t); }
  /** The input module adopted pendingThrottle (input.js syncFromModel). */
  clearPendingThrottle() { return this._host.exec('clearPendingThrottle'); }
  step() { throw new Error('FlightView.step: the host steps the simulation (src/sim/host.js)'); }
}
for (const k of ['command', 'reset', 'setUnlimitedFuel', 'setAssist', 'setWeather', 'setMass', 'engageNav', 'setRoute', 'failEngine', 'setAutopilotTargets', 'clearPendingThrottle', 'getVisualState', 'on', 'off', 'sync', 'step', '_dispatch', '_read', '_readMap', '_reshape', '_shapeOf', '_copy']) {
  Object.defineProperty(FlightView.prototype, k, { enumerable: false });
}

/** Rebuild an object's keys in the snapshot's key order (identity kept: consumers hold these objects). */
function shapeObject(obj, ops, sig) {
  const want = ops.map((f) => f.name);
  const have = Object.keys(obj);
  let same = have.length === want.length;
  for (let i = 0; same && i < want.length; i++) if (have[i] !== want[i]) same = false;
  if (!same) {
    const keep = {};
    for (const k of have) { keep[k] = obj[k]; delete obj[k]; }
    for (const f of ops) obj[f.name] = keep[f.name];
  }
  Object.defineProperty(obj, '__shape', { value: sig, writable: true, configurable: true, enumerable: false });
}

/** flight.failures on the view: active (Map kind → options), random, inject / clear / has / supports. */
function makeFailures(view) {
  const random = {};
  const kinds = ['engine', 'engineAll', 'fire', 'hydraulic', 'gear', 'tailRotor'];
  Object.defineProperty(random, 'seed', { value: (n) => view._host.exec('failRandom', 'seed', n), enumerable: false });
  const fl = {
    active: new Map(),
    random,
    _random: random,
    _randomRaw: {},
    /** Snapshot → the facade (`suspended` is an accessor: writing it is a command). */
    _syncRandom(raw) { for (const k in raw) { if (k === 'suspended') suspended = raw.suspended; else random[k] = raw[k]; } },
    inject: (kind, opts) => view._host.exec('failInject', kind, opts || {}),
    clear: (kind) => view._host.exec('failClear', kind),
    has: (kind) => fl.active.has(kind),
    supports: (kind) => { const i = kinds.indexOf(kind); return i >= 0 && (view._f64[H.supports] & (1 << i)) !== 0; },
  };
  // writable switches of the scheduler (missions: suspended = true) become commands
  let suspended = false;
  Object.defineProperty(random, 'suspended', {
    get: () => suspended,
    set: (v) => { view._host.exec('failRandom', 'suspended', v); },
    enumerable: true, configurable: true,
  });
  for (const k of ['_random', '_randomRaw', '_syncRandom']) Object.defineProperty(fl, k, { enumerable: false });
  return fl;
}

/** assist.requestApproach / cancelApproach on the mirror (src/ui/assist-hud.js): commands. */
function decorateAssist(view, a) {
  Object.defineProperty(a, 'requestApproach', { value: (world, want = null) => view._host.exec('assistApproach', true, want), enumerable: false });
  Object.defineProperty(a, 'cancelApproach', { value: (silent) => view._host.exec('assistApproach', false, silent), enumerable: false });
  Object.defineProperty(a, 'setEnabled', { value: (on) => view._host.exec('setAssist', on), enumerable: false });
}


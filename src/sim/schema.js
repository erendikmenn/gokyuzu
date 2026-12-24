// Flight snapshot schema (docs/arch/sim-split.md): the one description of what the simulation publishes after each
// step and what the render side reads. Everything else in src/sim is generated from it: the slot offsets (layout()),
// the publisher (publisher.js), the FlightView mirror objects (view.js) and, later, the Rust #[repr(C)] struct.
//
// Buffer: one Float64Array (a SharedArrayBuffer when the page is cross-origin isolated, else a plain ArrayBuffer whose
// copies travel by postMessage). All values are Float64; booleans are bits of 32-bit flag words stored as Float64;
// strings are ids into a string table (static seeds below, so the common values have fixed ids; other strings are
// interned at run time and announced to a remote reader by an 'intern' event); object references (a runway, the route)
// are ids into a reference table (same realm: the object itself; a worker resolves them by name, see the doc).
//
//   [ header | slot 0 | slot 1 | input block | command ring | event ring ]
//
// Two snapshot slots: the writer marks the inactive one (seq = -1), fills it, sets its seq and then stores the active
// index (an Int32 at header slot activeI32, Atomics.store); a reader checks the slot's seq before and after its copy
// (src/sim/publisher.js: slot protocol) and keeps its own previous copy for interpolation. Each slot starts with its own seq / simTick / simTime /
// shapeSeq, then one region per group (see GROUPS): present flag, element count, shape (the model's key order as field
// indices), flag words, values.
//
// Field types:
//   f   number (Float64)
//   n   number, null or undefined (value + two flag bits)
//   b   boolean (one flag bit)
//   s   string, null or undefined (string id; -1 = null, -2 = undefined)
//   r   object reference or null (reference id; -1 = null, -2 = undefined)
//   v3  THREE.Vector3 (x, y, z; the view keeps one persistent Vector3)
//   q4  THREE.Quaternion (x, y, z, w; persistent Quaternion)
//   a<N> array of up to N numbers (count + values; persistent array)
// No three.js import here: this file is shared with the worker and the server.

export const SCHEMA_VERSION = 1;
export const AIRCRAFT_IDS = ['a320neo', 'b737', 'f16', 'f22', 'uh60', 'nf5', 'kaan', 'f35', 'f4'];   // (append only: the index is on the wire)
export const MAX_ENGINES = 4;
export const FAILURE_KINDS = ['engine', 'engineAll', 'fire', 'hydraulic', 'gear', 'tailRotor'];   // = src/flight/failures.js

// ---------------------------------------------------------------------------------------------------------- groups
// A group mirrors one object of the model (path from its parent group). `complete`: every own key of the model's object
// must be a field here (tests/sim.test.mjs checks it; consumers iterate these objects, e.g. main.js warnMask). Other
// groups publish only the listed keys. `nullable`: the object may be null / missing (the view then holds null).
// `array`: up to N elements with the same fields (the shape is the first element's). `map`: a Map keyed by the listed
// keys (failures.active). `source: 'visual'`: filled from getVisualState() by publishVisual(), not from the model.
const F = (s) => s.trim().split(/\s+/).map((t) => { const [name, type] = t.split(':'); return { name, type: type || 'f' }; });

export const GROUPS = [
  { id: 'root', parent: null, key: null, fields: F(`
    position:v3 quaternion:q4 velocity:v3 angularVelocity:v3
    airspeed ias mach altitude agl heading pitch roll verticalSpeed gForce aoa sideslip groundSpeed
    throttle onGround:b stalled:b crashed:b crashReason:s crashCause:s ditched:b tailStrike:b
    aileron elevator rudder trim
    gear gearHandleDown:b flaps flapsIndex flapsLabel:s slats spoilers speedbrake reverser brakes fuel mass
    parkingBrake:b autobrake:s athrMode:s canopy buffet pendingThrottle:n
    rotorRPM collective torque
    category:s law:s fighter:b gearHeight tailStrikeDeg
    controlLaw:s apu:s rat:b epu:b
    stabilator stabilatorAuto:b vibration thrust power doors
    reverserCmd:b hasReverser:b failSupport
  `) },
  { id: 'warnings', parent: 'root', key: 'warnings', complete: true, fields: F(`
    stall:b overspeed:b gear:b bank:b sinkRate:b pullUp:b engineFail:b engineFire:b hydraulic:b gearUnsafe:b
    lowEnergy:b alphaFloor:b togaLock:b lowSpeed:b lowRotor:b highRotor:b overtorque:b vrs:b lowFuel:b tailRotor:b
  `) },
  { id: 'autopilot', parent: 'root', key: 'autopilot', complete: true, fields: F(`
    on:b altitude heading speed mode:s athr:b lnav:b approachRunway:s navHover:b radar:b
  `) },
  { id: 'vSpeeds', parent: 'root', key: 'vSpeeds', nullable: true, complete: true, fields: F(`
    vs1g vls vapp vr v2 vref vmo mmo vfe vfeNext vle greenDot
  `) },
  { id: 'tvc', parent: 'root', key: 'tvc', nullable: true, complete: true, fields: F('pitch yaw') },
  { id: 'hydraulics', parent: 'root', key: 'hydraulics', nullable: true, complete: true, fields: F('G:b Y:b B:b A:b') },
  { id: 'failInfo', parent: 'root', key: 'failInfo', nullable: true, complete: true, fields: F(`
    fireUnhandled:b fireIndex restartable:b relighting:b gearAlt:b gearAltOk:b apuAvail:b glideKt
  `) },
  { id: 'lights', parent: 'root', key: 'lights', nullable: true, complete: true, fields: F('nav:b strobe:b beacon:b landing:b taxi:b') },
  { id: 'engines', parent: 'root', key: 'engines', array: MAX_ENGINES, fields: F(`
    n1 thrust afterburner fuelFlow nozzle reverser failed:b fire:b out:b power torque running:b cause:s
  `) },
  { id: 'nav', parent: 'root', key: 'nav', nullable: true, complete: true, fields: F(`
    valid:b index count name:s kind:s dist brg course xtk along legLength trackCmd alt speed phase:s appArm:b rw:r
    hover:b hx hz hAlt remaining seq finished:b route:r turnRadius legSpeed spdMach spdAuto:b
  `) },
  { id: 'assist', parent: 'root', key: 'assist', nullable: true, fields: F(`
    on:b phase:s cue:s prot:s climbout:b landedApp:b manualApp:b kind:s cat:s
  `) },
  { id: 'assistApp', parent: 'assist', key: 'app', nullable: true, fields: F(`
    rw:r name:s via:s stage:s gateDist along lateral dist vert dir glide trackCmd t water:b blocked:b
  `) },
  { id: 'assistAt', parent: 'assist', key: 'at', nullable: true, fields: F('on:b tgt') },
  { id: 'failActive', parent: 'root', key: 'failures.active', map: FAILURE_KINDS, fields: F(`
    index restartable:b cause:s delay systems:s which:s alternate:b mode:s random:b
  `) },
  { id: 'failRandom', parent: 'root', key: 'failures.random', nullable: true, fields: F('mode:s suspended:b source:s elapsed count') },
  // ---- VisualState (getVisualState(), CONTRACTS-SF.md §6.2): published once per frame where main.js read it
  { id: 'visual', parent: null, key: null, source: 'visual', complete: true, fields: F(`
    time airspeed mach onGround:b aoa aileron elevator rudder flaps slats spoilers speedbrake gear
    gearCompression:a16 wheelSpeed canopy buffet steer trim athr:b stabilator vibration
  `) },
  { id: 'visEngines', parent: 'visual', key: 'engines', array: MAX_ENGINES, complete: true, fields: F('n1 throttle afterburner nozzle reverser') },
  { id: 'visTvc', parent: 'visual', key: 'tvc', complete: true, fields: F('pitch yaw') },
  { id: 'visRotor', parent: 'visual', key: 'rotor', nullable: true, complete: true, fields: F(`
    rpm collective cyclicX cyclicY pedal omega tailOmega coning tiltLon tiltLat
  `) },
  { id: 'visLights', parent: 'visual', key: 'lights', complete: true, fields: F('nav:b strobe:b beacon:b landing:b taxi:b') },
];

// Root fields that are not keys of the model: reach-ins into its internals, computed by the publisher (always present).
export const DERIVED = {
  reverserCmd: (m) => !!(m.sys && m.sys.reverserCmd),            // touch.js REV button state (was f.sys.reverserCmd)
  hasReverser: (m) => !!(m.pp && m.pp.hasRev),                   // touch.js REV button shown (was f.pp.hasRev)
  failSupport: (m) => {                                          // bit i: failures.supports(FAILURE_KINDS[i])
    let b = 0;
    if (m.failures && m.failures.supports) for (let i = 0; i < FAILURE_KINDS.length; i++) if (m.failures.supports(FAILURE_KINDS[i])) b |= 1 << i;
    return b;
  },
};
export const DERIVED_ONCE = { failSupport: true };   // computed when a model is attached (static per aircraft)


// ---------------------------------------------------------------------------------------------------------- strings
// Seeds: fixed ids for the common values (flap labels, crash causes, modes …). Anything else is interned at run time.
export const STRING_SEEDS = [
  '', 'UP', '0', '1', '1+F', '2', '3', 'FULL', '5', '10', '15', '25', '30', '40', 'OTO', 'İNİŞ', '—',
  'stall', 'lowspeed', 'collective', 'A.FLOOR', 'TOGA LK', 'RTO', 'LO', 'MED', 'MAX', 'HI',
  'normal', 'alternate', 'direct', 'manual', 'degraded', 'off', 'start', 'on',
  'fighter', 'airliner', 'helicopter', 'airbus', 'conventional', 'f16', 'f22',
  'enroute', 'approach', 'final', 'hover', 'done', 'nav',
  'failure', 'flameout', 'fire', 'shutdown', 'drive', 'fixed', 'nose', 'left', 'right', 'all',
  'rare', 'realistic', 'auto', 'ground', 'takeoff', 'initial', 'flight', 'rollout', 'gate', 'button', 'fixedwing',
];

export class StringTable {
  constructor(seeds = STRING_SEEDS) { this.list = []; this.ids = new Map(); this.onIntern = null; for (const s of seeds) this.id(s); }
  /** Id of a string (interned on first sight); null → -1, undefined → -2. */
  id(s) {
    if (s === null) return -1;
    if (s === undefined) return -2;
    let i = this.ids.get(s);
    if (i === undefined) {
      i = this.list.length; this.list.push(s); this.ids.set(s, i);
      if (this.onIntern) this.onIntern(i, s);
    }
    return i;
  }
  str(i) { return i === -1 ? null : i === -2 ? undefined : this.list[i]; }
  /** A remote table learns an interned string (worker 'intern' event). */
  set(i, s) { this.list[i] = s; this.ids.set(s, i); }
}

/** Object references (runways, the route): same realm → the object itself. -1 null, -2 undefined. */
export class RefTable {
  constructor() { this.list = []; this.ids = new Map(); }
  id(o) {
    if (o === null) return -1;
    if (o === undefined) return -2;
    let i = this.ids.get(o);
    if (i === undefined) { i = this.list.length; this.list.push(o); this.ids.set(o, i); }
    return i;
  }
  ref(i) { return i === -1 ? null : i === -2 ? undefined : this.list[i]; }
  /** A remote table learns a reference (the worker announces its ids; the page resolves them to its own objects). */
  set(i, o) { this.list[i] = o; if (o !== null && typeof o === 'object') this.ids.set(o, i); }
  clear() { this.list.length = 0; this.ids.clear(); }
}

// ---------------------------------------------------------------------------------------------------------- layout
// header
export const H = {
  schemaVersion: 0, aircraftId: 1, writes: 3, layoutSize: 4, strings: 5, supports: 6,
  cmdHead: 8, cmdTail: 9, evHead: 10, evTail: 11, ackSeq: 12, ackValue: 13, ackKind: 14,
  activeI32: 15,   // 8 bytes read as two Int32 (Atomics): [active slot index, spare]
  size: 16,
};
// per slot
export const SLOT = { seq: 0, simTick: 1, simTime: 2, shapeSeq: 3, size: 4 };
// input block (main → sim, latest wins)
export const INPUT_FIELDS = ['inputSeq', 'pitch', 'roll', 'yaw', 'throttle', 'brake'];
// command ring (main → sim): fixed records; event ring (sim → main)
export const CMD = { records: 64, size: 64 };
export const EV = { records: 128, size: 64 };

const slotsOf = (t) => (t === 'v3' ? 3 : t === 'q4' ? 4 : t[0] === 'a' ? 1 + Number(t.slice(1)) : t === 'b' ? 0 : 1);
const bitsOf = (t) => (t === 'b' ? 1 : t === 'n' ? 2 : 0);

/**
 * Offsets for every group and field. Pure function of GROUPS: the Rust side generates its struct from the same list
 * (tests/sim-schema.test.mjs prints the summary). Returns { groups, byId, slotSize, slotBase[2], input, cmd, ev, size }.
 */
export function layout(groupList = GROUPS) {
  const groups = [];
  let off = SLOT.size;
  for (const g of groupList) {
    const n = g.array || (g.map ? g.map.length : 1);
    const nf = g.fields.length;
    let bits = 0, vals = 0;
    const fields = g.fields.map((f, i) => {
      if (bitsOf(f.type) === 2 && (bits & 31) === 31) bits++;   // the two bits of an 'n' field share one word
      const o = { name: f.name, type: f.type, index: i, bit: bitsOf(f.type) ? bits : -1, val: slotsOf(f.type) ? vals : -1 };
      if (f.type[0] === 'a') o.max = Number(f.type.slice(1));
      bits += bitsOf(f.type); vals += slotsOf(f.type);
      return o;
    });
    const words = Math.ceil(bits / 32);
    if (words > 4) throw new Error(`schema: group ${g.id} has more than 128 flag bits`);
    const elemSize = words + vals + (g.map ? 1 : 0);   // map elements end with their field-presence mask
    const G = {
      ...g, fields, nFields: nf, elements: n, words, elemSize,
      present: off, count: off + 1, shapeLen: off + 2, shape: off + 3, data: off + 3 + nf,
    };
    off = G.data + n * elemSize;
    groups.push(G);
  }
  const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
  for (const g of groups) g.parentIndex = g.parent ? groups.indexOf(byId[g.parent]) : -1;
  const slotSize = off;
  const slotBase = [H.size, H.size + slotSize];
  const input = H.size + 2 * slotSize;
  const cmd = input + INPUT_FIELDS.length;
  const ev = cmd + CMD.records * CMD.size;
  const size = ev + EV.records * EV.size;
  return { version: SCHEMA_VERSION, groups, byId, slotSize, slotBase, input, cmd, ev, size };
}

/** Bit position of a field inside its element (flag words first, then values). */
export function bitAddress(group, field, element = 0) {
  const base = group.data + element * group.elemSize;
  return { word: base + (field.bit >> 5), mask: 1 << (field.bit & 31) };
}

/** The active slot index is read and written through these two. Safari before 16.4 has no Atomics on a page that is not
 *  cross-origin isolated ("Can't find variable: Atomics": no flight started there); without it no buffer is shared either
 *  (createBuffer), one thread reads and writes, and a plain access is the same. */
const ATOMIC = typeof Atomics !== 'undefined';
export const loadIndex = ATOMIC ? (i32, at) => Atomics.load(i32, at) : (i32, at) => i32[at];
export const storeIndex = ATOMIC ? (i32, at, v) => Atomics.store(i32, at, v) : (i32, at, v) => (i32[at] = v);

/** A new snapshot buffer (shared when possible). */
export function createBuffer(L = layout(), { shared = false } = {}) {
  const bytes = L.size * 8;
  const buf = shared && typeof SharedArrayBuffer === 'function' ? new SharedArrayBuffer(bytes) : new ArrayBuffer(bytes);
  const f64 = new Float64Array(buf);
  f64[H.schemaVersion] = SCHEMA_VERSION;
  f64[H.layoutSize] = L.size;
  f64[H.aircraftId] = -1;
  return f64;
}

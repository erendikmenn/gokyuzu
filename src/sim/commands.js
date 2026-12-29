// Command ring (main → sim) and event ring (sim → main) of the snapshot buffer (src/sim/schema.js), and the sim-side
// command dispatcher. Records are fixed size (CMD.size / EV.size Float64): [code, seq, argc, args …]; an argument is
// a tag + value(s): numbers, booleans, strings (string table ids), object references (reference table ids), Vector3
// and flat objects (key id + value pairs, one level of nesting) — enough for every command and event the flight
// models have. No three.js import (the worker and the server use this file).
import { H, CMD, EV } from './schema.js';

// command codes: the stable numbering is part of the protocol (Rust side: enum Command)
export const COMMANDS = ['command', 'reset', 'setAssist', 'engageNav', 'setRoute', 'failEngine', 'failInject', 'failClear',
  'failRandom', 'apTargets', 'clearPendingThrottle', 'assistApproach', 'setWeather', 'setMass', 'restoreNavTargets'];
const CODE = Object.fromEntries(COMMANDS.map((n, i) => [n, i]));

const T_UNDEF = 0, T_NULL = 1, T_NUM = 2, T_BOOL = 3, T_STR = 4, T_REF = 5, T_OBJ = 6, T_VEC = 7;

/** Write one value at f64[o]; returns the next offset (throws when the record is full). */
export function encodeValue(f64, o, end, v, ctx, depth = 0) {
  if (o + 1 >= end) throw new Error('sim record overflow');
  if (v === undefined) { f64[o] = T_UNDEF; return o + 1; }
  if (v === null) { f64[o] = T_NULL; return o + 1; }
  switch (typeof v) {
    case 'number': f64[o] = T_NUM; f64[o + 1] = v; return o + 2;
    case 'boolean': f64[o] = T_BOOL; f64[o + 1] = v ? 1 : 0; return o + 2;
    case 'string': f64[o] = T_STR; f64[o + 1] = ctx.strings.id(v); return o + 2;
    case 'object': {
      if (v.isVector3) { if (o + 4 > end) throw new Error('sim record overflow'); f64[o] = T_VEC; f64[o + 1] = v.x; f64[o + 2] = v.y; f64[o + 3] = v.z; return o + 4; }
      if (depth > 0 || Array.isArray(v) || Object.getPrototypeOf(v) !== Object.prototype) { f64[o] = T_REF; f64[o + 1] = ctx.refs.id(v); return o + 2; }
      f64[o] = T_OBJ;
      const nAt = o + 1;
      let n = 0;
      o += 2;
      for (const k in v) {
        if (typeof v[k] === 'function') continue;
        if (o >= end) throw new Error('sim record overflow');
        f64[o] = ctx.strings.id(k);
        o = encodeValue(f64, o + 1, end, v[k], ctx, depth + 1);
        n++;
      }
      f64[nAt] = n;
      return o;
    }
    default: f64[o] = T_UNDEF; return o + 1;
  }
}
/** Read one value; out.o = the next offset. */
export function decodeValue(f64, o, ctx, out, vec3) {
  const t = f64[o];
  switch (t) {
    case T_NULL: out.o = o + 1; return null;
    case T_NUM: out.o = o + 2; return f64[o + 1];
    case T_BOOL: out.o = o + 2; return f64[o + 1] === 1;
    case T_STR: out.o = o + 2; return ctx.strings.str(f64[o + 1]);
    case T_REF: out.o = o + 2; return ctx.refs.ref(f64[o + 1]);
    case T_VEC: out.o = o + 4; return vec3 ? vec3(f64[o + 1], f64[o + 2], f64[o + 3]) : { x: f64[o + 1], y: f64[o + 2], z: f64[o + 3] };
    case T_OBJ: {
      const n = f64[o + 1], obj = {};
      o += 2;
      for (let i = 0; i < n; i++) { const k = ctx.strings.str(f64[o]); obj[k] = decodeValue(f64, o + 1, ctx, out, vec3); o = out.o; }
      out.o = o;
      return obj;
    }
    default: out.o = o + 1; return undefined;
  }
}

function ring(L, which) {
  return which === 'cmd'
    ? { base: L.cmd, records: CMD.records, size: CMD.size, head: H.cmdHead, tail: H.cmdTail }
    : { base: L.ev, records: EV.records, size: EV.size, head: H.evHead, tail: H.evTail };
}

/** Append a record (name = command / event type); returns its sequence number. Full ring → throws. */
export function pushRecord(L, f64, which, name, args, ctx, nameId) {
  const R = ring(L, which);
  const head = f64[R.head], tail = f64[R.tail];
  if (head - tail >= R.records) throw new Error(`sim ${which} ring full`);
  const o0 = R.base + (head % R.records) * R.size, end = o0 + R.size;
  f64[o0] = nameId;
  f64[o0 + 1] = head + 1;
  f64[o0 + 2] = args.length;
  let o = o0 + 3;
  for (const a of args) o = encodeValue(f64, o, end, a, ctx);
  f64[R.head] = head + 1;
  return head + 1;
}
/** Take the oldest record: { code, seq, args } or null. */
export function shiftRecord(L, f64, which, ctx, vec3) {
  const R = ring(L, which);
  const head = f64[R.head], tail = f64[R.tail];
  if (tail >= head) return null;
  const o0 = R.base + (tail % R.records) * R.size;
  const out = { o: 0 }, args = [];
  let o = o0 + 3;
  for (let i = 0; i < f64[o0 + 2]; i++) { args.push(decodeValue(f64, o, ctx, out, vec3)); o = out.o; }
  f64[R.tail] = tail + 1;
  return { code: f64[o0], seq: f64[o0 + 1], args };
}

export const pushCommand = (L, f64, name, args, ctx) => pushRecord(L, f64, 'cmd', name, args, ctx, CODE[name]);
export const shiftCommand = (L, f64, ctx) => { const r = shiftRecord(L, f64, 'cmd', ctx); if (r) r.name = COMMANDS[r.code]; return r; };
export const pushEvent = (L, f64, type, info, ctx) => pushRecord(L, f64, 'ev', type, [info], ctx, ctx.strings.id(type));
export const shiftEvent = (L, f64, ctx, vec3) => { const r = shiftRecord(L, f64, 'ev', ctx, vec3); if (r) { r.type = ctx.strings.str(r.code); r.info = r.args[0]; } return r; };

/**
 * Sim side: apply one command to the model. ctx.world = the world the model steps in. Returns the model's answer
 * (written to the ack slots by the host).
 */
export function applyCommand(m, name, args, ctx) {
  switch (name) {
    case 'command': return m.command ? m.command(args[0], args[1]) : undefined;
    case 'reset': return m.reset(args[0], ctx.world, args[1]);
    case 'setAssist': return m.setAssist ? !!m.setAssist(args[0]) : false;
    case 'setWeather': return m.setWeather ? m.setWeather(args[0] ?? null) : null;
    case 'setMass': return m.setMass ? m.setMass(args[0]) : undefined;
    case 'engageNav': return m.engageNav ? m.engageNav() : false;
    case 'restoreNavTargets': return m.restoreNavTargets?.(...args) ?? false;
    case 'setRoute': return m.setRoute ? m.setRoute(ctx.refs.ref(args[0])) : undefined;
    case 'failEngine': return m.failEngine ? m.failEngine(args[0], args[1]) : undefined;
    case 'failInject': return m.failures && m.failures.inject ? m.failures.inject(args[0], args[1]) : false;
    case 'failClear': return m.failures && m.failures.clear ? m.failures.clear(args[0]) : undefined;
    case 'failRandom': {
      const r = m.failures && m.failures.random;
      if (!r) return undefined;
      if (args[0] === 'seed') return r.seed(args[1]);
      if (args[0] === 'suspended') { r.suspended = args[1]; return undefined; }
      return undefined;
    }
    case 'apTargets': {   // gpu-resume: the saved targets once the autopilot is engaged (the model decides; no read-back)
      const A = m.autopilot, t = args[0] || {};
      if (A && A.on) {
        if (Number.isFinite(t.altitude)) A.altitude = t.altitude;
        if (Number.isFinite(t.heading) && !A.lnav) A.heading = t.heading;
        if (Number.isFinite(t.speed)) A.speed = t.speed;
      }
      return !!(A && A.on);
    }
    case 'clearPendingThrottle': m.pendingThrottle = null; return undefined;
    case 'assistApproach': {
      const a = m.assist;
      if (!a) return false;
      return args[0] ? a.requestApproach(undefined, args[1] || null) : a.cancelApproach(args[1]);   // (as the UI called them: the layer's own world; args[1]: the runway ends a mission asks for)
    }
    default: throw new Error(`unknown sim command ${name}`);
  }
}

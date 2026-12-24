// Snapshot publisher (docs/arch/sim-split.md): after each step the simulation side copies the flight model's readable
// state into the flat Float64 snapshot described by src/sim/schema.js. The model objects are not touched (reads of own
// data properties only; getVisualState() is called by the host, once per frame, as main.js always did: it advances the
// fixed-wing wheel-speed decay, so the publisher never calls it).
//
//   const pub = createPublisher(layout(), f64, { strings, refs })
//   pub.attach(model, aircraftId)      // a new flight model (resets the shapes, static fields, the visual block)
//   pub.publish(model, vis?, tick, t)  // fills the inactive slot and makes it active; vis = getVisualState() or null
//                                      // (null: the visual groups are carried over from the active slot)
//
// Slot protocol (a reader on another thread, view.js): the slot's seq is set to -1 before it is filled and to the new
// seq after, then the active index is stored with Atomics.store. A reader loads the index (Atomics.load), reads seq,
// copies, and reads seq again: a changed or -1 seq means the writer came round to that slot meanwhile (an event
// republish right after a step can reuse the slot being read): it reads again. The reader keeps its own previous copy
// for interpolation (both slots can hold the same tick after an event republish).
// No allocation per call once the shapes are known (a shape is rebuilt when an object's keys or their order change).
import { H, SLOT, DERIVED, DERIVED_ONCE, loadIndex, storeIndex } from './schema.js';

export function createPublisher(L, f64, { strings, refs }) {
  const G = L.groups;
  // per group: field name → index; the source object's last seen key list (shape check) and the shape (field indices
  // in key order)
  const st = G.map((g) => ({
    index: new Map(g.fields.map((f, i) => [f.name, i])),
    keys: [], keyLen: -1, shape: new Int32Array(g.nFields), shapeLen: 0,
    path: g.key && g.key.includes('.') ? g.key.split('.') : null,
    derived: g.id === 'root' ? g.fields.map((f) => !!DERIVED[f.name]) : null,
  }));
  const visIdx = G.findIndex((g) => g.source === 'visual');
  // the visual groups must be the contiguous tail (one block copied on a carry-over), one level deep below the root
  if (visIdx >= 0) {
    for (let gi = visIdx; gi < G.length; gi++) {
      const g = G[gi];
      if (!(gi === visIdx ? g.parentIndex < 0 : g.parentIndex === visIdx)) throw new Error(`publisher: visual group ${g.id} out of place`);
    }
  }
  const visFrom = visIdx >= 0 ? G[visIdx].present : 0;
  const objs = new Array(G.length).fill(null);   // this publish's source object per group (scratch)
  const once = {};
  const i32 = new Int32Array(f64.buffer, f64.byteOffset + H.activeI32 * 8, 2);   // [active slot, spare]
  let seq = 0, shapeSeq = 0, visValid = false;

  function attach(m, aircraftId = -1) {
    for (const s of st) { s.keyLen = -1; s.shapeLen = 0; }
    for (const k in DERIVED_ONCE) once[k] = DERIVED[k](m);
    f64[H.aircraftId] = aircraftId;
    f64[H.supports] = once.failSupport ?? 0;
    visValid = false;   // the previous aircraft's VisualState is never carried over
    shapeSeq++;
  }

  function childOf(parent, s, g) {
    if (parent === null || parent === undefined) return undefined;
    if (!s.path) return parent[g.key];
    let o = parent;
    for (const k of s.path) { if (o === null || o === undefined) return undefined; o = o[k]; }
    return o;
  }

  /** true when obj's own keys (in order) differ from the last seen list (no allocation when they are the same). */
  function keysChanged(s, obj) {
    let n = 0, changed = false;
    const keys = s.keys;
    for (const k in obj) { if (!changed && (n >= s.keyLen || keys[n] !== k)) changed = true; n++; }
    return changed || n !== s.keyLen;
  }
  /** Field indices of obj's keys that the schema knows, in the object's key order (+ derived root fields). */
  function reshape(s, g, obj) {
    let n = 0, kn = 0;
    if (g.map) for (let i = 0; i < g.nFields; i++) s.shape[n++] = i;   // map elements carry field masks instead
    else {
      for (const k in obj) { s.keys[kn++] = k; const i = s.index.get(k); if (i !== undefined) s.shape[n++] = i; }
      s.keys.length = kn; s.keyLen = kn;
      if (s.derived) for (let i = 0; i < g.nFields; i++) if (s.derived[i]) { let seen = false; for (let j = 0; j < n; j++) if (s.shape[j] === i) seen = true; if (!seen) s.shape[n++] = i; }
    }
    s.shapeLen = n;
    shapeSeq++;
  }

  function writeElement(g, s, obj, base, m) {
    const fields = g.fields;
    const vals = base + g.words;
    let w0 = 0, w1 = 0, w2 = 0, w3 = 0;
    let mask = 0;
    const len = g.map ? g.nFields : s.shapeLen;
    for (let j = 0; j < len; j++) {
      const fi = g.map ? j : s.shape[j];
      const f = fields[fi];
      const name = f.name;
      let v;
      if (g.map) { if (!(name in obj)) continue; mask |= 1 << fi; v = obj[name]; }
      else if (s.derived && s.derived[fi]) v = once[name] !== undefined ? once[name] : DERIVED[name](m);
      else v = obj[name];
      const o = vals + f.val;
      let bit = -1;
      switch (f.type) {
        case 'f': f64[o] = v; break;   // (a number by contract; tests/sim-parity.test.mjs checks every field)
        case 'b': if (v === true) bit = f.bit; break;
        case 'n': if (v === null || v === undefined) { bit = f.bit + (v === null ? 0 : 1); f64[o] = 0; } else f64[o] = v; break;
        case 's': f64[o] = strings.id(v); break;
        case 'r': f64[o] = refs.id(v); break;
        case 'v3': f64[o] = v.x; f64[o + 1] = v.y; f64[o + 2] = v.z; break;
        case 'q4': f64[o] = v.x; f64[o + 1] = v.y; f64[o + 2] = v.z; f64[o + 3] = v.w; break;
        default: {   // aN
          const n = v ? Math.min(v.length, f.max) : 0;
          f64[o] = v ? n : -1;
          for (let i = 0; i < n; i++) f64[o + 1 + i] = v[i];
        }
      }
      if (bit >= 0) {
        const bm = 1 << (bit & 31), wi = bit >> 5;
        if (wi === 0) w0 |= bm; else if (wi === 1) w1 |= bm; else if (wi === 2) w2 |= bm; else w3 |= bm;
      }
    }
    if (g.words > 0) f64[base] = w0 >>> 0;
    if (g.words > 1) f64[base + 1] = w1 >>> 0;
    if (g.words > 2) f64[base + 2] = w2 >>> 0;
    if (g.words > 3) f64[base + 3] = w3 >>> 0;
    return mask;
  }

  function writeGroup(gi, slotBase, src, m) {
    const g = G[gi], s = st[gi];
    const pres = slotBase + g.present;
    objs[gi] = src;
    if (src === null || src === undefined) { f64[pres] = src === null ? 0 : -1; f64[slotBase + g.count] = 0; f64[slotBase + g.shapeLen] = 0; return; }
    f64[pres] = 1;
    if (g.array) {
      const n = Math.min(src.length, g.elements);
      f64[slotBase + g.count] = n;
      if (n > 0 && keysChanged(s, src[0])) reshape(s, g, src[0]);
      for (let e = 0; e < n; e++) writeElement(g, s, src[e], slotBase + g.data + e * g.elemSize, m);
    } else if (g.map) {
      if (s.shapeLen === 0) reshape(s, g, null);
      let present = 0;
      for (let e = 0; e < g.elements; e++) {
        const o = src.get(g.map[e]);
        if (o === undefined) continue;
        const base = slotBase + g.data + e * g.elemSize;
        present |= 1 << e;
        f64[base + g.elemSize - 1] = writeElement(g, s, o, base, m);   // last slot of the element: its field mask
      }
      f64[slotBase + g.count] = present;
    } else {
      if (keysChanged(s, src)) reshape(s, g, src);
      writeElement(g, s, src, slotBase + g.data, m);
    }
    f64[slotBase + g.shapeLen] = s.shapeLen;
    for (let j = 0; j < s.shapeLen; j++) f64[slotBase + g.shape + j] = s.shape[j];
  }

  /** Fill the inactive slot from the model (and the VisualState when given), then flip the active index. */
  function publish(m, vis, tick, time) {
    const active = loadIndex(i32, 0), next = active ^ 1;
    const base = L.slotBase[next], prev = L.slotBase[active];
    f64[base + SLOT.seq] = -1;   // being written (see the slot protocol above)
    const end = visIdx >= 0 ? visIdx : G.length;
    for (let gi = 0; gi < end; gi++) {
      const g = G[gi];
      writeGroup(gi, base, g.parentIndex < 0 ? m : childOf(objs[g.parentIndex], st[gi], g), m);
    }
    if (visIdx >= 0) {
      if (vis) {
        for (let gi = visIdx; gi < G.length; gi++) writeGroup(gi, base, gi === visIdx ? vis : childOf(objs[G[gi].parentIndex], st[gi], G[gi]), m);
        visValid = true;
      } else if (visValid) f64.copyWithin(base + visFrom, prev + visFrom, prev + L.slotSize);   // an event republish: the frame's VisualState stays
      else for (let gi = visIdx; gi < G.length; gi++) writeGroup(gi, base, undefined, m);   // none yet for this model
    }
    seq++;
    f64[base + SLOT.simTick] = tick;
    f64[base + SLOT.simTime] = time;
    f64[base + SLOT.shapeSeq] = shapeSeq;
    f64[base + SLOT.seq] = seq;
    f64[H.writes] = seq;
    storeIndex(i32, 0, next);   // the only active index (the reader loads it with Atomics.load)
    return seq;
  }

  return { attach, publish, get seq() { return seq; }, get shapeSeq() { return shapeSeq; } };
}

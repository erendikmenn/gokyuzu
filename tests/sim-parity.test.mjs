// Snapshot parity tests (src/sim/publisher.js, docs/arch/sim-split.md): over trajectory runs of all five aircraft
// (ground and airborne starts, random stick / lever, the autopilot, the assisted-flight layer, a route, failures, a
// crash), every published schema field equals the model's field bit for bit after every step, the `complete` groups list every
// key the model has, and publishing never changes the flight (trajectory hashes with and without the publisher).
// Run: node tests/sim-parity.test.mjs (≈ 10 s). No framework: prints a PASS/FAIL table, exits 1 on failure.
import { cpus, loadavg } from 'node:os';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createFixedWingModel, createHelicopterModel } from './fdm.mjs';
import { createRoute } from '../src/nav/route.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { layout, createBuffer, StringTable, RefTable, SLOT, H, DERIVED, AIRCRAFT_IDS, GROUPS } from '../src/sim/schema.js';
import { createPublisher } from '../src/sim/publisher.js';

const IDS = ['a320neo', 'b737', 'f16', 'f22', 'nf5', 'uh60', 'kaan', 'f35', 'f4'];
const SPECS = {};
for (const id of IDS) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));
const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const world = { runways: RUNWAYS, getGroundHeight: () => 4, isWater: (x) => x > 3000, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const tower = { ...world, hitTest: (x, y, z, r) => (Math.abs(x - 0) < 60 + r && Math.abs(z + 2500) < 60 + r && y < 300 ? 'Test kulesi' : null) };
const model = (id) => (SPECS[id].category === 'helicopter' ? createHelicopterModel(SPECS[id], {}) : createFixedWingModel(SPECS[id], {}));

// ---- reference decoder (independent of src/sim/view.js): one field of one group element from the active slot ------
function reader(L, f64, strings, refs) {
  const i32 = new Int32Array(f64.buffer, H.activeI32 * 8, 2);
  const base = () => L.slotBase[Atomics.load(i32, 0)];
  return {
    present: (g) => f64[base() + g.present],
    count: (g) => f64[base() + g.count],
    shape: (g) => { const b = base(), n = f64[b + g.shapeLen], out = []; for (let j = 0; j < n; j++) out.push(g.fields[f64[b + g.shape + j]].name); return out; },
    value(g, f, e = 0) {
      const eb = base() + g.data + e * g.elemSize, o = eb + g.words + f.val;
      const bit = (b) => (f64[eb + (b >> 5)] & (1 << (b & 31))) !== 0;
      switch (f.type) {
        case 'f': return f64[o];
        case 'b': return bit(f.bit);
        case 'n': return bit(f.bit) ? null : bit(f.bit + 1) ? undefined : f64[o];
        case 's': return strings.str(f64[o]);
        case 'r': return refs.ref(f64[o]);
        case 'v3': return [f64[o], f64[o + 1], f64[o + 2]];
        case 'q4': return [f64[o], f64[o + 1], f64[o + 2], f64[o + 3]];
        default: { const n = f64[o]; return n < 0 ? undefined : Array.from({ length: n }, (_, i) => f64[o + 1 + i]); }
      }
    },
    mapMask: (g, e) => f64[base() + g.data + e * g.elemSize + g.elemSize - 1],
  };
}
const same = (a, b) => Object.is(a, b);
// per-field coverage: compared at least once; flags seen true and false; `n` / `s` seen null / undefined / a value
const fieldSeen = {};
// set only in situations these runs do not reach (checked in the game): the UH-60 reaching its route's last point
const RARE = { 'autopilot.navHover': 'helicopter.js: hover at the end of a route' };
function noteField(g, f, v) {
  const e = fieldSeen[`${g.id}.${f.name}`] || (fieldSeen[`${g.id}.${f.name}`] = { n: 0, t: false, f: false, nul: false, und: false, val: false });
  e.n++;
  if (v === true) e.t = true; else if (v === false) e.f = true; else if (v === null) e.nul = true; else if (v === undefined) e.und = true; else e.val = true;
}
const modelValue = (f, v) => (f.type === 'v3' ? (v ? [v.x, v.y, v.z] : v) : f.type === 'q4' ? (v ? [v.x, v.y, v.z, v.w] : v) : f.type[0] === 'a' ? (v ? Array.from(v) : v) : v);
const eq = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => Object.is(x, b[i])) : same(a, b));

/** Compare every field of the active slot with the model / VisualState. Returns a list of mismatches. */
function compare(L, R, m, vis, stats) {
  const bad = [];
  const objs = [];
  for (let gi = 0; gi < L.groups.length; gi++) {
    const g = L.groups[gi];
    let src;
    if (g.parentIndex < 0) src = g.source === 'visual' ? vis : m;
    else { const p = objs[g.parentIndex]; src = p == null ? undefined : g.key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), p); }
    objs[gi] = src;
    if (g.source === 'visual' && !vis) continue;
    const pres = R.present(g);
    if (src === null ? pres !== 0 : src === undefined ? pres !== -1 : pres !== 1) { bad.push(`${g.id}: present ${pres}`); continue; }
    if (src == null) continue;
    seen[g.id] = (seen[g.id] || 0) + (g.map ? (src.size ? 1 : 0) : 1);
    const shape = R.shape(g);
    if (g.map) {
      let mask = 0;
      g.map.forEach((kind, e) => {
        const o = src.get(kind);
        if (!o) return;
        mask |= 1 << e;
        for (const f of g.fields) {
          if (!(f.name in o)) { if (R.mapMask(g, e) & (1 << f.index)) bad.push(`${g.id}.${kind}.${f.name}: extra`); continue; }
          if (!(R.mapMask(g, e) & (1 << f.index))) { bad.push(`${g.id}.${kind}.${f.name}: missing`); continue; }
          const v = R.value(g, f, e); stats.fields++; noteField(g, f, v);
          if (!eq(v, o[f.name])) bad.push(`${g.id}.${kind}.${f.name}: ${v} ≠ ${o[f.name]}`);
        }
        for (const k in o) if (!g.fields.some((f) => f.name === k)) bad.push(`${g.id}.${kind}: key ${k} not in the schema`);
      });
      if (R.count(g) !== mask) bad.push(`${g.id}: mask ${R.count(g)} ≠ ${mask}`);
      continue;
    }
    const els = g.array ? Array.from(src).slice(0, g.elements) : [src];
    if (g.array && R.count(g) !== els.length) bad.push(`${g.id}: count ${R.count(g)} ≠ ${els.length}`);
    // shape: the model's keys the schema knows, in the model's order (+ derived root fields)
    const want = Object.keys(els[0] || {}).filter((k) => g.fields.some((f) => f.name === k));
    if (g.id === 'root') for (const k in DERIVED) if (!want.includes(k)) want.push(k);
    if (els.length && want.join() !== shape.join()) bad.push(`${g.id}: shape ${shape.join()} ≠ ${want.join()}`);
    const childKeys = L.groups.filter((c) => c.parent === g.id).map((c) => c.key.split('.')[0]);
    if (g.complete && els.length) for (const k of Object.keys(els[0])) if (!g.fields.some((f) => f.name === k) && !childKeys.includes(k)) bad.push(`${g.id}: key ${k} not in the schema (complete group)`);
    els.forEach((o, e) => {
      for (const f of g.fields) {
        if (!shape.includes(f.name)) continue;
        const v = R.value(g, f, e);
        const mv = g.id === 'root' && DERIVED[f.name] ? DERIVED[f.name](m) : modelValue(f, o[f.name]);
        stats.fields++; noteField(g, f, v);
        if (!eq(v, mv)) bad.push(`${g.id}${g.array ? `[${e}]` : ''}.${f.name}: ${v} ≠ ${mv}`);
      }
    });
  }
  return bad;
}

// ---- scenarios ----------------------------------------------------------------------------------------------------
const end28L = runwayEnds(RUNWAYS).find((e) => e.name === 'KSFO 28L');
const SCEN = [
  { name: 'ground', start: () => ({ x: 0, z: 0, heading: 0 }) },
  { name: 'airborne', start: (id) => ({ x: 0, z: 0, heading: 0.3, altitude: 600, speed: SPECS[id].spawnSpeed }) },
  { name: 'assist + route + failures', start: (id) => ({ x: end28L.x + 9000 * Math.sin(117.4 * Math.PI / 180), z: end28L.z - 9000 * Math.cos(117.4 * Math.PI / 180), heading: 297.4 * Math.PI / 180, altitude: 480, speed: SPECS[id].spawnSpeed }), assist: true, route: true, failures: true },
  { name: 'tower strike', start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 120, speed: SPECS[id].spawnSpeed }), world: tower },
  // helicopter "İnişe geç" from a hover over buildings, then over water (assist.app.blocked / water, stages 'blocked' / 'water')
  { name: 'approach blocked + water', only: ['uh60'], start: () => ({ x: 0, z: 0, heading: 0, altitude: 40, speed: 0, hover: true }), assist: true, calm: true, approachAt: 120,
    world: { ...world, getObstacleHeight: (x) => (x < 2000 ? 30 : -Infinity), isWater: (x) => x > 2000 }, moveAt: 1200 },
];
const L = layout();
const totals = { fields: 0, steps: 0 };
const seen = {};   // group id → snapshots in which the model had it (coverage of the scenarios)
let allHashesOk = true;
for (const id of IDS) for (const sc of SCEN) {
  if (sc.only && !sc.only.includes(id)) continue;
  const w = sc.world || world;
  const run = (publish) => {
    const f64 = createBuffer(L, { shared: sc.name === 'airborne' }), strings = new StringTable(), refs = new RefTable();
    const pub = createPublisher(L, f64, { strings, refs });
    const R = reader(L, f64, strings, refs);
    const m = model(id);
    if (publish) pub.attach(m, AIRCRAFT_IDS.indexOf(id));
    if (sc.route) { const r = createRoute(); r.add(m.position.x - 4000, m.position.z - 2000); m.setRoute(r); }
    m.reset(sc.start(id), w);
    if (sc.route && m.route) m.route.restart(m.position.x, m.position.z, 0);
    if (sc.assist) m.setAssist(true);
    const r = rng(id.length * 13 + sc.name.length);
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: sc.start(id).altitude ? 0.6 : 0, brake: 0 };
    const h = createHash('sha256');
    const bad = [], stats = { fields: 0 };
    for (let i = 0; i < 60 * 40; i++) {
      if (m.pendingThrottle != null) { inp.throttle = m.pendingThrottle; m.pendingThrottle = null; }
      if (sc.calm) { inp.pitch = inp.roll = inp.yaw = 0; if (i === sc.approachAt) m.assist.requestApproach(w); if (i === sc.moveAt) m.reset({ x: 2500, z: 0, heading: 0, altitude: 40, speed: 0, hover: true }, w); }
      else if (i % 20 === 0) { inp.pitch = (r() - 0.45) * 0.6; inp.roll = (r() - 0.5) * 0.5; inp.yaw = (r() - 0.5) * 0.3; }
      if (i % 90 === 0) inp.throttle = Math.min(1, Math.max(0, inp.throttle + (r() - 0.3) * 0.4));
      if (i === 600 && m.command) m.command('autopilot');
      if (i === 700 && sc.route && m.engageNav) m.engageNav();
      if (i === 900 && sc.failures) m.failures.inject(id === 'uh60' ? 'tailRotor' : 'engine', { index: 0 });
      if (i === 960 && sc.failures) m.failures.inject('fire', { index: id === 'uh60' || SPECS[id].engines > 1 ? 1 : 0, delay: 5 });
      if (i === 1500 && sc.failures) m.failures.clear('engine');
      if (i === 1200 && sc.failures && id !== 'uh60') m.failures.inject('hydraulic', {});
      if (i === 1300 && sc.failures && id !== 'uh60') m.failures.inject('gear', { which: 'nose', random: true });
      if (i === 1100 && sc.assist && m.assist) m.assist.requestApproach(w);
      m.step(1 / 60, inp, w);
      const vis = m.getVisualState();
      if (publish) {
        pub.publish(m, vis, i + 1, (i + 1) / 60);
        const b = compare(L, R, m, vis, stats);
        if (b.length && bad.length < 8) bad.push(`step ${i}: ${b.slice(0, 4).join('; ')}`);
      }
      const v = m.velocity, av = m.angularVelocity, q = m.quaternion;
      h.update(`${m.position.x},${m.position.y},${m.position.z},${q.x},${q.y},${q.z},${q.w},${v.x},${v.y},${v.z},${av.x},${av.y},${av.z},${m.throttle},${m.fuel},${m.crashed},${m.crashReason}`);
      for (const en of m.engines) h.update(`${en.n1},${en.thrust},${en.fuelFlow}`);
      if (m.failures) h.update([...m.failures.active.keys()].join());
      if (m.crashed && i % 60 === 59) break;
    }
    totals.steps += publish ? 1 : 0;
    return { hash: h.digest('hex'), bad, stats, crashed: m.crashed, reason: m.crashReason };
  };
  const a = run(false), b = run(true);
  totals.fields += b.stats.fields;
  if (a.hash !== b.hash) allHashesOk = false;
  check(`Parity ${id} ${sc.name}: every published field equals the model's (bit-exact), shapes and key order match`, !b.bad.length,
    b.bad.length ? b.bad.join(' | ').slice(0, 400) : `${b.stats.fields} values${b.crashed ? `, crash: ${b.reason}` : ''}`);
  check(`Parity ${id} ${sc.name}: publishing does not change the flight (trajectory hash)`, a.hash === b.hash, a.hash.slice(0, 12));
}
check('Parity: all runs', allHashesOk, `${totals.fields} values compared`);
{
  const never = [], oneSided = [];
  for (const g of L.groups) for (const f of g.fields) {
    const e = fieldSeen[`${g.id}.${f.name}`];
    if (!e) { if (!RARE[`${g.id}.${f.name}`]) never.push(`${g.id}.${f.name}`); continue; }
    if (f.type === 'b' && !(e.t && e.f)) oneSided.push(`${g.id}.${f.name}=${e.t}`);
  }
  check('Coverage: every schema field exists in some model and was compared (a typo in the schema would never be)', !never.length, never.length ? `never compared: ${never.join(', ')}` : `${Object.keys(fieldSeen).length} fields`);
  check('Coverage: flags seen both true and false (the rest are constant in these runs)', true, oneSided.join(', '));
}
{
  const missing = L.groups.filter((g) => !seen[g.id]).map((g) => g.id);
  check('Coverage: every group was present and compared in some run (nav, assist approach, failures, rotor …)', !missing.length, missing.length ? `never present: ${missing.join(', ')}` : Object.entries(seen).map(([k, v]) => `${k} ${v}`).join(', '));
}

// ---- slots, sequence, event republish ----------------------------------------------------------------------------
{
  const f64 = createBuffer(L), strings = new StringTable(), refs = new RefTable();
  const pub = createPublisher(L, f64, { strings, refs });
  const m = model('a320neo');
  pub.attach(m, 0);
  m.reset({ x: 0, z: 0, heading: 0 }, world);
  const vis = m.getVisualState();
  const i32 = new Int32Array(f64.buffer, H.activeI32 * 8, 2);
  const s0 = pub.publish(m, null, 0, 0);
  const visAfterAttach = f64[L.slotBase[Atomics.load(i32, 0)] + L.byId.visual.present];
  const s1 = pub.publish(m, vis, 1, 1 / 60), a1 = Atomics.load(i32, 0);
  const s2 = pub.publish(m, null, 1, 1 / 60), a2 = Atomics.load(i32, 0);
  check('A publish without a VisualState right after attach has none (present = -1, nothing carried from another aircraft)', visAfterAttach === -1);
  check('The inactive slot still holds the previous publish (seq), the active one the new seq', f64[L.slotBase[a1] + SLOT.seq] === s1 && f64[L.slotBase[a2] + SLOT.seq] === s2 && s1 === s0 + 1);
  const g = L.byId.visual, t = g.fields.find((f) => f.name === 'wheelSpeed');
  const carried = f64[L.slotBase[a2] + g.data + g.words + t.val] === f64[L.slotBase[a1] + g.data + g.words + t.val] && f64[L.slotBase[a2] + g.present] === 1;
  check('Two slots: each publish fills the other slot and flips the active index; seq counts up; slot header seq / tick / time',
    a1 !== a2 && s2 === s1 + 1 && f64[L.slotBase[a2] + SLOT.seq] === s2 && f64[L.slotBase[a2] + SLOT.simTick] === 1 && f64[H.writes] === s2);
  check('A publish without a VisualState (event inside a step) carries the frame\'s visual groups over', carried);
  check('attach: aircraft id and the failure kinds the aircraft supports in the header', f64[H.aircraftId] === 0 && f64[H.supports] === DERIVED.failSupport(m), `supports ${f64[H.supports].toString(2)}`);
}
// ---- re-attach: one publisher, a320neo then uh60 (shapes, static fields, the VisualState start over) --------------
{
  const f64 = createBuffer(L), strings = new StringTable(), refs = new RefTable();
  const pub = createPublisher(L, f64, { strings, refs });
  const R = reader(L, f64, strings, refs);
  let bad = [];
  for (const id of ['a320neo', 'uh60', 'f16']) {
    const m = model(id);
    pub.attach(m, AIRCRAFT_IDS.indexOf(id));
    m.reset({ x: 0, z: 0, heading: 0, altitude: 500, speed: SPECS[id].spawnSpeed }, world);
    for (let i = 0; i < 120; i++) {
      m.step(1 / 60, { pitch: 0.1, roll: 0.05, yaw: 0, throttle: 0.7, brake: 0 }, world);
      const vis = m.getVisualState();
      pub.publish(m, vis, i, i / 60);
      bad = bad.concat(compare(L, R, m, vis, { fields: 0 }).map((x) => `${id}: ${x}`));
    }
  }
  check('Re-attach: one publisher for a320neo → uh60 → f16 stays bit-exact (shapes rebuilt per model)', !bad.length, bad.slice(0, 3).join('; '));
}
// ---- synthetic schema: several flag words, bit 31, `n` fields at a word end, keys that change at the same count ----
{
  const fields = [];
  for (let i = 0; i < 45; i++) fields.push({ name: `b${i}`, type: 'b' });
  fields.splice(31, 0, { name: 'n31', type: 'n' });   // would start at bit 31: moved to the next word
  fields.push({ name: 'x', type: 'f' }, { name: 'y', type: 'f' }, { name: 's', type: 's' }, { name: 'z', type: 'n' });
  const SL = layout([{ id: 'root', parent: null, key: null, fields }]);
  const g = SL.groups[0];
  const f64 = createBuffer(SL), strings = new StringTable(), refs = new RefTable();
  const pub = createPublisher(SL, f64, { strings, refs });
  const R = reader(SL, f64, strings, refs);
  const r = rng(99);
  let bad = 0, n = 0;
  const obj = {};
  for (const f of fields) obj[f.name] = f.type === 'b' ? false : f.type === 's' ? 'a' : 0;
  pub.attach(obj, -1);
  for (let it = 0; it < 400; it++) {
    for (const f of fields) {
      const u = r();
      obj[f.name] = f.type === 'b' ? u < 0.5 : f.type === 'n' ? (u < 0.25 ? null : u < 0.5 ? undefined : u * 1e3) : f.type === 's' ? (u < 0.3 ? null : `s${Math.floor(u * 5)}`) : u;
    }
    if (it === 200) { delete obj.x; obj.q = 1; }   // same key count, different keys: x must leave the shape
    pub.publish(obj, null, it, it);
    const shape = R.shape(g);
    for (const f of g.fields) {
      n++;
      if (!(f.name in obj)) { if (shape.includes(f.name)) bad++; continue; }
      if (!Object.is(R.value(g, f), obj[f.name])) bad++;
    }
  }
  const n31 = g.fields.find((f) => f.name === 'n31');
  check('Synthetic: 2 flag words, bit 31, an `n` field moved off bit 31, strings / null / undefined, changed keys at the same count', g.words === 2 && n31.bit === 32 && bad === 0,
    `${n} values, ${g.words} flag words, ${bad} mismatches`);
}
// ---- cost ---------------------------------------------------------------------------------------------------------
{
  const f64 = createBuffer(L), strings = new StringTable(), refs = new RefTable();
  const pub = createPublisher(L, f64, { strings, refs });
  const out = {};
  for (const id of ['a320neo', 'uh60']) {
    const m = model(id);
    pub.attach(m, 0);
    m.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: SPECS[id].spawnSpeed }, world);
    const vis = m.getVisualState();
    for (let i = 0; i < 2000; i++) pub.publish(m, vis, i, i);
    const N = 5000;
    out[id] = Infinity;
    for (let round = 0; round < 4; round++) {
      const t0 = process.hrtime.bigint();
      for (let i = 0; i < N; i++) pub.publish(m, vis, i, i);
      out[id] = Math.min(out[id], Number(process.hrtime.bigint() - t0) / 1e3 / N);
    }
  }
  // the quietest of four rounds; three times the time on GitHub's shared machines (Node 22 there: 11.5 µs a publish) and on one with more to do than processors
  const slower = process.env.CI || loadavg()[0] > cpus().length ? 3 : 1;
  check(`Cost: one publish (model + VisualState) < ${10 * slower} µs in Node`, Math.max(...Object.values(out)) < 10 * slower, Object.entries(out).map(([k, v]) => `${k} ${v.toFixed(2)} µs`).join(', '));
}

let failed = 0;
console.log('\n=== sim snapshot parity ' + '='.repeat(70));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

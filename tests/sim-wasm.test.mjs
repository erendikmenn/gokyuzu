// WASM flight model parity through the snapshot (src/flight/wasm-model.js, docs/arch/rust-core.md "Game-side
// adapter"): the JS model and the WASM model fly the same inputs side by side; both are published (src/sim/publisher.js)
// into their own buffers after every step, and every published group (presence, shape = key order, values) must be
// identical, bit for bit. tests/sim-parity.test.mjs checks the publisher against the model it reads; this checks the
// WASM model against the JS one through that same snapshot.
// The WASM binary: GK_FDM_WASM, else rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm (built with
//   cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math); skipped without it.
// Run: node tests/sim-wasm.test.mjs. No framework: prints a PASS/FAIL table, exits 1 on failure.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createWasmFixedWing, apModeName } from '../src/flight/wasm-model.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { layout, createBuffer, StringTable, RefTable, H, AIRCRAFT_IDS } from '../src/sim/schema.js';
import { createPublisher } from '../src/sim/publisher.js';

const wasmPath = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
if (!existsSync(wasmPath)) { console.log(`sim-wasm: skipped (no WASM build at ${wasmPath})`); process.exit(0); }
const fdm = await loadFdmWasm(readFileSync(wasmPath));

const IDS = ['a320neo', 'b737', 'f16', 'f22'];
const SPECS = {};
for (const id of IDS) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));
const world = { runways: RUNWAYS, getGroundHeight: () => 4, isWater: (x) => x > 3000, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// Fields the WASM model does not publish yet (group.field; group.* = the whole group). The adapter's next steps empty
// this list: commands / failures / events / crash text (step 3), assist (4), route (5).
const MISSING = new Set([
  'root.crashReason', 'root.crashCause',
  'nav.*', 'assist.*', 'assistApp.*', 'assistAt.*', 'failActive.*', 'failRandom.*',
]);
const missing = (g, f) => MISSING.has(`${g.id}.${f}`) || MISSING.has(`${g.id}.*`);

// raw decoder of one group element (no view.js): words + values as published
function snapshot(L, f64) {
  const i32 = new Int32Array(f64.buffer, H.activeI32 * 8, 2);
  return L.slotBase[Atomics.load(i32, 0)];
}
function compare(L, fa, sa, fb, sb, ra, rb) {
  const A = snapshot(L, fa), B = snapshot(L, fb), bad = [];
  for (const g of L.groups) {
    const pa = fa[A + g.present], pb = fb[B + g.present];
    if (!Object.is(pa, pb)) { if (!missing(g, '*')) bad.push(`${g.id}: present ${pa} vs ${pb}`); continue; }
    if (pa !== 1) continue;
    if (missing(g, '*')) continue;   // (its shape too: the JS model rebuilds some of these objects in flight)
    const ca = fa[A + g.count], cb = fb[B + g.count];
    if (!Object.is(ca, cb)) { bad.push(`${g.id}: count ${ca} vs ${cb}`); continue; }
    const na = fa[A + g.shapeLen];
    const shape = [];
    for (let j = 0; j < na; j++) shape.push(fa[A + g.shape + j]);
    if (!Object.is(na, fb[B + g.shapeLen]) || shape.some((v, j) => !Object.is(v, fb[B + g.shape + j]))) { bad.push(`${g.id}: shape`); continue; }
    // elements: array → count, map → the present bits (count = mask; each element's field mask is its last slot)
    const els = g.map ? g.map.map((_, e) => e).filter((e) => ca & (1 << e)) : Array.from({ length: g.array ? ca : 1 }, (_, e) => e);
    for (const e of els) {
      const ea = A + g.data + e * g.elemSize, eb = B + g.data + e * g.elemSize;
      if (g.map && !Object.is(fa[ea + g.elemSize - 1], fb[eb + g.elemSize - 1])) { bad.push(`${g.id}[${g.map[e]}]: field mask`); continue; }
      for (const fi of shape) {
        const f = g.fields[fi];
        if (missing(g, f.name)) continue;
        if (g.map && !(fa[ea + g.elemSize - 1] & (1 << fi))) continue;
        const bit = (base, b) => (base[(b >> 5)] & (1 << (b & 31))) !== 0;
        const wa = fa.subarray(ea, ea + g.words), wb = fb.subarray(eb, eb + g.words);
        let va, vb;
        switch (f.type) {
          case 'b': va = bit(wa, f.bit); vb = bit(wb, f.bit); break;
          case 'n': va = [bit(wa, f.bit), bit(wa, f.bit + 1), fa[ea + g.words + f.val]]; vb = [bit(wb, f.bit), bit(wb, f.bit + 1), fb[eb + g.words + f.val]]; break;
          case 's': va = sa.str(fa[ea + g.words + f.val]); vb = sb.str(fb[eb + g.words + f.val]); break;
          // references: two tables; the same object (runway ends: runwayEnds caches one list per runways object)
          case 'r': va = ra.ref(fa[ea + g.words + f.val]); vb = rb.ref(fb[eb + g.words + f.val]); break;
          case 'v3': case 'q4': { const k = f.type === 'v3' ? 3 : 4; va = Array.from(fa.subarray(ea + g.words + f.val, ea + g.words + f.val + k)); vb = Array.from(fb.subarray(eb + g.words + f.val, eb + g.words + f.val + k)); break; }
          case 'f': va = fa[ea + g.words + f.val]; vb = fb[eb + g.words + f.val]; break;
          default: {   // aN: count, then the values
            const o = g.words + f.val, n = Math.max(0, fa[ea + o]);
            va = Array.from(fa.subarray(ea + o, ea + o + 1 + n)); vb = Array.from(fb.subarray(eb + o, eb + o + 1 + n));
          }
        }
        const eq = Array.isArray(va) ? va.every((x, i) => Object.is(x, vb[i])) : Object.is(va, vb);
        if (!eq) bad.push(`${g.id}${g.array ? `[${e}]` : ''}.${f.name}: js ${va} wasm ${vb}`);
      }
    }
  }
  return bad;
}

const L = layout();
const rw28L = runwayEnds(RUNWAYS).find((e) => e.name === 'KSFO 28L');
const onFinal = (id, d) => ({ x: rw28L.x - rw28L.dx * d, z: rw28L.z - rw28L.dz * d, heading: rw28L.course,
  altitude: rw28L.elevation + (d + 300) * Math.tan(3 * Math.PI / 180), speed: SPECS[id].spawnSpeed });
const lastDetent = (id) => SPECS[id].flapDetents.length - 1;
// cmds: frame → command (both models; the return values are compared too)
const SCEN = [
  { name: 'ground', start: () => ({ x: 0, z: 0, heading: 0 }), cmds: { 60: 'flapsDown', 120: 'flapsDown', 180: 'speedbrake', 240: 'lights', 300: 'canopy', 360: 'reverser', 420: 'reverser', 480: 'speedbrake', 540: 'flapsUp', 600: 'autopilot' } },
  { name: 'airborne', start: (id) => ({ x: 0, z: 0, heading: 0.3, altitude: 600, speed: SPECS[id].spawnSpeed }), cmds: { 300: 'gear', 600: 'autopilot', 900: 'gear', 1000: 'flapsDown', 1100: 'speedbrake', 1300: 'speedbrake' } },
  // pull up at idle into the stall, then a full-power dive (stall / overspeed warnings, flags), with the sim host's seed
  { name: 'stall + dive', seed: 1234, start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 3000, speed: SPECS[id].spawnSpeed }),
    pilot: (i, inp) => { if (i < 900) { inp.throttle = 0; inp.pitch = 0.7; inp.roll = 0; } else { inp.throttle = 1; inp.pitch = -0.5; inp.roll = 0; } } },
  // reset options: on the KSFO 28L final in the approach configuration, AP on → LOC / G/S, LAND, FLARE, ROLLOUT
  // rig contacts (the GLB's, here the spec's moved: main gear 0.15 m lower and 0.3 m aft) instead of spec.contacts
  { name: 'rig contacts', contacts: (id) => SPECS[id].contacts.map((c) => ({ name: c.name, kind: c.kind,
    position: { x: c.position.x, y: c.position.y - (c.kind === 'main' ? 0.15 : 0), z: c.position.z + (c.kind === 'main' ? 0.3 : 0) } })),
    start: () => ({ x: 0, z: 0, heading: 0 }), pilot: (i, inp) => { inp.throttle = i < 600 ? 0.9 : 0; inp.pitch = i > 300 && i < 600 ? 0.4 : 0; inp.brake = i > 700 ? 1 : 0; }, secs: 15 },
  { name: 'ILS autoland', start: (id) => onFinal(id, 9000), opts: (id) => ({ approach: true, gearDown: true, flapIndex: lastDetent(id) }), cmds: { 1: 'autopilot' }, calm: true, secs: 120 },
];
for (const id of IDS) for (const sc of SCEN) {
  const pubOf = () => { const f64 = createBuffer(L), strings = new StringTable(), refs = new RefTable(); return { f64, strings, refs, pub: createPublisher(L, f64, { strings, refs }) }; };
  const P = pubOf(), Q = pubOf();
  const mo = sc.seed ? { failureSeed: sc.seed } : {};
  if (sc.contacts) mo.contacts = sc.contacts(id);
  const js = createFixedWingModel(SPECS[id], mo), wm = createWasmFixedWing(fdm, SPECS[id], mo);
  P.pub.attach(js, AIRCRAFT_IDS.indexOf(id)); Q.pub.attach(wm, AIRCRAFT_IDS.indexOf(id));
  const opts = sc.opts ? sc.opts(id) : undefined;
  js.reset(sc.start(id), world, opts); wm.reset(sc.start(id), world, opts);
  const bad = [];
  const cmp = (what) => {
    P.pub.publish(js, null, 0, 0); Q.pub.publish(wm, null, 0, 0);
    const b = compare(L, P.f64, P.strings, Q.f64, Q.strings, P.refs, Q.refs);
    if (b.length && bad.length < 6) bad.push(`${what}: ${b.slice(0, 4).join('; ')}`);
  };
  cmp('reset');   // (before the input sync adopts the reset's pendingThrottle: both sides publish it)
  const r = rng(id.length * 13 + sc.name.length);
  const ij = { pitch: 0, roll: 0, yaw: 0, throttle: sc.start(id).altitude ? 0.6 : 0, brake: 0 };
  let steps = 0;
  const modes = new Set(), seen = new Set();
  for (let i = 0; i < 60 * (sc.secs || 40); i++) {
    if (js.pendingThrottle != null) { ij.throttle = js.pendingThrottle; js.pendingThrottle = null; wm.pendingThrottle = null; cmp(`frame ${i} sync`); }
    if (sc.pilot) sc.pilot(i, ij);
    else if (!sc.calm) {
      if (i % 20 === 0) { ij.pitch = (r() - 0.45) * 0.6; ij.roll = (r() - 0.5) * 0.5; ij.yaw = (r() - 0.5) * 0.3; }
      if (i % 90 === 0) ij.throttle = Math.min(1, Math.max(0, ij.throttle + (r() - 0.3) * 0.4));
    }
    const c = sc.cmds && sc.cmds[i];
    if (c) {
      const a = js.command(c), b = wm.command(c);
      if (!Object.is(a, b) && bad.length < 6) bad.push(`frame ${i} command ${c}: js ${a} wasm ${b}`);
      cmp(`frame ${i} ${c}`);
    }
    js.step(1 / 60, { ...ij }, world); wm.step(1 / 60, { ...ij }, world);
    steps++;
    modes.add(js.autopilot.mode);
    for (const k in js.warnings) if (js.warnings[k]) seen.add(k);
    if (js.stalled) seen.add('(stalled)');
    // the frame's VisualState (host.frame(): once per frame, it has side effects), every other frame: the hosts carry
    // the last one over (null) in between
    const vis = i % 2 === 0;
    P.pub.publish(js, vis ? js.getVisualState() : null, i + 1, (i + 1) / 60); Q.pub.publish(wm, vis ? wm.getVisualState() : null, i + 1, (i + 1) / 60);
    const b = compare(L, P.f64, P.strings, Q.f64, Q.strings, P.refs, Q.refs);
    if (b.length && bad.length < 6) bad.push(`step ${i}: ${b.slice(0, 4).join('; ')}`);
    if (js.crashed && i % 60 === 59) break;
    if (sc.calm && js.onGround && js.groundSpeed < 1) break;
  }
  check(`WASM ${id} ${sc.name}: published snapshot equals the JS model's (bit-exact; ${MISSING.size} fields / groups not yet published)`, !bad.length,
    bad.length ? bad.join(' | ').slice(0, 500) : `${steps} steps; AP ${[...modes].filter(Boolean).join(' / ') || '—'}; ${[...seen].join(' ') || 'no warnings'}${js.crashed ? '; crashed' : ''}`);
  wm.dispose();
}
// the parts the WASM model does not drive yet refuse instead of answering for the template (adapter step 3)
{
  const wm = createWasmFixedWing(fdm, SPECS.a320neo, {});
  wm.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: 120 }, world);
  const throws = (fn) => { try { fn(); return false; } catch { return true; } };
  const alt = wm.autopilot.altitude;
  check('Not yet wired: failures.inject / clear and autopilot target writes throw (nothing answers for the template)',
    throws(() => wm.failures.inject('engine', { index: 0 })) && throws(() => wm.failures.clear()) && throws(() => { wm.autopilot.altitude = alt + 300; })
    && wm.failures.active.size === 0 && wm.autopilot.altitude === alt && wm.failures.supports('engine') === true, `AP altitude ${alt}`);
  wm.dispose();
}
// apModeName covers every code the core publishes (autopilot.rs: 0, 1 + lat * 8 + vert * 2 + app, 100..102)
{
  const names = [];
  for (let lat = 0; lat < 3; lat++) for (let v = 0; v < 4; v++) for (let a = 0; a < 2; a++) names.push(apModeName(1 + lat * 8 + v * 2 + a));
  check('AP mode codes → fixedwing-autopilot.js strings', apModeName(0) === '' && apModeName(100) === 'LAND' && apModeName(102) === 'ROLLOUT'
    && names[0] === 'HDG ALT' && names[names.length - 1] === 'LOC G/S APP' && names.includes('NAV CLB'), names.slice(0, 4).join(', '));
}

let failed = 0;
console.log('\n=== WASM flight model through the snapshot ' + '='.repeat(60));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(110)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

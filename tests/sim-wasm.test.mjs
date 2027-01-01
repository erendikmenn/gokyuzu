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
import { createWasmFixedWing, createWasmHelicopter, apModeName, crashText } from '../src/flight/wasm-model.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { layout, createBuffer, StringTable, RefTable, H, AIRCRAFT_IDS } from '../src/sim/schema.js';
import { createPublisher } from '../src/sim/publisher.js';
import { sampleTouchdown } from '../src/missions/landing-score.js';
import { createRoute } from '../src/nav/route.js';

const wasmPath = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url));
if (!existsSync(wasmPath)) { console.log(`sim-wasm: skipped (no WASM build at ${wasmPath})`); process.exit(0); }
const fdm = await loadFdmWasm(readFileSync(wasmPath));

const IDS = ['a320neo', 'b737', 'f16', 'f22', 'nf5', 'kaan', 'f35', 'f4'];
const SPECS = {};
for (const id of [...IDS, 'uh60']) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));
const world = { runways: RUNWAYS, getGroundHeight: () => 4, isWater: (x) => x > 3000, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// Fields the WASM model does not publish yet (group.field; group.* = the whole group). The adapter's next steps empty
// this list: route (step 5).
const MISSING = new Set([]);
// event info objects: same keys in the same order, values bit for bit (THREE vectors by x / y / z)
const EVENTS = ['warning', 'gear', 'flaps', 'reverser', 'autopilot', 'afterburner', 'stall', 'touchdown', 'takeoff', 'ditch', 'crash', 'failure', 'nav', 'assist', 'afcs'];
function sameInfo(a, b) {
  if (a && a.isVector3) return !!(b && b.isVector3) && Object.is(a.x, b.x) && Object.is(a.y, b.y) && Object.is(a.z, b.z);
  if (a === null || typeof a !== 'object') return Object.is(a, b);
  if (b === null || typeof b !== 'object') return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && sameInfo(a[k], b[k]));
}
const showInfo = (e) => `${e[0]} ${JSON.stringify(e[1])}${e[2] ? ` at ${JSON.stringify(e[2])}` : ''}`;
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
          // (each model flies its own Route: the WASM one's counts as the JS one's twin)
          case 'r': va = ra.ref(fa[ea + g.words + f.val]); vb = rb.ref(fb[eb + g.words + f.val]); if (vb && vb === twinRoute.get(va)) vb = va; break;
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
const rw01L = runwayEnds(RUNWAYS).find((e) => e.name === 'KSFO 01L');
const onFinal = (id, d) => ({ x: rw28L.x - rw28L.dx * d, z: rw28L.z - rw28L.dz * d, heading: rw28L.course,
  altitude: rw28L.elevation + (d + 300) * Math.tan(3 * Math.PI / 180), speed: SPECS[id].spawnSpeed });
/** Water: everything but 300 m around the runways. */
const bay = (x, z) => runwayEnds(RUNWAYS).every((e) => { const px = x - e.px, pz = z - e.pz, al = Math.max(0, Math.min(e.length, px * e.dx + pz * e.dz)); return Math.hypot(px - al * e.dx, pz - al * e.dz) > 300; });
const lastDetent = (id) => SPECS[id].flapDetents.length - 1;
// route scenario: each model flies its own Route (the page's object; built by the same edits), from 26 km out on the
// KSFO 28L centreline: two user points (one 3 km right), then the approach
const routes = new Map();
const twinRoute = new Map();   // the JS model's Route → the WASM model's
const along = (d, lat = 0) => ({ x: rw28L.x - rw28L.dx * d - rw28L.dz * lat, z: rw28L.z - rw28L.dz * d + rw28L.dx * lat });
const routeOf = (m) => {
  let r = routes.get(m);
  if (!r) {
    r = createRoute(); r.env = { groundAt: () => 4, bounds: null };
    r.restarts = 0; r.on((k) => { if (k === 'restart') r.restarts++; });
    routes.set(m, r);
  }
  return r;
};
const OFF_RUNWAYS = { ...RUNWAYS, airports: RUNWAYS.airports.filter((a) => a.icao === 'KSFO').map((a) => ({ ...a, icao: 'XOFF' })) };
const offEnd = (ident) => runwayEnds(OFF_RUNWAYS).find((e) => e.name === `XOFF ${ident}`);
const routeStart = (id) => ({ ...along(26000), heading: rw28L.course, altitude: 1200, speed: SPECS[id].spawnSpeed });
const ROUTE_DYN = ['version', 'seq', 'active', 'finished', 'px', 'pz', 'ptrack', 'pValid', 'restarts'];
// cmds: frame → command (both models; the return values are compared too)
let upAt = Infinity;   // frame of the failure in 'assist take-off given up, nose coming up'
const noseUp = new WeakSet(), noseWait = new WeakMap();
let turnAt = Infinity;   // frame of the turn in 'assist take-off given up, tanks dry'
const SCEN = [
  { name: 'ground', start: () => ({ x: 0, z: 0, heading: 0 }), cmds: { 60: 'flapsDown', 120: 'flapsDown', 180: 'speedbrake', 240: 'lights', 300: 'canopy', 360: 'reverser', 420: 'reverser', 480: 'speedbrake', 540: 'flapsUp', 600: 'autopilot' } },
  // full reverse, stowed with the lever full ahead (the model takes the lever to idle), then power again
  { name: 'reverse and go', start: () => ({ x: 0, z: 0, heading: 0 }), cmds: { 600: 'reverser', 900: 'reverser' },
    pilot: (i, inp) => { inp.throttle = i < 420 ? 0.9 : i < 610 ? 0 : i < 960 ? 1 : i < 990 ? 0 : 1; }, secs: 25 },
  { name: 'airborne', start: (id) => ({ x: 0, z: 0, heading: 0.3, altitude: 600, speed: SPECS[id].spawnSpeed }), cmds: { 300: 'gear', 600: 'autopilot', 900: 'gear', 1000: 'flapsDown', 1100: 'speedbrake', 1300: 'speedbrake' } },
  // pull up at idle into the stall, then a full-power dive (stall / overspeed warnings, flags), with the sim host's seed
  { name: 'stall + dive', seed: 1234, start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 3000, speed: SPECS[id].spawnSpeed }),
    pilot: (i, inp) => { if (i < 900) { inp.throttle = 0; inp.pitch = 0.7; inp.roll = 0; } else { inp.throttle = 1; inp.pitch = -0.5; inp.roll = 0; } } },
  // a dive into the ground from 405 m (a320neo: the 0.2 s warning timer fires on the crash frame, after the crash, so the
  // end-of-step warnings differ from the ones at the emit: the crash handlers must see the latter)
  { name: 'dive crash', start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 405, speed: SPECS[id].spawnSpeed }),
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = -0.6; inp.roll = 0; inp.yaw = 0; } },
  // reset options: on the KSFO 28L final in the approach configuration, AP on → LOC / G/S, LAND, FLARE, ROLLOUT
  // rig contacts (the GLB's, here the spec's moved: main gear 0.15 m lower and 0.3 m aft) instead of spec.contacts
  { name: 'rig contacts', contacts: (id) => SPECS[id].contacts.map((c) => ({ name: c.name, kind: c.kind,
    position: { x: c.position.x, y: c.position.y - (c.kind === 'main' ? 0.15 : 0), z: c.position.z + (c.kind === 'main' ? 0.3 : 0) } })),
    start: () => ({ x: 0, z: 0, heading: 0 }), pilot: (i, inp) => { inp.throttle = i < 600 ? 0.9 : 0; inp.pitch = i > 300 && i < 600 ? 0.4 : 0; inp.brake = i > 700 ? 1 : 0; }, secs: 15 },
  // failures through the façade (inject / clear, the emergency key, fire handle, restart, APU, alternate gear), a cause
  // string of the caller's, the random scheduler's writes, autopilot target writes (commands.js apTargets)
  { name: 'failures', seed: 99, start: (id) => ({ x: 0, z: 0, heading: 0.2, altitude: 1500, speed: SPECS[id].spawnSpeed }),
    cmds: {
      30: (m) => { m.failures.random.mode = 'realistic'; m.failures.random.suspended = true; return m.failures.random.source; },
      60: 'autopilot',
      90: (m) => { const A = m.autopilot; A.altitude += 300; A.heading = 1.1; A.speed = 140; return A.altitude; },
      120: (m) => m.failures.inject('fire', { index: 0, delay: 4 }),
      420: 'fireHandle', 450: 'emergency',
      600: (m) => m.failures.inject('hydraulic', {}),
      700: (m) => m.failures.inject('engine', { index: m.engines.length - 1, cause: 'bird' }),
      760: (m) => m.failures.inject('gear', { which: 'left' }),
      800: 'gear', 900: 'emergency', 1000: 'gearAlternate',
      1100: (m) => m.failures.clear('hydraulic'),
      1200: (m) => m.failures.inject('engineAll', { restartable: true }),
      1300: 'engineRestart', 1400: 'apuStart', 1500: 'emergency',
      1800: (m) => { m.failures.clear(); return m.failures.active.size; },
      1900: (m) => { m.failures.random.suspended = false; m.failures.random.seed(5); return m.failures.random.source; },
    }, pilot: (i, inp) => { inp.throttle = 0.7; inp.pitch = 0.02; inp.roll = 0; }, secs: 40 },
  // an engine failure, then a fire on another (running) engine: the model rewrites the 'engine' entry in place (_set)
  { name: 'fire after failure', start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 1500, speed: SPECS[id].spawnSpeed }),
    cmds: { 60: (m) => m.failures.inject('engine', { index: 0 }), 120: (m) => m.failures.inject('fire', { index: m.engines.length - 1, delay: 1 }) },
    pilot: (i, inp) => { inp.throttle = 0.7; inp.pitch = 0.02; }, secs: 8 },
  // the random scheduler through setHost (seed 1739: its first draw fires, right after the 60 s grace period):
  // random: true in the event and in active, count; unknown actions / kinds call nothing and emit nothing
  { name: 'random draw', seed: 1739, start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 2500, speed: SPECS[id].spawnSpeed }),
    cmds: { 1: (m) => { m.failures.random.setHost({ mode: 'rare', hold: false }); return m.failures.random.source; },
      // (right after a call that emitted: a stale buffer would be delivered again)
      3700: (m) => [m.command('gear'), m.command('sas'), m.failures.inject('bogus', {}), m.failures.clear('bogus'), m.failures.random.count].join() },
    pilot: (i, inp) => { inp.throttle = 0.75; inp.pitch = 0.01; }, secs: 63 },
  // assisted flight: the take-off (power, rotation, gear and the climb-out with their cues / events)
  { name: 'assist take-off', start: () => ({ x: 0, z: 0, heading: 0 }), cmds: { 1: (m) => !!m.setAssist(true) },
    pilot: (i, inp) => { inp.throttle = i > 30 ? 0.95 : 0; inp.pitch = 0; inp.roll = 0; }, secs: 60 },
  // … the same lever on the apron, onto the runway at a shallow angle and, turned at 30 s, off it again: the power comes on the runway only
  { name: 'assist taxi', start: () => ({ x: rw28L.x + rw28L.dx * 1000 + rw28L.dz * 60, z: rw28L.z + rw28L.dz * 1000 - rw28L.dx * 60, heading: rw28L.course + 18 * Math.PI / 180 }), cmds: { 1: (m) => !!m.setAssist(true) },
    pilot: (i, inp) => { inp.throttle = i < 30 ? 0 : i % 1200 < 600 ? 0.18 : 0.2; inp.brake = 0; inp.pitch = 0; inp.roll = 0; inp.yaw = i > 1800 && i < 2700 ? 1 : 0; }, secs: 60 },
  // … and the assist switched on with the lever part of the way up on the runway: the cue asks for the push, which gives the power
  { name: 'assist take-off, a second push', start: () => ({ x: rw28L.x + rw28L.dx * 300, z: rw28L.z + rw28L.dz * 300, heading: rw28L.course }),
    cmds: { 120: (m) => !!m.setAssist(true), 180: (m) => m.assist.cue, 300: (m) => m.assist.cue }, want: { 180: 'thr', 300: '' },
    pilot: (i, inp) => { inp.throttle = i < 30 ? 0 : i < 240 ? 0.2 : Math.max(inp.throttle, 0.25); inp.brake = 0; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; }, secs: 20,
    expect: (ev) => ev.some((e) => e[0] === 'assist' && e[1].type === 'takeoffPower'), expectWhat: 'the take-off power from the second push' },
  // … and one engine lost on the roll, at 20 s and at 7 s (too slow for the rudder of an airliner: the power comes off)
  ...[1200, 420].map((at, k) => ({ name: `assist take-off, one engine${k ? ' early' : ''}`, start: () => ({ x: 0, z: 0, heading: 0 }), cmds: { 1: (m) => !!m.setAssist(true), [at]: (m) => m.failures.inject('engine', { index: k, restartable: false }) },
    pilot: (i, inp) => { inp.throttle = i > 30 ? 1 : 0; inp.pitch = 0; inp.roll = 0; inp.yaw = i > at + 200 && i < at + 260 ? 1 : 0; }, secs: 45 })),
  // … and every engine lost near the rotation speed: the take-off is given up, brakes to a stop
  { name: 'assist take-off given up', start: () => ({ x: rw28L.x + rw28L.dx * 300, z: rw28L.z + rw28L.dz * 300, heading: rw28L.course }),
    cmds: { 1: (m) => !!m.setAssist(true), ...Object.fromEntries(Array.from({ length: 300 }, (_, k) => [300 + 10 * k, (m) => m.ias > m.vSpeeds.vr - 1 && m.onGround && !m.engines.some((e) => e.failed) && m.failures.inject('engineAll', { restartable: false })])) },
    pilot: (i, inp) => { inp.throttle = i > 30 && i < 3400 ? 0.95 : 0; inp.brake = 0; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; }, secs: 100,
    expect: (ev, m) => m.engines.every((e) => e.failed) && !m.crashed && m.onGround && m.groundSpeed < 0.5 && m.parkingBrake && !ev.some((e) => e[0] === 'takeoff' || e[0] === 'assist' && e[1].type === 'rotate'), expectWhat: 'a stop with every engine out, the parking brake set' },
  // … and lost as the assist raises the nose itself, the end of the runway near: a short pull, then the throttle cut, and a stop past the end
  { name: 'assist take-off given up, nose coming up', start: () => { upAt = Infinity; return { x: rw28L.x + rw28L.dx * (rw28L.length - 1800), z: rw28L.z + rw28L.dz * (rw28L.length - 1800), heading: rw28L.course }; },
    cmds: { 1: (m) => { m.on('assist', (e) => { if (e.type === 'rotate') noseUp.add(m); }); return !!m.setAssist(true); },
      ...Object.fromEntries(Array.from({ length: 1000 }, (_, k) => [300 + 3 * k, (m) => { if (!noseUp.has(m) || m.engines.some((e) => e.failed)) return false; upAt = 300 + 3 * k; return m.failures.inject('engineAll', { restartable: false }); }])) },
    pilot: (i, inp) => { inp.throttle = i > 30 && i < upAt + 60 ? 0.95 : 0; inp.brake = 0; inp.pitch = i > upAt + 20 && i < upAt + 40 ? 0.5 : 0; inp.roll = 0; inp.yaw = 0; }, secs: 110,
    expect: (ev, m) => m.engines.every((e) => e.failed) && !m.crashed && m.onGround && m.groundSpeed < 0.5 && ev.some((e) => e[0] === 'assist' && e[1].type === 'rotate') && !ev.some((e) => e[0] === 'takeoff'), expectWhat: 'a stop after a short pull' },
  // … half a second later still: the nose is up, some lift off; the pumps of the last engine run down meanwhile
  { name: 'assist take-off given up, nose up', start: () => ({ x: rw28L.x + rw28L.dx * (rw28L.length - 1800), z: rw28L.z + rw28L.dz * (rw28L.length - 1800), heading: rw28L.course }),
    cmds: { 1: (m) => { m.on('assist', (e) => { if (e.type === 'rotate') noseUp.add(m); }); return !!m.setAssist(true); },
      ...Object.fromEntries(Array.from({ length: 1000 }, (_, k) => [300 + 3 * k, (m) => { if (!noseUp.has(m) || m.engines.some((e) => e.failed)) return -1; const t = (noseWait.get(m) ?? 0) + 1; noseWait.set(m, t); return t < 10 ? t : m.failures.inject('engineAll', { restartable: false }); }])) },
    pilot: (i, inp) => { inp.throttle = i > 30 ? 0.95 : 0; inp.brake = 0; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; }, secs: 120,
    expect: (ev, m) => m.engines.every((e) => e.failed), expectWhat: 'the engines lost with the nose up' },
  // … and the tanks run dry on the roll: the throttle cut, a whole pedal below 43 kt, the parking brake at the stop
  { name: 'assist take-off given up, tanks dry', start: () => { turnAt = Infinity; return { x: rw28L.x + rw28L.dx * 300, z: rw28L.z + rw28L.dz * 300, heading: rw28L.course }; }, opts: () => ({ fuel: 60 }),
    cmds: { 1: (m) => !!m.setAssist(true), ...Object.fromEntries(Array.from({ length: 1700 }, (_, k) => [300 + 3 * k, (m) => { if (turnAt < Infinity && turnAt < 300 + 3 * k || m.fuel > 0 || m.groundSpeed > 22) return false; turnAt = 300 + 3 * k; return true; }])) },
    pilot: (i, inp) => { inp.throttle = i > 30 && i < 2400 ? 0.95 : 0; inp.brake = 0; inp.pitch = 0; inp.roll = 0; inp.yaw = i > turnAt && i < turnAt + 900 ? 1 : 0; }, secs: 100,
    expect: (ev, m) => m.fuel === 0 && turnAt < Infinity && !m.crashed && m.onGround && m.groundSpeed < 0.5 && m.parkingBrake, expectWhat: 'the tanks dry, a turn on the brakes and a stop, the parking brake set' },
  // "İnişe geç" from the air: the assisted approach to a picked runway (stages, auto thrust, configuration), cancel
  // ("İnişi bırak"), again; the noRunway answer before the layer is on
  { name: 'assist approach', start: (id) => onFinal(id, 16000), opts: () => ({ gearDown: false }),
    cmds: { 1: (m) => m.setAssist(false) === null, 2: (m) => !!m.setAssist(true), 3: (m) => !!m.setAssist(false), 4: (m) => m.assist.requestApproach(),
      5: (m) => !!m.setAssist(true), 60: (m) => m.assist.requestApproach(),
      2400: (m) => { m.assist.cancelApproach(); return m.assist.manualApp; }, 2500: (m) => m.assist.requestApproach() },
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = 0; inp.roll = 0; }, calm: true, secs: 150 },
  // "İnişe geç" for a runway a mission asks for, 30 km to the side: to the point before its final that FAR gives, then the turn onto it
  { name: 'assist approach from far beside', opts: () => ({ gearDown: false }),
    start: (id) => ({ ...along(9000, 30000), heading: rw28L.course - 1.2, altitude: 900, speed: SPECS[id].spawnSpeed }),
    cmds: { 1: (m) => !!m.setAssist(true), 60: (m) => m.assist.requestApproach(undefined, ['KSFO 28L']) },
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = 0; inp.roll = 0; }, calm: true, secs: 150 },
  // "İnişe geç" with every engine out (a fighter glides down onto a runway; an airliner keeps the rest of the help), the
  // player's hand in between; then the same with the engines back halfway
  ...[0, 1].map((back) => ({ name: back ? 'assist glide, engines back' : 'assist glide', opts: () => ({ gearDown: false }),
    start: (id) => ({ ...along(11000, 4000), heading: rw28L.course + 0.6, altitude: 2600, speed: SPECS[id].spawnSpeed }),
    cmds: { 1: (m) => !!m.setAssist(true), 60: (m) => m.failures.inject('engineAll', { restartable: true }), 180: (m) => m.assist.requestApproach(), ...(back ? { 3600: (m) => m.command('engineRestart') } : {}) },
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = i > 1500 && i < 1560 ? 0.5 : 0; inp.roll = i > 2400 && i < 2490 ? -0.6 : 0; }, secs: 170 })),
  // across a block of towers onto the final (the look at the roofs on the way, round the turn too)
  { name: 'assist past towers', world: { ...world, getObstacleHeight: (x, z) => { const px = x - rw28L.x, pz = z - rw28L.z, al = -(px * rw28L.dx + pz * rw28L.dz), la = Math.abs(pz * rw28L.dx - px * rw28L.dz); return al > 3500 && al < 5500 && la > 1500 && la < 3500 && Math.floor(px / 90) % 3 === 0 ? 450 : -Infinity; } },
    start: (id) => ({ ...along(4500, 8500), heading: rw28L.course - Math.PI / 2, altitude: 400, speed: SPECS[id].spawnSpeed }), opts: () => ({ gearDown: false }),
    cmds: { 1: (m) => !!m.setAssist(true), 60: (m) => m.assist.requestApproach() }, pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = 0; inp.roll = 0; }, secs: 150 },
  // the ditching mission over the bay with the button pressed: an airliner straight on onto the water (80°: a runway just out of reach), or late
  // into the last turn (100°)
  ...[80, 100].map((hdg) => ({ name: `assist ditching ${hdg}°`, world: { ...world, getGroundHeight: () => 0, isWater: bay }, opts: () => ({ approach: false, gearDown: false, flapIndex: 0 }),
    start: () => ({ x: 3000, z: -4000, heading: hdg * Math.PI / 180, altitude: 609.6, speed: 108 }),
    cmds: { 1: (m) => !!m.setAssist(true), 180: (m) => m.failures.inject('engineAll', { restartable: false }), 300: (m) => { m.assist.requestApproach(); return m.assist.app ? m.assist.app.name : 'none'; } },
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = 0; inp.roll = 0; }, secs: 160 })),
  // … the shore straight ahead and no runway in reach: turned to the free water
  { name: 'assist ditching, a turn to the free water', world: { ...world, getGroundHeight: () => 0, isWater: (x, z) => x < 12000 && bay(x, z) }, opts: () => ({ approach: false, gearDown: false, flapIndex: 0 }),
    start: () => ({ x: 3000, z: -4000, heading: 80 * Math.PI / 180, altitude: 609.6, speed: 108 }),
    cmds: { 1: (m) => !!m.setAssist(true), 180: (m) => m.failures.inject('engineAll', { restartable: false }), 1500: (m) => { m.assist.requestApproach(); return m.assist.app ? m.assist.app.name : 'none'; } },
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = 0; inp.roll = 0; }, secs: 160 },
  // the gear down on a final flown by hand, the hill in the runway's glide path (KSFO 01L) behind: the help starts, and pushed off the
  // centreline low down it goes round to another end
  { name: 'assist behind a hill', world: { ...world, getGroundHeight: (x, z) => (Math.hypot(x - rw01L.x + rw01L.dx * 5700, z - rw01L.z + rw01L.dz * 5700) < 450 ? 350 : 4) },
    start: () => ({ x: rw01L.x - rw01L.dx * 4900, z: rw01L.z - rw01L.dz * 4900, heading: rw01L.course, altitude: rw01L.elevation + 5200 * rw01L.gsTan, speed: 82 }), opts: () => ({ approach: false, gearDown: true, flapIndex: 0 }),
    cmds: { 5: (m) => !!m.setAssist(true), 100: (m) => m.assist.app && m.assist.app.name, 5400: (m) => m.assist.app && m.assist.app.name },
    pilot: (i, inp) => { inp.throttle = 0.5; inp.pitch = 0; inp.roll = i > 2700 && i < 3600 ? 1 : 0; }, secs: 110,
    expect: (ev, m) => ev.some((e) => e[0] === 'assist' && e[1].type === 'approach' && e[1].runway === 'KSFO 01L') && ev.some((e) => e[0] === 'assist' && e[1].type === 'goAround') && m.assist.app && !/KSFO 01/.test(m.assist.app.name),
    expectWhat: 'the help started on 01L, then round to another end' },
  // the engines gone on the roll, before the take-off power: a push of the lever gives none
  { name: 'assist take-off, no engine left', start: () => ({ x: rw28L.x + rw28L.dx * 300, z: rw28L.z + rw28L.dz * 300, heading: rw28L.course }),
    cmds: { 120: (m) => !!m.setAssist(true), 180: (m) => m.failures.inject('engineAll', { restartable: false }), 239: (m) => m.assist.phase }, want: { 180: true, 239: 'takeoff' },
    pilot: (i, inp) => { inp.throttle = i < 30 ? 0 : i < 240 ? 0.2 : Math.max(inp.throttle, 0.25); inp.brake = 0; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; }, secs: 10,
    expect: (ev) => !ev.some((e) => e[0] === 'assist' && e[1].type === 'takeoffPower'), expectWhat: 'a push that gives no take-off power' },
  { name: 'route LNAV', route: true, calm: true, secs: 75, start: routeStart,
    cmds: {
      1: (m) => { const r = routeOf(m), a = along(20000, 3000), b = along(15000); r.add(a.x, a.z); r.add(b.x, b.z, { alt: 900 });
        r.setApproach(rw28L, SPECS[m.spec.id] && SPECS[m.spec.id].category === 'fighter' ? 'fighter' : 'airliner'); m.setRoute(r); return r.length; },
      2: (m) => m.engageNav(),
      // edits while flying: an inserted point, the default altitude, then detach / attach, a direct-to and a reset
      600: (m) => { const r = routeOf(m), c = along(22000, -1500); return r.add(c.x, c.z, { index: 1 }).kind; },
      900: (m) => { routeOf(m).setDefaultAlt(1000); return routeOf(m).version; },
      1500: (m) => { m.setRoute(null); return m.nav; },
      1560: (m) => { m.setRoute(routeOf(m)); return m.engageNav(); },
      2400: (m) => { const r = routeOf(m); return r.directTo(r.waypoints[r.approachStart].id); },
      3000: (m) => { m.reset(routeStart(m.spec.id), world); return routeOf(m).restarts; },
      3001: (m) => m.engageNav(),
    } },
  // route approaches to runway ends the bound world does not have (the same KSFO geometry under another ICAO: a separate
  // runways object, as the map's shared.runways): established on XOFF 28L's final, then switched to the parallel
  // XOFF 28R while armed (APP, before the G/S capture). JS re-arms on the new end object; the core must too (distinct off-world ids, not one u32::MAX for both)
  { name: 'route approach off-world', route: true, calm: true, secs: 70, start: (id) => {
    const d = SPECS[id].category === 'fighter' ? 12000 : 16000;   // outside the IF, before it in flight order (route.js APPROACH dIf: 6 / 8 NM)
    return { ...along(d, 600), heading: rw28L.course, altitude: rw28L.elevation + (d + 300) * Math.tan(3 * Math.PI / 180) + 150, speed: SPECS[id].spawnSpeed };
  },
    cmds: {
      1: (m) => { const r = routeOf(m); r.setApproach(offEnd('28L'), SPECS[m.spec.id] && SPECS[m.spec.id].category === 'fighter' ? 'fighter' : 'airliner'); m.setRoute(r); return r.length; },
      2: (m) => m.engageNav(),
      // (setApproach restarts the flown approach: the new one's FAF leg at once, so the armed, not yet captured AP
      // re-arms in the same frame)
      600: (m) => { m._offWorldArmed = / APP$/.test(m.autopilot.mode); const r = routeOf(m); r.setApproach(offEnd('28R'), r.approach.category); return [m.autopilot.approachRunway, m.autopilot.mode, r.length, r.active].join(); },
      660: (m) => [m.autopilot.approachRunway, m.autopilot.mode].join(),
    },
    // armed (APP, no G/S yet) at the switch, else neither side re-arms and the scenario proves nothing; on 28R at the end
    expect: (ev, m) => { const R = offEnd('28R'), L = offEnd('28L'), xt = (e) => Math.abs((m.position.x - e.x) * e.dz - (m.position.z - e.z) * e.dx);
      return m._offWorldArmed === true && xt(R) < 30 && xt(L) > 150; },
    expectWhat: 'armed on XOFF 28L at the switch, then on XOFF 28R\'s centreline' },
  { name: 'ILS autoland', start: (id) => onFinal(id, 9000), opts: (id) => ({ approach: true, gearDown: true, flapIndex: lastDetent(id) }), cmds: { 1: 'autopilot' }, calm: true, secs: 120 },
];
// the menu's "Sınırsız yakıt" (main.js sends 'unlimitedFuel' after every reset): a full-power minute, the fuel and the
// mass do not move (fuel flow is still published), bit for bit on both sides; the next reset clears it
const fuelAt0 = (m) => (m.spec.mass.fuelTypical ?? m.spec.mass.fuel);
SCEN.push({ name: 'unlimited fuel', start: (id) => ({ x: 0, z: 0, heading: 0.3, altitude: 1500, speed: SPECS[id].spawnSpeed }),
  cmds: { 0: 'unlimitedFuel' }, want: { 0: true }, pilot: (i, inp) => { inp.throttle = 1; inp.pitch = 0.03; inp.roll = 0; }, secs: 60,
  expect: (ev, m) => Object.is(m.fuel, Math.min(fuelAt0(m), m.spec.mass.fuelCapacity ?? Infinity)) && m.engines.some((e) => e.fuelFlow > 0),
  expectWhat: 'the start fuel kept with fuel flowing' });
function runScenario(id, sc, heli) {
  const pubOf = () => { const f64 = createBuffer(L), strings = new StringTable(), refs = new RefTable(); return { f64, strings, refs, pub: createPublisher(L, f64, { strings, refs }) }; };
  const P = pubOf(), Q = pubOf();
  const W = sc.world || world;
  const mo = sc.seed ? { failureSeed: sc.seed } : {};
  if (sc.contacts) mo.contacts = sc.contacts(id);
  const js = heli ? createHelicopterModel(SPECS[id], mo) : createFixedWingModel(SPECS[id], mo);
  const wm = heli ? createWasmHelicopter(fdm, SPECS[id], mo) : createWasmFixedWing(fdm, SPECS[id], mo);
  const ea = [], eb = [];
  if (sc.route) twinRoute.set(routeOf(js), routeOf(wm));
  // what the game's handlers read of the model at the event (src/ui/landing.js sampleTouchdown, mission-hooks / ff-runtime
  // autopilot.on, tutorial / assist-hud crashed / assist, the tutorial's crash telemetry warnings)
  const atEvent = (m, t) => t === 'touchdown'
    ? { td: sampleTouchdown(m, {}), as: m.airspeed, gs: m.groundSpeed, ap: m.autopilot.on, crashed: m.crashed, assist: !!(m.assist && m.assist.on), app: !!(m.assist && m.assist.app) }
    : t === 'crash' ? { warnings: { ...m.warnings }, reason: m.crashReason } : null;
  const rec = (m, log) => (t) => m.on(t, (info) => log.push([t, info, atEvent(m, t)]));
  for (const t of EVENTS) { rec(js, ea)(t); rec(wm, eb)(t); }
  let nEvents = 0;
  const seenEv = [];   // the JS side's events with what the handlers read (sc.expect checks the scenario's outcome)
  const cmpEvents = (what) => {
    nEvents += ea.length;
    for (const e of ea) seenEv.push(e);
    const k = ea.findIndex((e, j) => !eb[j] || e[0] !== eb[j][0] || !sameInfo(e[1], eb[j][1]) || !sameInfo(e[2], eb[j][2]));
    if ((k >= 0 || ea.length !== eb.length) && bad.length < 6) {
      const j = k >= 0 ? k : Math.min(ea.length, eb.length);
      bad.push(`${what}: event ${j}: js ${ea[j] ? showInfo(ea[j]) : '—'} wasm ${eb[j] ? showInfo(eb[j]) : '—'}`);
    }
    ea.length = 0; eb.length = 0;
  };
  P.pub.attach(js, AIRCRAFT_IDS.indexOf(id)); Q.pub.attach(wm, AIRCRAFT_IDS.indexOf(id));
  const opts = sc.opts ? sc.opts(id) : undefined;
  js.reset(sc.start(id), W, opts); wm.reset(sc.start(id), W, opts);
  const bad = [];
  const cmp = (what) => {
    cmpEvents(what);
    P.pub.publish(js, null, 0, 0); Q.pub.publish(wm, null, 0, 0);
    const b = compare(L, P.f64, P.strings, Q.f64, Q.strings, P.refs, Q.refs);
    if (b.length && bad.length < 6) bad.push(`${what}: ${b.slice(0, 4).join('; ')}`);
  };
  cmp('reset');   // (before the input sync adopts the reset's pendingThrottle: both sides publish it)
  const r = rng(id.length * 13 + sc.name.length);
  const ij = { pitch: 0, roll: 0, yaw: 0, throttle: sc.start(id).altitude ? 0.6 : 0, brake: 0 };
  let steps = 0, cmdsRun = 0, navHoverSeen = false;
  const modes = new Set(), seen = new Set();
  for (let i = 0; i < 60 * (sc.secs || 40); i++) {
    if (js.pendingThrottle != null) { ij.throttle = js.pendingThrottle; js.pendingThrottle = null; wm.pendingThrottle = null; cmp(`frame ${i} sync`); }
    if (sc.hop) { ij.throttle = i < 400 ? 0.55 * i / 400 : i < 900 ? 0.55 : Math.max(0.4, 0.55 - (i - 900) / 1500); ij.pitch = ij.roll = ij.yaw = 0; }
    else if (sc.pilot) sc.pilot(i, ij);
    else if (!sc.calm) {
      if (i % 20 === 0) { ij.pitch = (r() - 0.45) * 0.6; ij.roll = (r() - 0.5) * 0.5; ij.yaw = (r() - 0.5) * 0.3; }
      if (i % 90 === 0) ij.throttle = Math.min(1, Math.max(0, ij.throttle + (r() - 0.3) * 0.4));
    }
    const c = sc.cmds && sc.cmds[i];
    if (c) {
      cmdsRun++;
      const a = typeof c === 'function' ? c(js) : js.command(c), b = typeof c === 'function' ? c(wm) : wm.command(c);
      if (!Object.is(a, b) && bad.length < 6) bad.push(`frame ${i} command ${c}: js ${a} wasm ${b}`);
      // (a command's expected return, where the scenario names one: e.g. an edit made while navHover holds)
      if (sc.want && i in sc.want && !Object.is(a, sc.want[i]) && bad.length < 6) bad.push(`frame ${i} command: returned ${a}, expected ${sc.want[i]}`);
      cmp(`frame ${i} ${c}`);
    }
    // (each model its own input object: the helicopter writes its lever back into it)
    const ia = { ...ij }, ib = { ...ij };
    js.step(1 / 60, ia, W); wm.step(1 / 60, ib, W);
    if (!Object.is(ia.throttle, ib.throttle) && bad.length < 6) bad.push(`step ${i}: input.throttle js ${ia.throttle} wasm ${ib.throttle}`);
    ij.throttle = ia.throttle;
    steps++;
    // afcs.navHover: a readout the snapshot does not carry (helicopter.js afcs), compared here
    if (heli) {
      if (js.afcs.navHover !== wm.afcs.navHover && bad.length < 6) bad.push(`step ${i}: afcs.navHover js ${js.afcs.navHover} wasm ${wm.afcs.navHover}`);
      if (js.afcs.navHover) navHoverSeen = true;
    }
    modes.add(js.autopilot.mode);
    for (const k in js.warnings) if (js.warnings[k]) seen.add(k);
    if (js.stalled) seen.add('(stalled)');
    // the frame's VisualState (host.frame(): once per frame, it has side effects), every other frame: the hosts carry
    // the last one over (null) in between
    const vis = i % 2 === 0;
    P.pub.publish(js, vis ? js.getVisualState() : null, i + 1, (i + 1) / 60); Q.pub.publish(wm, vis ? wm.getVisualState() : null, i + 1, (i + 1) / 60);
    const b = compare(L, P.f64, P.strings, Q.f64, Q.strings, P.refs, Q.refs);
    if (b.length && bad.length < 6) bad.push(`step ${i}: ${b.slice(0, 4).join('; ')}`);
    cmpEvents(`step ${i}`);
    // the route's sequencing state (written back into the page's Route)
    if (sc.route && routes.has(js) && bad.length < 6) {
      const a = routes.get(js), b = routes.get(wm);
      const k = ROUTE_DYN.find((f) => !Object.is(a[f], b && b[f])) ?? (!Object.is(a.origin.x, b.origin.x) || !Object.is(a.origin.z, b.origin.z) ? 'origin' : null);
      if (k) bad.push(`step ${i}: route.${k} js ${JSON.stringify(a[k] ?? a.origin)} wasm ${JSON.stringify(b && (b[k] ?? b.origin))}`);
    }
    if (js.crashed && i % 60 === 59) break;
    if (sc.calm && js.onGround && js.groundSpeed < 1) break;
  }
  // (the model-state part of the check holds for both: readouts the snapshot does not carry, e.g. afcs.navHover)
  if (cmdsRun !== (sc.cmds ? Object.keys(sc.cmds).length : 0)) bad.push(`commands: ${cmdsRun} of ${Object.keys(sc.cmds).length} ran (the run ended early)`);
  if (heli && sc.navHover && !navHoverSeen) bad.push('afcs.navHover was never true');
  for (const [w, m] of [['js', js], ['wasm', wm]]) if (sc.expect && !sc.expect(seenEv, m)) bad.push(`outcome (${w}): ${sc.expectWhat} did not happen (events ${seenEv.map((e) => e[0]).join(' ') || '—'})`);
  check(`WASM ${id} ${sc.name}: published snapshot equals the JS model's (bit-exact; ${MISSING.size} fields / groups not yet published)`, !bad.length,
    bad.length ? bad.join(' | ').slice(0, 600) : `${steps} steps, ${nEvents} events; AP ${[...modes].filter(Boolean).join(' / ') || '—'}; ${[...seen].join(' ') || 'no warnings'}${js.crashed ? `; crashed: ${js.crashReason}` : ''}${js.failures.active.size ? `; failures ${[...js.failures.active.keys()].join(' ')}` : ''}`);
  wm.dispose();
}
for (const id of IDS) for (const sc of SCEN) runScenario(id, sc, false);
// helicopter (UH-60): lever pick-up and lift-off, AFCS modes and the commands, engine failures, a touchdown, a crash
const HSCEN = [
  { name: 'lift-off', start: () => ({ x: 0, z: 0, heading: 0 }),
    pilot: (i, inp) => { inp.throttle = Math.min(0.75, i / 400); inp.pitch = i > 500 ? -0.15 : 0; inp.roll = 0; inp.yaw = 0; } },
  { name: 'airborne + commands', start: () => ({ x: 0, z: 0, heading: 0.4, altitude: 300, speed: 40 }),
    cmds: { 60: 'autopilot', 400: 'lights', 450: 'canopy', 500: 'stabilator', 600: 'autopilot', 700: 'sas', 800: 'sas', 900: 'afcs',
      950: 'afcs', 1000: 'gear', 1050: 'nav', 1100: 'autopilot', 1500: 'stabilator' } },
  { name: 'engine failures', seed: 7, start: () => ({ x: 0, z: 0, heading: 0, altitude: 400, speed: 50 }),
    cmds: { 60: (m) => m.failEngine(0), 300: (m) => m.failEngine(0, false), 400: (m) => m.failEngine('both'), 700: (m) => m.failEngine('both', false),
      800: (m) => m.failEngine(5), 850: (m) => m.failEngine(1.5), 900: (m) => m.failures.inject('fire', { index: 1, delay: 2 }), 1200: 'fireHandle',
      1300: 'emergency', 1500: (m) => m.failures.inject('tailRotor', { mode: 'fixed' }), 1800: (m) => { m.failures.clear(); return m.failures.active.size; },
      1900: (m) => m.failures.inject('engine', { index: 1, cause: 'kuş çarpması' }), 2000: (m) => m.failEngine(1, false),
      2050: (m) => m.failures.inject('engine', { index: 0, cause: 'flameout' }),
      2100: (m) => m.failures.inject('engineAll', { cause: 'yakıt donması' }), 2200: (m) => m.failEngine('both', false) },
    expect: (ev) => ev.some((e) => e[0] === 'failure'), expectWhat: 'a failure event' },
  { name: 'settle onto the ground', start: () => ({ x: 0, z: 0, heading: 0, altitude: 12, speed: 0 }), calm: true, secs: 30,
    pilot: (i, inp) => { inp.throttle = i < 200 ? 0.5 : 0.42; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; } },
  // a hop: lift-off (takeoff event), hold, lower the lever (touchdown event: the handlers' snapshot); then with the AFCS
  // engaged just before the touchdown (autopilot.on at the emit)
  { name: 'hop', start: () => ({ x: 0, z: 0, heading: 0 }), secs: 45, hop: true,
    expect: (ev, m) => ev.some((e) => e[0] === 'takeoff') && ev.some((e) => e[0] === 'touchdown') && !m.crashed, expectWhat: 'takeoff + touchdown, no crash' },
  { name: 'hop + AFCS', start: () => ({ x: 0, z: 0, heading: 0 }), secs: 45, hop: true, cmds: { 980: 'autopilot' },
    expect: (ev) => ev.some((e) => e[0] === 'touchdown' && e[2].ap === true), expectWhat: 'a touchdown with autopilot.on at the emit' },
  { name: 'drop crash', start: () => ({ x: 0, z: 0, heading: 0, altitude: 80, speed: 0 }), calm: true,
    pilot: (i, inp) => { inp.throttle = 0; inp.pitch = 0.2; inp.roll = 0; inp.yaw = 0; },
    expect: (ev, m) => m.crashed && ev.some((e) => e[0] === 'crash'), expectWhat: 'a crash' },
  // assisted flight: "İnişe geç" on the ground (noRunway), the assisted lift (lever moved, AFCS hover), "İnişe geç" in
  // the hover (slow, descend: app.t / blocked appear), cancel, again, the coupled landing (landed)
  { name: 'assist lift + land', start: () => ({ x: 0, z: 0, heading: 0 }), secs: 40,
    cmds: { 1: (m) => m.setAssist(false) === null, 2: (m) => !!m.setAssist(true), 3: (m) => m.assist.requestApproach(),
      900: (m) => m.assist.requestApproach(), 1000: (m) => { m.assist.cancelApproach(); return !!m.assist.app; }, 1060: (m) => m.assist.requestApproach(),
      2000: (m) => !!m.setAssist(false), 2100: (m) => !!m.setAssist(true) },
    pilot: (i, inp) => { if (i < 120) inp.throttle = i / 400; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; },
    expect: (ev) => ['takeoffPower', 'hover', 'approach', 'landed'].every((t) => ev.some((e) => e[0] === 'assist' && e[1].type === t))
      && ev.some((e) => e[0] === 'touchdown' && e[2].assist && e[2].app), expectWhat: 'the assisted lift, hover, approach and landing' },
  // an obstacle under the hover (assist: blocked, 'obstacle'), then over water ('water')
  { name: 'assist blocked / water', secs: 30, start: () => ({ x: 0, z: 0, heading: 0 }),
    world: { ...world, getObstacleHeight: (x, z) => x > 6 && x < 14 && Math.abs(z) < 4 ? 20 : -Infinity },
    cmds: { 2: (m) => !!m.setAssist(true), 900: (m) => m.assist.requestApproach(), 1300: (m) => { m.assist.cancelApproach(); return !!m.assist.app; },
      1310: (m) => { m.reset({ x: 3500, z: 0, heading: 0, altitude: 30, speed: 0 }, world); return m.assist.phase; }, 1320: 'autopilot',
      1400: (m) => m.assist.requestApproach() },
    pilot: (i, inp) => { if (i < 120) inp.throttle = i / 400; inp.pitch = 0; inp.roll = 0; inp.yaw = 0; },
    expect: (ev) => ['obstacle', 'water'].every((t) => ev.some((e) => e[0] === 'assist' && e[1].type === t)), expectWhat: "assist 'obstacle' and 'water'" },
  // LNAV: a user point, the helicopter approach to KSFO 28L (IF, hover point: navHover, the route completes in the hover);
  // detach / attach, the restart write-back of a reset
  { name: 'route LNAV', route: true, calm: true, secs: 240, start: () => ({ ...along(4500), heading: rw28L.course, altitude: 250, speed: 40 }),
    cmds: {
      1: (m) => { const r = routeOf(m), a = along(3500, 400); r.add(a.x, a.z); r.setApproach(rw28L, 'helicopter'); m.setRoute(r); return r.length; },
      2: (m) => m.engageNav(),
      600: (m) => { m.setRoute(null); return m.nav; },
      660: (m) => { m.setRoute(routeOf(m)); return m.engageNav(); },
      900: (m) => { m.reset({ ...along(4300), heading: rw28L.course, altitude: 250, speed: 40 }, world); return routeOf(m).restarts; },
      901: 'nav',
    },
    navHover: true, expect: (ev, m) => m.afcs.navHover === false && routeOf(m).finished && m.autopilot.mode === 'hover', expectWhat: 'the route flown to the hover point' },
  // the guided hover and the page's route edited meanwhile (route_load before the step): the point moved, its altitude
  // raised, a point added beyond (nav again), the route cleared in the second guided hover (plain hover hold); `want`:
  // each edit lands while navHover holds (the hover at the moved point ~1-25 s, at the added one ~99-116 s)
  { name: 'route navHover edit', route: true, calm: true, secs: 130, start: () => ({ x: 0, z: 0, heading: 0, altitude: 34, speed: 0 }),
    cmds: {
      1: (m) => { const r = routeOf(m); r.add(0, -250); m.setRoute(r); return r.length; },
      60: 'autopilot',
      360: (m) => { const r = routeOf(m); r.move(r.user[0].id, 150, -250); return m.afcs.navHover; },
      900: (m) => { const r = routeOf(m); r.setAlt(r.user[0].id, 60); return m.afcs.navHover; },
      1500: (m) => { const r = routeOf(m); r.add(150, -2500, { alt: 60 }); return m.afcs.navHover; },
      6300: (m) => { const r = routeOf(m); r.clear(); return [m.afcs.navHover, m.autopilot.mode].join(); },
    },
    want: { 360: true, 900: true, 1500: true, 6300: 'true,hover' },
    navHover: true, expect: (ev, m) => m.afcs.navHover === false && m.autopilot.mode === 'hover' && !m.autopilot.lnav, expectWhat: 'a plain hover hold after the edits' },
  // the random scheduler (setHost, a draw after the grace period: random: true), mode / suspend / seed writes
  { name: 'random draw', seed: 1739, start: () => ({ x: 0, z: 0, heading: 0, altitude: 400, speed: 40 }), secs: 66,
    cmds: { 1: (m) => { m.failures.random.setHost({ mode: 'rare', hold: false }); return m.failures.random.source; }, 30: 'autopilot',
      3800: (m) => { m.failures.random.suspended = true; m.failures.random.mode = 'realistic'; m.failures.random.seed(5); return m.failures.random.count; } },
    calm: true, expect: (ev) => ev.some((e) => e[0] === 'failure' && e[1].random), expectWhat: 'a random failure' },
  { name: 'rig contacts', contacts: (id) => SPECS[id].gear.contacts.map((c) => ({ name: c.name, kind: c.kind,
    position: { x: c.position[0], y: c.position[1] - 0.1, z: c.position[2] + 0.2 } })), start: () => ({ x: 0, z: 0, heading: 0 }),
    pilot: (i, inp) => { inp.throttle = Math.min(0.7, i / 500); inp.pitch = 0; inp.roll = 0; inp.yaw = 0; } },
];
HSCEN.push({ name: 'unlimited fuel', start: () => ({ x: 0, z: 0, heading: 0.3, altitude: 300, speed: 40 }), cmds: { 0: 'unlimitedFuel' }, want: { 0: true },
  pilot: (i, inp) => { inp.throttle = 0.8; inp.pitch = 0; inp.roll = 0; }, secs: 60,
  expect: (ev, m) => Object.is(m.fuel, m.spec.mass.fuel) && m.engines.some((e) => e.fuelFlow > 0), expectWhat: 'the start fuel kept with fuel flowing' });
for (const sc of HSCEN) runScenario('uh60', sc, true);
// Arcade reward goes through the same command in JS and WASM. No model
// replacement or position reset, and repeated delivery cannot overfill.
for (const id of IDS) {
  const spec = SPECS[id], {fuelCapacity, typical, fuelTypical} = spec.mass;
  const eligible = spec.category === 'fighter';
  const air = { x:0, z:0, heading:.34, altitude:1400, speed:spec.spawnSpeed };
  const opts = { fuel:fuelCapacity*.4, mass:typical-fuelTypical+fuelCapacity*.4 };
  for (const [kind, m] of [['js', createFixedWingModel(spec)], ['wasm', createWasmFixedWing(fdm, spec)]]) {
    m.reset(air, world, opts);
    const fuel = m.fuel, mass = m.mass, p = m.position.clone();
    const invalid = [NaN,Infinity,-1,0,1.1,null,'0.5'].every(n => m.command('refill', n) === false);
    check(id+' '+kind+' invalid transfer rejected', invalid && m.fuel === fuel && m.mass === mass);
    const partial = m.command('refill', .25);
    const nextFuel = eligible ? fuel + (fuelCapacity-fuel)*.25 : fuel;
    check(id+' '+kind+' fractional transfer', partial === eligible && m.fuel === nextFuel &&
      Math.abs(m.mass-(mass-fuel+nextFuel)) < 1e-8 && p.equals(m.position));
    const ok = m.command('refill') === eligible && m.command('refill') === eligible;
    const target = eligible ? fuelCapacity : fuel;
    check(id+' '+kind+' in-flight refill', ok && fuel === opts.fuel && m.fuel === target &&
      Math.abs(m.mass-(mass-fuel+target)) < 1e-8 && p.equals(m.position), [m.fuel, target, m.mass].join(' '));
    m.reset(air, world, opts);
    m.command('unlimitedFuel');
    check(id+' '+kind+' unlimited practice', m.command('refill') === false && m.fuel === fuel && m.mass === mass);
    m.reset({x:0,z:0,heading:0}, world, opts);
    check(id+' '+kind+' no pickup on runway', m.onGround && m.command('refill') === false && m.fuel === fuel);
    m.dispose?.();
  }
}
// 'unlimitedFuel' lasts until the next reset (a mission after a free flight burns fuel again), both sides
for (const id of ['f16', 'uh60']) {
  const heli = id === 'uh60';
  const out = [heli ? createHelicopterModel(SPECS[id]) : createFixedWingModel(SPECS[id]), heli ? createWasmHelicopter(fdm, SPECS[id]) : createWasmFixedWing(fdm, SPECS[id])].map((m) => {
    const st = { x: 0, z: 0, heading: 0, altitude: 800, speed: heli ? 40 : SPECS[id].spawnSpeed };
    m.reset(st, world); m.command('unlimitedFuel'); m.reset(st, world);
    const f0 = m.fuel, inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.9, brake: 0 };
    for (let i = 0; i < 600; i++) m.step(1 / 60, { ...inp }, world);
    return [f0, m.fuel];
  });
  check(`${id}: unlimited fuel cleared by reset (js, wasm)`, out.every(([a, b]) => b < a) && Object.is(out[0][1], out[1][1]), JSON.stringify(out));
}
// helicopter key sets: the model's own keys and autopilot's (helicopter.js adds autopilot.lnav at its first
// _syncAutopilot: a reset / step, or a command before them), engine causes the caller named; trim() is not wired
{
  // (public keys: helicopter.js adds private working fields at reset, the core keeps those)
  const keys = (m) => `${Object.keys(m).filter((k) => k[0] !== '_').join(',')} | ${Object.keys(m.autopilot).join(',')}`;
  const js = createHelicopterModel(SPECS.uh60, {}), wm = createWasmHelicopter(fdm, SPECS.uh60, {});
  const k0 = [keys(js), keys(wm)];
  js.command('afcs'); wm.command('afcs');
  const k1 = [keys(js), keys(wm)];
  js.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 30 }, world); wm.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 30 }, world);
  const k2 = [keys(js), keys(wm)];
  for (const m of [js, wm]) m.failures.inject('engine', { index: 1, cause: 'kuş çarpması' });
  const c1 = [js.engines.map((e) => e.cause).join('/'), wm.engines.map((e) => e.cause).join('/')];
  let trimThrows = false; try { wm.trim(); } catch { trimThrows = true; }
  check('WASM uh60: own keys / autopilot keys before and after the first command and reset; a named engine cause at once; trim() throws',
    k0[0] === k0[1] && k1[0] === k1[1] && k2[0] === k2[1] && c1[0] === c1[1] && trimThrows,
    [k0, k1, k2, c1].map((p) => p[0] === p[1] ? 'ok' : `js ${p[0]} / wasm ${p[1]}`).join(' ; ').slice(0, 600));
  wm.dispose();
}
// the parts the WASM model does not drive refuse instead of answering for the template
{
  const wm = createWasmFixedWing(fdm, SPECS.a320neo, {});
  wm.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: 120 }, world);
  const throws = (fn) => { try { fn(); return false; } catch { return true; } };
  check('Not wired: failures.setRandom / random.reset / random.fire throw; inject / clear / AP targets reach the core',
    throws(() => wm.failures.setRandom({})) && throws(() => wm.failures.random.reset()) && throws(() => wm.failures.random.fire())
    && wm.failures.inject('engine', { index: 0 }) === true && wm.failures.active.has('engine') && wm.engines[0].out
    && (wm.failures.clear(), wm.failures.active.size === 0) && wm.failures.supports('engine') === true);
  wm.dispose();
}
// crash texts: every reason code, the stall / low-speed prefixes, an obstacle's name (fixedwing.js _crash)
{
  const t = [crashText(2, 0, null), crashText(4, 1, null), crashText(13, 2, null), crashText(19, 1, 'Galata Kulesi'), crashText(19, 0, null)];
  check('Crash texts as fixedwing.js _crash writes them', t[0] === 'Uçak suya düştü' && t[1] === 'Hız çok düştü (stall), uçak yere çakıldı'
    && t[2] === 'Hız çok düştü, kuyruk yere çarptı' && t[3] === "Hız çok düştü (stall), Galata Kulesi'ne çarptı" && t[4] === 'bir engele çarptı', t.join(' / '));
}
// apModeName covers every code the core publishes (autopilot.rs: 0, 1 + lat * 8 + vert * 2 + app, 100..102)
{
  const names = [];
  for (let lat = 0; lat < 3; lat++) for (let v = 0; v < 4; v++) for (let a = 0; a < 2; a++) names.push(apModeName(1 + lat * 8 + v * 2 + a));
  check('AP mode codes → fixedwing-autopilot.js strings', apModeName(0) === '' && apModeName(100) === 'LAND' && apModeName(102) === 'ROLLOUT'
    && names[0] === 'HDG ALT' && names[names.length - 1] === 'LOC G/S APP' && names.includes('NAV CLB'), names.slice(0, 4).join(', '));
}

// NF-5 stall warning (stallWarner: AoA lead from the law's last AoA command) at the first frame after a reset: the
// command is invalid until the law has run (JS and WASM alike, the measured AoA alone), also on a model reused after a
// full aft pull (its old command must not light the warning)
{
  const js = createFixedWingModel(SPECS.nf5, {}), wm = createWasmFixedWing(fdm, SPECS.nf5, {});
  const start = { x: 0, z: 0, heading: 0, altitude: 10000, speed: 125 };
  const opts = { throttle: 1, gearDown: false, flapIndex: 0, verticalSpeed: 0 };
  const out = [];
  for (const reused of [false, true]) {
    for (const m of [js, wm]) {
      if (reused) {
        m.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 160 }, world, opts);
        const i = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0 };
        m.step(0, i, world);
        for (let k = 0; k < 240; k++) { i.pitch = 1; m.step(1 / 60, i, world); }
      }
      m.reset(start, world, opts);
      m.step(0, { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0 }, world);
    }
    out.push({ reused, js: js.warnings.stall, wasm: wm.warnings.stall, aoa: js.aoa });
  }
  check('WASM nf5: stall warning after reset + step(0) equals JS (fresh model and one reused after a full aft pull)',
    out.every((o) => o.js === o.wasm) && out[0].js === out[1].js,
    out.map((o) => `${o.reused ? 'reused' : 'fresh'}: AoA ${o.aoa.toFixed(3)}°, js ${o.js} / wasm ${o.wasm}`).join('; '));
  wm.dispose();
}

let failed = 0;
console.log('\n=== WASM flight model through the snapshot ' + '='.repeat(60));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(110)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

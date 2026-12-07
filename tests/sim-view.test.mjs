// FlightView + in-thread SimHost tests (src/sim/view.js, src/sim/host.js, src/sim/commands.js; docs/arch/sim-split.md).
// Two copies of every flight run side by side: A through the host (steps, commands and failures through the view),
// B driven directly as the game did before the split. Checks, after every frame: B's trajectory equals A's (hash), the
// view's mirror equals model A field by field (values, key order of the iterated objects, persistent THREE objects
// and nested objects), command return values equal the model's, events reach view handlers with the model's info
// object while the view already shows the model's state; the command / event ring codec round-trips.
// Run: node tests/sim-view.test.mjs (≈ 10 s). No framework: prints a PASS/FAIL table, exits 1 on failure.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createRoute } from '../src/nav/route.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { layout, createBuffer, StringTable, RefTable, GROUPS } from '../src/sim/schema.js';
import { createInThreadHost } from '../src/sim/host.js';
import { pushEvent, shiftEvent, pushCommand, shiftCommand, COMMANDS } from '../src/sim/commands.js';

const IDS = ['a320neo', 'b737', 'f16', 'f22', 'uh60'];
const SPECS = {};
for (const id of IDS) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));
const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const world = { runways: RUNWAYS, getGroundHeight: () => 4, isWater: (x) => x > 3000, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const tower = { ...world, hitTest: (x, y, z, r) => (Math.abs(x) < 60 + r && Math.abs(z + 2500) < 60 + r && y < 300 ? 'Test kulesi' : null) };
const model = (id) => (SPECS[id].category === 'helicopter' ? createHelicopterModel(SPECS[id], {}) : createFixedWingModel(SPECS[id], {}));
const L = layout();

// ---- view vs model ---------------------------------------------------------------------------------------------------
const isVecLike = (v) => v && (v.isVector3 || v.isQuaternion);
function sameValue(a, b) {
  if (isVecLike(b)) return a && a.x === b.x && a.y === b.y && a.z === b.z && (b.w === undefined || a.w === b.w) && a !== b;
  if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length && b.every((x, i) => Object.is(x, a[i])) && a !== b;
  return Object.is(a, b);
}
/** Every schema field of every group: the view's mirror holds the model's value; iterated objects keep the key order. */
function compareView(view, m, vis) {
  const bad = [];
  const mo = [], vo = [];
  for (let gi = 0; gi < L.groups.length; gi++) {
    const g = L.groups[gi];
    let ms, vs;
    if (g.parentIndex < 0) { ms = g.source === 'visual' ? vis : m; vs = g.source === 'visual' ? view.visual : view; }
    else {
      const path = g.key.split('.');
      ms = path.reduce((o, k) => (o == null ? undefined : o[k]), mo[g.parentIndex]);
      vs = path.reduce((o, k) => (o == null ? undefined : o[k]), vo[g.parentIndex]);
    }
    mo[gi] = ms; vo[gi] = vs;
    if (!vis && (g.source === 'visual' || (g.parentIndex >= 0 && L.groups[g.parentIndex].source === 'visual'))) continue;   // no frame yet
    if (ms == null) { if (!(ms === vs || (ms === undefined && vs === undefined))) bad.push(`${g.id}: ${vs} ≠ ${ms}`); continue; }
    if (vs == null) { bad.push(`${g.id}: missing in the view`); continue; }
    if (g.map) {
      if (vs.size !== ms.size) bad.push(`${g.id}: size ${vs.size} ≠ ${ms.size}`);
      for (const [k, o] of ms) {
        const v = vs.get(k);
        if (!v) { bad.push(`${g.id}.${k}: missing`); continue; }
        for (const f of g.fields) if (f.name in o && !Object.is(v[f.name], o[f.name])) bad.push(`${g.id}.${k}.${f.name}: ${v[f.name]} ≠ ${o[f.name]}`);
      }
      continue;
    }
    const pairs = g.array ? Array.from(ms).map((o, i) => [o, vs[i]]) : [[ms, vs]];
    if (g.array && vs.length !== Math.min(ms.length, g.elements)) bad.push(`${g.id}: length ${vs.length} ≠ ${ms.length}`);
    const hasChildren = L.groups.some((c) => c.parentIndex === gi);
    for (const [o, v] of pairs) {
      if (!v) { bad.push(`${g.id}: element missing`); continue; }
      for (const f of g.fields) {
        if (!Object.prototype.hasOwnProperty.call(o, f.name)) { if (g.id !== 'root' && f.name in v) bad.push(`${g.id}.${f.name}: in the view, not in the model`); continue; }
        if (!sameValue(v[f.name], o[f.name])) bad.push(`${g.id}.${f.name}: ${v[f.name]} ≠ ${o[f.name]}`);
      }
      // objects consumers iterate (warnings, vSpeeds, autopilot …): exactly the model's keys, in its order
      if (g.complete && g.id !== 'root' && !hasChildren && Object.keys(v).join() !== Object.keys(o).join()) bad.push(`${g.id}: keys ${Object.keys(v).join()} ≠ ${Object.keys(o).join()}`);
    }
  }
  return bad;
}

// ---- A (host + view) and B (direct) side by side ---------------------------------------------------------------------
const end28L = runwayEnds(RUNWAYS).find((e) => e.name === 'KSFO 28L');
const SCEN = [
  { name: 'ground', start: () => ({ x: 0, z: 0, heading: 0 }) },
  { name: 'airborne', start: (id) => ({ x: 0, z: 0, heading: 0.3, altitude: 600, speed: SPECS[id].spawnSpeed }) },
  { name: 'assist + route + failures', start: (id) => ({ x: end28L.x + 9000 * Math.sin(117.4 * Math.PI / 180), z: end28L.z - 9000 * Math.cos(117.4 * Math.PI / 180), heading: 297.4 * Math.PI / 180, altitude: 480, speed: SPECS[id].spawnSpeed }), assist: true, route: true, failures: true },
  { name: 'tower strike', start: (id) => ({ x: 0, z: 0, heading: 0, altitude: 120, speed: SPECS[id].spawnSpeed }), world: tower },
];
const EVENTS = ['touchdown', 'takeoff', 'crash', 'gear', 'flaps', 'warning', 'failure', 'autopilot', 'assist', 'stall', 'afterburner'];
let identityOk = true, eventsOk = true, eventCount = 0, returnsOk = true, cmdCount = 0;
const eventBad = [], returnBad = [];
for (const id of IDS) for (const sc of SCEN) {
  const w = sc.world || world;
  const host = createInThreadHost({ world: w });
  const A = model(id), B = model(id);
  const view = host.attach(A);
  const pos0 = view.position, warn0 = view.warnings, ap0 = view.autopilot, eng0 = view.engines, act0 = view.failures.active;
  // events: view handlers see the model's info object and a view already equal to the model at that moment
  const lastInfo = {};
  let framed = false;
  for (const ev of EVENTS) A.on(ev, (info) => { lastInfo[ev] = info; });   // (registered first: runs before the view's)
  for (const ev of EVENTS) {
    view.on(ev, (info) => {
      eventCount++;
      const b = compareView(view, A, framed ? A._visual : null);   // (an event before the first frame: no VisualState yet)
      if (b.length) { eventsOk = false; if (eventBad.length < 3) eventBad.push(`${id} ${ev}: ${b.slice(0, 2).join('; ')}`); }
      if (info !== lastInfo[ev]) { eventsOk = false; if (eventBad.length < 3) eventBad.push(`${id} ${ev}: info object`); }
    });
  }
  const route = sc.route ? createRoute() : null;
  const both = (fa, fb, what) => {
    const ra = fa(), rb = fb(); cmdCount++;
    const ok = (ra === rb) || (typeof rb === 'object' && rb !== null && typeof ra === 'object');
    if (!ok) { returnsOk = false; if (returnBad.length < 4) returnBad.push(`${id} ${sc.name} ${what}: ${ra} ≠ ${rb}`); }
  };
  if (route) { route.add(-4000, -2000); both(() => view.setRoute(route), () => B.setRoute(route), 'setRoute'); }
  both(() => view.reset(sc.start(id), w), () => B.reset(sc.start(id), w), 'reset');
  if (sc.assist) both(() => view.setAssist(true), () => B.setAssist(true), 'setAssist');
  const r = rng(id.length * 13 + sc.name.length);
  const ia = { pitch: 0, roll: 0, yaw: 0, throttle: sc.start(id).altitude ? 0.6 : 0, brake: 0 }, ib = { ...ia };
  const ha = createHash('sha256'), hb = createHash('sha256');
  const bad = [];
  for (let i = 0; i < 60 * 40; i++) {
    if (view.pendingThrottle != null) { ia.throttle = view.pendingThrottle; view.clearPendingThrottle(); }
    if (B.pendingThrottle != null) { ib.throttle = B.pendingThrottle; B.pendingThrottle = null; }
    if (i % 20 === 0) { const p = (r() - 0.45) * 0.6, ro = (r() - 0.5) * 0.5, y = (r() - 0.5) * 0.3; ia.pitch = ib.pitch = p; ia.roll = ib.roll = ro; ia.yaw = ib.yaw = y; }
    if (i % 90 === 0) { const d = (r() - 0.3) * 0.4; ia.throttle = Math.min(1, Math.max(0, ia.throttle + d)); ib.throttle = Math.min(1, Math.max(0, ib.throttle + d)); }
    if (i === 300) for (const a of ['gear', 'flapsDown', 'speedbrake', 'lights', 'reverser', 'canopy']) both(() => view.command(a), () => B.command(a), a);
    if (i === 600) both(() => view.command('autopilot'), () => B.command('autopilot'), 'autopilot');
    if (i === 620) both(() => view.setAutopilotTargets({ altitude: 700, heading: 90, speed: 120 }), () => { const T = B.autopilot; if (T && T.on) { T.altitude = 700; if (!T.lnav) T.heading = 90; T.speed = 120; } return !!(T && T.on); }, 'apTargets');
    if (i === 700 && sc.route) both(() => view.engageNav(), () => B.engageNav(), 'engageNav');
    if (sc.failures) {
      if (i === 850) { view.failures.random.suspended = true; B.failures.random.suspended = true; }
      if (i === 900) both(() => view.failures.inject(id === 'uh60' ? 'tailRotor' : 'engine', { index: 0 }), () => B.failures.inject(id === 'uh60' ? 'tailRotor' : 'engine', { index: 0 }), 'inject');
      if (i === 960) both(() => view.failures.inject('fire', { index: id === 'uh60' || SPECS[id].engines > 1 ? 1 : 0, delay: 5 }), () => B.failures.inject('fire', { index: id === 'uh60' || SPECS[id].engines > 1 ? 1 : 0, delay: 5 }), 'fire');
      if (i === 1000) both(() => view.command('emergency'), () => B.command('emergency'), 'emergency');
      if (i === 1200 && id !== 'uh60') both(() => view.failures.inject('hydraulic', {}), () => B.failures.inject('hydraulic', {}), 'hydraulic');
      if (i === 1500) both(() => view.failures.clear('engine'), () => B.failures.clear('engine'), 'clear');
      if (i === 1510) both(() => view.failures.has('fire'), () => B.failures.has('fire'), 'has');
      if (i === 1520) for (const k of ['engine', 'gear', 'tailRotor', 'bogus']) both(() => view.failures.supports(k), () => B.failures.supports(k), `supports ${k}`);
    }
    if (i === 1100 && sc.assist) both(() => view.assist.requestApproach(), () => B.assist.requestApproach(), 'requestApproach');
    if (i === 1800 && sc.assist) both(() => view.assist.cancelApproach(), () => B.assist.cancelApproach(), 'cancelApproach');
    if (!A.crashed) host.step(1 / 60, ia);
    if (!B.crashed) B.step(1 / 60, ib, w);
    const vis = host.frame();
    framed = true;
    B.getVisualState();
    if (vis !== view.visual) identityOk = false;
    const b = compareView(view, A, A._visual);
    if (b.length && bad.length < 6) bad.push(`step ${i}: ${b.slice(0, 3).join('; ')}`);
    for (const [h, m] of [[ha, A], [hb, B]]) {
      const v = m.velocity, q = m.quaternion;
      h.update(`${m.position.x},${m.position.y},${m.position.z},${q.x},${q.y},${q.z},${q.w},${v.x},${v.y},${v.z},${m.throttle},${m.fuel},${m.crashed},${m.crashReason},${JSON.stringify(m.getVisualState === undefined ? 0 : m._visual)}`);
    }
    if (A.crashed && B.crashed && i % 60 === 59) break;
  }
  if (view.position !== pos0 || view.warnings !== warn0 || view.autopilot !== ap0 || view.engines !== eng0 || view.failures.active !== act0) identityOk = false;
  const hA = ha.digest('hex'), hB = hb.digest('hex');
  check(`View ${id} ${sc.name}: the view equals the model after every frame (values, iterated key order)`, !bad.length, bad.length ? bad.join(' | ').slice(0, 400) : `${A.crashed ? `crash: ${A.crashReason}` : 'no crash'}`);
  check(`View ${id} ${sc.name}: through the host and the view the flight is the direct model's (trajectory + VisualState hash)`, hA === hB, `${hA.slice(0, 12)} / ${hB.slice(0, 12)}`);
}
check('View: position / quaternion / warnings / autopilot / engines / failures.active keep their identity; frame() returns view.visual', identityOk);
check('Commands return the model\'s own values (command, reset, setAssist, setRoute, engageNav, failures, assist approach, AP targets)', returnsOk, returnsOk ? `${cmdCount} calls` : returnBad.join(' | '));
check('Events: view handlers get the model\'s info object; the view already shows the model\'s state inside the handler', eventsOk && eventCount > 50, eventsOk ? `${eventCount} events` : eventBad.join(' | '));

// ---- misc semantics ---------------------------------------------------------------------------------------------------
{
  const host = createInThreadHost({ world });
  const A = model('a320neo');
  const view = host.attach(A);
  view.reset({ x: 0, z: 0, heading: 0 }, world);
  check('reset through the view: the pose is in the view at once (before the next frame)', view.position.x === A.position.x && view.position.y === A.position.y && view.onGround === true);
  view.failures.random.suspended = true;
  check('failures.random.suspended: a command; the view reads it back from the snapshot', A.failures.random.suspended === true && view.failures.random.suspended === true);
  let threw = false;
  try { view.step(1 / 60, {}, world); } catch { threw = true; }
  check('view.step throws (the host steps the simulation)', threw);
  host.frame();
  const vis = view.getVisualState();
  check('view.getVisualState() in-thread calls the model\'s (as audio did) and returns the view\'s VisualState', vis === view.visual && vis.gear === A._visual.gear);
  const B = model('uh60');
  const v2 = host.attach(B);
  B.reset({ x: 0, z: 0, heading: 0 }, world);
  host.publish(null);
  check('attach another model: a new view (one per model), its own spec; the old view is not updated any more', v2 !== view && v2.spec === B.spec && view.spec === A.spec && v2.rotorRPM === B.rotorRPM && view.rotorRPM !== B.rotorRPM);
}
// a view whose aircraft was replaced: its commands are ignored (they would otherwise reach the new model)
{
  const host = createInThreadHost({ world });
  const A = model('f16'), B = model('a320neo');
  const old = host.attach(A);
  host.attach(B);
  B.reset({ x: 0, z: 0, heading: 0 }, world);
  const gearB = B.gear, warn = console.warn; let warned = 0;
  console.warn = () => { warned++; };
  const r1 = old.command('gear'), r2 = old.failures.inject('engine', { index: 0 });
  console.warn = warn;
  check('Detached view (after re-attach): commands are ignored (no effect on the new model), one warning', r1 === undefined && r2 === undefined && B.gear === gearB && !B.failures.has('engine') && warned === 1);
}
// the main.js pattern: host.step(dt, input, world) + getVisualState() taken by the caller + host.publish(vis)
{
  const host = createInThreadHost({ world });
  const A = model('b737'), B = model('b737');
  const view = host.attach(A);
  const start = { x: 0, z: 0, heading: 0, altitude: 900, speed: SPECS.b737.spawnSpeed };
  A.reset(start, world); B.reset(start, world);
  const inp = { pitch: 0.05, roll: 0.1, yaw: 0, throttle: 0.7, brake: 0 };
  const ha = createHash('sha256'), hb = createHash('sha256');
  let bad = 0;
  for (let i = 0; i < 1200; i++) {
    const dt = i % 7 === 0 ? 1 / 30 : 1 / 60;
    host.step(dt, inp, world); B.step(dt, { ...inp }, world);
    const va = A.getVisualState(); host.publish(va);
    const vb = B.getVisualState();
    if (compareView(view, A, va).length) bad++;
    ha.update(`${A.position.x},${A.position.y},${A.position.z},${A.quaternion.w},${va.gear}`);
    hb.update(`${B.position.x},${B.position.y},${B.position.z},${B.quaternion.w},${vb.gear}`);
  }
  const tick = host.tick;
  check('main.js pattern: host.step + publish(vis) flies the direct model\'s trajectory, the view matches every frame, the host counts sim ticks',
    !bad && ha.digest('hex') === hb.digest('hex') && tick === 1200, `${bad} bad frames, tick ${tick}`);
}
// ---- ring codec ---------------------------------------------------------------------------------------------------------
{
  const f64 = createBuffer(L), ctx = { strings: new StringTable(), refs: new RefTable() };
  const rw = { name: 'KSFO 28L' };
  const infos = [
    ['touchdown', { verticalSpeed: -1.25, onRunway: true, pitch: 4.5, roll: -0.3, water: false }],
    ['crash', { reason: 'Golden Gate Köprüsü\'ne çarptı', cause: 'stall', position: new THREE.Vector3(1.5, -2, 3e5) }],
    ['warning', { type: 'pullUp', on: true }],
    ['failure', { kind: 'engine', on: true, index: 1, restartable: false, cause: 'failure', random: true }],
    ['autopilot', { on: false, mode: null, refused: true }],
    ['assist', { type: 'approach', runway: 'KSFO 28L', via: 'button', rw }],
    ['takeoff', undefined],
  ];
  let ok = true;
  for (let round = 0; round < 40; round++) for (const [type, info] of infos) {
    pushEvent(L, f64, type, info, ctx);
    const e = shiftEvent(L, f64, ctx, (x, y, z) => new THREE.Vector3(x, y, z));
    const same = (a, b) => (b && b.isVector3 ? a.isVector3 && a.equals(b) : JSON.stringify(a) === JSON.stringify(b));
    if (e.type !== type || (info === undefined ? e.info !== undefined : Object.keys(info).some((k) => !same(e.info[k], info[k])) || (info.rw && e.info.rw !== rw))) ok = false;
  }
  check('Event ring: every payload kind round-trips (strings interned, Vector3, references, null / undefined), 280 records through a 128-record ring', ok);
  pushCommand(L, f64, 'reset', [{ x: 1, z: 2, heading: 0.5, altitude: undefined, id: 'KSFO-28R' }, { approach: false, flapIndex: 2 }], ctx);
  pushCommand(L, f64, 'failInject', ['gear', { which: 'nose', alternate: true }], ctx);
  const c1 = shiftCommand(L, f64, ctx), c2 = shiftCommand(L, f64, ctx), c3 = shiftCommand(L, f64, ctx);
  check('Command ring: reset start + options and failure options round-trip; empty ring → null; stable command codes',
    c1.name === 'reset' && c1.args[0].x === 1 && c1.args[0].id === 'KSFO-28R' && 'altitude' in c1.args[0] && c1.args[0].altitude === undefined && c1.args[1].flapIndex === 2
    && c2.name === 'failInject' && c2.args[1].which === 'nose' && c3 === null && COMMANDS[0] === 'command' && COMMANDS.indexOf('reset') === 1);
  let full = false;
  try { for (let i = 0; i < 200; i++) pushCommand(L, f64, 'engageNav', [], ctx); } catch { full = true; }
  check('Command ring: a full ring throws instead of overwriting', full);
}
// ---- cost: publish + sync ---------------------------------------------------------------------------------------------
{
  const out = {};
  for (const id of ['a320neo', 'uh60']) {
    const host = createInThreadHost({ world });
    const m = model(id);
    const view = host.attach(m);
    m.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: SPECS[id].spawnSpeed }, world);
    m.setAssist(true);
    for (let i = 0; i < 2000; i++) host.frame();
    const N = 20000, t0 = process.hrtime.bigint();
    for (let i = 0; i < N; i++) host.frame();
    out[id] = Number(process.hrtime.bigint() - t0) / 1e3 / N;
    void view;
  }
  check('Cost: frame() = getVisualState + publish + view.sync < 20 µs in Node', Math.max(...Object.values(out)) < 20, Object.entries(out).map(([k, v]) => `${k} ${v.toFixed(2)} µs`).join(', '));
}
void GROUPS;

let failed = 0;
console.log('\n=== sim view + in-thread host ' + '='.repeat(64));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

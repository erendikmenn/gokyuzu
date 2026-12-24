// Replays the parity recordings (record.mjs) on the WASM core in Node and compares it with the recorded JS state,
// then times the WASM and the JS model on the same ops (best of N, step() only):
//   node rust/gokyuzu-parity/js/wasm-replay.mjs <gokyuzu_wasm.wasm> <recording.json ...> [--reps N]
// The WASM must be built with --features host-math (it then uses this Node's Math.*: bit-exact expected).
import { readFileSync } from 'node:fs';
import { loadFdmWasm, FW_STATE as S, FW_FLAG, HE_STATE as HS, HE_FLAG, NAV_SLOT as NV, EVENT_TYPES } from '../../gokyuzu-wasm/js/fdm-wasm.mjs';
import { heliWorld } from './assist-scenarios.mjs';
import { TEST_RUNWAYS } from './route-scenarios.mjs';
import { createRoute } from '../../../src/nav/route.js';
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';
import { createFixedWingModel } from '../../../src/flight/fixedwing.js';
import { createHelicopterModel } from '../../../src/flight/helicopter.js';

const args = process.argv.slice(2);
const ri = args.indexOf('--reps');
const reps = ri >= 0 ? Number(args.splice(ri, 2)[1]) : 5;
const wasmPath = args.shift();
const ROOT = new URL('../../../', import.meta.url);
const SF = JSON.parse(readFileSync(new URL('data/sf/runways.json', ROOT), 'utf8'));
const TEST = { airports: [{ icao: 'TEST', elevation: 4, runways: [{ id: '18/36', width: 60, elevation: 4,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };
const RECTS = [];
for (const apt of SF.airports) for (const r of apt.runways) {
  const [a, b] = r.ends; const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  RECTS.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
}
const realRunway = (x, z) => RECTS.some((r) => { const px = x - r.ax, pz = z - r.az, al = px * r.ux + pz * r.uz; return al >= 0 && al <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half; });
const num = (x) => (x === '-0' ? -0 : typeof x === 'string' ? Number(x) : x);
const mkWorld = (rw) => ({ runways: rw === 'test' ? TEST : SF, getGroundHeight: () => 4, isWater: () => false,
  isOnRunway: (x, z) => (Math.abs(x) < 30 && z < 50 && z > -4050) || realRunway(x, z), getObstacleHeight: () => -Infinity, hitTest: () => null });

// recorded field → state block getter
const flag = (st, b) => ((st[S.FLAGS] & b) ? 1 : 0);
const MAP = {
  'position.x': (s) => s[S.POS], 'position.y': (s) => s[S.POS + 1], 'position.z': (s) => s[S.POS + 2], 'quaternion.w': (s) => s[S.QUAT + 3],
  'vel.x': (s) => s[S.VEL], 'vel.y': (s) => s[S.VEL + 1], 'vel.z': (s) => s[S.VEL + 2],
  'omega.x': (s) => s[S.OMEGA], 'omega.y': (s) => s[S.OMEGA + 1], 'omega.z': (s) => s[S.OMEGA + 2],
  ias: (s) => s[S.IAS], mach: (s) => s[S.MACH], aoa: (s) => s[S.AOA], sideslip: (s) => s[S.SIDESLIP], agl: (s) => s[S.AGL],
  heading: (s) => s[S.HEADING], pitch: (s) => s[S.PITCH], roll: (s) => s[S.ROLL], verticalSpeed: (s) => s[S.VS], gForce: (s) => s[S.G],
  throttle: (s) => s[S.THROTTLE], groundSpeed: (s) => s[S.GROUND_SPEED], buffet: (s) => s[S.BUFFET], fuel: (s) => s[S.FUEL], mass: (s) => s[S.MASS],
  crashed: (s) => flag(s, FW_FLAG.CRASHED), onGround: (s) => flag(s, FW_FLAG.ON_GROUND), stalled: (s) => flag(s, FW_FLAG.STALLED),
  warnings: (s) => s[S.WARNINGS], 'ap.on': (s) => flag(s, FW_FLAG.AP_ON), 'ap.altitude': (s) => s[S.AP_ALTITUDE],
  'ap.heading': (s) => s[S.AP_HEADING], 'ap.speed': (s) => s[S.AP_SPEED],
  'eng0.n1': (s) => s[S.ENG], 'eng0.thrust': (s) => s[S.ENG + 1],
};

const hflag = (st, b) => ((st[HS.FLAGS] & b) ? 1 : 0);
const MAP_HE = {
  'position.x': (s) => s[HS.POS], 'position.y': (s) => s[HS.POS + 1], 'position.z': (s) => s[HS.POS + 2], 'quaternion.w': (s) => s[HS.QUAT + 3],
  'vel.x': (s) => s[HS.VEL], 'vel.y': (s) => s[HS.VEL + 1], 'vel.z': (s) => s[HS.VEL + 2],
  'omega.x': (s) => s[HS.OMEGA], 'omega.y': (s) => s[HS.OMEGA + 1], 'omega.z': (s) => s[HS.OMEGA + 2],
  airspeed: (s) => s[HS.AIRSPEED], ias: (s) => s[HS.IAS], mach: (s) => s[HS.MACH], aoa: (s) => s[HS.AOA], sideslip: (s) => s[HS.SIDESLIP],
  warnings: (s) => s[HS.WARNINGS], agl: (s) => s[HS.AGL], heading: (s) => s[HS.HEADING], pitch: (s) => s[HS.PITCH], roll: (s) => s[HS.ROLL],
  verticalSpeed: (s) => s[HS.VS], gForce: (s) => s[HS.G], rotorRPM: (s) => s[HS.ROTOR_RPM], vibration: (s) => s[HS.VIBRATION],
  stabilator: (s) => s[HS.STABILATOR], throttle: (s) => s[HS.THROTTLE], brakes: (s) => s[HS.BRAKES], torque: (s) => s[HS.TORQUE],
  power: (s) => s[HS.POWER], fuel: (s) => s[HS.FUEL], mass: (s) => s[HS.MASS], doors: (s) => s[HS.DOORS],
  crashed: (s) => hflag(s, HE_FLAG.CRASHED), onGround: (s) => hflag(s, HE_FLAG.ON_GROUND), stalled: (s) => hflag(s, HE_FLAG.STALLED),
  'ap.on': (s) => hflag(s, HE_FLAG.AP_ON), 'ap.altitude': (s) => s[HS.AP_ALTITUDE], 'ap.speed': (s) => s[HS.AP_SPEED], 'ap.heading': (s) => s[HS.AP_HEADING],
  'eng0.n1': (s) => s[HS.ENG], 'eng1.n1': (s) => s[HS.ENG + 5], 'eng0.fuelFlow': (s) => s[HS.ENG + 3], 'eng1.torque': (s) => s[HS.ENG + 7],
};

/** The JS side of the timing run: one Route per routeNew, the recorded ids mapped to this process's ids (route.js's
 *  module-level counter differs from the recorder's). Timing only: the parity run above is the WASM's. */
function jsRoute(f, ends, world) {
  let route = null; const ids = new Map();
  const id = (x) => ids.get(x) ?? x;
  return {
    routeNew: (o) => {
      route = createRoute();
      route.env = { groundAt: (x, z) => { const h = world.getGroundHeight(x, z); return Number.isFinite(h) ? h : 0; },
        obstacleAt: world.getObstacleHeight ? (x, z) => world.getObstacleHeight(x, z) : null, bounds: o.bounds };
    },
    setRoute: (on) => f.setRoute(on ? route : null),
    route: (o) => {
      const a = o.args.map((v) => (v === '-0' ? -0 : v));
      switch (o.fn) {
        case 'add': ids.set(o.r, route.add(a[0], a[1], { ...(a[2] != null && { index: a[2] }), alt: a[3] }).id); break;
        case 'move': route.move(id(a[0]), a[1], a[2]); break;
        case 'remove': route.remove(id(a[0])); break;
        case 'setAlt': route.setAlt(id(a[0]), a[1]); break;
        case 'setDefaultAlt': route.setDefaultAlt(a[0]); break;
        case 'setSpeed': route.setSpeed(id(a[0]), { ias: a[1], mach: a[2] }); break;
        case 'setDefaultSpeed': route.setDefaultSpeed({ ias: a[0], mach: a[1] }); break;
        case 'directTo': route.directTo(id(a[0])); break;
        case 'directToPoint': ids.set(o.r, route.directToPoint(a[0], a[1], a[2]).id); break;
        case 'setApproach': route.setApproach(ends[a[0]], a[1]); break;
        case 'clearApproach': route.clearApproach(); break;
        case 'clear': route.clear(); break;
        case 'setPosition': route.setPosition(a[0], a[1], a[2]); break;
        default: throw new Error(`route.${o.fn}`);
      }
    },
  };
}

const fdm = await loadFdmWasm(readFileSync(wasmPath));
const same = (a, b) => Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b));
let bad = 0;
for (const file of args) {
  const rec = JSON.parse(readFileSync(file, 'utf8'));
  const heli = rec.aircraft === 'uh60';
  const world = heli ? heliWorld({ getGroundHeight: () => 4, isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050,
    getObstacleHeight: () => -Infinity, hitTest: () => null }, rec.world) : mkWorld(rec.runways);
  // assist readouts (recorded by assist-scenarios.mjs as enum numbers)
  const A = heli ? HS.ASSIST : S.ASSIST;
  const ASSIST_MAP = { 'as.on': (s) => s[A], 'as.phase': (s) => s[A + 1], 'as.cue': (s) => s[A + 2], 'as.prot': (s) => s[A + 3] };
  // route guidance + route header (route-scenarios.mjs fields; the rest of rt.* / ap.* internals are native-only)
  const N0 = heli ? HS.NAV : S.NAV;
  const NAV_MAP = { 'rt.version': (s) => s[N0 + NV.RT + 1], 'rt.seq': (s) => s[N0 + NV.RT + 2], 'rt.active': (s) => s[N0 + NV.RT + 3], 'rt.finished': (s) => s[N0 + NV.RT + 4],
    'nav.present': (s) => s[N0 + NV.PRESENT] };
  for (const [k, v] of Object.entries({ valid: 'VALID', index: 'INDEX', count: 'COUNT', kind: 'KIND', dist: 'DIST', brg: 'BRG', course: 'COURSE', xtk: 'XTK',
    along: 'ALONG', legLength: 'LEG_LENGTH', trackCmd: 'TRACK_CMD', alt: 'ALT', speed: 'SPEED', phase: 'PHASE', appArm: 'APP_ARM', rw: 'RW', hover: 'HOVER',
    hx: 'HX', hz: 'HZ', hAlt: 'H_ALT', remaining: 'REMAINING', seq: 'SEQ', finished: 'FINISHED', turnRadius: 'TURN_RADIUS', legSpeed: 'LEG_SPEED',
    spdMach: 'SPD_MACH', spdAuto: 'SPD_AUTO' })) NAV_MAP[`nav.${k}`] = (s) => s[N0 + NV[v]];
  if (heli) Object.assign(NAV_MAP, { 'afcs.navHover': (s) => s[HS.NAV_HOVER], 'a.lnav': (s) => hflag(s, HE_FLAG.LNAV), 'a.on': (s) => hflag(s, HE_FLAG.AP_ON) });
  else Object.assign(NAV_MAP, { 'ap.lnav': (s) => flag(s, FW_FLAG.LNAV), 'ap.athr': (s) => flag(s, FW_FLAG.ATHR), 'ap.approachRunway': (s) => s[S.AP_APPROACH_RUNWAY] });
  const cols = rec.fields.map((n, k) => [n, k, (heli ? MAP_HE : MAP)[n] ?? ASSIST_MAP[n] ?? NAV_MAP[n]]).filter((c) => c[2]);
  const routeRunways = heli ? TEST_RUNWAYS : null;   // (route-scenarios.mjs: the helicopter's approaches use the test runway)
  // (recorded args: numbers as num() wrote them, '-0' for −0; strings otherwise = the approach category)
  const routeArgs = (o) => o.args.map((a) => (a === '-0' ? -0 : a)).concat([null, null, null, null]).slice(0, 4);
  const jsRet = (r) => (r === null || r === undefined ? null : r);
  const create = () => (heli ? fdm.createHelicopter(rec.spec) : fdm.createFixedWing(rec.spec));
  const doReset = (m, o) => (heli ? m.reset(o.start) : m.reset(o.start, o.opts));
  const ops = rec.ops.map((o) => (o.op === 'step' ? { ...o, dt: num(o.dt), inp: { pitch: num(o.i[0]), roll: num(o.i[1]), yaw: num(o.i[2]), throttle: num(o.i[3]), brake: num(o.i[4]) } } : o));
  // ---- parity
  const fw = create();
  fw.setWorld(world);
  if (rec.route) fw.setRouteRunways(routeRunways);
  let mism = null, evMism = null, maxPos = 0;
  ops.forEach((o, oi) => {
    if (o.op === 'reset') doReset(fw, o);
    else if (o.op === 'cmd') fw.command(o.a);
    else if (o.op === 'inject') fw.inject(o.kind, o.opts);
    else if (o.op === 'clear') fw.clear(o.kind ?? undefined);
    else if (o.op === 'setAssist') fw.setAssist(o.on);
    else if (o.op === 'weather') fw.setWeather(o.cfg);
    else if (o.op === 'requestApproach') { const r = fw.requestApproach(o.want); if (!mism && r !== !!o.r) mism = `op ${oi} requestApproach: js ${o.r} wasm ${r}`; }
    else if (o.op === 'cancelApproach') fw.cancelApproach();
    else if (o.op === 'sync') fw.clearPendingThrottle();
    else if (o.op === 'routeNew') fw.newRoute(o.firstId, o.bounds);
    else if (o.op === 'setRoute') fw.setRoute(o.on);
    else if (o.op === 'route') {
      const r = fw.routeCall(o.fn, ...routeArgs(o));
      if (!mism && jsRet(o.r) !== r) mism = `op ${oi} route.${o.fn}: js ${o.r} wasm ${r}`;
    }
    else {
      const inp = { ...o.inp };
      fw.step(o.dt, inp);
      if (heli && !mism && !same(num(o.o), inp.throttle)) mism = `op ${oi} lever: js ${num(o.o)} wasm ${inp.throttle}`;
    }
    const st = fw.state;
    for (const [n, k, g] of cols) {
      // helicopter ap.altitude / ap.speed: recorded from afcs.ap, while HE_STATE publishes the model's public
      // `autopilot` (helicopter.js _syncAutopilot: refreshed by the step and by commands, not by assist.js's
      // requestApproach / cancelApproach, which write afcs.ap directly)
      if (heli && (o.op === 'requestApproach' || o.op === 'cancelApproach') && (n === 'ap.altitude' || n === 'ap.speed')) continue;
      const js = num(o.s[k]), rs = g(st);
      if (!same(js, rs)) {
        if (!mism) mism = `op ${oi} ${n}: js ${js} wasm ${rs}`;
        if (n.startsWith('position.')) maxPos = Math.max(maxPos, Math.abs(js - rs));
      }
    }
    const want = o.ev.map((e) => e[0]).join(' ');
    const got = Array.from({ length: fw.eventCount }, (_, i) => EVENT_TYPES[fw.eventAt(i)[0]]).join(' ');
    if (!evMism && want !== got) evMism = `op ${oi}: js [${want}] wasm [${got}]`;
  });
  fw.dispose();
  // ---- timing (step only), WASM then JS
  const time = (mk) => {
    let best = Infinity, frames = 0;
    for (let r = 0; r < reps; r++) {
      const m = mk();
      let t = 0; frames = 0;
      for (const o of ops) {
        if (o.op === 'reset') m.reset(o);
        else if (o.op === 'cmd') m.command(o.a);
        else if (o.op === 'inject') m.inject(o.kind, o.opts);
        else if (o.op === 'clear') m.clear(o.kind ?? undefined);
        else if (o.op === 'setAssist') m.setAssist(o.on);
        else if (o.op === 'weather') m.setWeather(o.cfg);
        else if (o.op === 'requestApproach') m.requestApproach(o.want);
        else if (o.op === 'cancelApproach') m.cancelApproach();
        else if (o.op === 'sync') m.sync();
        else if (o.op === 'routeNew') m.routeNew(o);
        else if (o.op === 'setRoute') m.setRoute(o.on);
        else if (o.op === 'route') m.route(o);
        else { const inp = { ...o.inp }; const t0 = process.hrtime.bigint(); m.step(o.dt, inp); t += Number(process.hrtime.bigint() - t0); frames++; }
      }
      m.dispose?.();
      best = Math.min(best, t);
    }
    return best / frames / 1000;
  };
  const tw = time(() => {
    const m = create(); m.setWorld(world);
    return { reset: (o) => doReset(m, o), command: (a) => m.command(a), inject: (k, o) => m.inject(k, o), clear: (k) => m.clear(k), step: (dt, i) => m.step(dt, i),
      setAssist: (on) => m.setAssist(on), setWeather: (n) => m.setWeather(n), requestApproach: (want) => m.requestApproach(want), cancelApproach: () => m.cancelApproach(), sync: () => m.clearPendingThrottle(),
      routeNew: (o) => { if (rec.route) m.setRouteRunways(routeRunways); m.newRoute(o.firstId, o.bounds); }, setRoute: (on) => m.setRoute(on),
      route: (o) => m.routeCall(o.fn, ...routeArgs(o)), dispose: () => m.dispose() };
  });
  const tj = time(() => {
    const f = heli ? createHelicopterModel(rec.spec) : createFixedWingModel(rec.spec);
    return { reset: (o) => (heli ? f.reset(o.start, world) : f.reset(o.start, world, o.opts)), command: (a) => f.command(a),
      inject: (k, o) => f.failures.inject(k, o), clear: (k) => f.failures.clear(k), step: (dt, i) => f.step(dt, i, world),
      setAssist: (on) => f.setAssist(on), setWeather: (n) => f.setWeather(n), requestApproach: (want) => f.assist.requestApproach(world, want ? want.map((i) => runwayEnds(world.runways)[i].name) : null), cancelApproach: () => f.assist.cancelApproach(),
      sync: () => { f.pendingThrottle = null; },
      ...jsRoute(f, heli ? runwayEnds(TEST_RUNWAYS) : runwayEnds(world.runways), world) };
  });
  const ok = !mism && !evMism;
  if (!ok) bad++;
  console.log(`${rec.aircraft}-${rec.scenario}`.padEnd(20), String(ops.length).padStart(6), 'ops',
    (ok ? 'bit-exact' : 'DIFF').padEnd(9), `wasm ${tw.toFixed(2)} µs  js ${tj.toFixed(2)} µs  (×${(tj / tw).toFixed(2)})`);
  if (mism) console.log('   first diff:', mism, '| max |Δpos|', maxPos);
  if (evMism) console.log('   events:', evMism);
}
process.exit(bad ? 1 : 0);

// Route / LNAV parity scenarios (src/nav: route.js, lnav.js, speed.js + the model hooks) for record.mjs (fixed wing)
// and record-heli.mjs (UH-60): route and guidance readouts as extra recorded fields, the route edits as operations,
// and scripted pilots that use the route the way the map does (waypoints, "Direkt git", "Bu piste yaklaş", "Rotayı uç").
//
//   node rust/gokyuzu-parity/js/record.mjs <outDir> --route [aircraft ...] [--scenario name ...]
//   node rust/gokyuzu-parity/js/record-heli.mjs <outDir> --route [--scenario name ...]
//
// Operations (the Rust replay, gokyuzu-parity src/route_snap.rs, runs the same calls):
//   { op: 'routeNew', firstId, bounds }        createRoute() + route.env (the map's envForRoute over the recording's
//                                               world; bounds null or { minX, maxX, minZ, maxZ }). `nextId` is a module
//                                               global in route.js: firstId is the id the next waypoint gets.
//   { op: 'route', fn, args, r }               a Route method (add, move, remove, setAlt, setDefaultAlt, setSpeed,
//                                               setDefaultSpeed, directTo, directToPoint, setApproach, clearApproach, clear,
//                                               setPosition); setApproach args [runway end index, category]; r = return
//                                               value (waypoint id / true / false / null)
//   { op: 'setRoute', on }                     model.setRoute(route | null)
// The 'nav' command and the model's 'nav' events go through the recorders' usual cmd / event paths.
import { createRoute } from '../../../src/nav/route.js';
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';

const KT = 0.514444, FT = 0.3048, RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const b = (x) => (x ? 1 : 0);
const nan = (x) => (x == null ? NaN : x);
const num = (x) => (Object.is(x, -0) ? '-0' : typeof x === 'number' && Number.isFinite(x) ? x : x == null ? null : String(x));

export const TEST_RUNWAYS = { airports: [{ icao: 'TEST', elevation: 4, runways: [{ id: '18/36', width: 60, elevation: 4,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };

const KIND = { wpt: 0, base: 1, if: 2, faf: 3, thr: 4, hov: 5 };
const PHASE = { '': 0, enroute: 1, approach: 2, final: 3, hover: 4, done: 5 };
const AP_PHASE = { '': 0, GS: 1, LAND: 2, FLARE: 3, ROLLOUT: 4 };
/** fixedwing autopilot mode string → the Rust ApMode code (autopilot.rs). */
function modeCode(s) {
  if (!s) return 0;
  if (s === 'LAND') return 100; if (s === 'FLARE') return 101; if (s === 'ROLLOUT') return 102;
  const [lat, vert, app] = s.split(' ');
  return 1 + { HDG: 0, NAV: 1, LOC: 2 }[lat] * 8 + { ALT: 0, CLB: 1, DES: 2, 'G/S': 3 }[vert] * 2 + (app === 'APP' ? 1 : 0);
}

// ------------------------------------------------------------------------------------------------ recorded fields
/** Route + guidance fields. getRoute(): the recorder's route (attached or not); ends: runwayEnds of the world's data. */
function routeFields(f, getRoute, ends) {
  const R = (g) => () => { const r = getRoute(); return r ? g(r) : NaN; };
  const N = (g) => () => (f.nav ? g(f.nav) : NaN);
  const sum = (r, g) => r.waypoints.reduce((s, w, i) => s + g(w) * (i + 1), 0);
  return [
    ['rt.version', R((r) => r.version)], ['rt.seq', R((r) => r.seq)], ['rt.active', R((r) => r.active)], ['rt.finished', R((r) => b(r.finished))],
    ['rt.len', R((r) => r.waypoints.length)], ['rt.user', R((r) => r.user.length)], ['rt.originX', R((r) => r.origin.x)], ['rt.originZ', R((r) => r.origin.z)],
    ['rt.px', R((r) => r.px)], ['rt.pz', R((r) => r.pz)], ['rt.ptrack', R((r) => r.ptrack)], ['rt.pValid', R((r) => b(r.pValid))],
    ['rt.ids', R((r) => r.waypoints.reduce((h, w) => (h * 31 + w.id) % 1000000007, 7))],
    ['rt.kinds', R((r) => r.waypoints.reduce((h, w) => h * 8 + KIND[w.kind], 0))],
    ['rt.wx', R((r) => sum(r, (w) => w.x))], ['rt.wz', R((r) => sum(r, (w) => w.z))], ['rt.walt', R((r) => sum(r, (w) => w.alt ?? -7))],
    ['rt.wspd', R((r) => sum(r, (w) => (w.spd ?? 0) + (w.mach ?? 0) * 1000))],
    ['rt.defaults', R((r) => (r.defaultAlt ?? -7) + (r.defaultSpd ?? -11) * 1e5 + (r.defaultMach ?? -13) * 1e9)],
    ['rt.appRw', R((r) => (r.approach ? ends.indexOf(r.approach.rw) : -1))], ['rt.appFromTrack', R((r) => (r.approach && r.approach.from ? r.approach.from.track : NaN))],
    ['nav.present', () => b(f.nav)], ['nav.valid', N((n) => b(n.valid))], ['nav.index', N((n) => n.index)], ['nav.count', N((n) => n.count)],
    ['nav.kind', N((n) => (n.kind ? KIND[n.kind] : -1))], ['nav.dist', N((n) => n.dist)], ['nav.brg', N((n) => n.brg)], ['nav.course', N((n) => n.course)],
    ['nav.xtk', N((n) => n.xtk)], ['nav.along', N((n) => n.along)], ['nav.legLength', N((n) => n.legLength)], ['nav.trackCmd', N((n) => n.trackCmd)],
    ['nav.alt', N((n) => n.alt)], ['nav.speed', N((n) => n.speed)], ['nav.phase', N((n) => PHASE[n.phase])], ['nav.appArm', N((n) => b(n.appArm))],
    ['nav.rw', N((n) => (n.rw ? ends.indexOf(n.rw) : -1))], ['nav.hover', N((n) => b(n.hover))], ['nav.hx', N((n) => n.hx)], ['nav.hz', N((n) => n.hz)],
    ['nav.hAlt', N((n) => n.hAlt)], ['nav.remaining', N((n) => n.remaining)], ['nav.seq', N((n) => n.seq)], ['nav.finished', N((n) => b(n.finished))],
    ['nav.turnRadius', N((n) => n.turnRadius)], ['nav.legSpeed', N((n) => n.legSpeed)], ['nav.spdMach', N((n) => n.spdMach)], ['nav.spdAuto', N((n) => b(n.spdAuto))],
  ];
}

export function fwRouteFields(f, getRoute, world) {
  const ends = runwayEnds(world.runways);
  const A = f.autopilot, st = f.ap.st;
  return routeFields(f, getRoute, ends).concat([
    ['ap.lnav', () => b(A.lnav)], ['ap.athr', () => b(A.athr)], ['ap.mode', () => modeCode(A.mode)], ['ap.phase', () => AP_PHASE[st.phase]],
    ['ap.routeApp', () => b(st.routeApp)], ['ap.app', () => (st.app ? ends.indexOf(st.app) : -1)], ['ap.navSeq', () => st.navSeq],
    ['ap.navVer', () => st.navVer], ['ap.navSpeed', () => st.navSpeed], ['ap.cfgT', () => st.cfgT], ['ap.vsCmd', () => st.vsCmd],
    ['ap.approachRunway', () => (A.approachRunway == null ? -1 : ends.findIndex((e) => e.name === A.approachRunway))],
  ]);
}

export function heliRouteFields(f, getRoute) {
  const ends = runwayEnds(TEST_RUNWAYS);
  const A = f.afcs;
  return routeFields(f, getRoute, ends).concat([
    ['afcs.navHover', () => b(A.navHover)], ['afcs.posCaptured', () => b(A.posCaptured)], ['afcs.xRef', () => A.xRef], ['afcs.zRef', () => A.zRef],
    ['afcs.navAlt', () => A.navAlt], ['afcs.mode', () => ['hover', 'cruise', 'nav'].indexOf(A.ap.mode)], ['afcs.altitude', () => A.ap.altitude],
    ['a.lnav', () => b(f.autopilot.lnav)], ['a.on', () => b(f.autopilot.on)],
  ]);
}

// ------------------------------------------------------------------------------------------------ recorder hooks
/**
 * Adds routeNew / route / setRoute to a recorder `api` (record.mjs / record-heli.mjs). push(op): records the op with the
 * snapshot and the events so far. ends: the runway ends setApproach picks from (by index).
 */
export function routeApi(api, f, world, ends, push) {
  let route = null;
  api.getRoute = () => route;
  api.routeNew = (bounds = null) => {
    const probe = createRoute();
    const firstId = probe.add(0, 0).id + 1;          // the module counter, without consuming an id of the new route
    route = createRoute();
    route.env = {
      groundAt: (x, z) => { const h = world.getGroundHeight(x, z); return Number.isFinite(h) ? h : 0; },
      obstacleAt: world.getObstacleHeight ? (x, z) => world.getObstacleHeight(x, z) : null,
      bounds,
    };
    push({ op: 'routeNew', firstId, bounds });
    return route;
  };
  const call = (fn, args, run) => { const r = run(); push({ op: 'route', fn, args: args.map(num), r: r && typeof r === 'object' ? (r.id ?? true) : r ?? null }); return r; };
  api.rt = {
    add: (x, z, o = {}) => call('add', [x, z, o.index ?? null, o.alt ?? null], () => route.add(x, z, o)).id,
    move: (id, x, z) => call('move', [id, x, z], () => route.move(id, x, z)),
    remove: (id) => call('remove', [id], () => route.remove(id)),
    setAlt: (id, alt) => call('setAlt', [id, alt], () => route.setAlt(id, alt)),
    setDefaultAlt: (alt) => call('setDefaultAlt', [alt], () => route.setDefaultAlt(alt)),
    setSpeed: (id, o = {}) => call('setSpeed', [id, o.ias ?? null, o.mach ?? null], () => route.setSpeed(id, o)),
    setDefaultSpeed: (o = {}) => call('setDefaultSpeed', [o.ias ?? null, o.mach ?? null], () => route.setDefaultSpeed(o)),
    directTo: (id) => call('directTo', [id], () => route.directTo(id)),
    directToPoint: (x, z, alt = null) => call('directToPoint', [x, z, alt], () => route.directToPoint(x, z, alt)).id,
    setApproach: (name, cat) => { const rw = ends.find((e) => e.name === name); return call('setApproach', [ends.indexOf(rw), cat], () => route.setApproach(rw, cat)); },
    clearApproach: () => call('clearApproach', [], () => route.clearApproach()),
    clear: () => call('clear', [], () => route.clear()),
    setPosition: (x, z, trk) => call('setPosition', [x, z, trk], () => route.setPosition(x, z, trk)),
  };
  api.setRoute = (on) => { f.setRoute(on ? route : null); push({ op: 'setRoute', on }); };
}

// ------------------------------------------------------------------------------------------------ pilots
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
const SF_BOUNDS = { minX: -16467, maxX: 20799, minZ: -28016, maxZ: 7745 };   // data/sf/region.json local
const CITY = { x: -1500, z: -14500, heading: 340 * RAD, altitude: 600 };
const GGB = { x: -14500, z: -23500, heading: 100 * RAD, altitude: 450 };
/** ends of a leg of `len` m flown on `hdg` (deg) from p */
const ahead = (p, hdg, len) => ({ x: p.x + Math.sin(hdg * RAD) * len, z: p.z - Math.cos(hdg * RAD) * len });

/** Fixed-wing scenarios: (r, spec); r has the recorder api plus routeNew / rt.* / setRoute (world: SF runways). */
export const FW_ROUTE = {
  // 4 points (a 90° and a 150° turn), AP in NAV, edits in flight (insert, move, remove, altitude, speed), flown to
  // the end ('end' → HDG)
  'route-enroute'(r, spec) {
    r.reset({ ...CITY, speed: spec.spawnSpeed }, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.6 });
    r.sync(inp);
    r.routeNew(SF_BOUNDS);
    r.setRoute(true);
    const p1 = ahead(CITY, 340, 12000), p2 = ahead(p1, 70, 15000), p3 = ahead(p2, 220, 15000), p4 = ahead(p3, 300, 12000);
    const a = r.rt.add(p1.x, p1.z, { alt: 900 });
    const b2 = r.rt.add(p2.x, p2.z, { alt: 1200 });
    const c = r.rt.add(p3.x, p3.z);
    const d = r.rt.add(p4.x, p4.z, { alt: 800 });
    r.rt.setDefaultAlt(1000);
    r.fly(1, inp);
    r.command('autopilot');
    let ins = null, moved = false, removed = false, alt = false, end = null;
    r.fly(700, inp, (t, f) => {
      if (t > 60 && ins == null) ins = r.rt.add(p3.x + 2000, p3.z - 1500, { index: 3, alt: 1100 });
      if (t > 120 && !moved) { r.rt.move(c, p3.x - 800, p3.z + 600); moved = true; }
      if (t > 150 && !removed) { r.rt.remove(ins); r.rt.setSpeed(c, { ias: 230 * KT }); removed = true; }
      if (t > 170 && !alt) { r.rt.setAlt(d, 700); r.rt.setAlt(a, 950); r.rt.setSpeed(b2, { mach: 0.5 }); alt = true; }
      if (end == null && f.route.finished) end = t;
      if (end != null && t > end + 15) return false;
    });
  },
  // legs that start at the aircraft's own place in mid-route: a point behind added to a flown-out route, a passed point and the TO point deleted,
  // NAV engaged again on such a leg; two points on the same spot at the end
  'route-midleg'(r, spec) {
    r.reset({ ...CITY, speed: spec.spawnSpeed }, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.6 });
    r.sync(inp);
    r.routeNew(SF_BOUNDS);
    r.setRoute(true);
    const p1 = ahead(CITY, 340, 3000), p2 = ahead(p1, 340, 3000);
    const a = r.rt.add(p1.x, p1.z, { alt: 700 });
    r.rt.add(p2.x, p2.z);
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(120, inp, (t, f) => (f.route.finished ? false : undefined));
    r.fly(4, inp);
    r.rt.add(CITY.x, CITY.z);                                        // behind: flown from here, not from p2
    r.command('nav');
    r.fly(25, inp);
    const side = ahead(CITY, 250, 6000), c = r.rt.add(side.x, side.z), far = ahead(side, 250, 4000), d = r.rt.add(far.x, far.z);
    r.rt.remove(a);                                                  // passed long ago
    r.fly(5, inp);
    r.command('autopilot');
    r.command('nav');                                                // the leg starts here again
    r.fly(200, inp, (t, f) => (f.route.seq >= 3 ? false : undefined));
    r.fly(3, inp);
    r.rt.remove(r.getRoute().user[r.getRoute().active - 1].id);      // the point just passed: the leg stays as it is
    r.fly(3, inp);
    r.rt.remove(c);                                                  // the TO point: direct to the next one
    r.fly(3, inp);
    r.rt.add(far.x, far.z);                                          // twice the same place
    r.fly(200, inp, (t, f) => (f.route.finished ? false : undefined));
    r.fly(5, inp);
    void d;
  },
  // three points; "Direkt git" to the third, then to a free point; a reset (the route is flown again from the new
  // position), the 'nav' command engages NAV
  'route-direct'(r, spec) {
    r.reset({ ...CITY, speed: spec.spawnSpeed }, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.6 });
    r.sync(inp);
    r.routeNew(SF_BOUNDS);
    const p1 = ahead(CITY, 340, 5000), p2 = ahead(p1, 20, 6000), p3 = ahead(p2, 100, 6000);
    r.rt.add(p1.x, p1.z, { alt: 800 });
    r.rt.add(p2.x, p2.z);
    const c = r.rt.add(p3.x, p3.z, { alt: 1000 });
    r.setRoute(true);
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(30, inp);
    r.rt.directTo(c);
    r.fly(30, inp);
    const q = ahead(r.f.position, 200, 9000);
    r.rt.directToPoint(q.x, q.z, 1500);
    r.fly(40, inp);
    r.reset({ x: 2000, z: -9000, heading: 1.0, altitude: 900, speed: spec.spawnSpeed }, {});
    r.sync(inp);
    r.fly(5, inp);
    r.command('nav');
    r.fly(60, inp);
    r.setRoute(false);
    r.fly(5, inp);
    r.setRoute(true);
    r.command('nav');
    r.fly(10, inp);
  },
  // "Bu piste yaklaş": straight-in and established entries built from reset positions (short legs), then from the
  // Golden Gate (a320neo, base turn) / a user point (b737) to the ILS of the selected runway, gear / flaps by the
  // pilot-monitoring frame(), autoland and roll-out to the stop
  'route-approach'(r, spec) {
    const ends = runwayEnds(r.world.runways);
    const rwName = spec.id === 'b737' ? 'KSFO 28L' : 'KSFO 28R';
    const rw = ends.find((e) => e.name === rwName);
    const inp = input();
    r.routeNew(SF_BOUNDS);
    r.setRoute(true);
    const on = (d, lat, extra = 0) => ({ x: rw.x - rw.dx * d - rw.dz * lat, z: rw.z - rw.dz * d + rw.dx * lat, heading: rw.course, altitude: rw.elevation + (d + 300) * Math.tan(3 * RAD) + extra, speed: spec.spawnSpeed });
    // straight in from 30 km behind the final, 1.5 km off
    r.reset(on(30000, 1500, 600), { approach: false, gearDown: false, flapIndex: 0 });
    r.sync(inp);
    r.fly(0.5, inp);
    r.rt.setApproach(rwName, spec.category);
    r.command('autopilot');
    r.fly(40, inp);
    // established on the final (9 km): FAF → threshold, the ILS armed at once
    r.rt.clear();
    r.reset(on(9000, 0, 30), { approach: false, gearDown: false, flapIndex: 1 });
    r.sync(inp);
    r.fly(0.5, inp);
    r.rt.setApproach(rwName, spec.category);
    r.command('autopilot');
    r.fly(40, inp);
    r.rt.clearApproach();
    r.fly(10, inp);
    // a new approach while the old one is flown (map.js approach(rw) / setFlight): a user point passed and the threshold
    // leg active, then the parallel runway, then another category's procedure: each restarts from the new approach's
    // first point, built from the present position (route.js setApproach restart, `here`)
    r.rt.clear();
    r.reset(on(11000, 0, 30), { approach: false, gearDown: false, flapIndex: 1 });
    r.sync(inp);
    r.fly(0.5, inp);
    const u = on(10500, 0);
    r.rt.add(u.x, u.z);
    r.rt.setApproach(rwName, spec.category);
    r.command('autopilot');
    r.fly(60, inp);
    r.rt.setApproach(rwName === 'KSFO 28R' ? 'KSFO 28L' : 'KSFO 28R', spec.category);
    r.fly(10, inp);
    r.rt.setApproach(rwName, 'fighter');
    r.fly(10, inp);
    // the full approach
    r.rt.clear();
    const start = spec.id === 'b737' ? { ...CITY, speed: spec.spawnSpeed } : { ...GGB, speed: spec.spawnSpeed };
    r.reset(start, {});
    r.sync(inp);
    r.fly(0.5, inp);
    if (spec.id === 'b737') r.rt.add(-4000, -21000, { alt: 900 });
    r.rt.setApproach(rwName, spec.category);
    r.command('autopilot');
    let stop = null;
    r.fly(900, inp, (t, f, inp) => {
      if (f.onGround && f.groundSpeed < 30) inp.brake = 0.6;
      if (f.onGround && f.groundSpeed < 1) { if (stop == null) stop = t; if (t > stop + 2) return false; }
    });
  },
  // a roll input in NAV → HDG ('hdg'), the 'nav' command → NAV; on a route approach (established) a roll input before
  // the G/S capture cancels the route approach; re-armed; clearApproach / clear in flight
  'route-hdg'(r, spec) {
    r.reset({ ...CITY, speed: spec.spawnSpeed }, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.6 });
    r.sync(inp);
    r.routeNew(SF_BOUNDS);
    r.setRoute(true);
    const p1 = ahead(CITY, 330, 9000), p2 = ahead(p1, 40, 9000);
    r.rt.add(p1.x, p1.z, { alt: 700 });
    r.rt.add(p2.x, p2.z, { alt: 900 });
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(15, inp, (t, f, inp) => { inp.roll = t > 8 && t < 9 ? 0.6 : 0; inp.pitch = t > 10 && t < 11 ? 0.5 : 0; });
    r.command('nav');
    r.fly(20, inp);
    r.rt.clear();
    r.fly(5, inp);
    const ends = runwayEnds(r.world.runways);
    const rw = ends.find((e) => e.name === 'KSFO 28R');
    const d = 14000;
    // 700 m off the centreline and 120 m below the glide path: the route approach arms, the G/S is not captured yet
    r.reset({ x: rw.x - rw.dx * d - rw.dz * 700, z: rw.z - rw.dz * d + rw.dx * 700, heading: rw.course, altitude: rw.elevation + (d + 300) * Math.tan(3 * RAD) - 120, speed: spec.spawnSpeed },
      { approach: false, gearDown: false, flapIndex: 1 });
    r.sync(inp);
    r.fly(0.5, inp);
    r.rt.setApproach('KSFO 28R', spec.category);
    r.command('autopilot');
    r.fly(8, inp, (t, f, inp) => { inp.roll = t > 5 && t < 6 ? -0.5 : 0; });
    r.command('nav');
    r.fly(20, inp);
    r.rt.clearApproach();
    r.fly(30, inp);
    r.rt.clear();
    r.fly(10, inp);
  },
  // high and fast: automatic Mach legs above 25,000 ft, a Mach leg set, route default speeds, the throttle moved
  // (A/THR off, AP stays), 'nav' re-arms the A/THR; fighter heading law in NAV
  'route-fighter'(r, spec) {
    const s0 = { x: 0, z: -20000, heading: 0, altitude: 8200, speed: 250 };
    r.reset(s0, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.8 });
    r.sync(inp);
    r.routeNew(SF_BOUNDS);
    r.setRoute(true);
    const p1 = ahead(s0, 0, 30000), p2 = ahead(p1, 120, 30000), p3 = ahead(p2, 250, 30000), p4 = ahead(p3, 10, 30000);
    r.rt.add(p1.x, p1.z, { alt: 8500 });                 // automatic: Mach 0.85 above 25,000 ft
    const b2 = r.rt.add(p2.x, p2.z, { alt: 8000 });
    r.rt.add(p3.x, p3.z, { alt: 5000 });
    r.rt.add(p4.x, p4.z);
    r.rt.setSpeed(b2, { mach: 0.9 });
    r.rt.setDefaultAlt(4000);
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(30, inp);
    inp.throttle = Math.min(1, inp.throttle + 0.1);
    r.fly(10, inp);
    r.command('nav');
    r.fly(60, inp);
    r.rt.setDefaultSpeed({ ias: 420 * KT });
    r.fly(60, inp);
    r.rt.setDefaultSpeed({ mach: 0.8 });
    r.fly(400, inp, (t, f) => { if (f.route.finished && t > 30) return false; });
    r.fly(10, inp);
  },
  // an armed route approach (LOC armed on 28R, no G/S yet), then setApproach to 19L behind the aircraft: the new
  // approach starts at BASE, the old arm goes (NAV flies BASE / IF), 19L's LOC arms again (f16, gear up: the route on
  // the FAF leg; a320neo, gear down by the assist: the search restricted to 19L, on the IF leg). Then (f16) the same
  // with the gear down by the pilot: the restricted search. Then a point appended in front of the active FAF (route
  // order: 6 km behind the aircraft): the arm goes (f16: NAV to the point; a320neo: the gear search re-arms 28R at once).
  // Then the approach taken away while armed (clearApproach / clear / detached / detached and re-attached)
  'route-rearm'(r, spec) {
    const ends = runwayEnds(r.world.runways);
    const rw = ends.find((e) => e.name === 'KSFO 28R'), d = 14000;
    const inp = input();
    r.routeNew(SF_BOUNDS);
    r.setRoute(true);
    const start = () => ({ x: rw.x - rw.dx * d - rw.dz * 700, z: rw.z - rw.dz * d + rw.dx * 700, heading: rw.course,
      altitude: rw.elevation + (d + 300) * Math.tan(3 * RAD) - 120, speed: spec.spawnSpeed });
    r.reset(start(), { approach: false, gearDown: false, flapIndex: 1 });
    r.sync(inp);
    r.fly(0.5, inp);
    r.rt.setApproach('KSFO 28R', spec.category);
    r.command('autopilot');
    r.fly(5, inp);
    r.rt.setApproach('KSFO 19L', spec.category);
    r.fly(300, inp, (t, f) => { if (/ APP$/.test(f.autopilot.mode) && f.nav && f.nav.kind === 'faf') return false; });
    r.fly(10, inp);
    // again with the gear down by the pilot (f16: the a320neo's assist has it down already), flown to 19L's FAF
    if (spec.category === 'fighter') {
      r.rt.clear();
      r.reset(start(), { approach: false, gearDown: false, flapIndex: 1 });
      r.sync(inp);
      r.fly(0.5, inp);
      r.rt.setApproach('KSFO 28R', spec.category);
      r.command('autopilot');
      r.fly(5, inp);
      r.command('gear');
      r.fly(2, inp);
      r.rt.setApproach('KSFO 19L', spec.category);
      r.fly(300, inp, (t, f) => { if (f.nav && f.nav.kind === 'faf') return false; });
      r.fly(10, inp);
    }
    // armed on 28R's FAF leg, then a point appended at the end of the user points: it becomes the active leg
    r.rt.clear();
    r.reset(start(), { approach: false, gearDown: false, flapIndex: 1 });
    r.sync(inp);
    r.fly(0.5, inp);
    r.rt.setApproach('KSFO 28R', spec.category);
    r.command('autopilot');
    r.fly(5, inp);
    const p = { x: rw.x - rw.dx * 20000 + rw.dz * 4000, z: rw.z - rw.dz * 20000 - rw.dx * 4000 };
    r.rt.add(p.x, p.z);
    r.fly(40, inp);
    // armed, then the approach taken away (clearApproach, clear, the route detached, detached and attached again
    // before a step): the arm goes with it (HDG; the a320neo's gear, lowered by the assist, lets the unrestricted
    // search arm 28R again at once)
    for (const take of [() => r.rt.clearApproach(), () => r.rt.clear(), () => r.setRoute(false), () => { r.setRoute(false); r.setRoute(true); }]) {
      r.rt.clear();
      r.setRoute(true);
      r.reset(start(), { approach: false, gearDown: false, flapIndex: 1 });
      r.sync(inp);
      r.fly(0.5, inp);
      r.rt.setApproach('KSFO 28R', spec.category);
      r.command('autopilot');
      r.fly(5, inp);
      take();
      r.fly(30, inp);
    }
  },
};

/** Helicopter scenarios: (r); r.world is the recording's world. */
export const HELI_ROUTE = {
  // cruise at 300 m: two points, then a route approach (hover point past the test runway's threshold); AFCS in nav,
  // a stick input (nav exits), 'nav' again, the guided hover completes the route; a reset: nav again, the assist's
  // "İnişe geç" while the hold flies the route
  'route-heli'(r) {
    r.reset({ x: 1500, z: 3000, heading: 0, altitude: 300, speed: 40 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.routeNew(null);
    r.rt.add(1500, -1000, { alt: 250 });
    r.rt.add(600, 1500);
    r.rt.setApproach('TEST 36', 'helicopter');
    r.setRoute(true);
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(20, inp);
    r.fly(3, inp, (t, f, inp) => { inp.pitch = t < 1.5 ? -0.5 : 0; });
    r.command('nav');
    let done = null;
    r.fly(400, inp, (t, f) => { if (done == null && f.route.finished) done = t; if (done != null && t > done + 10) return false; });
    r.reset({ x: -800, z: 2500, heading: 0.3, altitude: 200, speed: 35 });
    inp.throttle = r.f.pendingThrottle; inp.pitch = 0;
    r.fly(1, inp);
    r.command('nav');
    r.fly(15, inp);
    r.setAssist(true);
    r.fly(2, inp);
    r.requestApproach();
    r.fly(90, inp, (t, f) => { if (f.onGround && !f.afcs.ap.on && t > 5) return false; });
  },
  // the guided hover (route's last point) and the route edited meanwhile (helicopter-afcs.js): the point moved / its
  // altitude changed (flown to), a point added beyond (nav again), the route cleared / detached / the point removed
  // (plain hover hold here), the point moved onto the slow aircraft (held there, not the old reference)
  'route-heli-edit'(r) {
    r.reset({ x: 0, z: 0, heading: 0, altitude: 40, speed: 0 });
    const inp = input({ throttle: r.f.pendingThrottle });
    const ahead = (d) => [r.f.position.x, r.f.position.z - d];
    const fresh = () => { r.routeNew(null); const [x, z] = ahead(250); const id = r.rt.add(x, z, { alt: 40 }); r.setRoute(true); return id; };
    let id = fresh();
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(5, inp);
    r.rt.move(id, r.f.position.x + 150, r.f.position.z - 200);
    r.fly(60, inp, (t, f) => { if (f.route.finished && t > 5) return false; });
    // altitude raised, then a point 2 km beyond, flown to its hover
    id = fresh();
    r.command('nav');
    r.fly(5, inp);
    r.rt.setAlt(id, 70);
    r.fly(5, inp);
    { const [x, z] = ahead(2000); r.rt.add(x, z, { alt: 60 }); }
    r.fly(150, inp, (t, f) => { if (f.route.finished && t > 5) return false; });
    // taken away while the guided hover flies to the point: clear / detached / the point removed
    for (const k of ['clear', 'off', 'remove']) {
      id = fresh();
      r.command('nav');
      r.fly(5, inp);
      if (k === 'clear') r.rt.clear(); else if (k === 'off') r.setRoute(false); else r.rt.remove(id);
      r.fly(10, inp);
    }
    // moved onto the slow aircraft right after engaging
    id = fresh();
    r.command('nav');
    r.fly(0.3, inp);
    r.rt.move(id, r.f.position.x, r.f.position.z);
    r.fly(15, inp);
  },
  // route engaged from the hover in a 12 kt head wind at 350 m (nav holds the speed through the air from the hover on)
  'route-heli-wind'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 0, windKt: 12 });
    r.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 0 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.routeNew(null);
    r.rt.add(0, -30000, { alt: 350 });
    r.rt.add(0, -60000);
    r.setRoute(true);
    r.fly(1, inp);
    r.command('nav');
    r.fly(90, inp);
  },
  // "İnişe geç" in the guided hover at 40 m/s (500 ft, the route's only point 100 m ahead): the guided hover flies on to
  // the point (no re-selection: the 40 kt selector would pick cruise) and the landing goes down there
  'route-heli-land40'(r) {
    r.reset({ x: 0, z: 0, heading: 0, altitude: 156, speed: 40 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.routeNew(null);
    r.rt.add(0, -100);
    r.setRoute(true);
    r.command('nav');
    r.fly(1, inp);
    r.setAssist(true);
    r.requestApproach();
    r.fly(120, inp, (t, f) => { if (f.onGround && t > 5) return false; });
  },
  // natural arrival (3 km at 60 m/s, 500 ft), "İnişe geç" 3 s into the guided hover: touchdown at the point (route
  // complete), then lifted again with the lever only (the route is not taken up again)
  'route-heli-arrive-land'(r) {
    r.reset({ x: 0, z: 0, heading: 0, altitude: 156, speed: 60 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.routeNew(null);
    r.rt.setDefaultAlt(152.4);
    r.rt.add(0, -3000);
    r.setRoute(true);
    r.command('nav');
    let at = null;
    r.fly(200, inp, (t, f) => { if (at === null && f.afcs.navHover) at = t; if (at !== null && t > at + 3) return false; });
    r.setAssist(true);
    r.requestApproach();
    r.fly(150, inp, (t, f) => { if (f.onGround && t > 5) return false; });
    inp.throttle = 0;
    r.fly(3, inp);
    let eng = false;
    r.fly(40, inp, (t, f, inp) => { if (!f.afcs.ap.on && !eng) inp.throttle = Math.min(0.7, inp.throttle + 0.3 / 60); else eng = true; });
  },
};

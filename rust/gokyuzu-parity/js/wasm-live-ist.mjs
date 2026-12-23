// wasm-live, part 2: route approaches ("Bu piste yaklaş" + LNAV + the ILS hand-over) over the real Istanbul terrain and
// city obstacles (ist-world.mjs over a generated assets/ist folder), JS model and WASM core in lockstep. The recordings'
// world is flat and has no map bounds, so buildApproach's terrain / bounds branches (IF distance, IF / base altitudes
// over the terrain, base point moved inside the map: mirrored B2, shrunk base leg, hover height over the ground) are
// only exercised here. Per case:
//   1. setApproach on both sides: return value + the whole route (route.waypoints vs the WASM route mirror)
//   2. the branch evidence: buildApproach is re-run in JS with reference envs (flat ground, no bounds, no obstacles) and
//      the derived values (IF distance, IF / base altitude, base-leg length, base side, hover height) are checked
//      against the expectations below — so a data change that stops a branch from firing fails loudly
//   3. the flight: position / attitude / speeds / flags, every NAV slot, the route header and the events every frame;
//      the route mirror whenever the route's seq / version changes
// The expected values were found by scanning the cached data (Fable design note); they depend on the asset version.
import { createFixedWingModel } from '../../../src/flight/fixedwing.js';
import { createHelicopterModel } from '../../../src/flight/helicopter.js';
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';
import { createRoute, buildApproach, courseTo, APPROACH, NM } from '../../../src/nav/route.js';
import { FW_STATE as S, FW_FLAG, HE_STATE as HS, HE_FLAG, EVENT_TYPES, NAV_SLOT as NV, WP_KINDS, NAV_PHASES, NAV_CATEGORIES, ROUTE_MIRROR }
  from '../../gokyuzu-wasm/js/fdm-wasm.mjs';

const FT = 0.3048, RAD = Math.PI / 180;
const same = (a, b) => Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b));
const nan = (x) => (x == null ? NaN : x);
const b = (x) => (x ? 1 : 0);
const clamp = (v, a, c) => Math.max(a, Math.min(c, v));

/** A runway (runways.json) whose first end is at (x, z) landing on `hdg` (deg), 3 km long. */
function synthRunway(id, ident, opp, x, z, hdg, elevation) {
  const c = hdg * RAD, L = 3000;
  return { id: `${ident}/${opp}`, width: 45, elevation,
    ends: [{ ident, x, z, headingTrue: hdg, elevation }, { ident: opp, x: x + Math.sin(c) * L, z: z - Math.cos(c) * L, headingTrue: (hdg + 180) % 360, elevation }] };
}

/** Synthetic towers on top of a world (cylinders: { x, z, r, top }, top m MSL). */
function withTowers(w, towers) {
  const top = (x, z) => { let t = -Infinity; for (const o of towers) if (Math.hypot(x - o.x, z - o.z) < o.r && o.top > t) t = o.top; return t; };
  const oh = (x, z) => Math.max(w.getObstacleHeight(x, z), top(x, z));
  return { ...w, getObstacleHeight: oh,
    getObstacleSpan(x, z, out = { bottom: -Infinity, top: -Infinity }) { out.bottom = -Infinity; out.top = oh(x, z); return out; },
    hitTest(x, y, z, r) {
      for (const o of towers) if (Math.hypot(x - o.x, z - o.z) < o.r + r && y - r < o.top) return 'Test kulesi';
      return w.hitTest(x, y, z, r);
    } };
}

export async function runIstRoutes(fdm, ist, rootUrl) {
  const SPECS = {};
  for (const id of ['f16', 'a320neo', 'b737', 'uh60']) SPECS[id] = (await import(new URL(`src/aircraft/${id}/spec.js`, rootUrl))).default;
  const region = ist.region;
  const BOUNDS = { minX: region.local.minX, maxX: region.local.maxX, minZ: region.local.minZ, maxZ: region.local.maxZ };   // map.js envForRoute

  // the map's runways + synthetic ends on the real terrain: TST9 09 (LTFM 09/27's geometry, which is departure-only),
  // TSTA (an airliner end whose final the terrain rejects at every IF distance), TSTH (a helicopter end)
  const real = ist.world.runways;
  const m09 = real.airports.find((a) => a.icao === 'LTFM').runways.find((r) => r.id === '09/27');
  const aug = { ...real, airports: real.airports.concat([{ icao: 'TST9', elevation: 83.5, runways: [
    { id: '09/27', width: m09.width, elevation: m09.elevation, ends: m09.ends.map((e) => ({ ...e, landing: true })) },
    synthRunway('A', 'A', 'B', 5500, -4500, 40, 7.8), synthRunway('H', 'H', 'G', 6000, -1500, 120, 15.7)] }]) };
  const W0 = ist.world, WA = { ...ist.world, runways: aug };
  const ends0 = runwayEnds(real), endsA = runwayEnds(aug);
  // the AIP glide slopes (AD 2.19; docs/map/havalimani-denetim.md) on the map's ends: LTFJ 06L / 24R / 24L 3.5°,
  // LTBA 23 3.2° (runways.json `glideslope`, runwayEnds gsTan); the other ends keep 3°
  const GS = { 'LTFJ 06L': 3.5, 'LTFJ 24R': 3.5, 'LTFJ 24L': 3.5, 'LTBA 23': 3.2 };
  const gsRw = { ...real, airports: real.airports.map((ap) => ({ ...ap, runways: ap.runways.map((r) => ({ ...r,
    ends: r.ends.map((e) => (GS[`${ap.icao} ${e.ident}`] ? { ...e, glideslope: GS[`${ap.icao} ${e.ident}`] } : e)) })) })) };
  const WG = { ...ist.world, runways: gsRw }, endsG = runwayEnds(gsRw);

  // tower world (G): LTFM 35L final with a tower at 6.75 NM that rejects IF distances ≥ 7 NM (the stepped dIf search)
  // and one on the IF → capture segment, sized at run time to set the IF altitude (topAlong + 150 ft)
  const r35 = ends0.find((e) => e.name === 'LTFM 35L');
  const onFinal = (rw, s) => ({ x: rw.x - rw.dx * s, z: rw.z - rw.dz * s });

  // land: autoland + roll-out to a stop (brakes: airliners below 30 m/s like the recorders' route-approach pilot; the
  // F-16 from the touchdown, else it rolls past the 2.8 km runway end into the rising ground)
  const CASES = [
    { name: 'a320-LTFM35L', id: 'a320neo', world: W0, ends: ends0, rw: 'LTFM 35L', from: [9646, -11627], secs: 1500, land: true,
      expect: { base: true, dIfNm: 8, altBFt: 3400, altBFlatFt: 3400 } },
    { name: 'b737-LTFM17L', id: 'b737', world: W0, ends: ends0, rw: 'LTFM 17L', from: [27646, 14373], secs: 1500, land: true,
      expect: { dIfNm: 5.5, dIfNoBoundsNm: 8, baseK: 0.5, bIn: false, altBFt: 2700, altBFlatFt: 2500 } },   // shrunk to the last factor, still outside
    { name: 'b737-LTBA05', id: 'b737', world: W0, ends: ends0, rw: 'LTBA 05', from: [-6354, -20627], secs: 1500, land: true, expect: { b2: true } },
    // steeper glide paths: straight in below the 3.5° path (G/S captured from below) / via a base point onto 3.2°
    { name: 'a320-LTFJ24L-3.5', id: 'a320neo', world: WG, ends: endsG, rw: 'LTFJ 24L', straight: 20000, secs: 1500, land: true, gs: 3.5 },
    // started on the 3.5° path 8 km out (setFlight's on-final configuration and descent rate from the end's slope)
    { name: 'a320-LTFJ06L-onfinal', id: 'a320neo', world: WG, ends: endsG, rw: 'LTFJ 06L', straight: 8000, onPath: true, secs: 1500, land: true, gs: 3.5 },
    { name: 'b737-LTBA23-3.2', id: 'b737', world: WG, ends: endsG, rw: 'LTBA 23', from: [5000, -6000], secs: 1500, land: true, gs: 3.2 },
    { name: 'f16-LTFM09-ret', id: 'f16', world: W0, ends: ends0, rw: 'LTFM 09', from: [646, -26627], secs: 5, rejected: true },
    { name: 'f16-TST9-09a', id: 'f16', world: WA, ends: endsA, rw: 'TST9 09', from: [646, -26627], secs: 1500, land: true, brakeOnTouchdown: true, expect: { baseK: 0.7, bIn: true } },
    { name: 'f16-TST9-09b', id: 'f16', world: WA, ends: endsA, rw: 'TST9 09', from: [2646, 16373], secs: 1500, land: true, brakeOnTouchdown: true, expect: { baseK: 0.8, bIn: true } },
    { name: 'a320-TSTA', id: 'a320neo', world: WA, ends: endsA, rw: 'TST9 A', straight: 22000, secs: 60,
      expect: { dIfNm: 5, dIfNoBoundsNm: 5, altIfFt: 1400, altIfFlatFt: 2200 } },   // every IF distance rejected (ground 88 m at 1500 m out), not the bounds
    { name: 'a320-LTFM35L-kule', id: 'a320neo', world: null, ends: ends0, rw: 'LTFM 35L', from: [9646, -11627], secs: 1500, land: true, towers: true,
      expect: { dIfNm: 6.5, dIfNoObstNm: 8, altIfRaised: true } },
    { name: 'uh60-LTFM34R', id: 'uh60', heli: true, world: W0, ends: ends0, runways: real, rw: 'LTFM 34R', from: [19646, -5627], secs: 1500, hoverEnd: true,
      expect: { altBFt: 1700, altBFlatFt: 1200, hoverOffGround: true } },
    { name: 'uh60-TSTH', id: 'uh60', heli: true, world: WA, ends: endsA, runways: aug, rw: 'TST9 H', straight: 4000, secs: 300, hoverEnd: true,
      expect: { altIfFt: 700, altIfFlatFt: 600 } },
  ];

  // the G world: the first tower rejects d ≥ 7 NM; the second stands 0.25 NM inside the IF of the approach built with the
  // first one only, 10 m above (IF altitude - 150 m): it raises the IF altitude (route.js: ceil100ft(topAlong + 150), m)
  // while the glide-path clearance check of the IF search (gs - 120 m there) still passes
  {
    const t1 = { ...onFinal(r35, 6.75 * NM), r: 150, top: 700 };
    const w1 = withTowers(W0, [t1]);
    const env1 = envOf(w1, BOUNDS);
    const ap1 = buildApproach(r35, 'airliner', { x: 9646, z: -11627, track: NaN }, env1);
    const if1 = ap1.find((p) => p.kind === 'if');
    const dIf1 = Math.hypot(if1.x - r35.x, if1.z - r35.z);
    const t2 = { ...onFinal(r35, dIf1 - 0.25 * NM), r: 150, top: if1.alt - 150 + 10 };
    Object.assign(CASES.find((c) => c.towers), { world: withTowers(W0, [t1, t2]), refEnv: env1 });
  }

  let bad = 0;
  for (const c of CASES) bad += runCase(c, SPECS[c.id], BOUNDS) ? 0 : 1;
  // the real building raster: no approach above passes over the cached city tiles (x -1..3 km, z 0..3 km, south of
  // Galata), so hand-flown F-16 passes east along z = 1780 m: into a 77 m building, a near miss (PULL UP), above it
  for (const [name, altitude, crash] of [['f16-sehir-bina', 72, true], ['f16-sehir-yakin', 80, false], ['f16-sehir-ustten', 90, false]]) {
    bad += runCity(name, SPECS.f16, { x: -900, z: 1780, heading: Math.PI / 2, altitude, speed: 160 }, crash) ? 0 : 1;
  }
  return bad;

  function runCity(name, spec, start, wantCrash) {
    let spans = 0, hits = 0;
    const w = ist.world;
    const world = { ...w,
      getObstacleSpan(x, z, out) { const r = w.getObstacleSpan(x, z, out); if (Number.isFinite(r.top)) spans++; return r; },
      hitTest(x, y, z, r) { const h = w.hitTest(x, y, z, r); if (h) hits++; return h; } };
    const js = createFixedWingModel(spec), wa = fdm.createFixedWing(spec);
    const evJ = [];
    for (const t of EVENT_TYPES.slice(1)) js.on(t, () => evJ.push(t));
    wa.setWorld(world);
    js.reset(start, world, {}); wa.reset(start, {});
    const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, brake: 0 };
    let diff = null, evDiff = null, frames = 0, pulled = false;
    for (let k = 0; k <= 1200 && !js.crashed; k++) {
      evJ.length = 0;
      const dt = k === 0 ? 0 : 1 / 60;
      js.step(dt, { ...inp }, world);
      wa.step(dt, inp);
      frames++;
      pulled ||= !!js.warnings.pullUp;
      const st = wa.state;
      const pairs = [['pos.x', js.position.x, st[S.POS]], ['pos.y', js.position.y, st[S.POS + 1]], ['pos.z', js.position.z, st[S.POS + 2]],
        ['quat.w', js.quaternion.w, st[S.QUAT + 3]], ['ias', js.ias, st[S.IAS]], ['vs', js.verticalSpeed, st[S.VS]],
        ['crashed', +js.crashed, (st[S.FLAGS] & FW_FLAG.CRASHED) ? 1 : 0], ['pullUp', b(js.warnings.pullUp), (st[S.WARNINGS] >> 5) & 1]];
      for (const [f, a, v] of pairs) if (!diff && !same(a, v)) diff = `frame ${k} ${f}: js ${a} wasm ${v}`;
      const got = Array.from({ length: wa.eventCount }, (_, i) => EVENT_TYPES[wa.eventAt(i)[0]]).join(' ');
      if (!evDiff && got !== evJ.join(' ')) evDiff = `frame ${k}: js [${evJ.join(' ')}] wasm [${got}]`;
    }
    // the raster must answer (finite spans), the crash must be the building's on both sides
    const endOk = spans > 0 && js.crashed === wantCrash && (!wantCrash || (String(js.crashReason).includes('bina') && wa.crashHit === 'bina' && hits > 0));
    const ok = !diff && !evDiff && endOk;
    console.log(name.padEnd(20), String(frames).padStart(6), 'frames', !diff && !evDiff ? 'bit-exact' : 'DIFF',
      `| ${js.crashed ? 'crash "' + js.crashReason + '"' : 'flying'}${pulled ? ', pullUp' : ''} | wasm hit: ${wa.crashHit} | spans ${spans} hits ${hits}`);
    if (diff) console.log('   ', diff);
    if (evDiff) console.log('    events', evDiff);
    if (!endOk) console.log('    END: expected', wantCrash ? 'a building crash' : 'no crash', 'over the raster');
    wa.dispose();
    return ok;
  }

  function envOf(w, bounds) {
    return { groundAt: (x, z) => { const h = w.getGroundHeight(x, z); return Number.isFinite(h) ? h : 0; },
      obstacleAt: (x, z) => w.getObstacleHeight(x, z), bounds };
  }

  function runCase(c, spec, bounds) {
    const world = c.world, ends = c.ends;
    const rw = ends.find((e) => e.name === c.rw);
    if (!rw) { console.log(c.name.padEnd(20), 'NO RUNWAY', c.rw); return false; }
    if (c.gs && rw.gsTan !== Math.tan(c.gs * RAD)) { console.log(c.name.padEnd(20), 'GLIDESLOPE not read', rw.gsTan); return false; }
    const cat = c.heli ? 'helicopter' : spec.category === 'fighter' ? 'fighter' : 'airliner';
    let start;
    if (c.straight) {
      const p = onFinal(rw, c.straight);
      const alt = c.onPath ? rw.elevation + (c.straight + 300) * rw.gsTan : c.heli ? rw.elevation + 250 : rw.elevation + 900;
      start = { x: p.x, z: p.z, heading: rw.course, altitude: alt, speed: c.heli ? 35 : spec.spawnSpeed };
    } else {
      const [x, z] = c.from;
      start = { x, z, heading: courseTo(x, z, rw.x, rw.z), altitude: c.heli ? world.getGroundHeight(x, z) + 250 : 1000, speed: c.heli ? 40 : spec.spawnSpeed };
    }
    const js = c.heli ? createHelicopterModel(spec) : createFixedWingModel(spec);
    const wa = c.heli ? fdm.createHelicopter(spec) : fdm.createFixedWing(spec);
    const evJ = [];
    for (const t of EVENT_TYPES.slice(1)) js.on(t, () => evJ.push(t));
    wa.setWorld(world);
    if (c.heli) wa.setRouteRunways(c.runways);
    const ij = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, iw = { ...ij };
    if (c.heli) { js.reset(start, world); wa.reset(start); }
    else { js.reset(start, world, {}); wa.reset(start, {}); }
    // on the path: setFlight's on-final start descends at the end's slope
    const vs0 = c.onPath ? Math.atan2(-js.velocity.y, Math.hypot(js.velocity.x, js.velocity.z)) / RAD : null;
    // input.js lever sync (the recorders' sync op): adopt and clear on both sides
    const sync = () => {
      if (typeof js.pendingThrottle !== 'number' || !Number.isFinite(js.pendingThrottle)) return;
      ij.throttle = iw.throttle = js.pendingThrottle; js.pendingThrottle = null; wa.clearPendingThrottle();
    };
    sync();
    // route: the module counter is shared with buildApproach (probe the next id without using one of the route's)
    const firstId = createRoute().add(0, 0).id + 1;
    const route = createRoute();
    route.env = envOf(world, bounds);
    wa.newRoute(firstId, bounds);
    js.setRoute(route); wa.setRoute(true);

    const N0 = c.heli ? HS.NAV : S.NAV;
    let diff = null, evDiff = null, frames = 0;
    const note = (m) => { if (!diff) diff = m; };
    const step = (dt) => {
      evJ.length = 0;
      js.step(dt, ij, world);
      wa.step(dt, iw);
      frames++;
      compare(frames);
      sync();
    };
    let seen = -1;
    function compare(k) {
      const s = wa.state;
      const P = c.heli ? HS : S;
      const pairs = [['pendingThrottle', nan(js.pendingThrottle), s[P.PENDING_THROTTLE]], ['pos.x', js.position.x, s[P.POS]], ['pos.y', js.position.y, s[P.POS + 1]], ['pos.z', js.position.z, s[P.POS + 2]],
        ['quat.w', js.quaternion.w, s[P.QUAT + 3]], ['vs', js.verticalSpeed, s[P.VS]], ['throttle', ij.throttle, iw.throttle],
        ['crashed', +js.crashed, (s[P.FLAGS] & (c.heli ? HE_FLAG.CRASHED : FW_FLAG.CRASHED)) ? 1 : 0]];
      if (!c.heli) pairs.push(['ias', js.ias, s[S.IAS]], ['onGround', +js.onGround, (s[S.FLAGS] & FW_FLAG.ON_GROUND) ? 1 : 0],
        ['lnav', b(js.autopilot.lnav), (s[S.FLAGS] & FW_FLAG.LNAV) ? 1 : 0], ['athr', b(js.autopilot.athr), (s[S.FLAGS] & FW_FLAG.ATHR) ? 1 : 0],
        ['approachRunway', js.autopilot.approachRunway == null ? -1 : ends.findIndex((e) => e.name === js.autopilot.approachRunway), s[S.AP_APPROACH_RUNWAY]],
        ['pullUp', b(js.warnings.pullUp), (s[S.WARNINGS] >> 5) & 1]);
      else pairs.push(['onGround', +js.onGround, (s[HS.FLAGS] & HE_FLAG.ON_GROUND) ? 1 : 0], ['rotorRPM', js.rotorRPM, s[HS.ROTOR_RPM]], ['navHover', b(js.afcs.navHover), s[HS.NAV_HOVER]],
        ['a.lnav', b(js.autopilot.lnav), (s[HS.FLAGS] & HE_FLAG.LNAV) ? 1 : 0]);
      const n = js.nav;
      pairs.push(['nav.present', b(n), s[N0 + NV.PRESENT]]);
      const N = (g) => (n ? g(n) : NaN);
      for (const [f, slot, g] of [['valid', 'VALID', (o) => b(o.valid)], ['index', 'INDEX', (o) => o.index], ['count', 'COUNT', (o) => o.count],
        ['kind', 'KIND', (o) => (o.kind ? WP_KINDS.indexOf(o.kind) : -1)], ['dist', 'DIST', (o) => o.dist], ['brg', 'BRG', (o) => o.brg],
        ['course', 'COURSE', (o) => o.course], ['xtk', 'XTK', (o) => o.xtk], ['along', 'ALONG', (o) => o.along], ['legLength', 'LEG_LENGTH', (o) => o.legLength],
        ['trackCmd', 'TRACK_CMD', (o) => o.trackCmd], ['alt', 'ALT', (o) => o.alt], ['speed', 'SPEED', (o) => o.speed], ['phase', 'PHASE', (o) => NAV_PHASES.indexOf(o.phase)],
        ['appArm', 'APP_ARM', (o) => b(o.appArm)], ['rw', 'RW', (o) => (o.rw ? ends.indexOf(o.rw) : -1)], ['hover', 'HOVER', (o) => b(o.hover)],
        ['hx', 'HX', (o) => o.hx], ['hz', 'HZ', (o) => o.hz], ['hAlt', 'H_ALT', (o) => o.hAlt], ['remaining', 'REMAINING', (o) => o.remaining],
        ['seq', 'SEQ', (o) => o.seq], ['finished', 'FINISHED', (o) => b(o.finished)], ['turnRadius', 'TURN_RADIUS', (o) => o.turnRadius],
        ['legSpeed', 'LEG_SPEED', (o) => o.legSpeed], ['spdMach', 'SPD_MACH', (o) => o.spdMach], ['spdAuto', 'SPD_AUTO', (o) => b(o.spdAuto)]]) {
        pairs.push([`nav.${f}`, nan(N(g)), s[N0 + NV[slot]]]);
      }
      pairs.push(['rt.present', 1, s[N0 + NV.RT]], ['rt.version', route.version, s[N0 + NV.RT + 1]], ['rt.seq', route.seq, s[N0 + NV.RT + 2]],
        ['rt.active', route.active, s[N0 + NV.RT + 3]], ['rt.finished', b(route.finished), s[N0 + NV.RT + 4]]);
      for (const [f, a, w] of pairs) if (!same(a, w)) note(`frame ${k} ${f}: js ${a} wasm ${w}`);
      const got = Array.from({ length: wa.eventCount }, (_, i) => EVENT_TYPES[wa.eventAt(i)[0]]).join(' ');
      if (!evDiff && got !== evJ.join(' ')) evDiff = `frame ${k}: js [${evJ.join(' ')}] wasm [${got}]`;
      const sv = route.seq * 1e6 + route.version;
      if (sv !== seen) { seen = sv; const m = mirrorDiff(route, wa.routeMirror(), ends); if (m) note(`frame ${k} mirror ${m}`); }
    }

    step(0);
    for (let k = 0; k < 30; k++) step(1 / 60);   // 0.5 s: the route has the present position / track
    const rJ = route.setApproach(rw, cat);
    const rW = wa.routeCall('setApproach', ends.indexOf(rw), cat);
    if (!same(rJ ? true : null, rW)) note(`setApproach: js ${rJ ? 'approach' : rJ} wasm ${rW}`);
    { const m = mirrorDiff(route, wa.routeMirror(), ends); if (m) note(`setApproach mirror ${m}`); seen = route.seq * 1e6 + route.version; }

    // branch evidence (JS only; buildApproach uses the module id counter, the WASM route keeps its own ids: a route edit
    // that creates points after this block would get different ids on the two sides)
    let ev = '', evBad = null;
    if (c.rejected) {
      if (rJ !== null) evBad = 'expected a rejected (departure-only) end';
    } else if (rJ) {
      const A = route.approach, Pp = APPROACH[cat], from = A.from;
      const pts = A.points, B = pts.find((p) => p.kind === 'base'), IF = pts.find((p) => p.kind === 'if'), H = pts.find((p) => p.kind === 'hov');
      const dIfOf = (ps) => { const q = ps.find((p) => p.kind === 'if'); return q ? Math.hypot(q.x - rw.x, q.z - rw.z) / NM : NaN; };
      const env = route.env;
      const flat = buildApproach(rw, cat, from, { groundAt: () => rw.elevation, obstacleAt: null, bounds });
      const noB = buildApproach(rw, cat, from, { ...env, bounds: null });
      const noO = buildApproach(rw, cat, from, { ...env, obstacleAt: null });
      const lQ = -(from.x - rw.x) * rw.dz + (from.z - rw.z) * rw.dx;
      const bLat = B ? -(B.x - rw.x) * rw.dz + (B.z - rw.z) * rw.dx : NaN;
      const inB = (p) => p.x > bounds.minX - 3000 && p.x < bounds.maxX + 3000 && p.z > bounds.minZ - 3000 && p.z < bounds.maxZ + 3000;   // route.js inBounds
      const got = {
        base: !!B, dIfNm: +dIfOf(pts).toFixed(3), dIfNoBoundsNm: +dIfOf(noB).toFixed(3), dIfNoObstNm: +dIfOf(noO).toFixed(3),
        altIfFt: IF ? Math.round(IF.alt / FT) : NaN, altIfFlatFt: Math.round((flat.find((p) => p.kind === 'if') || {}).alt / FT),
        altBFt: B ? Math.round(B.alt / FT) : NaN, altBFlatFt: Math.round((flat.find((p) => p.kind === 'base') || {}).alt / FT),
        baseK: B ? +(Math.abs(bLat) / Pp.base).toFixed(3) : NaN, b2: B ? Math.abs(lQ) > 400 && Math.sign(bLat) !== Math.sign(lQ) : false,
        bIn: B ? inB(B) : null,
        altIfRaised: IF && c.refEnv ? IF.alt > (buildApproach(rw, cat, from, c.refEnv).find((p) => p.kind === 'if') || {}).alt : false,   // vs the first tower only
        hoverOffGround: H ? !same(H.alt, rw.elevation + Pp.hoverAgl) : false,
      };
      ev = Object.entries(c.expect || {}).map(([k]) => `${k}=${got[k]}`).join(' ');
      for (const [k, v] of Object.entries(c.expect || {})) {
        const g = got[k];
        if (!(typeof v === 'number' ? Math.abs(g - v) < 1e-3 : g === v)) { evBad = `branch ${k}: expected ${v}, got ${g}`; break; }
      }
    } else evBad = 'setApproach rejected';

    // fly it: AP on (fixed wing: LNAV / NAV with the route attached; helicopter: AFCS + 'nav')
    // (one command at a time: the WASM side clears its events at the start of every call)
    const cmd = (a) => { evJ.length = 0; js.command(a); wa.command(a); compare(frames); sync(); };
    cmd('autopilot');
    if (c.heli) cmd('nav');
    let stop = null;
    // steeper glide path: the height over the threshold when passing 4 km out (300 m aim point: 4300 m along the path)
    let gsAt4 = null;
    const n = Math.round(c.secs * 60);
    for (let k = 0; k < n && !js.crashed; k++) {
      if (c.gs && gsAt4 == null && -((js.position.x - rw.x) * rw.dx + (js.position.z - rw.z) * rw.dz) < 4000) gsAt4 = js.position.y - rw.elevation;
      if (c.land && js.onGround) {
        if (c.brakeOnTouchdown || js.groundSpeed < 30) ij.brake = iw.brake = 0.6;
        if (js.groundSpeed < 1) { stop ??= k; if (k > stop + 120) break; }
      }
      if (c.hoverEnd && route.finished) { stop ??= k; if (k > stop + 600) break; }
      step(1 / 60);
    }
    const okFlight = !diff && !evDiff;
    const okEnd = c.rejected || js.crashed === false && (!c.land || (js.onGround && js.groundSpeed < 1)) && (!c.hoverEnd || route.finished);
    if (c.onPath && !evBad) {
      ev += ` start ${vs0.toFixed(4)}°`;
      // (setFlight: vs = -V tan(gs), the path angle asin(vs / V); 3.5°: 3.5065°, 3°: 3.0041°)
      const want0 = Math.asin(rw.gsTan) / RAD;
      if (!(Math.abs(vs0 - want0) < 1e-6)) evBad = `on-final start: descending at ${vs0}°, expected ${want0}°`;
    }
    // on the end's path, nearer to it than to the 3° one (at 4300 m: 3° 225 m, 3.2° 240 m, 3.5° 263 m)
    if (c.gs && !evBad) {
      const want = 4300 * Math.tan(c.gs * RAD), h3 = 4300 * Math.tan(3 * RAD);
      ev += ` h@4km=${gsAt4 == null ? '-' : gsAt4.toFixed(1)} (${c.gs}°: ${want.toFixed(1)}, 3°: ${h3.toFixed(1)})`;
      if (!(Math.abs(gsAt4 - want) < (want - h3) / 2)) evBad = `glide path: ${gsAt4} m at 4 km, expected ${want.toFixed(1)}`;
    }
    const ok = okFlight && !evBad && okEnd;
    const st = (js.crashed ? `crash "${js.crashReason}"` : c.land ? (js.onGround ? `on ground ${js.groundSpeed.toFixed(1)} m/s` : 'airborne') : c.heli ? (route.finished ? 'hover, route done' : `flying, wp ${route.active}/${route.waypoints.length} rem ${(route.remaining() / 1000).toFixed(1)} km`) : `flying, wp ${route.active}/${route.waypoints.length} ${js.autopilot.mode} rem ${(route.remaining() / 1000).toFixed(1)} km`);
    console.log(c.name.padEnd(20), String(frames).padStart(6), 'frames', okFlight ? 'bit-exact' : 'DIFF', `| ${st}${js.warnings && js.warnings.pullUp ? ', pullUp' : ''} | ${ev}`);
    if (diff) console.log('   ', diff);
    if (evDiff) console.log('    events', evDiff);
    if (evBad) console.log('    BRANCH', evBad);
    if (!okEnd) console.log('    END not reached (landing / hover / no crash)');
    wa.dispose();
    return ok;
  }
}

/** JS route vs the WASM route mirror (route.rs write_mirror); null when equal. */
function mirrorDiff(route, m, ends) {
  if (!m) return 'wasm: no route';
  const W = route.waypoints, A = route.approach;
  const hdr = [W.length, route.user.length, route.active, b(route.finished), route.version, route.seq, route.origin.x, route.origin.z,
    A ? ends.indexOf(A.rw) : -1, A ? NAV_CATEGORIES.indexOf(A.category) : -1, nan(route.defaultAlt), nan(route.defaultSpd), nan(route.defaultMach), route.remaining()];
  for (let i = 0; i < hdr.length; i++) if (!same(hdr[i], m.header[i])) return `header[${i}] js ${hdr[i]} wasm ${m.header[i]}`;
  const n = Math.min(W.length, ROUTE_MIRROR.CAP);
  for (let i = 0; i < n; i++) {
    const w = W[i], p = m.wp(i);
    const v = [w.id, w.x, w.z, nan(w.alt), nan(w.spd), nan(w.mach), WP_KINDS.indexOf(w.kind), b(w.fixedAlt), b(w.fixedSpd), b(w.hover)];
    for (let j = 0; j < v.length; j++) if (!same(v[j], p[j])) return `wp ${i} [${j}] js ${v[j]} wasm ${p[j]}`;
  }
  return null;
}

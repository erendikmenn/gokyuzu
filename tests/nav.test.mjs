// Navigation tests: route model, approach geometry, LNAV (fixed wing + helicopter), route approach → ILS of the
// selected runway → autoland. Run: node tests/nav.test.mjs
// No framework: scripted scenarios against fake worlds; prints a PASS/FAIL table, exits 1 on failure.
import { readFileSync } from 'node:fs';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { approachGeometry, findApproach, keepApproach, runwayEnds, glideslopeDots } from '../src/flight/fixedwing-autopilot.js';
import { navData, ilsFor } from '../src/avionics/nav.js';
import { createRoute, findRunwayEnd, buildApproach, courseTo, NM } from '../src/nav/route.js';
import { createLnav } from '../src/nav/lnav.js';
import { legSpeed, clampHeli, clampFixedWing } from '../src/nav/speed.js';

const KT = 0.514444, FT = 0.3048, DEG = 180 / Math.PI, RAD = Math.PI / 180;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));
const REGION = JSON.parse(readFileSync(new URL('../data/sf/region.json', import.meta.url), 'utf8'));
const SPECS = {};
for (const { id } of AIRCRAFT) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;

// ---- fake world: flat ground at 4 m, the real runway rectangles ---------------------------------------------------
const ELEV = 4;
const RECTS = [];
for (const apt of RUNWAYS.airports) for (const r of apt.runways) {
  const [a, b] = r.ends; const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  RECTS.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
}
const onRunway = (x, z) => RECTS.some((r) => { const px = x - r.ax, pz = z - r.az, al = px * r.ux + pz * r.uz; return al >= 0 && al <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half; });
const world = { runways: RUNWAYS, getGroundHeight: () => ELEV, isWater: () => false, isOnRunway: onRunway, getObstacleHeight: () => -Infinity, hitTest: () => null };
const ENV = { groundAt: () => ELEV, bounds: REGION.local };
const SPAWN = {
  CITY: { x: -1500, z: -14500, heading: 340 * RAD, altitude: 600 },
  GGB: { x: -14500, z: -23500, heading: 100 * RAD, altitude: 450 },
};

// ---- helpers --------------------------------------------------------------------------------------------------------
const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail }); }
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;
function fixedWing(id, spawn) {
  const f = createFixedWingModel(SPECS[id], {});
  f.reset({ ...spawn, speed: SPECS[id].spawnSpeed }, world);
  const route = createRoute();
  route.env = ENV;
  f.setRoute(route);
  return { f, route, inp: input({ throttle: f.throttle }) };
}
/** Step `secs` at 60 Hz; each(t) may return false to stop. */
function fly(f, inp, secs, each) {
  const dt = 1 / 60;
  f.step(0, inp, world);
  for (let t = 0; t < secs; t += dt) {
    f.step(dt, inp, world);
    if (f.crashed) break;
    if (each && each(t) === false) break;
  }
}

// ======================================================================================================================
// 1. route model
{
  const r = createRoute();
  r.setPosition(0, 0, 0);
  const a = r.add(1000, -5000), b = r.add(3000, -8000), c = r.add(2000, -3000, { index: 1 });
  const order = r.waypoints.map((w) => w.id).join(',') === [a.id, c.id, b.id].join(',');
  const names = r.waypoints.map((w) => w.name).join('');
  r.setDefaultAlt(1500);
  r.setAlt(b.id, 900);
  const alts = [r.altFor(r.waypoints[0]), r.altFor(r.waypoints[2])];
  const v0 = r.version;
  r.move(c.id, 2100, -3100);
  r.remove(a.id);
  const afterRemove = r.waypoints.length === 2 && r.waypoints[0].id === c.id && r.version > v0;
  r.setPosition(500, -500, 0);
  r.directTo(b.id);
  const direct = r.waypoints.length === 1 && r.active === 0 && r.origin.x === 500 && r.origin.z === -500;
  r.clear();
  check('Route: insert / order / numbering, default + own altitude, move, remove, direct-to, clear',
    order && names === '123' && alts[0] === 1500 && alts[1] === 900 && afterRemove && direct && r.empty && !r.hasActive,
    `names ${names}, alts ${alts.join('/')}, direct ${direct}`);
}

// 2. approach geometry (KSFO 28R from Golden Gate: base turn; from the south-east: straight in; established on final)
{
  const rw = findRunwayEnd(RUNWAYS, 'KSFO 28R');
  const pts = buildApproach(rw, 'airliner', { x: SPAWN.GGB.x, z: SPAWN.GGB.z, track: SPAWN.GGB.heading }, ENV);
  const kinds = pts.map((p) => p.kind).join(' ');
  const IF = pts.find((p) => p.kind === 'if'), FAF = pts.find((p) => p.kind === 'faf'), base = pts.find((p) => p.kind === 'base');
  const gIf = approachGeometry(rw, IF.x, IF.z), gF = approachGeometry(rw, FAF.x, FAF.z), gB = approachGeometry(rw, base.x, base.z);
  const ifNm = gIf.distThreshold / NM;
  // procedure points stay within 3 km of the map area (the 3D world continues beyond it)
  const inMap = pts.every((p) => p.x > REGION.local.minX - 3000 && p.x < REGION.local.maxX + 3000 && p.z > REGION.local.minZ - 3000 && p.z < REGION.local.maxZ + 3000);
  // the IF sits below the glide slope so the G/S is intercepted from below after a level segment, at the FAF
  const belowGs = IF.alt < gIf.gsAlt - 20 && Math.abs(FAF.alt - gF.gsAlt) < 15;
  // 45° intercept from the base point
  const baseAngle = Math.atan2(Math.abs(gB.lateral), gB.along - gIf.along) * DEG;
  check('Approach KSFO 28R from Golden Gate: base → IF (7–8 NM, on the centreline) → FAF (G/S intercept) → threshold',
    kinds === 'base if faf thr' && Math.abs(gIf.lateral) < 1 && ifNm > 6.9 && ifNm < 8.01 && belowGs && inMap && Math.abs(baseAngle - 45) < 1,
    `${kinds}; IF ${ifNm.toFixed(2)} NM @ ${(IF.alt / FT).toFixed(0)} ft, FAF ${(gF.distThreshold / NM).toFixed(2)} NM, base ${(base.alt / FT).toFixed(0)} ft at ${baseAngle.toFixed(0)}°`);
  const straight = buildApproach(rw, 'airliner', { x: rw.x - rw.dx * 30000, z: rw.z - rw.dz * 30000 + 1500, track: rw.course }, { groundAt: () => ELEV });
  const est = buildApproach(rw, 'airliner', { x: rw.x - rw.dx * 9000, z: rw.z - rw.dz * 9000, track: rw.course }, ENV);
  check('Approach: straight in from behind the final (no base), established on final → join ahead only',
    straight.map((p) => p.kind).join(' ') === 'if faf thr' && est.map((p) => p.kind).join(' ') === 'faf thr',
    `${straight.map((p) => p.kind).join(' ')} / ${est.map((p) => p.kind).join(' ')}`);
  // terrain: a ridge under the far final shortens the IF; helicopters end in a hover just past the threshold
  const ridge = { groundAt: (x, z) => (approachGeometry(rw, x, z).distThreshold > 6.2 * NM ? 700 : ELEV), bounds: REGION.local };
  const short = buildApproach(rw, 'airliner', { x: SPAWN.GGB.x, z: SPAWN.GGB.z, track: 0 }, ridge).find((p) => p.kind === 'if');
  const heli = buildApproach(rw, 'helicopter', { x: SPAWN.GGB.x, z: SPAWN.GGB.z, track: 0 }, ENV);
  const hov = heli[heli.length - 1];
  check('Approach: IF moved in front of a ridge; helicopter: IF 1.5 NM / 500 ft → hover point over the runway',
    approachGeometry(rw, short.x, short.z).distThreshold < 6.2 * NM && hov.kind === 'hov' && onRunway(hov.x, hov.z) && heli.some((p) => p.kind === 'if' && Math.abs(p.alt - ELEV - 500 * FT) < 31),
    `IF ${(approachGeometry(rw, short.x, short.z).distThreshold / NM).toFixed(1)} NM; heli ${heli.map((p) => p.kind).join(' ')}`);
}

// 3. LNAV: A320 from AIR-CITY flies a 3-waypoint route (turns onto the legs, sequencing, altitudes, end → HDG)
for (const id of ['a320neo', 'f16']) {
  const { f, route, inp } = fixedWing(id, SPAWN.CITY);
  route.add(-4000, -21000, { alt: 900 });
  route.add(3000, -25000, { alt: 1200 });
  route.add(9000, -17000, { alt: 1000 });
  const legs = route.waypoints.map((w, i) => ({ a: i ? route.waypoints[i - 1] : { x: SPAWN.CITY.x, z: SPAWN.CITY.z }, b: w }));
  f.step(0, inp, world);
  f.command('autopilot');
  const nav0 = f.autopilot.lnav && /^NAV/.test(f.autopilot.mode);
  const seqAt = [], altAt = [];
  let maxBank = 0, lastIdx = 0, maxSettledXtk = 0, settled = false, end = null;
  fly(f, inp, 420, (t) => {
    maxBank = Math.max(maxBank, Math.abs(f.roll));
    const n = f.nav;
    if (n.valid) {
      if (n.index !== lastIdx) { seqAt.push(t); altAt.push(f.altitude); lastIdx = n.index; settled = false; }
      // once the turn onto a leg is done (track within 3° of the leg) the aircraft stays on it
      const trk = Math.atan2(f.velocity.x, -f.velocity.z) * DEG;
      if (!settled && Math.abs(wrap180(trk - n.course * DEG)) < 3) settled = true;
      if (settled) maxSettledXtk = Math.max(maxSettledXtk, Math.abs(n.xtk));
    } else if (!end) end = { t, mode: f.autopilot.mode, lnav: f.autopilot.lnav, alt: f.altitude };
    if (end && t > end.t + 5) return false;
  });
  const bankLim = id === 'f16' ? 47 : 27;   // bank limit + the roll loop's overshoot
  const legOk = seqAt.length === 2 && Math.abs(altAt[1] - 1200) < 25;
  check(`${SPECS[id].name}: AP engages in NAV, sequences 3 waypoints in order, holds the waypoint altitudes`,
    nav0 && legOk && end && Math.abs(end.alt - 1000) < 25 && !f.crashed,
    `modes NAV=${nav0}, sequenced at ${seqAt.map((t) => t.toFixed(0)).join('/')} s, alts ${altAt.map((a) => a.toFixed(0)).join('/')} m, end ${end && end.alt.toFixed(0)} m`);
  check(`${SPECS[id].name}: bank-limited turns (≤ ${bankLim - 2}°), rolls out on each leg (xtk < ${id === 'f16' ? 300 : 150} m), route end → HDG`,
    maxBank < bankLim && maxSettledXtk < (id === 'f16' ? 300 : 150) && end && end.mode.startsWith('HDG') && !end.lnav,
    `max bank ${maxBank.toFixed(1)}°, settled xtk ${maxSettledXtk.toFixed(0)} m, end mode ${end && end.mode}`);
}

// 4. override: a roll input in NAV selects HDG (route kept); O again → NAV; pitch input moves the altitude target
{
  const { f, route, inp } = fixedWing('b737', SPAWN.CITY);
  route.add(-4000, -24000, { alt: 700 });
  f.step(0, inp, world);
  f.command('autopilot');
  const events = [];
  f.on('nav', (e) => events.push(e.type));
  fly(f, inp, 8, (t) => { inp.roll = t > 3 && t < 4 ? 0.6 : 0; });
  const hdg = !f.autopilot.lnav && f.autopilot.mode.startsWith('HDG') && route.hasActive && events.includes('hdg');
  const re = f.engageNav();
  const a0 = f.autopilot.altitude;
  fly(f, inp, 3, (t) => { inp.pitch = t < 2 ? 0.8 : 0; });
  check('Override: roll input in NAV → HDG (route kept); "Rotayı uç" → NAV again; W/S move the altitude target',
    hdg && re && f.autopilot.lnav && f.autopilot.altitude > a0 + 10, `after roll ${hdg}, re-engage ${re}, alt target ${a0.toFixed(0)} → ${f.autopilot.altitude.toFixed(0)} m`);
}

// 5. fighter direct-to a point behind (180° turn at 45° bank)
{
  const { f, route, inp } = fixedWing('f22', SPAWN.CITY);
  f.step(0, inp, world);
  route.setPosition(f.position.x, f.position.z, SPAWN.CITY.heading);
  const back = { x: f.position.x + Math.sin(SPAWN.CITY.heading + Math.PI) * 12000, z: f.position.z - Math.cos(SPAWN.CITY.heading + Math.PI) * 12000 };
  route.directToPoint(back.x, back.z, 1500);
  f.command('autopilot');
  let maxBank = 0, closest = Infinity, done = null;
  fly(f, inp, 200, (t) => {
    maxBank = Math.max(maxBank, Math.abs(f.roll));
    closest = Math.min(closest, Math.hypot(f.position.x - back.x, f.position.z - back.z));
    if (!done && route.finished) done = t;
    if (done && t > done + 3) return false;
  });
  check('F-22 direct-to a point 12 km behind: 180° turn at ≤ 45° bank, passes the point, 1,500 m reached',
    done && maxBank < 47 && closest < 300 && Math.abs(f.altitude - 1500) < 40, `max bank ${maxBank.toFixed(1)}°, closest ${closest.toFixed(0)} m, done at ${done && done.toFixed(0)} s, alt ${f.altitude.toFixed(0)} m`);
}

// 6. route approach → IF aligned with the runway → ILS of the SELECTED runway (28R, not the parallel 28L) → autoland
for (const [id, rwName, spawn] of [['a320neo', 'KSFO 28R', 'GGB'], ['b737', 'KSFO 28L', 'CITY'], ['f16', 'KSFO 28R', 'GGB'], ['f22', 'KNGZ 24', 'CITY']]) {
  const isF = SPECS[id].category === 'fighter';
  const { f, route, inp } = fixedWing(id, SPAWN[spawn]);
  const rw = findRunwayEnd(RUNWAYS, rwName);
  f.step(0, inp, world);
  route.setApproach(rw, SPECS[id].category);
  f.command('autopilot');
  const ifPt = route.waypoints.find((p) => p.kind === 'if' || p.kind === 'faf');
  const ifDist = approachGeometry(rw, ifPt.x, ifPt.z).distThreshold;
  let atIf = null, gsCap = null, td = null, warn = [];
  const modes = new Set();
  f.on('touchdown', (e) => { if (!td) td = { ...e, lat: approachGeometry(rw, f.position.x, f.position.z).lateral }; });
  f.on('warning', (e) => { if (e.on && !td && ['pullUp', 'sinkRate', 'gear', 'stall', 'overspeed', 'bank'].includes(e.type)) warn.push(e.type); });
  fly(f, inp, 900, (t) => {
    modes.add(f.autopilot.mode.split(' ')[0]);
    const n = f.nav;
    // 0.5 NM past the IF (a fly-by waypoint: the turn is centred on it): on the final, the ILS of the runway armed
    const g = approachGeometry(rw, f.position.x, f.position.z);
    if (!atIf && route.active > route.indexOf(ifPt.id) && g.distThreshold <= ifDist - 0.5 * NM) {
      atIf = { lat: g.lateral, hdgErr: wrap180(f.heading - rw.course * DEG), alt: f.altitude, app: f.ap.st.app && f.ap.st.app.name };
    }
    if (!gsCap && f.ap.st.phase === 'GS') {
      const g = approachGeometry(rw, f.position.x, f.position.z);
      gsCap = { lat: g.lateral, hdgErr: wrap180(f.heading - rw.course * DEG), app: f.ap.st.app.name, gear: f.gearHandleDown, dist: g.distThreshold / NM,
        locDeg: Math.atan2(Math.abs(g.lateral), g.distThreshold + rw.length + 300) * DEG };
    }
    if (td && !f.autopilot.on) { inp.throttle = 0; if (isF) inp.brake = 1; }
    if (td && f.groundSpeed < 1) return false;
  });
  check(`${SPECS[id].name} → ${rwName} (from ${spawn}): 0.5 NM past the IF aligned with the final (|lat| < 250 m, |Δhdg| < 10°), ILS ${rwName} armed`,
    atIf && Math.abs(atIf.lat) < 250 && Math.abs(atIf.hdgErr) < 10 && atIf.app === rwName,
    atIf ? `lateral ${atIf.lat.toFixed(0)} m, Δhdg ${atIf.hdgErr.toFixed(0)}°, alt ${(atIf.alt / FT).toFixed(0)} ft, ILS ${atIf.app}` : 'IF not reached');
  check(`${SPECS[id].name} → ${rwName}: G/S captured on the selected runway, established (LOC < 0.5°, |Δhdg| < 6°), gear down`,
    gsCap && gsCap.app === rwName && gsCap.locDeg < 0.5 && Math.abs(gsCap.hdgErr) < 6 && gsCap.gear && modes.has('LOC'),
    gsCap ? `ILS ${gsCap.app} at ${gsCap.dist.toFixed(1)} NM, lateral ${gsCap.lat.toFixed(0)} m (${gsCap.locDeg.toFixed(2)}°), Δhdg ${gsCap.hdgErr.toFixed(1)}°, gear ${gsCap.gear}` : 'no G/S capture');
  check(`${SPECS[id].name} → ${rwName}: ${isF ? 'touchdown on the runway, hand-over' : 'autoland: touchdown on the centreline, rollout to a stop'}, no GPWS warnings`,
    td && td.onRunway && Math.abs(td.lat) < 12 && Math.abs(td.verticalSpeed) < 2.5 && !f.crashed && f.groundSpeed < 1 && f.flapsIndex >= (isF ? 1 : SPECS[id].landingFlapIndex) && warn.length === 0,
    td ? `V/S ${td.verticalSpeed.toFixed(2)} m/s, ${td.lat.toFixed(1)} m off CL, flaps ${f.flapsLabel}, warnings ${warn.join(',') || 'none'}` : f.crashReason || 'no touchdown');
}

// 7. the selected runway also restricts the plain (gear-down) approach arming; findApproach(only)
{
  const a = findApproach(RUNWAYS, 1464 + Math.sin(117.4 * RAD) * 9000, 796 - Math.cos(117.4 * RAD) * 9000, 297.4 * RAD, 35000, null);
  const b = findApproach(RUNWAYS, 1464 + Math.sin(117.4 * RAD) * 9000, 796 - Math.cos(117.4 * RAD) * 9000, 297.4 * RAD, 35000, 'KSFO 28R');
  // the AIR-SFO-FINAL spawn (28L final, gear down) with 28R selected and no route
  const { f, inp } = fixedWing('a320neo', { x: 1464 + Math.sin(117.4 * RAD) * 9000, z: 796 - Math.cos(117.4 * RAD) * 9000, heading: 297.4 * RAD, altitude: 480 });
  f.setRoute(null);
  f.autopilot.approachRunway = 'KSFO 28R';
  f.step(0, inp, world);
  f.command('autopilot');
  fly(f, inp, 6);
  check('Selected runway: gear-down APP arming uses it (28R from the 28L final), findApproach(only)',
    a && a.name === 'KSFO 28L' && b && b.name === 'KSFO 28R' && f.ap.st.app && f.ap.st.app.name === 'KSFO 28R', `default ${a && a.name}, only → ${b && b.name}, armed ${f.ap.st.app && f.ap.st.app.name}`);
}

// 8. helicopter: route with turns ending in a hover; runway approach ending in a hover over the runway
{
  const run = (setup, secs = 700) => {
    const f = createHelicopterModel(SPECS.uh60, {});
    f.reset({ x: -1500, z: -14500, heading: 340 * RAD, altitude: 300, speed: SPECS.uh60.spawnSpeed }, world);
    const route = createRoute();
    route.env = ENV;
    f.setRoute(route);
    setup(route);
    const inp = input({ throttle: f.collective });
    f.step(1 / 60, inp, world);
    f.command('autopilot');
    const mode0 = f.autopilot.mode;
    let maxBank = 0, maxAltErr = 0, doneAt = null, lastIdx = 0, seqs = 0, since = 0;
    fly(f, inp, secs, (t) => {
      maxBank = Math.max(maxBank, Math.abs(f.roll));
      const n = f.nav;
      if (n && n.valid && n.index !== lastIdx) { seqs++; lastIdx = n.index; since = t; }
      // altitude held once the new waypoint altitude has been reached (≤ 6 m/s climb / descent)
      if (n && n.valid && !n.hover && Number.isFinite(n.alt) && t - since > 35 && route.waypoints[n.index].kind === 'wpt') maxAltErr = Math.max(maxAltErr, Math.abs(f.altitude - n.alt));
      if (!doneAt && route.finished) doneAt = t;
      if (doneAt && t > doneAt + 15) return false;
    });
    const last = route.waypoints[route.waypoints.length - 1];
    return { f, route, mode0, maxBank, maxAltErr, doneAt, seqs, dLast: Math.hypot(f.position.x - last.x, f.position.z - last.z), last };
  };
  const r1 = run((route) => { route.add(-3000, -18000, { alt: 300 }); route.add(0, -20000, { alt: 250 }); route.add(2500, -17000, { alt: 120 }); });
  check('UH-60: AFCS in nav, flies the legs (bank ≤ 23°, altitude ± 15 m), hovers at the last point (< 3 m, 120 m)',
    r1.mode0 === 'nav' && r1.seqs === 2 && r1.maxBank < 23 && r1.maxAltErr < 15 && r1.doneAt && r1.dLast < 3 && Math.abs(r1.f.altitude - 120) < 3 && r1.f.autopilot.mode === 'hover' && Math.hypot(r1.f.velocity.x, r1.f.velocity.z) < 0.5,
    `mode ${r1.mode0}, max bank ${r1.maxBank.toFixed(1)}°, alt err ${r1.maxAltErr.toFixed(1)} m, hover ${r1.dLast.toFixed(2)} m from the point at ${r1.f.altitude.toFixed(1)} m after ${r1.doneAt && r1.doneAt.toFixed(0)} s`);
  const r2 = run((route) => route.setApproach(findRunwayEnd(RUNWAYS, 'KSFO 28R'), 'helicopter'));
  check('UH-60 "Bu piste yaklaş" KSFO 28R: approach legs → hover over the runway, 4–8 m wheel height',
    r2.doneAt && r2.dLast < 3 && onRunway(r2.f.position.x, r2.f.position.z) && r2.f.agl > 4 && r2.f.agl < 8 && !r2.f.crashed,
    `hover ${r2.dLast.toFixed(2)} m from the point, agl ${r2.f.agl.toFixed(1)} m, on runway ${onRunway(r2.f.position.x, r2.f.position.z)}, ${r2.doneAt && r2.doneAt.toFixed(0)} s`);
}

// 8b. helicopter: a route engaged from the hover (waypoint behind): accelerates, turns, climbs, hovers at the end
{
  const f = createHelicopterModel(SPECS.uh60, {});
  f.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + 30, speed: 0 }, world);
  const route = createRoute();
  f.setRoute(route);
  route.add(0, 3000, { alt: 200 });
  route.add(2500, 4000, { alt: 150 });
  const inp = input({ throttle: f.collective });
  fly(f, inp, 1);
  f.command('autopilot');
  const mode0 = f.autopilot.mode;
  let done = null;
  fly(f, inp, 400, (t) => { if (!done && route.finished) done = t; if (done && t > done + 15) return false; });
  const d = Math.hypot(f.position.x - 2500, f.position.z - 4000);
  check('UH-60: route engaged in a 30 m hover (first point behind): accelerates, turns, climbs, hovers at the end',
    mode0 === 'nav' && done && d < 3 && Math.abs(f.altitude - 150) < 3 && !f.crashed, `mode ${mode0}, done ${done && done.toFixed(0)} s, ${d.toFixed(2)} m from the point at ${f.altitude.toFixed(1)} m`);
}

// 8d. helicopter guided hover (the route's last point, AFCS hover + navHover) and the route edited meanwhile: a moved
// point is flown to (its altitude too), a point added beyond it is flown again, a cleared / detached route or the
// point removed leaves a plain hover hold where the aircraft is. After the hover is done edits do not reach the AFCS.
{
  const P0 = { x: 0, z: -250 };
  const hov = (edit, secs, each, alt = ELEV + 30) => {
    const f = createHelicopterModel(SPECS.uh60, {});
    f.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + 30, speed: 0 }, world);
    const route = createRoute();
    f.setRoute(route);
    const w = route.add(P0.x, P0.z, { alt });
    const inp = input({ throttle: f.collective });
    fly(f, inp, 1);
    f.command('autopilot');
    const nh0 = f.afcs.navHover && f.autopilot.mode === 'hover';
    const ctx = edit(route, w, f, inp);
    let done = null;
    fly(f, inp, secs, (t) => { if (!done && route.finished) done = t; if (each) return each(t, f, route); });
    return { f, route, nh0, done, ctx, d: (p) => Math.hypot(f.position.x - p.x, f.position.z - p.z) };
  };
  const gsOf = (f) => Math.hypot(f.velocity.x, f.velocity.z);
  const off = (f) => !f.afcs.navHover && !f.autopilot.lnav;
  // A: moved 150 m sideways / its altitude raised 30 m, 5 s into the guided hover
  const a1 = hov((route, w, f, inp) => { fly(f, inp, 5); route.move(w.id, 150, -250); }, 150);
  check('UH-60 guided hover, last point moved 150 m: flies to the new point, route done there (< 3 m), NAV off',
    a1.nh0 && a1.done && a1.d({ x: 150, z: -250 }) < 3 && off(a1.f) && a1.f.autopilot.mode === 'hover',
    `done ${a1.done && a1.done.toFixed(0)} s, ${a1.d({ x: 150, z: -250 }).toFixed(1)} m from the new point (${a1.d(P0).toFixed(0)} m from the old), navHover ${a1.f.afcs.navHover}, lnav ${a1.f.autopilot.lnav}`);
  const a2 = hov((route, w, f, inp) => { fly(f, inp, 5); route.setAlt(w.id, ELEV + 60); }, 150);
  check('UH-60 guided hover, hover altitude raised 30 m: hovers at the new altitude (± 3 m), route done',
    a2.nh0 && a2.done && Math.abs(a2.f.altitude - (ELEV + 60)) < 3 && a2.d(P0) < 3, `${a2.f.altitude.toFixed(1)} m (want ${ELEV + 60}), ${a2.d(P0).toFixed(1)} m from the point`);
  // the point moved next to the aircraft while it is still slow: the route must not complete on the old reference
  let a3p = null;
  const a3 = hov((route, w, f, inp) => { fly(f, inp, 0.3); a3p = { x: f.position.x, z: f.position.z }; route.move(w.id, a3p.x, a3p.z); }, 30);
  check('UH-60 guided hover, point moved onto the slow aircraft: holds the new point (< 3 m after 30 s), not the old one',
    a3.nh0 && a3.d(a3p) < 3 && a3.done, `${a3.d(a3p).toFixed(1)} m from the new point, ${a3.d(P0).toFixed(0)} m from the old, done ${a3.done && a3.done.toFixed(1)} s`);
  // B: a point added 3 km beyond / the last point moved 1500 m away: route following again, done at the new end
  const P1 = { x: 0, z: -3250 };
  let b1Nav = null, b1Gs = 0;
  const b1 = hov((route, w, f, inp) => { fly(f, inp, 5); route.add(P1.x, P1.z, { alt: ELEV + 60 }); }, 400, (t, f, route) => {
    if (b1Nav == null && f.autopilot.mode === 'nav') b1Nav = t;
    b1Gs = Math.max(b1Gs, gsOf(f));
    if (route.finished && t > 30) return false;
  });
  check('UH-60 guided hover, point added 3 km beyond: NAV again within 5 s, flies on (> 20 m/s), hovers at the new end',
    b1.nh0 && b1Nav != null && b1Nav < 5 && b1Gs > 20 && b1.done && b1.d(P1) < 3,
    `nav after ${b1Nav && b1Nav.toFixed(1)} s, max gs ${b1Gs.toFixed(1)} m/s, done ${b1.done && b1.done.toFixed(0)} s, ${b1.d(P1).toFixed(1)} m from it`);
  const P2 = { x: 0, z: -1750 };
  const b2 = hov((route, w, f, inp) => { fly(f, inp, 5); route.move(w.id, P2.x, P2.z); }, 300, (t, f, route) => { if (route.finished && t > 30) return false; });
  check('UH-60 guided hover, last point moved 1500 m away: flies there and hovers (< 3 m), route done',
    b2.nh0 && b2.done && b2.d(P2) < 3, `done ${b2.done && b2.done.toFixed(0)} s, ${b2.d(P2).toFixed(1)} m from the new point`);
  // C: cleared / detached / the point removed, 5 s in (the point still ~200 m ahead): plain hover here, NAV off
  for (const [what, edit] of [['clear()', (route) => route.clear()], ['setRoute(null)', (route, w, f) => f.setRoute(null)], ['remove(last)', (route, w) => route.remove(w.id)]]) {
    let alt0 = null, pAt = null, drift = 0;
    const c = hov((route, w, f, inp) => { fly(f, inp, 5); alt0 = f.autopilot.altitude; edit(route, w, f); }, 25, (t, f) => {
      if (t >= 15 && !pAt) pAt = { x: f.position.x, z: f.position.z };
      if (pAt) drift = Math.max(drift, Math.hypot(f.position.x - pAt.x, f.position.z - pAt.z));
    });
    check(`UH-60 guided hover, route ${what}: plain hover hold where it is (gs < 0.5, drift < 2 m), NAV off, altitude reference kept`,
      c.nh0 && off(c.f) && c.f.autopilot.mode === 'hover' && gsOf(c.f) < 0.5 && drift < 2 && c.d(P0) > 100 && c.f.autopilot.altitude === alt0,
      `gs ${gsOf(c.f).toFixed(2)} m/s, drift ${drift.toFixed(2)} m, ${c.d(P0).toFixed(0)} m from the old point, navHover ${c.f.afcs.navHover}, lnav ${c.f.autopilot.lnav}, alt ref ${c.f.autopilot.altitude} / ${alt0}`);
  }
  // kept: no edit → the height reference is not re-taken every step (hAlt NaN: the present altitude at engagement)
  let k1Same = true, k1Ref = null;
  const k1 = hov(() => null, 60, (t, f) => {
    if (!f.afcs.navHover) return;
    if (k1Ref == null) k1Ref = f.autopilot.altitude; else if (f.autopilot.altitude !== k1Ref) k1Same = false;
  }, null);
  check('UH-60 guided hover without an edit (hover altitude none): the height reference stays as engaged',
    k1.nh0 && k1Same && k1.done, `ref ${k1Ref}, constant ${k1Same}, done ${k1.done && k1.done.toFixed(0)} s`);
  // kept: after the guided hover is done, a point added does not move the hold (fly it again: "Rotayı uç")
  let k2p = null;
  const k2 = hov((route, w, f, inp) => {
    fly(f, inp, 150, () => !route.finished ? undefined : false);
    k2p = { x: f.position.x, z: f.position.z };
    route.add(0, -1500, { alt: ELEV + 30 });
  }, 20);
  check('UH-60 hover done, then a point added: the hover hold stays (< 3 m), NAV off until "Rotayı uç"',
    k2.nh0 && k2p && k2.d(k2p) < 3 && k2.f.autopilot.mode === 'hover' && !k2.f.autopilot.lnav, `${k2.d(k2p).toFixed(2)} m, mode ${k2.f.autopilot.mode}, lnav ${k2.f.autopilot.lnav}`);
}

// 8c. route edits while a leg is flown (FMS-like): a point inserted before a passed one keeps the TO waypoint; a point
//     inserted on the active leg becomes the TO waypoint; deleting the TO waypoint flies on to the next one
{
  const { f, route, inp } = fixedWing('a320neo', SPAWN.CITY);
  const a = route.add(-3000, -19000), b = route.add(-1000, -24000), c = route.add(4000, -24000);
  f.step(0, inp, world);
  f.command('autopilot');
  fly(f, inp, 200, () => (route.active >= 1 ? false : undefined));
  route.add(-2000, -16000, { index: 0 });                 // before the passed point a
  const keep = route.waypoints[route.active].id === b.id && route.active === 2;
  const m = route.add(-2400, -21500, { index: 2 });       // on the active leg a → b
  const becomesTo = route.waypoints[route.active].id === m.id;
  route.remove(m.id); route.remove(b.id);                 // delete the TO waypoints
  const next = route.waypoints[route.active].id === c.id && f.autopilot.lnav;
  let reached = false;
  fly(f, inp, 200, () => { if (route.finished) { reached = true; return false; } });
  check('Route edits in flight: insert before a passed point keeps the TO point, on the active leg → new TO, delete TO → next',
    keep && becomesTo && next && reached && !f.crashed, `keep ${keep}, new TO ${becomesTo}, next ${next}, reached ${reached}`);
}

// 10. route speeds: automatic defaults, legs flown at their speeds, limits, fighter A/THR override, helicopter speed
{
  const r = createRoute();
  const w = r.add(0, -5000);
  const k = (v) => Math.round(v / KT);
  const a1 = legSpeed(r, w, 'airliner', 5000 * FT).ias, a2 = legSpeed(r, w, 'airliner', 15000 * FT).ias;
  const a3 = legSpeed(r, w, 'airliner', 33000 * FT).mach, f1 = legSpeed(r, w, 'fighter', 30000 * FT).mach, h1 = legSpeed(r, w, 'helicopter', 300).ias;
  r.setDefaultSpeed({ ias: 230 * KT });
  const d1 = legSpeed(r, w, 'airliner', 5000 * FT);
  r.setSpeed(w.id, { mach: 0.8 });
  const o1 = legSpeed(r, w, 'airliner', 5000 * FT);
  const rw = findRunwayEnd(RUNWAYS, 'KSFO 28R');
  const pts = buildApproach(rw, 'airliner', { x: SPAWN.GGB.x, z: SPAWN.GGB.z, track: 0 }, ENV);
  const app = pts.map((p) => (p.kind === 'thr' ? '' : k(legSpeed(r, p, 'airliner', p.alt).ias))).join('/');
  check('Speeds: automatic 250 kt below / 290 kt above 10,000 ft, M0.78 high, fighters M0.85, heli 110 kt, route default, own Mach, approach 210/180',
    k(a1) === 250 && k(a2) === 290 && a3 === 0.78 && f1 === 0.85 && k(h1) === 110 && k(d1.ias) === 230 && d1.src === 'default' && o1.mach === 0.8 && o1.src === 'wpt' && app === '210/210/180/',
    `${k(a1)}/${k(a2)} kt, M${a3}, fighter M${f1}, heli ${k(h1)} kt, default ${k(d1.ias)} kt, own M${o1.mach}, approach ${app}`);
}
{
  // A320 from AIR-CITY: leg 1 at 220 kt, leg 2 at 280 kt, leg 3 automatic (250 kt)
  const { f, route, inp } = fixedWing('a320neo', SPAWN.CITY);
  const w1 = route.add(-4000, -21000, { alt: 900 }), w2 = route.add(6000, -27000, { alt: 1200 }), w3 = route.add(12000, -17000, { alt: 1000 });
  route.setSpeed(w1.id, { ias: 220 * KT }); route.setSpeed(w2.id, { ias: 280 * KT });
  f.step(0, inp, world);
  f.command('autopilot');
  const at = {};
  fly(f, inp, 400, () => {
    const n = f.nav;
    if (!n.valid) return false;
    at[n.index] = f.ias / KT;                                 // the IAS when the leg ends (sequencing)
  });
  const ok = [220, 280, 250].every((v, i) => Math.abs((at[i] ?? 0) - v) < 8);
  check('A320 route speeds: legs at 220 / 280 / automatic 250 kt held by the autothrottle (± 8 kt)', ok && !f.crashed,
    [0, 1, 2].map((i) => `${(at[i] ?? NaN).toFixed(0)} kt`).join(' / '));
}
{
  // limits: a 330 kt leg with CONF 2 (VFE 200 kt) and a 160 kt leg clean (below VLS) stay inside the envelope
  const f = createFixedWingModel(SPECS.a320neo, {});
  f.reset({ ...SPAWN.CITY, speed: 180 * KT }, world, { flapIndex: 3, gearDown: false });
  const route = createRoute(); route.env = ENV; f.setRoute(route);
  const inp = input({ throttle: f.throttle });
  const w1 = route.add(-7000, -40000);                     // long level leg: the clamp alone, no level-off transient
  route.setSpeed(w1.id, { ias: 330 * KT });
  f.step(0, inp, world);
  f.command('autopilot');
  let maxIas = 0;
  fly(f, inp, 60, (t) => { maxIas = Math.max(maxIas, f.ias); });
  const vfe = f.vSpeeds.vfe;
  const hiOk = f.autopilot.speed <= vfe - 9.9 * KT && maxIas < vfe && !f.warnings.overspeed;
  const flapLabel = f.flapsLabel;
  f.command('flapsUp'); f.command('flapsUp'); f.command('flapsUp');
  route.setSpeed(w1.id, { ias: 160 * KT });
  let minIas = 1e9, tgt = 0;
  fly(f, inp, 90, (t) => { if (t > 60) { minIas = Math.min(minIas, f.ias); tgt = clampFixedWing(f, f.autopilot.speed); } });
  const loOk = minIas > f.vSpeeds.vls && Math.abs(tgt - (f.vSpeeds.vls + 5 * KT)) < 0.1 && !f.stalled;
  check('Limits: 330 kt asked with CONF 2 → held below VFE (target VFE − 10 kt); 160 kt asked clean → target VLS + 5 kt',
    hiOk && loOk && flapLabel === '2', `CONF ${flapLabel}: max ${(maxIas / KT).toFixed(0)} kt < VFE ${(vfe / KT).toFixed(0)}; clean: target VLS + 5 = ${(tgt / KT).toFixed(0)}, min ${(minIas / KT).toFixed(0)} kt > VLS ${(f.vSpeeds.vls / KT).toFixed(0)}`);
}
{
  // F-16: A/THR holds a 400 kt leg; a throttle movement takes it back (AP stays in NAV); "Rotayı uç" re-arms it
  const { f, route, inp } = fixedWing('f16', SPAWN.GGB);
  const w1 = route.add(8000, -26000, { alt: 1500 });
  route.setSpeed(w1.id, { ias: 400 * KT });
  f.step(0, inp, world);
  f.command('autopilot');
  const events = [];
  f.on('nav', (e) => events.push(e.type));
  fly(f, inp, 45);
  const held = Math.abs(f.ias / KT - 400) < 10 && f.autopilot.athr;
  inp.throttle = Math.max(0, inp.throttle - 0.25);            // the pilot pulls the throttle
  fly(f, inp, 2);
  const off = f.autopilot.on && f.autopilot.lnav && f.autopilot.athr === false && events.includes('athr');
  inp.throttle = 0.02;                                        // idle
  fly(f, inp, 12);
  const manual = f.ias / KT < 385 && f.autopilot.lnav;       // slows with the lever, the AP keeps the route
  const re = f.engageNav() && f.autopilot.athr;
  fly(f, inp, 35);
  check('F-16 route A/THR: 400 kt held (± 10), throttle input → MAN THR (AP stays in NAV), re-armed from the map',
    held && off && manual && re && Math.abs(f.ias / KT - 400) < 12, `held ${held}, off ${off}, manual ${manual} (${(f.ias / KT).toFixed(0)} kt after re-arm), re-arm ${re}`);
}
{
  // UH-60: a route at 60 kt instead of the default 110 kt; 200 kt / 20 kt requests are clamped (40…150 kt)
  const f = createHelicopterModel(SPECS.uh60, {});
  f.reset({ x: -1500, z: -14500, heading: 340 * RAD, altitude: 300, speed: SPECS.uh60.spawnSpeed }, world);
  const route = createRoute();
  f.setRoute(route);
  const w1 = route.add(-3000, -19500, { alt: 300 }), w2 = route.add(0, -22000, { alt: 250 });
  route.setDefaultSpeed({ ias: 60 * KT });
  const inp = input({ throttle: f.collective });
  f.step(1 / 60, inp, world);
  f.command('autopilot');
  let sum = 0, nS = 0, done = null;
  fly(f, inp, 500, (t) => {
    if (t > 40 && f.nav.valid && f.nav.index === 0 && f.nav.dist > 800) { sum += Math.hypot(f.velocity.x, f.velocity.z) / KT; nS++; }
    if (!done && route.finished) done = t;
    if (done) return false;
  });
  const avg = sum / Math.max(nS, 1);
  route.setSpeed(w2.id, { ias: 200 * KT });
  const hi = clampHeli(SPECS.uh60, 200 * KT) / KT, lo = clampHeli(SPECS.uh60, 20 * KT) / KT;
  check('UH-60 route at 60 kt (± 5 kt on the leg), hover at the end; requests clamped to 40…150 kt',
    Math.abs(avg - 60) < 5 && done && Math.round(hi) === 150 && Math.round(lo) === 40, `${avg.toFixed(1)} kt on the leg, done ${done && done.toFixed(0)} s, clamp ${hi.toFixed(0)} / ${lo.toFixed(0)} kt`);
}

// 9. LNAV cost: the output object is reused (no allocation per update) and an update costs microseconds
{
  const route = createRoute();
  route.setPosition(0, 0, 0);
  for (let i = 0; i < 6; i++) route.add(i * 3000, -(i % 2) * 4000 - 5000);
  const lnav = createLnav();
  const S = { x: 0, z: 0, vx: 0, vz: -120, alt: 1000, hdg: 0, category: 'airliner', bankMax: 25 * RAD, rollTime: 5, headingGain: 2 };
  const o = lnav.update(route, S, 1 / 60);
  for (let i = 0; i < 50000; i++) { S.x = i % 1000; lnav.update(route, S, 1 / 60); }   // warm-up (JIT)
  const t0 = performance.now();
  let same = true;
  for (let i = 0; i < 200000; i++) { S.x = (i % 1000); if (lnav.update(route, S, 1 / 60) !== o) same = false; }
  const us = ((performance.now() - t0) / 200000) * 1000;
  check('LNAV update reuses its output object and costs < 5 µs', same && us < 5, `${us.toFixed(3)} µs per update`);
}

// ======================================================================================================================
// 9. departure-only runway ends (İstanbul LTFM 09/27: `departureOnly`, both ends `landing: false`): listed for take-off
// and the landing score, never an approach / ILS / route-approach target; San Francisco has no such flag
{
  const IST = JSON.parse(readFileSync(new URL('../data/ist/runways.json', import.meta.url), 'utf8'));
  const ends = runwayEnds(IST);
  const e09 = ends.find((e) => e.name === 'LTFM 09'), e27 = ends.find((e) => e.name === 'LTFM 27');
  const closed = ends.filter((e) => !e.landing).map((e) => e.name).sort();
  check('Departure-only runway: LTFM 09 / 27 listed with landing = false, every other İstanbul end and every SF end landable',
    e09 && e27 && closed.join(',') === 'LTFM 09,LTFM 27' && runwayEnds(RUNWAYS).every((e) => e.landing), closed.join(',') || 'none');
  // 12 km out on the extended centreline of 09 / 27, heading along the runway
  const onFinal = (e, d) => ({ x: e.x - e.dx * d, z: e.z - e.dz * d, hdg: e.course });
  const p09 = onFinal(e09, 12000), p27 = onFinal(e27, 12000);
  const a09 = findApproach(IST, p09.x, p09.z, p09.hdg), a27 = findApproach(IST, p27.x, p27.z, p27.hdg);
  const only09 = findApproach(IST, p09.x, p09.z, p09.hdg, 35000, 'LTFM 09');
  const e35 = ends.find((e) => e.name === 'LTFM 35L'), p35 = onFinal(e35, 12000);
  const a35 = findApproach(IST, p35.x, p35.z, p35.hdg);
  check('Departure-only runway: no approach / autoland target on its finals (even when named), other LTFM finals unchanged',
    (!a09 || a09.landing) && (!a27 || a27.landing) && !only09 && a35 && a35.name === 'LTFM 35L',
    `09 → ${a09 ? a09.name : 'none'}, 27 → ${a27 ? a27.name : 'none'}, 35L → ${a35 ? a35.name : 'none'}`);
  const r = createRoute();
  r.env = ENV;
  const set = r.setApproach(e09, 'airliner');
  const ok35 = r.setApproach(e35, 'airliner');
  check('Departure-only runway: "Bu piste yaklaş" refused for 09, accepted for 35L', set === null && ok35 && r.approach && r.approach.name === 'LTFM 35L');
  const nav = navData({ runways: IST });
  const S = (p) => ({ x: p.x, z: p.z, track: p.hdg * DEG, gs: 140, alt: 1500 });
  const i09 = { ...ilsFor(nav, S(p09)) }, i35 = { ...ilsFor(nav, S(p35)) };
  check('Departure-only runway: no ILS for 09 on its final, the 35L ILS still found on its own',
    !(i09.valid && i09.airport === 'LTFM' && i09.runway === '09') && i35.valid && i35.runway === '35L', `09 final → ${i09.valid ? i09.runway : 'none'}, 35L final → ${i35.valid ? i35.runway : 'none'}`);
}

// 10. displaced thresholds (İstanbul LTBA 05: `displaced: 130` m on the end): the landing threshold (glide path origin, aim
// point, ILS, route approach threshold) is 130 m down the runway from the pavement end; take-off stays on the pavement end
{
  const IST = JSON.parse(readFileSync(new URL('../data/ist/runways.json', import.meta.url), 'utf8'));
  const raw = IST.airports.find((a) => a.icao === 'LTBA').runways.find((r) => r.ends.some((e) => e.ident === '05')).ends.find((e) => e.ident === '05');
  const e05 = runwayEnds(IST).find((e) => e.name === 'LTBA 05'), e23 = runwayEnds(IST).find((e) => e.name === 'LTBA 23');
  const thrOff = Math.hypot(e05.x - raw.x, e05.z - raw.z), along = (e05.x - raw.x) * e05.dx + (e05.z - raw.z) * e05.dz;
  const aimOff = Math.hypot(e05.aimX - e05.x, e05.aimZ - e05.z);
  const sfSame = runwayEnds(RUNWAYS).every((e) => e.displaced === 0 && e.px === e.x && e.pz === e.z);
  check('Displaced threshold: LTBA 05 landing threshold 130 m down the runway (aim point 300 m past it), pavement end kept for take-off, 23 and SF unchanged',
    raw.displaced === 130 && Math.abs(thrOff - 130) < 1e-6 && Math.abs(along - 130) < 1e-6 && Math.abs(aimOff - 300) < 1e-6 && e05.px === raw.x && e05.pz === raw.z
      && e23.displaced === 0 && Math.abs(e05.length - e23.length) < 1e-6 && sfSame,
    `threshold ${thrOff.toFixed(1)} m past the pavement end, aim ${aimOff.toFixed(0)} m past it, 23 displaced ${e23.displaced}`);
  // 8 km out on the 05 final: approach geometry and the ILS count from the displaced threshold
  const px = e05.x - e05.dx * 8000, pz = e05.z - e05.dz * 8000;
  const app = findApproach(IST, px, pz, e05.course), g = approachGeometry(app, px, pz, {});
  const nav = navData({ runways: IST });
  const ils = { ...ilsFor(nav, { x: px, z: pz, track: e05.course * DEG, gs: 140, alt: 600 }) };
  const ilsThr = Math.hypot(ils.thx - e05.x, ils.thz - e05.z);
  check('Displaced threshold: approach / glide path and the ILS of LTBA 05 measured from the displaced threshold',
    app && app.name === 'LTBA 05' && Math.abs(g.distThreshold - 8000) < 1e-6 && ils.valid && ils.runway === '05' && ilsThr < 0.05 && Math.abs(ils.dme * NM - 8000) < 1e-3,
    `${app && app.name}, ${g.distThreshold.toFixed(1)} m to the threshold, ILS ${ils.runway} threshold offset ${ilsThr.toFixed(3)} m, DME ${(ils.dme * NM).toFixed(1)} m`);
  // glide path angle per end (runways.json `glideslope`, degrees; none = 3°): the 3° default is bit for bit the old
  // fixed constant (runwayEnds gsTan, ILS dots), a 3.5° end flies / shows its own path
  {
    const S0 = { x: px, z: pz, track: e05.course * DEG, gs: 140, alt: (e05.elevation + 8300 * e05.gsTan + 17) * 3.28084 };   // 17 m above the path
    const il0 = { ...ilsFor(nav, S0) };
    const rw05 = nav.runways.find((q) => q.ends.some((x) => x.ident === '05')), th = rw05.ends.find((x) => x.ident === '05'), far = rw05.ends.find((x) => x !== th);
    const ux = (far.x - th.x) / rw05.length, uz = (far.z - th.z) / rw05.length, tx = th.x + ux * th.displaced, tz = th.z + uz * th.displaced;
    const alongOld = (S0.x - tx) * ux + (S0.z - tz) * uz, gpaOld = Math.atan2(S0.alt / 3.28084 - il0.elev, Math.max(50, 300 - alongOld)) / RAD;
    const gsOld = Math.min(2.5, Math.max(-2.5, (3 - gpaOld) / 0.35));
    // data/ist: AIP glide slopes on LTFJ 06L / 24R / 24L (3.5°) and LTBA 23 (3.2°), every other end 3° bit for bit
    const AIP_GS = { 'LTFJ 06L': 3.5, 'LTFJ 24R': 3.5, 'LTFJ 24L': 3.5, 'LTBA 23': 3.2 };
    const tan3 = runwayEnds(IST).every((x) => (AIP_GS[x.name] ? x.gsTan === Math.tan(AIP_GS[x.name] * RAD) : x.gsTan === Math.tan(3 * RAD) && x.gs === 3 * RAD))
      && runwayEnds(RUNWAYS).every((x) => x.gsTan === Math.tan(3 * RAD));
    const IST35 = JSON.parse(JSON.stringify(IST)), IST9 = JSON.parse(JSON.stringify(IST));
    const end35 = (J) => J.airports.find((a) => a.icao === 'LTBA').runways[0].ends.find((x) => x.ident === '05');
    end35(IST35).glideslope = 3.5; end35(IST9).glideslope = 9;
    const f35 = runwayEnds(IST35).find((x) => x.name === 'LTBA 05'), f9 = runwayEnds(IST9).find((x) => x.name === 'LTBA 05');
    const g35 = approachGeometry(f35, px, pz, {});
    const onPath = { ...S0, alt: (f35.elevation + 8300 * Math.tan(3.5 * RAD)) * 3.28084 };
    const i35 = { ...ilsFor(navData({ runways: IST35 }), onPath) }, i3 = { ...ilsFor(navData({ runways: IST }), onPath) };
    check('Glide path per end: 3° default bit-identical (runwayEnds gsTan = tan 3°, ILS dots = (3 − gpa) / 0.35); glideslope 3.5 → own path and ILS centred on it; out of range → 3°',
      tan3 && il0.gs === gsOld && Math.abs(gsOld) > 0.1 && Math.abs(gsOld) < 2.5 && il0.gpAngle === 3 && Math.abs(f35.gs - 3.5 * RAD) < 1e-15 && f9.gsTan === Math.tan(3 * RAD)
        && Math.abs(g35.gsAlt - (f35.elevation + 8300 * Math.tan(3.5 * RAD))) < 1e-9 && i35.gpAngle === 3.5 && Math.abs(i35.gs) < 0.05 && i3.gs < -1,
      `ILS ${il0.gs.toFixed(4)} dots (old formula ${gsOld.toFixed(4)}); 3.5° end on its path: ${i35.gs.toFixed(3)} dots, same point on a 3° ILS ${i3.gs.toFixed(2)}`);
  }
  // LTFJ 24L (AIP: ILS GP and PAPI 3.5°): on its 3.5° path the ILS glide slope needle is centred and the PAPI shows
  // 2 white / 2 red. PAPI as tools/geo/airports_build.py builds it (checked there by tools/geo/airports_papi_check.py):
  // units at THR + 330 m, left, hw + 15 + 9 j m out, 0.9 m high, angles gs + (0.5, 0.17, −0.17, −0.5); the runtime
  // (src/world-sf/airports_lights.js) shows a unit white when the elevation angle to it exceeds its angle
  {
    const e = runwayEnds(IST).find((x) => x.name === 'LTFJ 24L');
    const rw = IST.airports.find((a) => a.icao === 'LTFJ').runways.find((r) => r.ends.some((x) => x.ident === '24L'));
    const far = rw.ends.find((x) => x.ident !== '24L'), slope = (far.elevation - e.elevation) / rw.length;
    const gsDeg = e.gs / RAD, units = [0.5, 0.17, -0.17, -0.5].map((d) => gsDeg + d);
    const nav24 = navData({ runways: IST });
    const out = [];
    let ok = Math.abs(gsDeg - 3.5) < 1e-12 && Math.abs(e.gsTan - Math.tan(3.5 * RAD)) < 1e-15;
    for (const d of [2000, 4000, 8000]) {
      const x = e.x - e.dx * d, z = e.z - e.dz * d, y = e.elevation + (d + 300) * e.gsTan;
      const il = { ...ilsFor(nav24, { x, z, track: e.course * DEG, gs: 140, alt: y * 3.28084 }) };
      let white = 0;
      units.forEach((ang, j) => {
        const lat = -(rw.width / 2 + 15 + 9 * j);   // left of the landing direction
        const ux = e.x + e.dx * 330 - e.dz * lat, uz = e.z + e.dz * 330 + e.dx * lat;   // lateral along (−dz, dx); the side barely matters here
        const uy = e.elevation + slope * 330 + 0.9;
        if (Math.atan2(y - uy, Math.hypot(x - ux, z - uz)) / RAD > ang) white++;
      });
      ok = ok && il.valid && il.runway === '24L' && il.gpAngle === 3.5 && Math.abs(il.gs) < 0.05 && white === 2;
      out.push(`${d / 1000} km: ILS ${il.valid ? il.runway : '-'} ${il.gs?.toFixed(3)} dots, PAPI ${white} white`);
    }
    check('Glide path per end: LTFJ 24L on its AIP 3.5° path → ILS glide slope centred (GP 3.5°), PAPI (4.0 / 3.67 / 3.33 / 3.0°) 2 white 2 red', ok, out.join('; '));
  }
  // GPWS Mode 5 glide-slope dots (src/audio/index.js computeIls → glideslopeDots): measured on the end's own glide path,
  // 1 dot = 0.35° × gp / 3 like the ILS needle; on a 3.5° end on its path ≈ 0 (the fixed 3° formula said +1.43, i.e.
  // "GLIDESLOPE" only after ~2.8 dots below the real beam); every 3° end bit for bit (θ − 3) / 0.35
  {
    const e24 = runwayEnds(IST).find((x) => x.name === 'LTFJ 24L');
    const oldDots = (rw, h, along) => (Math.atan2(h, along) * 57.2958 - 3) / 0.35;
    const out = [];
    let ok = e24.gsDeg === 3.5;
    for (const d of [1500, 4000, 9000]) {
      const on = glideslopeDots(e24, d * e24.gsTan, d), old = oldDots(e24, d * e24.gsTan, d);
      const below = glideslopeDots(e24, d * Math.tan((3.5 - 0.35 * 3.5 / 3 * 1.5) * RAD), d);   // 1.5 dots below the 3.5° beam
      ok = ok && Math.abs(on) < 1e-3 && old > 1.4 && Math.abs(below + 1.5) < 1e-3;
      out.push(`${d / 1000} km: ${on.toFixed(4)} (old ${old.toFixed(2)})`);
    }
    let same = true, n = 0;
    for (const e of [...runwayEnds(IST), ...runwayEnds(RUNWAYS)]) {
      if (e.gsDeg !== 3) continue;
      for (const [h, d] of [[50, 900], [120.3, 2400.7], [400, 7000], [900, 12000], [-5, 300]]) { same = same && glideslopeDots(e, h, d) === oldDots(e, h, d); n++; }
    }
    // Mode 5 (src/audio/alertlogic.js): soft "GLIDESLOPE" from 1.3 dots below. 600 ft, 1.5 dots under the 3.5° beam:
    // now −1.5 (alert), the fixed 3° formula read it as −0.32 (no alert)
    const h6 = 600 / 3.28084, d6 = h6 / Math.tan((3.5 - 0.35 * 3.5 / 3 * 1.5) * RAD);
    const m5 = glideslopeDots(e24, h6, d6), m5Old = oldDots(e24, h6, d6);
    ok = ok && -m5 >= 1.3 && -m5Old < 1.3;
    check('GPWS Mode 5: glide-slope dots on the end\'s own GP (LTFJ 24L 3.5° on path ≈ 0 dots, 1.5 below = −1.5); every 3° end bit-identical to (θ − 3) / 0.35',
      ok && same && n > 50, `${out.join('; ')}; 600 ft 1.5 dots low: ${m5.toFixed(2)} (old ${m5Old.toFixed(2)}); ${n} 3° samples identical`);
  }
  const r = createRoute();
  r.env = ENV;
  r.setApproach(e05, 'airliner');
  const thr = r.waypoints.find((w) => w.kind === 'thr');
  check('Displaced threshold: the route approach ends on the displaced threshold of LTBA 05',
    thr && Math.hypot(thr.x - e05.x, thr.z - e05.z) < 1e-6, thr ? `${Math.hypot(thr.x - raw.x, thr.z - raw.z).toFixed(1)} m from the pavement end` : 'no threshold point');
}

// NaN altitude / speed = none (route.js orNull), as the Rust core's route ABI reads NaN; ±Infinity and negatives as before
{
  const r = createRoute();
  r.setPosition(0, 0, 0);
  const a = r.add(1000, -5000), b = r.add(3000, -8000, { alt: NaN });
  r.setDefaultAlt(1500);
  r.setAlt(a.id, NaN);
  const altOk = a.alt === null && r.altFor(a) === 1500 && b.alt === null;
  r.setDefaultAlt(NaN);
  const defOk = r.defaultAlt === null;
  r.setSpeed(a.id, { ias: NaN, mach: 0.8 });
  const spdOk = a.spd === null && a.mach === 0.8;
  r.setDefaultSpeed({ ias: NaN });
  const defSpdOk = r.defaultSpd === null && r.defaultMach === null;
  r.setDefaultSpeed({ ias: NaN, mach: 0.8 });
  const defMachOk = r.defaultSpd === null && r.defaultMach === 0.8;
  r.setSpeed(a.id, { mach: NaN });
  const machOk = a.spd === null && a.mach === null;
  r.setAlt(a.id, Infinity); const inf = a.alt;
  r.setAlt(a.id, -5); const neg = a.alt;
  check('Route: a NaN altitude / speed counts as none (default altitude, the Mach applies); Infinity kept, negatives 0',
    altOk && defOk && spdOk && defSpdOk && defMachOk && machOk && inf === Infinity && neg === 0,
    JSON.stringify({ alt: altOk, def: defOk, spd: [a.spd, a.mach], defSpd: [r.defaultSpd, r.defaultMach], defMachOk, machOk, inf, neg }));
}

// setApproach while the old approach is flown (map.js approach(rw): another runway; setFlight: another category) flies
// the new one from its first point, leg from the present position: a kept route.active pointed past a shorter approach
// (LNAV invalid for good) or into the middle of a longer one. Past the user points the approach starts at the aircraft
{
  const ends = runwayEnds(RUNWAYS), R28R = ends.find((e) => e.name === 'KSFO 28R'), R28L = ends.find((e) => e.name === 'KSFO 28L');
  const at = (rw, d, lat = 0) => ({ x: rw.x - d * rw.dx - lat * rw.dz, z: rw.z - d * rw.dz + lat * rw.dx });
  const p0 = at(R28R, 30000, 4000), p1 = at(R28R, 9000);
  const S = { x: p1.x, z: p1.z, vx: 70 * Math.sin(R28R.course), vz: -70 * Math.cos(R28R.course), alt: 500, hdg: R28R.course, onGround: false };
  const flown = (user) => {
    const r = createRoute(); r.setPosition(p0.x, p0.z, R28R.course);
    if (user) { const u = at(R28R, 25000, 3000); r.add(u.x, u.z); }
    r.setApproach(R28R, 'airliner', ENV);
    while (r.waypoints[r.active].kind !== 'thr') r.sequence();
    r.setPosition(p1.x, p1.z, R28R.course);
    return r;
  };
  // another runway: the 2-point approach to 28L from 28R's final (the old [IF, FAF, THR] at index 2 was past it)
  const r = flown(false), lnav = createLnav();
  const old = r.waypoints.map((w) => w.kind).join('/') + '@' + r.active;
  const armed = old === 'if/faf/thr@2' && lnav.update(r, S, 1 / 60).appArm;
  r.setApproach(R28L, 'airliner', ENV);
  const o = lnav.update(r, S, 1 / 60);
  check('Route: setApproach while flying the approach → the new one from its first point (another runway, shorter)',
    armed && r.length === 2 && r.active === 0 && r.hasActive && !r.finished && o.valid && o.kind === 'faf' && o.rw === R28L
      && r.origin.x === p1.x && r.origin.z === p1.z,
    `${old} → active ${r.active}/${r.length}, valid ${o.valid} ${o.kind}, origin ${r.origin.x === p1.x}`);
  // another category (setFlight): the same runway, the fighter procedure, from its first point
  const rc = flown(false);
  rc.setApproach(rc.approach.rw, 'fighter');
  check('Route: setApproach with another category while flying the approach → from its first point',
    rc.active === 0 && rc.hasActive && rc.approach.category === 'fighter' && rc.waypoints.map((w) => w.kind).join('/') === 'faf/thr'
      && rc.origin.x === p1.x && rc.origin.z === p1.z, `active ${rc.active}: ${rc.waypoints.map((w) => w.kind).join('/')}`);
  // a longer approach: established on 28R (FAF, THR; the threshold leg active), then 28L from 30 km out → its first point
  // (the kept index 1 was the middle of the new procedure)
  const rl = createRoute(); rl.setPosition(p1.x, p1.z, R28R.course); rl.setApproach(R28R, 'airliner', ENV); rl.sequence();
  const oldL = rl.waypoints.map((w) => w.kind).join('/') + '@' + rl.active;
  rl.setPosition(p0.x, p0.z, R28R.course); rl.setApproach(R28L, 'airliner', ENV);
  check('Route: setApproach to a longer approach while flying one → from its first point, not the middle',
    oldL === 'faf/thr@1' && rl.length > 2 && rl.active === 0 && rl.hasActive && rl.origin.x === p0.x && rl.origin.z === p0.z,
    `${oldL} → ${rl.waypoints.map((w) => w.kind).join('/')}@${rl.active}`);
  // user point passed: the new approach is built from the present position (not the user point behind)
  const ru = flown(true);
  ru.setApproach(R28L, 'airliner', ENV);
  check('Route: setApproach past the user points → the approach from the present position, after the user points',
    ru.user.length === 1 && ru.active === 1 && ru.hasActive && ru.approach.from.x === p1.x && ru.approach.from.z === p1.z,
    `active ${ru.active}, from ${ru.approach.from.x.toFixed(0)}, ${ru.approach.from.z.toFixed(0)}`);
  // flown to the end, then a user point moved: the approach is rebuilt from the last user point as before (no restart)
  const rf = flown(true); while (rf.hasActive) rf.sequence();
  const u0 = rf.user[0]; rf.move(u0.id, u0.x + 500, u0.z);
  check('Route: moving a user point of a finished route rebuilds the approach from that point (not the aircraft)',
    rf.finished && rf.approach.from.x === u0.x && rf.approach.from.z === u0.z, `from ${rf.approach.from.x.toFixed(0)}, ${rf.approach.from.z.toFixed(0)} vs ${u0.x.toFixed(0)}, ${u0.z.toFixed(0)}`);
}

// an armed route approach (LOC armed, no G/S yet) and a new approach whose first leg is BASE / IF (setApproach restart:
// another runway behind the aircraft): the old arm goes, NAV flies the new legs, the LOC arms again on the new runway.
// The f16 (gear up) re-arms it on the FAF leg (routeApp, LOC); the a320neo's gear is down (assist) so the search arms
// 19L before the FAF (restricted to the new runway) and NAV keeps the mode name
for (const id of ['a320neo', 'f16']) {
  const R28R = findRunwayEnd(RUNWAYS, 'KSFO 28R'), R19L = findRunwayEnd(RUNWAYS, 'KSFO 19L'), d = 14000;
  const f = createFixedWingModel(SPECS[id], {});
  f.reset({ x: R28R.x - R28R.dx * d - R28R.dz * 700, z: R28R.z - R28R.dz * d + R28R.dx * 700, heading: R28R.course,
    altitude: R28R.elevation + (d + 300) * Math.tan(3 * RAD) - 120, speed: SPECS[id].spawnSpeed }, world, { approach: false, gearDown: false, flapIndex: 1 });
  const route = createRoute(); route.env = ENV; f.setRoute(route);
  const inp = input({ throttle: f.throttle });
  f.step(0, inp, world);
  route.setApproach(R28R, SPECS[id].category);
  f.command('autopilot');
  fly(f, inp, 5);
  const armed = f.autopilot.mode;
  route.setApproach(R19L, SPECS[id].category);
  const kinds = route.waypoints.map((w) => w.kind).join('/');
  let nav30 = null, rearm = null;
  fly(f, inp, 400, (t) => {
    if (t >= 30 && !nav30) nav30 = { mode: f.autopilot.mode, kind: f.nav && f.nav.kind, hdgErr: Math.abs(wrap180(f.autopilot.heading - f.nav.trackCmd * DEG)) };   // (NAV: track + drift ≤ 0.3 rad)
    if (nav30 && f.ap.st.app === R19L && f.nav && f.nav.kind === 'faf') { rearm = { t, mode: f.autopilot.mode, routeApp: f.ap.st.routeApp }; return false; }
  });
  check(`${SPECS[id].name}: an armed route approach restarted at BASE / IF → NAV flies the new legs (the old LOC dropped), the new runway's LOC armed by its FAF`,
    /^LOC .*APP$/.test(armed) && /^(base|if)\//.test(kinds) && nav30 && /^NAV/.test(nav30.mode) && !/APP/.test(nav30.mode)
      && (nav30.kind === 'base' || nav30.kind === 'if') && nav30.hdgErr < 20 && rearm
      && (id === 'f16' ? rearm.routeApp && /^LOC .*APP$/.test(rearm.mode) : / APP$/.test(rearm.mode)),
    `${armed} → ${kinds}: at 30 s ${nav30 && `${nav30.mode} ${nav30.kind} hdgErr ${nav30.hdgErr.toFixed(2)}°`}, 19L armed at the FAF ${rearm ? `(${rearm.t.toFixed(0)} s, ${rearm.mode}, routeApp ${rearm.routeApp})` : 'no'}`);
}

// an armed route approach (LOC armed, no G/S) whose approach is taken away (clearApproach / clear / setRoute(null), also
// re-attached before a step): the arm goes with it, the AP holds the heading (HDG; nav 'end' except after setRoute(null),
// which turns LNAV off itself), no G/S captured on the deselected runway (f16: gear up, no gear search). The route
// flown past its threshold without the G/S (the approach still the route's) keeps the arm
for (const [what, edit] of [['clearApproach', (f, r) => r.clearApproach()], ['clear', (f, r) => r.clear()], ['setRoute(null)', (f) => f.setRoute(null)],
  ['setRoute(null) + setRoute(route)', (f, r) => { f.setRoute(null); f.setRoute(r); }], ['finished', (f, r) => { while (r.hasActive) r.sequence(); }]]) {
  const R28R = findRunwayEnd(RUNWAYS, 'KSFO 28R'), d = 14000, id = 'f16';
  const f = createFixedWingModel(SPECS[id], {});
  f.reset({ x: R28R.x - R28R.dx * d - R28R.dz * 700, z: R28R.z - R28R.dz * d + R28R.dx * 700, heading: R28R.course,
    altitude: R28R.elevation + (d + 300) * Math.tan(3 * RAD) - 120, speed: SPECS[id].spawnSpeed }, world, { approach: false, gearDown: false, flapIndex: 1 });
  const route = createRoute(); route.env = ENV; f.setRoute(route);
  const inp = input({ throttle: f.throttle });
  const ev = []; f.on('nav', (e) => ev.push(e.type));
  f.step(0, inp, world);
  route.setApproach(R28R, SPECS[id].category);
  f.command('autopilot');
  fly(f, inp, 5);
  const armed = f.autopilot.mode;
  edit(f, route);
  ev.length = 0;
  if (what === 'finished') {
    fly(f, inp, 1);
    check(`${SPECS[id].name}: an armed route approach flown past its end without the G/S keeps the arm (the approach still the route's)`,
      /^LOC .*APP$/.test(armed) && route.finished && f.ap.st.routeApp && f.ap.st.app === R28R && f.autopilot.lnav, `${armed} → ${f.autopilot.mode}, routeApp ${f.ap.st.routeApp}`);
    continue;
  }
  let gs = false;
  fly(f, inp, 60, () => { if (f.ap.st.phase) gs = true; });
  check(`${SPECS[id].name}: an armed route approach taken away (${what}) → the LOC arm goes, HDG, no G/S on the deselected runway`,
    /^LOC .*APP$/.test(armed) && /^HDG/.test(f.autopilot.mode) && !f.ap.st.app && !f.ap.st.routeApp && !gs && (what.startsWith('setRoute') || ev.includes('end')),   // (setRoute(null) turns lnav off itself: no 'end')
    `${armed} → ${f.autopilot.mode}, app ${f.ap.st.app && f.ap.st.app.name}, G/S ${gs}, events ${ev.join(' ') || '—'}`);
}

// base leg shrunk into the map: full length and the mirrored side both outside → factors 0.85, 0.80, …, 0.50 of
// P.base (exact steps; an accumulated k -= 0.05 ended at 0.4999999999999998 and never tried 0.5). Runway at the origin
// landing north (approach side +z); the map ends 3000 m (inBounds margin) past z = 14500: a base at dIf + 0.5·5200 =
// 17416 m fits, 0.55 (17676 m) does not
{
  const rw = runwayEnds({ airports: [{ icao: 'TST', elevation: 0, runways: [{ id: '36/18', width: 45, elevation: 0,
    ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -3000, headingTrue: 180 }] }] }] })[0];
  const bounds = { minX: -30000, maxX: 30000, minZ: -30000, maxZ: 14500 };
  const pts = buildApproach(rw, 'airliner', { x: 20000, z: 0, track: NaN }, { bounds });
  const B = pts.find((p) => p.kind === 'base'), IF = pts.find((p) => p.kind === 'if');
  const L = B && IF ? B.z - IF.z : NaN;
  check('Approach: base leg shrunk down to 0.5 × the full length to stay inside the map (last factor tried)',
    !!B && L === 0.5 * 5200 && B.x === 2600 && B.z < bounds.maxZ + 3000, B ? `base leg ${L} m at x ${B.x}, z ${B.z.toFixed(0)}` : 'no base point');
  // 100 m less map: 0.5 does not fit either → B stays outside at 0.5 on the same side (no clamp, no drop); the IF
  // itself (8 NM = 14816 m) is still inside
  const tight = { ...bounds, maxZ: 14400 };
  const pts2 = buildApproach(rw, 'airliner', { x: 20000, z: 0, track: NaN }, { bounds: tight });
  const B2 = pts2.find((p) => p.kind === 'base'), IF2 = pts2.find((p) => p.kind === 'if');
  check('Approach: a base leg that does not fit even at 0.5 stays at 0.5 outside the map (not clamped or dropped)',
    !!B2 && !!IF2 && IF2.z === 8 * 1852 && B2.x === 2600 && B2.z - IF2.z === 2600 && B2.z > tight.maxZ + 3000,
    B2 ? `IF z ${IF2 && IF2.z}, base at x ${B2.x}, z ${B2.z.toFixed(0)}` : 'no base point');
}

// ======================================================================================================================
// glide slope per runway end (runways.json `glideslope`, deg; AIP AD 2.19: LTFJ 06L / 24R / 24L 3.5°, LTBA 23 3.2°):
// runwayEnds gs / gsTan (3° when missing or not a number in 2.5..4.5), the autopilot / route / ILS geometry on it
{
  const base = runwayEnds(RUNWAYS);
  const t3 = Math.tan(3 * RAD);
  const defOk = base.every((e) => e.gsTan === t3 && e.gs === 3 * RAD);
  const SET = { '28R': 3.5, '28L': 3.2, '10L': 2.4, '10R': 4.6, '01L': '3.5', '19R': null, '01R': 2.5, '19L': 4.5 };
  const GSRW = JSON.parse(JSON.stringify(RUNWAYS));
  for (const ap of GSRW.airports) if (ap.icao === 'KSFO') for (const r of ap.runways) for (const e of r.ends) if (e.ident in SET) e.glideslope = SET[e.ident];
  const ends = runwayEnds(GSRW), E = (id) => ends.find((e) => e.name === `KSFO ${id}`);
  const want = { '28R': 3.5, '28L': 3.2, '10L': 3, '10R': 3, '01L': 3, '19R': 3, '01R': 2.5, '19L': 4.5 };
  const bad = Object.entries(want).filter(([id, g]) => !E(id) || E(id).gsTan !== Math.tan(g * RAD)).map(([id]) => id);
  const others = ends.filter((e) => !(e.airport === 'KSFO' && e.ident in SET)).every((e) => e.gsTan === t3);
  check('Glide slope: runwayEnds gsTan from the end\'s `glideslope` (3.5, 3.2, 2.5, 4.5), 3° when missing / null / a string / outside 2.5..4.5 (same double as before)',
    defOk && bad.length === 0 && others, bad.join(' ') || `28R ${E('28R').gsTan.toFixed(5)}, 28L ${E('28L').gsTan.toFixed(5)}, default ${t3.toFixed(5)}`);
  // geometry: the glide path from the aim point on the end's slope; the ILS glide-slope needle centred on it
  const e = E('28R'), d = 6000;
  const px = e.x - e.dx * d, pz = e.z - e.dz * d;
  const g = approachGeometry(e, px, pz, {});
  const h = e.elevation + (d + 300) * Math.tan(3.5 * RAD);
  const nav = navData({ runways: GSRW });
  const S = (alt) => ({ x: px, z: pz, track: e.course * DEG, gs: 140, alt: alt * 3.28084 });
  const on = { ...ilsFor(nav, S(h)) }, on3 = { ...ilsFor(nav, S(e.elevation + (d + 300) * t3)) };
  // (1 dot = 0.35° × gp / 3: 0.408° on 3.5°, so the 3° path, 0.5° low, reads ~1.22 dots; the fixed 0.35° read 1.43)
  check('Glide slope: approach geometry and the ILS needle on a 3.5° end (KSFO 28R): G/S altitude on 3.5°, needle centred on it, ~1.22 dots fly-up on the 3° path (1 dot = 0.35° × gp / 3)',
    Math.abs(g.gsAlt - h) < 1e-9 && on.valid && on.runway === '28R' && Math.abs(on.gs) < 0.02 && on3.gs > 1.15 && on3.gs < 1.3,
    `gsAlt ${g.gsAlt.toFixed(1)} m (want ${h.toFixed(1)}), needle on 3.5° ${on.gs.toFixed(3)}, on 3° ${on3.gs.toFixed(2)} dots`);
  // GPWS Mode 5 dots (glideslopeDots): the end's own path, 1 dot = 0.35° × gp / 3 (the needle's scale); at 3° the old
  // fixed (θ − 3) / 0.35 bit for bit; an end carrying only gs or gsTan (route / fdm-wasm ends) reads the same
  {
    const al = 3000, sc = 0.35 * 3.5 / 3;
    const onP = glideslopeDots(e, al * Math.tan(3.5 / 57.2958), al);
    const low = glideslopeDots(e, al * Math.tan((3.5 - 1.5 * sc) / 57.2958), al);
    const viaGs = glideslopeDots({ gs: e.gs }, 200, al), viaTan = glideslopeDots({ gsTan: e.gsTan }, 200, al), full = glideslopeDots(e, 200, al);
    const e3 = E('10L'), pts = [[60, 1200], [150, 2500], [400, 9000], [10, 150]];
    const same3 = pts.every(([hh, aa]) => Object.is(glideslopeDots(e3, hh, aa), (Math.atan2(hh, aa) * 57.2958 - 3) / 0.35))
      && pts.every(([hh, aa]) => Object.is(glideslopeDots(null, hh, aa), (Math.atan2(hh, aa) * 57.2958 - 3) / 0.35));
    check('Glide slope: GPWS dots on a 3.5° end (on the path ≈ 0, 1.5 dots low = −1.5 at 1 dot = 0.408°), 3° ends / no end bit-identical to (θ − 3) / 0.35, gs- / gsTan-only ends alike',
      Math.abs(onP) < 1e-4 && Math.abs(low + 1.5) < 1e-4 && same3 && Math.abs(viaGs - full) < 1e-12 && Math.abs(viaTan - full) < 1e-12 && e.gsDeg === 3.5 && e3.gsDeg === 3,
      `on ${onP.toExponential(2)}, low ${low.toFixed(5)}, 3° same ${same3}, gs ${viaGs - full}, gsTan ${viaTan - full}`);
  }
  // GPWS Mode 5's runway (src/audio/index.js computeIls re-picks every second): findApproach skips an end within 1500 m
  // of its aim point, keepApproach keeps the end picked further out through the short final (150..1500 m, still ahead)
  {
    const L = runwayEnds(RUNWAYS).find((r) => r.name === 'KSFO 28L'), at = (d) => [L.aimX - L.dx * d, L.aimZ - L.dz * d];
    const c = L.course, p0 = findApproach(RUNWAYS, ...at(1600), c, 20000);
    const lostOld = findApproach(RUNWAYS, ...at(1200), c, 20000) === null;
    const kept = [1200, 600, 200].every((d) => keepApproach(p0, RUNWAYS, ...at(d), c, 20000) === p0);
    const dropped = keepApproach(p0, RUNWAYS, ...at(100), c, 20000) !== p0 && keepApproach(p0, RUNWAYS, ...at(1200), c + Math.PI, 20000) !== p0
      && keepApproach(null, RUNWAYS, ...at(1200), c, 20000) === null && keepApproach(p0, RUNWAYS, ...at(5000), c, 20000) === findApproach(RUNWAYS, ...at(5000), c, 20000);
    check('GPWS runway: keepApproach keeps the end on the short final (1200 / 600 / 200 m, where findApproach finds none), drops it under 150 m, heading away or with none picked',
      p0 === L && lostOld && kept && dropped, `picked ${p0 && p0.name}, findApproach at 1200 m ${lostOld ? 'null' : 'found'}, kept ${kept}, dropped ${dropped}`);
  }
  // route approach: the IF level (intercepting the path from below) and the FAF, where that level meets the path, both
  // from the end's glide path: higher IF level on 3.5°, the FAF on the 3.5° path (not the 3° one)
  const fafOf = (rw) => {
    const r = createRoute(); r.env = ENV;
    r.setApproach(rw, 'airliner');
    const F = r.waypoints.find((w) => w.kind === 'faf'), I = r.waypoints.find((w) => w.kind === 'if');
    const dF = Math.hypot(F.x - rw.x, F.z - rw.z);
    return { dF, alt: F.alt, ifAlt: I.alt, onPath: F.alt - (rw.elevation + (dF + 300) * rw.gsTan), on3: F.alt - (rw.elevation + (dF + 300) * t3) };
  };
  const f3 = fafOf(base.find((x) => x.name === 'KSFO 28R')), f35 = fafOf(e);
  check('Glide slope: route approach IF level and FAF from the end\'s path (3.5°: higher IF level, FAF on the 3.5° path)',
    Math.abs(f3.onPath) < 0.5 && Math.abs(f35.onPath) < 0.5 && Math.abs(f35.on3) > 50 && f35.alt === f35.ifAlt && f35.ifAlt > f3.ifAlt,
    `IF ${f3.ifAlt.toFixed(0)} → ${f35.ifAlt.toFixed(0)} m, FAF ${(f3.dF / NM).toFixed(2)} → ${(f35.dF / NM).toFixed(2)} NM, off the 3.5° path ${f35.onPath.toFixed(2)} m (3° path ${f35.on3.toFixed(0)} m)`);
}

let failed = 0;
console.log('\n=== navigation (route, LNAV, route approach) ' + '='.repeat(50));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

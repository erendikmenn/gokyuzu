// Scenarios of the autopilot's energy management: too fast, too high, both, and an ILS approach entered hot and high.
// Flown headless with the public model interface only (the JS models, or the Rust core with GK_FDM=wasm), so the same
// numbers can be compared before and after a change. tests/autopilot-energy-*.test.mjs assert on them; as a script:
//   node tests/autopilot-scenarios.mjs [--json] [--trace] [aircraft…] [scenario…]
import { pathToFileURL } from 'node:url';
import { createRoute, findRunwayEnd } from '../src/nav/route.js';
import { approachGeometry, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createFixedWingModel, FDM } from './fdm.mjs';
import { makeWorld } from './sim-worker-world.mjs';

export const FT = 0.3048, KT = 0.514444, NM = 1852;
export const FIGHTERS = ['f16', 'f22', 'nf5', 'kaan', 'f35', 'f4'], AIRLINERS = ['a320neo', 'b737'];
export const AIRCRAFT = [...FIGHTERS, ...AIRLINERS];
const HZ = 30, ELEV = 4;
export const specOf = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
const WORLD = makeWorld('sf', ELEV), world = WORLD;
const neutral = (throttle) => ({ pitch: 0, roll: 0, yaw: 0, brake: 0, throttle });

/**
 * altitude (ft: the engaged autopilot rounds to 100 ft), kt and seconds, kt and seconds as [fighter, airliner]; kt: IAS
 * flown → IAS selected. manual: a fighter's route flown with the pilot's thrust (a lever movement switches A/THR off).
 */
export const CASES = {
  slow: { label: 'level, speed cut', ft: [10000, 10000], kt: [[450, 230], [320, 192]], seconds: [180, 420] },
  drop: { label: '20,000 → 3,300 ft', ft: [20000, 3300], kt: [[350, 350], [290, 290]], seconds: [420, 900] },
  both: { label: '20,000 → 3,300 ft, speed cut', ft: [20000, 3300], kt: [[450, 250], [310, 215]], seconds: [420, 1000] },
  limit: { label: '23,000 → 5,000 ft from the speed limit', ft: [23000, 5000], kt: [[560, 300], [335, 250]], seconds: [420, 1000] },
  climb: { label: '3,300 → 20,000 ft, faster', ft: [3300, 20000], kt: [[250, 400], [230, 290]], seconds: [420, 1000] },
  manual: { label: '20,000 → 3,300 ft, A/THR off (lever touched)', ft: [20000, 3300], kt: [[350, 350], null], seconds: [420, 0], lever: 0.85 },
  idle: { label: '20,000 → 3,300 ft, A/THR off, lever at idle', ft: [20000, 3300], kt: [[350, 350], null], seconds: [135, 0], lever: 0.02 },
};
/** One flight, several selections: down, hold, up, hold, down with a speed cut: [at s, ft, fighter kt, airliner kt] */
const SEQUENCE = [[5, 9000, 330, 260], [330, 15000, 330, 260], [660, 5000, 240, 215]];

/** CAS → TAS at altitude, by the model itself: reset at a TAS, read the IAS back (a few secant steps). */
function resetAtIas(f, at, kt, opts = {}) {
  let tas = kt * KT;
  for (let i = 0; i < 6; i++) { f.reset({ ...at, speed: tas }, world, opts); tas *= (kt * KT) / f.ias; }
  f.reset({ ...at, speed: tas }, world, opts);
}

/** Running extremes of a flight, sampled every frame. */
function recorder(f, spec) {
  const r = {
    nMin: 9, nMax: -9, bankMax: 0, sbMax: 0, sbTime: 0, sbCount: 0, sbFlips: 0, overVmo: -99, overMmo: -9, overVfe: -99, overVle: -99,
    vlsMin: 99, wheelBrakeAir: 0, vsMin: 0, vsMax: 0, apOff: null, warnings: new Set(), crash: '', trace: [],
  };
  let sbOn = false, sbUp = 0, last = 0;
  r.sample = (t, dt) => {
    r.nMin = Math.min(r.nMin, f.gForce); r.nMax = Math.max(r.nMax, f.gForce);
    r.bankMax = Math.max(r.bankMax, Math.abs(f.roll));
    r.vsMin = Math.min(r.vsMin, f.velocity.y); r.vsMax = Math.max(r.vsMax, f.velocity.y);
    const sb = f.speedbrake;
    r.sbMax = Math.max(r.sbMax, sb);
    if (sb > 0.05) r.sbTime += dt;
    if (!sbOn && sb > 0.05) { sbOn = true; r.sbCount++; } else if (sbOn && sb < 0.02) sbOn = false;   // deployments
    const d = Math.sign(sb - last); last = sb;
    if (d && d !== sbUp) { if (sbUp) r.sbFlips++; sbUp = d; }       // direction changes (hunting)
    r.overVmo = Math.max(r.overVmo, (f.ias - spec.limits.vmo) / KT); r.overMmo = Math.max(r.overMmo, f.mach - spec.limits.mmo);
    const vfe = spec.category === 'airliner' && f.flapsIndex > 0 ? spec.flapDetents[f.flapsIndex].vfe : 0;
    if (vfe) r.overVfe = Math.max(r.overVfe, (f.ias - vfe) / KT);
    if (f.gear > 0.02) r.overVle = Math.max(r.overVle, (f.ias - spec.limits.vle) / KT);
    if (!f.onGround) {
      r.vlsMin = Math.min(r.vlsMin, (f.ias - f.vSpeeds.vls) / KT);
      r.wheelBrakeAir = Math.max(r.wheelBrakeAir, f.brakes);
    }
    for (const k in f.warnings) if (f.warnings[k]) r.warnings.add(k);
    if (f.crashed) r.crash = f.crashReason || 'crash';
  };
  return r;
}

const settled = (list, key, target, tol) => {      // first time after which the value stays within tol until the end
  let i = list.length;
  while (i > 0 && Math.abs(list[i - 1][key] - target) <= tol) i--;
  return i < list.length ? list[i].t : null;
};

/**
 * One CASES entry: engaged in HDG at the start condition, the altitude selected at 5 s (sim command apTargets) and the
 * speed with the throttle lever, as the pilot does. nav: the same targets as a route leg instead.
 */
export async function flyCase(id, name, { nav = false, seconds, weather = null } = {}) {
  const spec = await specOf(id), c = CASES[name], k = spec.category === 'fighter' ? 0 : 1;
  const [from, to] = [c.ft[0] * FT, c.ft[1] * FT], [kt0, kt1] = c.kt[k], T = seconds ?? c.seconds[k], manual = !!c.lever;
  const f = createFixedWingModel(spec, {}), route = nav || manual ? createRoute() : null;
  resetAtIas(f, { x: 0, z: 0, altitude: from, heading: 0 }, kt0);
  // the lever starts where the reset put it (main.js: input.sync); without a route it is moved to an end first, so that
  // the whole travel is there to select the speed
  const lever = manual ? f.pendingThrottle : kt1 > kt0 ? 0 : 1;
  f.pendingThrottle = null;
  const input = neutral(lever), rec = recorder(f, spec), log = [];
  let point;
  if (weather) f.setWeather(weather);
  if (route) {
    f.setRoute(route); route.setPosition(0, 0, 0);
    point = route.add(0, -400000, { alt: from }); route.setSpeed(point.id, { ias: kt0 * KT });
  }
  f.step(0, input, world);
  f.command('autopilot');
  let off = null;
  f.on('autopilot', (e) => { if (!e.on) off ??= e.reason; });
  for (let i = 0; i < T * HZ; i++) {
    const t = i / HZ;
    // A/THR off keeps the thrust in the lever (pendingThrottle → input.sync), then the pilot pushes it up
    if (manual && i === 2 * HZ) input.throttle += 0.02;
    if (manual && i === 3 * HZ) input.throttle = c.lever;
    if (i === 5 * HZ) {
      if (route) { route.setAlt(point.id, to); if (!manual) route.setSpeed(point.id, { ias: kt1 * KT }); }
      else {
        f.autopilot.altitude = to;
        input.throttle = Math.min(1, Math.max(0, lever + (kt1 * KT - f.autopilot.speed) / (k ? 60 : 120)));
      }
    }
    f.step(1 / HZ, input, world);
    if (f.pendingThrottle != null) { input.throttle = f.pendingThrottle; f.pendingThrottle = null; }
    rec.sample(t, 1 / HZ);
    if (f.crashed) break;
    if (i % HZ === 0) log.push(line(f, t));
  }
  const last = log[log.length - 1], goal = route ? kt1 * KT : f.autopilot.speed;
  const down = to < from ? 1 : -1, past = log.filter((s) => s.t > 5);
  const out = {
    id, name, nav, target: { alt: to, kt: goal / KT }, end: { alt: last.alt, kt: last.ias / KT, vs: last.vs, sb: last.sb, mode: last.mode },
    tAlt: settled(log, 'alt', to, 10), tSpd: settled(log, 'ias', goal, 5 * KT),
    altOver: from === to ? Math.max(...past.map((s) => Math.abs(s.alt - to))) : Math.max(0, ...past.map((s) => down * (to - s.alt))),
    spdUnder: Math.max(0, ...past.map((s) => (kt1 < kt0 ? goal - s.ias : s.ias - goal))) / KT,
    // seconds spent well above the target without descending ("too high and it does not come down")
    stuck: past.filter((s) => down > 0 && from !== to && s.t > 15 && s.alt - to > 200 && s.vs > -1).length,
    ...rec, warnings: [...rec.warnings], apOff: off, crash: rec.crash,
  };
  delete out.sample;
  out.trace = log;
  f.dispose?.();
  return out;
}

const line = (f, t) => ({ t, alt: f.altitude, ias: f.ias, vs: f.velocity.y, sb: f.speedbrake, thr: f.throttle, brake: f.brakes, flaps: f.flapsIndex, pitch: f.pitch,
  mode: f.autopilot.mode, tgt: f.autopilot.speed });

/** SEQUENCE in one flight: every selection reached and held until the next one. → { id, legs: [{ ft, kt, tAlt, tSpd … }] } */
export async function flySequence(id) {
  const spec = await specOf(id), k = spec.category === 'fighter' ? 0 : 1;
  const f = createFixedWingModel(spec, {}), route = createRoute();
  resetAtIas(f, { x: 0, z: 0, altitude: 15000 * FT, heading: 0 }, k ? 260 : 330);
  const input = neutral(f.pendingThrottle ?? 0.5), rec = recorder(f, spec), log = [];
  f.pendingThrottle = null;
  f.setRoute(route); route.setPosition(0, 0, 0);
  const point = route.add(0, -400000, { alt: 15000 * FT }); route.setSpeed(point.id, { ias: (k ? 260 : 330) * KT });
  f.step(0, input, world);
  f.command('autopilot');
  let off = null;
  f.on('autopilot', (e) => { if (!e.on) off ??= e.reason; });
  const legs = SEQUENCE.map(([at, ft, a, b], i) => ({ at, end: SEQUENCE[i + 1]?.[0] ?? at + (k ? 700 : 330), ft, kt: k ? b : a }));
  for (let i = 0; i < legs[legs.length - 1].end * HZ && !f.crashed; i++) {
    const leg = legs.find((l) => l.at * HZ === i);
    if (leg) { route.setAlt(point.id, leg.ft * FT); route.setSpeed(point.id, { ias: leg.kt * KT }); }
    f.step(1 / HZ, input, world);
    rec.sample(i / HZ, 1 / HZ);
    if (i % HZ === 0) log.push(line(f, i / HZ));
  }
  for (const l of legs) {
    const part = log.filter((s) => s.t >= l.at && s.t < l.end), a = settled(part, 'alt', l.ft * FT, 10), v = settled(part, 'ias', l.kt * KT, 5 * KT);
    l.tAlt = a == null ? null : a - l.at; l.tSpd = v == null ? null : v - l.at;
    l.sb = Math.max(...part.map((s) => s.sb)); l.sbEnd = part[part.length - 1].sb; l.mode = part[part.length - 1].mode;
  }
  const out = { ...rec, warnings: [...rec.warnings], id, name: 'sequence', legs, apOff: off, trace: log };
  delete out.sample;
  f.dispose?.();
  return out;
}

/**
 * A route approach ("Bu piste yaklaş") to KSFO 28R entered `nm` before the threshold, `high` m above the glide path and
 * `fast` kt above the leg's procedure speed. Airliners: to the stop; fighters: the hand-over at touchdown, then hands off.
 * retry: 30 s after a broken-off approach the pilot selects the runway again; keep: ends 5 s after the touchdown and
 * returns the model. relief: height (m) of the ground `along` m before the threshold and `side` m beside the final; act: called
 * every frame with (t, f, input, events), for the pilot's part.
 */
export async function flyApproach(id, { relief = null, act = null, from = null, high = 600, fast = 60, nm = 12, assist = false, manual = 0, weather = null, seconds = 900, retry = false, retryAt = Infinity, plain = false, over = null, keep = false } = {}) {
  const spec = await specOf(id), fighter = spec.category === 'fighter';
  const flat = WORLD, rw = findRunwayEnd(flat.runways, 'KSFO 28R'), end = runwayEnds(flat.runways).find((e) => e.name === 'KSFO 28R');
  const world = relief ? Object.create(flat, { getGroundHeight: { value: (x, z) => {
    approachGeometry(end, x, z, spot);
    return Math.max(ELEV, relief(spot.distThreshold, spot.lateral));
  } } }) : flat, spot = {};
  const f = createFixedWingModel(spec, {}), route = createRoute();
  const d = nm * NM, at = { x: rw.x - d * rw.dx, z: rw.z - d * rw.dz, heading: rw.course };
  at.altitude = rw.elevation + (d + 300) * rw.gsTan + high;
  if (from) { at.x -= rw.dz * from.side; at.z += rw.dx * from.side; at.heading += from.turn * Math.PI / 180; }   // (beside the final, m to its right, and turned from it: vectors first)
  resetAtIas(f, at, (fighter ? 200 : 180) + fast, { verticalSpeed: 0 });
  if (assist) f.setAssist(true);
  if (weather) f.setWeather(weather);
  f.setRoute(route);
  route.setPosition(at.x, at.z, at.heading);
  if (over?.via) route.add(rw.x - over.via * rw.dx, rw.z - over.via * rw.dz, { alt: over.viaAlt ?? over.alt });   // (a waypoint before that, `via` m before the runway)
  if (over) route.add(rw.x - over.at * rw.dx, rw.z - over.at * rw.dz, { alt: over.alt });   // (no runway: a route that ends `at` m before it)
  else if (!plain) route.setApproach(rw, spec.category, { groundAt: () => ELEV });
  else { if (!f.gearHandleDown) f.command('gear'); for (let i = 0; i < 6; i++) f.command('flapsDown'); }   // (no route: the ILS ahead, found with the gear and flaps down)
  // the lever starts where the reset put it (main.js: input.sync), so the engaged autothrust keeps the thrust
  const input = neutral(f.pendingThrottle ?? 0.5), rec = recorder(f, spec), log = [], geo = {};
  f.pendingThrottle = null;
  f.step(0, input, world);
  f.command('autopilot');
  const out = { id, name: 'approach', high, fast, nm, assist, manual, gate: null, touch: null, events: [], stop: null };
  let still = 0, t = 0, landed = null;
  f.on('autopilot', (e) => { if (!e.on) out.events.push(`off:${e.reason}`); });
  let again = retryAt;
  f.on('nav', (e) => { out.events.push(`nav:${e.type}`); if (retry && e.type === 'unstable') again = t + 30; });
  f.on('touchdown', (e) => {
    if (out.touch) return;
    approachGeometry(end, f.position.x, f.position.z, geo);
    out.touch = { fpm: (-e.verticalSpeed * 60) / FT, past: -geo.distThreshold, lateral: geo.lateral, onRunway: e.onRunway, kt: f.ias / KT };
  });
  for (let i = 0; i < seconds * HZ && still < 3; i++) {
    t = i / HZ;
    if (t >= again) {
      again = Infinity;
      route.setPosition(f.position.x, f.position.z, f.heading * Math.PI / 180);
      route.setApproach(rw, spec.category, { groundAt: () => ELEV });
      f.command('nav');
    }
    if (manual && i === 2 * HZ) input.throttle += 0.02;    // the pilot takes the thrust (a fighter's A/THR off) …
    if (manual && i === 3 * HZ) input.throttle = manual;   // … and leaves it there
    act?.(t, f, input, out.events);
    f.step(1 / HZ, input, world);
    rec.sample(t, 1 / HZ);
    if (f.crashed) break;
    // the lever follows the model (main.js: input.sync(pendingThrottle)) when the autopilot hands the thrust back
    if (f.pendingThrottle != null) { input.throttle = f.pendingThrottle; f.pendingThrottle = null; }
    approachGeometry(end, f.position.x, f.position.z, geo);
    const s = { t, dist: geo.distThreshold, dev: f.altitude - geo.gsAlt, agl: f.agl, ias: f.ias / KT, vs: f.velocity.y, sb: f.speedbrake, spoil: f.spoilers,
      gear: f.gear, flaps: f.flapsLabel, brake: f.brakes, gs: f.groundSpeed, mode: f.autopilot.mode, vapp: f.vSpeeds.vapp / KT };
    if (!out.gate && f.agl < 300) out.gate = s;
    if (i % HZ === 0) log.push(s);
    if (keep && out.touch) { landed ??= t; if (t > landed + 5) return { model: f }; }
    still = f.onGround && f.groundSpeed < 0.5 ? still + 1 / HZ : 0;
  }
  approachGeometry(end, f.position.x, f.position.z, geo);
  out.stop = { t, past: -geo.distThreshold, left: end.length + geo.distThreshold, gs: f.groundSpeed, lateral: geo.lateral, brake: f.brakes, onRunway: world.isOnRunway(f.position.x, f.position.z) };
  const all = { ...rec, warnings: [...rec.warnings], ...out, crash: f.crashed ? f.crashReason : '' };
  delete all.sample;
  all.trace = log;
  f.dispose?.();
  return all;
}

const F = (v, n = 0) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(n));
export function rowOf(r) {
  if (r.name === 'approach') {
    const g = r.gate;
    return `| ${r.id} | +${r.high} m, +${r.fast} kt, ${r.nm} NM${r.assist ? ', assist' : ''}${r.manual ? ', A/THR off' : ''} | ${g ? `${F(g.dev)} m, ${F(g.ias)} kt (VAPP ${F(g.vapp)}), ${F(g.vs, 1)} m/s, ${g.flaps}` : '—'} | ${r.touch ? `${F(r.touch.past)} m, ${F(r.touch.fpm)} fpm` : 'none'} | ${r.stop && r.stop.gs < 0.5 ? `${F(r.stop.left)} m left` : `rolling ${F(r.stop?.gs, 1)} m/s`} | ${F(r.sbMax, 2)} / ${F(r.sbTime)} s / ×${r.sbCount} | ${F(r.nMin, 2)}…${F(r.nMax, 2)} | ${F(r.vsMin, 1)} | ${F(r.overVfe)} / ${F(r.overVle)} | ${[...r.events, ...r.warnings, r.crash].filter(Boolean).join(', ')} |`;
  }
  return `| ${r.id}${r.nav ? ' (NAV)' : ''} | ${CASES[r.name].label} → ${F(r.target.kt)} kt | ${r.tAlt == null ? `never (${F(r.end.alt)} m)` : F(r.tAlt)} | ${r.tSpd == null ? `never (${F(r.end.kt)} kt)` : F(r.tSpd)} | ${F(r.altOver, 1)} m / ${F(r.spdUnder, 1)} kt | ${F(r.stuck)} | ${F(r.nMin, 2)}…${F(r.nMax, 2)} | ${F(r.bankMax, 1)} | ${F(r.sbMax, 2)} / ${F(r.sbTime)} s / ×${r.sbCount} / ${r.sbFlips} | ${F(r.vsMin, 1)} | ${F(r.overVmo)} kt / ${F(r.overMmo, 3)} | ${[r.apOff && `off:${r.apOff}`, ...r.warnings, r.crash].filter(Boolean).join(', ')} |`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), json = args.includes('--json'), trace = args.includes('--trace');
  const ids = args.filter((a) => AIRCRAFT.includes(a)), names = args.filter((a) => a in CASES || ['nav', 'sequence', 'approach'].includes(a));
  const pick = names.length ? names : [...Object.keys(CASES), 'nav', 'sequence', 'approach'];
  const entries = (fighter) => [{ high: 0, fast: 0 }, { high: 0, fast: 80, nm: 7 }, { high: 300, fast: 30 }, { high: 600, fast: 60 }, { high: 1200, fast: 60 },
    ...(fighter ? [{ high: 0, fast: 0, assist: true }, { high: 0, fast: 0, manual: 0.8 }] : [])];
  if (!json) console.log(`flight models: ${FDM}`);
  const rows = [];
  for (const id of ids.length ? ids : AIRCRAFT) {
    const fighter = FIGHTERS.includes(id);
    for (const n of pick) {
      if (n === 'approach') for (const o of entries(fighter)) rows.push(await flyApproach(id, o));
      else if (n === 'sequence') rows.push(await flySequence(id));
      else if (CASES[n] && !CASES[n].kt[fighter ? 0 : 1]) continue;   // (a case of the fighters only)
      else if (n === 'nav') rows.push(await flyCase(id, 'both', { nav: true }));
      else rows.push(await flyCase(id, n));
    }
  }
  if (json) console.log(JSON.stringify(rows.map((r) => ({ ...r, trace: trace ? r.trace : undefined }))));
  else {
    console.log('| aircraft | case | altitude held from (s) | speed held from (s) | overshoot alt / speed | s high and level | load factor | bank ° | speedbrake max / time / deployments / reversals | min V/S m/s | over VMO / MMO | notes |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of rows.filter((x) => x.name in CASES)) console.log(rowOf(r));
    console.log('\n| aircraft | selection | altitude held after (s) | speed held after (s) | speedbrake max / at the end | end mode |\n|---|---|---|---|---|---|');
    for (const r of rows.filter((x) => x.name === 'sequence')) for (const l of r.legs) console.log(`| ${r.id} | ${l.ft} ft, ${l.kt} kt | ${F(l.tAlt)} | ${F(l.tSpd)} | ${F(l.sb, 2)} / ${F(l.sbEnd, 2)} | ${l.mode}${r.apOff ? ` off:${r.apOff}` : ''} |`);
    console.log('\n| aircraft | entry | at 300 m AGL | touchdown | stop | speedbrake | load factor | min V/S m/s | over VFE / VLE kt | notes |\n|---|---|---|---|---|---|---|---|---|---|');
    for (const r of rows.filter((x) => x.name === 'approach')) console.log(rowOf(r));
    if (trace) for (const r of rows) { console.log(`\n${r.id} ${r.name}${r.high != null ? ` +${r.high}` : ''}`); for (const s of r.trace.filter((_, i) => i % 5 === 0)) console.log(JSON.stringify(s, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))); }
  }
}

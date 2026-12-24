// Fixed-wing flight model tests (P1). Run: node tests/fixedwing.test.mjs [aircraftId ...]
// No framework: scripted pilots drive an InputState against fake worlds; prints a PASS/FAIL table per aircraft and a
// "measured vs real" table, exits 1 on failure.
import { readFileSync } from 'node:fs';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { casFromTas, tasFromCas, isa } from '../src/flight/fixedwing-atmosphere.js';
import { turkishDative } from '../src/flight/fixedwing-util.js';
import { runwayEnds, approachGeometry } from '../src/flight/fixedwing-autopilot.js';
import { createInput } from '../src/flight/input.js';
import { makeWeather, normalizeWeather, weatherAdvance } from '../src/flight/weather.js';

const KT = 0.514444, FT = 0.3048, FPM = FT / 60, DEG = 180 / Math.PI, RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ALL = ['a320neo', 'b737', 'f16', 'f22', 'nf5', 'kaan', 'f35', 'f4'];
const only = process.argv.slice(2).filter((a) => ALL.includes(a));
const IDS = only.length ? only : ALL;
const SPECS = {};
for (const id of ALL) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
// one engine and no targets of its own (spec.published.test): the F-16's
const singleJet = id => SPECS[id].category === 'fighter' && SPECS[id].engines === 1 && !SPECS[id].published.test;
const RUNWAYS = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'));

// ---- fake worlds ---------------------------------------------------------------------------------
const ELEV = 4;
// a long straight test runway along -Z from the origin (heading 0), 4000 m x 60 m, plus the real SF runway list
function flatWorld(extra = {}) {
  return {
    runways: RUNWAYS,
    getGroundHeight: () => ELEV,
    isWater: () => false,
    isOnRunway: (x, z) => (Math.abs(x) < 30 && z < 50 && z > -4050) || realRunway(x, z),
    getObstacleHeight: () => -Infinity,
    hitTest: () => null,
    ...extra,
  };
}
const RECTS = [];
for (const apt of RUNWAYS.airports) for (const r of apt.runways) {
  const [a, b] = r.ends; const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  RECTS.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
}
function realRunway(x, z) {
  for (const r of RECTS) {
    const px = x - r.ax, pz = z - r.az, along = px * r.ux + pz * r.uz;
    if (along >= 0 && along <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half) return true;
  }
  return false;
}

// ---- helpers ---------------------------------------------------------------------------------------
const results = {};          // id -> [{ name, ok, detail }]
const measured = {};         // id -> [{ name, value, real }]
function check(id, name, ok, detail = '') { (results[id] ||= []).push({ name, ok: !!ok, detail }); }
function note(id, name, value, real) { (measured[id] ||= []).push({ name, value, real }); }
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
function finite(f) {
  return [f.position.x, f.position.y, f.position.z, f.velocity.x, f.velocity.y, f.velocity.z, f.quaternion.x, f.quaternion.w, f.ias, f.aoa].every(Number.isFinite);
}
/** Run `secs` with frame step dt; pilot(t, f, inp) may change inputs or return false to stop. */
function fly(f, world, inp, secs, dt = 1 / 60, pilot = null) {
  const n = Math.round(secs / dt);
  let t = 0;
  f.step(0, inp, world);          // the model sees the (synced) lever before the pilot acts, like input.js + main.js
  for (let i = 0; i < n; i++) {
    if (pilot && pilot(t, f, inp) === false) break;
    f.step(dt, inp, world);
    t += dt;
    if (f.crashed) break;
  }
  return t;
}
function model(id, contacts) { return createFixedWingModel(SPECS[id], { contacts }); }
const fighter = (id) => SPECS[id].category === 'fighter';
const kt = (ms) => ms / KT;

/** Pitch-attitude pilot: stick from attitude error (deg) and pitch rate. */
function pitchStick(f, target, k = 0.12, kd = 0.12) {
  const q = f.ad.q * DEG;
  return clamp(k * (target - f.pitch) - kd * q, -1, 1);
}
/** Roll pilot toward a bank angle (deg). */
function rollStick(f, target, k = 0.05) { return clamp(k * (target - f.roll) - 0.02 * f.ad.p * DEG, -1, 1); }

/** Scripted takeoff: brakes released at full thrust, rotate at VR toward `pitchTarget`, measure distances. */
function takeoff(id, opts = {}) {
  const spec = SPECS[id];
  const world = flatWorld();
  const f = model(id);
  f.reset({ x: 0, z: 0, heading: 0 }, world, opts.mass ? { mass: opts.mass } : {});
  // standard procedure: run the engines up on the brakes (airliners 50 % → TOGA, fighters MIL), release, then
  // full thrust (fighters: afterburner past the detent)
  const inp = input({ throttle: fighter(id) ? spec.abDetent : 0.5, brake: 1 });
  fly(f, world, inp, 12, 1 / 60, () => { if (f.engines[0].n1 > (fighter(id) ? 0.97 : 0.5)) return false; });
  inp.brake = 0; inp.throttle = 1;
  const res = { crash: null, lof: null, d35: null, vr: f.vSpeeds.vr, maxPitchGround: 0, tailStrike: false, takeoffEvent: null };
  f.on('crash', (e) => { res.crash = e.reason; });
  f.on('takeoff', (e) => { res.takeoffEvent = e; });
  f.on('warning', (e) => { if (e.type === 'tailStrike') res.tailStrike = true; });
  let rotating = false;
  const pt = opts.pitchTarget ?? (fighter(id) ? 12 : 15);
  fly(f, world, inp, 90, 1 / 60, (t, f, inp) => {
    if (!rotating && f.ias >= f.vSpeeds.vr) rotating = true;
    if (rotating) {
      // like a pilot: a firm pull at VR (the ground laws limit the rotation rate), hold ~2.5° below the tail-strike
      // attitude until airborne, then fly the target climb attitude
      if (f.onGround) {
        const lim = fighter(id) ? pt : Math.min(pt, f.tailStrikeDeg - 2.5);
        inp.pitch = f.pitch < lim - 1 ? Math.min(1, inp.pitch + 1.8 / 60) : pitchStick(f, lim, 0.2, 0.1);
      } else inp.pitch = pitchStick(f, pt, 0.12, 0.12);
    }
    if (f.onGround) res.maxPitchGround = Math.max(res.maxPitchGround, f.pitch);
    if (!res.lof && !f.onGround && f.agl > 0.3) res.lof = { d: -f.position.z, ias: f.ias, t };
    if (!res.d35 && f.agl > 35 * FT) res.d35 = { d: -f.position.z, ias: f.ias, t };
    if (res.d35 && t > res.d35.t + 2) return false;
  });
  res.f = f;
  return res;
}


/** Test runway 36 at the origin (threshold z = 0, landing toward -Z), for scripted landings. */
const TEST_RUNWAYS = { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 60, elevation: ELEV,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };

/** Scripted manual approach from 6 km on the 3° path: pilot tracks the glide path, flares, reverses and brakes. */
function manualLanding(id, opts = {}) {
  const spec = SPECS[id];
  const isF = fighter(id);
  const world = flatWorld({ runways: TEST_RUNWAYS });
  const f = model(id);
  const d0 = 6000;
  f.reset({ x: 0, z: d0, heading: 0, altitude: ELEV + (d0 + 300) * Math.tan(3 * RAD), speed: 70 }, world, { approach: true, ...(opts.gearUp ? { gearDown: false } : {}) });
  const res = { td: null, crash: null, spoilers: false, revOk: false, revInAirRefused: false, stopped: false };
  f.command('reverser');
  res.revInAirRefused = f.pp.st.rev === 0 && !f.sys.reverserCmd;
  f.on('touchdown', (e) => { if (!res.td) { res.td = e; res.tdZ = f.position.z; res.tdIas = f.ias; res.tdDist = -f.position.z; } });
  f.on('crash', (e) => { res.crash = e.reason; });
  const inp = input({ throttle: f.throttle });
  const vapp = f.vSpeeds.vapp;
  let thetaBase = f.pitch, thrI = f.throttle, flare = false, revDone = false;
  fly(f, world, inp, 200, 1 / 60, (t, f, inp) => {
    const dt = 1 / 60;
    if (!res.td) {
      const along = f.position.z + 300;            // m before the aim point
      const hgs = ELEV + Math.max(along, 0) * Math.tan(3 * RAD);
      const hw = f.agl;
      let vsT = -Math.hypot(f.velocity.x, f.velocity.z) * Math.tan(3 * RAD) + clamp((hgs - f.altitude) * 0.12, -1.5, 1.5);
      if (hw < (isF ? 10 : 15)) { flare = true; }
      if (flare) vsT = -(0.35 + hw / 3.5);
      // pilot: attitude inner loop, vertical speed outer loop (attitude trimmed by a slow integrator)
      const e = vsT - f.verticalSpeed;
      thetaBase = clamp(thetaBase + e * 0.25 * dt, -8, 14);
      const tht = thetaBase + clamp(e * 1.2, -5, 6);
      inp.pitch = pitchStick(f, tht, 0.12, 0.1);
      inp.roll = rollStick(f, clamp(-f.position.x * 0.3, -10, 10));
      // speed by throttle; idle in the flare
      const se = vapp - f.ias;
      thrI = clamp(thrI + se * 0.004, 0, 1);
      inp.throttle = flare && hw < 6 ? 0 : clamp(thrI + se * 0.05, 0, isF ? spec.abDetent : 1);
    } else {
      // rollout: nose down, idle / reverse, brakes, keep the centerline
      inp.throttle = 0;
      inp.pitch = f.pitch > 1 ? -0.2 : 0;
      inp.roll = 0;
      inp.yaw = clamp(-f.position.x * 0.1 - (f.heading > 180 ? f.heading - 360 : f.heading) * 0.2, -1, 1);
      if (!isF && !revDone && f.onGround) { f.command('reverser'); revDone = true; }
      if (f.sys.reverserCmd && f.pp.st.rev > 0.98) { res.revOk = true; inp.throttle = f.groundSpeed > 35 ? 1 : 0; }
      if (f.spoilers > 0.9) res.spoilers = true;
      inp.brake = t > 0 && f.onGround ? 1 : 0;
      if (f.groundSpeed < 0.5 && f.onGround) { res.stopped = true; return false; }
    }
  });
  if (res.tdZ != null) res.stop = res.tdZ - f.position.z;
  res.f = f;
  return res;
}

/** AIR-SFO-FINAL spawn (9 km from KSFO 28L, 480 m) → autopilot approach, autoland, rollout. */
function autoland(id, opts = {}) {
  const world = flatWorld();
  const f = model(id);
  const rad = (d) => d * Math.PI / 180;
  const start = { x: 1464 + Math.sin(rad(117.4)) * 9000, z: 796 - Math.cos(rad(117.4)) * 9000, heading: rad(297.4), altitude: 480, speed: SPECS[id].spawnSpeed };
  f.reset(start, world);
  const res = { td: null, crash: null, modes: [], stopped: false, lat: NaN, dist: NaN, warnings: [], flareMargin: Infinity };
  f.on('touchdown', (e) => { if (!res.td) res.td = e; });
  f.on('warning', (e) => { if (e.on && !res.td && ['pullUp', 'sinkRate', 'gear', 'stall', 'overspeed', 'bank', 'lowEnergy', 'alphaFloor', 'lowSpeed'].includes(e.type)) res.warnings.push(e.type); });
  f.on('crash', (e) => { res.crash = e.reason; });
  const inp = input({ throttle: f.throttle });
  f.command('autopilot');
  const rw = runwayEnds(RUNWAYS).find((r) => r.name === 'KSFO 28L');
  fly(f, world, inp, 300, 1 / 60, (t, f, inp) => {
    if (f.autopilot.mode && res.modes[res.modes.length - 1] !== f.autopilot.mode) res.modes.push(f.autopilot.mode);
    // flare: the commanded V/S never steeper than the glide path's descent (m/s; > 0 = shallower)
    const st = f.ap.st;
    if (st.phase === 'FLARE' && !res.td) res.flareMargin = Math.min(res.flareMargin, st.vsCmd + Math.hypot(f.velocity.x, f.velocity.z) * st.app.gsTan);
    if (res.td && !f.autopilot.on) { inp.throttle = 0; if (fighter(id)) inp.brake = 1; }  // idle after disconnect (fighters: no autobrake)
    if (res.td && isNaN(res.lat)) { const g = approachGeometry(rw, f.position.x, f.position.z); res.lat = g.lateral; res.dist = g.distThreshold * -1; }
    if (res.td && f.groundSpeed < 1) { res.stopped = true; return false; }
  });
  res.modes = res.modes.map((m) => m.split(' ').pop()).concat(res.modes);
  res.f = f;
  return res;
}

/** Clean, idle, level flight (altitude held by a pilot): mean deceleration in kt/s through kts ± 5 KIAS. */
function levelDecel(id, alt, kts, speedbrake) {
  const spec = SPECS[id];
  const world = flatWorld();
  const f = model(id);
  f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: tasFromCas((kts + 12) * KT, alt) }, world,
    { throttle: 0, gearDown: false, flapIndex: 0, approach: false, verticalSpeed: 0 });
  if (speedbrake) f.command('speedbrake');
  const inp = input({ throttle: 0 });
  let tA = null, tB = null, thetaBase = f.pitch, dh = 0;
  fly(f, world, inp, 120, 1 / 60, (t, f, inp) => {
    const e = clamp((alt - f.altitude) * 0.1, -3, 3) - f.verticalSpeed;
    thetaBase = clamp(thetaBase + e * 0.3 / 60, -5, 25);
    inp.pitch = spec.fcs.law === 'airbus' ? clamp(0.1 * e + (thetaBase - f.pitch) * 0.05, -1, 1) : pitchStick(f, thetaBase + clamp(e, -3, 3), 0.12, 0.1);
    if (tA == null && f.ias <= (kts + 5) * KT) tA = t;
    if (tA != null) dh = Math.max(dh, Math.abs(f.altitude - alt));
    if (f.ias <= (kts - 5) * KT) { tB = t; return false; }
  });
  return { decel: tA != null && tB != null ? 10 / (tB - tA) : NaN, dh, f };
}

/** Clean idle descent, IAS held by pitch: mean vertical speed in ft/min (positive down) over 20–50 s. */
function idleDescent(id, alt, kts, speedbrake) {
  const world = flatWorld();
  const f = model(id);
  f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: tasFromCas(kts * KT, alt) }, world,
    { throttle: 0, gearDown: false, flapIndex: 0, approach: false, verticalSpeed: 0 });
  if (speedbrake) f.command('speedbrake');
  const inp = input({ throttle: 0 });
  let sum = 0, n = 0, err = 0;
  fly(f, world, inp, 50, 1 / 60, (t, f, inp) => {
    inp.pitch = clamp(pitchStick(f, clamp(f.pitch + (f.ias - kts * KT) * 0.5, -25, 20), 0.12, 0.2), -1, 1);
    if (t > 20) { sum += f.verticalSpeed; err = Math.max(err, Math.abs(f.ias / KT - kts)); n++; }
  });
  return { fpm: -sum / Math.max(n, 1) / FPM, err, f };
}

/**
 * The owner's report ("after takeoff I reduced the power, then the screen went dark"): take off at 90 % (fighters MIL)
 * with a keyboard rotation (S held 2.2 s), climb 6 s, gear up, then Z held 3 s (lever to idle) and hands off.
 * recover: null | { at: 'warning' | s after the power cut, nose } = thrust back up (+ nose ≈2° until 1.3 VS1g, then 8°)
 * like the hint says. idle = false: the same takeoff and climb without the power cut.
 */
function idleAfterTakeoff(id, recover = null, secs = 90, idle = true) {
  const spec = SPECS[id], isF = fighter(id);
  const world = flatWorld();
  const f = model(id);
  f.reset({ x: 0, z: 0, heading: 0 }, world);
  const inp = input();
  const dt = 1 / 60;
  let t = 0, tIdle = null;
  const res = { f, inp, world, first: {}, crash: null, cause: '', tCrash: null, minRatio: Infinity, stalled: false, recoveredAt: null };
  f.on('warning', (e) => { if (e.on && tIdle != null && res.first[e.type] == null) res.first[e.type] = t - tIdle; });
  f.on('crash', (e) => { res.crash = e.reason; res.cause = e.cause; res.tCrash = t - (tIdle ?? 0); });
  const step = () => { f.step(dt, inp, world); t += dt; };
  step();
  inp.throttle = isF ? spec.abDetent : 0.9;
  while (f.ias < (isF ? 80 : 75) && t < 60) step();
  for (let i = 0; i < 132; i++) { inp.pitch = Math.min(1, inp.pitch + (isF ? 1.6 : 1.8) * dt); step(); }
  for (let i = 0; i < 18; i++) { inp.pitch = Math.max(0, inp.pitch - 7 * dt); step(); }
  for (let i = 0; i < 360; i++) step();
  f.command('gear');
  for (let i = 0; i < 180; i++) step();
  tIdle = t;
  if (idle) for (let i = 0; i < 180; i++) { inp.throttle = Math.max(0, inp.throttle - 0.45 * dt); step(); }
  for (let i = 0; i < secs * 60 && !f.crashed; i++) {
    const w = f.warnings;
    if (recover && res.recoveredAt == null && (recover.at === 'warning' ? w.lowEnergy || w.lowSpeed || w.stall || w.alphaFloor : t - tIdle >= recover.at)) res.recoveredAt = t - tIdle;
    if (res.recoveredAt != null) {
      inp.throttle = Math.min(isF ? spec.abDetent : 1, inp.throttle + 0.45 * dt);
      if (recover.nose) inp.pitch = pitchStick(f, f.ias < 1.3 * f.vSpeeds.vs1g ? 2 : 8, 0.12, 0.12);
    }
    step();
    if (!f.onGround && f.agl > 3) res.minRatio = Math.min(res.minRatio, f.ias / f.vSpeeds.vs1g);
    if (f.stalled) res.stalled = true;
  }
  return res;
}

// ---- approach pitch handling (fighters) ---------------------------------------------------------------
/** Fake keyboard on the real input module (src/flight/input.js ramps: a tap = small, a hold = full deflection). */
function keyboard(spec) {
  const listeners = {};
  const inp = createInput({ addEventListener: (t, cb) => { (listeners[t] ||= []).push(cb); } });
  inp.setAircraft(spec);
  const ev = (type, code) => { for (const cb of listeners[type] || []) cb({ code, key: '', repeat: false, preventDefault() {}, target: null }); };
  return { input: inp, down: (code) => ev('keydown', code), up: (code) => ev('keyup', code) };
}

/** Trimmed on a 3° descent (clean: level) at `kias`, gear down with the (automatic) landing flaps. */
function approachStart(id, kias, { gear = true, alt = 1500 } = {}) {
  const spec = SPECS[id], world = flatWorld(), f = model(id);
  const speed = tasFromCas(kias * KT, alt);
  f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed }, world, { approach: false, gearDown: gear, flapIndex: gear ? spec.landingFlapIndex : 0,
    verticalSpeed: gear ? -speed * Math.sin(3 * RAD) : 0 });
  return { f, world };
}

/** Pitch-rate reversals (|q| > thr °/s) in rec[i].q between t0 and t1. */
function pitchReversals(rec, t0, t1, thr = 2) {
  let n = 0, last = 0;
  for (const r of rec) if (r.t >= t0 && r.t <= t1 && Math.abs(r.q) > thr) { const s = Math.sign(r.q); if (last && s !== last) n++; last = s; }
  return n;
}

/**
 * Pull key held `hold` s on a 3° approach at `kias` (keyboard ramps of input.js), then released. The free response is
 * measured from the attitude peak (first q zero crossing after the release): damping ratio from the ratio of the next two
 * pitch-rate lobes (r = exp(−πζ/√(1−ζ²))), pitch-rate reversals from 2 s after the release, attitude excursion.
 */
function approachKeyPress(id, kias, hold) {
  const { f, world } = approachStart(id, kias);
  const kb = keyboard(SPECS[id]);
  const inp = input({ throttle: f.throttle });
  const rec = [], dt = 1 / 60, th0 = f.pitch;
  fly(f, world, inp, 16, dt, (t, f, inp) => {
    if (Math.abs(t - 1) < dt / 2) kb.down('KeyS');
    if (Math.abs(t - 1 - hold) < dt / 2) kb.up('KeyS');
    kb.input.update(dt);
    inp.pitch = kb.input.state.pitch;
    rec.push({ t, q: f.ad.q * DEG, th: f.pitch });
  });
  let i = rec.findIndex((r) => r.t >= 1 + hold);
  while (i > 0 && i < rec.length - 1 && rec[i].q * rec[i + 1].q > 0) i++;
  const lobes = [];
  let cur = 0;
  for (const r of rec.slice(i + 1)) {
    if (!cur || Math.sign(r.q) === Math.sign(cur)) { if (Math.abs(r.q) > Math.abs(cur)) cur = r.q; } else { lobes.push(cur); cur = r.q; }
  }
  lobes.push(cur);
  const ratio = lobes.length > 1 && lobes[0] ? Math.abs(lobes[1] / lobes[0]) : 0;
  const d = -Math.log(Math.max(ratio, 1e-9));
  const zeta = ratio > 0 ? d / Math.sqrt(Math.PI * Math.PI + d * d) : 1;
  return { zeta, lobes: lobes.slice(0, 2), rev: pitchReversals(rec, 3 + hold, 16), dTheta: Math.max(...rec.map((r) => r.th)) - th0, crashed: f.crashed };
}

/**
 * Full-stick doublet (0.6 s aft, 0.6 s forward) then hands off: pitch-rate reversals (|q| > 2°/s) 8–22 s — a limit cycle
 * gives ≈ 15 (the F-16 before the fix: ±40°/s), a damped response none; largest |q| in that window.
 */
function pitchDoublet(id, kias, gear) {
  const { f, world } = approachStart(id, kias, { gear, alt: 2500 });
  const inp = input({ throttle: f.throttle });
  const rec = [];
  fly(f, world, inp, 22.2, 1 / 60, (t, f, inp) => { inp.pitch = t >= 1 && t < 1.6 ? 1 : t >= 1.6 && t < 2.2 ? -1 : 0; rec.push({ t, q: f.ad.q * DEG }); });
  return { rev: pitchReversals(rec, 8, 22.2), qMax: Math.max(...rec.filter((r) => r.t > 8).map((r) => Math.abs(r.q))) };
}

/**
 * Keyboard pilot on a 3° approach at VAPP from 5 km, `high` m above the path: pull / push taps of 0.05–0.5 s sized to the
 * vertical-speed error (0.2 s reaction delay, 0.5 s to watch the result), throttle for VAPP, one flare press sized to the
 * sink rate at 7 m, hands off to the touchdown. Approach: attitude spread, pitch-rate reversals per minute.
 */
function keyboardLanding(id, high) {
  const spec = SPECS[id];
  const world = flatWorld({ runways: TEST_RUNWAYS });
  const f = model(id);
  const d0 = 5000, aim = 300;
  f.reset({ x: 0, z: d0, heading: 0, altitude: ELEV + (d0 + aim) * Math.tan(3 * RAD) + high, speed: 70 }, world, { approach: true });
  const kb = keyboard(spec);
  const inp = input({ throttle: f.throttle });
  const res = { td: null, crash: null, dist: NaN };
  f.on('touchdown', (e) => { if (!res.td) { res.td = e; res.dist = -f.position.z; } });
  f.on('crash', (e) => { res.crash = e.reason; });
  const vapp = f.vSpeeds.vapp, seen = [], rec = [];
  let thrI = f.throttle, flare = false, flared = false, key = null, until = 0, next = 0;
  fly(f, world, inp, 200, 1 / 60, (t, f, inp) => {
    if (res.td) { if (key) { kb.up(key); key = null; } kb.input.update(1 / 60); inp.pitch = 0; inp.throttle = 0; inp.brake = 1; return f.groundSpeed > 20; }
    const hgs = ELEV + f.gearHeight + Math.max(f.position.z + aim, 0) * Math.tan(3 * RAD);
    if (f.agl < 7) flare = true;
    const vsT = -Math.hypot(f.velocity.x, f.velocity.z) * Math.tan(3 * RAD) + clamp((hgs - f.position.y) * 0.1, -1.5, 1.5);
    seen.push(vsT - f.verticalSpeed);
    const e = seen.length > 12 ? seen.shift() : seen[0];
    if (!flare) {
      if (!key && t >= next) {
        if (Math.abs(e) > 0.35) { key = e > 0 ? 'KeyS' : 'KeyW'; until = t + clamp(0.05 + 0.14 * Math.abs(e), 0.05, 0.5); kb.down(key); } else next = t + 0.2;
      }
      if (key && t >= until) { kb.up(key); key = null; next = t + 0.5; }
      if (t > 3) rec.push({ t, q: f.ad.q * DEG, th: f.pitch });
    } else if (!flared) {
      if (key) kb.up(key);
      flared = true; key = 'KeyS'; until = t + clamp(-f.verticalSpeed * 0.1, 0.15, 0.8); kb.down(key);
    } else if (key && t >= until) { kb.up(key); key = null; }
    kb.input.update(1 / 60);
    inp.pitch = kb.input.state.pitch;
    inp.roll = rollStick(f, clamp(-f.position.x * 0.3, -10, 10));
    const se = vapp - f.ias;
    thrI = clamp(thrI + se * 0.004, 0, 1);
    inp.throttle = flare && f.agl < 5 ? 0 : clamp(thrI + se * 0.05, 0, spec.abDetent ?? 1);
  });
  const mins = rec.length ? (rec[rec.length - 1].t - rec[0].t) / 60 : 1;
  return { ...res, fpm: res.td ? res.td.verticalSpeed / FPM : NaN, pitchTd: res.td ? res.td.pitch : NaN, vapp: kt(vapp),
    thPP: Math.max(...rec.map((r) => r.th)) - Math.min(...rec.map((r) => r.th)), revMin: pitchReversals(rec, 0, 1e9, 3) / mins };
}

// ======================================================================================================
// 0. module sanity: atmosphere, airspeed conversion, Turkish text
{
  const s = isa(11000);
  const ok = Math.abs(s.T - 216.65) < 0.01 && Math.abs(s.rho - 0.3639) < 0.002 && Math.abs(s.a - 295.07) < 0.1;
  const cas = casFromTas(0.78 * isa(10668).a, 10668) / KT;
  const back = tasFromCas(250 * KT, 3000) / KT;
  check('common', 'ISA (11 km: 216.65 K, 0.364 kg/m³, 295 m/s), CAS/TAS', ok && Math.abs(cas - 268) < 4 && Math.abs(back - 288) < 3,
    `M0.78 @FL350 = ${cas.toFixed(1)} KCAS (real ≈268), 250 KCAS @3 km = ${back.toFixed(1)} KTAS`);
  const d1 = turkishDative('Golden Gate Köprüsü'), d2 = turkishDative('bina'), d3 = turkishDative('Salesforce Kulesi'), d4 = turkishDative('Alcatraz');
  check('common', 'Turkish dative for crash reasons', d1 === "Golden Gate Köprüsü'ne" && d2 === 'binaya' && d3 === "Salesforce Kulesi'ne" && d4 === "Alcatraz'a", `${d1} · ${d2} · ${d3} · ${d4}`);
}

// 0b. input module (fake keyboard target, no DOM)
{
  const listeners = {};
  const target = { addEventListener: (t, cb) => { (listeners[t] ||= []).push(cb); } };
  const key = (type, code, extra = {}) => { for (const cb of listeners[type] || []) cb({ code, key: '', repeat: false, preventDefault() {}, target: null, ...extra }); };
  const inp = createInput(target);
  const acts = [];
  for (const a of ['gear', 'flapsDown', 'flapsUp', 'speedbrake', 'speedbrakeHold', 'speedbrakeRelease', 'reverser', 'canopy', 'lights', 'autopilot', 'camera', 'cameraPrev', 'view', 'lookBack', 'reset', 'pause', 'hud', 'mute', 'help', 'menu', 'map', 'emergency']) inp.on(a, () => acts.push(a));
  inp.setAircraft(SPECS.a320neo);
  // pitch ramps: a short tap is a small input, a long hold reaches full deflection, release returns to 0
  key('keydown', 'KeyS'); inp.update(0.05); const tap = inp.state.pitch;
  for (let i = 0; i < 40; i++) inp.update(0.016);
  const full = inp.state.pitch;
  key('keyup', 'KeyS'); for (let i = 0; i < 20; i++) inp.update(0.016);
  check('common', 'Input: keyboard pitch ramps (tap small, hold full, release to 0)', tap > 0 && tap < 0.15 && full === 1 && inp.state.pitch === 0, `tap ${tap.toFixed(2)}, hold ${full}, released ${inp.state.pitch}`);
  // throttle keys (Mac: X/Z) and presets
  key('keydown', 'KeyX'); for (let i = 0; i < 60; i++) inp.update(1 / 60); key('keyup', 'KeyX');
  const t1 = inp.state.throttle;
  key('keydown', 'Digit0'); key('keyup', 'Digit0');
  check('common', 'Input: throttle lever rate (X 1 s ≈ 0.45) and presets (0 = 100 %)', Math.abs(t1 - 0.45) < 0.02 && inp.state.throttle === 1, `${t1.toFixed(3)} → ${inp.state.throttle}`);
  // analog brakes
  key('keydown', 'Space'); inp.update(0.1); const b1 = inp.state.brake; inp.update(0.1); inp.update(0.1); const b2 = inp.state.brake; key('keyup', 'Space'); inp.update(0.1); inp.update(0.1);
  check('common', 'Input: analog brake ramps (Space / B)', b1 > 0.2 && b1 < 0.6 && b2 === 1 && inp.state.brake === 0, `${b1.toFixed(2)} → ${b2} → ${inp.state.brake}`);
  // fighter afterburner detent
  inp.setAircraft(SPECS.f16);
  key('keydown', 'ShiftLeft'); for (let i = 0; i < 180; i++) inp.update(1 / 60);
  const atDet = inp.state.throttle;
  key('keyup', 'ShiftLeft'); key('keydown', 'ShiftLeft'); for (let i = 0; i < 30; i++) inp.update(1 / 60); key('keyup', 'ShiftLeft');
  const inAB = inp.state.throttle;
  key('keydown', 'KeyZ'); for (let i = 0; i < 60; i++) inp.update(1 / 60); key('keyup', 'KeyZ');   // Z: throttle down on every platform (Ctrl only on macOS)
  const backDet = inp.state.throttle;
  check('common', 'Input: fighter AB detent (stops at MIL, fresh press enters AB, stops again coming back)', atDet === SPECS.f16.abDetent && inAB > atDet + 0.05 && backDet === SPECS.f16.abDetent,
    `MIL ${atDet}, AB ${inAB.toFixed(3)}, back ${backDet}`);
  // actions + momentary speedbrake + model throttle sync
  acts.length = 0;
  for (const c of ['KeyG', 'KeyF', 'KeyV', 'KeyN', 'KeyU', 'KeyL', 'KeyO', 'KeyC', 'Comma', 'KeyT', 'KeyY', 'KeyR', 'KeyP', 'KeyH', 'KeyM', 'F1', 'Tab', 'KeyJ', 'KeyI']) { key('keydown', c); key('keyup', c); }
  key('keydown', 'KeyK'); for (let i = 0; i < 40; i++) inp.update(1 / 60); key('keyup', 'KeyK');
  const all = ['gear', 'flapsDown', 'flapsUp', 'reverser', 'canopy', 'lights', 'autopilot', 'camera', 'cameraPrev', 'view', 'lookBack', 'reset', 'pause', 'hud', 'mute', 'help', 'menu', 'map', 'emergency'];
  const speedbrake = acts.filter(a => a.startsWith('speedbrake')).join(',');
  globalThis.__game = { flight: { pendingThrottle: 0.37 } };
  inp.update(0.016);
  const synced = inp.state.throttle === 0.37 && globalThis.__game.flight.pendingThrottle === null;
  delete globalThis.__game;
  key('keydown', 'KeyS', { metaKey: true }); inp.update(0.1); const cmd = inp.state.pitch;
  check('common', 'Input: every action bound, held K = momentary speedbrake, model throttle sync, Cmd ignored', all.every((a) => acts.includes(a)) && speedbrake === 'speedbrake,speedbrakeHold,speedbrakeRelease' && synced && cmd === 0,
    `missing ${all.filter((a) => !acts.includes(a)).join(',') || 'none'}, ${speedbrake}, sync ${synced}`);
  inp.setAircraft((await import('../src/aircraft/uh60/spec.js')).default);
  check('common', 'Input: helicopter mode (collective labels, no AB detent)', inp.afterburnerDetent === null && inp.bindings.some((b) => /Kolektif/.test(b.label)) && inp.bindings.some((b) => /Askıda tut/.test(b.label)), `${inp.bindings.length} bindings`);
}

for (const id of IDS) {
  const spec = SPECS[id];
  const isF = fighter(id);
  const world = flatWorld();
  const TGT = (spec.published && spec.published.test) || null;   // per-aircraft targets (NF-5, F-4, F-35); F-16 / F-22 below

  // ---------------------------------------------------------------------------------------------- 1 parked
  {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0.7 }, world);
    const p0 = f.position.clone();
    let maxV = 0, maxDy = 0;
    const inp = input();
    fly(f, world, inp, 20, 1 / 60, () => { maxV = Math.max(maxV, f.velocity.length()); maxDy = Math.max(maxDy, Math.abs(f.position.y - p0.y)); });
    const drift = f.position.distanceTo(p0);
    check(id, 'Parked 20 s (idle, parking brake): perfectly still', !f.crashed && f.onGround && drift < 0.01 && maxDy < 0.01 && maxV < 0.02,
      `drift ${drift.toExponential(1)} m, dy ${maxDy.toExponential(1)}, |v| ${maxV.toExponential(1)}`);
    // releasing the brake at idle: airliners stay put (breakaway), fighters may creep slowly
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0 }, world, { parkingBrake: false });
    fly(g, world, input(), 10);
    check(id, 'Idle, brakes off 10 s: no runaway', g.groundSpeed < (isF ? 5 : 1.5) && !g.crashed, `ground speed ${g.groundSpeed.toFixed(2)} m/s`);
  }

  // ---------------------------------------------------------------------------------------------- 2 engines
  {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0 }, world);
    const inp = input({ throttle: isF ? spec.abDetent : 1, brake: 1 });
    let t95 = null;
    const tMax = () => f.pp.st.tmil * spec.engines;
    fly(f, world, inp, 15, 1 / 60, (t) => { if (t95 == null && t > 0 && f.pp.st.thrust >= 0.95 * tMax()) t95 = t; });
    const range = isF ? [2.5, 5] : [4.5, 7.5];
    note(id, isF ? 'Spool idle → 95 % MIL thrust' : 'Spool idle → 95 % TOGA thrust', `${t95?.toFixed(1)} s`, isF ? '~3–4 s' : '~5–7 s');
    check(id, `Engine spool-up idle → 95 % thrust in ${range[0]}–${range[1]} s`, t95 != null && t95 >= range[0] && t95 <= range[1], `${t95?.toFixed(2)} s, N1 ${f.engines[0].n1.toFixed(3)}`);
    const staticT = f.pp.st.thrust / spec.engines;
    // (× the lapse table's static entry: 1, below it where the table carries the installation losses, F-4)
    const dry0 = spec.engine.thrust * spec.engine.dry.v[0][0];
    check(id, 'Static max dry thrust per engine = spec', Math.abs(staticT - dry0) / dry0 < 0.03, `${(staticT / 1000).toFixed(1)} kN`);
    if (isF) {
      inp.throttle = 1;
      let abEv = false; f.on('afterburner', (e) => { if (e.on) abEv = true; });
      fly(f, world, inp, 4);
      const tAB = f.pp.st.thrust / spec.engines;
      note(id, 'Max AB static thrust / engine', `${(tAB / 1000).toFixed(1)} kN`, `${(spec.engine.thrustAB / 1000).toFixed(0)} kN`);
      check(id, 'Afterburner above the detent: full AB thrust + event', abEv && Math.abs(tAB - spec.engine.thrustAB * spec.engine.wet.v[0][0]) / spec.engine.thrustAB < 0.03 && f.engines[0].afterburner > 0.99,
        `${(tAB / 1000).toFixed(1)} kN, ab ${f.engines[0].afterburner.toFixed(2)}, nozzle ${f.engines[0].nozzle.toFixed(2)}`);
    }
  }

  // ---------------------------------------------------------------------------------------------- 3 takeoff
  {
    const runs = isF ? [['typical', takeoff(id)]] : [['MTOW', takeoff(id, { mass: spec.mass.mtow })], ['typical', takeoff(id)]];
    for (const [label, r] of runs) {
      const ok = !r.crash && r.lof && r.d35;
      const lofKt = r.lof ? kt(r.lof.ias) : NaN, vrKt = kt(r.vr);
      if (!isF) {
        const fact = r.d35 ? r.d35.d * 1.15 : NaN;
        note(id, `Takeoff ${label}: ground roll / to 35 ft (×1.15)`, `${r.lof?.d.toFixed(0)} / ${r.d35?.d.toFixed(0)} (${fact.toFixed(0)}) m`,
          label === 'MTOW' ? (id === 'a320neo' ? 'TOD ≈1.9–2.1 km' : 'TOD ≈2.3–2.6 km') : 'shorter');
        note(id, `Takeoff ${label}: VR / VLOF`, `${vrKt.toFixed(0)} / ${lofKt.toFixed(0)} kt`, label === 'MTOW' ? (id === 'a320neo' ? 'VR≈150, VLOF≈158' : 'VR≈158, VLOF≈165') : '');
        // published TOFL is the one-engine-out balanced field length, the all-engine ×1.15 distance is a little shorter
        const pub = spec.published.takeoffDistanceMTOW;
        const range = label === 'MTOW' ? [pub[0] * 0.9, pub[1] * 1.02] : [900, pub[0] * 0.85];
        check(id, `Takeoff ${label}: factored distance to 35 ft in ${range[0]}–${range[1]} m`, ok && fact >= range[0] && fact <= range[1], `${fact.toFixed(0)} m ${r.crash || ''}`);
        check(id, `Takeoff ${label}: liftoff IAS VR+2…VR+20 kt, no tail strike`, ok && lofKt >= vrKt + 2 && lofKt <= vrKt + 20 && !r.tailStrike && r.maxPitchGround < spec.structure.tail.strikeDeg,
          `VR ${vrKt.toFixed(0)} kt, VLOF ${lofKt.toFixed(0)} kt, max pitch on ground ${r.maxPitchGround.toFixed(1)}°`);
      } else {
        note(id, 'Takeoff (max AB): ground roll / to 35 ft', `${r.lof?.d.toFixed(0)} / ${r.d35?.d.toFixed(0)} m`, TGT ? `roll ≈${(spec.published.takeoffRollAB ?? TGT.takeoffRoll).join('–')} m` : singleJet(id) ? 'roll ≈450–600 m' : 'roll ≈300–450 m');
        note(id, 'Takeoff: VR / VLOF', `${vrKt.toFixed(0)} / ${lofKt.toFixed(0)} kt`, TGT ? TGT.vr : singleJet(id) ? '≈140 / 160–170' : '≈125 / 145–155');
        const range = TGT ? TGT.takeoffRoll : singleJet(id) ? [350, 600] : [250, 500];
        check(id, `Takeoff with AB: ground roll ${range[0]}–${range[1]} m`, ok && r.lof.d >= range[0] && r.lof.d <= range[1], `${r.lof?.d.toFixed(0)} m, 35 ft at ${r.d35?.d.toFixed(0)} m ${r.crash || ''}`);
        check(id, 'Takeoff: liftoff IAS VR+5…VR+40 kt', ok && lofKt >= vrKt + 5 && lofKt <= vrKt + 40, `VR ${vrKt.toFixed(0)}, VLOF ${lofKt.toFixed(0)} kt`);
      }
      check(id, `Takeoff ${label}: 'takeoff' event`, !!r.takeoffEvent, r.takeoffEvent ? `at ${kt(r.takeoffEvent.ias).toFixed(0)} KIAS` : 'none');
    }
  }

  // ---------------------------------------------------------------------------------------------- 4 climb
  {
    const f = model(id);
    if (!isF) {
      // clean climb at 250 KIAS through 3,000 m with max climb thrust (speed held by pitch)
      const alt = 2500;
      f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: tasFromCas(250 * KT, alt) }, world, { throttle: 1 });
      const inp = input({ throttle: 1 });
      let vs = [];
      fly(f, world, inp, 90, 1 / 60, (t, f, inp) => {
        const e = (f.ias - 250 * KT);                 // too fast → pitch up
        inp.pitch = clamp(pitchStick(f, clamp(f.pitch + e * 0.5, -5, 20), 0.12, 0.2), -1, 1);
        if (t > 40) vs.push(f.verticalSpeed);
      });
      const v = vs.reduce((a, b) => a + b, 0) / Math.max(vs.length, 1);
      note(id, 'Climb 250 KIAS @ ~3 km, max thrust, 65 t', `${(v / FPM).toFixed(0)} ft/min`, '≈2,000–3,500 ft/min');
      check(id, 'Climb rate at 250 KIAS / 3 km: 1,800–4,000 ft/min', v / FPM > 1800 && v / FPM < 4000 && !f.crashed, `${(v / FPM).toFixed(0)} fpm, IAS ${kt(f.ias).toFixed(0)} kt`);
      if (id === 'b737') {   // crew manual (737-800W, CFM56-7B26, PI.10.46): maximum climb thrust, 280 kt, at 10,000 ft; it was a third faster
        for (const [mass, want] of [[60000, 3600], [70000, 3000]]) {
          const g = model(id), gi = input({ throttle: 1 }), rate = []; let want0 = NaN, last = 0;
          g.reset({ x: 0, z: 0, heading: 0, altitude: 1800, speed: tasFromCas(280 * KT, 1800) }, world, { throttle: 1, mass });
          fly(g, world, gi, 120, 1 / 60, (t, m, k) => {   // (the pilot trims the attitude until the speed stands)
            const e = m.ias - 280 * KT;
            want0 = clamp((Number.isNaN(want0) ? m.pitch : want0) + 0.05 * (0.02 * e + 15 * (e - last)), -3, 20); last = e;
            k.pitch = clamp(0.14 * (want0 - m.pitch) - 0.14 * m.ad.q * 180 / Math.PI, -1, 1);
            if (m.altitude > 2850 && m.altitude < 3250) rate.push(m.verticalSpeed / FPM);
          });
          const r = rate.reduce((a, b) => a + b, 0) / Math.max(rate.length, 1);
          check(id, `Climb at 280 kt through 10,000 ft, ${mass / 1000} t: ${want} ft/min ± 8 % (crew manual)`, Math.abs(r / want - 1) < 0.08, `${r.toFixed(0)} fpm`);
        }
      }
    } else {
      // specific excess power at sea level, 450 KIAS, max AB (steady climb rate at constant speed)
      f.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 450 * KT }, world, { throttle: 1 });
      const inp = input({ throttle: 1 });
      fly(f, world, inp, 6);
      const m = f.mass, V = f.airspeed;
      const T = f.pp.st.thrust, D = f.ad.qbar * spec.wingArea * f.cd.CD;
      const ps = ((T - D) * V) / (m * 9.80665);
      note(id, 'Climb (Ps) SL 450 KIAS max AB', `${(ps / FPM).toFixed(0)} ft/min`, TGT ? TGT.psNote : singleJet(id) ? '≈50,000 ft/min' : '> 50,000 ft/min');
      const [p0, p1] = TGT ? TGT.psSL : [40000, 75000];
      check(id, `Sea-level excess power (max AB, 450 kt) ${p0.toLocaleString('en')}–${p1.toLocaleString('en')} ft/min`, ps / FPM > p0 && ps / FPM < p1, `Ps ${ps.toFixed(0)} m/s`);
    }
  }

  // ---------------------------------------------------------------------------------------------- 5 cruise / max speed
  if (!isF) {
    // cruise M0.78 at FL350 on autopilot: fuel flow, thrust margin
    const h = spec.cruiseAltitude, M = spec.cruiseMach;
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: M * isa(h).a }, world);
    const inp = input({ throttle: f.throttle });
    f.command('autopilot');
    fly(f, world, inp, 120);
    const ff = f.pp.st.fuelFlow * 3600;
    note(id, `Cruise M${M} FL350 (65 t): fuel flow / N1`, `${ff.toFixed(0)} kg/h / ${(f.engines[0].n1 * 100).toFixed(1)} %`, id === 'a320neo' ? '≈2,100–2,400 kg/h' : '≈2,300–2,600 kg/h');
    note(id, `Cruise M${M} FL350: IAS / L/D`, `${kt(f.ias).toFixed(0)} kt / ${(f._CLtotal(f.ad.alpha) / f.cd.CD).toFixed(1)}`, '≈268 kt / 16–18');
    check(id, 'Cruise FL350 on AP: altitude ±15 m, Mach ±0.01, fuel flow 1,800–2,900 kg/h', f.autopilot.on && Math.abs(f.altitude - h) < 15 && Math.abs(f.mach - M) < 0.01 && ff > 1800 && ff < 2900,
      `alt ${f.altitude.toFixed(0)} m, M${f.mach.toFixed(3)}, ${ff.toFixed(0)} kg/h, mode ${f.autopilot.mode}`);
    // max level speed with max thrust at FL350
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0, altitude: h, speed: 0.8 * isa(h).a }, world, { throttle: 1 });
    const inp2 = input({ throttle: 1 });
    let warn = false, maxM = 0; g.on('warning', (e) => { if (e.type === 'overspeed' && e.on) warn = true; });
    fly(g, world, inp2, 400, 1 / 60, () => { maxM = Math.max(maxM, g.mach); });
    note(id, 'Max Mach FL350, max climb thrust', `M${maxM.toFixed(3)}`, spec.fcs.law === 'airbus' ? 'MMO 0.82 (protection +0.01…0.02)' : 'MMO 0.82 (drag rise ≈0.84–0.86)');
    if (spec.fcs.law === 'airbus') {
      // normal law high-speed protection pitches the aircraft up before the drag rise stops it
      check(id, 'Max thrust at FL350: overspeed warning, protection keeps M ≤ MMO+0.025 (pitches up)', warn && maxM > spec.limits.mmo && maxM <= spec.limits.mmo + 0.025, `max M${maxM.toFixed(3)}, end alt ${g.altitude.toFixed(0)} m, warning ${warn}`);
    } else check(id, 'Max level speed FL350: M0.82–0.87 (above MMO → overspeed warning)', g.mach > 0.82 && g.mach < 0.87 && warn && Math.abs(g.altitude - h) < 60, `M${g.mach.toFixed(3)}, warning ${warn}`);
    // VMO: idle, nose-down dive. A320: high-speed protection; 737: overspeed clacker only
    const d = model(id);
    d.reset({ x: 0, z: 0, heading: 0, altitude: 6000, speed: tasFromCas(300 * KT, 6000) }, world, { throttle: 0 });
    const inp3 = input({ throttle: 0 });
    let maxIas = 0, ow = false;
    d.on('warning', (e) => { if (e.type === 'overspeed' && e.on) ow = true; });
    fly(d, world, inp3, 60, 1 / 60, (t, d, inp) => {
      inp.pitch = spec.fcs.law === 'airbus' ? -1 : pitchStick(d, -10);
      maxIas = Math.max(maxIas, d.ias);
      if (d.altitude < 1500) return false;
    });
    const vmo = spec.limits.vmo;
    if (spec.fcs.law === 'airbus') {
      note(id, 'Full-forward-stick dive (idle): max IAS', `${kt(maxIas).toFixed(0)} kt`, 'VMO 350 kt, protection ≈ VMO+16');
      check(id, 'High-speed protection: full forward stick, IAS < VMO+20 kt, overspeed warning', maxIas < vmo + 20 * KT && ow, `max ${kt(maxIas).toFixed(0)} kt`);
    } else {
      note(id, '-10° dive (idle): max IAS', `${kt(maxIas).toFixed(0)} kt`, 'VMO 340 kt');
      check(id, 'Dive past VMO: overspeed warning fires', ow && maxIas > vmo, `max ${kt(maxIas).toFixed(0)} kt`);
    }
  } else {
    // max speed at altitude (max AB) and at sea level; F-22 supercruise in MIL
    const runMax = (alt, lever, M0, secs) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: M0 * isa(alt).a }, world, { fuel: spec.mass.fuelCapacity, throttle: lever });
      const inp = input({ throttle: lever });
      let prev = f.mach, t0 = 0;
      fly(f, world, inp, secs, 1 / 30, (t, f) => {
        if (t - t0 > 10) { if (Math.abs(f.mach - prev) < 0.002) return false; prev = f.mach; t0 = t; }
      });
      return f;
    };
    const hAlt = TGT ? 11000 : 12000;   // (the F-5's published figure: 36,000 ft)
    const hi = runMax(hAlt, 1, TGT ? 1.2 : 1.4, 600);
    note(id, `Max Mach @ ${hAlt / 1000} km (max AB)`, `M${hi.mach.toFixed(2)}`, TGT ? TGT.maxMachHiNote : singleJet(id) ? 'M2.05' : `M${spec.published?.maxMach ?? 2.25}`);
    const top = spec.published?.maxMach;
    const target = TGT ? TGT.maxMachHi : singleJet(id) ? [1.9, 2.2] : top ? [+(top - 0.15).toFixed(2), +(top + 0.15).toFixed(2)] : [2.1, 2.4];
    check(id, `Max Mach at ${hAlt / 1000} km with AB ${target[0]}–${target[1]} (level, stick free)`, hi.mach > target[0] && hi.mach < target[1] && Math.abs(hi.altitude - hAlt) < 150, `M${hi.mach.toFixed(3)}, alt ${hi.altitude.toFixed(0)}`);
    const sl = runMax(300, 1, 0.95, 300);
    note(id, 'Max Mach @ sea level (max AB)', `M${sl.mach.toFixed(2)} (${kt(sl.ias).toFixed(0)} KIAS)`, TGT ? TGT.maxMachSLNote : singleJet(id) ? '≈M1.2 (800 KIAS)' : '≈M1.2+');
    const slR = TGT ? TGT.maxMachSL : [1.1, singleJet(id) ? 1.35 : 1.4];
    check(id, `Max Mach at sea level ${slR[0]}–${slR[1]}`, sl.mach > slR[0] && sl.mach < slR[1], `M${sl.mach.toFixed(3)}`);
    const sc = runMax(12000, spec.abDetent, 0.95, 900);
    note(id, 'Max Mach @ 12 km in MIL (no AB)', `M${sc.mach.toFixed(2)}`, spec.supercruiseMach ? 'game target ≥ M1.5' : '≈M1.1 (no supercruise)');
    if (spec.supercruiseMach) check(id, 'Supercruise: from M0.95 accelerates to M ≥ 1.5 at 12 km without afterburner', sc.mach >= 1.5 && sc.engines[0].afterburner === 0, `M${sc.mach.toFixed(3)}`);
    else check(id, 'No real supercruise: MIL power at 12 km from M0.95 stays below M1.15', sc.mach < 1.15, `M${sc.mach.toFixed(3)}`);
    // overspeed warning past VMO / MMO
    let ow = false;
    const o = model(id);
    o.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: spec.limits.vmo * 1.02 }, world, { throttle: 1 });
    o.on('warning', (e) => { if (e.type === 'overspeed' && e.on) ow = true; });
    fly(o, world, input({ throttle: 1 }), 2);
    check(id, 'Overspeed warning above VMO', ow, `${kt(o.ias).toFixed(0)} KIAS`);
  }


  // ---------------------------------------------------------------------------------------------- 6 stall speeds
  if (!isF) {
    const pub = spec.published.stallSpeedsKt;
    const massRef = pub.mass;
    for (const [label, vsPub] of Object.entries(pub)) {
      if (label === 'mass') continue;
      const idx = spec.flapDetents.findIndex((d) => d.label === label);
      const f = model(id);
      const h0 = 3000;
      f.reset({ x: 0, z: 0, heading: 0, altitude: h0, speed: tasFromCas(vsPub * 1.35 * KT, h0) }, world,
        { flapIndex: idx, gearDown: false, throttle: 0, mass: massRef, approach: false });
      const inp = input({ throttle: 0 });
      let minIas = Infinity, stallIas = null, shakerIas = null, floor = false, thetaBase = f.pitch;
      fly(f, world, inp, 150, 1 / 60, (t, f, inp) => {
        // pilot: hold altitude (attitude inner loop, vertical speed outer loop) while the speed bleeds off at idle
        const vsT = clamp((h0 - f.altitude) * 0.1, -3, 3);
        const e = vsT - f.verticalSpeed;
        thetaBase = clamp(thetaBase + e * 0.3 / 60, -5, 25);
        inp.pitch = spec.fcs.law === 'airbus' ? clamp(0.1 * e + (thetaBase - f.pitch) * 0.05, -1, 1) : pitchStick(f, thetaBase + clamp(e, -3, 3), 0.12, 0.1);
        if (!stallIas && f.stalled) stallIas = f.ias;
        if (!shakerIas && f.warnings.stall) shakerIas = f.ias;
        if (f.fcs.st.alphaFloor) floor = true;
        if (!floor && !stallIas) minIas = Math.min(minIas, f.ias);
        if (stallIas && t > 5) return false;
        if (floor) return false;
      });
      if (spec.fcs.law === 'airbus') {
        const r = kt(minIas) / vsPub;
        note(id, `Min speed CONF ${label} (α max, ${massRef / 1000} t)`, `${kt(minIas).toFixed(0)} kt (×${r.toFixed(2)} VS1g)`, `VS1g ${vsPub} kt`);
        check(id, `CONF ${label}: normal law holds α ≤ α max, min speed 0.97–1.12 × VS1g, alpha floor`, !f.stalled && r > 0.97 && r < 1.12 && floor,
          `min ${kt(minIas).toFixed(1)} kt vs VS1g ${vsPub}, α floor ${floor}`);
      } else {
        const v = stallIas ? kt(stallIas) : NaN;
        note(id, `Stall flaps ${label} (${massRef / 1000} t, 1 kt/s)`, `${v.toFixed(0)} kt (shaker ${kt(shakerIas ?? NaN).toFixed(0)})`, `VS1g ${vsPub} kt`);
        check(id, `Flaps ${label}: stalls at 0.93–1.07 × VS1g, stick shaker ≥ 3 kt before`, stallIas && v / vsPub > 0.93 && v / vsPub < 1.07 && shakerIas && kt(shakerIas) >= v + 3,
          `stall ${v.toFixed(1)} kt (VS1g ${vsPub}), shaker ${kt(shakerIas ?? NaN).toFixed(1)} kt`);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------- 7 control laws
  if (isF) {
    // g limits at 450 kt, AoA limit at low speed, roll rate
    const gRun = (stick, secs) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: 4000, speed: tasFromCas(450 * KT, 4000) }, world, { throttle: 1 });
      const inp = input({ throttle: 1 });
      let gMax = -99, gMin = 99, aMax = 0;
      fly(f, world, inp, secs, 1 / 60, (t, f, inp) => {
        inp.pitch = clamp(t * 1.8, 0, 1) * stick;
        gMax = Math.max(gMax, f.gForce); gMin = Math.min(gMin, f.gForce); aMax = Math.max(aMax, f.aoa);
      });
      return { gMax, gMin, aMax, f };
    };
    const up = gRun(1, 4), dn = gRun(-1, 3);
    const nX = spec.fcs.nMax, gLo = nX - 0.5, gHi = nX + 0.4;
    note(id, 'Full aft stick @450 KIAS: peak g', up.gMax.toFixed(2), `+${nX} g limit`);
    note(id, 'Full forward stick @450 KIAS: min g', dn.gMin.toFixed(2), `−${-spec.fcs.nMin} g limit`);
    const nN = spec.fcs.nMin;
    check(id, `FLCS g limiter: full aft ${gLo}–${gHi} g, full forward ${(nN + 0.4).toFixed(1)}…${(nN - 0.3).toFixed(1)} g`, up.gMax > gLo && up.gMax < gHi && dn.gMin < nN + 0.4 && dn.gMin > nN - 0.3, `+${up.gMax.toFixed(2)} / ${dn.gMin.toFixed(2)} g`);
    // low speed, full aft
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 5000, speed: tasFromCas(180 * KT, 5000) }, world, { throttle: 1 });
    const inp = input({ throttle: 1 });
    let aMax = 0, tvcMax = 0, crashed = false;
    let rateMax = 0;
    fly(f, world, inp, 8, 1 / 60, (t, f, inp) => { inp.pitch = 1; aMax = Math.max(aMax, f.aoa); tvcMax = Math.max(tvcMax, Math.abs(f.tvc.pitch)); });
    // release: the FBW recovers (no departure / spin), the jet unloads and accelerates
    fly(f, world, inp, TGT ? TGT.releaseSecs : singleJet(id) ? 4 : 15, 1 / 60, (t, f, inp) => { inp.pitch = 0; rateMax = Math.max(rateMax, Math.abs(f.ad.r) * DEG, Math.abs(f.ad.p) * DEG); });
    const aEnd = f.aoa;
    if (TGT) {
      // no limiter in the real F-5, 50° in the F-35: past half stick the law drives the wing beyond the stall, up to alphaLimit
      const aL = spec.fcs.alphaLimit;
      note(id, 'Full aft stick @180 KIAS: max AoA', `${aMax.toFixed(1)}°`, `stall ≈${(f.lp.alphaStall * DEG).toFixed(0)}°, cap ${aL}°`);
      check(id, `Full aft at low speed: beyond the stall, ≤ ${aL + 1.5}°, no departure, recovers after release`, aMax > f.lp.alphaStall * DEG && aMax < aL + 1.5 && aEnd < 15 && rateMax < 60 && !f.crashed,
        `max α ${aMax.toFixed(1)}°, ${TGT.releaseSecs} s after release ${aEnd.toFixed(1)}°, max yaw/roll rate ${rateMax.toFixed(1)}°/s`);
    } else if (singleJet(id)) {
      note(id, 'Full aft stick @180 KIAS: max AoA', `${aMax.toFixed(1)}°`, 'AoA limiter 25°');
      check(id, 'AoA limiter: full aft at low speed stays ≤ 26.5°, unloads when released', aMax > 20 && aMax < 26.5 && aEnd < 21 && !f.crashed, `max α ${aMax.toFixed(1)}°, 4 s after release ${aEnd.toFixed(1)}°`);
    } else if (!spec.fcs.tvc) {
      // twin jet without thrust vectoring: the limiter holds, and hands off the jet leaves the high-drag range
      const aL = spec.fcs.alphaLimit, back = aL - spec.fcs.alphaHoldMargin;
      note(id, 'Full aft stick @180 KIAS: max AoA', `${aMax.toFixed(1)}°`, `limiter ${aL}°`);
      check(id, `High AoA without thrust vectoring: ≥ ${aL - 8}° reached, ≤ ${aL}°, no departure, back to ${back}° after release`, aMax >= aL - 8 && aMax <= aL && tvcMax === 0 && aEnd < back + 1 && rateMax < 30 && !f.crashed,
        `max α ${aMax.toFixed(1)}°, α 15 s after release ${aEnd.toFixed(1)}°, max yaw/roll rate ${rateMax.toFixed(1)}°/s`);
    } else {
      note(id, 'Full aft stick @180 KIAS: max AoA / TVC', `${aMax.toFixed(1)}° / ${(tvcMax * 20).toFixed(0)}°`, 'controllable to ~60°, TVC ±20°');
      check(id, 'High AoA with thrust vectoring: ≥ 45° reached, ≤ 62°, no departure, recovers after release', aMax >= 45 && aMax <= 62 && tvcMax > 0.3 && aEnd < 20 && rateMax < 30 && !f.crashed,
        `max α ${aMax.toFixed(1)}°, TVC ${(tvcMax * 20).toFixed(0)}°, α 15 s after release ${aEnd.toFixed(1)}°, max yaw/roll rate ${rateMax.toFixed(1)}°/s`);
    }
    // loaded turn at full throttle (staging report: bank right, pull fully, the jet stalls): 60° bank held, the stick
    // ramped to `stick` over `ramp` s and held for 20 s. The g command alone (stick ≤ half) stays below the stall on
    // every fighter; full aft: the F-16 limiter holds 25°, the NF-5 (no real limiter) stalls with the warning first
    const turn = (stick, kts, ramp = 0, secs = 20, turbulence = null) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(kts * KT, 3000) }, world, { throttle: 1, gearDown: false, flapIndex: 0, verticalSpeed: 0 });
      if (turbulence) f.setWeather({ turbulence });
      const inp = input({ throttle: 1 });
      const o = { stalled: 0, warn: 0, warnT: null, stallT: null, rel: -99, flips: 0, bankLo: 999, bankHi: -999, f };
      let was = false;
      // the held bank and pull make a climbing turn (the speed bleeds); the run ends where the nose passes 75° (over
      // the top the bank is no longer a 60° turn), the bank is checked over the run
      fly(f, world, inp, 2 + secs, 1 / 60, (t, f, inp) => {
        if (f.pitch > 75) return false;
        if (t > 4) { o.bankLo = Math.min(o.bankLo, f.roll); o.bankHi = Math.max(o.bankHi, f.roll); }
        inp.roll = clamp(0.05 * (60 - f.roll) - 0.02 * f.ad.p * DEG, -1, 1);
        inp.pitch = t < 2 ? 0 : ramp ? Math.min(stick, ((t - 2) / ramp) * stick) : stick;
        if (f.stalled) { o.stalled++; if (o.stallT == null) o.stallT = t; }
        if (f.warnings.stall) { o.warn++; if (o.warnT == null) o.warnT = t; }
        if (f.warnings.stall !== was) { o.flips++; was = f.warnings.stall; }
        o.rel = Math.max(o.rel, (f.ad.alpha - f.lp.alphaStall) * DEG);
      });
      return o;
    };
    {
      const runs = [[0.3, 160], [0.3, 250], [0.5, 160], [0.5, 250], [0.5, 300], [0.6, 250]].map(([s, k]) => ({ s, k, ...turn(s, k) }));
      const bad = runs.filter((r) => r.stalled || r.warn || r.bankLo < 50 || r.bankHi > 85);
      check(id, 'Loaded turn, full throttle, 60° bank (50–85° flown), stick 0.3 / 0.5 / 0.6 for 20 s @160–300 KIAS: never stalled, no stall warning',
        !bad.length, runs.map((r) => `${r.s}@${r.k}: α−αs ${r.rel.toFixed(1)}°, bank ${r.bankLo.toFixed(0)}–${r.bankHi.toFixed(0)}°${r.stalled ? ' STALL' : ''}${r.warn ? ' WARN' : ''}`).join(', '));
    }
    if (singleJet(id)) {
      const runs = [200, 250, 350].map((k) => ({ k, ...turn(1, k) }));
      check(id, 'Loaded turn, full throttle, 60° bank, full aft for 20 s @200 / 250 / 350 KIAS: the limiter keeps it out of the stall',
        runs.every((r) => !r.stalled && !r.warn && r.rel < -4), runs.map((r) => `${r.k}: α−αs ${r.rel.toFixed(1)}°`).join(', '));
      // alternate flaps down at 13 km, M0.95 (the stall AoA drops to ≈ 28.8°): full aft still commands the 25° limiter
      // (no cap below the stall without fcs.alphaCapMargin)
      const fl = model(id);
      fl.reset({ x: 0, z: 0, heading: 0, altitude: 13000, speed: tasFromCas(277 * KT, 13000) }, world, { throttle: 1, gearDown: false, flapIndex: 1, verticalSpeed: 0 });
      fl.command('flapsDown');
      const fi = input({ throttle: 1 });
      let lo = Infinity, stall0 = 0;
      fly(fl, world, fi, 1, 1 / 60, (t, f, inp) => { inp.pitch = 1; if (t > 0.33) { lo = Math.min(lo, f.fcs.st.aCmd * DEG); stall0 = f.lp.alphaStall * DEG; } });
      check(id, 'Alternate flaps, 13 km, M0.95, full aft: the AoA command is the 25° limit (stall ≈ 28.8°, no cap below it)',
        Math.abs(lo - 25) < 1e-9, `min AoA command ${lo.toFixed(3)}°, stall ${stall0.toFixed(2)}°`);
    } else if (spec.fcs.stallWarner) {
      // full aft over 1 s: stalls (no limiter), the warning comes first; 0.7 stick @300: the warning without the stall;
      // light turbulence at the edge: the warning does not chatter (hysteresis)
      const runs = [160, 250, 400].map((k) => ({ k, ...turn(1, k, 1) }));
      const edge = turn(0.7, 300);
      const gust = turn(0.7, 250, 0, 20, 'light');
      // 400 KIAS, full aft over 1 s, pushed (−0.2) as soon as the warning lights: no stall, the warning goes out again
      // (the hysteresis lets go), and the warning alone at speed is not a low-speed state (crash cause)
      const ef = model(id), ei = input({ throttle: 1 });
      ef.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(400 * KT, 3000) }, world, { throttle: 1, gearDown: false, flapIndex: 0, verticalSpeed: 0 });
      let litAt = null, efStalled = 0;
      fly(ef, world, ei, 6, 1 / 60, (t, f, inp) => {
        if (f.warnings.stall && litAt == null) litAt = t;
        if (f.stalled) efStalled++;
        inp.roll = clamp(0.05 * (60 - f.roll) - 0.02 * f.ad.p * DEG, -1, 1);
        inp.pitch = t < 2 ? 0 : litAt != null ? -0.2 : Math.min(1, t - 2);
      });
      const lowSpeedAt = ef._lowSpeedAt;
      const off = litAt != null && !ef.warnings.stall && !efStalled;
      check(id, 'Loaded turn, full aft over 1 s @160 / 250 / 400 KIAS: stalls, the stall warning ≥ 0.3 s earlier; 0.7 stick @300: warning, no stall; light turbulence 0.7 @250: ≤ 3 warning changes',
        runs.every((r) => r.stallT != null && r.warnT != null && r.stallT - r.warnT >= 0.3) && edge.warn > 0 && !edge.stalled && gust.flips <= 3,
        runs.map((r) => `${r.k}: warning ${r.warnT?.toFixed(2)} s, stall ${r.stallT?.toFixed(2)} s`).join(', ') + `; 0.7: warn ${edge.warn} fr, stalled ${edge.stalled} fr; gusts: ${gust.flips} changes`);
      check(id, '400 KIAS full aft, pushed at the warning: no stall, the warning goes out; not a low-speed state (crash cause)',
        off && lowSpeedAt < -1e8, `warning at ${litAt?.toFixed(2)} s, at the end ${ef.warnings.stall}, stalled ${efStalled} fr, low-speed mark ${lowSpeedAt < -1e8 ? 'none' : lowSpeedAt.toFixed(2) + ' s'}`);
    }
    // roll rate
    const r = model(id);
    r.reset({ x: 0, z: 0, heading: 0, altitude: 4000, speed: tasFromCas(350 * KT, 4000) }, world);
    const ri = input({ throttle: r.throttle });
    let pMax = 0;
    fly(r, world, ri, 2.5, 1 / 60, (t, f, inp) => { inp.roll = 1; pMax = Math.max(pMax, Math.abs(f.ad.p) * DEG); });
    const pr = spec.fcs.rollRateMax;
    note(id, 'Full roll stick @350 KIAS: roll rate', `${pMax.toFixed(0)}°/s`, `${pr}°/s`);
    check(id, `Roll-rate command: max ${(pr * 0.85).toFixed(0)}–${(pr * 1.05).toFixed(0)}°/s`, pMax > pr * 0.85 && pMax < pr * 1.05, `${pMax.toFixed(0)}°/s`);
  } else if (spec.fcs.law === 'airbus') {
    // bank protection
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(250 * KT, 3000) }, world);
    const inp = input({ throttle: f.throttle });
    let bankMax = 0, pMax = 0;
    fly(f, world, inp, 12, 1 / 60, (t, f, inp) => { inp.roll = 1; bankMax = Math.max(bankMax, f.roll); pMax = Math.max(pMax, f.ad.p * DEG); });
    inp.roll = 0;
    fly(f, world, inp, 25);
    note(id, 'Full roll sidestick: roll rate / max bank', `${pMax.toFixed(1)}°/s / ${bankMax.toFixed(1)}°`, '15°/s, 67°');
    check(id, 'Normal law: roll ≤ 15°/s, bank ≤ 67°, released → back to 33°', pMax < 16 && pMax > 12 && bankMax < 68 && bankMax > 60 && Math.abs(f.roll - 33) < 3,
      `p ${pMax.toFixed(1)}°/s, max ${bankMax.toFixed(1)}°, after release ${f.roll.toFixed(1)}°`);
    // bank below 33° is held
    const hb = model(id);
    hb.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(250 * KT, 3000) }, world, { bank: 25 });
    const hi = input({ throttle: hb.throttle });
    fly(hb, world, hi, 60);
    check(id, 'Bank 25° held hands-off with altitude (bank compensation)', Math.abs(hb.roll - 25) < 2 && Math.abs(hb.altitude - 3000) < 30, `bank ${hb.roll.toFixed(1)}°, alt ${hb.altitude.toFixed(0)} m`);
    // load factor and pitch protections
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(300 * KT, 3000) }, world, { throttle: 1 });
    const gi = input({ throttle: 1 });
    let nMax = 0, thMax = -99;
    fly(g, world, gi, 20, 1 / 60, (t, f, inp) => { inp.pitch = 1; nMax = Math.max(nMax, f.gForce); thMax = Math.max(thMax, f.pitch); });
    const d = model(id);
    d.reset({ x: 0, z: 0, heading: 0, altitude: 5000, speed: tasFromCas(250 * KT, 5000) }, world, { throttle: 0 });
    const di = input();
    let nMin = 9, thMin = 99;
    fly(d, world, di, 12, 1 / 60, (t, f, inp) => { inp.pitch = -1; nMin = Math.min(nMin, f.gForce); thMin = Math.min(thMin, f.pitch); });
    note(id, 'Full back / forward sidestick: n and pitch', `${nMax.toFixed(2)} g, ${thMax.toFixed(1)}° / ${nMin.toFixed(2)} g, ${thMin.toFixed(1)}°`, '+2.5/−1 g, +30°/−15°');
    check(id, 'Protections: n ≤ 2.6 g, ≥ −1.1 g; pitch ≤ 30.5°, ≥ −15.5°', nMax < 2.6 && nMax > 2.2 && nMin > -1.1 && thMax < 30.5 && thMin > -15.5 && !g.crashed,
      `n ${nMax.toFixed(2)} / ${nMin.toFixed(2)} g, θ ${thMax.toFixed(1)} / ${thMin.toFixed(1)}°`);
  } else {
    // conventional: yoke authority ~ elevator feel
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(280 * KT, 3000) }, world, { throttle: 1 });
    const gi = input({ throttle: 1 });
    let nMax = 0;
    fly(g, world, gi, 3, 1 / 60, (t, f, inp) => { inp.pitch = 1; nMax = Math.max(nMax, f.gForce); });
    note(id, 'Full yoke pull @280 KIAS: peak load factor', `${nMax.toFixed(2)} g`, 'no protection (limit 2.5 g)');
    check(id, 'Conventional pitch: full pull 2.0–3.2 g at 280 kt (elevator feel), no g protection', nMax > 2.0 && nMax < 3.2, `${nMax.toFixed(2)} g`);
    const r = model(id);
    r.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: tasFromCas(250 * KT, 3000) }, world);
    const ri = input({ throttle: r.throttle });
    let pMax = 0;
    fly(r, world, ri, 3, 1 / 60, (t, f, inp) => { inp.roll = 1; pMax = Math.max(pMax, f.ad.p * DEG); });
    note(id, 'Full wheel @250 KIAS: roll rate', `${pMax.toFixed(0)}°/s`, '≈20–35°/s');
    check(id, 'Roll performance: full wheel 18–40°/s', pMax > 18 && pMax < 40, `${pMax.toFixed(1)}°/s`);
  }

  // ---------------------------------------------------------------------------------------------- 7c envelope (NF-5)
  // the published-data envelope of an aircraft with spec.published.test (NF-5A, sources in its spec.js): flaps-down
  // stall, clean stall, best sea-level climb, service ceiling (max-AB excess power down to 100 ft/min)
  // (F-35A: no published stall speed or climb rate; its envelope is in f35-flight.test.mjs)
  if (TGT && spec.published.stallSpeedsKt) {
    const pub = spec.published.stallSpeedsKt;
    for (const [label, vsPub] of Object.entries({ ...pub, YUKARI: pub.YUKARI ?? null })) {
      if (label === 'mass') continue;
      const idx = spec.flapDetents.findIndex((d) => d.label === label);
      const f = model(id);
      const h0 = 3000;
      const v0 = (vsPub || 145) * 1.35;
      f.reset({ x: 0, z: 0, heading: 0, altitude: h0, speed: tasFromCas(v0 * KT, h0) }, world,
        { flapIndex: idx, gearDown: idx > 0, throttle: 0, mass: pub.mass, approach: false });
      const inp = input({ throttle: 0 });
      // 1 g stall speed: the lowest IAS the pilot still holds the altitude at (±15 m) while the speed bleeds off at idle
      // (past it the wing cannot give 1 g: CL max, the law's AoA hold just below it), or the stall itself if earlier
      let stallIas = null, minIas = Infinity, lost = false, thetaBase = f.pitch;
      fly(f, world, inp, 150, 1 / 60, (t, f, inp) => {
        const vsT = clamp((h0 - f.altitude) * 0.1, -3, 3);
        const e = vsT - f.verticalSpeed;
        thetaBase = clamp(thetaBase + e * 0.3 / 60, -5, 30);
        inp.pitch = pitchStick(f, thetaBase + clamp(e, -3, 3), 0.12, 0.1);
        if (!stallIas && f.stalled) stallIas = f.ias;
        if (Math.abs(f.altitude - h0) > 15 && t > 3) lost = true;
        if (!lost && !stallIas) minIas = Math.min(minIas, f.ias);
        if ((stallIas || lost) && t > 5) return false;
      });
      const v = kt(minIas);
      // the clean figure has no source of its own: CLmax(clean) = the flaps-down CLmax − the full-flap ΔCLmax (spec.js)
      const ref = vsPub ?? pub['İNİŞ'] * Math.sqrt((spec.aero.CLmax + spec.flapDetents[spec.landingFlapIndex].dCLmax) / spec.aero.CLmax);
      note(id, `Stall flaps ${label} (${(pub.mass / 1000).toFixed(1)} t, idle, 1 g)`, `${v.toFixed(0)} kt`, vsPub ? `${vsPub} kt` : `≈${ref.toFixed(0)} kt (derived)`);
      check(id, `Flaps ${label}: 1 g stall speed 0.93–1.07 × ${ref.toFixed(0)} kt`, Number.isFinite(v) && v / ref > 0.93 && v / ref < 1.07 && !f.crashed, `min level ${v.toFixed(1)} kt, stall flag ${stallIas ? kt(stallIas).toFixed(1) : '—'} kt`);
    }
    // excess power with max AB, wings level at 1 g, at a given altitude / Mach
    const ps = (alt, M) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: alt, speed: M * isa(alt).a }, world, { throttle: 1 });
      fly(f, world, input({ throttle: 1 }), 5);
      const D = f.ad.qbar * spec.wingArea * f.cd.CD;
      return ((f.pp.st.thrust - D) * f.airspeed) / (f.mass * 9.80665);
    };
    const best = (alt, machs) => Math.max(...machs.map((M) => ps(alt, M)));
    const sl = best(300, [0.45, 0.55, 0.65, 0.75, 0.85, 0.95]);
    note(id, `Best sea-level climb (Ps, max AB, ${(spec.mass.typical / 1000).toFixed(1)} t)`, `${(sl / FPM).toFixed(0)} ft/min`, `${spec.published.climbRateFpm.toLocaleString('en')} ft/min`);
    const [c2, c3] = TGT.climb ?? [24000, 34000];
    check(id, `Best sea-level climb ${c2.toLocaleString('en')}–${c3.toLocaleString('en')} ft/min`, sl / FPM > c2 && sl / FPM < c3, `${(sl / FPM).toFixed(0)} fpm`);
    const MS = [0.85, 0.95, 1.05, 1.2, 1.35];
    let lo = 11000, hi = 19000;
    for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (best(mid, MS) > 100 * FPM) lo = mid; else hi = mid; }
    const ceil = (lo + hi) / 2, [c0, c1] = spec.published.serviceCeiling;
    note(id, 'Service ceiling (max AB, 100 ft/min)', `${ceil.toFixed(0)} m (${(ceil / FT).toFixed(0)} ft)`, `${c0}–${c1} m`);
    check(id, `Service ceiling ${c0 - 300}–${c1 + 300} m`, ceil > c0 - 300 && ceil < c1 + 300, `${ceil.toFixed(0)} m`);
  }

  // ---------------------------------------------------------------------------------------------- 7b approach pitch
  // the owner's report: the F-16 (and F-22) thrown up and down in pitch at low speed, landing impossible to control. Cause:
  // fixed FBW pitch gains; at approach dynamic pressure the NDI asked for more stabilator rate than the actuator has, the
  // surface ran rate limited and one firm keyboard press left a pitch limit cycle (F-16 160 KIAS: ±40°/s, ±12°) that
  // went on hands-off. fcs.cpRef schedules the pitch loop gains with the control power (fixedwing-fcs.js pitchLoopScale).
  if (isF) {
    const presses = [];
    for (const k of TGT ? TGT.approachKts : [140, 155, 170]) for (const hold of [0.4, 0.7]) presses.push({ k, hold, ...approachKeyPress(id, k, hold) });
    const worst = presses.reduce((a, b) => (b.zeta < a.zeta ? b : a));
    const maxRev = Math.max(...presses.map((p) => p.rev));
    note(id, `Approach ${TGT ? TGT.approachKts.join('/') : '140–170'} KIAS, key held 0.4 / 0.7 s: min ζ / pitch bump`, `${worst.zeta.toFixed(2)} (${worst.k} kt, ${worst.hold} s) / ${Math.max(...presses.map((p) => p.dTheta)).toFixed(1)}°`, 'well damped (ζ ≥ 0.5)');
    check(id, `Approach ${TGT ? TGT.approachKts.join('/') : '140/155/170'} KIAS (gear down, 3°): key held 0.4 / 0.7 s → pitch damped ζ ≥ 0.5, ≤ 2 reversals after`,
      presses.every((p) => p.zeta >= 0.5 && p.rev <= 2 && !p.crashed),
      presses.map((p) => `${p.k}/${p.hold}: ζ ${p.zeta.toFixed(2)} rev ${p.rev}`).join(', '));
    const dg = pitchDoublet(id, 160, true), dc = pitchDoublet(id, 180, false);
    check(id, 'Full-stick doublet then hands off (160 KIAS gear down, 180 KIAS clean): no pitch limit cycle (≤ 2 reversals 8–22 s)',
      dg.rev <= 2 && dc.rev <= 2, `reversals ${dg.rev} / ${dc.rev}, max |q| 8–22 s ${dg.qMax.toFixed(1)} / ${dc.qMax.toFixed(1)}°/s`);
    {
      const { f, world } = approachStart(id, TGT ? TGT.handsOffKt : 140);
      const inp = input({ throttle: f.throttle });
      const rec = [];
      fly(f, world, inp, 30, 1 / 60, (t, f) => { if (t > 5) rec.push({ q: f.ad.q * DEG, vs: f.verticalSpeed / FPM }); });
      const pp = (k) => Math.max(...rec.map((r) => r[k])) - Math.min(...rec.map((r) => r[k]));
      check(id, `Hands-off 30 s on a 3° approach at ${TGT ? TGT.handsOffKt : 140} KIAS: steady (q p-p < 0.2°/s, V/S p-p < 60 ft/min)`, pp('q') < 0.2 && pp('vs') < 60,
        `q p-p ${pp('q').toFixed(2)}°/s, V/S p-p ${pp('vs').toFixed(0)} ft/min`);
    }
    const lands = [40, -20].map((high) => ({ high, ...keyboardLanding(id, high) }));
    const strike = spec.structure.tail.strikeDeg;
    note(id, 'Keyboard pilot, VAPP approach (40 m high / 20 m low)', lands.map((l) => `${l.fpm.toFixed(0)} fpm @ ${l.dist.toFixed(0)} m`).join(' / '), 'TDZ, < 600 ft/min');
    check(id, `Keyboard pilot (input.js taps) at VAPP from 40 m high / 20 m low: TDZ, < 600 ft/min, pitch < ${strike}° (tail), steady approach`,
      lands.every((l) => l.td && !l.crash && l.td.onRunway && l.dist > 150 && l.dist < 900 && Math.abs(l.fpm) < 600 && l.pitchTd < strike && l.thPP < 10 && l.revMin <= 15),
      lands.map((l) => (l.crash ? `${l.high} m: ${l.crash}` : l.td ? `${l.high} m: ${l.fpm.toFixed(0)} fpm, ${l.pitchTd.toFixed(1)}°, ${l.dist.toFixed(0)} m, θ spread ${l.thPP.toFixed(1)}°, ${l.revMin.toFixed(1)} rev/min`
        : `${l.high} m: no touchdown`)).join('; ') + ` (VAPP ${lands[0].vapp.toFixed(0)} kt)`);
  }

  // ---------------------------------------------------------------------------------------------- 8 hands-off
  {
    const speed = isF ? tasFromCas(350 * KT, 3000) : tasFromCas(250 * KT, 3000);
    const law = spec.fcs.law;
    // (a) trimmed, rolled into 25° of bank, hands off for 3 minutes
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed }, world, { bank: 25 });
    const inp = input({ throttle: f.throttle });
    let maxAbsRoll = 0;
    fly(f, world, inp, 180, 1 / 60, () => { maxAbsRoll = Math.max(maxAbsRoll, Math.abs(f.roll)); });
    const dAlt = f.altitude - 3000, dV = f.airspeed / speed - 1;
    const bankOk = law === 'conventional' ? Math.abs(f.roll) < 5 : Math.abs(f.roll - 25) < 3;
    check(id, `Hands-off 180 s at 25° bank: no divergence, ${law === 'conventional' ? 'wings level (assist)' : 'bank + altitude held'}`,
      !f.crashed && finite(f) && bankOk && Math.abs(dAlt) < (law === 'conventional' ? 150 : 60) && Math.abs(dV) < 0.15 && !f.stalled && maxAbsRoll < 35,
      `alt ${dAlt >= 0 ? '+' : ''}${dAlt.toFixed(0)} m, bank ${f.roll.toFixed(1)}°, speed ${(dV * 100).toFixed(1)} %`);
    // (b) a short pull, then released: the new flight path is held (FBW) / kept by the assist (737)
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed }, world);
    const gi = input({ throttle: g.throttle });
    let g10 = null;
    fly(g, world, gi, 40, 1 / 60, (t, f, inp) => { inp.pitch = t < 1 ? 0.3 : 0; if (g10 == null && t >= 10) g10 = f.ad.gamma * DEG; });
    const g40 = g.ad.gamma * DEG;
    check(id, 'Pull 1 s then release: flight path held within 1.5° over 30 s', g10 != null && Math.abs(g40 - g10) < 1.5 && !g.crashed && Math.abs(g.roll) < 2,
      `γ ${g10?.toFixed(2)}° → ${g40.toFixed(2)}°`);
  }

  // ---------------------------------------------------------------------------------------------- 9 landing
  {
    const res = manualLanding(id);
    note(id, 'Manual landing: touchdown V/S / pitch', `${res.td ? (res.td.verticalSpeed / FPM).toFixed(0) : '—'} fpm / ${res.td?.pitch.toFixed(1)}°`, isF ? '≈ −300…−600 fpm' : '≈ −120…−300 fpm');
    note(id, 'Manual landing: touchdown → stop (max brakes' + (isF ? '' : ' + rev + spoilers') + ')', `${res.stop?.toFixed(0)} m from ${kt(res.tdIas ?? NaN).toFixed(0)} kt`, id === 'a320neo' ? '≈700–1,000 m' : id === 'b737' ? '≈800–1,200 m' : '≈800–1,500 m (no chute)');
    check(id, `Manual approach & landing: touchdown event on the runway, |V/S| < ${isF ? 3.5 : 3} m/s, no crash`, res.td && res.td.onRunway && Math.abs(res.td.verticalSpeed) < (isF ? 3.5 : 3) && !res.crash,
      res.crash ? res.crash : `V/S ${res.td?.verticalSpeed.toFixed(2)} m/s, ${res.tdDist?.toFixed(0)} m past threshold`);
    if (!isF) check(id, 'Ground spoilers deploy at touchdown, reversers only on the ground', res.spoilers && res.revOk && res.revInAirRefused, `spoilers ${res.spoilers}, reverser ${res.revOk}, refused in flight ${res.revInAirRefused}`);
    const range = id === 'a320neo' ? [550, 1100] : id === 'b737' ? [650, 1300] : [600, 1700];
    check(id, `Stopping distance from touchdown ${range[0]}–${range[1]} m`, res.stop > range[0] && res.stop < range[1] && res.stopped, `${res.stop?.toFixed(0)} m, stopped ${res.stopped}`);
  }

  // ---------------------------------------------------------------------------------------------- 10 autoland
  {
    const res = autoland(id);
    note(id, 'Autoland (AIR-SFO-FINAL → 28L): touchdown', res.td ? `${(res.td.verticalSpeed / FPM).toFixed(0)} fpm, ${res.td.pitch.toFixed(1)}°, ${res.lat.toFixed(1)} m off CL, ${res.dist.toFixed(0)} m past thr.` : '—', isF ? 'no real autoland (bonus)' : 'CAT III autoland');
    check(id, `Autopilot APP: LOC/GS capture, flare, touchdown on 28L, ${isF ? 'hand-over at touchdown' : 'rollout to a stop (autobrake)'}`, res.td && res.td.onRunway && Math.abs(res.td.verticalSpeed) < 2.5 && Math.abs(res.lat) < 15 && res.stopped && !res.crash && res.modes.includes('G/S') && res.modes.includes('FLARE') && res.td.pitch < spec.structure.tail.strikeDeg - 1,
      res.crash || `modes ${[...new Set(res.modes)].join(' → ')}, V/S ${res.td?.verticalSpeed.toFixed(2)}, lateral ${res.lat?.toFixed(1)} m`);
    check(id, 'Autoland flare: the commanded V/S never steeper than the glide path\'s descent (no nose-down at the flare entry)',
      res.flareMargin > -0.05 && Number.isFinite(res.flareMargin), `min margin ${res.flareMargin.toFixed(2)} m/s`);
    if (!isF) check(id, 'Autoland touchdown window (CAT III): 60–245 fpm, 150–800 m past the threshold, pitch ≥ 2° below tail strike',
      res.td && Math.abs(res.td.verticalSpeed) > 0.3 && Math.abs(res.td.verticalSpeed) < 1.25 && res.dist > 150 && res.dist < 800 && res.td.pitch < spec.structure.tail.strikeDeg - 2,
      res.td ? `${(res.td.verticalSpeed / FPM).toFixed(0)} fpm, ${res.dist.toFixed(0)} m, ${res.td.pitch.toFixed(1)}° (tail strike ${spec.structure.tail.strikeDeg}°)` : 'no touchdown');
  }

  // ---------------------------------------------------------------------------------------------- 10b ground ops
  {
    // no nuisance warnings on a stabilized approach (the autoland run above)
    const al = autoland(id, { watchWarnings: true });
    check(id, 'Stabilized ILS approach: no PULL UP / SINK RATE / GEAR / STALL / OVERSPEED / low-speed warnings', al.td && al.warnings.length === 0, al.warnings.join(', ') || 'none');
    // taxi: tiller steering at walking pace turns tightly without skidding off / tipping
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0 }, world);
    const inp = input({ throttle: isF ? 0.25 : 0.3 });
    let h0 = null, turned = 0, prevH = null;
    fly(f, world, inp, 60, 1 / 60, (t, f, inp) => {
      if (f.groundSpeed > 5) inp.throttle = 0.0;
      inp.brake = f.groundSpeed > 6 ? 0.3 : 0;       // riding the brakes like a real taxi (fighter idle thrust is high)
      if (t > 8) inp.yaw = 1;
      if (prevH != null) { let d = f.heading - prevH; if (d > 180) d -= 360; if (d < -180) d += 360; turned += d; }
      prevH = f.heading;
      if (turned > 180) return false;
    });
    const r = f.groundSpeed / Math.max(Math.abs(f.ad.r), 1e-3);
    check(id, 'Taxi: full tiller turns 180° (nose-wheel steering), stays upright, no crash', turned > 180 && !f.crashed && Math.abs(f.roll) < 3, `turned ${turned.toFixed(0)}°, radius ≈ ${r.toFixed(0)} m at ${f.groundSpeed.toFixed(1)} m/s`);
    // fuel exhaustion → flameout (no thrust), aircraft still flies (glide)
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: isF ? 200 : 130 }, world, { fuel: 5 });
    const gi = input({ throttle: g.throttle });
    fly(g, world, gi, 30);
    check(id, 'Fuel exhaustion: engines flame out (N1 → 0, no thrust), glide stays controllable', g.fuel === 0 && g.engines[0].n1 < 0.05 && g.pp.st.thrust <= 0 && !g.crashed && Math.abs(g.roll) < 5,
      `fuel ${g.fuel.toFixed(1)} kg, N1 ${g.engines[0].n1.toFixed(2)}, thrust ${(g.pp.st.thrust / 1000).toFixed(1)} kN`);
    if (!isF) {
      // rejected takeoff: the RTO autobrake and the ground spoilers stop the aircraft when the levers go to idle
      const k = model(id);
      k.reset({ x: 0, z: 0, heading: 0 }, world);
      const ki = input({ throttle: 1 });
      let d0 = null, maxDecel = 0, prevV = 0;
      fly(k, world, ki, 90, 1 / 60, (t, f, inp) => {
        if (d0 == null && f.ias > 110 * KT) { inp.throttle = 0; d0 = -f.position.z; }
        if (d0 != null) { maxDecel = Math.max(maxDecel, (prevV - f.groundSpeed) * 60); if (f.groundSpeed < 0.3) return false; }
        prevV = f.groundSpeed;
      });
      const dist = -k.position.z - d0;
      check(id, 'RTO at 110 kt: autobrake MAX + ground spoilers, stop < 900 m', d0 != null && dist < 900 && k.groundSpeed < 0.5 && k.spoilers > 0.5 && k.autobrake === 'RTO',
        `${dist.toFixed(0)} m, max decel ${(maxDecel / 9.81).toFixed(2)} g, spoilers ${k.spoilers.toFixed(2)}, autobrake ${k.autobrake}`);
      // flap load relief: flaps selected above VFE stay at the highest permitted detent
      const l = model(id);
      l.reset({ x: 0, z: 0, heading: 0, altitude: 2000, speed: tasFromCas(240 * KT, 2000) }, world);
      const li = input({ throttle: l.throttle });
      for (let i = 0; i < spec.flapDetents.length; i++) l.command('flapsDown');
      fly(l, world, li, 60);
      const allowed = spec.flapDetents.filter((d) => !d.vfe || d.vfe >= 240 * KT - 3 * KT).length - 1;
      check(id, 'Flap load relief: full flaps selected at 240 kt go only to the detent within VFE (label follows)', l.flapsIndex === allowed && Math.abs(l.sys.flapPos - allowed) < 0.01 && l.flapsLabel === spec.flapDetents[allowed].label,
        `label ${l.flapsLabel}, surfaces at ${spec.flapDetents[Math.round(l.sys.flapPos)].label}`);
      // takeoff flaps retract automatically when the speed passes their VFE (A320 1+F → 1, 737 5 → UP);
      // the label and the 'flaps' event follow the blown-back position
      const ti = spec.takeoffFlapIndex, vfe = spec.flapDetents[ti].vfe;
      const a = model(id);
      a.reset({ x: 0, z: 0, heading: 0, altitude: 1500, speed: tasFromCas(vfe - 12 * KT, 1500) }, world, { flapIndex: ti, gearDown: false, approach: false, throttle: 1 });
      const ai = input({ throttle: 1 });
      const fev = [];
      a.on('flaps', (e) => fev.push(e));
      const lbl0 = a.flapsLabel;
      fly(a, world, ai, 60, 1 / 60, (t, f) => { if (f.ias > vfe + 12 * KT) return false; });
      const exp = spec.flapDetents.filter((d, i) => i < ti && (!d.vfe || d.vfe + 3 * KT >= a.ias)).length - 1;
      const last = fev[fev.length - 1];
      check(id, `Auto flap retraction past VFE: ${lbl0} → ${spec.flapDetents[exp].label}, label + 'flaps' event follow`, a.flapsLabel === spec.flapDetents[exp].label && last && last.auto && last.label === a.flapsLabel && a.sys.flapPos < ti,
        `${lbl0} → ${a.flapsLabel} at ${kt(a.ias).toFixed(0)} kt, events ${fev.map((e) => e.label).join(',')}`);
    }
  }

  // ---------------------------------------------------------------------------------------------- 11 crashes
  {
    // obstacle (bridge) via world.hitTest
    const bridge = flatWorld({ hitTest: (x, y, z, r) => (Math.abs(x) < 40 + r && z < -3000 + r && z > -3030 - r && y < 90 + r && y > 60 - r ? 'Golden Gate Köprüsü' : null),
      getObstacleHeight: (x, z) => (Math.abs(x) < 40 && z < -3000 && z > -3030 ? 90 : -Infinity) });
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 80, speed: isF ? 150 : 110 }, bridge);
    const inp = input({ throttle: f.throttle });
    let crash = null, pull = false;
    f.on('crash', (e) => { crash = e.reason; });
    f.on('warning', (e) => { if (e.type === 'pullUp' && e.on) pull = true; });
    fly(f, bridge, inp, 60);
    check(id, "Obstacle hitTest → crash \"Golden Gate Köprüsü'ne çarptı\" (pull-up warned before)", f.crashed && crash === "Golden Gate Köprüsü'ne çarptı" && pull, `${crash}, pull up ${pull}`);
    // flying under the bridge deck is fine
    const g = model(id);
    g.reset({ x: 0, z: 0, heading: 0, altitude: 35, speed: isF ? 150 : 110 }, bridge);
    fly(g, bridge, input({ throttle: g.throttle }), 30);
    check(id, 'Flying under the bridge deck (35 m): no false collision', !g.crashed && g.position.z < -3100, g.crashReason || `z ${g.position.z.toFixed(0)}`);
    // with world.getObstacleSpan (deck 60–90 m): no PULL UP under the deck, still PULL UP (and the crash) into it
    const spanWorld = { ...bridge, getObstacleSpan: (x, z) => (Math.abs(x) < 40 && z < -3000 && z > -3030 ? { bottom: 60, top: 90 } : null) };
    const u = model(id);
    u.reset({ x: 0, z: 0, heading: 0, altitude: 35, speed: isF ? 150 : 110 }, spanWorld);
    let puUnder = false; u.on('warning', (e) => { if (e.type === 'pullUp' && e.on) puUnder = true; });
    fly(u, spanWorld, input({ throttle: u.throttle }), 30);
    const o = model(id);
    o.reset({ x: 0, z: 0, heading: 0, altitude: 80, speed: isF ? 150 : 110 }, spanWorld);
    let puInto = false; o.on('warning', (e) => { if (e.type === 'pullUp' && e.on) puInto = true; });
    fly(o, spanWorld, input({ throttle: o.throttle }), 60);
    check(id, 'Obstacle spans: no PULL UP under a bridge deck, PULL UP + crash when flying into it', !puUnder && !u.crashed && puInto && o.crashed,
      `under: pull up ${puUnder}, crash ${u.crashed}; into deck: pull up ${puInto}, ${o.crashReason}`);
    // water ditching
    const water = flatWorld({ getGroundHeight: (x, z) => (z < -1500 ? 0 : ELEV), isWater: (x, z) => z < -1500 });
    const w = model(id);
    // A320: descending on a path (level at idle, alpha floor would add TOGA thrust above 100 ft RA and climb away)
    w.reset({ x: 0, z: 0, heading: 0, altitude: 60, speed: isF ? 120 : 90 }, water, { throttle: 0, ...(spec.fcs.law === 'airbus' ? { verticalSpeed: -3 } : {}) });
    fly(w, water, input(), 80);
    check(id, 'Descending into the bay → crash "suya"', w.crashed && /suya/.test(w.crashReason), w.crashReason);
    // hard landing
    const hl = model(id);
    hl.reset({ x: 0, z: -500, heading: 0, altitude: ELEV + 6, speed: isF ? 80 : 75 }, world, { approach: true, verticalSpeed: -7 });
    hl.reset({ x: 0, z: -500, heading: 0, altitude: ELEV + hl.gearHeight + 4, speed: isF ? 80 : 75 }, world, { approach: true, verticalSpeed: -7 });
    const hi = input({ throttle: 0 });
    fly(hl, world, hi, 10);
    check(id, 'Hard touchdown (−7 m/s) → crash', hl.crashed && /sert|kırıldı|çakıldı/.test(hl.crashReason), hl.crashReason);
    // gear-up landing
    const gu = manualLanding(id, { gearUp: true });
    check(id, 'Landing with the gear up → crash (belly)', gu.crash && /takım|Gövde|Motor/.test(gu.crash), gu.crash || 'no crash');
    // terrain ahead: pull up warning, then crash into the hillside
    const cliff = flatWorld({ getGroundHeight: (x, z) => (z < -4000 ? 400 : ELEV) });
    const c = model(id);
    c.reset({ x: 0, z: 0, heading: 0, altitude: 250, speed: isF ? 180 : 120 }, cliff);
    let pu = null; c.on('warning', (e) => { if (e.type === 'pullUp' && e.on && pu == null) pu = -c.position.z; });
    fly(c, cliff, input({ throttle: c.throttle }), 60);
    check(id, 'Terrain ahead: PULL UP ≥ 5 s before impact, then crash', c.crashed && pu != null && (4000 - pu) / c.spec.spawnSpeed > 3, `warning at ${pu?.toFixed(0)} m (${((4000 - pu) / (isF ? 180 : 120)).toFixed(1)} s early), ${c.crashReason}`);
  }

  // ---------------------------------------------------------------------------------------------- 12 dt robustness
  {
    const runDt = (dt) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: 2000, speed: isF ? 200 : 120 }, world);
      const inp = input({ throttle: f.throttle });
      fly(f, world, inp, 40, dt, (t, f, inp) => {
        inp.pitch = t >= 2 && t < 4 ? 0.3 : 0;
        inp.roll = t >= 10 && t < 12 ? 0.5 : t >= 20 && t < 22 ? -0.5 : 0;
        inp.throttle = t >= 25 ? 1 : f.throttle;
      });
      return f;
    };
    const a = runDt(1 / 60), b = runDt(0.1), c = runDt(0.25);
    const dp = a.position.distanceTo(b.position), dist = a.position.length();
    check(id, 'dt robustness: dt 0.1 s vs 1/60 s after 40 s of maneuvers (< 0.5 % of the path), dt 0.25 finite', finite(a) && finite(b) && finite(c) && !b.crashed && !c.crashed && dp < 0.005 * dist + 5,
      `Δpos ${dp.toFixed(2)} m over ${dist.toFixed(0)} m, Δalt ${(a.altitude - b.altitude).toFixed(2)} m`);
  }

  // ---------------------------------------------------------------------------------------------- 13 systems & warnings
  {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0 }, world);
    const ev = [];
    for (const e of ['gear', 'flaps', 'reverser', 'warning']) f.on(e, (i) => ev.push([e, i]));
    f.command('gear');
    check(id, 'Gear handle refuses to retract on the ground', f.gearHandleDown && f.gear === 1, `handle ${f.gearHandleDown}`);
    if (isF) {
      f.command('canopy');
      fly(f, world, input(), 5);
      check(id, 'Canopy opens on the ground (4 s)', f.getVisualState().canopy > 0.99, `canopy ${f.getVisualState().canopy.toFixed(2)}`);
      f.command('canopy');
      fly(f, world, input(), 5);
    } else {
      f.command('reverser');
      fly(f, world, input(), 3);
      const vsRev = f.getVisualState().engines[0].reverser;
      f.command('reverser');
      check(id, 'Reversers deploy on the ground at idle', vsRev > 0.99, `reverser ${vsRev.toFixed(2)}`);
      // full reverse, stowed with the lever still full ahead (N, X held, N), then the player takes off again
      for (const held of [false, true]) for (const dt of [1 / 60, 0.1]) {
        const g = model(id); g.reset({ x: 0, z: 0, heading: 0 }, world);
        const gi = input();
        // the lever as input.js moves it: it follows the model's request, then the key
        const go = (secs, key) => fly(g, world, gi, secs, dt, (t, f) => {
          if (f.pendingThrottle != null) { gi.throttle = f.pendingThrottle; f.pendingThrottle = null; }
          gi.throttle = clamp(gi.throttle + key * 0.45 * dt, 0, 1);
        });
        go(1, 0); go(15, 1); go(3, -1); g.command('reverser'); go(6, 1);
        const rev = g.pp.st.rev; g.command('reverser'); go(1, held ? 1 : 0);
        const atIdle = gi.throttle; go(14, 1);
        check(id, `Reversers stowed at a full lever${held ? ', the key held' : ''}: the lever goes to idle, then power again (${Math.round(1 / dt)} fps)`,
          rev === 1 && atIdle < 0.5 && gi.throttle === 1 && g.pp.st.rev === 0 && g.engines[0].n1 > 0.9, `lever ${atIdle.toFixed(2)} → ${gi.throttle.toFixed(2)}, N1 ${(g.engines[0].n1 * 100).toFixed(0)} %`);
      }
      // flap detents
      const labels = [];
      for (let i = 0; i < spec.flapDetents.length; i++) { f.command('flapsDown'); labels.push(f.flapsLabel); }
      const exp = spec.flapDetents.slice(Math.min(spec.takeoffFlapIndex + 1, spec.flapDetents.length - 1)).map((d) => d.label);
      check(id, `Flap detents ${spec.flapDetents.map((d) => d.label).join(' / ')}`, exp.every((l) => labels.includes(l)) && ev.some(([e]) => e === 'flaps'), labels.join(','));
    }
    // airborne: gear retraction time, flaps, speedbrake drag, warnings
    const a = model(id);
    a.reset({ x: 0, z: 0, heading: 0, altitude: 1500, speed: isF ? 150 : 120 }, world, { approach: false });
    const ai = input({ throttle: a.throttle });
    let gearEv = 0; a.on('gear', () => gearEv++);
    a.command('gear');                    // down
    let tDown = null, tUp = null;
    fly(a, world, ai, 20, 1 / 60, (t, f) => { if (tDown == null && f.gear === 1) tDown = t; });
    a.command('gear');                    // up
    fly(a, world, ai, 20, 1 / 60, (t, f) => { if (tUp == null && f.gear === 0) tUp = t; });
    const gRange = isF ? [4, 7] : id === 'a320neo' ? [12, 17.2] : [6, 11];      // (A320: published 17 s down, 10-15 s up)
    check(id, `Gear cycle in flight: down / up each in ${gRange[0]}–${gRange[1]} s, 'gear' events`, tUp > gRange[0] - 0.1 && tUp < gRange[1] && tDown > gRange[0] - 0.1 && tDown < gRange[1] + 1 && gearEv === 2,
      `down ${tDown?.toFixed(1)} s, up ${tUp?.toFixed(1)} s, events ${gearEv}`);
    if (isF) {
      a.command('canopy');
      check(id, 'Canopy refused in flight', a.getVisualState().canopy === 0, '');
    } else {
      const before = a.pp.st.rev;
      a.command('reverser');
      fly(a, world, ai, 2);
      check(id, 'Reverser refused in flight', a.pp.st.rev === 0 && before === 0, `rev ${a.pp.st.rev}`);
    }
    const cd0 = a.cd.CD;
    a.command('speedbrake');
    fly(a, world, ai, 3);
    check(id, 'Speedbrake raises drag', a.cd.CD > cd0 * 1.15 && a.speedbrake > 0.9, `CD ${cd0.toFixed(4)} → ${a.cd.CD.toFixed(4)}`);
    // bank angle + gear + sink rate warnings (airliners)
    if (!isF) {
      const w = model(id);
      w.reset({ x: 0, z: 0, heading: 0, altitude: 150, speed: 80 }, world, { throttle: 0, gearDown: false, flapIndex: spec.landingFlapIndex, bank: 40, verticalSpeed: -9 });
      fly(w, world, input({ throttle: 0 }), 1);
      const W = w.warnings;
      check(id, 'GPWS: BANK ANGLE, TOO LOW GEAR, SINK RATE', W.bank && W.gear && W.sinkRate, JSON.stringify(W));
    }
    const vis = a.getVisualState();
    const keys = ['time', 'airspeed', 'mach', 'onGround', 'aoa', 'aileron', 'elevator', 'rudder', 'flaps', 'slats', 'spoilers', 'speedbrake', 'gear', 'gearCompression', 'wheelSpeed', 'engines', 'tvc', 'rotor', 'canopy', 'lights'];
    check(id, 'VisualState has every contract field', keys.every((k) => k in vis) && vis.engines.length === spec.engines && vis.gearCompression.length === 3, Object.keys(vis).length + ' fields');
    // stub rig contacts (placeholder Cessna scaled) are accepted as well
    const sc = [{ name: 'contact_nose', kind: 'nose', position: { x: 0, y: -2.5, z: -5 } }, { name: 'contact_main_L', kind: 'main', position: { x: -4, y: -2.5, z: 1.4 } }, { name: 'contact_main_R', kind: 'main', position: { x: 4, y: -2.5, z: 1.4 } }];
    const r = model(id, sc);
    r.reset({ x: 0, z: 0, heading: 0 }, world);
    fly(r, world, input(), 5);
    const gc = r.getVisualState().gearCompression;
    check(id, 'Rig contacts: aircraft rests on the given wheels, gearCompression ≈ 0.35 at static load', !r.crashed && r.onGround && Math.abs(r.position.y - (ELEV + 2.5)) < 0.05 && gc.every((c) => Math.abs(c - 0.35) < 0.03),
      `y ${r.position.y.toFixed(3)}, compression ${gc.map((c) => c.toFixed(2)).join('/')}`);
  }

  // ---------------------------------------------------------------------------------------------- 13b speedbrake
  // in-flight effectiveness against published data (sources in each spec.js next to speedbrakeMax / speedbrakeCD)
  {
    const lvl = (alt, kts) => { const a = levelDecel(id, alt, kts, false), b = levelDecel(id, alt, kts, true); return { a, b, d: b.decel - a.decel, x: b.decel / a.decel }; };
    const dsc = (alt, kts) => { const a = idleDescent(id, alt, kts, false), b = idleDescent(id, alt, kts, true); return { a, b, d: b.fpm - a.fpm }; };
    const held = (...r) => r.every((o) => !o.a.f.crashed && !o.b.f.crashed && (o.a.dh ?? 0) < 30 && (o.b.dh ?? 0) < 30 && (o.a.err ?? 0) < 12 && (o.b.err ?? 0) < 12);
    const fmtL = (r) => `${r.a.decel.toFixed(2)} → ${r.b.decel.toFixed(2)} kt/s (×${r.x.toFixed(2)})`;
    const fmtD = (r) => `${r.a.fpm.toFixed(0)} → ${r.b.fpm.toFixed(0)} fpm (+${r.d.toFixed(0)})`;
    if (id === 'b737') {
      // Boeing 737 FCTM 4.20: idle descent clean → speedbrake 250 kt 1,700 → 2,300 fpm, M.78/280 kt 2,200 → 3,100 fpm,
      // VREF40+70 1,100 → 1,400 fpm; level 280 → 250 kt: speedbrakes cut the time by ≈ 50 %
      const d250 = dsc(3000, 250), d280 = dsc(3000, 280), d215 = dsc(2000, 215), l280 = lvl(3000, 280);
      note(id, 'Speedbrake: idle descent 250 KIAS (3 km)', fmtD(d250), 'FCTM 1,700 → 2,300 fpm (+600)');
      note(id, 'Speedbrake: idle descent 280 KIAS (3 km)', fmtD(d280), 'FCTM 2,200 → 3,100 fpm (+900)');
      note(id, 'Speedbrake: idle descent 215 KIAS (≈VREF40+70)', fmtD(d215), 'FCTM 1,100 → 1,400 fpm (+300)');
      note(id, 'Speedbrake: level idle deceleration 280 KIAS', fmtL(l280), 'FCTM 1.2 kt/s, time −50 % with speedbrake');
      check(id, 'Speedbrake (FLIGHT detent) adds idle descent rate like the FCTM: +450…+800 fpm @250 KIAS, +650…+1,150 @280, +200…+500 @215',
        held(d250, d280, d215) && d250.d > 450 && d250.d < 800 && d280.d > 650 && d280.d < 1150 && d215.d > 200 && d215.d < 500,
        `+${d250.d.toFixed(0)} / +${d280.d.toFixed(0)} / +${d215.d.toFixed(0)} fpm`);
      check(id, 'Speedbrake: level idle deceleration at 280 KIAS ×1.4–2.2', held(l280) && l280.x > 1.4 && l280.x < 2.2, fmtL(l280));
    } else if (id === 'a320neo') {
      // Airbus FCTM PR-NP-SOP-190: level deceleration ≈ 10 kt/NM, "twice i.e. 20 kt/NM, with the use of the speedbrakes";
      // PR-NP-SOP-170: "Speedbrake is very effective in increasing descent rate"
      const l250 = lvl(3000, 250), l210 = lvl(1500, 210), d250 = dsc(3000, 250);
      note(id, 'Speedbrake: level idle deceleration 250 KIAS', fmtL(l250), 'FCTM: ×2 (10 → 20 kt/NM)');
      note(id, 'Speedbrake: level idle deceleration 210 KIAS', fmtL(l210), '×2, "limited effect at low speeds"');
      note(id, 'Speedbrake: idle descent 250 KIAS (3 km)', fmtD(d250), '"very effective in increasing descent rate"');
      check(id, 'A320 at 250 KIAS idle: speedbrake adds ≥ 0.7 kt/s of deceleration, ×1.7–2.5 (FCTM 10 → 20 kt/NM); 210 KIAS ×1.5–2.3',
        held(l250, l210) && l250.d >= 0.7 && l250.x > 1.7 && l250.x < 2.5 && l210.x > 1.5 && l210.x < 2.3, `${fmtL(l250)}; 210 KIAS ${fmtL(l210)}`);
      check(id, 'Speedbrake: idle descent rate at 250 KIAS ×1.6–2.8, VLS effect (1 g AoA rises 0.4–2°)',
        held(d250) && d250.b.fpm / d250.a.fpm > 1.6 && d250.b.fpm / d250.a.fpm < 2.8 && l250.b.f.aoa - l250.a.f.aoa > 0.4 && l250.b.f.aoa - l250.a.f.aoa < 2,
        `${fmtD(d250)}, AoA ${l250.a.f.aoa.toFixed(1)} → ${l250.b.f.aoa.toFixed(1)}°`);
    } else {
      // fighters: drag-area estimates (F-16 split petals 1.38 m² at 60°, F-22 deflected control surfaces), see spec.js
      const l250 = lvl(3000, 250), l350 = lvl(3000, 350), l450 = lvl(3000, 450);
      note(id, 'Speedbrake: level idle deceleration 250 / 350 / 450 KIAS', `${l250.a.decel.toFixed(1)}→${l250.b.decel.toFixed(1)} / ${l350.a.decel.toFixed(1)}→${l350.b.decel.toFixed(1)} / ${l450.a.decel.toFixed(1)}→${l450.b.decel.toFixed(1)} kt/s`,
        TGT ? TGT.speedbrakeNote : singleJet(id) ? 'ΔCD ≈ 0.055 (60° petals)' : 'ΔCD ≈ 0.03 (split surfaces)');
      const r = TGT ? TGT.speedbrake : singleJet(id) ? [3.3, 5.2] : [1.8, 3.6];
      check(id, `Speedbrake at 350 KIAS idle (3 km): +${r[0]}…+${r[1]} kt/s of deceleration, grows with dynamic pressure`,
        held(l250, l350, l450) && l350.d > r[0] && l350.d < r[1] && l450.d > l350.d * 1.3 && l350.d > l250.d * 1.5, `${fmtL(l350)}; +${l250.d.toFixed(1)} / +${l350.d.toFixed(1)} / +${l450.d.toFixed(1)} kt/s at 250 / 350 / 450`);
    }
    if (!isF) {
      // airliners: the drag comes from the spoilers' extension (no instant separate board), ground spoilers stay stronger
      const g = levelDecel(id, 3000, 250, true).f;
      check(id, 'Airliner speedbrake = in-flight spoilers at speedbrakeMax (< ground-spoiler travel), no separate board',
        Math.abs(g.spoilers - spec.speedbrakeMax) < 0.01 && spec.speedbrakeMax < 0.5 && (spec.aero.speedbrakeCD ?? 0.05) === 0, `spoilers ${g.spoilers.toFixed(2)}, speedbrakeCD ${spec.aero.speedbrakeCD}`);
    }
  }

  // ---------------------------------------------------------------------------------------------- 14 idle after takeoff
  // the owner's report: power to idle after takeoff, hands off (idleAfterTakeoff). A320: FAC low energy, then alpha floor
  // (A.FLOOR → TOGA LK) saves it; 737 stick shaker, fighters low-speed flag early; a crash names the lost speed.
  {
    const law = spec.fcs.law;
    const KEYS = ['lowEnergy', 'alphaFloor', 'togaLock', 'lowSpeed', 'stall', 'gear', 'sinkRate', 'pullUp'];
    const fmt = (r) => Object.entries(r.first).filter(([k]) => KEYS.includes(k)).map(([k, v]) => `${k} ${v.toFixed(1)} s`).join(', ') || 'no warnings';
    const n = idleAfterTakeoff(id, null, 60, false);
    const nFlags = Object.keys(n.first).filter((k) => ['lowEnergy', 'alphaFloor', 'togaLock', 'lowSpeed', 'stall'].includes(k));
    check(id, 'Normal takeoff + 60 s climb (keyboard rotation): no low-speed / low-energy / alpha-floor / stall flags', !n.crash && nFlags.length === 0 && n.f.athrMode === '',
      nFlags.join(', ') || `none (${kt(n.f.ias).toFixed(0)} kt, ${(n.f.agl / FT).toFixed(0)} ft)`);
    const h = idleAfterTakeoff(id);
    if (law === 'airbus') {
      const le = h.first.lowEnergy, af = h.first.alphaFloor;
      note(id, 'Idle after takeoff, hands off: SPEED SPEED SPEED → A.FLOOR', `${le?.toFixed(1)} s → ${af?.toFixed(1)} s`, 'FAC low energy, then alpha floor (TOGA)');
      check(id, 'Idle after takeoff, hands off: low energy ≥ 4 s before alpha floor, then TOGA LK; no stall, no crash, climbing',
        le != null && af != null && af - le >= 4 && h.first.togaLock > af && !h.stalled && !h.crash && h.f.verticalSpeed > 2 && h.f.throttle > 0.99 && h.minRatio > 1,
        `${fmt(h)}; min ${h.minRatio.toFixed(2)} × VS1g, then V/S ${h.f.verticalSpeed.toFixed(1)} m/s at ${h.f.athrMode || 'no'} thrust`);
      // TOGA LK holds TOGA with the lever at idle until the pilot moves the lever into CL…TOGA (then it follows the lever)
      const { f: g, inp: gi, world: gw } = h;
      gi.throttle = 0.5; fly(g, gw, gi, 2);
      const held = g.athrMode === 'TOGA LK' && g.throttle > 0.99;
      gi.throttle = 0.9; fly(g, gw, gi, 1);
      check(id, 'TOGA LK: lever to 50 % keeps TOGA, lever into CL (90 %) hands the thrust back to the lever', held && g.athrMode === '' && Math.abs(g.throttle - 0.9) < 0.01,
        `after 50 %: ${held ? 'TOGA LK' : 'released'}, after 90 %: ${g.athrMode || 'lever'} ${g.throttle.toFixed(2)}`);
      // alpha floor is available from lift-off down to 100 ft RA in approach
      const floorAt = (ft) => {
        const g2 = model(id);
        g2.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + ft * FT, speed: 70 }, world, { approach: true, throttle: 0 });
        let on = false;
        fly(g2, world, input(), 2.5, 1 / 60, (t, f, inp) => { inp.pitch = 1; if (f.athrMode === 'A.FLOOR' && (ft > 100 || f.agl < 30)) on = true; });
        return on;
      };
      const hi = floorAt(300), lo = floorAt(60);
      check(id, 'Alpha floor: full aft sidestick in approach at 300 ft RA → A.FLOOR (TOGA), at 60 ft RA inhibited', hi && !lo, `300 ft ${hi}, 60 ft ${lo}`);
    } else {
      const key = law === 'fighter' ? 'lowSpeed' : 'stall', w0 = h.first[key];
      note(id, `Idle after takeoff, hands off: ${key === 'stall' ? 'stick shaker' : 'low-speed flag'} → crash`, `${w0?.toFixed(1)} s → ${h.tCrash?.toFixed(1)} s`, 'early warning, the crash card names the cause');
      check(id, `Idle after takeoff, hands off: ${key === 'stall' ? 'stick shaker' : 'low-speed flag'} ≥ 10 s before the impact, crash reason names the lost speed`,
        w0 != null && h.crash && h.tCrash - w0 >= 10 && /^Hız çok düştü/.test(h.crash) && !!h.cause, `${fmt(h)}; crash at ${h.tCrash?.toFixed(1)} s: "${h.crash}" (${h.cause})`);
    }
    // following the hint: thrust back up at the first warning; thrust + nose down 5 s after the power cut
    for (const [label, rec] of [['at the first warning: thrust', { at: 'warning' }], ['5 s after the power cut: thrust + nose down', { at: 5, nose: true }]]) {
      const r = idleAfterTakeoff(id, rec, 60);
      check(id, `Recovery ${label} → no crash, no stall, climbing`, r.recoveredAt != null && !r.crash && !r.stalled && r.f.verticalSpeed > 0 && r.f.agl > 60,
        `from ${r.recoveredAt?.toFixed(1)} s: ${(r.f.agl / FT).toFixed(0)} ft, V/S ${r.f.verticalSpeed.toFixed(1)} m/s, ${kt(r.f.ias).toFixed(0)} kt ${r.crash || ''}`);
    }
  }
}

// ======================================================================================================
// 15. failures (CONTRACTS-SF.md §12, src/flight/failures.js + fixedwing-failures.js)
{
  const { FailureManager, failureRate, RANDOM_RATES } = await import('../src/flight/failures.js');
  const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;
  const events = (f) => { const ev = []; for (const e of ['failure', 'warning', 'crash', 'touchdown', 'ditch']) f.on(e, (i) => ev.push({ e, ...i })); return ev; };
  /** Pitch pilot holding an IAS in a glide (flight path from the speed error). */
  const glidePilot = (tgt) => (t, f, inp) => {
    const gT = clamp(-3 + 0.35 * (f.ias - tgt) / KT, -15, 3);
    const gam = Math.asin(clamp(f.verticalSpeed / f.airspeed, -1, 1)) * DEG;
    inp.pitch = clamp(0.08 * (gT - gam) - 0.05 * f.ad.q * DEG, -1, 1);
    inp.roll = clamp(0.05 * -f.roll, -1, 1);
  };
  /** Dual failure at 3.5 km, glide at `tgt` IAS: ratio over the part after 40 s. */
  function glide(id, tgtFn, alt0 = 3500, secs = 160, mass) {
    const f = model(id);
    const w = flatWorld({ getGroundHeight: () => 0 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: alt0, speed: 120 }, w, mass ? { mass } : {});
    const inp = input({ throttle: f.throttle });
    f.step(0, inp, w);
    f.failures.inject('engineAll');
    inp.throttle = 0;
    const tgt = tgtFn(f);
    let d = 0, h0 = null, px = f.position.x, pz = f.position.z, iasSum = 0, n = 0;
    fly(f, w, inp, secs, 1 / 60, (t, g, i) => {
      glidePilot(tgt)(t, g, i);
      const dd = Math.hypot(g.position.x - px, g.position.z - pz); px = g.position.x; pz = g.position.z;
      if (t > 40) { if (h0 == null) h0 = g.position.y; d += dd; iasSum += g.ias; n++; }
    });
    return { f, ratio: d / (h0 - f.position.y), ias: iasSum / Math.max(n, 1) };
  }
  /** Take-off at 70 t (airliners), engine `idx` fails at V1 = VR − 4 kt; rudder pilot (heading + sideslip) or hands off the pedals. */
  function v1Cut(id, rudder, idx = 0) {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0 }, world0, SPECS[id].category === 'airliner' ? { mass: 70000 } : {});
    const ev = events(f);
    const inp = input({ throttle: 1 });
    let failed = false, rot = false, lof = null, I = 0, maxDev = 0, maxBeta = 0, tFail = 0;
    fly(f, world0, inp, 95, 1 / 60, (t) => {
      if (!failed && f.ias >= f.vSpeeds.vr - 4 * KT) { failed = f.failures.inject('engine', { index: idx }); tFail = t; }
      const hErr = wrap180(f.heading);
      if (rudder) {
        if (f.onGround) inp.yaw = clamp(-0.15 * hErr - 0.05 * f.ad.r * DEG - 0.4 * f.position.x / 30, -1, 1);
        else { I = clamp(I + (0.03 * f.sideslip - 0.01 * hErr) / 60, -1, 1); inp.yaw = clamp(I + 0.08 * f.sideslip - 0.03 * hErr, -1, 1); }
      }
      if (!rot && f.ias >= f.vSpeeds.vr) rot = true;
      if (rot) {
        if (f.onGround) inp.pitch = f.pitch < 11 ? Math.min(1, inp.pitch + 1.8 / 60) : clamp(0.2 * (11 - f.pitch), -1, 1);
        else inp.pitch = clamp(0.12 * (clamp(12 + 0.6 * (f.ias - (f.vSpeeds.v2 + 10 * KT)) / KT, 3, 15) - f.pitch) - 0.12 * f.ad.q * DEG, -1, 1);
      }
      if (!f.onGround && lof == null) lof = t;
      if (lof != null && t - lof > 5 && f.gearHandleDown) f.command('gear');
      inp.roll = f.onGround ? 0 : clamp(0.05 * -f.roll - 0.02 * f.ad.p * DEG, -1, 1);
      if (failed) { maxDev = Math.max(maxDev, Math.abs(hErr)); maxBeta = Math.max(maxBeta, Math.abs(f.sideslip)); }
    });
    return { f, ev, failed, maxDev, maxBeta, lof, tFail };
  }
  const world0 = flatWorld();

  // ---- the API / no effects without an injected failure
  for (const id of IDS) {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 1500, speed: 130 }, world0);
    fly(f, world0, input({ throttle: f.throttle }), 20);
    const w = f.warnings, flags = ['engineFail', 'engineFire', 'hydraulic', 'gearUnsafe'];
    const unknown = f.failures.inject('tailRotor') || f.failures.inject('bogus') || f.failures.inject('engine', { index: 5 });
    check(id, 'Failures API: nothing injected → no effects (fx neutral, engines symmetric, flags off); unknown kinds refused',
      f.failures.active.size === 0 && !f.fx.any && !f.pp.degraded && f.controlLaw === 'normal' && flags.every((k) => w[k] === false) && !unknown
        && f.engines.every((e) => e.thrust === f.engines[0].thrust) && f.failures.supports('engine') && !f.failures.supports('tailRotor'),
      `active ${f.failures.active.size}, fx.any ${f.fx.any}, law ${f.controlLaw}, unknown refused ${!unknown}`);
  }

  // ---- engine failure at V1: twin airliners controllable with rudder, climbing; F-22 FBW compensates
  for (const id of IDS.filter((x) => SPECS[x].category === 'airliner')) {
    const a = v1Cut(id, true), b = v1Cut(id, false);
    const f = a.f, ev = a.ev.find((e) => e.e === 'failure' && e.kind === 'engine');
    note(id, 'Engine failure at V1 (70 t), rudder: after 95 s', `${(f.agl / FT).toFixed(0)} ft, ${(f.verticalSpeed / FPM).toFixed(0)} fpm, max Δhdg ${a.maxDev.toFixed(1)}°`, 'OEI 2nd segment ≥ 2.4 % gradient');
    check(id, 'Engine failure at V1 → rudder keeps the heading (≤ 15°), OEI climb (> 400 fpm, > 700 ft), no crash; failure event + ENG FAIL flag',
      a.failed && !f.crashed && a.maxDev < 15 && f.verticalSpeed / FPM > 400 && f.agl / FT > 700 && !!ev && f.warnings.engineFail && f.engines[0].thrust < 0 && f.engines[1].thrust > 0,
      `max Δhdg ${a.maxDev.toFixed(1)}°, max β ${a.maxBeta.toFixed(1)}°, ${(f.agl / FT).toFixed(0)} ft at ${(f.verticalSpeed / FPM).toFixed(0)} fpm, ${kt(f.ias).toFixed(0)} kt, thrust ${(f.engines[0].thrust / 1000).toFixed(1)} / ${(f.engines[1].thrust / 1000).toFixed(1)} kN`);
    // (sideslip, not the heading: how far the heading drifts depends on whether the uncorrected aircraft can climb out
    // at all, which it barely can with 13–16° of sideslip; docs/flight/fizik-denetimi.md fix 1)
    check(id, 'Engine failure at V1 without rudder: the live engine yaws the aircraft toward the dead one (sideslip far larger, nose left)',
      b.maxBeta > 3 * a.maxBeta && b.maxBeta > 8 && wrap180(b.f.heading) < 0, `hands off pedals: max Δhdg ${b.maxDev.toFixed(0)}° (to the left), max β ${b.maxBeta.toFixed(1)}° vs ${a.maxBeta.toFixed(1)}° with rudder`);
  }
  if (IDS.includes('f22')) {
    const f = model('f22');
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 150 }, world0);
    const inp = input({ throttle: 0.85 });
    fly(f, world0, inp, 3);
    const h0 = f.heading;
    f.failures.inject('engine', { index: 1 });
    let maxB = 0;
    fly(f, world0, inp, 20, 1 / 60, () => { maxB = Math.max(maxB, Math.abs(f.sideslip)); });
    check('f22', 'F-22 engine out in flight, pedals centred: the FBW compensates the thrust asymmetry (Δheading < 3°, β < 2°)',
      Math.abs(wrap180(f.heading - h0)) < 3 && maxB < 2 && f.pp.st.yaw !== 0, `Δhdg ${wrap180(f.heading - h0).toFixed(2)}°, max β ${maxB.toFixed(2)}°`);
  }

  // ---- both engines out: glide at the real best-glide speed, ratio near the published figure
  const GLIDE = { a320neo: [13.5, 17, '15.2:1 (FCOM: 2.5 NM / 1000 ft at green dot)'], b737: [15, 19, '≈17:1'] };
  for (const id of IDS.filter((x) => GLIDE[x])) {
    const g = glide(id, (f) => f.vSpeeds.greenDot);
    const f = g.f, [lo, hi, real] = GLIDE[id];
    note(id, 'Dual engine failure: glide ratio at green dot', `${g.ratio.toFixed(1)}:1 at ${kt(g.ias).toFixed(0)} KIAS`, real);
    const sys = id === 'a320neo' ? f.rat && f.controlLaw === 'alternate' && !f.fx.apAvail : f.controlLaw === 'manual';
    check(id, `Dual engine failure: glide ratio ${lo}–${hi} at green dot (±10 kt), windmilling N1, ${id === 'a320neo' ? 'RAT + alternate law, no AP' : 'manual reversion'}`,
      g.ratio >= lo && g.ratio <= hi && Math.abs(g.ias - f.vSpeeds.greenDot) < 10 * KT && f.engines.every((e) => e.n1 < 0.2) && sys && !f.crashed,
      `${g.ratio.toFixed(1)}:1, ${kt(g.ias).toFixed(0)} kt (green dot ${kt(f.vSpeeds.greenDot).toFixed(0)}), N1 ${f.engines.map((e) => (e.n1 * 100).toFixed(0)).join('/')} %, law ${f.controlLaw}, RAT ${f.rat}, hyd ${JSON.stringify(f.hydraulics)}`);
    // APU start (emergency key): A320 yellow electric pump + PTU → normal law; 737 generator → electric pumps → controls back
    const inp = input();
    const ok = f.command('emergency');
    fly(f, world0, inp, 1);
    const starting = f.apu;
    fly(f, flatWorld({ getGroundHeight: () => 0 }), inp, 52, 1 / 60, glidePilot(f.vSpeeds.greenDot));
    check(id, 'Dual engine failure: emergency key starts the APU (50 s) → hydraulics and the normal control law come back',
      ok && starting === 'start' && f.apu === 'on' && f.controlLaw === 'normal', `APU ${starting} → ${f.apu}, law ${f.controlLaw}, hyd ${JSON.stringify(f.hydraulics)}`);
  }

  // ---- F-16 flameout: 200 KIAS glide, EPU, airstart envelope
  if (IDS.includes('f16')) {
    const g = glide('f16', () => 200 * KT, 6000, 150);
    const f = g.f;
    note('f16', 'Flameout glide at 200 KIAS (12 t)', `${g.ratio.toFixed(1)}:1, ${kt(g.ias).toFixed(0)} KIAS`, '≈8–9:1 (T.O. 1F-16: 200 KIAS best glide)');
    check('f16', 'Flameout: glide ratio 7–10.5 at 200 KIAS (±15 kt), EPU running, RPM < 55 % (VMS ENGINE warning), restartable',
      g.ratio >= 7 && g.ratio <= 10.5 && Math.abs(g.ias / KT - 200) < 15 && f.epu && f.engines[0].n1 < 0.55 && f.failInfo.restartable && !f.crashed,
      `${g.ratio.toFixed(1)}:1 at ${kt(g.ias).toFixed(0)} KIAS, EPU ${f.epu}, RPM ${(f.engines[0].n1 * 100).toFixed(0)} %, hyd ${JSON.stringify(f.hydraulics)}`);
    // airstart: refused outside the envelope (150 KIAS), then at 250 KIAS below 20,000 ft the engine relights and spools up
    const w = flatWorld({ getGroundHeight: () => 0 });
    const inp = input();
    fly(f, w, inp, 20, 1 / 60, glidePilot(150 * KT));
    const ev = events(f);
    const slow = f.command('engineRestart');
    fly(f, w, inp, 25, 1 / 60, glidePilot(260 * KT));
    const fast = f.command('emergency');
    inp.throttle = 0.6;
    fly(f, w, inp, 45, 1 / 60, glidePilot(260 * KT));
    const restarted = ev.some((e) => e.e === 'failure' && !e.on && e.restarted);
    check('f16', 'Airstart: refused at 150 KIAS (outside 170–400 KIAS), relights at 260 KIAS below 20,000 ft → RPM back, failure cleared, EPU off',
      !slow && ev.some((e) => e.type === 'restartEnvelope') && fast && restarted && f.engines[0].n1 > 0.8 && f.engines[0].thrust > 5000 && !f.epu && !f.warnings.engineFail,
      `slow ${slow}, fast ${fast}, restarted ${restarted}, RPM ${(f.engines[0].n1 * 100).toFixed(0)} %, thrust ${(f.engines[0].thrust / 1000).toFixed(1)} kN at ${(f.altitude / FT).toFixed(0)} ft`);
  }

  // ---- engine fire: fails after the delay unless the fire handle is pulled (emergency key)
  for (const id of IDS) {
    const run = (handle) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 150 }, world0);
      const ev = events(f);
      const inp = input({ throttle: f.throttle });
      fly(f, world0, inp, 1);
      const idx = SPECS[id].engines - 1;
      f.failures.inject('fire', { index: idx, delay: 8 });
      fly(f, world0, inp, 2);
      const warned = f.warnings.engineFire;
      if (handle) f.command('emergency');
      fly(f, world0, inp, 13);
      return { f, ev, warned, idx };
    };
    const a = run(false), b = run(true);
    const failA = a.ev.find((e) => e.e === 'failure' && e.kind === 'engine' && e.cause === 'fire');
    const outB = b.ev.find((e) => e.e === 'failure' && e.kind === 'fire' && !e.on && e.extinguished);
    check(id, 'Engine fire: warning; unhandled → the engine fails after the delay; fire handle → shut down, fire out, no more fire warning',
      a.warned && failA && a.f.warnings.engineFire && a.f.engines[a.idx].n1 < 0.5 && b.warned && outB && !b.f.warnings.engineFire && b.f.warnings.engineFail && !b.f.failInfo.fireUnhandled,
      `unhandled: failed ${!!failA}, still burning ${a.f.warnings.engineFire}; handled: out ${!!outB}, engine ${b.f.failures.active.get('engine')?.cause}`);
  }

  // ---- hydraulic failures change the control response
  if (IDS.includes('a320neo')) {
    const rollRate = (inject) => {
      const f = model('a320neo');
      f.reset({ x: 0, z: 0, heading: 0, altitude: 2000, speed: 130 }, world0);
      const inp = input({ throttle: f.throttle });
      fly(f, world0, inp, 1);
      if (inject) f.failures.inject('hydraulic', { systems: 'G+Y' });
      fly(f, world0, inp, 1);
      const law = f.controlLaw;
      let pMax = 0;
      fly(f, world0, inp, 3, 1 / 60, () => { inp.roll = 0.5; pMax = Math.max(pMax, f.ad.p * DEG); });
      inp.roll = 0;
      const phi0 = f.roll;
      fly(f, world0, inp, 4);
      return { f, law, pMax, drift: f.roll - phi0 };
    };
    const n = rollRate(false), a = rollRate(true);
    // flaps frozen, THS frozen, gear only by gravity; direct law with the gear handle down
    const f = a.f;
    const flap0 = f.sys.flapPos;
    f.command('flapsDown');
    f.command('gear');
    fly(f, world0, input({ throttle: f.throttle }), 12);
    check('a320neo', 'Hydraulic G+Y: alternate law (roll direct: half stick ≠ the 7.5°/s rate command), flaps + gear frozen, direct law with the gear handle down',
      a.law === 'alternate' && n.law === 'normal' && Math.abs(a.pMax - n.pMax) > 2 && f.sys.flapPos === flap0 && f.gear < 0.02 && f.controlLaw === 'alternate' && f.fcs.st.conv && f.warnings.hydraulic,
      `normal ${n.pMax.toFixed(1)}°/s → alternate ${a.pMax.toFixed(1)}°/s; flaps ${flap0} → ${f.sys.flapPos}, gear ${f.gear.toFixed(2)}, pitch direct ${f.fcs.st.conv}`);
  }
  if (IDS.includes('b737')) {
    const pull = (inject) => {
      const f = model('b737');
      f.reset({ x: 0, z: 0, heading: 0, altitude: 2000, speed: 130 }, world0);
      const inp = input({ throttle: f.throttle });
      fly(f, world0, inp, 1);
      if (inject) f.failures.inject('hydraulic', { systems: 'A+B' });
      fly(f, world0, inp, 1);
      let gMax = 0, pMax = 0;
      fly(f, world0, inp, 3, 1 / 60, () => { inp.pitch = 0.6; inp.roll = 0.5; gMax = Math.max(gMax, f.gForce); pMax = Math.max(pMax, f.ad.p * DEG); });
      return { f, gMax, pMax };
    };
    const n = pull(false), m = pull(true);
    check('b737', 'Hydraulic A+B: manual reversion — the same yoke gives < 60 % of the g and roll rate (heavy tab-driven controls)',
      m.f.controlLaw === 'manual' && (m.gMax - 1) < 0.6 * (n.gMax - 1) && m.pMax < 0.6 * n.pMax && m.f.fx.flapMax === 5,
      `Δg ${(n.gMax - 1).toFixed(2)} → ${(m.gMax - 1).toFixed(2)}, roll rate ${n.pMax.toFixed(1)} → ${m.pMax.toFixed(1)}°/s, alternate flaps ≤ ${SPECS.b737.flapDetents[m.f.fx.flapMax].label}`);
  }
  if (IDS.includes('f16')) {
    const f = model('f16');
    f.reset({ x: 0, z: 0, heading: 0, altitude: 1500, speed: 110 }, world0);
    const inp = input({ throttle: f.throttle });
    fly(f, world0, inp, 1);
    f.failures.inject('hydraulic');                 // default: system B
    f.command('gear');
    fly(f, world0, inp, 12);
    const stuck = f.gear;
    const alt = f.command('emergency');             // ALT GEAR (pneumatic)
    fly(f, world0, inp, 12);
    check('f16', 'Hydraulic B: controls on system A (slower surfaces), gear does not extend normally, ALT GEAR (emergency key) extends it, no retraction',
      f.fx.rateScale < 1 && f.fx.rateScale > 0.3 && stuck < 0.02 && alt && f.gear > 0.98 && (f.command('gear'), f.gearHandleDown),
      `rate ×${f.fx.rateScale}, gear ${stuck.toFixed(2)} → ALT GEAR ${f.gear.toFixed(2)}, hyd ${JSON.stringify(f.hydraulics)}`);
  }

  // ---- gear failure: blocks the extension; alternate extension; belly / nose-up landings are skids, not crashes
  for (const id of IDS) {
    const run = (alternate) => {
      const f = model(id);
      f.reset({ x: 0, z: 0, heading: 0, altitude: 1000, speed: 110 }, world0);
      const inp = input({ throttle: f.throttle });
      fly(f, world0, inp, 1);
      f.failures.inject('gear', { which: 'all', alternate });
      f.command('gear');
      fly(f, world0, inp, 20);
      const r = { g1: f.gear, unsafe: f.warnings.gearUnsafe, legs: f._wheels.every((w) => w.leg < 0.02) };
      r.alt = f.command('emergency');
      fly(f, world0, inp, 35);
      r.g2 = f.gear; r.f = f;
      return r;
    };
    const a = run(true), b = run(false);
    check(id, 'Gear failure: handle down does not extend it (GEAR UNSAFE); alternate extension frees it; with no alternate it stays up',
      a.g1 < 0.02 && a.unsafe && a.legs && a.alt && a.g2 > 0.98 && !a.f.warnings.gearUnsafe && b.g2 < 0.02 && b.f.warnings.gearUnsafe,
      `after 20 s ${a.g1.toFixed(2)} (unsafe ${a.unsafe}) → alternate ${a.g2.toFixed(2)}; no alternate: ${b.g2.toFixed(2)}`);
  }
  /** Manual approach to the test runway with a gear failure (or over water), flare, stop. */
  function failApproach(id, { which = 'all', water = false, flareH = 12, inject = true, lowerGear = false, pitchTarget = 10 } = {}) {
    const e0 = water ? 0 : ELEV;
    const w = flatWorld({ runways: TEST_RUNWAYS, getGroundHeight: () => e0, isWater: () => water, isOnRunway: (x, z) => !water && Math.abs(x) < 30 && z < 50 && z > -4050 });
    const f = model(id);
    const d0 = 5000;
    f.reset({ x: 0, z: d0, heading: 0, altitude: e0 + (d0 + 300) * Math.tan(3 * RAD), speed: 70 }, w, { approach: true, gearDown: false });
    if (inject) f.failures.inject('gear', { which, alternate: false });
    if (lowerGear) f.command('gear');
    const ev = events(f);
    const inp = input({ throttle: f.throttle });
    const vapp = f.vSpeeds.vapp;
    let flare = false, th0 = 0, I = f.throttle, td = null;
    fly(f, w, inp, 200, 1 / 60, (t) => {
      td = td || ev.find((x) => x.e === 'touchdown');
      if (!td) {
        const agl = f.position.y - e0 - f.gearHeight, gsAlt = (f.position.z + 300) * Math.tan(3 * RAD);
        if (!flare && agl < flareH) { flare = true; th0 = f.pitch; }
        if (!flare) {
          const vsT = -f.airspeed * Math.tan(3 * RAD) + 0.15 * (gsAlt - agl);
          const gam = Math.asin(clamp(f.verticalSpeed / f.airspeed, -1, 1)) * DEG, gT = Math.asin(clamp(vsT / f.airspeed, -0.3, 0.3)) * DEG;
          inp.pitch = clamp(0.1 * (gT - gam) - 0.08 * f.ad.q * DEG, -1, 1);
          I = clamp(I + 0.04 * (vapp - f.ias) / 60, 0, 1); inp.throttle = clamp(I + 0.05 * (vapp - f.ias), 0, 1);
        } else { inp.throttle = 0; inp.pitch = clamp(0.1 * ((water ? pitchTarget : th0 + 4) - f.pitch) - 0.08 * f.ad.q * DEG, -1, 1); }
        inp.roll = clamp(0.05 * -f.roll, -1, 1); inp.yaw = clamp(-0.02 * f.position.x, -0.5, 0.5);
      } else { inp.pitch = 0; inp.throttle = 0; inp.brake = 1; inp.roll = clamp(0.05 * -f.roll, -1, 1); }
      if (td && (f.ditched ? Math.hypot(f.velocity.x, f.velocity.z) < 0.3 : f.groundSpeed < 0.3)) return false;
    });
    return { f, ev, td };
  }
  for (const id of IDS.filter((x) => SPECS[x].category === 'airliner')) {
    const a = failApproach(id, { which: 'all' });
    const b = failApproach(id, { which: 'nose', lowerGear: true });
    check(id, 'Gear stuck up: belly / nacelle landing slides to a stop (touchdown belly: true), no crash; nose gear up: rests on the nose, no crash',
      !a.f.crashed && a.td && a.td.belly && a.f.groundSpeed < 0.5 && !b.f.crashed && b.td && b.f.groundSpeed < 0.5 && b.f.pitch < -3,
      `belly: ${a.td ? `${a.td.verticalSpeed.toFixed(2)} m/s` : 'no touchdown'} ${a.f.crashReason}; nose up: pitch ${b.f.pitch.toFixed(1)}° ${b.f.crashReason}`);
    // ditching (both engines out over the Bay): gear up, ≈10° nose up, gentle sink → floats; a steep water impact → crash
    const d = failApproach(id, { water: true, inject: false, flareH: 3 });
    const e = failApproach(id, { water: true, inject: false, flareH: 0, pitchTarget: -2 });
    const dEv = d.ev.find((x) => x.e === 'ditch');
    check(id, 'Ditching: gear up, nose up, gentle sink → floats (flight.ditched, "ditch" event), no crash; a nose-low water impact → crash',
      d.f.ditched && !d.f.crashed && !!dEv && Math.hypot(d.f.velocity.x, d.f.velocity.z) < 0.5 && e.f.crashed && /suya/.test(e.f.crashReason),
      `ditch ${dEv ? `${(dEv.verticalSpeed / FPM).toFixed(0)} fpm, ${dEv.pitch.toFixed(1)}°, ${kt(dEv.ias).toFixed(0)} kt` : 'none'}; nose low: ${e.f.crashReason}`);
  }

  // ---- clear() restores everything
  for (const id of IDS) {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 1500, speed: 120 }, world0);
    const ev = events(f);
    const inp = input({ throttle: f.throttle });
    fly(f, world0, inp, 1);
    for (const [k, o] of [['engineAll', {}], ['fire', { index: 0, delay: 1 }], ['hydraulic', {}], ['gear', { which: 'all' }]]) f.failures.inject(k, o);
    f.command('gear');
    fly(f, world0, inp, 30, 1 / 60, glidePilot(f.vSpeeds.vls + 40 * KT));
    const kinds = [...f.failures.active.keys()];
    const broken = f.fx.any && f.pp.degraded && f.warnings.engineFail && f.warnings.hydraulic && f.gear < 0.02;
    f.failures.clear();
    inp.throttle = 0.7;
    fly(f, world0, inp, 20, 1 / 60, glidePilot(f.vSpeeds.vls + 40 * KT));
    const off = ev.filter((x) => x.e === 'failure' && !x.on).map((x) => x.kind);
    const w = f.warnings;
    check(id, 'clear(): every failure off (events), engines symmetric again, normal law, flags off, gear extends, controls / flaps back',
      broken && f.failures.active.size === 0 && !f.fx.any && !f.pp.degraded && f.controlLaw === 'normal' && !w.engineFail && !w.engineFire && !w.hydraulic && !w.gearUnsafe
        && f.gear > 0.98 && f.engines.every((e) => Math.abs(e.thrust - f.engines[0].thrust) < 1 && e.n1 > 0.5) && kinds.every((k) => off.includes(k)) && !f.rat && f.apu === 'off',
      `before: ${kinds.join('+')}, after: active ${f.failures.active.size}, law ${f.controlLaw}, gear ${f.gear.toFixed(2)}, N1 ${f.engines.map((e) => (e.n1 * 100).toFixed(0)).join('/')} %, off events ${off.join(',')}`);
  }

  // ---- random failures: rates, 60 s grace, suspension, only one at a time
  {
    // statistics of the scheduler with a stub model (phase fixed, each failure cleared right away)
    const stubRun = (mode, phase, hours, suspended = false) => {
      const stub = { crashed: false, _handlers: {}, _emit() {}, _failNormalize: (k, o) => o, _failApply() {}, _failPhase: () => phase, _failRandomOpts: () => ({}) };
      const mgr = new FailureManager(stub);
      Object.assign(mgr.random, { source: 'manual', mode, suspended });
      mgr.random.seed(12345);
      let n = 0, first = Infinity;
      for (let s = 0; s < hours * 3600; s++) { mgr.frame(1); if (mgr.active.size) { n++; first = Math.min(first, mgr.random.elapsed); mgr.clear(); } }
      return { n, first };
    };
    const rare = stubRun('rare', 'cruise', 100), realC = stubRun('realistic', 'cruise', 100), realT = stubRun('realistic', 'takeoff', 100);
    const off = stubRun('off', 'takeoff', 20), susp = stubRun('rare', 'takeoff', 20, true), parked = stubRun('rare', 'parked', 20);
    const ok = (n, rate, h) => Math.abs(n - rate * h) < 4 * Math.sqrt(rate * h);
    note('common', 'Random failures per hour: Nadir / Gerçekçi cruise / Gerçekçi take-off', `${(rare.n / 100).toFixed(2)} / ${(realC.n / 100).toFixed(2)} / ${(realT.n / 100).toFixed(2)}`,
      `${RANDOM_RATES.rare.perHour} / ${RANDOM_RATES.realistic.perHour.cruise} / ${RANDOM_RATES.realistic.perHour.takeoff} (1 per 30 min; phase weighted)`);
    check('common', 'Random failures: Nadir ≈ 2/h (1 per 30 min), Gerçekçi phase weighted (take-off ≫ cruise), none in the first 60 s / off / suspended / parked',
      ok(rare.n, failureRate('rare', 'cruise'), 100) && ok(realC.n, failureRate('realistic', 'cruise'), 100) && ok(realT.n, failureRate('realistic', 'takeoff'), 100)
        && rare.first >= 60 && off.n === 0 && susp.n === 0 && parked.n === 0 && realT.n > 5 * realC.n,
      `rare ${rare.n}/100 h, realistic cruise ${realC.n}, take-off ${realT.n}; first after ${rare.first} s; off ${off.n}, suspended ${susp.n}, parked ${parked.n}`);
    // with a real model: the host settings path (window.__game), a failure appears, the tutorial holds it
    const id = IDS[0];
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 130 }, world0);
    const ev = events(f);
    globalThis.__game = { flight: f, settings: { failures: 'rare' }, onboarding: { tutorialActive: true } };
    f.failures.random.seed(7); f.failures.random.source = 'auto';
    fly(f, world0, input({ throttle: f.throttle }), 400);
    const duringTut = f.failures.active.size;
    globalThis.__game.onboarding.tutorialActive = false;
    let t0 = null;
    fly(f, world0, input({ throttle: f.throttle }), 3600, 1 / 10, () => { if (f.failures.active.size) { t0 = f.failures.random.elapsed; return false; } });
    const rnd = ev.find((x) => x.e === 'failure' && x.on && x.random);
    delete globalThis.__game;
    check('common', `Random failures on a real ${id}: settings "rare" from window.__game, none while the tutorial runs, one within an hour (random: true event)`,
      duringTut === 0 && !!rnd && t0 > 60, `tutorial: ${duringTut}, then ${rnd ? rnd.kind : 'none'} after ${t0?.toFixed(0)} s (${f.failures.random.last?.phase})`);
  }
}

// ======================================================================================================
// physics audit regressions (docs/flight/fizik-denetimi.md)
for (const id of IDS) {
  const spec = SPECS[id];
  // thrust keeps falling with the air density above the lapse table's top altitude (was held at the top-row value)
  {
    const f = model(id);
    const E = spec.engine, top = E.dry.alt[E.dry.alt.length - 1], M = fighter(id) ? 1.4 : 0.78;
    const at = (h) => { f.pp.limits(h, M, isa(h).sigma); return { dry: f.pp.st.tmil, wet: f.pp.st.twet }; };
    const a = at(top), b = at(top + 3000), want = isa(top + 3000).sigma / isa(top).sigma;
    const rd = b.dry / a.dry, rw = b.wet / a.wet;
    check(id, `Thrust above the lapse table (${(top / 1000).toFixed(1)} → ${((top + 3000) / 1000).toFixed(1)} km) falls with σ`, Math.abs(rd - want) < 0.01 && Math.abs(rw - want) < 0.01,
      `dry ×${rd.toFixed(3)}, wet ×${rw.toFixed(3)}, σ ratio ${want.toFixed(3)}`);
  }
  // ground effect: induced-drag factor φ vs FAA PHAK (−47.6 % at h = b/10, −23.5 % at b/4, −1.4 % at b)
  {
    const f = model(id), b = spec.span;
    const phi = [0.1, 0.25, 1].map((hb) => f.aero.groundEffect(hb * b)), ref = [0.524, 0.765, 0.986];
    check(id, 'Ground effect: induced-drag factor at h/b 0.1 / 0.25 / 1 within ±0.05 of FAA PHAK', phi.every((v, i) => Math.abs(v - ref[i]) <= 0.05),
      `${phi.map((v) => v.toFixed(2)).join(' / ')} vs ${ref.join(' / ')}`);
  }
  // sideslip drag: smooth and small at small β (the side force along body x already gives |CYb|·sin²β along −v)
  {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 150 }, flatWorld());
    const st = { ...f._aeroSt }, out = {};
    const cd = (b) => { st.beta = b * RAD; return f.aero.drag(st, out); };
    const d1 = cd(1) - cd(0), d10 = cd(10) - cd(0);
    check(id, 'Sideslip drag: ΔCD(1°) < 0.0005 (no kink at β = 0), ΔCD(10°) 0.005–0.03', d1 < 0.0005 && d10 > 0.005 && d10 < 0.03, `ΔCD 1° ${d1.toFixed(5)}, 10° ${d10.toFixed(4)}`);
  }
  // afterburner fuel flow, sea level static, max AB: F110-GE-129 29,000 lbf × SFC ≈ 1.9 ≈ 25 t/h; F119 (estimate) ≈ 2 × 26 t/h
  if (fighter(id)) {
    const f = model(id);
    f.reset({ x: 0, z: 0, heading: 0 }, flatWorld(), {});
    const inp = input({ throttle: 1, brake: 1 });
    fly(f, flatWorld(), inp, 15);
    const ff = f.pp.st.fuelFlow * 3600, lbPerLbfH = (f.pp.st.fuelFlow * 3600 / 0.4536) / (f.pp.st.thrust / 4.44822);
    const [lo, hi] = SPECS[id].published.test ? SPECS[id].published.test.abFuel : singleJet(id) ? [23000, 27500] : [48000, 62000];
    check(id, `Max-AB fuel flow SL static ${lo / 1000}–${hi / 1000} t/h (overall SFC ≈ 1.7–2.0 lb/lbf/h)`, ff > lo && ff < hi, `${ff.toFixed(0)} kg/h, SFC ${lbPerLbfH.toFixed(2)} lb/lbf/h`);
  }
  // tail-first touchdown: the tail skid touches first, then the mains come down. The touchdown event and the
  // hard-landing checks key on the first WHEEL contact (they keyed on any contact, so a tail-first landing skipped both).
  // Set-up: pitched 3° past the tail-strike angle, tail 2 cm into the ground, mains above it, tail velocity ≈ 0;
  // nose-down rate w rotates the mains onto the runway at ≈ w × (tail-to-main arm).
  {
    const world = flatWorld();
    const tailFirst = (w) => {
      const f = model(id);
      f.reset({ x: 0, z: -1500, heading: 0, altitude: ELEV + 30, speed: 45 }, world, { approach: true, throttle: 0 });
      const tail = f._structure.find((s) => s.kind === 'tail');
      const th = (f.tailStrikeDeg + 3) * RAD, c = Math.cos(th), sn = Math.sin(th);
      f._quat.set(Math.sin(th / 2), 0, 0, Math.cos(th / 2));
      const yTail = tail.r.y * c - tail.r.z * sn;
      f._pos.y = ELEV - 0.02 - yTail;
      f._omega.set(-w, 0, 0);
      // CG velocity so the tail point is about still vertically: ω × r_tail (world) has y = w·(r.y·sn + r.z·c)
      f.velocity.set(0, -0.2 - w * (tail.r.y * sn + tail.r.z * c), -45);
      f._airTime = 5;
      let td = 0, vs = null, tailFirst = false;
      f.on('touchdown', (e) => { td++; vs = e.verticalSpeed; });
      fly(f, world, input({ throttle: 0 }), 6, 1 / 60, (t, f) => { if (td === 0 && f.tailStrike) tailFirst = true; });
      return { f, td, vs, tailFirst };
    };
    const soft = tailFirst(0.05), hard = tailFirst(1.2);
    check(id, 'Tail-first touchdown: the mains coming down give one touchdown event; slammed down → hard-landing crash',
      soft.tailFirst && !soft.f.crashed && soft.td === 1 && soft.vs < 0 && hard.tailFirst && hard.f.crashed && /çok sert iniş|uçak yere çakıldı/i.test(hard.f.crashReason),
      `soft: tail first ${soft.tailFirst}, ${soft.td} event(s) at ${soft.vs?.toFixed(2)} m/s, crash ${soft.f.crashed ? soft.f.crashReason : 'no'}; hard: ${hard.f.crashReason || 'no crash'}`);
  }
}

// 737 full rudder, landing configuration, 160 KIAS: static balance from the model's own coefficients. Steady sideslip
// where the yawing moment of full rudder is cancelled (Cn = 0), and the wheel needed to cancel the rolling moment
// (dihedral + rudder roll) there: β ≈ 15–22°, wheel < 100 % (the 737's lateral control beats full rudder at landing
// speeds; the rudder-hardover crossover ≈ 187 kt was flaps 1). Was β 32° (Cnb 0.13 / Cndr 0.07) and Cldr had the wrong sign
// (rudder roll added to the dihedral roll): wheel > 100 %.
if (IDS.includes('b737')) {
  const spec = SPECS.b737, f = model('b737'), world = flatWorld();
  f.reset({ x: 0, z: 0, heading: 0, altitude: 1000, speed: tasFromCas(160 * KT, 1000) }, world, { flapIndex: spec.landingFlapIndex, gearDown: true });
  const st = { ...f._aeroSt, phat: 0, qhat: 0, rhat: 0 }, co = {};
  const mom = (b) => { st.beta = b * RAD; return f.aero.moments(st, co); };
  // right rudder (+) yaws the nose right: the sideslip settles at β < 0 (wind from the left), Cnβ·sin β = −Cnδr
  let lo = -60, hi = 0;
  for (let k = 0; k < 50; k++) { const b = (lo + hi) / 2; mom(b); if (co.Cn + co.Cndr > 0) hi = b; else lo = b; }
  mom(hi);
  const beta = -hi;
  const wheel = Math.abs(co.Cl + co.Cldr) / co.Clda;
  check('b737', 'Full rudder at 160 KIAS (flaps 40): steady sideslip β 15–22°, wheel to hold the wings < 85 %', beta > 15 && beta < 22 && wheel < 0.85,
    `β ${beta.toFixed(1)}°, wheel ${(wheel * 100).toFixed(0)} %`);
  note('b737', 'Full rudder steady sideslip 160 KIAS flaps 40 (static)', `β ${beta.toFixed(1)}°, wheel ${(wheel * 100).toFixed(0)} %`, '≈15–20° (estimate), lateral control > rudder');
}

// ======================================================================================================
// weather (src/flight/weather.js): wind + boundary-layer shear, Dryden turbulence, ISA temperature deviation
const stateKey = (f) => [f.position.x, f.position.y, f.position.z, f.velocity.x, f.velocity.y, f.velocity.z, f.ias, f.fuel].join(',');
for (const id of IDS) {
  const spec = SPECS[id], F = fighter(id), world = flatWorld();
  // weather switched off again = the model that never had any (no new arithmetic on the default path)
  {
    const a = model(id), b = model(id);
    b.setWeather({ windKt: 30, turbulence: 'severe', oatDevC: 20 }); b.setWeather(null);
    for (const f of [a, b]) { f.reset({ x: 0, z: 0, heading: 20, altitude: 1500, speed: F ? 200 : 140 }, world); fly(f, world, input({ throttle: f.throttle, roll: 0.2 }), 10); }
    check(id, 'Weather: setWeather(null) flies bit-identical to a model that never had weather', stateKey(a) === stateKey(b));
  }
  // Galilean invariance: uniform wind (above the 300 m boundary layer), no turbulence → the still-air flight carried along
  {
    const a = model(id), b = model(id);
    b.setWeather({ windFromDeg: 250, windKt: 25 });
    const start = { x: 0, z: 0, heading: 30, altitude: 3000, speed: F ? 220 : 140 };
    a.reset(start, world); b.reset(start, world);
    const W = b.windAt(), i = input({ throttle: a.throttle, pitch: 0.05, roll: 0.25 });
    fly(a, world, i, 20); fly(b, world, { ...i }, 20);
    const t = b._time;
    const dx = b._pos.x - W.x * t - a._pos.x, dz = b._pos.z - W.z * t - a._pos.z, dy = b._pos.y - a._pos.y;   // (_pos: the integrated state; position is render-interpolated)
    const ok = Math.hypot(dx, dy, dz) < 1e-6 * (1 + Math.hypot(W.x, W.z) * t) && Math.abs(b.ias - a.ias) < 1e-9 && Math.abs(b.fuel - a.fuel) < 1e-9 && a._time === b._time;
    check(id, 'Weather: uniform wind = the still-air flight + W·t (Galilean); IAS, fuel identical', ok,
      `Δpos ${Math.hypot(dx, dy, dz).toExponential(1)} m after ${t.toFixed(1)} s in ${(Math.hypot(W.x, W.z) / KT).toFixed(1)} kt, ΔIAS ${(b.ias - a.ias).toExponential(1)}`);
  }
  // airborne reset in a crosswind: the speed is through the air, the nose on the requested heading, the track drifts
  {
    const f = model(id);
    f.setWeather({ windFromDeg: 90, windKt: 20 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 1000, speed: tasFromCas((F ? 250 : 160) * KT, 1000) }, world);
    const w = f.windAt(), track = Math.atan2(f.velocity.x, -f.velocity.z) / RAD, want = Math.atan2(w.x, f.airspeed) / RAD;
    check(id, 'Weather: reset in a 20 kt crosswind: IAS as requested, heading as requested, track drifts by atan(W/TAS)',
      Math.abs(f.ias / KT - (F ? 250 : 160)) < 0.05 && Math.abs(((f.heading + 540) % 360) - 180) < 0.01 && Math.abs(track - want) < 0.2,
      `IAS ${(f.ias / KT).toFixed(2)} kt, heading ${f.heading.toFixed(2)}°, track ${track.toFixed(2)}° (want ${want.toFixed(2)}°)`);
  }
  // takeoff roll to a fixed IAS: shorter into the wind, longer with it
  {
    const roll = (cfg) => {
      const f = model(id); f.setWeather(cfg);
      f.reset({ x: 0, z: 0, heading: 0 }, world, { parkingBrake: false });
      const vr = F ? 150 * KT : 140 * KT, inp = input({ throttle: 1 });
      fly(f, world, inp, 90, 1 / 60, (t, f) => { inp.yaw = clamp(-f.position.x * 0.05, -1, 1); if (f.ias >= vr) return false; });
      return -f.position.z;
    };
    const d0 = roll(null), dh = roll({ windFromDeg: 0, windKt: 20 }), dt = roll({ windFromDeg: 180, windKt: 10 });
    const rh = dh / d0 - 1, rt = dt / d0 - 1;
    check(id, 'Weather: ground roll to rotation IAS: 20 kt headwind −15…−32 %, 10 kt tailwind +7…+25 %', rh > -0.32 && rh < -0.15 && rt > 0.07 && rt < 0.25,
      `still ${d0.toFixed(0)} m, headwind ${(rh * 100).toFixed(1)} %, tailwind ${(rt * 100).toFixed(1)} %`);
  }
  // crosswind on the runway, brakes set, full power run-up: the aircraft stays upright and on its wheels
  {
    const f = model(id);
    f.setWeather({ windFromDeg: 90, windKt: 30, gustKt: 42, turbulence: 'moderate', seed: 3 });
    f.reset({ x: 0, z: 0, heading: 0 }, world);
    fly(f, world, input({ throttle: F ? spec.abDetent : 0.6, brake: 1 }), 20);
    check(id, 'Weather: parked in a 30 kt crosswind gusting 42, brakes set, run-up: no crash, stays upright', !f.crashed && Math.abs(f.roll) < 3,
      f.crashed ? f.crashReason : `roll ${f.roll.toFixed(2)}°`);
  }
  // parked, idle, brakes set, steady 30 kt crosswind for 120 s: the static friction holds it (over the ground: the
  // airspeed never falls to 0 in wind); braking to a stop in a 10 kt tail wind: no snap to 0 at airspeed 0
  {
    const f = model(id);
    f.setWeather({ windFromDeg: 90, windKt: 30 });
    f.reset({ x: 0, z: 0, heading: 0 }, world);
    const h0 = f.heading;
    fly(f, world, input({ throttle: 0, brake: 1 }), 120);
    const moved = Math.hypot(f.position.x, f.position.z), turned = Math.abs(((f.heading - h0 + 540) % 360) - 180);
    const g = model(id);
    g.setWeather({ windFromDeg: 180, windKt: 10 });
    g.reset({ x: 0, z: 0, heading: 0 }, world, { parkingBrake: false });
    const inp = input({ throttle: 1 });
    let maxJump = 0, prev = null;
    fly(g, world, inp, 90, 1 / 60, (t, g, inp) => {
      if (g.groundSpeed > 15) { inp.throttle = 0; inp.brake = 1; }
      if (prev != null && inp.brake) maxJump = Math.max(maxJump, prev - g.groundSpeed);
      prev = g.groundSpeed;
      if (inp.brake && g.groundSpeed < 0.01) return false;
    });
    check(id, 'Weather: parked 120 s in a 30 kt crosswind, brakes set: holds (< 0.05 m, < 0.1°); braking in a 10 kt tail wind: no speed snap (< 0.2 m/s per frame)',
      moved < 0.05 && turned < 0.1 && maxJump < 0.2 && !f.crashed && !g.crashed, `moved ${moved.toFixed(3)} m, turned ${turned.toFixed(2)}°, max drop ${maxJump.toFixed(2)} m/s/frame`);
  }
  // turbulence: the same seed flies the same flight, another seed another; nz RMS at cruise in moderate turbulence
  {
    const run = (seed) => {
      const f = model(id);
      f.setWeather({ turbulence: 'moderate', seed });
      f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: F ? 220 : 140 }, world);
      const inp = input({ throttle: f.throttle });
      let s2 = 0, n = 0;
      fly(f, world, inp, 120, 1 / 60, (t, f, inp) => { inp.pitch = clamp(-f.verticalSpeed * 0.02, -0.3, 0.3); inp.roll = clamp(-f.roll * 0.03, -0.3, 0.3); if (t > 10) { s2 += (f.gForce - 1) ** 2; n++; } });
      return { key: stateKey(f), nz: Math.sqrt(s2 / n), crashed: f.crashed };
    };
    const a = run(11), b = run(11), c = run(12);
    check(id, 'Weather: turbulence repeats with the seed (same seed → same flight, other seed → other); moderate nz RMS 0.03–0.3 g',
      a.key === b.key && a.key !== c.key && !a.crashed && a.nz > 0.03 && a.nz < 0.3, `nz RMS ${a.nz.toFixed(3)} g`);
    note(id, 'Moderate turbulence at 3 km: nz RMS (gentle attitude-holding pilot)', `${a.nz.toFixed(3)} g`, '≈0.1–0.2 g (airliner, MIL-F-8785C moderate)');
  }
  // windy climb through the boundary layer: power up, a fixed climb attitude from 150 to 600 m AGL; a 25 kt head wind
  // (growing with height: shear) leaves the climb time (air mass) about the same and shortens the distance over the ground
  {
    const climb = (cfg) => {
      const f = model(id); f.setWeather(cfg);
      f.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + 150, speed: (F ? 300 : 180) * KT }, world);
      const inp = input({ throttle: f.throttle }), th = F ? 15 : 8;
      const t = fly(f, world, inp, 240, 1 / 60, (t, f, inp) => {
        inp.throttle = Math.min(1, inp.throttle + 0.5 / 60);   // (the lever picks up from its present position)
        inp.pitch = clamp(0.06 * (th - f.pitch), -0.5, 0.5); inp.roll = clamp(-f.roll * 0.03, -0.3, 0.3);
        if (f.agl >= 600) return false;
      });
      return { t, d: -f.position.z, crashed: f.crashed, crashReason: f.crashReason, agl: f.agl };
    };
    const a = climb(null), b = climb({ windFromDeg: 0, windKt: 25 });
    const rt = b.t / a.t - 1, rd = b.d / a.d - 1;
    check(id, 'Weather: windy climb 150→600 m AGL at a fixed climb attitude: time within ±15 % of still air, 25 kt head wind −10…−45 % ground distance',
      !a.crashed && !b.crashed && a.agl >= 600 && b.agl >= 600 && Math.abs(rt) < 0.15 && rd < -0.1 && rd > -0.45, `${a.crashed || b.crashed ? `crash ${a.crashReason ?? ""} ${b.crashReason ?? ""} ` : ""}still ${a.t.toFixed(1)} s / ${a.d.toFixed(0)} m, head wind ${(rt * 100).toFixed(1)} % time, ${(rd * 100).toFixed(1)} % distance`);
  }
  // crosswind autoland (airliners): the localizer crabs into the wind (drift correction), the flare decrabs (rudder) with
  // a wing-low bank; touchdown on the centerline, nose on the runway course, inside the CAT III sink window
  if (!F) for (const kt of [15, 25]) {
    const w = flatWorld({ runways: TEST_RUNWAYS, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050 });
    const f = model(id);
    f.setWeather({ windFromDeg: 90, windKt: kt });
    const d = 8000;
    f.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 * RAD) }, w, {});
    const inp = input({ throttle: f.throttle });
    f.step(0, inp, w); f.command('autopilot');
    let td = null, crab = 0;
    f.on('touchdown', (e) => { if (!td) td = { x: f.position.x, vs: e.verticalSpeed, hdg: ((f.heading + 540) % 360) - 180, roll: e.roll }; });
    fly(f, w, inp, 200, 1 / 60, (t, f) => { if (f.agl > 100 && f.agl < 300) crab = ((f.heading + 540) % 360) - 180; if (td && f.groundSpeed < 20) return false; });
    check(id, `Weather: ${kt} kt crosswind autoland: crabbed on the final, touchdown within ±5 m of the centerline, decrabbed (|hdg| < 2°), wings ≤ 6°, sink 0.3–1.25 m/s`,
      td && !f.crashed && crab > 3 && Math.abs(td.x) < 5 && Math.abs(td.hdg) < 2 && Math.abs(td.roll) < 6 && -td.vs > 0.3 && -td.vs < 1.25 && Math.abs(f.position.x) < 5,
      td ? `final crab ${crab.toFixed(1)}°, touchdown x ${td.x.toFixed(1)} m, heading ${td.hdg.toFixed(1)}°, roll ${td.roll.toFixed(1)}°, sink ${(-td.vs).toFixed(2)} m/s, stop x ${f.position.x.toFixed(1)} m` : f.crashReason ?? 'no touchdown');
  }
  // calm weather (seed only / zero wind): the wind laws stay off (no LOC drift term, no flare decrab), the autoland
  // trajectory is bit-identical to no weather through touchdown
  if (!F) {
    const run = (wx) => {
      const w = flatWorld({ runways: TEST_RUNWAYS, isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050 });
      const f = model(id);
      if (wx) f.setWeather(wx);
      const d = 6000;
      f.reset({ x: 40, z: d - 300, heading: 3 * RAD, altitude: ELEV + d * Math.tan(3 * RAD) }, w, {});
      const inp = input({ throttle: f.throttle });
      f.step(0, inp, w); f.command('autopilot');
      const tr = []; let td = false, dc = false;
      f.on('touchdown', () => { td = true; });
      fly(f, w, inp, 150, 1 / 60, (t, f) => { tr.push(f.position.x, f.position.y, f.heading); if (f.ap.st.decrab) dc = true; if (td && f.groundSpeed < 30) return false; });
      return { tr, td, dc, crashed: f.crashed };
    };
    const a = run(null), b = run({ seed: 7 }), c = run({ windFromDeg: 90, windKt: 0, oatDevC: 0, seed: 3 });
    const same = (u) => u.tr.length === a.tr.length && u.tr.every((v, i) => Object.is(v, a.tr[i]));
    check(id, 'Weather: calm settings (seed only, zero wind): LOC drift / flare decrab off, autoland trajectory bit-identical to no weather',
      a.td && !a.crashed && same(b) && same(c) && !b.dc && !c.dc, `touchdown ${a.td}, seed-only ${same(b) ? 'identical' : 'differs'}, zero wind ${same(c) ? 'identical' : 'differs'}, decrab ${b.dc || c.dc}`);
  }
  // OAT: a hot day lengthens the ground roll (lower density, and above ISA+15 less thrust for the airliners)
  {
    const roll = (dT) => {
      const f = model(id); f.setWeather(dT ? { oatDevC: dT } : null);
      f.reset({ x: 0, z: 0, heading: 0 }, world, { parkingBrake: false });
      const vr = F ? 150 * KT : 140 * KT, inp = input({ throttle: 1 });
      fly(f, world, inp, 90, 1 / 60, (t, f) => { if (f.ias >= vr) return false; });
      return -f.position.z;
    };
    const d0 = roll(0), d30 = roll(30), r = d30 / d0 - 1;
    check(id, 'Weather: ISA+30 lengthens the ground roll to rotation IAS by 10–45 %', r > 0.1 && r < 0.45, `ISA ${d0.toFixed(0)} m, ISA+30 ${d30.toFixed(0)} m (${(r * 100).toFixed(1)} %)`);
  }
}
// ISA deviation: density and TAS at a fixed IAS (sea level, ISA+20: ρ −6.5 %, TAS +3.4 %)
{
  const a = isa(0, {}), b = isa(0, {}, 20);
  const dr = b.rho / a.rho - 1, dv = tasFromCas(150 * KT, 0, 20) / tasFromCas(150 * KT, 0) - 1;
  check('common', 'ISA+20 at sea level: ρ −6.5 % (±0.3), TAS at 150 KIAS +3.4 % (±0.3), pressure unchanged, standard-day σ kept',
    Math.abs(dr + 0.065) < 0.003 && Math.abs(dv - 0.034) < 0.003 && a.p === b.p && b.sigmaIsa === a.sigma, `ρ ${(dr * 100).toFixed(2)} %, TAS ${(dv * 100).toFixed(2)} %`);
}
// Dryden statistics from the weather module (10 min, cruise, moderate): mean ≈ 0, σ ±12 %, correlation time ≈ L/V ±25 %
{
  const w = makeWeather(normalizeWeather({ turbulence: 'moderate', seed: 5 }));
  const dt = 1 / 240, V = 140, N = 240 * 600, us = new Float64Array(N);
  for (let k = 0; k < N; k++) { weatherAdvance(w, dt, 3000, V, 0); us[k] = w.gu; }
  let m = 0; for (const u of us) m += u; m /= N;
  let v = 0; for (const u of us) v += (u - m) ** 2; v /= N;
  const lag = Math.round((533 / V) / dt);
  let c = 0; for (let k = 0; k + lag < N; k++) c += (us[k] - m) * (us[k + lag] - m); c /= (N - lag) * v;
  const sd = Math.sqrt(v);
  check('common', 'Dryden u-gust at cruise, moderate: |mean| < 0.6 m/s, σ 3.0 m/s ±12 %, autocorrelation at L/V ≈ e⁻¹ (0.25–0.5)',
    Math.abs(m) < 0.6 && Math.abs(sd - 3) < 0.36 && c > 0.25 && c < 0.5, `mean ${m.toFixed(2)}, σ ${sd.toFixed(2)}, ρ(L/V) ${c.toFixed(2)}`);
}

// ======================================================================================================
// report
let failed = 0;
const pad = (s, n) => String(s).padEnd(n);
for (const id of ['common', ...IDS]) {
  const rows = results[id] || [];
  if (!rows.length) continue;
  console.log(`\n=== ${id === 'common' ? 'common' : SPECS[id].name} ${'='.repeat(Math.max(0, 90 - id.length))}`);
  for (const r of rows) {
    if (!r.ok) failed++;
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${pad(r.name, 78)} ${r.detail}`);
  }
  if (measured[id]) {
    console.log(`  --- measured vs real ---`);
    for (const m of measured[id]) console.log(`  ${pad(m.name, 52)} ${pad(m.value, 26)} real: ${m.real}`);
  }
}
const total = Object.values(results).reduce((a, r) => a + r.length, 0);
console.log(`\n${total - failed}/${total} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

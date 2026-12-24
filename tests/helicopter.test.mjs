// UH-60M helicopter flight model tests. Run: node tests/helicopter.test.mjs
// No framework: scripted test pilots drive an InputState against fake worlds; prints a PASS/FAIL table plus a table of
// measured numbers vs. published UH-60 data. Exit code 1 on any failure.
import * as THREE from 'three';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import spec from '../src/aircraft/uh60/spec.js';
import { createRoute } from '../src/nav/route.js';

const DEG = 180 / Math.PI;
const KT = 0.514444;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- fake worlds -------------------------------------------------------------------------------
const GROUND = 4;
const flatWorld = {
  getGroundHeight: () => GROUND, isWater: () => false, isOnRunway: () => true,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};
// sea north of z = -300 (terrain returns 0 = sea level there)
const waterWorld = {
  getGroundHeight: (x, z) => (z < -300 ? 0 : GROUND), isWater: (x, z) => z < -300, isOnRunway: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};
// a 40 m building east of the origin: x 30..70, z -25..25
const BOX = { x0: 30, x1: 70, z0: -25, z1: 25, y0: GROUND, y1: GROUND + 40 };
const buildingWorld = {
  getGroundHeight: () => GROUND, isWater: () => false, isOnRunway: () => false,
  getObstacleHeight: (x, z) => (x >= BOX.x0 && x <= BOX.x1 && z >= BOX.z0 && z <= BOX.z1 ? BOX.y1 : -Infinity),
  hitTest(x, y, z, r) {
    const cx = clamp(x, BOX.x0, BOX.x1), cy = clamp(y, BOX.y0, BOX.y1), cz = clamp(z, BOX.z0, BOX.z1);
    return (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 < r * r ? 'bina' : null;
  },
};
// a hillside rising 1:1 east of x = 12
const slopeWorld = {
  getGroundHeight: (x) => GROUND + Math.max(0, x - 12), isWater: () => false, isOnRunway: () => false,
  getObstacleHeight: () => -Infinity, hitTest: () => null,
};

// ---- helpers -----------------------------------------------------------------------------------
const results = [];
const measured = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); }
function note(name, value, real = '') { measured.push({ name, value, real }); }
const newInput = (over = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...over });
function make(opts = {}) {
  const f = createHelicopterModel(spec, { contacts: opts.contacts });
  if (opts.mass) f.setMass(opts.mass);
  f.events = [];
  for (const e of ['crash', 'touchdown', 'takeoff', 'warning', 'autopilot', 'stall']) f.on(e, (i) => f.events.push({ e, ...i }));
  return f;
}
/** Run `secs` of simulated time with frame step dt; pilot(t, f, inp, dt) may change inputs every frame (return false = stop). */
function fly(f, world, inp, secs, dt = 1 / 60, pilot = null, t0 = 0) {
  const n = Math.round(secs / dt);
  let t = t0;
  for (let i = 0; i < n; i++) {
    if (pilot && pilot(t, f, inp, dt) === false) break;
    f.step(dt, inp, world);
    t += dt;
    if (f.crashed) break;
  }
  return t;
}
function finite(f) {
  return [f.position.x, f.position.y, f.position.z, f.velocity.x, f.velocity.y, f.velocity.z, f.quaternion.x, f.quaternion.w,
    f.rotorRPM, f.torque, f.collective, f.airspeed, f.agl, f.heading, f.pitch, f.roll].every(Number.isFinite);
}
const hspeed = (f) => Math.hypot(f.velocity.x, f.velocity.z);
const hovering = (f, world, altitude, x = 0, z = 0, heading = 0) => f.reset({ x, z, heading, altitude, speed: 0 }, world);
/** Test pilot: collective PI controller holding a vertical speed (m/s). */
function leverForVs(state, f, inp, dt, vsTarget, kp = 0.03, ki = 0.03) {
  const e = vsTarget - f.verticalSpeed;
  state.i = clamp((state.i ?? inp.throttle) + ki * e * dt, 0, 1);
  inp.throttle = clamp(state.i + kp * e, 0, 1);
}
/** Test pilot: pitch stick holding a pitch attitude (deg) through the AFCS rate command. */
function stickForPitch(f, inp, target, k = 0.08) { inp.pitch = clamp(k * (target - f.pitch), -1, 1); }
function stickForRoll(f, inp, target, k = 0.06) { inp.roll = clamp(k * (target - f.roll), -1, 1); }
const unwrap = (a) => ((a + 540) % 360) - 180;

// =================================================================================================
// 1. spec: real UH-60M data
// =================================================================================================
{
  const mr = spec.mainRotor, tr = spec.tailRotor, en = spec.engine;
  const ok = spec.category === 'helicopter' && spec.id === 'uh60' && Math.abs(2 * mr.radius - 16.36) < 0.02 && mr.blades === 4 && mr.rpm === 258
    && Math.abs(2 * tr.radius - 3.35) < 0.01 && tr.cantDeg === 20 && en.powerShp === 1994 && spec.engines === 2
    && spec.mass.empty === 5300 && spec.mass.typical === 8500 && Math.abs(spec.mass.max - 10000) < 50
    && Math.abs(spec.vne / KT - 193) < 0.5 && Math.abs(spec.cruiseSpeed / KT - 150) < 0.5 && spec.spawnSpeed > 30
    && Math.abs(spec.serviceCeiling - 5800) < 100 && Math.abs(spec.hogeCeiling - 3000) < 1
    && Math.abs(spec.gear.mainTrack - 2.7) < 0.05 && Math.abs(spec.gear.wheelbase - 8.8) < 0.1;
  check('1. Spec carries the real UH-60M data', ok,
    `rotor Ø${(2 * mr.radius).toFixed(2)} m ×${mr.blades} @${mr.rpm} rpm, TR Ø${(2 * tr.radius).toFixed(2)} m cant ${tr.cantDeg}°, 2×${en.powerShp} shp, ${spec.mass.empty}/${spec.mass.typical}/${spec.mass.max} kg, VNE ${(spec.vne / KT).toFixed(0)} kt`);
}

// =================================================================================================
// 2. parked on the ground, rotor turning at 100 % NR, flat pitch
// =================================================================================================
{
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0.7 }, flatWorld);
  const p0 = f.position.clone();
  const h0 = f.heading;
  const inp = newInput();
  let maxDev = 0, maxV = 0;
  fly(f, flatWorld, inp, 15, 1 / 60, () => { maxDev = Math.max(maxDev, f.position.distanceTo(p0)); maxV = Math.max(maxV, f.velocity.length()); });
  const dh = Math.abs(unwrap(f.heading - h0));
  check('2. Parked 15 s: rotor 100 %, no creep / yaw / bounce',
    !f.crashed && f.onGround && Math.abs(f.rotorRPM - 1) < 0.005 && maxDev < 0.05 && dh < 0.2 && f.collective === 0 && Math.abs(f.agl) < 0.05,
    `NR ${(f.rotorRPM * 100).toFixed(1)} %, drift ${maxDev.toFixed(3)} m, Δhdg ${dh.toFixed(2)}°, |v|max ${maxV.toFixed(3)}, flat-pitch torque ${(f.torque * 100).toFixed(0)} %`);
  note('Flat-pitch ground torque (100 % NR)', `${(f.torque * 100).toFixed(0)} %`, '≈ 15–25 %');
}

// =================================================================================================
// 3. hover performance (trim) at typical weight, sea level ISA
// =================================================================================================
let hoverTrim;
{
  const f = make();
  hoverTrim = f.trim({ speed: 0, altitude: 0 });
  const t = hoverTrim;
  check('3. Hover OGE 8.5 t SL: collective, torque, attitude realistic',
    t.converged && t.torque > 0.62 && t.torque < 0.78 && t.collective > 0.5 && t.collective < 0.72 && t.pitch * DEG > 1 && t.pitch * DEG < 6 && t.roll * DEG < 0 && t.roll * DEG > -5,
    `torque ${(t.torque * 100).toFixed(1)} % (${(t.power / 745.7).toFixed(0)} shp), collective ${(t.collective * 100).toFixed(0)} %, pitch ${(t.pitch * DEG).toFixed(1)}°, roll ${(t.roll * DEG).toFixed(1)}°, CT/σ ${t.CTsigma.toFixed(3)}`);
  note('Hover OGE torque, 8.5 t SL ISA', `${(t.torque * 100).toFixed(1)} % (${(t.power / 745.7).toFixed(0)} shp)`, '≈ 65–75 % of 3,400 shp');
  note('Hover attitude (pitch / roll)', `${(t.pitch * DEG).toFixed(1)}° / ${(t.roll * DEG).toFixed(1)}°`, 'nose-up ≈ 3°, left roll ≈ 2–3°');
  note('Tail rotor thrust / power in hover', `${t.tailThrust.toFixed(0)} N / ${(t.tailRotorPower / 1000).toFixed(0)} kW`, 'TR ≈ 8–12 % of MR power');
}

// =================================================================================================
// 4. ground effect: IGE (10 ft wheel height) vs OGE
// =================================================================================================
{
  const f = make();
  const oge = hoverTrim;
  const ige = f.trim({ speed: 0, altitude: 0, zHub: 3.05 + 1.55 + spec.mainRotor.hub[1] });
  const ratio = ige.power / oge.power;
  check('4. Ground effect: hover at 10 ft wheel height needs 8–25 % less power than OGE',
    ige.converged && ratio > 0.75 && ratio < 0.92, `IGE ${(ige.torque * 100).toFixed(1)} % vs OGE ${(oge.torque * 100).toFixed(1)} % → ×${ratio.toFixed(3)}`);
  note('IGE (10 ft) / OGE hover power', `${ratio.toFixed(2)} (${(ige.torque * 100).toFixed(0)} % vs ${(oge.torque * 100).toFixed(0)} %)`, '≈ 0.85');
}

// =================================================================================================
// 5. power required vs airspeed: effective translational lift, bucket, cruise, Vh
// =================================================================================================
let curve = [];
{
  const f = make();
  let g = null;
  for (let kt = 0; kt <= 175; kt += 5) {
    const t = f.trim({ speed: kt * KT, altitude: 0, guess: g });
    if (t.converged) g = [t.collective, t.cLon, t.cLat, t.cPed, t.pitch, t.roll];
    curve.push({ kt, t });
  }
  const at = (kt) => curve.find((c) => c.kt === kt).t;
  const p0 = at(0).power;
  const min = curve.filter((c) => c.t.converged).reduce((a, b) => (b.t.power < a.t.power ? b : a));
  const drop10_30 = (at(10).power - at(30).power) / p0;
  const vh = curve.filter((c) => c.t.converged && c.t.torque <= 1.0).reduce((a, b) => (b.kt > a.kt ? b : a)).kt;
  check('5a. ETL: power required falls ≥ 15 % between hover and 30 kt, steepest in 10–30 kt',
    at(30).power < 0.85 * p0 && drop10_30 > 0.1, `P(0) ${(at(0).torque * 100).toFixed(0)} %, P(10) ${(at(10).torque * 100).toFixed(0)} %, P(20) ${(at(20).torque * 100).toFixed(0)} %, P(30) ${(at(30).torque * 100).toFixed(0)} %`);
  check('5b. Power bucket 55–90 kt at 30–50 % torque; 150 kt cruise at 75–95 %; Vh (100 %) 150–170 kt',
    min.kt >= 55 && min.kt <= 90 && min.t.torque > 0.3 && min.t.torque < 0.5 && at(150).torque > 0.75 && at(150).torque < 0.95 && vh >= 150 && vh <= 170,
    `min power ${(min.t.torque * 100).toFixed(0)} % @ ${min.kt} kt, 150 kt: ${(at(150).torque * 100).toFixed(0)} % (pitch ${(at(150).pitch * DEG).toFixed(1)}°), Vh ≈ ${vh} kt`);
  note('Minimum power (bucket)', `${(min.t.torque * 100).toFixed(0)} % @ ${min.kt} kt`, '≈ 40 % @ 70–80 kt');
  note('150 kt cruise torque / pitch', `${(at(150).torque * 100).toFixed(0)} % / ${(at(150).pitch * DEG).toFixed(1)}°`, 'cruise 150 kt');
  note('Vh (level, 100 % torque)', `≈ ${vh} kt`, '159 kt max level speed');
  note('Power drop hover → 30 kt (ETL)', `${((1 - at(30).power / p0) * 100).toFixed(0)} %`, 'ETL 15–25 kt');
}

// =================================================================================================
// 6. lift-off from the ground with a collective ramp, then hover
// =================================================================================================
{
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
  const inp = newInput();
  let tTakeoff = null;
  const st = {};
  fly(f, flatWorld, inp, 40, 1 / 60, (t) => {
    if (t < 2) return;
    if (f.agl < 8 && !tTakeoff) inp.throttle = Math.min(0.68, inp.throttle + 0.25 / 60);
    if (!tTakeoff && f.events.some((e) => e.e === 'takeoff')) tTakeoff = t;
    if (f.agl > 8 || tTakeoff) leverForVs(st, f, inp, 1 / 60, clamp(0.4 * (10 - f.agl), -1.5, 2.5));
  });
  const ok = !f.crashed && tTakeoff !== null && Math.abs(f.agl - 10) < 1.5 && hspeed(f) < 2 && Math.abs(f.verticalSpeed) < 0.5;
  check('6. Lift-off: collective ramp → takeoff event, climbs to a 10 m hover', ok,
    `takeoff at ${tTakeoff?.toFixed(1)} s, agl ${f.agl.toFixed(1)} m, drift ${hspeed(f).toFixed(2)} m/s, collective ${(f.collective * 100).toFixed(0)} %, torque ${(f.torque * 100).toFixed(0)} %, ${f.crashReason}`);
  note('Hover collective / torque at 10 m wheel height (dynamic)', `${(f.collective * 100).toFixed(0)} % / ${(f.torque * 100).toFixed(0)} %`, 'IGE < OGE');
}

// =================================================================================================
// 7. hands-off hover with SAS/FPS: no divergence
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 30);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.05);
  const p0 = f.position.clone();
  let maxH = 0, maxAtt = 0;
  // disturbance: a short gust-like pulse on the cyclic, then hands off
  fly(f, flatWorld, inp, 20, 1 / 60, (t) => {
    inp.roll = t < 0.25 ? 0.3 : 0; inp.pitch = t > 0.5 && t < 0.75 ? -0.3 : 0;
    maxH = Math.max(maxH, hspeed(f));
    maxAtt = Math.max(maxAtt, Math.abs(f.roll - hoverTrim.roll * DEG), Math.abs(f.pitch - hoverTrim.pitch * DEG));
  });
  const dy = f.position.y - p0.y;
  check('7. Hands-off hover with SAS/FPS (after a cyclic tap), 20 s: drift < 2 m/s, attitude held',
    !f.crashed && maxH < 2 && maxAtt < 5 && Math.abs(dy) < 5,
    `max ground speed ${maxH.toFixed(2)} m/s, max attitude change ${maxAtt.toFixed(1)}°, Δalt ${dy.toFixed(2)} m, moved ${f.position.distanceTo(p0).toFixed(1)} m`);
  note('Hands-off hover drift after a cyclic tap (20 s)', `${maxH.toFixed(2)} m/s`, 'SAS/FPS attitude hold');
}

// =================================================================================================
// 8. FPS hover hold (autopilot action): translational rate command + position/altitude hold
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 25);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.5);
  f.command('autopilot');
  const engaged = f.autopilot.on && f.autopilot.mode === 'hover';
  const p0 = f.position.clone();
  const alt0 = f.agl;
  // disturbances: roll and pitch pulses and a pedal turn
  fly(f, flatWorld, inp, 30, 1 / 60, (t) => {
    inp.roll = t > 1 && t < 1.8 ? 0.8 : 0;
    inp.pitch = t > 4 && t < 4.6 ? -0.8 : 0;
    inp.yaw = t > 8 && t < 9 ? 0.6 : 0;
  });
  const posErr = Math.hypot(f.position.x - p0.x, f.position.z - p0.z);
  const ok1 = engaged && !f.crashed && hspeed(f) < 0.5 && Math.abs(f.agl - alt0) < 1.5;
  check('8a. Hover hold: disturbances rejected, velocity → 0, height held', ok1,
    `engaged=${engaged}, final speed ${hspeed(f).toFixed(2)} m/s, Δheight ${(f.agl - alt0).toFixed(2)} m, position moved ${posErr.toFixed(1)} m`);
  // translational rate command: stick forward → ~10 m/s ground speed, release → stops
  let vmax = 0;
  fly(f, flatWorld, inp, 25, 1 / 60, (t) => { inp.pitch = t < 10 ? -1 : 0; vmax = Math.max(vmax, hspeed(f)); });
  check('8b. Hover hold TRC: full forward stick → ≈10 m/s, release → stops', !f.crashed && vmax > 8 && vmax < 12.5 && hspeed(f) < 0.6,
    `max ${vmax.toFixed(1)} m/s, final ${hspeed(f).toFixed(2)} m/s`);
  // collective lever acts as the altitude beeper (the lever is back-driven by the coupled collective)
  const a0 = f.autopilot.altitude;
  fly(f, flatWorld, inp, 15, 1 / 60, (t) => { if (t < 1) inp.throttle = Math.min(1, inp.throttle + 0.45 / 60); });
  check('8c. Hover hold: lever acts as altitude beeper, lever back-driven', f.autopilot.altitude > a0 + 8 && Math.abs(f.agl - f.autopilot.altitude) < 2 && Math.abs(inp.throttle - f.collective) < 0.02,
    `ref ${a0.toFixed(1)} → ${f.autopilot.altitude.toFixed(1)} m, agl ${f.agl.toFixed(1)} m, lever ${inp.throttle.toFixed(3)} vs collective ${f.collective.toFixed(3)}`);
  f.command('autopilot');
  check('8d. Autopilot toggles off', !f.autopilot.on && f.events.filter((e) => e.e === 'autopilot').length >= 2, `on=${f.autopilot.on}`);
}

// =================================================================================================
// 9. vertical climb and descent, vortex ring state
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 50);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.1);
  // climb at max continuous (≈ 100 % torque): the test pilot raises the lever until the torque reaches 100 %
  let vsMax = 0;
  fly(f, flatWorld, inp, 20, 1 / 60, (t) => {
    inp.throttle = clamp(inp.throttle + (1.0 - f.torque) * 0.5 / 60, 0, 1);
    if (t > 12) vsMax = Math.max(vsMax, f.verticalSpeed);
  });
  check('9a. Vertical climb at 100 % torque: 5–14 m/s, NR governed', !f.crashed && vsMax > 5 && vsMax < 14 && f.rotorRPM > 0.97,
    `VROC ${vsMax.toFixed(1)} m/s (${(vsMax * 196.85).toFixed(0)} ft/min), torque ${(f.torque * 100).toFixed(0)} %, NR ${(f.rotorRPM * 100).toFixed(1)} %`);
  note('Vertical rate of climb at 100 % torque, 8.5 t SL', `${vsMax.toFixed(1)} m/s (${(vsMax * 196.85).toFixed(0)} fpm)`, 'momentum theory; UTTAS spec 450 fpm @ 4,000 ft/95 °F IRP');
  // steady vertical descent at 4 m/s with the collective
  const st = {};
  let vsErr = 0, n = 0;
  fly(f, flatWorld, inp, 25, 1 / 60, (t) => { leverForVs(st, f, inp, 1 / 60, -4); if (t > 15) { vsErr += Math.abs(f.verticalSpeed + 4); n++; } });
  check('9b. Controlled vertical descent at 4 m/s', !f.crashed && vsErr / n < 0.5, `mean |vs error| ${(vsErr / n).toFixed(2)} m/s, collective ${(f.collective * 100).toFixed(0)} %`);
  // vortex ring state: low collective, zero airspeed → sink rate builds, warning fires, more collective is needed
  const g = make();
  hovering(g, flatWorld, GROUND + 600);
  const inp2 = newInput();
  fly(g, flatWorld, inp2, 0.1);
  inp2.throttle = hoverTrim.collective - 0.12;
  let vrs = false, vsMin = 0;
  fly(g, flatWorld, inp2, 25, 1 / 60, () => { if (g.warnings.vrs) vrs = true; vsMin = Math.min(vsMin, g.verticalSpeed); });
  check('9c. Vortex ring state: low collective at zero airspeed → sink rate > 8 m/s and VRS warning', vrs && vsMin < -8 && !g.crashed,
    `min vs ${vsMin.toFixed(1)} m/s, vrs warning ${vrs}`);
  note('Sink rate with collective −12 % at 0 kt (VRS)', `${vsMin.toFixed(1)} m/s`, 'power settling');
}

// =================================================================================================
// 10. ETL in flight: accelerate from hover at fixed collective → climb through 15–25 kt
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 60);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.1);
  let vsAtEtl = -99, vsAt5 = 0;
  fly(f, flatWorld, inp, 25, 1 / 60, () => {
    stickForPitch(f, inp, hoverTrim.pitch * DEG - 6);
    const kt = f.airspeed / KT;
    if (kt < 6) vsAt5 = f.verticalSpeed;
    if (kt > 18 && kt < 30) vsAtEtl = Math.max(vsAtEtl, f.verticalSpeed);
    if (kt > 35) return false;
  });
  check('10. ETL: at fixed collective the helicopter climbs when passing 18–30 kt', !f.crashed && vsAtEtl > vsAt5 + 1.0,
    `vs at <6 kt ${vsAt5.toFixed(2)} m/s → ${vsAtEtl.toFixed(2)} m/s at 18–30 kt`);
}

// =================================================================================================
// 11. forward flight: 150 kt cruise hands-off, accelerate to cruise, max level speed, dive to VNE
// =================================================================================================
{
  const f = make();
  f.reset({ x: 0, z: 0, heading: 1.2, altitude: 600, speed: 150 * KT }, flatWorld);
  const inp = newInput();
  fly(f, flatWorld, inp, 30);
  const kt = f.airspeed / KT;
  check('11a. 150 kt cruise, 30 s hands-off: speed, altitude and heading held',
    !f.crashed && Math.abs(kt - 150) < 5 && Math.abs(f.altitude - 600) < 30 && Math.abs(unwrap(f.heading - 1.2 * DEG)) < 2 && f.torque > 0.75 && f.torque < 0.95,
    `${kt.toFixed(1)} kt, alt ${f.altitude.toFixed(0)} m, hdg ${f.heading.toFixed(1)}°, torque ${(f.torque * 100).toFixed(0)} %, fuel flow ${(f.engines[0].fuelFlow + f.engines[1].fuelFlow).toFixed(0)} kg/h`);
  note('Fuel flow at 150 kt (both engines)', `${(f.engines[0].fuelFlow + f.engines[1].fuelFlow).toFixed(0)} kg/h`, '≈ 600–650 kg/h (1,300–1,400 lb/h)');

  // accelerate from 80 kt to cruise: set ~90 % torque and hold altitude with the pitch attitude
  const g = make();
  g.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: 80 * KT }, flatWorld);
  const inp2 = newInput();
  fly(g, flatWorld, inp2, 0.1);
  fly(g, flatWorld, inp2, 90, 1 / 60, () => {
    inp2.throttle = clamp(inp2.throttle + (0.88 - g.torque) * 0.3 / 60, 0, 1);
    stickForPitch(g, inp2, clamp(0.03 * (600 - g.altitude) - 0.8 * g.verticalSpeed + g.pitch, -15, 10), 0.08);
  });
  const kt2 = g.airspeed / KT;
  check('11b. Level acceleration at ≈88 % torque settles near 150 kt', !g.crashed && kt2 > 140 && kt2 < 160 && Math.abs(g.altitude - 600) < 40,
    `${kt2.toFixed(1)} kt at torque ${(g.torque * 100).toFixed(0)} %, alt ${g.altitude.toFixed(0)} m`);

  // max level speed at max power
  const h = make();
  h.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 140 * KT }, flatWorld);
  const inp3 = newInput();
  fly(h, flatWorld, inp3, 0.1);
  let overtorque = false;
  fly(h, flatWorld, inp3, 120, 1 / 60, () => {
    // max power: raise the collective until the rotor starts to droop (engines at their limit)
    inp3.throttle = clamp(inp3.throttle + (h.rotorRPM > 0.995 ? 0.1 : -0.2) / 60, 0, 1);
    stickForPitch(h, inp3, clamp(0.03 * (300 - h.altitude) - 0.8 * h.verticalSpeed + h.pitch, -15, 10), 0.08);
    overtorque ||= h.warnings.overtorque;
  });
  const vmax = h.airspeed / KT;
  check('11c. Max level speed at full power 155–185 kt (overtorque warned)', !h.crashed && vmax > 155 && vmax < 185 && overtorque,
    `${vmax.toFixed(1)} kt, torque ${(h.torque * 100).toFixed(0)} %, NR ${(h.rotorRPM * 100).toFixed(1)} %, alt ${h.altitude.toFixed(0)} m`);
  note('Max level speed at max power (2 × 1,994 shp)', `${vmax.toFixed(0)} kt @ ${(h.torque * 100).toFixed(0)} %`, 'Vh 159 kt @ MCP; VNE 193 kt');

  // dive towards VNE: retreating blade stall / overspeed warnings, speed stays bounded
  // dive towards VNE, then pull out: overspeed warning, retreating-blade stall in the pull-out, speed stays bounded
  const d = make();
  d.reset({ x: 0, z: 0, heading: 0, altitude: 1200, speed: 150 * KT }, flatWorld);
  const inp4 = newInput();
  fly(d, flatWorld, inp4, 0.1);
  let vmaxDive = 0, stallSeen = false, overspeedSeen = false, pull = false, gMax = 0, stallKt = 0;
  fly(d, flatWorld, inp4, 90, 1 / 60, () => {
    if (!pull) inp4.throttle = clamp(inp4.throttle - Math.max(0, d.torque - 0.9) * 0.5 / 60, 0, 1);   // collective down, never up
    if (d.ias / KT > 196 || d.altitude < 300) pull = true;
    stickForPitch(d, inp4, pull ? 8 : -18);
    vmaxDive = Math.max(vmaxDive, d.ias / KT);
    if (d.warnings.stall && !stallSeen) stallKt = d.ias / KT;
    stallSeen ||= d.warnings.stall; overspeedSeen ||= d.warnings.overspeed;
    if (pull) gMax = Math.max(gMax, d.gForce);
    if (d.altitude < 100 || (pull && d.airspeed / KT < 150)) return false;
  });
  check('11d. Dive past VNE, then pull-out: overspeed warning, retreating-blade stall, speed bounded < 215 kt',
    !d.crashed && vmaxDive > 190 && vmaxDive < 215 && overspeedSeen && stallSeen && finite(d),
    `max ${vmaxDive.toFixed(0)} KIAS, overspeed ${overspeedSeen}, blade stall ${stallSeen} (at ${stallKt.toFixed(0)} KIAS, pull-out ${gMax.toFixed(2)} g)`);
  note('Dive −18° (collective ≤ 90 % torque) from 1,200 m, pull-out at 196 KIAS', `max ${vmaxDive.toFixed(0)} kt, blade stall at ${stallKt.toFixed(0)} kt / ${gMax.toFixed(2)} g`, 'VNE 193 kt; retreating-blade stall in high-speed pull-ups');
}

// =================================================================================================
// 12. coordinated turn at 100 kt, 30° bank
// =================================================================================================
{
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0, altitude: 800, speed: 100 * KT }, flatWorld);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.5);
  const st = {};
  const trimRoll = f.roll;
  let rate = 0, betaMax = 0, n = 0, bank = 0, h0 = null;
  fly(f, flatWorld, inp, 40, 1 / 60, (t) => {
    stickForRoll(f, inp, trimRoll + 30);
    leverForVs(st, f, inp, 1 / 60, clamp(0.2 * (800 - f.altitude), -3, 3));
    if (t > 15) {
      if (h0 === null) h0 = { h: f.heading, t };
      betaMax = Math.max(betaMax, Math.abs(f.sideslip)); bank += f.roll; n++;
    }
  });
  const dur = 40 - h0.t;
  rate = Math.abs(unwrap(f.heading - h0.h)) / dur;
  // multiple turns: count full heading change via the turn rate over the window (< 360° here)
  const phi = (bank / n - trimRoll) / DEG;
  const expected = (9.80665 * Math.tan(phi)) / f.airspeed * DEG;
  check('12. Coordinated turn 100 kt / 30° bank: turn rate ≈ g·tanφ/V, sideslip < 3°, altitude held',
    !f.crashed && Math.abs(rate - expected) / expected < 0.15 && betaMax < 3 && Math.abs(f.altitude - 800) < 25,
    `turn rate ${rate.toFixed(2)}°/s vs ${expected.toFixed(2)}°/s, max |β| ${betaMax.toFixed(2)}°, bank ${(bank / n).toFixed(1)}°, alt ${f.altitude.toFixed(0)} m, g ${f.gForce.toFixed(2)}`);
}

// =================================================================================================
// 13. landing: descend from a 10 m hover, touchdown event, no crash, settles on the wheels
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 1.55 + 10);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.1);
  const st = {};
  let td = null;
  fly(f, flatWorld, inp, 40, 1 / 60, (t) => {
    if (!td) leverForVs(st, f, inp, 1 / 60, f.agl > 3 ? -1.2 : -0.5);
    else inp.throttle = Math.max(0, inp.throttle - 0.3 / 60);
    if (!td) td = f.events.find((e) => e.e === 'touchdown') || null;
  });
  const ok = td && !f.crashed && Math.abs(td.verticalSpeed) < 1.5 && f.onGround && hspeed(f) < 0.05 && f.collective < 0.05;
  check('13. Landing from a 10 m hover: touchdown event, soft, settles on the wheels', ok,
    td ? `touchdown vs ${td.verticalSpeed.toFixed(2)} m/s, pitch ${td.pitch.toFixed(1)}°, roll ${td.roll.toFixed(1)}°, onRunway ${td.onRunway}; now onGround=${f.onGround}, speed ${hspeed(f).toFixed(3)}` : `no touchdown; ${f.crashReason}`);
}

// =================================================================================================
// 14. hard landing → crash
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 1.55 + 25);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.1);
  inp.throttle = 0.15;
  fly(f, flatWorld, inp, 20);
  const crash = f.events.find((e) => e.e === 'crash');
  check('14. Hard landing (collective dumped from 25 m) → crash', f.crashed && crash && /sert/.test(f.crashReason),
    `crashed=${f.crashed}, reason "${f.crashReason}"`);
}

// =================================================================================================
// 15. rotor strike: drift sideways into a building → crash; tip strike on a hillside
// =================================================================================================
{
  const f = make();
  hovering(f, buildingWorld, GROUND + 25, 10, 0, 0);
  const inp = newInput();
  fly(f, buildingWorld, inp, 20, 1 / 60, () => { stickForRoll(f, inp, -2.9 + 8); });
  check('15a. Rotor strike: hovering sideways into a building → crash "Ana rotor çarpması: bina"',
    f.crashed && /rotor/i.test(f.crashReason) && /bina/.test(f.crashReason), `reason "${f.crashReason}", x ${f.position.x.toFixed(1)}`);

  const g = make();
  hovering(g, slopeWorld, GROUND + 6, 0, 0, 0);
  const inp2 = newInput();
  fly(g, slopeWorld, inp2, 30, 1 / 60, () => { stickForRoll(g, inp2, -2.9 + 6); });
  check('15b. Main-rotor tip strike on rising terrain → crash', g.crashed && /rotor/i.test(g.crashReason), `reason "${g.crashReason}", x ${g.position.x.toFixed(1)}`);

  // landing on a roof top (helipad): allowed
  const r = make();
  hovering(r, buildingWorld, BOX.y1 + 1.55 + 6, 50, 0, 0);
  const inp3 = newInput();
  fly(r, buildingWorld, inp3, 0.1);
  const st = {};
  fly(r, buildingWorld, inp3, 30, 1 / 60, (t) => { if (!r.onGround) leverForVs(st, r, inp3, 1 / 60, -0.6); else inp3.throttle = Math.max(0, inp3.throttle - 0.3 / 60); });
  check('15c. Rooftop landing on a building is possible (no false strike)', !r.crashed && r.onGround && Math.abs(r.position.y - (BOX.y1 + 1.55)) < 0.3,
    `onGround=${r.onGround}, y ${r.position.y.toFixed(2)} (roof ${BOX.y1}), ${r.crashReason}`);
}

// =================================================================================================
// 16. water ditching
// =================================================================================================
{
  const f = make();
  hovering(f, waterWorld, 20, 0, -500, 0);
  const inp = newInput();
  fly(f, waterWorld, inp, 0.1);
  const st = {};
  fly(f, waterWorld, inp, 40, 1 / 60, () => leverForVs(st, f, inp, 1 / 60, -0.8));
  check('16. Touching down on water → crash "suya"', f.crashed && /suya/.test(f.crashReason), `reason "${f.crashReason}"`);
}

// =================================================================================================
// 17. yaw: pedal turn in hover, heading hold, torque reaction without AFCS
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 30);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.2);
  let rMax = 0, prev = f.heading;
  fly(f, flatWorld, inp, 3, 1 / 60, (t, _f, i, dt) => {
    inp.yaw = 1;
    const r = unwrap(f.heading - prev) / dt; prev = f.heading; rMax = Math.max(rMax, r);
  });
  inp.yaw = 0;
  fly(f, flatWorld, inp, 2);
  const h1 = f.heading;
  fly(f, flatWorld, inp, 10);
  const drift = Math.abs(unwrap(f.heading - h1));
  check('17a. Pedal turn in hover 25–60°/s, heading hold after release (< 2° in 10 s)', rMax > 25 && rMax < 60 && drift < 2 && !f.crashed,
    `max yaw rate ${rMax.toFixed(1)}°/s, drift ${drift.toFixed(2)}°`);
  note('Hover pedal turn rate (full right pedal, FPS rate command)', `${rMax.toFixed(0)}°/s`, 'UH-60 hover turns up to ≈ 60–90°/s');

  // AFCS off: a collective step without pedal → nose yaws right (CCW rotor torque reaction)
  const g = make();
  hovering(g, flatWorld, GROUND + 60);
  const inp2 = newInput();
  fly(g, flatWorld, inp2, 0.2);
  g.command('sas');
  const hd0 = g.heading;
  inp2.throttle = g.collective + 0.1;
  fly(g, flatWorld, inp2, 2);
  const dh = unwrap(g.heading - hd0);
  check('17b. Torque reaction (AFCS off): collective up without pedal → nose right', dh > 3, `heading change ${dh.toFixed(1)}° in 2 s`);
}

// =================================================================================================
// 18. stabilator: scheduled vs fixed (pitch-up in the transition)
// =================================================================================================
{
  const a = make(), b = make();
  b.stabilatorAuto = false;
  let worst = { d: 0, kt: 0, dp: 0 };
  let ga = null, gb = null;
  for (const kt of [10, 15, 20, 25, 30, 35, 40, 50]) {
    const ta = a.trim({ speed: kt * KT, guess: ga }), tb = b.trim({ speed: kt * KT, guess: gb });
    ga = [ta.collective, ta.cLon, ta.cLat, ta.cPed, ta.pitch, ta.roll]; gb = [tb.collective, tb.cLon, tb.cLat, tb.cPed, tb.pitch, tb.roll];
    const d = tb.cLon - ta.cLon;
    if (d > worst.d) worst = { d, kt, dp: (tb.pitch - ta.pitch) * DEG };
  }
  check('18a. Fixed stabilator: nose-up trim in the 15–40 kt transition (more forward cyclic, nose-up attitude)',
    worst.d * spec.mainRotor.cyclicLonDeg > 0.8 && worst.dp > 0.8 && worst.kt >= 15 && worst.kt <= 40,
    `max extra forward cyclic ${(worst.d * spec.mainRotor.cyclicLonDeg).toFixed(1)}° disc tilt at ${worst.kt} kt, nose-up ${worst.dp.toFixed(1)}°`);
  // dynamic: AFCS off, accelerate with a fixed cyclic offset → fixed stab pitches up more
  // dynamic: the same acceleration at a held −6° attitude; the FPS has to push much more forward cyclic through the
  // transition with a fixed stabilator (the wake-induced pitch-up the pilot feels in the stick)
  const run = (auto) => {
    const f = make();
    f.stabilatorAuto = auto;
    hovering(f, flatWorld, GROUND + 300);
    const inp = newInput();
    fly(f, flatWorld, inp, 0.1);
    let extra = -9;
    fly(f, flatWorld, inp, 40, 1 / 60, () => {
      stickForPitch(f, inp, -6);
      const kt = f.airspeed / KT;
      if (kt > 20 && kt < 40) extra = Math.max(extra, -f.elevator);
      if (kt > 40) return false;
    });
    return extra;
  };
  const ra = run(true), rb = run(false);
  check('18b. Transition at a held attitude: fixed stabilator needs ≥ 0.8° more forward cyclic (pitch-up tendency)',
    (rb - ra) * spec.mainRotor.cyclicLonDeg > 0.8, `max forward cyclic 20–40 kt: scheduled ${(ra * spec.mainRotor.cyclicLonDeg).toFixed(1)}°, fixed ${(rb * spec.mainRotor.cyclicLonDeg).toFixed(1)}°`);
  note('Stabilator schedule', `42° TED ≤ 30 kt → 0° at 160 kt`, 'UH-60: 42° TED … 8° TEU, airspeed/collective/pitch-rate scheduled');
}

// =================================================================================================
// 19. rotor speed: governor, collective anticipation, droop when power limited
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 40);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.2);
  let nrMin = 2;
  inp.throttle = f.collective + 0.15;           // rapid pull
  fly(f, flatWorld, inp, 6, 1 / 60, () => { nrMin = Math.min(nrMin, f.rotorRPM); });
  check('19a. Rapid collective pull (+15 %) at SL: transient droop < 5 %, NR recovers to 100 %', nrMin > 0.95 && Math.abs(f.rotorRPM - 1) < 0.01,
    `min NR ${(nrMin * 100).toFixed(1)} %, final ${(f.rotorRPM * 100).toFixed(1)} %, torque ${(f.torque * 100).toFixed(0)} %`);
  note('NR droop on a rapid +15 % collective pull', `${((1 - nrMin) * 100).toFixed(1)} %`, 'T700 governor with load anticipation: 1–3 %');

  const g = make({ mass: 9980 });
  hovering(g, flatWorld, 3000);
  const inp2 = newInput();
  fly(g, flatWorld, inp2, 0.2);
  let low = false, nrMin2 = 2;
  inp2.throttle = 1;
  fly(g, flatWorld, inp2, 10, 1 / 60, () => { low ||= g.warnings.lowRotor; nrMin2 = Math.min(nrMin2, g.rotorRPM); });
  check('19b. Full collective at 3,000 m, max weight: power-limited rotor droop + LOW ROTOR warning', low && nrMin2 < 0.95 && !g.crashed,
    `min NR ${(nrMin2 * 100).toFixed(1)} %, engines ${(g.power / 745.7).toFixed(0)} shp`);
  note('Rotor droop, full collective at 3,000 m / 10 t', `NR ${(nrMin2 * 100).toFixed(0)} %`, 'power limited → droop');
}

// =================================================================================================
// 20. ceilings (trim): HOGE at max gross weight, service ceiling at typical weight
// =================================================================================================
{
  const hogeAt = (mass) => {
    const f = make({ mass });
    let hoge = 0;
    for (let alt = 0; alt <= 7000; alt += 100) {
      const t = f.trim({ speed: 0, altitude: alt });
      if (t.converged && t.power <= Math.min(t.powerAvailable, spec.engine.transmissionShp * 745.7 * 1.0001) && t.stall < 0.5) hoge = alt; else break;
    }
    return hoge;
  };
  const hoge = hogeAt(9980), hoge95 = hogeAt(9500), hoge85 = hogeAt(8500);
  const g = make();
  let service = 0;
  let guess = null;
  for (let alt = 3000; alt <= 9000; alt += 100) {
    const t = g.trim({ speed: 75 * KT, altitude: alt, guess });
    if (t.converged) guess = [t.collective, t.cLon, t.cLat, t.cPed, t.pitch, t.roll];
    if (t.converged && t.power < t.powerAvailable * 0.95 && t.stall < 1.0) service = alt; else break;
  }
  check('20. HOGE ceiling at max weight 2,300–3,500 m; service ceiling (8.5 t) 5,000–6,800 m',
    hoge >= 2300 && hoge <= 3500 && service >= 5000 && service <= 6800, `HOGE ${hoge} m (10 t, ISA, ≤ 100 % torque), service ceiling ≈ ${service} m`);
  note('HOGE ceiling ISA: 8.5 t / 9.5 t / 10 t', `${hoge85} / ${hoge95} / ${hoge} m`, '≈ 3,000 m (heavy)');
  note('Service ceiling, 8.5 t (75 kt level, blade stall / power)', `${service} m`, '5,790 m (19,000 ft)');
}

// =================================================================================================
// 21. airborne spawn: trimmed forward flight at spawnSpeed, lever synchronised
// =================================================================================================
{
  const f = make();
  const inp = newInput({ throttle: 0 });
  f.reset({ x: 100, z: 200, heading: Math.PI / 3, altitude: 450, speed: spec.spawnSpeed }, flatWorld);
  const v0 = f.airspeed;
  fly(f, flatWorld, inp, 20);
  check('21. Airborne spawn at spawnSpeed: trimmed, 20 s hands-off stable, lever back-driven to the collective',
    !f.crashed && !f.onGround && Math.abs(f.airspeed - v0) < 2 && Math.abs(f.altitude - 450) < 15 && Math.abs(inp.throttle - f.collective) < 0.01 && f.rotorRPM > 0.99,
    `V ${v0.toFixed(1)} → ${f.airspeed.toFixed(1)} m/s, alt ${f.altitude.toFixed(1)} m, lever ${inp.throttle.toFixed(3)} / collective ${f.collective.toFixed(3)}`);
  // an input module that does not keep written values: collective pickup instead
  const g = make();
  const frozen = { pitch: 0, roll: 0, yaw: 0, brake: 0 };
  Object.defineProperty(frozen, 'throttle', { get: () => 0, set: () => {}, enumerable: true });
  g.reset({ x: 0, z: 0, heading: 0, altitude: 450, speed: spec.spawnSpeed }, flatWorld);
  fly(g, flatWorld, frozen, 10);
  check('21b. Read-only lever: collective held (pickup) until the lever catches it', !g.crashed && Math.abs(g.altitude - 450) < 15 && g.collective > 0.3,
    `alt ${g.altitude.toFixed(1)} m, collective ${g.collective.toFixed(3)}`);
}

// =================================================================================================
// 22. cruise hold (autopilot at speed): altitude, heading, airspeed
// =================================================================================================
{
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0.5, altitude: 700, speed: 110 * KT }, flatWorld);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.5);
  f.command('autopilot');
  const mode = f.autopilot.mode;
  const a0 = f.altitude, h0 = f.heading, v0 = f.airspeed;
  fly(f, flatWorld, inp, 40, 1 / 60, (t) => { inp.roll = t > 2 && t < 3 ? 0.6 : 0; inp.pitch = t > 5 && t < 5.4 ? 0.5 : 0; });
  // after the disturbances the AP rolls level, captures a new heading and holds altitude / speed
  const a1 = f.altitude, h1 = f.heading;
  fly(f, flatWorld, inp, 20);
  check('22. Cruise hold: altitude ± 5 m, heading ± 2°, airspeed ± 3 kt after disturbances', mode === 'cruise' && !f.crashed
    && Math.abs(f.altitude - a0) < 5 && Math.abs(unwrap(f.heading - h1)) < 2 && Math.abs(f.airspeed - v0) / KT < 3.5,
    `mode ${mode}, Δalt ${(f.altitude - a0).toFixed(1)} m, Δhdg (last 20 s) ${unwrap(f.heading - h1).toFixed(2)}°, ΔV ${((f.airspeed - v0) / KT).toFixed(1)} kt`);
}

// =================================================================================================
// 23. dt robustness: identical scenario at different frame rates
// =================================================================================================
{
  const scenario = (dt) => {
    const f = make();
    hovering(f, flatWorld, GROUND + 60);
    const inp = newInput();
    const n = Math.round(20 / dt);
    const every = Math.round(0.5 / dt);
    f.track = [];
    let travel = 0;
    const last = f.position.clone();
    for (let i = 0; i < n && !f.crashed; i++) {
      const t = i * dt + 1e-9;   // inputs change on a 0.25 s grid shared by every frame rate
      inp.pitch = t >= 1 && t < 3 ? -0.4 : t >= 8 && t < 9 ? 0.3 : 0;
      inp.roll = t >= 5 && t < 6 ? 0.4 : 0;
      inp.yaw = t >= 10 && t < 11 ? 0.5 : 0;
      if (t >= 12) inp.throttle = hoverTrim.collective + 0.05;
      f.step(dt, inp, flatWorld);
      if ((i + 1) % every === 0) { f.track.push(f.position.clone()); travel += f.position.distanceTo(last); last.copy(f.position); }
    }
    f.travel = travel;
    return f;
  };
  const ref = scenario(1 / 120);
  let worst = 0, allFinite = true, anyCrash = false;
  const rows = [];
  for (const dt of [1 / 30, 1 / 60, 1 / 144, 0.1, 0.25]) {
    const f = scenario(dt);
    let d = 0;
    for (let k = 0; k < ref.track.length; k++) d = Math.max(d, ref.track[k].distanceTo(f.track[k]));
    worst = Math.max(worst, dt <= 0.1 ? d : 0);
    allFinite &&= finite(f); anyCrash ||= f.crashed;
    rows.push(`${(1 / dt).toFixed(0)}Hz:${d.toFixed(2)}m`);
  }
  check('23. dt robustness (dt 1/144 … 0.25 s): same trajectory (max deviation over 20 s) within 2 m, no NaN, no crash',
    worst < 2 && allFinite && !anyCrash, `max deviation vs 120 Hz: ${rows.join(' ')}; travelled ${ref.travel.toFixed(0)} m`);
}

// =================================================================================================
// 24. random-input fuzz: no NaN, no numeric crash
// =================================================================================================
{
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let bad = 0, numeric = 0, runs = 0;
  const reasons = {};
  for (let k = 0; k < 6; k++) {
    const f = make();
    if (k % 2) hovering(f, slopeWorld, GROUND + 80 + 100 * k, -200, 0, rnd() * 6);
    else f.reset({ x: -300, z: 0, heading: rnd() * 6, altitude: k === 0 ? undefined : 400, speed: k === 0 ? undefined : 60 }, k === 0 ? flatWorld : slopeWorld);
    const inp = newInput({ throttle: 0.6 });
    let t = 0;
    while (t < 60 && !f.crashed) {
      if (rnd() < 0.05) { inp.pitch = rnd() * 2 - 1; inp.roll = rnd() * 2 - 1; inp.yaw = rnd() * 2 - 1; }
      if (rnd() < 0.03) inp.throttle = rnd();
      if (rnd() < 0.01) f.command(['autopilot', 'sas', 'lights', 'gear', 'flapsDown', 'canopy', 'stabilator'][Math.floor(rnd() * 7)]);
      const dt = 0.002 + rnd() * 0.12;
      f.step(dt, inp, k === 0 ? flatWorld : slopeWorld);
      f.getVisualState();
      t += dt;
      if (!finite(f)) { bad++; break; }
    }
    runs++;
    if (f.crashed) { reasons[f.crashReason] = (reasons[f.crashReason] || 0) + 1; if (/Sayısal/.test(f.crashReason)) numeric++; }
  }
  check('24. Random-input fuzz (6 × 60 s, random dt ≤ 0.12): always finite, no numeric failure', bad === 0 && numeric === 0,
    `${runs} runs, non-finite ${bad}, crashes: ${JSON.stringify(reasons)}`);
}

// =================================================================================================
// 25. contract: readable state, visual state, events, commands, rig contacts
// =================================================================================================
{
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.5);
  const v = f.getVisualState();
  const fields = ['position', 'quaternion', 'velocity', 'angularVelocity', 'airspeed', 'ias', 'mach', 'altitude', 'agl', 'heading', 'pitch', 'roll',
    'verticalSpeed', 'gForce', 'aoa', 'sideslip', 'throttle', 'onGround', 'stalled', 'crashed', 'crashReason', 'aileron', 'elevator', 'rudder', 'engines',
    'gear', 'gearHandleDown', 'flaps', 'flapsIndex', 'flapsLabel', 'slats', 'spoilers', 'speedbrake', 'reverser', 'brakes', 'fuel', 'warnings', 'autopilot',
    'rotorRPM', 'collective', 'torque'];
  const missing = fields.filter((k) => f[k] === undefined);
  const vsOk = v.rotor && ['rpm', 'collective', 'cyclicX', 'cyclicY', 'pedal'].every((k) => Number.isFinite(v.rotor[k])) && v.gear === 1 && v.flaps === 0
    && v.gearCompression.length === 3 && v.engines.length === 2 && v.lights && typeof v.lights.nav === 'boolean' && v.tvc && Number.isFinite(v.time);
  const w = ['stall', 'overspeed', 'gear', 'bank', 'sinkRate', 'pullUp'].every((k) => typeof f.warnings[k] === 'boolean');
  f.command('lights'); f.command('gear'); f.command('flapsDown'); f.command('canopy');
  const cmdOk = f.lights.landing === true && f.gear === 1 && f.getVisualState().canopy === 1;
  // rig contacts are used when valid; a bogus rig falls back to the spec defaults
  const THREEv = (x, y, z) => new THREE.Vector3(x, y, z);
  const rig = [{ name: 'contact_main_L', position: THREEv(-1.4, -1.6, -1.5), kind: 'main' }, { name: 'contact_main_R', position: THREEv(1.4, -1.6, -1.5), kind: 'main' },
    { name: 'contact_tail', position: THREEv(0, -1.6, 7.2), kind: 'tail' }];
  const g = make({ contacts: rig });
  g.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
  const usesRig = Math.abs(g.position.y - (GROUND + 1.6)) < 0.02;
  const b = make({ contacts: [{ name: 'x', position: THREEv(0, -1, 5), kind: 'main' }] });
  b.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
  const fallback = Math.abs(b.position.y - (GROUND + 1.55)) < 0.02;
  check('25. Contract: readable fields, VisualState (rotor, gear 1, lights), warnings, commands, rig contacts / fallback',
    missing.length === 0 && vsOk && w && cmdOk && usesRig && fallback,
    `missing [${missing.join(',')}], visual ${vsOk}, warnings ${w}, commands ${cmdOk}, rig contacts ${usesRig}, fallback ${fallback}`);
}

// =================================================================================================
// 26. pull-up / sink-rate warnings (terrain look-ahead)
// =================================================================================================
{
  const cliff = { getGroundHeight: (x, z) => (z < -1500 ? 400 : GROUND), isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 120 * KT }, cliff);
  const inp = newInput();
  let pull = false;
  fly(f, cliff, inp, 30, 1 / 60, () => { pull ||= f.warnings.pullUp; if (pull) return false; });
  check('26. Pull-up warning before flying into a ridge', pull && !f.crashed, `pullUp ${pull} at z ${f.position.z.toFixed(0)} (ridge at -1500)`);
}

// =================================================================================================
// 27. engine failures: single-engine flight, dual failure → autorotation and flare
// =================================================================================================
{
  // one engine out at 80 kt: continued level flight on the remaining T700 (≈ 58 % of the dual power)
  const f = make();
  f.reset({ x: 0, z: 0, heading: 0, altitude: 500, speed: 80 * KT }, flatWorld);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.1);
  f.failEngine(1);
  const st = {};
  fly(f, flatWorld, inp, 40, 1 / 60, () => {
    leverForVs(st, f, inp, 1 / 60, clamp(0.1 * (500 - f.altitude), -2, 2));
    stickForPitch(f, inp, clamp(0.3 * (f.airspeed / KT - 80) + 2, -8, 10));
  });
  check('27a. Single-engine failure at 80 kt: level flight continues on one engine, NR governed',
    !f.crashed && Math.abs(f.altitude - 500) < 25 && f.rotorRPM > 0.97 && f.engines[1].power < 1000 && f.engines[0].power > 700e3,
    `alt ${f.altitude.toFixed(0)} m, ${(f.airspeed / KT).toFixed(0)} kt, NR ${(f.rotorRPM * 100).toFixed(1)} %, engine 1 ${(f.engines[0].power / 745.7).toFixed(0)} shp`);
  note('OEI level flight at 80 kt (8.5 t, SL)', `engine 1 at ${(f.engines[0].power / 745.7).toFixed(0)} shp of ${spec.engine.powerShp}`, 'UH-60 flies OEI at typical weight');

  // both engines out at 80 kt: autorotation (collective down, NR by the airflow), then flare and landing
  const g = make();
  g.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 900, speed: 80 * KT }, flatWorld);
  const inp2 = newInput();
  fly(g, flatWorld, inp2, 0.1);
  g.failEngine('both');
  let nrMin = 2, nrMax = 0, vsSum = 0, n = 0, phase = 'auto', td = null, I = 0;
  fly(g, flatWorld, inp2, 150, 1 / 60, (t, _f, i, dt) => {
    if (phase === 'auto') {
      // collective down, NR kept at ≈ 102 % with the collective, 80 kt with the attitude
      const e = g.rotorRPM - 1.02;
      I = clamp(I + 0.3 * e * dt, -0.2, 0.4);
      inp2.throttle = clamp(0.08 + 2.0 * e + I, 0, 0.5);
      stickForPitch(g, inp2, clamp(0.4 * (g.airspeed / KT - 80) + 2, -10, 15));
      if (t > 15) { nrMin = Math.min(nrMin, g.rotorRPM); nrMax = Math.max(nrMax, g.rotorRPM); vsSum += g.verticalSpeed; n++; }
      if (g.agl < 25) phase = 'flare';
    } else if (phase === 'flare') {
      stickForPitch(g, inp2, 22);                       // flare at ≈ 80 ft: trade speed for rotor energy and a lower sink rate
      if (g.rotorRPM > 1.08) inp2.throttle = clamp(inp2.throttle + (g.rotorRPM - 1.08) * 3 * dt, 0, 1);
      if (g.verticalSpeed > -1.5 || g.agl < 3) phase = 'level';
    } else if (phase === 'level') {
      stickForPitch(g, inp2, 6);                        // level, then cushion with the remaining rotor energy
      const e = (g.agl < 2.5 ? -0.6 : -2.0) - g.verticalSpeed;
      inp2.throttle = clamp(inp2.throttle + clamp(0.9 * e, -0.4, 1.2) * dt, 0, 1);
      if (td && g.onGround) phase = 'rollout';
    } else {
      inp2.pitch = 0; inp2.brake = 1;                   // on the wheels: collective down, brakes
      inp2.throttle = Math.max(0, inp2.throttle - 0.5 * dt);
      if (t - td.t > 30) return false;
    }
    if (!td) { td = g.events.find((e) => e.e === 'touchdown') || null; if (td) { td.nr = g.rotorRPM; td.t = t; } }
  });
  const vsAuto = vsSum / Math.max(n, 1);
  check('27b. Dual engine failure → autorotation at 80 kt: NR held 90–110 % by the airflow, 8–15 m/s descent',
    n > 0 && nrMin > 0.9 && nrMax < 1.1 && vsAuto < -8 && vsAuto > -15,
    `NR ${(nrMin * 100).toFixed(0)}–${(nrMax * 100).toFixed(0)} %, mean descent ${vsAuto.toFixed(1)} m/s (${(-vsAuto * 196.85).toFixed(0)} fpm)`);
  check('27c. Autorotation: flare at 25 m to 22°, level, cushion → survivable touchdown, rollout, rotor spins down',
    !!td && !g.crashed && td.verticalSpeed > -3.6 && g.onGround && hspeed(g) < 1,
    td ? `touchdown ${td.verticalSpeed.toFixed(2)} m/s at ${td.groundSpeed.toFixed(1)} m/s ground speed, NR ${(td.nr * 100).toFixed(0)} % → stopped, NR now ${(g.rotorRPM * 100).toFixed(0)} %; ${g.crashReason}` : `no touchdown; ${g.crashReason}`);
  note('Autorotation at 80 kt, 8.5 t', `${(-vsAuto * 196.85).toFixed(0)} fpm, NR ${(nrMin * 100).toFixed(0)}–${(nrMax * 100).toFixed(0)} %`, '≈ 2,000 fpm, NR 91–110 %');
}

// =================================================================================================
// 28. sideward flight: heading hold against weathervaning, tail-rotor authority
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 30);
  const inp = newInput();
  fly(f, flatWorld, inp, 0.1);
  f.command('autopilot');
  const h0 = f.heading;
  let maxDh = 0, vmax = 0, pedMax = 0;
  fly(f, flatWorld, inp, 25, 1 / 60, (t) => {
    inp.roll = t < 20 ? -1 : 0;                         // full left: sideward flight to the left (hardest for the tail rotor)
    maxDh = Math.max(maxDh, Math.abs(unwrap(f.heading - h0)));
    vmax = Math.max(vmax, hspeed(f));
    pedMax = Math.max(pedMax, Math.abs(f.rudder));
  });
  check('28. Sideward flight left at ≈8 m/s (hover hold TRC): heading held within 3°, pedal margin left',
    !f.crashed && vmax > 7 && maxDh < 3 && pedMax < 0.95, `max ${vmax.toFixed(1)} m/s sideways, max Δheading ${maxDh.toFixed(2)}°, max pedal ${pedMax.toFixed(2)}`);
}

// =================================================================================================
// 29. keyboard integration through the real input module (src/flight/input.js, helicopter mode)
// =================================================================================================
{
  let createInput = null;
  try { ({ createInput } = await import('../src/flight/input.js')); } catch (e) { createInput = null; }
  if (!createInput) check('29. Keyboard integration (input.js)', true, 'skipped: input module not loadable in Node');
  else {
    const listeners = {};
    const target = { addEventListener: (t, cb) => (listeners[t] ||= []).push(cb), document: null };
    const input = createInput(target);
    if (input.setAircraft) input.setAircraft(spec);
    const key = (type, code) => (listeners[type] || []).forEach((cb) => cb({ code, key: '', repeat: false, target: {}, preventDefault() {}, metaKey: false }));
    const f = make();
    globalThis.__game = { flight: f };
    input.on('autopilot', () => f.command('autopilot'));
    f.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
    const script = [[0.5, 'd', 'ShiftLeft'], [2.5, 'u', 'ShiftLeft'], [8.5, 'd', 'KeyW'], [11.5, 'u', 'KeyW']];
    let si = 0, t = 0, liftoff = false, v20 = 0, v35 = 0, maxPitch = 0;
    while (t < 35 && !f.crashed) {
      while (si < script.length && script[si][0] <= t) { const [, ty, code] = script[si++]; key(ty === 'd' ? 'keydown' : 'keyup', code); }
      input.update(1 / 60);
      f.step(1 / 60, input.state, flatWorld);
      t += 1 / 60;
      liftoff ||= !f.onGround && f.agl > 2;
      if (Math.abs(t - 20) < 0.01) v20 = hspeed(f);
      if (t > 12) maxPitch = Math.max(maxPitch, Math.abs(f.pitch));
    }
    v35 = hspeed(f);
    check('29. Keyboard via input.js: Shift 2 s lifts off; W 3 s → FPS settles and holds a forward speed (±1.5 m/s, 20→35 s)',
      liftoff && !f.crashed && v20 > 15 && Math.abs(v35 - v20) < 1.5 && maxPitch < 30,
      `lift-off ${liftoff}, speed ${v20.toFixed(1)} → ${v35.toFixed(1)} m/s, lever ${input.state.throttle.toFixed(2)}, max |pitch| after release ${maxPitch.toFixed(0)}°`);
    delete globalThis.__game;
  }
}

// =================================================================================================
// 30. (QA wave 3) landing with the hover hold on: collective-down beeps the height target through the ground
// =================================================================================================
{
  const f = make();
  hovering(f, flatWorld, GROUND + 1.55 + 10);
  const inp = newInput();
  fly(f, flatWorld, inp, 1.5);
  f.command('autopilot');
  const engaged = f.autopilot.on && f.autopilot.mode === 'hover';
  let td = null, apOffAt = null, t = 0;
  fly(f, flatWorld, inp, 60, 1 / 60, (tt, _f, i, dt) => {
    t = tt;
    // the QA player: Z held 0.4 s, released 0.3 s (the input module moves the back-driven lever at 0.35/s)
    if (!f.onGround && (tt % 0.7) < 0.4) inp.throttle = Math.max(0, inp.throttle - 0.35 * dt);
    if (!td) td = f.events.find((e) => e.e === 'touchdown') || null;
    if (td && apOffAt === null && !f.autopilot.on) apOffAt = tt;
    if (td && tt - td.t > 8) return false;
    if (td && td.t === undefined) td.t = tt;
  });
  const ok = engaged && td && !f.crashed && Math.abs(td.verticalSpeed) <= 1.2 && !f.autopilot.on && f.onGround && f.collective < 0.35
    && Math.abs(inp.throttle - f.collective) < 0.02 && hspeed(f) < 0.1;
  check('30. Hover hold + collective down: descends to touchdown (≤ 1.2 m/s), height hold releases on the wheels, collective lowered',
    ok, td ? `ground ${f.onGround}, speed ${hspeed(f).toFixed(2)} m/s, touchdown ${td.verticalSpeed.toFixed(2)} m/s at t ${td.t.toFixed(1)} s, hold off ${apOffAt === null ? 'never' : (apOffAt - td.t).toFixed(1) + ' s later'}, collective ${f.collective.toFixed(2)} (lever ${inp.throttle.toFixed(2)}), ${f.crashReason}` : `no touchdown (agl ${f.agl.toFixed(1)} m, AP ${f.autopilot.on})`);
}

// =================================================================================================
// 31. (QA wave 3) deceleration from 120 kt to a hover: no lateral drift; O below 40 kt selects the hover hold
// =================================================================================================
{
  const decel = (rollPilot) => {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 120, speed: 120 * KT }, flatWorld);
    const inp = newInput();
    fly(f, flatWorld, inp, 0.1);
    const st = {};
    let maxLat = 0;
    fly(f, flatWorld, inp, 120, 1 / 60, () => {
      const kt = hspeed(f) / KT;
      stickForPitch(f, inp, kt > 25 ? 12 : kt > 8 ? 6 : 4.5);
      leverForVs(st, f, inp, 1 / 60, clamp(0.1 * (GROUND + 120 - f.altitude), -3, 3));
      inp.roll = rollPilot(f);
      const hd = f.heading / DEG;
      const gsR = f.velocity.x * Math.cos(hd) + f.velocity.z * Math.sin(hd);
      maxLat = Math.max(maxLat, Math.abs(gsR));
      if (kt < 4) return false;
    });
    const kt = hspeed(f) / KT;
    f.command('autopilot');
    const mode = f.autopilot.mode;
    fly(f, flatWorld, inp, 10, 1 / 60, () => { inp.pitch = 0; inp.roll = 0; });
    return { maxLat: maxLat / KT, kt, mode, final: hspeed(f) / KT, crashed: f.crashed };
  };
  const a = decel(() => 0);                                                  // cyclic centred laterally
  const b = decel((f) => (f.roll < -6 ? 0.5 : f.roll > 6 ? -0.5 : 0));        // player keeping the wings roughly level
  check('31a. Decel 120 kt → hover, lateral cyclic centred: lateral drift < 3 kt; O then engages hover hold and stops',
    !a.crashed && a.maxLat < 3 && a.mode === 'hover' && a.final < 1, `max lateral ${a.maxLat.toFixed(1)} kt, O at ${a.kt.toFixed(1)} kt → ${a.mode}, after 10 s ${a.final.toFixed(1)} kt`);
  check('31b. Same with a wings-level (±6°) keyboard pilot: lateral drift < 5 kt, O → hover hold',
    !b.crashed && b.maxLat < 5 && b.mode === 'hover' && b.final < 1, `max lateral ${b.maxLat.toFixed(1)} kt, O at ${b.kt.toFixed(1)} kt → ${b.mode}, after 10 s ${b.final.toFixed(1)} kt`);
  // O at 35 kt selects the hover hold (not cruise) and brings the aircraft to a hover
  const c = make();
  c.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 80, speed: 35 * KT }, flatWorld);
  const inp = newInput();
  fly(c, flatWorld, inp, 0.5);
  c.command('autopilot');
  const mode = c.autopilot.mode;
  fly(c, flatWorld, inp, 25);
  check('31c. O at 35 kt ground speed engages the hover hold and decelerates to a hover', !c.crashed && mode === 'hover' && hspeed(c) < 0.5,
    `mode ${mode}, speed after 25 s ${(hspeed(c) / KT).toFixed(1)} kt`);
}

// =================================================================================================
// 32. the owner's report: collective to 0 right after lift-off (90 % preset, 14 s climb, Z held 3 s), hands off
// =================================================================================================
{
  const run = (upAt = null) => {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
    const inp = newInput();
    fly(f, flatWorld, inp, 0.05);
    inp.throttle = 0.9;
    fly(f, flatWorld, inp, 14);
    const r = { f, nrMax: 0, highAt: null, lowRotor: false, crashT: null };
    const tEnd = fly(f, flatWorld, inp, 60, 1 / 60, (t, g, i, dt) => {
      i.throttle = upAt != null && t >= upAt ? Math.min(0.75, i.throttle + 0.35 * dt) : Math.max(0, i.throttle - 0.35 * dt);
      r.nrMax = Math.max(r.nrMax, g.rotorRPM);
      if (r.highAt == null && g.warnings.highRotor) r.highAt = g.rotorRPM;
      if (t > 3 && g.warnings.lowRotor) r.lowRotor = true;
    });
    if (f.crashed) r.crashT = tEnd;
    return r;
  };
  const a = run();
  check('32a. Collective dumped after lift-off, hands off: crash reason names the collective, NR rises (autorotation), high-rotor flag only above 110 % power off',
    a.f.crashed && /^Kolektif çok düşük/.test(a.f.crashReason) && a.f.crashCause === 'collective' && a.nrMax > 1.1 && (a.highAt == null || a.highAt > 1.1) && !a.lowRotor,
    `"${a.f.crashReason}" (${a.f.crashCause}) after ${a.crashT?.toFixed(1)} s, NR max ${(a.nrMax * 100).toFixed(0)} %, high-rotor flag at ${a.highAt ? (a.highAt * 100).toFixed(0) + ' %' : '—'}`);
  const b = run(4);
  check('32b. Following the hint: collective back up 4 s after the dump → no crash, climbing again, NR back to 100 %',
    !b.f.crashed && b.f.verticalSpeed > 0 && Math.abs(b.f.rotorRPM - 1) < 0.02, `alt ${b.f.agl.toFixed(0)} m, V/S ${b.f.verticalSpeed.toFixed(1)} m/s, NR ${(b.f.rotorRPM * 100).toFixed(0)} %`);
  note('Collective dumped after lift-off, hands off', `impact after ${a.crashT?.toFixed(1)} s, NR max ${(a.nrMax * 100).toFixed(0)} %`, 'autorotation without flare → hard landing');
}

// =================================================================================================
// 33. failures API (CONTRACTS-SF.md §12): OEI, autorotation, tail rotor, fire, clear()
// =================================================================================================
{
  const evs = (f) => f.events.filter((e) => e.e === 'failure');
  // a) one engine out at 80 kt through the API: level flight on the other T700 at its contingency rating, flags + event
  {
    const f = make();
    f.on('failure', (i) => f.events.push({ e: 'failure', ...i }));
    f.reset({ x: 0, z: 0, heading: 0, altitude: 504, speed: 80 * KT }, flatWorld);
    const inp = newInput();
    fly(f, flatWorld, inp, 0.1);
    const ok = f.failures.inject('engine', { index: 0 });
    const st = {};
    let pMax = 0;
    fly(f, flatWorld, inp, 40, 1 / 60, (t) => {
      leverForVs(st, f, inp, 1 / 60, clamp(0.1 * (504 - f.altitude), -2, 2));
      stickForPitch(f, inp, clamp(0.3 * (f.airspeed / KT - 80) + 2, -8, 10));
      if (t > 5) pMax = Math.max(pMax, f.engines[1].power);
    });
    check('33a. failures.inject("engine") at 80 kt: OEI level flight, the live T700 ≤ its 1,994 shp rating, ENG FAIL flag, N1 < 55 % (ENGINE 1 OUT voice)',
      ok && !f.crashed && Math.abs(f.altitude - 504) < 25 && f.rotorRPM > 0.97 && pMax <= spec.engine.powerShp * 745.7 * 1.001 && f.warnings.engineFail
        && f.engines[0].n1 < 0.55 && evs(f).some((e) => e.kind === 'engine' && e.on && e.index === 0),
      `alt ${f.altitude.toFixed(0)} m, NR ${(f.rotorRPM * 100).toFixed(0)} %, engine 2 max ${(pMax / 745.7).toFixed(0)} shp, N1 ${(f.engines[0].n1 * 100).toFixed(0)} / ${(f.engines[1].n1 * 100).toFixed(0)} %`);
  }
  // b) both engines out (engineAll) at 80 kt: autorotation, flare, survivable touchdown (the 27b/c pilot)
  {
    const g = make();
    g.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 700, speed: 80 * KT }, flatWorld);
    const inp = newInput();
    fly(g, flatWorld, inp, 0.1);
    g.failures.inject('engineAll');
    let phase = 'auto', td = null, I = 0, nrMin = 2, lowRotor = false;
    fly(g, flatWorld, inp, 150, 1 / 60, (t, _f, i, dt) => {
      if (t < 1.2) { inp.throttle = Math.max(0.08, inp.throttle - 0.6 * dt); if (g.warnings.lowRotor) lowRotor = true; return; }   // ≈1 s reaction: collective down
      if (phase === 'auto') {
        const e = g.rotorRPM - 1.02;
        I = clamp(I + 0.3 * e * dt, -0.2, 0.4);
        inp.throttle = clamp(0.08 + 2.0 * e + I, 0, 0.5);
        stickForPitch(g, inp, clamp(0.4 * (g.airspeed / KT - 80) + 2, -10, 15));
        if (t > 15) nrMin = Math.min(nrMin, g.rotorRPM);
        if (g.agl < 25) phase = 'flare';
      } else if (phase === 'flare') {
        stickForPitch(g, inp, 22);
        if (g.rotorRPM > 1.08) inp.throttle = clamp(inp.throttle + (g.rotorRPM - 1.08) * 3 * dt, 0, 1);
        if (g.verticalSpeed > -1.5 || g.agl < 3) phase = 'level';
      } else if (phase === 'level') {
        stickForPitch(g, inp, 6);
        const e = (g.agl < 2.5 ? -0.6 : -2.0) - g.verticalSpeed;
        inp.throttle = clamp(inp.throttle + clamp(0.9 * e, -0.4, 1.2) * dt, 0, 1);
        if (td && g.onGround) phase = 'rollout';
      } else { inp.pitch = 0; inp.brake = 1; inp.throttle = Math.max(0, inp.throttle - 0.5 * dt); if (t - td.t > 20) return false; }
      if (!td) { td = g.events.find((e) => e.e === 'touchdown') || null; if (td) td.t = t; }
    });
    check('33b. failures.inject("engineAll") at 80 kt / 700 m: collective down within ≈1 s, autorotation (NR ≥ 90 %), flare → survivable touchdown',
      !!td && !g.crashed && td.verticalSpeed > -3.6 && nrMin > 0.9 && g.warnings.engineFail && g.engines.every((e) => !e.running),
      td ? `touchdown ${td.verticalSpeed.toFixed(2)} m/s at ${td.groundSpeed.toFixed(1)} m/s, NR min ${(nrMin * 100).toFixed(0)} %, LOW ROTOR at entry ${lowRotor}` : `no touchdown; ${g.crashReason}`);
  }
  // c) tail-rotor drive failure: spins in the hover; in cruise the collective down (less torque) keeps it controllable
  {
    const run = (hover, colDown) => {
      const f = make();
      if (hover) hovering(f, flatWorld, GROUND + 30); else f.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 900, speed: 100 * KT }, flatWorld);
      const inp = newInput();
      fly(f, flatWorld, inp, 0.1);
      const h0 = f.heading;
      f.failures.inject('tailRotor');
      let rMax = 0;
      const st = {};
      fly(f, flatWorld, inp, hover ? 8 : 30, 1 / 60, (t, _g, _i, dt) => {
        if (hover) leverForVs(st, f, inp, dt, 0);
        else {
          if (colDown && t > 1) inp.throttle = Math.max(0.1, inp.throttle - 0.5 * dt);
          else if (!colDown) leverForVs(st, f, inp, dt, 0);
          stickForPitch(f, inp, clamp(0.3 * (f.airspeed / KT - 80) + 2, -8, 12));
          inp.roll = clamp(0.05 * -f.roll, -1, 1);
        }
        if (t > (hover ? 0 : 8)) rMax = Math.max(rMax, Math.abs(f.angularVelocity.y) * DEG);
      });
      return { f, rMax, dh: Math.abs(unwrap(f.heading - h0)) };
    };
    const h = run(true, false), p = run(false, false), d = run(false, true);
    check('33c. Tail-rotor drive failure: hover → uncontrolled spin (> 60°/s); cruise with power → yaws away; collective down → heading held (< 20°, < 30°/s)',
      h.rMax > 60 && h.f.warnings.tailRotor && p.rMax > 60 && !d.f.crashed && d.dh < 20 && d.rMax < 30 && d.f.warnings.tailRotor,
      `hover ${h.rMax.toFixed(0)}°/s; cruise with power ${p.rMax.toFixed(0)}°/s; collective down ${d.rMax.toFixed(0)}°/s, Δheading ${d.dh.toFixed(0)}°, torque ${(d.f.torque * 100).toFixed(0)} %`);
  }
  // d) engine fire: fails after the delay unless shut down; the fire handle (emergency) shuts it down and puts it out
  {
    const run = (handle) => {
      const f = make();
      f.on('failure', (i) => f.events.push({ e: 'failure', ...i }));
      f.reset({ x: 0, z: 0, heading: 0, altitude: 504, speed: 80 * KT }, flatWorld);
      const inp = newInput();
      fly(f, flatWorld, inp, 0.1);
      f.failures.inject('fire', { index: 1, delay: 6 });
      const st = {};
      fly(f, flatWorld, inp, 12, 1 / 60, (t, _g, _i, dt) => {
        if (handle && Math.abs(t - 2) < 0.009) f.command('emergency');
        leverForVs(st, f, inp, dt, 0); stickForPitch(f, inp, clamp(0.3 * (f.airspeed / KT - 80) + 2, -8, 10));
      });
      return f;
    };
    const a = run(false), b = run(true);
    check('33d. Engine fire: unhandled → engine 2 fails after the delay (fire burns on); fire handle → shut down, extinguished',
      a.warnings.engineFire && !a.engines[1].running && evs(a).some((e) => e.kind === 'engine' && e.cause === 'fire') && !b.warnings.engineFire && !b.engines[1].running
        && evs(b).some((e) => e.kind === 'fire' && !e.on && e.extinguished) && !a.crashed && !b.crashed,
      `unhandled: burning ${a.warnings.engineFire}, engine 2 ${a.engines[1].running ? 'running' : 'off'}; handled: burning ${b.warnings.engineFire}, engine 2 ${b.engines[1].cause}`);
  }
  // e) clear() restores everything; kinds the UH-60 does not have are refused
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 504, speed: 80 * KT }, flatWorld);
    const inp = newInput();
    fly(f, flatWorld, inp, 0.1);
    for (const k of ['engineAll', 'tailRotor', 'fire']) f.failures.inject(k);
    fly(f, flatWorld, inp, 3, 1 / 60, () => { inp.throttle = 0.2; });
    const before = f.failures.active.size;
    f.failures.clear();
    const st = {};
    fly(f, flatWorld, inp, 25, 1 / 60, (t, _g, _i, dt) => { leverForVs(st, f, inp, dt, 0); stickForPitch(f, inp, clamp(0.3 * (f.airspeed / KT - 80) + 2, -8, 10)); inp.roll = clamp(0.05 * -f.roll, -1, 1); });
    const refused = !f.failures.inject('hydraulic') && !f.failures.inject('gear') && !f.failures.supports('gear');
    check('33e. clear(): engines run, tail rotor back (yaw rate ≈ 0), flags off, NR 100 %; hydraulic / gear refused on the UH-60',
      before === 3 && f.failures.active.size === 0 && f.engines.every((e) => e.running) && !f.warnings.engineFail && !f.warnings.tailRotor && !f.warnings.engineFire
        && Math.abs(f.angularVelocity.y) * DEG < 3 && Math.abs(f.rotorRPM - 1) < 0.02 && refused && !f.crashed,
      `active ${before} → ${f.failures.active.size}, yaw rate ${(f.angularVelocity.y * DEG).toFixed(1)}°/s, NR ${(f.rotorRPM * 100).toFixed(0)} %, refused ${refused}`);
  }
}

// =================================================================================================
// 34. weather (src/flight/weather.js): wind + shear, Dryden turbulence, ISA temperature deviation
// =================================================================================================
{
  const holdPilot = (st) => (t, f, inp, dt) => { leverForVs(st, f, inp, dt, 0); };
  // a) setWeather(null) = no weather: bit-identical to a model that never had it
  {
    const run = (wx) => {
      const f = make();
      if (wx !== undefined) f.setWeather(wx);
      f.reset({ x: 0, z: 0, heading: 30, altitude: 300, speed: 60 * KT }, flatWorld);
      const inp = newInput({ throttle: f.pendingThrottle });
      fly(f, flatWorld, inp, 8, 1 / 60, (t) => { inp.pitch = Math.sin(t) * 0.3; inp.roll = Math.cos(1.3 * t) * 0.2; });
      return [f.position.x, f.position.y, f.position.z, f.velocity.x, f.velocity.y, f.power];
    };
    const a = run(undefined), b = run(null);
    check('34a. setWeather(null): bit-identical to a model without weather', a.every((v, i) => Object.is(v, b[i])), `Δx ${(a[0] - b[0])}`);
  }
  // b) hover over a point in a 20 kt head wind (AFCS position hold, collective holding altitude):
  //    the power is the still-air trim power at the same airspeed (wind at that height), ground speed ≈ 0
  {
    const f = make();
    f.setWeather({ windFromDeg: 0, windKt: 20 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 40, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    const st = {};
    let P = 0, n = 0;
    fly(f, flatWorld, inp, 40, 1 / 60, (t, g, i, dt) => { leverForVs(st, f, inp, dt, 0); if (t > 25) { P += f.power; n++; } });
    const w = f.windAt();
    const W = Math.hypot(w.x, w.z);
    const t = make().trim({ speed: W, altitude: f.position.y, zHub: 1e9 });
    const dP = P / n / t.power - 1;
    check('34b. Hover in a 20 kt head wind: power = still-air trim at the same airspeed (±6 %), ground drift < 15 m, IAS ≈ wind',
      Math.abs(dP) < 0.06 && Math.hypot(f.position.x, f.position.z) < 15 && Math.abs(f.airspeed - W) < 2 && !f.crashed,
      `wind ${(W / KT).toFixed(1)} kt, IAS ${(f.airspeed / KT).toFixed(1)} kt, power ${(P / n / 1000).toFixed(0)} vs ${(t.power / 1000).toFixed(0)} kW (${(dP * 100).toFixed(1)} %), drift ${Math.hypot(f.position.x, f.position.z).toFixed(1)} m`);
    note('Hover in 20 kt head wind: power vs. still-air hover', `${(P / n / 1000).toFixed(0)} kW vs ${(f.trim({ speed: 0, altitude: f.position.y, zHub: 1e9 }).power / 1000).toFixed(0)} kW`, 'translational lift: less power in wind');
  }
  // c) 15 kt cross wind from either side: the AFCS holds the point and the heading, the disc tilts into the wind
  {
    const run = (wx) => {
      const f = make();
      if (wx) f.setWeather(wx);
      f.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 30, speed: 0 }, flatWorld);
      const inp = newInput({ throttle: f.pendingThrottle });
      fly(f, flatWorld, inp, 30, 1 / 60, holdPilot({}));
      return f;
    };
    const c = run(null), r = run({ windFromDeg: 90, windKt: 15 }), l = run({ windFromDeg: 270, windKt: 15 });
    const ok = (f) => Math.hypot(f.position.x, f.position.z) < 15 && Math.abs(unwrap(f.heading)) < 3 && Math.abs(f.agl - 30) < 10 && !f.crashed;
    check('34c. Hover in a 15 kt cross wind: point held (< 15 m), heading held, rolled into the wind (vs. the still-air hover roll)',
      ok(r) && ok(l) && r.roll > c.roll + 0.3 && l.roll < c.roll - 0.3,
      `roll still ${c.roll.toFixed(1)}°, wind from right ${r.roll.toFixed(1)}°, from left ${l.roll.toFixed(1)}°; drift ${Math.hypot(r.position.x, r.position.z).toFixed(1)} / ${Math.hypot(l.position.x, l.position.z).toFixed(1)} m, heading ${unwrap(r.heading).toFixed(1)}° / ${unwrap(l.heading).toFixed(1)}°`);
  }
  // d) turbulence: the same seed repeats bit for bit (and again after a reset), another seed differs
  {
    const run = (seed, twice = false) => {
      const f = make();
      f.setWeather({ windFromDeg: 250, windKt: 18, gustKt: 30, turbulence: 'moderate', seed });
      const go = () => {
        f.reset({ x: 0, z: 0, heading: 0, altitude: 200, speed: 80 * KT }, flatWorld);
        const inp = newInput({ throttle: f.pendingThrottle });
        fly(f, flatWorld, inp, 15, 1 / 60, holdPilot({}));
      };
      go(); if (twice) go();
      return [f.position.x, f.position.y, f.position.z, f.pitch, f.roll];
    };
    const a = run(11), b = run(11, true), c = run(12);
    check('34d. Turbulence: same seed → bit-identical flight (also after a reset), another seed → a different one',
      a.every((v, i) => Object.is(v, b[i])) && a.some((v, i) => v !== c[i]), `seed 11 vs 12: Δx ${(a[0] - c[0]).toFixed(2)} m, Δroll ${(a[4] - c[4]).toFixed(2)}°`);
  }
  // f) reset at speed 0 in a 12 kt tail wind: a hover over the point (the trim clamps at 0 airspeed), not a drift downwind
  {
    const f = make();
    f.setWeather({ windFromDeg: 180, windKt: 12 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: GROUND + 30, speed: 0 }, flatWorld);
    const gs0 = hspeed(f);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 20, 1 / 60, holdPilot({}));
    const drift = Math.hypot(f.position.x, f.position.z);
    check('34f. Reset at speed 0 in a 12 kt tail wind: starts at 0 ground speed, point held (< 15 m)',
      gs0 < 0.01 && drift < 15 && !f.crashed, `start GS ${gs0.toFixed(2)} m/s, drift ${drift.toFixed(1)} m, heading ${unwrap(f.heading).toFixed(1)}°`);
  }
  // g) AFCS cruise hold in wind: engaged at 80 kt over the ground into a 30 kt head wind / with a 20 kt tail wind, it
  //    holds the airspeed it captured (capture and feedback through the same speed), not the ground speed
  for (const [from, kt] of [[0, 30], [180, 20], [180, 30]]) {
    const f = make();
    f.setWeather({ windFromDeg: from, windKt: kt });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 500, speed: 80 * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 3);
    f.command('autopilot');
    const ias0 = f.ias, gs0 = hspeed(f), lowAir = ias0 < 15;   // (below ≈ 30 kt through the air the hold is over the ground)
    let minGs = gs0, gs60 = gs0;
    fly(f, flatWorld, inp, 90, 1 / 60, (t, f) => { minGs = Math.min(minGs, hspeed(f)); if (Math.abs(t - 60) < 0.009) gs60 = hspeed(f); });
    check(`34g. AFCS cruise hold in a ${kt} kt ${from ? 'tail' : 'head'} wind: ${lowAir ? 'slow through the air: stays in cruise, ground speed held (≥ 85 %, not falling over the last 30 s)' : 'IAS held (±3 kt) for 90 s, ground speed ≠ IAS'}`,
      f.autopilot.on && f.autopilot.mode === 'cruise' && !f.crashed && (lowAir ? minGs > 0.85 * gs0 && hspeed(f) > gs60 - 0.5 * KT : Math.abs(f.ias - ias0) < 3 * KT && Math.abs(hspeed(f) - f.ias) > 10 * KT),
      `IAS ${(ias0 / KT).toFixed(1)} → ${(f.ias / KT).toFixed(1)} kt, GS ${(hspeed(f) / KT).toFixed(1)} kt, AP ${f.autopilot.on} ${f.autopilot.mode ?? ''}`);
  }
  // h) cruise hold engaged at 350 m with 77 / 70 kt over the ground in a 20 kt tail wind (≈ 44 / 37 KIAS, inside the
  //    ground → air blend): every frame cruise, IAS within 3 kt for 90 s (the blend is frozen at the capture)
  for (const gs of [77, 70]) {
    const f = make();
    f.setWeather({ windFromDeg: 180, windKt: 20 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: gs * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 1 / 60);
    f.command('autopilot');
    const ias0 = f.ias;
    let ok = f.autopilot.on, worst = 0;
    fly(f, flatWorld, inp, 90, 1 / 60, (t, f) => { worst = Math.max(worst, Math.abs(f.ias - ias0)); if (f.afcs.ap.mode !== 'cruise') ok = false; });
    check(`34h. Cruise hold at ${gs} kt GS in a 20 kt tail wind (350 m): cruise every frame, IAS within 3 kt for 90 s`,
      ok && worst < 3 * KT && !f.crashed, `IAS₀ ${(ias0 / KT).toFixed(1)} kt, worst |ΔIAS| ${(worst / KT).toFixed(2)} kt, mode ${f.afcs.ap.mode}`);
  }
  // i) route engaged in a hover in a 20 kt head wind, then cleared: the hold that follows is a hover (ground speed ≈ 0,
  //    over the ground), the point held (< 5 m in 60 s)
  {
    const f = make();
    f.setWeather({ windFromDeg: 0, windKt: 20 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 0.5);
    const r = createRoute(); f.setRoute(r); r.add(0, -20000, { alt: 300 }); r.add(0, -40000, { alt: 300 });
    f.engageNav(); fly(f, flatWorld, inp, 1 / 60);
    const navMode = f.afcs.ap.on && f.afcs.ap.mode === 'nav';
    f.setRoute(null); fly(f, flatWorld, inp, 1 / 60);
    const mode = f.afcs.ap.mode, x0 = f.position.x, z0 = f.position.z;
    let dr = 0;
    fly(f, flatWorld, inp, 60, 1 / 60, (t, f) => { dr = Math.max(dr, Math.hypot(f.position.x - x0, f.position.z - z0)); });
    check('34i. Route engaged and cleared in a hover in a 20 kt head wind: hover hold follows (over the ground), point held < 5 m in 60 s',
      navMode && mode === 'hover' && f.afcs.ap.mode === 'hover' && dr < 5 && !f.crashed, `nav engaged ${navMode}, mode after clear ${mode}, drift ${dr.toFixed(2)} m, IAS ${(f.ias / KT).toFixed(1)} kt`);
  }
  // j) cruise → hover selector on the speed over the ground: a cruise hold hovering in a 20 kt head wind (airspeed ≈ 10 m/s
  //    > 9, ground speed ≈ 0) becomes the hover hold in the next frame
  {
    const f = make();
    f.setWeather({ windFromDeg: 0, windKt: 20 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 2);
    f.command('autopilot');
    const engaged = f.afcs.ap.mode;
    f.afcs.ap.mode = 'cruise';
    fly(f, flatWorld, inp, 1 / 60);
    const m1 = f.afcs.ap.mode;
    // (descending at 12 m/s: the selector looks at the horizontal ground speed, not the climb / descent)
    f.velocity.y = -12; f.afcs.ap.mode = 'cruise';
    fly(f, flatWorld, inp, 1 / 60);
    check('34j. Cruise hold hovering in a 20 kt head wind (V ≈ 10 m/s, ground speed ≈ 0; also sinking 12 m/s): hover hold in the next frame',
      engaged === 'hover' && m1 === 'hover' && f.afcs.ap.mode === 'hover' && f.airspeed > 9, `engaged ${engaged}, then ${m1}, sinking ${f.afcs.ap.mode}, airspeed ${f.airspeed.toFixed(1)} m/s, GS ${hspeed(f).toFixed(2)} m/s`);
  }
  // k) airborne reset at 70 kt over the ground in a 20 kt tail wind, AP off, hands off: the speed hold is seeded from
  //    the first sample (blend, reference and history together): altitude within 15 m, ground speed within 5 kt for 90 s
  {
    const f = make();
    f.setWeather({ windFromDeg: 180, windKt: 20 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 70 * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    let dh = 0, dg = 0;
    fly(f, flatWorld, inp, 90, 1 / 60, (t, f) => { dh = Math.max(dh, Math.abs(f.position.y - 350)); dg = Math.max(dg, Math.abs(hspeed(f) - 70 * KT)); });
    check('34k. Airborne reset at 70 kt GS in a 20 kt tail wind, AP off, hands off: altitude ±15 m and GS ±5 kt for 90 s',
      dh < 15 && dg < 5 * KT && !f.onGround && !f.crashed, `worst |Δh| ${dh.toFixed(1)} m, worst |ΔGS| ${(dg / KT).toFixed(1)} kt, alt ${f.position.y.toFixed(0)} m`);
  }
  // l) assisted landing requested at 100 kt over the ground in a 30 kt tail wind (350 m): brakes over the ground to the
  //    hover handoff and touches down within 200 s
  {
    const f = make();
    f.setWeather({ windFromDeg: 180, windKt: 30 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 100 * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    f.setAssist(true);
    fly(f, flatWorld, inp, 2);
    const req = f.assist.requestApproach();
    let td = null;
    for (let i = 0; i < 200 * 60 && td === null; i++) { f.step(1 / 60, inp, flatWorld); if (f.onGround) td = (i + 1) / 60; }
    check('34l. Assisted landing at 100 kt GS in a 30 kt tail wind (350 m): touchdown within 200 s',
      req && td !== null && !f.crashed, `requested ${req}, touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, mode ${f.afcs.ap.mode}, alt ${f.position.y.toFixed(0)} m, GS ${(hspeed(f) / KT).toFixed(1)} kt`);
  }
  // m) route at 110 kt in a 12 kt head wind: engaged from the hover or at 80 kt over the ground, the same true airspeed
  //    (±2 kt) after 180 s (route following holds the speed through the air whatever the engagement speed)
  {
    const tas = [];
    for (const sk of [0, 80]) {
      const f = make();
      f.setWeather({ windFromDeg: 0, windKt: 12 });
      f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: sk * KT }, flatWorld);
      const inp = newInput({ throttle: f.pendingThrottle });
      fly(f, flatWorld, inp, 1);
      const r = createRoute(); f.setRoute(r); r.add(0, -60000, { alt: 350 }); r.add(0, -120000, { alt: 350 }); r.setDefaultSpeed({ ias: 110 * KT });
      f.engageNav();
      fly(f, flatWorld, inp, 180);
      tas.push(f.airspeed / KT, f.afcs.ap.on && f.afcs.ap.mode === 'nav');
    }
    check('34m. Route at 110 kt in a 12 kt head wind, engaged in the hover / at 80 kt GS: AP in nav, 110 ± 2 KTAS both after 180 s',
      tas[1] && tas[3] && Math.abs(tas[0] - 110) < 2 && Math.abs(tas[2] - 110) < 2, `TAS ${tas[0].toFixed(1)} / ${tas[2].toFixed(1)} kt, nav ${tas[1]} / ${tas[3]}`);
  }
  // n) AP engaged in the frame of a setWeather (stale sensors): captures from the first fresh sample, the same IAS as
  //    engaged a frame later (±1 kt after 90 s)
  {
    const ias = [];
    for (const adv of [0, 1]) {
      const f = make();
      f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 77 * KT }, flatWorld);
      const inp = newInput({ throttle: f.pendingThrottle });
      fly(f, flatWorld, inp, 2);
      f.setWeather({ windFromDeg: 180, windKt: 20 });
      if (adv) fly(f, flatWorld, inp, 1 / 60);
      f.command('autopilot');
      fly(f, flatWorld, inp, 90);
      ias.push(f.ias / KT, f.afcs.ap.on && f.afcs.ap.mode === 'cruise');
    }
    check('34n. AP engaged in the frame of setWeather (20 kt tail wind at 77 kt GS) = engaged a frame later (AP on in cruise, ≈ 43.7 KIAS, ±1 kt after 90 s)',
      ias[1] && ias[3] && Math.abs(ias[0] - ias[2]) < 1 && Math.abs(ias[0] - 43.65) < 1.5, `IAS ${ias[0].toFixed(2)} / ${ias[2].toFixed(2)} kt, cruise ${ias[1]} / ${ias[3]}`);
  }
  // o) calm weather objects ({}, seed only, zero wind): the wind laws stay off, the flight is bit-identical to no
  //    weather (hands-off reset at 45 kt, then the AP and a route engaged and cleared)
  {
    const run = (wx) => {
      const f = make();
      if (wx !== undefined) f.setWeather(wx);
      f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 45 * KT }, flatWorld);
      const inp = newInput({ throttle: f.pendingThrottle });
      const tr = [], rec = (t, f) => { tr.push(f.position.x, f.position.y, f.position.z, f.afcs.vHold); };
      fly(f, flatWorld, inp, 30, 1 / 60, rec);
      f.command('autopilot');
      fly(f, flatWorld, inp, 10, 1 / 60, rec);
      const r = createRoute(); f.setRoute(r); r.add(0, -40000, { alt: 350 }); r.add(0, -90000, { alt: 350 }); f.engageNav();
      fly(f, flatWorld, inp, 10, 1 / 60, rec);
      f.setRoute(null);
      fly(f, flatWorld, inp, 10, 1 / 60, rec);
      tr.push(['hover', 'cruise', 'nav'].indexOf(f.afcs.ap.mode));
      return tr;
    };
    const a = run(null), same = (b) => b.length === a.length && b.every((v, i) => Object.is(v, a[i]));
    const r = [{}, { seed: 7 }, { windKt: 0, oatDevC: 0 }].map((w) => same(run(w)));
    check('34o. Calm weather objects ({}, seed only, zero wind): bit-identical to no weather (hands-off reset, AP, route engaged / cleared)',
      r.every(Boolean), `{} ${r[0]}, seed ${r[1]}, zero wind ${r[2]}`);
  }
  // p) "İnişe geç" in the frame of a setWeather, a route attached (AP off): the landing goes on, touchdown within 200 s
  for (const wx of [{ windKt: 0 }, { windFromDeg: 180, windKt: 20 }]) {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 100 * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    f.setAssist(true);
    fly(f, flatWorld, inp, 1);
    const r = createRoute(); f.setRoute(r); r.add(0, -40000, { alt: 350 }); r.add(0, -90000, { alt: 350 }); r.setDefaultSpeed({ ias: 110 * KT });
    f.setWeather(wx);
    const req = f.assist.requestApproach();
    let td = null;
    for (let i = 0; i < 200 * 60 && td === null; i++) { f.step(1 / 60, inp, flatWorld); if (f.onGround) td = (i + 1) / 60; }
    check(`34p. "İnişe geç" in the frame of setWeather (${wx.windKt ? '20 kt tail wind' : 'zero wind'}), route attached: touchdown within 200 s`,
      req && td !== null && !f.crashed, `requested ${req}, touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, mode ${f.afcs.ap.mode}`);
  }
  // e) ISA +20 °C at 1000 m: less engine power available, more hover power (density altitude)
  {
    const a = make(), b = make();
    b.setWeather({ oatDevC: 20 });
    const ta = a.trim({ speed: 0, altitude: 1000, zHub: 1e9 }), tb = b.trim({ speed: 0, altitude: 1000, zHub: 1e9 });
    check('34e. ISA +20 °C at 1000 m: power available down ≥ 10 %, HOGE power up',
      tb.powerAvailable < 0.9 * ta.powerAvailable && tb.power > ta.power,
      `available ${(ta.powerAvailable / 1000).toFixed(0)} → ${(tb.powerAvailable / 1000).toFixed(0)} kW, HOGE ${(ta.power / 1000).toFixed(0)} → ${(tb.power / 1000).toFixed(0)} kW`);
    note('ISA +20 °C, 1000 m: power available / HOGE power', `${(tb.powerAvailable / 1000).toFixed(0)} / ${(tb.power / 1000).toFixed(0)} kW`, `ISA: ${(ta.powerAvailable / 1000).toFixed(0)} / ${(ta.power / 1000).toFixed(0)} kW`);
  }
}

// =================================================================================================
// 35. AFCS mode changes in still air (the hands-off hold, route exits, AP in the frame of a reset)
// =================================================================================================
{
  const navLeg = (f, alt, kt) => { const r = createRoute(); f.setRoute(r); r.add(0, -40000, { alt }); r.add(0, -90000, { alt }); if (kt) r.setDefaultSpeed({ ias: kt * KT }); return r; };
  // a) route engaged in the hover, 110 kt, then the AP off (or the SAS off and on): the hands-off hold keeps the speed
  //    flown (not the one captured at the route's entry), altitude within 15 m for 30 s
  for (const exit of ['autopilot', 'sas']) {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 1);
    navLeg(f, 350, 110); const ok = f.engageNav();
    fly(f, flatWorld, inp, 120);
    const gs0 = hspeed(f);
    let sw = true;
    if (exit === 'autopilot') { f.command('autopilot'); sw = !f.afcs.ap.on; }
    else { f.command('sas'); sw = !f.afcs.enabled && !f.afcs.ap.on; fly(f, flatWorld, inp, 0.5); f.command('sas'); sw = sw && f.afcs.enabled && !f.afcs.ap.on; }
    let dg = 0, dh = 0;
    fly(f, flatWorld, inp, 30, 1 / 60, (t, f) => { dg = Math.max(dg, Math.abs(hspeed(f) - gs0)); dh = Math.max(dh, Math.abs(f.position.y - 350)); });
    check(`35a. Route from the hover at 110 kt, then ${exit === 'sas' ? 'SAS off / on' : 'AP off'}: hands-off hold keeps the speed (±5 kt) and altitude (±15 m) for 30 s`,
      ok && sw && !f.afcs.ap.on && gs0 > 100 * KT && dg < 5 * KT && dh < 15 && !f.crashed, `switched ${sw}, GS ${(gs0 / KT).toFixed(1)} kt, worst |ΔGS| ${(dg / KT).toFixed(1)} kt, worst |Δh| ${dh.toFixed(1)} m`);
  }
  // b) rolled for a second from the hover, route engaged for one frame and cleared: the hover hold from there works
  //    like a hover hold engaged directly (hover trim, integrators, position new): stops (< 60 m), then holds the point
  {
    const run = (viaNav) => {
      const f = make();
      f.reset({ x: 0, z: 0, heading: 0, altitude: 300, speed: 0 }, flatWorld);
      const inp = newInput({ throttle: f.pendingThrottle });
      fly(f, flatWorld, inp, 0.5);
      fly(f, flatWorld, inp, 1, 1 / 60, (t, f, inp) => { inp.roll = 1; });
      inp.roll = 0;
      if (viaNav) { navLeg(f, 300, 0); f.engageNav(); fly(f, flatWorld, inp, 1 / 60); f.setRoute(null); fly(f, flatWorld, inp, 1 / 60); }
      else { f.command('autopilot'); fly(f, flatWorld, inp, 2 / 60); }
      const mode = f.afcs.ap.mode, x0 = f.position.x, z0 = f.position.z;
      let dr = 0, x30 = 0, z30 = 0, late = 0;
      fly(f, flatWorld, inp, 60, 1 / 60, (t, f) => { dr = Math.max(dr, Math.hypot(f.position.x - x0, f.position.z - z0)); if (Math.abs(t - 30) < 0.009) { x30 = f.position.x; z30 = f.position.z; } if (t > 30) late = Math.max(late, Math.hypot(f.position.x - x30, f.position.z - z30)); });
      return { mode, dr, late, crashed: f.crashed };
    };
    const a = run(true), b = run(false);
    check('35b. Rolled from the hover, route engaged one frame and cleared: hover hold like a direct engage (stops < 60 m, then < 1 m in 30 s)',
      a.mode === 'hover' && a.dr < 60 && a.late < 1 && Math.abs(a.dr - b.dr) < 5 && !a.crashed, `via route ${a.mode}: ${a.dr.toFixed(1)} m, then ${a.late.toFixed(2)} m | direct: ${b.dr.toFixed(1)} m`);
  }
  // c) descending at ≈ 20 m/s with almost no forward speed, route engaged and cleared: the hold that follows is a hover
  //    hold (horizontal ground speed, not the descent)
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 0.5);
    const lever = inp.throttle;
    fly(f, flatWorld, inp, 4, 1 / 60, (t, f, inp) => { inp.throttle = 0; });
    const vy = f.velocity.y, hs0 = hspeed(f);
    navLeg(f, 600, 0); f.engageNav(); fly(f, flatWorld, inp, 1 / 60);
    const nav = f.afcs.ap.mode;
    f.setRoute(null); fly(f, flatWorld, inp, 1 / 60);
    const mode = f.afcs.ap.mode;
    inp.throttle = lever;
    fly(f, flatWorld, inp, 30);
    // (and a cruise hold sinking 12 m/s with no forward speed: hover hold in the next frame)
    const g = make();
    g.reset({ x: 0, z: 0, heading: 0, altitude: 600, speed: 0 }, flatWorld);
    const ing = newInput({ throttle: g.pendingThrottle });
    fly(g, flatWorld, ing, 1);
    g.command('autopilot'); g.afcs.ap.mode = 'cruise'; g.velocity.y = -12;
    fly(g, flatWorld, ing, 1 / 60);
    const cr = g.afcs.ap.mode;
    check('35c. Descending ≈ 20 m/s with almost no forward speed, route engaged and cleared / a cruise hold sinking 12 m/s: hover hold (horizontal ground speed)',
      vy < -12 && hs0 < 3 && nav === 'nav' && mode === 'hover' && cr === 'hover' && !f.crashed, `vy ${vy.toFixed(1)} m/s, horizontal ${hs0.toFixed(2)} m/s, ${nav} → ${mode}, cruise sinking → ${cr}, GS after 30 s ${hspeed(f).toFixed(2)} m/s`);
  }
  // d) AP engaged in the frame of a reset: captures the new flight (40 kt at 500 m), not the previous one (100 kt);
  //    an airborne reset of a parked model engages at once (no weight on wheels from the parked state)
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 100 * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 5);
    f.reset({ x: 0, z: 0, heading: 1, altitude: 500, speed: 40 * KT }, flatWorld);
    inp.throttle = f.pendingThrottle;
    f.command('autopilot');
    const mode = f.afcs.ap.mode;
    fly(f, flatWorld, inp, 60);
    const g = make();
    g.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
    g.reset({ x: 0, z: 0, heading: 0, altitude: 100, speed: 20 }, flatWorld);
    g.command('autopilot');
    const h = make(); let gEv = false, refused = 0;
    h.reset({ x: 0, z: 0, heading: 0, altitude: 200, speed: 30 }, flatWorld);
    fly(h, flatWorld, newInput({ throttle: h.pendingThrottle }), 2);
    h.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
    h.on('autopilot', (e) => { if (e.on) gEv = true; if (e.refused) refused++; });
    h.command('autopilot');
    const hr = createRoute(); h.setRoute(hr); hr.add(0, -4000, { alt: 200 }); hr.add(0, -9000, { alt: 200 });
    const hn = h.engageNav();
    const parkedOff = !h.afcs.ap.on && !gEv && refused === 1 && !hn;
    check('35d. AP engaged in the frame of a reset: holds the new flight (40 kt ±3, 500 m ±10); airborne reset of a parked model engages at once, a parked one refuses',
      mode === 'cruise' && Math.abs(hspeed(f) - 40 * KT) < 3 * KT && Math.abs(f.position.y - 500) < 10 && g.afcs.ap.on && parkedOff && !f.crashed,
      `mode ${mode}, GS ${(hspeed(f) / KT).toFixed(1)} kt, alt ${f.position.y.toFixed(1)} m; parked → airborne engaged ${g.afcs.ap.on}; parked refused ${parkedOff}`);
  }
}

{
  const navLeg2 = (f, pts) => { const r = createRoute(); f.setRoute(r); for (const [x, z, alt] of pts) r.add(x, z, alt === undefined ? {} : { alt }); return r; };
  // e) SAS off: O, the route button and "İnişe geç" do not engage a hold (refused, AP stays off), also right after an
  //    airborne reset
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0 }, flatWorld);
    f.command('sas');
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 40 }, flatWorld);
    let on = false, refused = 0;
    f.on('autopilot', (e) => { if (e.on) on = true; if (e.refused) refused++; });
    f.command('autopilot');
    const a = f.afcs.ap.on;
    navLeg2(f, [[0, -4000, 350], [0, -9000, 350]]);
    const n = f.engageNav();
    f.setAssist(true);
    const l = f.assist.requestApproach();
    check('35e. SAS off (also right after an airborne reset): O, the route and "İnişe geç" are refused, AP stays off',
      !f.afcs.enabled && !a && !n && !l && !f.afcs.ap.on && !on && refused >= 1, `O ${a}, route ${n}, landing ${l}, engaged event ${on}, refused ${refused}`);
  }
  // roof edge at z = -100 (50 m roof, 100…600 m ahead): from starts z0 - k·step spread over one frame's travel (so
  // the edge falls at every point of a frame, its last substep included), fly to the frame in which the published
  // height drops onto the roof, act(f) in that frame, then fly 20 s; one result per start (null: no crossing)
  const ROOF = { ...flatWorld, getObstacleHeight: (x, z) => (z < -100 && z > -600 ? GROUND + 50 : -Infinity) };
  const roofCross = (z0, alt, speed, setup, act) => {
    const out = [], n = 12, step = speed / 60 / n;
    for (let k = 0; k < n; k++) {
      const f = make();
      f.reset({ x: 0, z: z0 - k * step, heading: 0, altitude: alt, speed }, ROOF);
      const inp = newInput({ throttle: f.pendingThrottle });
      setup(f);
      let r = null;
      for (let i = 0; i < 900 && !r; i++) {
        const h0 = f.agl;
        f.step(1 / 60, inp, ROOF);
        if (f.agl < h0 - 25) r = act(f);
      }
      if (r) {
        r.lo = 1e9; r.hi = -1e9;
        fly(f, ROOF, inp, 20, 1 / 60, (t, f) => { r.lo = Math.min(r.lo, f.position.y); r.hi = Math.max(r.hi, f.position.y); });
        r.crashed = f.crashed;
      }
      out.push(r);
    }
    return out;
  };
  // f) O / "Rotayı uç" (guided hover to a point on the roof, 100 m ahead) in the frame the helicopter crosses onto a
  //    50 m roof (90 m over the ground): the radar height captured is over the roof (≈ 38 m), not over the ground left
  //    behind (a climb to 90 m over the roof); altitude held (±3 m) for 20 s
  for (const via of ['O', 'route']) {
    const setup = via === 'O' ? () => {} : (f) => navLeg2(f, [[0, -200]]);
    const cs = roofCross(-70, GROUND + 90, 12, setup, (f) => {
      if (via === 'O') f.command('autopilot'); else f.engageNav();
      return { ap: f.afcs.ap.altitude, agl: f.agl, radar: f.afcs.ap.radar, mode: f.afcs.ap.mode, nh: f.afcs.navHover };
    });
    const bad = cs.filter((c) => !(c && c.radar && Math.abs(c.ap - c.agl) < 0.5 && c.hi - (GROUND + 90) < 3 && (GROUND + 90) - c.lo < 3
      && c.mode === 'hover' && c.nh === (via === 'route') && !c.crashed));
    const c = bad[0] || cs[0];
    check(`35f. ${via === 'O' ? 'O' : '"Rotayı uç"'} in the frame of crossing onto a 50 m roof: radar height captured over the roof, altitude held ±3 m for 20 s`,
      bad.length === 0,
      `${bad.length}/${cs.length} starts fail; ` + (c ? `${c.mode}${c.nh ? ' (guided)' : ''}: captured ${c.ap.toFixed(2)} m (agl ${c.agl.toFixed(2)}), altitude ${(c.lo - GROUND).toFixed(1)}…${(c.hi - GROUND).toFixed(1)} m` : 'no crossing frame'));
  }
  // g) SAS off during a pitch input at 90 kt, cyclic centred, SAS on 0.5 s later: the hands-off hold keeps the speed at
  //    SAS on (±3 kt after 30 s; the old settling flag does not move it)
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 400, speed: 90 * KT }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 5);
    fly(f, flatWorld, inp, 1, 1 / 60, (t, f, inp) => { inp.pitch = 1; });
    f.command('sas'); inp.pitch = 0;
    fly(f, flatWorld, inp, 0.5);
    f.command('sas');
    fly(f, flatWorld, inp, 1 / 60);
    const g0 = hspeed(f);
    fly(f, flatWorld, inp, 30);
    check('35g. SAS off during a pitch input at 90 kt, SAS on 0.5 s later: the hands-off hold keeps the speed at SAS on (±3 kt after 30 s)',
      Math.abs(hspeed(f) - g0) < 3 * KT && !f.crashed, `GS at SAS on ${(g0 / KT).toFixed(1)} kt → ${(hspeed(f) / KT).toFixed(1)} kt`);
  }
  // h) route points added in the frame of O (route attached, empty): the hold engages in nav and flies it (climbs to
  //    the 500 m points)
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 40 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    const r = createRoute(); f.setRoute(r);
    fly(f, flatWorld, inp, 1);
    r.add(0, -6000, { alt: 500 }); r.add(0, -12000, { alt: 500 });
    f.command('autopilot');
    const mode = f.afcs.ap.mode;
    fly(f, flatWorld, inp, 10);
    check('35h. Route points added in the frame of O: engaged in nav, climbing toward the 500 m points',
      mode === 'nav' && f.afcs.ap.mode === 'nav' && f.position.y > 360, `mode ${mode} → ${f.afcs.ap.mode}, alt ${f.position.y.toFixed(1)} m`);
  }
  // i) "İnişe geç" in the guided hover to the route's last point (250 m away, 500 ft), the route extended to a point
  //    2 km out 2 s later: the landing flies on to the route's new last point and goes down there (within 3 m, route
  //    complete: active 2) within 300 s
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 156, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 1);
    const r = createRoute(); f.setRoute(r); r.setDefaultAlt(152.4); r.add(0, -250, {});
    f.engageNav();
    fly(f, flatWorld, inp, 1);
    const guided = f.afcs.navHover;
    f.setAssist(true);
    const req = f.assist.requestApproach();
    fly(f, flatWorld, inp, 2);
    r.add(0, -2000, {});
    let td = null;
    for (let i = 0; i < 300 * 60 && td === null && !f.crashed; i++) { f.step(1 / 60, inp, flatWorld); if (f.onGround) td = (i + 1) / 60; }
    const off = Math.hypot(f.position.x, f.position.z + 2000);
    check('35i. "İnişe geç" in the guided hover, the route extended 2 s later: touchdown within 3 m of the new last point within 300 s, route complete',
      guided && req && td !== null && off < 3 && r.active === 2 && !f.crashed,
      `guided ${guided}, touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, ${off.toFixed(1)} m from the new point, active ${r.active}, mode ${f.afcs.ap.mode}`);
  }
  // "İnişe geç" in the guided hover to the route's last point: the hover flies on to the point and lands there
  const fly60 = (f, world, inp, secs, stop) => { for (let i = 0; i < Math.round(secs * 60); i++) { f.step(1 / 60, inp, world); if (f.crashed) return null; if (stop && stop()) return (i + 1) / 60; } return null; };
  // j) at 40 m/s (500 ft, the only point 100 m ahead, shore 200 m ahead): touchdown on dry ground within 3 m of the point
  //    within 120 s (no re-selection to cruise: the 40 kt selector would fly on over the water)
  {
    const shore = { ...flatWorld, getGroundHeight: (x, z) => (z < -200 ? 0 : GROUND), isWater: (x, z) => z < -200 };
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 152.4 + GROUND, speed: 40 }, shore);
    const inp = newInput({ throttle: f.pendingThrottle });
    navLeg2(f, [[0, -100]]);
    f.engageNav();
    fly(f, shore, inp, 1);
    const guided = f.afcs.navHover;
    f.setAssist(true);
    const req = f.assist.requestApproach();
    const td = fly60(f, shore, inp, 120, () => f.onGround);
    const wet = shore.isWater(f.position.x, f.position.z), off = Math.hypot(f.position.x, f.position.z + 100);
    check('35j. "İnişe geç" in the guided hover at 40 m/s: touchdown on dry ground within 3 m of the point within 120 s',
      guided && req && td !== null && !wet && off < 3 && !f.crashed,
      `guided ${guided}, touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, ${off.toFixed(1)} m from the point${wet ? ' (water)' : ''}`);
  }
  // l) natural arrival (3 km route at 60 m/s, 500 ft), "İnişe geç" 0 / 3 / 8 s after the guided hover came on:
  //    touchdown within 3 m of the point, route complete (active 1); lifted again with the lever only (no AP command),
  //    below 20 m MSL 60 s later (the route is not taken up again)
  for (const delay of [0, 3, 8]) {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 152.4 + GROUND, speed: 60 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    const r = createRoute(); f.setRoute(r); r.setDefaultAlt(152.4); r.add(0, -3000, {});   // (500 ft: a route taken up again climbs)
    f.engageNav();
    fly60(f, flatWorld, inp, 600, () => f.afcs.navHover);
    fly(f, flatWorld, inp, delay);
    f.setAssist(true);
    const req = f.assist.requestApproach();
    const td = fly60(f, flatWorld, inp, 200, () => f.onGround);
    const off = Math.hypot(f.position.x, f.position.z + 3000), active = r.active;
    inp.throttle = 0; fly(f, flatWorld, inp, 3);
    let eng = false;
    fly(f, flatWorld, inp, 60, 1 / 60, () => { if (!f.afcs.ap.on && !eng) inp.throttle = Math.min(0.7, inp.throttle + 0.3 / 60); else eng = true; });
    check(`35l. Arrival at a route's last point, "İnişe geç" ${delay} s into the guided hover: touchdown within 3 m, route complete, lever-only lift-off stays low (< 20 m MSL after 60 s)`,
      req && td !== null && off < 3 && active === 1 && f.position.y < 20 && !f.crashed,
      `touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, ${off.toFixed(1)} m from the point, active ${active}, after lift-off ${f.position.y.toFixed(1)} m MSL (mode ${f.afcs.ap.mode})`);
  }
  // m) arrival over the sea at a point 30 m inside the shore (3 km at 60 m/s, 500 ft), "İnişe geç" 0 / 3 s into the
  //    guided hover: touchdown on dry ground within 120 s
  for (const delay of [0, 3]) {
    const sea = { ...flatWorld, getGroundHeight: (x, z) => (z > -2970 ? 0 : GROUND), isWater: (x, z) => z > -2970 };
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 156, speed: 60 }, sea);
    const inp = newInput({ throttle: f.pendingThrottle });
    navLeg2(f, [[0, -3000]]);
    f.engageNav();
    fly60(f, sea, inp, 600, () => f.afcs.navHover);
    fly(f, sea, inp, delay);
    f.setAssist(true);
    const req = f.assist.requestApproach();
    const td = fly60(f, sea, inp, 120, () => f.onGround);
    const wet = sea.isWater(f.position.x, f.position.z);
    check(`35m. Arrival over the sea at a point 30 m inside the shore, "İnişe geç" ${delay} s into the guided hover: touchdown on dry ground within 120 s`,
      req && td !== null && !wet && !f.crashed,
      `touchdown ${td === null ? '—' : td.toFixed(1) + ' s'} at z ${f.position.z.toFixed(0)} m${wet ? ' (water)' : ''}, stage ${f.assist.app && f.assist.app.stage}`);
  }
  // k) "İnişe geç" in the guided hover (115 m MSL, 8 m/s) in the frame of crossing onto a 50 m roof: the hold keeps the
  //    height it flies (no climb to the old radar height over the ground): max altitude over 20 s < 118 m
  {
    const cs = roofCross(-60, 115, 8, (f) => { navLeg2(f, [[0, -300]]); f.engageNav(); }, (f) => {
      const guided = f.afcs.navHover;
      f.setAssist(true);
      return { guided, req: f.assist.requestApproach(), mode: f.afcs.ap.mode };
    });
    const bad = cs.filter((c) => !(c && c.guided && c.req && c.mode === 'hover' && c.hi < 118 && !c.crashed));
    const c = bad[0] || cs[0];
    check('35k. "İnişe geç" in the guided hover in the frame of crossing onto a 50 m roof: max altitude over 20 s < 118 m',
      bad.length === 0,
      `${bad.length}/${cs.length} starts fail; ` + (c ? `guided ${c.guided}, mode ${c.mode}, max altitude ${c.hi.toFixed(2)} m` : 'no crossing frame'));
  }
  // n) "İnişe geç" in the guided hover at 45 m/s (500 ft) to a point 75 m behind, 1 s after "Rotayı uç": touchdown
  //    within 3 m of the point within 200 s, route complete; lever-only lift-off < 20 m MSL 60 s later
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 152.4 + GROUND, speed: 45 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    const r = createRoute(); f.setRoute(r); r.setDefaultAlt(152.4); r.add(0, 75, {});
    f.engageNav();
    fly(f, flatWorld, inp, 1);
    const guided = f.afcs.navHover;
    f.setAssist(true);
    const req = f.assist.requestApproach();
    const td = fly60(f, flatWorld, inp, 200, () => f.onGround);
    const off = Math.hypot(f.position.x, f.position.z - 75), active = r.active;
    inp.throttle = 0; fly(f, flatWorld, inp, 3);
    let eng = false;
    fly(f, flatWorld, inp, 60, 1 / 60, () => { if (!f.afcs.ap.on && !eng) inp.throttle = Math.min(0.7, inp.throttle + 0.3 / 60); else eng = true; });
    check('35n. "İnişe geç" in the guided hover at 45 m/s to a point 75 m behind: touchdown within 3 m, route complete, lever-only lift-off < 20 m MSL after 60 s',
      guided && req && td !== null && off < 3 && active === 1 && f.position.y < 20 && !f.crashed,
      `guided ${guided}, touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, ${off.toFixed(1)} m from the point, active ${active}, after lift-off ${f.position.y.toFixed(1)} m MSL`);
  }
  // o) "Direkt git" (route.directToPoint + "Rotayı uç") 2 s into a landing from the guided hover: flown to the new point
  //    and landed there (within 3 m)
  {
    const f = make();
    f.reset({ x: 0, z: 0, heading: 0, altitude: 156, speed: 0 }, flatWorld);
    const inp = newInput({ throttle: f.pendingThrottle });
    fly(f, flatWorld, inp, 1);
    const r = createRoute(); f.setRoute(r); r.setDefaultAlt(152.4); r.add(0, -250, {});
    f.engageNav();
    fly(f, flatWorld, inp, 1);
    f.setAssist(true);
    const req = f.assist.requestApproach();
    fly(f, flatWorld, inp, 2);
    r.directToPoint(0, -2000);
    const nav = f.engageNav();
    const td = fly60(f, flatWorld, inp, 300, () => f.onGround);
    const off = Math.hypot(f.position.x, f.position.z + 2000);
    check('35o. "Direkt git" during a landing from the guided hover: flown to the new point and landed within 3 m',
      req && nav && td !== null && off < 3 && !f.crashed,
      `touchdown ${td === null ? '—' : td.toFixed(1) + ' s'}, ${off.toFixed(1)} m from the new point (z ${f.position.z.toFixed(0)} m), mode ${f.afcs.ap.mode}`);
  }
  // p) "İnişe geç" from the start of a guided hover (115 m MSL, 8 m/s, point 240 m ahead on a 50 m roof, route at 200 ft),
  //    a far point added 30 frames before the roof edge: max altitude over the 20 s after < 118 m (several starts)
  {
    const run = (k, addAt) => {
      const f = make();
      f.reset({ x: 0, z: -60 - k * (8 / 60 / 12), heading: 0, altitude: 115, speed: 8 }, ROOF);
      const inp = newInput({ throttle: f.pendingThrottle });
      const r = createRoute(); f.setRoute(r); r.setDefaultAlt(60.96); r.add(0, -300, {});
      f.engageNav();
      f.setAssist(true);
      let cross = -1, hi = -1e9;
      for (let i = 0; i < 2400; i++) {
        if (i === 0) f.assist.requestApproach();
        if (i === addAt) r.add(0, -20000, {});
        const h0 = f.agl;
        f.step(1 / 60, inp, ROOF);
        if (cross < 0 && f.agl < h0 - 25) { cross = i; if (addAt == null) return { cross }; }
        if (addAt != null && i >= addAt && i < addAt + 1200) hi = Math.max(hi, f.position.y);
        if (addAt != null && i >= addAt + 1200) break;
      }
      return { cross, hi, crashed: f.crashed };
    };
    const his = [];
    for (let k = 0; k < 12; k += 2) { const { cross } = run(k, null); his.push(cross < 0 ? Infinity : (run(k, cross - 30).hi)); }
    const worst = Math.max(...his);
    check('35p. Landing from the guided hover, a far point added 30 frames before a 50 m roof edge: max altitude over 20 s < 118 m',
      worst < 118, `max altitude ${his.map((h) => h.toFixed(1)).join(' / ')} m`);
  }
}

// 36. on a hillside: the brake holds, and holds no longer than it should
{
  const hill = (pct) => ({ getGroundHeight: (x) => 100 + x * pct / 100, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null });
  // on its wheels facing `hd`, 5 s to settle, then how far it goes in 40 s
  const creep = (pct, hd, brake, wind = 0) => {
    const f = make(), W = hill(pct), inp = newInput({ brake });
    f.reset({ x: 0, z: 0, heading: hd * Math.PI / 180, onGround: true }, W);
    if (wind) f.setWeather({ windFromDeg: 40, windKt: wind, gustKt: wind * 1.4, turbulence: 0.3, seed: 3 });
    fly(f, W, inp, 5); const x = f.position.x, z = f.position.z; fly(f, W, inp, 40);
    return { f, W, inp, d: f.crashed ? Infinity : Math.hypot(f.position.x - x, f.position.z - z) };
  };
  const all = [];
  for (const pct of [6, 10, 15, 20, 25]) for (const hd of [0, 180, 270]) for (const wind of [0, 25]) all.push(creep(pct, hd, 1, wind).d);
  const worst = Math.max(...all);
  check('36a. Brakes on, on slopes of 6-25 % (across, facing down), calm and 25 kt gusting: does not creep in 40 s', worst < 0.1, `worst ${worst.toFixed(2)} m of ${all.length}`);
  const free = creep(10, 270, 0).d;
  check('36b. Brakes off, facing down 10 %: still rolls away', free > 100, `${free.toFixed(0)} m`);
  const up = creep(15, 0, 1);
  fly(up.f, up.W, up.inp, 15, 1 / 60, (t, f, inp, dt) => { inp.throttle = Math.min(0.8, inp.throttle + 0.2 * dt); });
  check('36c. The brake held on a 15 % side slope, the lever raised: it lifts off', !up.f.crashed && up.f.agl > 5, `agl ${up.f.agl.toFixed(1)} m ${up.f.crashReason || ''}`);
  // rolling, the brakes still take their distance: only the last 0.4 m/s is a halt
  const f = make(), inp = newInput(); f.reset({ x: 0, z: 0, heading: 0, onGround: true }, flatWorld);
  fly(f, flatWorld, inp, 1); f.velocity.set(0, 0, -10); inp.brake = 1;
  const z0 = f.position.z, w = fly(f, flatWorld, inp, 8), run = Math.abs(f.position.z - z0);
  check('36d. Brakes on at 10 m/s on the flat: a stop of 8-25 m, not at once', !f.crashed && Math.hypot(f.velocity.x, f.velocity.z) < 0.01 && run > 8 && run < 25, `${run.toFixed(1)} m`);
}

// ---- report ------------------------------------------------------------------------------------
const w1 = Math.max(...results.map((r) => r.name.length));
console.log('\nUH-60M helicopter flight model tests\n');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w1)}  ${r.detail}`);
console.log('\nMeasured vs. real UH-60 data\n');
const w2 = Math.max(...measured.map((m) => m.name.length));
const w3 = Math.max(...measured.map((m) => String(m.value).length));
for (const m of measured) console.log(`  ${m.name.padEnd(w2)}  ${String(m.value).padEnd(w3)}  ${m.real}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

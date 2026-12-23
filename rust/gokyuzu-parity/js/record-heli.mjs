// Parity recorder for the UH-60 (src/flight/helicopter.js): flies scripted scenarios and writes the spec, the reset /
// step / command / inject / clear operations and the JS state after each, like record.mjs does for the fixed wing.
//
//   node rust/gokyuzu-parity/js/record-heli.mjs <outDir> [--scenario name ...]
//   node rust/gokyuzu-parity/js/record-heli.mjs <outDir> --assist [--scenario name ...]   (assisted flight:
//     assist-scenarios.mjs, the layer's fields and 'assist' events recorded too)
//
// The collective lever is written back by the model (`_backdriveLever`: AFCS altitude hold, lever pickup after a
// reset), so the scripted pilot keeps ONE input object across frames (as input.js does) and every step records the
// input BEFORE the step (`i`) and the lever value the model left in it AFTER the step (`o`). The Rust replay feeds `i`
// and compares `o` with its own write-back.
//   node rust/gokyuzu-parity/js/record-heli.mjs <outDir> --route [--scenario name ...]   (route / LNAV:
//     route-scenarios.mjs, route edits as operations, route + guidance fields; the assist fields too)
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHelicopterModel } from '../../../src/flight/helicopter.js';
import { stormAhead } from './storms.mjs';
import { HELI_ASSIST, HELI_WORLD, heliAssistFields, assistEvent, heliWorld } from './assist-scenarios.mjs';
import { HELI_ROUTE, TEST_RUNWAYS, heliRouteFields, routeApi } from './route-scenarios.mjs';
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';

const ROOT = new URL('../../../', import.meta.url);
const DEG = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SCENARIOS = ['takeoff', 'climb', 'turn', 'stall', 'vrs', 'landing', 'failures', 'autorotation', 'tailrotor', 'wind-takeoff', 'wind-hover', 'wind-climb', 'wind-handsoff', 'storm'];

const args = process.argv.slice(2);
const outDir = args.shift();
if (!outDir) { console.error('usage: record-heli.mjs <outDir> [--scenario name ...]'); process.exit(2); }
const pick = [];
let assistMode = false, routeMode = false;
for (let i = 0; i < args.length; i++) { if (args[i] === '--scenario') pick.push(args[++i]); else if (args[i] === '--assist') assistMode = true; else if (args[i] === '--route') routeMode = true; }
const SCS = pick.length ? pick : routeMode ? Object.keys(HELI_ROUTE) : assistMode ? Object.keys(HELI_ASSIST) : SCENARIOS;
mkdirSync(outDir, { recursive: true });

// flat world (gokyuzu-parity/src/world.rs FlatWorld 'test'): ground 4 m, no water, no obstacles, runway strip along -Z
const ELEV = 4;
const world = {
  getGroundHeight: () => ELEV,
  isWater: () => false,
  isOnRunway: (x, z) => Math.abs(x) < 30 && z < 50 && z > -4050,
  getObstacleHeight: () => -Infinity,
  hitTest: () => null,
};

// ------------------------------------------------------------------------------------------------ state snapshot
const WARN = ['stall', 'overspeed', 'gear', 'bank', 'sinkRate', 'pullUp', 'lowRotor', 'highRotor', 'overtorque', 'vrs',
  'lowFuel', 'engineFail', 'engineFire', 'tailRotor'];
const b = (x) => (x ? 1 : 0);
const MODE = { hover: 0, cruise: 1, nav: 2 };
const modeCode = (m) => (m == null ? -1 : MODE[m]);
/** [name, getter]; gokyuzu-parity/src/heli.rs implements the same names. */
function fields(f) {
  const L = [
    ['pos.x', () => f._pos.x], ['pos.y', () => f._pos.y], ['pos.z', () => f._pos.z],
    ['quat.x', () => f._quat.x], ['quat.y', () => f._quat.y], ['quat.z', () => f._quat.z], ['quat.w', () => f._quat.w],
    ['vel.x', () => f.velocity.x], ['vel.y', () => f.velocity.y], ['vel.z', () => f.velocity.z],
    ['omega.x', () => f._omega.x], ['omega.y', () => f._omega.y], ['omega.z', () => f._omega.z],
    ['acc', () => f._acc], ['stepCount', () => f._stepCount], ['fuel', () => f.fuel], ['mass', () => f.mass], ['col', () => f._col],
    ['s.Om', () => f._s.Om], ['s.aLon', () => f._s.aLon], ['s.aLat', () => f._s.aLat], ['s.vi', () => f._s.vi], ['s.viT', () => f._s.viT],
    ['s.cLon', () => f._s.cLon], ['s.cLat', () => f._s.cLat], ['s.cPed', () => f._s.cPed], ['s.stab', () => f._s.stab],
    ['s.zHub', () => f._s.zHub],
    ['o.T', () => f._o.T], ['o.sev', () => f._o.sev], ['o.vrs', () => f._o.vrs], ['o.fx', () => f._o.fx], ['o.my', () => f._o.my],
    ['o.Ttr', () => f._o.Ttr], ['o.coning', () => f._o.coning],
    ['engP0', () => f._engP[0]], ['engP1', () => f._engP[1]], ['govI', () => f._govI], ['wow', () => f._wow],
    ['power', () => f.power], ['torque', () => f.torque],
    ['afcs.trimLon', () => f.afcs.trimLon], ['afcs.trimLat', () => f.afcs.trimLat], ['afcs.trimPed', () => f.afcs.trimPed],
    ['afcs.thRef', () => f.afcs.thRef], ['afcs.phRef', () => f.afcs.phRef], ['afcs.psiRef', () => f.afcs.psiRef],
    ['afcs.colI', () => f.afcs.colI], ['afcs.iu', () => f.afcs.Iu], ['afcs.enabled', () => b(f.afcs.enabled)],
    ['ap.on', () => b(f.afcs.ap.on)], ['ap.mode', () => modeCode(f.afcs.ap.mode)], ['ap.altitude', () => f.afcs.ap.altitude],
    ['ap.speed', () => f.afcs.ap.speed], ['ap.heading', () => f.autopilot.heading],
    ['ht.collective', () => f.afcs.hoverTrim.collective], ['ht.cLon', () => f.afcs.hoverTrim.cLon], ['ht.theta', () => f.afcs.hoverTrim.theta],
    ['tp5', () => f.afcs.trimPitch[5]], ['tp18', () => f.afcs.trimPitch[18]],
    ['position.x', () => f.position.x], ['position.y', () => f.position.y], ['position.z', () => f.position.z],
    ['quaternion.w', () => f.quaternion.w], ['airspeed', () => f.airspeed], ['ias', () => f.ias], ['mach', () => f.mach],
    ['aoa', () => f.aoa], ['sideslip', () => f.sideslip], ['agl', () => f.agl], ['heading', () => f.heading],
    ['pitch', () => f.pitch], ['roll', () => f.roll], ['verticalSpeed', () => f.verticalSpeed], ['gForce', () => f.gForce],
    ['rotorRPM', () => f.rotorRPM], ['vibration', () => f.vibration], ['stabilator', () => f.stabilator], ['throttle', () => f.throttle],
    ['brakes', () => f.brakes], ['crashed', () => b(f.crashed)], ['onGround', () => b(f.onGround)], ['stalled', () => b(f.stalled)],
    ['warnings', () => WARN.reduce((m, k, i) => m + (f.warnings[k] ? 2 ** i : 0), 0)],
    ['eng0.n1', () => f.engines[0].n1], ['eng1.n1', () => f.engines[1].n1], ['eng0.fuelFlow', () => f.engines[0].fuelFlow],
    ['eng1.torque', () => f.engines[1].torque], ['eng0.running', () => b(f.engines[0].running)], ['eng1.running', () => b(f.engines[1].running)],
    ['fire0.t', () => f._fire[0].t], ['fire1.ext', () => f._fire[1].ext], ['fireIndex', () => f.failInfo.fireIndex],
    ['trFail', () => ({ '': 0, drive: 1, fixed: 2 })[f._trFail]], ['leverMode', () => (f._leverMode === 'pickup' ? 1 : 0)],
    ['pendingThrottle', () => (f.pendingThrottle ?? NaN)], ['stabAuto', () => b(f.stabilatorAuto)], ['doors', () => f.doors],
    ['airTime', () => f._airTime], ['vis.coning', () => f.getVisualState().rotor.coning], ['vis.wheelSpeed', () => f.getVisualState().wheelSpeed],
  ];
  f._wheels.forEach((w, i) => { L.push([`wheel${i}.load`, () => w.load]); L.push([`wheel${i}.comp`, () => w.comp]); });
  return L;
}
const num = (x) => (Object.is(x, -0) ? '-0' : typeof x === 'number' && Number.isFinite(x) ? x : String(x));

// ------------------------------------------------------------------------------------------------ recording wrapper
function record(scenario, spec, script, world0 = world) {
  const world = heliWorld(world0, HELI_WORLD[scenario]);
  const route = scenario in HELI_ROUTE;
  const assist = scenario in HELI_ASSIST || route;
  const f = createHelicopterModel(spec);
  let getRoute = () => null;
  const F = assist ? fields(f).concat(heliAssistFields(f), route ? heliRouteFields(f, () => getRoute()) : []) : fields(f);
  const ops = [];
  let events = [];
  for (const type of ['warning', 'autopilot', 'afcs', 'touchdown', 'takeoff', 'crash', 'failure']) {
    f.on(type, (e) => events.push([type, e.type ?? e.kind ?? e.reason ?? null, e.on ?? null]));
  }
  if (assist) f.on('assist', (e) => events.push(assistEvent(e)));
  const snap = () => F.map(([, g]) => num(g()));
  const pre = (i) => [i.pitch ?? 0, i.roll ?? 0, i.yaw ?? 0, i.throttle, i.brake ?? 0].map(num);
  const api = {
    f,
    reset(start) { events = []; f.reset(start, world); ops.push({ op: 'reset', start, s: snap(), ev: events }); events = []; },
    /** One frame with the persistent input object (the model may write inp.throttle). */
    step(dt, inp) {
      const i = pre(inp);
      f.step(dt, inp, world);
      ops.push({ op: 'step', dt: num(dt), i, o: num(inp.throttle), s: snap(), ev: events });
      events = [];
    },
    command(a) { const r = f.command(a); ops.push({ op: 'cmd', a, r: r === undefined ? null : r, s: snap(), ev: events }); events = []; return r; },
    inject(kind, opts = {}) { const r = f.failures.inject(kind, opts); ops.push({ op: 'inject', kind, opts, r, s: snap(), ev: events }); events = []; return r; },
    clear(kind) { f.failures.clear(kind); ops.push({ op: 'clear', kind: kind ?? null, s: snap(), ev: events }); events = []; },
    // assisted flight
    world,
    setAssist(on) { f.setAssist(on); ops.push({ op: 'setAssist', on, s: snap(), ev: events }); events = []; },
    weather(cfg) { const n = f.setWeather(cfg); ops.push({ op: 'weather', cfg: n, s: snap(), ev: events }); events = []; },
    requestApproach() { const r = f.assist.requestApproach(world); ops.push({ op: 'requestApproach', r, s: snap(), ev: events }); events = []; return r; },
    cancelApproach() { f.assist.cancelApproach(); ops.push({ op: 'cancelApproach', s: snap(), ev: events }); events = []; },
    fly(secs, inp, pilot = null, dt = 1 / 60) {
      const n = Math.round(secs / dt);
      let t = 0;
      api.step(0, inp);
      for (let k = 0; k < n; k++) {
        if (pilot && pilot(t, f, inp) === false) break;
        api.step(dt, inp);
        t += dt;
        if (f.crashed) break;
      }
      return t;
    },
  };
  if (route) {
    // route approaches use the test runway's ends (the recording's world has no runway data, as the game's helicopter)
    routeApi(api, f, world, runwayEnds(TEST_RUNWAYS), (o) => { ops.push({ ...o, s: snap(), ev: events }); events = []; });
    getRoute = api.getRoute;
  }
  script(api);
  const out = { aircraft: 'uh60', scenario, spec, fields: F.map(([n]) => n), ops, assist, route, world: HELI_WORLD[scenario] ?? 'flat' };
  const file = `${outDir}/uh60-${scenario}.json`;
  writeFileSync(file, JSON.stringify(out));
  const steps = ops.filter((o) => o.op === 'step').length;
  console.log(`uh60     ${scenario.padEnd(12)} ${String(steps).padStart(6)} frames  crashed=${f.crashed}${f.crashed ? ` (${f.crashReason})` : ''}  agl=${f.agl.toFixed(1)}  ias=${f.ias.toFixed(1)}  ${file}`);
}

// ------------------------------------------------------------------------------------------------ pilots
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
const pitchStick = (f, target, k = 0.06) => clamp(k * (target - f.pitch) - 0.02 * f._omega.x * DEG, -1, 1);
const rollStick = (f, target, k = 0.04) => clamp(k * (target - f.roll) + 0.01 * f._omega.z * DEG, -1, 1);
/** collective for a vertical-speed target around the hover trim */
const lever = (f, vsTarget, k = 0.04) => clamp(f.afcs.hoverTrim.collective + k * (vsTarget - f.verticalSpeed), 0, 1);

const S = {
  // parked, rotor at 100 %: lever up into a hover (ground effect), hold 10 m, accelerate forward and climb away
  takeoff(r) {
    r.reset({ x: 0, z: 0, heading: 0 });
    const inp = input({ throttle: 0, brake: 0.5 });
    r.fly(2, inp);
    r.fly(10, inp, (t, f, inp) => { inp.brake = 0; inp.throttle = Math.min(f.afcs.hoverTrim.collective + 0.04, t * 0.12); });
    r.fly(15, inp, (t, f, inp) => { inp.throttle = lever(f, clamp(0.4 * (10 - f.agl), -1.5, 2)); inp.yaw = t > 5 && t < 6 ? 0.3 : 0; });
    r.fly(25, inp, (t, f, inp) => {
      inp.throttle = clamp(lever(f, 3) + 0.08, 0, 1);
      inp.pitch = t < 4 ? -0.35 : pitchStick(f, -4);
      inp.roll = rollStick(f, 0);
    });
  },
  // airborne at 300 m, 40 m/s: climb on the lever, then the AFCS cruise hold (beeper, stick re-references), then a big
  // lever move hands the collective back to the pilot
  climb(r) {
    r.reset({ x: 0, z: -2000, heading: 0.3, altitude: 300, speed: 40 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(15, inp, (t, f, inp) => { inp.throttle = clamp(f.collective + 0.003, 0, 0.85); inp.pitch = pitchStick(f, -3); });
    r.command('autopilot');
    r.fly(35, inp, (t, f, inp) => {
      inp.pitch = t > 5 && t < 6.5 ? -0.4 : 0;
      inp.roll = t > 12 && t < 13 ? 0.5 : t > 16 && t < 17 ? -0.5 : 0;
      if (t > 20 && t < 22) inp.throttle += 0.004;     // beep up
      if (t > 26 && t < 27) inp.throttle -= 0.003;     // beep down
    });
    r.fly(0.1, inp, (t, f, inp) => { inp.throttle = f.collective - 0.2; });
    r.fly(8, inp, (t, f, inp) => { inp.throttle = lever(f, 0) + 0.05; inp.pitch = pitchStick(f, -2); });
  },
  // 500 m, 60 m/s: 30° bank turn with a pedal kick, AFCS off / on, stabilator manual / auto, lights, doors; roll out
  turn(r) {
    r.reset({ x: 3000, z: -5000, heading: 1.0, altitude: 500, speed: 60 });
    const inp = input({ throttle: r.f.pendingThrottle });
    const col0 = r.f.pendingThrottle;
    r.fly(25, inp, (t, f, inp) => {
      inp.throttle = clamp(col0 + 0.03 * -f.verticalSpeed, 0, 1);
      inp.roll = rollStick(f, t < 18 ? 30 : 0);
      inp.pitch = pitchStick(f, -2);
      inp.yaw = t > 6 && t < 7 ? 0.4 : 0;
    });
    r.command('sas');
    r.fly(3, inp, (t, f, inp) => { inp.roll = rollStick(f, 0, 0.02); inp.pitch = pitchStick(f, -2, 0.03); });
    r.command('sas');
    r.command('stabilator');
    r.command('lights');
    r.command('canopy');
    r.fly(6, inp, (t, f, inp) => { inp.roll = rollStick(f, 0); inp.pitch = pitchStick(f, -2); });
    r.command('stabilator');
    inp.roll = 0; inp.pitch = 0; inp.yaw = 0;
    r.fly(10, inp);
  },
  // retreating-blade stall: 1000 m at 75 m/s, nose down with high collective into the stall boundary, then recover
  stall(r) {
    r.reset({ x: -2000, z: -4000, heading: 2.0, altitude: 1000, speed: 75 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(12, inp, (t, f, inp) => { inp.throttle = clamp(f.collective + 0.004, 0, 0.95); inp.pitch = pitchStick(f, -10); inp.roll = rollStick(f, 0); });
    r.fly(8, inp, (t, f, inp) => { inp.throttle = 0.95; inp.pitch = pitchStick(f, 4); inp.roll = 0; });
    r.fly(15, inp, (t, f, inp) => { inp.throttle = 0.55; inp.pitch = pitchStick(f, 3); inp.roll = rollStick(f, 0); });
  },
  // vortex-ring state: hover at 600 m, lower the collective into a vertical descent, then forward cyclic + power out
  vrs(r) {
    r.reset({ x: 1000, z: 1000, heading: -1.0, altitude: 600, speed: 0 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(5, inp, (t, f, inp) => { inp.throttle = lever(f, 0); });
    r.fly(25, inp, (t, f, inp) => { inp.throttle = clamp(f.afcs.hoverTrim.collective - 0.18, 0, 1); });
    r.fly(15, inp, (t, f, inp) => { inp.throttle = 0.9; inp.pitch = t < 5 ? -0.4 : pitchStick(f, -5); });
  },
  // weather (src/flight/weather.js): gusty cross wind + light turbulence on a hot day, the takeoff above
  'wind-takeoff'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 300, windKt: 18, gustKt: 28, turbulence: 'light', oatDevC: 20, seed: 42 });
    S.takeoff(r);
  },
  // hover over a point in a 15 kt cross wind with moderate turbulence (reset trims through the air, AFCS hold), then
  // the coupled hover autopilot, a reset in the wind (re-seeded) and the weather off
  'wind-hover'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 90, windKt: 15, gustKt: 22, turbulence: 'moderate', oatDevC: -10, seed: 5 });
    r.reset({ x: 0, z: 0, heading: 0, altitude: ELEV + 30, speed: 0 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(20, inp, (t, f, inp) => { inp.throttle = clamp(inp.throttle + 0.002 * -f.verticalSpeed, 0, 1); });
    r.command('autopilot');
    r.fly(20, inp);
    r.reset({ x: 100, z: -100, heading: 2, altitude: ELEV + 60, speed: 0 });
    inp.throttle = r.f.pendingThrottle;
    r.fly(10, inp, (t, f, inp) => { inp.throttle = lever(f, 0) - 0.03; });
    r.weather(null);
    r.fly(5, inp, (t, f, inp) => { inp.throttle = lever(f, 0); });
  },
  // 300 m, 40 m/s into a 25 kt head wind with severe turbulence, ISA +25: the climb on the lever, the AFCS cruise hold
  'wind-climb'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 0, windKt: 25, turbulence: 'severe', oatDevC: 25, seed: 9 });
    r.reset({ x: 0, z: -2000, heading: 0.0, altitude: 300, speed: 40 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(15, inp, (t, f, inp) => { inp.throttle = clamp(f.collective + 0.003, 0, 0.85); inp.pitch = pitchStick(f, -3); inp.roll = rollStick(f, 0); });
    r.command('autopilot');
    r.fly(25, inp);
  },
  // airborne reset at 70 kt over the ground in a 20 kt tail wind, hands off (speed hold seeded from the first sample);
  // the AP engaged in the frame of a setWeather and of a weather reset (captured from the first fresh sample)
  'wind-handsoff'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 180, windKt: 20 });
    r.reset({ x: 0, z: 0, heading: 0, altitude: 350, speed: 70 * 0.514444 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(30, inp);
    r.weather({ windFromDeg: 20, windKt: 15, seed: 3 });
    r.command('autopilot');
    r.fly(20, inp);
    r.reset({ x: 0, z: 0, heading: 1, altitude: 300, speed: 50 });
    r.command('autopilot');
    r.fly(15, inp);
  },
  // the air of the clouds (weather.js `clouds`): under a thunderstorm at 60 m/s on the autopilot, through its rain and its microburst, then
  // a hover in its gusts, a landing's reset and the clouds off
  storm(r) {
    const s = stormAhead(1);
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ clouds: s.clouds });
    r.reset({ ...s.start(4000, true), altitude: 500, speed: 60 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.command('autopilot');
    r.fly(60, inp);
    for (const share of [0.2, 0, 1]) { r.weather({ clouds: { ...s.clouds, share } }); r.fly(5, inp); }
    r.reset({ ...s.start(900, true), altitude: ELEV + 40, speed: 0 });
    inp.throttle = r.f.pendingThrottle;
    r.command('autopilot');
    r.fly(20, inp);
    r.reset(s.start(900, true));
    r.fly(3, inp);
    r.weather(null);
    r.fly(3, inp);
  },
  // coupled hover landing: 40 m AGL at 10 m/s, AFCS engaged in hover (radar altitude), beep down to the ground,
  // the landing mode lowers the collective after touchdown
  landing(r) {
    r.reset({ x: 0, z: -500, heading: 0, altitude: ELEV + 40, speed: 10 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.command('autopilot');            // engaged at once (the reset samples the sensors: no weight on wheels)
    r.fly(1, inp, (t, f, inp) => { inp.throttle = lever(f, 0); });
    if (!r.f.afcs.ap.on) r.command('autopilot');
    r.fly(15, inp);
    r.fly(40, inp, (t, f, inp) => { if (f.afcs.ap.on && f.afcs.ap.altitude > 0.3) inp.throttle -= 0.004; });
    r.fly(15, inp, (t, f, inp) => { if (!f.afcs.ap.on) inp.throttle = Math.max(0, inp.throttle - 0.01); });
  },
  // 500 m cruise: one engine out, cleared; fire on #2 handled (engine shut down, agent), extra handle press, tail-rotor
  // pitch frozen, everything cleared
  failures(r) {
    r.reset({ x: 2000, z: -3000, heading: 0.5, altitude: 500, speed: 50 });
    const inp = input({ throttle: r.f.pendingThrottle });
    const hold = (t, f, inp) => { inp.throttle = clamp(f.collective + 0.002 * -f.verticalSpeed, 0, 1); inp.pitch = pitchStick(f, -3); inp.roll = rollStick(f, 0); };
    r.fly(3, inp, hold);
    r.inject('engine', { index: 0 });
    r.fly(8, inp, hold);
    r.clear('engine');
    r.fly(5, inp, hold);
    r.inject('fire', { index: 1, delay: 6 });
    r.fly(3, inp, hold);
    r.command('emergency');
    r.fly(6, inp, hold);
    r.command('fireHandle');
    r.inject('tailRotor', { mode: 'fixed' });
    r.fly(8, inp, hold);
    r.inject('fire', { index: 0, delay: 2 });
    r.fly(4, inp, hold);
    r.clear();
    r.fly(5, inp, hold);
  },
  // both engines out at 600 m: lever down (NR from the airflow), glide, flare, cushion with the lever
  autorotation(r) {
    r.reset({ x: -1000, z: 2000, heading: 3.0, altitude: 600, speed: 40 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(2, inp);
    r.inject('engineAll', {});
    r.fly(90, inp, (t, f, inp) => {
      const agl = f.agl;
      if (agl > 35) { inp.throttle = clamp(0.25 + 2 * (f.rotorRPM - 1.02), 0.05, 0.6); inp.pitch = pitchStick(f, 2); }
      else if (agl > 8) { inp.pitch = pitchStick(f, 15); inp.throttle = 0.3; }
      else { inp.pitch = pitchStick(f, 3); inp.throttle = clamp(inp.throttle + 0.02, 0, 0.9); }
      inp.roll = rollStick(f, 0);
      if (f.onGround && f.airspeed < 1) return false;
    });
  },
  // tail-rotor drive failure in cruise (main-rotor torque yaws the nose right), then a run-on attempt
  tailrotor(r) {
    r.reset({ x: 500, z: -6000, heading: 0, altitude: 400, speed: 50 });
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(3, inp);
    r.inject('tailRotor', { mode: 'drive' });
    r.fly(25, inp, (t, f, inp) => { inp.throttle = clamp(f.collective - 0.002, 0.2, 1); inp.yaw = -1; inp.pitch = pitchStick(f, -4); inp.roll = rollStick(f, 0); });
  },
};

const spec = (await import(new URL('src/aircraft/uh60/spec.js', ROOT))).default;
for (const sc of SCS) record(sc, spec, sc in HELI_ROUTE ? HELI_ROUTE[sc] : sc in HELI_ASSIST ? HELI_ASSIST[sc] : S[sc]);

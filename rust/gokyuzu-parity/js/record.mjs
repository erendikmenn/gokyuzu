// Parity recorder: flies the JS fixed-wing model through scripted scenarios and writes everything the Rust replay
// needs (spec, runway data, reset calls, per-frame dt + input, commands, failure injections) together with the JS
// state after every frame and the events it emitted. The Rust side (gokyuzu-parity `parity` bin) replays the same
// inputs and compares field by field.
//
//   node rust/gokyuzu-parity/js/record.mjs <outDir> [aircraft ...] [--scenario name ...]
//   node rust/gokyuzu-parity/js/record.mjs <outDir> --assist [aircraft ...] [--scenario name ...]   (assisted flight:
//     the scenarios of assist-scenarios.mjs, the layer's fields and 'assist' events recorded too)
//   node rust/gokyuzu-parity/js/record.mjs <outDir> --route [aircraft ...] [--scenario name ...]   (route / LNAV:
//     the scenarios of route-scenarios.mjs, route edits as operations, route + guidance fields)
//
// The scripted pilots read the JS model; the replay feeds their recorded inputs to Rust whether or not the two states
// still agree, so a divergence shows as drift instead of a different flight.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createFixedWingModel } from '../../../src/flight/fixedwing.js';
import { FW_ASSIST, fwAssistFields, assistEvent } from './assist-scenarios.mjs';
import { FW_ROUTE, fwRouteFields, routeApi } from './route-scenarios.mjs';
import { stormAhead } from './storms.mjs';
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';

const ROOT = new URL('../../../', import.meta.url);
const KT = 0.514444, FT = 0.3048, DEG = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FW = ['a320neo', 'b737', 'f16', 'f22', 'nf5', 'kaan', 'f4'];
const SCENARIOS = ['takeoff', 'climb', 'turn', 'stall', 'landing', 'failures', 'ceiling', 'wind-takeoff', 'wind-climb', 'wind-landing', 'storm', 'rain-landing'];

const args = process.argv.slice(2);
const outDir = args.shift();
if (!outDir) { console.error('usage: record.mjs <outDir> [aircraft ...] [--scenario name ...]'); process.exit(2); }
const pick = { ac: [], sc: [], assist: false, route: false };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--scenario') pick.sc.push(args[++i]); else if (args[i] === '--assist') pick.assist = true;
  else if (args[i] === '--route') pick.route = true; else pick.ac.push(args[i]);
}
// route scenarios: the aircraft each one flies (all of them when aircraft are named)
const ROUTE_AC = { 'route-enroute': ['a320neo'], 'route-midleg': ['a320neo', 'f16'], 'route-direct': ['b737'], 'route-approach': ['a320neo', 'b737'], 'route-hdg': ['a320neo'], 'route-fighter': ['f16'], 'route-rearm': ['a320neo', 'f16'] };
const IDS = pick.ac.length ? pick.ac : pick.route ? ['a320neo', 'b737', 'f16'] : pick.assist ? ['a320neo', 'b737', 'f16'] : FW;
const SCS = pick.sc.length ? pick.sc : pick.route ? Object.keys(FW_ROUTE) : pick.assist ? Object.keys(FW_ASSIST) : SCENARIOS;
mkdirSync(outDir, { recursive: true });

const SF_RUNWAYS_TEXT = readFileSync(new URL('data/sf/runways.json', ROOT), 'utf8');
const SF_RUNWAYS = JSON.parse(SF_RUNWAYS_TEXT);
const ELEV = 4;
const TEST_RUNWAYS = { airports: [{ icao: 'TEST', elevation: ELEV, runways: [{ id: '18/36', width: 60, elevation: ELEV,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };

// the flat world of tests/fixedwing.test.mjs (ground 4 m, test strip along -Z + the real SF runways for isOnRunway)
const RECTS = [];
for (const apt of SF_RUNWAYS.airports) for (const r of apt.runways) {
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
function flatWorld(runways) {
  return {
    runways,
    getGroundHeight: () => ELEV,
    isWater: () => false,
    isOnRunway: (x, z) => (Math.abs(x) < 30 && z < 50 && z > -4050) || realRunway(x, z),
    getObstacleHeight: () => -Infinity,
    hitTest: () => null,
  };
}

// ------------------------------------------------------------------------------------------------ state snapshot
const WARN = ['stall', 'overspeed', 'gear', 'bank', 'sinkRate', 'pullUp', 'engineFail', 'engineFire', 'hydraulic', 'gearUnsafe',
  'lowEnergy', 'alphaFloor', 'togaLock', 'lowSpeed'];
const b = (x) => (x ? 1 : 0);
/** [name, getter]. The Rust replay implements the same names (gokyuzu-parity/src/snapshot.rs). */
function fields(f) {
  const L = [
    ['pos.x', () => f._pos.x], ['pos.y', () => f._pos.y], ['pos.z', () => f._pos.z],
    ['quat.x', () => f._quat.x], ['quat.y', () => f._quat.y], ['quat.z', () => f._quat.z], ['quat.w', () => f._quat.w],
    ['vel.x', () => f.velocity.x], ['vel.y', () => f.velocity.y], ['vel.z', () => f.velocity.z],
    ['omega.x', () => f._omega.x], ['omega.y', () => f._omega.y], ['omega.z', () => f._omega.z],
    ['acc', () => f._acc], ['time', () => f._time], ['fuel', () => f.fuel], ['mass', () => f.mass],
    ['act.elevator', () => f.act.elevator], ['act.aileron', () => f.act.aileron], ['act.rudder', () => f.act.rudder],
    ['act.trim', () => f.act.trim], ['act.tvc', () => f.act.tvc],
    ['sys.gear', () => f.sys.gear], ['sys.flapPos', () => f.sys.flapPos], ['sys.flapIndex', () => f.sys.flapIndex],
    ['sys.spoilers', () => f.sys.spoilers], ['sys.speedbrake', () => f.sys.speedbrake], ['sys.brake', () => f.sys.brake],
    ['sys.parkingBrake', () => b(f.sys.parkingBrake)], ['sys.groundSpoilers', () => b(f.sys.groundSpoilers)],
    ['sys.reverserCmd', () => b(f.sys.reverserCmd)], ['sys.gearHandleDown', () => b(f.sys.gearHandleDown)],
    ['pp.x', () => f.pp.st.x], ['pp.ab', () => f.pp.st.ab], ['pp.rev', () => f.pp.st.rev], ['pp.thrust', () => f.pp.st.thrust],
    ['pp.fuelFlow', () => f.pp.st.fuelFlow], ['pp.yaw', () => f.pp.st.yaw],
    ['eng0.n1', () => f.pp.engines[0].n1], ['eng0.thrust', () => f.pp.engines[0].thrust],
    ['eng1.n1', () => (f.pp.engines[1] ? f.pp.engines[1].n1 : 0)], ['eng1.thrust', () => (f.pp.engines[1] ? f.pp.engines[1].thrust : 0)],
    ['fcs.blend', () => f.fcs.st.blend], ['fcs.gammaRef', () => f.fcs.st.gammaRef], ['fcs.phiRef', () => f.fcs.st.phiRef],
    ['fcs.uReq', () => f.fcs.st.uReq], ['fcs.nCmd', () => f.fcs.st.nCmd],
    ['ap.on', () => b(f.autopilot.on)], ['ap.altitude', () => f.autopilot.altitude], ['ap.heading', () => f.autopilot.heading],
    ['ap.speed', () => f.autopilot.speed], ['ap.athrI', () => f.ap.st.athrI],
    ['position.x', () => f.position.x], ['position.y', () => f.position.y], ['position.z', () => f.position.z],
    ['quaternion.w', () => f.quaternion.w], ['ias', () => f.ias], ['mach', () => f.mach], ['aoa', () => f.aoa],
    ['sideslip', () => f.sideslip], ['agl', () => f.agl], ['heading', () => f.heading], ['pitch', () => f.pitch],
    ['roll', () => f.roll], ['verticalSpeed', () => f.verticalSpeed], ['gForce', () => f.gForce], ['throttle', () => f.throttle],
    ['groundSpeed', () => f.groundSpeed], ['buffet', () => f.buffet],
    ['crashed', () => b(f.crashed)], ['onGround', () => b(f.onGround)], ['wow', () => b(f.wow)], ['stalled', () => b(f.stalled)],
    ['ditched', () => b(f.ditched)], ['tailStrike', () => b(f.tailStrike)],
    ['warnings', () => WARN.reduce((m, k, i) => m + (f.warnings[k] ? 2 ** i : 0), 0)],
    ['vs.vls', () => f.vSpeeds.vls], ['vs.vr', () => f.vSpeeds.vr],
  ];
  f._wheels.forEach((w, i) => { L.push([`wheel${i}.load`, () => w.load]); L.push([`wheel${i}.comp`, () => w.comp]); });
  return L;
}
// JSON keeps every finite double exactly except the sign of zero; -0 and non-finite values are written as strings
const num = (x) => (Object.is(x, -0) ? '-0' : typeof x === 'number' && Number.isFinite(x) ? x : String(x));

// ------------------------------------------------------------------------------------------------ recording wrapper
function record(id, scenario, runways, script) {
  const spec = (globalThis.__specs ||= {})[id];
  const f = createFixedWingModel(spec);
  const world = flatWorld(runways);
  const route = scenario in FW_ROUTE;
  // (route scenarios: the assist fields too, and the lever follows pendingThrottle like the input module)
  const assist = scenario in FW_ASSIST || route;
  const ops = [];
  let getRoute = () => null;
  const F = assist ? fields(f).concat(fwAssistFields(f, world), route ? fwRouteFields(f, () => getRoute(), world) : []) : fields(f);
  let events = [];
  for (const type of ['warning', 'gear', 'flaps', 'reverser', 'autopilot', 'afterburner', 'stall', 'touchdown', 'takeoff', 'ditch', 'crash', 'failure', 'nav']) {
    f.on(type, (e) => events.push([type, e.type ?? e.kind ?? e.reason ?? null, e.on ?? e.down ?? null]));
  }
  if (assist) f.on('assist', (e) => events.push(assistEvent(e)));
  const snap = () => F.map(([, g]) => num(g()));
  const api = {
    f, world,
    reset(start, opts = {}) { events = []; f.reset(start, world, opts); ops.push({ op: 'reset', start, opts, s: snap(), ev: events }); events = []; },
    /** setWeather: the normalized settings are recorded (null = off). */
    weather(cfg) { const n = f.setWeather(cfg); ops.push({ op: 'weather', cfg: n, s: snap(), ev: events }); events = []; },
    step(dt, inp) {
      const i = { ...inp };
      f.step(dt, i, world);
      ops.push({ op: 'step', dt: num(dt), i: [i.pitch ?? 0, i.roll ?? 0, i.yaw ?? 0, i.throttle ?? 0, i.brake ?? 0].map(num), s: snap(), ev: events });
      events = [];
    },
    command(a) { const r = f.command(a); ops.push({ op: 'cmd', a, r: r === undefined ? null : r, s: snap(), ev: events }); events = []; return r; },
    inject(kind, opts = {}) { const r = f.failures.inject(kind, opts); ops.push({ op: 'inject', kind, opts, r, s: snap(), ev: events }); events = []; return r; },
    // assisted flight
    setAssist(on) { f.setAssist(on); ops.push({ op: 'setAssist', on, s: snap(), ev: events }); events = []; },
    /** want: names of the runway ends asked for; recorded as their ids (the order of runwayEnds). */
    requestApproach(want = null) {
      const ids = want ? { want: want.map((n) => runwayEnds(world.runways).findIndex((e) => e.name === n)) } : {};
      const r = f.assist.requestApproach(world, want); ops.push({ op: 'requestApproach', ...ids, r, s: snap(), ev: events }); events = []; return r;
    },
    cancelApproach() { f.assist.cancelApproach(); ops.push({ op: 'cancelApproach', s: snap(), ev: events }); events = []; },
    /** The input module adopts pendingThrottle (input.js lever sync) and clears it. */
    sync(inp) {
      if (typeof f.pendingThrottle !== 'number' || !Number.isFinite(f.pendingThrottle)) return;
      inp.throttle = f.pendingThrottle; f.pendingThrottle = null;
      ops.push({ op: 'sync', s: snap(), ev: events }); events = [];
    },
    /** fly(secs, inp, pilot) like the tests: step(0) first, then dt = 1/60 frames; pilot may stop the run. */
    fly(secs, inp, pilot = null, dt = 1 / 60) {
      const n = Math.round(secs / dt);
      let t = 0;
      api.step(0, inp);
      for (let k = 0; k < n; k++) {
        if (pilot && pilot(t, f, inp) === false) break;
        api.step(dt, inp);
        if (assist) api.sync(inp);
        t += dt;
        if (f.crashed) break;
      }
      return t;
    },
  };
  if (route) {
    routeApi(api, f, world, runwayEnds(world.runways), (o) => { ops.push({ ...o, s: snap(), ev: events }); events = []; });
    getRoute = api.getRoute;
  }
  script(api, spec);
  const out = { aircraft: id, scenario, runways: runways === TEST_RUNWAYS ? 'test' : 'sf', spec, fields: F.map(([n]) => n), ops, assist, route };
  const file = `${outDir}/${id}-${scenario}.json`;
  writeFileSync(file, JSON.stringify(out));
  const steps = ops.filter((o) => o.op === 'step').length;
  console.log(`${id.padEnd(8)} ${scenario.padEnd(9)} ${String(steps).padStart(6)} frames  crashed=${f.crashed}  ${file}`);
}

// ------------------------------------------------------------------------------------------------ pilots
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });
const pitchStick = (f, target, k = 0.12, kd = 0.12) => clamp(k * (target - f.pitch) - kd * f.ad.q * DEG, -1, 1);
const rollStick = (f, target, k = 0.05) => clamp(k * (target - f.roll) - 0.02 * f.ad.p * DEG, -1, 1);
const isFighter = (spec) => spec.category === 'fighter';
// heading −180…180 (a weathervaning aircraft goes through 360 → 359: f.heading alone would mean full opposite rudder)
const hdg180 = (f) => ((f.heading + 540) % 360) - 180;

const S = {
  // brakes on, run-up, release at full thrust, rotate at VR, climb out (gear and flaps up)
  takeoff(r, spec) {
    const F = isFighter(spec);
    r.reset({ x: 0, z: 0, heading: 0 });
    const inp = input({ throttle: F ? spec.abDetent : 0.5, brake: 1 });
    r.fly(12, inp, (t, f) => { if (f.engines[0].n1 > (F ? 0.97 : 0.5)) return false; });
    inp.brake = 0; inp.throttle = 1;
    let rot = false, gearUp = false, flapsUp = 0;
    const pt = F ? 12 : 15;
    r.fly(70, inp, (t, f, inp) => {
      if (!rot && f.ias >= f.vSpeeds.vr) rot = true;
      if (rot) {
        if (f.onGround) { const lim = F ? pt : Math.min(pt, f.tailStrikeDeg - 2.5); inp.pitch = f.pitch < lim - 1 ? Math.min(1, inp.pitch + 1.8 / 60) : pitchStick(f, lim, 0.2, 0.1); }
        else inp.pitch = pitchStick(f, pt);
      }
      inp.yaw = f.onGround ? clamp(-f.position.x * 0.05 - hdg180(f) * 0.02, -1, 1) : 0;
      if (!gearUp && f.agl > 15) { r.command('gear'); gearUp = true; }
      if (gearUp && flapsUp < 3 && f.agl > 150 + flapsUp * 100 && !F) { r.command('flapsUp'); flapsUp++; }
    });
  },
  // airborne at 1000 m: climb at 10°, level off, then the autopilot holds (engage, target change via stick)
  climb(r, spec) {
    r.reset({ x: 0, z: -20000, heading: 0.3, altitude: 1000 }, {});
    const inp = input({ throttle: 0.95 });
    r.fly(40, inp, (t, f, inp) => { inp.pitch = pitchStick(f, 10); inp.roll = rollStick(f, 0); });
    inp.pitch = 0; inp.roll = 0; inp.throttle = 0.7;
    r.fly(5, inp, (t, f, inp) => { inp.pitch = pitchStick(f, 2); });
    inp.pitch = 0;
    r.command('autopilot');
    r.fly(30, inp, (t, f, inp) => { inp.pitch = t > 5 && t < 7 ? 0.5 : 0; inp.roll = t > 10 && t < 12 ? 0.6 : 0; inp.throttle = t > 15 && t < 16 ? 0.8 : 0.7; });
  },
  // airborne at 3000 m: 45° (fighters 70°) bank turn holding altitude, roll out, hands-off
  turn(r, spec) {
    const F = isFighter(spec);
    r.reset({ x: 5000, z: -10000, heading: 1.0, altitude: 3000 }, {});
    const inp = input({ throttle: F ? 0.8 : 0.75 });
    const bank = F ? 70 : 45;
    r.fly(40, inp, (t, f, inp) => {
      inp.roll = rollStick(f, t < 30 ? bank : 0);
      inp.pitch = clamp(-f.verticalSpeed * 0.05 + (t < 30 ? 0.15 : 0), -1, 1);
      inp.yaw = t > 5 && t < 6 ? 0.4 : 0;
    });
    inp.roll = 0; inp.pitch = 0; inp.yaw = 0;
    r.fly(15, inp);
  },
  // airborne at 3000 m at idle: hold altitude with the stick until the stall / protections, then full aft, recover
  stall(r, spec) {
    r.reset({ x: -3000, z: -8000, heading: 2.0, altitude: 3000 }, {});
    const inp = input({ throttle: 0 });
    r.fly(60, inp, (t, f, inp) => { inp.pitch = clamp(-f.verticalSpeed * 0.15 + 0.1, -1, 1); inp.roll = rollStick(f, 0); });
    r.fly(8, inp, (t, f, inp) => { inp.pitch = 1; inp.roll = 0; });
    inp.throttle = 1;
    r.fly(20, inp, (t, f, inp) => { inp.pitch = t < 3 ? -0.5 : pitchStick(f, 5); inp.roll = rollStick(f, 0); });
  },
  // above the thrust lapse table (fighters 18 km, airliners 12.5 km): max thrust, hold altitude, then zoom; thrust ∝ σ
  // up there (docs/flight/fizik-denetimi.md, fix 2)
  ceiling(r, spec) {
    const F = isFighter(spec);
    const top = spec.engine.dry.alt[spec.engine.dry.alt.length - 1];
    r.reset({ x: 2000, z: -5000, heading: 0.5, altitude: top + (F ? 1500 : 300), speed: F ? 1.6 * 295 : 0.78 * 295 }, {});
    const inp = input({ throttle: 1 });
    r.fly(30, inp, (t, f, inp) => { inp.pitch = clamp(-f.verticalSpeed * 0.05, -0.5, 0.5); inp.roll = rollStick(f, 0); });
    r.fly(25, inp, (t, f, inp) => { inp.pitch = pitchStick(f, F ? 25 : 8); inp.roll = rollStick(f, 0); });
  },
  // on final for the test runway (8 km, 3° path): autopilot approach + autoland (airliners) / manual flare (fighters),
  // reverser and brakes on the rollout
  landing(r, spec) {
    const F = isFighter(spec);
    const d = 8000;
    r.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + (d) * Math.tan(3 / DEG) }, {});
    const inp = input({ throttle: r.f.throttle });
    r.step(0, inp);
    r.command('autopilot');
    let rev = false;
    r.fly(160, inp, (t, f, inp) => {
      if (F && f.autopilot.on && f.agl < 25) { r.command('autopilot'); }
      if (F && !f.autopilot.on && !f.onGround) { inp.pitch = clamp((-f.verticalSpeed - 1.2) * -0.15, -1, 1) * -1; inp.throttle = 0.4; }
      if (f.onGround) {
        inp.throttle = 0; inp.pitch = 0;
        if (!rev && f.pp.hasRev && f.groundSpeed > 30) { r.command('reverser'); rev = true; inp.throttle = 0.9; }
        if (rev && f.groundSpeed < 30) { inp.throttle = 0; }
        if (!f.pp.hasRev || f.groundSpeed < 40) inp.brake = 0.8;
        inp.yaw = clamp(-f.position.x * 0.05 - hdg180(f) * 0.02, -1, 1);
        if (f.groundSpeed < 1) return false;
      }
    });
  },
  // weather (src/flight/weather.js): gusty crosswind + light turbulence on a hot day, the takeoff above
  'wind-takeoff'(r, spec) {
    r.weather({ windFromDeg: 300, windKt: 18, gustKt: 28, turbulence: 'light', oatDevC: 20, seed: 42 });
    S.takeoff(r, spec);
  },
  // severe turbulence switched on in the climb, cold day, then switched off mid-flight (the 'climb' pilot)
  'wind-climb'(r, spec) {
    r.reset({ x: 0, z: -20000, heading: 0.3, altitude: 1000 }, {});
    r.weather({ windFromDeg: 200, windKt: 25, turbulence: 'severe', oatDevC: -15, seed: 9 });
    const inp = input({ throttle: 0.95 });
    r.fly(30, inp, (t, f, inp) => { inp.pitch = pitchStick(f, 8); inp.roll = rollStick(f, 0); });
    r.weather(null);
    r.fly(10, inp, (t, f, inp) => { inp.pitch = pitchStick(f, 8); inp.roll = rollStick(f, 0); });
  },
  // crosswind approach + autoland / manual flare in light turbulence (the 'landing' pilot)
  'wind-landing'(r, spec) {
    r.weather({ windFromDeg: 60, windKt: 15, turbulence: 'light', oatDevC: -10, seed: 7 });
    S.landing(r, spec);
  },
  // the air of the clouds (weather.js `clouds`): through a thunderstorm at 21,000 ft on the autopilot while the air goes and
  // comes back, again low through its rain and its microburst by hand, the clouds off in the air
  storm(r, spec) {
    const s = stormAhead(1);
    r.weather({ clouds: s.clouds });
    r.reset({ ...s.start(9000), altitude: 6400 }, {});
    const inp = input({ throttle: isFighter(spec) ? 0.6 : 0.85 });
    r.command('autopilot');
    r.fly(40, inp);
    for (const share of [0.2, 0, 1]) { r.weather({ clouds: { ...s.clouds, share } }); r.fly(5, inp); }
    r.fly(10, inp);
    r.reset({ ...s.start(6000, true), altitude: 700 }, {});
    r.fly(35, inp, (t, f, inp) => { inp.pitch = pitchStick(f, 4); inp.roll = rollStick(f, 0); });
    r.weather(null);
    r.fly(5, inp, (t, f, inp) => { inp.pitch = pitchStick(f, 4); inp.roll = rollStick(f, 0); });
  },
  // a day of rain with the airport under it: the 'landing' pilot, a wet runway
  'rain-landing'(r, spec) {
    r.weather({ clouds: { kind: 'yagmur', seed: 2, keepClear: [{ x: 0, z: -2000, r: 14000, y: ELEV }] } });
    S.landing(r, spec);
  },
  // airborne at 2000 m: engine failure, fire + emergency handle, hydraulic loss, gear failure + alternate extension,
  // relight attempt; a pilot holding wings level / altitude throughout
  failures(r, spec) {
    r.reset({ x: 2000, z: -30000, heading: 0.5, altitude: 3000 }, {});
    const inp = input({ throttle: 0.85 });
    const ias0 = r.f.ias;
    // speed by pitch (descend when thrust is short), wings level
    const hold = (t, f, inp) => {
      inp.pitch = pitchStick(f, clamp(((f.ias - ias0) / KT) * 0.3, -8, 8));
      inp.roll = rollStick(f, 0);
    };
    r.fly(5, inp, hold);
    r.inject('engine', { index: 0, restartable: true });
    inp.throttle = 1;
    r.fly(15, inp, hold);
    r.command('emergency');
    r.fly(10, inp, hold);
    r.inject('fire', { index: 0, delay: 8 });
    r.fly(3, inp, hold);
    r.command('emergency');
    r.fly(12, inp, hold);
    r.inject('hydraulic', {});
    r.fly(10, inp, hold);
    r.command('gear');
    r.inject('gear', { which: 'left', alternate: true });
    r.fly(5, inp, hold);
    r.command('emergency');
    r.fly(30, inp, hold);
    r.command('emergency');
    r.fly(10, inp, hold);
  },
};

for (const id of IDS) {
  (globalThis.__specs ||= {})[id] = (await import(new URL(`src/aircraft/${id}/spec.js`, ROOT))).default;
  for (const sc of SCS) {
    if (sc in FW_ROUTE) { if (pick.ac.length || ROUTE_AC[sc].includes(id)) record(id, sc, SF_RUNWAYS, FW_ROUTE[sc]); }
    else if (sc in FW_ASSIST) record(id, sc, sc === 'assist-sf' || sc === 'assist-want' ? SF_RUNWAYS : TEST_RUNWAYS, FW_ASSIST[sc]);
    else record(id, sc, sc === 'landing' || sc === 'wind-landing' || sc === 'rain-landing' ? TEST_RUNWAYS : SF_RUNWAYS, S[sc]);
  }
}

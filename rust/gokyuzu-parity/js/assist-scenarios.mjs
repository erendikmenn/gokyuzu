// Assisted-flight parity scenarios (src/flight/assist.js) for record.mjs (fixed wing) and record-heli.mjs (UH-60):
// the layer's readouts as extra recorded fields, its 'assist' events with their payload, and scripted pilots that use
// the layer the way a player does (setAssist, stick released, "İnişe geç", the lever following pendingThrottle).
//
//   node rust/gokyuzu-parity/js/record.mjs <outDir> --assist [aircraft ...] [--scenario name ...]
//   node rust/gokyuzu-parity/js/record-heli.mjs <outDir> --assist [--scenario name ...]
//
// The Rust replay (gokyuzu-parity src/assist_snap.rs) reads the same field names and builds the same event keys.
import { runwayEnds } from '../../../src/flight/fixedwing-autopilot.js';

const KT = 0.514444, DEG = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const b = (x) => (x ? 1 : 0);
const nan = (x) => (x == null ? NaN : x);

const PHASE = { ground: 0, takeoff: 1, initial: 2, flight: 3, rollout: 4, lift: 5, hover: 6 };
const CUE = { '': 0, thr: 1, rotate: 2, gearUp: 3, approach: 4, lift: 5 };
const PROT = { '': 0, stall: 1, overspeed: 2, pullUp: 3, terrain: 4, sink: 5, bank: 6, pitch: 7 };
const STAGE = { gate: 0, in: 1, out: 2, final: 3, rollout: 4, slow: 5, descend: 6, water: 7, blocked: 8 };
const VIA = { button: 0, gear: 1, lever: 2 };

// ------------------------------------------------------------------------------------------------ recorded fields
/** Fixed-wing layer fields (NaN while the layer does not exist / no approach). Runway ends: index in runwayEnds(). */
export function fwAssistFields(f, world) {
  const ends = runwayEnds(world.runways);
  const rwId = (r) => (r ? ends.indexOf(r) : -1);
  const A = (g) => () => (f.assist ? g(f.assist) : NaN);
  const P = (g) => () => (f.assist && f.assist.app ? g(f.assist.app) : NaN);
  return [
    ['as.on', A((a) => b(a.on))], ['as.phase', A((a) => PHASE[a.phase])], ['as.cue', A((a) => CUE[a.cue])], ['as.prot', A((a) => PROT[a.prot])],
    ['as.protT', A((a) => a.protT)], ['as.gRef', A((a) => a.gRef)], ['as.gT', A((a) => a.gT)], ['as.gFloor', A((a) => a.gFloor)],
    ['as.gCeil', A((a) => a.gCeil)], ['as.relP', A((a) => a.relP)], ['as.gSlew', A((a) => a.gSlew)], ['as.phiRef', A((a) => nan(a.phiRef))],
    ['as.phiT', A((a) => a.phiT)], ['as.relR', A((a) => a.relR)], ['as.bankMax', A((a) => a.bankMax)], ['as.thMax', A((a) => a.thMax)],
    ['as.nAlpha', A((a) => a.nAlpha)], ['as.retard', A((a) => b(a.retard))], ['as.power', A((a) => nan(a.power))], ['as.airT', A((a) => a.airT)],
    ['as.gndT', A((a) => a.gndT)], ['as.climbout', A((a) => b(a.climbout))], ['as.theta0', A((a) => a.theta0)],
    ['as.flags', A((a) => b(a.toSet) + 2 * b(a.powerSet) + 4 * b(a.overSet) + 8 * b(a.pullSet) + 16 * b(a.rotAuto) + 32 * b(a.idleSet) + 64 * b(a.landedApp) + 128 * b(a.manualApp))],
    ['as.rw', A((a) => rwId(a.rw))], ['as.rwT', A((a) => a.rwT)], ['as.lastLever', A((a) => a.lastLever)], ['as.lawT', A((a) => a.lawT)],
    ['as.touchT', A((a) => a.touchT)], ['as.relDelayP', A((a) => nan(a.relDelayP))], ['as.relDelayR', A((a) => nan(a.relDelayR))],
    ['as.levelRate', A((a) => nan(a.levelRate))], ['as.lastRoll', A((a) => a.lastRoll || 0)],
    ['as.dead', A((a) => b(a.dead))], ['as.vGlide', A((a) => a.vGlide)], ['as.gSlow', A((a) => a.gSlow)], ['as.gFast', A((a) => a.gFast)],
    ['as.hSpeed', A((a) => a.hSpeed)], ['as.gClean', A((a) => a.gClean)], ['as.gGear', A((a) => a.gGear)], ['as.gWay', A((a) => a.gWay)], ['as.turn1', A((a) => a.turn1)],
    ['at.on', A((a) => b(a.at.on))], ['at.tgt', A((a) => a.at.tgt)], ['at.I', A((a) => a.at.I)], ['at.rate', A((a) => a.at.rate)],
    ['at.prev', A((a) => a.at.prev)], ['at.lever0', A((a) => a.at.lever0)], ['at.bias', A((a) => a.at.bias ?? 0)],
    ['out.pitch', A((a) => a.out.pitch)], ['out.roll', A((a) => a.out.roll)], ['out.yaw', A((a) => a.out.yaw)],
    ['out.throttle', A((a) => a.out.throttle)], ['out.brake', A((a) => a.out.brake)],
    ['app', A((a) => b(a.app))], ['app.stage', P((p) => STAGE[p.stage])], ['app.rw', P((p) => rwId(p.rw))], ['app.via', P((p) => VIA[p.via])],
    ['app.gT', P((p) => p.gT)], ['app.phiT', P((p) => p.phiT)], ['app.trackCmd', P((p) => p.trackCmd)], ['app.along', P((p) => p.along)],
    ['app.lateral', P((p) => p.lateral)], ['app.dist', P((p) => p.dist)], ['app.vert', P((p) => p.vert)], ['app.dir', P((p) => p.dir)],
    ['app.glide', P((p) => p.glide)], ['app.cfgT', P((p) => p.cfgT)], ['app.sb', P((p) => b(p.sb))], ['app.gearSet', P((p) => b(p.gearSet))],
    ['app.t', P((p) => p.t)], ['app.goAround', P((p) => b(p.goAround))], ['app.side', P((p) => p.side ?? 0)], ['app.cueRoll', P((p) => nan(p.cueRoll))],
    ['app.cuePitch', P((p) => nan(p.cuePitch))], ['app.gsAlt', P((p) => nan(p.gsAlt))], ['app.top', P((p) => p.top)], ['app.round', P((p) => p.round)],
    ['app.l', P((p) => p.l)], ['app.finalD', P((p) => p.finalD)], ['app.ahead', P((p) => b(p.ahead))], ['app.need', P((p) => p.need)],
    ['app.spare', P((p) => p.spare)], ['app.turn', P((p) => p.turn)], ['app.weave', P((p) => p.weave)], ['app.swing', P((p) => p.swing)], ['app.gearAlt', P((p) => b(p.gearAlt))], ['app.trk0', P((p) => p.trk0)], ['app.bankT', P((p) => p.bankT)],
    ['pendingThrottle', () => nan(f.pendingThrottle)], ['apOut.active', () => b(f.apOut.active)], ['apOut.nCmd', () => nan(f.apOut.nCmd)],
    ['apOut.pCmd', () => nan(f.apOut.pCmd)], ['apOut.power', () => nan(f.apOut.power)],
  ];
}

export function heliAssistFields(f) {
  const A = (g) => () => (f.assist ? g(f.assist) : NaN);
  const P = (g) => () => (f.assist && f.assist.app ? g(f.assist.app) : NaN);
  return [
    ['as.on', A((a) => b(a.on))], ['as.phase', A((a) => PHASE[a.phase])], ['as.cue', A((a) => CUE[a.cue])], ['as.prot', A((a) => PROT[a.prot])],
    ['as.protT', A((a) => a.protT)], ['as.liftT', A((a) => a.liftT)], ['as.fwdT', A((a) => a.fwdT)], ['as.lastLever', A((a) => a.lastLever)],
    ['as.airT', A((a) => a.airT)], ['as.relR', A((a) => a.relR || 0)], ['as.colRaised', A((a) => b(a.colRaised))],
    ['out.pitch', A((a) => a.out.pitch)], ['out.roll', A((a) => a.out.roll)], ['out.yaw', A((a) => a.out.yaw)],
    ['out.throttle', A((a) => a.out.throttle)], ['out.brake', A((a) => a.out.brake)],
    ['app', A((a) => b(a.app))], ['app.stage', P((p) => STAGE[p.stage])], ['app.t', P((p) => p.t)], ['app.vert', P((p) => p.vert)],
    ['app.water', P((p) => b(p.water))], ['app.clearT', P((p) => p.clearT || 0)], ['app.blocked', P((p) => b(p.blocked))],
  ];
}

/** Recorded 'assist' event: [type, e.type, JSON of the rest] (src/assist_snap.rs builds the same string). */
export function assistEvent(e) {
  const { type, ...rest } = e;
  return ['assist', type, JSON.stringify(rest)];
}

// ------------------------------------------------------------------------------------------------ worlds
const ELEV = 4;
/** City block / water variants of the flat helicopter world (gokyuzu-parity src/assist_snap.rs AssistWorld). */
export function heliWorld(base, kind) {
  if (kind === 'city') return { ...base, getObstacleHeight: (x, z) => (Math.abs(x - 20) < 15 && Math.abs(z) < 15 ? 60 : -Infinity) };
  if (kind === 'water') return { ...base, isWater: (x, z) => x > 2000 };
  return base;
}

// ------------------------------------------------------------------------------------------------ pilots
const input = (o = {}) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, ...o });

/** Fixed-wing scenarios: (r, spec) like record.mjs; r has setAssist / requestApproach / cancelApproach / sync. */
export const FW_ASSIST = {
  // on the runway, assist on: a short throttle push (→ take-off power), stick sideways on the roll, a pull at the
  // "rotate" cue, released after lift-off; gear up at the cue; hands-off climb-out; a roll held, released
  'assist-takeoff'(r) {
    r.reset({ x: 0, z: -60, heading: 0 });
    r.setAssist(true);
    const inp = input();
    r.fly(1, inp);
    r.fly(80, inp, (t, f, inp) => {
      const a = f.assist;
      if (t < 0.4 && inp.throttle < 0.3) inp.throttle += 0.02;
      inp.roll = t > 5 && t < 6 ? 0.6 : t > 9 && t < 9.5 ? -0.8 : 0;
      inp.pitch = a.cue === 'rotate' || (t > 10 && f.onGround && f.ias > f.vSpeeds.vr) ? 0.6 : (!f.onGround && f.agl < 30 ? 0.2 : 0);
      if (a.cue === 'gearUp' && f.gearHandleDown) r.command('gear');
      if (t > 45 && t < 49) inp.roll = 1;
      if (t > 55 && t < 57) inp.pitch = -0.5;
    });
  },
  // one engine fails on the take-off roll: at 80 kt with full power held (a key on the way), at 30 kt (too slow for the rudder: the
  // power comes off), at 120 kt and the player closes the throttle; none, in a cross wind of 25 kt; dead before the take-off, twice
  'assist-oneout'(r) {
    for (const [kt, index, close] of [[80, 0, false], [30, 1, false], [120, 1, true], [999, 0, false]]) {
      if (kt === 999) r.weather({ windFromDeg: 90, windKt: 25, turbulence: 'light', seed: 7 });
      r.reset({ x: 0, z: -60, heading: 0 });
      r.setAssist(true);
      const inp = input();
      let at = -1;
      r.fly(45, inp, (t, f, inp) => {
        if (at < 0 && inp.throttle < 1) inp.throttle = Math.min(1, inp.throttle + 0.02);
        if (at < 0 && f.groundSpeed >= kt * KT) { at = t; r.inject('engine', { index }); }
        if (f.pendingThrottle != null && at >= 0) inp.throttle = f.pendingThrottle;
        if (close && at >= 0 && t > at + 1.5) { inp.throttle = 0; inp.brake = 0.6; }
        inp.yaw = at >= 0 && t > at + 3 && t < at + 4 ? (index ? 1 : -1) : 0;
      });
    }
    // the engine dead before the take-off, full power twice from standstill: the rudder from the first metre, the power taken off each time
    r.weather({ windFromDeg: 0, windKt: 0 });
    r.reset({ x: 0, z: -60, heading: 0 });
    r.setAssist(true);
    r.inject('engine', { index: 0 });
    const inp = input();
    let cut = false, from = 1;
    r.fly(80, inp, (t, f, inp) => {
      if (t > 1 && f.pendingThrottle === 0) cut = true;
      if (cut && f.groundSpeed < 0.5) { cut = false; from = t + 2; }
      inp.throttle = t < from || cut ? 0 : Math.min(1, inp.throttle + 0.02);
      inp.brake = cut ? 0.6 : 0;
    });
    // … and with the throttle key held down, then let go: the lever climbs from wherever it was put
    r.reset({ x: 0, z: -60, heading: 0.05 });
    r.setAssist(true);
    r.inject('engine', { index: 0 });
    const key = input();
    r.fly(30, key, (t, f, inp) => {
      if (f.pendingThrottle != null) inp.throttle = f.pendingThrottle;
      if (t > 1 && t < 20) inp.throttle = Math.min(1, inp.throttle + 0.0075);
    });
  },
  // the landing on one engine: too high for the first final (go-around on the live engine alone), the second one in a cross wind;
  // and one engine failing on the way round
  'assist-one-land'(r) {
    for (const [index, x, z, alt, kt, hdg, at] of [[1, -1201, 10164, 1137, 206, 13, 0], [0, 3000, 9000, 700, 220, -30, 40]]) {
      r.reset({ x, z, heading: hdg / DEG, altitude: alt, speed: kt * KT });
      r.setAssist(true);
      const inp = input({ throttle: r.f.pendingThrottle ?? 0.6 });
      r.sync(inp);
      if (!at) r.inject('engine', { index });
      r.fly(2, inp);
      r.requestApproach();
      const lever = (t, f) => !(f.wow && f.groundSpeed < 60);
      if (at) { r.fly(at, inp, lever); r.inject('engine', { index }); }
      r.fly(150, inp, lever);
      r.weather({ windFromDeg: 90, windKt: 15, turbulence: 'light', seed: 7 });
      r.fly(250, inp, lever);
      r.weather({ windFromDeg: 0, windKt: 0 });
    }
  },
  // down on a runway in the rain, 25 kt across, the nose well into the wind: nobody on the pedals, a key that steers back to the centreline, one that steers away
  // from it for two seconds. The more the nose stands off the runway the more pedal the layer gives, and the right key does not make it give less
  'assist-wet-side'(r) {
    for (const key of [0, 1, -1]) for (const side of [1, -1]) {
      r.weather({ windFromDeg: side > 0 ? 90 : 270, windKt: 25, gustKt: 25, turbulence: 'none', seed: 1, clouds: { kind: 'yagmur', seed: 2, keepClear: [{ x: 0, z: -2000, r: 14000, y: ELEV }] } });
      r.reset({ x: -8 * side, z: -500, heading: (11 / DEG) * side, altitude: ELEV + 5, speed: 150 * KT }, { approach: true, gearDown: true, verticalSpeed: -1.5 });
      r.setAssist(true);
      let down = -1;
      r.fly(20, input(), (t, f, inp) => {
        if (down < 0 && f.onGround) down = t;
        const nose = ((f.heading + 540) % 360) - 180, off = 0.15 * f.position.x + nose;
        inp.yaw = down < 0 ? 0 : key > 0 ? (Math.abs(off) < 1 ? 0 : -Math.sign(off)) : key < 0 && t > down + 1 && t < down + 3 ? side : 0;
        inp.brake = down >= 0 && t > down + 1 ? 0.6 : 0;
      });
    }
    r.weather(null);
  },
  // airborne at 2500 m: assist switched on in the air, hold; bank held into the limit; long pull at idle (low speed:
  // nose down, take-off power); off / on in flight; push at full power (overspeed); a dive at the ground (sink floor,
  // PULL UP); gear down low (sink limit) and up
  'assist-prot'(r, spec) {
    const F = spec.category === 'fighter';
    r.reset({ x: 3000, z: -9000, heading: 1.2, altitude: 2500 }, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.6 });
    r.sync(inp);
    r.setAssist(true);
    r.fly(8, inp);
    r.fly(10, inp, (t, f, inp) => { inp.roll = t < 7 ? 1 : 0; });
    r.fly(12, inp);
    inp.throttle = 0;
    r.fly(35, inp, (t, f, inp) => { inp.pitch = t < 30 ? 1 : 0; });
    r.setAssist(false);
    r.fly(3, inp, (t, f, inp) => { inp.pitch = 0.1; });
    r.setAssist(true);
    r.fly(5, inp);
    inp.throttle = 1;
    r.fly(F ? 30 : 45, inp, (t, f, inp) => { inp.pitch = -1; });
    inp.throttle = F ? 0.7 : 0.6;
    r.fly(40, inp, (t, f, inp) => { inp.pitch = f.agl > 400 ? -1 : -0.3; inp.roll = t > 20 && t < 22 ? -0.7 : 0; });
    r.command('gear');
    r.fly(15, inp, (t, f, inp) => { inp.pitch = -0.6; });
    inp.pitch = 0;
    r.fly(10, inp, (t, f, inp) => { inp.pitch = 0.5; });
    r.command('gear');
    r.fly(20, inp, (t, f, inp) => { inp.pitch = 0; });
    // the gear let down by hand after a failure, then too fast for it: it cannot come up, the nose is held up
    r.reset({ x: 0, z: -9000, heading: 0.4, altitude: 3000 }, { approach: false, gearDown: false, flapIndex: 0 });
    r.sync(inp);
    r.setAssist(true);
    r.inject('gear', {});
    r.command('gearAlternate');
    inp.throttle = 1;
    r.fly(90, inp, (t, f, inp) => { inp.pitch = t > 40 ? -0.25 : 0; });
  },
  // "İnişe geç" 12 km out, offset and angled, gear / flaps up, hands-off to a stop on the test runway; a request on the
  // ground; then throttle up from the stop (take-off again)
  'assist-approach'(r, spec) {
    const F = spec.category === 'fighter';
    const d = 12000, lat = 1500;
    r.reset({ x: lat, z: d - 300, heading: -25 / DEG, altitude: ELEV + d * Math.tan(3 / DEG) + 150, speed: (F ? 250 : 200) * KT },
      { approach: false, gearDown: false, flapIndex: 0 });
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
    r.sync(inp);
    r.setAssist(true);
    r.fly(0.5, inp);
    r.requestApproach();
    let stopT = null;
    r.fly(420, inp, (t, f, inp) => {
      if (f.onGround && f.groundSpeed < 0.5) { if (stopT == null) stopT = t; if (t > stopT + 3) return false; }
    });
    r.requestApproach();
    inp.throttle = 0.4;
    r.fly(40, inp, (t, f, inp) => { inp.pitch = f.assist.cue === 'rotate' ? 0.5 : 0; });
  },
  // "İnişe geç" with the runway ends a mission asks for (San Francisco's runways): far ones before the near one, the end without the wind from
  // behind, one already on its final, none that fits (as without), without engines the nearest one; then one of them down to the ground;
  // one 45 km away beside its final, high and low (down only when 3° lead to it, the gear and the flaps not before), over a hill's look ahead
  'assist-want'(r) {
    const go = (x, z, hdg, want, { wind = null, dead = false, secs = 4, altitude = 600 } = {}) => {
      r.weather(wind ? { windFromDeg: wind[0], windKt: wind[1] } : null);
      r.reset({ x, z, heading: hdg / DEG, altitude, speed: 220 * KT }, { approach: false, gearDown: false, flapIndex: 0 });
      r.setAssist(true);
      const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
      r.sync(inp);
      if (dead) r.inject('engineAll', { restartable: false });
      r.fly(0.5, inp);
      r.requestApproach(want);
      r.fly(secs, inp, (t, f) => !(f.onGround && f.groundSpeed < 0.5));
    };
    const oak = ['KOAK 30', 'KOAK 12'], sfo = ['KSFO 28R', 'KSFO 28L', 'KSFO 10L', 'KSFO 10R', 'KSFO 19L', 'KSFO 19R', 'KSFO 01L', 'KSFO 01R'];
    for (const [x, z, hdg] of [[0, 0, 40], [9000, -6000, 290], [-4000, -9000, 200], [16000, 4000, 300]]) for (const want of [null, oak, sfo, ['KSFO 19L'], ['KSFO 28L', 'KOAK 30']]) go(x, z, hdg, want);
    for (const from of [120, 300, 30, 210]) { go(2000, 3000, 90, oak, { wind: [from, 14] }); go(2000, 3000, 90, ['KSFO 28L'], { wind: [from, 25] }); }
    go(2000, 3000, 90, oak, { dead: true });
    go(2000, 3000, 90, ['KSFO 99'], {});
    go(12000, -3000, 120, oak, { wind: [310, 12], secs: 420 });
    go(33000, 30000, 20, oak, { secs: 420, altitude: 1800 });
    go(33000, 30000, 200, ['KOAK 30'], { secs: 60, altitude: 400 });
    // on its final already, far out: along it over the hills, the glide path only on the last 10 km
    go(37200, 9900, 310, ['KOAK 30'], { secs: 330, altitude: 1300 });
    // low and beside the final, 5.6 and 8 km out
    go(18544, -5853, 310, ['KOAK 30'], { secs: 170, altitude: 90 }); go(8543, 4528, 297, ['KSFO 28R'], { secs: 170, altitude: 60 });
    // far beside the final and behind it: straight to a point before the gate
    go(-60000, 70000, 60, ['KOAK 30'], { secs: 150, altitude: 4500 }); go(-20000, -60000, 160, ['KSFO 28R'], { secs: 90, altitude: 4500 }); go(-60000, 5000, 90, null, { secs: 40, altitude: 4500 });
  },
  // the autopilot flies at the ground with the assist on (a selected height under it, and a turn on the way): after a second of the warning the
  // assist takes over and climbs; switched on again it is not taken off above the ground
  'assist-ap-ground'(r) {
    for (const [altitude, set, turn] of [[500, 0, 0], [900, 60, 8]]) {
      r.reset({ x: 2500, z: -1500, heading: Math.PI, altitude }, {});
      const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
      r.sync(inp);
      r.setAssist(true);
      r.fly(2, inp);
      r.command('autopilot');
      r.fly(1, inp);
      r.fly(130, inp, (t, f, inp) => { inp.pitch = f.autopilot.altitude > set ? -1 : 0; inp.roll = t < turn ? 0.5 : 0; return f.autopilot.on; });
      inp.pitch = inp.roll = 0;
      r.fly(12, inp);
      if (r.f.crashed) continue;
      r.command('autopilot');
      r.fly(10, inp);
    }
  },
  // behind the runway heading away from it at 700 m (outbound U-turn onto the final), autopilot engaged then
  // "İnişe geç" (disengages it), ✕ (cancel) on the final with the gear down, a gear-down rule that stays off, a new
  // request, a stick input on the final, the lever moved (speed bias, then full power: thrust back = go-around)
  'assist-awkward'(r, spec) {
    r.reset({ x: 2500, z: -1500, heading: Math.PI, altitude: 700 }, {});
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
    r.sync(inp);
    r.setAssist(true);
    r.fly(2, inp);
    r.command('autopilot');
    r.fly(5, inp);
    r.requestApproach();
    let cancelled = 0, requested = false, gone = false;
    r.fly(600, inp, (t, f, inp) => {
      const a = f.assist, app = a.app;
      if (app && app.stage === 'final' && f.gearHandleDown && !cancelled && app.along < 9000) { r.cancelApproach(); cancelled = t; }
      if (cancelled && !requested && t > cancelled + 8) { r.requestApproach(); requested = true; }
      inp.roll = app && app.stage === 'final' && app.along < 6000 && app.along > 5500 ? 0.5 : 0;
      if (app && app.stage === 'final' && app.along < 5000 && app.along > 4800) inp.throttle = Math.min(1, inp.throttle + 0.004);
      if (requested && !gone && app && app.stage === 'final' && app.along < 2500) { inp.throttle = 1; gone = true; }
      if (gone && !a.at.on && f.agl > 300) return false;
    });
    r.requestApproach();
    r.fly(400, inp, (t, f, inp) => { if (f.onGround && f.groundSpeed < 0.5) return false; });
  },
  // landings by "İnişe geç" with the lever left where it was: down, up (autobrake and ground spoilers back on), a short press of the brakes just after
  // the touchdown (the autobrake off), brakes held from before it until after the stop, and without the hydraulic system the autobrake needs; 8 s standing
  'assist-stop'(r, spec) {
    const d = 4300, sys = { a320neo: 'G', b737: 'B' }[spec.id];
    for (const [lever, press, dry] of [[0.1, null, false], [0.9, null, false], [0.4, [0.2, 0.6], false], [0.7, [-3, 400], false], [0.6, null, true]]) {
      if (dry && !sys) continue;
      r.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 / DEG) }, { approach: true });
      const inp = input({ throttle: lever + 0.02 });
      r.setAssist(true);
      r.fly(0.1, inp);
      inp.throttle = lever;
      if (dry) r.inject('hydraulic', { systems: sys });
      r.requestApproach();
      let down = 0, stop = 0;
      r.fly(180, inp, (t, f, inp) => {
        if (f.pendingThrottle != null) inp.throttle = f.pendingThrottle;
        if (f.onGround) down ||= t;
        if (down && f.groundSpeed < 0.5) stop ||= t;
        inp.brake = press && (down ? t > down + press[0] : press[0] < 0 && f.agl < 12) && t < down + press[1] + (down ? 0 : 1000) && !(stop && t > stop + 2) ? 1 : 0;
        if (stop && t > stop + 8) return false;   // (it stays there: the brakes let go too)
      });
    }
  },
  // take-off roll started far down the runway, the stick never pulled: the runway running out rotates by itself
  'assist-rotate'(r) {
    r.reset({ x: 0, z: -1500, heading: 0 });
    r.setAssist(true);
    const inp = input();
    r.sync(inp);
    inp.throttle = 0.95;
    r.fly(50, inp);
  },
  // short final (gear down, landing flaps), "İnişe geç", the stick held sideways low on the final: unstable → go-around,
  // hands-off back onto the final; the assist reset in the air (R), then switched off on the final
  'assist-goaround'(r, spec) {
    const d = 5000;
    r.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 / DEG) }, { approach: true });
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
    r.sync(inp);
    r.setAssist(true);
    r.fly(1, inp);
    r.requestApproach();
    let jab = false;
    r.fly(160, inp, (t, f, inp) => {
      if (!jab && f.agl < 110) jab = t;
      inp.roll = jab && t < jab + 6 ? 1 : 0;
    });
    r.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 / DEG) }, { approach: true });
    r.sync(inp);
    r.fly(5, inp);
    r.requestApproach();
    r.fly(20, inp);
    r.setAssist(false);
    r.fly(5, inp);
    // the player's go-around on the final, low: take-off power and the nose up, the gear up on the climb-out; then with the gear raised at once
    for (const how of ['pull', 'gear']) {
      r.reset({ x: 0, z: d - 300, heading: 0, altitude: ELEV + d * Math.tan(3 / DEG) }, { approach: true });
      r.sync(inp);
      r.setAssist(true);
      r.fly(1, inp);
      r.requestApproach();
      let go = 0, up = false;
      r.fly(100, inp, (t, f, inp) => {
        if (!go && f.agl < 25) { go = t; inp.throttle = 1; if (how === 'gear') { up = true; r.command('gear'); } }
        inp.pitch = how === 'pull' && go && t < go + 3 ? 0.6 : 0;
        if (go && !up && f.agl > 60) { up = true; r.command('gear'); }
      });
    }
    // the lever left at take-off power: a pull at the beginning of the final is no go-around; pushed on to its end and pulled, it is one
    {
      r.reset({ x: 0, z: 1.2 * d - 300, heading: 0, altitude: ELEV + 1.2 * d * Math.tan(3 / DEG) }, { approach: true });
      inp.throttle = r.f.assist.toPower;
      r.sync(inp);
      r.setAssist(true);
      r.fly(1, inp);
      r.requestApproach();
      let on = 0;
      r.fly(45, inp, (t, f, inp) => {
        if (!on && f.assist.app?.stage === 'final') on = t;
        inp.pitch = on && ((t > on + 0.7 && t < on + 2) || (t > on + 12 && t < on + 16)) ? 0.8 : 0;
        if (on && t > on + 12) inp.throttle = 1;
      });
      inp.pitch = 0;
    }
    // the autopilot switched on high up, once the approach has put the speedbrake out: it comes in, no gear, no flaps
    r.reset({ x: 0, z: 13700, heading: 0, altitude: ELEV + 2600, speed: 300 * KT }, { approach: false, gearDown: false, flapIndex: 0 });
    r.sync(inp);
    r.setAssist(true);
    r.fly(1, inp);
    r.requestApproach();
    r.fly(20, inp, (t, f) => { if (f.speedbrake > 0.05) return false; });
    r.command('autopilot');
    r.fly(90, inp);
  },
  // every engine out: 9 km out at 2700 m across the runway, "İnişe geç" (plan, final, alternate gear, round-out, brakes), a
  // short push of the stick on the way; the engines dying on a running approach; without the button (glide to the ground);
  // the gear down already with a long push and pull; just after the lift-off; straight in and too high
  'assist-deadstick'(r, spec) {
    const F = spec.category === 'fighter', kind = (spec.engines || 1) > 1 ? 'engineAll' : 'engine';
    const start = (x, z, heading, altitude) => {
      r.reset({ x, z, heading, altitude, speed: 250 * KT }, { approach: false, gearDown: false, flapIndex: 0 });
      const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
      r.sync(inp);
      r.setAssist(true);
      return inp;
    };
    const down = (t, f) => { if (f.crashed || (f.onGround && f.groundSpeed < 0.5)) return false; };
    let inp = start(5000, 7500, 1.4, ELEV + (F ? 3200 : 2700));
    r.fly(1, inp);
    r.inject(kind, { index: 0, restartable: false });
    r.fly(2, inp);
    r.requestApproach();
    r.fly(700, inp, (t, f, inp) => { inp.pitch = t > 30 && t < 31.5 ? -0.5 : 0; inp.roll = t > 45 && t < 46 ? 0.6 : 0; return down(t, f); });
    r.fly(6, inp, (t, f, inp) => { inp.throttle = t < 4 ? 0 : 0.3; });   // (stopped: no word of a take-off, the lever does nothing)
    inp = start(1500, 14000, 0, ELEV + (F ? 1500 : 900));
    r.fly(1, inp);
    r.requestApproach();
    r.fly(20, inp);
    r.inject(kind, { index: 0, restartable: false });
    r.fly(400, inp, down);
    inp = start(-3000, 9000, 2, ELEV + 900);
    r.fly(1, inp);
    r.inject(kind, { index: 0, restartable: false });
    r.fly(300, inp, down);
    // the gear down already, the stick held forward and then back; the runway still below just after the lift-off
    inp = start(5000, 7500, 1.4, ELEV + 3000);
    r.command('gear');
    r.fly(8, inp);
    r.inject(kind, { index: 0, restartable: false });
    r.fly(2, inp);
    r.requestApproach();
    r.fly(400, inp, (t, f, inp) => { inp.pitch = t > 10 && t < 14 ? -1 : t > 30 && t < 34 ? 1 : 0; return down(t, f); });
    r.reset({ x: 0, z: -60, heading: 0 });
    r.setAssist(true);
    inp = input();
    r.fly(90, inp, (t, f, inp) => {
      inp.throttle = Math.min(1, inp.throttle + 0.02);
      inp.pitch = f.ias > f.vSpeeds.vr && f.agl < 4 ? 0.7 : 0;
      if (!f.onGround && f.agl > 25) return false;
    });
    r.inject(kind, { index: 0, restartable: false });
    r.fly(1, inp);
    r.requestApproach();
    r.fly(90, inp, down);
    // straight in and too high: an airliner's wide S
    inp = start(0, 13000, 0, ELEV + 1200);
    r.fly(1, inp);
    r.inject(kind, { index: 0, restartable: false });
    r.fly(1, inp);
    r.requestApproach();
    r.fly(500, inp, down);
  },
  // San Francisco: gear lowered near a runway → assisted approach by itself ('gear'), flown to the stop
  'assist-sf'(r, spec) {
    // 10 km before KSFO 28R (runwayEnds index found by name at record time), on the extended centreline
    const ends = runwayEnds(r.world.runways);
    const rw = ends.find((e) => e.name === 'KSFO 28R');
    const d = 10000;
    r.reset({ x: rw.x - rw.dx * d, z: rw.z - rw.dz * d, heading: rw.course, altitude: rw.elevation + (d + 300) * Math.tan(3 / DEG) + 100, speed: 190 * KT },
      { approach: false, gearDown: false, flapIndex: 1 });
    const inp = input({ throttle: r.f.pendingThrottle ?? 0.5 });
    r.sync(inp);
    r.setAssist(true);
    r.fly(3, inp);
    r.command('gear');
    r.fly(300, inp, (t, f) => { if (f.onGround && f.groundSpeed < 0.5) return false; });
  },
};

/** Helicopter scenarios: (r) like record-heli.mjs; r.world is the world the recording flies in. */
export const HELI_ASSIST = {
  // lever raised on the ground → assisted lift-off into the hover hold; beep up; a firm forward push hands over to
  // forward flight; stick released (wings level), bank / pitch limits; "İnişe geç": slow down, hover, coupled descent
  'assist-lift'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });
    r.setAssist(true);
    const inp = input({ throttle: 0, brake: 0.5 });
    r.fly(2, inp);
    // called off first: the lever lowered slowly, by less than 2 % a frame
    r.fly(1, inp, (t, f, inp) => { if (t < 0.5) inp.throttle = Math.min(0.3, inp.throttle + 0.02); });
    r.fly(3, inp, (t, f, inp) => { inp.throttle = Math.max(0, inp.throttle - 0.006); });
    r.fly(20, inp, (t, f, inp) => { inp.brake = 0; if (t < 0.5) inp.throttle = Math.min(0.3, inp.throttle + 0.02); });
    r.fly(25, inp, (t, f, inp) => { if (f.afcs.ap.on && f.afcs.ap.altitude < 40) inp.throttle += 0.003; });
    r.fly(15, inp, (t, f, inp) => { inp.pitch = -0.9; });
    r.fly(30, inp, (t, f, inp) => {
      inp.pitch = t < 10 ? -0.3 : 0;
      inp.roll = t > 12 && t < 16 ? 1 : 0;
      if (t > 20 && t < 23) inp.pitch = -1;
    });
    r.requestApproach();
    r.fly(150, inp, (t, f) => { if (f.onGround && !f.afcs.ap.on && t > 5) return false; });
    r.fly(3, inp);
  },
  // hover, the target beeped below 2.5 m (vertical landing by the lever), lift again, the collective dumped in forward
  // flight (sink floor: the lever comes up), then a request off / on
  'assist-hover-land'(r) {
    r.reset({ x: 100, z: -300, heading: 0.5 });
    r.setAssist(true);
    const inp = input();
    r.fly(1, inp);
    r.fly(15, inp, (t, f, inp) => { if (t < 0.5) inp.throttle = Math.min(0.35, inp.throttle + 0.03); });
    r.fly(40, inp, (t, f, inp) => { if (f.afcs.ap.on && f.afcs.ap.altitude > 0.3 && t > 5) inp.throttle -= 0.002; });
    r.fly(10, inp);
    r.reset({ x: 0, z: -1000, heading: 0, altitude: ELEV + 120, speed: 30 });
    inp.throttle = r.f.pendingThrottle; inp.pitch = 0; inp.roll = 0;
    r.setAssist(true);
    r.fly(5, inp);
    r.fly(12, inp, (t, f, inp) => { inp.throttle = t < 4 ? 0.05 : inp.throttle; inp.pitch = t < 6 ? -0.4 : 0; });
    r.fly(10, inp, (t, f, inp) => { inp.roll = t < 6 ? -1 : 0; });
    r.requestApproach();
    r.fly(5, inp);
    r.cancelApproach();
    r.setAssist(false);
    r.fly(2, inp);
    r.setAssist(true);
    r.requestApproach();
    r.fly(120, inp, (t, f) => { if (f.onGround && !f.afcs.ap.on && t > 5) return false; });
  },
  // the hold sets it down in gusts, hands off (the lever the hold moves is no lift-off); pulled up in the second before the hold lets go; a few
  // taps up and down there
  'assist-hold-touch'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 70, windKt: 14, gustKt: 24, turbulence: 'moderate', seed: 4 });
    r.reset({ x: 0, z: 0, heading: 1, altitude: ELEV + 20, speed: 0 });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle }), K = 0.35 / 60, down = () => r.fly(40, inp, (t, f, inp) => { if (f.onGround) return false; if (f.afcs.ap.on && f.afcs.ap.altitude > -0.9) inp.throttle = Math.max(0, inp.throttle - K); });
    r.fly(1, inp);
    r.command('autopilot');
    r.fly(1, inp);
    down(); r.fly(6, inp);
    for (const pull of [0.6, 0.15, 0.3]) {
      r.fly(12, inp, (t, f, inp) => { if (t < 0.6) inp.throttle = Math.min(1, inp.throttle + K); });
      down();
      r.fly(8, inp, (t, f, inp) => { if (t > 0.2 && t < 0.2 + pull) inp.throttle = Math.min(1, inp.throttle + K); });
      if (r.f.onGround) continue;
      down();
      r.fly(4, inp, (t, f, inp) => { const k = Math.floor(t / 0.15); if (k < 12) inp.throttle = Math.min(1, Math.max(0, inp.throttle + (k % 2 ? 0 : k % 6 === 4 ? -K : K))); });
    }
    r.fly(5, inp);
  },
  // "İnişe geç" next to a building (hold, no descent), with the AFCS off; over water (hover, never down)
  'assist-city'(r) {
    r.reset({ x: 0, z: 0, heading: 0, altitude: 120, speed: 0 });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(1, inp);
    r.requestApproach();
    r.fly(60, inp);
    r.command('sas');            // AFCS off: the request cannot engage the hold ('noRunway' none)
    r.requestApproach();
    r.command('sas');
    r.fly(5, inp);
  },
  // "İnişe geç" at 100 kt over the ground in a 30 kt tail wind: braking over the ground to the hover hold, descent
  'assist-wind-land'(r) {
    r.reset({ x: 0, z: 0, heading: 0 });   // (a snapshot needs a reset model)
    r.weather({ windFromDeg: 180, windKt: 30 });
    r.reset({ x: 0, z: 3000, heading: 0, altitude: 350, speed: 100 * 0.514444 });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(2, inp);
    r.requestApproach();
    r.fly(200, inp, (t, f) => { if (f.onGround && !f.afcs.ap.on && t > 5) return false; });
  },
  'assist-water'(r) {
    r.reset({ x: 2500, z: 0, heading: 0, altitude: 104, speed: 40 * KT });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(1, inp);
    r.requestApproach();
    r.fly(80, inp);
    r.requestApproach();
  },
  // power off with the layer on: the collective dumped low and fast (the sink floor raises it: colRaised), both engines
  // fail (the raised lever is the player's again, no sink protection power-off), lever down, glide, a flare kept
  // nose-up below 15 m (power-off pitch limit 20° to 6 m), cushion with the lever (a rough controller: the recording
  // compares the run, it does not judge the touchdown)
  'assist-autorotation'(r) {
    r.reset({ x: 0, z: -1500, heading: 0, altitude: ELEV + 41, speed: 45 });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(1, inp);
    r.fly(8, inp, (t, f, inp) => { inp.throttle = 0.05; inp.pitch = t < 4 ? -0.4 : 0; return !(f.assist.colRaised && f.assist.lastLever > f.afcs.hoverTrim.collective + 0.01); });
    // the descent leaves the sink protection holding the lever up (colRaised); both engines fail with the player's lever
    // on the raised value for one frame: then only the power-off branch (`colRaised && !powered`) hands the lever back —
    // without it the flag stayed set and the lever was eased down later (the frame's lever and flag are recorded)
    // (lastLever ≈ 0.63 here, over the hover collective ≈ 0.618, sinking ≈ 2.9 m/s at ≈ 28 m)
    const a = r.f.assist, held = Math.round(a.lastLever * 1000) / 1000;
    if (!a.colRaised || !(held > r.f.afcs.hoverTrim.collective)) throw new Error('assist-autorotation: the descent no longer leaves colRaised set over the hover collective (the frame would not guard the power-off branch)');
    inp.throttle = held; inp.pitch = 0;
    r.inject('engineAll', {});
    r.step(1 / 60, inp);
    if (r.f.assist.colRaised || inp.throttle !== held) throw new Error(`assist-autorotation: power off did not hand the lever back (colRaised ${r.f.assist.colRaised}, lever ${inp.throttle})`);
    // the same descent, saved; the player raises the lever from there by less than 2 % a frame: it stays where he puts it
    r.reset({ x: 0, z: -1500, heading: 0, altitude: ELEV + 41, speed: 45 });
    r.setAssist(true);
    inp.throttle = r.f.pendingThrottle;
    r.fly(1, inp);
    let mine = 0;
    r.fly(20, inp, (t, f, inp) => {
      if (!mine && f.assist.colRaised && !f.assist.prot && f.verticalSpeed > 0.5) mine = t;
      if (!mine) { inp.throttle = Math.max(0.05, f.assist.colRaised ? inp.throttle : 0.05); inp.pitch = t < 4 ? -0.4 : 0; }
      else if (t < mine + 1.2) inp.throttle = Math.min(1, inp.throttle + 0.006);
    });
    r.reset({ x: 0, z: -1500, heading: 0, altitude: ELEV + 400, speed: 40 });
    inp.throttle = r.f.pendingThrottle; inp.pitch = 0;
    r.setAssist(true);
    r.fly(2, inp);
    r.inject('engineAll', {});
    r.fly(120, inp, (t, f, inp) => {
      const kt = f.ias / KT, agl = f.agl;
      inp.roll = clamp(-f.roll * 0.05, -1, 1);
      if (agl > 25) { inp.throttle = 0.1; inp.pitch = clamp((2 + (kt - 60) * 0.4 - f.pitch) * 0.12, -1, 1); }
      else if (agl > 8 && kt > 12) { inp.throttle = 0.1; inp.pitch = clamp((18 - f.pitch) * 0.12, -1, 1); }
      else { inp.throttle = clamp(inp.throttle + (-0.8 - f.verticalSpeed) * 0.02, 0.1, 1); inp.pitch = clamp((5 - f.pitch) * 0.12, -1, 1); }
      if (f.onGround || f.crashed) return false;
    });
    r.fly(3, inp);
  },
  // both engines fail while the sink protection holds the lever up (colRaised): the lever goes back to the player
  // (the `colRaised && !powered` branch), then a rough flare and cushion. Fast and low (≤ 40 m, > 12 m/s): the sink
  // floor is ≈ 2 m/s there, so lever 0.05 trips it within a second or two
  'assist-sink-poweroff'(r) {
    r.reset({ x: 0, z: -1500, heading: 0, altitude: ELEV + 35, speed: 30 });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle });
    r.fly(1, inp);
    inp.throttle = 0.05;
    for (let i = 0; i < 100 && !(r.f.assist && r.f.assist.colRaised); i++) r.fly(0.1, inp);
    r.inject('engineAll', {});
    r.fly(40, inp, (t, f, inp) => {
      const kt = f.ias / KT;
      inp.roll = clamp(-f.roll * 0.05, -1, 1);
      if (f.agl > 8 && kt > 12) { inp.throttle = 0.1; inp.pitch = clamp((15 - f.pitch) * 0.12, -1, 1); }
      else { inp.throttle = clamp(inp.throttle + (-0.8 - f.verticalSpeed) * 0.02, 0.1, 1); inp.pitch = clamp((5 - f.pitch) * 0.12, -1, 1); }
      if (f.onGround || f.crashed) return false;
    });
    r.fly(3, inp);
    r.fly(4, inp, (t, f, inp) => { inp.throttle = t < 2 ? 0 : 0.3; });   // (down: no word of a lift-off, the lever is the player's)
  },
  // the hold on: its height taken down into the water and flown fast towards it, the stick held over in both axes and let go, then out over the land:
  // "İnişe geç" with the stick moved at the touchdown
  'assist-hold-limits'(r) {
    const K = 0.35 / 60, lower = (inp) => { inp.throttle = Math.max(0, inp.throttle - K); };
    r.reset({ x: 2500, z: 0, heading: 0, altitude: 34, speed: 0 });
    r.setAssist(true);
    const inp = input({ throttle: r.f.pendingThrottle });
    if (!r.f.afcs.ap.on) r.command('autopilot');
    r.fly(1, inp);
    r.fly(30, inp, (t, f, inp) => { if (t % 1 < 0.7) lower(inp); });
    if (r.f.crashed || r.f.afcs.ap.altitude < 3) throw new Error('assist-hold-limits: the hold no longer stays over the water');
    r.reset({ x: 2500, z: 0, heading: 0, altitude: 90, speed: 45 });
    r.setAssist(true);
    inp.throttle = r.f.pendingThrottle;
    if (!r.f.afcs.ap.on) r.command('autopilot');
    const seen = new Set();
    r.fly(80, inp, (t, f, inp) => { const s = Math.floor(t / 5) % 6; inp.pitch = s === 1 || s === 4 ? -1 : s === 3 ? 1 : 0; inp.roll = s === 2 ? 1 : s === 4 ? -1 : 0; if (t < 30) lower(inp); if (f.assist.prot) seen.add(f.assist.prot); });
    if (r.f.crashed || seen.size < 3) throw new Error(`assist-hold-limits: ${r.f.crashReason || [...seen]}`);
    r.reset({ x: 0, z: 0, heading: 0, altitude: 30, speed: 0 });
    r.setAssist(true);
    inp.throttle = r.f.pendingThrottle; inp.pitch = inp.roll = 0;
    r.requestApproach();
    r.fly(60, inp, (t, f, inp) => { inp.roll = f.agl < 8 && t < 40 ? (Math.floor(t / 3) % 2 ? 0.8 : 0) : 0; if (f.onGround && t > 42) return false; });
  },
};
export const HELI_WORLD = { 'assist-city': 'city', 'assist-water': 'water', 'assist-hold-limits': 'water' };

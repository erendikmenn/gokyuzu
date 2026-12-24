// Assisted flight ("Destekli uçuş"): a beginner layer on top of the flight models, off until the player switches it on (settings.assist).
//
//   const a = flight.setAssist(true)        // FixedWingModel / HelicopterModel: creates the layer (null = off)
//   a.on                                    // false: the model runs exactly as without the layer
//   a.requestApproach(world, want) / a.cancelApproach()   // "İnişe geç": assisted approach to the nearest suitable runway; want: names of the
//                                           //   runway ends a mission's step asks for (src/missions/wanted.js), these first
//   a.cue, a.prot, a.app, a.at, a.phase     // read by the HUD guidance (src/ui/assist-hud.js); numbers / short codes
//   flight.on('assist', (e) => …)           // e.type: 'power' | 'overspeed' | 'pullUp' | 'gear' | 'flaps' | 'speedbrake' |
//                                           //   'atOff' | 'approach' | 'noRunway' | 'goAround' | 'landed' | 'hover' |
//                                           //   'rotate' | 'takeoffPower' | 'powerCut' | 'water' | 'obstacle' | 'forward' (UI messages)
//
// The layer never changes the flight model's physics: it shapes the player's inputs before the model step and, in
// flight, sends demands through the model's own flight-control path (the autopilot's apOut: load factor, roll rate and
// thrust, which every control law already tracks with its NDI loops). Hooks in the models: FixedWingModel.step
// (input filter), createAutopilot().update (the assisted law when the autopilot is off), reset(); HelicopterModel.step.
// With the layer off (or never created) every hook is skipped: behaviour identical to the plain models.
//
// Fixed wing, phase by phase:
//   ground      stick sideways = nose-wheel steering (no aileron on the wheels: wing-tip strikes on the take-off roll
//               were the most common phone crash); the first throttle push goes to take-off power (lever moved, the
//               player sees it); centreline tracking on the take-off roll and the landing roll-out; no nose-up before
//               VR − 3 kt; at VR "Burnu kaldır": holding pitch-up rotates to a safe attitude (below the tail-strike
//               angle), a runway running out rotates by itself.
//   initial     lift-off → the flight law: climb attitude, wings level (≤ 10°), gear-up cue at a positive rate.
//   flight      assisted law: stick = flight-path rate (pitch) and roll rate; released = hold, then level (wings level,
//               level flight; after take-off a climb to a safe height); limits: bank 35° (less near the ground),
//               pitch, flight path, AoA (below the stall, all types), load factor; low speed → nose down + take-off
//               power; overspeed → nose up + less power; terrain / obstacle look-ahead (PULL UP) and a sink floor near the
//               ground → climb, wings level; gear down near the ground: sink rate limited (assisted flare).
//   approach    "İnişe geç" or the gear lowered near a runway: the nearest runway end that takes landings (not
//               departure-only, not a backup runway, long enough, no hill before it); a gate on the extended centreline
//               (150 m over the ground and the roofs on the way), then the localizer and the glide path (3°, or the
//               end's `glideslope`; the flight-director "magnet" acts when the stick is released: the player steers
//               whenever they want), approach speed held (auto thrust; moving the lever gives the thrust back),
//               gear / flaps / speedbrake automation, flare + retard, then idle, autobrake / wheel brakes and the
//               centreline on the roll-out.
// Helicopter: collective raised on the ground → assisted lift-off (the lever rises to the hover collective) and the
// hover hold (AFCS) at ~8 m; pushing forward for a while hands over to forward flight; near the ground the sink rate is
// limited (the lever comes up), attitude limits; "İnişe geç" = slow down, hover, coupled vertical descent (not onto water).
// Units: SI, radians inside; no DOM (runs in Node: tests/assist.test.mjs). No allocations per frame.
import { DEG, KT, G0, clamp, lerp, smoothstep, moveToward, wrapPi } from './fixedwing-util.js';
import { holdBlendAt } from './helicopter-afcs.js';
import { runwayEnds, approachGeometry, findApproach } from './fixedwing-autopilot.js';

const AIM = 300;                               // glide-path aim point past the threshold (fixedwing-autopilot.js)
/** İstanbul Havalimanı's backup runways ("yedek pist", src/missions/ist/catalog.js): never an assisted approach target. */
export const BACKUP_RUNWAYS = new Set(['LTFM 16L', 'LTFM 34R', 'LTFM 17R', 'LTFM 35L']);

// tunables per category (degrees, knots, metres, seconds)
const FW = {
  airliner: {
    bank: 35, bankApp: 25, pitchUp: 18, pitchDown: -10, gMax: 12, gMin: -8, gdot: 4, pRate: 12, climb: 6, climbPitch: 12,
    nMax: 1.8, nMin: 0.3, safeAgl: 450, gate: 7000, pull: 6, sinkMin: 0.75, sinkMax: 6, retard: 6, minRunway: 1600,
    appKt: 210, down: 8, downHigh: 15, kth: 0.10, kq: 0.10, rud: 0.4,   // (rud: the centreline's share of the rudder at speed)
    glide: 1.3, glideG: 1.17, slack: 6, slowL: 8000, glideDeg: 3.8, gearK: 1.25, gearH: 350, aimG: 700, pullA: 2, stopLen: 2900, sTurn: 1,
  },
  fighter: {
    bank: 35, bankApp: 30, pitchUp: 25, pitchDown: -15, gMax: 20, gMin: -12, gdot: 8, pRate: 50, climb: 10, climbPitch: 14,
    nMax: 4, nMin: -0.5, safeAgl: 450, gate: 5500, pull: 10, sinkMin: 1.2, sinkMax: 8, retard: 4, minRunway: 1400,
    appKt: 250, down: 15, downHigh: 25, kth: 0.06, kq: 0.05, rud: 0.12,   // (more of it rolls a fighter onto a wing tip)
    glide: 1.8, glideG: 1.5, slack: 16, slowL: 4000, glideDeg: 6.6, gearK: 1.7, gearH: 300, aimG: 300, pullA: 5, stopLen: 2400,
  },
};

const HOLD = null;
const TAILWIND = 10 * KT;   // no runway is taken for the mission's sake with more wind than this from behind
// Far beside the final (m: from there on, wholly from `full` on) the way leads to a point `aim` m before the gate and only then onto the final: `in` and
// `out` know no more than the way along it, and took turns there every 10 km (18 swings of 60° on the way from İstanbul to Ankara).
// (28 km as `aim` was 24 km more than the straight line, with 12 km the course swings more on the way; 16 is as steady as 28)
const FAR = { from: 16000, full: 21000, aim: 16000 };
// An approach to a mission's own field, which may be a hundred kilometres away with hills in between: near: metres from the threshold up to
// which the height comes down as on any other; look: metres of the way ahead whose hills count (not beyond the field); climb: m/s over them; beside: metres abeam
// of the runway from which it is not yet near enough for the gear and the flaps; final: the last metres of the way in, whose hills are known.
const OWN = { near: 12000, look: 12000, climb: { fighter: 20, airliner: 9 }, beside: 12000, final: 10000 };
// Too high to come down on the way in: from `from` m more than fits it flies out beside the final again and uses the height there, between `near` and `far` m
// before the threshold, there and back as often as it takes: it stays near the field (the gate is 7 km before it; src/missions/wanted.js leaves 2 km more to the edge
// of a mission's area).
const HIGH = { from: 200, near: 7000, far: 9000 };

/**
 * Assisted flight wanted for a flight: the player's setting (settings.assist: off until the player turns it on; only
 * the settings panel and the chip ever write it) and not a mission flown by hand (catalog `manual: true`, which suspends the layer
 * for that mission without touching the setting).
 */
export function assistWanted(settings, mission) {
  return !!settings && settings.assist === true && !(mission && mission.manual);
}

/** The layer for a model (FixedWingModel or HelicopterModel). */
export function createAssist(m) {
  return (m.spec && m.spec.category === 'helicopter') ? new HeliAssist(m) : new FixedWingAssist(m);
}

/** Runway-end candidates of a world for an assisted approach (landing ends, no backup runways, long enough). */
export function landingEnds(runways, minLength = 0) {
  const out = [];
  for (const e of runwayEnds(runways)) {
    if (!e.landing || BACKUP_RUNWAYS.has(e.name) || e.backup) continue;
    if (e.length - (e.displaced || 0) < minLength) continue;
    out.push(e);
  }
  return out;
}

/** No hill in the end's own glide path on the last 10 km (there is one 5 – 9 km before KSFO 01L / 01R), or on the last `from` m; true without a ground. */
export function finalClear(world, e, from = 10000) {
  if (world && world.getGroundHeight) {
    for (let d = 1000; d <= from; d += 250) if (e.elevation + (d + AIM) * e.gsTan - world.getGroundHeight(e.x - e.dx * d, e.z - e.dz * d) < 15) return false;
  }
  return true;
}

/** The ground or the roof at a point, whichever is higher; never below the sea. */
function topAt(world, x, z) {
  const g = world && world.getGroundHeight ? world.getGroundHeight(x, z) : 0, o = world && world.getObstacleHeight ? world.getObstacleHeight(x, z) : 0;
  let top = 0;
  if (g > top) top = g;
  if (o > top) top = o;
  return top;
}

/** Runway (end) the point lies on, pointing within 35° of `psi` (take-off roll / roll-out), or null. */
export function runwayUnder(runways, x, z, psi) {
  let best = null, bestLat = Infinity;
  for (const e of runwayEnds(runways)) {
    const vx = x - e.px, vz = z - e.pz;
    const along = vx * e.dx + vz * e.dz, lat = vx * -e.dz + vz * e.dx;
    if (along < -60 || along > e.length + 60 || Math.abs(lat) > e.width / 2 + 20) continue;
    if (Math.abs(wrapPi(psi - e.course)) > 35 * DEG) continue;
    if (Math.abs(lat) < bestLat) { bestLat = Math.abs(lat); best = e; }
  }
  return best;
}

/**
 * Pick the runway end for "İnişe geç": an end whose final the aircraft is already on (findApproach), else the end with
 * the shortest way to its gate (distance + the turns on the way there, 1 km per 45°). With a `world`: finalClear only.
 * `want`: names of the ends asked for (a mission's landing), tried first in the same way, their order deciding between equals; one
 * that is too short, closed, behind a hill or has more than 10 kt of `wind` ({ wx, wz } m/s) from behind does not count.
 */
export function pickRunway(runways, x, z, psi, { gate = 7000, minLength = 1600, world = null, want = null, wind = null } = {}) {
  const ends = landingEnds(runways, minLength);
  if (!ends.length) return null;
  const onFinal = findApproach(runways, x, z, psi, gate + 6000);
  const cost = (e) => {
    const gx = e.x - e.dx * gate, gz = e.z - e.dz * gate;
    const d = Math.hypot(gx - x, gz - z);
    const brg = Math.atan2(gx - x, -(gz - z));
    const turn1 = Math.abs(wrapPi(brg - psi)), turn2 = Math.abs(wrapPi(e.course - brg));
    return d + ((turn1 + turn2) / (45 * DEG)) * 1000;
  };
  let best = null, bestCost = Infinity;
  if (want) {
    const fit = (e) => !(wind && wind.wx * e.dx + wind.wz * e.dz > TAILWIND) && finalClear(world, e);
    if (onFinal && want.includes(onFinal.name) && ends.includes(onFinal) && fit(onFinal)) return onFinal;
    for (const name of want) {
      const e = ends.find((q) => q.name === name), k = e ? cost(e) : Infinity;
      if (k < bestCost && fit(e)) { bestCost = k; best = e; }
    }
    if (best) return best;
  }
  if (onFinal && ends.includes(onFinal) && finalClear(world, onFinal)) return onFinal;
  for (const e of ends) {
    const k = cost(e);
    if (k < bestCost && finalClear(world, e)) { bestCost = k; best = e; }
  }
  return best;
}

// Without engines, per category (above): glide, glideG: best glide clean and with the gear, times the 1 g stall speed (measured over
// the models: within half a degree of the best angle); slack: kt over it before the nose stays up; slowL: metres before the final where
// it slows down for the gear; glideDeg, gearK: the angle down clean until it has been measured in the flight, and times what with the
// gear; gearH: the gear goes down here at the latest; aimG: metres before the threshold the glide is aimed at (the round-out carries on
// from there); pullA: m/s² of the round-out; stopLen: a shorter runway is taken only if it is much better otherwise.
// The aircraft that differ from their category: [glide, glideG, gearK, glideDeg]
const GLIDE = { nf5: [1.4, 1.4, 1.7, 7.0], f4: [1.65, 1.55, 2.3, 6.6], b737: [1.3, 1.17, 1.33, 3.65] };

/** An arc's angle, 0 … 2π (all but a full circle is none at all: the end of a turn). */
function arc(v) {
  v %= 2 * Math.PI;
  if (v < 0) v += 2 * Math.PI;
  return v > 2 * Math.PI - 0.03 ? 0 : v;
}

// ================================================================================================ fixed wing
class FixedWingAssist {
  constructor(m) {
    this.m = m;
    this.kind = 'fixedwing';
    this.cat = m.spec.category === 'fighter' ? 'fighter' : 'airliner';
    this.C = FW[this.cat];
    const spec = m.spec;
    this.Kg = spec.autopilot?.Kgamma ?? (this.cat === 'fighter' ? 1.2 : 0.8);
    this.toPower = this.cat === 'fighter' ? (spec.abDetent ?? 0.9) : 0.9;
    this.rotPitch = Math.min(this.cat === 'fighter' ? 11 : 10, (m.tailStrikeDeg ?? 12) - 2.5);   // 2.5° below the tail strike (NF-5A: 10.8°)
    this.on = false;
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
    this.app = null;                              // assisted approach (see requestApproach)
    this.at = { on: false, tgt: 0, I: 0, rate: 0, prev: -1, lever0: 0 };   // auto thrust (approach speed)
    this.geo = {};
    this.reset();
  }

  setEnabled(on) {
    on = !!on;
    if (on === this.on) return;
    this.on = on;
    if (!on) { this.cancelApproach(true); this.at.on = false; this.cue = ''; this.prot = ''; }
    else if (!(this.m.wow || this.m.onGround)) {   // switched on in the air (settings): from the present flight, no climb-out
      this.phase = this.m.fcs.st.blend > 0.95 ? 'flight' : 'initial'; this.climbout = false; this.theta0 = this.m.ad.theta;
    }
    this.lawT = -1;
  }

  reset() {
    this.phase = 'ground';
    this.cue = ''; this.prot = ''; this.protT = 0;
    this.gRef = 0; this.gT = 0; this.gFloor = -Infinity; this.gCeil = Infinity; this.relP = 9; this.gSlew = DEG;
    this.phiRef = HOLD; this.phiT = 0; this.relR = 9; this.bankMax = this.C.bank * DEG; this.thMax = this.C.pitchUp * DEG;
    this.nAlpha = 9; this.retard = false; this.power = null;
    this.airT = 0; this.gndT = 0; this.climbout = false; this.theta0 = 0;
    this.toSet = false; this.powerSet = false; this.overSet = false; this.pullSet = false; this.rotAuto = false;
    this.rw = null; this.rwT = 0; this.rudI = 0; this.satT = 0; this.cutBack = false; this.cutT = 0; this.parked = false; this.apUp = 0; this.pullT = 0; this.pullG = 0; this.pullKeep = 0; this.handsT = 9; this.rise = 0; this.lastLever = 0; this.lawT = -1; this.idleSet = false; this.touchT = 0;
    this.gearCueT = 0; this.landedApp = false; this.manualApp = false;
    this.dead = false; this.vPrev = -1; this.vDot = 0; this.gFast = 0; this.gSlow = 0; this.vGlide = 0; this.deadT = 0; this.hSpeed = 0;
    this.fitD = 0; this.fitS = 0; this.seaPsi = NaN; this.seaT = 0;
    const own = GLIDE[this.m.spec.id];   // (from the start: with a runway straight ahead the gear is planned before anything has been measured)
    this.gClean = (own ? own[3] : this.C.glideDeg) * DEG; this.gGear = this.gClean * (own ? own[2] : this.C.gearK); this.gWay = 1.05 * this.gClean; this.gearSeen = false; this.turn1 = 0; this.arcs = 0;
    this.app = null;
    this.at.on = false;
    // a reset in the air (R on an airborne start, a crash reset, "Son yaklaşmaya git", an airborne mission retry) goes on
    // from the present flight like setEnabled in the air: phase 'ground' took the first airborne frame for a lift-off
    // (take-off climb attitude, a climb to the safe height)
    const m = this.m;
    if (m && m.fcs && !(m.wow || m.onGround)) { this.phase = m.fcs.st.blend > 0.95 ? 'flight' : 'initial'; this.theta0 = m.ad.theta; }
  }

  _emit(type, extra) { this.m._emit('assist', extra ? Object.assign({ type }, extra) : { type }); }

  // ------------------------------------------------------------------------------------------ approach mode
  /** "İnişe geç": the nearest suitable runway, guidance, auto thrust and the configuration. false when not possible.
   * want: names of the ends a mission's step asks for (pickRunway); without engines the nearest one all the same. */
  requestApproach(world = this.world, want = null) {
    const m = this.m;
    if (!this.on || m.crashed || m.wow || m.onGround) { this._emit('noRunway', { why: 'ground' }); return false; }
    const runways = world && world.runways;
    this.seaPsi = NaN; this.seaT = 0;
    const rw = !runways ? null : this._noThrust() ? this._pickGlide(runways, world)
      : pickRunway(runways, m._pos.x, m._pos.z, m.ad.psi, { gate: this.C.gate, minLength: this.C.minRunway, world, want, wind: m._wx });
    if (!rw) { this._emit('noRunway', { why: Number.isNaN(this.seaPsi) ? 'none' : 'sea' }); return false; }
    this.manualApp = false;
    this._startApproach(rw, 'button');
    this.app.own = !!want && !this._noThrust() && want.includes(rw.name);
    return true;
  }

  _startApproach(rw, via) {
    const m = this.m;
    this.app = {
      rw, name: rw.name, via, stage: 'gate', gateDist: this.C.gate, gT: 0, phiT: 0, trackCmd: rw.course, lookT: 0, top: 0, round: 0, high: false, trk0: NaN, bankT: 0,
      along: 0, lateral: 0, far: false, dist: 0, vert: 0, dir: 0, glide: 0, cfgT: 1, sb: false, gearSet: false, geared: false, powT: 5, t: 0,
      l: NaN, finalD: 0, planT: 0, ahead: false, way: 0, need: 0, spare: 0, turn: 0, weave: 0, swing: 0, swung: false, gearAlt: false, gearT: 0, gearPos: -1,   // (engines out)
    };
    this.climbout = false;
    if (m.autopilot.on) m.ap.disengage('assist');
    this._atEngage();
    this._emit('approach', { runway: rw.name, via });
  }

  cancelApproach(silent = false) {
    if (!this.app) return;
    const a = this.app;
    this.app = null;
    // the player's ✕ ("İnişi bırak"): the gear-down rule must not start it again at once (the gear is down on a final);
    // it may again after the gear goes up, on the ground, after a reset or with "İnişe geç"
    if (!silent) this.manualApp = true;
    if (a.sb && this.m.sys.speedbrakeCmd) this.m.command('speedbrake');
    if (this.at.on) this._atOff(false);
    if (!silent) this._emit('approach', { off: true });
  }

  _atEngage() {
    const at = this.at, m = this.m;
    at.on = true; at.I = m._leverPower(); at.prev = -1; at.rate = 0; at.lever0 = this.lastLever; at.tgt = m.ias; at.bias = 0;
  }

  /** An airliner on one engine: the live one turns it (a fighter's computer holds that by itself: thrustYawComp in fixedwing.js). */
  _oneOut() {
    const m = this.m;
    return m.spec.category === 'airliner' && m.fuel > 0 && m.engines.some((e) => e.failed) && m.engines.some((e) => !e.failed);
  }

  /** No thrust to be had: every engine out, or no fuel. */
  _noThrust() { const m = this.m; return !(m.fuel > 0 && m.engines.some((e) => !e.failed)); }

  /**
   * Gliding (engines out): the flight-path angles that keep the speed in its band. The angle at which the speed stays as it is
   * comes from the flight itself (sin γ + V̇ / g: drag over weight as it is now, gear and all); the speed below or above the
   * band's edge moves it by half a degree per m/s. gSlow: never shallower (best glide), gFast: never steeper.
   */
  _glideBand(dt) {
    const m = this.m, C = this.C, ad = m.ad, sys = m.sys, a = this.app, V = Math.max(ad.V, 30), vs1g = m.vSpeeds.vs1g || 60, vle = m.spec.limits.vle ?? 999;
    if (this.vPrev < 0) { this.vPrev = V; this.vDot = 0; this.deadT = 0; if (a) { a.l = NaN; a.finalD = 0; } }
    this.deadT += dt;
    this.vDot += ((V - this.vPrev) / dt - this.vDot) * Math.min(1, dt / 1.2);
    this.vPrev = V;
    const g0 = Math.asin(clamp(Math.sin(ad.gamma) + this.vDot / G0, -0.35, 0.1));
    // (slower for the gear: its drag wants it, and its limit speed; and before the ground: an airliner's water landing is survived below 190 kt, a fighter's never)
    const own = GLIDE[m.spec.id], slow = sys.gear > 0.5 || m.agl < 250 || (a && (a.stage === 'final' || a.l < C.slowL));
    const vClean = Math.min(vs1g * (own ? own[0] : C.glide), vle - 12 * KT), vGear = Math.min(vs1g * (own ? own[1] : C.glideG), vle - 30 * KT);
    const vg = this.vGlide = slow ? vGear : vClean;
    this.gSlow = g0 + clamp(0.5 * (m.ias - vg), -8, 8) * DEG;
    this.gFast = g0 + clamp(0.5 * (m.ias - vg - (slow ? C.slack : 25) * KT), -8, 8) * DEG;
    // the height the speed above the final's is worth: slowing down for the gear gives it back
    const vf = (vGear + 0.5 * C.slack * KT) * V / Math.max(m.ias, 30);
    this.hSpeed = (V * V - vf * vf) / (2 * G0);
    // the angle down clean and with the gear, wings level at a steady speed and with the engines run down: the plan is made with these
    if (this.deadT > 15 && !sys.speedbrakeCmd && sys.speedbrake < 0.05 && Math.abs(ad.phi) < 10 * DEG && Math.abs(this.vDot) < 0.4 && Math.abs(m.ias - vg) < 40 * KT) {
      const k = Math.min(1, dt / 3);
      if (sys.gear < 0.05) {
        this.gClean += (clamp(-g0, 0.7 * C.glideDeg * DEG, 1.6 * C.glideDeg * DEG) - this.gClean) * k;
        if (!this.gearSeen) this.gGear = this.gClean * (own ? own[2] : C.gearK);
      } else if (sys.gear > 0.98) { this.gGear += (clamp(-g0, this.gClean, 2.6 * this.gClean) - this.gGear) * k; this.gearSeen = true; }
    }
    this.gWay = sys.gearHandleDown ? this.gGear : 1.05 * this.gClean;   // (the way to the final is planned with this)
  }

  /** Auto thrust off: the lever takes the present thrust (no jump), or idle. */
  _atOff(toIdle) {
    const m = this.m;
    this.at.on = false;
    m.pendingThrottle = toIdle ? 0 : clamp(m._effectiveLever(), 0, 1);
    m._leverTarget = m.pendingThrottle; m._leverLatched = true; m._leverRef = null; m._lever = m._leverTarget;
  }

  // ------------------------------------------------------------------------------------------ per frame
  /** Input filter (FixedWingModel.step): returns the input the model flies this frame. */
  input(dt, raw, world) {
    const m = this.m, o = this.out, C = this.C;
    this.world = world;
    o.pitch = clamp(Number(raw.pitch) || 0, -1, 1); o.roll = clamp(Number(raw.roll) || 0, -1, 1);
    o.yaw = clamp(Number(raw.yaw) || 0, -1, 1); o.brake = clamp(Number(raw.brake) || 0, 0, 1);
    o.throttle = clamp(Number.isFinite(raw.throttle) ? raw.throttle : 0, 0, 1);
    const lever = o.throttle;
    if (m.crashed || m.ditched || dt <= 0) { this.lastLever = lever; return raw; }
    const ground = m.wow || m.onGround;
    this.handsT = Math.abs(o.pitch) > 0.04 || Math.abs(o.roll) > 0.04 ? 0 : this.handsT + dt;
    // ---- phase
    if (ground) {
      this.gndT += dt;
      if ((this.phase === 'flight' || this.phase === 'initial') && this.climbout && this.airT < 6 && !this.app) {
        this.phase = 'takeoff'; this.toSet = true;              // a hop during the rotation: still the take-off
      } else if (this.phase === 'flight' || this.phase === 'initial') {
        this.phase = m.groundSpeed > 15 ? 'rollout' : 'ground';
        this.touchT = 0; this.idleSet = false;
        this.rw = this.app ? this.app.rw : (world && world.runways ? runwayUnder(world.runways, m._pos.x, m._pos.z, m.ad.psi) : null);
        if (this.app) { this.landedApp = true; this.app.stage = 'rollout'; }
        if (this.at.on) this._atOff(true);
      }
      this.airT = 0; this.manualApp = false;
    } else {
      this.gndT = 0; this.airT += dt;
      if (this.phase === 'ground' || this.phase === 'takeoff' || this.phase === 'rollout') {
        // touch-and-go after an assisted landing (power on the roll-out): the landed approach ends (its 'rollout' stage
        // flew as an outbound U-turn: ±25° of bank hands-off, the speedbrake out at full power), a new climb-out starts
        if (this.phase === 'takeoff' && this.app && this.app.stage === 'rollout') { this.cancelApproach(true); this.landedApp = false; }
        this.climbout = this.phase === 'takeoff' || (this.phase === 'ground' && !this.landedApp);
        if (this.phase === 'rollout') this.climbout = false;
        this.phase = 'initial'; this.theta0 = m.ad.theta;
        this.rw = null; this.rotAuto = false;
      }
      if (this.phase === 'initial' && this.airT > 1 && m.fcs.st.blend > 0.95) { this.phase = 'flight'; this.lawT = -1; }
    }
    // the autopilot holds the height and heading set, whatever stands there: with the warning of the ground ahead for a second the assist takes over and climbs
    // (switched on again while it climbs: a quarter of a second;
    // not on its way down to a runway; the warning goes out for moments before a narrow ridge, it looks at one point a second: that counts half)
    this.apUp = m.autopilot.on && !this.app && !m.ap.st.app && !m.ap.st.phase ? Math.max(this.apUp + (m.warnings.pullUp ? dt : -dt / 2), 0) : this.pullKeep > 0 ? 0.75 : 0;
    if (this.apUp > 1 && this._levelsOff(world)) this.apUp = 0.75;
    if (this.apUp > 1) { this.apUp = 0; m.ap.disengage('assist'); }
    if (m.autopilot.on) {   // the autopilot flies: no assisted law, the guidance stays for the HUD
      if (this.app) { this._approachFrame(dt, world); if (this.at.on) this.at.on = false; }
      this.cue = ''; this.prot = '';
      this.lastLever = lever;
      return raw;
    }
    if (!ground && this.app && this.app.stage === 'final') this._goAround(dt, lever, Number(raw.pitch) || 0);
    let res = o;
    if (ground) res = this._groundFrame(dt, raw, world, lever);
    else if (this.phase === 'initial') this._initialFrame(dt);
    else this._flightFrame(dt, world, lever);
    // the player moves the lever while the thrust is automatic: small moves nudge the speed target (like the autopilot's
    // speed knob), a big one (take-off / go-around power, or back to idle from high up) gives the thrust back
    if (this.at.on) {
      const d = lever - this.lastLever;
      if (lever > 0.95 && d > 0) { this.at.on = false; this._emit('atOff'); }      // full power: the player's
      else if (d) this.at.bias = clamp((this.at.bias || 0) + d * 60 * KT, -10 * KT, 25 * KT);
    }
    this.lastLever = lever;
    return res;
  }

  /**
   * The player's go-around on the final: the lever moved to take-off power, and within 5 s the nose held up until it climbs; or the gear raised with
   * that power. (A lever still there from the take-off, the automatic thrust flying the approach, says nothing.)
   * The approach ends (it went on down to the runway at full power and lowered the gear again) and the climb-out of a take-off starts. The lever
   * alone does not say it: who finds the approach slow taps it up to its end, and later flares. Not without an engine to climb with.
   */
  _goAround(dt, lever, pull) {
    const m = this.m, a = this.app, down = m.sys.gearHandleDown;
    if (down) a.geared = true;
    if (lever < this.toPower - 0.03) { a.powT = 0; return; }
    if (lever > 0.95 && lever > this.lastLever) a.powT = 0;
    a.powT += dt;
    if (this._noThrust() || !(a.geared && !down || a.powT < 5 && pull > 0.3 && m.verticalSpeed > 1)) return;
    this.at.on = false; this.cancelApproach(); this.climbout = true; this.airT = 0;   // (airT: a touch now is a hop, not a landing)
  }

  _groundFrame(dt, raw, world, lever) {
    const m = this.m, o = this.out, C = this.C, ad = m.ad;
    const gs = m.groundSpeed, kt = m.ias / KT;
    this.prot = ''; this.power = null;
    // stick sideways steers the nose wheel, less and less with speed (a full pedal at take-off speed rolls a fighter onto
    // a wing tip); the ailerons keep the wings level on the wheels instead of rolling the aircraft
    const steer = Math.abs(o.yaw) >= Math.abs(o.roll) ? o.yaw : o.roll;
    const one = this._oneOut();
    o.yaw = steer * clamp(1 - (gs - 6) / 20, one ? 0.3 : 0.06, 1);
    if (gs > 12) o.yaw -= clamp(0.06 * (ad.r / DEG), -0.3, 0.3);            // yaw-rate damping at speed
    o.roll = gs > 12 ? clamp(-0.15 * (ad.phi / DEG) - 0.05 * (ad.p / DEG), -1, 1) : 0;
    // ---- phase on the ground: take-off roll / roll-out / stopped (without an engine: no word of a take-off, and no take-off power)
    const dead = this._noThrust();
    if (this.phase === 'rollout') {
      this.touchT += dt;
      if (gs < 1) {
        this.phase = 'ground';
        if (lever < 0.08) m.sys.parkingBrake = this.parked = true;   // stays put until the throttle moves (the model releases it)
        if (this.app) { this.app = null; this._emit('landed', { runway: this.rw ? this.rw.name : '' }); }
      }
    } else if (this.phase === 'ground' && lever > 0.12 && gs < 30 && !dead) {
      this.phase = 'takeoff'; this.toSet = false; this.landedApp = false; this.cutBack = false; this.satT = this.rudI = 0;   // (each roll its own: a second try too)
      this.rw = world && world.runways ? runwayUnder(world.runways, m._pos.x, m._pos.z, ad.psi) : null;
    } else if (this.phase === 'takeoff' && gs < 2 && lever < 0.1 && !(this.cutT > 0)) {
      this.phase = 'ground';
      if (this.cutBack && lever < 0.08) m.sys.parkingBrake = this.parked = true;
    }
    // (a brake pedal let go releases the parking brake, and the model cannot tell the assist's from the player's: the aircraft rolled off again on its idle thrust)
    if (this.parked) { if (m.sys.parkingBrake && lever < 0.08) m._lastBrakeIn = 0; else this.parked = false; }
    // ---- throttle: the first push goes to take-off power (once per roll)
    if (this.phase === 'takeoff' && !this.toSet && lever < this.toPower - 0.03 && lever > this.lastLever && gs < 25) {
      this.toSet = true;
      m.pendingThrottle = this.toPower;
      this._emit('takeoffPower');
    }
    if (this.phase === 'takeoff' && lever >= this.toPower - 0.03) this.toSet = true;
    // ---- centreline (take-off roll, roll-out; take-off power on one engine from standstill: by 12 m/s it would point 30° away)
    if ((this.phase === 'takeoff' || this.phase === 'rollout') && (gs > 12 || (one && lever > 0.5 && gs > 0.5))) {
      if (!this.rw && world && world.runways && (this.rwT -= dt) <= 0) { this.rwT = 0.5; this.rw = runwayUnder(world.runways, m._pos.x, m._pos.z, ad.psi); }
      const rw = this.rw;
      if (rw) {
        const vx = m._pos.x - rw.px, vz = m._pos.z - rw.pz;
        const lat = vx * -rw.dz + vz * rw.dx;
        const hdgE = wrapPi(ad.psi - rw.course) / DEG;
        if (Math.abs(lat) < rw.width / 2 + 10 && Math.abs(hdgE) < 30) {   // on the runway only: never a swerve at speed
          const e = -(clamp(lat * 0.04, -0.3, 0.3) + hdgE * 0.12);
          if (one) {   // up to the full rudder against the live engine: with 0.12 of it an airliner left the runway at take-off power
            this.rudI = clamp(this.rudI + e * dt, -1, 1);
            o.yaw = clamp(o.yaw + clamp(2 * e + this.rudI, -1, 1), -1, 1);
            // too slow for the rudder: all of it and still turning away. The power comes off (once), a pilot stops here too
            this.satT = this.phase === 'takeoff' && Math.abs(o.yaw) >= 1 && Math.abs(hdgE) > 3 && o.yaw * hdgE < 0 ? this.satT + dt : 0;
            if (this.satT > 0.3 && !this.cutBack && lever > 0.1) { this.cutBack = true; this.cutT = 0.5; this._emit('powerCut'); }
          } else {
            const own = Math.abs(steer) > 0.3 && steer * e < 0, k = own ? 0.35 : 1;   // (a key that steers back to the centreline is no wish of its own)
            // (no engine: no nose-wheel steering. The more the nose stands off the runway the more pedal: with a fighter's 0.12 a side wind turned it off a wet runway, a kilometre away)
            const lim = gs > 20 ? (this._noThrust() ? 0.6 : own ? 0.12 : clamp(C.rud + 0.05 * (Math.abs(hdgE) - 5), C.rud, 0.6)) : 0.4;
            o.yaw = clamp(o.yaw + k * clamp(e, -lim, lim), -1, 1);
          }
        }
      }
    }
    // (cut: shut and braked until it stands and the lever has been let go. A key held down gave the power back, and the runway was left all the same)
    if (this.cutBack && this.phase === 'takeoff') {
      this.cutT = one && lever > this.lastLever ? 0.5 : this.cutT - dt;
      if (one) { o.throttle = 0; if (lever > this.lastLever || lever > 0.1) m.pendingThrottle = 0; if (gs > 0.3 && o.brake < 0.6) o.brake = 0.6; }
    }
    // ---- rotation
    this.cue = '';
    if (this.phase === 'takeoff') {
      const vr = m.vSpeeds.vr || 60;
      if (lever < 0.1 && gs < 5 && !dead) this.cue = 'thr';
      if (o.pitch < 0 && gs > 10) o.pitch = 0;  // no push on the roll (the nose wheel carries it: "wheelbarrowing")
      if (m.ias < vr - 3 * KT) {
        if (o.pitch > 0) o.pitch = 0;           // no early rotation (tail strike, a stall just after lift-off)
      } else {
        this.cue = 'rotate';
        // runway running out at rotation speed: rotate anyway
        let short = false;
        if (this.rw && m.ias > vr + 3 * KT) {
          const along = (m._pos.x - this.rw.px) * this.rw.dx + (m._pos.z - this.rw.pz) * this.rw.dz;
          short = this.rw.length - along < Math.max(600, 0.3 * this.rw.length);
        }
        if (short && !this.rotAuto) { this.rotAuto = true; this._emit('rotate'); }
        if (o.pitch > 0.15 || this.rotAuto) {
          const th = ad.theta / DEG, q = ad.q / DEG;
          o.pitch = clamp(0.25 * (this.rotPitch - th) - 0.15 * q + 0.15, 0, 1);
          if (th > this.rotPitch + 0.5) o.pitch = Math.min(o.pitch, 0);
        }
      }
    } else if (this.phase === 'rollout') {
      // idle once (ground spoilers / autobrake); wheel brakes for types without autobrake
      if (!this.idleSet) { this.idleSet = true; if (lever > 0.08) m.pendingThrottle = 0; o.throttle = 0; }
      // (the touchdown with the lever still up, as the automatic thrust left it, switched the autobrake and the ground spoilers off: both again, once it is at idle)
      if (this.landedApp && this.cat === 'airliner' && this.touchT <= 1 && lever <= 0.2 && this.lastLever > 0.2) { if (o.brake <= 0.6) m.sys.autobrake ||= m.spec.autobrake?.landing ?? 'MED'; m.sys.gsArmed = true; }
      const advancing = lever > 0.6 && lever > this.lastLever;   // touch-and-go: the player's call
      if (advancing && !dead) this.phase = 'takeoff';
      else if (dead) { if (this.touchT > 1 && gs > 0.3) o.brake = 1; }   // (a fast touchdown, and no reverser)
      else if (this.touchT > 1 && gs > 0.3) {
        // wheel brakes to a stop; harder where the runway left asks for more than that gives (a fighter stops in 1,200 m with 0.6, in 770 m with all of it)
        const own = !m.sys.autobrake || !m.fx.autobrake, rw = this.rw, left = rw ? rw.length - 60 - (m._pos.x - rw.px) * rw.dx - (m._pos.z - rw.pz) * rw.dz : Infinity, need = gs * gs / (2 * Math.max(left, 1));
        if (own || need > 2.3) o.brake = Math.max(o.brake, clamp(need / 2.6, 0.6, 1));
      }
      if (o.pitch > 0 && m.ias < (m.vSpeeds.vr || 60) - 10 * KT) o.pitch *= 0.5;
    } else if (lever < 0.1 && gs < 3 && this.gndT > 3 && !dead && this._onRunway(world)) this.cue = 'thr';
    return o;
  }

  _onRunway(world) {
    const m = this.m;
    return !!(world && world.isOnRunway && world.isOnRunway(m._pos.x, m._pos.z));
  }

  /** Lift-off → flight law (the control law blends from ground to flight): climb attitude, wings level. */
  _initialFrame(dt) {
    const m = this.m, o = this.out, C = this.C, ad = m.ad;
    const th = ad.theta / DEG, q = ad.q / DEG, phi = ad.phi / DEG, p = ad.p / DEG;
    let tt = this.climbout ? Math.min(C.climbPitch, this.rotPitch + 2) : clamp(this.theta0 / DEG, 2, 8);
    if (o.pitch < -0.3) tt -= 5;
    // stall protection before the flight law: nose down when slow
    const vMin = this._vProt();
    if (m.ias < vMin) tt -= clamp((vMin - m.ias) / KT, 0, 10);
    const kth = C.kth * (m.law === 'conventional' ? 1.4 : 1);
    o.pitch = clamp(kth * (tt - th) - C.kq * q, -1, 1);
    const rollIn = o.roll;
    o.roll = clamp(0.05 * (0 - phi) - 0.03 * p, -0.4, 0.4);
    if (Math.abs(phi) < 10 || Math.sign(rollIn) !== Math.sign(phi)) o.roll = clamp(o.roll + 0.35 * rollIn, -1, 1);
    this.cue = m.gearHandleDown && m.verticalSpeed > 1 && m.agl > 8 ? 'gearUp' : '';
    this.prot = '';
    this.gRef = ad.gamma; this.phiRef = HOLD;
  }

  _flightFrame(dt, world, lever) {
    const m = this.m, C = this.C, ad = m.ad, sys = m.sys, w = m.warnings;
    const V = Math.max(ad.V, 30), agl = m.agl, ias = m.ias, vs = m.verticalSpeed;
    let gT = 0, phiT = 0, gFloor = -Infinity, gCeil = Infinity, prot = '';
    let bankMax = C.bank * DEG;
    this.power = null; this.retard = false;
    const dead = this.dead = this._noThrust();
    if (dead) { this._glideBand(dt); this.climbout = false; } else { this.vPrev = -1; this.seaPsi = NaN; }
    // automatic approach mode: gear lowered near a runway
    if (!sys.gearHandleDown) this.manualApp = false;
    if (!this.app && !this.manualApp && sys.gearHandleDown && agl > 60 && world && world.runways && (this.rwT -= dt) <= 0) {
      this.rwT = 1;
      const rw = findApproach(world.runways, m._pos.x, m._pos.z, ad.psi, 16000);
      if (rw && landingEnds(world.runways, C.minRunway).includes(rw) && (finalClear(world, rw) || this._pastHill(world, rw))) this._startApproach(rw, 'gear');
    }
    // ---- targets when the stick is released
    this.relDelayP = 0.8; this.relDelayR = 1.5; this.levelRate = 4 * DEG; this.gSlew = 1 * DEG;
    if (this.app) {
      this._approachFrame(dt, world);
      gT = this.app.gT; phiT = this.app.phiT; bankMax = (dead ? C.bank : C.bankApp) * DEG;
      this.relDelayP = 0.5; this.relDelayR = 0.6; this.levelRate = 8 * DEG; this.gSlew = 2.5 * DEG;
    } else if (this.climbout) {
      const hT = (m._pos.y - agl) + C.safeAgl;
      gT = Math.min(C.climb * DEG, Math.asin(clamp((0.08 * (hT - m._pos.y)) / V, -0.07, 0.3)));
      this.gSlew = 1.5 * DEG;
      if (agl > C.safeAgl - 30) this.climbout = false;
    } else if (dead) {   // (level flight would only spend the speed)
      gT = this.gSlow; this.gSlew = 2.5 * DEG;
      if (!Number.isNaN(this.seaPsi)) {   // to the free water, until the player steers for two seconds
        if (this.lastRoll && (this.seaT += dt) > 2) this.seaPsi = NaN;
        else phiT = clamp(wrapPi(this.seaPsi - Math.atan2(m.velocity.x, -m.velocity.z)) * 2, -C.bank * DEG, C.bank * DEG);
      }
    }
    this.gT = gT; this.phiT = phiT;
    // ---- limits near the ground
    bankMax = Math.min(bankMax, lerp(6, C.bank, smoothstep(4, 70, agl)) * DEG);
    this.thMax = (agl < 8 && (!this.climbout || vs < 1) ? Math.min(C.pitchUp, (m.tailStrikeDeg ?? 12) - 2.5) : C.pitchUp) * DEG;
    // ---- low speed: nose down, take-off power
    const vProt = this._vProt();
    if (ias < vProt && !m.wow) {
      gCeil = Math.min(gCeil, ad.gamma + 0.5 * DEG * ((ias - vProt) / KT));
      prot = 'stall';
      if (!this.powerSet && !this.at.on && !dead && lever < this.toPower - 0.05) { this.powerSet = true; m.pendingThrottle = this.toPower; this._emit('power'); }
      if (this.at.on) this.power = this._topPower(1);
    } else if (ias > vProt + 15 * KT) this.powerSet = false;
    // ---- overspeed: nose up, less power (gear down in the climb: the gear comes up instead)
    const L = m.spec.limits;
    const vle = sys.gearHandleDown && L.vle ? L.vle : Infinity;
    const vLim = Math.min((L.vmo ?? 300) - 5 * KT, vle - 5 * KT);
    const over = Math.max(ias - vLim, (ad.M - ((L.mmo ?? 2) - 0.01)) * 650);
    if (over > 0) {
      if (vle < Infinity && ias > vle - 5 * KT && !this.app && agl > 100 && sys.gearHandleDown && !m.fx.gearNoRetract) { m.command('gear'); this._emit('gear', { down: false }); }
      else {
        gFloor = Math.max(gFloor, ad.gamma + 0.5 * DEG * (over / KT));
        prot = prot || 'overspeed';
        if (!this.overSet && !this.at.on && lever > 0.35) { this.overSet = true; m.pendingThrottle = Math.max(0.25, lever - 0.35); this._emit('overspeed'); }
      }
    } else if (over < -15 * KT) this.overSet = false;
    // ---- terrain / obstacles ahead (EGPWS look-ahead) and a sink floor near the ground
    // (as steep as it takes only with nobody at the stick for two seconds: who flies low by hand has the same limit as ever)
    const landing = sys.gearHandleDown && !this.climbout && (this.app || (vs < 0 && agl < 60)), free = this.handsT > 2;
    if (!free) this.pullT = 0;
    if (dead) {   // (a climb or a held height would end in a stall: over what is ahead only as far as the speed carries)
      this.pullSet = false;
      if (w.pullUp && !(this.app && this.app.stage === 'final')) { gFloor = Math.max(gFloor, Math.min(this.gSlow, C.pull * DEG)); prot = 'pullUp'; }
    } else if (w.pullUp) {
      this.pullKeep = 8;
      if (free && (this.pullT -= dt) <= 0) { this.pullT = 0.25; this.pullG = this._pathOver(world); }
      gFloor = Math.max(gFloor, free ? clamp(this.pullG, C.pull * DEG, C.pull * 2.5 * DEG) : C.pull * DEG);
      phiT = 0; bankMax = Math.min(bankMax, 15 * DEG); this.relR = Math.max(this.relR, this.relDelayR);
      prot = 'pullUp';
      if (!this.pullSet && !this.at.on && lever < 0.85) { this.pullSet = true; m.pendingThrottle = Math.max(lever, Math.min(this.toPower, 0.9)); this._emit('pullUp'); }
    } else {
      this.pullSet = false;
      if (this.pullKeep > 0 && !this.app) {   // the stick released after the warning: on over what is still ahead, level only behind it (8 s at least)
        this.pullKeep -= dt;
        if (free) {
          if ((this.pullT -= dt) <= 0) { this.pullT = 0.25; this.pullG = this._pathOver(world); }
          this.gT = Math.max(this.gT, Math.min(this.pullG, C.pull * 2.5 * DEG));
          if (this.pullG > 2 * DEG) this.pullKeep = Math.max(this.pullKeep, 2);
        }
      }
      if (!landing && agl < 300) {
        const vsMin = -agl / 8;                      // at least 8 s from the ground at the present sink
        gFloor = Math.max(gFloor, Math.asin(clamp(vsMin / V, -0.5, 0)));
        if (agl < 60) gFloor = Math.max(gFloor, 0);
        if (vs < vsMin - 1) prot = prot || 'terrain';
      }
    }
    // ---- gear down near the ground: sink rate limited, down to the touchdown (assisted flare) + thrust retard
    // (on the assisted approach's short final the height is taken above the runway, not above the terrain or the water
    // before it: no early flare over a rise, no dip at the threshold; without engines the runway's own height once over it: a long float
    // over a falling runway spends the last of the speed)
    // Over the runway itself (along counts to the aim point, 300 m in) both the height and the sink count from its surface: one that falls away by 0.8 % sinks at 0.6 m/s itself, all that the
    // flare leaves (an airliner floated 1.4 km along İstanbul's 35R); one that rises is met that much harder.
    const onRw = this.app ? this.app.stage === 'final' && this.app.along < 300 : agl < 60 && this._overRunwayArea(world);
    const hFlare = !onRw && this.app && this.app.stage === 'final' && this.app.along < 2500 && !(dead && this.app.along < 300) ? Math.max(0, m._pos.y - m.gearHeight - this.app.rw.elevation) : agl;
    if ((sys.gearHandleDown || dead) && hFlare < (dead ? 200 : 60)) {
      this.rise = onRw ? this._riseAhead(world) : 0;
      const vsMin = this.rise + (dead && hFlare > 30 ? -Math.sqrt(C.sinkMax * C.sinkMax + 2 * C.pullA * (hFlare - 30)) : -Math.min(C.sinkMin + hFlare * 0.18, Math.max(C.sinkMin, hFlare / 3.5), C.sinkMax));
      gFloor = Math.max(gFloor, Math.asin(clamp(vsMin / V, -0.5, 0)));
      if (hFlare < C.retard && vs < 0 && !this.climbout && (this.app || this._overRunwayArea(world))) { this.retard = true; this.power = 0; }
      if (vs < vsMin - 0.5) prot = prot || 'sink';
    }
    // ---- AoA protection: the load factor the wing gives below the stall (all types; the F-22 law allows post-stall)
    const lp = m.lp, st = m.fcs.st;
    let aSafe = Math.min(lp.alphaStall - 2 * DEG, (m.spec.fcs.alphaLimit ?? 99) * DEG);
    if (st.alphaProtA > 0) aSafe = Math.min(aSafe, st.alphaProtA);
    this.nAlpha = Math.max(m.nForAlpha(aSafe), 0.2);
    // bank protection flag (the player holds the stick into the limit)
    if (!prot && Math.abs(ad.phi) > bankMax - 2 * DEG && Math.abs(this.lastRoll || 0) > 0.3) prot = 'bank';
    // gliding to a runway: the stick moves the path only near the planned one (a dive or a climb now is a landing short of it)
    if (dead && this.app && agl > 60) {
      gFloor = Math.max(gFloor, Math.min(gT, this.gFast) - 2 * DEG);
      gCeil = Math.min(gCeil, Math.max(gT, this.gSlow) + 1.5 * DEG);
    }
    this.gFloor = gFloor; this.gCeil = gCeil; this.bankMax = bankMax;
    // prot shown for a moment at least (no flicker)
    if (prot) { this.prot = prot; this.protT = 1; } else if ((this.protT -= dt) <= 0) this.prot = '';
    // cues
    this.cue = '';
    if (sys.gearHandleDown && !this.app && this.airT < 90 && vs > 1 && agl > 8 && agl < 600 && !landing) this.cue = 'gearUp';
    else if (!this.app && !this.climbout && !sys.gearHandleDown && this.airT > 45 && world && world.runways) this.cue = 'approach';
  }

  /** Lowest speed the protections allow: 1.15 VS1g of the present configuration + 3 kt (≈ V2 after take-off); for an
   *  aircraft that flies its approach closer to the stall than that (F-4E: spec.vlsFactor 1.10), 4 % below its VLS. */
  _vProt() {
    const vs1g = this.m.vSpeeds.vs1g || 40;
    return vs1g * Math.min(1.15, (this.m.spec.vlsFactor ?? 1.2) - 0.04) + 3 * KT;
  }

  /**
   * On the final of an end with a hill before it (finalClear), flown by hand, the hill behind: the approach goes straight in. An airliner
   * that is too high or too fast over it does not stop on those 2.3 km (height over the glide path + the speed over VLS as height).
   */
  _pastHill(world, rw) {
    const m = this.m, g = approachGeometry(rw, m._pos.x, m._pos.z, this.geo), vls = m.vSpeeds.vls;
    return g.along > Math.max(this.C.gate * 0.6, 2500) && Math.abs(g.lateral) < 300 && Math.abs(wrapPi(Math.atan2(m.velocity.x, -m.velocity.z) - rw.course)) < 30 * DEG
      && (this.cat === 'fighter' || m._pos.y - g.gsAlt + (m.ias * m.ias - vls * vls) / (2 * G0) < 60) && finalClear(world, rw, Math.min(g.along, 10000));
  }

  /** The path (rad) that leads over the ground and the roofs of the next 20 s straight on, 60 m above them (the gear down: no more than it is high now, it may be landing). */
  _pathOver(world) {
    const { _pos: p, velocity: v } = this.m, gs = Math.max(Math.hypot(v.x, v.z), 30), h = this.m.sys.gearHandleDown ? clamp(this.m.agl, 0, 60) : 60;
    let up = 0;
    for (let s = 1; world && s <= 20; s++) up = Math.max(up, Math.atan2(topAt(world, p.x + v.x * s, p.z + v.z * s) + Math.min(10 * s, h) - p.y, gs * s));
    return up;
  }

  /** The autopilot is on its way down to (or at) a height that is 40 m above all that stands on the next 20 s: the warning is about the way down, which ends there. */
  _levelsOff(world) {
    const { _pos: p, velocity: v, autopilot: A } = this.m;
    if (!world || p.y < A.altitude - 10) return false;
    for (let s = 0; s <= 20; s++) if (topAt(world, p.x + v.x * s, p.z + v.z * s) + 40 > A.altitude) return false;
    return true;
  }

  /** Vertical speed (m/s) of the runway's surface along the next second of the way; before its end the last one. */
  _riseAhead(world) {
    const { _pos: p, velocity: v } = this.m, x = p.x + v.x, z = p.z + v.z, most = 0.03 * Math.hypot(v.x, v.z);
    return world && world.isOnRunway && world.isOnRunway(p.x, p.z) && world.isOnRunway(x, z) ? clamp(world.getGroundHeight(x, z) - world.getGroundHeight(p.x, p.z), -most, most) : this.rise;
  }

  _overRunwayArea(world) {
    const m = this.m;
    if (world && world.isOnRunway && world.isOnRunway(m._pos.x + m.velocity.x * 2, m._pos.z + m.velocity.z * 2)) return true;
    if (this.app) return true;
    return false;
  }

  /** The track to fly at `lateral` m beside the final (turns of radius R), `along` m before the threshold: in onto it, or outbound two radii to the
   *  side a.side; FAR away, both to a point before the gate. */
  _trackAt(lateral, R, along) {
    const { rw, side, gateDist } = this.app;
    const L = Math.abs(lateral);
    if (L > FAR.from) {   // (where it begins: the track that stage flies nearer in, so that nothing jumps)
      const way = Math.atan2(L, along - gateDist - FAR.aim), near = side ? Math.PI - (60 * DEG) * (2 / Math.PI) * Math.atan(L / R - 2) : (60 * DEG) * (2 / Math.PI) * Math.atan((2 * L) / R);
      return rw.course - Math.sign(lateral) * (near + (side ? way - near : Math.max(0, way - near)) * Math.min(1, (L - FAR.from) / (FAR.full - FAR.from)));
    }
    return !side ? rw.course - (60 * DEG) * (2 / Math.PI) * Math.atan((2 * lateral) / R)
      : rw.course + Math.PI + (60 * DEG) * (2 / Math.PI) * Math.atan((lateral - side * 2 * R) / R);
  }

  /**
   * The highest ground or roof on the next `far` metres of the way as it is going to be flown (_trackAt, the bank no more than `lim` rad):
   * five lines 45 m apart, a point every 100 m on each, in between on every second.
   */
  _topAhead(world, track, R, lim, far = 6000) {
    const m = this.m, a = this.app, rw = a.rw, V = Math.max(m.ad.V, 30), side = 45, step = 50, roll = Math.min(1, 0.8 * step / V);
    let x = m._pos.x, z = m._pos.z, k = track, phi = m.ad.phi, top = 0;
    for (let i = 0; i * step <= far; i++) {
      const sx = Math.sin(k), sz = -Math.cos(k);
      for (let e = i % 2 ? -side : -2 * side; e <= 2 * side; e += 2 * side) top = Math.max(top, topAt(world, x - sz * e, z + sx * e));
      let err = wrapPi(this._trackAt((x - rw.x) * -rw.dz + (z - rw.z) * rw.dx, R, a.along - (x - m._pos.x) * rw.dx - (z - m._pos.z) * rw.dz) - k);
      if (a.round && Math.abs(err) > 90 * DEG && Math.sign(err) !== a.round) err = a.round * (2 * Math.PI - Math.abs(err));
      phi += (clamp(err * 2, -lim, lim) - phi) * roll;
      k += G0 * Math.tan(phi) / (V * V) * step;
      x += sx * step; z += sz * step;
    }
    return top;
  }

  /**
   * Metres of height more than the way in still takes away: to the gate (the turn back included when it flies out; the last 750 m at the ordinary
   * sink), on the final by the 4 m/s it has beside the glide path (150 m of them are let pass).
   */
  _tooMuch(g, R, gsp, gateMin) {
    const a = this.app, C = this.C, y = this.m._pos.y;
    if (a.stage === 'final') return y - g.gsAlt - 4 * g.along / gsp + 150;
    const way = Math.max(0, g.along + (a.stage === 'out' ? 2.5 * R : 0.55 * Math.abs(g.lateral)) - gateMin), t = 0.9 * way / gsp, low = 750 / C.down;
    return y - a.rw.elevation - (a.gateDist + AIM) * a.rw.gsTan - Math.max(t < low ? t * C.down : 750 + (t - low) * C.downHigh, way * a.rw.gsTan);
  }

  /** Approach guidance (per frame): stage, lateral / vertical targets, speed target, configuration. */
  _approachFrame(dt, world) {
    const m = this.m, a = this.app, C = this.C, ad = m.ad, rw = a.rw;
    a.t += dt;
    const g = approachGeometry(rw, m._pos.x, m._pos.z, this.geo);
    const V = Math.max(ad.V, 30), y = m._pos.y;
    const vx = m.velocity.x, vz = m.velocity.z, gsp = Math.max(Math.hypot(vx, vz), 30);
    const track = Math.hypot(vx, vz) > 20 ? Math.atan2(vx, -vz) : ad.psi;
    a.along = g.along; a.lateral = g.lateral; a.dist = Math.hypot(g.distThreshold, g.lateral);
    // Lateral path, three stages. 'in': intercept the extended centreline (vector field: up to 60° toward it, the angle
    // shrinking with the offset over one turn radius); 'out': too close / behind / crossing at a steep angle: fly outbound
    // two turn radii to the side, then turn back in (a U-turn onto the centreline); 'final': localizer + glide path.
    const dead = this.dead, bank = dead ? C.bank : C.bankApp, R = clamp((V * V) / (G0 * Math.tan(bank * DEG)), 800, 4000);
    // join: from there on the way in, 60° at most, still reaches the final before the gate (with the way along it alone it came in 14 km beside it, met
    // it behind the runway, and flew out again)
    const gateMin = Math.max(a.gateDist * 0.6, 2500), off = Math.max(0, Math.abs(g.lateral) - 2 * R), join = gateMin + 0.62 * off + Math.min(off, R);
    a.far = Math.abs(g.lateral) > FAR.from;
    const trkRel = wrapPi(track - rw.course);                     // 0 = flying the final's direction
    if (dead) this._glidePlan(dt, g, R, trkRel);
    else if (a.stage === 'gate') a.stage = g.along > join && (Math.cos(trkRel) > 0.2 || g.along > join + 2 * R) ? 'in' : 'out';
    if (dead) { /* (_glidePlan) */ } else if (a.stage === 'in') {
      // (a far field of a mission: on the final only where the hills in the glide path are known, finalClear; before that along it, over them)
      if (Math.abs(g.lateral) < 300 && Math.abs(trkRel) < 30 * DEG && g.along > 1500 && !(a.own && g.along > OWN.final)) a.stage = 'final';
      else if (g.along < gateMin * 0.7 && (Math.abs(g.lateral) > 400 || Math.abs(trkRel) > 50 * DEG)) a.stage = 'out';
    } else if (a.stage === 'out') {
      if (g.along > join + R && (Math.abs(g.lateral) > 1.2 * R || !a.high && Math.cos(trkRel) > 0) && (!a.high || g.along > HIGH.far || g.along > HIGH.near && this._tooMuch(g, R, gsp, gateMin) <= 0)) { a.stage = 'in'; a.high = false; }
    } else if (a.stage === 'final') {
      // not stabilised low on the final (far off the centreline / crossing it), or past the threshold in the air: go around
      // (further out than 2,500 m there is room to get there: low and beside the final it said "pas geçiliyor" up to a hundred times, joining again at once)
      const unstable = g.along < 2500 && ((m.agl < 90 && g.along > 300 && (Math.abs(g.lateral) > 90 || Math.abs(trkRel) > 25 * DEG))
        || (m.agl < 45 && m.agl > 8 && Math.abs(g.lateral) > rw.width / 2 + 15));   // would touch down beside the runway
      if (unstable || (g.along < -300 && m.agl > 30)) {
        a.stage = 'out'; a.goAround = true; this._emit('goAround');
        // (_pastHill: the way round onto this end again would come down through the hill)
        const other = finalClear(world, rw) ? null : pickRunway(world.runways, m._pos.x, m._pos.z, track, { gate: C.gate, minLength: C.minRunway, world });
        if (other) { a.rw = other; a.name = other.name; a.stage = 'gate'; }
      }
    }
    // (over the runway at 3 km "pas geçiliyor" came, and once more round: 40 of 40 from 4 – 10 km up)
    if (!dead && (a.stage === 'in' || a.stage === 'final' && g.along > gateMin) && g.along < HIGH.near && this._tooMuch(g, R, gsp, gateMin) > HIGH.from) { a.stage = 'out'; a.high = true; }
    let trackCmd;
    if (a.stage === 'final') {
      // (joined 5 or 6 km out the last metres beside the centreline take most of what is left: with 22 s the wheels came down up to 12 m beside it)
      const vLatDes = clamp(-g.lateral / (dead ? 11 : 14), -gsp * 0.5, gsp * 0.5);
      trackCmd = rw.course + Math.asin(clamp(vLatDes / gsp, -0.5, 0.5));
      if (dead) trackCmd += this._glideWeave(g);
    } else if (dead) trackCmd = track + a.turn;
    else {
      a.side = a.stage === 'in' ? 0 : a.side || (g.lateral >= 0 ? 1 : -1);
      trackCmd = this._trackAt(g.lateral, R, g.along);
    }
    if (a.stage !== 'out') a.side = 0;
    a.trackCmd = trackCmd;
    let trkErr = wrapPi(trackCmd - track);
    // a turn of more than ~100° goes toward the centreline (a U-turn onto it, not away from it); the side is picked once: straight
    // across the final it changed with every degree, and the wings rocked there until the centreline
    if (dead && a.stage !== 'final') trkErr = a.turn;
    else if (a.stage !== 'final' && Math.abs(trkErr) > (a.round ? 90 : 100) * DEG && (a.round || Math.abs(g.lateral) > 50)) {
      if (!a.round) a.round = -Math.sign(g.lateral) * Math.sign(Math.cos(trkRel) || -1);
      if (Math.sign(trkErr) !== a.round) trkErr = a.round * (2 * Math.PI - Math.abs(trkErr));
    } else a.round = 0;
    const lim = (m.agl < 60 ? 10 : bank) * DEG;
    // a fighter flying straight on one engine leans a degree or two (the FBW holds the live engine with the rudder): the bank its track
    // does not turn with is measured, and is the zero of the bank command. Without it the path settled 11-28 m beside the centreline.
    const turn = dt > 0 && Number.isFinite(a.trk0) ? wrapPi(track - a.trk0) / dt : 0;
    a.trk0 = track;
    a.bankT = m.fx.thrustYawComp && !dead ? clamp(a.bankT + (ad.phi - Math.atan((gsp * turn) / G0) - a.bankT) * Math.min(1, dt / 5), -4 * DEG, 4 * DEG) : 0;
    a.phiT = clamp(trkErr * 2.0 + a.bankT, -lim, lim);
    a.dir = Math.abs(trkErr) > (!dead ? 6 : a.dir ? 3 : 9) * DEG ? Math.sign(trkErr) : 0;   // where the path is: sola / sağa (gliding it wanders: the words need to stand still)
    const dPhi = a.phiT - ad.phi;
    a.cueRoll = Math.abs(dPhi) > 6 * DEG ? Math.sign(dPhi) : 0;                   // flight director: stick left / right
    // vertical: the gate altitude until the final, then the end's glide path (rw.gsTan: 3° unless the data gives
    // `glideslope`; from below: level until it is intercepted)
    if (dead) { this._glideDown(dt, g, world); return; }
    let vsCmd;
    const nominal = gsp * rw.gsTan;
    if (a.stage === 'final') {
      a.gsAlt = g.gsAlt; a.vert = y - g.gsAlt;
      vsCmd = -nominal + clamp((g.gsAlt - y) * 0.15, -4, nominal + 1);
      // low, far out: over the hills and the roofs before the runway as on the way in (level at 100 m an A320 met Siirt's ridge 4 km before the 24)
      if (g.along > 2500 && y < g.gsAlt - 30) {
        if ((a.lookT -= dt) <= 0) { a.lookT = 0.5; a.top = Math.max(this._topAhead(world, track, R, bank * DEG, Math.min(6000, g.along - 1500)), a.top - 15); }
        vsCmd = Math.max(vsCmd, clamp((Math.min(g.gsAlt, a.top + 100) - y) * 0.08, 0, 10));
      }
    } else {
      // the gate altitude; inside the gate the glide path's height (the final then starts on it), never below 150 m
      // (250 m outbound); and 150 m over the ground and the roofs ahead
      const gateAlt = rw.elevation + (a.gateDist + AIM) * rw.gsTan;
      let altT = Math.max(Math.min(gateAlt, g.gsAlt), rw.elevation + (a.stage === 'out' ? 250 : 150));
      if (a.goAround) altT = Math.max(altT, gateAlt + 150);
      if ((a.lookT -= dt) <= 0) { a.lookT = 0.5; a.top = Math.max(this._topAhead(world, track, R, bank * DEG, a.own ? clamp(a.dist, 6000, OWN.look) : 6000), a.top - 15); }
      altT = Math.max(altT, a.top + 150);
      if (a.own) altT = Math.max(altT, Math.min(y, gateAlt + (a.dist - OWN.near) * rw.gsTan));   // (a mission's own field may be far away: down only when 3° lead to it)
      a.gsAlt = altT; a.vert = y - altT;
      const climb = Math.max(a.own ? OWN.climb[this.cat] : 6, altT === a.top + 150 ? 10 : 6);   // (over what is ahead: as fast as in a go-around)
      vsCmd = clamp((altT - y) * 0.08, -C.down - (C.downHigh - C.down) * clamp((y - altT - 500) / 500, 0, 1), a.goAround ? 10 : climb);   // (far above it: down faster)
      if (a.goAround && y > altT - 30) a.goAround = false;
    }
    a.glide = a.vert > 30 ? 1 : a.vert < -30 ? -1 : 0;                           // yüksek / alçak
    a.gT = Math.asin(clamp(vsCmd / V, -0.2, 0.2));
    const dG = a.gT - ad.gamma;
    a.cuePitch = Math.abs(dG) > 1.5 * DEG ? -Math.sign(dG) : 0;                    // flight director: 1 = nose down
    this._approachConfig(dt, g);
  }

  /**
   * Engines out: the shortest way (turn, straight, turn, radius r) from here onto the final, d metres before the aim point.
   * In the runway's frame: x along the final, y to its right, heading psi from it. → metres, the first turn (rad, right +) in this.turn1.
   */
  _glideWay(x, y, psi, r, d) {
    let best = Infinity;
    for (let k = 0; k < 4; k++) {
      const s1 = k & 1 ? -1 : 1, s2 = k & 2 ? -1 : 1;               // (first, last turn: right 1, left -1)
      const dx = -d - (x - s1 * r * Math.sin(psi)), dy = s2 * r - (y + s1 * r * Math.cos(psi)), D = Math.hypot(dx, dy);
      let phi = Math.atan2(dy, dx), S = D;
      if (s1 !== s2) {
        if (D < 2 * r) continue;
        phi += s1 * Math.asin(2 * r / D); S = Math.sqrt(D * D - 4 * r * r);
      }
      const t1 = arc(s1 * (phi - psi)), arcs = r * (t1 + arc(-s2 * phi)), len = S + arcs;
      if (len < best) { best = len; this.turn1 = s1 * t1; this.arcs = arcs; }
    }
    return best;
  }

  /** Engines out: the height the way onto a final of d metres and down it needs: clean to the final (a turn costs a quarter more), then with the gear. */
  _glideNeed(x, y, psi, r, d) {
    const l = this._glideWay(x, y, psi, r, d);
    return (l + 0.25 * this.arcs) * Math.tan(this.gWay) + (d - this.C.aimG) * Math.tan(this.gGear);
  }

  /**
   * Engines out: how to use up the height h over the runway: straight on for this.fitS metres first, then onto a final of this.fitD.
   * `keep`: the height kept back when the final is made longer.
   * → the height left over, negative when it is missing.
   */
  _glideFit(x, y, psi, r, h, keep) {
    const slope = Math.tan(this.gWay), cx = Math.cos(psi), sy = Math.sin(psi);
    let best = Infinity, left = 0;
    this.fitD = 1800; this.fitS = 0;
    for (let s = 0; s < 12500; s += 1500) for (let d = 1800; d < 9100; d += 900) {
      const over = h - 20 - s * slope - this._glideNeed(x + s * cx, y + s * sy, psi, r, d);
      const cost = over < 0 ? 1e6 - over + 1e6 * s : over + 0.012 * s;          // (nothing fits: the least missing)
      if (cost < best) { best = cost; left = over; this.fitD = d; this.fitS = s; }
    }
    // (between two of the grid's finals: the longest the height still allows)
    if (best < 1e6) for (let k = 450; k > 40; k /= 2) {
      const over = h - keep - this.fitS * slope - this._glideNeed(x + this.fitS * cx, y + this.fitS * sy, psi, r, this.fitD + k);
      if (over >= 0 && over < left) { this.fitD += k; left = over; }
    }
    return left;
  }

  /** Engines out: the stage, the turn to fly now (a.turn, rad), the angle down (a.need, rad) and the height to spare (a.spare, m). */
  _glidePlan(dt, g, R, trkRel) {
    const m = this.m, a = this.app, C = this.C, h0 = m._pos.y - m.gearHeight - a.rw.elevation, h = h0 + this.hSpeed, tanG = Math.tan(this.gGear);
    const r = 1.1 * R, round = 2.6 * Math.PI * r * Math.tan(this.gClean);   // (a full circle's height)
    const way = Math.max(g.along - C.aimG, 50);
    if (a.stage === 'gate' || a.stage === 'out') a.stage = m.agl < 120 && g.along < 60 && Math.abs(g.lateral) < 100 && Math.abs(trkRel) < 35 * DEG ? 'final' : 'in';   // (over the runway: straight ahead)
    if (a.stage === 'in' && !a.ahead && !a.swing && Math.abs(g.lateral) < 300 && Math.abs(trkRel) < 30 * DEG && g.along > 800 && h <= way * tanG + round) a.stage = 'final';
    if (a.stage === 'final' && g.along > 0 && h > way * tanG + 1.2 * round) { a.stage = 'in'; a.finalD = 0; }   // (far too high: around first)
    // an airliner far too high for the S-turns of _glideWeave, with room for a wide one: off to a side first
    if (a.stage === 'final' && C.sTurn && g.along > 1800 + 3 * r && h - way * tanG > 250) { a.stage = 'in'; a.swing = g.lateral >= 0 ? -1 : 1; a.swung = true; }
    if (a.stage !== 'in') {
      a.turn = 0; a.way = way; a.need = Math.atan2(h0, way); a.spare = h - way * tanG;
      return;
    }
    const x = -g.along, y = g.lateral;
    if (a.swing) {   // (away until the way back uses the height, all but 100 m: the turns take more than planned)
      const over = h - 100 - this._glideNeed(x, y, trkRel, r, 1800);
      if (over > 0 && Math.abs(trkRel) < 150 * DEG) {
        a.turn = a.swing * 90 * DEG; a.way = way; a.spare = over; a.need = m.sys.gearHandleDown ? this.gGear : this.gClean;
        return;
      }
      a.swing = 0; a.finalD = 1800; a.planT = 1; a.ahead = false; a.l = NaN;
    }
    // once a second: straight on until the height fits, then onto a final as long as it allows
    if (!(a.finalD > 0) || (a.planT -= dt) <= 0) {
      a.planT = 1; this._glideFit(x, y, trkRel, r, h, a.swung ? 100 : 20);
      a.finalD = this.fitD; a.ahead = this.fitS > 0;
    }
    // (late into the last turn by a little, and no height for a circle: tighter, not once around)
    let d = a.finalD, l = this._glideWay(x, y, trkRel, r, d);
    if (l > a.l + 3 * r && h - (d - C.aimG) * tanG < (l + 0.25 * this.arcs) * Math.tan(this.gWay)) {
      const far = a.l + 3 * r;
      l = this._glideWay(x, y, trkRel, 0.8 * r, d);
      if (l > far) { d = Math.max(900, d - 1200); l = this._glideWay(x, y, trkRel, 0.8 * r, d); }
      if (l > far && d > 900 && C.sTurn) { d = 900; l = this._glideWay(x, y, trkRel, 0.8 * r, d); }
      if (l > far && g.along > 1000 && Math.cos(trkRel) > (C.sTurn ? -0.35 : 0.2) && Math.abs(g.lateral) < (C.sTurn ? 1.3 : 1) * r) {   // (still around: onto the final from here)
        a.stage = 'final'; a.turn = 0; a.l = a.way = way; a.need = Math.atan2(h0, way); a.spare = h - way * tanG;
        return;
      }
    }
    a.l = l;
    const hf = (d - C.aimG) * tanG;                                // (the height the final starts with)
    a.way = l + d - C.aimG; a.need = a.ahead ? (m.sys.gearHandleDown ? this.gGear : this.gClean) : Math.atan2(h0 - hf, Math.max(l, 50)); a.spare = h - hf - (l + 0.25 * this.arcs) * Math.tan(this.gWay);
    a.turn = a.ahead ? 0 : clamp(this.turn1, -90 * DEG, 90 * DEG);
  }

  /**
   * Engines out, on the final with height to spare: S-turns over the centreline, as steep as the way left must get longer.
   * → the angle off the centreline (rad, right +), 0: straight in.
   */
  _glideWeave(g) {
    const a = this.app;
    if (g.along < 4500 || a.spare < 30 || !this.C.sTurn) { a.weave = 0; return 0; }
    if (!a.weave) a.weave = g.lateral >= 0 ? -1 : 1;
    else if (g.lateral * a.weave > 300) a.weave = -a.weave;
    return a.weave * Math.min(45 * DEG, Math.acos(1 / (1 + a.spare / (Math.tan(this.gGear) * (g.along - 2700)))));
  }

  /** Engines out: down to the runway on the speed alone; what is too much goes into the gear and the speedbrake. */
  _glideDown(dt, g, world) {
    const m = this.m, a = this.app, C = this.C, sys = m.sys, h = m._pos.y - m.gearHeight - a.rw.elevation;
    a.gsAlt = m._pos.y; a.vert += (a.spare - a.vert) * Math.min(1, dt / 2); a.goAround = false;   // (what the screen calls high or low: the height to spare for the way planned)
    a.glide = a.vert > (a.glide > 0 ? 20 : 45) ? 1 : a.vert < (a.glide < 0 ? -20 : -45) ? -1 : 0;
    a.gT = clamp(-a.need, this.gFast, this.gSlow);
    const dG = a.gT - m.ad.gamma;
    a.cuePitch = Math.abs(dG) > 1.5 * DEG ? -Math.sign(dG) : 0;
    this.at.tgt = this.vGlide;
    // gear: when the height pays for its drag, at the latest while there is time to extend it; up over water short of the runway
    if (!sys.gearHandleDown && !a.gearSet && m.ias < (m.spec.limits.vle ?? 999) - 5 * KT) {
      const pays = a.stage === 'final' ? a.spare > 0 && a.way < 11000
        : !a.ahead && a.l < 6000 && a.spare > (a.l + 0.25 * this.arcs) * (Math.tan(this.gGear) - Math.tan(1.05 * this.gClean));
      const reach = a.stage === 'final' && h + this.hSpeed > g.along * Math.tan(this.gClean);
      if (pays || (h < C.gearH && (reach || !(world && world.isWater && world.isWater(m._pos.x, m._pos.z))))) {
        a.gearSet = true; m.command('gear'); this._emit('gear', { down: true });
      }
    }
    // the handle is down and the legs do not move (no hydraulics): the alternate extension, once
    if (sys.gearHandleDown && sys.gear < 0.98 && !a.gearAlt) {
      a.gearT = sys.gear === a.gearPos ? a.gearT + dt : 0; a.gearPos = sys.gear;
      if (a.gearT > 1.5) { a.gearAlt = true; m.command('gearAlternate'); }
    }
    const fast = m.ias > this.vGlide - 2 * KT && a.spare > (a.stage === 'final' ? 40 : 0.02 * a.way + 80) && m.agl > 120;
    if (!a.sb && !sys.speedbrakeCmd && fast) { a.sb = true; m.command('speedbrake'); this._emit('speedbrake', { on: true }); }
    else if (a.sb && sys.speedbrakeCmd && (m.ias < this.vGlide - 10 * KT || a.spare < 10 || m.agl < 100)) { a.sb = false; m.command('speedbrake'); }
  }

  /** Engines out over the sea: the heading (rad) nearest to the present one on which the glide ends on free water, after a turn of radius r; NaN: none. */
  _seaWay(world, r) {
    const p = this.m._pos, psi = this.m.ad.psi, H = p.y + this.hSpeed, sx = Math.sin(psi), cx = Math.cos(psi);
    for (let k = 0; k <= 10; k++) {
      const d = k * 15 * DEG, h = H - r * d * Math.tan(1.25 * this.gClean), f = r * Math.sin(d), q = r * (1 - Math.cos(d));
      if (k && h < 150) break;
      if (this._seaAhead(world, p.x + sx * f + cx * q, p.z - cx * f + sx * q, psi + d, h)) return psi + d;
      if (k && this._seaAhead(world, p.x + sx * f - cx * q, p.z - cx * f - sx * q, psi - d, h)) return psi - d;
    }
    return NaN;
  }

  /**
   * Engines out: a glide of h metres straight on from (x0, z0) on psi ends on the water, with nothing in its way before (it floats 500 – 1,700 m farther than its
   * angle says). A point every 25 m of the last 6 km; every 400 m first, then between them: a way that is closed says so within a few points (one after the other,
   * the look at up to 21 ways in the frame of the press was a long one).
   */
  _seaAhead(world, x0, z0, psi, h) {
    const sx = Math.sin(psi), sz = -Math.cos(psi), s = h / Math.tan(this.gClean), d0 = Math.max(s - 4000, 0);
    if (!world.isWater(x0, z0)) return false;
    for (let b = 16; b >= 1; b /= 2) for (let i = b === 16 ? 0 : b, d; (d = d0 + 25 * i) <= s + 2000; i += b === 16 ? 16 : 2 * b) {
      const x = x0 + sx * d, z = z0 + sz * d, y = Math.max((s + 300 - d) * 0.06, 4);
      if ((d > s + 600 && !world.isWater(x, z)) || topAt(world, x, z) > y || (b > 1 && world.hitTest && world.hitTest(x, y, z, 80))) return false;   // (every 50 m, 76 m to each side: the wings, pylons between the points, and a way that is not quite the planned one)
    }
    return true;
  }

  /** Engines out: the runway end the height fits best: enough for it, and no more than a longer way takes; long enough to stop on. The nearer of two alike. */
  _pickGlide(runways, world) {
    if (this.vPrev < 0) this._glideBand(1);
    const m = this.m, C = this.C, V = Math.max(m.ad.V, 30), r = 1.1 * clamp((V * V) / (G0 * Math.tan(C.bank * DEG)), 800, 4000);
    // just after the lift-off: the runway still below, straight ahead
    const under = m.agl < 120 ? runwayUnder(runways, m._pos.x, m._pos.z, m.ad.psi) : null;
    if (under) return under;
    const g = {};
    let best = null, bestScore = -Infinity;
    for (const e of landingEnds(runways, C.minRunway)) {
      approachGeometry(e, m._pos.x, m._pos.z, g);
      const psi = wrapPi(m.ad.psi - e.course), h = m._pos.y - m.gearHeight - e.elevation + this.hSpeed;
      const aligned = g.along > 1800 && Math.abs(g.lateral) < 300 && Math.abs(psi) < 30 * DEG;
      const left = aligned ? h - (g.along - C.aimG) * Math.tan(this.gGear) : this._glideFit(-g.along, g.lateral, psi, r, h, 20), way = Math.hypot(g.along, g.lateral);
      const score = -way - (left < 0 ? -20 * left : 10 * Math.max(0, left - (aligned ? 0.05 * way : 100))) - 10 * Math.max(0, C.stopLen - (e.length - (e.displaced || 0)));
      if (score > bestScore) { bestScore = score; best = e; }
    }
    // an airliner over the sea and no runway in reach, its turns flown at the glide's speed: down onto the water, the gear up, straight on
    // or turned to where the sea is free (short of a runway it would touch the water or the shore with the gear on its way: 30 s without engines)
    if (C.sTurn && best && world.isWater && world.isWater(m._pos.x, m._pos.z)) {
      approachGeometry(best, m._pos.x, m._pos.z, g);
      const k = Math.min(1, this.vGlide / m.ias);
      if (this._glideFit(-g.along, g.lateral, wrapPi(m.ad.psi - best.course), r * k * k, m._pos.y - m.gearHeight - best.elevation + this.hSpeed, 20) < -20) {
        this.seaPsi = this._seaWay(world, r * k * k);
        if (!Number.isNaN(this.seaPsi)) return null;
      }
    }
    return best;
  }

  /** Approach speed (auto thrust target) and the configuration: gear, flaps one detent at a time, speedbrake. */
  _approachConfig(dt, g) {
    const m = this.m, a = this.app, C = this.C, sys = m.sys;
    const dThr = a.far ? Infinity : a.own ? Math.max(g.distThreshold, Math.abs(g.lateral) - OWN.beside) : g.distThreshold;   // (abeam of a far field is not close to it)
    const final = a.stage === 'final' && dThr < 20000;   // (joined 60 km out it flew all of them slowly, the flaps out)
    // speed
    const v = m.vSpeeds;
    let tgt;
    if (sys.gearHandleDown && sys.flapIndex >= (m.spec.landingFlapIndex ?? 0)) tgt = (v.vapp || v.vls + 5 * KT) + 5 * KT;
    else if (this.cat === 'fighter') tgt = sys.gearHandleDown ? (v.vapp || 70) + 10 * KT : Math.min(C.appKt * KT, (m.spec.limits.vle ?? 999) - 25 * KT);
    else tgt = Math.max((v.vls || 60) + 12 * KT, (v.vapp || 60) + 5 * KT);
    if (!final && !sys.gearHandleDown) tgt = Math.max(tgt, Math.min(C.appKt * KT, (v.vls || 60) + 50 * KT, (m.spec.limits.vle ?? 999) - 25 * KT));
    if (a.stage === 'final') this.at.bias = Math.min(this.at.bias || 0, m.agl < 100 ? 0 : 10 * KT);   // no fast finals
    tgt += this.at.bias || 0;
    this.at.tgt = clamp(tgt, (v.vls || 50) + 2 * KT, (m.spec.limits.vmo ?? 300) - 10 * KT);
    // configuration: gear, flaps (one detent at a time, below the next VFE), speedbrake when too fast
    // with the autopilot on, at its own height and speed: no speedbrake for its thrust to work against (it never came in again), and no gear
    // or flaps far above the glide path (nearer they start its own approach)
    if (m.autopilot.on) {
      if (a.sb) { a.sb = false; if (sys.speedbrakeCmd) m.command('speedbrake'); }
      if (m._pos.y - g.gsAlt > 1000) return;
    }
    if (!sys.gearHandleDown && !a.gearSet && (a.stage === 'final' || dThr < 8000) && dThr < 12000 && m.ias < ((m.spec.limits.vle ?? 999) - 5 * KT)) {
      a.gearSet = true; m.command('gear'); this._emit('gear', { down: true });
    }
    if (this.cat === 'airliner' && (a.cfgT -= dt) <= 0) {
      const det = m.spec.flapDetents, k = sys.flapIndex, kL = m.spec.landingFlapIndex ?? det.length - 1;
      if (k < kL && (final || dThr < 15000)) {
        const vfeNext = det[k + 1].vfe || Infinity;
        if (m.ias < vfeNext - 6 * KT) { m.command('flapsDown'); a.cfgT = 3; this._emit('flaps', { label: det[k + 1].label }); }
      }
    }
    if (!m.autopilot.on && !a.sb && !sys.speedbrakeCmd && m.ias > this.at.tgt + 20 * KT && m.agl > 150) { a.sb = true; m.command('speedbrake'); this._emit('speedbrake', { on: true }); }
    else if (a.sb && sys.speedbrakeCmd && (m.ias < this.at.tgt + 5 * KT || m.agl < 150)) { a.sb = false; m.command('speedbrake'); }
  }

  // ------------------------------------------------------------------------------------------ substep law
  /**
   * Assisted flight law (createAutopilot().update with the autopilot off, every sub-step): the player's stick and the
   * frame's targets / protections → load factor, roll rate and thrust demands for the model's own control laws.
   */
  law(h, inp, out) {
    const m = this.m;
    if (!this.on || this.phase !== 'flight' || m.wow) return;
    const C = this.C, ad = m.ad;
    const V = Math.max(ad.V, 30);
    if (this.lawT < 0 || m._time - this.lawT > 0.1) { this.gRef = ad.gamma; this.phiRef = HOLD; this.at.prev = -1; }
    this.lawT = m._time;
    // ---- pitch: flight-path rate command, released = hold → target
    let sp = Math.abs(inp.pitch) > 0.04 ? clamp(inp.pitch, -1, 1) : 0;
    if (sp < 0 && m.sys.gearHandleDown && m.agl < 30) sp *= 0.3;   // a push close to the ground counts little
    let gdot = 0;
    if (this.app) {
      // approach: the player's input adds to the path's pull (a partial deflection leaves part of it; full = theirs)
      gdot = sp * C.gdot * DEG;
      this.gRef += gdot * h + (1 - Math.abs(sp)) * clamp(this.gT - this.gRef, -this.gSlew * h, this.gSlew * h);
      this.relP = sp ? 0 : this.relP + h;
    } else if (sp) { this.relP = 0; gdot = sp * C.gdot * DEG; this.gRef += gdot * h; }
    else {
      this.relP += h;
      if (this.relP > this.relDelayP) this.gRef = moveToward(this.gRef, this.gT, this.gSlew * h);
    }
    this.gRef = clamp(this.gRef, ad.gamma - 4 * DEG, ad.gamma + 4 * DEG);
    const a0 = Math.max(ad.alpha, 0);
    let gHi = Math.min(C.gMax * DEG, this.thMax - a0, this.gCeil);
    const gLo = Math.max((this.dead ? -20 : C.gMin) * DEG, (this.dead ? -22 : C.pitchDown) * DEG - ad.alpha, this.gFloor);   // (engines out: the nose down is all the speed there is)
    if (gHi < gLo) gHi = gLo;
    this.gRef = clamp(this.gRef, gLo, gHi);
    // (a firmer flight-path loop close to the ground with the gear down: the flare follows the sink floor without lag)
    const kg = this.Kg * (m.sys.gearHandleDown && m.agl < 20 ? 1.8 : 1);
    let n = m.fcs.nLevel(ad.gamma, ad.phi, true) + (V * kg * (this.gRef - ad.gamma)) / G0;
    if (sp && this.gRef > gLo && this.gRef < gHi) n += (V * gdot) / G0;
    n = Math.min(n, this.nAlpha);
    n = clamp(n, C.nMin, C.nMax);
    // ---- roll: rate command, released = hold the bank → level (or the approach's bank)
    let sr = Math.abs(inp.roll) > 0.04 ? clamp(inp.roll, -1, 1) : 0;
    this.lastRoll = sr;
    // short final: the player's roll input counts half (a late jab near the ground puts the wheels beside the runway)
    if (this.app && this.app.stage === 'final' && m.agl < 60) sr *= 0.5;
    const bmax = this.bankMax, pMax = C.pRate * DEG;
    let p;
    if (this.app) {
      p = sr * pMax + (1 - Math.abs(sr)) * 0.8 * (clamp(this.phiT, -bmax, bmax) - ad.phi);
      this.relR = sr ? 0 : this.relR + h; this.phiRef = HOLD;
      const room = bmax - Math.sign(sr) * ad.phi;
      if (sr && room < 10 * DEG) p = Math.sign(p) === Math.sign(sr) ? Math.sign(sr) * Math.min(Math.abs(p), Math.max(0, room) * 1.5) : p;
    } else if (sr) {
      this.relR = 0; this.phiRef = HOLD;
      p = sr * pMax;
      const room = bmax - Math.sign(sr) * ad.phi;
      if (room < 10 * DEG) p = Math.sign(sr) * Math.min(Math.abs(p), Math.max(0, room) * 1.5);
    } else {
      this.relR += h;
      if (this.phiRef === HOLD) this.phiRef = clamp(ad.phi, -bmax, bmax);
      if (this.relR > this.relDelayR) this.phiRef = moveToward(this.phiRef, clamp(this.phiT, -bmax, bmax), this.levelRate * h);
      this.phiRef = clamp(this.phiRef, -bmax, bmax);
      p = 0.8 * (this.phiRef - ad.phi);
    }
    if (ad.phi > bmax) p = Math.min(p, 0.8 * (bmax - ad.phi));
    else if (ad.phi < -bmax) p = Math.max(p, 0.8 * (-bmax - ad.phi));
    p = clamp(p, -pMax, pMax);
    out.active = true; out.nCmd = n; out.pCmd = p; out.pedal = null; out.groundPitch = null;
    // ---- thrust: auto thrust (approach speed), retard in the flare, full power at the stall protection
    let power = this.power;
    const at = this.at;
    if (at.on && power == null) {
      const ias = m.ad.ias;
      if (at.prev >= 0) at.rate += (((ias - at.prev) / h) - at.rate) * Math.min(1, h / 0.6);
      at.prev = ias;
      const e = at.tgt - ias;
      const top = this._topPower(clamp(((m.vSpeeds.vapp || 0) + 12 - Math.min(at.tgt, ias)) / 4, 0, 1));
      at.I = clamp(at.I + 0.012 * e * h, 0, top);
      power = clamp(at.I + 0.05 * e - 0.25 * at.rate, 0, top);
    }
    out.power = power;
  }

  /** The most power the layer may set, 1..2 = afterburner: a fighter on one engine has the live one's too (share 0..1), as on the
   * autopilot: at full dry power the F-4 with its gear and flaps down sinks, and a go-around ended beside the runway. */
  _topPower(share) {
    const m = this.m;
    return m.fx.thrustYawComp && m.pp.hasAB && !this.dead ? 1 + share : 1;
  }

  /** HUD summary (numbers only, no allocation). */
  get approach() { return this.app; }
}

// ================================================================================================ helicopter
class HeliAssist {
  constructor(m) {
    this.m = m;
    this.kind = 'helicopter';
    this.cat = 'helicopter';
    this.on = false;
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 };
    this.at = { on: false };
    this.reset();
  }

  setEnabled(on) {
    on = !!on;
    if (on === this.on) return;
    this.on = on;
    if (!on) { this.cancelApproach(true); this.cue = ''; this.prot = ''; }   // (a coupled descent does not go on by itself)
    this.vz0 = this.agl0 = NaN;
    this.phase = this.m.onGround ? 'ground' : 'flight';
  }

  reset() {
    this.phase = 'ground'; this.cue = ''; this.prot = ''; this.protT = 0;
    this.app = null; this.liftT = 0; this.fwdT = 0; this.lastLever = 0; this.airT = 0; this.park = false; this.colRaised = false; this.az = 0; this.vz0 = NaN; this.hand = 0; this.agl0 = NaN; this.rise = 0;
  }

  _emit(type, extra) { this.m._emit('assist', extra ? Object.assign({ type }, extra) : { type }); }

  /** "İnişe geç" (helicopter): slow down, hover, then a coupled vertical descent to the ground below (not water). */
  requestApproach(world = this.world) {
    const m = this.m;
    if (!this.on || m.crashed || m.onGround) { this._emit('noRunway', { why: 'ground' }); return false; }
    if (!m.afcs.ap.on) { m.command('autopilot'); }
    if (!m.afcs.ap.on) { this._emit('noRunway', { why: 'none' }); return false; }
    // a route on the map: the hold flew it (nav resets the speed target every step, so it never slowed down); the
    // landing takes over from the present flight like a pilot input does (cruise / hover hold)
    if (m.afcs.ap.mode === 'nav') { const nav = m.afcs.nav; m.afcs.nav = null; m.afcs.engage(m._sens); m.afcs.nav = nav; }
    // the guided hover to the route's last point stays as it is: it flies on to the point and the landing goes down there
    // (route complete on arrival; no re-selection / re-capture: at 40 kt+ the selector would pick cruise, the sensors may
    // lag a roof edge by a frame)
    this.app = { stage: 'slow', name: '', t: 0, dist: 0, dir: 0, glide: 0, vert: 0, lateral: 0, water: false, flat: true };
    this._emit('approach', { runway: '', via: 'button' });
    return true;
  }

  cancelApproach(silent = false) {
    if (!this.app) return;
    this.app = null;
    const ap = this.m.afcs.ap;
    if (ap.on && ap.mode === 'hover' && ap.radar && ap.altitude < 0.5) ap.altitude = Math.max(this.m.agl, 5);
    if (!silent) this._emit('approach', { off: true });
  }

  /** Input filter (HelicopterModel.step). The collective lever (raw.throttle) may be moved (visible to the player). */
  input(dt, raw, world) {
    const m = this.m, o = this.out;
    this.world = world;
    if (m.crashed || dt <= 0) return raw;
    const ap = m.afcs.ap, ground = m.onGround || m._wow > 0.5;
    const lever = clamp(Number.isFinite(raw.throttle) ? raw.throttle : 0, 0, 1);
    const water = (x, z) => !!(world && world.isWater && world.isWater(x, z)), powered = m.fuel > 0 && m.engines.some((e) => e.running);
    this.cue = ''; let prot = '';
    // the vertical acceleration, m/s² (over 0.15 s)
    this.az = Number.isNaN(this.vz0) ? 0 : this.az + ((m.verticalSpeed - this.vz0) / dt - this.az) * Math.min(1, dt / 0.15);
    this.vz0 = m.verticalSpeed;
    // how fast the ground below rises towards it (a slope flown at)
    this.rise = Number.isNaN(this.agl0) ? 0 : this.rise + (clamp(m.verticalSpeed - (m.agl - this.agl0) / dt, -20, 20) - this.rise) * Math.min(1, dt / 0.3);
    this.agl0 = m.agl;
    // how far the player's hand has moved the lever one way (keys: 0.35 / s at any frame rate; a thumb that trembles on the slider or a
    // stick's drift adds up to nothing)
    // (where the model wrote the lever last, the hold or its end, from there: what it moves is not the hand)
    const d = lever - (m._leverWritten ?? this.lastLever);
    this.hand = ap.on && !ground ? 0 : moveToward((d * this.hand < 0 ? 0 : this.hand) + d, 0, 0.05 * dt);
    if (ground) {
      this.airT = 0;
      if (this.app && !ap.on) { this.app = null; this.park = true; this._emit('landed', { runway: '' }); }   // (park: the wheel brakes are held from here to the lift-off, let go only while the lever comes up; on a slope it rolled away downhill)
      if (!powered) this.phase = 'ground';   // (no engine: no word of a lift-off)
      else if (ap.on) {
        // the hold has just set it down and is still on. The lever it moves is no lift-off (it was taken for one, and pushed up against the
        // hold); pulled up by hand, the hold goes up again to the hover of a lift-off
        if (lever < 0.1) this.cue = 'lift';
        if ((this.phase === 'lift' || this.hand > 0.04) && ap.mode === 'hover' && ap.radar && ap.altitude < 8) {
          this.app = null; ap.altitude = 8; this.phase = 'hover'; this._emit('hover');
        } else if (this.phase !== 'hover' || ap.altitude < 8) this.phase = 'ground';
      } else if (this.phase !== 'lift') {
        this.phase = 'ground';
        if (lever < 0.1) this.cue = 'lift';
        if (lever > 0.12 && d > 1e-4) { this.phase = 'lift'; this.liftT = 0; this.hand = 0; this._emit('takeoffPower'); }
      }
      if (this.phase === 'lift') {
        this.liftT += dt;
        const target = m.afcs.hoverTrim.collective + 0.07;
        if (this.hand < -0.04) this.phase = 'ground';            // the player lowered it: cancelled
        else if (lever < target) raw.throttle = Math.min(target, lever + 0.3 * dt);
        if (this.liftT > 20) this.phase = 'ground';
      }
    } else {
      this.airT += dt;
      if (this.airT > 0.5) this.park = false;   // (a wheel that jumps is no lift-off)
      if (this.phase === 'lift' || this.phase === 'ground') {
        if (this.phase === 'lift') {
          const target = m.afcs.hoverTrim.collective + 0.07;
          if (!ap.on) {
            if (lever < target) raw.throttle = Math.min(target, lever + 0.3 * dt);
            if (m._wow < 0.3 && m.agl > 1.0) m.command('autopilot');
          }
          if (ap.on) {   // (the hold has the lever from here on)
            if (ap.mode === 'hover' && ap.radar) ap.altitude = Math.max(ap.altitude, 8);
            this.phase = 'hover'; this._emit('hover');
          }
          if (this.airT > 6 && this.phase === 'lift') this.phase = 'flight';
        } else this.phase = 'flight';
      }
      if (this.phase === 'hover' && !ap.on) this.phase = 'flight';
      // assisted hover: a firm forward push for a while hands over to forward flight (the hold limits the speed)
      if (this.phase === 'hover' && ap.on && ap.mode === 'hover' && !this.app) {
        this.fwdT = (Number(raw.pitch) || 0) < -0.7 ? this.fwdT + dt : 0;
        if (this.fwdT > 2.5 && Math.hypot(m._sens.gsF, m._sens.gsR) > 7 && m.agl > 25) { m.command('autopilot'); this.phase = 'flight'; this.fwdT = 0; this._emit('forward'); }
      }
      if (this.app) this._landingFrame(dt, world, water);
      // hover hold near the ground: the target beeped below 2.5 m means "land" (coupled vertical landing, no sideways
      // touchdown), and the cyclic moves it less there
      if (ap.on && ap.mode === 'hover' && ap.radar && !this.app) {
        if (ap.altitude < 2.5 && ap.altitude > -0.5 && !water(m._pos.x, m._pos.z)) { this.app = { stage: 'descend', name: '', t: 0, dist: 0, dir: 0, glide: 0, vert: 0, lateral: 0, water: false }; this._emit('approach', { runway: '', via: 'lever' }); }
      }
      if (ap.on) this._holdFloor(world, water);
      if (ap.on && ap.mode === 'hover' && m.agl < 5) {
        const k = clamp((m.agl - 1) / 4, 0.2, 1);
        o.pitch = (Number(raw.pitch) || 0) * k; o.roll = (Number(raw.roll) || 0) * k; o.yaw = Number(raw.yaw) || 0;
        o.brake = Number(raw.brake) || 0; o.throttle = raw.throttle;
        this.lastLever = clamp(Number.isFinite(raw.throttle) ? raw.throttle : 0, 0, 1);
        if (prot) { this.prot = prot; this.protT = 1; } else if ((this.protT -= dt) <= 0) this.prot = '';
        return o;
      }
    }
    // ---- protections with the hold off: sink rate near the ground (the lever comes up), attitude limits
    let res = raw;
    if (!ground && !ap.on) {
      // (measured to the ground: a slope rising under it closes in as a descent does; the first 1 m/s of it is not counted)
      const agl = m.agl, vz = m.verticalSpeed - clamp(this.rise - 1, 0, 12);
      // sink-rate floor: a descent the collective can still stop before the ground (≈ 1.5 m/s² of braking, lever and
      // rotor lag included) everywhere, tighter close to the ground (a soft touchdown), none into the water, and no
      // descent into the ground at speed (that is not a landing)
      const overWater = water(m._pos.x, m._pos.z);
      const fast = Math.hypot(m.velocity.x, m.velocity.z) > 12;
      let vzMin = -(0.8 + Math.sqrt(3 * Math.max(agl - 2, 0)));
      if (agl < 40) vzMin = Math.max(vzMin, overWater ? (agl < 6 ? 0.5 : -(0.5 + 0.1 * agl)) : fast ? -Math.max(0, (agl - 15) * 0.15) : -(1.0 + 0.3 * agl));
      // (above 40 m the limit leads down to that one: all at once there it was a pull of 1.8 g, the rotor stalling)
      else if (overWater || fast) vzMin = Math.max(vzMin, -Math.sqrt((overWater ? 20.25 : 14.0625) + 2.4 * (agl - 40)));
      // (power off — both engines out or no fuel — the collective holds the rotor speed: raising it bleeds NR and
      // turns an autorotation flare into a drop; the protection is for a descent the engines can stop)
      if (powered && vz < vzMin && m.torque < 1.02 && m.rotorRPM > 0.97) {
        // the lever comes up until the descent brakes at up to 3.2 m/s² (1.3 g), harder only where the ground is too near for that
        const need = (vz * vz) / (2 * Math.max(agl - 1.5, 0.5)), acc = Math.max(Math.min(1.5 * (vzMin - vz) + 0.5, 3.2), Math.min(1.3 * need, 9)), own = Number(raw.throttle) || 0;
        raw.throttle = clamp(Math.max(own, m.collective) + clamp(0.12 * (acc - this.az), -0.3, 1.2) * dt, own, 1);
        prot = 'sink'; this.colRaised = true; this.hand = 0;
      } else if (this.colRaised && !powered) {
        this.colRaised = false;   // (power lost after a save: the lever is the player's again, for the autorotation)
      } else if (this.colRaised) {
        // after the save the lever it raised comes back down to about a level hover (not to a climb the player never
        // asked for); a lever the player moves himself ends it
        const hover = m.afcs.hoverTrim.collective;
        const lev = Number(raw.throttle) || 0;
        if (this.hand > 0.04 || lev < this.lastLever - 0.02 || lev <= hover) this.colRaised = false;
        else if (vz > 0.5) raw.throttle = Math.max(hover, lev - 0.08 * dt);
      }
      o.pitch = clamp(Number(raw.pitch) || 0, -1, 1); o.roll = clamp(Number(raw.roll) || 0, -1, 1);
      o.yaw = Number(raw.yaw) || 0; o.brake = Number(raw.brake) || 0; o.throttle = raw.throttle;
      // attitude limits (tighter close to the ground): the stick stops pushing past them and the attitude is brought
      // back (the AFCS would hold whatever attitude it was left at); nose down + sinking low: pull out
      const th = m.pitch, ph = m.roll, agl2 = m.agl, low = agl2 < 15;
      // (power off: the autorotation flare needs its nose-up attitude down to a few metres — 20° to 6 m, then down to 10°
      // at 3 m for the touchdown attitude; nose down and with power the step at 15 m as before)
      const pDn = low ? 10 : 20, pUp = powered ? pDn : 10 + 10 * clamp((agl2 - 3) / 3, 0, 1), rLim = low ? 12 : 30;
      if (th > pUp - 3 && o.pitch > 0) { o.pitch = 0; prot = prot || 'pitch'; }
      if (th < -pDn + 3 && o.pitch < 0) { o.pitch = 0; prot = prot || 'pitch'; }
      if (th > pUp) o.pitch = -clamp(0.06 * (th - pUp), 0, 0.5);
      if (th < -pDn) o.pitch = clamp(0.06 * (-pDn - th), 0, 0.5);
      if (Math.abs(ph) > rLim - 3 && Math.sign(o.roll) === Math.sign(ph)) { o.roll = 0; prot = prot || 'bank'; }
      if (Math.abs(ph) > rLim) o.roll = -Math.sign(ph) * clamp(0.05 * (Math.abs(ph) - rLim), 0, 0.5);
      // stick released for a moment: wings level (the AFCS would hold the bank it was left at). Level is the bank that flies straight, about
      // -3° at speed: brought back towards 0° only, it could stay over 5° away from it, was taken for the pilot's and kept, a turn without end.
      // Below ≈ 55 kt it goes over to the bank of the hover: with the one learned in a cross wind it slid sideways there
      this.relR = Math.abs(Number(raw.roll) || 0) > 0.04 ? 0 : (this.relR || 0) + dt;
      const lean = ph - lerp(m.afcs.hoverTrim.phi, m.afcs.phTrimF, smoothstep(15, 28, m._sens?.V ?? 0)) / DEG;
      if (this.relR > 1.5 && Math.abs(lean) > 3 && Math.abs(ph) <= rLim) o.roll = clamp(-0.02 * lean, -0.35, 0.35);
      if (agl2 < 40 && m.verticalSpeed < -3 && th < 0) { o.pitch = Math.max(o.pitch, clamp(0.05 * -th, 0, 0.6)); prot = prot || 'terrain'; }
      if (agl2 < 25 && th < -3 && Math.hypot(m.velocity.x, m.velocity.z) > 12) { o.pitch = Math.max(o.pitch, clamp(0.05 * (-3 - th), 0, 0.5)); prot = prot || 'terrain'; }
      res = o;
    } else if (!ground && ap.mode !== 'hover' && (Math.abs(Number(raw.pitch) || 0) > 0.04 || Math.abs(Number(raw.roll) || 0) > 0.04)) {
      // ---- the forward hold: the stick turns the attitude it keeps, and it has no limit of its own. The limits of the flight without it, drawn in
      // gradually towards the ground, while the player's hand is on the stick (let go, the hold levels by itself: any other value is the stick to it)
      o.pitch = clamp(Number(raw.pitch) || 0, -1, 1); o.roll = clamp(Number(raw.roll) || 0, -1, 1);
      o.yaw = Number(raw.yaw) || 0; o.brake = Number(raw.brake) || 0; o.throttle = raw.throttle;
      const th = m.pitch, ph = m.roll, near = clamp((m.agl - 15) / 45, 0, 1), pDn = 10 + 10 * near, pUp = powered ? pDn : 10 + 10 * clamp((m.agl - 3) / 3, 0, 1), rLim = 12 + 18 * near;
      const lon = o.pitch !== 0, lat = o.roll !== 0;
      if (th > pUp - 3 && o.pitch > 0) { o.pitch = 0; prot = 'pitch'; }
      if (th < -pDn + 3 && o.pitch < 0) { o.pitch = 0; prot = 'pitch'; }
      if (lon && th > pUp) o.pitch = -clamp(0.06 * (th - pUp), 0, 0.5);
      if (lon && th < -pDn) o.pitch = clamp(0.06 * (-pDn - th), 0, 0.5);
      if (Math.abs(ph) > rLim - 3 && Math.sign(o.roll) === Math.sign(ph)) { o.roll = 0; prot = prot || 'bank'; }
      if (lat && Math.abs(ph) > rLim) o.roll = -Math.sign(ph) * clamp(0.05 * (Math.abs(ph) - rLim), 0, 0.5);
      if (lon && th < 0 && m.verticalSpeed < -Math.max(1.5, 0.15 * (m.agl - 8))) { o.pitch = Math.max(o.pitch, clamp(0.05 * -th, 0, 0.6)); prot = prot || 'terrain'; }
      if (lon && m.agl < 25 && th < -3 && Math.hypot(m.velocity.x, m.velocity.z) > 12) { o.pitch = Math.max(o.pitch, clamp(0.05 * (-3 - th), 0, 0.5)); prot = prot || 'terrain'; }
      res = o;
    }
    if (ground && this.park && this.phase !== 'lift') { o.pitch = Number(raw.pitch) || 0; o.roll = Number(raw.roll) || 0; o.yaw = Number(raw.yaw) || 0; o.brake = 1; o.throttle = raw.throttle; res = o; }
    if (prot) { this.prot = prot; this.protT = 1; } else if ((this.protT -= dt) <= 0) this.prot = '';
    this.lastLever = clamp(Number.isFinite(raw.throttle) ? raw.throttle : 0, 0, 1);
    return res;
  }

  /** The height the hold keeps, which the lever moves: not down into the water (a deck over it carries), nor in forward flight into the ground. */
  _holdFloor(world, water) {
    const m = this.m, ap = m.afcs.ap, x = m._pos.x, z = m._pos.z;
    if (ap.mode === 'cruise') ap.altitude = Math.max(ap.altitude, m._pos.y - m.agl + clamp(m.agl, 8, 15));
    else if (ap.mode === 'hover' && ap.radar && ap.altitude < 4 && water(x, z)) {
      const g = world.getGroundHeight ? world.getGroundHeight(x, z) : 0, o = world.getObstacleHeight ? world.getObstacleHeight(x, z) : -Infinity;
      if (!(Number.isFinite(o) && o > g && m._pos.y >= o - 1.2)) ap.altitude = 4;
    }
  }

  _landingFrame(dt, world, water) {
    const m = this.m, a = this.app, ap = m.afcs.ap;
    a.t += dt;
    if (!ap.on) {                                     // the player took over (O / collective jump)
      this.app = null; this._emit('approach', { off: true }); return;
    }
    const gs = Math.hypot(m._sens.gsF, m._sens.gsR);
    a.water = water(m._pos.x, m._pos.z);
    if (ap.mode === 'cruise' || ap.mode === 'nav') {
      a.stage = 'slow'; ap.speed = moveToward(ap.speed, 0, 3 * dt);
      // the hold's air → ground blend follows the slowing command (weather: braking over the ground below ≈ 30 kt, so
      // the hover handoff comes in a tail wind too; no effect without wind)
      const b = holdBlendAt(ap.speed);
      if (ap.mode === 'cruise' && m.afcs.uB > b) m.afcs.uB = b;
      // the command down to zero in a wind: the hover hold brakes over the ground from here (the cruise hold would fly
      // backwards through the air, weathervane and drift with it)
      if (ap.mode === 'cruise' && ap.speed === 0 && m._wx && m._wx.windy) m.afcs.toHover = true;
      return;
    }
    if (ap.mode !== 'hover') return;
    if (a.water) {                                   // never down onto the water: hold the hover, the player moves on
      if (a.stage !== 'water') { a.stage = 'water'; this._emit('water'); }
      if (ap.radar && ap.altitude < 8) ap.altitude = 8;
      return;
    }
    // buildings / structures under the rotor (≈ 25 m around): never a vertical descent onto or between them; nor onto a slope it rolls over on, asked for with the
    // button (who lets the lever down there has chosen the place)
    if ((a.clearT = (a.clearT || 0) - dt) <= 0) { a.clearT = 0.5; a.blocked = !this._clearBelow(world) || (!!a.flat && this._steep(world, !!a.blocked)); }
    if (a.blocked) {
      if (a.stage !== 'blocked') { a.stage = 'blocked'; this._emit('obstacle'); }
      if (ap.radar && ap.altitude < Math.max(m.agl, 8)) ap.altitude = Math.max(m.agl, 8);   // hold here, the player moves on
      return;
    }
    if (gs > 2.5 && a.stage !== 'descend') { a.stage = 'slow'; return; }
    if (!ap.radar) { a.stage = 'descend'; ap.altitude = Math.min(ap.altitude, (m._pos.y - m.agl) + 60); return; }
    a.stage = 'descend';
    if (gs > 2 && m.agl < 5) { ap.altitude = 3; a.vert = m.agl; return; }   // (moved sideways by the player: it touches down once it stands)
    ap.altitude = -1;                                // AFCS coupled landing (helicopter-afcs.js isLanding)
    a.vert = m.agl;
  }

  /** The ground 12 m around the rotor's spot is 3 m higher or lower (refused once: 2.4 m, so that it does not come and go): more than half of the landings there end on the side. */
  _steep(world, was) {
    if (!world || !world.getGroundHeight) return false;
    const { x, z } = this.m._pos, g = world.getGroundHeight(x, z), most = was ? 2.4 : 3;
    for (let i = 0; i < 8; i++) if (Math.abs(world.getGroundHeight(x + 12 * Math.cos(i * (Math.PI / 4)), z + 12 * Math.sin(i * (Math.PI / 4))) - g) > most) return true;
    return false;
  }

  /** No structure within ≈ 25 m of the rotor's spot rises above the ground (a flat, open landing spot). */
  _clearBelow(world) {
    if (!world || !world.getObstacleHeight) return true;
    const m = this.m, x = m._pos.x, z = m._pos.z;
    const g = world.getGroundHeight ? world.getGroundHeight(x, z) : 0;
    for (let i = 0; i < 17; i++) {
      const r = i === 0 ? 0 : i <= 8 ? 12 : 25, a = (i % 8) * (Math.PI / 4);
      const o = world.getObstacleHeight(x + r * Math.cos(a), z + r * Math.sin(a));
      if (Number.isFinite(o) && o > g + 1.5) return false;
    }
    return true;
  }

  law() {}
  get approach() { return this.app; }
}

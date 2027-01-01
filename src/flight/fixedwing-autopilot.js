// Autopilot + autothrust for the fixed-wing model.
//
// Engaged in flight with the `autopilot` action: holds the heading, altitude (rounded to 100 ft) and indicated
// airspeed present at engagement (autothrust). While engaged the pilot's keys move the targets instead of the
// surfaces: pitch = altitude target, roll = heading target, throttle lever movements = speed target.
// Approach mode (APP) arms itself when the gear is down (or flaps in landing range) and a runway end from
// world.runways lies ahead: LOC (localizer, extended centerline) and G/S (the end's glide path, 3° unless its data
// gives `glideslope`, to a point 300 m past the threshold) capture, LAND below 400 ft, FLARE at 50 ft with thrust
// RETARD, ROLLOUT on the centerline after touchdown (autobrake + ground spoilers do the rest), then the autopilot
// disconnects below 10 m/s.
// In the approach modes a firm stick input disconnects the autopilot (pilot takes over).
// An approach that is not on the path and near its speed by 300 m / 150 m above the runway is broken off: level-off
// 900 m above it, AP and A/THR stay on (nav event 'unstable'). Where the ground ahead is in the way of that it climbs in a
// circle beside the approach instead, above everything around the circle, and stays there until the pilot takes over or
// flies on (nav event 'hold'). A hill in the way of a route's legs, down or up, or in the final, has it circle the same way.
//
// Energy: too fast or too high for the targets, A/THR goes to idle and the speedbrake comes out by itself on every type
// (st.drag; not below 320 m AGL on airliners / 150 m on fighters, nor with more flap than autopilot.brakeFlap); a
// descent is never given up for the speed, at most slowed to the rate that holds it. The pilot's speedbrake input owns
// the lever until the autopilot is engaged again.
//
// LNAV (NAV lateral mode, src/nav/lnav.js): with a route set on the model (m.route, guidance in m.nav) the autopilot
// engages in NAV and follows the legs (bank-limited turns with anticipation); each sequenced waypoint sets the altitude
// target; a roll input reverts to HDG (heading select). A route approach ("Bu piste yaklaş") decelerates on the approach
// legs, lets the pilot-monitoring assist extend flaps / gear when the pilot has not (airliners; fighters: gear), and
// arms the ILS logic for **that** runway on the final legs (and drops that arm while not captured when the route leaves
// them: an approach restarted at BASE / IF). A.approachRunway ('KSFO 28R') restricts the gear-down approach arming to
// the selected runway end.
import { DEG, G0, FT, KT, clamp, wrap360, wrap180, moveToward } from './fixedwing-util.js';
import { casFromTas, tasFromMach } from './fixedwing-atmosphere.js';
import { clampFixedWing, iasOf, legSpeed } from '../nav/speed.js';   // route speeds: VLS / VMO / MMO / VFE / VLE limits

const GS_ANGLE = 3 * DEG;       // default glide path (an end without a usable `glideslope`)
const GS_TAN = Math.tan(GS_ANGLE);
/**
 * Usable `glideslope` of a runways.json end in degrees — a finite number (not a string / boolean) in 2.5–4.5, e.g. a
 * published 3.5° ILS GP — else null (the end flies the 3° default). The one rule every reader shares (runwayEnds,
 * the ILS needle in src/avionics/nav.js, src/missions/ist/catalog.js; tools/geo/airports_build.py mirrors it).
 */
export function endGlideslopeDeg(e) {
  const g = e && e.glideslope;
  return Number.isFinite(g) && g >= 2.5 && g <= 4.5 ? g : null;
}
/** Glide path angle of a runways.json end (rad): its `glideslope` (endGlideslopeDeg), else 3°. */
export function endGlideslope(e) {
  return (endGlideslopeDeg(e) ?? 3) * DEG;
}
/**
 * Glide-slope deviation in dots (+ = above the path) of a point `h` m above the threshold elevation and `along` m
 * before the aim point of a runwayEnds() end, on that end's own glide path (gsDeg, else gs or atan(gsTan), else 3°). 1 dot =
 * 0.35° × gp / 3, the scale of the ILS needle (src/avionics/nav.js ilsFor): the beam's angular width grows with its
 * angle, so ±2 dots is the same fraction of the sector on a 3.5° GP as on a 3° one. At 3° exactly the old fixed
 * (θ − 3) / 0.35 (GPWS Mode 5, src/audio/index.js). Twin: autopilot.rs glideslope_dots (no Rust consumer yet).
 */
export function glideslopeDots(e, h, along) {
  const theta = Math.atan2(h, along) * 57.2958;
  // an end without gsDeg (a route / fdm-wasm end carries only gsTan, or gs): its angle from those, else 3°
  const gp = !e ? 3 : Number.isFinite(e.gsDeg) ? e.gsDeg : Number.isFinite(e.gs) ? e.gs / DEG : Number.isFinite(e.gsTan) ? Math.atan(e.gsTan) / DEG : 3;
  return (theta - gp) / (0.35 * (gp / 3));
}
const AIM_DIST = 300;           // m past the threshold (glide path origin, TCH ~ 50 ft)
const NM = 1852;
const NAV_KHDG_FIGHTER = 3.5;
const DECRAB_H = 5;   // m AGL: the airliner autoland decrab starts (flare)
const MAX_PATH = 0.3;           // sine of the steepest descent flown (17.5°; the autopilot disconnects at 25° nose down)
const SPD_TOL = 3;              // m/s above the target speed: a descent keeps its rate …
const SPD_BAND = 5;             // … and over the next 5 m/s goes over to the rate that holds the speed
const SPD_TAU = 12;             // s, correction of the gust-free airspeed by the measured one
const BRAKE_PLAY = 0.12;        // backlash of the automatic speedbrake: smaller changes of the demand do not move it
const HIGH_APP = 100;           // m above the glide path of the route's approach: configure early
const MISSED_H = 900;           // m above the runway: level-off of a broken-off approach
// Hills (m): height over them on the way to a circle and around it, over those ahead of a level go-around; how far ahead that looks
const HOLD_CLEAR = 150, HOLD_OVER = 300, STRAIGHT = 20000, STRAIGHT_ON = 12000;
const CLIMB_SPARE = 25 * KT;    // over VLS: a fighter's go-around
const HOLD_LEADS = [0, 1500, 3000, 5000, 8000, 12000];   // m flown on before the circle begins
const SETTLE_H = 200;           // m, height of the glide path where the approach speed should be reached (airliners)

/**
 * Runway ends of world.runways (airports → runways → ends) as approach candidates (cached per data object).
 * `landing` is false for an end the data closes to landings (departure-only runways, e.g. LTFM 09/27: `landing: false`
 * on the end, `departureOnly` on the runway): kept in the list (take-off, a landing score if someone lands there
 * anyway) but never chosen as an approach / ILS / autoland / route-approach target.
 * A displaced threshold (`displaced` m on the end, e.g. LTBA 05: 130 m) moves x / z (the landing threshold: glide path,
 * aim point, approach points, touchdown zone) that far along the runway; px / pz stay on the pavement end (take-off
 * starts) and `length` is the whole pavement (the landing distance is length − displaced).
 * `gs` / `gsTan` / `gsDeg`: the end's glide path angle (rad), its tangent and the angle in degrees, from an optional
 * `glideslope` (degrees) on the end, 3° without one (endGlideslope); every glide path consumer reads these instead of
 * a fixed 3°.
 */
const _cache = new WeakMap();
// The WASM host retains a reference to this array. Update it in place
// and preserve the objects of an approach still in use by the autopilot.
export function nearbyRunways(runways,airports,activeEnd) {
  const ends=runwayEnds(runways);
  const primary=runways.airports;
  const fixed=ends.filter(e=>primary.some(a=>a.icao===e.airport));
  for(const a of airports) {
    const kept=ends.filter(e=>e.airport===a.icao);
    if(kept.length){fixed.push(...kept);continue;}
    // When a streamed diversion returns, keep the very object targeted by
    // NAV. JS compares the object, WASM compares its slot in this table.
    for(const end of runwayEnds({airports:[a]})){
      fixed.push(end.name===activeEnd?.name ? Object.assign(activeEnd,end) : end);
    }
  }
  ends.splice(0,ends.length,...fixed);
  Object.defineProperty(runways,'nearby',{value:airports,configurable:true});
}
export function runwayEnds(runways) {
  if (!runways || typeof runways !== 'object') return [];
  if (_cache.has(runways)) return _cache.get(runways);
  const list = [], top = (e, r) => e.endElevation ?? e.elevation ?? r.elevation;   // of the pavement's end (slope: rise per m of the landing run)
  for (const apt of runways.airports || []) {
    for (const r of apt.runways || []) {
      const [a, b] = r.ends || [];
      if (!a || !b) continue;
      for (const [e, o] of [[a, b], [b, a]]) {
        const crs = (e.headingTrue ?? 0) * DEG;
        const dx = Math.sin(crs), dz = -Math.cos(crs);
        const disp = e.displaced > 0 ? e.displaced : 0;
        const x = disp ? e.x + dx * disp : e.x, z = disp ? e.z + dz * disp : e.z;
        const gsDeg = endGlideslopeDeg(e) ?? 3, gs = gsDeg * DEG;   // = endGlideslope(e)
        list.push({
          airport: apt.icao, ident: e.ident, name: `${apt.icao} ${e.ident}`,
          x, z, course: crs, dx, dz, elevation: e.elevation ?? r.elevation ?? apt.elevation ?? 0,   // (sloped runways: the threshold's own)
          length: Math.hypot(o.x - e.x, o.z - e.z), width: r.width ?? 45,
          aimX: x + dx * AIM_DIST, aimZ: z + dz * AIM_DIST,
          landing: e.landing !== false && !r.departureOnly,
          px: e.x, pz: e.z, displaced: disp, gs, gsTan: Math.tan(gs), gsDeg, slope: (top(o, r) - top(e, r)) / Math.hypot(o.x - e.x, o.z - e.z) || 0,
        });
      }
    }
  }
  _cache.set(runways, list);
  return list;
}

/** Geometry of the aircraft relative to a runway end's approach (along = m before the aim point, lateral = m right). */
export function approachGeometry(rw, x, z, out = {}) {
  const vx = x - rw.aimX, vz = z - rw.aimZ;
  out.along = -(vx * rw.dx + vz * rw.dz);
  // right of the course direction (dx, dz) is (-dz, dx)
  out.lateral = vx * -rw.dz + vz * rw.dx;
  out.distThreshold = out.along - AIM_DIST;
  out.gsAlt = rw.elevation + Math.max(out.along, 0) * (rw.gsTan ?? GS_TAN);
  return out;
}

/**
 * No hill in the end's own glide path between the aircraft, `along` m before the aim point, and 1 km before the threshold
 * (the last 10 km are looked at: the ridge before KSFO 01L / 01R). As src/flight/assist.js finalClear, which asks for all 10 km.
 */
function pathClear(world, e, along) {
  const far = Math.min(10000, along - AIM_DIST);
  if (world.getGroundHeight) for (let d = 1000; d <= far; d += 250) if (e.elevation + (d + AIM_DIST) * e.gsTan - world.getGroundHeight(e.x - e.dx * d, e.z - e.dz * d) < 15) return false;
  return true;
}

/** Best runway end whose final approach the aircraft is on (or can intercept), or null. only: runway end name. world: pathClear ends only. */
export function findApproach(runways, x, z, headingRad, maxDist = 35000, only = null, world = null) {
  let best = null, bestScore = Infinity;
  const g = {};
  for (const rw of runwayEnds(runways)) {
    if (!rw.landing) continue;                       // departure-only end: no approach, no ILS
    if (only && rw.name !== only) continue;
    approachGeometry(rw, x, z, g);
    if (g.along < 1500 || g.along > maxDist) continue;
    const ang = Math.atan2(Math.abs(g.lateral), g.along);
    if (ang > 35 * DEG) continue;
    const dh = Math.abs(wrap180((headingRad - rw.course) / DEG)) * DEG;
    if (dh > 75 * DEG) continue;
    const score = ang * 2 + dh + g.along / 60000;
    if (score < bestScore && (!world || pathClear(world, rw, g.along))) { bestScore = score; best = rw; }
  }
  return best;
}

const _kg = {};   // (keepApproach's scratch geometry)
/**
 * findApproach that keeps `prev` through the short final: findApproach skips an end closer than 1500 m to its aim point
 * (an approach is not started there), so a reader that re-picks every second (GPWS Mode 5, src/audio/index.js) lost the
 * runway exactly where the low-altitude envelope applies. prev stays while it is 150..1500 m out and still ahead
 * (within findApproach's 35° / 75° cone); otherwise the usual search. JS only (its one reader is the audio; no Rust twin).
 */
export function keepApproach(prev, runways, x, z, headingRad, maxDist = 35000) {
  if (prev) {
    const g = approachGeometry(prev, x, z, _kg);
    if (g.along >= 150 && g.along < 1500 && Math.atan2(Math.abs(g.lateral), g.along) <= 35 * DEG
      && Math.abs(wrap180((headingRad - prev.course) / DEG)) * DEG <= 75 * DEG) return prev;
  }
  return findApproach(runways, x, z, headingRad, maxDist);
}

// A version bump can also mean a new grid or an edit to a later point. Resolve
// the active plan the same way on the next tick and on a save before that tick.
function newNavLeg(st, id, seq) {
  return id !== st.navId || seq !== st.navSeq;
}

function navAltitude(spec, st, newLeg, alt, current) {
  return Number.isFinite(alt) && (newLeg || alt !== st.navAlt)
    ? clamp(alt, 0, spec.serviceCeiling ?? 12500) : current;
}

function planMach(mach) {
  return Number.isFinite(mach) ? mach : 0;
}

// On a Mach leg IAS varies continuously, and automatic speed can change units.
function speedPlanChanged(st, auto, mach, ias) {
  return auto !== st.navAuto || (!auto && (mach !== st.navMach || (!mach && ias !== st.navSpeed)));
}

// An airliner in HDG keeps applying the limits to the same IAS. Only save a
// separate target if a temporary limit hides it. VMO never lifts in flight.
function holdSpeedForSave(m, raw) {
  if (m.spec.category !== 'airliner' || !Number.isFinite(raw)) return null;
  const speed = clamp(raw, 20, (m.spec.limits.vmo ?? 180) - 5 * KT);
  return speed === m.autopilot.speed ? null : speed;
}

// A paused chart edit or NAV engagement can precede the first tick that applies its plan.
// Resolve the pending targets on save without stepping the model or persisting waypoint ids.
export function navTargetsForSave(m, st) {
  if (!st || st.hold) return null;   // (nor in a circle, which would be lost)
  const { autopilot: A, route } = m;
  if (!A.lnav) return { altitude: A.altitude, request: null, holdSpeed: holdSpeedForSave(m, st.speedRequest) };
  const w = route?.activeWaypoint;
  if (!w) return null;
  const newLeg = newNavLeg(st, w.id, route.seq);
  let altitude = A.altitude, request = !newLeg && st.speedSelected ? st.speedRequest : null;
  if (newLeg || st.navVer !== route.version) {
    const alt = route.altFor(w);
    altitude = navAltitude(m.spec, st, newLeg, alt, altitude);
    if (request !== null) {
      const p = legSpeed(route, w, m.spec.category, alt ?? m.altitude);
      if (speedPlanChanged(st, p.auto, planMach(p.mach), iasOf(p, m.altitude))) request = null;
    }
  }
  // The next LNAV sample can cross the final fix. HDG then inherits the
  // last IAS even if it came from the route. A lever selection already carries it.
  const holdSpeed = request === null && !newLeg && !route.approach && route.active === route.user.length - 1
    ? holdSpeedForSave(m, st.speedSelected ? st.speedRequest : st.navSpeed) : null;
  return { altitude, request, holdSpeed };
}

export function createAutopilot(m) {
  const spec = m.spec;
  const P = spec.autopilot || {};
  const fighter = spec.category === 'fighter';
  const A = m.autopilot;            // public { on, altitude, heading, speed, mode, athr, lnav, approachRunway }
  const out = m.apOut;              // demands for the FCS / engines
  A.lnav = false;                   // lateral NAV (route) engaged
  if (A.approachRunway === undefined) A.approachRunway = null;
  const st = {
    athrI: 0, iasPrev: 0, iasRate: 0, lastLever: null,
    app: null, phase: '', geo: {}, searchT: 0, vsCmd: 0, gust: 0, stallT: 0, retard: false, rolloutT: 0,
    decrab: false, dcI: 0, bankT: 0,
    routeApp: false, inhibitSearch: false, navSeq: -1, navVer: -1, navId: null, navAlt: NaN,
    navSpeed: NaN, navMach: 0, navAuto: false, speedSelected: false, speedRequest: null,
    missed: false, again: false, lookT: 0, up: 0, upV: 0, hold: 0, holdX: 0, holdZ: 0, holdR: 0, holdLead: 0, holdHdg: NaN,
    down: false, downAlt: 0, downX: 0, downZ: 0,
    liftT: 0, liftSpeed: 0, lift: {},
    departureFlaps: 0, drag: 0, manualDrag: false, brake: false, brakeT: 0, brakeSet: 0, tas: 0, v: 0, vRate: 0, gate: 0, cfgT: 0, cfgGeo: {},
  };

  function lateralModeName() { return st.phase || (st.app && st.routeApp) ? 'LOC' : A.lnav ? 'NAV' : 'HDG'; }

  function setMode() {
    if (!A.on) { A.mode = ''; return; }
    if (st.phase === 'ROLLOUT' || st.phase === 'FLARE' || st.phase === 'LAND') { A.mode = st.phase; return; }
    let vert;
    if (st.phase === 'GS') vert = 'G/S';
    else {
      const err = A.altitude - m.altitude;
      // Do not announce altitude hold while passing through the last 200 ft.
      const holding = spec.category === 'airliner'
        ? Math.abs(err) < 25 * FT && Math.abs(m.velocity.y) < 1.5
        : Math.abs(err) < 60;
      vert = holding ? 'ALT' : err > 0 ? 'CLB' : 'DES';
    }
    A.mode = `${lateralModeName()} ${vert}${st.app && !st.phase ? ' APP' : ''}`;
  }

  function resetNav() {
    st.routeApp = false; st.inhibitSearch = false; st.navSeq = -1; st.navVer = -1; st.navId = null; st.navAlt = NaN;
    st.navSpeed = NaN; st.navMach = 0; st.navAuto = false; st.speedSelected = false; st.speedRequest = null; st.cfgT = 0;
    st.missed = false; st.hold = 0; st.down = false; st.lookT = 0;
    st.liftT = 0; st.manualDrag = !!m.sys.speedbrakeCmd;
    st.departureFlaps = !fighter && m._liftoff && m._airTime < 120 ? m.sys.flapIndex : 0;
  }

  // Both HDG and NAV need the displayed IAS, the underlying request and the lever
  // reference. Only NAV needs the rebuilt leg's fresh ids and plan for future edits.
  function restoreNavTargets(altitude, speed, request, lever) {
    if (!A.on) return false;
    if (A.lnav) {
      const nav = m.nav, route = m.route;
      if (!nav?.valid || !route?.hasActive || nav.index !== route.active) return false;
      st.navSeq = nav.seq; st.navVer = route.version; st.navId = route.activeWaypoint.id; st.navAlt = nav.alt;
      st.navSpeed = fighter ? NaN : nav.speed;   // fighters apply route speed only on a speed change
      st.navMach = planMach(nav.spdMach); st.navAuto = nav.spdAuto;
    }
    st.speedSelected = request !== null; st.speedRequest = request; st.lastLever = lever;
    A.altitude = altitude; A.speed = speed;
    setMode();
    return true;
  }

  // VLS uses the reference lift curve. At altitude the pitch controller can
  // reach its limit sooner. Solve for the requested bank at the candidate
  // Mach, independent of the aircraft's present IAS. Reuse the same lift
  // curve and angle protection as the game physics and refresh at 2 Hz.
  function limitCruiseTurn(h, bank) {
    const ad = m.ad, cp = spec.fcs?.clAlphaProt ?? .8;
    if (st.app || st.phase || m.sys.gear >= .02 || m.sys.flapPos >= .02 || ad.qbar <= 1) {
      st.liftT = 0;
      return bank;
    }
    st.liftT -= h;
    if (st.liftT <= 0) {
      st.liftT = .5;
      // Leave room for small corrections in level flight and for roll-in.
      const load = Math.max(1.04, m.fcs.nLevel(0, bank, true) + .03);
      const need = (2 * m.mass * G0 * load) / (ad.rho * ad.a * ad.a * spec.wingArea * cp);
      let lo = 0, hi = spec.limits.mmo;
      for (let i = 0; i < 13; i++) {
        const mid = .5 * (lo + hi);
        m.aero.liftParams(mid, m.cfg, st.lift);
        if (mid * mid * st.lift.CLmax < need) lo = mid;
        else hi = mid;
      }
      st.liftSpeed = casFromTas(tasFromMach(hi, ad.h), ad.h);
    }
    // Keep the requested speed intact. The instruments show the effective
    // target and the normal upper limits always apply, including MMO.
    if (A.speed < st.liftSpeed) A.speed = clampFixedWing(m, st.liftSpeed);
    // Let speed build before banking hard. Keep some steering authority
    // even if the selected height and weight exceed the model's envelope.
    if (Math.abs(bank) <= 4 * DEG) return bank;
    const available = m.nForAlpha(m.fcs.st.alphaProtA);
    if (available >= 1.20) return bank;
    const limit = available > 1.01 ? Math.max(4 * DEG, Math.acos(1.01 / available)) : 4 * DEG;
    return clamp(bank, -limit, limit);
  }

  function disarmApproach() {
    st.routeApp = false;
    st.app = null;
    if (st.down) { st.down = false; st.hold = 0; }
    // Gear and flap commands from the old approach must not bring it back.
    st.inhibitSearch = spec.category === 'airliner';
  }

  /**
   * The approach cannot be stabilised (too high, too fast or the gear still up near the runway): break it off instead of
   * diving at the runway or landing long. Level flight ahead on the final course up to a missed-approach height, or a
   * climbing circle where hills are in the way of that (goRound); the pilot is told ('nav' event) and starts the next
   * approach. The search stays off until the aircraft is cleaned up.
   * hill: there is one in the way down. A circle from here, on the present track.
   */
  function breakOff(world, hill = false) {
    const rw = st.app || m.route.approach?.rw;   // (none: a route that ends over a field without a runway for the aircraft)
    const course = hill ? Math.atan2(m.velocity.x, -m.velocity.z) : rw.course;
    st.phase = ''; st.gate = 0;
    A.lnav = false; A.heading = wrap360(course / DEG);
    A.altitude = Math.ceil(Math.max(m.altitude, rw ? rw.elevation + MISSED_H : 0) / (100 * FT)) * 100 * FT;
    // (a fighter climbs with the speed it has to spare, and nose-high near its slowest the autopilot would let go. At a hill no thrust goes into more speed)
    A.speed = clampFixedWing(m, hill ? Math.max(Math.min(A.speed, m.ias), (m.vSpeeds.vls || 0) + (fighter ? CLIMB_SPARE : 10 * KT)) : fighter ? Math.max(A.speed, (m.vSpeeds.vls || 0) + CLIMB_SPARE) : A.speed); st.speedRequest = A.speed;
    disarmApproach();
    st.inhibitSearch = true;
    st.missed = true; st.lookT = 5; st.hold = 0; st.down = false;
    if (!hill) m._emit('nav', { type: 'unstable' });
    if (hill || !straightClear(world, course, STRAIGHT)) goRound(world, rw && hill && Math.abs(wrap180((course - rw.course) / DEG)) < 60 ? [course, rw.course] : [course], hill);   // (a turn just begun over the field: also on along the valley)
  }

  function windSpeed() { const w = m._wx; return w ? Math.hypot(w.wx || 0, w.wz || 0) : 0; }

  function groundTop(world, x, z) { const g = world.getGroundHeight(x, z); return Number.isFinite(g) ? g : 0; }

  /** Slope of a climb as measured, less the higher it is; a fighter's with the gear up is far steeper. */
  function climbTable() {
    if (m.engines.some((e) => e.failed)) return 0.02;
    return fighter && m.sys.gear < 0.02 ? clamp(0.17 - 0.00001 * m.altitude, 0.05, 0.16) : clamp(0.11 - (fighter ? 0.00001 : 0.000018) * m.altitude, fighter ? 0.05 : 0.03, 0.11);
  }

  /** The slope this climb really has, over some 15 s: of what goes into speed on the way a third counts as height to come, as measured; levelling off at the selected altitude does not count. */
  function watchClimb(h) {
    const V = Math.max(m.ad.V, 50), gain = (m.velocity.y + (0.3 * m.ad.V * (m.ad.V - st.upV)) / (G0 * h)) / V;
    const fresh = st.up === 0; st.upV = m.ad.V;
    if (fresh || m.velocity.y < -2) { st.up = climbTable(); return; }
    if (m.engines.some((e) => e.failed)) st.up = Math.min(st.up, 0.05);
    if (A.altitude > m.altitude + 150) st.up = clamp(st.up + (gain - st.up) * Math.min(1, h / 15), climbFloor(), fighter ? 0.2 : 0.11);   // (the mean is held within limits, not each gust: that would read high in turbulence)
  }

  function climbFloor() { return m.engines.some((e) => e.failed) ? 0.015 : 0.03; }

  /** That slope, less over the ground with the wind behind. */
  function climbSlope(V) { return (st.up || climbTable()) * (V / (V + windSpeed())); }

  /** Height (m) of a go-around `s` m after its start: 10 s level, then up. */
  function climbed(s, V) { return m.altitude + Math.max(0, s - 10 * V) * climbSlope(V); }

  /** No hill within `far` m of the straight way ahead, climbing to the selected altitude. */
  function straightClear(world, course, far) {
    if (!world || !world.getGroundHeight) return true;
    const dx = Math.sin(course), dz = -Math.cos(course), V = Math.max(m.groundSpeed, 50), x = m._pos.x, z = m._pos.z;
    const low = Math.max(20, 0.5 * (A.altitude - groundTop(world, x, z)));   // (a low altitude selected over flat land is meant)
    for (let s = 400; s <= far; s += 400) {
      const h = Math.min(A.altitude, climbed(s, V)) - Math.min(HOLD_CLEAR, 60 + 0.03 * s, low);   // (broken off 150 m over the runway: not every rise of the ground is a hill)
      for (let k = -1; k <= 1; k++) if (groundTop(world, x + dx * s - dz * k * 400, z + dz * s + dx * k * 400) > h) return false;
    }
    return true;
  }

  /**
   * A climb in circles: of the circles on both sides of the way ahead, now or some km later, the first whose way clears the
   * ground by HOLD_CLEAR, else the one that clears it best; of the ways ahead in `courses` likewise. It ends HOLD_OVER above the highest ground around the circle.
   */
  function goRound(world, courses, hill) {
    const V = Math.max(m.ad.V, 50), fast = 1.15 * V + windSpeed();
    const R = (fast * fast) / (G0 * Math.tan((fighter ? 35 : 22) * DEG));
    const x = m._pos.x, z = m._pos.z;
    let best = -Infinity, bestTop = 0;
    for (const course of courses) {
      if (best >= HOLD_CLEAR) break;
      const dx = Math.sin(course), dz = -Math.cos(course);
      for (const lead of HOLD_LEADS) {
        let way = Infinity, wayTop = -Infinity;   // least clearance and highest ground on the way to the circle
        for (let s = 300; s <= lead + 300; s += 300) for (let k = -1; k <= 1; k++) {
          const g = groundTop(world, x + dx * s - dz * k * 200, z + dz * s + dx * k * 200);
          way = Math.min(way, climbed(s, V) - g); wayTop = Math.max(wayTop, g);
        }
        if (way <= best) break;   // (further on it only gets worse)
        for (let side = -1; side <= 1; side += 2) {
          const cx = x + dx * lead - dz * side * R, cz = z + dz * lead + dx * side * R;
          let clear = way, top = wayTop;
          for (let i = 1; i <= 72; i++) {
            const a = (i / 72) * 2 * Math.PI, along = Math.sin(a), out = -side * Math.cos(a);   // (from the centre: ahead, to the right)
            let g = -Infinity;
            for (let k = 0.8; k < 1.3; k += 0.2) g = Math.max(g, groundTop(world, cx + (dx * along - dz * out) * R * k, cz + (dz * along + dx * out) * R * k));
            clear = Math.min(clear, climbed(lead + a * R, V) - g);
            top = Math.max(top, g);
          }
          // (further into a valley that the way there does not clear either: only for much)
          if (clear > best + (lead > 0 && way < 0 ? 100 : 0)) { best = clear; bestTop = top; st.hold = side; st.holdX = cx; st.holdZ = cz; st.holdR = R; st.holdLead = lead; st.holdHdg = wrap360(course / DEG); }
        }
        if (best >= HOLD_CLEAR) break;
      }
    }
    A.altitude = Math.min(Math.max(A.altitude, Math.ceil((bestTop + HOLD_OVER) / (100 * FT)) * 100 * FT), spec.serviceCeiling ?? 12500);
    A.heading = st.holdHdg;
    if (!A.athr) { A.athr = true; st.athrI = m._leverPower(); st.lastLever = null; }   // (a fighter's lever may be at idle: the climb needs thrust)
    m._emit('nav', { type: 'hold', on: hill });
  }

  /** In the circle: the next 90 s of it, as it is flown (the wind widens it), HOLD_OVER over the ground. On the way to it: that way and all of the circle. */
  function holdAbove(world) {
    const dx = m._pos.x - st.holdX, dz = m._pos.z - st.holdZ, d = Math.max(Math.hypot(dx, dz), 0.5 * st.holdR), from = Math.atan2(dx, -dz);
    let top = -Infinity;
    if (st.holdLead > 0) {
      const c = st.holdHdg * DEG, sx = Math.sin(c), sz = -Math.cos(c), left = -(dx * sx + dz * sz);
      for (let s = 0; s <= left + 300; s += 300) for (let k = -1; k <= 1; k++) top = Math.max(top, groundTop(world, m._pos.x + sx * s - sz * k * 200, m._pos.z + sz * s + sx * k * 200));
      top = Math.max(top, ringTop(world, st.holdX, st.holdZ, st.holdR));
    } else for (let s = 0, far = 90 * Math.max(m.groundSpeed, 50); s <= far; s += 300) {
      const a = from + (st.hold * s) / d;
      for (let k = 0.9; k < 1.15; k += 0.1) top = Math.max(top, groundTop(world, st.holdX + Math.sin(a) * d * k, st.holdZ - Math.cos(a) * d * k));
    }
    const alt = Math.ceil((top + HOLD_OVER) / (100 * FT)) * 100 * FT;
    if (alt > A.altitude) A.altitude = Math.min(alt, spec.serviceCeiling ?? 12500);
  }

  /**
   * On the final and too high to come down to the glide path on what is left of it: lose the height in a circle that comes back
   * to this very place, where there is room for one above the ground and no hill in the glide path from here on. Looked for
   * every second, the first such place is taken.
   */
  function circleDown(world) {
    const rw = st.app, g = st.geo, tan = rw.gsTan ?? GS_TAN, dev = m.altitude - g.gsAlt;
    if (g.along < 6000 || dev < 150 || Math.abs(g.lateral) > 250 || Math.abs(wrap180((Math.atan2(m.velocity.x, -m.velocity.z) - rw.course) / DEG)) > 10) return;
    // (what the way to the 300 m gate takes off at the most, as measured: no circle for less; and what is surely left to it)
    const left = Math.max(0, g.along - 300 / tan), spare = left * (fighter ? 0.064 : 0.024);
    if (dev < left * (fighter ? 0.125 : 0.05)) return;
    const fast = Math.max(m.ad.V, 50) + windSpeed();
    const R = (fast * fast) / (G0 * Math.tan((fighter ? 41 : 23) * DEG)), x = m._pos.x, z = m._pos.z;
    for (let s = 1000 + AIM_DIST; s <= g.along; s += 200) if (rw.elevation + s * tan - groundTop(world, rw.aimX - rw.dx * s, rw.aimZ - rw.dz * s) < 20) return;
    let side = 0, low = g.gsAlt + spare - HOLD_CLEAR;
    for (let k = -1; k <= 1; k += 2) {
      const top = ringTop(world, x - rw.dz * k * R, z + rw.dx * k * R, R);
      if (top < low) { low = top; side = k; }
    }
    if (!side) return;
    st.phase = ''; st.down = true; st.downAlt = Math.round((g.gsAlt + spare) / (100 * FT)) * 100 * FT; st.downX = x; st.downZ = z;
    st.hold = side; st.holdX = x - rw.dz * side * R; st.holdZ = z + rw.dx * side * R; st.holdR = R; st.holdLead = 0;
    m._emit('nav', { type: 'down' });
  }

  /** On the way down in the circle: ground less than 60 m under its next 60 s (terrain data that came later). */
  function circleBlocked(world) {
    const dx = m._pos.x - st.holdX, dz = m._pos.z - st.holdZ, d = Math.max(Math.hypot(dx, dz), 0.5 * st.holdR), from = Math.atan2(dx, -dz);
    const gs = Math.max(m.groundSpeed, 50), sink = Math.min(m.velocity.y, 0);
    for (let t = 2; t <= 60; t += 2) {
      const a = from + (st.hold * gs * t) / d, h = Math.max(Math.min(m.altitude, st.downAlt), m.altitude + sink * t);
      for (let k = 0.9; k < 1.15; k += 0.1) if (h - groundTop(world, st.holdX + Math.sin(a) * d * k, st.holdZ - Math.cos(a) * d * k) < 60) return true;
    }
    return false;
  }

  /** Highest ground (m) under a circle and a little beside it. */
  function ringTop(world, cx, cz, R) {
    let top = -Infinity;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * 2 * Math.PI, e = Math.sin(a) * R, n = Math.cos(a) * R;
      for (let k = 0.8; k < 1.3; k += 0.2) top = Math.max(top, groundTop(world, cx + e * k, cz + n * k));
    }
    return top;
  }

  /** Heading (rad) on the circle, straight on until it begins. */
  function holdHeading() {
    const vx = m.velocity.x, vz = m.velocity.z, dx = m._pos.x - st.holdX, dz = m._pos.z - st.holdZ, d = Math.hypot(dx, dz);
    if (st.holdLead > 0) {
      // (abeam of the centre, a little early for the roll)
      const c = st.holdHdg * DEG;
      if (-(dx * Math.sin(c) - dz * Math.cos(c)) > 2 * m.groundSpeed) return c;
      st.holdLead = 0;
    }
    const track = Math.atan2(dx, -dz) + st.hold * (0.5 * Math.PI + clamp((1.5 * (d - st.holdR)) / st.holdR, -1, 1));
    const drift = wrap180((m.ad.psi - Math.atan2(vx, -vz)) / DEG) * DEG;
    return track + clamp(drift, -0.3, 0.3);
  }

  /**
   * A hill in the way within the next 35 s and 1.5 km: on the final, down to 1 km before the runway, less than 8 m under the way
   * to the glide path and along it; before it, less than 30 m under the legs with a height of their own, further on in a climb and
   * on a route without an approach, climbing as steeply as it has been; less than 20 m (more in a fast descent) under the next 14 s as
   * it flies now.
   */
  function hillAhead(world, navOk) {
    const gs = Math.max(m.groundSpeed, 50), far = 35 * gs + 1500, STEP = 200;
    const dive = Math.max(0.1, -m.velocity.y / gs);   // (down to the selected altitude as steep as now)
    let x = m._pos.x, z = m._pos.z, h = m.altitude;
    // the turn as it is flown, onto the final too: a fast aircraft swings wide of the legs
    const climb = A.altitude >= m.altitude + 60, vx = m.velocity.x, vz = m.velocity.z, sink = climb ? m.velocity.y : Math.min(m.velocity.y, 0), rate = (G0 * Math.tan(Math.min(Math.abs(m.ad.phi), 60 * DEG))) / gs;
    let track = Math.atan2(vx, -vz), left = wrap180(((navOk ? m.nav.trackCmd : track) - track) / DEG) * DEG, px = x, pz = z;
    const turning = Math.abs(left) > 10 * DEG && (!st.app || Math.abs(m.ad.phi) > 10 * DEG);   // (onto the final: round once it is banked, until then straight on)
    let low = h;
    const DT = 0.25;   // (a narrow ridge lies between two points a second apart)
    for (let t = DT; navOk && !st.phase && t <= 14; t += DT) {
      const turn = turning || !st.app ? clamp(left, -rate * DT, rate * DT) : 0;
      track += turn; left -= turn;
      px += Math.sin(track) * gs * DT; pz -= Math.cos(track) * gs * DT;
      // (a climb selected in a descent: that ends in some 4 s; the faster it sinks the less sure the height. Down to the selected altitude the descent eases over the last 7 s)
      low = climb ? h + sink * (sink < 0 ? Math.min(t, 4) : t) : low + DT * Math.max(sink, Math.min(0, (A.altitude - low) / 7));
      if (low - groundTop(world, px, pz) < 20 + 0.5 * Math.max(0, -m.velocity.y - 10)) return true;
    }
    if (st.app) {
      const rw = st.app, g = approachGeometry(rw, x, z, st.geo), tan = rw.gsTan ?? GS_TAN;
      if (!st.phase && g.along < 1000 + AIM_DIST) return !straightClear(world, rw.course, STRAIGHT_ON);   // (past the runway without the glide path: straight on)
      const steep = tan + (st.phase ? (fighter ? 17 : 8) / gs : 0);   // (above the path: down to it as fast as update() goes)
      const below = !st.phase && h < g.gsAlt;   // (not on the glide path yet: down to the selected altitude before it)
      for (let s = STEP; s <= far; s += STEP) {
        const along = g.along - s, side = g.lateral * Math.max(0, 1 - s / 3000);
        if (along < 1000 + AIM_DIST) break;
        let path = Math.min(h, Math.max(rw.elevation + along * tan, h - steep * s));
        if (below) path = Math.min(path, Math.max(A.altitude, h - dive * s));
        if (path - groundTop(world, rw.aimX - rw.dx * along - rw.dz * side, rw.aimZ - rw.dz * along + rw.dx * side) < 8) return true;
      }
      return false;
    }
    if (!navOk) return false;
    if (climb && m.nav.index < 1 && !st.again) return false;   // (the first leg of the way out is the plan's: only what is right ahead. Not of a route chosen after a go-around or a circle)
    const up = ((st.up || climbTable()) * Math.max(m.ad.V, 50)) / gs;
    const LEG_STEP = 100, W = m.route.waypoints, all = !m.route.approach, reach = climb ? STRAIGHT : all ? Math.max(STRAIGHT_ON, (2 * gs * gs) / (G0 * Math.tan((fighter ? 35 : 22) * DEG))) : far;   // (a route without an approach is looked at all the way, and as far as a circle is wide: nobody plans its end. A climb further still: a valley that it does not get out of is wider here than there)
    let s = 0, ux = Math.sin(Math.atan2(vx, -vz)), uz = -Math.cos(Math.atan2(vx, -vz));
    for (let i = m.nav.index; i < W.length && s < reach; i++) {
      // (far beside the present leg and already on the way back to it: first across to it, as LNAV flies, then along it)
      const b = W[i];
      let cx = x, cz = z, d1 = 0;
      if (i === m.nav.index && Math.abs(m.nav.xtk) > 500 && Math.abs(wrap180((m.nav.trackCmd - Math.atan2(vx, -vz)) / DEG)) < 30 && !(b.kind === 'wpt' && b.fixedAlt && b.fixedSpd)) {
        const turn = m.nav.trackCmd - m.nav.course, toGo = m.nav.legLength - m.nav.along;
        if (Math.sin(turn) * m.nav.xtk < 0 && toGo > 0) {
          d1 = Math.min(-m.nav.xtk / Math.sin(turn), toGo / Math.max(Math.cos(turn), 0.1));
          cx += d1 * Math.sin(m.nav.trackCmd); cz -= d1 * Math.cos(m.nav.trackCmd);
        }
      }
      const d2 = Math.hypot(b.x - cx, b.z - cz), len = d1 + d2, alt = b.kind === 'thr' ? h : i === m.nav.index ? A.altitude : m.route.altFor(b) ?? h, from = h;
      if (!(b.fixedAlt || all) || b.kind === 'thr') return false;
      const n = Math.max(1, Math.ceil(len / LEG_STEP)), step = len / n;
      for (let k = 1; k <= n && s < reach; k++) {
        s += step;
        if (alt >= from) h = Math.min(alt, h + up * step);
        else h = !fighter && !all && len >= 3000 ? from + ((alt - from) * k) / n : Math.max(alt, h - 0.1 * step);
        const u = (len * k) / n, on = u < d1 ? u / d1 : d2 > 0 ? (u - d1) / d2 : 1;
        if (h - (u < d1 ? groundTop(world, x + (cx - x) * on, z + (cz - z) * on) : groundTop(world, cx + (b.x - cx) * on, cz + (b.z - cz) * on)) < 30) return true;
      }
      if (d2 > 1) { ux = (b.x - cx) / d2; uz = (b.z - cz) / d2; }
      x = b.x; z = b.z;
    }
    // (such a route ends here: straight on from its last point, where only a circle begun before it may have room)
    for (let d = STEP; all && s < reach && s + d <= reach; d += STEP) if (h - groundTop(world, x + ux * d, z + uz * d) < 30) return true;
    return false;
  }

  /**
   * Approach gates, placed on the glide path (so a high aircraft meets them too): where the path is 300 m above the
   * runway what is left must be recoverable, at 150 m (500 ft) the approach must be stabilised: on the path, near VAPP,
   * gear down. Checked once each.
   */
  function stabilised(g) {
    const hPath = g.gsAlt - st.app.elevation, dev = m.altitude - g.gsAlt, fast = m.ias - (m.vSpeeds.vapp || 0);
    if (st.gate < 1 && hPath < 300) { st.gate = 1; if (dev > 120 || fast > 80 * KT) return false; }
    if (st.gate < 2 && hPath < 150) { st.gate = 2; if (dev > 20 || fast > 25 * KT || m.sys.gear < 0.98) return false; }
    return true;
  }

  /**
   * Rate of descent (m/s, positive) that the drag of the present configuration sustains at a constant airspeed with
   * idle thrust: what a descent may use without speeding up.
   */
  function idleSink() {
    return (m.ad.qbar * spec.wingArea * m.cd.CD * m.ad.V) / (m.mass * G0);
  }

  /**
   * Airspeed for the energy management, without the gusts: the balance of thrust, drag and flight path gives the
   * acceleration, the measured airspeed corrects it slowly. st.v (IAS), st.vRate (its trend). The measured IAS alone
   * swings by several m/s in turbulence and would work the speedbrake at every gust.
   */
  function trackSpeed(h) {
    const ad = m.ad, V = Math.max(ad.V, 30);
    // (in the clouds' draughts: the climb through the air. Held level in sinking air an aircraft climbs through it; without this it seemed ever faster
    // than it was, and the thrust was taken away)
    const vs = m._wx && m._wx.air ? ad.vs - m._wx.air.y : ad.vs;
    const acc = (m.pp.st.thrust - ad.qbar * spec.wingArea * m.cd.CD) / m.mass - (G0 * vs) / V;
    st.tas += acc * h + (ad.V - st.tas) * Math.min(1, h / SPD_TAU);
    const v = st.tas * (ad.ias / V);
    st.vRate += ((v - st.v) / Math.max(h, 1e-4) - st.vRate) * Math.min(1, h / 1.0);
    st.v = v;
  }

  /**
   * Rate of a descent that wants `want` m/s with `excess` m/s above its target speed. Never zero (an aircraft that is
   * fast and high would stay high), but without the part the drag cannot absorb: over SPD_BAND the wanted rate fades
   * into the one that holds the speed; beyond it up to half of the drag slows the aircraft instead.
   */
  function descentRate(want, excess) {
    if (excess <= SPD_TOL) return want;
    const over = excess - SPD_TOL;
    const keep = idleSink() * (1 - 0.5 * clamp((over - SPD_BAND) / 15, 0, 1));
    return keep >= want ? want : want + (keep - want) * clamp(over / SPD_BAND, 0, 1);
  }

  function engage() {
    if (m.crashed || m.wow || m.agl < 30) return false;
    A.on = true; A.athr = true;
    A.altitude = Math.round(m.altitude / (100 * FT)) * 100 * FT;
    A.heading = wrap360(m.heading);
    A.speed = Math.max(m.ias, (m.vSpeeds.vls || 0) + (fighter ? 5 * KT : 0));   // engaged while slow (e.g. to silence a disconnect alert): at least VLS; a fighter, which climbs with the speed it has over it, a little more
    st.athrI = m._leverPower();
    st.iasPrev = m.ias; st.iasRate = 0;
    st.tas = m.ad.V; st.v = m.ad.ias; st.vRate = 0;
    st.lastLever = null;
    st.app = null; st.phase = ''; st.retard = false; st.searchT = 0; st.gust = 0; st.stallT = 0;
    resetNav();
    if (m._liftoff && m._airTime < 120) st.again = false;   // (a new flight)
    st.up = 0;
    // a route with a leg to fly: NAV, the first leg from the present position
    A.lnav = !!(m.route && m.route.hasActive);
    if (A.lnav) m.route.restartLeg();
    m.fcs.st.holding = false;
    setMode();
    m._emit('autopilot', { on: true, mode: A.mode });
    return true;
  }

  /** Map "Rotayı uç": engage in NAV, or switch an engaged autopilot from HDG to NAV. */
  function engageNav() {
    if (!(m.route && m.route.hasActive)) return false;
    if (!A.on) return engage();
    if (st.phase) return false;       // LOC / G/S captured: the approach stays
    A.lnav = true;
    if (!A.athr) { A.athr = true; st.athrI = m._leverPower(); st.lastLever = null; }   // re-arms a fighter's route A/THR
    st.again = st.again || st.missed;
    resetNav();
    if (st.app) st.app = null;
    m.route.restartLeg();
    setMode();
    return true;
  }

  function disengage(reason = '') {
    if (!A.on) return;
    A.on = false; A.athr = false; A.lnav = false;
    out.active = false; st.drag = 0; st.brake = false; st.brakeSet = 0;
    st.phase = ''; st.app = null; st.routeApp = false; st.again = !m.wow && (st.again || st.missed); st.missed = false; st.hold = 0; st.down = false;
    // hand the thrust back without a jump: the input lever is synced to the current autothrust setting
    m.pendingThrottle = m._effectiveLever();
    m._leverTarget = m.pendingThrottle;
    m._leverLatched = true; m._leverRef = null;     // keep that thrust until the input lever is synced / moved
    m._lever = m._leverTarget;
    m.fcs.st.holding = false;
    A.mode = '';
    m._emit('autopilot', { on: false, reason });
  }

  function toggle() { if (A.on) disengage('pilot'); else engage(); }

  /** Autothrottle off, autopilot on (fighter route + throttle input): the lever takes the present thrust. */
  function athrOff() {
    A.athr = false;
    m.pendingThrottle = m._effectiveLever();
    m._leverTarget = m.pendingThrottle;
    m._leverLatched = true; m._leverRef = null;
    m._lever = m._leverTarget;
    m._emit('nav', { type: 'athr', on: false });
  }

  function update(h, inp, world) {
    out.active = A.on;
    out.nCmd = null; out.pCmd = null; out.power = null; out.pedal = null; out.groundPitch = null;
    if (!A.on) { if (m.assist && m.assist.on) m.assist.law(h, inp, out); return; }   // assisted flight (src/flight/assist.js)
    const ad = m.ad;
    // ---- automatic disconnects
    // the clouds' air: one gust can stall a wing for a moment, and an autopilot that lets go right there helps nobody; it holds on for up to 3 s
    let stalled = m.stalled;
    if (stalled && m._wx && m._wx.air) { st.stallT += h; stalled = st.stallT > 3; } else st.stallT = 0;
    if (m.crashed || (!m.wow && (Math.abs(ad.phi) > 50 * DEG || ad.theta > 30 * DEG || ad.theta < -25 * DEG || stalled))) { disengage('limit'); return; }
    if (m.wow && st.phase !== 'ROLLOUT' && st.phase !== 'FLARE') { disengage('ground'); return; }
    trackSpeed(h);
    const captured = st.phase === 'GS' || st.phase === 'LAND' || st.phase === 'FLARE' || st.phase === 'ROLLOUT';
    const stick = Math.max(Math.abs(inp.pitch ?? 0), Math.abs(inp.roll ?? 0));
    if ((captured || (st.missed && st.hold)) && stick > 0.3) { disengage('stick'); return; }

    // ---- pilot adjusts the targets
    // the pilot turns, or selects a heading: the go-around ends
    if (st.missed && (Math.abs(inp.roll ?? 0) > 0.3 || (st.hold && A.heading !== st.holdHdg))) { st.missed = false; st.hold = 0; }
    if (!captured) {
      A.altitude = clamp(A.altitude + (inp.pitch ?? 0) * (fighter ? 40 : 10) * h, 0, spec.serviceCeiling ?? 12500);
      A.heading = wrap360(A.heading + (inp.roll ?? 0) * (fighter ? 15 : 6) * h);
    }
    const lever = inp.throttle ?? 0;
    if (st.lastLever != null && !st.retard) {
      const d = lever - st.lastLever;
      // route: a fighter's throttle movement takes the thrust back (A/THR off, AP stays); otherwise it moves the target
      if (d !== 0 && fighter && A.lnav && A.athr) athrOff();
      else if (d !== 0) {
        A.speed = clamp(A.speed + d * (fighter ? 120 : 60), m.vSpeeds.vls || 50, (spec.limits.vmo ?? 180) - 3);
        st.speedSelected = true;
        st.speedRequest = A.speed;
      }
    }
    st.lastLever = lever;

    // ---- LNAV (route): altitude / speed targets per leg, approach arming for the selected runway
    const nav = m.nav;
    let navOk = A.lnav && !!nav && nav.valid;
    // A sequenced threshold still has the selected runway. Removing the
    // approach on the chart or detaching the route does not.
    if (st.routeApp && !navOk && (!A.lnav || m.route?.approach?.rw !== st.app)) {
      if (spec.category === 'airliner' && st.phase === 'GS') {
        // The selected altitude may be far above or below by now. Level off here instead.
        st.phase = '';
        A.altitude = m.altitude;
        A.heading = wrap360(ad.psi / DEG);
        st.speedRequest = A.speed;
      }
      if (!st.phase) disarmApproach();
    }
    if (A.lnav && !navOk && !st.phase && !st.routeApp) {
      // route flown to its end (or cleared): hold the present heading
      A.lnav = false; A.heading = wrap360(ad.psi / DEG); A.speed = clampFixedWing(m, A.speed);   // keep a safe speed
      st.missed = true; st.lookT = 5;   // (no way planned from here on: it looks for hills as after a go-around)
      m._emit('nav', { type: 'end' });
    }
    if ((A.lnav || st.app) && !captured && Math.abs(inp.roll ?? 0) > 0.3) {
      // the pilot turns: heading select (HDG); the route stays for later ("Rotayı uç" on the map)
      A.lnav = false; navOk = false; A.heading = wrap360(ad.psi / DEG); A.speed = clampFixedWing(m, A.speed);
      const armed = !!st.app;
      if (armed || st.routeApp || spec.category === 'airliner') disarmApproach();
      if (armed) st.inhibitSearch = true;   // (a fighter's too: with the gear down the search would find the same runway again)
      m._emit('nav', { type: 'hdg' });
    }
    if (navOk) {
      // The chart also increments version for speed changes and edits to future
      // points. Only a new leg or a changed plan for THIS point replaces a trim.
      const id = m.route.waypoints[nav.index].id;
      const newLeg = newNavLeg(st, id, nav.seq);
      if (newLeg || m.route.version !== st.navVer) {
        if (!st.phase) A.altitude = navAltitude(spec, st, newLeg, nav.alt, A.altitude);
        st.navSeq = nav.seq; st.navVer = m.route.version; st.navId = id; st.navAlt = nav.alt;
      }
      if (Number.isFinite(nav.speed)) {
        const mach = planMach(nav.spdMach);
        const changed = fighter ? nav.speed !== st.navSpeed : newLeg || speedPlanChanged(st, nav.spdAuto, mach, nav.speed);
        st.navSpeed = nav.speed; st.navMach = mach; st.navAuto = nav.spdAuto;
        if (changed) st.speedSelected = false;
        if (!st.phase && (changed || !fighter)) {
          if (!st.speedSelected) st.speedRequest = nav.speed;
          A.speed = clampFixedWing(m, st.speedRequest);
        }
      }
      if (!st.phase) {
        if (nav.appArm && nav.rw) {
          if (spec.category === 'airliner' || st.app !== nav.rw) { st.app = nav.rw; st.routeApp = true; }
        } else if (st.routeApp) disarmApproach();
      }
    }

    // ---- approach arming / guidance
    if (st.phase === 'GS' && !stabilised(st.geo)) { breakOff(world); navOk = false; }
    watchClimb(h);
    st.lookT -= h;
    if (st.lookT <= 0 && world && world.getGroundHeight) {
      st.lookT = 1;
      if (st.phase === '' || st.phase === 'GS' || st.phase === 'LAND') {
        if (st.down) {
          // (down, and back where it began: on along the final)
          if (circleBlocked(world)) { breakOff(world, true); navOk = false; }
          else if (m.altitude < st.downAlt + 60 && Math.hypot(m._pos.x - st.downX, m._pos.z - st.downZ) < 2 * m.groundSpeed && Math.abs(wrap180((ad.psi - st.app.course) / DEG)) < 25) { st.down = false; st.hold = 0; }
        } else if (st.app || navOk) {
          if (hillAhead(world, navOk)) { breakOff(world, true); navOk = false; }
          else if (st.app) circleDown(world);
        } else if (st.hold) {
          holdAbove(world);
        } else if (st.missed) {
          st.lookT = 5;
          if (!straightClear(world, A.heading * DEG, STRAIGHT_ON)) goRound(world, [A.heading * DEG], false);
        }
      }
    }
    const configured = m.sys.gearHandleDown || m.flapIndexTarget >= (P.appFlap ?? 99);
    if (!configured) st.inhibitSearch = false;
    // Do not let a gear-down field overflight shortcut a planned reversal.
    const vector = navOk && nav.kind === 'wpt' && m.route.waypoints[nav.index].fixedAlt && m.route.waypoints[nav.index].fixedSpd;
    const wantApp = st.routeApp || (configured && !st.inhibitSearch && !vector);
    if (wantApp && !st.app && world && world.runways) {
      st.searchT -= h;
      if (st.searchT <= 0) { st.searchT = 0.5; st.app = findApproach(world.runways, m._pos.x, m._pos.z, ad.psi, 35000, A.approachRunway, A.approachRunway ? null : world); }   // (a runway selected on the chart stays the pilot's)
      // (on the way to an approach of the route: not from a leg beside the field that is too close to come down from here)
      if (st.app && navOk && m.route.approach) {
        const g = approachGeometry(st.app, m._pos.x, m._pos.z, st.geo);
        if (m.altitude - g.gsAlt > Math.max(0, g.along - 300 / (st.app.gsTan ?? GS_TAN)) * (fighter ? 0.125 : 0.05)) st.app = null;
      }
    }
    if (!wantApp && st.app && !st.phase) { st.app = null; if (st.down) { st.down = false; st.hold = 0; } }
    if (st.app || navOk) { st.missed = false; if (!st.down) st.hold = 0; }
    let hdgCmd = A.heading * DEG;
    if (st.hold && !st.down) { hdgCmd = holdHeading(); A.heading = st.holdHdg = wrap360(hdgCmd / DEG); }
    if (navOk && !st.app) {
      // commanded track → heading (drift correction: heading − track)
      const vx = m.velocity.x, vz = m.velocity.z;
      const drift = Math.hypot(vx, vz) > 20 ? wrap180((ad.psi - Math.atan2(vx, -vz)) / DEG) * DEG : 0;
      hdgCmd = nav.trackCmd + clamp(drift, -0.3, 0.3);
      A.heading = wrap360(hdgCmd / DEG);
    }
    let vsCmd, flareFF = 0;
    const V = Math.max(ad.V, 30);
    if (st.app) {
      const g = approachGeometry(st.app, m._pos.x, m._pos.z, st.geo);
      const gsSpeed = Math.hypot(m.velocity.x, m.velocity.z);
      // localizer: steer the cross-track velocity toward the centerline (intercept angle <= 30°)
      const vLatDes = clamp(-g.lateral / 18, -gsSpeed * 0.5, gsSpeed * 0.5);
      const trackCmd = st.app.course + Math.asin(clamp(vLatDes / Math.max(gsSpeed, 30), -0.5, 0.5));
      // weather or an engine out: drift correction (heading − track), as NAV: a cross wind holds the centerline crabbed, and
      // on one engine the aircraft slips along its nose (without it the localizer settled 32 m beside the runway's middle, a
      // 737, or 43 m, an A320: wheels on the grass). Else the law is the old one, bit for bit
      if ((m._wx && m._wx.windy) || m.fx.pedalDirect || m.fx.thrustYawComp) {
        const driftL = gsSpeed > 20 ? wrap180((ad.psi - Math.atan2(m.velocity.x, -m.velocity.z)) / DEG) * DEG : 0;
        hdgCmd = trackCmd + clamp(driftL, -0.3, 0.3);
      } else hdgCmd = trackCmd;
      if (st.down) { hdgCmd = holdHeading(); A.altitude = st.downAlt; }
      A.heading = wrap360(hdgCmd / DEG);
      if (!st.phase && !st.down) {
        // glide slope capture when established laterally and at / above the beam
        if (Math.abs(g.lateral) < 250 && m.altitude > g.gsAlt - 40 && g.along > 800) { st.phase = 'GS'; st.gate = 0; }
      }
      // (a hill under the final is not the runway: LAND after the last gate, the flare near the runway's height)
      if (st.phase === 'GS' && m.agl < 120 && st.gate > 1) st.phase = 'LAND';
      if ((st.phase === 'LAND' || st.phase === 'GS') && m.altitude - st.app.elevation < 60 && m.agl < (P.flareHeight ?? 15)) st.phase = 'FLARE';
      if (st.phase === 'FLARE' && m.wow) {
        // fighters have no autoland rollout: the autopilot hands over at touchdown, with a light wheel brake that runs
        // the aircraft to a stop until the pilot brakes or adds thrust (fixedwing.js _systems)
        if (fighter) { m.sys.autobrake = spec.autobrake?.landing ?? 'MED'; disengage('touchdown'); return; }
        st.phase = 'ROLLOUT'; st.rolloutT = 0;
      }
      if (st.phase) {   // (the selected altitude stays what the pilot selected: the path has its own height, g.gsAlt)
        // approach speed once configured
        const vapp = m.vSpeeds.vapp;
        if (vapp && m.flapIndexTarget >= (P.appFlap ?? 0)) A.speed = moveToward(A.speed, vapp, 1.0 * h);
      }
      if (st.phase === 'GS' || st.phase === 'LAND') {
        // on the path: ±3 m/s around its rate. Captured from above: a steeper intercept down to 300 m above the ground,
        // as far as the drag allows when it is also fast
        const path = gsSpeed * (st.app.gsTan ?? GS_TAN), dev = m.altitude - g.gsAlt;
        const extra = (fighter ? 14 : 5) * clamp((m.agl - 300) / 150, 0, 1) * clamp((dev - 20) / 40, 0, 1);
        let dn = 3 + extra;
        if (dev > 20) dn = Math.min(dn, Math.max(1, descentRate(path + dn, st.v - A.speed) - path));
        vsCmd = -path + clamp(-dev * 0.15, -dn, 3);
      } else if (st.phase === 'FLARE') {
        // exponential flare toward flareSink, never steeper than the glide path's descent (at 15 m the law alone asked
        // for ~5 m/s against ~3.7 on the path: the nose went down first). Airliners: the command's own rate,
        // d(vsCmd)/dt = -vs / τ, fed forward into the load factor (the flight-path loop lags a ramp by ~1 m/s: the
        // touchdown came at ~300 fpm, not the flareSink's ~90 fpm). Fighters (no autoland; tail clearance): without it.
        // (An airliner holds the path rate from flareHeight down to ~10 m, without the GS altitude correction: the
        // round-out proper starts there, and the feed-forward steps in (~0.1 g) as the clamp lets go.)
        // A sloping runway: the sink is measured against its surface (0.8 % down falls away at the flareSink itself: the
        // aircraft floated 1.4 km). `rise`: vertical speed of the runway under the aircraft.
        const hw = Math.max(m.agl, 0), tau = P.flareTau ?? 3.2, vsPath = -gsSpeed * st.app.gsTan, rise = gsSpeed * (st.app.slope || 0);
        vsCmd = Math.max(rise - ((P.flareSink ?? 0.45) + hw / tau), vsPath);
        flareFF = !fighter && vsCmd > vsPath ? (rise - ad.vs) / tau : 0;
        if (hw < (P.retardHeight ?? 6)) st.retard = true;
      }
    }
    // HDG inherits the height and speed when a pilot turns off a route.
    // Keep the request separate so a temporary limit never ratchets it down.
    if (spec.category === 'airliner' && !A.lnav && !st.app && !st.phase) {
      st.speedRequest ??= A.speed;
      A.speed = clampFixedWing(m, st.speedRequest);
    }

    // ---- lateral: heading → bank → roll rate
    // (a fighter that has lost an engine turns wider below its approach speed: in a 45° bank it sinks, pulls into the angle-of-attack limit and the
    // autopilot lets go. Near the ground no steeper than its wing holds up without sinking at all: the F-4 turned into the ground. With its engines
    // it may sink in the turn and gain the speed: held up at 8 km the KAAN and the F-35 slowed until the autopilot let go)
    let bankMax = (P.bankMax ?? (fighter ? 45 : 25)) * DEG;
    if (fighter && m.fx.thrustYawComp) {
      const qS = m.ias / (m.vSpeeds.vs1g || 1), qA = m.ias / (m.vSpeeds.vapp || 1), nHold = 0.85 * qS * qS, nTurn = Math.max(nHold, 1.6 * qA * qA);
      bankMax = Math.min(bankMax, Math.acos(1 / clamp(nTurn + (nHold - nTurn) * clamp((420 - m.agl) / 150, 0, 1), 1.06, 2)));
    }
    const hdgErr = wrap180((hdgCmd - ad.psi) / DEG) * DEG;
    // NAV: fighters (30°/s roll rate) tighten the heading law so turns roll out on the new leg
    const Khdg = fighter && ((navOk && !st.app) || (st.routeApp && !st.phase)) ? NAV_KHDG_FIGHTER : (P.Khdg ?? 2.0);
    let bankCmd = clamp(hdgErr * Khdg, -bankMax, bankMax);
    if (st.hold && st.holdLead <= 0) bankCmd = clamp(hdgErr * Khdg + st.hold * Math.atan((m.groundSpeed * m.groundSpeed) / (G0 * st.holdR)), -bankMax, bankMax);
    if (spec.category === 'airliner') bankCmd = limitCruiseTurn(h, bankCmd);
    // a fighter on one engine: the rudder that holds the live one pushes the aircraft aside, and a degree of steady bank holds the rudder. On the
    // approach that bank is trimmed: else the heading law kept an error for it, and the localizer settled 14 m (KAAN) to 31 m (NF-5) beside the middle
    // (not in a turn, whose bank it took for the trim: from 1.5 km to the side the NF-5 came down 45 m beside the middle)
    if (m.fx.thrustYawComp && st.app) { if (Math.abs(bankCmd) < 5 * DEG) st.bankT = clamp(st.bankT + (ad.phi - st.bankT) * Math.min(1, h / 8), -4 * DEG, 4 * DEG); bankCmd += st.bankT; } else st.bankT = 0;
    // Pitch and thrust must agree on the attainable IAS. A stale higher request
    // can otherwise stop a climb indefinitely with ample engine power left.
    let spd = A.lnav ? clampFixedWing(m, A.speed) : A.speed;
    // (in a circle no faster than its radius allows)
    if (st.hold) spd = Math.min(spd, Math.max(m.vSpeeds.vls || 0, (Math.sqrt(st.holdR * G0 * Math.tan((fighter ? 41 : 23) * DEG)) - windSpeed()) * (m.ias / V)));
    // the clouds' air: a fighter near its slowest speed flies faster by half of the wind and the gusts, 20 kt at most, as a pilot would (the wind of a
    // microburst turns quicker than its engine answers, and the autopilot let go at the stall). Airliners have their own margins and keep them
    if (fighter && m._wx && m._wx.air) {
      const B = m._wx.air, want = Math.min(20 * KT, 0.5 * Math.hypot(B.x, B.z) + 1.5 * B.shake);
      st.gust = moveToward(st.gust, st.phase === 'FLARE' ? 0 : want, (want > st.gust ? 2 : 0.3) * h);
      spd += st.gust * clamp((1.5 * (m.vSpeeds.vls || 0) - spd) / 10, 0, 1);
    } else st.gust = 0;
    if (vsCmd == null) {
      const err = A.altitude - m.altitude;
      const vsMax = P.vsMax ?? (fighter ? 60 : 12);
      vsCmd = clamp(err * 0.12, -Math.min(vsMax, V * MAX_PATH), vsMax);
      // speed protection of the vertical modes: a climb waits for the target speed, a descent gives up rate but never
      // stops. With A/THR off (a fighter's route, the lever moved) the pilot owns the speed: the route's target, which
      // nothing flies any more, must not hold the aircraft at its height; only the aircraft's limits do
      const sRef = fighter ? A.speed : spd;
      const sLow = A.athr ? sRef : Math.min(sRef, (m.vSpeeds.vls || 0) * 1.3);
      const sHigh = A.athr ? sRef : clampFixedWing(m, 999);
      if (vsCmd > 0 && sLow - m.ias > 3) vsCmd = Math.max(0, vsCmd - (sLow - m.ias - 3) * 1.2);
      // (a fighter climbs with the speed it has to spare: asked for 50 m/s at the approach speed, most go-arounds ended at the stall and the autopilot let go)
      if (vsCmd > 0 && fighter) vsCmd = Math.min(vsCmd, Math.max(0, (m.ias - (m.vSpeeds.vls || 0) + 1) * 4));
      if (vsCmd > 0 && fighter) vsCmd = Math.min(vsCmd, V * Math.sin(Math.max(2 * DEG, (m.sys.gear > 0.5 || st.missed ? 20 : 24) * DEG - ad.alpha)));   // (the nose under 24°, on all its engines too: at 30° the autopilot lets go; lower on a go-around, slow in gusts)
      // A generated arrival gives a crossing altitude at the end of
      // each leg. Spread the descent over the time to that fix instead
      // of diving at the rate limit and levelling off early. Keep pilot
      // target changes, short turn vectors and final capture independent.
      if (vector && !st.app && spec.category === 'airliner' && A.athr &&
          A.altitude === nav.alt && vsCmd < 0 && nav.legLength >= 3000 && nav.dist > 1) {
        vsCmd = Math.max(vsCmd, err * m.groundSpeed / nav.dist);
      }
      if (vsCmd < 0) vsCmd = -descentRate(-vsCmd, st.v - sHigh);
      // A high waypoint can ask for the full climb in one tick, before
      // the aircraft has built up speed. Bound the upward share of motion
      // only while following the route's own target, outside an approach.
      if (navOk && !st.app && nav.kind === 'wpt' && A.altitude === nav.alt) {
        vsCmd = Math.min(vsCmd, V * 0.25);
      }
    }
    st.vsCmd = vsCmd;

    if (st.phase === 'FLARE' || st.phase === 'LAND') bankCmd = clamp(bankCmd, -8 * DEG, 8 * DEG);
    // decrab (airliners, below decrabHeight in the flare): the rudder (sideslip command) yaws the nose onto the runway
    // course, a wing-low bank (≤ 5°) holds the centerline track against the sideslip
    // (weather only: without it the old flare, bit for bit)
    if (m._wx && m._wx.windy && st.phase === 'FLARE' && !fighter && m.agl < DECRAB_H) {
      const c = st.app.course;
      const crab = wrap180((ad.psi - c) / DEG) * DEG;
      out.pedal = clamp(-(ad.beta + 1.5 * crab) / ((spec.fcs?.betaMax ?? 8) * DEG), -1, 1);   // (right pedal: negative beta)
      const vRight = m.velocity.x * Math.cos(c) + m.velocity.z * Math.sin(c);
      const eV = clamp(-st.geo.lateral / 18, -3, 3) - vRight;
      if (!st.decrab) { st.decrab = true; st.dcI = ad.phi; }
      st.dcI = clamp(st.dcI + 0.04 * eV * h, -5 * DEG, 5 * DEG);
      bankCmd = clamp(st.dcI + 0.06 * eV, -5 * DEG, 5 * DEG);
    } else st.decrab = false;
    const pMax = (P.rollRate ?? (fighter ? 30 : 5)) * DEG;
    out.pCmd = clamp((bankCmd - ad.phi) * 0.8, -pMax, pMax);

    // ---- vertical: V/S → flight path → load factor
    const gCmd = Math.asin(clamp(vsCmd / V, -0.6, 0.6));
    const Kg = P.Kgamma ?? (fighter ? 1.2 : 0.8);
    const nLevel = m.fcs.nLevel(ad.gamma, ad.phi, true);
    out.nCmd = nLevel + (V * Kg * (gCmd - ad.gamma) + flareFF) / G0;
    // (near its slowest speeds a fighter's wing has no 2.5 g: the start of a climb took the F-22 and the KAAN past 25° of angle of attack, and the autopilot let go. In a circle a
    // sink is stopped harder: begun at 20 m/s down the F-4's circle ended in the ground)
    const q = m.ias / (m.vSpeeds.vs1g || 1), nTop = fighter ? (st.phase ? 2.5 : clamp(0.85 * q * q, nLevel + (st.hold ? clamp(-m.velocity.y / 40, 0.05, 0.25) : 0.05), 2.5)) : 1.6;
    out.nCmd = clamp(out.nCmd, fighter ? 0.2 : st.phase ? 0.5 : 0.8, nTop);   // (airliners start down gently)

    // ---- rollout: nose down, centerline via the rudder / nose wheel, idle
    if (st.phase === 'ROLLOUT') {
      out.nCmd = null; out.pCmd = null;
      st.rolloutT += h;
      out.groundPitch = -0.25;
      const g = st.geo;
      const hdgE = wrap180((ad.psi - st.app.course) / DEG);
      out.pedal = clamp(-(g.lateral * 0.04 + hdgE * 0.12), -1, 1);
      st.retard = true;
      if (m.groundSpeed < 10) { disengage('rollout'); return; }
    }

    // ---- autothrust (on a route never below VLS of the present configuration)
    const ias = m.ias;
    const rate = (ias - st.iasPrev) / Math.max(h, 1e-4);
    st.iasPrev = ias;
    st.iasRate += (rate - st.iasRate) * Math.min(1, h / 0.6);
    // a fighter on one engine at the slow end of its speeds has the live one's afterburner too (1..2): at full dry power the F-4 with its gear and
    // flaps down does not fly level, and sank into the ground 3-5 km before the runway with the autopilot on
    // (given little by little: all at once at one speed it lit and went out every 2 s wherever the dry power does not hold the selected speed)
    const pMaxT = (P.athrMax ?? 1) + (m.fx.thrustYawComp && m.pp.hasAB && m.pp.engines.some((e) => !e.out) ? clamp(((m.vSpeeds.vapp || 0) + 12 - Math.min(spd, ias)) / 4, 0, 1) : 0);
    if (st.retard) { out.power = 0; st.athrI = 0; }
    else if (!A.athr) { out.power = null; st.athrI = m._leverPower(); }   // manual thrust (fighter route, lever moved)
    else {
      const e = spd - ias;
      st.athrI = clamp(st.athrI + (P.athrKi ?? 0.012) * e * h, 0, pMaxT);
      out.power = clamp(st.athrI + (P.athrKp ?? 0.05) * e - (P.athrKd ?? 0.25) * st.iasRate, 0, pMaxT);
    }
    // ---- automatic speedbrake: idle thrust alone may not shed the energy of a speed cut, a descent or a hot approach.
    // Proportional to the excess speed with a 3 s trend lead, so it eases in as the target comes up. It opens for a
    // descent that gains speed or for a large excess in level flight / on the glide slope (idle thrust does the small
    // ones), then stays available until it has not been needed for 2 s; the autothrust idles meanwhile. Never against
    // the pilot's thrust (A/THR off) or speedbrake selection, near VLS, close to the ground, or with more flaps than
    // the aircraft allows it with (airliners, spec.autopilot.brakeFlap). In level flight an airliner extends it gently.
    // On a route approach an airliner's target speed follows the flap limits down (frame()), so it says nothing about
    // the approach speed far below: on that glide slope the brake also works for the deceleration still needed to be at
    // VAPP + 10 kt by SETTLE_H (kinetic energy and height above the path over the distance left). Idle thrust and the
    // configuration give about 0.25 m/s²; a normal approach needs less than 0.05. On a plain ILS the pilot's selected
    // speed is the target.
    // With spec.autopilot.brakePlay the lever rests in a descent instead of following the gusts: a descent that needs
    // 15-25 % of brake holds the speed 1-3 m/s high, where the turbulence takes the demand to zero every few seconds
    // (in at once, out again at 4 m/s: up to 20 times in one descent). Once out it moves only for a change of demand
    // larger than brakePlay and stays out (a little at least, thrust idle) until 60 m above the target or 1 m/s below
    // the speed (later, it would hold the speed down in a descent that needs hardly any brake).
    const sys = m.sys, flapMax = P.brakeFlap ?? 0;
    const canBrake = !st.manualDrag && !sys.speedbrakeCmd && !m.wow && (!st.phase || st.phase === 'GS') &&
      m.agl > (fighter ? 150 : 320) && (fighter || (sys.flapIndex <= flapMax && sys.flapPos < flapMax + 0.02));
    let demand = 0, high = false, rest = 0;
    if (canBrake) {
      const excess = st.v - spd, lead = excess + clamp(st.vRate, -5, 1.5) * 3;
      high = m.altitude - (st.phase ? st.geo.gsAlt : A.altitude) > (st.phase ? 30 : 60);
      const idle = A.athr || m._leverPower() < (st.brake ? 0.15 : 0.05);
      let need = 0;
      if (st.phase && !fighter && A.lnav && m.route?.approach) {
        const vt = (m.vSpeeds.vapp || Infinity) + 10 * KT;
        if (st.v > vt) {
          need = ((st.v * st.v - vt * vt) / 2 + G0 * Math.max(m.altitude - st.geo.gsAlt, 0)) /
            Math.max(st.geo.along - SETTLE_H / (st.app.gsTan ?? GS_TAN), SETTLE_H);
        }
      }
      const room = clamp((ias - (m.vSpeeds.vls || 0) - 6 * KT) / (5 * KT), 0, 1);
      if (idle) demand = Math.max(clamp((lead - 0.75) / 5, 0, 1), clamp((need - 0.14) / 0.08, 0, 1)) * room;
      if (P.brakePlay && st.brake && high && idle && room > 0 && excess > -1) rest = Math.max(BRAKE_PLAY / 2, P.brakePlay + (lead - 0.75) / 5);
      if (st.brake) {
        st.brakeT = demand > 0 || rest > 0 ? 0 : st.brakeT + h;
        if (st.brakeT > 2 || !idle) st.brake = false;
      } else if (demand > 0 && (need > 0.22 || (high ? lead > 4 : excess > (st.phase || !fighter ? 12 : 8)))) { st.brake = true; st.brakeT = 0; }
      if (!st.brake) demand = 0;
      else if ((excess > 0 || rest > 0 || need > 0.14) && A.athr && !st.retard) out.power = 0;
    } else st.brake = false;
    const play = P.brakePlay || BRAKE_PLAY;
    if (demand === 0) st.brakeSet = Math.min(st.brakeSet, rest);
    else st.brakeSet = demand === 1 ? 1 : clamp(st.brakeSet, demand - play, demand + play);
    st.drag = canBrake ? moveToward(st.drag, st.brakeSet, h * (fighter || high ? 0.65 : 0.2)) : 0;
    setMode();
  }

  /**
   * Once per frame (FixedWingModel.step): on a route approach flown by the autopilot the pilot-monitoring assist
   * configures the aircraft when the pilot has not: gear down at the glide-slope capture (or inside 7.5 NM on the final
   * legs, or inside 15 NM when more than 100 m above the glide path: drag to get down); airliners also extend the
   * flaps one detent at a time while the target speed is below what the present configuration flies comfortably,
   * slowing to the next detent's VFE on the glide slope.
   */
  function frame(dt) {
    if (!A.on || !A.lnav || m.wow || !m.route) return;
    if (!m.route.approach || !(m.route.onApproach || st.phase)) {
      const k = m.sys.flapIndex;
      if (!st.departureFlaps) return;
      // Only own the configuration inherited from this takeoff. Wait for a
      // steady climb and enough speed for the next detent, especially clean.
      if (!k || k > st.departureFlaps || k > spec.takeoffFlapIndex || m._airTime >= 180) {
        st.departureFlaps = 0;
        return;
      }
      const minSpeed = Math.max((k === 1 ? 205 : 190) * KT, (m.vSpeeds.vls || 0) + 15 * KT);
      if (!m.sys.gearHandleDown && m.agl > 150 && m.velocity.y > 0 &&
          m.sys.flapPos === k && m.ias >= minSpeed && A.altitude > m.altitude && A.speed >= minSpeed) {
        m.command('flapsUp');
        st.departureFlaps = k - 1;
      }
      return;
    }
    st.departureFlaps = 0;
    const sys = m.sys, V = m.vSpeeds, ias = m.ias;
    const onGs = st.phase === 'GS' || st.phase === 'LAND';
    const dThr = st.app ? approachGeometry(st.app, m._pos.x, m._pos.z, st.cfgGeo).distThreshold : Infinity;
    // high on the way in: the drag of the gear and the flaps early, as soon as the speed allows them
    const rwA = m.route.approach.rw, gA = approachGeometry(rwA, m._pos.x, m._pos.z, st.cfgGeo), dA = gA.distThreshold;
    const high = dA > 0 && dA < 15 * NM && Math.abs(gA.lateral) < dA * 0.5 && m.altitude - gA.gsAlt > HIGH_APP &&
      Math.abs(wrap180((m.ad.psi - rwA.course) / DEG)) < 60;
    if (!sys.gearHandleDown && (onGs || high || (st.routeApp && dThr < 7.5 * NM)) && ias < Math.min(V.vle || Infinity, spec.limits.vlo || Infinity) - 5 * KT) m.command('gear');
    st.cfgT -= dt;
    if (fighter || st.cfgT > 0 || st.phase === 'FLARE') return;
    const det = spec.flapDetents, k = sys.flapIndex, kL = spec.landingFlapIndex ?? det.length - 1;
    if (k >= kL) return;
    const vfeNext = det[k + 1].vfe || Infinity;
    let want;
    if (onGs) {
      want = true;
      if (A.speed > vfeNext - 8 * KT) A.speed = Math.max(vfeNext - 8 * KT, (V.vls || 0) + 5 * KT);
    } else want = high || A.speed < (V.vls || 0) + 12 * KT;
    if (want && ias < vfeNext - 4 * KT) { m.command('flapsDown'); st.cfgT = 4; }
  }

  function reset() {
    A.on = false; A.athr = false; A.mode = ''; A.lnav = false; out.active = false;
    st.phase = ''; st.app = null; st.retard = false; st.drag = 0; st.brake = false; st.brakeSet = 0; st.again = false; resetNav();
  }

  return { st, engage, engageNav, restoreNavTargets, disengage, toggle, update, frame, reset };
}

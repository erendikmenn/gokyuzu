// Flight summary fields of the anonymous gameplay beacons (src/core/telemetry.js setEventExtras, owner 'flight').
// Pure: main.js feeds it (start at the flight's start, step per simulated step, takeoff / flare / smoke / segment);
// it only counts. One `fly` per page: the report joins the other events to it by the page session.
//
//   createFlightStats() → { start(ctx), step(dt, fv, view, settling), takeoff(), flare(n), smoke(), segment(), fields(type) }
//   ctx: { livery: '' | 'soloturk' | …, fuel: 'real' | 'unlimited', flares: null | 'limited' | 'unlimited',
//          smoke: the paint / model has smoke, helicopter: true for rotorcraft (no stall warning, no gear / flaps),
//          resumed: the same flight on a new page after a graphics failure (rs=1: the report adds its outcomes, not a
//          second flight), mission: a mission flight, night: flown at night (a night mission, the menu's "Gece") }
//
// Fields (short codes and numbers; nothing personal, no identifier):
//   fly       lv livery ('std' = standard paint), fu fuel mode r | u, fm flare mode l | u (fighters), rs 1 = resumed, ni 1 = at night
//   end       lv, fu, fm, rs, ni, mi 1 = mission (the report's fallback when `fly` was lost) + the summary below
//   land, crash, end   summary of the page flight (cumulative since `fly`): fs flare salvos (fighters), smk smoke
//             switched on 1 | 0 (smoke paints), ck % of the active flight time in the cockpit view
//   end       gt seconds on the ground of a flight that began there and never left it, thr the highest throttle it saw
//             (0 | 25 | 50 | 75 | 100 %, floor): did the player find the throttle at all? cam the camera used longest
//   land, crash        fo 1 = the fuel ran out (real fuel); eo engines that had stopped: a all (empty tanks too) | p some (nothing:
//             all run). With an assisted approach flying or ended within the last 30 s (`land` has aa=1 from src/ui/tutorial.js when it
//             was flying at the touchdown): hn who had the controls in the last 10 s: s the player's stick | l the player's throttle
//             lever (not where the game itself moved it: input.state.synced; never for a helicopter, its hold moves the lever) |
//             a the autopilot is on (fixed wing), any of them joined, 0 none (rudder and brakes are not looked at); av g = the
//             approach was started by lowering the gear (not by the "İnişe geç" button)
//   crash     ph phase ~2 s before the impact, stw stall warning in the last 15 s 1 | 0 (fixed wing), gx max |g| in
//             the last 15 s (airborne, before the impact)
//             aa stage of the assisted approach (APP_STAGES) that was flying, 'off' = it had ended within the last 30 s; with it
//             rd km to its runway when it was last flying (kmBucket; not for a helicopter, it lands where it is)
//             ao the autopilot (a helicopter's hold) was on: its mode hdg | nav | app | hov (nothing: off)
//             how it came down, in coarse steps (before()): h10 height over the ground 10 s before the impact (m: HEIGHTS),
//             nd the nose and bk the bank 3 s before it (degrees, steps of 30, the lower edge; bk without its side), kt the
//             airspeed then (kt, steps of 100), pu how long PULL UP had been on (s: WARNED; '0' = it was not), pl 1 = the
//             player's stick was back in the last 3 s. A shorter flight leaves out what it has no sample for
//   duel      a round lost in a crash (the duel sends no `crash` of its own): ph, gx, stw, ck and how it came down
//   assist    aa, rd as for a crash, while an assisted approach is flying: where the player dropped it (st=drop, the ✕) or switched
//             assisted flight off (st=off); not on st=app, a new one that starts
//   ap        apOff(reason): one engagement of the autopilot when it ends. why pilot | limit | stick | ground | touchdown |
//             rollout | failure | ditch | assist | other, md hdg | nav | app | hov, sec engaged, dv / dh how far the speed (kt)
//             and the height (ft) still were from the selected ones: b below, 0 there, 1 over, 2 far over (10 / 40 kt, 300 /
//             2000 ft; no dh on an approach): did it slow down and come down as asked?
// A crash-context segment starts at the flight's start and at every FlightView reset (R, the automatic reset, a mission
// retry, "Son yaklaşmaya git": fv.resets); while the worker host has not answered a reset (settling) nothing is sampled.
// Phases, in this order: gnd on the ground before a take-off, ldg on the ground after one or after an airborne start
// (touchdown, roll-out); to the
// first 20 s after the model's take-off below 150 m; man |roll| > 60° or |pitch| > 30° or |g| > 3 in the last 5 s;
// helicopters: hov below 30 m slower than 10 m/s over the ground (from the velocity); fixed wing: ldg gear down below 60 m descending, app
// below 600 m descending with gear or flaps; then clb climbing > 3 m/s, crz otherwise.

const PHASE_SAMPLE = 0.5;     // s between phase samples
const PHASE_LAG = 2;          // s: the phase of the flight before the impact (the last frames are the crash itself)
const RING = 8;               // samples kept (4 s)
const WINDOW = 15;            // s: stall warning and max g before the impact
const MAN_WINDOW = 5;         // s: a recent hard manoeuvre makes the phase 'man'
const G_MAX = 15;
const TRACK = 24;             // samples of height, attitude and speed kept (12 s)
const PULL_GAP = 1;           // s: PULL UP may drop out this long and is still the same warning
const KT = 1.943844, FT = 3.28084;
const FUEL_OUT = 0.5;         // kg: empty (the WASM model may stop just above 0)
const APP_WINDOW = 30;        // s: an assisted approach that ended this short before the impact is still told
const APP_NOW = 1;            // s: the player's tap that ends it comes a few frames after it was last seen (the worker host)
const HAND_WINDOW = 10;       // s: the player's own stick and lever
const STICK = 0.04, LEVER = 0.03;   // what counts as use (the stick: as src/flight/assist.js, which gives way from here on)
/** src/flight/assist.js `app.stage`, the only values that are sent (anything else: 'other'). */
export const APP_STAGES = ['gate', 'out', 'in', 'final', 'rollout', 'slow', 'descend', 'water', 'blocked'];

/** Pure: a distance (m) as the coarse code of the crash beacon (km). */
export const kmBucket = (m) => (m < 2000 ? '0-2' : m < 5000 ? '2-5' : m < 15000 ? '5-15' : '15+');
const HEIGHTS = [[150, '0-150'], [300, '150-300'], [600, '300-600'], [1200, '600-1200'], [2500, '1200-2500']], WARNED = [[2, '0-2'], [4, '2-4'], [8, '4-8']];
const step30 = (deg) => Math.floor(deg / 30) * 30;
/** Pure: a number as the code of its bucket ([upper edge, code] …, the rest `over`). */
const bucket = (v, list, over) => { for (const [top, code] of list) if (v < top) return code; return over; };
/** Pure: engines that no longer give power: 'a' all, 'p' some, '' none (or the model has no list). */
export function enginesOut(engines) {
  if (!Array.isArray(engines) || !engines.length) return '';
  let n = 0;
  for (const e of engines) if (e && (e.out || e.failed || e.running === false)) n++;   // (the UH-60's list has `running` only)
  return !n ? '' : n === engines.length ? 'a' : 'p';
}

/** Pure: the phase code of one sample. s: { sinceTakeoff (-1 = none yet), sinceMan, heli, flown (airborne before) } */
export function phaseOf(fv, s) {
  if (fv.onGround) return s.sinceTakeoff < 0 && !s.flown ? 'gnd' : 'ldg';
  const agl = Number.isFinite(fv.agl) ? fv.agl : 1e9;
  const vs = Number(fv.verticalSpeed) || 0;
  if (s.sinceTakeoff >= 0 && s.sinceTakeoff < 20 && agl < 150) return 'to';
  if (s.sinceMan < MAN_WINDOW) return 'man';
  if (s.heli) {
    const v = fv.velocity, gs = v ? Math.hypot(Number(v.x) || 0, Number(v.z) || 0) : 1e9;   // (UH-60: no groundSpeed field)
    if (agl < 30 && gs < 10) return 'hov';
  } else {
    const gearDown = (Number(fv.gear) || 0) > 0.5, flaps = (Number(fv.flapsIndex) || 0) > 0;
    if (gearDown && agl < 60 && vs < 0) return 'ldg';
    if (agl < 600 && vs < -1 && (gearDown || flaps)) return 'app';
  }
  if (vs > 3) return 'clb';
  return 'crz';
}

/** Pure: the deviation bucket of an autopilot target. */
const off = (d, near, far) => (d < -near ? 'b' : d <= near ? '0' : d <= far ? '1' : '2');
/** Pure: the autopilot's mode text ("NAV ALT", "LOC G/S", "ROLLOUT", "HOVER" …) as a code. */
export function apMode(A) {
  const t = String(A.mode || '');
  return /LOC|G\/S|APP|LAND|FLARE|ROLLOUT/.test(t) ? 'app' : /HOV/i.test(t) || A.navHover ? 'hov' : A.lnav || /NAV/.test(t) ? 'nav' : 'hdg';
}

export function createFlightStats() {
  let ctx = null;
  const ap = { sec: 0, md: '', dv: 0, dh: 0 };   // the autopilot's present engagement
  // page flight (since `fly`)
  let salvos = 0, smokeUsed = false, active = 0, cockpit = 0, groundStart = -1, everFlew = false, waited = 0, power = 0;
  let cams = {};   // seconds per camera
  // segment
  let sinceStall = 1e9, sinceMan = 1e9, sinceTakeoff = -1, sampleT = 0, clock = 0, fuelOut = false, flown = false, first = true, resets = -1;
  let ring = [], ringAt = [];
  let appStage = '', appDist = 0, appGear = false, sinceApp = 1e9, sinceStick = 1e9, sinceLever = 1e9, lever = NaN, synced = null, handed = false, autoOn = false, apNow = false, dead = '';
  const gSec = new Float32Array(WINDOW + 1);   // max |g| per second of the segment clock (ring)
  let gSecAt = -1;
  const track = [];   // the last TRACK samples: { at, agl, pitch, roll, ias, back }
  let warned = 0, quiet = 0;   // s: PULL UP on, and off since

  function segment() {
    sinceStall = 1e9; sinceMan = 1e9; sinceTakeoff = -1; sampleT = 0; clock = 0; fuelOut = false; flown = false; first = true;
    ring = []; ringAt = []; gSec.fill(0); gSecAt = -1; ap.sec = 0;
    appStage = ''; appDist = 0; appGear = false; sinceApp = sinceStick = sinceLever = 1e9; lever = NaN; synced = null; handed = autoOn = apNow = false; dead = '';
    track.length = 0; warned = quiet = 0;
  }
  function start(c) {
    ctx = { livery: (c && c.livery) || '', fuel: c && c.fuel === 'unlimited' ? 'u' : 'r', flares: c && c.flares ? c.flares : null,
      smoke: !!(c && c.smoke), heli: !!(c && c.helicopter), resumed: !!(c && c.resumed), mission: !!(c && c.mission), night: !!(c && c.night) };
    resets = -1;
    salvos = 0; smokeUsed = false; active = 0; cockpit = 0; groundStart = -1; everFlew = false; waited = 0; power = 0; cams = {};
    segment();
  }
  /** One simulated step (main.js: not while paused, held, warming or loading). fv: FlightView; view: camera view;
   *  camera: its mode (src/ui/camera-modes.js); hands: the player's controls (input.state: pitch, roll, throttle); settling: a reset not yet answered by the worker host (the view still shows the flight before it). */
  function step(dt, fv, view, settling = false, camera = '', hands = null) {
    if (!ctx || !fv) return;
    const r = Number.isFinite(fv.resets) ? fv.resets : 0;
    if (r !== resets) { if (resets >= 0) segment(); resets = r; }
    if (settling || !(dt > 0) || fv.crashed) return;   // (the impact and the wreck: not counted, the context stays)
    active += dt;
    if (view === 'cockpit') cockpit += dt;
    if (camera) cams[camera] = (cams[camera] || 0) + dt;
    clock += dt;
    const A = fv.autopilot;
    apNow = !!(A && A.on);
    if (apNow) { ap.sec += dt; ap.md = apMode(A); ap.dv = (fv.ias - A.speed) * KT; ap.dh = ((A.radar ? fv.agl : fv.altitude) - A.altitude) * FT; }
    const air = !fv.onGround;
    if (groundStart < 0) groundStart = air ? 0 : 1;
    if (!everFlew && !air) { waited += dt; if (fv.throttle > power) power = fv.throttle; }
    if (first) { first = false; if (air) flown = true; }   // (an airborne start: on the ground later = a landing)
    if (sinceTakeoff >= 0) sinceTakeoff += dt;
    const g = Math.min(Math.abs(Number(fv.gForce) || 0), G_MAX);
    const sec = Math.floor(clock);
    if (sec !== gSecAt) { for (let k = gSecAt + 1; k <= sec; k++) gSec[k % gSec.length] = 0; gSecAt = sec; }
    if (air && g > gSec[sec % gSec.length]) gSec[sec % gSec.length] = g;
    const roll = Math.abs(Number(fv.roll) || 0), pitch = Math.abs(Number(fv.pitch) || 0);
    sinceMan = air && (roll > 60 || pitch > 30 || g > 3) ? 0 : sinceMan + dt;
    sinceStall = fv.warnings && fv.warnings.stall ? 0 : sinceStall + dt;
    const app = fv.assist && fv.assist.on && fv.assist.app;
    sinceApp = app ? 0 : sinceApp + dt;
    if (app) { appStage = APP_STAGES.includes(app.stage) ? app.stage : 'other'; appDist = Number(app.dist) || 0; appGear = app.via === 'gear'; }
    handed = !!hands; autoOn = !!(A && A.on && !ctx.heli);
    sinceStick = hands && (Math.abs(hands.pitch) > STICK || Math.abs(hands.roll) > STICK) ? 0 : sinceStick + dt;
    sinceLever += dt;
    if (hands && hands.synced !== synced) { synced = hands.synced; lever = hands.throttle; }   // (the flight's start, and the game moving the lever itself)
    else if (hands && !ctx.heli && Math.abs(hands.throttle - lever) > LEVER) { sinceLever = 0; lever = hands.throttle; }
    fuelOut = ctx.fuel === 'r' && Number.isFinite(fv.fuel) && fv.fuel <= FUEL_OUT;
    dead = fuelOut ? 'a' : enginesOut(fv.engines);   // (engines without fuel are not marked as failed)
    if ((sampleT -= dt) <= 0) {
      sampleT = PHASE_SAMPLE;
      ring.push(phaseOf(fv, { sinceTakeoff, sinceMan, heli: ctx.heli, flown })); ringAt.push(clock);
      if (ring.length > RING) { ring.shift(); ringAt.shift(); }
      const t = track.length < TRACK ? {} : track.shift();
      t.at = clock; t.agl = Number(fv.agl); t.pitch = Number(fv.pitch); t.roll = roll; t.ias = Number(fv.ias); t.back = !!hands && hands.pitch > STICK;
      track.push(t);
      if (fv.warnings && fv.warnings.pullUp) { warned += PHASE_SAMPLE; quiet = 0; }
      else if (warned && (quiet += PHASE_SAMPLE) > PULL_GAP) warned = quiet = 0;
    }
  }
  function phaseBefore() {
    for (let i = ring.length - 1; i >= 0; i--) if (clock - ringAt[i] >= PHASE_LAG) return ring[i];
    return ring.length ? ring[0] : '';
  }
  function gRecent() { let m = 0; for (let i = 0; i < gSec.length; i++) if (gSec[i] > m) m = gSec[i]; return m; }
  /** The last sample at least `lag` seconds old (null: the flight is shorter). */
  function sampleBefore(lag) { for (let i = track.length - 1; i >= 0; i--) if (clock - track[i].at >= lag) return track[i]; return null; }
  /** How it came down, in coarse steps. */
  function before(out) {
    const high = sampleBefore(10), then = sampleBefore(3);
    if (high && Number.isFinite(high.agl)) out.h10 = bucket(high.agl, HEIGHTS, '2500+');
    if (then) {
      if (Number.isFinite(then.pitch)) out.nd = step30(then.pitch);
      if (Number.isFinite(then.roll)) out.bk = Math.min(step30(then.roll), 150);
      if (Number.isFinite(then.ias)) out.kt = Math.floor(then.ias * KT / 100) * 100;
    }
    if (track.length) out.pu = warned ? bucket(warned, WARNED, '8+') : '0';
    if (handed) out.pl = track.some((t) => t.back && clock - t.at <= 3) ? 1 : 0;
  }
  /** The fields of one event type (null before start). */
  function fields(type, event = null) {
    if (!ctx) return null;
    const out = {};
    if (type === 'fly' || type === 'end') { out.lv = ctx.livery || 'std'; out.fu = ctx.fuel; }
    if ((type === 'fly' || type === 'end') && ctx.flares) out.fm = ctx.flares === 'unlimited' ? 'u' : 'l';
    if ((type === 'fly' || type === 'end') && ctx.resumed) out.rs = 1;
    if ((type === 'fly' || type === 'end') && ctx.night) out.ni = 1;
    if ((type === 'fly' || type === 'end') && ctx.mission) out.mi = 1;   // (a mission's `fly` keeps its own mission id: the event's keys win)
    if (type === 'land' || type === 'crash' || type === 'end') {
      if (ctx.flares) out.fs = salvos;
      if (ctx.smoke) out.smk = smokeUsed ? 1 : 0;
      if (active > 0) out.ck = Math.round(100 * cockpit / active);
    }
    if ((type === 'land' || type === 'crash') && fuelOut) out.fo = 1;
    if ((type === 'land' || type === 'crash') && dead) out.eo = dead;
    if ((type === 'land' || type === 'crash') && sinceApp <= APP_WINDOW) {
      if (handed) out.hn = `${sinceStick <= HAND_WINDOW ? 's' : ''}${sinceLever <= HAND_WINDOW ? 'l' : ''}${autoOn ? 'a' : ''}` || '0';
      if (appGear) out.av = 'g';
    }
    if (type === 'assist' && sinceApp <= APP_NOW && !(event && event.st === 'app')) { out.aa = appStage; if (!ctx.heli && appDist > 0) out.rd = kmBucket(appDist); }
    if (type === 'end') { let most = 0; for (const k in cams) if (cams[k] > most) { most = cams[k]; out.cam = k; } }
    if (type === 'end' && groundStart === 1 && !everFlew && waited > 0) { out.gt = Math.round(waited); out.thr = Math.min(100, Math.floor(power * 4) * 25); }
    const fell = type === 'duel' && !!event && event.st === 'lose' && event.why === 'crash';
    if (fell && active > 0) out.ck = Math.round(100 * cockpit / active);
    if (type === 'crash' || fell) {
      const ph = phaseBefore(), g = gRecent();
      if (ph) out.ph = ph;
      if (g > 0) out.gx = g.toFixed(1);
      if (!ctx.heli) out.stw = sinceStall <= WINDOW ? 1 : 0;
      before(out);
    }
    if (type === 'crash') {
      if (apNow) out.ao = ap.md;
      if (sinceApp <= APP_WINDOW) {
        out.aa = sinceApp > 0 ? 'off' : appStage;
        if (!ctx.heli && appDist > 0) out.rd = kmBucket(appDist);   // (0: ended before its first frame)
      }
    }
    return out;
  }
  return {
    start, step, segment, fields,
    /** The model's take-off (its own hysteresis: a bounce is not one). */
    takeoff() { if (ctx) { sinceTakeoff = 0; flown = true; everFlew = true; } },
    flare(n = 1) { if (ctx) salvos += n > 0 ? n : 0; },
    smoke() { if (ctx) smokeUsed = true; },
    /** The autopilot let go: the fields of the `ap` event (null: it was never seen flying). */
    apOff(reason) {
      if (!ctx || !(ap.sec > 0)) return null;
      const out = { st: 'off', why: reason || 'other', md: ap.md, sec: Math.round(ap.sec) };
      if (Number.isFinite(ap.dv)) out.dv = off(ap.dv, 10, 40);
      if (ap.md !== 'app' && Number.isFinite(ap.dh)) out.dh = off(ap.dh, 300, 2000);
      ap.sec = 0;
      return out;
    },
  };
}

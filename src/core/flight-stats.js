// Flight summary fields of the anonymous gameplay beacons (src/core/telemetry.js setEventExtras, owner 'flight').
// Pure: main.js feeds it (start at the flight's start, step per simulated step, takeoff / flare / smoke / segment);
// it only counts. One `fly` per page: the report joins the other events to it by the page session.
//
//   createFlightStats() → { start(ctx), step(dt, fv, view), takeoff(), flare(n), smoke(), segment(), fields(type) }
//   ctx: { livery: '' | 'soloturk' | …, fuel: 'real' | 'unlimited', flares: null | 'limited' | 'unlimited',
//          smoke: the paint / model has smoke, helicopter: true for rotorcraft (no stall warning, no gear / flaps) }
//
// Fields (short codes and numbers; nothing personal, no identifier):
//   fly       lv livery ('std' = standard paint), fu fuel mode r | u, fm flare mode l | u (fighters)
//   end       lv, fu (fallback when `fly` was lost) + the summary below
//   land, crash, end   summary of the page flight (cumulative since `fly`): fs flare salvos (fighters), smk smoke
//             switched on 1 | 0 (smoke paints), ck % of the active flight time in the cockpit view
//   land, crash        fo 1 = the fuel ran out (real fuel)
//   crash     ph phase ~2 s before the impact, stw stall warning in the last 15 s 1 | 0 (fixed wing), gx max |g| in
//             the last 15 s (airborne, before the impact)
// A crash-context segment starts at the flight's start, after R / the automatic reset / a mission retry (resetFlight).
// Phases, in this order: gnd on the ground before a take-off, ldg on the ground after one (touchdown, roll-out); to the
// first 20 s after the model's take-off below 150 m; man |roll| > 60° or |pitch| > 30° or |g| > 3 in the last 5 s;
// helicopters: hov below 30 m slower than 10 m/s over the ground; fixed wing: ldg gear down below 60 m descending, app
// below 600 m descending with gear or flaps; then clb climbing > 3 m/s, crz otherwise.

const PHASE_SAMPLE = 0.5;     // s between phase samples
const PHASE_LAG = 2;          // s: the phase of the flight before the impact (the last frames are the crash itself)
const RING = 8;               // samples kept (4 s)
const WINDOW = 15;            // s: stall warning and max g before the impact
const MAN_WINDOW = 5;         // s: a recent hard manoeuvre makes the phase 'man'
const G_MAX = 15;
const FUEL_OUT = 0.5;         // kg: empty (the WASM model may stop just above 0)

/** Pure: the phase code of one sample. s: { sinceTakeoff (-1 = none yet), sinceMan, heli } */
export function phaseOf(fv, s) {
  if (fv.onGround) return s.sinceTakeoff < 0 ? 'gnd' : 'ldg';
  const agl = Number.isFinite(fv.agl) ? fv.agl : 1e9;
  const vs = Number(fv.verticalSpeed) || 0;
  if (s.sinceTakeoff >= 0 && s.sinceTakeoff < 20 && agl < 150) return 'to';
  if (s.sinceMan < MAN_WINDOW) return 'man';
  if (s.heli) {
    if (agl < 30 && (Number(fv.groundSpeed) || 0) < 10) return 'hov';
  } else {
    const gearDown = (Number(fv.gear) || 0) > 0.5, flaps = (Number(fv.flapsIndex) || 0) > 0;
    if (gearDown && agl < 60 && vs < 0) return 'ldg';
    if (agl < 600 && vs < -1 && (gearDown || flaps)) return 'app';
  }
  if (vs > 3) return 'clb';
  return 'crz';
}

export function createFlightStats() {
  let ctx = null;
  // page flight (since `fly`)
  let salvos = 0, smokeUsed = false, active = 0, cockpit = 0;
  // segment
  let sinceStall = 1e9, sinceMan = 1e9, sinceTakeoff = -1, sampleT = 0, clock = 0, fuelOut = false;
  let ring = [], ringAt = [];
  const gSec = new Float32Array(WINDOW + 1);   // max |g| per second of the segment clock (ring)
  let gSecAt = -1;

  function segment() {
    sinceStall = 1e9; sinceMan = 1e9; sinceTakeoff = -1; sampleT = 0; clock = 0; fuelOut = false;
    ring = []; ringAt = []; gSec.fill(0); gSecAt = -1;
  }
  function start(c) {
    ctx = { livery: (c && c.livery) || '', fuel: c && c.fuel === 'unlimited' ? 'u' : 'r', flares: c && c.flares ? c.flares : null,
      smoke: !!(c && c.smoke), heli: !!(c && c.helicopter) };
    salvos = 0; smokeUsed = false; active = 0; cockpit = 0;
    segment();
  }
  /** One simulated step (main.js: not while paused, held, warming or loading). fv: FlightView; view: camera view. */
  function step(dt, fv, view) {
    if (!ctx || !fv || !(dt > 0) || fv.crashed) return;   // (the impact and the wreck: not counted, the context stays)
    active += dt;
    if (view === 'cockpit') cockpit += dt;
    clock += dt;
    const air = !fv.onGround;
    if (sinceTakeoff >= 0) sinceTakeoff += dt;
    const g = Math.min(Math.abs(Number(fv.gForce) || 0), G_MAX);
    const sec = Math.floor(clock);
    if (sec !== gSecAt) { for (let k = gSecAt + 1; k <= sec; k++) gSec[k % gSec.length] = 0; gSecAt = sec; }
    if (air && g > gSec[sec % gSec.length]) gSec[sec % gSec.length] = g;
    const roll = Math.abs(Number(fv.roll) || 0), pitch = Math.abs(Number(fv.pitch) || 0);
    sinceMan = air && (roll > 60 || pitch > 30 || g > 3) ? 0 : sinceMan + dt;
    sinceStall = fv.warnings && fv.warnings.stall ? 0 : sinceStall + dt;
    fuelOut = ctx.fuel === 'r' && Number.isFinite(fv.fuel) && fv.fuel <= FUEL_OUT;
    if ((sampleT -= dt) <= 0) {
      sampleT = PHASE_SAMPLE;
      ring.push(phaseOf(fv, { sinceTakeoff, sinceMan, heli: ctx.heli })); ringAt.push(clock);
      if (ring.length > RING) { ring.shift(); ringAt.shift(); }
    }
  }
  function phaseBefore() {
    for (let i = ring.length - 1; i >= 0; i--) if (clock - ringAt[i] >= PHASE_LAG) return ring[i];
    return ring.length ? ring[0] : '';
  }
  function gRecent() { let m = 0; for (let i = 0; i < gSec.length; i++) if (gSec[i] > m) m = gSec[i]; return m; }
  /** The fields of one event type (null before start). */
  function fields(type) {
    if (!ctx) return null;
    const out = {};
    if (type === 'fly' || type === 'end') { out.lv = ctx.livery || 'std'; out.fu = ctx.fuel; }
    if (type === 'fly' && ctx.flares) out.fm = ctx.flares === 'unlimited' ? 'u' : 'l';
    if (type === 'land' || type === 'crash' || type === 'end') {
      if (ctx.flares) out.fs = salvos;
      if (ctx.smoke) out.smk = smokeUsed ? 1 : 0;
      if (active > 0) out.ck = Math.round(100 * cockpit / active);
    }
    if ((type === 'land' || type === 'crash') && fuelOut) out.fo = 1;
    if (type === 'crash') {
      const ph = phaseBefore(), g = gRecent();
      if (ph) out.ph = ph;
      if (g > 0) out.gx = g.toFixed(1);
      if (!ctx.heli) out.stw = sinceStall <= WINDOW ? 1 : 0;
    }
    return out;
  }
  return {
    start, step, segment, fields,
    /** The model's take-off (its own hysteresis: a bounce is not one). */
    takeoff() { if (ctx) sinceTakeoff = 0; },
    flare(n = 1) { salvos += n > 0 ? n : 0; },
    smoke() { smokeUsed = true; },
  };
}

// ATC radio: when what is said (pure: no Web Audio, no three.js; tests/radio.test.mjs). src/audio/radio.js plays it.
//
// A small flight-phase machine over the runway geometry of the active map (data/<map>/runways.json):
//   on a runway, lined up          → Tower: "<cs>, <Tower>, wind calm, runway 34L, cleared for takeoff" + read-back
//   climbing through ~1500 ft      → Tower: "<cs>, contact <Departure> <freq>, good day" + read-back,
//                                    then Departure: "<cs>, <Departure>, radar contact, resume own navigation"
//   autopilot engaged in the air   → traffic information (or "no reported traffic") + "looking out" ('on' mode only)
//   on a final (≤ 15 km, ≤ 3500 ft) → Approach hands over to Tower; inside 7 km: "<cs>, <Tower>, wind calm, runway
//                                    28R, cleared to land" + read-back
//   landed, slowed down            → "<cs>, vacate when able, contact Ground <freq>" + "wilco"
//   background (‘on’ mode)          other (fictional) aircraft on the frequency, about once a minute, never right
//                                    after a call to the player
// Modes (settings.radio): 'on' everything, 'low' only the calls to the player that a pilot needs (clearances,
// frequency changes; no background traffic, no traffic information), 'off' nothing.
//
// Frame: x east, z south (−z = north); headings in degrees clockwise from north (runways.json headingTrue, the flight
// model's heading); a heading h points along (sin h, −cos h).
import { BACKGROUND, CALLSIGNS, STATIONS, runwayClipId } from './radio-data.js';

const RAD = Math.PI / 180;
const angDiff = (a, b) => { let d = ((a - b) % 360 + 540) % 360 - 180; return Math.abs(d); };

export const RADIO_MODES = ['on', 'low', 'off'];
/** settings → radio mode: settings.radio, else the older boolean settings.atc (false → 'off'). */
export function radioModeFrom(st) {
  if (st && RADIO_MODES.includes(st.radio)) return st.radio;
  if (st && st.atc === false) return 'off';
  return 'on';
}

/** Runway ends of a parsed runways.json: [{ icao, ident, x, z, hdg, len, width, dx, dz }]. */
export function runwayEnds(runways) {
  const out = [];
  for (const a of (runways && runways.airports) || []) {
    for (const r of a.runways || []) {
      for (const e of r.ends || []) {
        if (!e.ident || !Number.isFinite(e.headingTrue)) continue;
        const h = e.headingTrue * RAD;
        out.push({ icao: a.icao, ident: e.ident, x: e.x, z: e.z, hdg: e.headingTrue, len: r.length || 2500, width: r.width || 45, dx: Math.sin(h), dz: -Math.cos(h) });
      }
    }
  }
  return out;
}

/** The runway end the aircraft stands on, lined up with (heading within 25°), or null. */
export function lineupEnd(ends, x, z, hdg) {
  let best = null;
  for (const e of ends) {
    const px = x - e.x, pz = z - e.z;
    const along = px * e.dx + pz * e.dz, lat = px * -e.dz + pz * e.dx;
    if (along < -60 || along > e.len * 0.6 || Math.abs(lat) > e.width / 2 + 15) continue;
    if (angDiff(hdg, e.hdg) > 25) continue;
    if (!best || Math.abs(lat) < best.lat) best = { end: e, lat: Math.abs(lat) };
  }
  return best ? best.end : null;
}

/** The runway end the aircraft is on final for: before the threshold, ≤ maxDist m, inside a widening funnel, track
 *  within 30° of the runway. Returns { end, dist } or null. */
export function finalEnd(ends, x, z, track, maxDist = 15000) {
  let best = null;
  for (const e of ends) {
    const px = x - e.x, pz = z - e.z;
    const along = -(px * e.dx + pz * e.dz);             // > 0: before the threshold
    if (along < 200 || along > maxDist) continue;
    const lat = Math.abs(px * -e.dz + pz * e.dx);
    if (lat > 300 + 0.15 * along) continue;
    if (angDiff(track, e.hdg) > 30) continue;
    // parallel runways share the funnel: the one whose centre line is closest (angle seen from the aircraft) wins
    const score = lat / along;
    if (!best || score < best.score) best = { end: e, dist: along, score };
  }
  return best;
}

/** True when (x, z) is within `m` metres of any runway (rectangle grown by m). */
function nearRunway(ends, x, z, m) {
  for (const e of ends) {
    const px = x - e.x, pz = z - e.z;
    const along = px * e.dx + pz * e.dz, lat = px * -e.dz + pz * e.dx;
    if (along > -m && along < e.len + m && Math.abs(lat) < e.width / 2 + m) return true;
  }
  return false;
}

/**
 * createAtcLogic({ map, runways, category, mode, rng })
 *   step(t, inp) → messages to say now: [{ kind: 'player' | 'bg', prio, tx: [{ role, ids: [clip id…] }] }]
 *   inp: { onGround, gs (m/s), agl (ft), vs (fpm), x, z, hdg (deg), track (deg), apOn, dead }
 *   setMode('on' | 'low' | 'off'), reset(t), state (debug)
 */
export function createAtcLogic({ map, runways, category = 'airliner', mode = 'on', rng = Math.random } = {}) {
  const S = STATIONS[map];
  const ends = runwayEnds(runways);
  const cs = (CALLSIGNS[category] || CALLSIGNS.airliner).id;
  const bg = BACKGROUND[map] || [];
  let st;
  const reset = (t = 0) => {
    st = {
      t0: t, lastX: null, lastZ: null, onGroundSince: t, airSince: -1, lineup: null, lineupT: -1,
      cleared: null, clearedT: -99, departed: null, handoff: 0, handoffT: -99, radarDue: -1,
      app: null, appLostT: -1, appHanded: false, landCleared: false, landed: null, landedT: -1, vacated: true,
      apOn: null, trafficT: -999, lastPlayerT: -99, nextBg: t + 20 + 40 * rng(), recentBg: [],
    };
  };
  reset();
  const stn = (icao) => `stn_${icao.toLowerCase()}`;
  const ctl = (...ids) => ({ role: 'ctl', ids });
  const pil = (...ids) => ({ role: 'pilot', ids });
  const P = 'p_' + cs;

  function player(t, prio, ...tx) { st.lastPlayerT = t; return { kind: 'player', prio, tx }; }

  function step(t, inp) {
    const out = [];
    if (mode === 'off' || !S || !inp) return out;
    if (inp.dead) { reset(t); return out; }
    // respawn / teleport: a jump of more than 2 km between steps starts over (no stale clearances)
    if (st.lastX != null && Math.hypot(inp.x - st.lastX, inp.z - st.lastZ) > 2000) reset(t);
    st.lastX = inp.x; st.lastZ = inp.z;
    const grace = t - st.t0 < 3;
    const ground = !!inp.onGround;
    if (ground && st.airSince >= 0) {                     // touchdown
      if (st.app && t - st.airSince > 5) { st.landed = st.app.end.icao; st.landedT = t; st.vacated = false; }
      st.airSince = -1; st.onGroundSince = t; st.app = null; st.appHanded = false; st.landCleared = false;
    }
    if (!ground && st.airSince < 0) {                     // lift-off
      st.airSince = t;
      st.departed = st.cleared || (nearRunway(ends, inp.x, inp.z, 100) ? { icao: '' } : null);
      st.handoff = 0;
    }
    const busy = t - st.lastPlayerT < 8;                  // one exchange at a time (the player answers in between)

    if (ground) {
      // takeoff clearance: lined up on a runway end (stopped there for 2 s, or already rolling)
      const e = lineupEnd(ends, inp.x, inp.z, inp.hdg);
      if (e !== st.lineup) { st.lineup = e; st.lineupT = t; }
      // (not on the roll-out after a landing: the clearance is for lining up, stopped or rolling slowly onto the runway)
      const rollout = st.landed && t - st.landedT < 90;
      if (e && !grace && !busy && !rollout && (!st.cleared || st.cleared.end !== e) && inp.gs < 25 && (t - st.lineupT > 2 || inp.gs > 3)) {
        st.cleared = { end: e, icao: e.icao }; st.clearedT = t;
        out.push(player(t, 3, ctl(cs, stn(e.icao), 'wind_calm', runwayClipId(e.ident), 'clr_to'), pil('p_clr_to', 'p_' + runwayClipId(e.ident), P)));
      }
      // after landing: vacate and contact ground once slow
      if (!st.vacated && st.landed && inp.gs < 15 && t - st.landedT > 3 && !busy) {
        st.vacated = true;
        out.push(player(t, 2, ctl(cs, `vacate_${st.landed.toLowerCase()}`), pil('p_wilco', P)));
      }
    } else {
      st.lineup = null;
      st.cleared = null;
      // departure: Tower → Departure through ~1500 ft, then radar contact
      if (st.departed && st.handoff === 0 && inp.agl > 1500 && inp.vs > -300 && !busy) {
        st.handoff = 1; st.handoffT = t;
        out.push(player(t, 2, ctl(cs, 'dep_contact'), pil('p_dep', P)));
        st.radarDue = t + 9 + 4 * rng();
      }
      if (st.handoff === 1 && t >= st.radarDue && !busy) {
        st.handoff = 2;
        out.push(player(t, 2, ctl(cs, 'stn_dep', 'radar'), pil('p_wilco', P)));
      }
      // approach: Approach → Tower on the final, landing clearance inside 7 km
      const track = Number.isFinite(inp.track) ? inp.track : inp.hdg;
      let f = inp.agl < 3500 && inp.vs < 500 ? finalEnd(ends, inp.x, inp.z, track) : null;
      // cleared to land: the clearance holds to the touchdown (over the threshold a parallel runway's funnel may still
      // contain the aircraft: no second clearance for it)
      if (f && st.app && st.landCleared && f.end !== st.app.end) f = null;
      if (f) {
        if (!st.app || st.app.end !== f.end) { st.app = f; st.appHanded = false; st.landCleared = false; }
        st.app.dist = f.dist; st.appLostT = -1;
        const ic = f.end.icao.toLowerCase();
        if (!st.appHanded && f.dist > 7000 && !busy && t - st.airSince > 10) {
          st.appHanded = true;
          out.push(player(t, 2, ctl(cs, 'stn_app', `twr_contact_${ic}`), pil('p_twr', P)));
        } else if (!st.landCleared && f.dist <= 7000 && inp.agl < 2200 && !busy && t - st.airSince > 10) {
          st.landCleared = true; st.appHanded = true;
          out.push(player(t, 3, ctl(cs, stn(f.end.icao), 'wind_calm', runwayClipId(f.end.ident), 'clr_land'), pil('p_clr_land', 'p_' + runwayClipId(f.end.ident), P)));
        }
      } else if (st.app) {
        if (st.appLostT < 0) st.appLostT = t;
        else if (t - st.appLostT > 20) { st.app = null; st.appHanded = false; st.landCleared = false; }   // went around / left
      }
      // autopilot engaged: traffic information ('on' only, at most every 2 minutes)
      if (st.apOn === false && inp.apOn && mode === 'on' && t - st.trafficT > 120 && !busy && !st.app) {
        st.trafficT = t;
        const k = 1 + Math.floor(rng() * 4);
        out.push(player(t, 1, ctl(cs, `trf${k}`), pil(k === 4 ? 'p_roger' : rng() < 0.5 ? 'p_look' : 'p_insight', P)));
      }
    }
    st.apOn = !!inp.apOn;

    // background traffic: 'on' only, about once a minute, never within 12 s of a call to the player
    if (mode === 'on' && bg.length && t >= st.nextBg && !grace) {
      if (t - st.lastPlayerT < 12) st.nextBg = st.lastPlayerT + 12 + 5 * rng();
      else {
        let i = Math.floor(rng() * bg.length);
        for (let k = 0; k < bg.length && st.recentBg.includes(i); k++) i = (i + 1) % bg.length;
        st.recentBg.push(i); if (st.recentBg.length > Math.min(4, bg.length - 1)) st.recentBg.shift();
        out.push({ kind: 'bg', prio: 0, tx: bg[i].map(([role], j) => ({ role: role === 'ctl' ? 'ctl' : role, ids: [`bg${i + 1}_${j + 1}`] })) });
        st.nextBg = t + 45 + 50 * rng();
      }
    }
    return out;
  }

  return {
    step, reset,
    setMode(m) { if (RADIO_MODES.includes(m)) mode = m; },
    get mode() { return mode; },
    get state() { return st; },
    callsign: cs,
  };
}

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
import { BACKGROUND, PILOT_ROLE, STATIONS, TRAFFIC_ANSWER, ctlClipId, ldClipId, pickCallsign, pilClipId, radioCaptions, runwayClipId, teamChatter, toClipId } from './radio-data.js';

/** A private random stream (mulberry32): the radio never draws from Math.random, which gameplay code (challenges'
 *  failures) also uses, so turning the radio on or off changes nothing else. */
export function radioRng(seed = 0x9e3779b9) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RAD = Math.PI / 180;
const angDiff = (a, b) => { let d = ((a - b) % 360 + 540) % 360 - 180; return Math.abs(d); };

export const RADIO_MODES = ['on', 'low', 'off'];
/** settings → radio mode: settings.radio, else the older boolean settings.atc (false → 'off'). */
export function radioModeFrom(st) {
  if (st && RADIO_MODES.includes(st.radio)) return st.radio;
  if (st && st.atc === false) return 'off';
  return 'on';
}

// The existing Turkish recordings include three İstanbul towers. Outside their
// area only the exchanges without a city, runway or local frequency are usable.
export const radioPackId = map => map === 'tr' ? 'ist' : map;
const REGIONAL_BACKGROUND = [1, 2, 3, 4];  // bg2..bg5 in radio_ist

/** Runway ends of a parsed runways.json: [{ icao, ident, x, z, hdg, len, width, dx, dz }]. */
export function runwayEnds(runways) {
  const out = [];
  for (const a of (runways && runways.airports) || []) {
    for (const r of a.runways || []) {
      for (const e of r.ends || []) {
        if (!e.ident || !Number.isFinite(e.headingTrue)) continue;
        const h = e.headingTrue * RAD;
        out.push({ icao: a.icao, ident: e.ident, x: e.x, z: e.z, hdg: e.headingTrue, len: r.length || 2500, width: r.width || 45, dx: Math.sin(h), dz: -Math.cos(h), landing: e.landing !== false });
      }
    }
  }
  return out;
}

/** The runway end the aircraft stands on, lined up with (heading within 25°), or null. `rolling`: only near the
 *  threshold (≤ 400 m in; a backtrack from mid-field toward the far threshold is not a lineup), else the first 60 %. */
export function lineupEnd(ends, x, z, hdg, rolling = false) {
  let best = null;
  for (const e of ends) {
    const px = x - e.x, pz = z - e.z;
    const along = px * e.dx + pz * e.dz, lat = px * -e.dz + pz * e.dx;
    const maxAlong = rolling ? Math.min(400, e.len * 0.6) : e.len * 0.6;
    if (along < -60 || along > maxAlong || Math.abs(lat) > e.width / 2 + 15) continue;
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
    if (e.landing === false) continue;                  // (closed to landings: LTFM 09/27)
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
 * createAtcLogic({ map, runways, category, aircraft, livery, mode, rng })
 *   step(t, inp) → messages to say now: [{ kind: 'player' | 'bg', prio, tx: [{ role, ids: [clip id…], who, cap, mask }],
 *                  onDrop?, valid? }]  (who: 'atc' | 'you' | 'bg'; cap: the caption; mask: the fighter's oxygen mask
 *                  colour; onDrop(reason): the player calls it when the message is dropped unheard: the clearance is
 *                  given again; valid(): false once the message no longer applies: the player drops it unsaid)
 *   inp: { onGround, gs (m/s), agl (ft), vs (fpm), x, z, hdg (deg), track (deg), apOn, dead }
 *   setMode('on' | 'low' | 'off'), reset(t), state (debug)
 */
export function createAtcLogic({ map: region, runways, category = 'airliner', aircraft = '', livery = '', mode = 'on', rng = radioRng() } = {}) {
  const map = radioPackId(region);
  const S = STATIONS[map];
  const ends = runwayEnds(runways).filter(e => region !== 'tr' || S.airports[e.icao]);
  if (!PILOT_ROLE[category]) category = 'airliner';
  const sign = pickCallsign(map, { category, aircraft, livery }, rng);
  const PR = PILOT_ROLE[category];
  const caps = radioCaptions(map, ends);
  const bg = BACKGROUND[map] || [];
  const localBackground = bg.map((_, i) => i);
  let st;
  const reset = (t = 0) => {
    st = {
      t0: t, lastX: null, lastZ: null, onGroundSince: t, airSince: -1, touchT: -1, stopSince: -1, sawGround: false, resets: (st ? st.resets : 0) + 1, lineup: null, lineupT: -1,
      cleared: null, clearedT: -99, departed: null, handoff: 0, handoffT: -99, radarDue: -1,
      app: null, appLostT: -1, appHanded: false, landCleared: false, landed: null, landedT: -1, vacated: true,
      apOn: null, trafficT: -999, lastPlayerT: -99, nextBg: t + 20 + 40 * rng(), recentBg: [],
    };
  };
  st = null; reset();
  const cap = (ids) => ids.map((id) => caps.get(id)).filter(Boolean).join(', ');
  const v = () => 'a';                                                     // (one wording an event; natural() varies it)
  const team = teamChatter(map, sign.key);
  // one take per transmission: the controller's event or the pilot's read-back (with the runway) for this call sign
  // (who: tower 'twr' / approach-departure 'app': the event's own voice, kept for the callers)
  const ctl = (who, id) => { const ids = [ctlClipId(id, sign.key)]; return { role: 'ctl', ids, who: 'atc', cap: cap(ids) }; };
  const pil = (id, rwy = null) => { const ids = [pilClipId(id, rwy, sign.key)]; return { role: 'pilot', ids, who: 'you', cap: cap(ids), mask: category === 'fighter' }; };
  const pid = (s) => PR + s;                                                // '_clr_to_a' → 'pa_clr_to_a'
  const prwy = (e) => (PR === PILOT_ROLE.helicopter ? null : `${PR}_${runwayClipId(e.ident)}`);

  function player(t, prio, ...tx) { st.lastPlayerT = t; return { kind: 'player', prio, tx }; }

  function step(t, inp) {
    const out = [];
    if (mode === 'off' || !S || !inp) return out;
    if (inp.dead) { reset(t); return out; }
    // respawn / teleport: a jump of more than 2 km between steps starts over (no stale clearances)
    if (st.lastX != null && Math.hypot(inp.x - st.lastX, inp.z - st.lastZ) > 2000) reset(t);
    if (region === 'tr') {
      const local = ends.some(e => (e.x-inp.x)**2 + (e.z-inp.z)**2 < 65000**2);
      // Reset clears the player's pending speech queue on a sector change.
      if (st.local != null && st.local !== local) reset(t);
      st.local = local;
    }
    st.lastX = inp.x; st.lastZ = inp.z; st.lastT = t;
    const grace = t - st.t0 < 3;
    const ground = !!inp.onGround;
    if (ground && st.airSince >= 0) {                     // touchdown
      if (st.app && t - st.airSince > 5 && nearRunway(ends, inp.x, inp.z, 8)) { st.landed = st.app.end.icao; st.landedT = t; st.vacated = false; }
      st.touchT = t; st.airSince = -1; st.onGroundSince = t; st.app = null; st.appHanded = false; st.landCleared = false;
    }
    if (!ground && st.airSince < 0) {                     // lift-off
      st.airSince = t;
      // (a departure: lifted off from a runway with a clearance, or low over one — not a respawn into the air)
      // (and only a lift-off seen from the ground: a start in the air over a runway is none)
      st.departed = st.cleared || (st.sawGround && inp.agl < 100 && nearRunway(ends, inp.x, inp.z, 100) ? { icao: '' } : null);
      st.handoff = 0;
      st.landed = null; st.vacated = true;                // a touch-and-go: no "vacate" for the old runway later
    }
    if (ground) st.sawGround = true;
    const busy = t - st.lastPlayerT < 8;                  // one exchange at a time (the player answers in between)

    if (ground) {
      // takeoff clearance: lined up on a runway end (stopped there for 2 s, or already rolling)
      if (inp.gs < 0.5) { if (st.stopSince < 0) st.stopSince = t; } else st.stopSince = -1;   // (a real stop, not a slow taxi)
      const stopped = st.stopSince >= 0 && t - st.stopSince > 2;
      // (rolling or only just stopped: near the threshold only; stopped for 2 s: an intersection line-up counts too)
      const e = lineupEnd(ends, inp.x, inp.z, inp.hdg, !stopped);
      if (e !== st.lineup) { st.lineup = e; st.lineupT = t; }
      // (not on the roll-out after a landing: the clearance is for lining up, stopped or rolling slowly onto the runway;
      // after any touchdown — also one no approach caught — only once stopped)
      const rollout = (st.landed && t - st.landedT < 90) || (st.touchT >= 0 && t - st.touchT < 60 && !stopped);
      if (e && !grace && !busy && !rollout && (!st.cleared || st.cleared.end !== e) && inp.gs < 25 && (t - st.lineupT > 2 || inp.gs > 3)) {
        const c = { end: e, icao: e.icao };
        st.cleared = c; st.clearedT = t;
        const m = player(t, 3, ctl('twr', toClipId(e.icao, e.ident, v())), pil(pid(`_clr_to_${v()}`), prwy(e)));
        // unheard (waited too long, stopped): said again after a short gap; a missing clip is not retried
        m.onDrop = (why) => { if (why !== 'missing' && why !== 'heard' && st.cleared === c) { st.cleared = null; st.lastPlayerT = st.lastT - 5; } };
        m.valid = () => st.cleared === c;                     // (still lined up for it when its turn comes)
        out.push(m);
      }
      // after landing: vacate and contact ground once slow
      if (!st.vacated && st.landed && inp.gs < 15 && t - st.landedT > 3 && !busy) {
        st.vacated = true;
        const vm = player(t, 2, ctl('twr', `vac_${st.landed.toLowerCase()}_${v()}`), pil(pid(`_wilco_${v()}`)));
        const landedT = st.landedT;
        vm.valid = () => st.landed != null && st.landedT === landedT && st.airSince < 0;   // (not after a lift-off)
        out.push(vm);
      }
    } else {
      st.lineup = null;
      // the clearance is used up once really airborne (a hop or a hover over the runway keeps it)
      if (st.cleared && (inp.agl > 300 || !nearRunway(ends, inp.x, inp.z, 150))) st.cleared = null;
      // departure: Tower → Departure through ~1500 ft, then radar contact
      if (st.departed && st.handoff === 0 && inp.agl > 1500 && inp.vs > -300 && !busy) {
        st.handoff = 1; st.handoffT = t;
        const k = v();
        out.push(player(t, 2, ctl('twr', `dep_${k}`), pil(pid(`_dep_${k}`))));
        st.radarDue = t + 9 + 4 * rng();
      }
      if (st.handoff === 1 && t >= st.radarDue && !busy) {
        st.handoff = 2;
        const k = v();
        out.push(player(t, 2, ctl('app', `radar_${k}`), pil(k === 'a' ? pid('_climb') : pid(`_wilco_${v()}`))));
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
          const k = v();
          out.push(player(t, 2, ctl('app', `twr_${ic}_${k}`), pil(pid(`_twr_${k}`))));
        } else if (!st.landCleared && f.dist <= 7000 && inp.agl < 2200 && !busy && t - st.airSince > 10) {
          st.landCleared = true; st.appHanded = true;
          const a = st.app;
          const m = player(t, 3, ctl('twr', ldClipId(f.end.icao, f.end.ident, v())), pil(pid(`_clr_land_${v()}`), prwy(f.end)));
          m.onDrop = (why) => { if (why !== 'missing' && why !== 'heard' && st.app === a && st.landCleared) { st.landCleared = false; st.lastPlayerT = st.lastT - 5; } };
          m.valid = () => st.app === a;
          out.push(m);
        }
      } else if (st.app) {
        if (st.appLostT < 0) st.appLostT = t;
        else if (t - st.appLostT > 20) { st.app = null; st.appHanded = false; st.landCleared = false; }   // went around / left
      }
      // autopilot engaged: traffic information ('on' only, at most every 2 minutes)
      if (st.apOn === false && inp.apOn && mode === 'on' && t - st.trafficT > 120 && !busy && !st.app) {
        st.trafficT = t;
        const k = `trf${1 + Math.floor(rng() * 4)}`;
        out.push(player(t, 1, ctl('app', k), pil(pid('_' + TRAFFIC_ANSWER[k]))));
      }
    }
    st.apOn = !!inp.apOn;

    // background traffic: 'on' only, about once a minute, never within 12 s of a call to the player
    if (mode === 'on' && bg.length && t >= st.nextBg && !grace) {
      if (t - st.lastPlayerT < 12) st.nextBg = st.lastPlayerT + 12 + 5 * rng();
      else {
        // a display team in the air: now and then its own chatter instead (İstanbul)
        if (team.length && !ground && rng() < 0.5) {
          const ex = team[Math.floor(rng() * team.length)];
          out.push({ kind: 'bg', prio: 0, tx: ex.map(({ id, who }) => ({ role: who === 'lead' ? 'pilot' : 'bg', ids: [id], who: who === 'lead' ? 'you' : 'bg', cap: caps.get(id) || '', mask: true })) });
          st.nextBg = t + 45 + 50 * rng();
          return out;
        }
        const pool = st.local === false ? REGIONAL_BACKGROUND : localBackground;
        let p = Math.floor(rng() * pool.length);
        for (let k = 0; k < pool.length && st.recentBg.includes(pool[p]); k++) p = (p + 1) % pool.length;
        const i = pool[p];
        st.recentBg.push(i); if (st.recentBg.length > Math.min(4, pool.length - 1)) st.recentBg.shift();
        out.push({ kind: 'bg', prio: 0, tx: bg[i].map(([role], j) => {
          const id = `bg${i + 1}_${j + 1}`;
          return { role: role === 'ctl' ? 'ctl' : 'bg', ids: [id], who: role === 'ctl' ? 'atc' : 'bg', cap: caps.get(id) || '' };
        }) });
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
    get resets() { return st.resets; },                    // changes on every reset (respawn, crash): stop the player
    callsign: sign,
  };
}

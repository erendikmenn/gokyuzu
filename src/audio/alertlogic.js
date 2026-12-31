// Real-system aural alert logic (wave 7). Each factory returns one warning *system* of the real aircraft with its
// own voice / tones, thresholds, priorities, repetition and inhibits. Sources: tools/audio/research/alerts.md
// (Airbus A320 FCOM 2023 + FlyByWire FWC/FAC code, Boeing 737NG FCOM, Honeywell MK V/VII EGPWS pilot guide +
// FlightGear mk_viii.cxx, USAF T.O. 1F-16A-1 + DTIC AD-A145469, TM 1-1520-237-10 / TC 3-04.33 for the UH-60).
//
// A system is { name, files: string[], loops: { id: { file, db } }, reset(), update(s, io, f) }.
//   s  derived state (src/audio/index.js deriveState): ft (radio altitude), kt, fpm, altFt, roll, pitch, aoa, gear,
//      gearHandle, flapsIndex, landIdx, thr, rev, onGround, apOn, apMode, apAlt, fcuValid, athr, fuelKg, eng[], ...
//   io { now, say(tag, rel, prio, {gainDb, maxAge, system}), speaking(tag|null), speakingSystem(name), endedAt(tag),
//        stop(tag), loop(id, on, why?), tone(rel, {gainDb, tag, again}) → true when it was taken (again: the caller
//        asks until it was, so it is not taken before its file is there) }
//      (speaking: said now, or waiting with its file at hand; one whose file is still on the way does not count)
//   f  the flight model (read-only)
// Priorities share one voice channel (higher interrupts lower): EGPWS 50-100, FWC 55-110, VMS 40-100.

const KT = 0.514444;
// flight-model flags (flight.warnings.<name>) consumed when present; adding a new name is a one-line change here
export const FLAGS = {
  lowEnergy: ['lowEnergy'],                         // A320 FAC low-energy warning → "SPEED SPEED SPEED"
  alphaFloor: ['alphaFloor', 'aFloor', 'togaLock'], // A.FLOOR / TOGA LK: inhibit SPEED SPEED SPEED (no aural of its own)
  fighterLowSpeed: ['lowSpeed'],                    // fighter AoA > 15° with the gear down → F-16 low-speed warning tone
  lowRotor: ['lowRotor'],                           // UH-60 NR < 96 % → LOW ROTOR (the audio adds the WOW inhibit)
  fire: ['fire', 'engineFire', 'apuFire'],          // fire detection → 737 fire bell, A320 CRC, F-16 WARNING (ENG FIRE)
  // failures (src/flight/failures.js): engine failed / shut down, hydraulic pressure low, gear not down and locked
  engineFail: ['engineFail'],                       // A320 ENG FAIL (single chime) / ENG DUAL FAILURE (CRC); F-16 / F-22 / UH-60 by N1
  hydraulic: ['hydraulic'],                         // A320 HYD LO PR (dual: CRC), F-16 HYD/OIL PRESS light → WARNING, F-22 caution
  gearUnsafe: ['gearUnsafe'],                       // A320 L/G GEAR NOT DOWNLOCKED (CRC); 737 gear horn / F-16 TO/LDG CONFIG already by position
};
/** true when any of the flight-model flags listed under FLAGS[key] is set */
const flag = (s, key) => FLAGS[key].some((k) => s.w[k]);

// ------------------------------------------------------------------------------------------------ helpers
/** Repeating voice while a condition holds: at once, then `gap` s after each end. A short gap keeps the channel: nothing less urgent starts in it. */
function repeater(tag, rel, prio, gap, opts = {}) {
  const o = { ...opts, hold: gap < 0.5 ? gap + 0.15 : 0 };
  let t0 = null;
  return {
    update(io, cond) {
      if (!cond) { t0 = null; return; }
      if (t0 === null) t0 = io.now;
      if (io.endedAt(tag) < t0 || (!io.speaking(tag) && io.now - io.endedAt(tag) >= gap)) io.say(tag, rel, prio, o);
    },
    reset() { t0 = null; },
  };
}

/**
 * One message for one cause. It is asked for in every frame until it was heard: what was dropped behind a longer message, cut by a more urgent
 * one, or held by a pause, a slow download or a setting is said afterwards, if its cause still lasts. Three times cut short is enough.
 *   rearm  s the cause must have been gone before the same message may come again
 */
export function once(tag, rel, prio, { rearm = 0, ...opts } = {}) {
  const o = { maxAge: 0.4, ...opts };
  let t0 = null, off = null, cut = 0, last = -99, said = false;
  const reset = () => { t0 = off = null; cut = 0; said = false; };
  return {
    update(io, cond) {
      if (!cond) { if (t0 !== null) { off ??= io.now; if (io.now - off >= rearm) reset(); } return; }
      off = null; t0 ??= io.now;
      if (said) return;
      const end = io.endedAt(tag);
      if (io.heardAt(tag) > t0) said = true;
      else if (end > t0 && end !== last) { last = end; said = ++cut >= 3; }
      if (!said) io.say(tag, rel, prio, o);
    },
    reset,
  };
}

/**
 * BINGO as a pilot sets it: the fuel to arrive with + the way to the nearest runway (60 nm at least) x kg a nautical mile.
 * True from then on; false again after refuelling to well above it, so it is said once and not again as home comes nearer.
 */
function bingoFuel(s, S, recovery, burn) {
  const kg = recovery + burn * Math.max(60, s.homeNm || 0);
  if (!(s.fuelKg > 0) || s.fuelFree) return false;      // (unlimited fuel: nothing to say)
  if (s.fuelKg < kg) S.bingo = true; else if (s.fuelKg > kg * 1.1 && s.fuelKg > S.fuel + 1) S.bingo = false;
  S.fuel = S.bingo ? Math.min(S.fuel, s.fuelKg) : Infinity;
  return S.bingo;
}

/** Condition that must hold continuously for `sec` seconds. */
function confirm(sec) {
  let t0 = null;
  return {
    test(now, cond) { if (!cond) { t0 = null; return false; } if (t0 === null) t0 = now; return now - t0 >= sec; },
    reset() { t0 = null; },
  };
}

// ================================================================================================ Honeywell EGPWS
/**
 * Honeywell MK V EGPWS modes 1-5 (+ mode 6 callouts / minimums / bank angle when `mode6`). Envelopes from the
 * MK V/VII pilot guide as coded in FlightGear mk_viii.cxx (types 254/255 air transport curves).
 * A320: modes 1-5 only (heights come from the FWC; no BANK ANGLE), look-ahead warning "TERRAIN AHEAD, PULL UP".
 * 737:  modes 1-6, look-ahead "TERRAIN TERRAIN PULL UP", plain "PULL UP" (no whoop-whoop on Boeing).
 */
export function egpws(dir, { mode6 = false, tad = 'v_terrain_pullup', callouts = [], dh = 200, apprMin = true } = {}) {
  const v = (n) => `${dir}/${n}`;
  const files = ['v_sinkrate', 'v_pullup', 'v_terrain2', 'v_terrain', 'v_toolow_terrain', 'v_toolow_gear', 'v_toolow_flaps',
    'v_dontsink', 'v_glideslope', 'v_glideslope2', tad].map(v);
  if (mode6) files.push(...callouts.map((c) => v(c[1])), v('v_bankangle'), v('v_minimums'), ...(apprMin ? [v('v_apprmin')] : []));
  const P = { pullup: 100, terrain: 95, minimums: 90, toolowTerrain: 85, callout: 80, toolowGear: 75, toolowFlaps: 74,
    sink: 70, dontsink: 65, glideslope: 60, apprMin: 55, bank: 50 };
  const say = (io, tag, file, prio, o = {}) => io.say('gpws:' + tag, v(file), prio, { system: 'egpws', ...o });
  let S;
  const pullRep = repeater('gpws:pullup', v('v_pullup'), P.pullup, 0.15, { system: 'egpws' });
  const tadRep = repeater('gpws:tad', v(tad), P.terrain, 0.15, { system: 'egpws' });
  const m2Rep = repeater('gpws:m2', v('v_terrain2'), P.terrain, 0.75, { system: 'egpws' });
  // single "TERRAIN" repeated: Mode 2B in landing configuration (PULL UP suppressed) and, after leaving the Mode 2 PULL UP
  // envelope, while the terrain clearance keeps decreasing (MK V pilot guide pp. 8-11)
  const t1Rep = repeater('gpws:t1', v('v_terrain'), P.terrain, 0.75, { system: 'egpws' });
  const bankOnce = once('gpws:bank', v('v_bankangle'), P.bank, { system: 'egpws' });
  const gsOnce = once('gpws:gs', v('v_glideslope'), P.glideslope, { system: 'egpws', gainDb: -6 });   // soft: half volume
  function reset() {
    S = { tom: true, m3Armed: null, prevFt: null, closure: 0, sinkT: 0, pullT: 0, sinkTTI: 0, m2T: 0, m2Mode: '', m3Max: null, m3Ref: 0,
      m4Ref: { gear: 0, flaps: 0, terrain: 0 }, m5T: 0, m5HardNext: 0, m5SoftDev: 0, coArmed: false, coLow: false, coPrevFt: null,
      coDone: new Set(), bank: { 35: false, 40: false, 45: false }, pullMode: '' };
    bankOnce.reset(); gsOnce.reset(); pullRep.reset(); tadRep.reset(); m2Rep.reset(); t1Rep.reset();
  }
  reset();
  const m4upper = (kt) => Math.min(1000, Math.max(500, -1083 + 8.333 * kt));
  return {
    name: 'egpws', files, loops: {}, reset, debug: () => ({ tom: S.tom, m3Armed: S.m3Armed, closure: Math.round(S.closure) }),
    update(s, io) {
      const now = io.now, dt = s.dt, ft = s.ft, kt = s.kt, fpm = s.fpm;
      if (s.onGround) { S.tom = true; S.m3Armed = true; S.prevFt = ft; S.m3Max = null; S.coArmed = false; S.coDone.clear(); S.m2Was = false; pullRep.update(io, false); tadRep.update(io, false); m2Rep.update(io, false); t1Rep.update(io, false); return; }
      // takeoff mode: from the ground until the terrain clearance exceeds the Mode 4A upper limit (500-1000 ft);
      // Mode 3 stays armed from lift-off (or a go-around) up to 1500 ft. An airborne (re)spawn that is climbing below
      // 1500 ft counts as just after take-off.
      // The altitude callouts are armed at once when it is not climbing: a flight that starts below 1000 ft on final, or
      // whose sound comes back there, has not been above 1000 ft since the reset. Only a landing: with the gear down (coLow).
      if (S.m3Armed === null) { S.m3Armed = ft < 1500 && fpm > 100; S.tom = S.m3Armed; S.coArmed = S.coLow = !S.tom; }
      if (S.tom && ft > m4upper(kt)) S.tom = false;
      if (ft > 1500) S.m3Armed = false;
      if (!S.m3Armed && ft < 245 && s.gear >= 0.98 && fpm > 300) { S.m3Armed = true; S.m3Max = null; }   // go-around
      // terrain closure rate (fpm) from the radio altitude, smoothed
      if (S.prevFt !== null && dt > 0) {
        const c = -(ft - S.prevFt) / dt * 60;
        if (Math.abs(ft - S.prevFt) < 400) S.closure += (c - S.closure) * Math.min(1, dt / 0.6);
      }
      S.prevFt = ft;
      const gearDown = s.gear >= 0.98;
      const landFlaps = s.flapsIndex >= s.gpwsLandIdx;
      // ---- Mode 1: excessive descent rate
      const m1on = ft > 10 && ft < 2450;
      const outer = m1on && ft < -572 - 0.6035 * fpm;
      const inner = m1on && (ft < 284 ? ft < -1620 - 1.1133 * fpm : ft < -400 - 0.4 * fpm);
      S.sinkT = outer ? S.sinkT + dt : 0;
      S.pullT = inner ? S.pullT + dt : 0;
      const m1pull = S.pullT >= 0.2 && S.sinkT >= 0.8;
      // flight-model terrain / obstacle look-ahead (the TAD warning of the real EGPWS)
      const tadWarn = !!s.w.pullUp && !m1pull;
      // ---- Mode 2: excessive terrain closure
      let m2 = false;
      if (ft > 30 && S.closure > 0) {
        const line = ft < 1220 ? ft < -1579 + 0.7895 * S.closure : ft < 522 + 0.1968 * S.closure;
        const upper = landFlaps ? 789 : Math.min(2450, Math.max(1650, 1650 + 8.9 * (kt - 220)));
        let lower = 30;
        if (landFlaps) lower = fpm > -400 ? 200 : fpm < -1000 ? 600 : 200 + (-fpm - 400) / 600 * 400;
        m2 = line && ft < upper && ft > lower;
      }
      S.m2T = m2 ? S.m2T + dt : 0;
      const m2on = S.m2T > 0.6;
      const m2terrainOnly = m2on && gearDown && landFlaps;
      // PULL UP: Mode 1 inner, or Mode 2 after "TERRAIN TERRAIN" (not in landing configuration)
      if (m2on && !S.m2Started) { S.m2Started = true; S.m2Say = now; }
      if (!m2on) S.m2Started = false;
      const m2pull = m2on && !m2terrainOnly && S.m2Started && !io.speaking('gpws:m2')
        && (io.endedAt('gpws:m2') > S.m2Say || now - S.m2Say > 2.5);       // (its recording cannot be had: PULL UP does not wait for it)
      if (m2pull) { S.m2Was = true; S.m2WasT = now; }
      if (S.m2Was && (m2on || S.closure <= 0 || now - S.m2WasT > 45)) S.m2Was = m2on && S.m2Was;
      const terrainOne = (m2on && m2terrainOnly) || (!m2on && S.m2Was && S.closure > 0);
      pullRep.update(io, m1pull || m2pull);
      tadRep.update(io, tadWarn && !m1pull && !m2pull);
      m2Rep.update(io, m2on && !m2terrainOnly && !m2pull && !tadWarn && !m1pull);
      t1Rep.update(io, terrainOne && !tadWarn && !m1pull && !m2pull);
      const warning = m1pull || m2pull || tadWarn || m2on || terrainOne;
      // SINK RATE (outer boundary), repeated for each 20 % worsening of the time to impact
      if (S.sinkT >= 0.8 && !m1pull && !warning) {
        const tti = ft / Math.max(1, -fpm / 60);
        if (!S.sinkTTI || tti <= 0.8 * S.sinkTTI) { S.sinkTTI = tti; say(io, 'sink', 'v_sinkrate', P.sink); }
      } else if (!outer) S.sinkTTI = 0;
      // ---- Mode 3: altitude loss after takeoff / go-around (takeoff mode, not in landing configuration)
      if (S.m3Armed && ft > 30 && ft < 1500 && !(gearDown && landFlaps)) {
        if (S.m3Max === null || s.altFt > S.m3Max) { S.m3Max = s.altFt; S.m3Ref = 0; }
        const loss = S.m3Max - s.altFt;
        const lim = 5.4 + 0.092 * ft;
        // "DON'T SINK, DON'T SINK" once per further 20 % altitude loss; a higher-priority warning outranks it
        if (fpm < 0 && !warning && loss > lim * (1 + S.m3Ref)) { S.m3Ref = S.m3Ref ? S.m3Ref + 0.2 : 0.2; say(io, 'dontsink', 'v_dontsink', P.dontsink, { maxAge: 3 }); }
      } else if (!S.m3Armed) S.m3Max = null;
      // ---- Mode 4: unsafe terrain clearance (4A gear up, 4B gear down + flaps not in landing position)
      if (!S.tom && ft > 30 && !warning) {
        let kind = null, lim = 0;
        if (!gearDown) {
          if (kt < 190) { if (ft < 500) { kind = 'gear'; lim = 500; } } else if (ft < m4upper(kt)) { kind = 'terrain'; lim = m4upper(kt); }
        } else if (!landFlaps) {
          const up = Math.min(1000, 245 + 8.297 * Math.max(0, kt - 159));
          if (kt < 159) { if (ft < 245) { kind = 'flaps'; lim = 245; } } else if (ft < up) { kind = 'terrain'; lim = up; }
        }
        for (const k of ['gear', 'flaps', 'terrain']) if (k !== kind) S.m4Ref[k] = 0;
        if (kind && (!S.m4Ref[kind] || ft <= 0.8 * S.m4Ref[kind])) {
          S.m4Ref[kind] = ft || lim;
          if (kind === 'gear') say(io, 'toolowgear', 'v_toolow_gear', P.toolowGear);
          else if (kind === 'flaps') say(io, 'toolowflaps', 'v_toolow_flaps', P.toolowFlaps);
          else say(io, 'toolowterrain', 'v_toolow_terrain', P.toolowTerrain);
        }
      } else { S.m4Ref.gear = S.m4Ref.flaps = S.m4Ref.terrain = 0; }
      // ---- Mode 5: below the glide slope (ILS of the runway ahead, gear down, localizer within 2 dots)
      const d = s.gsDots;
      if (d != null && gearDown && Math.abs(s.locDots) < 2 && ft > 30 && !warning) {
        const dev = -d;                                              // dots below the beam
        const upper = fpm < -500 ? 1000 : fpm >= 0 ? 500 : 500 - fpm;
        const soft = ft < upper && dev >= 1.3 && (ft >= 150 || ft > 243 - 71.43 * dev);
        const hard = ft < 300 && dev >= 2 && (ft >= 150 || ft > 293 - 71.43 * dev);
        S.m5T = soft || hard ? S.m5T + dt : 0;
        if (S.m5T >= 0.8) {
          if (hard) {
            if (now >= S.m5HardNext && !io.speaking('gpws:gs')) { say(io, 'gs', 'v_glideslope2', P.glideslope); S.m5HardNext = now + 3; }
          } else if (!S.m5SoftDev || dev >= S.m5SoftDev * 1.2) {
            S.m5SoftDev = dev; gsOnce.reset();
          }
        } else if (!soft) S.m5SoftDev = 0;
        gsOnce.update(io, S.m5SoftDev > 0 && soft && !hard);
      } else { S.m5T = 0; S.m5SoftDev = 0; gsOnce.update(io, false); }
      if (!mode6) return;
      // ---- Mode 6: callouts once per approach (re-armed above 1000 ft outside takeoff mode), MINIMUMS, BANK ANGLE
      if (!S.tom && ft > 1000) { S.coArmed = true; S.coLow = false; S.coDone.clear(); }
      if (S.coArmed && (gearDown || !S.coLow) && S.coPrevFt !== null && fpm < 0 && !warning) {          // warnings outrank the callouts
        const cands = callouts.map(([h, file]) => ({ h, file, prio: P.callout }));
        if (gearDown) {
          if (apprMin) cands.push({ h: dh + 80, file: 'v_apprmin', prio: P.apprMin, dh: true });
          cands.push({ h: dh, file: 'v_minimums', prio: P.minimums, dh: true });
        }
        let hit = null;
        for (const c of cands) {
          if (S.coDone.has(c.h + c.file)) continue;
          if (!c.dh && Math.abs(c.h - dh) <= 30) continue;          // near-DH suppression: MINIMUMS wins
          const tol = c.h > 150 ? 20 : 10;
          if (S.coPrevFt > c.h && ft <= c.h && ft >= c.h - tol && (!hit || c.h < hit.h)) hit = c;
        }
        if (hit) {
          for (const c of cands) if (c.h >= hit.h) S.coDone.add(c.h + c.file);    // lock out everything at/above it
          say(io, `co#${hit.h}`, hit.file, hit.prio, { maxAge: 0.8 });
        }
      }
      S.coPrevFt = ft;
      const bank = Math.abs(s.roll);
      if (ft > 5) {
        for (const a of [45, 40, 35]) {
          if (bank > a && !S.bank[a]) {
            S.bank[35] = true; if (a >= 40) S.bank[40] = true; if (a >= 45) S.bank[45] = true;
            bankOnce.reset(); S.banked = true;
            break;
          }
        }
      }
      if (bank <= 30) S.bank[35] = S.bank[40] = S.bank[45] = S.banked = false;
      bankOnce.update(io, !!S.banked && ft > 5);
    },
  };
}

// ================================================================================================ Airbus A320 FWC
/**
 * A320 flight warning computer: auto callouts (FWC voice), RETARD, HUNDRED ABOVE / MINIMUM, intermediate callouts,
 * cricket + STALL, SPEED SPEED SPEED (FAC), C-chord altitude alert, CRC (overspeed, L/G GEAR NOT DOWN, T.O CONFIG),
 * single chime (A/THR OFF, FUEL WING TK LO LVL). The cavalry charge is played by the A/P-disconnect logic in index.js.
 */
export function fwcA320(dir, { toneDir = dir, dh = 200, heights = [2500, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10, 5] } = {}) {
  // Keep spoken callouts shared while each deck can use its own electronic tones.
  const v = (n) => `${n.startsWith('v_') ? dir : toneDir}/${n}`;
  const INTER = [];
  for (let h = 60; h < 400; h += 10) if (h % 100) INTER.push(h);
  const files = [...heights.map((h) => v(`v_${h}`)), v('v_hundredabove'), v('v_minimum'), v('v_retard'), v('v_20_retard'),
    v('v_10_retard'), v('v_stall'), v('v_speed'), v('single_chime'), v('c_chord'), ...INTER.map((h) => v(`v_i${h}`))];
  const loops = { crc: { file: v('crc'), db: -2 }, cchord: { file: v('c_chord_loop'), db: -3 } };
  // detection windows [h, h + w) and lockouts (FBW FwsAutoCallouts, FCOM DSC-34-NAV-40-10)
  const BAND = (h) => (h >= 2500 ? 30 : h >= 1000 ? 20 : h === 500 ? 13 : h >= 100 ? 10 : h === 50 ? 3 : h === 5 ? 1 : 2);
  const LOCK = (h) => (h >= 1000 ? 0 : h === 500 ? 11 : h >= 100 ? 5 : 2);      // 2500/1000: re-arm by height instead
  const REARM = { 2500: 3000, 1000: 1100 };
  const PRIO = { stall: 105, retard: 82, callout: 80, inter: 79, speed: 60 };
  const sayF = (io, tag, file, prio, o = {}) => io.say('fwc:' + tag, v(file), prio, { system: 'fwc', ...o });
  const stallRep = repeater('fwc:stall', v('v_stall'), PRIO.stall, 0.05, { system: 'fwc' });
  const spdConf = confirm(0.5), fuelConf = confirm(30);
  let S;
  function reset() {
    S = { prevFt: null, last: {}, armed: { 2500: false, 1000: false }, lastCallout: -99, lastInter: -99, ha: false, min: false,
      haT: -99, phase5: null, retard: false, retardNext: 0, gpwsT: -99, spdNext: 0, spdHeld: 0, athrPrev: null, fuelDone: false, fcuPrev: null,
      fcuChangeT: -99, captured: false, apprArmed: false, prevRaDec: 0, decT: 0, iasPrev: null, decel: 0 };
    stallRep.reset(); spdConf.reset(); fuelConf.reset();
    S.l3 = { dual: false, hyd: false, gear: false, until: -99 }; S.l2 = { eng: false, hyd: false };
  }
  reset();
  return {
    name: 'fwc', files, loops, reset, debug: () => ({ phase5: S.phase5, retard: S.retard, captured: S.captured }),
    update(s, io, f) {
      const now = io.now, ft = s.ft, dt = s.dt, kt = s.kt;
      const air = !s.onGround;
      const toga = s.thr >= 0.95;
      // FWC flight phase 5 (lift-off to 1500 ft): take-off inhibits (L/G GEAR NOT DOWN). An airborne (re)spawn that is
      // climbing below 1500 ft counts as just after lift-off.
      if (!air) S.phase5 = true;
      else if (S.phase5 === null) S.phase5 = ft < 1500 && s.fpm > 100;
      if (air && ft > 1500) S.phase5 = false;
      const idle = s.thr <= 0.03 || s.rev > 0.1;
      if (io.speakingSystem('egpws')) S.gpwsT = now;
      const gpws = now - S.gpwsT < 2;
      // RA trend (callouts only while descending); 10/5 need 0.3 s of decreasing RA
      const dec = S.prevFt !== null && ft < S.prevFt - 1e-3;
      S.decT = dec ? S.decT + dt : 0;
      // ---- STALL (cricket + "STALL"): the game's A320 warns only when actually stalled (normal law protects;
      //      the real aircraft warns in alternate/direct law only)
      const stall = air && !!s.w.stall;
      stallRep.update(io, stall);
      // ---- SPEED SPEED SPEED (FAC low-energy): CONF >= 2, 100 < RA < 2000 ft, not TOGA, no GPWS alert
      if (S.iasPrev !== null && dt > 0) S.decel += ((kt - S.iasPrev) / dt - S.decel) * Math.min(1, dt / 1.0);
      S.iasPrev = kt;
      // the flight model's own FAC flags win when it publishes them (FLAGS below); otherwise the FAC rule is computed here
      const aFloor = FLAGS.alphaFloor.some((k) => s.w[k]);
      const vls = s.vlsKt;
      const lowEnergyModel = FLAGS.lowEnergy.find((k) => s.wHas[k]);
      const lowEnergy = air && !toga && !gpws && !stall && !aFloor && (lowEnergyModel ? !!s.w[lowEnergyModel]
        : vls > 0 && s.flapsIndex >= 3 && ft > 100 && ft < 2000 && (kt < vls - 10 || (kt < vls && S.decel < -1.0)));
      const spd = spdConf.test(now, lowEnergy);
      if (spd) S.spdHeld = now;
      const spdActive = spd || now - S.spdHeld < 3;
      if (spd && now >= S.spdNext && !io.speaking('fwc:speed')) { sayF(io, 'speed', 'v_speed', PRIO.speed); S.spdNext = now + 5; }
      // ---- auto callouts
      if (!air) { S.armed[2500] = S.armed[1000] = false; S.ha = S.min = false; }
      if (air) {
        for (const h of [2500, 1000]) if (ft > REARM[h]) S.armed[h] = true;
        if (ft > 1000) { S.ha = false; S.min = false; }
      }
      const autoland = s.apOn && s.athr && /LAND|FLARE|ROLLOUT/.test(s.apMode || '');
      const retardH = autoland ? 10 : 20;
      const inhibitAll = !air || stall || spdActive;
      if (air && S.prevFt !== null && !inhibitAll) {
        // HUNDRED ABOVE / MINIMUM (DH 200 ft, radio altimeter), once
        const approach = s.gear >= 0.98 && !gpws;           // DH set for the approach (no MCDU in the game): gear down
        if (!S.ha && approach && dec && ft <= dh + 115 && ft > dh + 15) { S.ha = true; S.haT = now; sayF(io, 'co#ha', 'v_hundredabove', PRIO.callout + 1, { maxAge: 0.8 }); S.lastCallout = now; }
        if (!S.min && approach && dec && ft < dh + 15 && ft > dh - 40) { S.min = true; S.haT = now; sayF(io, 'co#min', 'v_minimum', PRIO.callout + 1, { maxAge: 0.8 }); S.lastCallout = now; }
        let hit = null;
        for (const h of heights) {
          const w = BAND(h);
          const entering = S.prevFt >= h + w && ft < h + w && ft >= h - 3 * w;
          if (!entering || !dec) continue;
          if (REARM[h] && !S.armed[h]) continue;
          if (now - (S.last[h] ?? -99) < LOCK(h)) continue;
          if ((h === dh + 100 || h === dh) && (now - S.haT < 3 || (s.gear >= 0.98 && (h === dh ? S.min : S.ha)))) continue;   // DH calls win
          if (h <= 1000 && h >= 50 && gpws) continue;                                            // GPWS alert (+2 s)
          if ((h === 10 || h === 5) && (S.retard || S.decT < 0.3)) continue;
          if (!hit || h < hit) hit = h;                                                          // a lower one pre-empts
        }
        if (hit !== null) {
          S.last[hit] = now; S.lastCallout = now;
          if (REARM[hit]) S.armed[hit] = false;
          if (hit === retardH && !toga) {
            // FWC sheet: "TWENTY, RETARD" (manual) / "TEN, RETARD" (autoland) once, then RETARD while above idle
            sayF(io, 'retard', autoland ? 'v_10_retard' : 'v_20_retard', PRIO.retard, { maxAge: 0.8 });
            S.retard = true;
          } else sayF(io, `co#${hit}`, `v_${hit}`, PRIO.callout, { maxAge: 0.8 });
        }
      }
      // RETARD repetition (~1.1 s cycle: 0.72 s word + 0.4 s pause) until all levers at IDLE / REV, TOGA, or 80 kt on ground
      if (S.retard) {
        const low = air ? ft < retardH + 2 : s.gs > 80 * KT;
        if (!low || idle || toga) S.retard = false;
        else if (!io.speaking('fwc:retard') && now - io.endedAt('fwc:retard') >= 0.4) sayF(io, 'retard', 'v_retard', PRIO.retard);
      }
      // intermediate callouts: below 410 ft, no callout for 11 s (4 s below 50 ft) → present height every 4 s
      if (air && !inhibitAll && !S.retard && ft < 410 && ft > 25 && s.fpm < 30 && !gpws) {
        const thr = ft > 50 ? 11 : 4;
        if (now - S.lastCallout >= thr && now - S.lastInter >= 4 && !io.speaking(null)) {
          const h = Math.round(ft / 10) * 10;
          // (between 405 and 410 ft the rounding gives 410, a height without a recording: nothing is said there)
          const file = h % 100 === 0 || h <= 50 ? (heights.includes(h) ? `v_${h}` : null) : INTER.includes(h) ? `v_i${h}` : null;
          if (file) { sayF(io, 'inter', file, PRIO.inter, { maxAge: 0.6 }); S.lastInter = now; }
        }
      }
      S.prevFt = ft;
      // ---- CRC: OVERSPEED, L/G GEAR NOT DOWN, T.O CONFIG (red warnings)
      const gearNotDown = air && !S.phase5 && s.gear < 0.98 && ft < 750 && !toga && s.thr < 0.8 && (s.flapsIndex >= 4 || s.n1max < 0.75);
      const toConfig = !air && s.thr >= 0.75 && s.rev < 0.1 &&
        (s.flapsIndex === 0 || s.flapsIndex >= s.landIdx || s.speedbrake > 0.05 || s.parkBrake);
      const fire = flag(s, 'fire');                     // ENG / APU FIRE (level 3) when the flight model reports it
      // failures: ENG DUAL FAILURE, HYD G+Y / B+G / B+Y LO PR, L/G GEAR NOT DOWNLOCKED = level 3 (CRC until the crew
      // acknowledges it: 5 s here); ENG 1(2) FAIL and a single HYD LO PR = level 2 (single chime)
      const engF = flag(s, 'engineFail'), hydLow = flag(s, 'hydraulic');
      const hy = f && f.hydraulics;
      const hydLost = hy ? (hy.G === false) + (hy.Y === false) + (hy.B === false) : hydLow ? 1 : 0;
      const l3d = air && engF && s.n1max < 0.18, l3h = air && hydLost >= 2, l3g = air && flag(s, 'gearUnsafe');
      if ((l3d && !S.l3.dual) || (l3h && !S.l3.hyd) || (l3g && !S.l3.gear)) S.l3.until = now + 5;
      S.l3.dual = l3d; S.l3.hyd = l3h; S.l3.gear = l3g;
      const l2eng = air && engF && !l3d, l2hyd = air && hydLow && hydLost < 2;
      if ((l2eng && !S.l2.eng) || (l2hyd && !S.l2.hyd)) io.tone(v('single_chime'), { tag: 'fwc:master_caution' });
      S.l2.eng = l2eng; S.l2.hyd = l2hyd;
      const lvl3 = now < S.l3.until && (l3d || l3h || l3g);
      io.loop('crc', fire || lvl3 || (air ? !!s.w.overspeed || gearNotDown : toConfig),
        fire ? 'fire' : lvl3 ? 'failure' : air ? (s.w.overspeed ? 'overspeed' : 'gearNotDown') : 'toConfig');
      // ---- single chime: A/THR OFF (not below 50 ft with idle levers), FUEL WING TK LO LVL (< 750 kg per wing, 30 s).
      //      A/THR engaged = autopilot A/THR or the alpha-floor modes (flight.athrMode A.FLOOR / TOGA LK): moving the levers
      //      out of TOGA LK disconnects the A/THR → single chime + AUTO FLT A/THR OFF
      const athr = s.athr || !!s.athrMode;
      if (S.athrPrev === true && !athr && air && ft > 50) io.tone(v('single_chime'), { tag: 'fwc:athr_off' });
      S.athrPrev = athr;
      if (!S.fuelDone && fuelConf.test(now, air && s.fuelKg > 0 && s.fuelKg < 1500)) { S.fuelDone = true; io.tone(v('single_chime'), { tag: 'fwc:fuel_lo_lvl' }); }
      // ---- C-chord altitude alert (FCU altitude = autopilot altitude target)
      const fcu = s.fcuValid ? s.apAlt * 3.28084 : null;
      if (fcu === null) { io.loop('cchord', false); return; }
      if (S.fcuPrev === null || Math.abs(fcu - S.fcuPrev) > 1) { S.fcuChangeT = now; S.captured = false; S.apprArmed = Math.abs(s.altFt - fcu) > 750; }
      S.fcuPrev = fcu;
      const ad = Math.abs(s.altFt - fcu);
      const inhibit = !air || s.gear >= 0.98 || (s.gearHandle && s.flapsIndex >= 1) || /G\/S|LAND|FLARE|ROLLOUT/.test(s.apMode || '') ||
        now - S.fcuChangeT < 1;
      if (ad < 250) { S.captured = true; S.apprArmed = false; }
      if (ad > 750) { if (S.captured) S.captured = false; S.apprArmed = true; }
      if (!inhibit && S.apprArmed && ad < 750 && ad >= 250) {
        S.apprArmed = false;
        if (!s.apOn) io.tone(v('c_chord'), { tag: 'fwc:cchord' });                 // 1.5 s, only without autopilot
      }
      io.loop('cchord', !inhibit && S.captured && ad >= 250 && ad < 750);         // deviation: continuous
    },
  };
}

// ================================================================================================ Boeing 737 aurals
/** Boeing aural warning module: gear horn (steady), takeoff-config horn (intermittent), clacker (VMO/MMO), stick
 *  shaker, altitude alert. No master-caution aural on the 737. A/P wailer in index.js. */
export function boeing737(dir) {
  const v = (n) => `${dir}/${n}`;
  const loops = { horn: { file: v('horn'), db: 0 }, hornInt: { file: v('horn_int'), db: 0 }, clacker: { file: v('clacker'), db: 0 },
    shaker: { file: v('shaker'), db: 0 }, fireBell: { file: v('fire_bell'), db: 0 } };
  let S;
  const reset = () => { S = { mcpPrev: null, captured: false, apprArmed: false, devDone: false }; };
  reset();
  return {
    name: 'boeing', files: [v('alt_alert')], loops, reset,
    update(s, io) {
      const air = !s.onGround;
      const leverIdle = s.thr < 0.25;                    // "between idle and about 20 degrees TLA"
      const gearUp = s.gear < 0.98;
      const f = s.flapsIndex;                            // 0 UP, 1, 2, 5, 10 (4), 15 (5), 25 (6), 30 (7), 40 (8)
      io.loop('horn', air && gearUp && ((f <= 4 && s.ft < 800 && leverIdle) || ((f === 5 || f === 6) && leverIdle) || f >= 7), 'gear');
      io.loop('hornInt', !air && s.thr >= 0.6 && s.rev < 0.1 && (f === 0 || f >= 7 || s.speedbrake > 0.05 || s.parkBrake), 'takeoffConfig');
      io.loop('clacker', air && (s.kt > s.vmoKt + 0.5 || s.mach > s.mmo + 0.002));
      io.loop('shaker', air && !!s.w.stall);
      io.loop('fireBell', flag(s, 'fire'));              // engine / APU / wheel-well fire (no BELL CUTOUT in the game)
      // altitude alert: momentary tone 900 ft before the MCP altitude and on a 300 ft deviation; inhibited with flaps
      // 25 or more or the glide slope captured
      if (!s.fcuValid) return;
      const mcp = s.apAlt * 3.28084;
      if (S.mcpPrev === null || Math.abs(mcp - S.mcpPrev) > 1) { S.captured = false; S.apprArmed = Math.abs(s.altFt - mcp) > 900; S.devDone = false; }
      S.mcpPrev = mcp;
      const ad = Math.abs(s.altFt - mcp);
      const inhibit = !air || f >= 6 || /G\/S|LAND|FLARE|ROLLOUT/.test(s.apMode || '');
      if (ad < 300) { S.captured = true; S.apprArmed = false; S.devDone = false; }
      if (ad > 900) { S.captured = false; S.apprArmed = true; }
      if (inhibit) return;
      if (S.apprArmed && ad <= 900) { S.apprArmed = false; io.tone(v('alt_alert'), { tag: 'boeing:alt_alert' }); }
      if (S.captured && ad > 300 && !S.devDone) { S.devDone = true; io.tone(v('alt_alert'), { tag: 'boeing:alt_dev' }); }
    },
  };
}

// ================================================================================================ F-16 VMS
/**
 * F-16 voice message system + LG warning horn + low-speed warning tone (T.O. 1F-16, HAF F-16C Dash-1; tools/audio/research/combat_tones.md).
 * The VMS is inoperative with weight on wheels. The other fighters' own words are not published: they borrow it, with these differences:
 *   recovery, burn  BINGO, as a pilot sets it: kg to arrive with + kg a nautical mile x the way to the nearest runway (60 at least)
 *   horn            'f16' | 'f5' (T.O. 1F-5E-1: lever up, speed, height, below 96 % rpm, whatever the sink rate) | null (the F-4 has none, AD-A145469)
 *   lowSpeedTone    the F-16's steady 250 Hz
 *   tones           { warning, caution }: the F-35 has a tone where the F-16 speaks (USAF safety centre, 2019)
 *   words           file names of single words from elsewhere
 */
export function f16Vms(dir, { alowFt = 500, recovery = 544, burn = 5.7, fuelLowKg = 295, horn = 'f16', lowSpeedTone = true, tones = null, words = {} } = {}) {
  const v = (n) => words[n] || `${dir}/${n}`;
  const say = ['v_altitude', 'v_bingo', 'v_chaffflare', 'v_low', 'v_out'];   // (v_lock: alerts.lock of the profile)
  const files = ['v_pullup', ...(tones ? [] : ['v_warning', 'v_caution']), ...say].map(v).concat(tones ? Object.values(tones) : []);
  const loops = { ...(horn && { lgHorn: { file: v('lg_horn'), db: 0 } }), ...(lowSpeedTone && { lowSpeed: { file: v('low_speed'), db: 0 } }) };
  // the T.O.'s order; only the first three cut another message short
  const P = { pullup: 100, altitude: 90, warning: 80, counter: 68, chaffflare: 66, low: 64, out: 62, lock: 60, caution: 50, bingo: 40 };
  const word = (tag, o) => once('vms:' + tag, v('v_' + tag), P[tag], { system: 'vms', wait: P[tag] < 80, ...o });
  const pullRep = repeater('vms:pullup', v('v_pullup'), P.pullup, 0.1, { system: 'vms' });
  const LIGHTS = ['toldg', 'engine', 'canopy', 'fire', 'hyd'];
  const says = { altitude: word('altitude'), sinkBack: word('altitude'), fuelLow: word('caution', { rearm: 5 }), bingo: word('bingo'), chaffflare: word('chaffflare'), low: word('low'), out: word('out'), lock: word('lock') };
  for (const k of LIGHTS) says[k] = word('warning', { rearm: 5 });
  let S;
  const reset = () => { S = { since: {}, off: {}, rang: {}, sink: false, altArmed: false, alt: false, offT: null, field: 0, top: 0, back: false, bingo: false, fuel: Infinity, hornT: null, flares: null, programT: -99, salvoT: -99, lowT: -99, outT: -99 }; pullRep.reset(); for (const k in says) says[k].reset(); };
  reset();
  /** A light that has been on for `sec`: its word, or its tone once. Nothing is said on the ground, and nothing again after it: the light stayed on. */
  function light(io, k, on, sec, tone, air = true) {
    if (!on) { S.since[k] = null; S.off[k] ??= io.now; if (io.now - S.off[k] >= 5) S.rang[k] = false; } else { S.since[k] ??= io.now; S.off[k] = null; }
    const due = on && io.now - S.since[k] >= sec;
    if (on && !air) return;
    if (!tone) says[k].update(io, due);
    else if (due && !S.rang[k]) S.rang[k] = io.tone(tone, { tag: 'vms:' + k, again: true, word: tone === tones.caution ? 'vms:caution' : 'vms:warning' });      // (refused by a pause or a quiet scene: asked again)
  }
  return {
    name: 'vms', files, loops, reset,
    update(s, io) {
      const now = io.now, air = !s.onGround;
      const gearNotDown = s.gear < 0.98;
      // (the sink rate swings around its limit: on at 250 ft/min, off at 150)
      S.sink = s.fpm < (S.sink ? -150 : -250);
      const wheels = air && gearNotDown && (horn === 'f5' ? !s.gearHandle && s.altFt < 9500 && s.kt < 210 && s.n1min < 0.96 : s.altFt < 10000 && s.kt < 190 && S.sink);
      // glareshield warning lights → "WARNING WARNING" 1.5 s after a light comes on
      light(io, 'toldg', !!horn && wheels, 1.5, tones?.warning);                       // (the F-4: neither horn nor word)
      light(io, 'engine', air && s.n1min < 0.55, 1.5, tones?.warning);
      light(io, 'canopy', s.canopy > 0.02, 1.5, tones?.warning, air);
      light(io, 'fire', flag(s, 'fire'), 1.5, tones?.warning, air);                   // ENG FIRE
      light(io, 'hyd', flag(s, 'hydraulic'), 1.5, tones?.warning, air);               // HYD/OIL PRESS (system A or B low)
      // caution lights → "CAUTION CAUTION" 7 s after (FWD/AFT FUEL LOW: reservoirs < 400 / 250 lb)
      light(io, 'fuelLow', s.fuelKg > 0 && s.fuelKg < fuelLowKg, 7, tones?.caution, air);
      // ALTITUDE: radar altitude below the CARA ALOW with the gear up; armed once above ALOW
      if (!s.gearHandle && s.gear <= 0.02) {
        if (s.ft > alowFt + 50) S.altArmed = true;
        if (s.ft >= alowFt || !air) S.alt = false; else if (S.altArmed) { S.altArmed = false; S.alt = true; }
      } else S.altArmed = S.alt = false;
      says.altitude.update(io, S.alt);
      // … and once within three minutes of a take-off: 300 ft gained, wheels up, and now sinking back to the runway's height within 30 s
      if (!air) { S.offT = now; S.field = S.top = s.altFt; S.back = false; }
      else if (S.offT !== null) {
        S.top = Math.max(S.top, s.altFt);
        if (now - S.offT > 180) S.offT = null;
        else if (!S.back && S.top > S.field + 300 && s.gear <= 0.02 && !s.gearHandle && s.fpm < -100 && (s.altFt - S.field) * 60 < -30 * s.fpm) S.back = true;
      }
      if (S.back && s.fpm > 0) { S.back = false; S.offT = null; }
      says.sinkBack.update(io, S.back && !S.alt);
      // BINGO once, and again after refuelling (well above it: no repeats while the tank fills, or when home comes nearer)
      const bingo = bingoFuel(s, S, recovery, burn);
      if (air || !bingo) says.bingo.update(io, bingo);      // (a bounce on landing is no new cause)
      // dispenser (audio.flares): CHAFF FLARE as a programme starts, LOW at the set number, OUT with the last one
      const F = s.flares;
      if (F && F !== S.flares) {
        S.flares = F;
        if (!F.empty) { if (now - S.salvoT > 1.6) { says.chaffflare.reset(); S.programT = now; } S.salvoT = now; }
        S.lowT = F.limited && F.left > 0 && F.left === F.bingo ? now : -99;
        if (F.limited && F.left === 0 && !F.empty) S.outT = now; else if (F.left > 0) S.outT = -99;
      }
      says.chaffflare.update(io, air && now - S.programT < 2);
      says.low.update(io, air && now - S.lowT < 5);
      says.out.update(io, air && now - S.outT < 5);
      says.lock.update(io, air && now - (s.lockT ?? -99) < 3);
      // PULLUP (ground-avoidance advisory / fly-up), repeated while the condition lasts
      pullRep.update(io, air && !!s.w.pullUp);
      // tones: voice messages have priority over the low-speed tone, which has priority over the LG horn
      const vms = io.speakingSystem('vms');
      // gear handle down: AOA >= 15° (the flight model's warnings.lowSpeed when published); gear handle up: only the
      // nose-high schedule of T.O. 1F-16A-1 / AD-A145469 (pitch 45-90° and KIAS < 2.22 x pitch) — the model's gear-up
      // lowSpeed flag (FLCS limiter, out of energy) is HUD/hint only: the real jet has no tone for it
      const lsFlag = FLAGS.fighterLowSpeed.find((k) => s.wHas[k]);
      const gearDownLs = s.gearHandle || s.flapsIndex >= 1;
      const lowSpeed = lowSpeedTone && air && (gearDownLs ? (lsFlag ? !!s.w[lsFlag] : s.aoa >= 15)
        : s.pitch >= 45 && s.pitch <= 90 && s.kt < 2.22 * s.pitch);
      if (wheels) { if (S.hornT === null) S.hornT = now; } else S.hornT = null;
      if (lowSpeedTone) io.loop('lowSpeed', lowSpeed && !vms);
      if (horn) io.loop('lgHorn', wheels && now - S.hornT >= 0.5 && !lowSpeed && !vms);
    },
  };
}

// ================================================================================================ F-4 angle of attack
/** Angle of attack in the F-4's units (as src/avionics/f4.js: 19 units = 11.7°, 0.95° a unit). */
export const f4Units = (deg) => 19 + (deg - 11.7) / 0.95;
/** F-4 aural tone system and rudder pedal shaker (F-4 flight manual as given in the Heatblur manual; MIL-STD-411 names the
 *  same tones). The tone says how the aircraft flies without a look at the gauge: slow low pulses that quicken when fast,
 *  a steady tone on speed (19.2 units), high pulses when slow, a 20 Hz rattle at 22.3 units and above. It starts at 15
 *  units with the gear down, at 21 with the gear up. The pulse steps between the published ends are estimates. */
export function f4Aoa(dir) {
  const v = (n) => `${dir}/${n}`;
  const loops = Object.fromEntries(['aoa_fast1', 'aoa_fast2', 'aoa_fast3', 'aoa_on', 'aoa_slow1', 'aoa_slow2', 'aoa_stall'].map((n) => [n, { file: v(n), db: -5 }]));
  loops.shaker = { file: v('pedal_shaker'), db: -3 };
  const steps = [[15, 'aoa_fast1'], [16.5, 'aoa_fast2'], [17.8, 'aoa_fast3'], [18.7, 'aoa_on'], [19.7, 'aoa_slow1'], [20.6, 'aoa_slow2'], [22.3, 'aoa_stall']];
  let now;
  const reset = () => { now = null; };
  reset();
  return {
    name: 'f4aoa', files: [], loops, reset,
    update(s, io) {
      const u = f4Units(s.aoa), on = !s.onGround && !s.dead && s.kt > 60 && u >= (s.gear > 0.5 ? 15 : 21);
      let next = null;
      // a step holds 0.15 units beyond its edge, so the tone does not flutter between two
      if (on) for (const [from, id] of steps) if (u >= from + (now && steps.findIndex((x) => x[1] === now) >= steps.findIndex((x) => x[1] === id) ? -0.15 : 0)) next = id;
      now = next;
      if (now) io.loop(now, true);
      io.loop('shaker', !s.onGround && !!s.w.stall);   // (the flight model's stall warning, just ahead of the stall)
    },
  };
}

// ================================================================================================ F-22 ICAWS
/** F-22 integrated caution/advisory/warning: cautions = aural tone (sourced), warnings = tone + synthesized voice in the
 *  headset (existence sourced, words assumed), PULL UP (assumed). No F-16 VMS vocabulary. */
export function f22Icaws(dir, { fuelLowFrac = 0.12, recovery = 1134, burn = 11.3 } = {}) {
  const v = (n) => `${dir}/${n}`;
  const files = ['v_pullup', 'v_gear', 'v_engfail_l', 'v_engfail_r', 'v_bingo', 'caution'].map(v);
  const pullRep = repeater('icaw:pullup', v('v_pullup'), 100, 0.1, { system: 'icaws' });
  const gearRep = repeater('icaw:gear', v('v_gear'), 80, 4, { system: 'icaws' });
  const engine = ['v_engfail_l', 'v_engfail_r'].map((f, i) => once('icaw:eng' + i, v(f), 85, { system: 'icaws' }));
  const bingo = once('icaw:bingo', v('v_bingo'), 40, { system: 'icaws', wait: true });
  let S;
  const reset = () => { S = { fuelLow: false, fire: false, hyd: false, bingo: false, fuel: Infinity }; for (const x of [pullRep, gearRep, bingo, ...engine]) x.reset(); };
  reset();
  return {
    name: 'icaws', files, loops: {}, reset,
    update(s, io) {
      const air = !s.onGround;
      pullRep.update(io, air && !!s.w.pullUp);
      gearRep.update(io, air && s.gear < 0.98 && s.altFt < 10000 && s.kt < 200 && s.fpm < -250);
      s.eng.forEach((e, i) => { const out = e.n1 < 0.55; if (air || !out) engine[i]?.update(io, out); });
      const home = bingoFuel(s, S, recovery, burn);
      if (air || !home) bingo.update(io, home);
      // (word: this tone is all the aircraft has for the light, so with the chimes off it follows the setting of the voices: alert-prefs.js)
      const caution = (k, on, tag) => { if (!on) S[k] = false; else if (air && !S[k]) S[k] = io.tone(v('caution'), { tag, again: true, word: tag }); };
      caution('fuelLow', s.fuelKg > 0 && s.fuelFrac < fuelLowFrac, 'icaw:fuel_low');
      // failures: engine fire / hydraulic low → ICAWS tone (the warning tone is not recorded: the caution tone stands in)
      caution('fire', flag(s, 'fire'), 'icaw:failure');
      caution('hyd', flag(s, 'hydraulic'), 'icaw:failure');
    },
  };
}

// ================================================================================================ UH-60M
/**
 * UH-60M voice warnings. The UH-60M operator's manual (TM 1-1520-280-10) is not public; its training manual (TC 3-04.33)
 * names "low rotor RPM audio", "engine out audio" and the UH-60M has radar-altimeter low-bug audio (ARL 2006). The
 * closest documented Army H-60 voice warning system is the MH-60K VWS (TM 1-1520-250-10, para 2-227, table 2-6), used
 * here: ENGINE 1 OUT / ENGINE 2 OUT (Ng <= 55 %, not inhibited on the ground) and LOW ROTOR (NR < 96 %, inhibited with
 * weight on wheels) = priority 2: 2 s continuous 250 Hz tone (the UH-60A/L "low steady tone"), 0.5 s, message, 1 s,
 * message; ALTITUDE LOW (radar altitude below the low bug) = priority 4: message, 0.5 s, message, 1 s, message. A cycle
 * repeats after 1 s while its condition holds and is cut when the condition clears. The game has no VOICE ACK button, so
 * simultaneous messages take turns (priority order) instead of the highest one repeating alone.
 * No tone or voice for rotor overspeed (flight.warnings.highRotor): no H-60 manual has a high-rotor-RPM aural, so NR 124 %
 * with the collective down is silent here by design.
 */
export function uh60Vws(dir, { lowBugFt = 50, lowBugSinkFpm = 300 } = {}) {
  const v = (n) => `${dir}/${n}`;
  const MSG = [
    { id: 'lowrotor', file: 'v_lowrotor', prio: 93 },
    { id: 'eng1', file: 'v_eng1out', prio: 92 }, { id: 'eng2', file: 'v_eng2out', prio: 91 }, { id: 'altlow', file: 'v_altlow', prio: 70, once: true },
  ];
  const tag = (m) => 'vws:' + m.id;
  let S;
  const reset = () => { S = { low: false, rotorT: -99, bugArmed: false, cond: {}, pending: new Set(), last: null }; };
  reset();
  return {
    name: 'vws', files: MSG.map((m) => v(m.file)), loops: {}, reset,
    debug: () => ({ active: MSG.filter((m) => S.cond[m.id]).map((m) => m.id) }),
    update(s, io) {
      const now = io.now, air = !s.onGround;
      const lrFlag = FLAGS.lowRotor.find((k) => s.wHas[k]);
      S.low = air && s.rotor > 0.3 && (lrFlag ? !!s.w[lrFlag] : s.rotor < (S.low ? 0.97 : 0.96));   // WOW-inhibited
      const cond = {
        eng1: s.rotor > 0.05 && (s.eng[0]?.n1 ?? 1) <= 0.55,
        eng2: s.rotor > 0.05 && (s.eng[1]?.n1 ?? 1) <= 0.55,
        lowrotor: S.low,
        altlow: false,
      };
      // ALTITUDE LOW: descending through the radar-altimeter low bug (game setting 50 ft); a slow controlled descent to
      // a hover / landing (< 300 fpm) does not sound (the crew would have acknowledged / reset the bug)
      if (s.ft > lowBugFt + 25) { S.bugArmed = true; S.pending.delete('altlow'); S.once = null; }      // (well above it again: nothing left to say)
      if (S.bugArmed && air && s.ft < lowBugFt) { S.bugArmed = false; if (s.fpm < -lowBugSinkFpm) S.pending.add('altlow'); }
      if (!air) S.pending.delete('altlow');
      for (const m of MSG) {
        const on = m.once ? S.pending.has(m.id) : !!cond[m.id];
        if (on && !S.cond[m.id] && !m.once) S.pending.add(m.id);        // a new message gets the next turn
        if (!on && S.cond[m.id] && !m.once) { S.pending.delete(m.id); io.stop(tag(m)); }
        S.cond[m.id] = on;
      }
      if (S.once && io.heardAt(tag(S.once)) > S.onceT) { S.pending.delete(S.once.id); S.cond[S.once.id] = false; S.once = null; }
      const urgent = MSG.filter((m) => !m.once && S.pending.has(m.id));
      const cuts = S.last?.once ? urgent.length > 0 : S.pending.has('lowrotor') && S.last?.id !== 'lowrotor' && now - S.rotorT > 10;      // (a rotor that slows down does not wait for ENGINE OUT)
      if (io.speakingSystem('vws') && !cuts) return;
      const active = MSG.filter((m) => S.cond[m.id]);
      if (!active.length) return;
      if (S.last && !cuts && now - io.endedAt(tag(S.last)) < 1.0) return;         // 1 s gap between cycles
      let pick = active.find((m) => m.id === 'lowrotor' && S.pending.has(m.id)) || active.find((m) => S.pending.has(m.id) && !(m.once && m === S.last));   // (a slow rotor kills first; ALTITUDE LOW without its file: the others go on)
      if (!pick) {                                                        // round robin in priority order
        const i = S.last ? active.findIndex((m) => m.prio < S.last.prio) : 0;
        pick = active[i >= 0 ? i : 0];
      }
      if (pick.once) { S.once = pick; S.onceT = now; } else S.pending.delete(pick.id);
      S.last = pick; if (pick.id === 'lowrotor') S.rotorT = now;
      io.say(tag(pick), v(pick.file), pick.prio, { system: 'vws', maxAge: 2 });
    },
  };
}

// Frame pacing (render agent): how often the loop in main.js simulates and draws, per device class and game state.
//
// Why: the loop used to run everything at the display's refresh rate in every state: 60 Hz (90–120 Hz on Android and
// ProMotion screens) in flight, and also behind the menu, the loading screen, the pause screen and the mission cards.
// Phones heat up and drain; nothing is gained by drawing a scene nobody sees. Rates (frames per second, 0 = no draw):
//
//   tab hidden, menu (no world yet), error / graphics notice          0
//   an opaque screen over the flight (phone portrait prompt)           0 (the world streams at 15 steps / s)
//   loading screen                                                     0 (streaming keeps going every frame; the pre-warm
//                                                                        frame draws at once). Drawing the half-built
//                                                                        world there compiled the sky, clouds and fog bank
//                                                                        before the aircraft's lights existed: programs
//                                                                        thrown away when the light count changed.
//   pause, mission briefing / results card                             5 draws, 15 simulation steps (world streaming
//                                                                        has per-step budgets); the full rate for a
//                                                                        moment after a touch, drag, wheel or key (the
//                                                                        camera can be moved there)
//   big map open (the flight goes on underneath)                       0 (its window covers all but a thin margin, where
//                                                                        the last frame stays), simulate at the flight rate
//                                                                        (paused / mission card under it: 15 steps / s)
//   parked on the ground with nothing moving (no input, still camera,  phones / tablets 20, desktop 30
//     no rotor turning) for 4 s
//   cruise: airborne, no input for 3 s, and the picture moves slowly     phones 20, tablets 30 (desktop: the flight cap);
//     (main.js: camera rotation + ground speed over height, in screen    only on the 'auto' setting. The first touch / key,
//     pixels, less than PACE.cruiseStepPx per cruise frame for 1.5 s:    a turn or a descent toward the ground returns to
//     phones 40 px/s, tablets 60 px/s)                                   the cap on the next refresh
//   flight                                                             the cap: phones 30, tablets and weak desktop GPUs
//                                                                        (quality.js classes integrated / entry / software)
//                                                                        60 (30 when 60 cannot be held), other desktops the
//                                                                        display rate; the player's setting (settings.fps:
//                                                                        30 | 60 | 0 = no limit)
//
// Frame skipping keeps the cadence regular: rAF still fires every refresh (cheap), and a frame is drawn on the first
// refresh within half a refresh of its ideal time (a phase accumulator: 60 Hz → every 2nd refresh for 30 fps, 90 Hz →
// every 3rd, 120 Hz → every 4th; 144 Hz → 2/3/2/3 for 60 fps, never faster than the target on average). The simulation
// gets the real time since its last step, so motion speed never depends on the rate. A device that cannot reach the
// cap draws on every refresh it gets (the phase restarts instead of catching up with short frames).
// ?pace=0 turns all of this off (every refresh simulates and draws, the old behaviour; A/B measurements), ?fps=30|60|0
// overrides the flight cap.
//
// Low power: Safari halves requestAnimationFrame to 30 Hz in Low Power Mode, under aggressive thermal mitigation and in a
// cross-origin frame the player has not touched (WebKit AnimationFrameRate.cpp; on iOS a visible page is never
// "visually idle"). A callback that neither simulated nor drew measures the browser's own rate: the interval to the
// next callback (the menu, frames the cap skips, the pause screen; a GPU-bound device delays the callbacks after a drawn
// frame, not after an empty one). Their 25th percentile above ~38 Hz's interval = throttled (`lowPower`), below ~45 Hz's
// = not. Phones and tablets on 'auto' then fly at a steady 30 with the phones' cruise rate (a tablet no longer tries 60,
// which it cannot get, and dynamic resolution judges against 30 instead of dropping pixels); main.js also turns off the
// tablets' backdrop blur and slows their cockpit displays. Desktops only report it.

export const PACE = {
  loading: 0,
  overlay: 5,
  map: 0,                  // big map open: draws per second of the 3D view under it (0 = none; it used to be 5)
  // On GeForce D3D11 the first frame after a short map visit can stall as
  // clocks recover. Update the narrow visible margins briefly, after the fade.
  mapMotion: { fps: 6, startMs: 400, endMs: 6600 },
  overlaySim: 15,
  parked: { phone: 20, tablet: 20, desktop: 30 },
  // cruise (energy on phones / tablets): drawn frames per second while little moves on screen (no class listed: none)
  cruise: { phone: 20, tablet: 30 },
  cruiseAfterMs: 3000,     // no touch / key / pointer input for this long
  cruiseStepPx: 2,         // the picture moves less than this per cruise frame (CSS px; phones 40 px/s, tablets 60) ...
  cruiseSecs: 1.5,         // ... for this long
  interactMs: 1200,        // full rate this long after an interaction in an overlay
  parkedAfterMs: 4000,     // parked mode after this long without input / camera movement / aircraft movement
  // tablets / weak GPUs (FALLBACK_30) on 'auto': 60, or 30 when 60 is not held (below 50 fps for 3 s of flight); 60 is
  // tried again after a backoff
  tabletLowFps: 50, tabletLowSecs: 3, backoffSecs: [30, 60, 120, 300],
  // low power (throttled rAF): judged on the intervals after empty callbacks (ms, 25th percentile of the last 24)
  lowPowerMs: 26, fullSpeedMs: 22, lowPowerSamples: 12,
};

/** Device classes that fly at 30 while the browser throttles requestAnimationFrame (low power). */
export const LOW_POWER_30 = new Set(['phone', 'tablet']);

/** Device classes (src/core/quality.js deviceClass) that run at 60 on 'auto', falling back to a steady 30 when 60 is not
 *  held: tablets, and laptops / desktops with an integrated, entry-level or software GPU (they rarely hold a 90–144 Hz
 *  panel's rate: a steady 60 or 30 is smoother than a wandering rate, and cheaper). */
export const FALLBACK_30 = new Set(['tablet', 'integrated', 'entry', 'software']);

/** Normalized fps setting: null ('auto') | 30 | 60 | 0 (no limit). */
export function parseFpsSetting(v) {
  if (v === null || v === undefined || v === '' || v === 'auto') return null;
  const n = Number(v);
  return n === 30 || n === 60 || n === 0 ? n : null;
}

/** Flight frame cap for a device class and the player's setting (0 = the display's rate). */
export function flightCap(deviceClass, setting) {
  const s = parseFpsSetting(setting);
  if (s !== null) return s;
  if (deviceClass === 'phone') return 30;
  if (FALLBACK_30.has(deviceClass)) return 60;
  return 0;
}

/**
 * createFramePacer({ deviceClass, setting, enabled })
 *   raf(ts)            once per rAF callback: returns the real time since the previous callback (s, clamped)
 *   decide(ts, mode, o) → { sim, draw }; mode: 'hidden' | 'idle' | 'loading' | 'covered' | 'overlay' | 'map' | 'mapPaused' | 'parked' | 'cruise' | 'flight';
 *                        o.interacting (overlay boost), o.warming (true: no draw; 'render': draw now)
 *   drawn(ts, mode, judge)  after a drawn frame: the 60 → 30 fallback of FALLBACK_30 classes (judge = false: start-up
 *                      seconds, ignored)
 *   setSetting(v)      player's fps setting changed
 *   stats              { mode, target, drawFps, simFps, vsync, cap, locked30, lowPower } (test hook / telemetry)
 */
export function createFramePacer({ deviceClass = 'desktop', setting = null, enabled = true } = {}) {
  let userSetting = parseFpsSetting(setting);
  let vsync = 1000 / 60;
  const deltas = new Float32Array(32);
  let nDeltas = 0, lastTs = -1, stalled = false, mapStart = -1;
  const D = { next: -1e9, last: -1e9 }, S = { next: -1e9, last: -1e9 };   // ideal time of the next / last draw, simulation step
  // tablet 'auto' adaptation
  let lowFor = 0, lockUntil = 0, lockCount = 0, winT = 0, winFrames = 0, winStart = -1, winGap = 0, lastDrawTs = 0;
  // low power: intervals that follow a callback which neither simulated nor drew
  const idleGaps = new Float32Array(24);
  let nIdle = 0, prevEmpty = false, lowPower = false;
  const stats = { mode: 'idle', target: 0, drawFps: 0, simFps: 0, vsync: 16.7, cap: 0, locked30: false, draws: 0, sims: 0, lowPower: false };
  let secT = -1, secDraws = 0, secSims = 0;

  const displayFps = () => 1000 / vsync;
  function cap(ts) {
    const c = flightCap(deviceClass, userSetting);
    if (lowPower && userSetting === null && LOW_POWER_30.has(deviceClass) && (c === 0 || c > 30)) return 30;
    if (FALLBACK_30.has(deviceClass) && userSetting === null && ts < lockUntil) return 30;
    return c;
  }
  /** Draw (or simulate) on this refresh for a target rate? Advances the stream's phase when it does. */
  function due(ts, st, fps) {
    if (!(fps > 0)) return fps === 0;   // 0 = every refresh (no cap); negative / NaN = never
    if (fps >= displayFps() - 0.5) { st.next = st.last = ts; return true; }
    const interval = 1000 / fps, half = vsync * 0.5;
    // (or a full interval since the last one, less a quarter refresh: a display whose refresh wanders against the ideal
    // phase must not skip one refresh too many)
    if (ts < st.next - half && ts - st.last < interval - vsync * 0.25) return false;
    st.next = ts > st.next + half ? ts + interval : st.next + interval;
    st.last = ts;
    return true;
  }
  /** Cruise rate on 'auto' (0: none); in low power a tablet takes the phones' rate. */
  function cruiseRate() {
    if (userSetting !== null) return 0;
    return (lowPower && LOW_POWER_30.has(deviceClass) ? PACE.cruise.phone : PACE.cruise[deviceClass]) || 0;
  }
  function targets(ts, mode, o) {
    const c = cap(ts);
    switch (mode) {
      case 'hidden': case 'idle': return [-1, -1];
      case 'covered': return [PACE.overlaySim, -1];
      case 'loading': return [0, o.warming === true || !(PACE.loading > 0) ? -1 : PACE.loading];
      case 'overlay': return o.interacting ? [c, c] : [c > 0 ? Math.min(c, PACE.overlaySim) : PACE.overlaySim, PACE.overlay];
      case 'map': {
        const age = ts - mapStart, m = PACE.mapMotion;
        const animate = mapStart >= 0 && age >= m.startMs && age < m.endMs;
        return [c, animate ? m.fps : PACE.map > 0 ? PACE.map : -1];
      }
      // (the map canvas redraws from the simulation step: the full rate for a moment after an input, so it follows a drag)
      case 'mapPaused': return [o.interacting ? c : c > 0 ? Math.min(c, PACE.overlaySim) : PACE.overlaySim, PACE.map > 0 ? PACE.map : -1];
      case 'parked': { const p = PACE.parked[deviceClass] || PACE.parked.desktop; return c > 0 && c < p ? [c, c] : [p, p]; }
      case 'cruise': { const k = cruiseRate(); return k > 0 && !(c > 0 && c <= k) ? [k, k] : [c, c]; }
      default: return [c, c];
    }
  }

  return {
    stats,
    get enabled() { return enabled; },
    raf(ts) {
      let dt = 0;
      // a timestamp that does not advance never happens in a browser; test harnesses that freeze time (tools/perf probe
      // virtual clock) do it, and expect every callback to draw as before: pacing steps aside then
      stalled = lastTs >= 0 && ts === lastTs;
      if (lastTs >= 0) {
        dt = ts - lastTs;
        if (prevEmpty && dt > 2 && dt < 70) {   // low power: the browser's own callback rate
          idleGaps[nIdle++ % idleGaps.length] = dt;
          const n = Math.min(nIdle, idleGaps.length);
          if (n >= PACE.lowPowerSamples && (nIdle & 3) === 0) {
            const q = Array.from(idleGaps.subarray(0, n)).sort((a, b) => a - b)[Math.floor(n * 0.25)];
            if (q > PACE.lowPowerMs) lowPower = true;
            else if (q < PACE.fullSpeedMs) lowPower = false;
            stats.lowPower = lowPower;
          }
        }
        if (dt > 2 && dt < 70) {   // refresh interval estimate: 25th percentile of recent callback intervals
          deltas[nDeltas++ % deltas.length] = dt;
          const n = Math.min(nDeltas, deltas.length);
          if (n >= 8 && (nDeltas & 7) === 0) {
            const s = Array.from(deltas.subarray(0, n)).sort((a, b) => a - b);
            vsync = s[Math.floor(n * 0.25)];
            stats.vsync = Math.round(vsync * 10) / 10;
          }
        }
      }
      lastTs = ts;
      return Math.min(Math.max(dt, 0), 1000) / 1000;
    },
    decide(ts, mode, o = {}) {
      if (mode !== 'map' || !o.movingMargins || deviceClass !== 'desktop' || lowPower) mapStart = -1;
      else if (mapStart < 0) mapStart = ts;
      stats.mode = mode;
      prevEmpty = false;
      if (!enabled) { stats.target = 0; return { sim: mode !== 'hidden', draw: mode !== 'hidden' && !(mode === 'loading' && o.warming === true) }; }
      if (o.warming === 'render' || (stalled && mode !== 'hidden' && mode !== 'idle' && mode !== 'loading' && mode !== 'covered')) return { sim: true, draw: true };
      const [simFps, drawFps] = targets(ts, mode, o);
      stats.target = drawFps; stats.cap = cap(ts); stats.locked30 = ts < lockUntil;
      const draw = due(ts, D, drawFps);
      const sim = simFps === drawFps ? draw : due(ts, S, simFps) || draw;
      if (sim) secSims++;
      if (draw) { secDraws++; stats.draws++; }
      prevEmpty = !sim && !draw && mode !== 'hidden';
      if (secT < 0) secT = ts;
      if (ts - secT >= 1000) { stats.drawFps = Math.round(secDraws * 10000 / (ts - secT)) / 10; stats.simFps = Math.round(secSims * 10000 / (ts - secT)) / 10; secT = ts; secDraws = secSims = 0; }
      return { sim, draw };
    },
    /** After a drawn flight frame: tablets / weak GPUs on 'auto' drop to 30 fps when 60 is not held, and try 60 again later. */
    drawn(ts, mode, judge = true) {
      if (!enabled || !FALLBACK_30.has(deviceClass) || userSetting !== null || mode !== 'flight' || ts < lockUntil || !judge) { winStart = -1; return; }
      // not while low power holds the cap at 30: a lock and a longer backoff would outlast it
      if (lowPower && LOW_POWER_30.has(deviceClass)) { winStart = -1; lowFor = 0; return; }
      if (winStart < 0) { winStart = lastDrawTs = ts; winFrames = 0; winGap = 0; return; }
      winFrames++;
      winGap = Math.max(winGap, ts - lastDrawTs);
      lastDrawTs = ts;
      winT = ts - winStart;
      if (winT < 1000) return;
      const fps = (winFrames * 1000) / winT, hitch = winGap > 100;
      winStart = ts; winFrames = 0; winGap = 0;
      if (hitch) return;   // a streaming / shader-compile hitch is not a rate the tablet cannot hold
      lowFor = fps < PACE.tabletLowFps ? lowFor + winT / 1000 : 0;
      if (lowFor >= PACE.tabletLowSecs) {
        lowFor = 0;
        lockUntil = ts + 1000 * PACE.backoffSecs[Math.min(lockCount, PACE.backoffSecs.length - 1)];
        lockCount++;
      }
    },
    // (every settings broadcast calls this: M, H, a volume … Only a real change of the frame-rate setting unlocks the
    // tablet / weak-GPU 30 fps fallback; any broadcast used to, costing a ≥ 3 s failed try at 60 and a longer backoff)
    setSetting(v) { const n = parseFpsSetting(v); if (n === userSetting) return; userSetting = n; lockUntil = 0; lowFor = 0; },
    /** The flight cap now (0 = display rate). */
    cap,
    /** Frames per second of the cruise mode on this device / setting (0: none; main.js skips its motion estimate then). */
    get cruiseFps() { return enabled ? cruiseRate() : 0; },
    /** The browser runs requestAnimationFrame at about 30 Hz (Low Power Mode / thermal mitigation, see above). */
    get lowPower() { return lowPower; },
    /** Drawn frames per second the current mode aims at (display rate when the target is 0). */
    targetFps(ts, mode, o = {}) { const t = targets(ts, mode, o)[1]; return t === 0 ? displayFps() : Math.max(t, 0); },
    get vsyncMs() { return vsync; },
    /** The last callback's timestamp did not advance (a frozen test clock). */
    get stalled() { return stalled; },
  };
}

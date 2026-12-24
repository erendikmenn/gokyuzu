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
//                                                                        60 (a steady lower rate when 60 cannot be held:
//                                                                        below), other desktops the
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
// When 60 is not held (FALLBACK_30 classes on 'auto', below 50 fps for 3 s): a steady lower rate, the fastest one that fits the
// display's refreshes and what the device just managed: 30 at 60 Hz, 48 or 36 at 144 Hz, 40 or 30 at 120 Hz, 55 or 41 at 165 Hz.
// A third of the minutes on Intel UHD graphics are played on such displays (Dec 2026), and they all fell to 30.
// 60 is tried again as soon as the card's measured time says that it fits, with fewer pixels if need be (adaptive-resolution.js onFits → retry()),
// and after a backoff in any case. (The backoff only grew, up to 5 minutes: after a few heavy places a page stayed at 30 for good. 60 held for
// a minute halves it.)
// A display that refreshes 40, 48 or 50 times a second (some laptops on battery), or a browser that saves power at 30, never shows 60: every
// second counted as slow, the page fell to an uneven 30 and gave pixels up for nothing. The display is the limit (`slow`: its rate is the cap
// then, and nothing is held back)
//   - when the fastest rate this page has seen, the menu's included, lies in PACE.slowHz (30 is left out: half of 60, a slow card looks the same),
//     unless the card's time says that the card is slow enough to be the reason (a heavy menu on a 144 Hz display is late as well);
//   - or, whatever the page saw before, when the frames come regularly at the display's rate although they would fit 60 (PACE.fits60Ms on the
//     card and on the main thread), and no faster refresh was seen within refreshMs (at 30 only when empty callbacks come at that rate as well,
//     `lowPower`: a graphics process that needs 33 ms for a picture looks the same otherwise);
//   - or, on a device that is not weak, while the browser runs at half rate (`lowPower` below: Macs saving power, also in Safari).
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
  overlaySim: 15,
  parked: { phone: 20, tablet: 20, desktop: 30 },
  // cruise (energy on phones / tablets): drawn frames per second while little moves on screen (no class listed: none)
  cruise: { phone: 20, tablet: 30 },
  cruiseAfterMs: 3000,     // no touch / key / pointer input for this long
  cruiseStepPx: 2,         // the picture moves less than this per cruise frame (CSS px; phones 40 px/s, tablets 60) ...
  cruiseSecs: 1.5,         // ... for this long
  interactMs: 1200,        // full rate this long after an interaction in an overlay
  parkedAfterMs: 4000,     // parked mode after this long without input / camera movement / aircraft movement
  // tablets / weak GPUs (FALLBACK_30) on 'auto': 60, or a steady lower rate when 60 is not held (below 50 fps for 3 s of
  // flight); 60 is tried again after a backoff, which 60 held for heldMs halves
  tabletLowFps: 50, tabletLowSecs: 3, backoffSecs: [30, 60, 120, 300],
  floorLowFps: 45,         // weak GPUs with no pixels left to give (drawn()'s `atFloor`; main.js: low and medium): 45–50 frames are better than a page that is held
                           // at 30 and climbs back to full resolution there. (High and ultra keep the steady 30 with every pixel.)
  heldMs: 60000,
  slowHz: [38, 57], slowMs: 17.5, slowRoom: 0.85, slowSteady: 0.93, fits60Ms: 10, refreshMs: 60000,   // a display that is the limit, see above (slowMs: between refreshes)
  steps: [30, 57], stepRoom: 0.97,   // the lower rates lie in this range; one is taken when the device made it with this much to spare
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

/**
 * The steady rate for a device that made `fps` where 60 was asked for: the fastest whole part of the display's rate that it
 * can hold, at least 30 (PACE.steps; 30 itself on a 60 Hz display).
 */
export function steadyRate(displayFps, fps) {
  const [low, high] = PACE.steps;
  for (let n = 2; displayFps / n >= low - 0.5; n++) { const r = displayFps / n; if (r <= high && r <= fps * PACE.stepRoom) return Math.max(low, r); }
  return low;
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
 *   drawn(ts, mode, judge, busyMs, atFloor)  after a drawn frame (atFloor: the resolution is at its lowest; busyMs: what a frame takes on the card or the main thread, the longer one; 0 = not told, -1 = not known yet): the fallback of FALLBACK_30 classes to a steady lower rate (judge = false:
 *                      start-up seconds, ignored)
 *   retry(ts, wait, forgive)    a page held below 60 tries it again in `wait` ms
 *   setSetting(v)      player's fps setting changed
 *   stats              { mode, target, drawFps, simFps, vsync, cap, locked30 (held below 60), slow (rate of a display that is the limit), lowPower } (test hook / telemetry)
 */
export function createFramePacer({ deviceClass = 'desktop', setting = null, enabled = true } = {}) {
  let userSetting = parseFpsSetting(setting);
  let vsync = 1000 / 60;
  const deltas = new Float32Array(32);
  let nDeltas = 0, lastTs = -1, stalled = false;
  const D = { next: -1e9, last: -1e9 }, S = { next: -1e9, last: -1e9 };   // ideal time of the next / last draw, simulation step
  // tablet 'auto' adaptation
  let lowFor = 0, lowSum = 0, lowN = 0, lockUntil = 0, lockRate = 30, lockCount = 0, freeAt = -1, winT = 0, winFrames = 0, winStart = -1, winGap = 0, lastDrawTs = 0;
  // low power: intervals that follow a callback which neither simulated nor drew
  const idleGaps = new Float32Array(24);
  let nIdle = 0, prevEmpty = false, lowPower = false;
  const stats = { mode: 'idle', target: 0, drawFps: 0, simFps: 0, vsync: 16.7, cap: 0, locked30: false, slow: 0, draws: 0, sims: 0, lowPower: false };
  let secT = -1, secDraws = 0, secSims = 0;

  const displayFps = () => 1000 / vsync;
  // the display's own rate: a busy card delays the callbacks, so the shortest interval of the last minute counts
  let refresh = 0, refreshAt = -1, slow = 0, fastest = 0;   // (slow: frames per second of a display that is the limit, 0 = it is not)
  function noteRefresh(ts) { if (!refresh || vsync <= refresh + 0.3 || ts - refreshAt > PACE.refreshMs) { refresh = vsync; refreshAt = ts; } }
  function cap(ts) {
    const c = flightCap(deviceClass, userSetting);
    if (lowPower && userSetting === null && LOW_POWER_30.has(deviceClass) && (c === 0 || c > 30)) return 30;
    if (slow > 0 && (c === 0 || c > slow)) return slow;
    if (FALLBACK_30.has(deviceClass) && userSetting === null && ts < lockUntil) return lockRate;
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
      case 'map': return [c, PACE.map > 0 ? PACE.map : -1];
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
            fastest = Math.max(fastest, 1000 / vsync);
            if (slow > 0 && vsync < 1000 / slow - 1.5) slow = 0;
            noteRefresh(ts);
          }
        }
      }
      lastTs = ts;
      return Math.min(Math.max(dt, 0), 1000) / 1000;
    },
    decide(ts, mode, o = {}) {
      stats.mode = mode;
      prevEmpty = false;
      if (!enabled) { stats.target = 0; return { sim: mode !== 'hidden', draw: mode !== 'hidden' && !(mode === 'loading' && o.warming === true) }; }
      if (o.warming === 'render' || (stalled && mode !== 'hidden' && mode !== 'idle' && mode !== 'loading' && mode !== 'covered')) return { sim: true, draw: true };
      const [simFps, drawFps] = targets(ts, mode, o);
      stats.target = drawFps; stats.cap = cap(ts); stats.locked30 = ts < lockUntil; stats.slow = slow;
      const draw = due(ts, D, drawFps);
      const sim = simFps === drawFps ? draw : due(ts, S, simFps) || draw;
      if (sim) secSims++;
      if (draw) { secDraws++; stats.draws++; }
      prevEmpty = !sim && !draw && mode !== 'hidden';
      if (secT < 0) secT = ts;
      if (ts - secT >= 1000) { stats.drawFps = Math.round(secDraws * 10000 / (ts - secT)) / 10; stats.simFps = Math.round(secSims * 10000 / (ts - secT)) / 10; secT = ts; secDraws = secSims = 0; }
      return { sim, draw };
    },
    /** After a drawn flight frame: tablets / weak GPUs on 'auto' drop to a steady lower rate when 60 is not held, and try 60 again later. */
    drawn(ts, mode, judge = true, busyMs = 0, atFloor = false) {
      if (!enabled || mode !== 'flight' || ts < lockUntil) { winStart = -1; return; }
      // not while low power holds the cap at 30: a lock and a longer backoff would outlast it
      if (lowPower && LOW_POWER_30.has(deviceClass)) { winStart = -1; lowFor = 0; return; }
      if (winStart < 0) { winStart = lastDrawTs = ts; winFrames = 0; winGap = 0; if (freeAt < 0) freeAt = ts; return; }
      winFrames++;
      winGap = Math.max(winGap, ts - lastDrawTs);
      lastDrawTs = ts;
      winT = ts - winStart;
      if (winT < 1000) return;
      const fps = (winFrames * 1000) / winT, hitch = winGap > 100;
      winStart = ts; winFrames = 0; winGap = 0;
      if (judge && ts - freeAt >= PACE.heldMs) { freeAt = ts; lockCount = lockCount >> 1; }
      if (busyMs >= 0 && !(slow > 0)) {
        if (fastest > PACE.slowHz[0] && fastest < PACE.slowHz[1] && busyMs < PACE.slowRoom * 1000 / fastest) slow = fastest;
        else if (lowPower && vsync > PACE.lowPowerMs && !FALLBACK_30.has(deviceClass)) slow = displayFps();
        else if (vsync > PACE.slowMs && (displayFps() > PACE.slowHz[0] || lowPower) && vsync < refresh * 1.1 && busyMs > 0 && busyMs < PACE.fits60Ms && !hitch && fps > displayFps() * PACE.slowSteady) slow = displayFps();
      }
      if (hitch || !judge) return;   // a streaming / shader-compile hitch is not a rate the tablet cannot hold; the first seconds neither
      if (!FALLBACK_30.has(deviceClass) || userSetting !== null) return;
      if (slow > 0) { lowFor = lowSum = lowN = 0; return; }   // (half of such a rate is below 30: the frames the card can make are better)
      if (fps >= (atFloor && deviceClass !== 'tablet' ? PACE.floorLowFps : PACE.tabletLowFps)) { lowFor = lowSum = lowN = 0; return; }
      lowFor += winT / 1000; lowSum += fps; lowN++;
      if (lowFor >= PACE.tabletLowSecs) {
        lockRate = steadyRate(refresh ? 1000 / refresh : 60, lowSum / lowN);
        lowFor = lowSum = lowN = 0; freeAt = -1;
        lockUntil = ts + 1000 * PACE.backoffSecs[Math.min(lockCount, PACE.backoffSecs.length - 1)];
        lockCount++;
      }
    },
    // (every settings broadcast calls this: M, H, a volume … Only a real change of the frame-rate setting unlocks the
    // tablet / weak-GPU 30 fps fallback; any broadcast used to, costing a ≥ 3 s failed try at 60 and a longer backoff)
    setSetting(v) { const n = parseFpsSetting(v); if (n === userSetting) return; userSetting = n; lockUntil = 0; lowFor = lowSum = lowN = 0; freeAt = -1; },
    /** A page held below 60 tries it again soon, without a longer backoff: the scene got lighter (a change that needs a few seconds to show), or the card's time says that 60 fits (forgive false: it said so before and was wrong, the backoff grows). */
    retry(ts, wait = 4000, forgive = true) { if (ts < lockUntil) { lockUntil = Math.min(lockUntil, ts + wait); if (forgive) lockCount = Math.max(0, lockCount - 1); } },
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

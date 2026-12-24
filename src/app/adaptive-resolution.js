// Dynamic resolution, judged on 1 s windows of flight frames against the rate the pacer aims at (30 on phones, the
// display's rate on desktops): fewer pixels when the frames come too slowly although the main thread is not the reason
// (GPU / compositor bound: WebGL calls are queued, so a GPU-bound frame shows as late frames, not as main-thread time),
// more again after a sustained smooth period. Never for a CPU-bound device (fewer pixels would only blur the picture) or a
// window with a streaming / shader-compile hitch (> 50 ms).
// What is the reason, the card or the processor? Where the browser tells what a frame takes on the card (cardMs, core/card-time.js): the
// card, when that is more than the main thread's work and most of the budget. The step is then as large as the card needs, so that the
// frames fit before the pacer gives 60 up after three slow seconds, and a rate just below the target counts as well after NEAR_S. Elsewhere
// (Safari) it is guessed: the card, unless the main thread takes half the budget. That guess alone was used before, and it was
// wrong for the slow laptops: 20 ms on the card and 9 on the main thread kept every pixel (live: 55 % of the integrated GPUs' minutes
// below 27 fps were flown at full resolution).
// A drop that buys nothing is undone: the fps of the window that started the first drop from full resolution is kept;
// after DROP_JUDGE_S at the floor, frames still slower than DROP_GAIN × that fps mean the device is not limited by its pixels
// (30 % of the Intel iGPU sessions on low sat at 0.6 at 45 fps, full resolution gives 60): back to full resolution and no
// further drops in this page.
// A rise that costs frames within RISE_FAIL_S is taken back and the next one waits three times as long: before,
// a GPU-bound page went up and down about 30 times in 5 minutes, with a dip in the frame rate each time. One that has
// to be given back later, within RISE_KEEP_S (the scene gets heavier and lighter along the way), doubles the wait. Full
// resolution held for RISE_KEEP_S shortens it again. (It only grew, up to 10 minutes: after one heavy district, and after
// every later drop however short its reason, the picture stayed soft that long; a try that fails costs a second.) While the pacer
// holds a steady 30 because 60 failed, the pixels that would win 60 back are not spent; if 60 failed even at
// the floor, 30 is what this page is judged against for NO60_S (no more pixels given up for a rate it cannot reach).
// `failed`: tries at 60 on the card's word that did not hold. Something that nobody measures is the limit then (the browser's graphics process, the driver): each
// one makes the next wait five times longer (4 s, 20 s, 100 s …), the second one asks for the lighter scene, and 60 held for a minute clears it.
// Fewer pixels do not help, or are not enough (STUCK_S at the floor below 83 % of the target, or the pacer gave 60 up
// twice within one step of the floor): onStuck(), once per preset: main.js then draws a lighter scene (quality.js lighterScene) and has the
// pacer try 60 again. Windows locked at 30 say nothing about the pixels: they used to count as "the drops bought nothing",
// which left half of the integrated GPUs' minutes at full resolution and 30 fps for good.
export const STUCK_S = 20, DROP_JUDGE_S = 20, DROP_GAIN = 1.15, RISE_HOLD_S = 20, RISE_HOLD_MAX_S = 180, RISE_FAIL_S = 10, RISE_KEEP_S = 120, NO60_S = 300, NEAR_S = 4;
const CARD_FITS = 0.8, CARD_FULL = 0.7;   // share of the budget a frame may take on the card (the browser composites as well) / from which the card counts as the reason
const BUDGET60 = 1000 / 60, FITS_S = 4, TRY_FAIL_S = 30, LOCKED_SLOWER = 1.25, PIXEL_SHARE = 0.35;   // a card that rests between frames takes longer for one (players: 1.13–1.38 times); what the pixels are of a frame's card time (players on low: a quarter to a half)

/**
 * limits: () → { min, max } pixel ratios (they change with the preset); apply(pr): set it on the renderer; onStuck(): see above.
 * step({ fps, span, cpuMs, cardMs, target, hitch, locked }) once per judged window (cardMs: null where the browser does not tell, 0 = not
 * known yet; hitch: also the start-up seconds; locked: the pacer's 60 → 30 fallback is on).
 */
export function createAdaptiveResolution({ limits, apply, onStuck = null, onFits = null }) {
  let pr = limits().max;
  let smoothFor = 0, sinceDrop = 99, fpsBeforeDrop = 0, floorSecs = 0, floorFrames = 0, dropsOff = false;
  let sinceRise = 99, riseTarget = 0, prBeforeRise = 0, hold = RISE_HOLD_S, wasLocked = false, no60 = 0, stuckSecs = 0, stuck = false, locks = 0, rose = false, atFull = 0, nearFor = 0, fitsFor = 0, trust = 1, sinceTry = 99, held = 0, failed = 0;   // (rose: the last rise is not older than RISE_KEEP_S and still stands; atFull: s at full resolution)
  const set = (v) => { pr = v; apply(v); };
  const giveUp = () => { if (!stuck) { stuck = true; if (onStuck) onStuck(); } };
  return {
    get pixelRatio() { return pr; },
    get debug() { return { fpsBeforeDrop, floorSecs, dropsOff, hold, no60, stuck }; },
    /** The preset changed: keep the ratio inside the new limits; what was learnt about the old one's cost is forgotten. */
    relimit() { stuck = false; stuckSecs = 0; locks = 0; failed = 0; hold = RISE_HOLD_S; rose = false; sinceRise = 99; no60 = 0; dropsOff = false; fpsBeforeDrop = 0; const { min, max } = limits(); set(Math.min(Math.max(pr, min), max)); },
    step({ fps, span, cpuMs, cardMs = null, target, hitch = false, locked = false }) {
      const { min, max } = limits();
      if (max === min) return;
      if (locked && !wasLocked && (pr <= min + 0.16 || dropsOff)) { if (stuck) no60 = NO60_S; else if (++locks > 1 || dropsOff || cardMs !== null) giveUp(); }
      sinceTry += span;
      if (locked && !wasLocked && sinceTry < TRY_FAIL_S) { sinceTry = 99; trust = Math.max(0.6, trust * 0.85); if (++failed === 2) giveUp(); }   // (60 did not fit after all: more room is asked for the next time, and see `failed`)
      if (locked) held = 0; else if ((held += span) >= 60) { held = 0; failed = 0; trust = Math.min(1, trust / 0.85); }
      wasLocked = locked;
      if (hitch || !(target > 0)) { smoothFor = 0; return; }
      sinceDrop += span; sinceRise += span;
      if (sinceRise >= RISE_KEEP_S) rose = false;
      if (pr < max - 1e-6) atFull = 0; else if ((atFull += span) >= RISE_KEEP_S) { atFull = 0; hold = Math.max(RISE_HOLD_S, hold / 3); }
      if (no60 > 0) { no60 -= span; target = Math.min(target, 30); }
      const budget = 1000 / target, told = cardMs !== null;
      const card = told ? cardMs > cpuMs * 1.15 && cardMs > budget * CARD_FULL : cpuMs < budget * 0.5;
      nearFor = told && card && fps < target * 0.95 ? nearFor + span : 0;
      if (locked && cardMs > 0 && onFits) {   // would 60 fit, with fewer pixels if need be?
        const need = (BUDGET60 * CARD_FITS * trust * LOCKED_SLOWER / cardMs - 1) / PIXEL_SHARE + 1, to = need >= 1 ? pr : Math.max(min, pr * Math.sqrt(Math.max(0, need)));
        const then = cardMs / LOCKED_SLOWER * (1 - PIXEL_SHARE + PIXEL_SHARE * (to / pr) ** 2);
        if (then <= BUDGET60 * CARD_FITS * trust * 1.02 && cpuMs < BUDGET60 * 0.75) { if ((fitsFor += span) >= FITS_S * 5 ** failed) { fitsFor = 0; if (to < pr - 0.02) set(to); smoothFor = 0; sinceDrop = 0; no60 = 0; sinceTry = 0; onFits(!failed); return; } } else fitsFor = 0;
      } else fitsFor = 0;
      if (fpsBeforeDrop && !dropsOff && pr <= min + 1e-6) {
        if (!locked) { floorSecs += span; floorFrames += fps * span; }
        if (floorSecs >= DROP_JUDGE_S) {
          if (floorFrames / floorSecs < fpsBeforeDrop * DROP_GAIN) { dropsOff = true; smoothFor = 0; set(max); giveUp(); return; }
          fpsBeforeDrop = 0;   // it helped: keep adapting as before
        }
      } else { floorSecs = 0; floorFrames = 0; }
      if (pr <= min + 1e-6 && fps < target * 0.83) { if ((stuckSecs += span) >= STUCK_S) giveUp(); } else stuckSecs = 0;
      if (sinceRise < RISE_FAIL_S && target === riseTarget && fps < target * 0.94 && card) {
        hold = Math.min(hold * 3, RISE_HOLD_MAX_S);
        smoothFor = 0; sinceDrop = 0; sinceRise = 99; rose = false;
        set(Math.max(min, prBeforeRise));
      } else if (!dropsOff && card && pr > min && (fps < target * 0.83 || nearFor > NEAR_S)) {
        if (pr >= max - 1e-6 && !fpsBeforeDrop) fpsBeforeDrop = fps;
        if (rose) hold = Math.min(hold * 2, RISE_HOLD_MAX_S);
        set(Math.max(min, pr - (told ? Math.min(0.4, Math.max(0.1, pr * (1 - Math.sqrt(budget * CARD_FITS / cardMs)))) : 0.15)));
        nearFor = 0; smoothFor = 0; sinceDrop = 0; sinceRise = 99; rose = false;
      } else if (fps > target * 0.975 && pr < max) {
        smoothFor += span;
        if (smoothFor > 8 && sinceDrop > hold && (!locked || no60 > 0) && !(told && cardMs * (1 + 0.1 / pr) ** 2 > budget * 1.1)) { prBeforeRise = pr; set(Math.min(max, pr + 0.1)); smoothFor = 0; sinceRise = 0; riseTarget = target; rose = true; }
      } else smoothFor = 0;
    },
  };
}

/**
 * A new size waits for the next drawing. A canvas that changes its size is empty: done after a frame was drawn (that is where step() judges),
 * the frame the player gets to see was an empty one, once per change. set(v): remember it; flush(): right before drawing.
 */
export function beforeDrawing(apply) {
  let next = null;
  return { set(v) { next = v; }, flush() { if (next === null) return; const v = next; next = null; apply(v); } };
}

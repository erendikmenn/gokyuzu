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
// Where nobody tells, a busy main thread proves nothing: Safari lets it stand in the next call to the card until there is room, and that wait counts as
// its work (an iPad 9: 41 ms a frame, 33 of them in one bufferSubData, 20 fps at full resolution for good; 3.5 ms and 56 fps with half the size).
// So it is tried, once per preset (`trial`, phones and tablets): slow for TRY_AFTER_S with a busy main thread → the smallest size for a second, then TRY_SECS in which the rate counts.
// Faster by DROP_GAIN: the old size again for BACK_SECS. Only if it is slow there again does the main thread wait for the card, and the card is the reason from then
// on, whatever the main thread shows. (The try begins in the slowest seconds of a page. Without the second look a load that comes and goes looked like a gain: on one
// iPad in twenty that is short of processor time the picture stayed soft for nothing.) Not faster: the size from before, and no second try. One that says nothing
// (another view, the pacer's rate changed under it, too many windows with a hitch, the flight left) gives the size back and may be made again, TRY_MOST times in all.
// A drop that buys nothing is undone: the fps of the window that started the first drop from full resolution is kept;
// after DROP_JUDGE_S at the floor, frames still slower than DROP_GAIN × that fps mean the device is not limited by its pixels
// (30 % of the Intel iGPU sessions on low sat at 0.6 at 45 fps, full resolution gives 60): back to full resolution and no
// further drops in this page.
// A rise that costs frames is taken back within half a second (`window`: the page hands over shorter windows after a rise; on a display with 60 pictures
// a second a frame that is a little too long costs half the rate at once), also while the card's time at the new size is not known yet: it used to
// count as "not the card", and with the pacer's lower rate coming in between the rise was never judged at all. That size is then left alone, in this
// flight, for REST_S, twice as long each time it fails again, and every larger one with it: before, the page climbed back to the same slow size every time.
// The rest ends early where the scene is another one: the card needs a fifth less than right after the size was given back, or the page says that the
// place changed (`place`: the view, how high one flies; the wait below ends as well then), or a lighter scene is drawn. It counts for the rate at which the
// size failed: what costs 17 ms does not hold 60, and holds 30 with every pixel. Smaller sizes are not touched by it, but the next rise to any size waits three times as long (without
// that a scene that swings made the page climb more often than before). One that has to be given back later, within RISE_KEEP_S (the
// scene gets heavier and lighter along the way), rests as well and doubles the wait before the next rise. Full resolution held for RISE_KEEP_S shortens that again. While the pacer
// holds a steady 30 because 60 failed, the pixels that would win 60 back are not spent; if 60 failed even at
// the floor, 30 is what this page is judged against for NO60_S (no more pixels given up for a rate it cannot reach).
// `failed`: tries at 60 on the card's word that did not hold. Something that nobody measures is the limit then (the browser's graphics process, the driver): each
// one makes the next wait five times longer (4 s, 20 s, 100 s …), the second one asks for the lighter scene, and 60 held for a minute clears it.
// Fewer pixels do not help, or are not enough (STUCK_S at the floor below 83 % of the target, or the pacer gave 60 up
// twice within one step of the floor): onStuck(), once per preset: main.js then draws a lighter scene (quality.js lighterScene) and has the
// pacer try 60 again. Windows locked at 30 say nothing about the pixels: they used to count as "the drops bought nothing",
// which left half of the integrated GPUs' minutes at full resolution and 30 fps for good.
export const STUCK_S = 20, DROP_JUDGE_S = 20, DROP_GAIN = 1.15, RISE_HOLD_S = 20, RISE_HOLD_MAX_S = 180, RISE_FAIL_S = 10, RISE_KEEP_S = 120, NO60_S = 300, NEAR_S = 4;
const JUDGE_S = 4, SHORT_S = 0.5, LOST = 0.94, LOST_SHORT = 0.85, REST_S = 120, REST_MAX_S = 600, LIGHTER = 0.8, OTHER_S = 3, GAP_S = 0.08;   // (a short window has two or three late frames in it by chance)
const TRY_AFTER_S = 2, TRY_SECS = 1, BACK_SECS = 2, TRY_LIMIT_S = 15, TRY_MOST = 3;
const CARD_FITS = 0.8, CARD_FULL = 0.7;   // share of the budget a frame may take on the card (the browser composites as well) / from which the card counts as the reason
const BUDGET60 = 1000 / 60, FITS_S = 4, TRY_FAIL_S = 30, LOCKED_SLOWER = 1.25, PIXEL_SHARE = 0.35;   // a card that rests between frames takes longer for one (players: 1.13–1.38 times); what the pixels are of a frame's card time (players on low: a quarter to a half)

/**
 * limits: () → { min, max } pixel ratios (they change with the preset) and `restMax`, the longest a size is left alone (s; none: REST_MAX_S); apply(pr): set it on the renderer; onStuck(): see above.
 * rest false: as it was until December 2026, a rise judged on whole seconds, no size left alone.
 * trial false: where the card's time is not told a busy main thread is always taken for the reason.
 * step({ fps, span, cpuMs, cardMs, target, hitch, locked, place }) once per judged window, `window` seconds long (cardMs: null where the browser does not
 * tell, 0 = not known yet; hitch: also the start-up seconds; locked: the pacer's 60 → 30 fallback is on; place: any value that changes with what is seen;
 * gap: the longest time between two frames of the window, s).
 */
export function createAdaptiveResolution({ limits, apply, onStuck = null, onFits = null, rest = true, trial = true }) {
  let pr = limits().max;
  let smoothFor = 0, sinceDrop = 99, fpsBeforeDrop = 0, floorSecs = 0, floorFrames = 0, dropsOff = false;
  let sinceRise = 99, riseTarget = 0, prBeforeRise = 0, hold = RISE_HOLD_S, wasLocked = false, no60 = 0, stuckSecs = 0, stuck = false, locks = 0, rose = false, atFull = 0, nearFor = 0, fitsFor = 0, trust = 1, sinceTry = 99, held = 0, failed = 0;   // (rose: the last rise is not older than RISE_KEEP_S and still stands; atFull: s at full resolution)
  // what was learnt is learnt at a place: rests: place|size in hundredths → { left, wait: s, ms: what the card needs, size, other: s in which it needs far less }; holds: the wait between
  // two rises at the places left; here: the place, once it is one for OTHER_S; elsewhere: s at another one
  const rests = new Map(), holds = new Map(); let rises = 0, backs = 0, here, elsewhere = 0;
  let waits = null, slowFor = 0, slowSum = 0, tries = 0, test = null;   // (waits: null not known, true: the main thread's time is waiting for the card, false: it is work; test: the trial that runs)
  const set = (v) => { pr = v; apply(v); };
  const at = (ms, to) => ms * (1 - PIXEL_SHARE + PIXEL_SHARE * (to / pr) ** 2);   // (what the card needs at another size)
  /** `size` cost frames here: not again for a while. */
  function leave(size, target) {
    if (!rest) return;
    const key = `${here}|${Math.round(size * 100)}`, was = rests.get(key), longest = limits().restMax || REST_MAX_S, wait = was ? Math.min(was.wait * 2, longest) : Math.min(REST_S, longest / 3);
    rests.set(key, { left: wait, wait, ms: 0, place: here, size, other: 0, target }); backs++;
  }
  /** The rests run down, everywhere. At another place its own ones count, and its own wait between two rises: a flight that goes back and forth between two
   *  (a height band, two views) meets again what it learnt at each. `wait` is kept: a size that fails whenever one tries it is tried less and less. */
  function rested(span, cardMs, place) {
    if (!rest) return;
    if (here === undefined) here = place;
    elsewhere = place === here ? 0 : elsewhere + span;
    if (elsewhere >= OTHER_S) { holds.set(here, hold); hold = holds.get(place) ?? RISE_HOLD_S; here = place; elsewhere = 0; }
    for (const r of rests.values()) {
      if (r.left <= 0) continue;
      r.left -= span;
      if (r.place !== here || elsewhere) continue;
      const ms = cardMs > 0 ? at(cardMs, r.size) : 0;
      if (!r.ms) r.ms = ms;
      r.other = ms > 0 && ms < r.ms * LIGHTER ? r.other + span : 0;
      if (r.other >= OTHER_S) r.left = 0;   // (the wait between two rises stays: a scene that swings keeps it)
    }
  }
  /** (What did not hold 60 may well hold 30: a size rests for the rate it failed at, and for higher ones.) */
  const resting = (size, target) => { for (const r of rests.values()) if (r.left > 0 && r.place === here && target > r.target * 0.8 && size > r.size - 0.02) return true; return false; };
  /** The trial ends without an answer: the size from before. */
  const takeBack = () => { if (!test) return; const { from } = test; test = null; slowFor = slowSum = 0; smoothFor = 0; set(Math.min(limits().max, from)); };
  /** The trial: true while it runs, or when it has just ended (this window is spent). Only where the card's time is not told. */
  function tried(fps, span, cpuMs, target, place, min, max) {
    if (test) {
      test.for += span;
      const { from, fps: before, fast, secs, frames } = test;
      if (place !== test.place || (!fast && (target > test.target || target < before * DROP_GAIN))) {   // (another scene, or a rate at which a gain would not show)
        if (place === test.place && secs > 0 && frames / secs < before * DROP_GAIN) waits = false;   // (what was seen before the pacer went down to 30 is enough)
        takeBack(); return true;
      }
      if (test.for <= span) return true;   // (the window in which the size changes says nothing)
      test.secs += span; test.frames += fps * span;
      if (test.secs < (fast ? BACK_SECS : TRY_SECS) - 0.25) return true;
      const rate = test.frames / test.secs;
      sinceDrop = 0; sinceRise = 99; rose = false; smoothFor = 0; slowFor = slowSum = 0;
      if (!fast && rate >= before * DROP_GAIN) { test = { ...test, fast: rate, for: 0, secs: 0, frames: 0 }; set(Math.min(max, from)); }
      else if (fast && rate * DROP_GAIN <= Math.min(fast, target)) { waits = true; test = null; if (from >= max - 1e-6 && !fpsBeforeDrop) fpsBeforeDrop = rate; set(Math.max(min, from * Math.SQRT1_2)); }   // (half of the pixels to begin with, the steps below find the rest)
      else { if (!fast || target >= fast * 0.95) waits = false; takeBack(); }
      return true;
    }
    if (waits !== null || dropsOff || tries >= TRY_MOST || pr <= min + 1e-6 || fps >= target * 0.83 || cpuMs < 500 / target) { slowFor = slowSum = 0; return false; }
    slowFor += span; slowSum += fps * span;
    if (slowFor < TRY_AFTER_S) return false;
    tries++; test = { from: pr, fps: slowSum / slowFor, fast: 0, target, place, for: 0, secs: 0, frames: 0 };
    set(min);
    return true;
  }
  const giveUp = () => { if (!stuck) { stuck = true; for (const r of rests.values()) r.left = 0; if (onStuck) onStuck(); } };
  return {
    get pixelRatio() { return pr; },
    /** A trial is running: five seconds in which the page should go on flying as it does (main.js: no cruise yet, and no lock at 30, which would hide the gain). */
    get trying() { return test !== null; },
    /** The frames drawn now are not the flight's (paused, a result's card): a trial would keep its small size until those come again. (Under the big map nothing is drawn: it goes on afterwards.) */
    away() { takeBack(); },
    get debug() { return { fpsBeforeDrop, floorSecs, dropsOff, hold, no60, stuck, rises, backs, waits, tries, rests: [...rests.values()].filter((r) => r.left > 0).map((r) => [r.size, Math.round(r.left), r.place]) }; },
    /** No pixels left to give. */
    get atFloor() { const { min, max } = limits(); return max > min && pr <= min + 1e-6; },
    /** How long the next window should be, s: short right after a rise. */
    get window() { return rest && rose && sinceRise < JUDGE_S ? SHORT_S : 1; },
    /** The preset changed: keep the ratio inside the new limits; what was learnt about the old one's cost is forgotten. */
    relimit() { stuck = false; stuckSecs = 0; locks = 0; failed = 0; hold = RISE_HOLD_S; rose = false; rests.clear(); holds.clear(); sinceRise = 99; no60 = 0; dropsOff = false; fpsBeforeDrop = 0; if (test) pr = test.from; test = waits = null; tries = 0; slowFor = slowSum = 0; const { min, max } = limits(); set(Math.min(Math.max(pr, min), max)); },
    step({ fps, span, cpuMs, cardMs = null, target, hitch = false, locked = false, place, gap = 0 }) {
      const { min, max } = limits();
      if (max === min) return;
      if (locked && !wasLocked && (pr <= min + 0.16 || dropsOff)) { if (stuck) no60 = NO60_S; else if (++locks > 1 || dropsOff || cardMs !== null) giveUp(); }
      sinceTry += span;
      if (locked && !wasLocked && sinceTry < TRY_FAIL_S) { sinceTry = 99; trust = Math.max(0.6, trust * 0.85); if (++failed === 2) giveUp(); }   // (60 did not fit after all: more room is asked for the next time, and see `failed`)
      if (locked) held = 0; else if ((held += span) >= 60) { held = 0; failed = 0; trust = Math.min(1, trust / 0.85); }
      wasLocked = locked;
      rested(span, cardMs, place);
      if (hitch || !(target > 0)) { smoothFor = 0; if (test) { if ((test.for += span) > TRY_LIMIT_S) takeBack(); } else if (slowFor > 0) { const k = Math.max(0, 1 - span / 2 / slowFor); slowFor *= k; slowSum *= k; } return; }   // (a spoilt window counts against the slow ones)
      sinceDrop += span; sinceRise += span;
      if (span < 0.75 && gap > Math.max(GAP_S, 1.5 / fps)) { smoothFor = 0; return; }   // (one or two late frames, often that of the change itself, are most of a short window; where all of them are that late it is the rate)
      if (sinceRise >= RISE_KEEP_S) rose = false;
      if (pr < max - 1e-6) atFull = 0; else if ((atFull += span) >= RISE_KEEP_S) { atFull = 0; hold = Math.max(RISE_HOLD_S, hold / 3); }
      if (no60 > 0) { no60 -= span; target = Math.min(target, 30); }
      const budget = 1000 / target, told = cardMs !== null;
      if (told) takeBack(); else if (trial && tried(fps, span, cpuMs, target, place, min, max)) return;
      const wait = !told && waits === true;
      const card = told ? cardMs > cpuMs * 1.15 && cardMs > budget * CARD_FULL : wait || cpuMs < budget * 0.5;
      nearFor = told && card && fps < target * 0.95 ? nearFor + span : 0;
      if (locked && cardMs > 0 && onFits) {   // would 60 fit, with fewer pixels if need be?
        const need = (BUDGET60 * CARD_FITS * trust * LOCKED_SLOWER / cardMs - 1) / PIXEL_SHARE + 1, to = need >= 1 ? pr : Math.max(min, pr * Math.sqrt(Math.max(0, need)));
        const then = cardMs / LOCKED_SLOWER * (1 - PIXEL_SHARE + PIXEL_SHARE * (to / pr) ** 2);
        if (then <= BUDGET60 * CARD_FITS * trust * 1.02 && cpuMs < BUDGET60 * 0.75) { if ((fitsFor += span) >= FITS_S * 5 ** failed) { fitsFor = 0; if (to < pr - 0.02) set(to); smoothFor = 0; sinceDrop = 0; no60 = 0; sinceTry = 0; onFits(!failed); return; } } else fitsFor = 0;
      } else fitsFor = 0;
      if (fpsBeforeDrop && !dropsOff && pr <= min + 1e-6) {
        if (!locked) { floorSecs += span; floorFrames += fps * span; }
        if (floorSecs >= DROP_JUDGE_S) {
          if (floorFrames / floorSecs < fpsBeforeDrop * DROP_GAIN) { dropsOff = true; if (waits) waits = false; smoothFor = 0; set(max); giveUp(); return; }
          fpsBeforeDrop = 0;   // it helped: keep adapting as before
        }
      } else { floorSecs = 0; floorFrames = 0; }
      if (pr <= min + 1e-6 && fps < target * 0.83) { if ((stuckSecs += span) >= STUCK_S) giveUp(); } else stuckSecs = 0;
      if (rose && sinceRise < RISE_FAIL_S && target === riseTarget && fps < target * (span < 0.75 ? LOST_SHORT : LOST) && (cardMs === 0 && rest ? cpuMs < budget * 0.75 : card)) {
        hold = Math.min(hold * 3, RISE_HOLD_MAX_S); leave(pr, target);
        smoothFor = 0; sinceDrop = 0; sinceRise = 99; rose = false; if (rest) nearFor = 0;
        set(Math.max(min, prBeforeRise));
      } else if (!dropsOff && card && pr > min && (fps < target * 0.83 || nearFor > NEAR_S)) {
        if (pr >= max - 1e-6 && !fpsBeforeDrop) fpsBeforeDrop = fps;
        if (rose) { hold = Math.min(hold * 2, RISE_HOLD_MAX_S); leave(pr, target); }
        set(Math.max(min, pr - (told ? Math.min(0.4, Math.max(0.1, pr * (1 - Math.sqrt(budget * CARD_FITS / cardMs)))) : 0.15)));
        nearFor = 0; smoothFor = 0; sinceDrop = 0; sinceRise = 99; rose = false;
      } else if (fps > target * 0.975 && pr < max - 1e-6) {
        smoothFor += span;
        const to = pr + 0.1 > max - 1e-6 ? max : pr + 0.1;
        if (smoothFor > 8 && sinceDrop > hold && (!locked || no60 > 0) && !(told && cardMs * (1 + 0.1 / pr) ** 2 > budget * 1.1) && !resting(to, target)) { prBeforeRise = pr; set(to); smoothFor = 0; sinceRise = 0; riseTarget = target; rose = true; rises++; }
      } else smoothFor = 0;
    },
  };
}

/**
 * Is a window spoilt by a long frame on the main thread (streaming, a program that compiles)? Where the card's time is told: 50 ms. Where it is not, the
 * main thread may wait that long for the card in every frame: there a hitch is a frame that stands out from the others of its window as well.
 */
export const hitched = (longest, mean, told) => longest > 50 && (told || longest > 2 * mean);

/**
 * A new size waits for the next drawing. A canvas that changes its size is empty: done after a frame was drawn (that is where step() judges),
 * the frame the player gets to see was an empty one, once per change. set(v): remember it; flush(): right before drawing.
 */
export function beforeDrawing(apply) {
  let next = null;
  return { set(v) { next = v; }, flush() { if (next === null) return; const v = next; next = null; apply(v); } };
}

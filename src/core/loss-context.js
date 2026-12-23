// What happened in the ten seconds before the browser took the page's graphics context away, and whether the flight came
// back (telemetry `gfx` ev=lost / ev=back, CONTRACTS-SF.md §11; src/core/gpu-guard.js feeds it). Coarse values only.
const WINDOW_MS = 10000, SLOT_MS = 2000, SLOTS = WINDOW_MS / SLOT_MS;
/** Bits of `wb`: the page was in the background, its size or orientation changed, the quality, the pixel ratio. */
export const LOSS_BITS = { hidden: 1, size: 2, quality: 4, pixels: 8 };
const KINDS = Object.keys(LOSS_BITS);
const floorOf = (v, steps) => { let r = 0; for (const s of steps) if (v >= s) r = s; return r; };
export const bucketUpload = (mb) => floorOf(mb, [10, 50, 200]);        // MB: 0, 10+, 50+, 200+
export const bucketPrograms = (n) => floorOf(n, [1, 5, 20]);          // shader programs: 0, 1+, 5+, 20+
export const bucketHidden = (s) => floorOf(s, [10, 60, 600]);         // s
export const bucketStall = (s) => floorOf(s, [2, 5, 12]);              // s
export const bucketBack = (s) => floorOf(s, [2, 5, 10, 20, 60, 300]);  // s

/**
 * Where the game was (`wl`): menu | world, aircraft, warm (loading: perf-telemetry.js loadPhase) | first (under ten
 * seconds of flight) | swap (the full aircraft model is replacing the stand-in) | fly.
 */
export function lossPhase(state, loading = '', now = performance.now()) {
  if (!state.readyAt) return state.t0 ? loading || 'load' : 'menu';
  return state.upgrade ? 'swap' : now - state.readyAt < WINDOW_MS ? 'first' : 'fly';
}

/** Long side of the screens of the iPad families (points): enough to tell a small tablet from one with plenty of memory. */
const IPAD_SCREENS = [1024, 1080, 1112, 1133, 1180, 1194, 1210, 1366, 1376];
/**
 * iPhones and iPads: the class of Safari (`sv`: "27.2"; "old" before 18, "c" another browser, "w" a page inside an app) and on an iPad
 * the family of its screen (`sf`, 0: another size). Losses cluster by them (28 days: 9 % of the 11-inch iPads' pages, 0.4 % of the Pros').
 */
export function lossDevice({ os = '', ua = '', screenW = 0, screenH = 0 } = {}) {
  if (os !== 'ios' && os !== 'ipados') return {};
  const v = /Version\/(\d+)\.(\d+)/.exec(ua), long = Math.max(screenW, screenH);
  return { sv: /CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(ua) ? 'c' : !v ? 'w' : +v[1] < 18 ? 'old' : `${+v[1]}.${+v[2]}`,
    sf: os === 'ipados' ? (IPAD_SCREENS.includes(long) ? long : 0) : undefined };
}

/**
 * Did the browser's whole graphics process go (`gp` 1: it crashed, or the system closed it for its memory), or only the game's context
 * (0)? The process keeps the 2D canvases too, and a new one starts them empty (checked in WebKit and Chromium): one painted pixel
 * tells. Ask once the context is back; before that the answer waits for the new process.
 */
export function createProcessWitness(doc = typeof document === 'undefined' ? null : document) {
  let g = null;
  try { const c = doc.createElement('canvas'); c.width = c.height = 1; g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); } catch { g = null; }
  return () => { try { return g ? (g.getImageData(0, 0, 1, 1).data[3] ? 0 : 1) : undefined; } catch { return undefined; } };
}

/**
 * Safari ends its graphics process, and every context with it, when a page has waited 15 s for an answer (WebKit: gpuProcessTimeoutDuration):
 * a slow or busy card, not a full one. The page stands still all that time, so a clock of its own shows it.
 */
const STALLED_S = 12, BEAT_MS = 1000;

export function createLossContext(now = () => performance.now()) {
  const at = { hidden: -Infinity, size: -Infinity, quality: -Infinity, pixels: -Infinity };
  // (numbers of every refresh in a typed array: no allocation)
  const D = new Float64Array(2 * SLOTS + 3), ALLOC = 2 * SLOTS, SLOT = ALLOC + 1, PROGRAMS = ALLOC + 2;   // [0, SLOTS) bytes, [SLOTS, 2 · SLOTS) programs
  D[ALLOC] = -1;
  let hiddenSince = -1, hiddenFor = 0;
  let width = 0, height = 0, ratio = 0, quality = '';
  let beatAt = -1, stoodAt = -Infinity, stoodFor = 0;
  const standstill = () => { const t = now(); if (beatAt < 0) return 0; return Math.max((t - beatAt - BEAT_MS) / 1000, t - stoodAt < 5000 ? stoodFor : 0); };
  function turn() {   // the slots of the ring that have passed since the last call start empty
    const s = Math.floor(now() / SLOT_MS);
    if (s - D[SLOT] >= SLOTS) D.fill(0, 0, ALLOC); else for (let k = D[SLOT] + 1; k <= s; k++) D[k % SLOTS] = D[SLOTS + k % SLOTS] = 0;
    D[SLOT] = s;
    return s % SLOTS;
  }
  return {
    note(kind) { at[kind] = now(); },
    visibility(hidden) {
      if (hidden) { if (hiddenSince < 0) hiddenSince = now(); } else if (hiddenSince >= 0) { hiddenFor = (now() - hiddenSince) / 1000; hiddenSince = -1; at.hidden = now(); if (beatAt >= 0) beatAt = now(); }   // (its clock slept too)
    },
    /** Once a second (BEAT_MS), also while loading: a late call tells how long the page stood still. */
    beat() { const t = now(), late = (t - beatAt - BEAT_MS) / 1000; if (beatAt >= 0 && late > 1.5) { stoodAt = t; stoodFor = late; } beatAt = t; },
    /** The page stood still just now for as long as Safari waits for its graphics process. */
    stalled() { return standstill() >= STALLED_S; },
    /** The page is in the background, or came back less than ten seconds ago. */
    behind() { return hiddenSince >= 0 || now() - at.hidden < WINDOW_MS; },
    /** Every refresh: bytes held on the card, size of the drawing buffer, pixel ratio, preset, shader programs. */
    frame(bytes, w, h, pr, q, programs = 0) {
      const k = turn();
      if (D[ALLOC] >= 0 && bytes > D[ALLOC]) D[k] += bytes - D[ALLOC];
      if (D[ALLOC] >= 0 && programs > D[PROGRAMS]) D[SLOTS + k] += programs - D[PROGRAMS];
      D[ALLOC] = bytes;
      D[PROGRAMS] = programs;
      if (width && pr !== ratio) at.pixels = now(); else if (width && (w !== width || h !== height)) at.size = now();
      if (quality && q !== quality) at.quality = now();
      width = w; height = h; ratio = pr; quality = q;
    },
    /** Fields of the `lost` beacon: wb bits, wh seconds in the background, wu MB newly put on the card, wp new shader programs, ws seconds the page stood still. */
    fields() {
      const t = now(), behind = hiddenSince >= 0;
      let bits = 0;
      for (const k of KINDS) if (t - at[k] < WINDOW_MS || (k === 'hidden' && behind)) bits |= LOSS_BITS[k];
      turn();
      let up = 0, programs = 0;
      for (let k = 0; k < SLOTS; k++) { up += D[k]; programs += D[SLOTS + k]; }
      return { wb: bits, wh: bits & LOSS_BITS.hidden ? bucketHidden(behind ? (t - hiddenSince) / 1000 : hiddenFor) : undefined, wu: bucketUpload(up / 1048576), wp: bucketPrograms(programs), ws: behind ? undefined : bucketStall(standstill()) };
    },
  };
}

// the loss is written down for the page that the guard loads next in the same tab
const KEY = 'gokyuzu.loss', FORGET_MS = 30 * 60000;
// (sessionStorage is read inside the try: with site data blocked the getter itself throws, and as a default parameter
// that stopped the whole game before its first line)
export function rememberLoss(store = null, date = Date.now()) { try { (store || sessionStorage).setItem(KEY, String(date)); } catch { /* storage blocked */ } }
/** Seconds since the last loss written down in this tab, left where it is (the start gate asks before the guard does); -1 when there was none. */
export function sinceLoss(store = null, date = Date.now()) {
  try { const t = Number((store || sessionStorage).getItem(KEY)); return t && date >= t && date - t < FORGET_MS ? (date - t) / 1000 : -1; } catch { return -1; }
}
/** Seconds since the loss this page recovers from, once; -1 when there was none. */
export function recoveredAfter(store = null, date = Date.now()) {
  try {
    store = store || sessionStorage;
    const t = Number(store.getItem(KEY));
    if (!t) return -1;
    store.removeItem(KEY);
    return date >= t && date - t < FORGET_MS ? (date - t) / 1000 : -1;
  } catch { return -1; }
}

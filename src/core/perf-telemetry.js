// Performance telemetry (CONTRACTS-SF.md §11, "Performance fields"): what the anonymous beacons need to optimise CPU / GPU
// load per device class and to plan the WebGPU renderer. Exists only where the statistics are on (telemetry.js
// telemetryEnabled(): not localhost unless ?telemetry=1, not ?telemetry=0, not under Do Not Track / Global Privacy
// Control); ?perftel=0 switches only this probe off (A/B of its cost). Otherwise main.js talks to a no-op object.
//
// Per drawn frame (main.js frame(), after the render): frame interval, simulate / render-submit ms, draw calls,
// triangles, programs, GPU-memory upload delta, pixel-ratio changes, GPU ms from EXT_disjoint_timer_query_webgl2 on 1
// frame in 31 (odd: the far shadow cascade is drawn every second frame, environment-shadows.js), polled on later frames,
// never waited for. No allocation per frame: fixed typed-array grids and scalar counters.
// Beacons: fields on the per-minute `hb` (fixed-grid histograms, additive: the report sums them and interpolates
// percentiles), `pl` once per page 35 s after its first flight frame (load stages, first-30-s hitches, battery), `dev` once
// per page after loading (WebGPU adapter / features, WebGL capabilities, coarse device facts). Every value is bucketed:
// no raw strings beyond the GPU label `open` already carries, no limits, no screen size.
import { warmSpeed, measureSpeed, speedClass } from './cpu-class.js';
import { PLACES, placeOf } from './place-kind.js';

// ---- fixed grids (upper bounds; the last bin is everything above). The report (tools/analytics/report.py) has the
// same edges: change both together.
export const FRAME_EDGES = [8, 12, 17, 20, 25, 30, 34, 40, 50, 67, 100, 150, 250, 500];   // frame interval ms (15 bins)
export const CPU_EDGES = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 25, 33, 50, 100];               // sim / render / GPU ms (14 bins)
export const RATIO_EDGES = [1.35, 1.75, 2.5, 4];   // interval / target interval (5 bins; 1.35: 144 Hz pacing's 20.8 / 16.7 ms = 1.25 stays on time)
const LONG_MS = 50, LONG2_MS = 100, GPU_PERIOD = 31, FIRST_S = 30, PL_AFTER_MS = 35000;
const FREEZE_MS = 1000, FREEZE_MAX_MS = 60000;   // a longer gap is a sleeping computer, not a frozen page
const LOW_M = 600;                               // scene grid: near the ground / high (m above it)
/** Causes of a flight frame ≥ 50 ms (`jc`, in this order; the first three are the old ones, new ones only at the end). gap:
 * the time between the loop's end and the next frame, in browsers without Long Tasks (Safari, Firefox), which cannot tell task from gpu. */
export const CAUSES = ['compile', 'upload', 'unknown', 'sim', 'render', 'task', 'gpu', 'gap'];
/** Parts of the simulate time (`pm` / `p9` / `jp`): flight model; terrain, city, sky; cockpit displays; HUD, map, sound; the rest. */
export const PARTS = ['physics', 'world', 'panels', 'ui', 'rest'];
const PLACE_MS = 1000;                           // how often the place under the aircraft is asked for
/** Scenes of the frame counts (`sc` / `sl`): outside view on the ground, below 600 m, above; cockpit on the ground, airborne. */
export const SCENES = ['ground', 'low', 'high', 'deckGround', 'deckAir'];
export const INPUT_EDGES = [200, 500];           // input → next picture, ms, of the ones over 100 ms (3 bins)
/** Longest freeze as 1 / 2 / 5 / 10 (s, floor). */
export const bucketFreeze = (ms) => (ms >= 10000 ? 10 : ms >= 5000 ? 5 : ms >= 2000 ? 2 : 1);
/** Downloaded MB of a load: whole MB below 10, steps of 5 above (0 = everything came from the cache). */
export const bucketMB = (bytes) => { const mb = bytes / 1048576; return mb < 10 ? Math.round(mb) : Math.round(mb / 5) * 5; };

/** Index of the bin of `v` on `edges` (bins: ≤ edges[0], …, > last edge). */
export function gridIndex(edges, v) {
  let i = 0;
  const n = edges.length;
  while (i < n && v > edges[i]) i++;
  return i;
}
/** Grid counts as a short string: dot-separated, trailing zero bins left out ('' when empty). */
export function encodeGrid(counts) {
  let end = counts.length;
  while (end > 0 && counts[end - 1] === 0) end--;
  let s = '';
  for (let i = 0; i < end; i++) s += (i ? '.' : '') + counts[i];
  return s;
}
export function decodeGrid(s, bins) {
  const out = new Array(bins).fill(0);
  String(s || '').split('.').forEach((x, i) => { if (i < bins && /^\d+$/.test(x)) out[i] = +x; });
  return out;
}
/** Percentile (0–1) of grid counts, linear inside the bin (first bin from 0, the open last bin reports its lower edge). */
export function gridQuantile(counts, edges, p) {
  let total = 0;
  for (const c of counts) total += c;
  if (!total) return null;
  const want = p * total;
  let acc = 0;
  for (let i = 0; i < counts.length; i++) {
    if (acc + counts[i] >= want && counts[i] > 0) {
      if (i >= edges.length) return edges[edges.length - 1];
      const lo = i ? edges[i - 1] : 0, hi = edges[i];
      return lo + (hi - lo) * ((want - acc) / counts[i]);
    }
    acc += counts[i];
  }
  return edges[edges.length - 1];
}

// ---- buckets (anonymity: coarse values only)
export const bucketCores = (n) => (!(n > 0) ? undefined : n <= 2 ? '2' : n <= 4 ? '4' : n <= 8 ? '8' : '9+');
export const bucketMemory = (gb) => (!(gb > 0) ? undefined : gb <= 2 ? '2' : gb < 8 ? '4' : '8');
export const bucketDownlink = (mbps) => (!(mbps >= 0) ? undefined : mbps < 1 ? '<1' : mbps < 10 ? '1-10' : '10+');
export const bucketBattery = (level) => (!(level >= 0 && level <= 1) ? undefined : String(Math.min(75, Math.floor(level * 4) * 25)));
export const bucketTexture = (px) => (!(px > 0) ? undefined : px >= 16384 ? '16' : px >= 8192 ? '8' : '4');
export const megapixels = (w, h) => { const mp = (w * h) / 1e6; return !(mp > 0) ? undefined : mp <= 1 ? '1' : mp <= 2 ? '2' : mp <= 4 ? '4' : mp <= 8 ? '8' : '8+'; };   // coarse: with `pr` it must not give the window size
export const refreshHz = (vsyncMs) => {
  if (!(vsyncMs > 0)) return undefined;
  const hz = 1000 / vsyncMs;
  let best = 60;
  for (const r of [30, 48, 60, 75, 90, 100, 120, 144, 165, 240]) if (Math.abs(r - hz) < Math.abs(best - hz)) best = r;
  return best;
};
const VENDORS = new Set(['amd', 'nvidia', 'intel', 'apple', 'qualcomm', 'arm', 'imagination', 'microsoft', 'google', 'mesa', 'samsung', 'broadcom']);
/** WebGPU adapter vendor as one of a fixed list ('other' for anything else, '' when the browser hides it). */
export function vendorTag(v) {
  const s = String(v || '').toLowerCase().trim();
  return !s ? '' : VENDORS.has(s) ? s : 'other';
}
const ARCH_RE = /^(?:(?:gcn|rdna|gen|xe|xe2|xe3|adreno|mali|common|metal|apple|valhall|bifrost|midgard|turing|ampere|ada|lovelace|hopper|blackwell|pascal|maxwell|kepler|volta|swiftshader)(?:-[a-z0-9]{1,6})?)$/;
/** WebGPU adapter architecture as a known family name (else 'other'). */
export function archTag(a) {
  const s = String(a || '').toLowerCase().trim();
  return !s ? '' : ARCH_RE.test(s) ? s : 'other';
}
const FEATURES = [['timestamp-query', 't'], ['texture-compression-bc', 'b'], ['texture-compression-etc2', 'e'], ['texture-compression-astc', 'a'],
  ['shader-f16', 'h'], ['float32-filterable', 'f'], ['subgroups', 's'], ['dual-source-blending', 'd'], ['rg11b10ufloat-renderable', 'r']];
export function featureTags(features) {
  let s = '';
  if (features && typeof features.has === 'function') for (const [k, c] of FEATURES) if (features.has(k)) s += c;
  return s;
}
const GL_FORMATS = [['WEBGL_compressed_texture_s3tc', 'b'], ['EXT_texture_compression_bptc', 'p'], ['EXT_texture_compression_rgtc', 'r'],
  ['WEBGL_compressed_texture_etc', 'e'], ['WEBGL_compressed_texture_astc', 'a'], ['WEBGL_compressed_texture_pvrtc', 'v']];
export function compressedTags(extensions) {
  const set = new Set(extensions || []);
  let s = '';
  for (const [k, c] of GL_FORMATS) if (set.has(k) || set.has(`WEBKIT_${k}`)) s += c;
  return s;
}
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100, r10 = (x) => Math.round(x / 10) * 10;

// ---- GPU timer. Interface shared with the WebGPU timestamp-query implementation (src/core/node-backend.js, kind 'wg'):
// { kind, begin() → bool (a query started), end(), poll() → ms | -1 (nothing new), busy }
export function createGlTimer(gl) {
  const ext = gl && typeof gl.getExtension === 'function' ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  if (!ext || typeof gl.createQuery !== 'function') return null;
  let query = null, pending = false, open = false, polls = 0;
  return {
    kind: 'gl',
    get busy() { return pending || open; },
    begin() {
      if (pending || open) return false;
      polls = 0;
      try { if (!query) query = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, query); open = true; } catch { open = false; }
      return open;
    },
    end() { if (!open) return; try { gl.endQuery(ext.TIME_ELAPSED_EXT); pending = true; } catch { /* ignore */ } open = false; },
    poll() {
      if (!pending) return -1;
      try {
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          if (++polls > 120) { pending = false; gl.deleteQuery(query); query = null; }   // a result that never comes: start again
          return -1;
        }
        pending = false;
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
        return disjoint ? -1 : ns / 1e6;
      } catch { pending = false; return -1; }
    },
    reset() { pending = false; open = false; query = null; },   // after a context loss the query object is gone
  };
}

const NOOP = { enabled: false, frame() {}, carry() {}, lap() {}, gpuBegin() {}, gpuEnd() {}, mark() {}, minute() { return {}; }, loadFields() { return {}; }, deviceFields: async () => ({}), loadPhase: () => '', stats: null };
const MODE = { flight: 0, cruise: 1, parked: 2 };

/**
 * The probe. renderer: THREE.WebGLRenderer or WebGPURenderer; backend: src/core/renderer-backend.js (optional: without it
 * the WebGL renderer is read directly); state: main.js state (t0 = load start, readyAt, prewarmMs, quality, world);
 * meter: gpu-meter.js (allocation bytes); pacing: frame-pacing stats ({ target, vsync }). `send(type, data)` sends a beacon,
 * `onMinute(fn)` registers the hb fields (telemetry.js). force: the unit tests (no DOM).
 */
export function createPerfProbe({ renderer, backend = null, state = {}, meter = null, pacing = null, enabled = true, send = null, onMinute = null, now = () => performance.now() } = {}) {
  if (!enabled || !renderer) return NOOP;
  const gl = backend ? backend.gl() : renderer.getContext ? renderer.getContext() : null;   // (null on WebGPU)
  let timer = null;
  try { timer = backend ? backend.createGpuTimer(createGlTimer) : createGlTimer(gl); } catch { timer = null; }
  const NF = FRAME_EDGES.length + 1, NC = CPU_EDGES.length + 1, NR = RATIO_EDGES.length + 1;
  const fh = new Uint32Array(NF), fr = new Uint32Array(NR), hs = new Uint32Array(NC), hr = new Uint32Array(NC), hg = new Uint32Array(NC);
  const md = new Float64Array(3), jc = new Uint32Array(CAUSES.length), il = new Uint32Array(INPUT_EDGES.length + 1);
  const sc = new Uint32Array(SCENES.length), sl = new Uint32Array(SCENES.length);   // flight frames / late ones by scene
  const pf = new Uint32Array(PLACES.length), pj = new Uint32Array(PLACES.length);   // flight frames / those ≥ 50 ms by place
  const NP = PARTS.length, part = new Float64Array(NP), partSum = new Float64Array(NP), partGrid = new Uint32Array(NP * NC), jp = new Uint32Array(NP);
  // fractional / large running values live in a Float64Array: a double kept in a closure variable is boxed on every
  // write in V8 (a heap number per frame); small integer counters stay variables (Smis, no allocation)
  const D = new Float64Array(22);
  const SUM_SIM = 0, SUM_REN = 1, CALLS = 2, TRIS = 3, UB = 4, LAST_TS = 5, LAST_PR = 6, LAST_ALLOC = 7, PREV_CPU = 8, FIRST_AT = 9, M30 = 10,
    PREV_SIM = 11, PREV_REN = 12, LOCK = 13, PR_MIN = 14, FZ_MAX = 15, P_FROM = 16, P_TO = 17, P_LOOP = 18, PREV_END = 19, LAP = 20, PLACE_AT = 21;
  D[LAST_PR] = -1; D[LAST_ALLOC] = -1; D[PR_MIN] = 99;
  let j50 = 0, j100 = 0, gb = 0, nCpu = 0, nSim = 0, nInfo = 0, prc = 0, fz = 0;
  let lastMode = -1, prevCompile = false, prevUpload = false, lastPrograms = -1, prevPart = NP - 1, place = PLACES.length - 1;
  let gpuN = 0, gpuOn = false, minutePrograms = -1;
  // first 30 s of the flight and load stages
  let p0 = -1, h30 = 0, pg = -1;
  const marks = { world: 0, aircraft: 0 };
  let plSent = false, devSent = false, battery = null, speed;
  const press = new Uint32Array(4);   // nominal, fair, serious, critical updates since the last hb
  const PRESS = { nominal: 0, fair: 1, serious: 2, critical: 3 };

  if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
    try { navigator.getBattery().then((b) => { battery = b; }, () => {}); } catch { /* ignore */ }
  }
  if (typeof PressureObserver === 'function') {
    try {
      // eslint-disable-next-line no-undef
      const po = new PressureObserver((records) => { for (const r of records) { const i = PRESS[r.state]; if (i !== undefined) press[i]++; } });
      const p = po.observe('cpu', { sampleInterval: 2000 });
      if (p && p.catch) p.catch(() => {});
    } catch { /* not allowed (permissions policy) */ }
  }
  // Long tasks (Chromium): work outside the frame loop (garbage collection, workers' messages, decode callbacks, the browser's
  // own). Their entries arrive after the frame they delayed, so an unexplained long frame waits for the next one (settle()).
  const TASKS = 8, tasks = new Float64Array(TASKS * 2);
  let taskAt = 0, hasTasks = false, pending = false;
  const observe = (type, options, each) => {
    try {
      if (typeof PerformanceObserver !== 'function' || !(PerformanceObserver.supportedEntryTypes || []).includes(type)) return false;
      new PerformanceObserver((list) => { for (const e of list.getEntries()) each(e); }).observe({ type, ...options });
      return true;
    } catch { return false; }
  };
  const addTask = (from, ms) => { tasks[taskAt] = from; tasks[taskAt + 1] = from + ms; taskAt = (taskAt + 2) % tasks.length; };
  hasTasks = observe('longtask', {}, (e) => addTask(e.startTime, e.duration));
  // a key or button in flight whose first picture came late (Event Timing: from the press to the next frame on the screen)
  observe('event', { durationThreshold: 104 }, (e) => {
    if ((e.name === 'keydown' || e.name === 'pointerdown') && state.readyAt && !state.paused) il[gridIndex(INPUT_EDGES, e.duration)]++;
  });
  /** The waiting long frame: long tasks beyond the loop's own work, or nothing on the main thread (GPU / compositor). */
  function settle() {
    if (!pending) return;
    pending = false;
    let busy = 0;
    for (let i = 0; i < tasks.length; i += 2) busy += Math.max(0, Math.min(tasks[i + 1], D[P_TO]) - Math.max(tasks[i], D[P_FROM]));
    jc[busy - D[P_LOOP] > 0.4 * (D[P_TO] - D[P_FROM]) ? 5 : 6]++;
  }
  function scene() {
    const v = state.view, deck = !!state.cameraRig && state.cameraRig.view === 'cockpit';
    if (!v || v.onGround) return deck ? 3 : 0;
    return deck ? 4 : v.agl < LOW_M ? 1 : 2;
  }

  /** Where the simulate time goes: lap(k) gives the time since the last lap to part k; lap(-1) starts a step (steps without a
   *  drawn frame, behind the loading screen or the big map, must not end up in the next frame). */
  function lap(k) {
    const t = now();
    if (k >= 0) part[k] += t - D[LAP]; else part.fill(0);
    D[LAP] = t;
  }
  /** The simulated frame's parts into the minute's figures; what no lap covers is the rest. The largest is kept for a long frame. */
  function countParts(sim) {
    let left = sim, most = 0;
    for (let k = 0; k < NP; k++) {
      const ms = k < NP - 1 ? part[k] : Math.max(0, left);
      left -= ms;
      partSum[k] += ms;
      partGrid[k * NC + gridIndex(CPU_EDGES, ms)]++;
      if (ms > most) { most = ms; prevPart = k; }
    }
  }
  function placeNow(ts) {
    const v = state.view, w = state.world;
    if (ts - D[PLACE_AT] < PLACE_MS || !v || !v.position || !w) return;
    D[PLACE_AT] = ts;
    try { place = placeOf(w, v.position.x, v.position.z, v.onGround ? 0 : v.agl); } catch { /* a world without the queries */ }
  }

  // rAF stops while the tab is hidden: the interval across a hidden period is not a frame
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { D[LAST_TS] = 0; });
  if (renderer.domElement && renderer.domElement.addEventListener) {
    renderer.domElement.addEventListener('webglcontextlost', () => { if (timer) timer.reset(); gpuOn = false; }, false);
  }

  // (node path: shader modules, vertex and fragment counted apart: renderer-backend.js; only its changes are used)
  function programs() { if (backend) return backend.programCount(); const p = renderer.info && renderer.info.programs; return p ? p.length : 0; }

  /**
   * One drawn frame after the flight became ready; mode = the pacer's mode; t0 / tr / te = frame start, render start,
   * render end; stepped = a simulation step ran this frame (draw-only frames have no simulate time).
   */
  function frame(ts, mode, t0, tr, te, stepped = true, panelMs = 0) {
    const mi = MODE[mode];
    settle();
    if (mi === undefined) { D[LAST_TS] = 0; part.fill(0); return; }
    if (timer && timer.busy && !gpuOn) {
      const g = timer.poll();
      if (g >= 0) hg[gridIndex(CPU_EDGES, g)]++;
    }
    if (mi === 0) {   // main-thread and draw statistics of flight frames only (cruise / parked draw other pictures, slower)
      const sim = tr - t0 + panelMs, ren = te - tr;
      if (stepped) { hs[gridIndex(CPU_EDGES, sim)]++; nSim++; D[SUM_SIM] += sim; part[2] += panelMs; }
      hr[gridIndex(CPU_EDGES, ren)]++; nCpu++; D[SUM_REN] += ren;
      const ri = renderer.info && renderer.info.render;
      if (ri) { D[CALLS] += backend ? backend.drawCalls() : ri.calls; D[TRIS] += ri.triangles; nInfo++; }
    }
    const np = programs();
    const compiled = lastPrograms >= 0 && np > lastPrograms;
    lastPrograms = np;
    let uploaded = false;
    if (meter && meter.stats) {
      const a = meter.stats.textures + meter.stats.buffers;
      const last = D[LAST_ALLOC];
      if (last >= 0 && a > last) { D[UB] += a - last; uploaded = a - last > 1048576; }
      D[LAST_ALLOC] = a;
    }
    const pr = renderer.getPixelRatio();
    if (pr !== D[LAST_PR]) { if (D[LAST_PR] > 0) prc++; D[LAST_PR] = pr; }
    if (pr < D[PR_MIN]) D[PR_MIN] = pr;
    if (!D[FIRST_AT]) { D[FIRST_AT] = te; p0 = np; }
    const interval = mi === lastMode && D[LAST_TS] ? ts - D[LAST_TS] : 0;
    D[LAST_TS] = ts; lastMode = mi;
    if (interval > 0 && interval < 1000) {
      md[mi] += interval;
      const tgt = pacing && pacing.target > 0 ? 1000 / pacing.target : (pacing && pacing.vsync) || 16.7;
      if (mi === 0) {
        const si = scene();
        sc[si]++;
        placeNow(ts);
        pf[place]++;
        if (interval > RATIO_EDGES[0] * tgt) sl[si]++;
        if (pacing && pacing.locked30) D[LOCK] += interval;
        fh[gridIndex(FRAME_EDGES, interval)]++;
        if (interval >= LONG_MS) {
          j50++; pj[place]++;
          // the interval that ends now is mostly the previous frame's work
          const loop = D[PREV_CPU] + panelMs;
          if (prevCompile) jc[0]++;
          else if (prevUpload) jc[1]++;
          else if (D[PREV_CPU] >= 1e9) jc[2]++;   // (after the map: no frame before this one)
          else if (loop >= 0.5 * interval) {   // the loop's own work: its larger half
            if (D[PREV_SIM] + panelMs >= D[PREV_REN]) { jc[3]++; jp[panelMs > D[PREV_SIM] ? 2 : prevPart]++; } else jc[4]++;
          } else if (hasTasks) { pending = true; D[P_FROM] = ts - interval; D[P_TO] = ts; D[P_LOOP] = loop; }
          else jc[t0 - D[PREV_END] >= 0.5 * interval ? 7 : 2]++;
          if (interval >= LONG2_MS) j100++;
        }
      }
      if (mi <= 1) {
        fr[gridIndex(RATIO_EDGES, interval / tgt)]++;
        // late although the frame loop's own work was short: GPU / compositor bound, or main-thread work outside the
        // frame loop (GC, worker messages, decode callbacks): "not frame-loop bound"
        if (interval > 1.5 * tgt && D[PREV_CPU] + panelMs < 0.5 * tgt) gb++;
      }
      if (te - D[FIRST_AT] < FIRST_S * 1000) { if (mi === 0) { if (interval >= LONG_MS) h30++; if (interval > D[M30]) D[M30] = interval; } }
      else if (pg < 0) pg = np - p0;
    } else if (interval >= FREEZE_MS && interval < FREEZE_MAX_MS && mi === 0) {   // the page stood still (left out of every grid above)
      fz++;
      if (interval > D[FZ_MAX]) D[FZ_MAX] = interval;
    }
    if (mi === 0 && stepped) countParts(tr - t0 + panelMs);
    part.fill(0);
    D[PREV_CPU] = te - t0; D[PREV_SIM] = tr - t0; D[PREV_REN] = te - tr; D[PREV_END] = te; prevCompile = compiled; prevUpload = uploaded;
  }
  function gpuBegin(mode) {
    gpuOn = false;
    if (!timer || !state.readyAt || mode !== 'flight' || timer.busy) return;   // (flight frames only: hg is their GPU time)
    if (++gpuN % GPU_PERIOD) return;
    gpuOn = timer.begin();
  }
  function gpuEnd() { if (gpuOn) { timer.end(); gpuOn = false; } }
  function mark(stage) {
    if (!(stage in marks) || marks[stage]) return;
    marks[stage] = now();
    if (stage === 'world') warmSpeed(); else speed = speedClass(measureSpeed());   // (the browser compiles the work in between)
  }

  function streamingQueues() {
    const w = state.world;
    if (!w) return undefined;
    const ts = w.terrain && w.terrain.stats;
    const city = w.layers ? w.layers.find((l) => l && l.stats && 'trees' in l.stats) : null;
    const cs = city ? city.stats : null;
    const t = ts ? (ts.pending || 0) + (ts.inflight || 0) : '';
    const c = cs ? (cs.queued || 0) + (cs.active || 0) : '';
    return `${t}.${c}`;
  }
  /**
   * A refresh that only simulated at the flight rate (the big map open over the flight: nothing drawn): the next flight
   * frame's interval counts from here, so a hitch right after the map closes is measured, and the time under the map
   * is not (nothing happens when no flight interval is running).
   */
  function carry(ts) { part.fill(0); if (D[LAST_TS]) { D[LAST_TS] = ts; D[PREV_CPU] = 1e9; } }   // (gb: the frame before is not this one)
  /** hb fields of the minute (then the minute's counters start again). */
  function minute() {
    settle();
    const q = state.quality || {};
    const dof = (state.resolution && state.resolution.dropsOff ? 1 : 0) + (state.lighter ? 2 : 0);
    const out = {
      fh: encodeGrid(fh), fr: encodeGrid(fr), hs: encodeGrid(hs), hr: encodeGrid(hr), hg: encodeGrid(hg) || undefined,
      j50, j100, gb, jc: j50 ? encodeGrid(jc) : undefined,
      sm: nSim ? r2(D[SUM_SIM] / nSim) : undefined, rm: nCpu ? r2(D[SUM_REN] / nCpu) : undefined,
      dcl: nInfo ? Math.round(D[CALLS] / nInfo) : undefined, tri: nInfo ? Math.round(D[TRIS] / nInfo / 1000) : undefined,
      md: `${Math.round(md[0] / 1000)}.${Math.round(md[1] / 1000)}.${Math.round(md[2] / 1000)}`,
      q: q.id, sw: renderer.shadowMap && renderer.shadowMap.enabled ? 1 : 0, prc: prc || undefined,
      lk: md[0] > 0 && D[LOCK] > 0 ? Math.round(100 * D[LOCK] / md[0]) : undefined,
      prn: D[PR_MIN] < D[LAST_PR] - 0.005 ? r2(D[PR_MIN]) : undefined, dof: dof || undefined,
      fz: fz || undefined, fzm: fz ? bucketFreeze(D[FZ_MAX]) : undefined,
      sc: encodeGrid(sc) || undefined, sl: encodeGrid(sl) || undefined, il: encodeGrid(il) || undefined,
      pf: encodeGrid(pf) || undefined, pj: encodeGrid(pj) || undefined, jp: encodeGrid(jp) || undefined,
      // mean and 95th percentile of each part, in tenths of a ms
      pm: nSim ? Array.from(partSum, (x) => Math.round(10 * x / nSim)).join('.') : undefined,
      p9: nSim ? PARTS.map((_, k) => Math.round(10 * gridQuantile(partGrid.subarray(k * NC, (k + 1) * NC), CPU_EDGES, 0.95))).join('.') : undefined,
      hz: refreshHz(pacing && pacing.vsync), ub: Math.round(D[UB] / 1048576) || undefined,
    };
    try { out.mpx = gl ? megapixels(gl.drawingBufferWidth, gl.drawingBufferHeight) : megapixels(renderer.domElement.width, renderer.domElement.height); } catch { /* ignore */ }
    const np = programs();
    out.prg = np;
    if (minutePrograms >= 0 && np > minutePrograms) out.pc = np - minutePrograms;
    minutePrograms = np;
    const mem = renderer.info && renderer.info.memory;
    if (mem) { out.geo = mem.geometries; out.tx = mem.textures; }
    try {
      if (meter) {
        out.gm = r10(meter.bytes / 1048576);
        const { textures, buffers } = meter.stats;   // (the rest: what is drawn into, the canvas with it)
        out.gs = [textures, buffers, meter.bytes - textures - buffers].map((b) => r10(b / 1048576)).join('.');
      }
    } catch { /* ignore */ }
    if (typeof performance !== 'undefined' && performance.memory) out.hp = r10(performance.memory.usedJSHeapSize / 1048576);
    try { out.sq = streamingQueues(); } catch { /* ignore */ }
    if (press[0] + press[1] + press[2] + press[3]) out.cp = encodeGrid(press);
    fh.fill(0); fr.fill(0); hs.fill(0); hr.fill(0); hg.fill(0); md.fill(0); jc.fill(0); press.fill(0); sc.fill(0); sl.fill(0); il.fill(0);
    pf.fill(0); pj.fill(0); jp.fill(0); partSum.fill(0); partGrid.fill(0);
    j50 = j100 = gb = nCpu = nSim = nInfo = prc = fz = 0; D[LOCK] = D[FZ_MAX] = 0; D[PR_MIN] = 99; D[SUM_SIM] = D[SUM_REN] = D[CALLS] = D[TRIS] = D[UB] = 0;
    return out;
  }
  /** MB this page downloaded so far (its own resource timings: workers' requests are not in them). */
  function downloaded() {
    try {
      let bytes = 0;
      for (const type of ['navigation', 'resource']) for (const e of performance.getEntriesByType(type)) bytes += e.transferSize || 0;
      return bucketMB(bytes);
    } catch { return undefined; }
  }
  /** Loading stage a page is in (`ld`: left before its flight began). */
  function loadPhase() { return !marks.world ? 'world' : !marks.aircraft ? 'aircraft' : 'warm'; }
  /** pl fields: load stages (s), first-30-s hitches, programs, battery. */
  function loadFields() {
    const t0 = state.t0 || 0, s = (a, b) => (a && b && b >= a ? r1((b - a) / 1000) : undefined);
    const q = state.quality || {};
    const out = {
      js: r1(opened / 1000), mb: downloaded(),   // page opened → the game's script runs; MB from the network until now
      lw: s(t0, marks.world), la: s(marks.world, marks.aircraft), lp: state.prewarmMs >= 0 ? r1(state.prewarmMs / 1000) : undefined,
      lt: s(t0, D[FIRST_AT]), h30, m30: Math.round(D[M30]), pg: pg >= 0 ? pg : programs() - p0, p0, q: q.id, gk: timer ? timer.kind : 'none',
      te: state.encoder ? state.encoder() || undefined : undefined,   // the texture encoder (gpu-bc.js encoderReport)
      cpu: speed,   // how fast the main thread is, 1–5 (src/core/cpu-class.js)
    };
    if (battery) { out.bt = bucketBattery(battery.level); out.ch = battery.charging ? 1 : 0; }
    return out;
  }
  /** dev fields (async: the WebGPU adapter; requestDevice only on desktops, destroyed at once). */
  async function deviceFields() {
    const out = {};
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    if (!gl && backend) out.mt = bucketTexture(backend.maxTextureSize());   // (WebGPU: device limits, no GL extensions)
    else try {
      out.mt = bucketTexture(gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const ext = gl.getSupportedExtensions() || [];
      out.ct = compressedTags(ext);
      out.tq = ext.includes('EXT_disjoint_timer_query_webgl2') ? 1 : 0;
      out.psc = ext.includes('KHR_parallel_shader_compile') ? 1 : 0;
      out.cbf = ext.includes('EXT_color_buffer_float') ? 1 : 0;
      out.cc = ext.includes('EXT_clip_control') ? 1 : 0;
    } catch { /* lost context */ }
    out.hc = bucketCores(nav.hardwareConcurrency);
    out.dm = bucketMemory(nav.deviceMemory);
    const c = nav.connection;
    if (c) { out.net = /^(slow-2g|2g|3g|4g)$/.test(c.effectiveType) ? c.effectiveType : undefined; out.sd = c.saveData ? 1 : undefined; out.dl = bucketDownlink(c.downlink); }
    out.coi = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? 1 : undefined;
    out.pso = typeof PressureObserver === 'function' ? 1 : 0;
    out.gk = timer ? timer.kind : 'none';
    if (backend) Object.assign(out, backend.devFields());   // rb: renderer backend, dz: depth buffer mode (CONTRACTS-SF.md §11)
    const gpu = nav.gpu;
    out.wg = gpu ? 1 : 0;
    if (gpu) {
      const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
      try {
        let adapter = await within(gpu.requestAdapter(), 2000);   // (no powerPreference: must not wake a hybrid laptop's discrete GPU)
        if (!adapter) {
          adapter = await within(gpu.requestAdapter({ featureLevel: 'compatibility' }), 2000).catch(() => null);
          if (adapter) out.wfl = 1;
        }
        out.wa = adapter ? 1 : 0;
        if (adapter) {
          const info = adapter.info || {};
          out.wv = vendorTag(info.vendor);
          out.war = archTag(info.architecture);
          if (adapter.isFallbackAdapter || info.isFallbackAdapter) out.wfb = 1;
          out.wf = featureTags(adapter.features);
          try { out.wcf = gpu.getPreferredCanvasFormat() === 'bgra8unorm' ? 'b' : 'r'; } catch { /* ignore */ }
          const cls = (state.quality && state.quality.deviceClass) || '';
          if (cls !== 'phone' && cls !== 'tablet') {   // a device costs memory: phones / tablets skip it
            const dp = adapter.requestDevice();
            try { const dev = await within(dp, 3000); out.wd = 1; dev.destroy(); } catch { out.wd = 0; dp.then((d) => d.destroy(), () => {}); }
          }
        }
      } catch { out.wa = 'e'; }
    }
    return out;
  }

  // beacons: pl 35 s after the page's first flight frame (or at pagehide if the flight was shorter); dev once after
  // loading: on the menu after 15 s, in a flight after pl (outside the first-30-s window pl measures)
  const opened = now();
  try { performance.setResourceTimingBufferSize(800); } catch { /* ignore */ }   // (250 would miss the end of a load)
  let tickTimer = 0;
  function tick() {
    const t = now();
    if (!plSent && D[FIRST_AT] && t - D[FIRST_AT] >= PL_AFTER_MS) { plSent = true; if (send) send('pl', loadFields()); }
    const idle = state.t0 ? plSent : t - opened > 15000;   // (not while the flight loads)
    if (!devSent && idle) {
      devSent = true;
      const run = () => deviceFields().then((d) => { if (send) send('dev', d); }, () => {});
      if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 5000 }); else setTimeout(run, 0);
    }
    if (plSent && devSent && tickTimer) clearInterval(tickTimer);
  }
  if (send && typeof setInterval === 'function') tickTimer = setInterval(tick, 5000);
  if (send && typeof addEventListener === 'function') addEventListener('pagehide', () => { if (!plSent && D[FIRST_AT]) { plSent = true; send('pl', loadFields()); } });
  if (onMinute) onMinute(() => (D[FIRST_AT] ? minute() : null));

  return { enabled: true, frame, carry, lap, gpuBegin, gpuEnd, mark, minute, loadFields, loadPhase, addTask, deviceFields, tick, get timer() { return timer; } };
}

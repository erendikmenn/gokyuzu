// What a flight frame takes on the graphics card (ms), measured with a timer query on one frame in SAMPLE_EVERY and read back on
// later frames. Used by the dynamic resolution (src/app/adaptive-resolution.js), the frame pacer and the statistics (perf-telemetry.js `hg`):
// WebGL allows one such query at a time, so they share this one. (SAMPLE_EVERY is odd: the far shadow cascade is drawn every second
// frame, environment-shadows.js.) `ms` is the mean of the last KEEP samples without the shortest and the longest, 0 while unknown: no
// extension (Safari, some drivers), or fewer than MIN_SAMPLES since the last forget(). It leaves out the browser's own work (compositing), and an
// integrated card that waits for the display runs slower, so a frame may well fit although `ms` is close to the budget; the reverse holds always.
export const SAMPLE_EVERY = 7, KEEP = 5, MIN_SAMPLES = 3, SILENT = 400;

// ---- GPU timer. Interface shared with the WebGPU timestamp-query implementation (src/core/node-backend.js, kind 'wg'):
// { kind, begin() → bool (a query started), end(), poll() → ms | -1 (nothing new), busy, reset() }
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

/** timer: createGlTimer / createWgpuTimer or null. begin() / end() around the draw of a flight frame, read() once per frame after it. */
export function createCardTime(timer) {
  const ring = new Float32Array(KEEP), sorted = new Float32Array(KEEP);
  let frames = 0, open = false, n = 0, ms = 0, stale = false, silent = 0;
  return {
    get kind() { return timer ? timer.kind : 'none'; },
    /** Does the browser tell? A timer that has not given a value for SILENT flight frames does not (a driver whose times are always disjoint), until it does. */
    get known() { return !!timer && silent < SILENT; },
    get ms() { return ms; },
    /** Samples taken so far and the newest one (the statistics count them). */
    count: 0, last: 0,
    /** true: no queries (the measuring tools use their own). */
    hold: false,
    begin() {
      if (!timer || this.hold) return;
      silent++;
      if (timer.busy || ++frames % SAMPLE_EVERY) return;
      open = timer.begin();
    },
    end() { if (open) { timer.end(); open = false; } },
    read() {
      if (!timer || open || !timer.busy) return;
      const g = timer.poll();
      if (!(g >= 0)) return;
      this.last = g; this.count++; silent = 0;
      if (stale) { stale = false; return; }   // (asked for before the change that made the old samples worthless)
      ring[n++ % KEEP] = g;
      const k = Math.min(n, KEEP);
      if (k < MIN_SAMPLES) return;
      sorted.fill(Infinity); sorted.set(k < KEEP ? ring.subarray(0, k) : ring); sorted.sort();
      let sum = 0; for (let i = 1; i < k - 1; i++) sum += sorted[i];
      ms = sum / (k - 2);
    },
    /** The picture's cost changed (resolution, preset): what was measured before says nothing about it. */
    forget() { n = 0; ms = 0; stale = !!timer && timer.busy; },
    lost() { if (timer) timer.reset(); open = false; this.forget(); },
  };
}

// Statistics of the paired A/B harness (tools/perf/ab.mjs): pure functions, no I/O, unit-tested by
// tests/perf-ab.test.mjs. The rule they implement was fixed before any data was collected (docs/perf/webgpu-port.md
// "Paired A/B measurements"):
//   - schedule: blocks of four runs, each ABBA or BAAB (seeded); the pairs of a block are its runs (1, 2) and (3, 4)
//   - exclusion: R1-R9 below, per run, per pose and per pair; a pair is dropped when either side is excluded
//   - estimate: paired differences d = B - A; the order-balanced mean (mean of the A-first pairs' mean and the B-first
//     pairs' mean: ABBA drift cancels again when exclusions leave the two orders unequal), a paired t-interval
//     (df = n - 1) as the interval, an exact sign-flip randomisation test on the mean; sign test, median and a seeded
//     percentile bootstrap are descriptive only (the bootstrap under-covers at n = 6-8)
//   - verdict: resolved / bounded null / inconclusive against the A/A floor of the same profile x pose x page

// ------------------------------------------------------------------------------------------ basics
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : null);
/** True median (the two middle values averaged for an even count). */
export function median(a) {
  const s = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Sample standard deviation (n - 1). */
export function sd(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}
/** Seeded PRNG (mulberry32): uniform [0, 1). */
export function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// two-sided 95 % Student t quantiles (t_{0.975, df}), df 1..30; beyond: the normal value with a small correction
const T975 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
export const t975 = (df) => (df < 1 ? null : df <= 30 ? T975[df - 1] : 1.96 + 2.4 / df);

/** Paired t-interval (95 %) of the mean of `d`: { mean, lo, hi, half, sd, n }. */
export function tInterval(d) {
  const n = d.length;
  if (n < 2) return { n, mean: n ? d[0] : null, lo: null, hi: null, half: null, sd: null };
  const m = mean(d), s = sd(d), h = t975(n - 1) * s / Math.sqrt(n);
  return { n, mean: m, lo: m - h, hi: m + h, half: h, sd: s };
}

/** Percentile bootstrap (95 %) of `stat` (default the mean), `reps` resamples from a seeded RNG: { lo, hi }. */
export function bootstrapCI(d, { reps = 10000, seed = 1, stat = mean, level = 0.95 } = {}) {
  const n = d.length;
  if (n < 2) return { lo: null, hi: null };
  const r = rng(seed), out = new Float64Array(reps), buf = new Array(n);
  for (let k = 0; k < reps; k++) {
    for (let i = 0; i < n; i++) buf[i] = d[Math.floor(r() * n)];
    out[k] = stat(buf);
  }
  out.sort();
  const a = (1 - level) / 2;
  return { lo: out[Math.floor(a * reps)], hi: out[Math.min(reps - 1, Math.ceil((1 - a) * reps) - 1)] };
}

const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return c; };
/** Exact two-sided sign test (zeros dropped): { pos, neg, n, p }. */
export function signTest(d) {
  const pos = d.filter((x) => x > 0).length, neg = d.filter((x) => x < 0).length, n = pos + neg;
  if (!n) return { pos, neg, n, p: 1 };
  const k = Math.min(pos, neg);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += choose(n, i);
  return { pos, neg, n, p: Math.min(1, 2 * tail / 2 ** n) };
}

/**
 * Sign-flip randomisation test of mean(d) = 0 (two-sided): exact over all 2^n sign patterns for n <= 16, else
 * `reps` seeded random patterns. p = share of patterns with |mean| >= the observed |mean| (the observed one included).
 */
export function signFlipTest(d, { reps = 20000, seed = 7 } = {}) {
  const n = d.length;
  if (!n) return { p: 1, exact: true };
  const obs = Math.abs(sum(d)) - 1e-12;
  if (n <= 16) {
    let hit = 0;
    const N = 1 << n;
    for (let m = 0; m < N; m++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += (m >> i) & 1 ? -d[i] : d[i];
      if (Math.abs(s) >= obs) hit++;
    }
    return { p: hit / N, exact: true };
  }
  const r = rng(seed);
  let hit = 1;
  for (let k = 0; k < reps; k++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += r() < 0.5 ? -d[i] : d[i];
    if (Math.abs(s) >= obs) hit++;
  }
  return { p: hit / (reps + 1), exact: false };
}

// ------------------------------------------------------------------------------------------ schedule
/**
 * Blocks of four runs, each 'ABBA' or 'BAAB' from a seeded RNG. Returns runs [{ idx = block * 4 + pos, block, pos, side,
 * order }] and
 * the pairs [{ block, pair, first, a: runIdx, b: runIdx }]: runs (1, 2) and (3, 4) of a block; `first` = the side
 * that ran first in the pair.
 */
export function schedule(blocks, seed, startBlock = 0) {
  const r = rng(seed);
  const runs = [], pairs = [];
  for (let b = 0; b < startBlock + blocks; b++) {
    const order = r() < 0.5 ? 'ABBA' : 'BAAB';   // (drawn for the skipped blocks too: extra blocks continue the sequence)
    if (b < startBlock) continue;
    const base = runs.length;
    [...order].forEach((side, pos) => runs.push({ idx: b * 4 + pos, block: b, pos, side, order }));   // (idx unique across extra blocks)
    for (const p of [0, 1]) {
      const x = runs[base + 2 * p], y = runs[base + 2 * p + 1];
      pairs.push({ block: b, pair: p, first: x.side, a: x.side === 'A' ? x.idx : y.idx, b: x.side === 'B' ? x.idx : y.idx });
    }
  }
  return { runs, pairs };
}

// ------------------------------------------------------------------------------------------ exclusion rule
/**
 * Thresholds of the pre-registered rule (frozen before the measurement window; docs/perf/webgpu-port.md "Paired A/B
 * measurements"). R2, R3, R7 (pair part) and R9 were revised after a discarded A/A pilot, from its covariates only.
 * Session medians are taken over all runs of the arm, before exclusions.
 */
export const RULE = {
  loopTol: 0.1,            // R2: every page-loop sample (absolute ms) within 10 % of the session median page-loop ms
  ratioMin: 3.4, ratioMax: 4.6,   // R2: run mean page-loop ms / session median unthrottled calibration (4x; scaled by cpu / 4)
  pairLoopTol: 0.05,       // R2: the two runs' mean page-loop ms within 5 %
  nodeLoopTol: 0.1,        // R3: the Node-side loop before / after the run within 10 % of its session median
  pairNodeLoopTol: 0.05,   // R3: the two runs' mean Node-side loop within 5 %
  gpuBusyBefore: 10,       // R4: GPU busy % before the run (after the quiet wait)
  gpuBusyAfter: 25,        // R4: GPU busy % after the browser closed (from pilot 4 on: not 3 samples in a row <= 25 % within 15 s)
  load1: 8,                // R5: 1-min load average before / after the run
  fpsTol: 0.02,            // R6: drawn fps within 2 % of the session median of the pose
  halvesTol: 0.1,          // R6: the window's two halves (primary metric) within 10 %
  worldRel: 0.2, worldAbs: 1,   // R7: world ms/s > 20 % AND > 1 ms/s off the session median
  pairWorldRel: 0.1,       // R7 pair (pooled-world comparisons only): the two runs' world ms/s > 10 % AND > 1 ms/s apart
  drawsTol: 0.01,          // R8: the pair's median main-pass draws within 1 %
  otherCores: 1.5,         // R9: background CPU during the window (cores: machine busy minus the harness's own tree)
  pairOtherCores: 0.5,     // R9: the two runs' background CPU for the pose within 0.5 cores
  foreignCores: 0.02,      // R10: CPU of any browser process outside the harness's tree during the window (cores)
  flyPosM: 300,            // fly scenario: end position within 300 m of the session median (per side)
  minPairs: 6,             // inconclusive below 6 valid pairs or with more than a third of the pairs excluded
  maxExcludedShare: 1 / 3,
};

const relOff = (x, ref) => (ref ? Math.abs(x / ref - 1) : 0);
/** Symmetric relative difference of a pair (larger / smaller - 1): the same whichever side is larger. */
const relSym = (x, y) => (x > 0 && y > 0 ? Math.max(x, y) / Math.min(x, y) - 1 : 0);
const nodeLoops = (run) => ['before', 'after'].map((k) => run.host && run.host[k] && run.host[k].nodeLoopMs).filter((x) => x != null);

/** Session medians the rule needs (over all runs, before exclusions). */
export function sessionMedians(runs) {
  return {
    calMedian: median(runs.map((r) => r.calBefore).filter(Boolean)),
    loopMedian: median(runs.flatMap((r) => (r.loops || []).map((l) => l.ms))),
    nodeLoopMedian: median(runs.flatMap(nodeLoops)),
  };
}

/**
 * Run-level reasons (R1-R5, the R9 quiet wait) of one run record (the JSONL line of tools/perf/ab.mjs).
 * ctx = { cpu (requested throttle), calMedian, loopMedian, nodeLoopMedian } (sessionMedians()).
 */
export function runReasons(run, ctx, R = RULE) {
  const out = [];
  if (run.error) out.push(`R1 failed: ${String(run.error).split('\n')[0].slice(0, 120)}`);
  if (run.pageErrors && run.pageErrors.length) out.push(`R1 page errors (${run.pageErrors.length})`);
  if (run.expectApi && run.backend && run.backend.api !== run.expectApi) out.push(`R1 backend ${run.backend.api} != ${run.expectApi}`);
  if (ctx.cpu > 1) {
    const loops = (run.loops || []).map((l) => l.ms);
    if (!loops.length) out.push('R2 no page-loop sample');
    const bad = loops.filter((ms) => ctx.loopMedian && relOff(ms, ctx.loopMedian) > R.loopTol);
    if (bad.length) out.push(`R2 page loop ${bad.map((x) => x.toFixed(0)).join(',')} ms vs session median ${ctx.loopMedian.toFixed(0)}`);
    const ratio = run.loopMs && ctx.calMedian ? run.loopMs / ctx.calMedian : null;
    const k = ctx.cpu / 4;
    if (ratio != null && (ratio < R.ratioMin * k || ratio > R.ratioMax * k)) out.push(`R2 throttle ${ratio.toFixed(2)}x (session calibration) outside ${(R.ratioMin * k).toFixed(1)}-${(R.ratioMax * k).toFixed(1)}x`);
  }
  for (const ms of nodeLoops(run)) if (ctx.nodeLoopMedian && relOff(ms, ctx.nodeLoopMedian) > R.nodeLoopTol) out.push(`R3 host loop ${ms.toFixed(1)} ms vs session median ${ctx.nodeLoopMedian.toFixed(1)}`);
  if (run.gpuBusyBefore != null && run.gpuBusyBefore > R.gpuBusyBefore) out.push(`R4 GPU busy ${run.gpuBusyBefore} % before`);
  if (run.gpuBusyAfterClose != null && run.gpuBusyAfterClose > R.gpuBusyAfter) out.push(`R4 GPU busy ${run.gpuBusyAfterClose} % after close`);
  for (const k of ['before', 'after']) {
    const h = run.host && run.host[k];
    if (!h) continue;
    if (h.load1 != null && h.load1 > R.load1) out.push(`R5 load ${h.load1} ${k}`);
    if (h.onAC === false) out.push(`R5 on battery ${k}`);
    if (h.lowPower) out.push(`R5 low-power mode ${k}`);
    if (h.thermalWarning) out.push(`R5 thermal / performance warning ${k}`);
    if (h.locked) out.push(`R5 screen locked ${k}`);
    if (h.displayOn === false) out.push(`R5 display asleep ${k}`);
  }
  if (run.cpuQuiet && run.cpuQuiet.quiet === false) out.push('R9 background CPU quiet wait timed out');
  // R10 from pilot 2 on (sessions recorded before it carry no foreignQuiet field and are judged without it)
  if (run.foreignQuiet && run.foreignQuiet.quiet === false) out.push('R10 foreign browser before run');
  return out;
}

/**
 * Pose-level reasons (R6, R7, R9, fly) of pose `p` of a run. `ctx` = { fpsMedian, worldMedian, posMedian, primary }
 * (session medians of that pose; world / position medians pooled or per side as the comparison says).
 */
export function poseReasons(p, ctx, R = RULE) {
  const out = [];
  if (!p) return ['R1 pose missing'];
  if (p.error) out.push(`R1 pose failed: ${String(p.error).slice(0, 80)}`);
  if (p.settled === false) out.push('R6 not settled');
  for (const k of ['quality', 'pr', 'canvas']) if (p.start && p.end && JSON.stringify(p.start[k]) !== JSON.stringify(p.end[k])) out.push(`R6 ${k} changed in the window`);
  if (ctx.fpsMedian && p.drawnFps != null && relOff(p.drawnFps, ctx.fpsMedian) > R.fpsTol) out.push(`R6 drawn fps ${p.drawnFps} vs ${ctx.fpsMedian}`);
  const h = p.halves && ctx.primary && p.halves[ctx.primary];
  if (h && h[0] != null && h[1] != null && relOff(h[1], h[0]) > R.halvesTol) out.push(`R6 halves ${h[0].toFixed(2)} / ${h[1].toFixed(2)}`);
  if (ctx.worldMedian != null && p.world != null) {
    const off = Math.abs(p.world - ctx.worldMedian);
    if (off > R.worldAbs && off > R.worldRel * ctx.worldMedian) out.push(`R7 world ${p.world.toFixed(1)} ms/s vs ${ctx.worldMedian.toFixed(1)}`);
  }
  const oc = p.host && p.host.otherCores;
  if (oc == null) out.push('R9 background CPU not measured');
  else if (oc > R.otherCores) out.push(`R9 background CPU ${oc.toFixed(2)} cores`);
  if (p.host && 'foreignBrowser' in p.host) {
    const fb = p.host.foreignBrowser;
    if (fb == null) out.push('R10 foreign browser CPU not measured');
    else if (fb > R.foreignCores) out.push(`R10 foreign browser in window ${fb.toFixed(3)} cores`);
  }
  if (p.fly) {
    if (p.fly.crashed) out.push('fly crashed');
    if (p.fly.ap === false) out.push('fly autopilot off');
    if (ctx.posMedian && p.fly.pos) {
      const dx = p.fly.pos[0] - ctx.posMedian[0], dz = p.fly.pos[2] - ctx.posMedian[2];
      if (Math.hypot(dx, dz) > R.flyPosM) out.push(`fly end ${Math.round(Math.hypot(dx, dz))} m off the median`);
    }
  }
  return out;
}

/** Pair-level reasons (the R2 / R3 / R7 / R9 pair parts, R8) of runs a, b at pose `pose`. */
export function pairReasons(a, b, pose, { cpu = 1, checkDraws = true, pairWorld = false } = {}, R = RULE) {
  const out = [];
  if (cpu > 1 && a.loopMs && b.loopMs && relSym(a.loopMs, b.loopMs) > R.pairLoopTol) out.push(`R2 pair page loop ${a.loopMs.toFixed(0)} / ${b.loopMs.toFixed(0)} ms`);
  const na = mean(nodeLoops(a)), nb = mean(nodeLoops(b));
  if (na && nb && relSym(na, nb) > R.pairNodeLoopTol) out.push(`R3 pair host loop ${na.toFixed(1)} / ${nb.toFixed(1)} ms`);
  const pa = a.poses && a.poses[pose], pb = b.poses && b.poses[pose];
  if (pa && pb) {
    if (checkDraws && pa.drawsMain && pb.drawsMain && relSym(pa.drawsMain, pb.drawsMain) > R.drawsTol) out.push(`R8 draws ${pa.drawsMain} / ${pb.drawsMain}`);
    if (pairWorld && pa.world != null && pb.world != null) {
      const off = Math.abs(pb.world - pa.world);
      if (off > R.worldAbs && off > R.pairWorldRel * Math.min(pa.world, pb.world)) out.push(`R7 pair world ${pa.world.toFixed(1)} / ${pb.world.toFixed(1)} ms/s`);
    }
    const oa = pa.host && pa.host.otherCores, ob = pb.host && pb.host.otherCores;
    if (oa != null && ob != null && Math.abs(oa - ob) > R.pairOtherCores) out.push(`R9 pair background CPU ${oa.toFixed(2)} / ${ob.toFixed(2)} cores`);
  }
  return out;
}

/** Element-wise median of [x, z] positions. */
const medPos = (list) => (list.length ? [median(list.map((p) => p[0])), 0, median(list.map((p) => p[2]))] : null);

/**
 * Apply the rule to a session. runs: JSONL records (with .idx, .side, .block, .order); pairs from schedule();
 * opts: { cpu, poses, primary, worldPerSide, checkDraws }. worldPerSide false = a pooled-world comparison (the same
 * world code on both sides): R7 uses the pooled median and its pair part applies. Returns per pose { pairs: [{ ...pair,
 * d, excluded, reasons }], valid: [d …], excluded share } and the per-run reasons.
 */
export function evaluate(runs, pairs, { cpu = 1, poses, primary = 'render', worldPerSide = false, checkDraws = true } = {}, R = RULE) {
  const byIdx = new Map(runs.map((r) => [r.idx, r]));
  const med = sessionMedians(runs);
  const runR = new Map(runs.map((r) => [r.idx, runReasons(r, { ...med, cpu }, R)]));
  const out = { ...med, runReasons: Object.fromEntries(runR), poses: {} };
  for (const pose of poses) {
    const ps = (side) => runs.filter((r) => (side == null || r.side === side) && r.poses && r.poses[pose]).map((r) => r.poses[pose]);
    // (drawn fps per side: a comparison may change the pacing; the check is scene stability within a side)
    const fpsMedian = { A: median(ps('A').map((p) => p.drawnFps)), B: median(ps('B').map((p) => p.drawnFps)) };
    const worldMed = { pooled: median(ps().map((p) => p.world)), A: median(ps('A').map((p) => p.world)), B: median(ps('B').map((p) => p.world)) };
    const posMed = { A: medPos(ps('A').filter((p) => p.fly && p.fly.pos).map((p) => p.fly.pos)), B: medPos(ps('B').filter((p) => p.fly && p.fly.pos).map((p) => p.fly.pos)) };
    const poseR = new Map(runs.map((r) => [r.idx, r.poses ? poseReasons(r.poses[pose], { fpsMedian: fpsMedian[r.side], worldMedian: worldPerSide ? worldMed[r.side] : worldMed.pooled, posMedian: posMed[r.side], primary }, R) : ['R1 no poses']]));
    const rows = pairs.map((p) => {
      const a = byIdx.get(p.a), b = byIdx.get(p.b);
      if (!a || !b) return { ...p, d: null, excluded: true, reasons: ['run missing'] };
      const reasons = [...runR.get(p.a).map((x) => `A: ${x}`), ...runR.get(p.b).map((x) => `B: ${x}`), ...poseR.get(p.a).map((x) => `A: ${x}`), ...poseR.get(p.b).map((x) => `B: ${x}`), ...pairReasons(a, b, pose, { cpu, checkDraws, pairWorld: !worldPerSide }, R)];
      const va = a.poses && a.poses[pose] && a.poses[pose][primary], vb = b.poses && b.poses[pose] && b.poses[pose][primary];
      const d = va != null && vb != null ? vb - va : null;
      if (d == null) reasons.push(`no ${primary} value`);
      return { ...p, va, vb, d, excluded: reasons.length > 0, reasons };
    });
    const valid = rows.filter((x) => !x.excluded);
    out.poses[pose] = { fpsMedian, worldMedian: worldMed, pairs: rows, valid: valid.map((x) => x.d), validFirst: valid.map((x) => x.first), excludedShare: rows.length ? (rows.length - valid.length) / rows.length : 0, counts: ruleCounts(rows) };
  }
  return out;
}

/** Excluded pairs per rule (R1 … R9, fly, other) over evaluated pair rows (a pair counts once per rule). */
export function ruleCounts(rows) {
  const c = {};
  for (const p of rows) {
    const keys = new Set(p.reasons.map((x) => { const m = /\b(R\d+)\b/.exec(x); return m ? m[1] : /fly/.test(x) ? 'fly' : 'other'; }));
    for (const k of keys) c[k] = (c[k] || 0) + 1;
  }
  return c;
}

// ------------------------------------------------------------------------------------------ session stop (operational)
/**
 * When a session stops itself (a paused window, not a data rule). Only machine-state reasons count: a reason is
 * `content` when it is R6, R7, R8, a fly reason or "no <primary> value" (scene variance, which a pause cannot cure;
 * extra blocks and the verdict rule handle it); every other reason (R1-R5, R9, R10) is machine-state. The session
 * pauses when, with at least `minPairs` complete pairs since the process started, more than `share` of the pose-pairs
 * (arm x pair x pose) are excluded by a machine-state reason; or more than `consecutive` runs in a row are excluded by
 * a machine-state reason of their own or of their pair at some pose; or `quietTimeouts` runs in a row timed out on
 * the background-CPU or foreign-browser (R10) wait. ab.mjs also stops after `foreignWaitMin` minutes of R10 waiting.
 * (Machine-state only and pose-pairs from w5-desk's three content-driven pauses on: operational, the verdict rule is
 * unchanged.)
 */
export const STOP = { share: 1 / 3, minPairs: 4, consecutive: 3, quietTimeouts: 3, foreignWaitMin: 15, content: /^(A: |B: )?(?:(?:R6|R7|R8|fly)\b|no \w+ value$)/ };

/** A machine-state reason (counts for the session stop), as opposed to a content one. */
export const machineReason = (r, S = STOP) => !S.content.test(r);

/**
 * Exclusion status of the runs of evaluated, complete pairs: Map idx -> true when a machine-state reason of the run
 * itself (run or pose level, "A: " / "B: ") or of its pair excludes it at some pose. `ev` = evaluate() over complete
 * pairs only.
 */
export function runStatus(ev, S = STOP) {
  const st = new Map();
  for (const p of Object.values(ev.poses)) for (const row of p.pairs) {
    for (const idx of [row.a, row.b]) if (!st.has(idx)) st.set(idx, false);
    for (const r of row.reasons) {
      if (!machineReason(r, S)) continue;
      if (r.startsWith('A: ')) st.set(row.a, true);
      else if (r.startsWith('B: ')) st.set(row.b, true);
      else { st.set(row.a, true); st.set(row.b, true); }
    }
  }
  return st;
}

/**
 * Pose-pair counts of evaluated, complete pairs: { posePairs, machineExcluded, cells: { pose: { complete, valid,
 * content } } } (content = excluded by content reasons only).
 */
export function posePairCount(ev, S = STOP) {
  const out = { posePairs: 0, machineExcluded: 0, cells: {} };
  for (const [pose, p] of Object.entries(ev.poses)) {
    const c = out.cells[pose] = { complete: 0, valid: 0, content: 0 };
    for (const row of p.pairs) {
      out.posePairs++; c.complete++;
      if (!row.excluded) { c.valid++; continue; }
      if (row.reasons.some((r) => machineReason(r, S))) out.machineExcluded++; else c.content++;
    }
  }
  return out;
}

/**
 * Stop decision. runs = [{ t, excluded, quietTimedOut }] in time order (excluded: machine-state, null while the run's
 * pair is not complete); pairs = { done, posePairs, machineExcluded } over all arms since the process started.
 * pairEnd: the last run completed a pair; the share and run-streak stops apply only then (a stop between the two runs
 * of a pair would leave a healthy first run to be paired after the pause). Returns { stop, why, rule }.
 */
export function stopCheck(runs, pairs, S = STOP, { pairEnd = true } = {}) {
  let q = 0;
  for (let i = runs.length - 1; i >= 0 && runs[i].quietTimedOut; i--) q++;
  if (q >= S.quietTimeouts) return { stop: true, rule: 'quiet', why: `${q} runs in a row with a timed-out background-CPU wait` };
  if (!pairEnd) return { stop: false, why: '' };
  const known = runs.filter((r) => r.excluded != null);
  let c = 0;
  for (let i = known.length - 1; i >= 0 && known[i].excluded; i--) c++;
  if (c > S.consecutive) return { stop: true, rule: 'streak', why: `${c} runs in a row excluded by machine-state reasons` };
  if (pairs.done >= S.minPairs && pairs.posePairs && pairs.machineExcluded / pairs.posePairs > S.share) return { stop: true, rule: 'share', why: `${pairs.machineExcluded} of ${pairs.posePairs} pose-pairs excluded by machine-state reasons (${Math.round(100 * pairs.machineExcluded / pairs.posePairs)} %)` };
  return { stop: false, why: '' };
}

// ------------------------------------------------------------------------------------------ estimate + verdict
/**
 * Summary of valid paired differences `d` (B - A) with the side that ran first in each pair (`first`).
 * estimate = order-balanced mean when both orders are present, else the plain mean.
 */
export function summarize(d, first = [], { seed = 1 } = {}) {
  const n = d.length;
  const af = d.filter((_, i) => first[i] === 'A'), bf = d.filter((_, i) => first[i] === 'B');
  const balanced = af.length && bf.length ? (mean(af) + mean(bf)) / 2 : mean(d);
  const t = tInterval(d);
  // the interval is centred on the balanced estimate; its width grows with the order imbalance: the balanced mean's
  // variance is s²/4 · (1/nA + 1/nB) against s²/n for the plain mean (factor 1 when balanced, 1.06 at 4/2, 1.15 at 6/2)
  const both = af.length > 0 && bf.length > 0;
  const k = both ? Math.sqrt(n * (1 / af.length + 1 / bf.length)) / 2 : 1;
  const half = t.half == null ? null : t.half * k;
  return {
    n, estimate: balanced, mean: t.mean, median: median(d), sd: t.sd,
    lo: half == null ? null : balanced - half, hi: half == null ? null : balanced + half, half,
    order: both ? { aFirst: mean(af), bFirst: mean(bf), nA: af.length, nB: bf.length, term: (mean(bf) - mean(af)) / 2 } : null,
    orderConfounded: n > 0 && !both,   // only one order survived the exclusions: drift and the effect cannot be separated
    signFlipP: signFlipTest(d).p, sign: signTest(d), bootstrap: bootstrapCI(d, { seed }),
  };
}

/** A/A floor: max(|lo|, |hi|) of the A/A interval (covers a side / port bias as well as the width). */
export const aaFloor = (s) => (s && s.lo != null ? Math.max(Math.abs(s.lo), Math.abs(s.hi)) : null);

/** Too few valid pairs (or too many excluded) for any verdict, A/A acceptance included. */
const tooFew = (s, total, R) => !s || s.n < R.minPairs || (total && (total - s.n) / total > R.maxExcludedShare);

/**
 * A/A acceptance: |estimate| <= bound and t half-width <= bound; 'inconclusive' with fewer than 6 valid pairs or more
 * than a third of the scheduled pairs (`total`) excluded.
 */
export function aaAccept(s, bound, total = null, R = RULE) {
  const ok = s && s.half != null && Math.abs(s.estimate) <= bound && s.half <= bound;
  return { ok: !!ok, inconclusive: !!tooFew(s, total, R), bound, n: s ? s.n : 0, estimate: s ? s.estimate : null, half: s ? s.half : null, ciExcludesZero: !!(s && s.lo != null && (s.lo > 0 || s.hi < 0)) };
}

/**
 * Verdict of a comparison cell. s = summarize(); floor = aaFloor() of the matching A/A cell (null: none measured);
 * total = number of scheduled pairs; unit = the metric's unit in the text. floorRequired: the comparison has an A/A
 * arm (its floor is null because that A/A is inconclusive), so a missing floor cannot confirm a resolved verdict.
 * Returns { kind: 'resolved' | 'bounded-null' | 'unresolved' | 'inconclusive', text }: 'unresolved' = the interval
 * excludes 0 but the sign-flip test or the A/A floor does not confirm it.
 */
export function verdict(s, floor, total, R = RULE, unit = 'ms', { floorRequired = false } = {}) {
  const f2 = (x) => (x == null ? '–' : (x >= 0 ? '+' : '') + x.toFixed(2));
  if (!s) return { kind: 'inconclusive', text: `inconclusive: 0 valid pairs of ${total || 0}` };
  const ci = `95 % CI ${f2(s.lo)}..${f2(s.hi)} ${unit}, n = ${s.n}${total ? `/${total}` : ''}, ${Math.max(s.sign.pos, s.sign.neg)}/${s.sign.n} same sign, sign-flip p = ${s.signFlipP.toFixed(3)}${s.orderConfounded ? ', one order only (order-confounded)' : ''}`;
  if (tooFew(s, total, R)) return { kind: 'inconclusive', text: `inconclusive: ${s.n} valid pairs of ${total || s.n} (${ci})` };
  const excludes0 = s.lo > 0 || s.hi < 0;
  if (excludes0 && s.signFlipP <= 0.05 && floor == null && floorRequired) return { kind: 'unresolved', text: `unresolved: ${f2(s.estimate)} ${unit} (${ci}; A/A inconclusive: no floor)` };
  if (excludes0 && s.signFlipP <= 0.05 && (floor == null || Math.abs(s.estimate) > floor)) return { kind: 'resolved', text: `resolved at ${f2(s.estimate)} ${unit} (${ci}${floor != null ? `, A/A floor ${floor.toFixed(2)}` : ', no A/A floor'})` };
  if (!excludes0) return { kind: 'bounded-null', text: `unresolved, bounded: |effect| < ${Math.max(Math.abs(s.lo), Math.abs(s.hi)).toFixed(2)} ${unit} (estimate ${f2(s.estimate)}, ${ci})` };
  return { kind: 'unresolved', text: `unresolved: ${f2(s.estimate)} ${unit} (${ci}; ${s.signFlipP > 0.05 ? 'sign-flip p > 0.05' : `|effect| <= A/A floor ${floor.toFixed(2)}`})` };
}

// ------------------------------------------------------------------------------------------ level-shift diagnostics
/** Pearson correlation of paired arrays (null when undefined). */
export function pearson(x, y) {
  const n = x.length;
  if (n < 3 || y.length !== n) return null;
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
/** Ranks with ties averaged (1-based). */
export function ranks(a) {
  const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
  const r = new Array(a.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
/** Spearman rank correlation (robust to outliers; null when undefined). */
export const spearman = (x, y) => (x.length < 3 ? null : pearson(ranks(x), ranks(y)));
/**
 * Covariate screen of a metric across runs: the metric minus its side median (so an A/B effect is not read as a
 * covariate), Spearman correlation with each covariate. rows: [{ side, y, cov: { name: value } }].
 */
export function covariateScreen(rows) {
  const ok = rows.filter((r) => r.y != null && Number.isFinite(r.y));
  const sideMed = {};
  for (const s of new Set(ok.map((r) => r.side))) sideMed[s] = median(ok.filter((r) => r.side === s).map((r) => r.y));
  const resid = ok.map((r) => r.y - sideMed[r.side]);
  const names = [...new Set(ok.flatMap((r) => Object.keys(r.cov)))];
  const out = {};
  for (const k of names) {
    const keep = ok.map((r, i) => [r.cov[k], resid[i]]).filter(([c]) => c != null && Number.isFinite(c));
    out[k] = { n: keep.length, rho: spearman(keep.map((p) => p[0]), keep.map((p) => p[1])) };
  }
  return { sideMedian: sideMed, residuals: resid, covariates: out };
}

/**
 * Sensitivity analysis only (never the verdict): least-squares fit d = a + b·x of the paired differences on a pair
 * covariate x (e.g. B's minus A's background CPU). Returns { slope, adjusted: a (the difference at x = 0), n }.
 */
export function olsAdjust(d, x) {
  const n = d.length;
  if (n < 3 || x.length !== n) return null;
  const mx = mean(x), md = mean(d);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (d[i] - md); sxx += (x[i] - mx) ** 2; }
  if (!sxx) return { slope: null, adjusted: md, n };
  const slope = sxy / sxx;
  return { slope, adjusted: md - slope * mx, n };
}

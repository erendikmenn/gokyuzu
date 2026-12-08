// Paired A/B harness statistics (tools/perf/ab-stats.mjs): median, t-interval, bootstrap, sign / sign-flip tests,
// the ABBA schedule, the pre-registered exclusion rule (R1-R9) and the verdict. Run: node tests/perf-ab.test.mjs
// (no browser).
const S = await import('../tools/perf/ab-stats.mjs');

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const near = (a, b, eps = 1e-9) => a != null && b != null && Math.abs(a - b) <= eps;

// basics
check('median: odd, even (middle two averaged, not the upper middle), unsorted, nulls dropped, empty',
  S.median([3, 1, 2]) === 2 && S.median([1, 2, 3, 10]) === 2.5 && S.median([4, 1, 3, 2]) === 2.5 && S.median([null, 5, 1]) === 3 && S.median([]) === null);
check('mean / sample sd', near(S.mean([1, 2, 3, 4]), 2.5) && near(S.sd([2, 4, 4, 4, 5, 5, 7, 9]), Math.sqrt(32 / 7)) && S.sd([1]) === null);
{
  const a = S.rng(42), b = S.rng(42), c = S.rng(43);
  const xa = [a(), a(), a()], xb = [b(), b(), b()], xc = [c(), c(), c()];
  check('seeded RNG: same seed same sequence, other seed other sequence, values in [0, 1)', xa.join() === xb.join() && xa.join() !== xc.join() && xa.every((x) => x >= 0 && x < 1));
}
check('t quantiles: df 1, 5, 7, 30 and beyond', S.t975(1) === 12.706 && S.t975(5) === 2.571 && S.t975(7) === 2.365 && S.t975(30) === 2.042 && S.t975(1000) > 1.96 && S.t975(1000) < 1.97 && S.t975(0) === null);
{
  const d = [0.1, 0.3, -0.1, 0.2, 0.4, 0.1];
  const t = S.tInterval(d);
  const h = 2.571 * S.sd(d) / Math.sqrt(6);
  check('paired t-interval: mean ± t(0.975, n-1) · sd / √n', near(t.mean, 1 / 6) && near(t.half, h) && near(t.lo, 1 / 6 - h) && near(t.hi, 1 / 6 + h) && t.n === 6);
  check('t-interval of one value has no width', S.tInterval([0.3]).lo === null && S.tInterval([0.3]).mean === 0.3);
  const b1 = S.bootstrapCI(d, { seed: 3 }), b2 = S.bootstrapCI(d, { seed: 3 }), b3 = S.bootstrapCI(d, { seed: 5 });
  check('bootstrap: deterministic per seed, inside the data range, narrower than the t-interval at n = 6', b1.lo === b2.lo && b1.hi === b2.hi && (b1.lo !== b3.lo || b1.hi !== b3.hi)
    && b1.lo >= -0.1 && b1.hi <= 0.4 && b1.hi - b1.lo < 2 * t.half, `${b1.lo.toFixed(3)}..${b1.hi.toFixed(3)} vs ±${t.half.toFixed(3)}`);
}
check('sign test: 6/6 -> p = 2/64, 5/6 -> 14/64, zeros dropped, empty -> 1',
  near(S.signTest([1, 2, 3, 4, 5, 6]).p, 2 / 64) && near(S.signTest([1, 2, 3, 4, 5, -6]).p, 14 / 64) && S.signTest([0, 1, 2]).n === 2 && S.signTest([]).p === 1);
{
  // all same sign, n = 6: only the all-plus and all-minus patterns reach |sum|: p = 2 / 64
  const p6 = S.signFlipTest([0.2, 0.3, 0.25, 0.1, 0.4, 0.3]);
  const p0 = S.signFlipTest([0.1, -0.1, 0.2, -0.2]);
  const big = S.signFlipTest(Array.from({ length: 20 }, (_, i) => 0.1 + i * 0.01));
  check('sign-flip test: exact 2/64 for six positive values, 1 for a symmetric set, Monte Carlo above 16 values (seeded)',
    near(p6.p, 2 / 64) && p6.exact && p0.p === 1 && !big.exact && big.p < 0.001 && big.p === S.signFlipTest(Array.from({ length: 20 }, (_, i) => 0.1 + i * 0.01)).p);
}

// schedule
{
  const s1 = S.schedule(4, 11), s2 = S.schedule(4, 11);
  const okBlocks = [0, 1, 2, 3].every((b) => { const o = s1.runs.filter((r) => r.block === b).map((r) => r.side).join(''); return o === 'ABBA' || o === 'BAAB'; });
  const okPairs = s1.pairs.every((p) => s1.runs[p.a].side === 'A' && s1.runs[p.b].side === 'B' && Math.abs(p.a - p.b) === 1 && Math.min(p.a, p.b) % 2 === 0);
  const orders = new Set(Array.from({ length: 20 }, (_, k) => S.schedule(1, k).runs.map((r) => r.side).join('')));
  check('schedule: 4 blocks = 16 runs, 8 pairs; every block ABBA or BAAB; pairs = runs (1,2), (3,4) with one A and one B; seeded',
    s1.runs.length === 16 && s1.pairs.length === 8 && okBlocks && okPairs && JSON.stringify(s1) === JSON.stringify(s2) && orders.size === 2);
  const ext = S.schedule(2, 11, 4);
  const full = S.schedule(6, 11);
  check('extra blocks continue the seeded sequence (block 4, 5 orders as in a 6-block schedule) with unique run indices', ext.runs[0].block === 4 && ext.runs[0].idx === 16 && ext.pairs.every((p) => p.a >= 16 && p.b >= 16) && ext.runs.map((r) => r.side).join('') === full.runs.slice(16).map((r) => r.side).join(''));
  check('pair "first" = the side of the pair\'s first run', s1.pairs.every((p) => p.first === s1.runs[Math.min(p.a, p.b)].side));
}

// exclusion rule
const pose = (o = {}) => ({ settled: true, drawnFps: 30, world: 10, render: 5, drawsMain: 210, halves: { render: [5, 5.1] }, host: { otherCores: 1.0 },
  start: { quality: 'low', pr: 1, canvas: [844, 390] }, end: { quality: 'low', pr: 1, canvas: [844, 390] }, ...o });
const loops = (...ms) => ms.map((x, i) => ({ at: `s${i}`, ms: x }));
const run = (idx, side, o = {}, po = {}) => ({ idx, side, calBefore: 60, calAfter: 61, loopMs: 250, loops: loops(250, 248, 252), gpuBusyBefore: 0, gpuBusyAfterClose: 3, cpuQuiet: { quiet: true },
  host: { before: { load1: 3, onAC: true, lowPower: false, thermalWarning: false, locked: false, displayOn: true, nodeLoopMs: 60 }, after: { load1: 4, onAC: true, nodeLoopMs: 60.5 } }, poses: { p: pose(po) }, ...o });
{
  const ctx = { cpu: 4, calMedian: 62, loopMedian: 250, nodeLoopMedian: 60 };
  check('R1: a failed run, page errors and a wrong backend are reasons', S.runReasons(run(0, 'A', { error: 'boom' }), ctx)[0].startsWith('R1')
    && S.runReasons(run(0, 'A', { pageErrors: ['x'] }), ctx).length === 1 && S.runReasons(run(0, 'A', { expectApi: 'webgpu', backend: { api: 'webgl2' } }), ctx).length === 1);
  check('R2: a page-loop sample > 10 % off the session median page loop excludes; 9 % passes; desktop (1x) is not checked',
    S.runReasons(run(0, 'A', { loops: loops(250, 280) }), ctx).some((r) => r.startsWith('R2 page loop')) && S.runReasons(run(0, 'A', { loops: loops(250, 272) }), ctx).length === 0
    && S.runReasons(run(0, 'A', { loops: loops(400) }), { ...ctx, cpu: 1 }).length === 0);
  check('R2: throttle ratio against the SESSION calibration median outside 3.4-4.6x (a noisy per-run calibration does not matter)',
    S.runReasons(run(0, 'A', { loopMs: 300, calBefore: 50 }), ctx).some((r) => r.startsWith('R2 throttle')) && S.runReasons(run(0, 'A', { loopMs: 250, calBefore: 75 }), ctx).length === 0
    && S.runReasons(run(0, 'A', { loopMs: 200 }), ctx).some((r) => r.startsWith('R2 throttle')));
  check('R3: the Node-side host loop before / after > 10 % off its session median', S.runReasons(run(0, 'A', { host: { before: { nodeLoopMs: 66.5, onAC: true, displayOn: true }, after: { nodeLoopMs: 60 } } }), ctx).some((r) => r.startsWith('R3'))
    && S.runReasons(run(0, 'A', { host: { before: { nodeLoopMs: 65.5, onAC: true, displayOn: true }, after: { nodeLoopMs: 60 } } }), ctx).length === 0);
  check('R4: GPU busy > 10 % before or > 25 % after close', S.runReasons(run(0, 'A', { gpuBusyBefore: 11 }), ctx).length === 1 && S.runReasons(run(0, 'A', { gpuBusyBefore: 10 }), ctx).length === 0 && S.runReasons(run(0, 'A', { gpuBusyAfterClose: 30 }), ctx).length === 1);
  const h = (o) => run(0, 'A', { host: { before: { load1: 3, onAC: true, displayOn: true, nodeLoopMs: 60, ...o } } });
  check('R5: load > 8, battery, low-power mode, thermal warning, locked screen, display asleep', S.runReasons(h({ load1: 8.5 }), ctx).length === 1 && S.runReasons(h({ onAC: false }), ctx).length === 1
    && S.runReasons(h({ lowPower: true }), ctx).length === 1 && S.runReasons(h({ thermalWarning: true }), ctx).length === 1 && S.runReasons(h({ locked: true }), ctx).length === 1 && S.runReasons(h({ displayOn: false }), ctx).length === 1 && S.runReasons(h({ load1: 8 }), ctx).length === 0);
  check('R9: a run whose background-CPU quiet wait timed out is excluded', S.runReasons(run(0, 'A', { cpuQuiet: { quiet: false } }), ctx).some((r) => r.startsWith('R9')));
  const pc = { fpsMedian: 30, worldMedian: 10, primary: 'render' };
  check('R6: not settled, quality / pixel ratio changed, drawn fps > 2 % off, halves > 10 % apart',
    S.poseReasons(pose({ settled: false }), pc).length === 1 && S.poseReasons(pose({ end: { quality: 'medium', pr: 1, canvas: [844, 390] } }), pc).length === 1
    && S.poseReasons(pose({ drawnFps: 29.2 }), pc).length === 1 && S.poseReasons(pose({ drawnFps: 29.5 }), pc).length === 0 && S.poseReasons(pose({ halves: { render: [5, 5.6] } }), pc).length === 1);
  check('R7: world > 20 % AND > 1 ms/s off the median (12.5 vs 10 excluded; 1.3 vs 1.0 kept: under 1 ms/s)',
    S.poseReasons(pose({ world: 12.5 }), pc).some((r) => r.startsWith('R7')) && S.poseReasons(pose({ world: 11.9 }), pc).length === 0 && S.poseReasons(pose({ world: 1.3 }), { ...pc, worldMedian: 1 }).length === 0);
  check('R9: background CPU during the window > 1.5 cores excludes the pose', S.poseReasons(pose({ host: { otherCores: 1.6 } }), pc).some((r) => r.startsWith('R9')) && S.poseReasons(pose({ host: { otherCores: 1.5 } }), pc).length === 0);
  check('R10: a foreign browser > 0.02 cores in the window, or not measured, excludes the pose; records without the field are judged without R10; a timed-out foreign-browser wait excludes the run',
    S.poseReasons(pose({ host: { otherCores: 0.5, foreignBrowser: 0.08 } }), pc).some((r) => r.startsWith('R10 foreign browser in window'))
    && S.poseReasons(pose({ host: { otherCores: 0.5, foreignBrowser: 0.02 } }), pc).length === 0
    && S.poseReasons(pose({ host: { otherCores: 0.5, foreignBrowser: null } }), pc).some((r) => r.startsWith('R10') && r.includes('not measured'))
    && S.poseReasons(pose({ host: { otherCores: 0.5 } }), pc).length === 0
    && S.runReasons(run(0, 'A', { foreignQuiet: { quiet: false } }), ctx).some((r) => r.startsWith('R10')) && S.runReasons(run(0, 'A', { foreignQuiet: { quiet: true } }), ctx).length === 0
    && JSON.stringify(S.ruleCounts([{ reasons: ['A: R10 foreign browser in window 0.08 cores', 'R1 x'] }])) === '{"R10":1,"R1":1}');
  check('fly: crash, autopilot off, end position > 300 m off', S.poseReasons(pose({ fly: { crashed: true, ap: true, pos: [0, 0, 0] } }), { ...pc, posMedian: [0, 0, 0] }).length === 1
    && S.poseReasons(pose({ fly: { crashed: false, ap: false, pos: [0, 0, 0] } }), pc).length === 1 && S.poseReasons(pose({ fly: { ap: true, pos: [400, 0, 0] } }), { ...pc, posMedian: [0, 0, 0] }).length === 1);
  const A = run(0, 'A');
  check('pair: page loop > 5 % apart (throttled only), host loop > 5 % apart, draws > 1 % apart (R8, optional)',
    S.pairReasons(A, run(1, 'B', { loopMs: 263 }), 'p', { cpu: 4 }).length === 1 && S.pairReasons(A, run(1, 'B', { loopMs: 263 }), 'p', { cpu: 1 }).length === 0
    && S.pairReasons(A, run(1, 'B', { host: { before: { nodeLoopMs: 64 }, after: { nodeLoopMs: 64 } } }), 'p').some((r) => r.startsWith('R3'))
    && S.pairReasons(A, run(1, 'B', {}, { drawsMain: 213 }), 'p').length === 1 && S.pairReasons(A, run(1, 'B', {}, { drawsMain: 213 }), 'p', { checkDraws: false }).length === 0);
  check('pair: world > 10 % and > 1 ms/s apart only for pooled-world comparisons (R7 pair); background CPU > 0.5 cores apart (R9 pair)',
    S.pairReasons(A, run(1, 'B', {}, { world: 11.2 }), 'p', { pairWorld: true }).some((r) => r.startsWith('R7')) && S.pairReasons(A, run(1, 'B', {}, { world: 11.2 }), 'p').length === 0
    && S.pairReasons(A, run(1, 'B', {}, { world: 10.9 }), 'p', { pairWorld: true }).length === 0
    && S.pairReasons(A, run(1, 'B', {}, { host: { otherCores: 0.4 } }), 'p').some((r) => r.startsWith('R9')) && S.pairReasons(A, run(1, 'B', {}, { host: { otherCores: 0.6 } }), 'p').length === 0);
}
{
  // a session: 2 blocks; B is 0.3 ms slower; run 5 (a B) has world contamination -> its pair dropped
  const sch = S.schedule(2, 5);
  const runs = sch.runs.map((r) => run(r.idx, r.side, { block: r.block, order: r.order }, { render: r.side === 'B' ? 5.3 + r.idx * 0.001 : 5 + r.idx * 0.001, world: r.idx === 5 ? 15 : 10 }));
  const ev = S.evaluate(runs, sch.pairs, { cpu: 4, poses: ['p'], primary: 'render' });
  const rowsP = ev.poses.p.pairs, dropped = rowsP.filter((x) => x.excluded);
  check('evaluate: the pair holding the contaminated run is dropped (R7 pooled), the rest kept with d = B - A; counts per rule',
    dropped.length === 1 && (dropped[0].a === 5 || dropped[0].b === 5) && dropped[0].reasons.some((r) => r.includes('R7')) && ev.poses.p.valid.length === 3 && ev.poses.p.valid.every((d) => d > 0.29 && d < 0.31) && near(ev.poses.p.excludedShare, 0.25)
    && ev.poses.p.counts.R7 === 1 && Object.keys(ev.poses.p.counts).length === 1, JSON.stringify(ev.poses.p.counts));
  const evSide = S.evaluate(runs.map((r) => (r.side === 'B' ? { ...r, poses: { p: { ...r.poses.p, world: r.idx === 5 ? 15 : 20 } } } : r)), sch.pairs, { cpu: 4, poses: ['p'], worldPerSide: true });
  check('evaluate: per-side world medians (a side whose world time differs is not excluded wholesale, no pair world rule)', evSide.poses.p.valid.length === 3);
  const med = S.sessionMedians(runs);
  check('session medians: calibration, page loop (all samples), Node loop (before and after)', med.calMedian === 60 && med.loopMedian === 250 && near(med.nodeLoopMedian, 60.25));
}

// session stop (operational): machine-state reasons only, pose-pairs
{
  const row = (a, b, reasons) => ({ a, b, reasons, excluded: reasons.length > 0 });
  const ev = { poses: {
    p: { pairs: [row(1, 2, []), row(3, 4, ['A: R9 x']), row(5, 6, ['R8 draws 340 / 355']), row(7, 8, ['R10 x'])] },
    q: { pairs: [row(1, 2, ['B: R6 halves 4.23 / 4.70']), row(3, 4, ['R7 pair world 11.3 / 10.3 ms/s']), row(5, 6, ['A: fly end 400 m off the median']), row(7, 8, ['B: no cpu value'])] } } };
  const st = S.runStatus(ev);
  check('runStatus: machine-state reasons only; own reasons mark that run, pair reasons both, any pose counts',
    st.get(1) === false && st.get(2) === false && st.get(3) === true && st.get(4) === false && st.get(5) === false && st.get(6) === false && st.get(7) === true && st.get(8) === true);
  check('machineReason: R6 / R7 / R8 / fly / no value are content; R1-R5, R9, R10 machine-state',
    ['R6 halves', 'B: R7 world 7.5 ms/s vs 10.3', 'R8 draws', 'A: fly end 400 m', 'no render value'].every((x) => !S.machineReason(x))
    && ['R1 failed: x (R8) no cpu value', 'A: R1 pose failed: Timeout; no frame value', 'R1 failed', 'A: R2 throttle', 'R3 pair host loop', 'R4 GPU busy 30 % after close', 'B: R5 load 9', 'R9 pair background CPU', 'A: R10 foreign browser'].every((x) => S.machineReason(x)));
  const pc = S.posePairCount(ev);
  check('posePairCount: pose-pairs, machine-excluded, per cell valid / complete / content-only',
    pc.posePairs === 8 && pc.machineExcluded === 2 && pc.cells.p.valid === 1 && pc.cells.p.content === 1 && pc.cells.q.valid === 0 && pc.cells.q.content === 4, JSON.stringify(pc));
  const r = (excluded, q = false) => ({ excluded, quietTimedOut: q });
  const P = (done, posePairs, machineExcluded) => ({ done, posePairs, machineExcluded });
  check('stopCheck: 4 machine-excluded runs in a row stop (3 do not); unknown runs are skipped',
    S.stopCheck([r(false), r(true), r(true), r(null), r(true), r(true)], P(3, 9, 0)).stop && !S.stopCheck([r(false), r(true), r(true), r(true)], P(3, 9, 0)).stop);
  check('stopCheck: 3 timed-out quiet waits in a row stop',
    S.stopCheck([r(null, true), r(null, true), r(null, true)], P(0, 0, 0)).stop && !S.stopCheck([r(null, true), r(null, true), r(null)], P(0, 0, 0)).stop);
  check('stopCheck: between the runs of a pair only the quiet-wait stop applies',
    !S.stopCheck([r(true), r(true), r(true), r(true), r(true)], P(4, 12, 12), S.STOP, { pairEnd: false }).stop
    && S.stopCheck([r(null, true), r(null, true), r(null, true)], P(0, 0, 0), S.STOP, { pairEnd: false }).rule === 'quiet');
  check('stopCheck: more than a third of the pose-pairs machine-excluded, with >= 4 complete pairs, stops',
    S.stopCheck([], P(4, 12, 5)).stop && !S.stopCheck([], P(4, 12, 4)).stop && !S.stopCheck([], P(3, 9, 9)).stop);
  // a w4-desk-like R4-after pattern (run level: all poses, every run) stops at pair 4; one single-pose R9 in 4 three-pose pairs does not
  const runEv = (n, reasonsOf) => ({ poses: Object.fromEntries(['x', 'y', 'z'].map((pose) => [pose, { pairs: Array.from({ length: n }, (_, i) => row(2 * i, 2 * i + 1, reasonsOf(i, pose))) }])) });
  const w4 = runEv(4, (i) => (i % 2 ? ['A: R4 GPU busy 45 % after close'] : ['B: R4 GPU busy 40 % after close']));
  const w4c = S.posePairCount(w4), w4s = S.runStatus(w4);
  const one = runEv(4, (i, pose) => (i === 1 && pose === 'y' ? ['R9 pair background CPU 0.46 / 1.07 cores'] : []));
  const onec = S.posePairCount(one);
  check('stopCheck (share): an R4-after pattern on every run stops at pair 4; a single-pose R9 in 4 pairs does not; content-only exclusions never stop',
    S.stopCheck([...w4s.keys()].sort((x, y) => x - y).map((k) => r(w4s.get(k))), P(4, w4c.posePairs, w4c.machineExcluded)).stop
    && !S.stopCheck([r(false), r(false), r(true), r(true), r(false), r(false)], P(4, onec.posePairs, onec.machineExcluded)).stop
    && !S.stopCheck([], P(4, 12, S.posePairCount(runEv(4, () => ['R6 halves 1 / 2'])).machineExcluded)).stop);
}

// estimate + verdict
{
  // order effect: A-first pairs read +0.4, B-first +0.2 (true effect 0.3, drift ±0.1); 3 A-first + 1 B-first left
  const d = [0.4, 0.4, 0.4, 0.2], first = ['A', 'A', 'A', 'B'];
  const s = S.summarize(d, first);
  check('order-balanced estimate: mean of the A-first and B-first means (0.3, not the plain 0.35), order term reported',
    near(s.estimate, 0.3) && near(s.mean, 0.35) && near(s.order.term, -0.1) && s.order.nA === 3 && near(s.hi - s.lo, 2 * s.half));
  const t = S.tInterval(d), one = S.summarize([0.3, 0.31, 0.29], ['A', 'A', 'A']);
  check('order-balanced interval: half-width widened by sqrt(n (1/nA + 1/nB)) / 2 and centred on the estimate; one order only = order-confounded',
    near(s.half, t.half * Math.sqrt(4 * (1 / 3 + 1)) / 2) && near(s.lo, s.estimate - s.half) && !s.orderConfounded && one.orderConfounded && near(one.half, S.tInterval([0.3, 0.31, 0.29]).half));
}
{
  const eff = S.summarize([0.31, 0.28, 0.35, 0.3, 0.27, 0.33, 0.29, 0.32], ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B']);
  const nul = S.summarize([0.1, -0.12, 0.05, -0.02, 0.08, -0.09, 0.03, -0.04], ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B']);
  const small = S.summarize([0.05, 0.06, 0.04, 0.05, 0.07, 0.05, 0.06, 0.04], ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B']);
  const v1 = S.verdict(eff, 0.15, 8), v2 = S.verdict(nul, 0.15, 8), v3 = S.verdict(small, 0.15, 8), v4 = S.verdict(S.summarize(eff.n ? [0.3, 0.3, 0.31, 0.29, 0.3] : []), 0.15, 8);
  check('verdict: resolved when the CI excludes 0, sign-flip p <= 0.05 and |effect| > the A/A floor', v1.kind === 'resolved' && v1.text.startsWith('resolved at +0.31'), v1.text);
  check('verdict: bounded null when the CI includes 0 (reports the bound)', v2.kind === 'bounded-null' && /\|effect\| < 0\.\d\d ms/.test(v2.text), v2.text);
  check('verdict: a significant effect inside the A/A floor stays unresolved', v3.kind === 'unresolved', v3.text);
  const v5 = S.verdict(eff, null, 8, undefined, 'ms', { floorRequired: true });
  check('verdict: with an A/A arm but no floor (A/A inconclusive) a significant effect stays unresolved; without an A/A arm it can resolve',
    v5.kind === 'unresolved' && /no floor/.test(v5.text) && S.verdict(eff, null, 8).kind === 'resolved', v5.text);
  check('verdict: inconclusive with fewer than 6 valid pairs or more than a third excluded', v4.kind === 'inconclusive' && S.verdict(eff, 0.15, 13).kind === 'inconclusive' && S.verdict(eff, 0.15, 12).kind === 'resolved');
  check('A/A floor = max(|lo|, |hi|); acceptance on |estimate| and half-width', near(S.aaFloor({ lo: -0.05, hi: 0.12 }), 0.12) && S.aaFloor(null) === null
    && S.aaAccept(nul, 0.15).ok && !S.aaAccept(nul, 0.05).ok && !S.aaAccept(eff, 0.15).ok && S.aaAccept(eff, 0.15).ciExcludesZero);
  check('A/A acceptance: inconclusive below 6 valid pairs or above a third excluded; no valid pairs at all is inconclusive, not an error',
    !S.aaAccept(nul, 0.15, 8).inconclusive && S.aaAccept(nul, 0.15, 13).inconclusive && S.aaAccept(null, 0.15, 8).inconclusive && S.verdict(null, null, 8).kind === 'inconclusive'
    && /ms\/s/.test(S.verdict(eff, 0.15, 8, S.RULE, 'ms/s').text));
}

// level-shift diagnostics
check('ranks: ties averaged', S.ranks([10, 20, 20, 5]).join() === '2,3.5,3.5,1');
check('pearson / spearman: perfect, inverse, monotone non-linear, undefined for constants or n < 3',
  near(S.pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1) && near(S.pearson([1, 2, 3], [3, 2, 1]), -1) && near(S.spearman([1, 2, 3, 4], [1, 8, 27, 64]), 1)
  && S.pearson([1, 1, 1], [1, 2, 3]) === null && S.spearman([1, 2], [1, 2]) === null);
{
  // B is 1 ms slower (the effect); within each side the metric follows the calibration (a host-speed level shift)
  const rows = [[50, 'A', 5.0], [55, 'A', 5.5], [60, 'A', 6.0], [50, 'B', 6.0], [55, 'B', 6.5], [60, 'B', 7.0], [52, 'A', 5.2], [58, 'B', 6.8]]
    .map(([cal, side, y], i) => ({ side, y, cov: { cal, run: i, load: [3, 1, 4, 1, 5, 9, 2, 6][i] } }));
  const c = S.covariateScreen(rows);
  check('covariate screen: residuals about the side medians, so the A/B effect is not read as a covariate; the calibration tracks the level',
    near(c.sideMedian.A, 5.35) && near(c.sideMedian.B, 6.65) && c.covariates.cal.rho > 0.85 && Math.abs(c.covariates.load.rho) < 0.6 && c.covariates.cal.n === 8, JSON.stringify(c.covariates));
}
{
  const o = S.olsAdjust([0.5, 0.7, 0.3, 0.9], [0.5, 1.0, 0, 1.5]);   // d = 0.3 + 0.4 x
  check('sensitivity fit: slope and the difference at zero covariate difference', near(o.slope, 0.4) && near(o.adjusted, 0.3) && S.olsAdjust([1, 2], [0, 1]) === null && S.olsAdjust([1, 2, 3], [1, 1, 1]).slope === null);
}

let failed = 0;
console.log('\n=== paired A/B statistics ' + '='.repeat(60));
for (const x of rows) { if (!x.ok) failed++; console.log(`${x.ok ? 'PASS' : 'FAIL'}  ${x.name.padEnd(100)} ${x.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

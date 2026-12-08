#!/usr/bin/env node
// Report of a paired A/B session (tools/perf/ab.mjs): the pre-registered rule applied (tools/perf/ab-stats.mjs), one
// verdict per arm x pose on the plan's primary metric, descriptive rows for the other metrics, A/A acceptance, the
// exclusions with their reasons, and the level-shift diagnostics (per-run host covariates and their rank correlation
// with the primary metric's residual about its side median).
//
//   node tools/perf/ab-report.mjs <tag>.jsonl [--floor <other>.jsonl] [--bound 0.15] [--json out.json]
//   --floor: the A/A arm of another session of the same profile (when this file has none)
//   --bound: A/A acceptance bound in ms (default 0.3 for throttled profiles, 0.15 otherwise)
import fs from 'node:fs';
import { evaluate, summarize, verdict, aaFloor, aaAccept, covariateScreen, median, olsAdjust } from './ab-stats.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const file = argv.find((a) => a.endsWith('.jsonl') && argv[argv.indexOf(a) - 1] !== '--floor');
if (!file) { console.error('usage: ab-report.mjs <tag>.jsonl [--floor <aa>.jsonl] [--bound ms] [--json out]'); process.exit(2); }

function load(f) {
  const runs = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const meta = JSON.parse(fs.readFileSync(f.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
  return { runs, meta };
}
const METRICS = ['render', 'cpu', 'task', 'taskPerDrawn', 'world', 'gpu', 'drawsMain', 'drawnFps'];
const UNIT = { render: 'ms', world: 'ms/s', task: 'ms/s', cpu: 'ms', taskPerDrawn: 'ms', gpu: 'ms', drawsMain: 'draws', drawnFps: 'fps' };
const f2 = (x) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(2));
const sgn = (x) => (x == null || !Number.isFinite(x) ? '–' : (x >= 0 ? '+' : '') + x.toFixed(2));

function analyse({ runs, meta }) {
  const plan = meta.plan, cpu = runs[0] ? runs[0].cpu : 1;
  const res = {};
  for (const a of meta.arms) {
    const ar = runs.filter((r) => r.arm === a.name);
    const perSide = (a.world || plan.world) === 'per-side';
    const ev = evaluate(ar, a.schedule.pairs, { cpu, poses: plan.poses, primary: plan.primary, worldPerSide: perSide, checkDraws: a.drawsCheck ?? plan.drawsCheck });
    // (b) and other per-side-world comparisons: also judged with pooled R7 and its pair part, descriptive only
    const evPooled = perSide ? evaluate(ar, a.schedule.pairs, { cpu, poses: plan.poses, primary: plan.primary, worldPerSide: false, checkDraws: a.drawsCheck ?? plan.drawsCheck }) : null;
    const poses = {};
    for (const pose of plan.poses) {
      const e = ev.poses[pose];
      const valid = e.pairs.filter((p) => !p.excluded);
      const byRun = new Map(ar.map((r) => [r.idx, r]));
      const val = (idx, m) => { const r = byRun.get(idx); return r && r.poses && r.poses[pose] ? r.poses[pose][m] : null; };
      const metrics = {};
      for (const m of METRICS) {
        const d = valid.map((p) => { const x = val(p.a, m), y = val(p.b, m); return x != null && y != null ? y - x : null; });
        const keep = d.map((x, i) => [x, valid[i].first]).filter(([x]) => x != null);
        metrics[m] = { a: median(valid.map((p) => val(p.a, m))), b: median(valid.map((p) => val(p.b, m))), s: keep.length ? summarize(keep.map((k) => k[0]), keep.map((k) => k[1])) : null };
      }
      // sensitivity (secondary, never the verdict): the primary difference fitted on the pair's background-CPU difference
      const oc = (idx) => { const r = byRun.get(idx), h = r && r.poses && r.poses[pose] && r.poses[pose].host; return h ? h.otherCores : null; };
      const sv = valid.filter((p) => p.d != null && oc(p.a) != null && oc(p.b) != null);
      const sens = olsAdjust(sv.map((p) => p.d), sv.map((p) => oc(p.b) - oc(p.a)));
      let pooled = null;
      if (evPooled) { const ep = evPooled.poses[pose], vp = ep.pairs.filter((p) => !p.excluded && p.d != null); pooled = { n: vp.length, s: vp.length ? summarize(vp.map((p) => p.d), vp.map((p) => p.first)) : null }; }
      poses[pose] = { primary: plan.primary, counts: e.counts, sens, pooled, total: e.pairs.length, excluded: e.pairs.filter((p) => p.excluded).map((p) => ({ block: p.block, pair: p.pair, reasons: p.reasons })), metrics, worldMedian: e.worldMedian, fpsMedian: e.fpsMedian };
    }
    res[a.name] = { aa: a.aa, A: a.A, B: a.B, runReasons: ev.runReasons, poses };
  }
  return res;
}

const S = load(file);
const R = analyse(S);
const plan = S.meta.plan, cpu = S.runs[0] ? S.runs[0].cpu : 1;
const bound = Number(opt('--bound', cpu > 1 ? 0.3 : 0.15));
let floorArm = Object.values(R).find((a) => a.aa);
if (opt('--floor')) {
  const F = load(opt('--floor'));
  if (F.meta.plan.profile !== plan.profile) { console.error(`--floor profile ${F.meta.plan.profile} != ${plan.profile}`); process.exit(2); }
  floorArm = Object.values(analyse(F)).find((a) => a.aa);
}

const out = [];
out.push(`## ${plan.tag}: ${plan.profile}, primary ${plan.primary} (B - A, ${UNIT[plan.primary] || 'ms'}), ${S.runs.length} runs, ${S.runs[0] ? S.runs[0].t0 : ''} .. ${S.runs.length ? S.runs[S.runs.length - 1].t1 : ''}`, '');
out.push(`harness ${S.meta.harness}; rule thresholds ${JSON.stringify(S.meta.rule)}`, '');
if (S.meta.resumes && S.meta.resumes.length) out.push(`paused and resumed: ${S.meta.resumes.map((r) => `${r.at} after ${r.done} runs (harness ${r.harness})`).join('; ')}`, '');
for (const [name, a] of Object.entries(R)) {
  const side = (s) => `${s.commit || s.root}${s.copy ? `#${s.copy}` : ''} ${s.page || 'index.html'}${s.extra || ''}`;
  out.push(`### ${name}${a.aa ? ' (A/A)' : ''}: A = ${side(a.A)}, B = ${side(a.B)}`, '');
  out.push('| pose | A median | B median | estimate | 95 % CI (t) | n / scheduled | same sign | sign-flip p | order term | bootstrap CI (descr.) | verdict |');
  out.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [pose, p] of Object.entries(a.poses)) {
    const m = p.metrics[p.primary], s = m.s;
    let v;
    if (a.aa) {
      const acc = aaAccept(s, bound, p.total);
      v = acc.inconclusive ? `A/A inconclusive: ${acc.n} valid pairs of ${p.total}` : `A/A ${acc.ok ? 'PASS' : 'FAIL'} (bound ${bound}: |est| ${f2(Math.abs(s.estimate))}, half-width ${f2(s.half)}${acc.ciExcludesZero ? ', CI excludes 0: one pre-registered repeat' : ''}); floor ${f2(aaFloor(s))}`;
    } else { const fp = floorArm && floorArm.poses[pose], fl = fp && fp.metrics[p.primary].s;
      // (an inconclusive A/A gives no floor)
      const flOk = fl && !aaAccept(fl, bound, fp.total).inconclusive;
      // (an A/A arm whose cell is inconclusive or empty: a resolved verdict cannot be confirmed without its floor)
      const vd = verdict(s, flOk ? aaFloor(fl) : null, p.total, undefined, UNIT[p.primary] || 'ms', { floorRequired: !!floorArm });
      v = vd.text + (!flOk && floorArm && vd.kind !== 'unresolved' ? ' (A/A inconclusive: no floor)' : ''); }
    out.push(`| ${pose} | ${f2(m.a)} | ${f2(m.b)} | ${s ? sgn(s.estimate) : '–'} | ${s ? `${sgn(s.lo)}..${sgn(s.hi)}` : '–'} | ${s ? s.n : 0} / ${p.total} | ${s ? `${Math.max(s.sign.pos, s.sign.neg)}/${s.sign.n}` : '–'} | ${s ? s.signFlipP.toFixed(3) : '–'} | ${s && s.order ? sgn(s.order.term) : '–'} | ${s && s.bootstrap.lo != null ? `${sgn(s.bootstrap.lo)}..${sgn(s.bootstrap.hi)}` : '–'} | ${v} |`);
  }
  out.push('', 'Other metrics (descriptive; same valid pairs): median A / median B / estimate [t CI]', '');
  for (const [pose, p] of Object.entries(a.poses)) {
    out.push(`- ${pose}: ` + Object.entries(p.metrics).filter(([k]) => k !== p.primary).map(([k, m]) => `${k} ${f2(m.a)} / ${f2(m.b)} / ${m.s ? `${sgn(m.s.estimate)} [${sgn(m.s.lo)}..${sgn(m.s.hi)}]` : '–'}`).join('; '));
    out.push(`  - exclusions per rule: ${JSON.stringify(p.counts)}; sensitivity: ${p.primary} difference at equal background CPU ${p.sens ? sgn(p.sens.adjusted) : '–'} ${UNIT[p.primary] || 'ms'} (slope ${p.sens && p.sens.slope != null ? sgn(p.sens.slope) : '–'} ${UNIT[p.primary] || 'ms'} per core, n ${p.sens ? p.sens.n : 0})`);
    if (p.pooled) out.push(`  - sensitivity, pooled R7 with its pair part (descriptive, not the verdict): n ${p.pooled.n}, estimate ${p.pooled.s ? sgn(p.pooled.s.estimate) : '–'} [${p.pooled.s ? `${sgn(p.pooled.s.lo)}..${sgn(p.pooled.s.hi)}` : '–'}]`);
    if (p.excluded.length) out.push(`  - excluded pairs: ${p.excluded.map((x) => `b${x.block + 1}p${x.pair + 1} (${x.reasons.join('; ')})`).join(' | ')}`);
  }
  out.push('');
}

// ---- level-shift diagnostics: one row per run
out.push('### Runs and host covariates', '');
out.push('| run | arm | side | start | cal before / after ms | page loop ms (throttle min-max) | node loop ms | load1 | GPU busy / waited s | top process | ' + plan.poses.map((p) => `${p} ${plan.primary} (world, other CPU cores)`).join(' | ') + ' | run exclusions |');
out.push('|---|---|---|---|---|---|---|---|---|---|' + plan.poses.map(() => '---|').join('') + '---|');
for (const r of S.runs) {
  const h = (r.host && r.host.before) || {};
  const top = h.top ? (h.top.find((l) => /^\d+\s/.test(l)) || '') : '';
  const thr = r.throttle && r.throttle.length ? `${f2(Math.min(...r.throttle))}-${f2(Math.max(...r.throttle))}` : '–';
  const rr = R[r.arm] ? R[r.arm].runReasons[r.idx] || [] : [];
  out.push(`| ${r.idx} | ${r.arm} | ${r.side} | ${(r.t0 || '').slice(11, 19)} | ${f2(r.calBefore)} / ${f2(r.calAfter)} | ${f2(r.loopMs)} (${thr}) | ${f2(h.nodeLoopMs)} | ${f2(h.load1)} | ${r.gpuBusyBefore ?? '–'} / ${r.quiet ? (r.quiet.waitedMs / 1000).toFixed(0) : '–'} | ${top.replace(/\s+/g, ' ').slice(0, 28)} | ` + plan.poses.map((p) => { const x = r.poses && r.poses[p]; return x ? `${f2(x[plan.primary])} (${f2(x.world)}, ${f2(x.host && x.host.otherCores)})` : '–'; }).join(' | ') + ` | ${rr.join('; ') || ''} |`);
}
out.push('');
out.push('### Covariate screen (Spearman rho of the primary metric\'s residual about its side median (A/A arms: the pooled median), all runs, per arm and pose)', '');
for (const [name] of Object.entries(R)) {
  for (const pose of plan.poses) {
    const rows = S.runs.filter((r) => r.arm === name && r.poses && r.poses[pose]).map((r, i) => {
      const h = (r.host && r.host.before) || {};
      return { side: R[name].aa ? "A/A" : r.side, y: r.poses[pose][plan.primary], cov: { runOrder: i, calBefore: r.calBefore, calAfter: r.calAfter, pageLoopMs: r.loopMs, nodeLoopMs: h.nodeLoopMs, load1: h.load1, gpuBusyBefore: r.gpuBusyBefore, otherCores: r.poses[pose].host ? r.poses[pose].host.otherCores : null, world: r.poses[pose].world, sinceReadyS: r.poses[pose].sinceReadyS, gpuMs: r.poses[pose].gpu } };
    });
    if (rows.length < 4) continue;
    const c = covariateScreen(rows);
    out.push(`- ${name} ${pose} (n ${rows.length}): ` + Object.entries(c.covariates).filter(([, v]) => v.rho != null).map(([k, v]) => `${k} ${v.rho.toFixed(2)}`).join(', '));
  }
}
console.log(out.join('\n'));
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ tag: plan.tag, result: R }, null, 1));

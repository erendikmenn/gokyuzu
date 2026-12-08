#!/usr/bin/env node
// Paired, interleaved A/B harness with a pre-registered contamination rule (docs/perf/webgpu-port.md "Paired A/B
// measurements"; statistics and rule in tools/perf/ab-stats.mjs, report in tools/perf/ab-report.mjs).
//
//   node tools/perf/ab.mjs --config <plan.json> [--dry] [--smoke] [--resume]
//   --resume: continue a paused session (same tag): runs already in <tag>.jsonl are skipped, the schedule is the same.
//   The session pauses (exit code 3, ab-stats.mjs STOP; counted since this process started): 3 runs in a row whose
//   background-CPU or foreign-browser (R10) wait timed out, more than 3 runs in a row excluded by a machine-state
//   reason, more than a third of the pose-pairs excluded by a machine-state reason (>= 4 complete pairs), or more than
//   15 min of R10 waiting in all. Content reasons (R6, R7, R8, fly, no value) never pause. The numbers go to the log.
//
// plan.json:
//   { "tag": "phone-rn", "profile": "phone-cpu4", "poses": ["downtown-300", "ggb-low"], "blocks": 4, "seed": 1,
//     "ms": 8000, "primary": "render", "world": "pooled", "drawsCheck": true, "gpu": false, "isolate": false,
//     "map": "sf", "aircraft": "f16", "minWarmS": 20, "extraBlocks": 1, "flyWarmS": 10, "flyMs": 20000, "workerLoop": false, "caffeinate": true, "pacingSteadyS": 0,
//     "arms": [
//       { "name": "aa", "aa": true, "A": { "commit": "aa4a861", "copy": 2, "page": "gpu.html", "api": "webgpu" },
//                                   "B": { "commit": "aa4a861", "copy": 1, "page": "gpu.html", "api": "webgpu" } },
//       { "name": "rn", "A": { "commit": "109ed11", "page": "gpu.html", "api": "webgpu" },
//                       "B": { "commit": "aa4a861", "copy": 1, "page": "gpu.html", "api": "webgpu" } } ] }
//   A side: commit (exported with `git archive` into $PERF_OUT/roots/<sha>-<copy>, node_modules and .cache/assets
//   linked to the main checkout's) or root (an existing directory with tools/serve.mjs); page; extra (URL extras, e.g.
//   "&renderer=webgl2n", "&sim=worker"); api (the backend that must run: webgl / webgpu / webgl2; else R1).
//   Two exports of one sha (copy 1 / 2) give an A/A with separate roots. Per arm, "world" ("pooled" / "per-side") and
//   "drawsCheck" override the plan's (the R7 / R8 variants of the rule), "noExtra": true keeps it out of the extra blocks.
//
//   map: "sf" (default) or "ist": the page opens at that map's spawn (tools/perf/matrix.mjs MAPS: KSFO-28R / LTFM-35L,
//   &map=ist) and every pose must belong to it (tools/perf/lib.mjs poseMap; "fly-sfo" is San Francisco only). İstanbul
//   poses: ist-ltfm-apron, ist-ltfm-final-35l, ist-ltfj-apron, ist-ltba-apron, ist-bogaz-low, ist-sultanahmet-300 (and
//   the older ist-peninsula, ist-bogaz, ist-ltfm-ground, ...), e.g. tools/perf/plans/ist-aa.json.
//
// Schedule: per arm, blocks of four runs, ABBA or BAAB (seeded); the arms' blocks alternate (arm 1 block 1, arm 2
// block 1, …), so an A/A arm measures the noise floor in the same time window as the comparison. Pairs = runs (1, 2)
// and (3, 4) of a block. Up to `extraBlocks` further blocks per arm when the rule left fewer than 6 valid pairs, or
// excluded more than a third, for a pose (decided from the exclusion flags only).
// Chromium profiles only (CDP). A side with &sim=worker allows only the fly-sfo pose (setPose does not freeze the worker).
// One run = one side: its root served alone by its own tools/serve.mjs (side A on :5184, side B on :5185; started for
// the run, stopped after it) and one fresh browser:
//   1. wait for background CPU <= 1.5 cores (3 2-s samples, up to 120 s), then for no browser outside this harness's
//      process tree using >= 1 % of a core (R10; 3 2-s samples, up to 120 s), then GPU busy <= 5 % (3 samples, up to
//      120 s; waited times logged); host snapshot (load average, `top` (its second sample: the first shows 0 % CPU),
//      pmset therm / batt / powermode / assertions, screen lock, a fixed loop in this Node process); the side's server
//      started (an export is used only when complete; the server must stay up through the run)
//   2. unthrottled calibration: a fixed JS loop (median of 7) in a fresh browser
//   3. the game (profile of tools/perf/matrix.mjs PROFILES; &telemetry=0, &gputime=1 only with "gpu": true), backend
//      / quality / cross-origin isolation recorded; the CDP throttle re-sent after load; the loop in the game page
//      (absolute ms and ratio to the calibration) after load and before / after every pose window
//   4. at least minWarmS of rendering since readyAt before the first window; then per pose (fixed order): setPose
//      (flight step frozen, the game's frame pacing) or "fly-sfo" (airborne over SFO, autopilot, flyWarmS warm-up),
//      settle (draw counts too), a `ms` window split in halves: render ms per drawn frame, world ms/s, CPU ms per drawn
//      frame (rAF callbacks), GPU ms per drawn frame (with "gpu"), main-thread task ms (CDP Performance metrics), draws,
//      drawn fps; quality / pixel ratio / canvas at the window's start and end; timestamps
//   5. browser closed (its processes reaped: up to 5 s, then SIGKILL, logged as leftover); GPU busy sampled every 0.7 s
//      through 3 s at least, until 3 samples in a row are <= 25 % or 15 s (samples and decay time logged); calibration again; server stopped (SIGTERM, SIGKILL after 3 s); host snapshot
// Everything goes to $PERF_OUT/<tag>.jsonl (one line per run) and <tag>.meta.json (plan, schedule, rule, harness sha).
import { launch, openGame, attach, setPose, settle, sleep, arg, flag, OUT, POSES, poseMap, gpuBusy } from './lib.mjs';
import { PROFILES, MAPS } from './matrix.mjs';
import { schedule, evaluate, RULE, STOP, runStatus, posePairCount, stopCheck } from './ab-stats.mjs';
import { spawn, execSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const PORTS = { A: 5184, B: 5185 };

// ------------------------------------------------------------------------------------------ plan
export function loadPlan(file) {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const plan = { blocks: 4, seed: 1, ms: 8000, primary: 'render', world: 'pooled', drawsCheck: true, gpu: false, isolate: false, map: 'sf', aircraft: 'f16', minWarmS: 20, extraBlocks: 0, flyWarmS: 10, flyMs: 20000, workerLoop: false, caffeinate: false, ...p };
  if (!PROFILES[plan.profile]) throw new Error(`unknown profile ${plan.profile}`);
  if (!MAPS[plan.map]) throw new Error(`unknown map ${plan.map}`);
  if (!Array.isArray(plan.poses) || !plan.poses.length) throw new Error('plan needs poses');
  for (const pose of plan.poses) {
    if (pose === 'fly-sfo') { if (plan.map !== 'sf') throw new Error('fly-sfo is a San Francisco pose'); continue; }
    if (!POSES[pose]) throw new Error(`unknown pose ${pose}`);
    if (poseMap(pose) !== plan.map) throw new Error(`pose ${pose} belongs to map ${poseMap(pose)}, the plan runs ${plan.map}`);
  }
  if (!plan.arms || !plan.arms.length) throw new Error('plan needs arms');
  if (plan.extraBlocks > 2) throw new Error('extraBlocks: at most 2');
  if (PROFILES[plan.profile].engine !== 'chromium') throw new Error(`${plan.profile}: the harness needs CDP (CPU throttle, task time), Chromium profiles only`);
  // setPose's frozen step does not hold under ?sim=worker (the worker keeps flying): such a side can only run fly-sfo
  const worker = plan.arms.some((a) => [a.A, a.B].some((x) => /[?&]sim=worker\b/.test(x.extra || '')));
  if (worker && plan.poses.some((q) => q !== 'fly-sfo')) throw new Error('a side runs ?sim=worker: only the fly-sfo pose is comparable (setPose does not freeze the worker sim)');
  return plan;
}

// ------------------------------------------------------------------------------------------ roots + servers
const sh = (cmd, opts = {}) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000, ...opts });
/** The main checkout (git common dir's parent): its node_modules and .cache/assets serve every exported root. */
function mainCheckout() { return path.resolve(REPO, sh('git rev-parse --git-common-dir', { cwd: REPO }).trim(), '..'); }

/** Directory that serves a side: an existing root, or a `git archive` export of a commit (made once, reused). */
export function sideRoot(side) {
  if (side.root) return path.resolve(side.root);
  const sha = execFileSync('git', ['rev-parse', '--short=12', `${side.commit}^{commit}`], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const dir = path.join(OUT, 'roots', `${sha}-${side.copy || 1}`);
  // complete only with its marker (written last, then the directory renamed into place): an interrupted export is redone
  if (!fs.existsSync(path.join(dir, '.ab-root'))) {
    const tmp = `${dir}.tmp-${process.pid}`;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    const tar = path.join(tmp, '.export.tar');
    execFileSync('git', ['archive', '-o', tar, sha], { cwd: REPO, stdio: 'ignore' });
    execFileSync('tar', ['-xf', tar, '-C', tmp], { stdio: 'ignore' });
    fs.rmSync(tar);
    const main = mainCheckout();
    fs.symlinkSync(path.join(main, 'node_modules'), path.join(tmp, 'node_modules'));
    fs.mkdirSync(path.join(tmp, '.cache'), { recursive: true });
    fs.symlinkSync(path.join(main, '.cache/assets'), path.join(tmp, '.cache/assets'));
    fs.writeFileSync(path.join(tmp, '.ab-root'), `${sha}\n`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(tmp, dir);
  }
  return dir;
}

async function portBusy(port) { try { await fetch(`http://localhost:${port}/robots.txt`, { signal: AbortSignal.timeout(800) }); return true; } catch { return false; } }
let live = null;
async function startServer(root, port, isolate) {
  if (await portBusy(port)) throw new Error(`port ${port} is in use by another process (not started by this harness): not touching it`);
  const p = spawn(process.execPath, [path.join(root, 'tools/serve.mjs'), String(port), '--assets-from', ...(isolate ? ['--isolate'] : [])], { cwd: root, stdio: 'ignore' });
  live = p;
  for (let i = 0; i < 100; i++) {
    if (p.exitCode != null) break;
    if (await portBusy(port)) return p;
    await sleep(150);
  }
  await stopServer(p);
  throw new Error(`server on ${port} did not start${p.exitCode != null ? ` (exit ${p.exitCode})` : ''}`);
}
/** Stops this harness's own server child: SIGTERM, then SIGKILL after 3 s. */
async function stopServer(p) {
  if (!p || p.exitCode != null || p.signalCode != null) { live = null; return; }
  const done = new Promise((r) => p.once('exit', r));
  p.kill('SIGTERM');
  if (await Promise.race([done.then(() => true), sleep(3000).then(() => false)]) === false) { p.kill('SIGKILL'); await Promise.race([done, sleep(2000)]); }
  live = null;
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { if (live) live.kill(); process.exit(130); });

// ------------------------------------------------------------------------------------------ host state
const LOOP = () => { const t0 = performance.now(); let x = 0; for (let i = 0; i < 2e7; i++) x = (x + i * 7) % 1000003; return { ms: performance.now() - t0, x }; };
const med7 = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
function nodeLoopMs() { const r = []; for (let k = 0; k < 7; k++) r.push(LOOP().ms); return +med7(r).toFixed(2); }
async function pageLoopMs(page) { const r = []; for (let k = 0; k < 7; k++) r.push((await page.evaluate(LOOP)).ms); return +med7(r).toFixed(2); }
const tryRun = (f) => { try { return f(); } catch { return null; } };

/** Host snapshot: load average, top 5 processes by CPU, power / thermal state, screen lock, Node-side loop. */
export function hostSnapshot() {
  const t = new Date().toISOString();
  const la = tryRun(() => sh('sysctl -n vm.loadavg').match(/[\d.]+/g).map(Number));
  // top's first sample has no CPU deltas (every process reads 0 %): take the second one
  const top = tryRun(() => { const o = sh('top -l 2 -s 1 -n 5 -o cpu -stats pid,command,cpu', { timeout: 10000 }); const i = o.lastIndexOf('Processes:'); return o.slice(i).split('\n').filter((l) => /^(CPU usage|Load Avg|\s*\d+\s)/.test(l)).map((l) => l.trim()); });
  const therm = tryRun(() => sh('pmset -g therm').trim());
  const batt = tryRun(() => sh('pmset -g batt').trim());
  const g = tryRun(() => sh('pmset -g'));
  const asr = tryRun(() => sh('pmset -g assertions'));
  const root = tryRun(() => sh('ioreg -n Root -d1'));
  const speed = therm && /CPU_Speed_Limit\s*=\s*(\d+)/.exec(therm);
  return {
    t, load1: la ? la[0] : null, load5: la ? la[1] : null, load15: la ? la[2] : null, top,
    therm, thermalWarning: therm ? (therm.split('\n').some((l) => /warning level/i.test(l) && !/^Note: No /.test(l.trim())) || (speed && Number(speed[1]) < 100)) : null,
    onAC: batt ? /AC Power/.test(batt) : null, batt: batt ? batt.split('\n').slice(-1)[0].trim() : null,
    powermode: g ? ((/\bpowermode\s+(\d)/.exec(g) || [])[1] ?? null) : null, lowPower: g ? /\blowpowermode\s+1/.test(g) : null,
    displayOn: asr ? /display is on/i.test(asr) : null,
    assertions: asr ? asr.split('\n').filter((l) => /^\s+(PreventUserIdleDisplaySleep|PreventUserIdleSystemSleep|PreventSystemSleep|UserIsActive)\s/.test(l)).map((l) => l.trim().replace(/\s+/g, ' ')) : null,
    locked: root ? /CGSSessionScreenIsLocked"?\s*=\s*Yes/.test(root) : null,
    nodeLoopMs: nodeLoopMs(), gpuBusy: gpuBusy(),
  };
}

/** Scheduling state of this harness's browser processes (renderer / GPU): priority, nice, CPU %. */
function browserProcs() {
  return tryRun(() => {
    const rows = sh('ps -A -o pid=,ppid=,pri=,nice=,%cpu=,args=').split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/.exec(l)).filter(Boolean)
      .map((m) => ({ pid: +m[1], ppid: +m[2], pri: m[3], nice: m[4], cpu: +m[5], args: m[6] }));
    const mine = new Set([process.pid]);
    let grew = true;
    while (grew) { grew = false; for (const r of rows) if (!mine.has(r.pid) && mine.has(r.ppid)) { mine.add(r.pid); grew = true; } }
    return rows.filter((r) => mine.has(r.pid) && /--type=(renderer|gpu-process)/.test(r.args)).map((r) => ({ type: /--type=(\S+)/.exec(r.args)[1], pid: r.pid, pri: r.pri, nice: r.nice, cpu: r.cpu }));
  });
}

/** CPU seconds of a `ps` time field ([[dd-]hh:]mm:ss.ss). */
const psSecs = (t) => { const [d, rest] = t.includes('-') ? t.split('-') : [0, t]; return rest.split(':').reduce((s, x) => s * 60 + Number(x), 0) + Number(d) * 86400; };
/** Machine CPU (per-core busy ms from os.cpus()) and the CPU time of this harness's own process tree (servers, browsers). */
function cpuSample() {
  const cores = os.cpus().map((c) => ({ busy: c.times.user + c.times.nice + c.times.sys + c.times.irq, all: c.times.user + c.times.nice + c.times.sys + c.times.irq + c.times.idle }));
  let others = null;
  const mine = tryRun(() => {
    const rows = sh('ps -A -o pid=,ppid=,time=,comm=').split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l)).filter(Boolean)
      .map((m) => ({ pid: +m[1], ppid: +m[2], s: psSecs(m[3]), comm: m[4].trim() }));
    const set = new Set([process.pid]);
    let grew = true;
    while (grew) { grew = false; for (const r of rows) if (!set.has(r.pid) && set.has(r.ppid)) { set.add(r.pid); grew = true; } }
    others = new Map(rows.filter((r) => !set.has(r.pid)).map((r) => [r.pid, { s: r.s, comm: r.comm }]));
    return rows.filter((r) => set.has(r.pid)).reduce((a, r) => a + r.s, 0);
  });
  return { t: Date.now(), cores, mine, others };
}
/**
 * Background CPU between two samples: machine busy cores (sum over cores of busy share), this harness's own tree (cores),
 * other processes = the difference; per-core busy shares (os.cpus() order) for the P / E cluster split.
 * (A process that exits between the samples drops out of `mine`: its CPU counts as "other"; servers and browsers stay up
 * across a window.)
 */
function cpuDelta(a, b) {
  if (!a || !b) return null;
  const wall = (b.t - a.t) / 1000;
  const per = b.cores.map((c, i) => { const db = c.busy - a.cores[i].busy, da = c.all - a.cores[i].all; return da > 0 ? db / da : 0; });
  const machine = per.reduce((s, x) => s + x, 0);
  const mine = a.mine != null && b.mine != null ? (b.mine - a.mine) / wall : null;
  const r2 = (x) => (x == null ? null : +x.toFixed(2));
  // clusters: os.cpus() lists the efficiency cores first on Apple Silicon (hw.perflevel1), then the performance cores
  // in clusters of PCLUSTER (6 on M4 Max: checked against per-core load patterns; on other machines read it as a hint)
  const cl = { E: r2(per.slice(0, NE).reduce((s, x) => s + x, 0)) };
  for (let i = NE, k = 1; i < per.length; i += PCLUSTER, k++) cl[`P${k}`] = r2(per.slice(i, i + PCLUSTER).reduce((s, x) => s + x, 0));
  // processes outside the tree, alive at both samples: the five largest, and the largest browser (R10)
  let top = null, foreignBrowser = null;
  if (a.others && b.others) {
    const list = [];
    // (a process started between the samples: all its CPU time falls inside; one that exited before the second is missed)
    for (const [pid, x] of b.others) { const y = a.others.get(pid), same = y && y.comm === x.comm; list.push({ pid, comm: x.comm.split('/').pop().slice(0, 40), cores: (same ? x.s - y.s : x.s) / wall, browser: BROWSER_RE.test(x.comm) }); }
    top = list.sort((p, q) => q.cores - p.cores).slice(0, 5).map((p) => ({ pid: p.pid, comm: p.comm, cores: +p.cores.toFixed(3) }));
    foreignBrowser = +list.filter((p) => p.browser).reduce((m, p) => Math.max(m, p.cores), 0).toFixed(3);
  }
  const pGap = mine == null ? null : r2(Object.entries(cl).filter(([k]) => k !== 'E').reduce((s, [, v]) => s + v, 0) - mine);
  return { wall: r2(wall), machineCores: r2(machine), mineCores: r2(mine), otherCores: mine == null ? null : r2(Math.max(0, machine - mine)), clusters: cl, perCore: per.map((x) => +x.toFixed(2)), foreignBrowser, top, pGap };
}
const BROWSER_RE = /chrome|chromium|headless|playwright|webkit|firefox|safari/i;
const NE = Number(tryRun(() => sh('sysctl -n hw.perflevel1.logicalcpu').trim()) || 0);
const PCLUSTER = 6;

/**
 * Wait until other processes leave the CPU mostly idle: background CPU (cpuDelta otherCores over 2 s samples) <= max
 * for 3 samples in a row, up to maxMs (R9: a run whose wait timed out is excluded).
 */
async function waitCpuQuiet(max = 1.5, maxMs = 120000) {
  const t0 = Date.now(), seen = [];
  let a = cpuSample();
  while (Date.now() - t0 < maxMs) {
    await sleep(2000);
    const b = cpuSample(), d = cpuDelta(a, b);
    a = b;
    seen.push(d ? d.otherCores : null);
    if (seen.length >= 3 && seen.slice(-3).every((x) => x != null && x <= max)) return { waitedMs: Date.now() - t0, samples: seen.slice(-6), quiet: true };
  }
  return { waitedMs: Date.now() - t0, samples: seen.slice(-6), quiet: false };
}

/**
 * R10: wait until no browser process outside this harness's tree uses >= 1 % of a core (2-s samples, 3 in a row, up to
 * maxMs; a run whose wait timed out is excluded).
 */
async function waitForeignQuiet(max = 0.01, maxMs = 120000) {
  const t0 = Date.now(), seen = [];
  let a = cpuSample();
  while (Date.now() - t0 < maxMs) {
    await sleep(2000);
    const b = cpuSample(), d = cpuDelta(a, b);
    a = b;
    seen.push(d ? { cores: d.foreignBrowser, top: d.top && d.top.slice(0, 3) } : null);
    if (seen.length >= 3 && seen.slice(-3).every((x) => x && x.cores != null && x.cores < max)) return { waitedMs: Date.now() - t0, samples: seen.slice(-3), quiet: true };
  }
  return { waitedMs: Date.now() - t0, samples: seen.slice(-3), quiet: false };
}

/** This harness's own browser processes (descendants matching BROWSER_RE): pids to check after a close. */
function ownBrowserPids() {
  return tryRun(() => {
    const rows = sh('ps -A -o pid=,ppid=,comm=').split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: +m[1], ppid: +m[2], comm: m[3] }));
    const set = new Set([process.pid]);
    let grew = true;
    while (grew) { grew = false; for (const r of rows) if (!set.has(r.pid) && set.has(r.ppid)) { set.add(r.pid); grew = true; } }
    return rows.filter((r) => set.has(r.pid) && BROWSER_RE.test(r.comm)).map((r) => ({ pid: r.pid, comm: r.comm.trim() }));
  }) || [];
}
/**
 * After a browser close: wait up to 5 s for its processes ({ pid, comm } taken before the close) to exit, then SIGKILL
 * the rest, each only if its pid still runs the same command (no reused pid is signalled).
 */
async function reapBrowser(procs) {
  const alive = () => procs.filter(({ pid }) => { try { process.kill(pid, 0); return true; } catch { return false; } });
  for (let i = 0; i < 25 && alive().length; i++) await sleep(200);
  const left = [];
  for (const { pid, comm } of alive()) {
    const now = tryRun(() => sh(`ps -o comm= -p ${pid}`).trim());
    if (now !== comm) continue;
    try { process.kill(pid, 'SIGKILL'); left.push({ pid, comm: comm.split('/').pop() }); } catch {}
  }
  return left;
}

/**
 * GPU busy after a browser close: samples every 0.7 s, always through 3 s (the old single reading, at3s), until 3
 * samples in a row are <= max, or maxMs. value = the last of those 3 (or the highest of the last 3 samples when it
 * never held: then R4 excludes); decayMs = when the low run began.
 */
async function gpuDecay(max = 25, maxMs = 15000) {
  const t0 = Date.now(), samples = [];
  let at3s = null, low = 0, lowFrom = null;
  while (true) {
    const b = gpuBusy(), t = Date.now() - t0;
    samples.push([t, b]);
    if (b == null) return { value: null, decayMs: null, samples, at3s };
    if (at3s == null && t >= 3000) at3s = b;
    if (b <= max) { if (!low) lowFrom = t; low++; } else low = 0;
    if (low >= 3 && at3s != null) return { value: b, decayMs: lowFrom, samples, at3s };
    if (t >= maxMs) return { value: low >= 3 ? b : Math.max(...samples.slice(-3).map((x) => x[1])), decayMs: null, samples, at3s };
    await sleep(700);
  }
}

/** Wait until ioreg GPU busy <= 5 % for 3 samples in a row, up to maxMs. */
async function waitGpuQuiet(maxMs = 120000) {
  const t0 = Date.now(), seen = [];
  while (Date.now() - t0 < maxMs) {
    const b = gpuBusy(); seen.push(b);
    if (b == null) return { waitedMs: 0, samples: seen, quiet: null, last: null };
    if (seen.length >= 3 && seen.slice(-3).every((x) => x <= 5)) return { waitedMs: Date.now() - t0, samples: seen.slice(-6), quiet: true, last: b };
    await sleep(700);
  }
  return { waitedMs: Date.now() - t0, samples: seen.slice(-6), quiet: false, last: seen[seen.length - 1] };
}

const leftovers = [];   // browser processes of this harness that outlived close() (killed; logged per run)
async function calibrate(base) {
  const { browser, page } = await launch({ width: 400, height: 300 });
  try { await page.goto(`${base}robots.txt`); return await pageLoopMs(page); } finally {
    const pids = ownBrowserPids();
    await browser.close();
    const left = await reapBrowser(pids);
    if (left.length) leftovers.push({ at: 'calibrate', pids: left });
  }
}

// ------------------------------------------------------------------------------------------ in-page measurement
const pageState = (page) => page.evaluate(() => {
  const g = window.__game, r = g.renderer;
  return { quality: g.quality && g.quality.id, pr: +r.getPixelRatio().toFixed(2), canvas: [r.domElement.width, r.domElement.height], pacing: g.pacing ? g.pacing.mode : null, t: new Date().toISOString() };
});
async function taskMs(cdp) { const m = (await cdp.send('Performance.getMetrics')).metrics; const f = m.find((x) => x.name === 'TaskDuration'); return f ? f.value * 1000 : null; }

/** Per-half metrics of the probe frames since the last mark, split at time `tMid` (performance.now ms). */
const halvesOf = (page, tMid) => page.evaluate((mid) => {
  const fr = window.__perf.frames.slice(window.__perf.markIdx || 0).filter((f) => f.dt > 0);
  const part = (list) => {
    const dr = list.filter((f) => f.drawn);
    const n = dr.length || 1;
    return { drawn: dr.length, render: list.reduce((s, f) => s + (f.sub.render || 0), 0) / n, cpu: dr.reduce((s, f) => s + f.cpu, 0) / n };
  };
  return [part(fr.filter((f) => f.t < mid)), part(fr.filter((f) => f.t >= mid))];
}, tMid);

async function window_(page, cdp, ms) {
  await page.evaluate(() => { const P = window.__perf; if (P.wrapPerAircraft) P.wrapPerAircraft(); P.mark(); });
  const start = await pageState(page);
  const c0 = cpuSample();
  const k0 = await taskMs(cdp), w0 = Date.now();
  await sleep(ms / 2);
  const tMid = await page.evaluate(() => performance.now());
  const k1 = await taskMs(cdp), w1 = Date.now();
  await sleep(ms / 2);
  const k2 = await taskMs(cdp), w2 = Date.now();
  const host = cpuDelta(c0, cpuSample());
  const s = await page.evaluate(() => window.__perf.summary());
  const end = await pageState(page);
  const h = await halvesOf(page, tMid);
  const ps = s.perSec || {}, pd = ps.perDrawn || {}, sub = ps.sub || {};
  const secs = (w2 - w0) / 1000, drawn = (ps.drawnFps || 0) * (s.secs || secs);
  const r3 = (x) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(3));
  const taskHalf = [k1 != null && k0 != null ? (k1 - k0) / ((w1 - w0) / 1000) : null, k2 != null && k1 != null ? (k2 - k1) / ((w2 - w1) / 1000) : null];
  return {
    start, end, secs: s.secs, drawnFps: ps.drawnFps, fps: s.fps,
    render: ps.drawnFps ? r3((sub.render || 0) / ps.drawnFps) : null, world: r3(sub.world), cpu: r3(pd.cpuMs), gpu: r3(pd.gpuMs), gpuSamples: s.gpuMs ? s.gpuMs.samples : 0,
    task: k2 != null && k0 != null ? r3((k2 - k0) / secs) : null, taskPerDrawn: k2 != null && k0 != null && drawn ? r3((k2 - k0) / drawn) : null,
    aux: r3(['rig', 'camera', 'hud', 'audio'].reduce((t, k) => t + (sub[k] || 0), 0)),
    drawsMain: pd.drawsMain, draws: pd.draws, ktris: pd.ktris, sub: Object.fromEntries(Object.entries(sub).map(([k, v]) => [k, r3(v)])),
    halves: { render: h.map((x) => r3(x.render)), cpu: h.map((x) => r3(x.cpu)), task: taskHalf.map(r3), drawn: h.map((x) => x.drawn) },
    hitches: s.hitches, longTasks: s.longTasks, heapMB: s.heapMB, host,
  };
}

/** The fly scenario (?sim=worker comparisons): airborne over SFO toward the city, autopilot on, throttle 7. */
async function startFly(page) {
  await page.evaluate(() => {
    const g = window.__game, fl = g.flight, rad = (d) => d * Math.PI / 180;
    if (fl.__perfStep) { fl.step = fl.__perfStep; delete fl.__perfStep; }
    const cr = g.cameraRig; if (cr.__origUpdate) { cr.update = cr.__origUpdate; delete cr.__origUpdate; }
    fl.reset({ x: 0, z: -600, heading: rad(353), altitude: 700, speed: g.def.spec.spawnSpeed }, g.world);
    g.paused = false; cr.setMode('chase'); if (cr.reset) cr.reset();
  });
  const tap = async (code) => { await page.keyboard.down(code); await sleep(60); await page.keyboard.up(code); };
  await tap('Digit7'); await sleep(300); await tap('KeyO'); await sleep(500);
  const ap = () => page.evaluate(() => { const v = window.__game.view || window.__game.flight; return v.autopilot ? !!v.autopilot.on : null; });
  if ((await ap()) === false) { await tap('KeyO'); await sleep(500); }
}
const flyState = (page) => page.evaluate(() => {
  const g = window.__game, v = g.view || g.flight, p = v.position;
  return { crashed: !!v.crashed, ap: v.autopilot ? !!v.autopilot.on : null, pos: [Math.round(p.x), Math.round(p.y), Math.round(p.z)], tick: g.simHost ? g.simHost.tick : null };
});

/** The fixed loop in a dedicated worker of the page (the CDP throttle does not reach workers). */
const workerLoopMs = (page) => page.evaluate(async () => {
  const src = 'onmessage = () => { const r = []; for (let k = 0; k < 7; k++) { const t0 = performance.now(); let x = 0; for (let i = 0; i < 2e7; i++) x = (x + i * 7) % 1000003; r.push(performance.now() - t0 + (x < 0 ? 1 : 0)); } r.sort((a, b) => a - b); postMessage(r[3]); };';
  const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  const ms = await new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage(0); });
  w.terminate();
  return ms;
});

// ------------------------------------------------------------------------------------------ one run
export async function runOne({ plan, arm, run, sideName, side, root, log }) {
  const P = PROFILES[plan.profile];
  const port = PORTS[sideName], base = `http://localhost:${port}/`;
  const rec = { tag: plan.tag, arm: arm.name, aa: !!arm.aa, idx: run.idx, block: run.block, pos: run.pos, order: run.order, side: sideName, root, base, page: side.page || 'index.html', extra: side.extra || '', expectApi: side.api || null, profile: plan.profile, cpu: P.cpu, t0: new Date().toISOString() };
  let browser = null, srv = null;
  try {
    // background CPU first, then the GPU: the GPU reading (R4) is the one taken right before the run
    leftovers.length = 0;
    rec.cpuQuiet = await waitCpuQuiet();
    rec.foreignQuiet = await waitForeignQuiet();
    rec.quiet = await waitGpuQuiet();
    rec.gpuBusyBefore = rec.quiet.last;
    rec.host = { before: hostSnapshot() };
    srv = await startServer(root, port, plan.isolate);
    rec.calBefore = await calibrate(base);
    const L = await launch({ engine: P.engine, width: P.width, height: P.height, dpr: P.dpr, gl: 'light', heap: false, cpuThrottle: P.cpu, hasTouch: P.touch, isMobile: P.mobile });
    browser = L.browser;
    const { page, cdp } = L;
    await cdp.send('Performance.enable');
    rec.tNav = new Date().toISOString();
    const M = MAPS[plan.map];
    rec.map = plan.map;
    rec.loadS = await openGame(page, { aircraft: plan.aircraft, spawn: M.spawn, quality: P.quality, pr: P.pr, extra: `${P.extra}${M.extra}&telemetry=0${plan.gpu ? '&gputime=1' : ''}${side.extra || ''}`, base, pageName: rec.page, timeout: 300000 });
    rec.info = await page.evaluate(() => { const g = window.__game, b = g.backend; return { backend: b ? { kind: b.kind, api: b.api, isNode: !!b.isNode } : { kind: 'webgl', api: 'webgl' }, quality: g.quality && g.quality.id, deviceClass: g.quality && g.quality.deviceClass, coi: window.crossOriginIsolated, sim: g.simHost ? `${g.simHost.kind || 'thread'}${g.simHost.transport ? '/' + g.simHost.transport : ''}` : null }; });
    rec.backend = rec.info.backend;
    await attach(page, { gpu: !!plan.gpu, subs: true });
    if (P.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
    const loops = rec.loops = [];
    const sample = async (at) => { const ms = await pageLoopMs(page); loops.push({ at, ms, ratio: +(ms / rec.calBefore).toFixed(3), t: new Date().toISOString() }); };
    await sample('load');
    // (as tools/perf/matrix.mjs: some Chromium builds drop the CDP throttle on navigation; below 60 % of it the run fails)
    if (P.cpu > 1 && loops[0].ratio < 0.6 * P.cpu) throw new Error(`CPU throttle not in effect: ${loops[0].ratio}x measured, ${P.cpu}x requested`);
    if (plan.workerLoop) rec.workerLoopMs = +(await workerLoopMs(page)).toFixed(2);
    // warm-up: at least minWarmS of rendering since the first playable frame
    const sinceReady = async () => page.evaluate(() => (performance.now() - window.__game.readyAt) / 1000);
    const left = plan.minWarmS - (await sinceReady());
    if (left > 0) await sleep(left * 1000);
    rec.procs = browserProcs();
    rec.poses = {};
    for (const pose of plan.poses) {
      const p = { t0: new Date().toISOString() };
      try {
        if (pose === 'fly-sfo') {
          await sample(`${pose}:before`);
          await startFly(page);
          await sleep(plan.flyWarmS * 1000);
          p.settled = true;
        } else {
          await setPose(page, pose, { hold: 'step' });
          await sample(`${pose}:before`);
          const st = await settle(page, { minMs: 3000, maxMs: plan.settleMax || 25000, quietMs: 1500, drawsMs: 1000 });
          p.settled = st.idle; p.settleMs = st.ms;
          await sleep(400);
          // pacingSteadyS (plan field, default 0 = off): the window opens only once the game's frame pacing mode has
          // been unchanged for that long (a ground pose goes 'parked' 4 s after the last motion), bounded by settleMax
          if (plan.pacingSteadyS > 0) {
            const mode = () => page.evaluate(() => (window.__game.pacing ? window.__game.pacing.mode : null));
            let m = await mode(), since = Date.now();
            const until = Date.now() + Math.max(0, (plan.settleMax || 25000) - st.ms);
            while (Date.now() - since < plan.pacingSteadyS * 1000 && Date.now() < until) {
              await sleep(250);
              const now = await mode();
              if (now !== m) { m = now; since = Date.now(); }
            }
            p.pacingSteady = { mode: m, ok: m != null && Date.now() - since >= plan.pacingSteadyS * 1000 };
            if (!p.pacingSteady.ok) p.settled = false;
          }
        }
        p.sinceReadyS = +(await sinceReady()).toFixed(1);
        Object.assign(p, await window_(page, cdp, pose === 'fly-sfo' ? plan.flyMs : plan.ms));
        // (with pacingSteadyS: a window whose start and end pacing differ is not settled, R6)
        if (plan.pacingSteadyS > 0 && p.start && p.end && p.start.pacing !== p.end.pacing) p.settled = false;
        if (pose === 'fly-sfo') p.fly = await flyState(page);
        await sample(`${pose}:after`);
      } catch (e) { p.error = String(e && e.message || e); }
      p.t1 = new Date().toISOString();
      rec.poses[pose] = p;
      log(`    ${pose.padEnd(13)} render ${p.render} ms/drawn, cpu ${p.cpu}, task ${p.task} ms/s, world ${p.world} ms/s, gpu ${p.gpu}, draws ${p.drawsMain}, fps ${p.drawnFps}, halves ${JSON.stringify(p.halves && p.halves[plan.primary])}, other CPU ${p.host && p.host.otherCores} cores${p.fly ? ` fly ${JSON.stringify(p.fly)}` : ''}${p.error ? ` ERROR ${p.error}` : ''}`);
    }
    rec.loops = loops;
    rec.throttle = loops.map((l) => l.ratio);
    rec.loopMs = +(loops.reduce((s, l) => s + l.ms, 0) / loops.length).toFixed(2);
    rec.pageErrors = L.log.errors.slice(0, 10);
    rec.http = L.log.http.slice(0, 5);
    if (srv.exitCode != null || srv.signalCode != null) throw new Error(`server on ${port} exited during the run (${srv.exitCode ?? srv.signalCode})`);
  } catch (e) {
    rec.error = String(e && e.stack || e);
  } finally {
    if (browser) {
      const pids = ownBrowserPids();
      await browser.close().catch(() => {});
      const left = await reapBrowser(pids);
      if (left.length) leftovers.push({ at: 'run', pids: left });
    }
    // R4 after close (from pilot 4 on): GPU busy sampled every 0.7 s, through 3 s at least, until 3 samples in a row are
    // <= 25 % or 15 s; gpuBusyAfterClose = the last of those, else the highest of the last 3 (then R4 excludes)
    rec.gpuAfter = await gpuDecay();
    rec.gpuBusyAfterClose = rec.gpuAfter.value;
    if (srv) { try { rec.calAfter = await calibrate(base); } catch (e) { rec.calAfterError = String(e.message || e); } }
    await stopServer(srv);
    rec.host = { ...(rec.host || {}), after: hostSnapshot() };
    rec.leftover = leftovers.slice();
    rec.t1 = new Date().toISOString();
  }
  return rec;
}

// ------------------------------------------------------------------------------------------ session
async function main() {
  const file = arg('--config', null);
  if (!file) { console.error('usage: node tools/perf/ab.mjs --config <plan.json> [--dry] [--smoke] [--resume]'); process.exit(2); }
  const plan = loadPlan(file);
  if (flag('--smoke')) { plan.tag = `${plan.tag}-smoke`; plan.blocks = 1; plan.extraBlocks = 0; }
  const harness = tryRun(() => sh('git rev-parse --short=12 HEAD', { cwd: REPO }).trim() + (sh('git status --porcelain tools/perf', { cwd: REPO }).trim() ? '+dirty' : ''));
  const arms = plan.arms.map((a, i) => ({ ...a, sched: schedule(plan.blocks, plan.seed * 1000 + i) }));
  const out = path.join(OUT, `${plan.tag}.jsonl`);
  const logFile = path.join(OUT, `${plan.tag}.log`);
  const log = (s) => { const l = `${new Date().toISOString().slice(11, 19)} ${s}`; console.log(l); fs.appendFileSync(logFile, l + '\n'); };
  const est = arms.length * plan.blocks * 4;
  log(`plan ${plan.tag}: ${plan.profile}, map ${plan.map}, poses ${plan.poses.join(',')}, ${arms.map((a) => `${a.name} [${a.sched.runs.map((r) => r.side).join('')}]`).join(' | ')}; ${est} runs`);
  if (flag('--dry')) { for (const a of arms) log(`  ${a.name}: A ${JSON.stringify(a.A)} B ${JSON.stringify(a.B)}`); return; }
  const resume = flag('--resume');
  if (fs.existsSync(out) && !resume) throw new Error(`${out} exists: pick another tag (or --resume a paused session)`);
  const done = new Set(resume && fs.existsSync(out) ? fs.readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => { const r = JSON.parse(l); return `${r.arm}:${r.idx}`; }) : []);
  if (resume) log(`resume: ${done.size} runs already measured`);
  const since = new Date().toISOString();
  let foreignWaitedMs = 0;   // R10 waits of this process (stop at STOP.foreignWaitMin minutes)
  for (const a of arms) { a.roots = { A: sideRoot(a.A), B: sideRoot(a.B) }; log(`  ${a.name}: A ${a.roots.A} ${a.A.page || 'index.html'}${a.A.extra || ''} | B ${a.roots.B} ${a.B.page || 'index.html'}${a.B.extra || ''}`); }
  // the machine must not idle-sleep or dim during the session: an assertion held only while this process lives
  if (plan.caffeinate) spawn('caffeinate', ['-dims', '-w', String(process.pid)], { stdio: 'ignore' }).unref();
  const metaFile = path.join(OUT, `${plan.tag}.meta.json`);
  let started = new Date().toISOString(), harness0 = harness, resumes = [];
  if (resume && fs.existsSync(out)) {
    // a resumed session must be the same plan (the schedule and the sides follow from it); the first harness sha is kept
    if (!fs.existsSync(metaFile)) throw new Error(`--resume: ${metaFile} missing`);
    const old = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (JSON.stringify(old.plan) !== JSON.stringify(plan)) throw new Error('--resume: the plan differs from the paused session\'s');
    if (JSON.stringify(old.rule) !== JSON.stringify(RULE)) throw new Error('--resume: the exclusion rule differs from the paused session\'s');
    started = old.started; harness0 = old.harness; resumes = [...(old.resumes || []), { at: new Date().toISOString(), harness, done: done.size }];
  }
  const writeMeta = () => fs.writeFileSync(metaFile, JSON.stringify({ plan, harness: harness0, resumes, rule: RULE, started, arms: arms.map((a) => ({ name: a.name, aa: !!a.aa, A: a.A, B: a.B, world: a.world, drawsCheck: a.drawsCheck, noExtra: !!a.noExtra, roots: a.roots, schedule: a.sched })) }, null, 1));
  // resuming into a still busy machine: stop again before measuring anything
  if (resumes.length) {
    const q = await waitCpuQuiet(), f = q.quiet ? await waitForeignQuiet() : null;
    if (!q.quiet || !f.quiet) { log(`PAUSED ${new Date().toISOString()}: still not quiet at resume (background CPU ${JSON.stringify(q.samples)}${f ? `, foreign browsers ${JSON.stringify(f.samples)}` : ''}); nothing measured`); process.exit(3); }
  }
  writeMeta();
  // stop state: per arm evaluate() on its complete pairs (medians over all the arm's runs, as the rule); pairs and runs
  // counted since this process started
  const sessionState = (pairEnd) => {
    const every = fs.readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)), all = every.filter((r) => r.t0 >= since);
    const status = new Map(), pairs = { done: 0, posePairs: 0, machineExcluded: 0 }, cells = [];
    for (const a of arms) {
      const ar = every.filter((r) => r.arm === a.name), have = new Set(all.filter((r) => r.arm === a.name).map((r) => r.idx));
      const complete = a.sched.pairs.filter((p) => have.has(p.a) && have.has(p.b));
      if (!complete.length) continue;
      const ev = evaluate(ar, complete, { cpu: PROFILES[plan.profile].cpu, poses: plan.poses, primary: plan.primary, worldPerSide: (a.world || plan.world) === 'per-side', checkDraws: a.drawsCheck ?? plan.drawsCheck });
      for (const [idx, x] of runStatus(ev)) status.set(`${a.name}:${idx}`, x);
      const pc = posePairCount(ev);
      pairs.done += complete.length; pairs.posePairs += pc.posePairs; pairs.machineExcluded += pc.machineExcluded;
      for (const [pose, c] of Object.entries(pc.cells)) cells.push(`${a.name}/${pose} ${c.valid}/${c.complete}${c.content ? ` (content ${c.content})` : ''}`);
    }
    const runs = all.sort((x, y) => (x.t0 < y.t0 ? -1 : 1)).map((r) => ({ t: r.t0, excluded: status.has(`${r.arm}:${r.idx}`) ? status.get(`${r.arm}:${r.idx}`) : null, quietTimedOut: !!((r.cpuQuiet && r.cpuQuiet.quiet === false) || (r.foreignQuiet && r.foreignQuiet.quiet === false)) }));
    const tail = runs.slice(-6).map((r) => (r.excluded == null ? (r.quietTimedOut ? 'q' : '?') : r.excluded ? 'x' : 'o')).join('');
    return { pairs, cells, tail, check: stopCheck(runs, pairs, STOP, { pairEnd }) };
  };
  const doBlock = async (a, b, sched) => {
    for (const run of sched.runs.filter((r) => r.block === b)) {
      if (done.has(`${a.name}:${run.idx}`)) continue;
      const side = a[run.side];
      log(`[${a.name} block ${b + 1} ${run.order} run ${run.pos + 1}/4] side ${run.side} ${side.commit || side.root} ${side.page || 'index.html'}${side.extra || ''}`);
      const rec = await runOne({ plan, arm: a, run, sideName: run.side, side, root: a.roots[run.side], log });
      fs.appendFileSync(out, JSON.stringify(rec) + '\n');
      foreignWaitedMs += Math.max(0, ((rec.foreignQuiet && rec.foreignQuiet.waitedMs) || 0) - 6000);   // (beyond the minimum 3 samples)
      log(`  done: waited ${rec.quiet && (rec.quiet.waitedMs / 1000).toFixed(1)} s (GPU ${rec.gpuBusyBefore} %) + ${rec.cpuQuiet && (rec.cpuQuiet.waitedMs / 1000).toFixed(0)} s (background CPU ${rec.cpuQuiet && JSON.stringify(rec.cpuQuiet.samples)}) + ${rec.foreignQuiet && (rec.foreignQuiet.waitedMs / 1000).toFixed(0)} s (foreign browsers, ${(foreignWaitedMs / 60000).toFixed(1)} min in all${rec.foreignQuiet && !rec.foreignQuiet.quiet ? `, timed out: ${JSON.stringify(rec.foreignQuiet.samples[rec.foreignQuiet.samples.length - 1])}` : ''}), leftover ${JSON.stringify(rec.leftover || [])}, host loop ${rec.host.before && rec.host.before.nodeLoopMs} ms, cal ${rec.calBefore} -> ${rec.calAfter} ms, throttle ${JSON.stringify(rec.throttle)}, loop ${rec.loopMs} ms, load ${rec.host.before && rec.host.before.load1}, ${rec.info ? `${rec.info.backend.api} ${rec.info.quality} ${rec.info.sim}` : ''}${rec.error ? ` ERROR ${rec.error.split('\n')[0]}` : ''}`);
      const pairEnd = run.pos % 2 === 1;
      let st = { check: { stop: false } };
      try {
        st = sessionState(pairEnd);
        log(`  session since ${since.slice(11, 19)}: ${st.pairs.machineExcluded}/${st.pairs.posePairs} pose-pairs machine-excluded (${st.pairs.done} complete pairs), last runs ${st.tail}; valid/complete per cell (not a stop): ${st.cells.join(', ')}`);
      } catch (e) { log(`  stop check failed (measurement continues): ${e.message}`); }
      // the R10 wait budget: at a pair's end, or on a run excluded by its own timed-out wait (no pair straddles a pause)
      const foreignOut = !!(rec.foreignQuiet && rec.foreignQuiet.quiet === false);
      if (!st.check.stop && (pairEnd || foreignOut) && foreignWaitedMs > STOP.foreignWaitMin * 60000) st.check = { stop: true, rule: 'foreign', why: `${(foreignWaitedMs / 60000).toFixed(1)} min waited on foreign browsers beyond the minimum (R10)` };
      if (st.check.stop) {
        writeMeta();
        log(`PAUSED ${new Date().toISOString()}: ${st.check.why}; continue with --resume`);
        process.exit(3);
      }
    }
  };
  for (let b = 0; b < plan.blocks; b++) for (const a of arms) await doBlock(a, b, a.sched);
  // extra blocks (exclusion flags only): an arm with fewer than 6 valid pairs at some pose gets one more block, up to extraBlocks
  for (let x = 0; x < plan.extraBlocks; x++) {
    const runs = fs.readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    for (const a of arms) {
      if (a.noExtra) continue;   // (an arm can opt out, e.g. the A/A arms: extra blocks go to the comparison)
      const nb = plan.blocks + x;
      // decided on the blocks before nb only (a resumed session may already hold part of block nb: then it is finished)
      const ar = runs.filter((r) => r.arm === a.name), begun = ar.some((r) => r.block === nb);
      const ev = evaluate(ar.filter((r) => r.block < nb), a.sched.pairs, { cpu: PROFILES[plan.profile].cpu, poses: plan.poses, primary: plan.primary, worldPerSide: (a.world || plan.world) === 'per-side', checkDraws: a.drawsCheck ?? plan.drawsCheck });
      const short = plan.poses.filter((p) => ev.poses[p].valid.length < RULE.minPairs || ev.poses[p].excludedShare > RULE.maxExcludedShare);
      if (!short.length && !begun) continue;
      const ext = schedule(1, plan.seed * 1000 + arms.indexOf(a), nb);   // (the arm's seeded sequence continued; run idx = block * 4 + pos)
      a.sched.runs.push(...ext.runs); a.sched.pairs.push(...ext.pairs);
      writeMeta();
      log(`extra block ${nb + 1} for ${a.name}: ${begun ? 'resumed' : `${short.join(',')} below ${RULE.minPairs} valid pairs or above a third excluded`}`);
      await doBlock(a, nb, ext);
    }
  }
  log(`window closed (last measured run ended) ${new Date().toISOString()}; results ${out}; report: node tools/perf/ab-report.mjs ${out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); if (live) live.kill(); process.exit(1); });
}

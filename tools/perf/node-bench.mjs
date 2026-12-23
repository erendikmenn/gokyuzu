#!/usr/bin/env node
// Backend comparison bench for the Ada island game (ada.html = WebGLRenderer, ada-gpu.html = WebGPURenderer on WebGPU,
// ada-gpu.html?renderer=webgl2n = its WebGL2 backend; docs/perf/webgpu-port.md). tools/perf/matrix.mjs needs the SF
// game's hooks (readyAt, rig, poses); Ada has none of them, so this measures with the backend adapter alone:
//   - first --startup s from navigation: frame intervals (hitches > 50 / 100 ms, worst), CPU of the rAF callbacks
//   - per pose (fixed camera, tools/perf/ada-shots.mjs ADA_POSES), --ms of real time after --settle ms:
//     CPU ms per frame (rAF callback), renderer.render ms (main pass), GPU ms (EXT_disjoint_timer_query_webgl2 on the
//     WebGL backends; WebGPU timestamp queries through node-backend.js createWgpuTimer: the summed passes of a frame),
//     draw calls of the main render (backend.drawCalls()), programs (backend.programCount(): GL programs on WebGL,
//     shader stages on the node path — not comparable across renderers), fps
//   node tools/perf/node-bench.mjs --out <json> [--page ada.html] [--extra '&renderer=webgl2n'] [--base http://localhost:5177/]
//        [--size 1920x1080] [--cpu 1] [--startup 30] [--settle 3000] [--ms 6000] [--only runway,fields] [--uncapped]
//   --extra '&renderer=webgpu&refreshstats=1': per pose also the node path's refresh tally (FULL / SHARED / NONE per
//   material key and cause, src/core/node-backend.js installRefreshTally; it costs CPU per draw, so timings of such a run
//   are not comparable with a normal run)
import { chromium } from 'playwright';
import { newSilentPage } from '../qa/silent-page.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { GPU_ARGS, UNCAPPED_ARGS, arg, flag, gpuBusy } from './lib.mjs';
// (the poses of tools/perf/ada-shots.mjs: that file runs on import, so they are repeated here)
const ADA_POSES = [
  ['runway', [0, 0, 0], null],
  ['runway-low', [-30, 26, 760], [0, 20, -200]],
  ['fields', [600, 380, 600], [1600, 40, -400]],
  ['coast', [-1500, 220, 1500], [-3500, 0, 4500]],
  ['clouds', [0, 600, 0], [2000, 1100, -3000]],
];

const out = arg('--out', null);
if (!out) { console.error('usage: node-bench.mjs --out <json> [--page ada-gpu.html] [--extra &renderer=webgl2n]'); process.exit(2); }
const base = arg('--base', 'http://localhost:5177/');
const page0 = arg('--page', 'ada.html'), extra = arg('--extra', '');
const [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const cpu = +arg('--cpu', 1), startupS = +arg('--startup', 30), settleMs = +arg('--settle', 3000), ms = +arg('--ms', 6000);
const only = arg('--only', '') ? arg('--only', '').split(',') : null;
const sleep = (t) => new Promise((r) => setTimeout(r, t));

const busy0 = gpuBusy();
// --uncapped: vsync and the frame-rate limit off (the GPU runs saturated, i.e. at its top clock: GPU ms comparable across
// backends; at 60 fps a light load lets the GPU clock down and its timer readings vary with the clock)
const browser = await chromium.launch({ args: [...GPU_ARGS, ...(flag('--uncapped') ? UNCAPPED_ARGS : []), '--enable-unsafe-webgpu'] });
const page = await newSilentPage(browser, { viewport: { width, height }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text().slice(0, 200)}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
if (cpu > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
await page.addInitScript(() => {
  const now = performance.now.bind(performance);
  const B = window.__bench = { frames: [], cur: null, t0: now() };
  const raf = window.requestAnimationFrame.bind(window);
  // (several rAF loops share one frame: callbacks with the same timestamp are one frame)
  window.requestAnimationFrame = (cb) => raf((ts) => {
    const t = now();
    let f = B.cur;
    if (!f || f.ts !== ts) { f = B.cur = { ts, t, cpu: 0, render: 0, draws: 0, gpu: null }; B.frames.push(f); if (B.frames.length > 20000) B.frames.splice(0, 10000); }
    try { cb(ts); } finally { f.cpu += now() - t; }
  });
});
const tNav = Date.now();
await page.goto(`${base}${page0}?gputime=1${extra}`);
await page.waitForFunction(() => window.__game && window.__game.renderer && window.__game.cameraRig, null, { timeout: 180000, polling: 100 });
const readyS = (Date.now() - tNav) / 1000;
await page.addStyleTag({ content: '#hud, #overlay, #loading { display: none !important; }' });
// renderer.render: CPU ms, draws, GPU timer (one query in flight)
const info = await page.evaluate(() => {
  const g = window.__game, r = g.renderer, be = g.backend, B = window.__bench;
  let timer = null;
  const glTimer = (gl) => {
    const ext = gl && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return null;
    let q = null, pending = false, open = false;
    return {
      begin() { if (pending || open) return false; q = q || gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); open = true; return true; },
      end() { if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); open = false; pending = true; } },
      poll() {
        if (!pending || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return -1;
        pending = false;
        return gl.getParameter(ext.GPU_DISJOINT_EXT) ? -1 : gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      },
    };
  };
  timer = be && be.isNode ? be.createGpuTimer(glTimer) : glTimer(r.getContext());
  let qf = null;
  const render = r.render;
  r.render = function (scene, camera) {
    const main = !r.getRenderTarget(), f = B.cur, t = performance.now();
    if (timer && qf) { const v = timer.poll(); if (v >= 0) { qf.gpu = v; qf = null; } }
    const began = main && timer && !qf && timer.begin();
    try { return render.call(this, scene, camera); } finally {
      if (began) { timer.end(); qf = f; }
      if (main && f) { f.render += performance.now() - t; f.draws += be ? be.drawCalls() : r.info.render.calls; }
    }
  };
  return { backend: be ? { kind: be.kind, api: be.api, depth: be.depth, isNode: !!be.isNode } : { kind: 'webgl' }, gpuTimer: !!timer };
});
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
// startup: the first startupS seconds after navigation (frames since the page's own t0)
const remain = startupS * 1000 - (Date.now() - tNav);
if (remain > 0) await sleep(remain);
const startup = await page.evaluate((S) => {
  const fr = window.__bench.frames.filter((f) => f.t - window.__bench.t0 <= S * 1000);
  const dts = fr.slice(1).map((f, i) => f.t - fr[i].t);
  return { frames: fr.length, over50: dts.filter((d) => d > 50).length, over100: dts.filter((d) => d > 100).length, worstMs: Math.round(Math.max(0, ...dts)), cpuMax: Math.round(Math.max(0, ...fr.map((f) => f.cpu))) };
}, startupS);
const poses = {};
for (const [name, pos, look] of ADA_POSES) {
  if (only && !only.includes(name)) continue;
  await page.evaluate(([pos, look]) => {
    const g = window.__game;
    if (!g.__rigUpdate) g.__rigUpdate = g.cameraRig.update;
    if (!look) { g.cameraRig.update = g.__rigUpdate; return; }
    g.cameraRig.update = () => { g.camera.position.set(pos[0], pos[1], pos[2]); g.camera.lookAt(look[0], look[1], look[2]); g.camera.updateMatrixWorld(); };
  }, [pos, look]);
  await sleep(settleMs);
  const i0 = await page.evaluate(() => { if (window.__nodeRefresh) window.__nodeRefresh.reset(); return window.__bench.frames.length; });
  await sleep(ms);
  // ?refreshstats=1 (--extra): the node path's refresh tally over the window (src/core/node-backend.js)
  const refresh = await page.evaluate(() => (window.__nodeRefresh ? window.__nodeRefresh.read() : null));
  const fr = await page.evaluate((i0) => window.__bench.frames.slice(i0).map((f) => [f.t, f.cpu, f.render, f.draws, f.gpu]), i0);
  const prg = await page.evaluate(() => { const be = window.__game.backend; return be ? be.programCount() : window.__game.renderer.info.programs.length; });
  const dts = fr.slice(1).map((f, i) => f[0] - fr[i][0]), gpu = fr.map((f) => f[4]).filter((x) => x != null);
  poses[name] = {
    fps: r2(fr.length / (ms / 1000)), frameP95: r2(pct(dts, 0.95)),
    cpuMs: r2(mean(fr.map((f) => f[1]))), cpuP95: r2(pct(fr.map((f) => f[1]), 0.95)),
    renderMs: r2(mean(fr.map((f) => f[2]))), gpuMs: r2(pct(gpu, 0.5)), gpuMean: r2(mean(gpu)), gpuSamples: gpu.length,
    draws: pct(fr.map((f) => f[3]), 0.5), programs: prg,
    ...(refresh ? { refresh } : {}),
  };
  const { refresh: rf, ...shown } = poses[name];
  console.log(name, JSON.stringify(shown), rf ? `refresh FULL share main ${rf.fullShareMain} (${JSON.stringify(rf.main)} over ${rf.renders} renders)` : '');
}
const res = { page: page0, extra, size: [width, height], cpu, gpuBusyBefore: busy0, gpuBusyAfter: gpuBusy(), readyS, ...info, startup, poses, errors: [...new Set(errors)].slice(0, 20), date: new Date().toISOString() };
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ readyS, startup, backend: info.backend, gpuTimer: info.gpuTimer, busy: [busy0, res.gpuBusyAfter], errors: res.errors.length }));
await browser.close();

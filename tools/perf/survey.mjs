#!/usr/bin/env node
// Survey of many conditions (card, size, pixel ratio, preset, place, weather, aircraft, camera) from a plan, the same on macOS and Windows.
// Every condition is written to disk at once as one JSON line and is skipped when the plan is started again, so a cut costs one condition.
//   node tools/perf/survey.mjs --plan <plan.json> --out <results.jsonl> [--shots <dir>] [--only <regexp>] [--again]
// plan: { base, browser: { channel, headed, flags: [] , profile: <dir> }, gpu: 'default' | 'high' | 'low', label, pages: [ page ] }
// page: { id, base (another version than the plan's), map, spawn, aircraft, quality ('auto': the game's own choice), w, h, dpr, pr (pins the pixel ratio), extra: '&night=1', cpu, touch, init (a page script, for an experiment; its window.__note() is kept), poses: [ pose ] }
// pose: { id, x, z, hdg, agl | alt (none: on the ground), v (m/s), cam, ms, burst (frames), gpu (ms), layers (frames), profile (ms), shot }
// Per condition: the aircraft flies straight along the same line (its model's step is replaced, everything else is the game), and
//   (World map: `lat`, `lon` instead of x, z; `back`: metres before that point where the line starts, so that it leads over it)
//   play   frames as they are drawn in play (the game's pacing, vertical sync): rate, percentiles, slow frames with their causes, processor share per process
//   gpu    card time per frame from timer queries, in a window of its own (compare it only between versions with the same draw calls)
//   layers (asked for) the burst without each part of the scene in turn: what it costs where a hidden fragment costs as much as a visible one
//   burst  frames driven by hand at 1/60 s, flushed one by one as presenting does, then the card is waited for: ms per frame without any limit
// Windows: waits while somebody uses the computer or the screen is locked, on battery, and around minute 0 / 30 (win/free.mjs).
import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { newSilentPage } from '../qa/silent-page.mjs';
import { free, side } from './win/free.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), WIN = process.platform === 'win32';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes(n);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const plan = JSON.parse(fs.readFileSync(arg('--plan'), 'utf8')), out = path.resolve(arg('--out')), shots = path.resolve(arg('--shots', path.join(path.dirname(out), 'resim')));
const only = arg('--only') ? new RegExp(arg('--only')) : null;
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.mkdirSync(shots, { recursive: true });
const done = new Set(flag('--again') || !fs.existsSync(out) ? [] : fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => { try { const d = JSON.parse(l); return d.failed ? '' : d.key; } catch { return ''; } }));
const PROBE = fs.readFileSync(path.join(here, 'probe.js'), 'utf8');

// ------------------------------------------------------------------------------------------------ is the computer free? (win/free.mjs)
async function clear(ms) {   // the owner's scheduled job runs for some seconds at minute 0 and 30
  if (!WIN) return; const n = new Date(), into = (n.getMinutes() % 30) * 60000 + n.getSeconds() * 1000; if (into < 25000) await sleep(25000 - into); else if (into + ms > 1799000) await sleep(1800000 - into + 25000);
}
const smi = () => { if (!WIN || plan.gpu === 'low') return null; try { const v = execFileSync('nvidia-smi', ['--query-gpu=temperature.gpu,clocks.gr,power.draw,memory.used,utilization.gpu,pstate', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 5000 }).toString().trim().split(', '); return { temp: +v[0], mhz: +v[1], watt: +v[2], memMB: +v[3], busy: +v[4], pstate: v[5] }; } catch { return null; } };
const macGpu = () => { try { const t = execFileSync('ioreg', ['-r', '-d', '1', '-c', 'IOAccelerator']).toString(); return +(/"Device Utilization %"=(\d+)/.exec(t) || [])[1]; } catch { return null; } };

// ------------------------------------------------------------------------------------------------ browser
async function open(pg) {
  const b = { headed: WIN, channel: WIN ? 'chrome' : 'chromium', flags: [], ...plan.browser, ...pg.browser }, engine = b.channel === 'webkit' ? webkit : chromium;
  const flags = engine === webkit ? [] : ['--mute-audio', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--hide-crash-restore-bubble', ...(WIN ? [] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']),
    ...(plan.gpu === 'high' ? ['--force_high_performance_gpu'] : plan.gpu === 'low' ? ['--force_low_power_gpu'] : []), ...b.flags];
  const o = { headless: !b.headed, args: flags, viewport: pg.window ? null : { width: pg.w, height: pg.h }, ...(pg.window ? {} : { deviceScaleFactor: pg.dpr || 1 }), ignoreHTTPSErrors: true, ...(pg.touch ? { hasTouch: true, isMobile: true, userAgent: pg.ua } : {}), ...(b.channel === 'chromium' || engine === webkit ? {} : { channel: b.channel }) };
  const dir = path.resolve(b.profile || path.join(os.tmpdir(), 'gokyuzu-survey', `${b.channel}-${plan.gpu || 'default'}`)); fs.mkdirSync(dir, { recursive: true });
  const ctx = await engine.launchPersistentContext(dir, o), page = await newSilentPage(ctx);
  for (const p of ctx.pages()) if (p !== page) await p.close().catch(() => {});
  const cdp = engine === webkit ? null : await ctx.newCDPSession(page), br = ctx.browser(), root = br && cdp ? await br.newBrowserCDPSession().catch(() => null) : null;
  if (b.headed && cdp) try { const { windowId } = await cdp.send('Browser.getWindowForTarget'); await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: pg.window || 'fullscreen' } }); await sleep(600); } catch (e) { console.log('window:', e.message); }
  if (pg.cpu > 1 && cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: pg.cpu });
  const log = { errors: [], http: [] };
  page.on('console', (m) => { const said = m.type() === 'warning' && m.text().startsWith('[world]'); if (said || m.type() === 'error' && log.errors.length < 20) log.errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => log.errors.push(`[pageerror] ${e.message}`.slice(0, 300)));
  page.on('response', (r) => { if (r.status() >= 400) log.http.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.addInitScript(({ probe, keep }) => {
    window.__PERF_CFG = { gl: 'light', clock: 'real', heap: true }; performance.setResourceTimingBufferSize?.(30000);
    try { const k = 'gokyuzu.settings'; localStorage.setItem(k, JSON.stringify({ ...(keep ? JSON.parse(localStorage.getItem(k) || '{}') : {}), tutorial: false, muted: true, radio: 'off' })); localStorage.removeItem('gokyuzu.gpuCap'); } catch { /* */ }
    (0, eval)(probe);
  }, { probe: PROBE, keep: false });
  if (pg.init) await page.addInitScript(pg.init);
  return { ctx, page, cdp, root, log };
}
const cpuTimes = async (root) => { if (!root) return null; const { processInfo } = await root.send('SystemInfo.getProcessInfo'), o = {}; for (const p of processInfo) { const k = p.type === 'browser' ? 'browser' : p.type === 'GPU' || p.type === 'gpu-process' ? 'gpu' : p.type === 'renderer' ? 'page' : 'other'; o[k] = (o[k] || 0) + p.cpuTime; } return o; };

// ------------------------------------------------------------------------------------------------ inside the page
function inPage() {
  const g = window.__game, P = window.__perf, r = g.renderer, gl = r.getContext(), S = (window.__sv = {}), now = P.realNow;
  P.attach({ gpu: false, subs: true });
  const fl0 = () => { const f = g.flight; if (!f.__step) f.__step = f.step; return f; };
  S.go = (p) => {   // stand at the start of the line; the world streams, nothing moves
    const rad = p.hdg * Math.PI / 180, w = g.world, gh = (x, z) => Math.max(0, w.getGroundHeight(x, z) || 0), air = p.agl != null || p.alt != null, f = fl0(); f.step = f.__step;
    g.paused = false; f.reset({ x: p.x, z: p.z, heading: rad, altitude: air ? (p.alt != null ? p.alt : p.agl + gh(p.x, p.z)) : undefined, speed: air ? g.def.spec.spawnSpeed : undefined }, w);
    const y0 = f.position.y, q = f.quaternion.clone(); let s = 0, y = y0; S.v = 0;
    f.step = (dt) => {
      s += S.v * dt; const x = p.x + Math.sin(rad) * s, z = p.z - Math.cos(rad) * s;
      if (air) { const ty = p.alt != null ? p.alt : p.agl + Math.max(gh(x, z), gh(x + Math.sin(rad) * 400, z - Math.cos(rad) * 400)); y = S.v ? y + Math.max(-30 * dt, Math.min(30 * dt, (ty - y) * Math.min(1, dt))) : ty; } else y = y0 + gh(x, z) - gh(p.x, p.z);
      f.position.set(x, y, z); f.quaternion.copy(q); f.velocity?.set(Math.sin(rad) * S.v, 0, -Math.cos(rad) * S.v);
    };
    const cr = g.cameraRig; cr.setMode(p.cam || 'chase'); cr.reset?.(); if (p.cam === 'cockpit' && g.loadCockpit) { const l = g.loadCockpit; g.loadCockpit = null; l(); } P.wrapPerAircraft?.();
  };
  S.quiet = () => { const w = g.world, t = w.terrain.stats || {}, c = ((w.layers || []).find((l) => l.object?.name === 'city') || {}).stats || {}, m = r.info.memory; return { busy: (t.inflight || 0) + (t.pending || 0) + (c.queued || 0) + (c.active || 0), sig: [t.loaded, t.textures, c.loaded, m.textures, m.geometries].join() }; };
  const cause = (f, long) => { const c = []; if (f.linkCount) c.push(`link ${f.linkCount}`); if (f.compileMs > 4) c.push(`compile ${f.compileMs.toFixed(0)} ms`); if (f.upBytes > 1.5e6) c.push(`upload ${(f.upBytes / 1048576).toFixed(1)} MB in ${Object.values(f.up).reduce((a, b) => a + b, 0).toFixed(0)} ms`);
    if (f.heapDelta < -4e6) c.push(`collection ${(-f.heapDelta / 1048576).toFixed(0)} MB`); const s = Object.entries(f.sub).filter(([k, v]) => v > 5 && k !== 'world').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(0)}`); if (s.length) c.push(s.join(' + '));
    const o = long.filter((l) => l.t + l.ms > f.t - f.dt && l.t < f.t).reduce((a, l) => a + l.ms, 0); if (o - f.cpu > 10) c.push(`task ${(o - f.cpu).toFixed(0)}`); return c.join(', ') || (f.cpu > 15 ? `script ${f.cpu.toFixed(0)}` : 'waiting for the card or the system'); };
  S.trace = (over) => {   // pg.trace: every upload of 64 KB or more by name, for the frames over that many ms
    S.ev = []; S.over = over; S.who = {};   // who: the stack behind every upload of 1 MB or more (bytes are width × height × 4 for plain textures)
    const own = (f, size, bytes) => { const orig = gl[f]; gl[f] = function (...a) { const t0 = now(), x = orig.apply(this, a), n = bytes(a); if (n >= (S.small ? 1 : 65536) && S.ev.length < 400000) S.ev.push([t0, f, size(a), n, +(now() - t0).toFixed(1)]); if (S.stacks && n >= 1048576) { const k = `${f} ${size(a).replace(/ layer.*/, '')} format ${f.endsWith('2D') ? a[a.length > 7 ? 6 : 4] : a[8]} real ${src(a)?.byteLength ?? src(a)?.constructor?.name}\n${new Error().stack.split('\n').slice(2, 12).join('\n')}`, w = S.who[k] ??= []; w.push(Math.round(t0)); } return x; }; };
    const src = (a) => a[a.length - 1], dim = (s) => (s && (s.width || s.videoWidth) ? [s.width || s.videoWidth, s.height || s.videoHeight] : [0, 0]), len = (x) => (typeof x === 'number' ? x : x?.byteLength || 0);
    const wh = (i, short) => (a) => (a.length > short ? [a[i], a[i + 1]] : dim(src(a)));
    for (const [f, i, short] of [['texImage2D', 3, 6], ['texSubImage2D', 4, 7]]) own(f, (a) => wh(i, short)(a).join('x'), (a) => { const [w, h] = wh(i, short)(a); return w * h * 4; });
    own('texSubImage3D', (a) => `${a[5]}x${a[6]}x${a[7]} layer ${a[4]}`, (a) => a[5] * a[6] * a[7] * 4); own('compressedTexSubImage3D', (a) => `${a[5]}x${a[6]}x${a[7]} layer ${a[4]}`, (a) => len(a[9]));
    own('compressedTexImage2D', (a) => `${a[3]}x${a[4]}`, (a) => len(a[6])); own('compressedTexSubImage2D', (a) => `${a[4]}x${a[5]}`, (a) => len(a[7]));
    own('bufferData', (a) => (a[0] === gl.ELEMENT_ARRAY_BUFFER ? 'index' : 'vertex'), (a) => len(a[1])); own('bufferSubData', (a) => (a[0] === gl.ELEMENT_ARRAY_BUFFER ? 'index' : 'vertex'), (a) => (a[4] ? a[4] * (a[2].BYTES_PER_ELEMENT || 1) : len(a[2])));
  };
  S.pace = [];   // pg.record: every change of the game's own frame limit (time, held below 60, limit, mode), and a mark in the Chrome trace
  S.cardAt = (at, ms) => { S.cards = null; setTimeout(async () => { await S.gpu(ms); S.cards = S.card1; }, at); };   // card time frame by frame, for one part of the flight
  S.record = (small) => { S.small = small; let last = ''; const look = () => { const p = g.pacing; if (p) { const k = [!!p.locked30, Math.round(p.cap), p.mode].join(); if (k !== last) { last = k; S.pace.push([now(), !!p.locked30, +(+p.cap).toFixed(1), p.mode]); } } setTimeout(look, 50); }; look(); };
  S.all = (from, to) => ({ cols: ['t', 'dt', 'cpu', 'drawn', 'draws', 'upMB', 'links', 'heapMB'], origin: Math.round(performance.timeOrigin), from, to, frames: P.frames.filter((f) => f.t >= from && f.t <= to).map((f) => [+(f.t - from).toFixed(1), +(+f.dt).toFixed(1), +f.cpu.toFixed(1), f.drawn ? 1 : 0, f.draws, +(f.upBytes / 1048576).toFixed(2), f.linkCount || 0, +((f.heapDelta || 0) / 1048576).toFixed(1)]),
    pace: S.pace.filter((x, i, a) => x[0] <= to && !(a[i + 1]?.[0] <= from)).map(([t, ...x]) => [Math.round(t - from), ...x]), tasks: P.longTasks.filter((l) => l.t + l.ms > from && l.t < to).map((l) => [Math.round(l.t - from), Math.round(l.ms)]), uploads: (S.ev || []).filter((e) => e[0] >= from && e[0] <= to).map(([t, ...x]) => [+(t - from).toFixed(1), ...x]), card: (S.cards || []).map(([t, m, s]) => [+(t - from).toFixed(1), m, s]), programs: (P.links || []).filter((l) => l.t >= from && l.t <= to).map((l) => [Math.round(l.t - from), l.type, l.name, l.flags]) });
  const detail = (f, F, from) => { const a = f.t - f.gap, i = F.indexOf(f), near = (t, b) => t > a - b && t <= f.t; return { at: Math.round(f.t - from), gap: Math.round(f.gap), cpu: Math.round(f.cpu), compileMs: Math.round(f.compileMs), wall: Math.round(performance.timeOrigin + f.t),
    before: F.slice(Math.max(0, i - 4), i).map((x) => [Math.round(x.t - f.t), +(x.upBytes / 1048576).toFixed(1), Math.round(x.cpu)]), uploads: S.ev.filter((e) => e[3] >= 65536 && near(e[0], 70)).map(([t, k, s, n, ms]) => [Math.round(t - f.t), k, s, +(n / 1048576).toFixed(2), ms]).slice(0, 60),
    links: (P.links || []).filter((l) => near(l.t, 1000)).map((l) => [Math.round(l.t - f.t), l.type, l.name, l.flags]), tasks: P.longTasks.filter((l) => l.t + l.ms > a && l.t < f.t).map((l) => [Math.round(l.t - f.t), Math.round(l.ms)]) }; };
  S.stats = (from, to) => {   // the drawn frames between two times
    const F = P.frames.filter((f) => f.t >= from && f.t <= to), D = []; let last = null; for (const f of F) { if (!f.drawn) continue; if (last !== null) D.push(Object.assign(f, { gap: f.t - last })); last = f.t; }
    const s = D.map((f) => f.gap).sort((a, b) => a - b), n = s.length, q = (k) => (n ? s[Math.min(n - 1, Math.ceil(k * n) - 1)] : null), avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null), low = (k) => { const m = Math.max(1, Math.round(n * k)); return n ? 1000 / avg(s.slice(-m)) : null; };
    const sub = {}; for (const f of F) for (const [k, v] of Object.entries(f.sub)) sub[k] = (sub[k] || 0) + v; for (const k in sub) sub[k] = +(sub[k] / Math.max(1, n)).toFixed(2);
    const long = P.longTasks, slow = D.filter((f) => f.gap > 33.4).sort((a, b) => b.gap - a.gap), by = {}; for (const f of slow) { const k = cause(f, long).replace(/[\d.]+/g, '#'); by[k] = (by[k] || 0) + 1; }
    return { frames: n, secs: (to - from) / 1000, fps: n ? 1000 / avg(s) : 0, low1: low(0.01), low01: n >= 700 ? low(0.001) : null, p50: q(.5), p95: q(.95), p99: q(.99), p999: n >= 700 ? q(.999) : null, max: q(1), over33: s.filter((x) => x > 33.4).length, over50: s.filter((x) => x > 50).length, over100: s.filter((x) => x > 100).length,
      cpu: avg(D.map((f) => f.cpu)), cpu95: D.map((f) => f.cpu).sort((a, b) => a - b)[Math.floor(n * .95)] ?? null, sub, draws: avg(D.map((f) => f.draws)), drawsShadow: avg(D.map((f) => f.drawsShadow)), ktris: avg(D.map((f) => f.tris)) / 1000, upMBs: F.reduce((a, f) => a + f.upBytes, 0) / 1048576 / ((to - from) / 1000), links: F.reduce((a, f) => a + f.linkCount, 0),
      allocMBs: F.reduce((a, f) => a + Math.max(0, f.heapDelta || 0), 0) / 1048576 / ((to - from) / 1000), slow: slow.slice(0, 10).map((f) => [+(f.t - from).toFixed(0), +f.gap.toFixed(0), +f.cpu.toFixed(0), cause(f, long)]), why: by, ...(S.stacks ? { who: Object.fromEntries(Object.entries(S.who).map(([k, w]) => [k, w.filter((t) => t >= from && t <= to).map((t) => Math.round(t - from))]).filter(([, w]) => w.length)) } : {}), ...(S.ev ? { over50s: D.filter((f) => f.gap > S.over).sort((a, b) => b.gap - a.gap).slice(0, 12).map((f) => detail(f, F, from)) } : {}) };
  };
  S.gpu = async (ms) => {   // card time: every top-level render() in a query, the shadow pass apart
    const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!tq) return null; const own = g.card; if (own) own.hold = true;   // (one query at a time: the game's waits)
    const R = r.render, sm = r.shadowMap, SR = sm.render, pend = [], cur = { q: null, k: '' }; let depth = 0, fr = null; const frames = [];
    const end = () => { if (cur.q) { gl.endQuery(tq.TIME_ELAPSED_EXT); pend.push([cur.q, fr, cur.k]); cur.q = null; } }, begin = (k) => { end(); cur.q = gl.createQuery(); cur.k = k; gl.beginQuery(tq.TIME_ELAPSED_EXT, cur.q); };
    r.render = function (...a) { if (depth++ === 0) { const c = P.cur; if (!fr || fr.of !== c) frames.push((fr = { of: c, main: 0, shadow: 0, n: 0 })); begin('main'); } try { return R.apply(this, a); } finally { if (--depth === 0) end(); } };
    sm.render = function (...a) { if (depth) begin('shadow'); try { return SR.apply(this, a); } finally { if (depth) begin('main'); } };
    const poll = () => { const bad = gl.getParameter(tq.GPU_DISJOINT_EXT); while (pend.length && gl.getQueryParameter(pend[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [q, f, k] = pend.shift(); f[k] += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; f.n++; if (bad) f.bad = true; gl.deleteQuery(q); } };
    // the game's frame limit and resolution go on deciding by the card time, as in play: every seventh frame measured here goes to card-time.js's place
    const ring = [], was = own && Object.getOwnPropertyDescriptor(own, 'ms'), fo = own?.forget; let fed = 0; const feed = () => { if (!was?.get) return; const open = pend.length ? frames.indexOf(pend[0][1]) : frames.length - 1;
      for (; fed < open; fed++) { const f = frames[fed]; if (fed % 7 || !f.n || f.bad) continue; own.last = f.main + f.shadow; own.count++; ring.push(own.last); if (ring.length > 5) ring.shift(); } };
    if (was?.get && was.configurable) { if (own.ms > 0) ring.push(own.ms, own.ms, own.ms); Object.defineProperty(own, 'ms', { configurable: true, enumerable: true, get: () => (ring.length < 3 ? 0 : [...ring].sort((a, b) => a - b).slice(1, -1).reduce((a, b) => a + b, 0) / (ring.length - 2)) }); own.forget = function () { ring.length = 0; fed = Math.max(fed, frames.length); fo.call(this); }; }
    const t0 = now(); while (now() - t0 < ms) { await new Promise((k) => setTimeout(k, 30)); poll(); feed(); } r.render = R; sm.render = SR; for (let i = 0; i < 40 && pend.length; i++) { await new Promise((k) => setTimeout(k, 25)); poll(); }
    if (own) { if (was?.get) { Object.defineProperty(own, 'ms', was); own.forget = fo; own.forget(); } own.hold = false; }
    const ok = frames.slice(3).filter((f) => f.n && !f.bad); S.card1 = ok.map((f) => [f.of?.t, +f.main.toFixed(2), +f.shadow.toFixed(2)]); const sum = ok.map((f) => f.main + f.shadow).sort((a, b) => a - b), n = sum.length, av = (k) => ok.reduce((a, f) => a + f[k], 0) / Math.max(1, n); return n ? { ms: av('main') + av('shadow'), p50: sum[n >> 1], p95: sum[Math.floor(n * .95)], shadow: av('shadow'), frames: n } : null;
  };
  S.burst = async (n, rounds = 3) => {   // the game's own frame callback by hand: no vertical sync, no pacing
    const real = window.requestAnimationFrame, px = new Uint8Array(4), wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; let cbs = [], at = 0, js = 0;
    await new Promise((k) => real((ts) => { at = ts; k(); })); window.requestAnimationFrame = (f) => { cbs.push(f); return 1; }; await new Promise((k) => setTimeout(k, 120)); const T = [], J = [];
    const run = (k) => { for (let i = 0; i < k; i++) { at += 1000 / 60; const c = cbs; cbs = []; const a = now(); for (const f of c) f(at); js += now() - a; gl.flush(); } wait(); };
    if (cbs.length) { run(6); for (let i = 0; i < rounds; i++) { js = 0; const t = now(); run(n); T.push((now() - t) / n); J.push(js / n); await new Promise((k) => setTimeout(k, 30)); } }
    // (a fast card runs ahead of the clock: play goes on only once real time has caught up, or the game would see a negative step and its blends overshoot)
    await new Promise((k) => setTimeout(k, Math.max(0, at - now()) + 40)); window.requestAnimationFrame = real; for (const f of cbs) real(f); return T.length ? { ms: Math.min(...T), all: T, js: Math.min(...J) } : null;
  };
  S.layers = async (n) => {   // what each part of the scene costs: the same frame without it (burst), then without the shadow pass and with a quarter of the pixels
    const v = S.v; S.v = 0;   // (the same picture every time)
    const R = r.render, sm = r.shadowMap, out = {}; let hide = null, frozen = false, sum = null; const count = (o) => { let k = 0; o.traverseVisible((m) => { if (m.isMesh || m.isPoints || m.isLine || m.isSprite) k++; }); return k; };
    r.render = function (scene, cam) { const h = scene === g.scene && hide && hide.visible ? hide : null; if (h) h.visible = false; const au = sm.autoUpdate, nu = sm.needsUpdate; if (frozen) { sm.autoUpdate = false; sm.needsUpdate = false; } try { return R.call(this, scene, cam); } finally { if (h) h.visible = true; if (frozen) { sm.autoUpdate = au; sm.needsUpdate = nu; } } };
    const one = async () => { const b = await S.burst(n, 3); return b ? b.ms : null; };
    try { const parts = g.scene.children.filter((o) => o.visible && count(o)); const base = [await one()];
      for (const o of parts) { hide = o; const k = `${o.name || o.type}`; out[k] = { ms: await one(), meshes: count(o) }; hide = null; if (parts.indexOf(o) % 4 === 3) base.push(await one()); }
      frozen = true; out['(shadow pass)'] = { ms: await one() }; frozen = false; base.push(await one());
      const pr = r.getPixelRatio(); r.setPixelRatio(pr / 2); await S.burst(10, 1); out['(3/4 of the pixels)'] = { ms: await one() }; r.setPixelRatio(pr); await S.burst(10, 1); base.push(await one()); sum = base.reduce((a, b) => a + b, 0) / base.length;
      for (const k in out) out[k].cost = sum - out[k].ms; return { base: sum, bases: base, parts: out };
    } finally { r.render = R; hide = null; frozen = false; S.v = v; }
  };
  setInterval(() => { const n = g.world?.terrain?.stats?.skylineBlocks; if (n != null) S.far?.push(n); const id = g.world?.terrain?.stats?.cityRegion ?? null; if (S.sets && (!S.sets.length || S.sets.at(-1)[1] !== id)) S.sets.push([Math.round(now()), id]); }, 1000);   // once a second of the flight: the far blocks drawn, and when the country's building set changes
  S.facts = () => { const far = S.far || []; const d = gl.getExtension('WEBGL_debug_renderer_info'), a = gl.getContextAttributes(), q = g.quality, m = g.gpu?.meter; return { adapter: gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER), quality: q.id, cls: q.deviceClass, aa: a.antialias, samples: gl.getParameter(gl.SAMPLES), size: [gl.drawingBufferWidth, gl.drawingBufferHeight], pr: r.getPixelRatio(), depth: r.capabilities.reversedDepthBuffer ? 'reversed' : r.capabilities.logarithmicDepthBuffer ? 'log' : 'plain', region: g.world?.terrain?.stats?.cityRegion ?? null, sets: (S.sets || []).map(([t, id]) => [Math.round((t - S.sets[0][0]) / 1000), id]), buildings: g.world?.terrain?.stats?.buildings ?? null, skyline: far.length ? { min: Math.min(...far), mean: Math.round(far.reduce((x, y) => x + y, 0) / far.length), max: Math.max(...far), last: far.at(-1) } : null, lighter: !!g.lighter, locked30: !!g.pacing?.locked30, cap: g.pacing?.cap, vsync: g.pacing?.vsync,
    programs: r.info.programs?.length, textures: r.info.memory.textures, geometries: r.info.memory.geometries, meterMB: m?.snapshot?.() || (m ? { gpu: Math.round(m.bytes / 1048576) } : null), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, bptc: !!gl.getExtension('EXT_texture_compression_bptc'), parallel: !!gl.getExtension('KHR_parallel_shader_compile'), multi: !!gl.getExtension('WEBGL_multi_draw'), build: g.build?.commit, lost: gl.isContextLost(), isolated: !!window.crossOriginIsolated }; };
}
const round = (o) => (typeof o === 'number' ? r2(o) : Array.isArray(o) ? o.map(round) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)])) : o);

// pg.record: processor profile (.cpuprofile), Chrome trace (.trace.json.gz, for ui.perfetto.dev) and every frame (.frames.json: also every upload of any size, and with p.card [from ms, for ms] the card's time frame by frame there) of one flight. The mark `survey-start` in the trace is time 0 of the frames.
async function record(cdp, root, file) {
  await root.send('Tracing.start', { transferMode: 'ReturnAsStream', streamCompression: 'gzip', traceConfig: { recordMode: 'recordUntilFull', traceBufferSizeInKb: 1200000, includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing', 'toplevel', 'gpu', 'viz', 'v8', 'disabled-by-default-v8.gc', 'loading'], excludedCategories: ['*'] } });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start');
  return async (frames) => {
    const { profile } = await cdp.send('Profiler.stop'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.cpuprofile`, JSON.stringify(profile)); fs.writeFileSync(`${file}.frames.json`, JSON.stringify(frames));
    const done = new Promise((k) => root.once('Tracing.tracingComplete', k)); await root.send('Tracing.end'); const { stream, dataLossOccurred } = await done, fd = fs.openSync(`${file}.trace.json.gz`, 'w');
    for (;;) { const c = await root.send('IO.read', { handle: stream, size: 1 << 20 }); fs.writeSync(fd, Buffer.from(c.data, c.base64Encoded ? 'base64' : 'utf8')); if (c.eof) break; } fs.closeSync(fd); await root.send('IO.close', { handle: stream }); if (dataLossOccurred) console.log('trace: the buffer was full, its end is missing');
  };
}

// ------------------------------------------------------------------------------------------------ the plan
const write = (o) => fs.appendFileSync(out, JSON.stringify(o) + '\n'); let failedInRow = 0;
for (const pg of plan.pages) {
  const poses = pg.poses.filter((p) => !done.has(`${pg.id}/${p.id}`) && (!only || only.test(`${pg.id}/${p.id}`))); if (!poses.length) continue;
  await free(); const t0 = Date.now(); let o = null;
  const base = { label: plan.label, gpu: plan.gpu || 'default', host: WIN ? 'windows' : 'macmini', page: pg.id, map: pg.map, aircraft: pg.aircraft, want: pg.quality, w: pg.w, h: pg.h, dpr: pg.dpr || 1, pin: pg.pr || null, extra: pg.extra || '', cpuX: pg.cpu || 1, ...(pg.base ? { base: pg.base } : {}) };
  try {
    o = await open(pg); const { page, root, log } = o, q = new URLSearchParams({ aircraft: pg.aircraft, spawn: pg.spawn, map: pg.map, telemetry: '0' }); if (pg.quality && pg.quality !== 'auto') q.set('quality', pg.quality); if (pg.pr) q.set('pr', pg.pr);
    const tl = Date.now(); await page.goto(`${pg.base || plan.base}${pg.page || 'index.html'}?${q}${pg.extra || ''}`, { waitUntil: 'commit' });
    let early = pg.record === 'load' && o.cdp && root ? await record(o.cdp, root, path.join(shots, `${pg.id}/${poses[0].id}`.replace(/\W+/g, '-'))) : null;   // (the loading screen too: one pose only)
    await page.waitForFunction(() => window.__game?.readyAt && window.__game.flight, null, { timeout: pg.timeout || 180000, polling: 100 }); const loadMs = Date.now() - tl;
    const readyAt = await page.evaluate(() => window.__game.readyAt); await page.waitForFunction(() => !window.__game.standIn && !window.__game.upgrade, null, { timeout: 60000, polling: 200 }).catch(() => {}); await page.evaluate(inPage); if (pg.trace) await page.evaluate(([ms, stacks]) => { window.__sv.stacks = stacks; window.__sv.trace(ms); }, [pg.trace, !!pg.stacks]); if (pg.record || pg.frames) await page.evaluate((small) => window.__sv.record(small), !!pg.record);
    const load = await page.evaluate((rd) => { const e = performance.getEntriesByType('resource'), b = e.filter((x) => x.responseEnd <= rd); return { readyMs: Math.round(rd), requests: b.length, MB: +(b.reduce((a, x) => a + (x.transferSize || x.encodedBodySize || 0), 0) / 1048576).toFixed(1), links: window.__perf.links.filter((l) => l.t <= rd).length, compileMs: Math.round(window.__perf.frames.filter((f) => f.t <= rd).reduce((a, f) => a + f.compileMs, 0)) }; }, readyAt);
    for (const p of poses) if (p.lat != null) {   // World map: where that is in this flight's metres
      const [x, z] = await page.evaluate(async ([lat, lon]) => { const { activeMap } = await import('/src/maps/index.js'), [x, n] = activeMap().module.utm.fwd(lon, lat); return [x, -n]; }, [p.lat, p.lon]), h = p.hdg * Math.PI / 180, d = p.back || 0;
      p.x = x - Math.sin(h) * d; p.z = z + Math.cos(h) * d;
    }
    for (const p of poses) {
      const key = `${pg.id}/${p.id}`, ts = Date.now(); await page.evaluate((x) => window.__sv.go(x), p); await sleep(1200); await page.evaluate((x) => window.__sv.go(x), p);
      let quiet = Date.now(), sig = ''; const max = p.settle || pg.settle || 30000, min = p.min || 3500; while (Date.now() - ts < max) { const s = await page.evaluate(() => window.__sv.quiet()); if (s.busy || s.sig !== sig) { sig = s.sig; quiet = Date.now(); } if (Date.now() - ts > min && Date.now() - quiet > 1200) break; await sleep(250); }
      let held = null; if (p.until) { const t = Date.now(); held = { ok: false }; while (Date.now() - t < (p.untilMax || 15000)) { if (await page.evaluate(p.until)) { held.ok = true; break; } await sleep(100); } held.ms = Date.now() - t; }   // (p.until: a page expression that must come true before the flight starts)
      const settled = Date.now() - ts, ms = p.ms || 8000, v = p.v ?? (p.agl != null || p.alt != null ? 130 : 8); await clear(ms + (p.gpu || 0) + 6000);
      await page.evaluate((x) => { window.__sv.v = x; window.__sv.far = []; window.__sv.sets = []; }, v); await sleep(700);
      const rec = early || (pg.record && o.cdp && root) ? early || await record(o.cdp, root, path.join(shots, key.replace(/\W+/g, '-'))) : null;   // (slows the flight down: its times are no result)
      const c0 = await cpuTimes(root), a = await page.evaluate((c) => { performance.mark('survey-start'); if (c) window.__sv.cardAt(c[0], c[1]); return window.__perf.realNow(); }, ((pg.record || pg.frames) && p.card) || null), w0 = Date.now(); await sleep(ms / 2); const card = smi() || (WIN ? null : { busy: macGpu() }); await sleep(ms / 2 - (Date.now() - w0 - ms / 2));
      const b = await page.evaluate(() => window.__perf.realNow()), c1 = await cpuTimes(root), play = await page.evaluate(([a, b]) => window.__sv.stats(a, b), [a, b]), secs = (b - a) / 1000, facts = await page.evaluate(() => window.__sv.facts());
      const cores = c0 && c1 ? Object.fromEntries(Object.keys(c1).map((k) => [k, (c1[k] - (c0[k] || 0)) / secs])) : null, S = side(6).filter((x) => x.t > w0 - 1000), user = S.some((x) => x.idle < 5);
      early = null; if (rec) await rec(await page.evaluate(([a, b]) => window.__sv.all(a, b), [a, b]));
      if (pg.frames && !rec) { fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, `${key.replace(/\W+/g, '-')}.frames.json`), JSON.stringify(await page.evaluate(([a, b]) => window.__sv.all(a, b), [a, b]))); }   // (pg.frames: every frame and the game's frame limit, nothing that slows the flight)
      const gpu = p.gpu === 0 ? null : await page.evaluate((m) => window.__sv.gpu(m), p.gpu || 2200), burst = p.burst === 0 ? null : await page.evaluate((n) => window.__sv.burst(n), p.burst || 60), layers = p.layers ? await page.evaluate((n) => window.__sv.layers(n), p.layers) : undefined;
      // Sample after the measured flight. Windows can keep WebGL on hardware while the compositor falls back.
      if (WIN && root) {
        const info = await root.send('SystemInfo.getInfo').catch(() => null);
        const status = info?.gpu?.featureStatus;
        facts.presentation = status ? { compositing: status.gpu_compositing, webgl: status.webgl, webgl2: status.webgl2 } : null;
      }
      const note = pg.init ? await page.evaluate(() => window.__note?.() ?? null) : undefined;   // (what the experiment's own script wants to say)
      if (p.profile && o.cdp) {   // where the main thread's time goes (read with cpuprofile.mjs and the build's source maps)
        await o.cdp.send('Profiler.enable'); await o.cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await o.cdp.send('Profiler.start'); await sleep(p.profile);
        const { profile } = await o.cdp.send('Profiler.stop'); fs.writeFileSync(path.join(shots, `${(plan.label ? plan.label + '-' : '') + key.replace(/\W+/g, '-')}.cpuprofile`), JSON.stringify(profile));
      }
      if (p.shot !== false) await page.screenshot({ path: path.join(shots, `${(plan.label ? plan.label + '-' : '') + key.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 82, timeout: 20000 }).catch((e) => log.errors.push(`screenshot: ${e.message.slice(0, 80)}`));
      write({ key, ...base, pose: p.id, cam: p.cam || 'chase', at: new Date().toISOString(), settled, ...(held ? { held } : {}), load, loadMs, ...round({ play, gpuMs: gpu, burst, layers, cores, card, facts, note }), side: S.at(-1) || null, user, errors: log.errors.splice(0), http: log.http.splice(0) });
      console.log(new Date().toLocaleTimeString('sv'), key.padEnd(34), `${play.fps.toFixed(0)} fps  1% ${play.low1?.toFixed(0)}  p99 ${play.p99?.toFixed(1)}  >50 ${play.over50}  js ${play.cpu?.toFixed(1)}  gpu ${gpu ? gpu.ms.toFixed(1) : '-'}  burst ${burst ? burst.ms.toFixed(1) : '-'}  ${Math.round(play.draws)} draws ${(play.ktris / 1000).toFixed(2)} M  pr ${facts.pr}${user ? '  USER' : ''}`);
      if (user) break;
    }
    failedInRow = 0;
  } catch (e) { write({ key: `${pg.id}/-`, ...base, at: new Date().toISOString(), failed: String(e.message || e).slice(0, 400), errors: o?.log.errors.slice(0, 8), http: o?.log.http.slice(0, 8) }); console.log('FAILED', pg.id, String(e.message || e).slice(0, 200)); if (++failedInRow > 4) { console.log('five failures in a row: stopped'); process.exitCode = 1; break; } }
  if (o) await Promise.race([o.ctx.close().catch(() => {}), sleep(10000)]); void t0;
}
console.log('done'); process.exit(process.exitCode || 0);

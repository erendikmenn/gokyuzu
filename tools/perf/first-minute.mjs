#!/usr/bin/env node
// The first minute of a flight as a new player has it, and what the BROWSER did in every late frame: players' records say that
// in most of those frames the game's own thread was idle ("card / system"). A Chrome trace of all processes answers which
// thread was busy and with what: the GPU process copying a file to the card, the driver compiling at a program's first draw,
// the commands of the draws themselves, or the compositor.
//   node tools/perf/first-minute.mjs [--map ist] [--spawn LTBA-05] [--aircraft f16] [--preset low] [--secs 60] [--extra '&x=y']
//        [--size 1920x1080] [--again] [--deep] [--base url] [--tag name]
// --again: the same flight once more after a reload (programs and files are in the browser's caches then).
// --deep: every GL command of the GPU process by name (slower: for shares, not for times).
import { launch, openGame, attach, sleep, arg, flag, save, BASE } from './lib.mjs';

const map = arg('--map', 'ist'), spawn = arg('--spawn', 'LTBA-05'), aircraft = arg('--aircraft', 'f16'), preset = arg('--preset', 'low');
const secs = Number(arg('--secs', 60)), LATE = Number(arg('--late', 45)), [width, height] = arg('--size', '1920x1080').split('x').map(Number);
const tag = arg('--tag', `first-${map}-${aircraft}-${preset}`);
const CATS = ['toplevel', 'gpu', 'gpu.angle', 'viz', 'blink.user_timing', 'devtools.timeline', 'v8', ...(flag('--deep') ? ['disabled-by-default-gpu.service', 'disabled-by-default-gpu.decoder'] : [])];

/** The events of a trace stream, one by one (a minute is more text than one string can hold). */
export async function readEvents(next, each) {
  let rest = '', open = false, chunk;
  while ((chunk = await next()) !== null) {
    rest += chunk;
    if (!open) { const i = rest.indexOf('"traceEvents":['); if (i < 0) continue; rest = rest.slice(i + 15); open = true; }
    let from = 0, depth = 0, str = false, start = -1;
    for (let i = 0; i < rest.length; i++) {
      const c = rest.charCodeAt(i);
      if (str) { if (c === 92) i++; else if (c === 34) str = false; continue; }
      if (c === 34) str = true;
      else if (c === 123) { if (depth++ === 0) start = i; }
      else if (c === 125) { if (--depth === 0) { each(JSON.parse(rest.slice(start, i + 1))); from = i + 1; } }
      else if (c === 93 && depth === 0) return;   // (the end of the list)
    }
    rest = rest.slice(from);
  }
}

/** Per late frame: how busy each thread was in it and the longest things it did; and each thread's whole minute by name (self time). */
export function explain(events, frames, { late = LATE, before = 12 } = {}) {
  const proc = new Map(), thr = new Map(), T = new Map(); let sync = null;
  for (const e of events) {
    if (e.ph === 'M') { if (e.name === 'process_name') proc.set(e.pid, e.args.name); else if (e.name === 'thread_name') thr.set(`${e.pid}/${e.tid}`, e.args.name); continue; }
    if (e.name === 'first-minute' && e.args?.data?.startTime !== undefined) sync = [e.ts, e.args.data.startTime];
    else if (e.name === 'first-minute' && !sync) sync = [e.ts, null];
    if (e.ph !== 'X' || !(e.dur > 0)) continue;
    const k = `${e.pid}/${e.tid}`; let a = T.get(k); if (!a) T.set(k, a = []); a.push(e);
  }
  const threads = [...T].map(([k, list]) => {
    list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
    const stack = [], top = [];
    for (const e of list) {
      while (stack.length && stack[stack.length - 1].ts + stack[stack.length - 1].dur <= e.ts) stack.pop();
      e.self = e.dur; const up = stack[stack.length - 1]; if (up) up.self -= Math.min(e.dur, up.ts + up.dur - e.ts); else top.push(e);
      stack.push(e);
    }
    return { name: `${proc.get(Number(k.split('/')[0])) || '?'} / ${thr.get(k) || k}`, list, top };
  });
  const PLAIN = /RunTask$|^ThreadPool_|^ScopedBlockingCall|^SequenceManager|^Scheduler::RunNextTask|^TaskGraphRunner|^MessagePump|^Receive mojo|^SimpleWatcher/;
  const said = (e) => { const d = e.args && (e.args.data || e.args), f = e.args?.src_func || d?.functionName || d?.url || d?.name; return f ? `${e.name} (${String(f).replace(/^.*\//, '').slice(0, 60)})` : e.name; };
  const at = (ms) => sync[0] + (ms - sync[1]) * 1000;
  const rows = sync && sync[1] !== null ? frames.filter((f) => f.dt > late).map((f) => {
    const b = at(f.t), a = b - (f.dt + before) * 1000, who = [];
    for (const t of threads) {
      let busy = 0; for (const e of t.top) { if (e.ts >= b) break; const x = Math.min(b, e.ts + e.dur) - Math.max(a, e.ts); if (x > 0) busy += x; }
      if (busy < 4000) continue;
      const by = new Map(); for (const e of t.list) { if (e.ts >= b) break; if (e.ts + e.dur <= a || e.self < 300) continue; const n = said(e); by.set(n, (by.get(n) || 0) + Math.min(e.self, b - a)); }
      who.push({ thread: t.name, busy: +(busy / 1000).toFixed(1), what: [...by].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n, v]) => `${(v / 1000).toFixed(1)} ${n}`) });
    }
    return { t: +f.t.toFixed(0), dt: f.dt, cpu: f.cpu, up: f.up, links: f.links, who: who.sort((x, y) => y.busy - x.busy).slice(0, 6) };
  }) : [];
  const whole = threads.map((t) => {
    const by = new Map(); let busy = 0; for (const e of t.top) busy += e.dur; for (const e of t.list) { const n = said(e); const o = by.get(n) || [0, 0, 0]; o[0] += e.self; o[1]++; o[2] = Math.max(o[2], e.self); by.set(n, o); }
    return { thread: t.name, busy: +(busy / 1000).toFixed(0), long: t.top.filter((e) => e.dur > 16000).length, top: [...by].filter(([n]) => !PLAIN.test(n) || by.size < 3).sort((x, y) => y[1][0] - x[1][0]).slice(0, 18).map(([n, o]) => ({ name: n, ms: +(o[0] / 1000).toFixed(0), n: o[1], max: +(o[2] / 1000).toFixed(1) })) };
  }).filter((t) => t.busy > 50).sort((x, y) => y.busy - x.busy).slice(0, 14);
  return { late: rows, whole, events: events.length, synced: !!(sync && sync[1] !== null) };
}

async function flight(browser, page) {
  const cdp = await browser.newBrowserCDPSession();
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  const ready = openGame(page, { aircraft, spawn, quality: preset, extra: `&map=${map}&telemetry=0${arg('--extra', '')}`, base: arg('--base', BASE) });
  await page.waitForFunction(() => window.__game && window.__game.renderer, null, { timeout: 180000, polling: 50 }).catch(() => {});
  await cdp.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: CATS, excludedCategories: ['*'] } });
  const load = await ready;
  await attach(page, { gpu: false, subs: true });
  // a take-off without a pilot: full power along the runway, then a shallow climb over the city (the flight model stays out of it)
  await page.evaluate(() => {
    const g = window.__game, fl = g.flight, p = fl.position, h = g.spawn.heading, y0 = p.y; let t = 0, s = 0; const x0 = p.x, z0 = p.z; g.paused = false;
    fl.step = (dt) => { t += dt; const v = Math.min(150, t * 7); s += v * dt; const up = Math.max(0, s - 1500) * 0.12; p.set(x0 + Math.sin(h) * s, y0 + Math.min(700, up), z0 - Math.cos(h) * s); if (fl.velocity) fl.velocity.set(Math.sin(h) * v, 0, -Math.cos(h) * v); };
    window.__perf.mark(); window.__m0 = performance.now(); performance.mark('first-minute', { startTime: window.__m0 });
  });
  await sleep(secs * 1000);
  const r = await page.evaluate(() => { const P = window.__perf; return { frames: P.frames.slice(P.markIdx).filter((f) => f.dt > 0).map((f) => ({ t: f.t, dt: +f.dt.toFixed(1), cpu: +f.cpu.toFixed(1), up: f.upBytes, links: f.linkCount, draws: f.draws })), m0: window.__m0, card: (() => { const x = window.__game.renderer.getContext(), e = x.getExtension('WEBGL_debug_renderer_info'); return e ? x.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; })() }; });
  await cdp.send('Tracing.end'); const { stream } = await done, events = [];
  await readEvents(async () => { const x = await cdp.send('IO.read', { handle: stream, size: 8 << 20 }); return x.eof && !x.data ? null : (x.base64Encoded ? Buffer.from(x.data, 'base64').toString('utf8') : x.data) || (x.eof ? null : ''); }, (e) => events.push(e));
  await cdp.send('IO.close', { handle: stream }).catch(() => {});
  const F = r.frames, x = explain(events, F), over = (ms) => F.filter((f) => f.dt > ms).length;
  const sum = { load: +load.toFixed(1), card: r.card, frames: F.length, fps: +(F.length / F.reduce((a, f) => a + f.dt, 0) * 1000).toFixed(1), over34: over(34), over50: over(50), over100: over(100), longest: Math.max(0, ...F.map((f) => f.dt)) };
  return { ...sum, ...x, m0: r.m0 };
}

function print(name, r) {
  console.log(`\n== ${name}: ${r.card}\n   ${r.frames} kare, ${r.fps} fps | >34 ms ${r.over34}, >50 ms ${r.over50}, >100 ms ${r.over100}, en uzun ${r.longest} | yükleme ${r.load} sn | ${r.events} olay, ${r.synced ? 'saat eşli' : 'SAAT EŞLENEMEDİ'}`);
  for (const f of [...r.late].sort((a, b) => b.dt - a.dt).slice(0, 25)) { console.log(` @${((f.t - r.m0) / 1000).toFixed(1)} sn  ${f.dt} ms (oyun ${f.cpu}, yükleme ${((f.up || 0) / 1048576).toFixed(1)} MB, program ${f.links || 0})`); for (const w of f.who.slice(0, 4)) console.log(`      ${String(w.busy).padStart(6)}  ${w.thread}: ${w.what.slice(0, 4).join(' | ')}`); }
  for (const t of r.whole.slice(0, 7)) { console.log(` ${t.thread}: ${t.busy} ms, 16 ms'den uzun ${t.long}`); for (const o of t.top.slice(0, 9)) console.log(`      ${String(o.ms).padStart(6)} ms ×${o.n} en uzun ${o.max}  ${o.name}`); }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const { browser, page, log } = await launch({ width, height, gl: 'light' }), out = { map, spawn, aircraft, preset, width, height, runs: {} };
  try {
    out.runs.first = await flight(browser, page); print('ilk açılış', out.runs.first);
    if (flag('--again')) { out.runs.again = await flight(browser, page); print('ikinci açılış', out.runs.again); }
  } finally { save(`${tag}.json`, out); if (log.errors.length) console.log('HATA', log.errors.slice(0, 5)); await browser.close(); }
}

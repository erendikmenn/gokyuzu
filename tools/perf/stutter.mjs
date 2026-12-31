#!/usr/bin/env node
// Stutter inventory: a scripted low and fast flight (the same path in every run), and a name for every slow frame.
// Legs: start (parked, the content that arrives after the first frame), takeoff, city (low over the city), cameras (a new
// camera every 1.5 s, the cockpit among them), approach, tour (five minutes over ground that is new all the time, a camera every 30 s; not among the
// usual ones: `--legs tour`; what happens after a player's first minute, told minute by minute). The aircraft is moved along the path (its flight model's step is
// replaced), so two versions stream the same ground; times depend on the machine, the counts do not:
//   upload bytes per frame (textures, arrays, buffers) with the object they were for, programs linked in flight,
//   bytes allocated per frame, main-thread work per frame and per part of the game loop.
//   node tools/perf/stutter.mjs --map sf|ist|tr [--preset high] [--legs start,takeoff,city,cameras,approach] [--speed 250]
//   World map: --map world --from <ICAO> --city <lat,lon> (the lines over the city lie around that point)
//        [--agl 220] [--trace city] [--size 1600x900] [--extra '&x=y'] [--tag name] [--profile phone-cpu4]
// --alloc <leg>: which lines allocate during that leg (V8's heap sampling, objects already collected included), without this tool's own
//   records of every upload: their stack traces are most of the bytes it reports otherwise.
// --quiet: without those records (frame times and collections as a player has them).
// --trace <leg>: a Chrome trace of that leg with the V8 profiler: the functions and collections inside its long tasks.
import { launch, openGame, attach, settle, sleep, arg, save, worldXZ, around, BASE } from './lib.mjs';
import { PROFILES } from './matrix.mjs';

const map = arg('--map', 'sf'), prof = arg('--profile', '') ? PROFILES[arg('--profile')] : null;
const preset = prof ? prof.quality : arg('--preset', 'high'), legs = arg('--legs', 'start,takeoff,city,cameras,approach').split(',');
const speed = Number(arg('--speed', 250)), agl = Number(arg('--agl', 220)), traced = arg('--trace', ''), alloc = arg('--alloc', '');
const [width, height] = prof ? [prof.width, prof.height] : arg('--size', '1600x900').split('x').map(Number);
const tag = arg('--tag', `stutter-${map}-${prof ? arg('--profile') : preset}`);
// paths: world x, z (m); the approach ends at the runway of the start
const MAP = {
  sf: { spawn: 'KSFO-28R', extra: '', city: [[1800, -6000], [-1800, -16500], [-4000, -21000], [-9250, -22240], [-3000, -17500], [7000, -17000]],
    tour: [[1800, -6000], [-1800, -16500], [-4000, -21000], [-9250, -22240], [-3000, -17500], [7000, -17000], [14000, -20000], [18000, -12000], [17000, -2000], [22000, 8000], [15000, 18000], [6000, 14000], [0, 2000]] },
  ist: { spawn: 'LTFM-35L', extra: '&map=ist', city: [[-13300, -1911], [-4000, 500], [700, 2300], [4690, -2090], [3300, -6500], [9000, -2000], [14000, 3500]],
    tour: [[-13300, -1911], [-4000, 500], [700, 2300], [4690, -2090], [3300, -6500], [9000, -2000], [14000, 3500], [20000, 9000], [26000, 14000], [18000, 16000], [9000, 9000], [0, 8000], [-9000, 9000], [-20000, 6000]] },
  tr: { spawn: 'TR-LTAC-03R', extra: '&map=tr', city: 'ANK' },
  world: { spawn: '', extra: `&map=world&live=0&from=${arg('--from', 'LIRF')}`, city: null },
}[map];

const { browser, page, cdp, log } = await launch({ width, height, dpr: prof ? prof.dpr : 1, gl: 'light', heap: true, cpuThrottle: prof ? prof.cpu : 1, hasTouch: prof && prof.touch, isMobile: prof && prof.mobile });
await openGame(page, { spawn: MAP.spawn, quality: preset, pr: prof ? prof.pr : 1, extra: `${prof ? prof.extra : ''}${MAP.extra}&telemetry=0${arg('--extra', '')}`, base: arg('--base', BASE) });
await attach(page, { gpu: false, subs: true });
await page.evaluate((quiet) => {
  const g = window.__game, P = window.__perf, r = g.renderer, G = WebGL2RenderingContext.prototype;
  // what an upload is for: the object being drawn (textures bind there), else the calling line of the game
  let obj = null;
  const rb = r.renderBufferDirect;
  r.renderBufferDirect = function (c, s, geo, m, o, gr) { obj = o; mat = m; try { return rb.apply(this, arguments); } finally { obj = null; } };
  let mat = null, init = null;
  const it = r.initTexture;
  r.initTexture = function (t) { init = t; try { return it.call(this, t); } finally { init = null; } };
  const nm = (o) => { const a = []; for (let p = o; p && a.length < 3; p = p.parent) if (p.name) a.push(p.name.replace(/-?\d+[_-]-?\d+([_-]\d+)?/g, '#')); return a.reverse().join('/') || o.type; };
  const who = () => {
    const st = (new Error().stack || '').split('\n').filter((l) => /\/src\//.test(l)).slice(0, 2).map((l) => l.replace(/^\s*at /, '').replace(/https?:\/\/[^/]*\/src\//, '').replace(/\?[^:]*/, '').replace(/:\d+\)?$/, ''));
    return (init ? 'init ' + (init.name || '') + ' ' : '') + (obj ? `draw ${nm(obj)} [${(mat && mat.name) || (mat && mat.type)}] ` : '') + (st.length ? '< ' + st.join(' < ') : '');
  };
  const note = (k, b, w) => { if (b < 32768 || quiet) return; const f = P.cur; (f.ev ||= []).push([k, b, w || '', who()]); };
  const size = (s) => (s && s.byteLength) || 0;
  const wr = (n, f) => { if (quiet) return; const o = G[n]; G[n] = function (...a) { f(a, this); return o.apply(this, a); }; };
  wr('texSubImage3D', (a) => note('tex3D', size(a[10]) || (a[5] * a[6] * a[7] * 4), `${a[5]}x${a[6]}x${a[7]} L${a[1]}`));
  wr('texImage3D', (a) => note('tex3D', (a[3] || 0) * (a[4] || 0) * (a[5] || 1) * 4, `${a[3]}x${a[4]}x${a[5]}`));
  wr('compressedTexSubImage3D', (a) => { P.cur.upBytes += size(a[9]); note('ctex3D', size(a[9]), `${a[5]}x${a[6]}x${a[7]} L${a[1]}`); });
  wr('compressedTexSubImage2D', (a) => note('ctex2D', size(a[7]), `${a[4]}x${a[5]} L${a[1]}`));
  wr('compressedTexImage2D', (a) => note('ctex2D', size(a[6]), `${a[3]}x${a[4]} L${a[1]}`));
  const t2 = (a) => { const s = a.length >= 8 ? a[8] : a[a.length - 1], w = a.length >= 8 ? a[a.length >= 9 && a.length < 10 ? 4 : 3] : s && s.width, h = a.length >= 8 ? a[a.length >= 9 && a.length < 10 ? 5 : 4] : s && s.height; return [w, h, s]; };
  wr('texImage2D', (a) => { const [w, h, s] = a.length >= 8 ? [a[3], a[4], a[8]] : [a[5] && a[5].width, a[5] && a[5].height, a[5]]; note(s && s.getContext ? 'canvas' : 'tex2D', size(s) || (w || 0) * (h || 0) * 4, `${w}x${h}`); void t2; });
  wr('texSubImage2D', (a) => { const [w, h, s] = a.length >= 9 ? [a[4], a[5], a[8]] : [a[6] && a[6].width, a[6] && a[6].height, a[6]]; note(s && s.getContext ? 'canvas' : 'tex2D', size(s) || (w || 0) * (h || 0) * 4, `${w}x${h}`); });
  wr('bufferData', (a) => note('buffer', typeof a[1] === 'number' ? a[1] : size(a[1])));
  wr('bufferSubData', (a) => note('bufferSub', a.length >= 5 && a[4] ? a[4] * (a[2].BYTES_PER_ELEMENT || 1) : size(a[2])));
  // every GL call that keeps the main thread longer than 4 ms, with the object it was for (a full command buffer, a wait for the driver)
  if (!quiet) for (const k of Object.getOwnPropertyNames(G)) { const d = Object.getOwnPropertyDescriptor(G, k), o = d && d.value; if (typeof o !== 'function') continue;
    G[k] = function () { const t0 = performance.now(), x = o.apply(this, arguments), t = performance.now() - t0; if (t > 4) (P.cur.gl ||= []).push(`${k} ${t.toFixed(0)} ms ${who()}`); return x; }; }
  // buffers are updated before their object is drawn: named by the attribute's own callback
  const named = new WeakSet(), hook = () => g.scene.traverse((o) => {
    const at = o.geometry ? { ...o.geometry.attributes, index: o.geometry.index } : {}; if (o.isInstancedMesh) { at.instanceMatrix = o.instanceMatrix; at.instanceColor = o.instanceColor; }
    for (const [k, a] of Object.entries(at)) { const b = a && (a.isInterleavedBufferAttribute ? a.data : a); if (!b || named.has(b)) continue; named.add(b); const n = `${nm(o)}.${k}`, f = b.onUploadCallback;
      b.onUploadCallback = function () { const ev = P.cur.ev; if (ev) for (let i = ev.length - 1; i >= 0 && !ev[i][3]; i--) if (/^buffer/.test(ev[i][0])) ev[i][3] = n; return f && f.call(this); }; }
  });
  if (!quiet) { hook(); setInterval(hook, 400); }
  wr('generateMipmap', () => { P.cur.mm = (P.cur.mm || 0) + 1; });
  // tasks outside the frame callbacks (decoded files, promises): P.longTasks has their times
  window.__leg = (path, o) => {   // move the aircraft along `path` at o.v0 → o.v1 m/s, o.agl above the ground (o.climb: from the runway)
    const fl = g.flight, w = g.world, V = fl.position.constructor, up = new V(0, 1, 0), L = [0];
    for (let i = 1; i < path.length; i++) L.push(L[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const total = L[L.length - 1], at = (d) => { let i = 1; while (i < L.length - 1 && d > L[i]) i++; const k = Math.min(1.5, (d - L[i - 1]) / (L[i] - L[i - 1])); return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k]; };
    let s = 0, y = null, hd = null, t = 0, bank = 0;
    if (!fl.__s0) fl.__s0 = fl.step;
    const q = fl.quaternion.clone(), Q = q.constructor, ay = new V(0, 1, 0), az = new V(0, 0, 1);
    fl.step = (dt) => {
      t += dt; const v = o.v0 + (o.v1 - o.v0) * Math.min(1, t / (o.accel || 1)); s = Math.min(total, s + v * dt);
      const [x, z] = at(s), [xa, za] = at(Math.min(total + 400, s + 400)), h = Math.atan2(xa - x, -(za - z));
      let dh = hd === null ? 0 : h - hd; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); const turn = Math.max(-0.35 * dt, Math.min(0.35 * dt, dh)); hd = hd === null ? h : hd + turn;
      bank += ((dt > 0 ? -turn / dt * 3 : 0) - bank) * Math.min(1, dt * 1.5);
      let ty; if (o.roll && v < 75 && s < 1500) ty = o.y0; else { let gh = 0; for (const a of [0, 300, 700]) { const [px, pz] = at(Math.min(total, s + a)); gh = Math.max(gh, w.getGroundHeight(px, pz) || 0); } ty = gh + (o.aglTo != null ? o.agl + (o.aglTo - o.agl) * s / total : o.agl); }
      y = y === null ? ty : y + Math.max(-30 * dt, Math.min(30 * dt, (ty - y) * Math.min(1, dt)));
      fl.position.set(x, y, z); q.setFromAxisAngle(ay, -hd); fl.quaternion.copy(q).multiply(new Q().setFromAxisAngle(az, bank));
      if (fl.velocity) fl.velocity.set(Math.sin(hd) * v, 0, -Math.cos(hd) * v); window.__s = [s, total];
    };
    void up;
    fl.step(0);
  };
}, !!alloc || process.argv.includes('--quiet'));
const sp = await page.evaluate(() => { const s = window.__game.spawn, p = window.__game.flight.position; return { x: p.x, y: p.y, z: p.z, h: s.heading }; });
const along = (d) => [sp.x + Math.sin(sp.h) * d, sp.z - Math.cos(sp.h) * d];
let city = MAP.city;
if (map === 'world') {
  const at = arg('--city').split(',').map(Number);
  city = await worldXZ(page, around(at, [[-9, -5], [-2, -0.6], [0, 0], [1.5, 2.5], [4, -0.5], [0.5, -3], [-4, 1], [-12, 3]]));
  MAP.tour = await worldXZ(page, around(at, [[-9, -5], [0, 0], [4, 3], [9, 8], [16, 4], [14, -8], [4, -14], [-6, -10], [-1, -1], [2, 5], [-6, 12], [-16, 8], [-18, -4], [-8, -14], [6, -20], [20, -12], [24, 6], [10, 20], [-8, 22]]));
}
if (typeof city === 'string') {   // Ankara: across the city from the south-west to the north-east and back over Çankaya
  const c = await page.evaluate(async () => { const m = await import('/src/maps/tr.js').catch(() => null), k = m ? m.cities.find((x) => x.id === 'ANK') : { x: 334369, z: 108051 }; return [k.x, k.z]; });   // (a publish build has no src)
  city = [[c[0] - 9000, c[1] + 5000], [c[0] - 1500, c[1] + 500], [c[0] + 1500, c[1] - 3500], [c[0] + 4000, c[1] + 1500], [c[0], c[1] + 5000], [c[0] - 8000, c[1] + 1500], [c[0] - 14000, c[1] - 2000]];
}
const out = { map, preset, profile: arg('--profile', null), width, height, legs: {} };

async function record(name, secs, during) {
  await page.evaluate(() => { window.__perf.wrapPerAircraft?.(); window.__perf.mark(); performance.mark('leg'); window.__legT = performance.now(); });
  if (traced === name) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'disabled-by-default-v8.cpu_profiler', 'blink.user_timing', 'disabled-by-default-v8.gc'] });
  if (traced === name) await page.evaluate(() => performance.mark('leg'));
  if (alloc === name) { await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); }
  const t0 = Date.now(); if (during) await during(secs); await sleep(Math.max(0, secs * 1000 - (Date.now() - t0)));
  const r = await page.evaluate(() => {
    const P = window.__perf, fr = P.frames.slice(P.markIdx).filter((f) => f.dt > 0), i0 = P.markLT || 0, t0 = P.markT;
    return { t0, frames: fr.map((f) => ({ t: +(f.t - t0).toFixed(0), dt: +f.dt.toFixed(1), cpu: +f.cpu.toFixed(1), up: f.upBytes, links: f.linkCount, comp: +f.compileMs.toFixed(1), heap: f.heapDelta || 0, mm: f.mm || 0, sub: f.sub, gl: f.gl, ev: f.ev || [], draws: f.draws })),
      links: P.links.filter((l) => l.t >= t0), long: P.longTasks.slice(i0).map((l) => ({ t: +(l.t - t0).toFixed(0), ms: l.ms })), programs: window.__game.renderer.info.programs.length, nodes: window.__game.world?.terrain?.nodes?.size, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, fps: P.summary().fps, km: window.__s ? +(window.__s[0] / 1000).toFixed(1) : 0 };
  });
  if (traced === name) { const buf = await browser.stopTracing(); r.trace = readTrace(JSON.parse(buf.toString())); }
  if (alloc === name) r.alloc = allocations((await cdp.send('HeapProfiler.stopSampling')).profile.head, r.frames.length);
  out.legs[name] = r; print(name, r);
  if (r.alloc) for (const [t, m] of Object.entries(r.alloc)) { console.log(`   bellek ayırma, ${t}:`); for (const [k, v] of m) console.log(`   ${v.toFixed(1).padStart(8)} KB/kare  ${k}`); }
}
/** KB per frame by function, and by the game's nearest function on the stack with the one that allocated for it. */
function allocations(head, frames) {
  const self = new Map(), game = new Map(), add = (m, k, v) => m.set(k, (m.get(k) || 0) + v / 1024 / frames);
  (function walk(n, near) {
    const c = n.callFrame, f = (c.url || '').replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, ''), l = `${c.functionName || '(anon)'} ${f}:${c.lineNumber + 1}`, g = /^src\//.test(f) ? l : near;
    if (n.selfSize) { add(self, l, n.selfSize); add(game, g ? (g === l ? l : `${g} < ${c.functionName || '(anon)'}`) : `(oyun dışı) ${l}`, n.selfSize); }
    for (const x of n.children || []) walk(x, g);
  })(head, null);
  const top = (m, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, c);
  return { toplam: [['hepsi', [...self.values()].reduce((a, b) => a + b, 0)]], 'yapan işlev': top(self, 25), 'oyunun işlevi': top(game, 45) };
}
/** Long tasks of a trace leg: self time by function, collections, other events. */
function readTrace(tr) {
  const E = tr.traceEvents || tr, main = E.find((e) => e.name === 'leg' && /user_timing/.test(e.cat)); if (!main) return null;
  const tid = main.tid, pid = main.pid, marks = E.filter((e) => e.name === 'leg' && e.pid === pid), base = marks[marks.length - 1].ts;
  const tasks = E.filter((e) => e.pid === pid && e.tid === tid && e.ph === 'X' && e.name === 'RunTask' && e.dur > 8000 && e.ts >= base);
  const gcs = E.filter((e) => e.pid === pid && e.tid === tid && e.ph === 'X' && /^(MinorGC|MajorGC|V8\.GC_\w+)$/.test(e.name) && e.ts >= base);
  // CPU profile chunks: nodes and samples
  const nodes = new Map(); let ts = 0; const S = [];
  const prof = E.filter((e) => e.pid === pid && (e.name === 'Profile' || e.name === 'ProfileChunk')).sort((a, b) => a.ts - b.ts), id = prof.find((e) => e.name === 'Profile' && e.tid === tid)?.id;
  for (const e of prof) { if (e.id !== id) continue; if (e.name === 'Profile') { ts = e.args.data.startTime; continue; } const d = e.args.data, cp = d.cpuProfile || {};
    for (const n of cp.nodes || []) nodes.set(n.id, n); (cp.samples || []).forEach((s, i) => { ts += d.timeDeltas[i]; S.push([ts, s]); }); }
  const label = (n) => { const c = n.callFrame, f = (c.url || '').replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, ''); return `${c.functionName || '(anon)'} ${f}${c.lineNumber >= 0 ? ':' + (c.lineNumber + 1) : ''}`; };
  const game = (n) => { for (let p = n; p; p = nodes.get(p.parent)) if (/\/src\//.test(p.callFrame.url || '')) return label(p); return label(n); };
  const total = new Map(), gtotal = new Map(); let k = 0;
  const L = tasks.map((t) => { const m = new Map(), g = new Map(); while (k < S.length && S[k][0] < t.ts) k++; for (let i = k; i < S.length && S[i][0] <= t.ts + t.dur; i++) { const n = nodes.get(S[i][1]); if (!n) continue; const d = i ? (S[i][0] - S[i - 1][0]) / 1000 : 0, a = label(n), b = game(n); m.set(a, (m.get(a) || 0) + d); g.set(b, (g.get(b) || 0) + d); total.set(a, (total.get(a) || 0) + d); gtotal.set(b, (gtotal.get(b) || 0) + d); }
    const top = (x, c) => [...x].sort((a, b) => b[1] - a[1]).slice(0, c).map(([f, v]) => `${v.toFixed(1)} ${f}`);
    return { t: +((t.ts - base) / 1000).toFixed(0), ms: +(t.dur / 1000).toFixed(1), gc: +gcs.filter((x) => x.ts >= t.ts && x.ts < t.ts + t.dur && /^M/.test(x.name)).reduce((a, x) => a + x.dur / 1000, 0).toFixed(1), top: top(m, 4), game: top(g, 5) }; });
  const g2 = gcs.filter((x) => /^M/.test(x.name));
  return { tasks: L.sort((a, b) => b.ms - a.ms), top: [...total].sort((a, b) => b[1] - a[1]).slice(0, 25), game: [...gtotal].sort((a, b) => b[1] - a[1]).slice(0, 25), gc: { minor: g2.filter((x) => x.name === 'MinorGC').length, minorMs: +g2.filter((x) => x.name === 'MinorGC').reduce((a, x) => a + x.dur / 1000, 0).toFixed(0), major: g2.filter((x) => x.name === 'MajorGC').length, majorMs: +g2.filter((x) => x.name === 'MajorGC').reduce((a, x) => a + x.dur / 1000, 0).toFixed(0), worst: +(Math.max(0, ...g2.map((x) => x.dur)) / 1000).toFixed(1) } };
}
function cause(f, long) {   // the names of a slow frame, the largest first
  const c = []; if (f.links) c.push(`derleme ${f.links} program`); if (f.up > 1.5e6) c.push(`yükleme ${(f.up / 1048576).toFixed(1)} MB`);
  if (f.heap < -4e6) c.push(`çöp toplama ${(-f.heap / 1048576).toFixed(0)} MB`);
  const s = Object.entries(f.sub).filter(([k, v]) => v > 5 && k !== 'world').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(0)}`); if (s.length) c.push(s.join(' + '));
  const o = long.filter((l) => l.t + l.ms > f.t - f.dt && l.t < f.t).reduce((a, l) => a + l.ms, 0); if (o - f.cpu > 10) c.push(`kare dışı iş ${(o - f.cpu).toFixed(0)}`);
  return c.join(', ') || (f.cpu > 15 ? `JS ${f.cpu.toFixed(0)}` : 'bekleme (ekran kartı / sistem)');
}
/** Times between the frames that were drawn (ms). */
function drawn(F) { const D = []; let t = 0; for (const f of F) { t += f.dt; if (f.draws > 5) { D.push(t); t = 0; } } return D; }
function print(name, r) {
  const F = r.frames, n = F.length, mb = (b) => (b / 1048576).toFixed(2), q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0; };
  const slow = F.filter((f) => f.dt > 25 || f.cpu > 12), up = F.map((f) => f.up), al = F.map((f) => Math.max(0, f.heap));
  console.log(`\n== ${map} ${out.profile || preset} ${name}: ${n} kare, ${r.fps} fps, ${r.km} km | >25 ms ${slow.length}, >50 ms ${F.filter((f) => f.dt > 50).length}, en uzun ${Math.max(0, ...F.map((f) => f.dt)).toFixed(0)} | JS ort ${(F.reduce((a, f) => a + f.cpu, 0) / n).toFixed(1)} p95 ${q(F.map((f) => f.cpu), .95)} en çok ${Math.max(0, ...F.map((f) => f.cpu))}\n   yükleme ${mb(up.reduce((a, b) => a + b, 0))} MB (p99 ${mb(q(up, .99))}, en çok ${mb(Math.max(0, ...up))}; >2 MB kare ${up.filter((x) => x > 2097152).length}, >8 MB ${up.filter((x) => x > 8388608).length}) | program ${r.links.length} | bellek ayırma ${(al.reduce((a, b) => a + b, 0) / n / 1024).toFixed(0)} KB/kare, çöp ${F.filter((f) => f.heap < -4e6).length} kez | uzun iş ${r.long.length} (${r.long.reduce((a, l) => a + l.ms, 0)} ms)`);
  const D = drawn(F), mid = q(D, .5);   // (F has every refresh of the screen, also those the frame limit lets pass)
  if (D.length) console.log(`   çizilen ${(D.length / D.reduce((x, y) => x + y, 0) * 1000).toFixed(1)} fps, aralık orta ${mid.toFixed(1)} p95 ${q(D, .95).toFixed(1)} p99 ${q(D, .99).toFixed(1)} ms | >34 ms ${D.filter((x) => x > 34.5).length}, >50 ms ${D.filter((x) => x > 50).length}, >100 ms ${D.filter((x) => x > 100).length} | çizilen karede JS ort ${(F.filter((f) => f.draws > 5).reduce((x, f) => x + f.cpu, 0) / D.length).toFixed(1)}`);
  for (const f of [...slow].sort((a, b) => b.cpu * 3 + b.dt - a.cpu * 3 - a.dt).slice(0, 12)) console.log(`   ${String(f.t).padStart(6)} ms  ${f.dt.toFixed(0).padStart(4)} ms (JS ${f.cpu.toFixed(0)})  ${cause(f, r.long)}${f.gl ? ' || ' + f.gl.slice(0, 3).join(' ; ') : ''}`);
  const by = new Map(); for (const f of F) for (const [k, b, w, who] of f.ev) { const key = `${k} ${w} ${who}`.slice(0, 170); const e = by.get(key) || [0, 0, 0]; e[0] += b; e[1]++; e[2] = Math.max(e[2], b); by.set(key, e); }
  for (const [k, e] of [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, 9)) console.log(`   ${mb(e[0]).padStart(8)} MB ×${e[1]}  ${k}`);
  for (const l of r.links.slice(0, 12)) console.log(`   program @${(l.t - r.t0).toFixed(0)} ${l.type} ${l.name} [${l.flags}]`);
  if (r.trace) { console.log('   çöp toplama', JSON.stringify(r.trace.gc)); for (const t of r.trace.tasks.slice(0, 14)) console.log(`   iş @${t.t} ${t.ms} ms gc ${t.gc} | ${t.game.join(' | ')}`); console.log('   toplam (uzun işlerde):\n     ' + r.trace.game.slice(0, 16).map(([f, v]) => `${v.toFixed(0)} ${f}`).join('\n     ')); }
}
const fly = (path, o) => page.evaluate(([p, o]) => window.__leg(p, o), [path, o]);
const start = async (path, o) => { await page.evaluate(() => { window.__game.paused = false; }); await fly(path, { ...o, v0: 0, v1: 0 }); await sleep(500); await page.evaluate(() => window.__game.cameraRig.reset?.()); await settle(page, { minMs: 4000, maxMs: 40000 }); await fly(path, o); };
await page.evaluate(() => { window.__game.cameraRig.setMode('chase'); });
for (const leg of legs) {
  if (leg === 'start') await record('start', 15);
  else if (leg === 'takeoff') { await fly([along(0), along(9000)], { v0: 0, v1: 130, accel: 22, roll: true, y0: sp.y, agl: 260 }); await record('takeoff', 45); }
  else if (leg === 'city') { await start(city, { v0: speed, v1: speed, agl }); await record('city', 75); }
  else if (leg === 'tour') {
    await start(MAP.tour || city, { v0: speed, v1: speed, agl });
    await record('tour', 300, async () => { for (const m of ['chase', 'cockpit', 'chase', 'wing', 'cockpit', 'orbit', 'chase', 'cockpit', 'chase', 'cockpit']) { await page.evaluate((m) => { try { window.__game.cameraRig.setMode(m); } catch { /* not on this rig */ } }, m); await sleep(30000); } });
    const F = out.legs.tour.frames, per = []; for (const f of F) { const k = per[Math.floor(f.t / 60000)] ||= { n: 0, 25: 0, 50: 0, 100: 0, max: 0 }; k.n++; for (const x of [25, 50, 100]) if (f.dt > x) k[x]++; k.max = Math.max(k.max, f.dt); }
    per.forEach((k, i) => console.log(`   dakika ${i + 1}: ${k.n} kare, >25 ms ${k[25]}, >50 ms ${k[50]}, >100 ms ${k[100]}, en uzun ${k.max.toFixed(0)}`));
  }
  else if (leg === 'cameras') {
    if (!legs.includes('city')) await start(city, { v0: speed, v1: speed, agl });
    await record('cameras', 24, async () => { for (const m of ['cockpit', 'chase', 'flyby', 'tower', 'cockpit', 'birdseye', 'wing', 'chase', 'cockpit']) { await page.evaluate((m) => { const c = window.__game.cameraRig; try { c.setMode(m); } catch { /* not on this rig */ } }, m); await sleep(m === 'cockpit' ? 4500 : 1500); } });
    await page.evaluate(() => window.__game.cameraRig.setMode('chase'));
  } else if (leg === 'approach') { await start([along(-14000), along(500)], { v0: 200, v1: 200, agl: 700, aglTo: 15 }); await record('approach', 70); }
}
if (log.errors.length) console.log('HATA', log.errors.slice(0, 5));
save(`${tag}.json`, out);
await browser.close();

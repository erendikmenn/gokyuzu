// Performance telemetry (src/core/perf-telemetry.js, CONTRACTS-SF.md §11 "Performance fields"): fixed grids and their
// percentiles, buckets (anonymity), the probe on a fake renderer (no allocation per frame, its cost), beacon URL sizes,
// and the probe being off wherever the statistics are off. Run: node tests/perf-telemetry.test.mjs (no browser).
const P = await import('../src/core/perf-telemetry.js');
const { FRAME_EDGES, CPU_EDGES, RATIO_EDGES, gridIndex, encodeGrid, decodeGrid, gridQuantile, createPerfProbe } = P;

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

// grids
check('grid index: bins are (…, e0], (e0, e1], …, (last, ∞)', gridIndex(FRAME_EDGES, 0) === 0 && gridIndex(FRAME_EDGES, 8) === 0 && gridIndex(FRAME_EDGES, 8.01) === 1
  && gridIndex(FRAME_EDGES, 16.7) === 2 && gridIndex(FRAME_EDGES, 33.4) === 6 && gridIndex(FRAME_EDGES, 9999) === FRAME_EDGES.length);
check('grid encoding trims trailing zero bins and round-trips', encodeGrid([3, 0, 2, 0, 0]) === '3.0.2' && encodeGrid([0, 0]) === ''
  && decodeGrid('3.0.2', 5).join() === '3,0,2,0,0' && decodeGrid('', 3).join() === '0,0,0' && decodeGrid('1.x.2', 3).join() === '1,0,2');
{
  // 100 frames at 16.7 ms (bin 17), 10 at 45 ms (bin 50): p50 inside (12, 17], p95 inside (40, 50]
  const c = new Array(FRAME_EDGES.length + 1).fill(0);
  c[gridIndex(FRAME_EDGES, 16.7)] = 100; c[gridIndex(FRAME_EDGES, 45)] = 10;
  const p50 = gridQuantile(c, FRAME_EDGES, 0.5), p95 = gridQuantile(c, FRAME_EDGES, 0.95), p99 = gridQuantile(c, FRAME_EDGES, 0.99);
  check('percentiles from a grid: p50 / p95 / p99 land in the right bins', p50 > 12 && p50 <= 17 && p95 > 40 && p95 <= 50 && p99 > 40 && p99 <= 50, `${p50} ${p95} ${p99}`);
  check('percentile of an empty grid is null; the open last bin reports its lower edge', gridQuantile([0, 0], [1], 0.5) === null && gridQuantile([0, 5], [10], 0.5) === 10);
}

// buckets: coarse values only
check('cores: 2 / 4 / 8 / 9+', P.bucketCores(1) === '2' && P.bucketCores(4) === '4' && P.bucketCores(6) === '8' && P.bucketCores(12) === '9+' && P.bucketCores(undefined) === undefined);
check('device memory: 2 / 4 / 8', P.bucketMemory(0.5) === '2' && P.bucketMemory(4) === '4' && P.bucketMemory(8) === '8' && P.bucketMemory(null) === undefined);
check('downlink: <1 / 1-10 / 10+', P.bucketDownlink(0.4) === '<1' && P.bucketDownlink(3.2) === '1-10' && P.bucketDownlink(55) === '10+');
check('battery in 25 % steps', P.bucketBattery(0.07) === '0' && P.bucketBattery(0.5) === '50' && P.bucketBattery(1) === '75' && P.bucketBattery(2) === undefined);
check('max texture: 4 / 8 / 16 k', P.bucketTexture(4096) === '4' && P.bucketTexture(8192) === '8' && P.bucketTexture(32768) === '16');
check('megapixels coarse (1 / 2 / 4 / 8 / 8+), refresh rate to a common value', P.megapixels(1280, 720) === '1' && P.megapixels(1920, 1080) === '4' && P.megapixels(2560, 1600) === '8' && P.megapixels(5120, 2880) === '8+' && P.refreshHz(16.7) === 60 && P.refreshHz(8.3) === 120 && P.refreshHz(6.9) === 144);
check('adapter vendor: fixed list, else other', P.vendorTag('NVIDIA') === 'nvidia' && P.vendorTag('apple') === 'apple' && P.vendorTag('Some Corp 123') === 'other' && P.vendorTag('') === '');
check('adapter architecture: known families only', P.archTag('rdna-3') === 'rdna-3' && P.archTag('ampere') === 'ampere' && P.archTag('metal-3') === 'metal-3'
  && P.archTag('gen-12lp') === 'gen-12lp' && P.archTag('my laptop gpu') === 'other' && P.archTag('ampere-ga102-serial12345') === 'other');
check('WebGPU features and WebGL formats as letters', P.featureTags(new Set(['timestamp-query', 'shader-f16', 'texture-compression-bc'])) === 'tbh'
  && P.compressedTags(['WEBGL_compressed_texture_s3tc', 'WEBKIT_WEBGL_compressed_texture_astc', 'EXT_texture_compression_bptc']) === 'bpa');

// the probe on a fake renderer
function fakeRenderer() {
  const programs = new Array(40);
  const gl = { drawingBufferWidth: 1920, drawingBufferHeight: 1080, getExtension: () => null, getParameter: () => 16384,
    getSupportedExtensions: () => ['EXT_color_buffer_float', 'WEBGL_compressed_texture_s3tc'] };
  return { programs, getContext: () => gl, getPixelRatio: () => 1, shadowMap: { enabled: true },
    info: { render: { calls: 700, triangles: 1.2e6 }, memory: { geometries: 900, textures: 300 }, programs } };
}
const r = fakeRenderer();
const meter = { stats: { textures: 1e8, buffers: 5e7 }, bytes: 4e8 };
const pacing = { target: 60, vsync: 16.7 };
let clock = 1000;
const state = { readyAt: 1, t0: 1000, prewarmMs: 1800, quality: { id: 'high', deviceClass: 'desktop' }, world: { terrain: { stats: { pending: 3, inflight: 2 } }, layers: [{ stats: { trees: null, queued: 7, active: 2 } }] } };
const probe = createPerfProbe({ renderer: r, state, meter, pacing, now: () => clock });
probe.mark('world'); clock = 7000; probe.mark('aircraft');
let ts = 10000; // (rAF time; the probe's first frame ends at ts + 5 → lt = 9.0 s after t0)
function run(n, interval, simMs, renMs, mode = 'flight') {
  for (let i = 0; i < n; i++) { ts += interval; probe.frame(ts, mode, ts, ts + simMs, ts + simMs + renMs); }
}
state.t0 = 1000;
run(600, 16.7, 2, 3);
run(5, 80, 70, 3);                      // CPU-bound hitches
r.info.programs.push(1, 2);             // a compile ...
run(1, 16.7, 2, 3); run(1, 120, 2, 3);  // ... then a long frame
run(200, 50, 2, 3, 'cruise');           // cruise at 20 fps (its own target is not this one: ratio 3)
const m = probe.minute();
check('hb: frame grid holds the flight frames only (cruise left out)', decodeGrid(m.fh, FRAME_EDGES.length + 1).reduce((a, b) => a + b, 0) === 600 + 5 + 1 + 1 - 1, m.fh);
check('hb: frames ≥ 50 / ≥ 100 ms and their causes (a compile before the 120 ms one, 4 × 70 ms of simulation, 1 outside the loop: no Long Tasks here)', m.j50 === 6 && m.j100 === 1 && m.jc === '1.0.0.4.0.0.0.1', `${m.j50} ${m.j100} ${m.jc}`);
check('hb: ratio grid covers flight + cruise; GPU-bound proxy counts late frames with an idle main thread', decodeGrid(m.fr, RATIO_EDGES.length + 1).reduce((a, b) => a + b, 0) === 606 + 199 && m.gb >= 199, `${m.fr} gb ${m.gb}`);
check('hb: simulate / render means and grids (flight frames only)', m.sm > 2 && m.sm < 3 && m.rm === 3 && decodeGrid(m.hr, CPU_EDGES.length + 1)[gridIndex(CPU_EDGES, 3)] === 607, `${m.sm} ${m.rm} ${m.hr}`);
check('hb: draw calls, triangles (k), programs, memory, queues, covariates', m.dcl === 700 && m.tri === 1200 && m.prg === 42 && m.gm === 380 && m.gs === '100.50.240' && m.sq === '5.9'
  && m.q === 'high' && m.sw === 1 && m.mpx === '4' && m.hz === 60 && m.md === '11.10.0', JSON.stringify(m));
const m2 = probe.minute();
check('hb: the minute counters start again after a heartbeat', m2.fh === '' && m2.j50 === 0 && m2.sm === undefined && m2.pc === undefined);
const pl = probe.loadFields();
check('pl: load stages, first-30-s hitches, programs', pl.lw === 0 && pl.la === 6 && pl.lt === 9 && pl.lp === 1.8 && pl.h30 === 6 && pl.m30 === 120 && pl.p0 === 40 && pl.pg === 2 && pl.gk === 'none', JSON.stringify(pl));

// the first two seconds apart from the rest of the first 30 s: the worst frame of each, and the loop's own work in the first
{
  const start = (frames) => {
    let c = 1000, t = 1000;
    const p = createPerfProbe({ renderer: fakeRenderer(), state: { ...state }, meter: null, pacing, now: () => c });
    for (const [n, interval, work, mode = 'flight', panels = 0] of frames) for (let i = 0; i < n; i++) {
      t += interval; if (mode === 'map') { p.carry(t); continue; }
      c = t + work; p.frame(t, mode, t, t + work / 2, c, true, panels);
    }
    const { h30, m30, m2: a, w2, mr } = p.loadFields();
    return [h30, m30, a, w2, mr].join(' ');
  };
  const eq = (name, got, want) => check(`pl: first two seconds: ${name}`, got === want, got);
  eq('a late frame there with a short loop (the browser\'s), a shorter one later', start([[20, 16, 4], [1, 210, 4], [200, 16, 4], [1, 90, 60], [100, 16, 4]]), '2 210 210 4 90');
  eq('the later one is the longer', start([[20, 16, 4], [1, 70, 66], [1, 16, 4], [200, 16, 4], [1, 130, 4], [20, 16, 4]]), '2 130 70 4 130');
  eq('the work is the one before the late frame', start([[20, 16, 4], [1, 16, 180], [1, 190, 4], [200, 16, 4]]), '1 190 190 180 16');
  eq('displays drawn between the two frames are the loop\'s work', start([[20, 16, 4], [1, 120, 4, 'flight', 90], [200, 16, 4]]), '1 120 120 94 16');
  eq('right after the big map the work is unknown', start([[20, 16, 4], [30, 16, 0, 'map'], [1, 120, 4], [200, 16, 4]]), '1 120 120  16');
  eq('the border lies at 2 s after the first frame', start([[1, 16, 4], [119, 16, 4], [1, 80, 4], [1, 90, 4]]), '2 90 80 4 90');
  eq('a page left within two seconds has no rest', start([[60, 20, 4]]), '0 20 20 4 0');
  eq('a freeze is no frame here (fz)', start([[20, 16, 4], [1, 1500, 4], [100, 16, 4]]), '0 16 16 4 16');
  eq('after 30 s nothing changes them', start([[1900, 16, 4], [1, 300, 4], [20, 16, 4]]), '0 16 16 4 16');
  eq('the cruise picture\'s slower frames do not count', start([[20, 16, 4], [10, 100, 4, 'cruise'], [20, 16, 4]]), '0 16 16 4 0');
}

// the big map over the flight (main.js: nothing drawn, carry() on every simulated refresh): the time under the map is
// no flight frame, a hitch right after it closes is one; a slower overlay refresh (frame(ts, mode)) restarts the interval
{
  const mk = () => { let t = 0; const p = createPerfProbe({ renderer: { info: { render: { calls: 1, triangles: 1 }, programs: [] }, getPixelRatio: () => 1 }, state: { readyAt: 1 }, pacing: { target: 60, vsync: 16.7 }, enabled: true, now: () => t }); return { p, at: (v) => { t = v; } }; };
  const fly = (q, ts, n, step = 16.7) => { for (let i = 0; i < n; i++) { ts += step; q.at(ts); q.p.frame(ts, 'flight', ts, ts, ts + 1, true); } return ts; };
  const a = mk(); let ts = fly(a, 1000, 120);
  for (let i = 0; i < 36; i++) { ts += 16.7; a.p.carry(ts); }   // 0.6 s under the map
  ts = fly(a, ts, 60);
  const ma = a.p.minute();
  const panels = mk();
  for (const t of [1100, 1160]) {
    panels.at(t);
    panels.p.frame(t, 'flight', t, t + 2, t + 3, true, 12);
  }
  const mp = panels.p.minute();
  check('off-draw panel work is included in CPU and excluded from the GPU-bound proxy', mp.sm === 14 && mp.rm === 1 && mp.gb === 0);
  const b = mk(); let tb = fly(b, 1000, 120);
  for (let i = 0; i < 36; i++) { tb += 16.7; b.p.carry(tb); }
  tb += 90; b.at(tb); b.p.frame(tb, 'flight', tb, tb, tb + 1, true);   // the first frame after closing takes 90 ms
  tb = fly(b, tb, 59);
  const mb = b.p.minute();
  const c = mk(); let tc = fly(c, 1000, 120);
  tc += 200; c.p.frame(tc, 'overlay'); tc += 300;   // an overlay refresh, then 0.3 s until the next flight frame
  tc = fly(c, tc, 60);
  const mc = c.p.minute();
  check('map open (carry): 0.6 s under it is no hitch; a 90 ms first frame after it is one; an overlay refresh restarts the interval',
    ma.j50 === 0 && ma.gb === 0 && mb.j50 === 1 && mb.j100 === 0 && mc.j50 === 0, `${ma.j50}/${ma.gb} ${mb.j50}/${mb.j100} ${mc.j50}`);
  check('carry() without a running flight interval does nothing; the disabled probe has it', (() => { const d = mk(); d.p.carry(5000); d.at(5016.7); d.p.frame(5016.7, 'flight', 5016.7, 5016.7, 5017.7, true); return d.p.minute().j50 === 0; })() && typeof createPerfProbe({ enabled: false }).carry === 'function');
}

// freezes, lock at 30, pixel-ratio floor, scenes, late input, long tasks (a stand-in PerformanceObserver: Node has no 'longtask')
{
  const seen = {}, real = globalThis.PerformanceObserver;
  globalThis.PerformanceObserver = class { static supportedEntryTypes = ['longtask', 'event', 'long-animation-frame']; constructor(cb) { this.cb = cb; } observe(o) { seen[o.type] = (entries) => this.cb({ getEntries: () => entries }); } };
  let pr = 1;
  const pc = { target: 60, vsync: 16.7, locked30: false }, st = { readyAt: 1, view: { onGround: true, agl: 0 }, cameraRig: { view: 'exterior' } };
  const programs = [], p = createPerfProbe({ renderer: { info: { render: { calls: 1, triangles: 1 }, programs }, getPixelRatio: () => pr }, state: st, pacing: pc, now: () => 0 });
  globalThis.PerformanceObserver = real;
  let ts = 1000;
  const fly = (n, step = 16.7, sim = 1, ren = 1) => { for (let i = 0; i < n; i++) { ts += step; p.frame(ts, 'flight', ts, ts + sim, ts + sim + ren, true); } };
  fly(61); st.view = { onGround: false, agl: 200 }; fly(30); st.view.agl = 3000; fly(20, 30); st.cameraRig.view = 'cockpit'; fly(10);
  const a = p.minute();
  check('hb sc / sl: frames and late frames by scene; nothing sent for what did not happen', a.sc === '60.30.20.0.10' && a.sl === '0.0.20'
    && ['lk', 'prn', 'dof', 'fz', 'fzm', 'il', 'jc'].every((k) => a[k] === undefined), JSON.stringify(a));
  fly(1, 3200); fly(1, 1100); fly(1, 90000); fly(5);
  const f = p.minute();
  check('hb fz / fzm: two freezes, the longest 2–5 s, in no histogram; a sleeping computer (90 s) is none', f.fz === 2 && f.fzm === 2 && f.j50 === 0 && f.sc === '0.0.0.0.5', JSON.stringify(f));
  check('hb fzc: a freeze has a cause as a long frame has (here nothing on the main thread), apart from jc', f.fzc === '0.0.0.0.0.0.2' && f.jc === undefined, `${f.fzc} ${f.jc}`);
  programs.push({}); fly(1); fly(1, 1500); fly(1, 1200); seen.longtask([{ startTime: ts - 1100, duration: 1000 }]); fly(1); fly(1, 16.7, 1300); fly(1, 1400); fly(1, 80); fly(1);
  const z = p.minute();
  check('hb fzc: a compile, a long task, a simulation step of 1.3 s; the long frame after them in jc, no part of the simulation told', z.fz === 3 && z.fzm === 1 && z.fzc === '1.0.0.1.0.1' && z.j50 === 1 && z.jc === '0.0.0.0.0.0.1' && z.jp === undefined, JSON.stringify(z));
  { // many tasks in one freeze, a big one with small ones after it; the first frame after the map, whose last one before it compiled
    fly(3); const from = ts; fly(1, 3000); seen.longtask(Array.from({ length: 30 }, (_, i) => ({ startTime: from + i * 100, duration: 95 }))); fly(1);
    const mid = ts; fly(1, 3200); seen.longtask([{ startTime: mid + 50, duration: 3000 }]); for (let i = 0; i < 10; i++) seen.longtask([{ startTime: ts + i, duration: 60 }]); fly(1);
    const w = p.minute(); check('hb fzc: a freeze full of long tasks is work outside the loop, not the GPU', w.fz === 2 && w.fzc === '0.0.0.0.0.2', w.fzc);
    fly(3); const late = []; for (let i = 0; i < 5; i++) { late.push({ startTime: ts + 5, duration: 90 }); fly(1, 120); } fly(3); seen.longtask(late); fly(40);
    const y = p.minute(); check('hb jc: long tasks told some frames later (a burst of work) are still found', y.j50 === 5 && y.jc === '0.0.0.0.0.5', y.jc);
    for (let i = 0; i < 12; i++) fly(1, 60); seen.longtask([{ startTime: ts - 55, duration: 50 }]); fly(40);
    const v = p.minute(); check('hb jc: twelve late frames in a row, each decided once', v.j50 === 12 && v.jc === '0.0.0.0.0.1.11', v.jc);
    fly(1, 120); seen['long-animation-frame']([{ startTime: ts - 120, duration: 121, scripts: [0, 1, 2, 3].map((i) => ({ startTime: ts - 118 + i * 29, duration: 28 })) }]);
    fly(1, 90); seen['long-animation-frame']([{ startTime: ts - 90, duration: 90, scripts: [{ startTime: ts - 8, duration: 5 }] }]);
    fly(1, 100); seen.longtask([{ startTime: ts - 60, duration: 35 }]); seen['long-animation-frame']([{ startTime: ts - 60, duration: 60, scripts: [{ startTime: ts - 60, duration: 35 }] }, { startTime: ts, duration: 60 }]); fly(3);
    const u = p.minute(); check('hb jc: a row of short tasks is work outside the loop; a late frame with hardly a script is not; one task told twice counts once', u.j50 === 3 && u.jc === '0.0.0.0.0.1.2', u.jc);
    // three seconds of 120 ms frames full of 10 ms scripts: all of them come before the first frame is decided
    for (let i = 0; i < 25; i++) { fly(1, 120); seen['long-animation-frame']([{ startTime: ts - 120, duration: 120, scripts: Array.from({ length: 11 }, (_, k) => ({ startTime: ts - 117 + k * 10.5, duration: 10 })) }]); }
    fly(3); const x = p.minute(); check('hb jc: a burst of many short scripts for seconds is work outside the loop to its end', x.j50 === 25 && x.jc === '0.0.0.0.0.25', x.jc);
    fly(1, 16.7, 20, 20); fly(1, 110); seen.longtask([{ startTime: ts - 67, duration: 65 }]); fly(1, 16.7, 40, 20); fly(1, 130); seen.longtask([{ startTime: ts - 131, duration: 62 }]); fly(3);
    const s = p.minute(); check('hb jc: a short loop (in no list) is not taken off the task after it; a long one is', s.jc === '0.0.0.0.0.1.1', s.jc);
    fly(1, 120); seen.longtask([{ startTime: ts - 118, duration: 116 }]); for (let i = 0; i < 80; i++) { p.carry(ts += 60); seen.longtask([{ startTime: ts - 55, duration: 52 }]); } fly(3);
    const m = p.minute(); check('hb jc: a late frame just before the big map opens keeps its own cause, whatever runs under the map', m.jc === '0.0.0.0.0.1', m.jc);
    programs.push({}); fly(1); p.carry(ts += 500); fly(1, 2000); fly(1);
    const c = p.minute(); check('hb fzc: a freeze right after the map is unknown, whatever the frame before the map did', c.fz === 1 && c.fzc === '0.0.1', c.fzc);
  }
  check('hb fzc: the next minute starts empty', (() => { fly(3); const n = p.minute(); return n.fz === undefined && n.fzc === undefined; })());
  pc.locked30 = true; pr = 0.6; fly(30, 33.4); pc.locked30 = false; pr = 0.9; fly(60); st.resolution = { dropsOff: true }; st.lighter = true;
  const l = p.minute();
  check('hb lk / prn / dof: half of the time held at 30, lowest pixel ratio, drops given up + lighter scene', l.lk === 50 && l.prn === 0.6 && l.dof === 3, `${l.lk} ${l.prn} ${l.dof}`);
  fly(1, 80); seen.longtask([{ startTime: ts - 70, duration: 60 }]); fly(1); fly(1, 90); fly(1); fly(1, 16.7, 1, 70); fly(1, 80); fly(1);
  seen.event([{ name: 'keydown', duration: 120 }, { name: 'keydown', duration: 640 }, { name: 'pointermove', duration: 900 }]); st.paused = true; seen.event([{ name: 'keydown', duration: 300 }]);
  const t = p.minute();
  check('hb jc: a long task outside the loop, an idle main thread (GPU), a slow render', t.jc === '0.0.0.0.1.1.1' && t.j50 === 3, `${t.jc} ${t.j50}`);
  check('hb il: late key presses in flight only (not pointer moves, not while paused)', t.il === '1.0.1', t.il);
  check('buckets: freeze seconds and downloaded MB', [1000, 2500, 7000, 40000].map(P.bucketFreeze).join() === '1,2,5,10' && [0, 3.4e6, 61.2e6].map(P.bucketMB).join() === '0,3,60');
}

// where the step's time goes, which part made a long frame, the place under the aircraft (22 Dec 2026)
{
  let t = 0, asked = 0;
  const st = { readyAt: 1, view: { onGround: false, agl: 300, position: { x: 0, z: 0 } }, world: { runways: { airports: [] }, layers: [{ builtUp: (x) => (asked++, x < 5000) }], isWater: (x) => x > 20000 } };
  const p = createPerfProbe({ renderer: { info: { render: { calls: 1, triangles: 1 }, programs: [] }, getPixelRatio: () => 1 }, state: st, pacing: { target: 60, vsync: 16.7 }, now: () => t });
  let ts = 5000;
  /** One frame: physics, camera and effects (rest), world, panels, HUD and sound, then the shadow set-up (rest); ms. */
  const step = (interval, [ph, re, wo, pa, ui, sh], ren = 1, idle = 0) => {
    ts += interval; const t0 = t = ts;
    p.lap(-1); t += ph; p.lap(0); t += re; p.lap(4); t += wo; p.lap(1); t += pa; p.lap(2); t += ui; p.lap(3); t += sh;
    const tr = t; t += ren; p.frame(ts, 'flight', t0, tr, t, true, idle);
  };
  for (let i = 0; i < 100; i++) step(16.7, [1, 0.5, 2, i % 10 ? 0 : 5, 1.5, 0.25]);
  const a = p.minute(), p9 = a.p9.split('.').map(Number);
  check('hb pm: mean ms of physics, world, panels, HUD and sound, and what is left (in tenths)', a.pm === '10.20.5.15.8', a.pm);
  check('hb p9: 95th percentile of each part, inside the right bins; the parts add up to the simulate mean', p9[0] <= 10 && p9[1] > 10 && p9[1] <= 20 && p9[2] > 40 && p9[2] <= 60 && p9[3] > 10 && p9[3] <= 20 && Math.abs(a.sm - 5.75) < 0.01, `${a.p9} ${a.sm}`);
  check('hb pf: the place is asked for once a second, not every frame', a.pf === '99' && a.pj === undefined && asked === 2, `${a.pf} ${asked}`);
  step(16.7, [1, 0, 60, 0, 1, 0]); step(70, [1, 0, 1, 0, 1, 0]);                // the world held the frame up
  step(16.7, [1, 0, 1, 40, 1, 0], 45); step(95, [1, 0, 1, 0, 1, 0]);           // simulate and render together: the larger one
  st.view.position.x = 30000; step(1100, [1, 0, 1, 0, 1, 0]); step(16.7, [1, 0, 1, 0, 1, 0]);
  step(60, [1, 0, 1, 0, 1, 0], 1, 40);                                         // panels drawn between two frames
  step(16.7, [1, 0, 1, 0, 1, 0]); step(90, [1, 0, 1, 0, 1, 0]);                // nothing of the loop's
  const b = p.minute();
  check('hb jc / jp: a long frame of the loop goes to its larger half, a simulate one to the part that took longest; the rest is the gap', b.jc === '0.0.0.2.1.0.0.1' && b.jp === '0.1.1', `${b.jc} ${b.jp}`);
  check('hb pf / pj: frames and long frames by place (city, then water)', b.pf === '4.4' && b.pj === '2.2', `${b.pf} ${b.pj}`);
  for (let i = 0; i < 40; i++) { t += 30; p.lap(-1); t += 30; p.lap(1); } step(16.7, [1, 0, 1, 0, 1, 0]);
  check('steps behind the loading screen (no frame drawn) stay out of the first frame', p.minute().pm === '10.10.0.10.0');
  p.lap(-1); t += 500; p.lap(1); p.carry(ts); step(16.7, [1, 0, 1, 0, 1, 0]);
  check('a step under the map leaves nothing behind for the next frame', p.minute().pm === '10.10.0.10.0');
}
{
  const { PLACES, placeOf, builtUp } = await import('../src/core/place-kind.js');
  const w = { runways: { airports: [{ runways: [{ ends: [{ x: 0, z: 0 }, { x: 3000, z: 0 }] }] }] }, layers: [{}, { builtUp: (x) => x < 6000 }], isWater: (x) => x > 10000 };
  const at = (x, agl, z = 0) => PLACES[placeOf(w, x, z, agl)];
  check('place: a low aircraft by a runway, the city around it, the shore, the open country', at(1500, 200) === 'airport' && at(1500, 3000) === 'city' && at(5500, 200) === 'city'
    && at(9500, 200) === 'water' && at(8000, 200) === 'country' && PLACES[placeOf({}, 0, 0, 0)] === 'country');
  check('place: built up is dense or tall over its own ground (a village on the 900 m plateau is not)', builtUp({ buildings: 800, maxY: 20 }) && builtUp({ buildings: 10, maxY: 130 }) && builtUp({ buildings: 10, maxY: 1050, ground: 900 })
    && !builtUp({ buildings: 130, maxY: 912, ground: 900 }));
  const { measureSpeed, warmSpeed, speedClass, SPEED_EDGES } = await import('../src/core/cpu-class.js');
  // a clock with steps of 1 ms (Safari), a device that does 300 pieces per ms
  let work = 0; const clock1 = () => Math.floor(work / 300 + 0.4);
  const v = measureSpeed(clock1, () => { work++; return 1; });
  check('processor class: a coarse clock gives the same figure; five classes; none when it cannot be measured', Math.abs(v - 300) < 3 && speedClass(v) === 3 && speedClass(50) === 1 && speedClass(5000) === 5
    && speedClass(0) === undefined && measureSpeed(() => 7, () => 1) === 0 && SPEED_EDGES.every((x, i, e) => !i || x > e[i - 1]), String(v));
  let s = 0, ms = Infinity;
  for (let i = 0; i < 8 && ms >= 5; i++) { const t0 = performance.now(); warmSpeed(); s = measureSpeed(); ms = Math.min(ms, performance.now() - t0); }   // (the best of a few: other programs run on this machine, too)
  check('processor class: takes less than 5 ms here', s > 0 && ms < 5, `${s.toFixed(0)} ${ms.toFixed(1)} ms`);
  const L = await import('../src/core/loss-context.js');
  let t = 100000;
  const c = L.createLossContext(() => t), f = (n, mb, w = 800, h = 600, pr = 1, q = 'low', prg = 40) => { for (let i = 0; i < n; i++) { t += 100; c.frame(mb * 1048576, w, h, pr, q, prg); } };
  f(50, 100); const calm = c.fields(); f(1, 180); f(20, 170); const more = c.fields();
  f(200, 170); const later = c.fields(); f(1, 170, 600, 800); f(1, 170, 600, 800, 1, 'medium'); f(1, 170, 300, 400, 0.5, 'medium'); const all = c.fields();
  check('graphics loss: nothing happened; 80 MB new on the card; forgotten after 10 s; turned, other quality, other pixel ratio', JSON.stringify(calm) === '{"wb":0,"wu":0,"wp":0,"ws":0}' && more.wu === 50 && later.wu === 0 && later.wb === 0 && all.wb === 14,
    JSON.stringify([calm, more, later, all]));
  f(1, 170, 300, 400, 0.5, 'medium', 47); const built = c.fields().wp; f(110, 170, 300, 400, 0.5, 'medium', 47);
  check('graphics loss: seven programs built in the last ten seconds, none after', built === 5 && c.fields().wp === 0, String(built));
  check('graphics loss: where the game was', JSON.stringify([{}, { t0: 5 }, { t0: 5, readyAt: 1000 }, { t0: 5, readyAt: 1000, upgrade: {} }, { t0: 5, readyAt: 1000 }].map((s, i) => L.lossPhase(s, i === 1 ? 'aircraft' : 'warm', i < 4 ? 5000 : 12000)))
    === '["menu","aircraft","first","swap","fly"]');
  const iPad = (ua, w = 820, h = 1180, os = 'ipados') => JSON.stringify(L.lossDevice({ os, ua, screenW: w, screenH: h }));
  check('graphics loss: Safari version and screen family of an iPad, nothing of other devices', iPad('Version/27.2 Safari/605.1.15') === '{"sv":"27.2","sf":1180}' && iPad('Version/17.14 Safari/605', 768, 1024) === '{"sv":"old","sf":1024}'
    && iPad('CriOS/159.0 Mobile Safari/604', 500, 700) === '{"sv":"c","sf":0}' && iPad('Mobile/15E148') === '{"sv":"w","sf":1180}' && iPad('Version/27.2 Safari/604', 390, 844, 'ios') === '{"sv":"27.2"}' && iPad('Version/27.2 Safari', 1, 1, 'mac') === '{}' && JSON.stringify(L.lossDevice()) === '{}');
  let alpha = 255; const canvas = { getContext: () => ({ fillRect() {}, getImageData: () => { if (alpha < 0) throw new Error('blocked'); return { data: [255, 255, 255, alpha] }; } }) };
  const died = L.createProcessWitness({ createElement: () => canvas }), only = died(); alpha = 0; const all2 = died(); alpha = -1;
  check('graphics loss: the painted pixel is gone when the graphics process went, there when only the context did; no answer is none', only === 0 && all2 === 1 && died() === undefined && L.createProcessWitness(null)() === undefined
    && L.createProcessWitness({ createElement: () => ({ getContext: () => null }) })() === undefined, `${only} ${all2}`);
  t += 60000; c.visibility(true); t += 90000; const behind = c.fields(); c.visibility(false); t += 3000; const back = c.fields(); t += 20000;
  check('graphics loss: the page in the background for 90 s, just back, back for long', behind.wb === 1 && behind.wh === 60 && back.wb === 1 && back.wh === 60 && c.fields().wb === 0, JSON.stringify([behind, back]));
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('SecurityError'); } });   // "block all cookies"
  let threw = ''; try { L.rememberLoss(); if (L.recoveredAfter() !== -1) threw = 'a loss'; } catch (e) { threw = e.message; }
  delete globalThis.sessionStorage;
  check('graphics loss: a browser that blocks site data starts the game all the same', threw === '', threw);
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, x), removeItem: (k) => m.delete(k) };
  L.rememberLoss(store, 5000); const once = L.recoveredAfter(store, 12000), twice = L.recoveredAfter(store, 12000); L.rememberLoss(store, 5000);
  check('graphics loss: the next page of the tab knows it once, not after half an hour', once === 7 && twice === -1 && L.recoveredAfter(store, 5000 + 31 * 60000) === -1 && L.bucketBack(7) === 5 && L.bucketBack(1) === 0);
}

// no allocation per frame and the probe's own cost (node: the frame() call alone; the loop's own doubles stay in a
// function so they are not boxed; a forced GC before, none during)
{
  const v8 = await import('node:v8'), vm = await import('node:vm');
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc');
  const bench = (n, start) => { let t = start; for (let i = 0; i < n; i++) { t += 16.7; probe.frame(t, 'flight', t, t + 2, t + 5, true); } return t; };
  let t = bench(100000, ts);   // warm-up (JIT)
  const N = 400000;
  let us = Infinity, grow = Infinity;
  for (let round = 0; round < 3; round++) {   // (the best of three: what the engine itself allocates now and then is not the probe's)
    gc();
    const h0 = process.memoryUsage().heapUsed, t0 = process.hrtime.bigint();
    t = bench(N, t);
    us = Math.min(us, Number(process.hrtime.bigint() - t0) / 1e3 / N);
    grow = Math.min(grow, (process.memoryUsage().heapUsed - h0) / N);   // (no GC in between: one heap number per frame = 16 B / frame)
  }
  ts = t;
  check('probe frame(): < 2 µs per call on this machine (target < 50 µs per frame)', us < 2, `${us.toFixed(3)} µs/frame`);
  // (≈ 1 B / frame remains in Node, also when frame() returns at once: sporadic allocation outside the probe or heapUsed noise)
  check('probe frame(): < 3 B per frame over 400 000 frames (no allocation per frame; boxed doubles would be 16+)', grow < 3, `${grow.toFixed(2)} B/frame`);
}

// URL sizes: the longest hb (existing fields + every performance field at its widest), pl and dev stay under 1.4 KB
{
  const wide = (bins) => new Array(bins).fill(99999).join('.');
  const hb = { fh: wide(15), fr: wide(5), hs: wide(14), hr: wide(14), hg: wide(14), j50: 3600, j100: 3600, gb: 3600, jc: wide(8), sc: wide(5), sl: wide(5), il: wide(3), pf: wide(4), pj: wide(4), jp: wide(5), pm: '9999.9999.9999.9999.9999', p9: '1000.1000.1000.1000.1000', lk: 100, prn: 0.55, dof: 3, fz: 60, fzm: 10, fzc: '60.60.60.60.60.60.60.60', sm: 99.99, rm: 99.99,
    dcl: 99999, tri: 99999, md: '60.60.60', q: 'medium', sw: 1, prc: 99, hz: 240, ub: 9999, mpx: 33.25, prg: 9999, pc: 999, geo: 99999, tx: 99999,
    gm: 99990, gs: '99990.99990.99990', hp: 99990, sq: '9999.9999', cp: '99.99.99.99',
    a: 999, ac: 'a320neo', fps: 240, cap: 240, pr: '3.00', vw: 'c', lp: 1, zm: 1 };
  const pl2 = { te: 'ak99900', js: 999.9, mb: 995, lw: 999.9, la: 999.9, lp: 999.9, lt: 999.9, h30: 9999, m30: 99999, m2: 999, w2: 999, mr: 999, pg: 9999, p0: 9999, q: 'medium', gk: 'none', cpu: 5, bt: '75', ch: 1, as: 1 };
  const dev = { mt: '16', ct: 'bpreav', tq: 1, psc: 1, cbf: 1, cc: 1, hc: '9+', dm: '8', net: 'slow-2g', sd: 1, dl: '1-10', coi: 1, pso: 1, gk: 'none',
    wg: 1, wfl: 1, wa: 1, wv: 'imagination', war: 'blackwell-abcdef', wfb: 1, wf: 'tbeahfsdr', wcf: 'b', wd: 1 };
  const url = (t, d) => `/_e?${new URLSearchParams({ t, s: 'abcdefghijkl', n: '999', m: '9999.9', ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v)])), mp: 'ist', v: '2026-12-07-abcdef1' })}`.length;
  const sizes = { hb: url('hb', hb), pl: url('pl', pl2), dev: url('dev', dev) };
  check('beacon URL sizes: hb / pl / dev worst case < 1400 bytes', sizes.hb < 1400 && sizes.pl < 1400 && sizes.dev < 1400, JSON.stringify(sizes));
  check('every value fits the 120-character cap of telemetry.js', Object.values({ ...hb, ...pl2, ...dev }).every((v) => String(v).length <= 120));
  check('no performance field uses an envelope key (t s n m v)', ![...Object.keys(hb), ...Object.keys(pl2), ...Object.keys(dev)].some((k) => ['t', 's', 'n', 'm', 'v'].includes(k)));
}

// off where the statistics are off: the probe is a no-op object (DNT / GPC / ?telemetry=0 / localhost / ?perftel=0)
{
  const off = createPerfProbe({ renderer: fakeRenderer(), enabled: false });
  check('disabled probe: no-op object, nothing measured', off.enabled === false && off.frame() === undefined && JSON.stringify(off.minute()) === '{}');
  const { execFileSync } = await import('node:child_process');
  const tel = new URL('../src/core/telemetry.js', import.meta.url).href;
  const enabledFor = ({ host, search, dnt = null, gpc = false }) => execFileSync(process.execPath, ['--input-type=module', '-e', `
    globalThis.location = { search: ${JSON.stringify(search)}, hostname: ${JSON.stringify(host)}, origin: 'https://' + ${JSON.stringify(host)}, pathname: '/' };
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'tr', doNotTrack: ${JSON.stringify(dnt)}, globalPrivacyControl: ${gpc}, userAgent: '' }, configurable: true });
    globalThis.document = { referrer: '', hidden: false }; globalThis.window = globalThis; globalThis.addEventListener = () => {};
    globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 }; globalThis.sessionStorage = globalThis.localStorage;
    const T = await import(${JSON.stringify(tel)});
    console.log(T.telemetryEnabled() ? 1 : 0);`], { encoding: 'utf8' }).trim() === '1';
  check('probe gate: on on the site, off under DNT / GPC (even with ?telemetry=1), ?telemetry=0 and plain localhost',
    enabledFor({ host: 'game.example', search: '' }) && !enabledFor({ host: 'game.example', search: '?telemetry=1', dnt: '1' })
    && !enabledFor({ host: 'game.example', search: '?telemetry=1', gpc: true }) && !enabledFor({ host: 'game.example', search: '?telemetry=0' })
    && !enabledFor({ host: 'localhost', search: '' }) && enabledFor({ host: 'localhost', search: '?telemetry=1' }));
}

let failed = 0;
console.log('\n=== performance telemetry ' + '='.repeat(60));
for (const x of rows) { if (!x.ok) failed++; console.log(`${x.ok ? 'PASS' : 'FAIL'}  ${x.name.padEnd(100)} ${x.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

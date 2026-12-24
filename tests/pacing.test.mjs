// Frame pacing tests (src/app/frame-pacing.js): flight caps per device class and setting, the rates behind the menu /
// loading screen / overlays / parked / in cruise, a regular cadence at 60, 90, 120 and 144 Hz, jittery timestamps, a device that
// cannot reach the cap, and the tablet 60 → 30 fallback. Run: node tests/pacing.test.mjs
// No framework: prints a PASS/FAIL table, exits 1 on failure.
import { readFileSync } from 'node:fs';
import { createFramePacer, flightCap, parseFpsSetting, steadyRate, PACE, FALLBACK_30 } from '../src/app/frame-pacing.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });

/** Run `secs` of rAF callbacks at `hz` (optional jitter in ms, optional per-draw cost that delays the next callback). */
function run(p, { hz = 60, secs = 10, mode = 'flight', jitter = 0, o = {}, cost = 0, t0 = 0 } = {}) {
  let ts = t0, draws = 0, sims = 0, maxGap = 0, lastDraw = null, seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const period = 1000 / hz, gaps = [];
  while (ts < t0 + secs * 1000) {
    p.raf(ts);
    const m = typeof mode === 'function' ? mode(ts) : mode;
    const d = p.decide(ts, m, typeof o === 'function' ? o(ts) : o);
    if (d.sim) sims++;
    if (d.draw) {
      draws++;
      if (lastDraw !== null) { const g = ts - lastDraw; gaps.push(g); maxGap = Math.max(maxGap, g); }
      lastDraw = ts;
      p.drawn(ts, m);
    }
    // next vsync; a slow frame (cost > period) misses refreshes
    let next = ts + period;
    const c = typeof cost === 'function' ? cost(ts) : cost;
    if (d.draw && c > period) next = ts + Math.ceil(c / period) * period;
    ts = next + (jitter ? (rnd() - 0.5) * 2 * jitter : 0);
  }
  gaps.sort((a, b) => a - b);
  return { draws, sims, fps: draws / secs, simFps: sims / secs, maxGap, p50: gaps[Math.floor(gaps.length / 2)], p95: gaps[Math.floor(gaps.length * 0.95)] };
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- settings and caps ----
check('parse: auto / null / garbage → null', parseFpsSetting('auto') === null && parseFpsSetting(null) === null && parseFpsSetting('45') === null);
check('parse: 30 / 60 / 0 (string or number)', parseFpsSetting('30') === 30 && parseFpsSetting(60) === 60 && parseFpsSetting('0') === 0);
check('cap: phone auto 30, tablet auto 60, desktop auto 0', flightCap('phone', null) === 30 && flightCap('tablet', null) === 60 && flightCap('desktop', null) === 0);
check('cap: the setting wins (phone 60, desktop 30, tablet 0)', flightCap('phone', 60) === 60 && flightCap('desktop', 30) === 30 && flightCap('tablet', 0) === 0);

// ---- the lower rate when 60 is not held: a whole part of the display's rate (steadyRate), 60 again when the card's time says so (retry) ----
check('lower rate: 30 at 60 Hz whatever the device made', steadyRate(60, 49) === 30 && steadyRate(60, 31) === 30 && steadyRate(60, 12) === 30);
check('lower rate: 48 / 36 / 30 at 144 Hz, 40 / 30 at 120 Hz, 55 / 41 at 165 Hz, 45 / 30 at 90 Hz', [[144, 50, 48], [144, 49, 36], [144, 38, 36], [144, 35, 30], [120, 45, 40], [120, 41, 30], [165, 57, 55], [165, 45, 41.25], [90, 47, 45], [90, 44, 30]].every(([hz, made, want]) => near(steadyRate(hz, made), want, 0.01)), [[144, 50], [144, 49], [120, 45], [165, 45]].map((x) => steadyRate(...x).toFixed(1)).join(' '));
{
  const p = createFramePacer({ deviceClass: 'integrated' }), menu = run(p, { hz: 144, secs: 1, mode: 'idle' }), a = run(p, { hz: 144, secs: 6, cost: 20, t0: 1000 }), b = run(p, { hz: 144, secs: 10, cost: 20, t0: 7000 });
  check('a card that makes 48 at 144 Hz is not sent to 30: a regular rate above it', menu.draws === 0 && p.stats.locked30 && b.fps > 35 && b.p95 - b.p50 < 1, `${a.fps.toFixed(1)} then ${b.fps.toFixed(1)} fps, gaps p50 ${b.p50.toFixed(1)} p95 ${b.p95.toFixed(1)} ms`);
}
{
  const p = createFramePacer({ deviceClass: 'integrated' }); run(p, { secs: 6, cost: 30 }); const was = p.stats.locked30;
  p.retry(6000, 0); const r = run(p, { secs: 5, cost: 10, t0: 6010 });
  check('retry(ts, 0): 60 at once', was && !p.stats.locked30 && near(r.fps, 60, 1), `${r.fps.toFixed(1)} fps`);
  let at = 11020; while (at < 30000 && !p.stats.locked30) { run(p, { secs: 0.5, cost: 30, t0: at }); at += 510; }
  const again = p.stats.locked30; run(p, { secs: 29, cost: 5, t0: at }); const held = p.stats.locked30; run(p, { secs: 2, cost: 5, t0: at + 29010 });
  check('… and a try that fails does not wait longer than the first time (30 s)', again && held && !p.stats.locked30);
}

// ---- no pixels left to give: 47 frames a second are better than a page held at 30 (it climbed back to full resolution there, for minutes) ----
{
  /** One frame in `n` misses a refresh: 60 · n / (n + 1) a second. */
  const uneven = (deviceClass, atFloor, n) => { const p = createFramePacer({ deviceClass }), drawn = p.drawn; let k = 0; p.drawn = (ts, m) => drawn(ts, m, true, 15, atFloor); run(p, { secs: 3, mode: 'idle' }); const r = run(p, { secs: 20, t0: 3000, cost: () => (k++ % n ? 10 : 20) }); return { fps: r.fps, locked: p.stats.locked30 }; };
  const free = uneven('integrated', true, 4), before = uneven('integrated', false, 4), slower = uneven('integrated', true, 2), tablet = uneven('tablet', true, 4);
  check('48 frames a second at the lowest resolution: not held at 30', !free.locked && near(free.fps, 48, 1.5), `${free.fps.toFixed(1)} fps`);
  check('… with pixels left to give, or on a tablet: the steady 30, as before', before.locked && tablet.locked, `${before.fps.toFixed(1)}, ${tablet.fps.toFixed(1)} fps`);
  check('… 40 at the lowest resolution: the steady 30 as well', slower.locked, `${slower.fps.toFixed(1)} fps`);
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
  check('main.js says so on low and medium only', /pacer\.drawn\([^\n]*\(quality\.id === 'low' \|\| quality\.id === 'medium'\) && resolution\.atFloor\)/.test(main));
}

// ---- a display slower than 60 Hz, or a browser that saves power: the limit is the display, not the device ----
/** A flight on a display of `hz`: every frame takes `busy` ms on the card, known = the card's time is told; returns the rate and the pacer. */
function slowDisplay(hz, busy, { deviceClass = 'integrated', known = true, setting = null, before = null, menu = null } = {}) {
  const p = createFramePacer({ deviceClass, setting }), drawn = p.drawn; p.drawn = (ts, m) => drawn(ts, m, true, known ? busy : 0);
  let t0 = 0; if (before) { run(p, { hz: before, secs: 3, cost: busy }); t0 = 3000; } else if (menu) { run(p, { hz: menu, secs: 3, mode: 'idle' }); t0 = 3000; }
  run(p, { hz, secs: 6, cost: busy, t0 }); const r = run(p, { hz, secs: 20, cost: busy, t0: t0 + 6000 });
  return { p, r, cap: p.cap(t0 + 26000), locked: p.stats.locked30 };
}
for (const [hz, busy, known] of [[48, 8, true], [50, 8, true], [30, 8, true], [48, 15, true], [40, 8, false], [48, 15, false], [50, 8, false]]) {
  const { r, cap, locked } = slowDisplay(hz, busy, { known, menu: hz === 30 ? 30 : null });   // (30: seen in the menu as well)
  check(`${hz} Hz display, ${busy} ms on the card (${known ? 'told' : 'not told'}): every refresh is drawn, no lower rate, the cap is the display's rate (what the resolution is judged against)`, near(r.fps, hz, 0.6) && !locked && near(cap, hz, 0.6), `${r.fps.toFixed(1)} fps, cap ${cap.toFixed(1)}`);
}
{
  const slow = slowDisplay(60, 20), menu = createFramePacer({ deviceClass: 'integrated' });
  check('a slow card is not taken for a slow display: 20 ms at 60 Hz still falls to the steady 30', slow.locked && slow.cap === 30, `cap ${slow.cap}`);
  run(menu, { hz: 144, secs: 2, mode: 'idle' }); const drawn = menu.drawn; let cap = 60; for (let t = 2000; t < 5000; t += 1000 / 48) { menu.raf(t); menu.decide(t, 'flight'); drawn(t, 'flight', true, 12); cap = menu.cap(t); }
  check('… nor every third refresh of a 144 Hz display (48 fps, 12 ms on the card): 60 stays the aim', cap === 60, `cap ${cap}`);
  check('… nor a page that saw 60 before: 20 ms a frame, 48 when they are late one by one', slowDisplay(60, 20, { before: 60 }).cap === 30);
  const g = createFramePacer({ deviceClass: 'integrated' }), gd = g.drawn; g.drawn = (ts, m) => gd(ts, m, true, 8); run(g, { hz: 60, secs: 3, mode: 'idle' }); run(g, { hz: 30, secs: 90, cost: 8, t0: 3000 }); g.retry(93000, 0); run(g, { hz: 30, secs: 2.5, cost: 8, t0: 93033 });
  check('… nor a graphics process that needs 33 ms for every picture, after a menu at 60: 60 stays the aim, or the steady 30 below it', !g.stats.slow, `slow ${g.stats.slow}`);
  check('… and without the card\'s time 30 a second counts as slow, as before (it may be a slow card)', slowDisplay(30, 8, { known: false }).cap === 30 && slowDisplay(30, 8, { known: false }).locked);
}
{
  const { p } = slowDisplay(48, 8), r = run(p, { hz: 60, secs: 6, cost: 8, t0: 26000 });
  check('the laptop is plugged in again (48 → 60 Hz): 60 within a second or two', near(r.fps, 60, 1.5) && p.cap(32000) === 60, `${r.fps.toFixed(1)} fps, cap ${p.cap(32000)}`);
  const mac = createFramePacer({ deviceClass: 'desktop' }); run(mac, { hz: 30, secs: 2, mode: 'idle' }); const m = run(mac, { hz: 30, secs: 4, t0: 2000 });
  check('a Mac that saves power (30 a second, Safari tells no card time): judged against 30, so nothing is given up on high and ultra', near(mac.cap(6000), 30, 0.5) && near(m.fps, 30, 0.6), `cap ${mac.cap(6000).toFixed(1)}`);
  const strong = createFramePacer({ deviceClass: 'desktop' }); run(strong, { secs: 2, mode: 'idle' }); run(strong, { secs: 6, cost: 30, t0: 2000 });
  check('… a strong device whose scene is too heavy at 60 Hz still aims at 60 (cap 0)', strong.cap(8000) === 0, `cap ${strong.cap(8000)}`);
  const d = slowDisplay(48, 8, { deviceClass: 'desktop' }), u = slowDisplay(48, 8, { setting: 30 });
  check('a strong card at 48 Hz: judged against 48; the player\'s own 30 stays 30', near(d.cap, 48, 0.6) && near(d.r.fps, 48, 0.6) && u.cap === 30, `cap ${d.cap.toFixed(1)}, ${u.cap}`);
}

// ---- cadence per display rate ----
for (const hz of [60, 90, 120, 144]) {
  const r = run(createFramePacer({ deviceClass: 'phone' }), { hz });
  check(`phone 30 fps cap at ${hz} Hz: ~30 fps, regular`, near(r.fps, 30, 1) && r.p95 - r.p50 < 1, `${r.fps.toFixed(1)} fps, gaps p50 ${r.p50.toFixed(1)} p95 ${r.p95.toFixed(1)} ms`);
}
{
  const r = run(createFramePacer({ deviceClass: 'phone' }), { hz: 60, jitter: 2 });
  check('phone 30 fps at 60 Hz with ±2 ms timestamp jitter: no dropped cadence', near(r.fps, 30, 0.6) && r.maxGap < 40, `${r.fps.toFixed(1)} fps, max gap ${r.maxGap.toFixed(1)} ms`);
}
{
  const r = run(createFramePacer({ deviceClass: 'desktop' }), { hz: 120 });
  check('desktop auto: every refresh at 120 Hz', near(r.fps, 120, 1), `${r.fps.toFixed(1)} fps`);
}
{
  const r = run(createFramePacer({ deviceClass: 'desktop', setting: 60 }), { hz: 144 });
  check('desktop 60 setting at 144 Hz: ~60 fps (every 2nd / 3rd refresh, never above 60)', r.fps <= 60.5 && r.fps > 57, `${r.fps.toFixed(1)} fps`);
}
{
  const r = run(createFramePacer({ deviceClass: 'phone' }), { hz: 60, cost: 40 });
  check('phone that needs 40 ms per frame: draws on every refresh it gets (~20 fps, no extra skipping)', near(r.fps, 20, 1), `${r.fps.toFixed(1)} fps`);
}
{
  const r = run(createFramePacer({ deviceClass: 'phone', enabled: false }), { hz: 120 });
  check('?pace=0: every refresh (old behaviour)', near(r.fps, 120, 1), `${r.fps.toFixed(1)} fps`);
}

// ---- modes ----
{
  const p = createFramePacer({ deviceClass: 'desktop' });
  const idle = run(p, { mode: 'idle', secs: 3 });
  const hidden = run(p, { mode: 'hidden', secs: 3, t0: 3000 });
  check('menu (idle) and hidden tab: nothing simulated or drawn', idle.draws === 0 && idle.sims === 0 && hidden.draws === 0 && hidden.sims === 0);
  const load = run(p, { mode: 'loading', secs: 5, t0: 6000 });
  check(`loading screen: ${PACE.loading} draws/s, streaming (simulation) every refresh`, near(load.fps, PACE.loading, 0.3) && near(load.simFps, 60, 1), `${load.fps.toFixed(1)} draws/s, ${load.simFps.toFixed(1)} sims/s`);
  const warm = run(p, { mode: 'loading', secs: 2, t0: 11000, o: { warming: true } });
  check('pre-warm (warming = true): no draw', warm.draws === 0);
  const now = run(p, { mode: 'loading', secs: 0.1, t0: 13000, o: { warming: 'render' } });
  check("pre-warm frame (warming = 'render'): drawn at once", now.draws >= 5);
  const cov = run(p, { mode: 'covered', secs: 2, t0: 12000 });
  check(`opaque screen (portrait prompt): nothing drawn, streaming at ${PACE.overlaySim} steps/s`, cov.draws === 0 && near(cov.simFps, PACE.overlaySim, 0.6), `${cov.draws} draws, ${cov.simFps.toFixed(1)} steps/s`);
  const pause = run(p, { mode: 'overlay', secs: 5, t0: 14000 });
  check(`pause / mission card: ${PACE.overlay} draws/s, ${PACE.overlaySim} simulation steps/s`, near(pause.fps, PACE.overlay, 0.3) && near(pause.simFps, PACE.overlaySim, 0.5), `${pause.fps.toFixed(1)} / ${pause.simFps.toFixed(1)}`);
  const drag = run(p, { mode: 'overlay', secs: 2, t0: 19000, o: { interacting: true } });
  check('pause while the player drags the camera: full rate', near(drag.fps, 60, 1), `${drag.fps.toFixed(1)} fps`);
  const map = run(p, { mode: 'map', secs: 5, t0: 21000 });
  check('big map open: the 3D view under it is not drawn, the flight simulates every refresh', PACE.map === 0 && map.draws === 0 && near(map.simFps, 60, 1), `${map.draws} draws, ${map.simFps.toFixed(1)} steps/s`);
  const parked = run(p, { mode: 'parked', secs: 5, t0: 26000 });
  check(`parked, desktop: ${PACE.parked.desktop} fps`, near(parked.fps, PACE.parked.desktop, 0.5), `${parked.fps.toFixed(1)} fps`);
  const mp = run(p, { mode: 'mapPaused', secs: 5, t0: 31000 });
  check(`big map open over a paused flight: nothing drawn, ${PACE.overlaySim} simulation steps/s (streaming, HUD, audio)`, mp.draws === 0 && near(mp.simFps, PACE.overlaySim, 0.5), `${mp.draws} draws, ${mp.simFps.toFixed(1)} steps/s`);
  const mpi = run(p, { mode: 'mapPaused', secs: 2, t0: 36000, o: { interacting: true } });
  check('…while the player drags / zooms the map: the full simulation rate (the map redraws from it), still nothing drawn', mpi.draws === 0 && near(mpi.simFps, 60, 1), `${mpi.draws} draws, ${mpi.simFps.toFixed(1)} steps/s`);
}
{
  const r = run(createFramePacer({ deviceClass: 'phone' }), { mode: 'parked', secs: 5 });
  check(`parked, phone: ${PACE.parked.phone} fps`, near(r.fps, PACE.parked.phone, 0.5), `${r.fps.toFixed(1)} fps`);
  const r2 = run(createFramePacer({ deviceClass: 'desktop', setting: 30 }), { mode: 'parked', secs: 5 });
  check('parked never above the flight cap (desktop at a 30 cap: 30)', near(r2.fps, 30, 0.5), `${r2.fps.toFixed(1)} fps`);
}
// ---- cruise: little moving on screen, no input (phones 20, tablets 30; only on the 'auto' setting) ----
for (const hz of [60, 120]) {
  const r = run(createFramePacer({ deviceClass: 'phone' }), { hz, mode: 'cruise', secs: 5 });
  check(`cruise, phone at ${hz} Hz: ${PACE.cruise.phone} fps, regular`, near(r.fps, PACE.cruise.phone, 0.5) && r.p95 - r.p50 < 1 && near(r.simFps, PACE.cruise.phone, 0.5), `${r.fps.toFixed(1)} fps (${r.simFps.toFixed(1)} sims), gaps p50 ${r.p50.toFixed(1)} p95 ${r.p95.toFixed(1)} ms`);
}
{
  const t = run(createFramePacer({ deviceClass: 'tablet' }), { mode: 'cruise', secs: 5 });
  check(`cruise, tablet: ${PACE.cruise.tablet} fps`, near(t.fps, PACE.cruise.tablet, 0.5), `${t.fps.toFixed(1)} fps`);
  const d = run(createFramePacer({ deviceClass: 'desktop' }), { hz: 120, mode: 'cruise', secs: 3 });
  check('cruise, desktop: no lower rate (every refresh at 120 Hz)', near(d.fps, 120, 1) && !createFramePacer({ deviceClass: 'desktop' }).cruiseFps, `${d.fps.toFixed(1)} fps`);
  const s30 = run(createFramePacer({ deviceClass: 'phone', setting: 30 }), { mode: 'cruise', secs: 3 });
  const s60 = run(createFramePacer({ deviceClass: 'phone', setting: 60 }), { mode: 'cruise', secs: 3 });
  check('cruise with a chosen rate (phone 30 / 60 setting): the chosen rate, no cruise', near(s30.fps, 30, 0.6) && near(s60.fps, 60, 1) && !createFramePacer({ deviceClass: 'phone', setting: 30 }).cruiseFps, `${s30.fps.toFixed(1)} / ${s60.fps.toFixed(1)} fps`);
  check('cruiseFps: phone 20, tablet 30, ?pace=0 none', createFramePacer({ deviceClass: 'phone' }).cruiseFps === 20 && createFramePacer({ deviceClass: 'tablet' }).cruiseFps === 30 && createFramePacer({ deviceClass: 'phone', enabled: false }).cruiseFps === 0);
  // a touch ends the cruise: the next flight frame follows within one flight interval of the last cruise frame
  const p = createFramePacer({ deviceClass: 'phone' });
  run(p, { mode: 'cruise', secs: 2 });
  let ts = 2000, first = null;
  for (let i = 0; i < 6 && first === null; i++, ts += 1000 / 60) { p.raf(ts); if (p.decide(ts, 'flight', {}).draw) first = ts; }
  check('cruise → flight (a touch): drawn within 2 refreshes', first !== null && first - 2000 <= 2 * 1000 / 60 + 0.1, first === null ? 'no draw' : `${(first - 2000).toFixed(1)} ms`);
}

{   // leaving an overlay: the first flight frame comes on the next refresh
  const p = createFramePacer({ deviceClass: 'desktop' });
  run(p, { mode: 'overlay', secs: 2 });
  const r = run(p, { mode: 'flight', secs: 0.05, t0: 2000 });
  check('back from pause: drawn on the very next refresh', r.draws >= 2);
}

{   // a frozen test clock (the timestamp stops advancing): every callback draws, as before pacing
  const p = createFramePacer({ deviceClass: 'phone' });
  run(p, { mode: 'overlay', secs: 1 });
  let draws = 0;
  for (let i = 0; i < 10; i++) { p.raf(5000); if (p.decide(5000, 'overlay', {}).draw) draws++; }
  check('frozen clock (timestamp does not advance): every callback draws', draws >= 9, `${draws}/10`);
}

// ---- tablet: 60, or 30 when 60 is not held ----
{
  const p = createFramePacer({ deviceClass: 'tablet' });
  const fast = run(p, { secs: 10 });
  check('tablet that holds 60: stays at 60', near(fast.fps, 60, 1) && !p.stats.locked30, `${fast.fps.toFixed(1)} fps`);
  const slow = run(p, { secs: 10, cost: 22, t0: 10000 });   // 22 ms per frame → 30 fps at 60 Hz (every 2nd refresh)
  check('tablet that cannot hold 60 (≈30–45 fps): locks to a steady 30', p.stats.locked30 && p.cap(20000) === 30, `${slow.fps.toFixed(1)} fps, cap ${p.cap(20000)}`);
  const later = p.cap(10000 + 3000 + PACE.backoffSecs[0] * 1000 + 2000);
  check(`tablet tries 60 again after ${PACE.backoffSecs[0]} s`, later === 60, `cap ${later}`);
  const h = createFramePacer({ deviceClass: 'tablet' });
  run(h, { secs: 20, cost: (ts) => (Math.floor(ts / 1000) !== Math.floor((ts + 16.7) / 1000) ? 150 : 5) });   // a 150 ms hitch every second
  check('tablet at 60 with a streaming hitch every second: not locked to 30', !h.stats.locked30 && h.cap(20000) === 60);
  const q = createFramePacer({ deviceClass: 'tablet', setting: 60 });
  run(q, { secs: 10, cost: 22 });
  check('tablet with the 60 setting: never locked to 30', !q.stats.locked30 && q.cap(10000) === 60);
}

// ---- weak desktop GPUs (integrated / entry / software): the tablet rule on 'auto' ----
for (const cls of ['integrated', 'entry', 'software']) {
  check(`cap: ${cls} auto 60, its 30 / 0 settings kept`, flightCap(cls, null) === 60 && flightCap(cls, 30) === 30 && flightCap(cls, 0) === 0 && FALLBACK_30.has(cls));
  const p = createFramePacer({ deviceClass: cls });
  const fast = run(p, { hz: 144, secs: 10 });
  check(`${cls} at 144 Hz holding 60: ~60 fps, never above`, fast.fps <= 60.5 && fast.fps > 57 && !p.stats.locked30, `${fast.fps.toFixed(1)} fps`);
  run(p, { hz: 60, secs: 10, cost: 22, t0: 10000 });
  check(`${cls} that cannot hold 60: locks to a steady 30`, p.stats.locked30 && p.cap(20000) === 30, `cap ${p.cap(20000)}`);
}
{ // a settings broadcast that does not change the frame-rate setting (M, H, a volume) keeps the 30 fps lock
  const p = createFramePacer({ deviceClass: 'tablet' });
  run(p, { hz: 60, secs: 10, cost: 22 });
  const locked = p.stats.locked30 && p.cap(10500) === 30;
  p.setSetting(null);
  const kept = p.cap(10600) === 30;
  p.setSetting(60);
  check('tablet 30 fps lock: an unrelated settings broadcast keeps it, a new frame-rate setting ends it', locked && kept && p.cap(10700) === 60, `locked ${locked}, kept ${kept}, after 60: ${p.cap(10700)}`);
}
check('midrange / unknown / desktop: display rate (no cap)', flightCap('midrange', null) === 0 && flightCap('unknown', null) === 0 && flightCap('desktop', null) === 0);

let failed = 0;
console.log('\n=== frame pacing (caps, idle / overlay / parked rates, cadence, tablet fallback) ' + '='.repeat(26));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(86)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

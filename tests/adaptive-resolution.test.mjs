// Dynamic resolution (src/app/adaptive-resolution.js) with the real frame pacer on synthetic GPU-bound devices.
// Run: node tests/adaptive-resolution.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAdaptiveResolution, beforeDrawing, hitched } from '../src/app/adaptive-resolution.js';
import { createFramePacer } from '../src/app/frame-pacing.js';

/** GPU ms of a frame = fixed + perPx × pr²; quantised: the next frame waits for the next refresh. */
function fly({ cls = 'integrated', max = 1, min = Math.max(0.6, max * 0.6), fixed, perPx, cpu = 5, secs = 300, quantised = true, scale = () => 1, lighter = 1, make = createAdaptiveResolution, trial = true, queue = 0, hitchEvery = 0, load = () => 1 }) {
  let menu = 40; const vs = 1000 / 60, pacer = createFramePacer({ deviceClass: cls });
  let changes = 0, t = 1; const stuck = [];
  let cpuSum = 0, longest = 0, k = 0;   // (queue: the main thread stands in its call while the card is more than that behind, as in Safari)
  const res = make({ trial, limits: () => ({ min, max }), apply: () => { changes++; }, onStuck: () => { stuck.push(t / 1000); pacer.retry?.(t); } });
  let last = 0, sim = 0, acc = 0, frames = 0; const bySec = [];
  while (t < secs * 1000) {
    if (menu > 0) { menu--; pacer.raf(t); pacer.decide(t, 'idle'); t += vs; continue; }   // (the display's own rate, before the first heavy frame)
    pacer.raf(t);
    const { draw } = pacer.decide(t, 'flight', {});
    sim += (t - last) / 1000; last = t;
    let next = vs;
    if (draw) {
      const g = (fixed + perPx * res.pixelRatio ** 2) * scale(t / 1000, res) * (stuck.length && t / 1000 > stuck[0] + 3 ? lighter : 1);
      next = Math.max(vs, quantised ? Math.ceil(g / vs - 0.02) * vs : g);
      pacer.drawn(t, 'flight', t > 8000 && !res.trying);
      const work = cpu * load(t / 1000) + (hitchEvery && ++k % hitchEvery === 0 ? 140 : 0), busy = queue && g > 1000 / (pacer.cap(t) || 60) ? Math.max(work, g - queue) : work; if (queue) next = Math.max(next, work); cpuSum += busy; longest = Math.max(longest, busy);
      acc += Math.min(sim, 0.1); sim = 0; frames++;
      if (acc >= (res.window ?? 1)) {
        const cap = pacer.cap(t);
        res.step({ fps: frames / acc, span: acc, cpuMs: cpuSum / frames, target: cap > 0 ? Math.min(cap, 60) : 60, hitch: t < 6000 || hitched(longest, cpuSum / frames, !trial), locked: pacer.stats.locked30 });
        bySec.push({ t: t / 1000, fps: frames / acc, pr: res.pixelRatio, locked: pacer.stats.locked30 });
        acc = 0; frames = 0; cpuSum = 0; longest = 0;
      }
    }
    t += next;
  }
  const tail = bySec.slice(-120), mean = (k) => tail.reduce((s, r) => s + r[k], 0) / tail.length;
  return { changes, bySec, fps: mean('fps'), pr: mean('pr'), debug: res.debug, stuck };
}

export { fly };
// a fast device never changes anything
{ const r = fly({ fixed: 3, perPx: 6 }); assert.equal(r.changes, 0); assert.equal(r.pr, 1); }
// CPU-bound: fewer pixels would not help
{ const r = fly({ cls: 'desktop', fixed: 25, perPx: 5, cpu: 22 }), low = r.bySec.filter((x) => x.pr < 1); assert.equal(r.changes, 2, 'one try and back'); assert.equal(r.pr, 1); assert.ok(low.length <= 2 && low.at(-1).t < 15, `${low.length} s at the smaller size`);
  assert.equal(fly({ cls: 'desktop', fixed: 25, perPx: 5, cpu: 22, trial: false }).changes, 0, '?trial=0: never'); }
// GPU-bound by its pixels: resolution goes down and the rate comes up
{ const r = fly({ cls: 'desktop', max: 1.5, fixed: 4, perPx: 9.4 }); assert.ok(r.pr < 1.4 && r.fps > 50, JSON.stringify([r.pr, r.fps])); }
// not limited by its pixels: the drops are undone, once and for good
{ const r = fly({ cls: 'phone', fixed: 48, perPx: 2 }); assert.equal(r.debug.dropsOff, true); assert.equal(r.pr, 1); assert.equal(r.stuck.length, 1, 'asks for a lighter scene once'); }
// a rise that fails backs off: few changes, a steady rate for nearly the whole flight (before: about 30 changes in 5 min)
for (const [name, o, full] of [['integrated 45 → 60 fps', { fixed: 6.2, perPx: 16 }, 60], ['integrated 25 → 49 fps', { fixed: 9, perPx: 31 }, 30],
  ['phone 24 → 45 fps', { cls: 'phone', fixed: 10, perPx: 31 }, 30], ['desktop at 1.5', { cls: 'desktop', max: 1.5, fixed: 4, perPx: 9.4 }, 60]]) {
  for (const quantised of [true, false]) {
    const r = fly({ ...o, quantised }), late = r.bySec.filter((x) => x.t > 60), dips = late.filter((x) => x.fps < full * 0.8).length;
    assert.ok(r.changes <= 14, `${name}: ${r.changes} resolution changes in 5 min`);
    assert.ok(dips <= late.length * 0.04, `${name}: ${dips} of ${late.length} s below 80 % of ${full} fps`);
  }
}
// 60 fails even at the floor: the page settles on 30 and gets its pixels back
{ const r = fly({ fixed: 9, perPx: 31 }); assert.ok(r.pr > 0.68 && r.fps > 29, JSON.stringify([r.pr, r.fps])); }
// below 30 fps even at the floor: a lighter scene is asked for once, after a while there; never where the pixels were enough
{ const r = fly({ fixed: 38, perPx: 30, quantised: false }); assert.equal(r.stuck.length, 1); assert.ok(r.stuck[0] > 20 && r.stuck[0] < 90, String(r.stuck)); }
{ const r = fly({ fixed: 6.2, perPx: 16 }); assert.equal(r.stuck.length, 0); }
{ const r = fly({ cls: 'desktop', fixed: 3, perPx: 6 }); assert.equal(r.stuck.length, 0); }
// integrated GPUs (60, or 30 when 60 fails): a lighter scene is asked for when 60 failed twice, and 60 is tried again with it
// (before: at 30 for good, half of these devices' live minutes); seconds locked at 30 do not count as "drops bought nothing"
for (const o of [{ fixed: 9, perPx: 31 }, { fixed: 14, perPx: 20 }, { fixed: 18, perPx: 12, quantised: false }]) {
  const r = fly({ ...o, lighter: 0.8, secs: 420 });
  assert.ok(r.stuck.length === 1 && r.stuck[0] > 30 && r.stuck[0] < 60, String(r.stuck));
  assert.ok(r.fps > 54 && !r.debug.dropsOff, JSON.stringify([o, r.fps, r.pr]));
}
// a heavy place passed: full resolution returns
{ const r = fly({ cls: 'desktop', max: 1.5, fixed: 4, perPx: 6, scale: (t) => (t > 30 && t < 60 ? 2 : 1) }); assert.equal(+r.bySec.at(-1).pr.toFixed(2), 1.5); }
// the scene's cost swings around what the device holds (districts and water in turn): the resolution does not follow every swing
for (const [fixed, perPx] of [[9, 3], [8.5, 4]]) {
  const r = fly({ cls: 'desktop', max: 1.25, fixed, perPx, secs: 600, scale: (t) => 1 + 0.27 * Math.sin(t / 40 * 2 * Math.PI) });
  assert.ok(r.changes <= 20, `swinging scene: ${r.changes} resolution changes in 10 min`);
}
// rises that failed in one heavy district: full resolution soon after it, and soon again after a later, short drop
{ const r = fly({ cls: 'desktop', max: 1.5, fixed: 4, perPx: 5.4, secs: 2600, scale: (t) => (t > 30 && t < 900 ? 1.75 : t > 2000 && t < 2010 ? 2.2 : 1) });
  const full = (from) => (r.bySec.find((x) => x.t > from && x.pr > 1.49)?.t ?? Infinity) - from;
  assert.ok(full(900) < 260, `full resolution ${full(900).toFixed()} s after the district (before: 9 minutes)`);
  assert.ok(r.bySec.some((x) => x.t > 2000 && x.pr < 1.3) && full(2010) < 120, `full resolution ${full(2010).toFixed()} s after a short drop`); }
// a preset chosen by the player starts anew: what was judged on the old one does not hold for it
{ let pr = 1, lim = { min: 0.6, max: 1 }; const a = createAdaptiveResolution({ limits: () => lim, apply: (v) => { pr = v; } });
  const run = (n, fps) => { for (let i = 0; i < n; i++) a.step({ fps: typeof fps === 'function' ? fps(pr) : fps, span: 1, cpuMs: 4, target: 60 }); };
  run(60, 40); assert.equal(a.debug.dropsOff, true); lim = { min: 0.9, max: 1.5 }; a.relimit(); assert.equal(a.debug.dropsOff, false);
  run(5, 40); assert.ok(pr < 1, 'pixels are given up again on the new preset'); }
// a lower preset right after a rise: the ratio stays inside its limits
{ let lim = { min: 1.2, max: 2 }, pr; const a = createAdaptiveResolution({ limits: () => lim, apply: (v) => { pr = v; } }), step = (fps) => a.step({ fps, span: 1, cpuMs: 4, target: 60 });
  for (let i = 0; i < 5; i++) step(40);
  const low = a.pixelRatio; for (let i = 0; i < 200 && a.pixelRatio <= low; i++) step(60);
  assert.ok(a.pixelRatio > low); lim = { min: 0.6, max: 1 }; a.relimit(); step(50); assert.ok(pr <= 1, `ratio ${pr} above the new cap`); }
// where the browser tells what a frame takes on the card, that decides. told: the made-up card's time, longer by a quarter while the page is held at 30 (it rests)
{
  const step = (a, o) => a.step({ span: 1, target: 60, ...o }), make = (o = {}) => { const r = { pr: 1 }; r.a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { r.pr = v; }, ...o }); return r; };
  { const r = make(); step(r.a, { fps: 40, cpuMs: 9, cardMs: 20 }); assert.ok(r.pr < 0.9, `20 ms on the card, 9 on the processor: the card is the reason (${r.pr})`); }
  { const r = make(); step(r.a, { fps: 40, cpuMs: 9 }); assert.equal(r.pr, 1, 'where nobody tells: guessed as before'); }
  { const r = make(); step(r.a, { fps: 25, cpuMs: 4, cardMs: 6 }); assert.equal(r.pr, 1, 'the card has time to spare: something else is slow'); }
  { const r = make(); step(r.a, { fps: 40, cpuMs: 21, cardMs: 22 }); assert.equal(r.pr, 1, 'the processor takes as long: fewer pixels win nothing'); }
  { const r = make(); step(r.a, { fps: 40, cpuMs: 5, cardMs: 0 }); assert.equal(r.pr, 1, 'not known yet: wait for it'); }
  { const r = make(); step(r.a, { fps: 28, cpuMs: 5, cardMs: 34 }); assert.ok(r.pr < 0.65, `far too slow: down in one step, before the pacer gives 60 up (${r.pr})`); }
  { const r = make(); for (let i = 0; i < 4; i++) step(r.a, { fps: 55, cpuMs: 5, cardMs: 15.5 }); assert.equal(r.pr, 1); step(r.a, { fps: 55, cpuMs: 5, cardMs: 15.5 }); assert.ok(Math.abs(r.pr - 0.9) < 1e-9, 'just below 60 for five seconds: one small step'); }
  // held at 30: 60 is tried as soon as the card's time says that it fits, with fewer pixels if need be; a try that fails asks for more room
  { let tries = 0; const r = make({ onFits: () => { tries++; } }), at30 = (cardMs, n) => { for (let i = 0; i < n; i++) step(r.a, { fps: 30, cpuMs: 5, cardMs, target: 30, locked: true }); };
    at30(26, 20); assert.equal(tries, 0, 'does not fit'); at30(18.5, 4); assert.equal(tries, 1); assert.ok(r.pr < 1 && r.pr >= 0.6, `with fewer pixels (${r.pr})`);
const first = r.pr; step(r.a, { fps: 45, cpuMs: 5, cardMs: 0 }); at30(17, 19); assert.equal(tries, 1, 'the next try waits longer'); at30(17, 1); assert.equal(tries, 2); assert.ok(r.pr < first - 0.05, `it failed: the next try leaves more room (${first} → ${r.pr})`);
    step(r.a, { fps: 45, cpuMs: 5, cardMs: 0 }); at30(19, 20); assert.equal(tries, 2, 'no pixels left to give: the backoff decides'); }
  // the limit is something nobody measures (the browser's graphics process): the card would fit 60 all the time and every try fails. Before: one every 7 s for good
  { const tries = [], stuck = []; let t = 0, free = 0; const r = make({ onFits: (first) => { tries.push([t, first]); free = 3; }, onStuck: () => stuck.push(t) });
    for (; t < 900; t++) { const locked = free <= 0; free--; step(r.a, { fps: locked ? 30 : 45, cpuMs: 9, cardMs: 7, target: locked ? 30 : 60, locked }); }
    assert.ok(tries.length <= 5 && tries[0][1] && tries.slice(1).every((x) => !x[1]), JSON.stringify(tries)); assert.equal(stuck.length, 1, 'the lighter scene is asked for once'); assert.equal(r.pr, 1, 'no pixels are given up for it');
    for (let i = 0; i < 61; i++) step(r.a, { fps: 60, cpuMs: 9, cardMs: 7 }); const n = tries.length; for (let i = 0; i < 5; i++) step(r.a, { fps: 30, cpuMs: 9, cardMs: 7, target: 30, locked: true });
    assert.ok(tries.length === n + 1 && tries.at(-1)[1], '60 held for a minute: the card is believed again'); }
  // the same, and the player picks a lighter preset that would hold 60: tried at once, not after the waits that the old one earned (before: 116 s)
  { const tries = []; let t = 0, free = 0, stuck = 0; const r = make({ onFits: (first) => { tries.push([t, first]); free = 3; }, onStuck: () => { stuck++; } });
    for (; t < 400; t++) { const locked = free <= 0; free--; step(r.a, { fps: locked ? 30 : 45, cpuMs: 9, cardMs: 7, target: locked ? 30 : 60, locked }); }
    const n = tries.length; r.a.relimit(); free = 0; for (; t < 440; t++) { const locked = free <= 0; free--; step(r.a, { fps: locked ? 30 : 45, cpuMs: 9, cardMs: 7, target: locked ? 30 : 60, locked }); }
    assert.ok(tries.length > n && tries[n][1] && tries[n][0] <= 410, JSON.stringify(tries)); assert.equal(stuck, 2, 'and the lighter scene may be asked for again'); }
  { let tries = 0; const r = make({ onFits: () => { tries++; } }); for (let i = 0; i < 20; i++) step(r.a, { fps: 30, cpuMs: 14, cardMs: 12, target: 30, locked: true }); assert.equal(tries, 0, 'the processor would not hold 60'); }
}
// a rise that costs frames is taken back within half a second and that size is left alone, also where the card's time is not known yet. Before: not judged at all then, and
// tried again after 20, 60, 180 s, always the same size
{
  const flight = (cost, { told = true, secs = 700, place = () => 'a', restMax = 0, up = null } = {}) => {   // (60 as long as the frame fits, half of it from there on: a 60 Hz display)
    let pr = 1, t = 0, known = 0, slow = 0; const ups = [], a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1, restMax }), apply: (v) => { if (v > pr + 0.01) { ups.push([Math.round(t), +v.toFixed(2)]); up?.(ups.length, t); } pr = v; known = 0; } });
    while (t < secs) { const span = a.window ?? 1, ms = cost(pr, t), fps = ms > 16 ? 31 : 60; a.step({ fps, span, cpuMs: 6, cardMs: told ? (known >= 2 ? ms : 0) : null, target: 60, place: place(t) }); t += span; known += span; if (t > 20 && fps < 49) slow += span; }
    return { ups, slow, pr, a };
  };
  const steep = (pr) => (pr > 0.66 ? 19 : 13);   // the user's flight: 0.6 holds, 0.7 falls to 30
  for (const told of [true, false]) {
    const { ups, slow } = flight(steep, { told });
    assert.ok(ups.length >= 2 && ups.length <= 4, `tried ${ups.length} times in 700 s: ${JSON.stringify(ups)}`); assert.ok(slow <= ups.length * 0.5 + 1e-9, `${slow} s at 31 fps for ${ups.length} tries`);
    const gaps = ups.slice(1).map((u, i) => u[0] - ups[i][0]); assert.ok(gaps[0] >= 118 && gaps.every((g, i) => !i || g > gaps[i - 1] * 1.8), `each wait twice as long: ${gaps}`);
  }
  // another scene: the rest ends. The view changes, or the card needs a fifth less
  { const { ups } = flight(steep, { secs: 200, place: (t) => (t > 60 ? 'b' : 'a') }); assert.ok(ups[1][0] > 60 && ups[1][0] < 90, `tried again in the other view: ${JSON.stringify(ups)}`); }
  { const { ups, pr } = flight((p, t) => steep(p) * (t > 60 ? 0.7 : 1), { secs: 200 }); assert.ok(ups[1][0] > 60 && ups[1][0] < 90 && pr === 1, `the scene got lighter: ${JSON.stringify(ups)} ${pr}`); }
  // a size below the one that failed is still tried, the ones above it are not
  { const { a, ups, pr } = flight((p, t) => (p > 0.75 || (t > 40 && t < 46) ? 19 : 12), { secs: 135 }), later = ups.filter((u) => u[0] > 46);
    assert.ok(ups[0][1] > 0.75 && later.length && later.every((u) => u[1] < 0.75) && pr > 0.65, JSON.stringify(ups)); assert.ok(a.debug.rests.length === 1 && a.debug.rests[0][0] > 0.75); a.relimit(); assert.deepEqual(a.debug.rests, [], 'a new preset starts anew'); }
  // a scene that swings: not more climbs than with the old rule (without the longer wait it was half as many again)
  { const swing = (rest) => { let pr = 1, ups = 0; const a = createAdaptiveResolution({ rest, limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { if (v > pr + 0.01) ups++; pr = v; } });
      for (let t = 0; t < 1800;) { const span = a.window, ms = (6 + 12 * pr * pr) * (1 + 0.15 * Math.sin(t / 47 * 2 * Math.PI)); a.step({ fps: ms > 16.7 ? 34 : 60, span, cpuMs: 6, cardMs: ms, target: 60, place: 'a' }); t += span; } return ups; };
    assert.ok(swing(true) <= swing(false), `${swing(true)} climbs in half an hour, ${swing(false)} with the old rule`); }
  // ... and the wait between two rises with it, also after the second failure (175 s before); another view after the first one is no better in chance than 20 s
  for (const fails of [1, 2, 3]) { let from = 0, at = 0; const { ups } = flight((p, t) => (t < at || !at ? steep(p) : 13), { secs: 700, place: (t) => (at && t > at ? 'b' : 'a'), up: (n, t) => { if (n === fails && !at) { at = t + 3; from = n; } } }); assert.ok(ups[from][0] - at < 30, `${fails} failed: tried ${ups[from][0] - at} s after the view changed`); }
  // a size that did not hold 60 may hold 30: it rests for the higher rate only (high stayed at 0.96 of 1.5 for good in a heavy district, 1.19 before)
  { let pr = 1.5, low = 0; const a = createAdaptiveResolution({ limits: () => ({ min: 0.9, max: 1.5 }), apply: (v) => { pr = v; } }), step = (n, o) => { for (let t = 0; t < n; t += a.window) { const ms = 6 + 6 * pr * pr; a.step({ fps: Math.min(o.target, ms > 16 ? 45 : 60), span: a.window, cpuMs: 5, cardMs: ms, place: 'a', ...o }); } };
    step(900, { target: 60 }); assert.ok(a.debug.rests.length && pr < 1.4, JSON.stringify(a.debug)); low = pr; step(240, { target: 30 }); assert.ok(pr > low + 0.05, `held at 30 it gets its pixels back: ${low} ${pr}`); }
  // high and ultra ask again every three minutes (limits' restMax), low and medium after two, four, eight, ten
  { const gaps = (restMax) => { const { ups } = flight(steep, { secs: 1500, restMax }); return ups.slice(1).map((u, i) => u[0] - ups[i][0]); }, high = gaps(180), low = gaps(0); assert.ok(high.slice(1).every((g) => g < 200) && low.at(-1) > 400, `${high} | ${low}`); }
  // one late frame in the half second after a rise (often that of the change itself) is not the size's fault; a rate that stays low is
  { let pr = 1; const a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { pr = v; } }); a.step({ fps: 30, span: 1, cpuMs: 5, cardMs: 30, target: 60 }); const low = pr;
    for (let i = 0; i < 60 && pr === low; i++) a.step({ fps: 60, span: 1, cpuMs: 5, cardMs: 9, target: 60 }); const up = pr; assert.ok(up > low); a.step({ fps: 48, span: 0.5, cpuMs: 5, cardMs: 0, target: 60, gap: 0.09 }); assert.equal(pr, up); a.step({ fps: 48, span: 0.5, cpuMs: 5, cardMs: 0, target: 60, gap: 0.034 }); assert.equal(pr, low); }
  // back and forth between two places (300 m over hills of 60 m: two height bands): what was learnt at each is still known there. Before: forgotten at every change, 41 climbs in 15 minutes instead of a few
  for (const every of [15, 25]) { const { ups, slow } = flight(steep, { secs: 900, place: (t) => (Math.floor(t / every) % 2 ? 'b' : 'a') }); assert.ok(ups.length >= 2 && ups.length <= 8 && slow <= 5, `every ${every} s: ${ups.length} climbs, ${slow} s below 49`); }
  // high and ultra are left alone for a minute at first, as long as they used to be
  { const { ups } = flight(steep, { secs: 200, restMax: 180 }), gap = ups[1][0] - ups[0][0]; assert.ok(gap >= 58 && gap < 75, `asked again after ${gap} s`); }
  // held at 30 frames, two late frames in the half second after a rise (24 frames a second, 83 ms) are chance as well; a rate that stays there is the size's
  { let pr = 1; const a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { pr = v; } }), at30 = (o) => a.step({ fps: 30, span: 1, cpuMs: 5, cardMs: 18, target: 30, ...o }); at30({ fps: 15, cardMs: 60 }); const low = pr; assert.ok(low < 1);
    for (let i = 0; i < 60 && pr === low; i++) at30(); const up = pr; assert.ok(up > low); at30({ fps: 24, span: 0.5, cardMs: 0, gap: 1 / 12 }); assert.equal(pr, up, 'two late frames'); at30({ fps: 24, span: 0.5, cardMs: 0, gap: 0.05 }); assert.equal(pr, low, 'late all the time'); }
  // a size at which every frame is late is given back at once, however long the gaps; the last step up ends at full size, exactly, and nothing climbs from there
  { let pr = 1, secs = 0; const a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { pr = v; } }); a.step({ fps: 30, span: 1, cpuMs: 5, cardMs: 30, target: 60 }); const low = pr;
    for (let i = 0; i < 60 && pr === low; i++) a.step({ fps: 60, span: 1, cpuMs: 5, cardMs: 9, target: 60 }); while (pr > low && secs < 9) { secs += a.window; a.step({ fps: 10, span: a.window, cpuMs: 5, cardMs: 0, target: 60, gap: 0.12 }); } assert.ok(secs <= 1, `${secs} s at 10 fps`); }
  { const { ups, pr, a } = flight((p, t) => (t < 3 ? 40 : 5), { secs: 400 }); assert.ok(pr === 1 && ups.length === 4 && a.debug.rises === 4, `${pr} ${a.debug.rises} ${JSON.stringify(ups)}`); }
  // where nobody tells the card's time, a short burst of work on the main thread is not the card's either (Safari, high: 0.98 of the size before, 0.84 with the first version of this)
  { let pr = 1.5, sum = 0, t = 0; const a = createAdaptiveResolution({ limits: () => ({ min: 0.9, max: 1.5, restMax: 180 }), apply: (v) => { pr = v; } });
    while (t < 900) { const span = a.window, heavy = t > 22 && t < 27, burst = !heavy && t % 17 < 0.4; a.step({ fps: heavy ? 40 : burst ? 48 : 60, span, cpuMs: burst ? 11 : 5, target: 60, place: 'a', gap: 0.03 }); t += span; if (t > 60) sum += pr * span; }
    assert.ok(sum / 840 / 1.5 > 0.95, `${(sum / 840 / 1.5).toFixed(3)} of the size`); }
  // the processor was the reason: the size is not blamed
  { let pr = 1; const a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { pr = v; } }); a.step({ fps: 30, span: 1, cpuMs: 5, cardMs: 30, target: 60 }); const low = pr;
    for (let i = 0; i < 60 && pr === low; i++) a.step({ fps: 60, span: 1, cpuMs: 5, cardMs: 9, target: 60 }); assert.ok(pr > low); const up = pr; a.step({ fps: 40, span: 0.5, cpuMs: 24, cardMs: 0, target: 60 }); assert.equal(pr, up); }
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'); assert.ok(main.includes('if (fpsAcc >= resolution.window)') && /resolution\.step\(\{[^}]*gap: fpsGap, place: cameraRig\.view/.test(main), 'the page hands them over');
  assert.ok(main.includes("restMax: quality.id === 'low' || quality.id === 'medium' ? 0 : 180 })"), 'high and ultra ask for their pixels again as soon as before');
}
// the card's time is not told and the main thread waits for the card (a real iPad 9, Safari 16.1, 1.25: 19.7 fps, 41 ms on the main thread, 33 of them in one bufferSubData;
// at half the size 56 fps and 3.5 ms). Before: "the processor", every pixel kept, 20 fps for good
{
  const ipad = { cls: 'tablet', max: 1.25, fixed: 6.6, perPx: 28.3, cpu: 3.5, queue: 10, quantised: false }, mean = (r, k, from = 30) => { const s = r.bySec.filter((x) => x.t > from); return s.reduce((a, x) => a + x[k], 0) / s.length; };
  { const was = fly({ ...ipad, trial: false }); assert.ok(was.changes === 0 && Math.abs(was.fps - 19.7) < 0.5, `as measured: ${was.fps}`); }
  { const r = fly(ipad), first = r.bySec.find((x) => x.pr < 1.25); assert.ok(first.t < 12 && r.debug.waits === true, JSON.stringify(first)); assert.ok(mean(r, 'fps') > 29 && mean(r, 'pr') > 0.75, `${mean(r, 'fps')} fps at ${mean(r, 'pr')}`); assert.ok(r.bySec.filter((x) => x.t > 30 && x.fps < 24).length <= 3, 'a rise that is too much is given back although the main thread waits again'); }
  { const r = fly({ ...ipad, hitchEvery: 60 }); assert.ok(r.debug.waits === true && mean(r, 'fps') > 27, `a long frame every three seconds does not hide it: ${mean(r, 'fps')} fps`); }
  // the processor really is the reason: two seconds once, not again before the player picks another preset (another load)
  for (const cpu of [41, 30]) { const r = fly({ ...ipad, fixed: 3, perPx: 4, cpu, secs: 900 }), low = r.bySec.filter((x) => x.pr < 1.25); assert.ok(r.changes === 2 && r.pr === 1.25 && low.length <= 2 && r.debug.waits === false, JSON.stringify([cpu, r.changes, r.pr, low.length])); }
  { let pr = 1.25; const a = createAdaptiveResolution({ limits: () => ({ min: 0.75, max: 1.25 }), apply: (v) => { pr = v; } }), run = (n) => { let low = 0; for (let i = 0; i < n; i++) { a.step({ fps: 20, span: 1, cpuMs: 41, target: 60 }); if (pr < 1.25) low++; } return low; }; assert.equal(run(60), 2); assert.equal(pr, 1.25); assert.equal(run(600), 0); a.relimit(); assert.equal(run(60), 2); assert.equal(run(600), 0); }
  // a load that comes and goes looks like a gain when the try begins in its slowest seconds: the old size is looked at again before that is believed
  { let pr = 1.25; const a = createAdaptiveResolution({ limits: () => ({ min: 0.75, max: 1.25 }), apply: (v) => { pr = v; } }), step = (fps, n) => { for (let i = 0; i < n; i++) a.step({ fps, span: 1, cpuMs: 1000 / fps - 2, target: 60 }); };
    step(20, 2); assert.ok(pr === 0.75 && a.trying); step(30, 2); assert.ok(pr === 1.25 && a.trying, 'faster: the old size once more'); step(30, 3); assert.ok(pr === 1.25 && !a.trying && a.debug.waits === false, 'as fast there: the load had changed, not the reason'); }
  { let low = 0, wrong = 0; const N = 60;   // (a load that wanders by a quarter; with the first gain believed: one iPad in five)
    for (let k = 1; k <= N; k++) { let seed = k * 7919; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, g = () => rnd() + rnd() + rnd() + rnd() + rnd() + rnd() - 3, a = [0]; for (let i = 1; i < 200; i++) a.push(a[i - 1] * (1 - 1 / 12) + 0.25 * Math.sqrt(2 / 12) * g() * 1.41);
      const f = fly({ ...ipad, fixed: 3, perPx: 4, cpu: 24 + 20 * rnd(), secs: 120, quantised: true, load: (s) => Math.exp(a[s | 0]) }); if (f.debug.waits === true) wrong++; if (f.bySec.at(-1).pr < 1.25) low++; }
    assert.ok(wrong <= N * 0.07 && low <= N * 0.07, `${wrong} of ${N} took the processor for the card, ${low} stay soft`); }
  // what ends a try early gives the size back: a browser that starts to tell the card's time, a pause or a result's card (the big map does not: it goes on afterwards)
  for (const how of ['told', 'away']) { let pr = 1.25; const a = createAdaptiveResolution({ limits: () => ({ min: 0.75, max: 1.25 }), apply: (v) => { pr = v; } }); for (let i = 0; i < 2; i++) a.step({ fps: 20, span: 1, cpuMs: 41, target: 60 }); assert.equal(pr, 0.75); if (how === 'told') a.step({ fps: 20, span: 1, cpuMs: 41, cardMs: 9, target: 60 }); else a.away(); assert.ok(pr === 1.25 && !a.trying && a.debug.waits === null, how); }
  // a phone, held at 30: nothing is tried while 30 holds however busy the main thread is; a slow card is found, a slow processor keeps its pixels
  { const phone = { cls: 'phone', max: 1, queue: 10, quantised: false }, holds = fly({ ...phone, fixed: 8, perPx: 12, cpu: 20 }), card = fly({ ...phone, fixed: 10, perPx: 35, cpu: 4 }), work = fly({ ...phone, fixed: 8, perPx: 12, cpu: 45 });
    assert.ok(holds.changes === 0 && holds.fps > 29.5); assert.ok(card.debug.waits === true && card.fps > 29 && card.pr > 0.7, `${card.fps} fps at ${card.pr}`); assert.ok(work.changes === 2 && work.pr === 1 && work.debug.waits === false); }
  // a try that can say nothing (another view meanwhile, or a rate that leaves no room for a gain) is taken back and says nothing for good
  { let pr = 1, place = 'a'; const a = createAdaptiveResolution({ limits: () => ({ min: 0.6, max: 1 }), apply: (v) => { pr = v; } }), step = (fps) => a.step({ fps, span: 1, cpuMs: 20, target: 60, place });
    for (let i = 0; i < 2; i++) step(25); assert.ok(pr < 1); place = 'b'; step(50); assert.equal(pr, 1); assert.equal(a.debug.waits, null); for (let i = 0; i < 2; i++) step(25); assert.ok(pr < 1, 'tried again'); }
  assert.ok(hitched(60, 20, true) && hitched(60, 20, false) && hitched(60, 41, true) && !hitched(60, 41, false) && !hitched(45, 5, false));
}
// where the card's time is told (Chrome, Edge) nothing of this happens: the same sizes, window by window
{
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, sizes = (trial, windows) => { const got = [], a = createAdaptiveResolution({ trial, limits: () => ({ min: 0.6, max: 1.25 }), apply: (v) => got.push(v), onStuck: () => got.push('stuck'), onFits: (f) => got.push(f) }); for (const w of windows) { a.step(w); got.push(a.pixelRatio); } return got; };
  for (let run = 0; run < 40; run++) {
    const windows = []; let ms = 5 + rnd() * 30, cpu = 3 + rnd() * 30, locked = false; for (let i = 0; i < 600; i++) { if (rnd() < 0.02) ms = 5 + rnd() * 40; if (rnd() < 0.02) cpu = 3 + rnd() * 40; if (rnd() < 0.01) locked = !locked; const target = locked ? 30 : 60; windows.push({ fps: Math.min(target, 1000 / Math.max(ms, cpu)) * (0.95 + rnd() * 0.05), span: 1, cpuMs: cpu, cardMs: rnd() < 0.05 ? 0 : ms, target, hitch: rnd() < 0.05, locked, place: i % 200 < 100 ? 'a' : 'b' }); }
    assert.deepEqual(sizes(true, windows), sizes(false, windows));
  }
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'); assert.ok(main.includes('hitched(fpsLongest, fpsCpu / fpsFrames, card.known || !trySizes)'), 'and 50 ms is a hitch there, as before');
  assert.match(main, /const trySizes = handheld \? params\.get\('trial'\) !== '0' [^:]*: params\.get\('trial'\) === '1';/, 'phones and tablets only: a computer\'s picture stays as sharp as it was');
  assert.ok(main.includes("> 8000 && !resolution.trying, ") && main.includes("&& !resolution.trying) return 'cruise';") && /\} else \{ fpsAcc = 0; [^}]*resolution\.away\(\); \}/.test(main), 'five seconds of a try: no lock at 30, no cruise; a pause ends it');
}
{ // a new size waits for the next drawing: a canvas that changes its size is empty
  const set = [], size = beforeDrawing((v) => set.push(v)); size.flush(); assert.deepEqual(set, []);
  size.set(0.8); size.set(0.7); assert.deepEqual(set, [], 'not after the frame was drawn'); size.flush(); size.flush(); assert.deepEqual(set, [0.7], 'once, the last one');
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), flush = main.indexOf('canvasSize.flush();'), draw = main.indexOf('renderer.render(scene, camera);', flush);
  assert.ok(flush > 0 && draw > 0 && draw - flush < 900, 'right before the frame is drawn'); assert.equal(main.split('renderer.setPixelRatio(').length, 3, 'at the start and there, nowhere else');
}
console.log('PASS adaptive resolution');

#!/usr/bin/env node
// PERF_BASE=http://127.0.0.1:5195/ node tools/perf/route-fpv.mjs --channel chrome --headed
// Windows dual-GPU: add --high-gpu to request the discrete adapter. The
// actual adapter and compositor are recorded independently for each run.
// Three moving legs bracket a map visit and a view change. Keep the default
// duration to cross the Istanbul terrain allocation around 95–100 seconds.
import { newSilentPage } from '../qa/silent-page.mjs';
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { arg, flag, openGame, save, sleep } from './lib.mjs';

const channel = arg('--channel', 'chromium');
const duration = Number(arg('--seconds', '48'));
const planes = arg('--aircraft', 'a320neo,b737').split(',');
const quality = arg('--quality', 'high');
const headed = flag('--headed');
assert.ok(['chromium', 'chrome', 'msedge'].includes(channel));
assert.ok(Number.isFinite(duration) && duration >= 2 && duration <= 180);
assert.ok(planes.every(id => ['b737', 'a320neo'].includes(id)));
assert.ok(['auto', 'low', 'medium', 'high', 'ultra'].includes(quality));

// Count completed main scene draws, excluding other render targets and
// shadow/asset warm-up passes. No framebuffer reads or synchronous GL
// queries in the frame loop. Use wall time even if the simulation clamps dt.
function watchFlight() {
  const g = window.__game, r = g.renderer, gl = r.getContext(), view = g.view;
  const start = performance.now(), render = r.render;
  const width = r.domElement.width, height = r.domElement.height, preset = g.quality.id;
  // Local builds normally use a different sun and a 70° lens. That can
  // put the lower 737 displays outside the frustum and change their cadence.
  const daylight = g.world.environment.daylight, fov = g.def.id === 'b737' ? 72 : 66;
  if (!daylight) throw Error('daylight mismatch');
  const graphics = gl.getExtension('WEBGL_debug_renderer_info');
  const adapter = gl.getParameter(graphics ? graphics.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const terrain = () => g.world.terrain?.batch?.() || null;
  const position = () => [view.position.x, view.position.z];
  const shots = () => Object.fromEntries(g.displays.map(({ display: d }) => [d.type, d.draws]));
  let leg, intro = true, prev = 0, resumeAt = 0, error = null;
  const round = x => Math.round(x * 100) / 100;
  const summary = { intro: { peak: 0, over100: 0 }, transitions: { peak: 0, over100: 0 } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) error = 'hidden'; });
  r.domElement.addEventListener('webglcontextlost', () => { error = 'context loss'; });
  r.render = function (scene, camera, ...rest) {
    const result = render.call(this, scene, camera, ...rest);
    if (scene !== g.scene || camera !== g.camera || this.getRenderTarget()) return result;
    if (g.halted || view.crashed || g.quality.id !== preset ||
        r.domElement.width !== width || r.domElement.height !== height) error = 'flight or quality changed';
    if (g.navMap?.isOpen) {
      if (leg) error = 'map in measured leg';
      prev = 0;
      return result;
    }
    const now = performance.now();
    if (resumeAt) { summary.mapReturnMs = round(now - resumeAt); resumeAt = 0; }
    if (leg) {
      if (g.cameraRig.view !== 'cockpit' || !g.rig.cockpitReady || !view.autopilot?.on || g.paused) error = 'interrupted';
      if (Math.abs(g.camera.fov - fov) > .05 || !g.world.environment.daylight) error = 'camera or lighting changed';
      if (leg.last) {
        const dt = now - leg.last;
        leg.gaps.push(dt);
        if (dt > 50) leg.slow.push({ at: round(now - start), ms: round(dt) });
      } else leg.first = now;
      leg.last = now;
    } else if (prev) {
      const section = intro ? summary.intro : summary.transitions;
      section.peak = Math.max(section.peak, round(now - prev));
      if (now - prev > 100) section.over100++;
    }
    prev = now;
    return result;
  };
  window.__routePerf = {
    // The game deliberately stops drawing under the map. Exclude that
    // pause even when no render callback ran to reset the last timestamp.
    leavingMap() { prev = 0; resumeAt = performance.now(); },
    begin() {
      intro = false;
      leg = { gaps: [], slow: [], xy: position(), pages: shots(), tiles: terrain() };
    },
    end() {
      const { xy, gaps, first, last, slow, pages, tiles } = leg;
      leg = null;
      if (error || document.hidden || g.paused || g.navMap?.isOpen || gl.isContextLost() || gl.getError())
        throw Error(error || 'invalid flight');
      if (gaps.length < 2) throw Error('no scene draws');
      const dt = last - first;
      const sorted = gaps.slice().sort((a, b) => a - b);
      const p = q => round(sorted[Math.ceil(q * sorted.length) - 1]);
      const [x, z] = position();
      return { frames: gaps.length + 1, elapsedMs: round(dt), fps: round(1000 * gaps.length / dt),
        p50: p(.50), p95: p(.95), p99: p(.99), max: p(1), over33: gaps.filter(t => t > 1000 / 30).length,
        over50: slow.length, over100: gaps.filter(t => t > 100).length, slow, metres: round(Math.hypot(x - xy[0], z - xy[1])),
        panels: [pages, shots()], terrain: [tiles, terrain()] };
    },
    finish() { r.render = render; return { ...summary, error }; },
  };
  return { build: g.build?.commit, width, height, preset, adapter, daylight, fov, antialias: gl.getContextAttributes().antialias };
}

// Only instrument the visit itself, outside the timed legs. The first update
// after open draws the dirty map. These are JS times, not GPU presentation
// times. Later updates also include the cheap steps between 30 Hz redraws.
function watchChart() {
  const map = window.__game.navMap;
  const { open, update, close } = map;
  const cost = [], gaps = [];
  let start, first, previous;
  map.open = function (...args) {
    start = performance.now();
    return open.apply(this, args);
  };
  map.update = function (...args) {
    if (!this.isOpen) return update.apply(this, args);
    const begin = performance.now();
    const out = update.apply(this, args);
    const end = performance.now();
    if (previous == null) first = end - start;
    else gaps.push(end - previous);
    cost.push(end - begin);
    previous = end;
    return out;
  };
  map.close = function (...args) {
    const end = performance.now();
    Object.assign(map, { open, update, close });
    const out = close.apply(this, args);
    const ms = t => Math.round(t * 100) / 100;
    const stats = values => {
      if (!values.length) return null;
      const sorted = values.slice().sort((a, b) => a - b);
      return { avg: ms(values.reduce((a, b) => a + b, 0) / values.length),
        p95: ms(sorted[Math.ceil(.95 * sorted.length) - 1]), max: ms(sorted.at(-1)) };
    };
    window.__routePerf.chart = { firstDrawMs: ms(first), durationMs: ms(end - start), updates: cost.length,
      updateMs: stats(cost), intervalMs: stats(gaps), over50: gaps.filter(gap => gap > 50).length };
    return out;
  };
}

async function gpuStatus(browser) {
  const session = await browser.newBrowserCDPSession();
  try {
    const { gpu } = await session.send('SystemInfo.getInfo');
    const state = gpu.featureStatus || {};
    return { webgl: state.webgl, compositor: state.gpu_compositing, renderer: gpu.auxAttributes?.glRenderer };
  } finally { await session.detach(); }
}

async function fly(aircraft) {
  const args = ['--mute-audio', '--enable-gpu', '--window-size=1920,1080'];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  if (flag('--high-gpu')) args.push('--force_high_performance_gpu');
  const browser = await chromium.launch({ channel, headless: !headed, args });
  try {
    const page = await newSilentPage(browser, { viewport: { width: 1904, height: 985 }, deviceScaleFactor: 1 });
    let errors = 0;
    page.on('pageerror', () => errors++);
    page.on('response', r => { if (r.status() >= 400) errors++; });
    await page.addInitScript(() => localStorage.setItem('gokyuzu.settings',
      JSON.stringify({ assist: true, assistChosen: true, tutorial: false, muted: true, radio: 'off' })));
    const loadSeconds = await openGame(page, { aircraft, spawn: 'TR-AIR-IST', quality, pr: 1,
      extra: '&map=tr&to=ANK&look=cinema&telemetry=0' });
    const info = await page.evaluate(watchFlight);
    assert.deepEqual([info.width, info.height], [1904, 985]);
    if (quality !== 'auto') assert.equal(info.preset, quality);
    const key = async (key, ready) => {
      await page.keyboard.press(key, { delay: 90 });
      await page.waitForFunction(ready, null, { timeout: 90000 });
    };
    const deck = () => window.__game.cameraRig.view === 'cockpit' && window.__game.rig.cockpitReady &&
      window.__game.displays.length && !window.__game.standIn;
    await key('o', () => window.__game.view.autopilot?.on);
    await key('t', deck);
    await sleep(3900);
    const before = await gpuStatus(browser), legs = [];
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.__routePerf.begin());
      await sleep(duration * 1000);
      const part = await page.evaluate(() => window.__routePerf.end());
      assert.ok(part.metres > 20 && part.elapsedMs >= duration * 900, 'incomplete flight');
      legs.push(part);
      if (i === 0) {
        await page.evaluate(watchChart);
        await key('j', () => window.__game.navMap.isOpen);
        await sleep(2030);
        await page.evaluate(() => window.__routePerf.leavingMap());
        await key('j', () => !window.__game.navMap.isOpen && window.__game.view.autopilot?.on);
      } else if (i === 1) {
        await key('t', () => window.__game.cameraRig.view !== 'cockpit');
        await sleep(1800);
        await key('t', deck);
      }
      await sleep(1260);
    }
    const summary = await page.evaluate(() => window.__routePerf.finish());
    const chart = await page.evaluate(() => window.__routePerf.chart);
    const after = await gpuStatus(browser);
    const file = save('route-' + aircraft + '-' + channel + '-' + Date.now() + '.json',
      { aircraft, channel, headed, loadSeconds, duration, version: browser.version(), info, before, after, summary, chart, errors, legs });
    console.log(file, info.adapter, after.compositor);
    console.table(legs.map(({ fps, p95, p99, max, over33, over50, over100 }) => ({ fps, p95, p99, max, over33, over50, over100 })));
    console.log('Map visit (ms)', chart);
    assert.equal(errors, 0);
    assert.equal(summary.error, null);
    assert.ok(Number.isFinite(summary.mapReturnMs));
    assert.ok(Number.isFinite(chart?.firstDrawMs) && chart.intervalMs && chart.durationMs >= 1900, 'missing map visit');
    assert.deepEqual(before, after, 'graphics path changed during the flight');
  } finally { await browser.close(); }
}
for (const plane of planes) await fly(plane);

#!/usr/bin/env node
// What a player does during a flight, each with its worst frames and their causes: the live quality change, the window's size, full screen,
// a hidden tab, gear / flaps / afterburner, flares, every camera, a pass under a bridge, a crash and the new start, a lost WebGL context,
// and ten maps / aircraft one after another in the same tab (load time and memory after each).
//   node tools/perf/events.mjs [--base URL] [--preset high] [--map ist] [--only quality,window,tab,controls,cameras,bridge,crash,context,maps] [--size 1600x900] [--tag name]
// One line per event; <PERF_OUT>/<tag>.json has everything. On Windows run it through win/agent.mjs (PERF_CARD=high|low).
import path from 'node:path';
import { launch, openGame, attach, settle, sleep, arg, save, BASE, OUT } from './lib.mjs';

const base = arg('--base', BASE), preset = arg('--preset', 'high'), map = arg('--map', 'ist'), only = arg('--only', '').split(',').filter(Boolean), [width, height] = arg('--size', '1600x900').split('x').map(Number);
const tag = arg('--tag', `events-${map}-${preset}`), SPAWN = { sf: 'AIR-CITY', ist: 'IST-AIR-BOGAZ', tr: 'TR-AIR-ANK' }, wanted = (k) => !only.length || only.includes(k);
const { browser, context, page, cdp, log } = await launch({ width, height, gl: 'light', heap: true });
const extra = (m) => `&map=${m}&telemetry=0&look=cinema${arg('--extra', '')}`, out = { preset, map, width, height, events: [] };
const facts = () => page.evaluate(() => { const g = window.__game, r = g.renderer; return { quality: g.quality.id, size: [r.domElement.width, r.domElement.height], pr: r.getPixelRatio(), gpuMB: Math.round((g.gpu?.meter?.bytes || 0) / 1048576), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, textures: r.info.memory.textures, geometries: r.info.memory.geometries, programs: r.info.programs.length, crashed: !!g.view?.crashed, view: g.cameraRig.view }; });
async function start(aircraft = 'f16', m = map) {
  const s = await openGame(page, { base, aircraft, spawn: SPAWN[m], quality: preset, pr: 1, extra: extra(m) });
  await page.waitForFunction(() => !window.__game.standIn && !window.__game.upgrade, null, { timeout: 60000, polling: 200 }).catch(() => {});
  await attach(page, { gpu: false, subs: true }); return s;
}
/** Frames from now on for `secs`, while `act` runs: the worst ones and why. */
async function event(name, secs, act) {
  await page.evaluate(() => { window.__t0 = window.__perf.realNow(); window.__perf.wrapPerAircraft?.(); });
  const t = Date.now(); let err = null; try { if (act) await act(); } catch (e) { err = String(e.message || e).slice(0, 200); } await sleep(Math.max(0, secs * 1000 - (Date.now() - t)));
  const r = await page.evaluate(() => {
    const P = window.__perf, F = P.frames.filter((f) => f.t >= window.__t0 && f.dt > 0), s = F.map((f) => f.dt).sort((a, b) => a - b), long = P.longTasks;
    const why = (f) => { const c = []; if (f.linkCount) c.push(`${f.linkCount} programs`); if (f.compileMs > 4) c.push(`compile ${f.compileMs.toFixed(0)} ms`); if (f.upBytes > 1.5e6) c.push(`upload ${(f.upBytes / 1048576).toFixed(1)} MB in ${Object.values(f.up).reduce((a, b) => a + b, 0).toFixed(0)} ms`); if (f.heapDelta < -4e6) c.push(`collection ${(-f.heapDelta / 1048576).toFixed(0)} MB`);
      const u = Object.entries(f.sub).filter(([k, v]) => v > 5 && k !== 'world').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(0)}`); if (u.length) c.push(u.join(' + ')); const o = long.filter((l) => l.t + l.ms > f.t - f.dt && l.t < f.t).reduce((a, l) => a + l.ms, 0); if (o - f.cpu > 10) c.push(`task ${(o - f.cpu).toFixed(0)}`); return c.join(', ') || (f.cpu > 15 ? `script ${f.cpu.toFixed(0)}` : 'waiting for the card or the system'); };
    return { frames: F.length, fps: F.length ? 1000 / (s.reduce((a, b) => a + b, 0) / s.length) : 0, p99: s[Math.floor(s.length * .99)], max: s.at(-1), over33: s.filter((x) => x > 33.4).length, over100: s.filter((x) => x > 100).length, worst: [...F].sort((a, b) => b.dt - a.dt).slice(0, 5).map((f) => [Math.round(f.t - window.__t0), Math.round(f.dt), Math.round(f.cpu), why(f)]) };
  });
  const e = { name, ...r, ...(await facts()), errors: log.errors.splice(0), http: log.http.splice(0), err }; out.events.push(e); save(`${tag}.json`, out);
  console.log(`${name.padEnd(26)} ${r.fps.toFixed(0).padStart(4)} fps  p99 ${(r.p99 || 0).toFixed(0)}  max ${(r.max || 0).toFixed(0)}  >33 ${r.over33}  >100 ${r.over100}  gpu ${e.gpuMB} MB  js ${e.heapMB} MB  ${e.quality} ${e.size.join('x')}  ${r.worst.filter((w) => w[1] > 33).slice(0, 2).map((w) => `[${w[1]} ms at ${w[0]}: ${w[3]}]`).join(' ')}${e.errors.length ? `  ERRORS ${e.errors[0].slice(0, 160)}` : ''}${err ? `  ${err}` : ''}`); return e;
}
const key = async (k, hold = 0) => { await page.keyboard.down(k); await sleep(hold || 60); await page.keyboard.up(k); };
/** Level flight along a line, driven from outside (the flight model stands still). */
const hold = (p) => page.evaluate((p) => { const f = window.__game.flight; f.__step ||= f.step; if (!p) { f.step = f.__step; return; } const a = p.hdg * Math.PI / 180; f.step = f.__step; f.reset({ x: p.x, z: p.z, heading: a, altitude: p.alt, speed: 150 }, window.__game.world); const q = f.quaternion.clone(); let s = 0; f.step = (dt) => { s += p.v * dt; f.position.set(p.x + Math.sin(a) * s, p.alt, p.z - Math.cos(a) * s); f.quaternion.copy(q); f.velocity?.set(Math.sin(a) * p.v, 0, -Math.cos(a) * p.v); }; }, p);
const LINE = { sf: { x: 1800, z: -6000, alt: 400, hdg: 342, v: 130 }, ist: { x: 700, z: 4000, alt: 350, hdg: 20, v: 130 }, tr: { x: 334571, z: 115000, alt: 1250, hdg: 0, v: 130 } }[map];
const window_ = async (bounds) => { const { windowId } = await cdp.send('Browser.getWindowForTarget'); await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }).catch(() => {}); await cdp.send('Browser.setWindowBounds', { windowId, bounds }); };
try {
  if (['quality', 'window', 'tab', 'controls', 'cameras', 'bridge', 'crash', 'context'].some(wanted)) { out.load = await start(); await hold(LINE); await settle(page).catch(() => {}); await event('level flight', 6); }
  if (wanted('quality')) for (const q of ['medium', 'high', 'ultra', 'low', 'high', 'ultra', 'medium', preset]) await event(`quality ${q}`, 6, () => page.evaluate((q) => window.dispatchEvent(new CustomEvent('gokyuzu:quality', { detail: q })), q));
  if (wanted('window')) {
    for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768], [width, height]]) await event(`size ${w}x${h}`, 4, () => page.setViewportSize({ width: w, height: h }));
    if (process.platform === 'win32') { await event('full screen', 4, () => window_({ windowState: 'fullscreen' })); await event('window again', 4, () => window_({ windowState: 'normal' })); await event('minimised 4 s, back', 9, async () => { await window_({ windowState: 'minimized' }); await sleep(4000); await window_({ windowState: 'normal' }); await page.bringToFront(); }); }
  }
  if (wanted('tab')) await event('hidden tab 8 s, back', 13, async () => { const p = await context.newPage(); await p.goto('about:blank'); await p.bringToFront(); await sleep(8000); await p.close(); await page.bringToFront(); });
  if (wanted('controls')) {
    await hold(null); await event('gear down', 4, () => key('KeyG')); await event('flaps', 4, async () => { for (let i = 0; i < 3; i++) { await key('KeyF'); await sleep(400); } }); await event('gear up', 4, () => key('KeyG'));
    await event('afterburner', 6, () => key('KeyX', 4000)); await event('flares', 4, async () => { for (let i = 0; i < 4; i++) { await key('Space'); await sleep(350); } }); await event('speed brake', 3, () => key('KeyK')); await event('big map', 5, () => key('KeyJ')); await event('big map closed', 3, () => key('KeyJ')); await hold(LINE);
  }
  if (wanted('cameras')) { for (const c of ['cockpit', 'wing', 'orbit', 'birdseye', 'flyby', 'tower', 'chase', 'cockpit', 'chase']) await event(`camera ${c}`, 4, () => page.evaluate((c) => { const g = window.__game; g.cameraRig.setMode(c); if (c === 'cockpit' && g.loadCockpit) { const l = g.loadCockpit; g.loadCockpit = null; l(); } }, c)); }
  if (wanted('bridge') && map === 'ist') { await hold({ x: 3300, z: -960, alt: 38, hdg: 50.5, v: 130 }); await settle(page).catch(() => {}); await hold({ x: 3300, z: -960, alt: 38, hdg: 50.5, v: 130 }); await event('under the Bosphorus bridge', 14, async () => { await sleep(11500); await page.screenshot({ path: path.join(OUT, `${tag}-kopru.jpg`), type: 'jpeg', quality: 80 }); }); }
  if (wanted('crash')) {
    await event('crash', 8, () => page.evaluate(() => { const f = window.__game.flight; if (f.__step) f.step = f.__step; f.reset({ x: f.position.x, z: f.position.z, heading: 0, altitude: 420, speed: 180 }, window.__game.world); f.quaternion.multiply(new f.quaternion.constructor().setFromAxisAngle({ x: 1, y: 0, z: 0 }, -0.9)); f.velocity?.set(0, -140, -110); }));
    await page.screenshot({ path: path.join(OUT, `${tag}-kaza.jpg`), type: 'jpeg', quality: 80 }); await event('start again', 6, async () => { await key('KeyR'); await page.click('.gk-flight-confirm .accept'); }); await hold(LINE);
  }
  if (wanted('context')) {   // the game saves the flight and loads itself again
    const t = Date.now(); let back = null; await page.evaluate(() => { window.__old = 1; window.__game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); });
    try { await page.waitForFunction(() => !window.__old && window.__game?.readyAt && window.__game.flight, null, { timeout: 60000, polling: 100 }); back = (Date.now() - t) / 1000; await attach(page, { gpu: false, subs: true }); } catch (e) { back = String(e.message).slice(0, 120); }
    out.context = { back, errors: log.errors.splice(0) }; console.log('context lost, flying again after', back, 's', JSON.stringify(out.context.errors).slice(0, 300)); if (typeof back === 'number') await event('after the lost context', 6); await page.screenshot({ path: path.join(OUT, `${tag}-baglam.jpg`), type: 'jpeg', quality: 80 }).catch(() => {});
  }
  if (wanted('maps')) for (const [i, [a, m]] of [['f16', 'sf'], ['a320neo', 'ist'], ['kaan', 'tr'], ['uh60', 'ist'], ['f22', 'sf'], ['b737', 'tr'], ['f35', 'ist'], ['f4', 'tr'], ['nf5', 'sf'], ['f16', 'ist']].entries()) { const s = await start(a, m); (await event(`${i + 1}. ${a} ${m} (${s.toFixed(1)} s)`, 6)).load = s; }
  save(`${tag}.json`, out);
} finally { await browser.close(); }

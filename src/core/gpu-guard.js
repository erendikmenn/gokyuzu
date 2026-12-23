// Graphics robustness (context loss, GPU memory budget, render failures) for the SF game; wired by src/app/main.js.
//
// What happened before: when a browser runs out of GPU / process memory (iOS / iPadOS Safari first) it drops the
// page's WebGL context. three.js calls preventDefault, so the browser restores it, and three.js then re-creates every
// GPU object from its CPU copy on the next draw — but the city tiles free their vertex arrays after upload and the
// atlases / terrain / GLB images are released too, so every frame threw "null is not an object (evaluating
// 'array.byteLength')" before anything was drawn: the canvas stayed transparent (the page's navy background) while
// the HUD, sound and flight kept running. Restoring in place is not reliable with streamed, CPU-freed content, so:
//   1. context lost (or rendering keeps throwing) → halt, save the flight, short Turkish notice, reload one quality
//      step lower with ?resume=1 into the same flight (src/core/gpu-resume.js); never loops (3 failures in 30 min → the
//      notice offers buttons instead of reloading; with nothing left to lower the same again until then). A context taken while the page is in
//      the background is not a memory failure of this preset (Safari does it when the player switches apps or locks the
//      screen: WebKit bugs 261331, 262628, 263103): the same quality comes back, once the player does. Likewise one taken from
//      the menu, before the game has put anything on the card: a lower preset would not have kept it
//   2. budget monitor: exact WebGL allocations (src/core/gpu-meter.js) above the preset / device budget for a few
//      seconds → step the quality down live before the browser has to kill the context
//   3. texture policy (src/core/gpu-textures.js): downscale oversized GLB textures, drop decoded CPU copies after upload
//   4. `gfx` telemetry on loss / restore / reload / budget step / resume, with a memory snapshot.
import { attachGpuMeter, createInfoMeter } from './gpu-meter.js';
import { createTexturePolicy } from './gpu-textures.js';
import { saveSnapshot, renewSnapshot, markSnapshotClosed, markSnapshotAlive, tabRemembers } from './gpu-resume.js';
import { lowerQuality, setQualityCap, QUALITY } from './quality.js';
import { detectDevice, deviceLabel, gpuLabel, rendererString, softwareRenderAdvice } from './gpu-device.js';
import { trackEvent } from './telemetry.js';
import { createLossContext, createProcessWitness, lossDevice, rememberLoss, recoveredAfter, bucketBack } from './loss-context.js';

const LOSS_KEY = 'gokyuzu.gpuLosses';
const BEHIND_KEY = 'gokyuzu.gpuBehind';   // losses in the background or with nothing loaded, counted apart
const IDLE_MB = 40;   // textures and vertices on the card: the menu has next to none
const LOSS_WINDOW = 30 * 60 * 1000;
const MAX_LOSSES = 3;
const minutes = (m) => m.toFixed(m < 1 ? 2 : 1);   // (the first losses come within seconds)
const SAFE_PR = 0.75;       // last resort below 'low': pixel ratio
const BACK_MS = 6000, LOOK_MS = 200;   // (onceBack)

function losses(key = LOSS_KEY) { try { return (JSON.parse(sessionStorage.getItem(key) || '[]') || []).filter((t) => Date.now() - t < LOSS_WINDOW); } catch { return []; } }
/** Count a graphics failure of this tab (also used by main.js for a tab that died mid-flight); returns the count in 30 min. */
export function noteGpuFailure() { return addLoss(); }
function addLoss(key = LOSS_KEY) { const l = losses(key); l.push(Date.now()); try { sessionStorage.setItem(key, JSON.stringify(l)); } catch { /* ignore */ } return l.length; }

export function shortGpuName(renderer, backend = null) {
  try { return gpuLabel(rendererString(backend ? backend.gl() : renderer.getContext())) || gpuLabel(detectDevice().gpu); } catch { return gpuLabel(detectDevice().gpu); }
}

// ---- notice (Turkish, over everything; the canvas behind it may be empty) ----
let noticeEl = null;
/** Full-screen notice card: `text`, optional `buttons` [[label, fn]], opts { title, steps: [text] (a numbered list) }. */
export function showGpuNotice(text, buttons = [], { title = '', steps = [] } = {}) {
  if (typeof document === 'undefined') return;
  if (!noticeEl) {
    noticeEl = document.createElement('div');
    noticeEl.setAttribute('role', 'alertdialog');
    noticeEl.setAttribute('lang', 'tr');
    noticeEl.style.cssText = 'position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;background:rgba(6,12,20,.72);pointer-events:auto;font:500 16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#e8eef5';
    document.body.append(noticeEl);
  }
  noticeEl.textContent = '';
  const card = document.createElement('div');
  card.style.cssText = 'max-width:min(520px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;padding:22px 24px;border-radius:14px;background:#122033;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 40px rgba(0,0,0,.45);text-align:center';
  if (title) {
    const h = document.createElement('h2');
    h.style.cssText = 'margin:0 0 8px;font-size:19px;font-weight:700';
    h.textContent = title;
    card.append(h);
  }
  const p = document.createElement('p');
  p.style.cssText = 'margin:0';
  p.textContent = text;
  card.append(p);
  if (steps.length) {
    card.style.textAlign = 'left';
    const ol = document.createElement('ol');
    ol.style.cssText = 'margin:12px 0 0;padding-left:22px;font-size:14.5px;line-height:1.5;color:#cfdbe8';
    for (const t of steps) { const li = document.createElement('li'); li.style.margin = '6px 0'; li.textContent = t; ol.append(li); }
    card.append(ol);
  }
  if (buttons.length) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px';
    for (const [label, fn] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'font:inherit;padding:8px 16px;border-radius:9px;border:1px solid rgba(255,255,255,.2);background:#1d3350;color:#fff;cursor:pointer';
      b.addEventListener('click', fn);
      row.append(b);
    }
    card.append(row);
    try { row.firstChild.focus({ preventScroll: true }); } catch { /* ignore */ }   // keyboard: Enter / Space answers it
  }
  noticeEl.append(card);
  noticeEl.style.display = 'flex';
}
export function hideGpuNotice() { if (noticeEl) noticeEl.style.display = 'none'; }

// ---- software renderer notice ----
// Live telemetry (23–26 Sep 2026): 4 % of the Windows sessions drew with the Microsoft Basic Render Driver (WARP: no
// working GPU driver, remote desktop, a virtual machine) at ~10 fps and left after a median of 1 active minute, with
// nothing on screen saying why. They now start on the software caps (src/core/quality.js DEVICE_CAPS.software) and get
// this notice before the menu: what is wrong and how to turn the graphics card on in their browser. Once per tab, again
// after 3 days (localStorage gokyuzu.swNotice); ?swnotice=1 shows it on any device (testing), ?swnotice=0 never.
const SW_KEY = 'gokyuzu.swNotice';
const SW_AGAIN = 3 * 86400000;
export function softwareNotice({ force = null } = {}) {
  if (typeof document === 'undefined' || typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search).get('swnotice');
  if (q === '0') return false;
  const forced = force ?? q === '1';
  let dev = detectDevice();
  if (forced && dev.tier !== 'software') dev = { ...dev, kind: 'desktop', tier: 'software' };
  const advice = softwareRenderAdvice(dev);
  if (!advice) return false;
  if (!forced) {
    try { if (sessionStorage.getItem(SW_KEY)) return false; } catch { /* ignore */ }
    try { const t = Number(localStorage.getItem(SW_KEY)); if (t && Date.now() - t < SW_AGAIN) return false; } catch { /* ignore */ }
  }
  showGpuNotice(advice.text, [['Anladım, devam et', hideGpuNotice]], { title: advice.title, steps: advice.steps });
  try { sessionStorage.setItem(SW_KEY, '1'); localStorage.setItem(SW_KEY, String(Date.now())); } catch { /* private mode */ }
  trackEvent('gfx', { ev: 'sw', gpu: gpuLabel(dev.gpu), dev: deviceLabel(dev) });
  return true;
}

/**
 * createGpuGuard({ renderer, state, getQuality, onHalt, onStepDown })
 *   state        main.js game state (flight, world, cameraRig, choice, navRoute, readyAt …)
 *   getQuality   → the running (resolved) preset
 *   resuming()   → a saved flight is being loaded (not started yet)
 *   phase()      → where the game is, for the statistics (loss-context.js lossPhase)
 *   onHalt()     freeze the simulation + audio (the page is about to reload)
 *   onStepDown(id, reason)  apply the lower preset live (budget monitor); returns true when applied
 *   onInAppFailure(retry)   optional: a social-app webview lost the context — show its own screen and return true
 */
export function createGpuGuard({ renderer, backend = null, state, getQuality, resuming = () => false, phase = () => '', onHalt = () => {}, onStepDown = () => false, onInAppFailure = null }) {
  const canvas = renderer.domElement;
  // (node path on WebGPU: no GL context to wrap; three's allocation counters instead, src/core/gpu-meter.js)
  const gl = backend ? backend.gl() : renderer.getContext();
  const meter = gl ? attachGpuMeter(gl) : createInfoMeter(renderer, !!(getQuality() || {}).antialias);
  const textures = createTexturePolicy(renderer, getQuality, backend);
  const t0 = performance.now();
  const gpuName = shortGpuName(renderer, backend);   // read now: a lost context answers null
  const askedPr = new URLSearchParams(location.search).get('pr');   // (likewise: main.js takes our own out of the address once the flight is on)
  softwareNotice();   // software renderer: why the game is slow and how to turn the graphics card on (before the menu)
  let failing = false, restored = false, renderErrors = 0, lastRenderError = '';
  let acc = 0, snapAcc = 0, sweepAcc = 6, overFor = 0, lastStep = -1e9, budgetReported = false, lastMb = 0, fallingAt = -1e9;
  const budgetOn = new URLSearchParams(location.search).get('gpubudget') !== '0';   // ?gpubudget=0: measure without the monitor

  const before = createLossContext();   // the ten seconds before a loss (telemetry `gfx` wb / wh / wu)
  if (typeof document !== 'undefined' && document.hidden) before.visibility(true);   // (opened out of sight: no event tells)
  if (typeof setInterval === 'function') setInterval(before.beat, 1000)?.unref?.();
  const processDied = createProcessWitness();
  const device = () => { const s = typeof screen === 'undefined' ? {} : screen; return lossDevice({ os: detectDevice().os, ua: navigator.userAgent, screenW: s.width, screenH: s.height }); };
  let backAfter = recoveredAfter();     // seconds from the loss this page recovers from to its start (-1: none)
  let atLoss = null;   // what was resident when the context was lost (the meter restarts at zero then)
  const lost = () => { atLoss = meter.snapshot(); meter.reset(); };
  function memory() {
    const s = atLoss || meter.snapshot();
    const w = state.world;
    const city = w && w.layers ? w.layers.find((l) => l.stats && 'trees' in l.stats) : null;
    const heap = typeof performance !== 'undefined' && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : undefined;
    return {
      ...s, heap,
      tt: w && w.terrain && w.terrain.stats ? w.terrain.stats.textures : undefined,
      cl: city ? city.stats.loaded : undefined,
      rel: Math.round(textures.stats.releasedMB), ds: textures.stats.downscaled,
      info: `${renderer.info.memory.geometries}g/${renderer.info.memory.textures}t`,
    };
  }
  function report(ev, extra = {}) {
    const q = getQuality() || {};
    const m = memory();
    trackEvent('gfx', {
      ev, q: q.id, pr: renderer.getPixelRatio().toFixed(2), gpu: gpuName, dev: deviceLabel(),
      mem: m.gpu, tex: m.tex, buf: m.buf, fb: m.fb, pk: m.peak, nt: m.nt, tt: m.tt, cl: m.cl, heap: m.heap, rel: m.rel,
      vw: state.cameraRig ? (state.cameraRig.view === 'cockpit' ? 'c' : 'e') : '', up: minutes((performance.now() - t0) / 60000),
      ...extra,
    });
  }

  function reloadUrl(nextQ, pr) {
    const q = new URLSearchParams(location.search);
    const c = state.choice;
    if (c) {
      q.set('aircraft', c.aircraftId); q.set('spawn', c.spawnId);
      if (c.map) q.set('map', c.map);   // (the menu's map choice: the spawn's coordinates belong to it)
      const w = state.world;
      const time = w && Number.isFinite(w.time) ? w.time : c.time;
      if (time != null) q.set('time', String(Math.round(time * 100) / 100));
      const wx = (w && w.weather && w.weather.preset) || c.weather;
      if (wx) q.set('weather', wx);
      if (state.night) q.set('night', '1'); else q.delete('night');   // (the menu's "Gece": src/app/main.js state.night)
      if (state.fuelUnlimited) q.set('fuel', 'unlimited'); else q.delete('fuel');   // (the menu's "Sınırsız yakıt")
    }
    q.set('quality', nextQ); q.set('gfx', '1');   // (gfx: ours, main.js takes both out of the address once they have served)
    if (pr) q.set('pr', String(pr)); else q.delete('pr');
    if (state.flight && state.readyAt) q.set('resume', '1'); else if (resuming()) q.set('resume', '1'); else q.delete('resume');   // (lost again while the saved flight was loading: it is still the one to come back to)
    return `${location.pathname}?${q}`;
  }

  /**
   * Calls go once the browser has given the context back: `least` ms from now at the earliest, BACK_MS at the latest. Chromium gives a page
   * that opens before that no WebGL at all for a while. Players' logs, 9 Nov to 23 Dec 2026: 82 of 90 reloads made too early ended at the
   * start gate ("3B grafikler başlatılamadı"), of the 265 made in flight after the return none; it takes nought to three seconds. Only time
   * in front of the player counts: a page out of sight neither waits nor reloads.
   */
  function onceBack(least, go) {
    let seen = 0, last = performance.now();
    const look = () => {
      const now = performance.now();
      if (!document.hidden) seen += Math.min(now - last, 2 * LOOK_MS);   // (a computer that slept comes back with a jump)
      last = now;
      if (document.hidden || seen < least || (contextGone() && seen < BACK_MS)) setTimeout(look, LOOK_MS); else go();
    };
    setTimeout(look, LOOK_MS);
  }
  const contextGone = () => { try { return !!gl && gl.isContextLost(); } catch { return false; } };

  /**
   * The context went while the page was in the background (or, `idle`, in the menu with nothing loaded): reload into the same flight at the same quality, when the
   * player is back (a page loading out of sight would have its new context taken too). Nothing is lowered or remembered.
   * Until then the flight stays the kind a discarded tab resumes (src/core/gpu-resume.js: alive and hidden).
   */
  function comeBack(q, detail, idle) {
    const flying = !!(state.flight && state.readyAt);
    if (flying) saveSnapshot(state, { hidden: true });
    console.warn(`[gpu] lost ${idle ? 'with nothing loaded' : 'in the background'}${detail ? ': ' + detail : ''} → reload at ${q.id} when the page is back`);
    report('lost', { fails: losses().length, next: q.id, e: String(detail).slice(0, 80), snap: flying ? 1 : 0, wl: phase() || undefined, ...device(), ...before.fields() });
    showGpuNotice(idle ? 'Tarayıcı görüntüyü kapattı. Yeniden açılıyor…' : flying ? 'Oyun arka plandayken tarayıcı görüntüyü kapattı. Uçuşa kaldığın yerden dönülüyor…' : 'Oyun arka plandayken tarayıcı görüntüyü kapattı. Yeniden açılıyor…');
    onceBack(700, () => {
      // (its time is now: the resume takes ten minutes, the player may have been away longer)
      if (flying) saveSnapshot(state, { alive: false, reason: 'gpu' }); else if (resuming()) renewSnapshot();
      rememberLoss();   // (likewise: the time until the flight is back, without the time away)
      report('reload', { next: q.id, bk: contextGone() ? 0 : 1 });
      location.replace(reloadUrl(q.id, askedPr));
    });
  }

  /** Graphics failure: save the flight and reload one step lower (or offer buttons when that cannot help). */
  function fail(reason, detail = '') {
    if (failing) return;
    failing = true;
    try { onHalt(); } catch (e) { console.error(e); }
    const q = getQuality() || QUALITY.high;
    const m = memory(), behind = before.behind(), idle = !behind && !state.t0 && !state.readyAt && !resuming() && m.tex + m.buf < IDLE_MB;
    const slow = reason === 'lost' && before.stalled();   // (the card did not answer: this flight goes on one step lower, the device's later ones as before)
    // (the same quality again only where the times can be counted)
    if (reason === 'lost' && (behind || idle) && tabRemembers() && addLoss(BEHIND_KEY) <= MAX_LOSSES) { comeBack(q, detail, idle); return; }
    const n = addLoss();
    const pr = renderer.getPixelRatio();
    let nextQ = lowerQuality(q.id), nextPr = null;
    if (!nextQ) { nextQ = 'low'; nextPr = SAFE_PR; }
    const lower = nextQ !== q.id || pr > SAFE_PR + 0.05;
    // Nothing left to lower is no reason to give up at once: most of these devices lose the picture once and fly on (a quarter of
    // Android's losses ended here, three in four of them the first in half an hour). Where nobody can count, it is.
    const canRetry = n < MAX_LOSSES && (lower || tabRemembers());
    const snap = state.flight && state.readyAt ? saveSnapshot(state, { alive: false, reason: 'gpu' }) : null;
    if (!snap && resuming()) renewSnapshot();   // (it was not started yet: its time is now)
    console.warn(`[gpu] ${reason}${detail ? ': ' + detail : ''} → ${canRetry ? `reload at ${nextQ}${nextPr ? ' pr ' + nextPr : ''}` : 'giving up'} (failure ${n} in 30 min)`);
    report(reason, { fails: n, next: canRetry ? nextQ : '', e: String(detail).slice(0, 80), snap: snap ? 1 : 0, wl: phase() || undefined, ...device(), ...before.fields() });
    rememberLoss();
    // mobile hook (docs/errors/audit.md #2): inside the X / Instagram webview a reload fails the same way — the caller
    // offers the real browser instead (src/ui/touch-gate.js) and keeps the reload as the small "Yeniden dene"
    if (onInAppFailure && onInAppFailure(() => { report('reload', { next: nextQ }); location.replace(reloadUrl(nextQ, nextPr)); })) return;
    if (canRetry) {
      if (!slow) setQualityCap(nextQ);   // later sessions on this device start no higher (cleared when the player raises it)
      showGpuNotice(`${slow ? 'Ekran kartı uzun süre yanıt vermedi' : 'Tarayıcı oyunun görüntüsünü kapattı'}, ${lower ? 'kalite düşürülerek devam ediliyor…' : 'oyun yeniden açılıyor…'}`);
      const url = reloadUrl(nextQ, nextPr);
      onceBack(1400, () => { if (snap || resuming()) renewSnapshot(); report('reload', { next: nextQ, bk: contextGone() ? 0 : 1 }); location.replace(url); });   // (its time is now: the page may have been out of sight for longer than the resume allows)
    } else {
      showGpuNotice(slow ? 'Ekran kartı yine uzun süre yanıt vermedi. Ağır başka program ya da sekme açıksa kapatıp yeniden deneyebilirsin.'
        : 'Tarayıcı oyunun görüntüsünü yine kapattı. Bu cihazda oyun en düşük ayarda da zorlanıyor; tarayıcıdaki diğer sekmeleri kapatıp yeniden deneyebilirsin.', [
        ['Yeniden dene', () => { if (snap || resuming()) renewSnapshot(); location.replace(reloadUrl('low', SAFE_PR)); }],
        ['Menüye dön', () => location.replace(location.pathname)],
      ]);
    }
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();          // (three.js does too) — keeps the page alive; we reload rather than restore in place
    lost();
    fail('lost', e.statusMessage || '');
  }, false);
  // node path: WebGPU device lost / the WebGL2 backend's context lost (three reports both through onDeviceLost; it has
  // no restore path) → the same snapshot-and-reload recovery
  if (backend && backend.isNode) backend.onLost((info) => { lost(); fail('lost', `${info.api}${info.reason ? ' ' + info.reason : ''}${info.message ? ': ' + info.message : ''}`); });
  canvas.addEventListener('webglcontextrestored', () => {
    restored = true;
    report('restored', { gp: processDied(), ...device() });
    if (!failing) fail('restored');   // restored before our handler ran (should not happen): the content is gone anyway
  }, false);

  // flight snapshot lifecycle: normal unload / bfcache → not a crash; back from bfcache → alive again
  // `closing`: once the page is being left, no later event may re-save the flight as alive. During a navigation
  // (e.g. "Ana menü") browsers fire visibilitychange AFTER pagehide; re-saving there made the menu page resume the flight.
  let closing = false;
  addEventListener('pagehide', () => { closing = true; if (!failing) markSnapshotClosed(); });
  // Phones and tablets: a page left by a link or the back button may be kept whole by the browser (core/leave.js: the game's own page
  // changes are not). What it holds on the card goes at once; should the player come back, it starts anew, into the same flight. A mission
  // or a duel could not start again from its middle: that page stays as it is.
  const { kind } = detectDevice(), handheld = kind === 'phone' || kind === 'tablet';
  let emptied = false;
  addEventListener('pagehide', (e) => {
    if (!e.persisted || !handheld || failing || !gl || state.mission) return;
    emptied = failing = true;
    try { onHalt(); } catch (err) { console.error(err); }
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 1; } catch { /* gone already */ }
  });
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    if (!emptied) { closing = false; markSnapshotAlive(); return; }
    if (state.flight && state.readyAt) saveSnapshot(state, { alive: false, reason: 'gpu' });
    if (state.t0) location.replace(reloadUrl((getQuality() || QUALITY.high).id, askedPr)); else location.reload();
  });
  // a flight left in a background tab may be discarded by the browser: keep it resumable for longer
  document.addEventListener('visibilitychange', () => { before.visibility(document.hidden); if (!failing && !closing && state.flight && state.readyAt) saveSnapshot(state, { hidden: document.hidden }); });

  return {
    meter, textures,
    get failing() { return failing; },
    get restored() { return restored; },
    memory, report, fail,
    /** GLTFLoader plugin (downscale + release policy). */
    plugin: textures.plugin,
    /** Per frame (cheap): texture releases, budget monitor, periodic flight snapshot. */
    tick(dt) {
      if (failing) return;
      before.frame(meter.stats.textures + meter.stats.buffers, canvas.width, canvas.height, renderer.getPixelRatio(), (getQuality() || {}).id, renderer.info?.programs?.length);
      if (backAfter >= 0 && state.readyAt) { report('back', { sec: bucketBack(backAfter + (performance.now() - t0) / 1000) }); backAfter = -1; }
      acc += dt; snapAcc += dt;
      if (snapAcc >= 5) { snapAcc = 0; if (!closing && state.flight && state.readyAt && !state.paused) saveSnapshot(state); }
      if (acc < 2) return;
      const span = acc;
      acc = 0;
      // WebKit sometimes drops the context without a webglcontextlost event (its GPU process died): notice it ourselves
      if (gl && gl.isContextLost && gl.isContextLost()) { fail('lost', 'silent'); return; }
      if ((sweepAcc += span) >= 8) { sweepAcc = 0; textures.sweep(state.scene); }
      const q = getQuality();
      if (!q || !state.readyAt || !q.gpuBudgetMB || !budgetOn) return;
      const mb = meter.bytes / 1048576, now = performance.now();
      // after a step down, layers release their content over tens of seconds: judge again only once the meter has
      // stopped falling for 10 s (or 60 s after the step), not while the first step is still taking effect (audit #14:
      // an iPad went high → medium → low within 40 s)
      if (mb < lastMb - 4) fallingAt = now;
      lastMb = mb;
      const settled = now - lastStep > 60000 || (now - lastStep > 20000 && now - fallingAt > 10000);
      overFor = mb > q.gpuBudgetMB && settled ? overFor + span : 0;
      if (overFor >= 6) {
        overFor = 0;
        const next = lowerQuality(q.id);
        if (next && onStepDown(next, 'budget')) {
          lastStep = now;
          report('budget', { from: q.id, next, over: Math.round(mb - q.gpuBudgetMB) });
        } else if (!budgetReported) {
          budgetReported = true;
          report('budget', { next: '', over: Math.round(mb - q.gpuBudgetMB) });
        }
      }
    },
    /** renderer.render threw: a few in a row means nothing is being drawn → same recovery as a context loss. */
    renderFailed(e) {
      // a throw inside the shadow pass leaves the renderer bound to the shadow atlas: every later frame, even one that
      // completes, would draw there instead of the canvas
      try { renderer.setRenderTarget(null); } catch { /* ignore */ }
      renderErrors++;
      lastRenderError = (e && e.message) || String(e);
      if (renderErrors === 1) console.error('[gpu] render failed', e);
      if (renderErrors >= 30) fail('render', lastRenderError);
    },
    renderOk() { renderErrors = 0; },
  };
}

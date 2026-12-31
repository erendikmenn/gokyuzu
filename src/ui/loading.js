// Loading screen: Golden Gate line art drawing itself, progress bar with the current step, rotating tips; on a failed
// download showError() swaps the progress bar for a Turkish message and a "Tekrar dene" button.
import { injectCSS, BASE_CSS } from './styles.js';
import { el, clamp } from './util.js';
import { goldenGateLineSVG } from './art.js';
import { TIPS as KEY_TIPS, TOUCH_TIPS, AIRCRAFT_INFO, AIRPORTS } from './data.js';
import { shared } from './shared.js';
import { spawnLabel } from './menu.js';
import { AIRCRAFT } from '../aircraft/registry.js';
import { touchMode } from './touch-env.js';
import { activeMap } from '../maps/index.js';
import { $t } from '../i18n/index.js';

// The ornaments move in even steps, all of them on the same beat, not at the display's own rate. Each step has the browser put the whole page
// together again, on the card that packs the game's textures at that moment: with a step for every one of a 165 Hz display's frames that took
// an integrated card a third of the start.
export const BEAT = 20;   // (steps a second)
const steps = (s) => `steps(${Math.round(s * BEAT)})`;
/** cubic-bezier(x1, y1, x2, y2) in the steps of `s` seconds, as a CSS linear(). */
export function steppedCurve(x1, y1, x2, y2, s) {
  const n = Math.round(s * BEAT), at = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3, out = [];
  for (let k = 0; k < n; k++) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (at(x1, x2, m) < k / n) lo = m; else hi = m; }
    out.push(`${+at(y1, y2, lo).toFixed(4)} ${+(100 * k / n).toFixed(3)}% ${+(100 * (k + 1) / n).toFixed(3)}%`);
  }
  return `linear(${out.join(', ')}, 1)`;
}
const rise = `animation-timing-function: ${steppedCurve(.2, .8, .2, 1, .8)};`;
const draw = (s) => `animation-duration: ${s}s; animation-timing-function: ${steppedCurve(.45, 0, .2, 1, s)};`;

const CSS = `
.gkl { position: fixed; inset: 0; z-index: 40; overflow: hidden; color: var(--gk-fg); font-family: var(--gk-sans);
  --u: 1; --u1: calc(1px * var(--u)); -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none;
  background:
    radial-gradient(ellipse 60% 45% at 50% 58%, rgba(255, 120, 70, .16), rgba(255, 120, 70, 0) 70%),
    radial-gradient(ellipse 120% 80% at 50% 40%, #13213a 0%, #0a1223 55%, #04080f 100%);
  animation: gkl-in .35s ease both; font-variant-numeric: tabular-nums; }
@keyframes gkl-in { from { opacity: 0; } to { opacity: 1; } }
/* (what lies under a page that covers everything is not painted: before the end it lets the instruments through, by too little to be seen) */
.gkl.gkl-thin { animation: none; opacity: .996; }
.gkl.gkl-out { animation: gkl-out .8s cubic-bezier(.4, 0, .2, 1) forwards; pointer-events: none; }
/* (it only fades: while it also grew by 2 %, all of it was painted again at the new size, by programs of their own, over the flight's first frames) */
@keyframes gkl-out { to { opacity: 0; } }
.gkl-grain { position: absolute; inset: 0; opacity: .06; mix-blend-mode: overlay; pointer-events: none;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"); }
.gkl-fog { position: absolute; left: -20%; right: -20%; top: 50%; height: 22%; pointer-events: none; opacity: .5;
  background: radial-gradient(ellipse 50% 50% at 30% 50%, rgba(220, 200, 210, .10), transparent 70%), radial-gradient(ellipse 40% 45% at 72% 55%, rgba(220, 200, 210, .08), transparent 70%);
  animation: gkl-fog 26s ${steps(26)} infinite alternate; }
@keyframes gkl-fog { from { transform: translateX(-5%); } to { transform: translateX(5%); } }
.gkl-main { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: calc(40 * var(--u1)); }
.gkl-art { width: min(86vw, calc(980 * var(--u1))); aspect-ratio: 1600 / 380; }
.gkl-art svg { width: 100%; height: 100%; overflow: visible; }
.gg-line path { fill: none; stroke-linecap: round; stroke-linejoin: round;
  stroke-dasharray: var(--len, 3000); stroke-dashoffset: var(--len, 3000); animation: gkl-draw 2.6s cubic-bezier(.45, 0, .2, 1) forwards; ${draw(2.6)} }
@keyframes gkl-draw { to { stroke-dashoffset: 0; } }
.gg-line .gg-tower { stroke: #ff8a5c; stroke-width: 1.5; filter: drop-shadow(0 0 6px rgba(255, 110, 60, .55)); }
.gg-line .gg-cable { stroke: #ff9d6c; stroke-width: 1.6; filter: drop-shadow(0 0 5px rgba(255, 110, 60, .5)); animation-delay: .5s; }
.gg-line .gg-deck { stroke: #ffb48f; stroke-width: 1.7; animation-delay: .25s; }
.gg-line .gg-truss { stroke: rgba(255, 170, 130, .55); stroke-width: 1; animation-delay: .35s; }
.gg-line .gg-susp { stroke: rgba(255, 160, 120, .42); stroke-width: .8; animation-delay: .95s; ${draw(2.2)} }
.gg-line .gg-pier { stroke: rgba(255, 170, 130, .7); stroke-width: 1.4; }
.gg-line .gg-hill { stroke: rgba(170, 196, 235, .45); stroke-width: 1.2; ${draw(3.2)} }
.gg-line .gg-far { stroke: rgba(170, 196, 235, .28); }
.gg-line .gg-city { stroke: rgba(170, 196, 235, .35); stroke-width: 1; animation-delay: .8s; }
.gg-line .gg-water { stroke: rgba(150, 190, 240, .22); stroke-width: 1; animation-delay: 1.1s; }
.gg-light { fill: #ffd2b0; opacity: 0; animation: gkl-tw 2.2s ${steps(1.1)} infinite; }
.gg-beacon { fill: #ff3b30; opacity: 0; animation: gkl-beacon 1.6s steps(1, end) 2.4s infinite; filter: drop-shadow(0 0 4px #ff3b30); }
@keyframes gkl-tw { 0%, 100% { opacity: .15; } 50% { opacity: .9; } }
@keyframes gkl-beacon { 0% { opacity: 1; } 31.25% { opacity: .1; } }
.gkl-title { margin-top: calc(26 * var(--u1)); text-align: center; animation: gkl-up .8s .6s cubic-bezier(.2, .8, .2, 1) both; ${rise} }
.gkl-title h1 { margin: 0; font-family: var(--gk-display); font-size: calc(44 * var(--u1)); font-weight: 800; letter-spacing: -.03em;
  background: linear-gradient(180deg, #fff 30%, #ffd9bf 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.gkl-title div { margin-top: calc(6 * var(--u1)); font-size: calc(12.5 * var(--u1)); font-weight: 650; letter-spacing: .38em; text-transform: uppercase; color: rgba(255, 255, 255, .7); }
@keyframes gkl-up { from { opacity: 0; transform: translateY(calc(10 * var(--u1))); } to { opacity: 1; transform: none; } }
.gkl-flight { margin-top: calc(18 * var(--u1)); display: flex; align-items: center; gap: calc(10 * var(--u1)); font-size: calc(13.5 * var(--u1)); color: rgba(226, 236, 250, .82);
  animation: gkl-up .8s .75s cubic-bezier(.2, .8, .2, 1) both; ${rise} }
.gkl-flight b { color: #fff; font-weight: 700; }
.gkl-flight i { width: 4px; height: 4px; border-radius: 50%; background: var(--gk-orange-2); }
.gkl-prog { width: min(78vw, calc(560 * var(--u1))); margin-top: calc(34 * var(--u1)); animation: gkl-up .8s .85s cubic-bezier(.2, .8, .2, 1) both; ${rise} }
.gkl-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; font-size: calc(12.5 * var(--u1)); color: var(--gk-dim); margin-bottom: calc(9 * var(--u1)); }
.gkl-step { font-weight: 600; color: rgba(236, 244, 255, .9); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkl-pct { font-family: var(--gk-mono); font-weight: 600; color: #ffc9a8; }
.gkl-track { position: relative; height: calc(4 * var(--u1)); border-radius: 4px; background: rgba(255, 255, 255, .09); overflow: hidden; }
/* (a layer of its own from beginning to end: when the last transition of a bar without one ends, the browser paints it into the screen below by
   another program, and on Windows the flight that has just begun stood still for 0.2 s while that was compiled) */
.gkl-fill { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); will-change: transform; border-radius: inherit;
  background: linear-gradient(90deg, #ff5d33, #ff9a4a 70%, #ffd08a); box-shadow: 0 0 16px rgba(255, 120, 60, .7); }
.gkl-track::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .28), transparent);
  width: 30%; animation: gkl-scan 1.8s ${steps(1.8)} infinite; }
@keyframes gkl-scan { from { transform: translateX(-100%); } to { transform: translateX(400%); } }
.gkl-tip { position: absolute; left: 0; right: 0; margin: 0 auto; bottom: calc(42 * var(--u1)); width: min(88vw, calc(720 * var(--u1)));
  display: flex; gap: calc(14 * var(--u1)); align-items: flex-start; padding: calc(14 * var(--u1)) calc(18 * var(--u1));
  border-radius: calc(14 * var(--u1)); background: rgba(255, 255, 255, .045); border: 1px solid rgba(255, 255, 255, .08);
  animation: gkl-up .8s 1s cubic-bezier(.2, .8, .2, 1) both; ${rise} }
.gkl-tip-l { flex: 0 0 auto; font-size: calc(10.5 * var(--u1)); font-weight: 800; letter-spacing: .2em; text-transform: uppercase; color: #073026;
  background: var(--gk-teal); padding: calc(3 * var(--u1)) calc(7 * var(--u1)); border-radius: 5px; margin-top: calc(2 * var(--u1)); }
.gkl-tip-t { flex: 1 1 auto; font-size: calc(14.5 * var(--u1)); line-height: 1.5; color: rgba(236, 244, 255, .88); transition: opacity .45s ease, transform .45s ease; text-wrap: pretty; }
.gkl-tip-t.gkl-fade { opacity: 0; transform: translateY(4px); }
.gkl-dots { position: absolute; left: 0; right: 0; bottom: calc(-18 * var(--u1)); display: flex; justify-content: center; gap: 6px; }
.gkl-dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255, 255, 255, .18); transition: background .3s; }
.gkl-dots i.on { background: var(--gk-orange-2); }
.gkl-err { display: none; flex-direction: column; align-items: center; gap: calc(18 * var(--u1)); width: min(86vw, calc(600 * var(--u1)));
  margin-top: calc(30 * var(--u1)); animation: gkl-up .5s cubic-bezier(.2, .8, .2, 1) both; }
.gkl.gkl-failed .gkl-err { display: flex; }
.gkl.gkl-failed .gkl-prog, .gkl.gkl-failed .gkl-tip { display: none; }
.gkl-err-box { display: flex; gap: calc(14 * var(--u1)); align-items: flex-start; padding: calc(16 * var(--u1)) calc(20 * var(--u1));
  border-radius: calc(14 * var(--u1)); background: rgba(255, 77, 79, .09); border: 1px solid rgba(255, 128, 96, .38); }
.gkl-err-box svg { flex: 0 0 auto; width: calc(26 * var(--u1)); height: calc(26 * var(--u1)); margin-top: calc(1 * var(--u1)); }
.gkl-err-msg { font-size: calc(15.5 * var(--u1)); line-height: 1.5; color: rgba(240, 246, 255, .95); text-wrap: pretty; user-select: text; -webkit-user-select: text; }
.gkl-retry { font: 750 calc(16 * var(--u1)) var(--gk-sans); padding: calc(12 * var(--u1)) calc(30 * var(--u1)); border: 0; border-radius: calc(12 * var(--u1));
  cursor: pointer; color: #1c0e06; background: linear-gradient(135deg, #ff5d33 0%, #ff8a45 60%, #ffb257 100%); outline: none;
  box-shadow: 0 12px 30px rgba(255, 96, 50, .36), inset 0 1px 0 rgba(255, 255, 255, .45); transition: transform .2s cubic-bezier(.2, .8, .2, 1), filter .2s, box-shadow .2s; }
.gkl-retry:hover { transform: translateY(-1px); filter: brightness(1.06); }
.gkl-retry:active { transform: translateY(1px) scale(.99); }
.gkl-retry:focus-visible { box-shadow: 0 0 0 2px #fff, 0 0 0 6px rgba(255, 107, 61, .55); }
@media (prefers-reduced-motion: reduce) { .gkl *, .gkl { animation-duration: .001s !important; animation-iteration-count: 1 !important; } }   /* (once: the endless ones flickered) */
/* touch devices */
.gkl-rot { display: none; margin-top: 18px; padding: 8px 14px; border-radius: 12px; font-size: 14px; font-weight: 650; color: var(--gk-teal);
  background: rgba(92, 242, 200, .08); border: 1px solid rgba(92, 242, 200, .3); }
@media (orientation: portrait) and (max-width: 700px) { .gkl.gkl-touch .gkl-rot { display: block; } }
@media (max-height: 500px) {
  .gkl-main { padding: 12px max(16px, env(safe-area-inset-right)) 12px max(16px, env(safe-area-inset-left)); justify-content: flex-start; padding-top: 6vh; }
  .gkl-art { width: min(70vw, 560px); }
  .gkl-title { margin-top: 10px; }
  .gkl-title h1 { font-size: 30px; }
  .gkl-flight { margin-top: 8px; }
  .gkl-prog { margin-top: 16px; }
  .gkl-tip { bottom: max(10px, env(safe-area-inset-bottom)); padding: 9px 14px; }
  .gkl-tip-t { font-size: 13px; }
  .gkl-dots { display: none; }
}
@media (max-width: 560px) { .gkl-tip { bottom: max(24px, env(safe-area-inset-bottom)); } .gkl-tip-t { font-size: 13.5px; } }
`;

/** Default text of showError(): the connection failed while downloading game files. */
export const CONNECTION_ERROR_TEXT = $t('Bağlantı sorunu: oyun dosyaları indirilemedi. İnternet bağlantını kontrol edip tekrar dene.');
const WARN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="#ff8a5c" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 9.5v4.6"/><circle cx="12" cy="17" r=".6" fill="#ff8a5c"/></svg>';

function describeChoice() {
  const c = shared.choice;
  if (c) return { aircraft: c.aircraftName || c.aircraftId, spawn: c.spawnName ? spawnText(c.spawnName) : '' };
  // (from the link: only known aircraft and start points are named, a link's own text is never shown)
  const q = new URLSearchParams(location.search);
  const id = q.get('aircraft');
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const entry = id ? AIRCRAFT.find((a) => a.id === id) : null;
  if (!entry && !own(AIRCRAFT_INFO, id)) return null;
  const sp = q.get('spawn') || '';
  const m = sp.match(/^(K[A-Z]{3}|LT[A-Z]{2})-(\d{2}[LRC]?)$/);
  let spawn = '';
  const start = (activeMap().spawns || []).find((s) => s.id === sp);   // maps hook: another map's start points
  if (start) spawn = spawnText(start.name);
  else if (m && own(AIRPORTS, m[1])) spawn = $t`${AIRPORTS[m[1]].short} · Pist ${m[2]}`;
  else if (/^AIR/.test(sp)) spawn = { 'AIR-GGB': $t('Golden Gate yaklaşımı'), 'AIR-SFO-FINAL': $t('SFO 28L son yaklaşma'), 'AIR-CITY': $t('Şehir merkezi üstü') }[sp] || $t('Havada başlangıç');
  return { aircraft: entry ? entry.name : AIRCRAFT_INFO[id].short, spawn };
}
function spawnText(name) {
  const dot = name.indexOf('·');
  const apt = dot >= 0 ? name.slice(0, dot).trim() : '';
  const l = spawnLabel({ name });
  return apt && apt !== $t('Havada') ? `${apt} · ${l.title}` : l.title;
}

export function createLoadingScreen(container) {
  const TIPS = touchMode() ? TOUCH_TIPS : KEY_TIPS;   // touch hook: tips about the on-screen controls on phones
  injectCSS('base', BASE_CSS);
  injectCSS('loading', CSS);
  const root = el('div', 'gkl', container);
  el('div', 'gkl-fog', root);
  el('div', 'gkl-grain', root);
  const main = el('div', 'gkl-main', root);
  const art = el('div', 'gkl-art', main);
  art.innerHTML = (activeMap().lineSVG || goldenGateLineSVG)();   // maps hook: another map's line art
  // measure path lengths for the draw-on animation
  for (const p of art.querySelectorAll('path')) {
    try { const L = Math.ceil(p.getTotalLength()) + 2; p.style.setProperty('--len', String(L)); } catch { /* not rendered */ }
  }
  for (const l of art.querySelectorAll('.gg-light')) l.style.animationDelay = `${Math.round(parseFloat(l.style.animationDelay || 0) * BEAT) / BEAT}s`;   // (on the beat)
  const title = el('div', 'gkl-title', main);
  el('h1', null, title, 'İrtifa');
  el('div', null, title, activeMap().title);
  const ch = describeChoice();
  if (ch) {
    const fl = el('div', 'gkl-flight', main);
    el('b', null, fl, ch.aircraft);
    if (ch.spawn) { el('i', null, fl); el('span', null, fl, ch.spawn); }
  }
  const prog = el('div', 'gkl-prog', main);
  const row = el('div', 'gkl-row', prog);
  const step = el('div', 'gkl-step', row, $t('Hazırlanıyor…'));
  const pct = el('div', 'gkl-pct', row, '0%');
  const track = el('div', 'gkl-track', prog);
  // (the bar alone: what is inside a progressbar is not read out, the error text and its button among it)
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', $t('Yükleniyor'));
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  const fill = el('div', 'gkl-fill', track);

  // error state (showError): message + retry button in place of the progress bar
  const err = el('div', 'gkl-err', main);
  err.setAttribute('role', 'alert');
  const errBox = el('div', 'gkl-err-box', err);
  errBox.insertAdjacentHTML('beforeend', WARN_ICON);
  const errMsg = el('div', 'gkl-err-msg', errBox, '');
  const retryBtn = el('button', 'gkl-retry', err, $t('Tekrar dene'));
  retryBtn.type = 'button';
  let failed = false, retryHandler = null;
  retryBtn.addEventListener('click', () => {
    if (!failed) return;
    failed = false;
    root.classList.remove('gkl-failed');
    step.textContent = $t('Yeniden deneniyor…');
    const h = retryHandler;
    retryHandler = null;
    h();
  });

  // tips
  const tipBox = el('div', 'gkl-tip', root);
  el('div', 'gkl-tip-l', tipBox, $t('İpucu'));
  const tipText = el('div', 'gkl-tip-t', tipBox, '');
  const dots = el('div', 'gkl-dots', tipBox);
  const N_DOTS = 5;
  const dotEls = Array.from({ length: N_DOTS }, () => el('i', null, dots));
  const order = TIPS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  // put a category-relevant tip first when we know the aircraft
  const qid = new URLSearchParams(location.search).get('aircraft');
  const qEntry = qid ? AIRCRAFT.find((a) => a.id === qid) : null;
  const cat = (shared.choice && shared.choice.category) || (qEntry && qEntry.category);
  const firstKey = cat === 'fighter' ? $t('art yakıcı') : cat === 'helicopter' ? $t('kolektif') : $t('Kalkış');
  const fi = order.findIndex((i) => TIPS[i].includes(firstKey));
  if (fi > 0) [order[0], order[fi]] = [order[fi], order[0]];
  let tipIdx = 0;
  function showTip(i) {
    tipText.textContent = TIPS[order[i % order.length]];
    dotEls.forEach((d, k) => d.classList.toggle('on', k === i % N_DOTS));
  }
  showTip(0);
  const tipTimer = setInterval(() => {
    tipText.classList.add('gkl-fade');
    setTimeout(() => { tipIdx++; showTip(tipIdx); tipText.classList.remove('gkl-fade'); }, 450);
  }, 5200);

  // smooth progress
  let target = 0, shown = 0, raf = 0, hidden = false;
  function tick() {   // (on the ornaments' rate, too: 0.32 a step = what 0.12 a frame was at 60 Hz)
    raf = 0;
    shown += (target - shown) * 0.32;
    if (Math.abs(target - shown) < 0.002) shown = target;
    fill.style.transform = `scaleX(${shown.toFixed(4)})`;
    pct.textContent = `${Math.round(shown * 100)}%`;
    track.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
    if (shown !== target) raf = setTimeout(tick, 1000 / BEAT);
  }
  function layout() {
    const u = clamp(Math.min(window.innerWidth / 1440, window.innerHeight / 900), 0.66, 2.6);
    root.style.setProperty('--u', u.toFixed(4));
  }
  layout();
  window.addEventListener('resize', layout);
  // touch hook: phones held upright are asked to turn to landscape while the world loads
  if (touchMode()) { root.classList.add('gkl-touch'); el('div', 'gkl-rot', main, $t('Uçuş yatay ekranda: telefonu yan çevir')); }

  return {
    /**
     * Show a load failure: `message` (default CONNECTION_ERROR_TEXT) and a "Tekrar dene" button that calls `onRetry`
     * (default: reload the page). The click restores the progress view first, so a retry that loads in place can keep
     * calling setProgress / hide / showError. Returns false if the screen was already hidden.
     */
    showError(message, onRetry) {
      if (hidden) return false;
      failed = true;
      retryHandler = typeof onRetry === 'function' ? onRetry : () => location.reload();
      errMsg.textContent = message || CONNECTION_ERROR_TEXT;
      root.classList.add('gkl-failed');
      setTimeout(() => { if (failed) retryBtn.focus({ preventScroll: true }); }, 60);
      return true;
    },
    setProgress(p, text) {
      if (hidden) return;
      const v = clamp(Number.isFinite(p) ? p : 0, 0, 1);
      target = Math.max(target, v);
      if (text) { const t = String(text).replace(/[.…]+$/, ''); step.textContent = /^(hazır|ready)$/i.test(t) ? t : `${t}…`; }
      if (!raf) raf = setTimeout(tick, 0);
    },
    /** From here on the browser paints what lies under the loading screen (page-rehearsal.js). */
    thin() { root.classList.add('gkl-thin'); },
    hide() {
      if (hidden) return;
      hidden = true;
      target = 1; shown = 1;
      if (raf) { clearTimeout(raf); raf = 0; }
      step.textContent = $t('Hazır');
      fill.style.transition = 'transform .35s ease-out';
      fill.style.transform = 'scaleX(1)';
      pct.textContent = '100%';
      clearInterval(tipTimer);
      window.removeEventListener('resize', layout);
      root.inert = true;   // let the HUD receive taps even while the loader fades
      root.classList.add('gkl-out');
      setTimeout(() => root.remove(), 850);
    },
  };
}

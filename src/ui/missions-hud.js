// In-flight mission UI (CONTRACTS-SF.md §12): the mission strip (goal, timer, next gate: arrow + distance + height),
// a screen-space pointer to the current target, the briefing card and the results screen (stars, score breakdown,
// "Tekrar dene", "Sonraki görev", "Paylaş", "Menü", the optional top-10 of src/net/leaderboard.js). Part of the lazily
// loaded mission chunk (src/missions/runtime.js). Plain glass panels like the rest of the HUD; never over the attitude
// / speed area: desktop — the strip under the info panel (top left); touch — the strip at the top centre between the
// speed and altitude columns (the landing card and the tutorial stack move below it via --gkm-strip-h).
//
//   const ui = createMissionUI(hud, { touch, input, category, paused })   paused(): the pause screen is up (Enter leaves the card alone)
//   ui.setMission(m) · ui.setObjective(o, i, n) · ui.update({ t, limit, objective, phase, s }) (10 Hz)
//   ui.pointer(camera, target, s) (every frame; allocation-free) · ui.flash(text, kind)
//   ui.showBrief(m, { start, menu, again, best }) · ui.showResult(result, { retry, next, nextTitle, menu, share }) · ui.hideCard()
import { injectCSS } from './styles.js';
import { el, keyChips } from './util.js';
import { essentialKeys } from './tutorial-keys.js';
import { shared } from './shared.js';
import { STAR, ARROW, injectPartsCSS, starRow, createPointer, showLeaderboard } from './mission-parts.js';   // (shared with the free-flight panel)
import { AIRCRAFT_SHORT, LEVEL_LABEL, MISSIONS } from '../missions/catalog.js';
import { unbroken, fmtDist, fmtInt, fmtTime, fmtClock, bearing, wrap180, dayLabel, FT } from '../missions/util.js';
import { hoverReadout } from '../missions/objectives.js';
import { ASSIST_MANUAL_NOTE } from './assist-hud.js';   // assisted flight: a mission flown by hand suspends it
import { storedSettings } from '../core/settings.js';
import { $t, LANG } from '../i18n/index.js';

const LONG = 5;   // characters of a status that always stands beside the step's text ("12/12", "%100"); a longer one may need a row of its own

const CSS = `
.gkq { position: absolute; inset: 0; pointer-events: none; font-family: var(--gk-sans); color: var(--gk-fg); -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }

/* strip */
.gkq-strip { position: absolute; left: calc(18px * var(--ps, 1)); top: calc(108px * var(--ps, 1)); width: calc(262px * var(--ps, 1)); box-sizing: border-box;
  padding: calc(8px * var(--ps, 1)) calc(12px * var(--ps, 1)) calc(9px * var(--ps, 1)); border-radius: calc(14px * var(--ps, 1)); display: none; }
.gkq.on .gkq-strip { display: block; }
.gkq-s1 { display: flex; align-items: center; gap: calc(8px * var(--ps, 1)); }
.gkq-tag { font-size: calc(9.5px * var(--ps, 1)); font-weight: 780; letter-spacing: .16em; text-transform: uppercase; color: var(--gk-orange-2); white-space: nowrap; }
.gkq-title { font-size: calc(12px * var(--ps, 1)); font-weight: 650; color: var(--gk-dim); line-height: 1.15; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; min-width: 0; flex: 1 1 auto; }
.gkq-time { margin-left: auto; font: 750 calc(14px * var(--ps, 1)) var(--gk-mono); white-space: nowrap; }
.gkq-time.warn { color: var(--gk-caution); } .gkq-time.hot { color: var(--gk-warn); animation: gkq-blink 1s steps(1, end) infinite; }
@keyframes gkq-blink { 50% { opacity: .45; } }
.gkq-s2 { display: flex; align-items: baseline; gap: calc(8px * var(--ps, 1)); margin-top: calc(4px * var(--ps, 1)); }
.gkq-obj { font-size: calc(15px * var(--ps, 1)); font-weight: 750; letter-spacing: -.01em; line-height: 1.2; min-width: 0; flex: 1 1 auto; }
.gkq-prog { font: 700 calc(12.5px * var(--ps, 1)) var(--gk-mono); color: var(--gk-teal); white-space: nowrap; }
/* a long status that finds no room beside the step's text goes below it, on a row of its own */
.gkq-s2.long { flex-wrap: wrap; row-gap: calc(2px * var(--ps, 1)); } .gkq-s2.own .gkq-prog { flex: 1 0 100%; white-space: normal; }
.gkq-s3 { display: none; align-items: center; gap: calc(10px * var(--ps, 1)); margin-top: calc(5px * var(--ps, 1)); font: 650 calc(12.5px * var(--ps, 1)) var(--gk-mono); color: rgba(226, 236, 250, .86); }
.gkq-s3.on { display: flex; }
.gkq-s3 svg { width: calc(18px * var(--ps, 1)); height: calc(18px * var(--ps, 1)); fill: var(--gk-orange-2); flex: 0 0 auto; transition: transform .12s linear; }
.gkq-dv.up { color: #9fe0ff; } .gkq-dv.down { color: #ffd08a; }
.gkq-dv.ok { color: #8fe3a0; } .gkq-dv.warn { color: #ffc46b; }
/* a hover's readout has a row of its own (the narrow strip of the computer): the words that come and go move nothing */
html:not(.gk-touch) .gkq-s3.hov { flex-wrap: wrap; row-gap: calc(2px * var(--ps, 1)); } html:not(.gk-touch) .gkq-s3.hov .gkq-dv { flex: 1 0 100%; }
.gkq-s3.hov .gkq-dv { white-space: nowrap; letter-spacing: -.02em; }
.gkq-steps { display: flex; gap: 3px; margin-top: calc(6px * var(--ps, 1)); }
.gkq-steps i { flex: 1 1 0; height: 3px; border-radius: 2px; background: rgba(255, 255, 255, .14); }
.gkq-steps i.done { background: var(--gk-teal); } .gkq-steps i.cur { background: rgba(255, 162, 74, .8); }

/* briefing / results */
.gkq-back { position: absolute; inset: 0; z-index: 4; display: none; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box;
  background: radial-gradient(ellipse at center, rgba(4, 10, 18, .25), rgba(2, 6, 12, .6)); pointer-events: auto; }
.gkq-back.on { display: flex; animation: gkq-fade .25s ease both; }
html.gkq-silent .gkt-hint, html.gkq-end :is(.gkh-warn, .gkt-hint) { display: none; }
/* near a monument a warning is still written, small and white, without a frame and without blinking: whoever is about to fall must know */
html.gkq-silent :is(.gkh-w, .gkh-terrain) { padding: 0; border: 0; color: #fff; background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; animation: none; text-shadow: 0 1px 4px rgba(0, 0, 0, .85); }
html.gkq-silent :is(.gkh-w b, .gkh-terrain) { font-size: max(12px, calc(13px * var(--s))); font-weight: 650; letter-spacing: .06em; padding-left: 0; }
html.gkq-silent .gkh-w small { font-size: max(11px, calc(11px * var(--s))); color: rgba(255, 255, 255, .9); }
/* on the whole of a commemorative flight a warning's word comes when it lasts half a second, and does not blink (a helicopter's rotor asks for it for a moment now and then) */
html.gkq-tribute .gkh-w.on { animation: gkq-held .5s step-end; }
@keyframes gkq-held { from { visibility: hidden; } to { visibility: visible; } }
/* a commemorative flight: no crash card (the screen goes dark), no tips */
html.gkq-tribute :is(.gkh-crash, .gkh-ccard, .gkt-hint, .gka-call) { display: none; }
@keyframes gkq-fade { from { opacity: 0; } to { opacity: 1; } }
.gkq-card { position: relative; width: min(560px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box; padding: 20px 24px 18px; border-radius: 18px;
  scrollbar-width: thin; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; animation: gkq-in .35s cubic-bezier(.2, .9, .3, 1.15) both; }
@keyframes gkq-in { from { opacity: 0; transform: translateY(10px) scale(.97); } to { opacity: 1; transform: none; } }
/* without the backdrop blur (phones) the glass let the mission strip's text show through the score and the title */
html.gk-noblur .gkq-card { background: linear-gradient(180deg, rgb(14, 23, 38), rgb(6, 11, 20)); }
.gkq-kick { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; font-size: 11px; font-weight: 750; letter-spacing: .14em; text-transform: uppercase; color: var(--gk-dim); }
.gkq-kick b { color: var(--gk-orange-2); font-weight: 800; }
.gkq-kick b.daily { color: #04140f; background: var(--gk-teal); padding: 2px 7px; border-radius: 5px; letter-spacing: .1em; }
.gkq-card h2 { margin: 6px 0 6px; font-size: 27px; line-height: 1.12; font-weight: 800; letter-spacing: -.02em; }
.gkq-brief { margin: 0; font-size: 14.5px; line-height: 1.5; color: rgba(226, 236, 250, .86); text-wrap: pretty; }
.gkq-goal { margin-top: 10px; padding: 9px 12px; border-radius: 11px; background: rgba(255, 162, 74, .1); border: 1px solid rgba(255, 162, 74, .3);
  font-size: 14px; font-weight: 650; line-height: 1.35; }
.gkq-goal span { display: block; font-size: 10px; font-weight: 800; letter-spacing: .16em; color: var(--gk-orange-2); margin-bottom: 2px; }
.gkq-note { margin-top: 6px; font-size: 12.5px; color: var(--gk-teal); font-weight: 650; }
.gkq-crit { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; font-size: 12.5px; color: var(--gk-dim); }
.gkq-crit span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.gkq-crit svg { width: 12px; height: 12px; fill: #ffc94a; }
.gkq-keys { display: grid; grid-template-columns: repeat(3, auto); justify-content: space-between; gap: 7px 12px; margin-top: 12px; padding-top: 11px; border-top: 1px solid rgba(255, 255, 255, .08); }
.gkq-keys div { display: flex; align-items: center; gap: 7px; font-size: 12px; color: rgba(226, 236, 250, .8); min-width: 0; }
.gkq-keys div > span:last-child { min-width: 0; line-height: 1.25; }
.gkq-keys .gk-keys { flex: 0 0 auto; }
.gkq-keys .gk-keys kbd { font-size: 11.5px; padding: 2px 6px; }
.gkq-best { margin-top: 10px; font-size: 12.5px; color: var(--gk-dim); }
.gkq-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.gkq-btn.ghost { margin-left: auto; }
.gkq-res-h { display: flex; align-items: center; gap: 18px; margin-top: 12px; }
.gkq-reason { margin-top: 10px; font-size: 15px; font-weight: 650; color: #ffb4b4; }
.gkq-rows { margin-top: 12px; }
/* touch */
html.gk-touch .gkq-strip { left: 50%; top: calc(var(--gkx-top, 60px) + var(--gkm-cs-h, 0px)); transform: translateX(-50%); width: min(400px, var(--gkx-top-w, 400px), 2 * var(--fma-right, 200px));
  padding: 5px 10px 6px; border-radius: 12px; }
html.gk-touch .gkq-title { display: none; }
html.gk-touch .gkq-s2 { margin-top: 2px; }
html.gk-touch .gkq-obj { font-size: 13.5px; }
html.gk-touch .gkq-s3 { margin-top: 2px; }
/* in the cockpit (and the tower and fly-by views) the HUD's row of speed, altitude and heading comes first (--gkm-cs-h); on a low screen this strip
   then saves the row of its name */
html.gk-touch.gk-mis .gkh-strip { width: max-content; max-width: calc(100vw - 16px); }
html.gk-touch.gk-mis .gkh-st i { white-space: nowrap; }
@media (max-height: 520px) {
  html.gk-touch .gkh.gkm-cs .gkq-tag { display: none; }
  html.gk-touch .gkh.gkm-cs .gkq-s1 { position: absolute; right: 10px; top: 6px; }
  html.gk-touch .gkh.gkm-cs .gkq-s2 { margin-top: 0; padding-right: 56px; }
}
/* the route's row of the HUD lies where this strip stands: where the glass has no blur (Android) its words ran through the step's */
html.gk-touch.gk-mis .gkh.gkh-touch-fma .gkh-fma { visibility: hidden; }
/* Below the strip, one under the other, each by the height of those above it: on an upright tablet the autopilot's row (--gkm-fma-h), the red warnings (--gkm-warn-h), the hint (--gk-top-stack, in the
   cockpit --gk-side-stack: src/ui/tutorial.js), the landing score (--gk-land-h: src/ui/landing.js), the mission's own words. They lay on each other. */
html.gk-touch.gk-mis .gkh { --gkm-y0: calc(var(--gkx-top, 60px) + var(--gkm-cs-h, 0px) + var(--gkm-strip-h, 0px)); --gkm-y1: calc(var(--gkm-y0) + var(--gkm-ap-h, 0px)); --gkm-y2: calc(var(--gkm-y1) + var(--gkm-warn-h, 0px));
  --gkm-y3: calc(var(--gkm-y2) + var(--gk-top-stack, 0px) + var(--gk-side-stack, 0px)); }
html.gk-touch.gk-mis .gkh .gkh-warn { top: var(--gkm-y1) !important; translate: none; }
html.gk-touch.gk-mis .gkh .gkt .gkt-stack { top: var(--gkm-y2) !important; }
html.gk-touch.gk-mis .gkh .gkls-card { top: var(--gkm-y3); }
html.gk-touch.gk-mis .gkh .gkh-toast { top: calc(var(--gkm-y3) + var(--gk-land-h, 0px)) !important; translate: none; }
/* a low screen in the cockpit has no room for all of it in one column: the score stands beside the hint, the mission's words under both */
@media (max-height: 520px) {
  html.gk-touch.gk-mis .gkh.gkm-cs:has(.gkls-card.on) .gkt-hint { max-width: 268px; }
  html.gk-touch.gk-mis .gkh.gkm-cs .gkls-card { top: var(--gkm-y2); width: 240px; left: calc(50% + var(--gkx-top-w, 560px) / 2 - 120px); }
  html.gk-touch.gk-mis .gkh.gkm-cs .gkh-toast { top: calc(var(--gkm-y2) + max(var(--gk-top-stack, 0px) + var(--gk-side-stack, 0px), var(--gk-land-h, 0px))) !important; }
}
/* the strip says where to and how far: no route line under it, and the autopilot's words stand below it */
html.gk-touch.gk-mis .gkh-fma .nav, html.gk-touch.gk-mis .gkh-fma:has(> .nav:first-child) { display: none; }
html.gk-touch.gk-mis .gkh:not(.gkh-touch-fma) { --gkm-ap-h: var(--gkm-fma-h, 0px); } html.gk-touch.gk-mis .gkh:not(.gkh-touch-fma) .gkh-fma { top: var(--gkm-y0) !important; }
html.gk-touch .gkq-keys { grid-template-columns: repeat(2, minmax(0, 1fr)); }
html.gk-mis .gkh-ccard small, html.gk-mis .gkh-ccard > i { display: none; }   /* missions: no automatic restart after a crash */
@media (max-height: 520px) {
  .gkq-back { padding: 8px; }
  .gkq-card { padding: 12px 16px 12px; border-radius: 14px; }
  .gkq-card h2 { font-size: 21px; margin: 3px 0 4px; }
  .gkq-brief { font-size: 13px; line-height: 1.4; }
  .gkq-goal { margin-top: 7px; padding: 6px 10px; font-size: 13px; }
  .gkq-keys { margin-top: 8px; padding-top: 7px; gap: 5px 14px; }
  /* a long brief scrolls; its buttons stay in sight */
  .gkq-btns { margin: 8px -16px -12px; padding: 8px 16px 12px; position: sticky; bottom: -12px; background: rgb(8, 14, 25); }
  .gkq-btn { min-height: 40px; padding: 8px 14px; font-size: 14px; }
  .gkq-res-h { margin-top: 6px; } .gkq-big svg { width: 30px; height: 30px; } .gkq-score { font-size: 24px; }
  .gkq-rows { margin-top: 6px; } .gkq-row { padding: 3px 0; font-size: 12.5px; }
  .gkq-card.again .gkq-keys, .gkq-card.again .gkq-brief { display: none; }
}
.gkq-fade { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; font-size: 18px; font-weight: 600; text-align: center; color: rgba(255, 255, 255, .85); background: #000; opacity: 0; visibility: hidden; transition: opacity .9s, visibility 0s .9s; z-index: 5; }
.gkq-fade.on { opacity: 1; visibility: visible; transition: opacity .2s; }
.gkq-line { margin: 14px 0 4px; font-size: 19px; line-height: 1.5; font-weight: 600; text-wrap: balance; }
.gkq-date { font-size: 14px; opacity: .75; }
/* a commemorative flight's end: slow, centred, nothing asks for a click */
.gkq-card.tribute { width: min(520px, 100%); padding: 30px 32px 20px; text-align: center; animation: gkq-fade 1.6s ease both; }
.gkq-card.tribute h2 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: .02em; color: var(--gk-dim); }
.gkq-card.tribute h2::after { content: ''; display: block; width: 44px; height: 1px; margin: 16px auto 0; background: rgba(255, 255, 255, .28); }
.gkq-card.tribute .gkq-line { margin: 18px 0 10px; font-size: 21px; animation: gkq-fade 1.8s .7s ease both; }
.gkq-card.tribute .gkq-date { animation: gkq-fade 1.8s 1.5s ease both; }
.gkq-card.tribute .gkq-btns { justify-content: center; margin-top: 26px; animation: gkq-fade 1s 2.2s ease both; }
.gkq-card.tribute .gkq-btn.ghost { margin-left: 0; }
.gkq-memory { margin-top: 12px; padding-top: 11px; border-top: 1px solid rgba(255, 255, 255, .1); }
.gkq-memory .gkq-line { margin: 0 0 2px; font-size: 15px; line-height: 1.45; }
.gkq-memory .gkq-date { font-size: 12.5px; }
.gkq-pic { display: block; max-width: 100%; max-height: 38vh; margin: 10px auto 0; border-radius: 12px; }   /* whole, also on a low screen: the figure's tip and the empty place are at its edges */
@media (max-height: 520px) {
  .gkq-memory { margin-top: 6px; padding-top: 6px; } .gkq-memory .gkq-line { font-size: 13.5px; line-height: 1.35; } .gkq-memory .gkq-date { font-size: 11.5px; } .gkq-memory ~ .gkq-pic { max-height: 30vh; margin-top: 6px; }
  .gkq-card.tribute { padding: 20px 22px 12px; } .gkq-card.tribute .gkq-line { font-size: 18px; margin: 12px 0 6px; }
  .gkq-card.tribute .gkq-btns { position: static; margin: 14px 0 0; padding: 0; background: none; }
}
@media (prefers-reduced-motion: reduce) { .gkq-card.tribute, .gkq-card.tribute * { animation: none !important; } }
`;

export function createMissionUI(hud, { touch = false, input = null, category = 'airliner', missions = MISSIONS, paused = () => false, distance = null } = {}) {
  injectPartsCSS();
  injectCSS('missions-hud', CSS);
  const root = el('div', 'gkq');
  root.setAttribute('lang', LANG);
  if (hud && hud.mountLayer) hud.mountLayer(root); else document.body.appendChild(root);
  document.documentElement.classList.add('gk-mis');

  // ---- strip ----
  const strip = el('div', 'gkq-strip gkq-glass', root);
  strip.setAttribute('role', 'status');
  const s1 = el('div', 'gkq-s1', strip);
  const tag = el('span', 'gkq-tag', s1, $t('Görev'));
  const title = el('span', 'gkq-title', s1, '');
  const time = el('span', 'gkq-time', s1, '0:00');
  const s2 = el('div', 'gkq-s2', strip);
  const objEl = el('span', 'gkq-obj', s2, '');
  const progEl = el('span', 'gkq-prog', s2, '');
  const s3 = el('div', 'gkq-s3', strip);
  const arrowWrap = el('span', null, s3);
  arrowWrap.innerHTML = ARROW;
  const arrow = arrowWrap.firstChild;
  const distEl = el('span', null, s3, '');
  const dvEl = el('span', 'gkq-dv', s3, '');
  const steps = el('div', 'gkq-steps', strip);
  let width = 0, stale = false;      // stale: the strip was shown or became wider or narrower (a telephone turned on its side): is there room beside the text?
  if (hud && hud.element && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (strip.clientWidth !== width) { width = strip.clientWidth; stale = true; }
      const h = root.classList.contains('on') && touch ? strip.getBoundingClientRect().height + 8 : 0;
      document.documentElement.style.setProperty('--gkm-strip-h', `${Math.round(h)}px`);
    }).observe(strip);
    const bar = touch && hud.element.querySelector('.gkh-strip');
    if (bar) {   // (it is hidden by a class, not taken away: its height alone does not say whether it is seen)
      const look = () => { const h = bar.closest('.gkh-off') ? 0 : bar.offsetHeight; setCls(hud.element, 'gkm-cs', h > 0); hud.element.style.setProperty('--gkm-cs-h', `${h ? h + 4 : 0}px`); };
      new ResizeObserver(look).observe(bar); new MutationObserver(look).observe(bar.closest('.gkh-layer') || bar, { attributes: true, attributeFilter: ['class'] });
    }
    const fma = touch && hud.element.querySelector('.gkh-fma');
    if (fma) new ResizeObserver(() => { const h = fma.offsetHeight; hud.element.style.setProperty('--gkm-fma-h', `${h ? h + 8 : 0}px`); }).observe(fma);
    const warn = touch && hud.element.querySelector('.gkh-warn');
    if (warn) new ResizeObserver(() => { const h = warn.offsetHeight; hud.element.style.setProperty('--gkm-warn-h', `${h ? h + 8 : 0}px`); }).observe(warn);
  }

  // ---- pointer ----
  const ptr = createPointer(root, { touch });

  // ---- modal card ----
  const back = el('div', 'gkq-back', root);
  back.setAttribute('role', 'dialog');
  back.setAttribute('aria-modal', 'true');
  let card = null, onEnter = null, modal = false;
  function openCard(cls) {
    back.textContent = '';
    card = el('div', `gkq-card gkq-glass ${cls || ''}`, back);
    back.classList.add('on');
    if (!modal) { modal = true; shared.modalOpen = (shared.modalOpen || 0) + 1; }
    return card;
  }
  function hideCard() {
    back.classList.remove('on');
    back.textContent = '';
    card = null; onEnter = null;
    document.documentElement.classList.remove('gkq-silent', 'gkq-end');
    if (modal) { modal = false; shared.modalOpen = Math.max(0, (shared.modalOpen || 1) - 1); }
  }
  // Enter = the card's main button (captured before the game input; Space stays the brake)
  // (not while the pause screen covers the card: Enter would start / leave the mission behind it)
  window.addEventListener('keydown', (e) => {
    if (!onEnter || !back.classList.contains('on') || paused()) return;
    if (e.code === 'Tab' && card.classList.contains('result')) {
      e.stopPropagation();   // the flight binds Tab to leaving for the menu
      if (!card.contains(e.target)) { e.preventDefault(); card.querySelector('.gkq-btn')?.focus(); }
      return;
    }
    if (e.code === 'Space' && card.contains(e.target) && e.target.tagName === 'BUTTON') { e.stopPropagation(); return; }
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    e.stopPropagation();
    if (e.target && e.target.closest && e.target.closest('button, a[href]') && card.contains(e.target)) return;   // (another button of the card has the focus: that one is pressed)
    e.preventDefault(); const fn = onEnter; fn();
  }, true);
  const btn = (parent, label, cls, fn, key) => {
    const b = el('button', `gkq-btn ${cls || ''}`, parent, label);
    b.type = 'button';
    if (key && !touch) el('kbd', null, b, key);
    b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); fn(); });
    return b;
  };
  const device = () => (input && input.gamepadConnected ? 'pad' : touch || (input && input.touchMode) ? 'touch' : 'kb');

  let dark = null, mission = null, near = false, low = false, dist = '', lastTime = '', timeCls = '', hovers = false, here = false, longest = LONG;
  const setCls = (node, cls, on) => { if (node.classList.contains(cls) !== on) node.classList.toggle(cls, on); };
  function setLabel(text) { if (objEl.textContent !== text) { objEl.textContent = text; longest = LONG; s2.classList.remove('long', 'own'); } }
  /** The step's status: up to LONG characters beside the text; a longer one gets a row of its own when it finds no room there, and keeps it until the
      step's text changes (its numbers grow and shrink: it must not jump). The place is read only when it is longer than it ever was in this step,
      or once more after the strip's width has changed. */
  function setProgress(text) {
    if (progEl.textContent !== text) progEl.textContent = text;
    if (stale) { stale = false; longest = LONG; s2.classList.remove('long', 'own'); }
    if (text.length <= longest || s2.classList.contains('own')) return;
    longest = text.length; s2.classList.add('long');
    if (progEl.offsetTop >= objEl.offsetTop + objEl.offsetHeight) s2.classList.add('own');
  }

  function kicker(parent, m) {
    const k = el('div', 'gkq-kick', parent);
    if (m.tribute) { el('b', null, k, $t('Anma uçuşu')); if (m.day) el('span', null, k, $t`Günün görevi · ${dayLabel(m.day)}`); }   // (what it is comes first, also on its own day)
    else if (m.day) { el('b', 'daily', k, $t('Günün görevi')); el('span', null, k, dayLabel(m.day)); }
    else el('b', null, k, $t`Görev ${missions.findIndex((x) => x.id === m.id) + 1}/${missions.length}`);
    el('span', null, k, AIRCRAFT_SHORT[m.aircraft] || m.aircraft);
    el('span', null, k, $t`~${m.minutes} dk`);
    if (!m.tribute) el('span', null, k, LEVEL_LABEL[m.level] || '');
    return k;
  }
  function criteria(parent, m) {
    if (m.tribute) return;   // (nothing to win: no stars, no time limit)
    const c = el('div', 'gkq-crit', parent);
    if (m.stars === 'landing') { const s = el('span', null, c); s.append(starRow(3)); s.append($t(' iniş puanın kadar yıldız')); }
    else if (m.stars === 'ditch') { const s = el('span', null, c); s.append(starRow(3)); s.append($t(' suya iniş kalitesine göre')); }
    else {
      const labels = [$t('tamamla'), $t`${fmtInt(m.stars[1])} puan`, $t`${fmtInt(m.stars[2])} puan`];
      for (let i = 0; i < 3; i++) { const s = el('span', null, c); s.append(starRow(i + 1)); s.append(` ${labels[i]}`); }
    }
    if (m.limit) el('span', null, c, $t`· süre sınırı ${fmtTime(m.limit)}`);
  }

  const api = {
    setMission(m) {
      mission = m;
      title.textContent = m.short || m.title;   // (short: a title too long for the strip)
      tag.textContent = m.tribute ? $t('Anma') : m.day ? $t('Günün görevi') : $t('Görev');
      document.documentElement.classList.toggle('gkq-tribute', !!m.tribute);
      root.classList.add('on');
    },
    setObjective(o, i, n) {
      steps.textContent = '';
      for (let k = 0; k < n; k++) el('i', k < i ? 'done' : k === i ? 'cur' : '', steps);
      steps.style.display = n > 1 ? '' : 'none';
      setLabel(''); setLabel(o ? o.label : ''); progEl.textContent = ''; here = false;
    },
    /** 10 Hz: timer, objective progress, distance / height to the target. */
    update({ s, t, limit, objective: o, phase, turn = 0 }) {
      const rem = limit ? limit - t : null;
      const txt = mission && mission.clock ? fmtClock(mission.clock + t) : rem != null ? fmtTime(Math.max(0, Math.ceil(rem))) : fmtTime(t);   // (clock: the mission's own time of day, s)
      if (txt !== lastTime) { lastTime = txt; time.textContent = txt; }
      const cls = phase === 'run' && rem != null ? (rem < 15 ? 'hot' : rem < 40 ? 'warn' : '') : '';
      if (cls !== timeCls) { setCls(time, 'warn', cls === 'warn'); setCls(time, 'hot', cls === 'hot'); timeCls = cls; }
      if (!o) { s3.classList.remove('on'); return; }
      setLabel(o.label); setProgress(o.progress || '');      // (a step's words may change on the way)
      const tg = o.status === 'active' ? o.target : null;
      const d = !tg ? 0 : distance ? distance(s, tg) : Math.hypot(tg.x - s.x, tg.z - s.z);   // (distance: a map whose grid is not true to scale everywhere; the card says the same)
      near = o.def.type === 'land' && d < 3000; low = !!tg && near && s.agl < (low ? 25 : 15);   // (low: over the runway the way to its threshold leads back)
      setCls(s3, 'on', !!tg && !low);
      if (!tg || low) return;
      const nigh = Math.hypot(tg.x - s.x, tg.z - s.z, tg.y - s.y); here = nigh < (here ? 36 : 30);
      const rel = turn ? turn * 90 : wrap180(bearing(s.x, s.z, tg.x, tg.z) - s.hdg);   // (turn: the side a system asks for now, −1 or 1)
      arrow.style.transform = `rotate(${Math.round(rel)}deg)`;
      dist = fmtDist(d);
      if (distEl.textContent !== dist) distEl.textContent = dist;
      const hov = o.def.type === 'hover'; if (hov !== hovers) setCls(s3, 'hov', hovers = hov);
      if (hov) {
        // the hover's own height band and which condition stops the timer (objectives.js hoverReadout: the same check as
        // Hover.update): "12 m (5–15)", and what to do about it
        const { text: txt, ok: good } = hoverReadout(o.def, s);
        if (dvEl.textContent !== txt) dvEl.textContent = txt;
        setCls(dvEl, 'up', false); setCls(dvEl, 'down', false); setCls(dvEl, 'ok', good); setCls(dvEl, 'warn', !good);
        return;
      }
      setCls(dvEl, 'ok', false); setCls(dvEl, 'warn', false);
      const showDv = o.def.type === 'gates' || o.def.type === 'bridge' || o.showDv;
      const dv = (tg.y - s.y) / FT;
      const dvTxt = showDv && Math.abs(dv) >= 40 ? `${dv > 0 ? '▲' : '▼'} ${fmtInt(Math.abs(Math.round(dv / 10) * 10))} ft` : '';
      if (dvEl.textContent !== dvTxt) { dvEl.textContent = dvTxt; setCls(dvEl, 'up', dv > 0); setCls(dvEl, 'down', dv < 0); }
    },
    /** Every frame: screen position of the target (diamond on screen, edge arrow off screen; nothing within 30 m: it would lie on the aircraft). No allocation.
     *  near: the last 3 km to a runway, where the number lay on the threshold; it stays in the strip. */
    pointer(camera, tg) { if (here || low) ptr.hide(); else ptr.update(camera, tg, near ? '' : dist); },
    flash(text, kind = 'info') {
      if (!text || /^(kaza|crash)/i.test(text)) return;          // the HUD's crash card already says it
      if (hud && hud.showMessage) hud.showMessage(text, kind === 'warn' ? 3200 : 2200);
    },
    hideCard,
    showBrief(m, { start, menu, again = false, best = null }) {
      mission = m;
      const c = openCard(again ? 'again' : '');
      kicker(c, m);
      el('h2', null, c, m.title);
      el('p', 'gkq-brief', c, unbroken(m.touchBrief && device() === 'touch' ? m.touchBrief : m.brief));
      const g = el('div', 'gkq-goal', c);
      el('span', null, g, $t('Hedef'));
      g.append(unbroken(m.goal));
      if (m.note) el('div', 'gkq-note', c, $t`Bugünün farkı: ${m.note}`);
      if (m.conditions) el('div', 'gkq-note', c, m.conditions);   // night / wind (catalog buildMission)
      if (m.notice) el('div', 'gkq-note', c, m.notice);   // a versioned mission (new leaderboard)
      if (m.manual && storedSettings().assist) el('div', 'gkq-note', c, ASSIST_MANUAL_NOTE);   // (the setting is not changed)
      criteria(c, m);
      const keys = el('div', 'gkq-keys', c);
      for (const [k, label] of essentialKeys(category, device(), { rudder: !!m.score?.xw })) { if (label === $t('Otopilot') && (m.manual || m.autopilot === false)) continue; const d = el('div', null, keys); keyChips(d, k); el('span', null, d, label); }
      if (best && best.done && !m.tribute) {
        const b = el('div', 'gkq-best', c, $t`En iyin: ${fmtInt(best.best)} puan · `);
        b.append(starRow(best.stars || 0));
      }
      const bs = el('div', 'gkq-btns', c);
      const go = btn(bs, again ? $t('Yeniden başla') : $t('Başla'), 'primary', start, 'Enter');
      btn(bs, $t('Menü'), 'ghost', menu);
      onEnter = start;
      if (!touch) requestAnimationFrame(() => { try { go.focus({ preventScroll: true }); go.blur(); } catch { /* ignore */ } });
    },
    /** A commemorative flight's end: its sentence and date, no score. */
    showTribute(r, { retry, next, nextTitle = '', menu, share }) {
      const m = r.mission, c = openCard('result tribute');
      document.documentElement.classList.add('gkq-silent', 'gkq-end');   // (the flight goes on behind the card: no word above it)
      el('h2', null, c, m.title);
      if (r.picture) { r.picture.className = 'gkq-pic'; c.append(r.picture); }
      el('p', 'gkq-line', c, m.tribute.line);
      if (m.tribute.date) el('div', 'gkq-date', c, m.tribute.date);
      const bs = el('div', 'gkq-btns', c);
      btn(bs, $t('Yeniden uç'), '', retry);
      if (next) { const b = btn(bs, $t('Sonraki görev'), '', next); b.title = nextTitle; }
      if (m.tribute.share) { const b = btn(bs, $t('Paylaş'), 'teal', () => share({ anchor: b })); }
      btn(bs, $t('Menü'), 'ghost', menu);
      const born = performance.now();
      onEnter = () => { if (performance.now() - born > 3500) (next || retry)(); };   // (a key still pressed from the flight does not wipe the sentence away)
    },
    /** The screen goes dark (a commemorative flight that ended in the ground, or left its area: `why`, one calm line) and comes back. */
    fade(on, why = '') {
      if (!dark) { if (!on) return; dark = el('div', 'gkq-fade', root); void dark.offsetWidth; }
      if (on) dark.textContent = why;
      dark.classList.toggle('on', on);
    },
    showResult(r, { retry, next, nextTitle = '', menu, share }) {
      const m = r.mission;
      if (m.tribute) return api.showTribute(r, { retry, next, nextTitle, menu, share });
      const c = openCard('result');
      const k = el('div', 'gkq-kick', c);
      el('b', r.ok ? 'gkq-ok' : 'gkq-bad', k, r.ok ? $t('Görev tamamlandı') : $t('Görev başarısız'));
      if (r.ditched) el('span', null, k, $t('Kontrollü suya iniş'));
      else if (r.runway) el('span', null, k, $t('Uçuş tamamlandı'));
      if (m.day) el('span', null, k, $t`Günün görevi · ${dayLabel(m.day)}`);
      el('h2', null, c, m.title);
      const h = el('div', 'gkq-res-h', c);
      const big = el('div', 'gkq-big', h);
      big.innerHTML = STAR.repeat(3);
      for (let i = 0; i < 3; i++) setCls(big.children[i], 'on', r.ok && i < r.stars);
      const sc = el('div', 'gkq-score', h, r.ok ? fmtInt(r.score) : '—');
      const sm = el('small', null, sc, $t`puan · ${fmtTime(r.time)}`);
      if (r.ok && r.newBest && r.prevBest > 0) el('span', 'gkq-new', sm, $t('Yeni rekor'));
      if (!r.ok) el('div', 'gkq-reason', c, r.reason);
      if (r.ok && m.memory) {   // (a holiday's flight: what the day is; before the points, so that a phone shows it without scrolling)
        const y = el('div', 'gkq-memory', c);
        el('p', 'gkq-line', y, m.memory.line);
        el('div', 'gkq-date', y, m.memory.date);
      }
      if (r.picture) { r.picture.className = 'gkq-pic'; c.append(r.picture); }
      if (r.ok && r.rows.length) {
        const rows = el('div', 'gkq-rows', c);
        for (const [label, value, pts] of r.rows) {
          const row = el('div', 'gkq-row', rows);
          el('span', null, row, label); el('em', null, row, value || ''); el('b', null, row, pts ? `${pts > 0 ? '+' : ''}${fmtInt(pts)}` : '');   // (a penalty row: no '+')
        }
      }
      if (r.ok && !r.newBest && r.prevBest > 0) el('div', 'gkq-best', c, $t`En iyin: ${fmtInt(r.prevBest)} puan`);
      const bs = el('div', 'gkq-btns', c);
      const advance = r.ok && next && !r.ditched;
      const again = btn(bs, r.ditched ? $t('Yeniden başla') : $t('Tekrar dene'), advance ? '' : 'primary', retry, advance ? '' : 'Enter');
      if (r.ditched) again.setAttribute('aria-label', $t('Yeniden başla'));
      if (next) { const b = btn(bs, $t('Sonraki görev'), advance ? 'primary' : '', next, advance ? 'Enter' : ''); b.title = nextTitle; }
      const shareBtn = btn(bs, $t('Paylaş'), 'teal', () => share({ anchor: shareBtn }));
      btn(bs, r.ditched ? $t('Ana menü') : $t('Menü'), 'ghost', menu);
      onEnter = advance ? next : retry;
      // leaderboard (src/net/leaderboard.js): shown only when the service answers
      if (m.board === null) return;   // (no board for this mission yet)
      const lb = el('div', 'gkq-lb', c);
      showLeaderboard(lb, { board: m.board || m.id, day: m.day || '', ok: r.ok, score: r.score, stars: r.stars, sec: r.time, ac: m.aircraft, title: m.day ? $t('Günün sıralaması') : $t('Sıralama'),
        assisted: !!r.assisted }).catch(() => {});   // (r.assisted: src/retention/mission-hooks.js → the "Destekli" list)
    },
    debug() { return { strip: root.classList.contains('on') ? `${objEl.textContent} ${progEl.textContent} ${time.textContent}` : null, card: card ? card.className : null, pointer: ptr.state, dist }; },
  };

  return api;
}

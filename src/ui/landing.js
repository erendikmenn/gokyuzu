// Landing score card (CONTRACTS-SF.md §12), free flight and missions: after every touchdown a compact card with 0–3
// stars, a Turkish rating and the sink rate; a tap / click expands it (centreline, touchdown distance, bank / crab,
// bounces, runway). It never blocks flying: no pointer capture outside the card, it fades after a few seconds and sits
// clear of the attitude / speed area (desktop: under the camera bar, top right; touch: top centre between the tapes).
// Bounces are counted for 2.5 s after the first contact before the final rating; the telemetry `land` event gains
// fpm / cl / tdz / st (src/core/telemetry.js setEventExtras). In free flight the same card becomes a lasting result
// after slowing to taxi speed, or immediately after a controlled ditching. Loaded lazily by src/app/main.js.
//
//   const lc = createLandingCard({ hud, getWorld, prepareShare, airports })   // prepareShare(card) → Promise<{ run(anchor) }> (src/ui/share.js); airports: src/ui/data.js AIRPORTS
//   lc.attach(flight, def)          // once per flight model
//   lc.update(dt, flight)           // every frame (cheap: returns at once without a pending touchdown)
//   lc.onResult(cb)                 // cb(card, touchdown) when a landing is final (missions)
//   lc.setMissionMode(on)           // missions: no share button on the card (the results screen has it)
import { injectCSS, BASE_CSS } from './styles.js';
import { el, pressKey } from './util.js';
import { goToMenu } from '../core/leave.js';
import { FPM, KT } from '../missions/util.js';
import { sampleTouchdown, scoreLanding, landingFields, scoreDitch } from '../missions/landing-score.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { setEventExtras } from '../core/telemetry.js';
import { activeMap } from '../maps/index.js';
import { recordField, countFields, fieldOf } from '../retention/airfields.js';
import { setResultOpen } from '../retention/result-flag.js';
import { $t, DECIMAL, LANG } from '../i18n/index.js';

const BOUNCE_WINDOW = 2.5;     // s on the ground after the last contact before the card is final
const TAXI_SPEED = 10 * KT;    // m/s over the ground, held for a second after scoring
const SHOW_S = 7;              // compact card visible (s)
const FIRST_KEY = 'gokyuzu.firstLanding';   // the player's first rated runway landing: a bigger moment (once per browser)
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3l-5.8 3.1 1.2-6.5L2.6 9.4l6.5-.8z"/></svg>';

const CSS = `
.gkls { position: absolute; inset: 0; pointer-events: none; font-family: var(--gk-sans); color: var(--gk-fg); -webkit-font-smoothing: antialiased; }
.gkls-card { position: absolute; right: calc(18px * var(--ps, 1)); top: calc(92px * var(--ps, 1)); width: calc(250px * var(--ps, 1)); box-sizing: border-box;
  padding: calc(9px * var(--ps, 1)) calc(12px * var(--ps, 1)) calc(10px * var(--ps, 1)); border-radius: calc(14px * var(--ps, 1)); pointer-events: auto; cursor: pointer;
  background: linear-gradient(180deg, rgba(16, 26, 42, .8), rgba(6, 11, 20, .76)); border: 1px solid rgba(255, 255, 255, .13);
  box-shadow: 0 12px 32px rgba(0, 0, 0, .3), inset 0 1px 0 rgba(255, 255, 255, .06); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
  opacity: 0; visibility: hidden; transform: translateY(-6px); transition: opacity .35s ease, transform .35s ease, visibility 0s linear .35s; }
.gkls-card.on { opacity: 1; visibility: visible; transform: none; transition: opacity .2s ease, transform .3s cubic-bezier(.2, .9, .3, 1.2); }
/* Retiring the centred dialog must not animate it through the HUD's camera bar. */
.gkls-card.dismissed:not(.on) { transition: none; }
.gkls-top { display: flex; align-items: center; gap: calc(8px * var(--ps, 1)); }
.gkls-tag { font-size: calc(9.5px * var(--ps, 1)); font-weight: 750; letter-spacing: .16em; text-transform: uppercase; color: var(--gk-dim); }
.gkls-x { margin-left: auto; display: none; width: calc(22px * var(--ps, 1)); height: calc(22px * var(--ps, 1)); border-radius: 6px; border: 0; padding: 0;
  background: rgba(255, 255, 255, .08); color: var(--gk-dim); font: 700 calc(13px * var(--ps, 1)) var(--gk-sans); cursor: pointer; }
.gkls-card.open .gkls-x { display: block; }
.gkls-main { display: flex; align-items: center; gap: calc(10px * var(--ps, 1)); margin-top: calc(4px * var(--ps, 1)); }
.gkls-stars { display: flex; gap: 2px; flex: 0 0 auto; }
.gkls-stars svg { width: calc(19px * var(--ps, 1)); height: calc(19px * var(--ps, 1)); fill: rgba(255, 255, 255, .18); }
.gkls-stars svg.on { fill: #ffc94a; filter: drop-shadow(0 0 5px rgba(255, 201, 74, .5)); }
.gkls-card.first { border-color: rgba(255, 201, 74, .55); box-shadow: 0 12px 32px rgba(0, 0, 0, .3), 0 0 26px rgba(255, 201, 74, .25); }
.gkls-card.first .gkls-stars svg.on { animation: gkls-pop .5s cubic-bezier(.2, .9, .3, 1.5) both; }
.gkls-card.first .gkls-stars svg.on:nth-child(2) { animation-delay: .15s; } .gkls-card.first .gkls-stars svg.on:nth-child(3) { animation-delay: .3s; }
@keyframes gkls-pop { from { transform: scale(.2); opacity: 0; } to { transform: none; opacity: 1; } }
.gkls-lbl { font-size: calc(17px * var(--ps, 1)); font-weight: 780; letter-spacing: -.01em; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkls-sub { margin-top: calc(3px * var(--ps, 1)); font: 600 calc(12px * var(--ps, 1)) var(--gk-mono); color: var(--gk-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkls-rows { display: none; margin-top: calc(8px * var(--ps, 1)); border-top: 1px solid rgba(255, 255, 255, .08); padding-top: calc(6px * var(--ps, 1)); }
.gkls-card.open .gkls-rows { display: block; }
.gkls-row { display: flex; align-items: center; gap: calc(7px * var(--ps, 1)); padding: calc(2.5px * var(--ps, 1)) 0; font-size: calc(12.5px * var(--ps, 1)); }
.gkls-row i { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; background: var(--gk-faint); }
.gkls-row i.good { background: var(--gk-teal); } .gkls-row i.ok { background: var(--gk-caution); } .gkls-row i.bad { background: var(--gk-warn); }
.gkls-row span { color: rgba(226, 236, 250, .8); flex: 1 1 auto; }
.gkls-row b { font: 700 calc(12px * var(--ps, 1)) var(--gk-mono); white-space: nowrap; }
.gkls-foot { display: flex; align-items: center; gap: calc(8px * var(--ps, 1)); margin-top: calc(7px * var(--ps, 1)); }
.gkls-more { font-size: calc(11px * var(--ps, 1)); font-weight: 650; color: var(--gk-faint); }
.gkls-card.open .gkls-more { display: none; }
.gkls-share { display: none; margin-left: auto; padding: calc(5px * var(--ps, 1)) calc(11px * var(--ps, 1)); border-radius: 8px; border: 1px solid rgba(92, 242, 200, .45);
  background: rgba(92, 242, 200, .1); color: var(--gk-teal); font: 700 calc(11.5px * var(--ps, 1)) var(--gk-sans); cursor: pointer; }
.gkls-card.can-share .gkls-share { display: inline-block; }
.gkls-share:hover { background: rgba(92, 242, 200, .2); }
/* touch: top centre, below the top buttons and the mission strip, between the speed and altitude columns */
html.gk-touch .gkls-card { right: auto; left: 50%; top: calc(var(--gkx-top, 60px) + var(--gkm-strip-h, 0px)); transform: translate(-50%, -6px);
  width: min(300px, var(--gkx-top-w, 300px)); }
html.gk-touch .gkls-card.on { transform: translate(-50%, 0); }
html.gk-touch .gkls-card.open { max-height: calc(100vh - var(--gkx-top, 60px) - 12px); overflow-y: auto; }
.gkls .gkls-card.end.on, html.gk-touch .gkls-card.end.on { left: 50%; right: auto; top: 50%; transform: translate(-50%, -50%); transition: opacity .2s ease; cursor: auto;
  display: flex; flex-direction: column; width: min(390px, 94vw); max-height: 92vh; overflow-y: auto; padding: 16px; background-color: rgba(6, 11, 20, .9); }
.gkls-card.end .gkls-rows { overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.gkls-card.end :is(.gkls-top, .gkls-main, .gkls-actions) { flex: none; }
.gkls-card.end :is(.gkls-foot, .gkls-x, .gkls-sub) { display: none; }
.gkls-card.end .gkls-tag { color: var(--gk-teal); }
.gkls-card.end .gkls-lbl { white-space: normal; font-size: 20px; }
.gkls-note { display: none; }
.gkls-card.end .gkls-note { display: block; margin-top: 6px; font-size: 13px; color: var(--gk-teal); }
.gkls-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
.gkls-actions button { min-height: 44px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--gk-line);
  background: rgba(255, 255, 255, .08); color: var(--gk-fg); font: 700 14px var(--gk-sans); cursor: pointer; }
.gkls-actions button:first-child { background: var(--gk-teal); color: #071d1c; }
.gkls-actions button:first-child:nth-last-child(odd) { grid-column: 1 / -1; }
.gkls-actions button:focus-visible { outline: 2px solid white; outline-offset: 2px; }
/* Short landscape screens: all actions in reach, only the stats and challenge notes scroll. */
@media (max-height: 450px) and (min-width: 500px) {
  .gkls .gkls-card.end.on, html.gk-touch .gkls-card.end.on { display: grid; grid-template-columns: minmax(0, 1fr) 146px;
    grid-template-rows: auto auto minmax(0, 1fr); column-gap: 14px; padding: 12px; width: min(540px, 94vw); }
  .gkls-card.end .gkls-actions { grid-column: 2; grid-row: 1 / 4; display: flex; flex-direction: column; justify-content: center; gap: 6px; margin: 0; }
  .gkls-card.end .gkls-row { padding-block: 1px; }
}
`;

export function createLandingCard({ hud, getWorld = () => null, prepareShare = null, airports = {}, resetFlight = () => pressKey('KeyR'),
  openRoute = goToMenu, canAct = () => true, gateLabel, onArrival } = {}) {
  injectCSS('base', BASE_CSS);
  injectCSS('landing', CSS);
  const root = el('div', 'gkls');
  root.setAttribute('lang', LANG);
  if (hud && hud.mountLayer) hud.mountLayer(root); else document.body.appendChild(root);
  const card = el('div', 'gkls-card', root);
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  const top = el('div', 'gkls-top', card);
  const tagEl = el('span', 'gkls-tag', top, $t('İniş puanı'));
  const xBtn = el('button', 'gkls-x', top, '✕');
  xBtn.type = 'button'; xBtn.title = $t('Kapat');
  const main = el('div', 'gkls-main', card);
  const starsEl = el('div', 'gkls-stars', main);
  starsEl.innerHTML = STAR + STAR + STAR;
  const txt = el('div', null, main);
  txt.style.minWidth = '0';
  const lbl = el('div', 'gkls-lbl', txt, '');
  const sub = el('div', 'gkls-sub', txt, '');
  const rows = el('div', 'gkls-rows', card);
  const foot = el('div', 'gkls-foot', card);
  el('span', 'gkls-more', foot, $t('Ayrıntılar ▾'));
  const shareBtn = el('button', 'gkls-share', foot, $t('Paylaş'));
  shareBtn.type = 'button';

  let flightRef = null, def = null, cat = 'airliner', missionMode = false, profile = null;
  // assisted flight (src/flight/assist.js) on at any moment since the last take-off / reset: the landing that ends that
  // flight is an assisted one (card.assisted → the "Destekli" leaderboards), even if it was switched off just before
  const assistOn = (f) => !!(f && f.assist && f.assist.on);
  let assistUsed = false;
  let pending = null;          // { td, card0, bounces, air, airT, groundT, t }
  let shown = null, hideT = 0, open = false;
  let actions = null, onEnd = null, stand = null;
  let last = null;             // immediate (pre-bounce) card of the latest touchdown, for the telemetry event
  let shareP = null, shareH = null;   // share prepared when a good landing shows (the tap then shares at once)
  const listeners = [];

  const ends = () => { const w = getWorld(); return w && w.runways ? runwayEnds(w.runways) : []; };
  const score = (td, bounces) => scoreLanding(td, { category: cat, ends: ends(), bounces, profile });

  // telemetry: the `land` event (src/ui/tutorial.js) gains the score fields; computed here when this module's own
  // touchdown handler has not run yet for this contact (listener order)
  setEventExtras('land', (data) => {
    if (!flightRef) return null;
    let c = last && performance.now() - last.at < 250 ? last.card : null;
    if (!c) {
      const td = sampleTouchdown(flightRef, { verticalSpeed: Number(data && data.vs), onRunway: data && Number(data.rw) === 1 });
      c = score(td, 0);
    }
    return landingFields(c);
  });

  function onTouchdown(info) {
    const f = flightRef;
    if (!f || f.crashed) return;
    if (info && info.water) { showDitch(f, info); return; }   // airliner ditching (flight.ditched)
    if (actions) return;
    if (pending && !pending.final) {                 // back on the ground within the window: a bounce
      pending.bounces++;
      const td = sampleTouchdown(f, info);
      if (-td.vs > -pending.td.vs) { pending.td.vs = td.vs; }   // the worst sink counts
      pending.groundT = 0; pending.air = false;
      last = { at: performance.now(), card: score(pending.td, pending.bounces) };
      return;
    }
    const td = sampleTouchdown(f, info, {});
    const c0 = score(td, 0);
    last = { at: performance.now(), card: c0 };
    pending = { td, bounces: 0, air: false, airT: 0, groundT: 0, t: 0, final: false, assisted: assistUsed || assistOn(f), at: Date.now() };
  }

  function finalize() {
    const p = pending;
    pending = null;
    if (!p || !flightRef || flightRef.crashed) return;
    const c = score(p.td, p.bounces);
    if (!flightRef.onGround) c.touchAndGo = true;
    c.assisted = p.assisted;   // assisted flight at the touchdown (listeners: e.g. keep assisted landings off a leaderboard)
    c.at = p.at;   // wall clock of the first contact (ms): the day / week a landing counts for, though rated after the bounce window
    show(c, p.assisted, collect(c, p.td));
    if (c.onRunway && flightRef.onGround) {
      p.final = true; p.slow = 0; pending = p;   // keep watching the rollout, never score this contact again
    }
    for (const cb of listeners) { try { cb(c, p.td); } catch (e) { console.error(e); } }
  }

  /** "81 meydan" (src/retention/airfields.js): free flight on the Türkiye map. → '12/81' for a first landing there | '' */
  function collect(c, td) {
    const runways = getWorld()?.runways;
    if (missionMode || activeMap().id !== 'tr' || !runways || !recordField(fieldOf(c, td, runways))) return '';
    return `${countFields(runways)}/${runways.airports.length}`;
  }
  function fmtNum(v, d = 1) { return v.toFixed(d).replace('.', DECIMAL).replace('-', '−'); }
  function row(label, value, ok) {
    const r = el('div', 'gkls-row', rows);
    el('i', ok || '', r); el('span', null, r, label); el('b', null, r, value);
  }
  function show(c, assisted = false, field = '') {
    shown = c;
    const stars = starsEl.children;
    for (let i = 0; i < 3; i++) stars[i].classList.toggle('on', i < c.stars);
    starsEl.setAttribute('aria-label', $t`${c.stars} yıldız`);
    // the first rated runway landing of this browser: "İlk inişin!", the stars pop, the card stays longer
    let first = false;
    if (!missionMode && c.onRunway && c.stars >= 1) {
      try { first = !localStorage.getItem(FIRST_KEY); if (first) localStorage.setItem(FIRST_KEY, '1'); } catch { first = false; }
    }
    card.classList.toggle('first', first);
    tagEl.textContent = (field ? $t`Yeni meydan · ${field}` : $t('İniş puanı')) + (assisted ? $t(' · destekli') : '');
    lbl.textContent = first ? $t`İlk inişin! ${c.label}` : c.label;
    const rwName = c.runway ? c.runway.replace(/^K/, '').replace(/^SFO|^OAK|^NGZ/, (m) => ({ SFO: 'SFO', OAK: 'OAK', NGZ: 'Alameda' }[m]))
      .replace(/^LT[A-Z]{2}/, (m) => (airports[m] ? airports[m].code : m)) : '';   // (İstanbul: IST / SAW / ISL)
    sub.textContent = $t`−${c.fpm} ft/dk${c.onRunway && rwName ? ` · ${rwName}` : ''}`;
    rows.textContent = '';
    row($t('Dikey hız'), $t`${c.fpm} ft/dk`, c.ok.sink);
    if (c.cat === 'helicopter') {
      row($t('Yatay kayma'), `${fmtNum(c.drift)} kt`, c.ok.drift);
      row($t('Yatış', 'bank'), `${fmtNum(c.bank)}°`, c.ok.att);
    } else {
      row($t('Merkez çizgisi'), c.cl == null ? '—' : `${fmtNum(c.cl)} m${c.side ? ` ${c.side}` : ''}`, c.cl == null ? 'bad' : c.ok.cl);
      row($t('Eşikten mesafe'), c.tdz == null ? '—' : `${c.tdz} m${c.tdz < 150 ? $t(' · kısa') : c.tdz > 914 ? $t(' · uzun') : ' · TDZ'}`, c.ok.tdz);
      row($t('Yatış / yengeç'), `${fmtNum(c.bank)}° / ${fmtNum(c.crab)}°`, c.ok.att);
    }
    row($t('Zıplama'), c.bounces ? String(c.bounces) : $t('yok'), c.ok.bounce);
    row($t('Pist'), c.onRunway ? (rwName || $t('evet')) : c.cat === 'helicopter' ? $t('hayır') : $t('pist dışı'), c.onRunway ? 'good' : c.cat === 'helicopter' ? '' : 'bad');
    row($t('Puan'), `${c.points}/100`, '');
    const canShare = !missionMode && !!prepareShare && c.stars >= 2;
    card.classList.toggle('can-share', canShare);
    shareP = null; shareH = null;
    if (canShare) {
      const p = Promise.resolve().then(() => prepareShare(c));
      shareP = p;
      p.then((h) => { if (shareP === p) shareH = h; }, (e) => console.warn('[landing] share', e));
    }
    open = false;
    card.classList.remove('open','dismissed');
    card.classList.add('on'); tell();
    hideT = first ? SHOW_S + 5 : SHOW_S;
  }
  // Use the same card, with no timer or close button. The simulation keeps running behind it.
  function finish(title, buttons) {
    lbl.textContent = title;
    actions = el('div', 'gkls-actions', card);
    const group = actions;
    for (const [label, run] of buttons) {
      const b = el('button', null, actions, label);
      b.type = 'button';
      // A keyboard-opened overlay can leave focus on the gate button underneath it.
      b.addEventListener('click', (e) => { e.stopPropagation(); if (group === actions && canAct()) run(); });
    }
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', title);
    card.classList.remove('can-share', 'first','dismissed');
    card.classList.add('on', 'open', 'end');
    open = true; hideT = 0;
    setResultOpen('landing', true);
    onEnd?.(true);
    actions.firstElementChild.focus({ preventScroll: true });
  }
  // Tab normally leaves the game, Space normally brakes. Keep them on the focused result buttons.
  card.addEventListener('keydown', (e) => {
    if (!actions || !actions.contains(e.target)) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') e.stopPropagation();
    if (e.code !== 'Tab') return;
    e.stopPropagation(); e.preventDefault();
    if (!canAct()) return;
    const all = [...actions.children];
    all[(all.indexOf(e.target) + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
  });

  function completeRollout() {
    const icao = shown.runway?.split(' ')[0], aircraft = def?.id || flightRef.spec?.id;
    const buttons = [];
    const resume = [$t('Devam et'), () => { onArrival?.('continue'); hide(); }];
    const preview = icao && gateLabel?.(icao);
    const label = typeof preview === 'function' ? preview() : preview;
    if (icao && aircraft && cat !== 'helicopter' && (!gateLabel || label)) buttons.push([label ? $t('Kapıya ilerle · ')+label : $t('Kapıya ilerle'), () => {
      onArrival?.('gate');
      hide();
      const request = new CustomEvent('irtifa:gate-request', { cancelable: true, detail: { icao, aircraft } });
      if (window.dispatchEvent(request)) hud?.showMessage?.($t('Park yeri ayrılamadı. Taksi kontrolü sende. Durunca F8 ile tekrar dene.'), 4500);
      else shown = shareP = shareH = null;   // don't carry the accepted result into the next route
    }]);
    // Promote the stand only after the allocator identifies a real stop.
    // A generic or unavailable request must not take keyboard focus.
    if (label && buttons.length) buttons.push(resume);
    else buttons.unshift(resume);
    buttons.push([$t('Yeni rota'), () => { onArrival?.('route'); hide(); openRoute(); }], [$t('Yeniden başla'), resetFlight], [$t('Uçuşu bitir'), goToMenu]);
    finish($t('İniş tamamlandı'), buttons);
    if (label && typeof preview === 'function' && cat !== 'helicopter' && aircraft) {
      const { x, z } = flightRef.position;
      stand = { read: preview, button: actions.firstElementChild, x, z, h: flightRef.heading, label };
    }
  }

  function updateStand(f) {
    const { x, z } = f.position;
    if (x === stand.x && z === stand.z && f.heading === stand.h) return;
    stand.x = x; stand.z = z; stand.h = f.heading;
    const label = stand.read();
    if (label === stand.label) return;
    stand.label = label;
    // Preserve the focused button and the click guard on its action group.
    stand.button.textContent = $t('Kapıya ilerle · ') + label;
  }

  /** Both flight models emit ditch followed by a water touchdown. Missions have their own result. */
  function showDitch(f, info) {
    pending = null;
    if (actions && shown) hide();   // rolled from land into water
    if (missionMode || actions || f.crashed) return;
    const kt = (info.ias ?? f.ias ?? 0) / KT;
    const d = { fpm: Math.max(0, -(info.verticalSpeed || 0) * FPM), pitch: info.pitch || 0, roll: info.roll || 0, kt, gear: 0 };
    const r = scoreDitch(d);
    const stars = Math.max(1, r.stars);
    tagEl.textContent = $t('Acil iniş');
    starsEl.setAttribute('aria-label', $t`${stars} yıldız`);
    for (let i = 0; i < 3; i++) starsEl.children[i].classList.toggle('on', i < stars);
    rows.textContent = '';
    const rate = (v) => (v >= 0.8 ? 'good' : v >= 0.4 ? 'ok' : 'bad');
    row($t('Suya temas hızı'), $t`${Math.round(d.fpm)} ft/dk`, rate(r.parts.sink));
    row($t('Burun açısı'), `${fmtNum(d.pitch)}°`, rate(r.parts.pitch));
    row($t('Kanatlar'), $t`${fmtNum(Math.abs(d.roll))}° yatış`, rate(r.parts.bank));
    row($t('Hız'), `${Math.round(kt)} kt`, rate(r.parts.speed));
    row($t('Puan'), `${r.points}/100`, '');
    shown = null;
    finish($t('Kontrollü suya iniş'), [[$t('Yeniden başla'), resetFlight], [$t('Ana menü'), goToMenu]]);
  }
  function hide() {
    if (actions) {
      card.classList.add('dismissed');
      actions.remove(); actions = stand = null;
      card.setAttribute('role', 'status'); card.removeAttribute('aria-label');
      setResultOpen('landing', false);
      onEnd?.(false);
    }
    if (card.classList.contains('on')) hud?.element?.style.setProperty('--gk-land-h', '0px');
    card.classList.remove('on', 'open', 'end'); open = false; hideT = 0;
  }
  /** The closed card's room, for the mission's words below it (touch: src/ui/missions-hud.js). */
  function tell() { if (missionMode) hud?.element?.style.setProperty('--gk-land-h', `${card.offsetHeight + 8}px`); }

  card.addEventListener('click', (e) => {
    if (actions) return;
    if (e.target === xBtn) { hide(); return; }
    if (e.target === shareBtn) return;
    open = !open;
    card.classList.toggle('open', open);
    hideT = open ? 25 : SHOW_S;
  });
  // keep the keyboard for flying: the card's buttons never keep the focus
  card.addEventListener('pointerup', () => { if (!actions && document.activeElement && card.contains(document.activeElement)) document.activeElement.blur(); });
  shareBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (shareH) shareH.run(shareBtn);
    else if (shareP) shareP.then((h) => h && h.run(shareBtn));
    hideT = Math.max(hideT, 12);
  });

  return {
    attach(flight, d) {
      if (!flight || flight === flightRef || !flight.on) return;
      flightRef = flight; def = d || null;
      const c = (d && d.spec && d.spec.category) || (flight.spec && flight.spec.category) || 'airliner';
      cat = c === 'fighter' || c === 'helicopter' ? c : 'airliner';
      flight.on('ditch', (info) => showDitch(flight, info));
      flight.on('touchdown', onTouchdown);
      flight.on('crash', () => { pending = null; hide(); });
      flight.on('takeoff', () => {
        assistUsed = assistOn(flight);
        if (pending?.final) pending = null;
        if (actions) hide();
      });
      assistUsed = assistOn(flight);
    },
    update(dt, f) {
      if (f && stand) updateStand(f);
      if (f && !assistUsed && !f.onGround && assistOn(f)) assistUsed = true;
      if (hideT > 0 && (hideT -= dt) <= 0) hide();
      const p = pending;
      if (!p || !f) return;
      if (f.crashed || f.ditched) { pending = null; return; }
      if (p.final) {
        if (!f.onGround) {   // brief wheel unload: keep the same rating until a takeoff or a new contact is possible
          p.slow = 0; p.airT += dt;
          if (p.airT > 1) pending = null;
          return;
        }
        p.airT = 0;
        const gs = f.groundSpeed ?? Math.hypot(f.velocity.x, f.velocity.z);
        p.slow = gs <= TAXI_SPEED ? p.slow + dt : 0;
        if (p.slow >= 1) {
          pending = null;
          if (!missionMode) completeRollout();
          p.afterRollout?.();
        }
        return;
      }
      p.t += dt;
      if (!f.onGround) {
        p.airT += dt;
        if (p.airT > 0.2 && !p.air) p.air = true;
        if (p.airT > 4) finalize();                      // touch-and-go / go-around: rated as it was
      } else {
        if (p.air) { p.bounces++; p.air = false; }      // a short hop (the model only reports contacts after 1 s of flight)
        p.airT = 0;
        p.groundT += dt;
        if (p.groundT >= BOUNCE_WINDOW) finalize();
      }
    },
    onResult(cb) { listeners.push(cb); },
    /** Free-flight challenges share the ending instead of opening a second result above it. */
    onEnd(cb) { onEnd = cb; if (actions) cb(true); },
    get ending() { return !!actions; },
    get awaitingResult() { return !!pending; },   // includes the bounce window before rollout
    get rolling() { return !!pending?.final; },
    /** Final mission objective or challenge. A takeoff, crash or reset discards the callback with the rollout. */
    afterRollout(cb) { if (pending?.final) pending.afterRollout = cb; else cb(); },
    addNotes(lines) { for (const line of lines) el('div', 'gkls-note', rows, line); },
    setMissionMode(on) { missionMode = !!on; },
    /** Scoring profile for the flight (missions): null or 'autorotation' (helicopter power-off landing). */
    setProfile(p) { profile = p || null; },
    /** Clear a pending touchdown and the card (flight reset / mission restart). */
    reset() { pending = shown = last = null; hide(); assistUsed = assistOn(flightRef); },
    /** Assisted flight was on at some moment since the last take-off / reset (mission and challenge results). */
    get assistUsed() { return assistUsed || assistOn(flightRef); },
    get last() { return shown; },
    debug() { return { pending: pending && !pending.final ? { t: +pending.t.toFixed(2), bounces: pending.bounces } : null, shown, visible: card.classList.contains('on'), open }; },
  };
}

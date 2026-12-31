// Display aircraft (the SoloTürk F-16, the Türk Yıldızları NF-5): their keys, told once and kept in the F1 help.
//   displayRows(o)        rows [[keys, label]] for the display keys (smoke, flares, Space in the air / on the ground)
//   displayHelp(o)        F1 help section (hud.setHelpExtra) for any aircraft with display smoke or flares
//   keyHintDue(…)         when the flight says once which key is the smoke's and which the flares'
//   createDisplayTip(p)   the first-flight card: shown the first time a display livery is airborne, once per livery
//                         (localStorage), closable, gone by itself after a while; at the bottom centre (where the opening
//                         key card was; touch: under the top button row) and takes no input but its close button.
// o: { smoke: ['white', 'red', …] | null, flares: bool, mode: 'limited'|'unlimited', device: 'touch'|'pad'|'keys' }
import { el, storageGet, storageSet } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { FLARE } from './flares.js';
import { $t } from '../i18n/index.js';

const SEEN_KEY = 'gokyuzu-sf.displayTipsSeen';
const SHOW_SECONDS = 14;
export const DISPLAY_TEAMS = { soloturk: 'SoloTürk', turkishstars: $t('Türk Yıldızları') };
const SMOKE_NAMES = { white: $t('beyaz'), red: $t('kırmızı'), blue: $t('mavi'), yellow: $t('sarı'), green: $t('yeşil') };

const modeText = (mode) => (mode === 'unlimited'
  ? $t('sınırsız: basılı tuttukça salvo atar')
  : $t`sınırlı: ${FLARE.capacity} hak, ilk atıştan ${Math.round(FLARE.refillSec / 60)} dakika sonra hepsi dolar`);   // (the refill timer starts at the first salvo)

export function displayRows({ smoke = null, flares = false, mode = 'limited', device = 'keys' } = {}) {
  const rows = [];
  const touch = device === 'touch', pad = device === 'pad';
  if (smoke && smoke.length) {
    const seq = [...smoke.map((c) => SMOKE_NAMES[c] || c), $t('kapalı', 'switch')].join(' → ');
    rows.push([touch ? $t('DUMAN') : pad ? 'L3' : 'N', $t`Gösteri dumanı: her basış sıradakine geçer (${seq}) · yalnız havada çıkar`]);
  }
  if (flares) {
    if (touch) rows.push(['FLARE', $t`Flare at (düğme havadayken sağ üstte görünür) · ${modeText(mode)}`]);
    else {
      rows.push([pad ? 'A' : $t('Boşluk'), $t`Havada: flare at · ${modeText(mode)}`]);
      rows.push([pad ? 'A' : $t('Boşluk'), $t('Yerde: tekerlek freni (havada basılmaya başlanan tuş flare olarak kalır)')]);
      if (!pad) rows.push(['B', $t('Tekerlek freni, havada da yerde de')]);
    }
  }
  return rows;
}

export function displayHelp(o) {
  const rows = displayRows(o);
  if (!rows.length) return null;
  if (o.flares) rows.push([$t('Menü'), $t('Flare modu ana menüde seçilir: Sınırlı (varsayılan) / Sınırsız')]);
  return [{ title: o.smoke && o.smoke.length ? $t('Gösteri uçakları') : 'Flare', rows }];
}

/** The toasts that say which key is the display smoke's and which the flares'. Free flight: at once. A mission says its own first words before it: not
 *  sooner than 8 s after "Başla" and not over a toast; a commemorative flight never shows them.
 *  m: the mission runtime or null; t: s since "Başla"; talking: a toast is up (hud.talking). */
export const keyHintDue = (m, t, talking) => !m || (m.phase === 'run' && !m.mission.tribute && t >= 8 && !talking);

const CSS = `
.gkd-tip { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); z-index: 1; box-sizing: border-box;
  width: min(calc(100vw - 24px), 430px); padding: 12px 14px 10px 16px; border-radius: 16px; pointer-events: none;
  background: rgba(10, 16, 26, .78); border: 1px solid rgba(92, 242, 200, .38); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  color: rgba(232, 240, 252, .94); font: 500 13px/1.4 var(--gk-font, system-ui, sans-serif); box-shadow: 0 10px 30px rgba(0, 0, 0, .35);
  opacity: 0; transition: opacity .3s ease, transform .3s ease; }
.gkd-tip.on { opacity: 1; }
.gkd-tip.raised { bottom: 96px; }   /* a contextual hint came up in the same place (src/ui/hints.js) */
.gkd-tip.touch.raised { bottom: auto; }
.gkd-tip.on.under { opacity: 0; visibility: hidden; }
.gkd-tip h4 { margin: 0 26px 6px 0; font-size: 12px; font-weight: 750; letter-spacing: .14em; text-transform: uppercase; color: var(--gk-teal, #5cf2c8); }
.gkd-tip .gkd-row { display: flex; gap: 10px; align-items: baseline; margin: 4px 0; }
.gkd-tip kbd { flex: 0 0 auto; min-width: 22px; text-align: center; padding: 1px 7px; border-radius: 6px; font: 700 11px/1.5 var(--gk-font, system-ui, sans-serif);
  background: rgba(255, 255, 255, .12); border: 1px solid rgba(255, 255, 255, .22); color: #fff; }
.gkd-tip .gkd-foot { margin-top: 6px; font-size: 11px; color: rgba(200, 214, 232, .66); }
.gkd-tip button { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border: 0; border-radius: 50%; pointer-events: auto; cursor: pointer;
  background: rgba(255, 255, 255, .08); color: rgba(232, 240, 252, .85); font: 600 16px/28px system-ui, sans-serif; }
.gkd-tip button:hover { background: rgba(255, 255, 255, .18); }
.gkd-tip.touch { width: min(var(--gkx-top-w, calc(100vw - 24px)), 380px); top: var(--gkx-top, 70px); bottom: auto; font-size: 12px; padding: 9px 12px 8px 13px; }
@media (prefers-reduced-motion: reduce) { .gkd-tip { transition: none; } }
`;

export function createDisplayTip(parent) {
  injectCSS('display-tips', CSS);
  let node = null, t = 0;
  const stored = storageGet(SEEN_KEY);
  const seenMap = stored && typeof stored === 'object' ? stored : {};   // (read once: checked every frame until shown)
  function hide() {
    if (!node) return;
    const n = node; node = null;
    n.classList.remove('on');
    setTimeout(() => n.remove(), 320);
  }
  return {
    /** Nothing to show for this livery (not a display team, or its card was shown in this browser)? */
    seen(livery) { return !DISPLAY_TEAMS[livery] || !!seenMap[livery]; },
    /** Show the card for `livery` (once per browser). o as displayRows, plus device. Returns true when shown. */
    show(livery, o) {
      if (!DISPLAY_TEAMS[livery] || seenMap[livery]) return false;
      const rows = displayRows(o);
      if (!rows.length) return false;
      hide();
      seenMap[livery] = 1; storageSet(SEEN_KEY, seenMap);
      node = el('div', `gkd-tip${o.device === 'touch' ? ' touch' : ''}`, parent);
      node.setAttribute('role', 'status');
      el('h4', null, node, $t`${DISPLAY_TEAMS[livery]} gösteri kontrolleri`);
      for (const [k, label] of rows) { const r = el('div', 'gkd-row', node); el('kbd', null, r, k); el('span', null, r, label); }
      el('div', 'gkd-foot', node, o.device === 'touch' ? $t('Tüm kontroller: ❚❚ → Kontroller') : $t('Tüm kontroller: F1'));
      const x = el('button', null, node, '×');
      x.type = 'button';
      x.setAttribute('aria-label', $t('Kapat'));
      x.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); hide(); });
      void node.offsetWidth;
      node.classList.add('on');
      t = SHOW_SECONDS;
      return true;
    },
    /** covered: the pause / help / map screen is up (the card steps out of sight and its time waits). */
    update(dt, covered = false, raised = false) {
      if (!node) return;
      node.classList.toggle('under', !!covered);
      node.classList.toggle('raised', !!raised);
      if (!covered && dt > 0 && (t -= dt) <= 0) hide();
    },
    hide,
    get active() { return !!node; },
  };
}

// Main menu: cinematic Golden Gate dusk scene, aircraft cards, grouped spawn list, controls summary, "Uç".
import { injectCSS, BASE_CSS } from './styles.js';
import { el, clamp, rootUrl, storageGet, storageSet, keyChips } from './util.js';
import { assetUrl, assetData } from '../core/assets.js';
import { loadCode } from '../core/load-code.js';
import { onlineReady } from '../online/where.js';
import { lookedAt } from '../core/flight-log.js';
import { goldenGateSceneSVG, planformSVG, SCENE_VB } from './art.js';
import { AIRCRAFT_INFO, CATEGORY_LABEL, AIRPORTS, AIRPORT_ORDER, MENU_CONTROLS } from './data.js';
import { loadAircraftDefinition } from '../aircraft/registry.js';
import { hasFlares, carriesStores, storesKey } from '../aircraft/display-options.js';
import { shared } from './shared.js';
import { createSpawnMap, loadBayMap, SPAWN_MAP_CSS } from './baymap.js';
import { createRoutePicker, ROUTE_PICKER_CSS } from './route-picker.js';
import { openSettings, openCredits, showQualityHint, CREDITS_LINE } from './panels.js';
import { touchMode } from './touch-env.js';             // touch hook: phones / tablets (src/ui/touch*.js)
import { MENU_TOUCH_CSS } from './touch-menu.js';
import { showInAppHint } from './touch-gate.js';
import { enterFullscreen } from './touch.js';
import { mapTabs, rememberMap } from '../maps/index.js';
import { mountStreakStrip } from '../retention/menu-strip.js';   // retention hook: daily streak + badges, next daily countdown
import '../retention/install.js';   // retention hook: keeps Chrome's install prompt (beforeinstallprompt) from page load for a good moment
import { $t, LANG, LOCALE, tr } from '../i18n/index.js';

const STORE_KEY = 'gokyuzu-sf.menu';

// ---------- controls summary from the live key bindings (src/flight/input.js), per aircraft category ----------
const SHORT = [      // (the labels are in the page's language)
  [/^(Burun|Nose)/i, $t('Burun')], [/^Cyclic (ileri|forward)/i, $t('Cyclic ileri / geri')], [/^Cyclic (sola|left)/i, $t('Cyclic yan')], [/yatış|^Bank/i, $t('Yatış')],
  [/^Pedal/i, $t('Pedal')], [/^(Dümen|Rudder)/i, $t('Dümen')], [/^(Kolektif artır|Collective up)/i, $t('Kolektif')], [/^(Gaz artır|Throttle up)/i, $t('Gaz')],
  [/^(Art yakıcı|Afterburner)/i, $t('Art yakıcı')], [/^(İniş takımı|Lower \/ raise the landing gear)/i, $t('İniş takımı')], [/^Flap/i, $t('Flap')], [/^(Askıda tut|Olduğu yerde asılı|Hover hold)/i, $t('Askıda tut')],
  [/^(Otopilot(?! açıkken)|Autopilot)/i, $t('Otopilot')], [/^(Kamera|Change camera)/i, $t('Kamera')], [/^(Kokpit|Cockpit)/i, $t('Kokpit')], [/^(Arkaya bak|Look back)/i, $t('Arkaya bak')],
  [/^(Duraklat|Pause)/i, $t('Duraklat')], [/^(Yardım|Help)/i, $t('Tüm kontroller')],
];
const PRIORITY = {
  airliner: [$t('Burun'), $t('Yatış'), $t('Dümen'), $t('Gaz'), $t('İniş takımı'), $t('Flap'), $t('Otopilot'), $t('Kamera'), $t('Kokpit'), $t('Tüm kontroller')],
  fighter: [$t('Burun'), $t('Yatış'), $t('Dümen'), $t('Gaz'), $t('Art yakıcı'), $t('İniş takımı'), $t('Kamera'), $t('Kokpit'), $t('Duraklat'), $t('Tüm kontroller')],
  helicopter: [$t('Cyclic ileri / geri'), $t('Cyclic yan'), $t('Pedal'), $t('Kolektif'), $t('Askıda tut'), $t('Kamera'), $t('Kokpit'), $t('Arkaya bak'), $t('Duraklat'), $t('Tüm kontroller')],
};
let inputModPromise = null;
const bindingRows = new Map();          // category → [[keys, label], …] | null
/** Promise<[keys, label][] | null> built from createInput(null).bindings for the category (null → use the static list). */
function controlRows(category) {
  if (bindingRows.has(category)) return Promise.resolve(bindingRows.get(category));
  if (!inputModPromise) inputModPromise = loadCode(() => import(new URL('../flight/input.js', import.meta.url).href)).catch(() => null);
  return inputModPromise.then((mod) => {
    let rows = null;
    try {
      const inp = mod && mod.createInput ? mod.createInput(null) : null;
      if (inp && typeof inp.setAircraft === 'function') inp.setAircraft({ category, abDetent: category === 'fighter' ? 0.9 : null });
      const list = inp && Array.isArray(inp.bindings) ? inp.bindings : [];
      const found = new Map();
      for (const b of list) {
        const label = String(b.label || '');
        const hit = SHORT.find(([re]) => re.test(label));
        if (!hit || found.has(hit[1])) continue;
        let keys = String(b.keys || '').split('·')[0].trim();
        if (hit[1] === $t('Art yakıcı')) keys = MENU_CONTROLS.fighter.find((r) => r[1] === hit[1])[0];   // (the throttle key of the platform)
        if (hit[1] === $t('Tüm kontroller')) keys = keys.split('/')[0].trim();
        found.set(hit[1], [keys, hit[1]]);
      }
      rows = (PRIORITY[category] || PRIORITY.airliner).map((k) => found.get(k)).filter(Boolean);
      if (rows.length < 6) rows = null;
    } catch { rows = null; }
    bindingRows.set(category, rows);
    return rows;
  });
}
const thumbCache = new Map();     // 'id' / 'id|livery' → Promise<string|null> (resolved thumbnail URL)
const probeImage = (url) => (url ? new Promise((res) => {
  const img = new Image();
  img.onload = () => res(img.naturalWidth > 8 ? url : null);
  img.onerror = () => res(null);
  img.src = url;
}) : null);

/**
 * Resolve an aircraft's menu thumbnail (from its model module), or null. With a display livery id (src/aircraft/
 * livery.js): thumb_<livery>.jpg next to the standard thumbnail (blender/aircraft/<id>/make_all.sh renders one per
 * livery), the standard one when that is missing.
 */
export function loadThumbnail(id, livery = '') {
  if (typeof shared.thumbOverride === 'function') return Promise.resolve(shared.thumbOverride(id, livery));   // dev preview hook
  const key = livery ? `${id}|${livery}` : id;
  if (!thumbCache.has(key)) {
    const p = livery && /^[a-z0-9_-]+$/i.test(livery)
      ? loadCode(() => import(new URL(`../aircraft/${id}/model.js`, import.meta.url).href))
        .then((m) => (m && m.model && m.model.thumbnail ? assetUrl(rootUrl(m.model.thumbnail.replace(/thumb\.jpg$/, `thumb_${livery}.jpg`))) : null))
        .then(probeImage)
        .catch(() => null)
        .then((url) => url || loadThumbnail(id))
      : loadCode(() => import(new URL(`../aircraft/${id}/model.js`, import.meta.url).href))
        .then((m) => (m && m.model && m.model.thumbnail ? assetUrl(rootUrl(m.model.thumbnail)) : null))   // §9: ?v=<hash>
        .then(probeImage)
        .catch(() => null);
    thumbCache.set(key, p);
  }
  return thumbCache.get(key);
}

/** Split a spawn name like "SFO · Pist 28R (batı, körfez)" into { title, detail }. */
export function spawnLabel(s) {
  let name = String(s.name || s.id || '');
  const dot = name.indexOf('·');
  if (dot >= 0) name = name.slice(dot + 1).trim();
  const m = name.match(/^(.*?)\s*\((.*)\)\s*$/);
  return m ? { title: m[1], detail: m[2] } : { title: name, detail: '' };
}
export function spawnIdent(s) {
  if (s.airborne || s.altitude) return null;
  const m = String(s.id || '').match(/-([0-9]{2}[LRC]?)$/);
  return m ? m[1] : null;
}
export function groupSpawns(spawns) {
  const groups = [];
  const byKey = new Map();
  const keyOf = (s) => (s.airborne || s.altitude ? 'AIR' : s.airport || String(s.id).split('-')[0]);
  for (const s of spawns) {
    const k = keyOf(s);
    if (!byKey.has(k)) { const g = { key: k, items: [] }; byKey.set(k, g); groups.push(g); }
    byKey.get(k).items.push(s);
  }
  const order = [...AIRPORT_ORDER, 'AIR'];
  groups.sort((a, b) => (order.indexOf(a.key) < 0 ? 99 : order.indexOf(a.key)) - (order.indexOf(b.key) < 0 ? 99 : order.indexOf(b.key)));
  return groups;
}

const CSS = `
.gkm { position: fixed; inset: 0; z-index: 30; overflow: hidden; overflow: clip; color: var(--gk-fg); font-family: var(--gk-sans);
  background: #0a1322; --u: 1; --u1: calc(1px * var(--u));
  -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none; font-variant-numeric: tabular-nums; }
.gkm * { box-sizing: border-box; }
.gkm button { font: inherit; color: inherit; }

/* ---------- scene ---------- */
.gkm-sky { position: absolute; inset: -4%; will-change: transform;
  background:
    radial-gradient(circle at var(--sunx, 40%) 64%, rgba(255, 246, 220, .95) 0, rgba(255, 214, 150, .8) 1.6%, rgba(255, 170, 100, .35) 5%, rgba(255, 140, 90, 0) 16%),
    radial-gradient(ellipse 38% 26% at var(--sunx, 40%) 64%, rgba(255, 170, 110, .75), rgba(255, 130, 85, .3) 45%, rgba(255, 120, 80, 0) 75%),
    radial-gradient(ellipse 90% 34% at var(--sunx, 40%) 66%, rgba(255, 128, 84, .5), rgba(255, 128, 84, 0) 72%),
    linear-gradient(180deg, #050b18 0%, #0b1830 20%, #1b2b4d 38%, #43406a 50%, #9b5f6f 58.5%, #e0845f 63%, #f5ad78 65.5%, #1d2338 66%, #0b1322 100%); }
.gkm-stars { position: absolute; inset: 0 0 50% 0; opacity: .55;
  background-image:
    radial-gradient(1px 1px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 22% 8%, #fff, transparent),
    radial-gradient(1.2px 1.2px at 35% 22%, #fff, transparent), radial-gradient(1px 1px at 48% 12%, #fff, transparent),
    radial-gradient(1px 1px at 63% 6%, #fff, transparent), radial-gradient(1.3px 1.3px at 71% 19%, #fff, transparent),
    radial-gradient(1px 1px at 83% 11%, #fff, transparent), radial-gradient(1px 1px at 91% 25%, #fff, transparent),
    radial-gradient(1px 1px at 5% 30%, #fff, transparent), radial-gradient(1px 1px at 57% 27%, #fff, transparent);
  mask-image: linear-gradient(180deg, #000 0%, transparent 80%); -webkit-mask-image: linear-gradient(180deg, #000 0%, transparent 80%);
  animation: gkm-twinkle 6s ease-in-out infinite alternate; }
@keyframes gkm-twinkle { from { opacity: .35; } to { opacity: .65; } }
.gkm-scene { position: absolute; left: -3%; width: 106%; top: 40%; height: 60%;
  will-change: transform; }
.gkm-scene > * { position: absolute; inset: 0; width: 100%; height: 100%; display: block; overflow: visible; }
/* Everything that moves is its own compositor layer animated by transform / opacity only (layerScene() splits the
   scene SVG): the fog bands are separate SVG layers, the sun streaks HTML boxes. Animated SVG children (and the CTA
   sheen's former left) made the main thread restyle, lay out and repaint the menu 60 times a second. */
.gm-far { fill: #3a3553; opacity: .85; }
.gm-city { fill: #2e2d45; }
.gm-near { fill: #10141f; }
.gm-bridge path { fill: #0b0f1b; }
.gm-bridge .gm-tower { stroke: rgba(255, 140, 90, .28); stroke-width: .8; }
.gm-bridge .gm-cable { fill: none; stroke: #0c101c; stroke-width: 3.2; }
.gm-bridge .gm-susp { fill: none; stroke: #0c101c; stroke-width: .9; opacity: .9; }
.gm-bridge .gm-rim { fill: none; stroke-width: 1.2; opacity: .75; }

/* the backdrop stays quiet behind the menu: the sky, the map's skyline faint at the bottom, no sun streaks or jet */
.gkm-streaks { display: none; }
.gm-streak { display: none; }
.gm-fog { opacity: .75; }
.gm-fog-front { opacity: .5; }
/* the fog layers span the scene (1600 user units): -7.5 % … 3.75 % = −120 … 60 units, as the bands moved before */
.gkm-scene > .gm-fog-back { animation: gkm-fog 70s linear infinite alternate; }
.gkm-scene > .gm-fog-front { animation: gkm-fog 46s linear infinite alternate-reverse; }
@keyframes gkm-fog { from { transform: translateX(-7.5%); } to { transform: translateX(3.75%); } }
.gkm-scene { opacity: .22; }
.gkm-scrim { position: absolute; inset: 0; pointer-events: none;
  background:
    linear-gradient(90deg, rgba(4, 8, 16, .82) 0%, rgba(4, 8, 16, .55) 45%, rgba(4, 8, 16, .35) 100%),
    linear-gradient(0deg, rgba(3, 6, 12, .7) 0%, rgba(3, 6, 12, 0) 40%); }
/* night (the "Gece" choice): a moonless sky instead of the dusk */
.gkm.gkm-night .gkm-sky { background:
    radial-gradient(ellipse 70% 30% at 50% 70%, rgba(70, 110, 190, .22), rgba(70, 110, 190, 0) 70%),
    linear-gradient(180deg, #02050c 0%, #050b18 40%, #0b1730 64%, #070c18 66%, #04070e 100%); }
.gkm.gkm-night .gkm-stars { opacity: .9; }
.gkm.gkm-night .gkm-scene { opacity: .16; }

/* ---------- layout: top bar · aircraft (left) · start panel (right) · credit line ---------- */
.gkm-ui { position: absolute; inset: 0; display: grid;
  grid-template-columns: minmax(0, 1fr) calc(560 * var(--u1)); grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas: "top top" "main side" "credit credit";
  column-gap: calc(40 * var(--u1)); row-gap: calc(20 * var(--u1));
  padding: calc(24 * var(--u1)) calc(40 * var(--u1)) calc(12 * var(--u1)); }
.gkm-top { grid-area: top; display: flex; align-items: center; gap: calc(16 * var(--u1)); min-width: 0; animation: gkm-in .7s cubic-bezier(.2, .8, .2, 1) both; }
.gkm-main { grid-area: main; display: flex; flex-direction: column; min-height: 0; min-width: 0; animation: gkm-in .7s .08s cubic-bezier(.2, .8, .2, 1) both; }
.gkm-side { grid-area: side; animation: gkm-in .7s .14s cubic-bezier(.2, .8, .2, 1) both; }
.gkm-credit { grid-area: credit; }
@keyframes gkm-in { from { opacity: 0; transform: translateY(calc(12 * var(--u1))); } to { opacity: 1; transform: none; } }
.gkm.gkm-out { animation: gkm-out .45s cubic-bezier(.4, 0, .2, 1) forwards; pointer-events: none; }
@keyframes gkm-out { to { opacity: 0; transform: scale(1.02); } }

/* ---------- top bar ---------- */
.gkm-brand { display: flex; align-items: baseline; gap: calc(14 * var(--u1)); min-width: 0; flex: 0 1 auto; }
.gkm-brand h1 { margin: 0; font-family: var(--gk-display); font-size: calc(24 * var(--u1)); line-height: 1.1; font-weight: 800; letter-spacing: -.02em; color: #fff; }
.gkm-sub { font-size: calc(11.5 * var(--u1)); font-weight: 700; letter-spacing: .3em; text-transform: uppercase; color: var(--gk-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.gkm-top-r { margin-left: auto; display: flex; gap: calc(8 * var(--u1)); }
.gkm-top-r button { display: inline-flex; align-items: center; gap: calc(7 * var(--u1)); padding: calc(6 * var(--u1)) calc(12 * var(--u1)); border-radius: calc(9 * var(--u1));
  border: 1px solid rgba(255, 255, 255, .14); background: rgba(10, 16, 28, .7); color: rgba(236, 244, 255, .88) !important; cursor: pointer;
  font: 650 calc(12.5 * var(--u1)) var(--gk-sans) !important; transition: background .15s, border-color .15s; white-space: nowrap; }
.gkm-top-r button:hover { background: rgba(255, 255, 255, .1); border-color: rgba(255, 255, 255, .28); }
.gkm-top-r button.gkm-duel { color:#ffd2b3; border-color:#e9844e99; background:#451f19c9; font-weight:750; }
.gkm-top-r button.gkm-duel:hover { background:#703326; color:white; }
.gkm-top-r button.gkm-about svg { display:none; }
@media (max-width: 470px) {
  .gkm .gkm-sub, .gkm .gkm-duel svg, .gkm .gkm-top-r button svg { display:none; }
  .gkm.gkm-touch .gkm-top-r button { padding:4px 6px !important; font-size:11px !important; }
}
.gkm-top-r button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.gkm-top-r button[aria-expanded="true"] { border-color: rgba(255, 140, 90, .7); }
.gkm-top-r svg { width: calc(14 * var(--u1)); height: calc(14 * var(--u1)); }
.gkm-top-r kbd { font: 700 calc(10 * var(--u1)) var(--gk-sans); padding: 0 calc(5 * var(--u1)); border-radius: 4px; color: var(--gk-dim);
  background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .14); }

/* controls card ("Kontroller", F1) */
.gkm-ctrl { position: absolute; z-index: 8; top: calc(64 * var(--u1)); right: calc(40 * var(--u1)); width: calc(420 * var(--u1));
  padding: calc(14 * var(--u1)) calc(16 * var(--u1)); border-radius: calc(14 * var(--u1));
  background: #0c1424; border: 1px solid rgba(255, 255, 255, .14); box-shadow: 0 20px 50px rgba(0, 0, 0, .5); }
.gkm-ctrl[hidden] { display: none; }
.gkm-ctrl-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: calc(4 * var(--u1)) calc(16 * var(--u1)); margin: calc(8 * var(--u1)) 0 calc(12 * var(--u1)); }
.gkm-ctrl-row { display: flex; align-items: center; justify-content: space-between; gap: calc(6 * var(--u1)); font-size: calc(12 * var(--u1)); color: rgba(226, 236, 250, .82); min-width: 0; }
.gkm-ctrl-row > span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.gkm-ctrl-row .gk-keys kbd { font-size: calc(10 * var(--u1)); padding: calc(1 * var(--u1)) calc(5 * var(--u1)); border-radius: 5px; }
.gkm-keys { display: flex; flex-wrap: wrap; gap: calc(6 * var(--u1)) calc(16 * var(--u1)); padding-top: calc(10 * var(--u1)); border-top: 1px solid rgba(255, 255, 255, .08);
  font-size: calc(11.5 * var(--u1)); color: var(--gk-dim); }
.gkm-keys span { display: inline-flex; align-items: center; gap: calc(5 * var(--u1)); }
.gkm-keys kbd { font: 600 calc(10.5 * var(--u1)) var(--gk-sans); padding: calc(1 * var(--u1)) calc(6 * var(--u1)); border-radius: 5px; color: var(--gk-fg);
  background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .14); }

.gkm-h { font-size: calc(11 * var(--u1)); font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: var(--gk-dim); }

/* ---------- selected aircraft ---------- */
.gkm-hero { min-width: 0; }
.gkm-hero.gkm-swap { animation: gkm-swap .35s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes gkm-swap { from { opacity: 0; transform: translateX(calc(-10 * var(--u1))); } to { opacity: 1; transform: none; } }
.gkm-chip { display: inline-flex; align-items: center; gap: calc(7 * var(--u1)); padding: calc(3 * var(--u1)) calc(10 * var(--u1));
  border-radius: 999px; border: 1px solid rgba(255, 255, 255, .18); color: rgba(236, 244, 255, .8);
  font-size: calc(10.5 * var(--u1)); font-weight: 700; letter-spacing: .16em; text-transform: uppercase; }
.gkm-hero h2 { margin: calc(10 * var(--u1)) 0 calc(8 * var(--u1)); font-family: var(--gk-display); font-size: calc(46 * var(--u1));
  line-height: 1.04; font-weight: 780; letter-spacing: -.025em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkm-blurb { margin: 0; max-width: calc(620 * var(--u1)); font-size: calc(15 * var(--u1)); line-height: 1.5; color: rgba(226, 236, 250, .78);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gkm-specs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.45fr); gap: calc(10 * var(--u1)); margin-top: calc(16 * var(--u1)); max-width: calc(640 * var(--u1)); }
.gkm-spec { padding: calc(9 * var(--u1)) calc(12 * var(--u1)); border-radius: calc(10 * var(--u1)); min-width: 0;
  background: rgba(255, 255, 255, .045); border: 1px solid rgba(255, 255, 255, .08); }
.gkm-spec b { display: block; font-size: calc(10 * var(--u1)); font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: var(--gk-dim); }
.gkm-spec span { display: block; margin-top: calc(4 * var(--u1)); font-size: calc(14.5 * var(--u1)); font-weight: 680; line-height: 1.25; color: var(--gk-fg);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkm-spec small { display: block; margin-top: calc(1 * var(--u1)); font-size: calc(11.5 * var(--u1)); font-weight: 550; color: var(--gk-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkm-extra { display: none; }
.gkm-paint { display: flex; flex-wrap: nowrap; align-items: center; gap: calc(8 * var(--u1)); margin-top: calc(8 * var(--u1)); font-size: calc(12.5 * var(--u1)); color: var(--gk-dim); min-width: 0; overflow-x: auto; scrollbar-width: none; }
.gkm-paint::-webkit-scrollbar { display: none; }
.gkm-paint > span { margin-right: calc(6 * var(--u1)); }
.gkm-paint button { flex: 0 0 auto; display: inline-flex; align-items: center; gap: calc(8 * var(--u1)); padding: calc(5 * var(--u1)) calc(14 * var(--u1)) calc(5 * var(--u1)) calc(7 * var(--u1)); border-radius: 999px;
  border: 1px solid var(--gk-line); background: rgba(255, 255, 255, .04); color: var(--gk-fg); font: inherit; font-size: calc(13.5 * var(--u1)); font-weight: 650; cursor: pointer; white-space: nowrap; }
.gkm-paint button[aria-checked="true"] { border-color: rgba(255, 140, 90, .9); background: rgba(255, 107, 61, .16); box-shadow: 0 0 0 1px rgba(255, 120, 70, .45); }
.gkm-touch .gkm-paint button { font-size: inherit; }   /* (phones: the row's 11.5px, touch-menu.js) */
.gkm-paint button:hover { border-color: rgba(255, 255, 255, .3); }
.gkm-paint button:focus-visible { outline: 2px solid var(--gk-teal); outline-offset: 2px; }
.gkm-paint i { width: calc(18 * var(--u1)); height: calc(18 * var(--u1)); border-radius: 50%; border: 1px solid rgba(255, 255, 255, .35); }

.pf-body { fill: rgba(140, 190, 255, .07); stroke: rgba(190, 220, 255, .82); stroke-width: .55; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.pf-canopy { fill: rgba(190, 220, 255, .2); stroke: rgba(190, 220, 255, .6); stroke-width: .4; vector-effect: non-scaling-stroke; }
.pf-nacelle { fill: rgba(140, 190, 255, .1); stroke: rgba(190, 220, 255, .75); stroke-width: .5; vector-effect: non-scaling-stroke; }
.pf-line { fill: none; stroke: rgba(190, 220, 255, .38); stroke-width: .4; stroke-dasharray: 2 2; vector-effect: non-scaling-stroke; }
.pf-disc { fill: rgba(140, 190, 255, .05); stroke: rgba(190, 220, 255, .4); stroke-width: .4; stroke-dasharray: 3 2; vector-effect: non-scaling-stroke; }
.pf-blade { fill: none; stroke: rgba(190, 220, 255, .7); stroke-width: 1.6; stroke-linecap: round; }
.pf-hub { fill: rgba(190, 220, 255, .8); }

/* ---------- aircraft cards: two rows, including the display jets ---------- */
.gkm-cards { margin-top: calc(28 * var(--u1)); min-width: 0; }
.gkm-cards-h { display: flex; align-items: baseline; gap: calc(12 * var(--u1)); margin: 0 0 calc(10 * var(--u1)); }
.gkm-cards-h .gkm-n { color: var(--gk-faint, rgba(208, 222, 240, .45)); letter-spacing: .12em; }
.gkm-row { display: grid; grid-template-columns: repeat(var(--fleet-cols, 4), minmax(0, 1fr)); gap: calc(14 * var(--u1)); max-width: calc(780 * var(--u1)); }
.gkm-card { position: relative; display: block; text-align: left; padding: 0; overflow: hidden; cursor: pointer; min-width: 0;
  border-radius: calc(12 * var(--u1)); border: 1px solid rgba(255, 255, 255, .1); background: #0d1626;
  transition: border-color .2s, box-shadow .2s, background .2s; outline: none; }
.gkm-card:hover { border-color: rgba(255, 255, 255, .26); }
.gkm-card[aria-checked="true"] { border-color: rgba(255, 140, 90, .9); background: #1a1a24; box-shadow: 0 0 0 1px rgba(255, 120, 70, .55); }
.gkm-card:focus-visible { box-shadow: 0 0 0 2px #fff, 0 0 0 4px rgba(255, 107, 61, .6); }
.gkm-card-img { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: var(--cg, linear-gradient(160deg, #26405f, #0d1626)); }
.gkm-card-img img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.gkm-card-img .pf { position: absolute; inset: 4% 8%; width: 84%; height: 92%; }
.gkm-card-img .pf .pf-body { fill: rgba(235, 244, 255, .9); stroke: rgba(255, 255, 255, .95); }
.gkm-card-img .pf .pf-canopy { fill: rgba(30, 50, 80, .7); stroke: none; }
.gkm-card-img .pf .pf-nacelle { fill: rgba(220, 232, 248, .95); stroke: rgba(255, 255, 255, .8); }
.gkm-card-img .pf .pf-line { stroke: rgba(40, 60, 90, .35); }
.gkm-card-img .pf .pf-disc { fill: rgba(255, 255, 255, .08); stroke: rgba(255, 255, 255, .35); }
.gkm-card-img .pf .pf-blade { stroke: rgba(235, 244, 255, .9); }
.gkm-card-body { padding: calc(8 * var(--u1)) calc(11 * var(--u1)) calc(9 * var(--u1)); }
.gkm-card-name { font-size: calc(13.5 * var(--u1)); font-weight: 700; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkm-card-key { position: absolute; top: calc(8 * var(--u1)); left: calc(8 * var(--u1)); z-index: 2; min-width: calc(20 * var(--u1)); height: calc(20 * var(--u1));
  padding: 0 calc(5 * var(--u1)); border-radius: calc(6 * var(--u1)); display: grid; place-items: center;
  font: 700 calc(11 * var(--u1)) var(--gk-mono); color: rgba(255, 255, 255, .85); background: rgba(6, 10, 18, .6); border: 1px solid rgba(255, 255, 255, .18); }
.gkm-card[aria-checked="true"] .gkm-card-key { border-color: rgba(255, 140, 90, .9); color: #ffd9c4; }
.gkm-card-cat { position: absolute; top: calc(8 * var(--u1)); right: calc(8 * var(--u1)); z-index: 2; font-size: calc(9.5 * var(--u1)); font-weight: 700;
  letter-spacing: .14em; text-transform: uppercase; padding: calc(3 * var(--u1)) calc(7 * var(--u1)); border-radius: 999px;
  background: rgba(6, 10, 18, .6); color: rgba(255, 255, 255, .82); border: 1px solid rgba(255, 255, 255, .14); }

/* ---------- missions + streak: one row at the bottom of the left column ---------- */
.gkm-strip { margin-top: auto; padding-top: calc(20 * var(--u1)); display: flex; align-items: center; gap: calc(10 * var(--u1)); min-width: 0; }
.gkm-strip .gkr-strip { margin: 0; flex: 0 0 auto; flex-wrap: nowrap; }
.gkm-strip .gkr-cd { display: none; }
.gkm-strip .gkr-pill { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgba(10, 16, 28, .7); border-color: rgba(255, 170, 110, .35); }
.gkm-strip .gkmm-entry { margin: 0; flex: 1 1 auto; flex-wrap: nowrap; min-width: 0; gap: calc(10 * var(--u1)); }
.gkm-strip .gkmm-eb { flex: 0 1 auto; min-width: 0; padding: calc(7 * var(--u1)) calc(12 * var(--u1)); border-radius: calc(11 * var(--u1));
  -webkit-backdrop-filter: none; backdrop-filter: none; background: rgba(10, 16, 28, .7); }
.gkm-strip .gkmm-eb.main { flex-shrink: 0; background: rgba(10, 16, 28, .7); border-color: rgba(255, 255, 255, .22); }
.gkm-strip .gkmm-eb b { font-size: calc(13.5 * var(--u1)); overflow: hidden; text-overflow: ellipsis; }
.gkm-strip .gkmm-eb small { font-size: calc(11 * var(--u1)); }
.gkm-strip .gkmm-eb svg { width: calc(18 * var(--u1)); height: calc(18 * var(--u1)); }

/* ---------- start panel ---------- */
.gkm-side { display: flex; flex-direction: column; min-height: 0; min-width: 0; border-radius: calc(18 * var(--u1));
  background: rgba(9, 14, 25, .88); border: 1px solid rgba(255, 255, 255, .1);
  box-shadow: 0 24px 60px rgba(0, 0, 0, .35); overflow: hidden; }
.gkm-side-top { padding: calc(14 * var(--u1)) calc(16 * var(--u1)) 0; }
.gkm-maps { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; padding: 3px; border-radius: 12px; background: rgba(255, 255, 255, .06); }
.gkm-maps button, .gkm-tod button, .gkm-seg button { padding: max(6px, calc(7 * var(--u1))) 4px; border: 0; border-radius: 9px; background: none; cursor: pointer; color: var(--gk-dim) !important;
  font: 700 max(12px, calc(12.5 * var(--u1))) var(--gk-sans) !important; white-space: nowrap; }
.gkm-maps [aria-checked=true], .gkm-tod [aria-checked=true], .gkm-seg [aria-checked=true] { color: #ffe2d2 !important; background: rgba(255, 107, 61, .12); box-shadow: inset 0 0 0 1px rgba(255, 130, 80, .6); }
.gkm-maps button:focus-visible, .gkm-tod button:focus-visible, .gkm-seg button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.gkm-side-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: calc(240 * var(--u1)) minmax(0, 1fr); gap: calc(16 * var(--u1));
  padding: calc(14 * var(--u1)) calc(16 * var(--u1)) 0; }
.gkm-side-map { display: flex; flex-direction: column; gap: calc(12 * var(--u1)); min-width: 0; }
.gkm-side-map .gkm-map { width: 100%; border-radius: calc(12 * var(--u1)); box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
.gkm-side-map .gkm-map-cap { display: none; }   /* (the chosen start is written once, under the map) */
.gkm-pick { min-width: 0; }
.gkm-sel { margin-top: calc(4 * var(--u1)); font-size: calc(16 * var(--u1)); font-weight: 700; letter-spacing: -.01em; line-height: 1.25;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gkm-sel-d { margin-top: calc(4 * var(--u1)); font-size: calc(12 * var(--u1)); color: var(--gk-dim); line-height: 1.4; }
.gkm-sel-d i { font: 600 calc(11.5 * var(--u1)) var(--gk-mono); font-style: normal; color: var(--gk-fg); }
.gkm-tod { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 3px; border-radius: 12px; background: rgba(255, 255, 255, .06); }
.gkm-tod[hidden] { display: none; }
.gkm-tod button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.gkm-tod svg { width: max(13px, calc(14 * var(--u1))); height: max(13px, calc(14 * var(--u1))); }
/* flight settings (free flight): one row each, a label and a two-way segment like the day / night one */
.gkm-sets { display: grid; gap: calc(8 * var(--u1)); min-width: 0; }
.gkm-set { display: grid; grid-template-columns: calc(58 * var(--u1)) minmax(0, 1fr); align-items: center; gap: calc(8 * var(--u1)); min-width: 0; }
.gkm-set[hidden] { display: none; }
.gkm-set > .gkm-h { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkm-set-i { display: none; color: var(--gk-dim); }
.gkm-set-n { grid-column: 2; margin-top: calc(-2 * var(--u1)); font-size: calc(11 * var(--u1)); line-height: 1.35; color: var(--gk-dim); }
.gkm-set-i svg { display: block; width: 16px; height: 16px; }
.gkm-seg { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; padding: 3px; border-radius: 12px; background: rgba(255, 255, 255, .06); min-width: 0; }
.gkm-seg button { overflow: hidden; text-overflow: ellipsis; }
.gkm .loading-world .gkm-map, .gkm .loading-world .gkm-pick { display:none; }
.gkm .loading-world .gkm-list { visibility:hidden; }
.gkm .gkm-map-ready:not([hidden]) { display:grid; place-items:center; width:100%; aspect-ratio:1.06;
  border-radius:14px; background:#102137 center/cover; font-weight:600; color:#eff6ff; text-shadow:0 1px 4px #000; }
.gkm .gkm-fly:disabled { opacity:.55; cursor:wait; }
.gkm .gkm-plan{background:#13313c;color:#98edda;border:1px solid #3b716f;border-radius:8px;padding:8px 10px;font:700 13px var(--gk-sans);cursor:pointer;margin-bottom:6px}
.gkm .gkm-plan:hover{background:#204650}.gkm .gkm-plan:focus-visible{outline:2px solid white}
.gkm-world-input, .gkm-world-dest { position: relative; margin: 2px 0 8px; }
.gkm-world-input input, .gkm-world-dest input { width: 100%; min-width: 0; border: 1px solid rgba(255,255,255,.22); border-radius: 8px; font: 600 max(12px,calc(13 * var(--u1))) var(--gk-sans); color: #fff; background: #141b29; padding: 8px; }
.gkm-world-input input:focus, .gkm-world-dest input:focus { outline: 1px solid #ff8754; }
.gkm-world-results:not(:empty) { position: absolute; top: 100%; left: 0; right: 0; z-index: 8; border: 1px solid #394052; border-radius: 8px; background: #111927; box-shadow: 0 6px 18px #0008; max-height: min(265px,32vh); overflow-y: auto; }
.gkm-world-results > * { display: block; background: none; border: none; text-align: left; color: #d6dfee; padding: 9px; width: 100%; font: 600 max(12px,calc(13 * var(--u1))) var(--gk-sans); }
.gkm-world-results button:hover, .gkm-world-results button:focus-visible { background: #4d302b; cursor: pointer; }
.gkm-list { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.gkm-list > .gkm-h { padding: 0 calc(8 * var(--u1)) calc(4 * var(--u1)); }
.gkm-spawns { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: calc(4 * var(--u1)) 0 calc(12 * var(--u1)); scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.2) transparent;
  -webkit-mask-image: linear-gradient(180deg, transparent, #000 12px, #000 calc(100% - 14px), transparent); mask-image: linear-gradient(180deg, transparent, #000 12px, #000 calc(100% - 14px), transparent); }
.gkm-spawn, .gkm-group-h { scroll-margin: 14px 0; }
.gkm-group { margin-top: calc(6 * var(--u1)); }
.gkm-group-h { display: flex; align-items: center; gap: calc(8 * var(--u1)); padding: calc(4 * var(--u1)) calc(8 * var(--u1)) calc(3 * var(--u1));
  font-size: calc(12 * var(--u1)); font-weight: 650; color: rgba(236, 244, 255, .86); min-width: 0; }
.gkm-group-h > span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.gkm-group-h .gkm-code { flex: 0 0 auto; font: 700 calc(10.5 * var(--u1)) var(--gk-mono); letter-spacing: .06em; padding: calc(2 * var(--u1)) calc(6 * var(--u1));
  border-radius: calc(5 * var(--u1)); background: rgba(255, 255, 255, .08); color: var(--gk-dim); }
.gkm-group-h .gkm-mil { flex: 0 0 auto; font-size: calc(9.5 * var(--u1)); font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #9fd0ff; }
.gkm-group-h::after { content: ""; flex: 1; min-width: calc(8 * var(--u1)); height: 1px; background: linear-gradient(90deg, rgba(255, 255, 255, .12), transparent); }
.gkm-spawn { position: relative; display: grid; grid-template-columns: calc(44 * var(--u1)) minmax(0, 1fr); align-items: center; gap: calc(10 * var(--u1));
  width: 100%; text-align: left; cursor: pointer; padding: calc(5 * var(--u1)) calc(8 * var(--u1)); margin: calc(1 * var(--u1)) 0;
  border-radius: calc(10 * var(--u1)); border: 1px solid transparent; background: transparent; outline: none; transition: background .15s, border-color .15s; }
.gkm-spawn:hover { background: rgba(255, 255, 255, .055); }
.gkm-spawn:focus-visible { border-color: rgba(255, 255, 255, .6); }
.gkm-spawn[aria-checked="true"] { background: rgba(255, 107, 61, .1); border-color: rgba(255, 130, 80, .55); }
.gkm-sp-id { display: grid; place-items: center; height: calc(28 * var(--u1)); border-radius: calc(7 * var(--u1));
  font: 700 calc(13 * var(--u1)) var(--gk-mono); letter-spacing: -.02em; color: #fff; background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .1); }
.gkm-sp-id svg { width: calc(16 * var(--u1)); height: calc(16 * var(--u1)); }
.gkm-spawn[aria-checked="true"] .gkm-sp-id { border-color: rgba(255, 140, 90, .6); color: #ffe2d2; }
.gkm-sp-txt { min-width: 0; font-size: calc(13 * var(--u1)); font-weight: 600; line-height: 1.3; }
.gkm-sp-txt > span { display: flex; align-items: center; min-width: 0; }
.gkm-sp-txt .gkm-sp-t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.gkm-sp-txt small { display: block; font-size: calc(11 * var(--u1)); font-weight: 500; color: var(--gk-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkm-sp-txt small i { font: 600 calc(10.5 * var(--u1)) var(--gk-mono); font-style: normal; }
.gkm-sp-rec { flex: 0 0 auto; margin-left: calc(6 * var(--u1)); font-size: calc(8.5 * var(--u1)); font-weight: 800; letter-spacing: .1em;
  text-transform: uppercase; color: var(--gk-teal); border: 1px solid rgba(92, 242, 200, .5); padding: calc(1 * var(--u1)) calc(4 * var(--u1)); border-radius: 4px; }
.gkm-fly-wrap { padding: calc(12 * var(--u1)) calc(16 * var(--u1)) calc(16 * var(--u1)); border-top: 1px solid rgba(255, 255, 255, .07); }
.gkm-fly { position: relative; width: 100%; height: calc(56 * var(--u1)); display: flex; align-items: center; justify-content: space-between; gap: calc(12 * var(--u1));
  padding: 0 calc(18 * var(--u1)) 0 calc(22 * var(--u1)); border: 0; border-radius: calc(13 * var(--u1)); cursor: pointer; overflow: hidden;
  background: linear-gradient(135deg, #ff5d33 0%, #ff8a45 60%, #ffb257 100%); color: #1c0e06 !important; outline: none;
  box-shadow: 0 12px 30px rgba(255, 96, 50, .3), inset 0 1px 0 rgba(255, 255, 255, .45); transition: transform .2s cubic-bezier(.2, .8, .2, 1), box-shadow .2s; }
.gkm-fly:hover { transform: translateY(-1px); box-shadow: 0 16px 38px rgba(255, 96, 50, .42), inset 0 1px 0 rgba(255, 255, 255, .5); }
.gkm-fly:active { transform: translateY(1px) scale(.995); }
.gkm-fly:focus-visible { box-shadow: 0 0 0 2px #fff, 0 0 0 5px rgba(255, 107, 61, .55); }
.gkm-fly::after { content: ""; position: absolute; top: 0; bottom: 0; width: 40%; left: -60%; transform: skewX(-20deg);
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .4), transparent); animation: gkm-sheen 6s ease-in-out 1.5s infinite; }
/* (transform only: the box is 40 % of the button wide, so −60 % → 130 % of the button is +475 % of itself) */
@keyframes gkm-sheen { 0% { transform: translateX(0) skewX(-20deg); } 30%, 100% { transform: translateX(475%) skewX(-20deg); } }
.gkm-fly-t { font-family: var(--gk-display); font-size: calc(26 * var(--u1)); font-weight: 850; letter-spacing: .01em; line-height: 1; }
.gkm-fly-k { display: flex; align-items: center; gap: calc(8 * var(--u1)); }
.gkm-fly-k kbd { font: 700 calc(11 * var(--u1)) var(--gk-sans); padding: calc(3 * var(--u1)) calc(8 * var(--u1)); border-radius: calc(6 * var(--u1));
  background: rgba(40, 14, 0, .16); border: 1px solid rgba(40, 14, 0, .25); border-bottom-width: 2px; }
.gkm-fly-k svg { width: calc(22 * var(--u1)); height: calc(22 * var(--u1)); }

.gkm .gkp-hint.gkm-hint { position: absolute; left: calc(40 * var(--u1)); right: calc(640 * var(--u1)); top: auto; bottom: calc(100 * var(--u1)); transform: none;
  max-width: none; font-size: calc(12.5 * var(--u1)); z-index: 7; }   /* (between the aircraft grid and the missions row) */
/* the data credits (licences: OpenStreetMap ODbL, Copernicus, …) stay on screen */
.gkm-credit { min-width: 0; font-size: max(9.5px, calc(10 * var(--u1))); color: rgba(208, 222, 240, .45); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.gkm-credit:hover { color: rgba(208, 222, 240, .75); }
.gkm-touch-note { display: none; }

@media (prefers-reduced-motion: reduce) {
  .gkm *, .gkm { animation-duration: .001s !important; animation-iteration-count: 1 !important; }
}
`;

const CARD_GRADIENTS = {
  fighter: 'radial-gradient(ellipse at 30% 20%, #5d7896 0%, #2a3b55 45%, #111a2b 100%)',
  airliner: 'radial-gradient(ellipse at 30% 20%, #7fa6cc 0%, #3d5f86 45%, #152338 100%)',
  helicopter: 'radial-gradient(ellipse at 30% 20%, #7b8f6c 0%, #3d4f41 45%, #151f1c 100%)',
};

const PLANE_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
const STORES_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M12 6v4M4 14l4-3h9l3 3-3 3H8z"/></svg>';
const FLARE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/><circle cx="12" cy="12" r="1.6"/></svg>';
const FUEL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M6.5 8h6M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>';
const SUN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
const ARROW_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

/** maps (optional): { id, list: src/maps/index.js entries, load(id) → Promise<{ spawns }> }. */
/**
 * Splits the menu's scene SVG (src/ui/art.js / a map's sceneSVG: hills, bridge, water, `.gm-fog` bands, `.gm-streaks`)
 * into stacked layers with the same viewBox, in the same order: static runs stay SVG, each fog band becomes its own SVG
 * layer (animated as a whole by transform), the sun streaks become HTML boxes (opacity / scale animations). The
 * compositor then runs every loop without restyling or repainting the scene.
 */
function layerScene(scene) {
  const svg = scene.querySelector('svg');
  if (!svg) return;
  const defs = svg.querySelector('defs');
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const W = vb && vb.width ? vb.width : SCENE_VB.w, H = vb && vb.height ? vb.height : SCENE_VB.h;
  const layers = [];
  let run = null;
  const newSvg = () => {
    const l = svg.cloneNode(false);
    if (defs) l.appendChild(defs.cloneNode(true));
    layers.push(l);
    return l;
  };
  for (const node of [...svg.children]) {
    if (node === defs) continue;
    const cls = node.classList;
    if (cls && cls.contains('gm-fog')) {
      const l = newSvg();
      for (const c of cls) l.classList.add(c);    // the band's opacity and its animation move to the layer
      node.removeAttribute('class');
      l.appendChild(node);
      run = null;
    } else if (cls && cls.contains('gm-streaks')) {
      const box = document.createElement('div');
      box.className = 'gkm-streaks';
      for (const r of node.querySelectorAll('rect')) {
        const x = +r.getAttribute('x'), y = +r.getAttribute('y'), w = +r.getAttribute('width'), h = +r.getAttribute('height');
        const rx = +(r.getAttribute('rx') || 0);
        const i = document.createElement('i');
        i.style.cssText = `left:${(x / W) * 100}%;top:${(y / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%;`
          + `border-radius:${(rx / w) * 100}% / ${(rx / h) * 100}%;${r.style.animationDelay ? `animation-delay:${r.style.animationDelay};` : ''}`;
        box.appendChild(i);
      }
      layers.push(box);
      run = null;
    } else {
      if (!run) run = newSvg();
      run.appendChild(node);
    }
  }
  scene.replaceChildren(...layers);
}

/**
 * The menu's endless ambient loops, clocked from script at the rate each one needs. While any CSS animation runs, the
 * compositor draws a new frame on every display refresh, and a menu frame is expensive (the side panel, cards and
 * buttons blur what is behind them): ~7 ms of GPU-process CPU per frame on an M4 Max, the same whether the jet or only
 * the button sheen moves. Here the loops are paused and their time is set explicitly: fog, stars and the sun streaks
 * 15 times a second, the jet and the spawn-map ping 30 times (the jet while it crosses), the button sheen at the
 * display rate during its sweep, and nothing while a value cannot change (the jet's hidden part, the sheen's rest) or
 * the missions panel covers the scene.
 * The motion is the one the CSS describes; only its sample rate differs. Returns { adopt(), stop() }.
 */
const LOOP_RATE = { 'gkm-fog': 15, 'gkm-twinkle': 15, 'gkm-shimmer': 15, 'gkm-jet': 30, 'gkm-ping': 30, 'gkm-sheen': 0 };   // Hz (0 = every frame)
const LOOP_ACTIVE = { 'gkm-jet': 0.63, 'gkm-sheen': 0.31 };   // changing part of each iteration (fraction); constant after it
function createLoopClock(root) {
  const loops = [];
  let raf = 0, stopped = false, t0 = performance.now(), lastAdopt = -1;
  function adopt() {
    for (let i = loops.length - 1; i >= 0; i--) { const t = loops[i].a.effect && loops[i].a.effect.target; if (!t || !t.isConnected) loops.splice(i, 1); }
    const all = root.getAnimations ? root.getAnimations({ subtree: true }) : [];
    for (const a of all) {
      const name = a.animationName;
      if (!(name in LOOP_RATE) || loops.some((l) => l.a === a)) continue;
      const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
      if (!timing || timing.iterations !== Infinity) continue;   // (reduced motion: one short iteration, left to CSS)
      const base = (a.currentTime || 0) - (performance.now() - t0);
      a.pause();
      loops.push({ a, name, base, rate: LOOP_RATE[name], active: LOOP_ACTIVE[name] || 1, delay: timing.delay || 0, dur: timing.duration || 1, parked: false, tick: -1 });
    }
    if (!raf && loops.length && !stopped) raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    raf = 0;
    if (stopped || !root.isConnected) return;
    raf = requestAnimationFrame(frame);
    if (root.querySelector(':scope > .gkmm')) return;             // the missions panel covers the scene
    const el = performance.now() - t0, grid = Math.floor(el / (1000 / 30));
    if (grid % 30 === 0 && grid !== lastAdopt) { lastAdopt = grid; adopt(); }   // loops of re-rendered parts (spawn map ping)
    for (const l of loops) {
      const t = l.base + el;
      const every = l.rate ? Math.round(30 / l.rate) : 0;
      if (every && (grid % every !== 0 || grid === l.tick)) continue;
      const phase = ((t - l.delay) % l.dur + l.dur) % l.dur / l.dur;
      const changing = t >= l.delay && phase <= l.active;   // (before its delay a loop shows its resting style)
      if (!changing) { if (l.parked) continue; l.parked = true; } else l.parked = false;
      l.tick = grid;
      l.a.currentTime = t;
    }
  }
  return { adopt, stop() { stopped = true; if (raf) cancelAnimationFrame(raf); raf = 0; } };
}

export function createMenu(container, { aircraft = [], spawns = [], maps = null } = {}) {
  injectCSS('base', BASE_CSS);
  injectCSS('menu', CSS);
  injectCSS('spawnmap', SPAWN_MAP_CSS);
  injectCSS('route-picker', ROUTE_PICKER_CSS);
  const touch = touchMode();
  if (touch) injectCSS('menu-touch', MENU_TOUCH_CSS);
  return new Promise((resolve) => {
    const list = aircraft.filter(Boolean);
    // maps hook (src/maps/index.js): the start points, missions and credits of the chosen map; San Francisco keeps its keys
    let mapId = maps ? maps.id : 'sf', mapInfo = maps ? maps.list.find((m) => m.id === mapId) : null;
    const storeKey = () => (mapId === 'sf' ? STORE_KEY : `${STORE_KEY}.${mapId}`);
    const defSpawn = (a) => (a ? (mapId === 'sf' ? a.defaultSpawn : (mapInfo.defaultSpawns || {})[a.id]) : null);
    const stored = storageGet(storeKey()) || {};
    let acIndex = Math.max(0, list.findIndex((a) => a.id === (stored.aircraftId || (storageGet(STORE_KEY) || {}).aircraftId)));
    let spawnManual, spawnId, destination, pickedStart = false;
    // World keeps all runway ends available for other aircraft and saved
    // flights. Re-filter the full source on aircraft changes, never an
    // already filtered list. The map, radio buttons and keyboard share it.
    function filterStarts(a) {
      if (mapId !== 'world' || !mapInfo?.module?.startOptions) return false;
      const next = mapInfo.module.startOptions(mapInfo.spawns, mapInfo.runways.airports[0], a);
      if (next.length === spawns.length && next.every((s, i) => s === spawns[i])) return false;
      spawns = next;
      return true;
    }
    function initSpawn(st) {
      filterStarts(list[acIndex]);
      spawnManual = !!st.spawnManual && spawns.some((s) => s.id === st.spawnId);
      spawnId = spawnManual ? st.spawnId : defSpawn(list[acIndex]) || (spawns[0] && spawns[0].id);
      if (!spawns.some((s) => s.id === spawnId)) spawnId = spawns[0] ? spawns[0].id : null;
      destination = mapInfo?.cities?.some(c => c.id === st.destination) ? st.destination : '';
    }
    initSpawn(stored);
    // display liveries (src/aircraft/livery.js): the paint per aircraft, kept across maps; '' = the standard paint
    const liveries = storageGet(`${STORE_KEY}.liveries`) || {};
    // the offered liveries come from the asset build (model.liveriesUrl, src/aircraft/livery.js): none without one
    const liveryLists = new Map();   // aircraft id → [{ id, name, swatch }] (null while loading)
    const COLOR = /^#[0-9a-f]{3,8}$/i;
    function fetchLiveries(a) {
      if (!a || liveryLists.has(a.id)) return;
      liveryLists.set(a.id, null);
      loadCode(() => import(new URL(`../aircraft/${a.id}/model.js`, import.meta.url).href))
        .then((m) => (m && m.model && m.model.liveriesUrl ? assetData(m.model.liveriesUrl, 'json') : {}))
        .catch(() => ({}))
        .then((j) => {
          const out = [];
          for (const [id, e] of Object.entries(j || {})) {
            if (!e || !/^[a-z0-9_-]+$/i.test(id) || typeof e.name !== 'string') continue;
            const sw = Array.isArray(e.swatch) && e.swatch.length === 2 && e.swatch.every((c) => COLOR.test(c)) ? e.swatch : ['#202226', '#8a9096'];
            out.push({ id, name: tr(e.name).slice(0, 24), swatch: sw, default: e.default === true });
          }
          liveryLists.set(a.id, out);
          if (!closed) { const i = list.indexOf(a); if (i >= 0) cardThumb(i); }
          if (!closed && currentAircraft() === a && out.length) { renderHero(false); renderControls(); refresh(); }
        });
    }
    const liveriesOf = (a) => (a && liveryLists.get(a.id)) || [];
    // (while the list loads the stored choice stands: main.js drops an id the index does not have; no stored choice →
    // the index's default livery, null while the list loads = main.js picks it)
    const liveryFor = (a) => {
      if (!a) return '';
      if (!Object.prototype.hasOwnProperty.call(liveries, a.id)) {
        if (liveryLists.get(a.id) == null) return null;
        const d = liveriesOf(a).find((l) => l.default);
        return d ? d.id : '';
      }
      const id = liveries[a.id];
      return !id ? '' : liveryLists.get(a.id) === null || liveriesOf(a).some((l) => l.id === id) ? id : '';
    };
    let closed = false, hintBox = null;
    let wanted = '', flyThen = false;   // the map on its way, and that "Uç" waits for it

    const root = el('div', touch ? 'gkm gkm-touch' : 'gkm', container);
    root.setAttribute('lang', LANG);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', $t('İrtifa ana menü'));
    const sky = el('div', 'gkm-sky', root);
    el('div', 'gkm-stars', root);
    const scene = el('div', 'gkm-scene', root);
    const loopClock = createLoopClock(root);
    root.gkmLoops = loopClock;   // test hook (stop() freezes the ambient loops for screenshots)
    const sceneArt = () => { scene.innerHTML = mapInfo && mapInfo.sceneSVG ? mapInfo.sceneSVG(SCENE_VB) : goldenGateSceneSVG(); layerScene(scene); loopClock.adopt(); };   // maps hook
    sceneArt();
    el('div', 'gkm-scrim', root);
    // the menu in four places that never overlap (grid areas): the top bar, the aircraft (left), the start panel
    // (right) and the credit line; the missions / streak row sits at the bottom of the aircraft column
    const ui = el('div', 'gkm-ui', root);

    // ---- top bar: brand · Kontroller · Ayarlar · Künye
    const topBar = el('header', 'gkm-top', ui);
    const brand = el('div', 'gkm-brand', topBar);
    el('h1', null, brand, 'İrtifa');
    const sub = el('div', 'gkm-sub', brand, mapInfo ? mapInfo.title : $t('San Francisco Körfezi'));
    const topR = el('div', 'gkm-top-r', topBar);
    const duelBtn = el('button', 'gkm-duel', topR);
    duelBtn.type = 'button';
    duelBtn.setAttribute('aria-haspopup', 'dialog');
    duelBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 18Q11 18 13 10T21 4M16 2l5 2-1 5M3 6q4 0 7 4m4 6 7 5m-1-6 1 6-6 0"/></svg>';
    const duelText = el('span', null, duelBtn, 'Dogfight');
    let duelComing = false;
    duelBtn.addEventListener('click', async () => {
      if (closed || shared.modalOpen || duelComing) return;
      // (its code may take seconds on a bad connection: the menu goes on meanwhile, and whatever window is open by then stays alone)
      duelComing = true; let opened = false, failed = false;
      const wait = setTimeout(() => { duelText.textContent = $t('Yükleniyor…'); }, 300);
      try {
        const { chooseMatch } = await loadCode(() => import('../duel/lobby.js'));
        clearTimeout(wait); duelText.textContent = 'Dogfight';
        if (closed || shared.modalOpen) return;
        shared.modalOpen = opened = true;
        const selection = await chooseMatch({ map:mapId, city:currentSpawn()?.city, aircraft:currentAircraft()?.id, night, touch });
        if (!selection || closed) return;
        const jet = list.find(a => a.id === selection.aircraftId);
        if (!jet) return;
        closed = true;
        if (touch) enterFullscreen();
        const result = { ...selection, livery:liveryFor(jet), duel:selection.level, fuel:'unlimited' };
        shared.choice = { ...result, aircraftName:jet.name, spawnName:selection.spawn.name, category:jet.category };
        cleanup(); hintBox?.el?.remove();
        root.classList.add('gkm-out'); setTimeout(() => root.remove(),500);
        resolve(result);
      } catch (e) {
        console.warn('[duel] menu',e);
        failed = true; duelText.textContent = $t('Tekrar dene');
      } finally {
        clearTimeout(wait); duelComing = false; if (!failed) duelText.textContent = 'Dogfight';
        if (opened) { shared.modalOpen = false; if (!closed) duelBtn.focus({preventScroll:true}); }
      }
    });
    // online hook (src/online/): only where this page's server has rooms (tools/serve.mjs --online)
    onlineReady().then((ready) => {
      if (!ready || closed) return;
      const b = el('button', 'gkm-duel gkm-online', null, 'Online');
      b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog');
      duelBtn.after(b);
      let coming = false;
      b.addEventListener('click', async () => {
        if (closed || shared.modalOpen || wanted || coming) return;
        // (its code, and asking whether the player is still signed in, may take seconds on a bad connection: the menu goes on meanwhile,
        // what is chosen by then counts, and whoever has started something else or opened another window gets none of this)
        coming = true; let client = null, opened = false, failed = false;
        const wait = setTimeout(() => { b.textContent = $t('Yükleniyor…'); }, 300);
        const shown = () => { clearTimeout(wait); b.textContent = 'Online'; if (!opened && (closed || shared.modalOpen || wanted || !currentAircraft() || !currentSpawn())) return false; return shared.modalOpen = opened = true; };
        const now = () => { const a = currentAircraft(), s = currentSpawn(); return { map: mapId, spawnId: s?.id, spawnName: s?.name, aircraftId: a?.id, aircraftName: a?.name, night }; };
        try {
          const { openRoom } = await loadCode(() => import('../online/lobby.js'));
          client = await openRoom(now, '', shown, maps && (() => ({
            tabs: tabs.includes(mapInfo) ? tabs : [...tabs, mapInfo],
            current: { map: mapInfo, spawns }, load: maps.load, aircraft: currentAircraft(),
            plan: async (world, active) => {
              const { planWorld } = await loadCode(() => import('./world-planner.js'));
              if (!active()) return;
              const pair = await planWorld(world.field, world.arrival);
              if (!pair || !active()) return;
              const to = pair[1]?.id || null;
              if (mapId !== 'world') return world.selectAirport(pair[0].id, to);
              const changed = await chooseField(pair[0].id, false, to);
              if (!changed) throw Error('World route unavailable');
              return changed;
            },
          })));
        } catch (e) { console.warn('[online] menu', e); failed = true; } finally { clearTimeout(wait); coming = false; b.textContent = failed ? $t('Tekrar dene') : 'Online'; if (opened) shared.modalOpen = false; }
        const before = closed; if (client && !before) fly(client);
        if (client && (before || !closed)) client.leave();      // (nobody flies in it)
        if (opened && !closed) b.focus({ preventScroll: true });
      });
    });
    const ctrlBtn = el('button', 'gkm-ctrl-btn', topR);
    ctrlBtn.type = 'button';
    ctrlBtn.setAttribute('aria-expanded', 'false');
    ctrlBtn.append($t('Kontroller'));
    el('kbd', null, ctrlBtn, 'F1');
    const setBtn = el('button', 'gkm-prefs', topR);
    setBtn.setAttribute('aria-label', $t('Ayarlar'));
    setBtn.type = 'button';
    setBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    setBtn.append($t('Ayarlar'));
    const credBtn = el('button', 'gkm-about', topR, $t('Künye'));
    credBtn.setAttribute('aria-label', $t('Künye'));
    credBtn.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="10" cy="10" r="8"/><path d="M10 9v5m0-8v.25"/></svg>');
    credBtn.type = 'button';
    setBtn.addEventListener('click', () => openSettings(container));
    credBtn.addEventListener('click', () => openCredits(container, mapInfo));

    // ---- controls card (behind "Kontroller" / F1): the aircraft's basic keys and the menu's own keys
    const ctrl = el('div', 'gkm-ctrl', root);
    ctrl.hidden = true;
    ctrl.id = 'gkm-ctrl';
    ctrlBtn.setAttribute('aria-controls', ctrl.id);
    el('div', 'gkm-h', ctrl, $t('Temel kontroller'));
    const ctrlGrid = el('div', 'gkm-ctrl-grid', ctrl);
    const keysRow = el('div', 'gkm-keys', ctrl);
    const hint = (keys, label) => { const s = el('span', null, keysRow); for (const k of keys) el('kbd', null, s, k); s.append(label); };
    hint(['←', '→'], $t('uçak'));
    hint(['↑', '↓'], $t('başlangıç noktası'));
    hint(['1', '…', String(list.length)], $t('hızlı seçim'));
    hint(['Enter'], $t('uç'));
    function showControls(on) {
      ctrl.hidden = !on;
      ctrlBtn.setAttribute('aria-expanded', String(on));
    }
    ctrlBtn.addEventListener('click', (e) => { e.stopPropagation(); showControls(ctrl.hidden); });
    const onDocClick = (e) => { if (!ctrl.hidden && !ctrl.contains(e.target) && e.target !== ctrlBtn) showControls(false); };
    root.addEventListener('click', onDocClick);

    // ---- left column: the chosen aircraft, the aircraft grid, the missions / streak row
    const main = el('section', 'gkm-main', ui);
    const heroText = el('div', 'gkm-hero', main);
    const cardsWrap = el('div', 'gkm-cards', main);
    const ch = el('div', 'gkm-cards-h', cardsWrap);
    el('div', 'gkm-h', ch, $t('Uçak seç'));
    el('div', 'gkm-h gkm-n', ch, $t`${list.length} uçak`);
    const row = el('div', 'gkm-row', cardsWrap);
    row.style.setProperty('--fleet-cols', String(Math.max(3, Math.ceil(list.length / 2))));
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', $t('Uçak'));
    const cards = list.map((a, i) => {
      const cat = a.category || 'airliner';
      const b = el('button', 'gkm-card', row);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', `${a.name || a.id}, ${a.role || CATEGORY_LABEL[cat] || ''}`);
      b.dataset.id = a.id;
      const img = el('div', 'gkm-card-img', b);
      img.style.setProperty('--cg', CARD_GRADIENTS[cat] || CARD_GRADIENTS.airliner);
      img.insertAdjacentHTML('beforeend', planformSVG(a.id, { rotate: 52 }));
      el('span', 'gkm-card-key', b, String(i + 1));
      el('span', 'gkm-card-cat', b, (CATEGORY_LABEL[cat] || a.role || '').split(' ')[0]);
      const body = el('div', 'gkm-card-body', b);
      el('div', 'gkm-card-name', body, a.name || a.id);
      b.addEventListener('click', () => selectAircraft(i, true));
      b.addEventListener('dblclick', () => { selectAircraft(i, true); fly(); });
      b._img = img;
      return b;
    });
    // card pictures in the chosen paint (loaded once the livery index is in; the standard one without an index)
    function cardThumb(i) {
      const a = list[i], img = cards[i] && cards[i]._img;
      if (!a || !img || liveryLists.get(a.id) == null) return;   // (the livery index first: no standard flash before the default paint)
      const liv = liveryFor(a) || '';
      if (img._liv === liv) return;
      img._liv = liv;
      loadThumbnail(a.id, liv).then((url) => {
        if (closed || img._liv !== liv) return;
        let im = img.querySelector('img');
        if (!url) { if (im) im.remove(); return; }   // (no picture for this paint either: the planform again, not the last paint's)
        if (!im) { im = el('img', null, img); im.alt = ''; }   // (over the planform, which stays underneath)
        if (im.getAttribute('src') !== url) im.src = url;
      });
    }
    list.forEach((a) => fetchLiveries(a));   // (its callback loads the card picture, also without an index)
    const strip = el('div', 'gkm-strip', main);   // streak pill + Görevler · Günün görevi · Haftanın görevi
    mountStreakStrip({ root, brand: strip, sub: null, touch });   // retention hook: "🔥 3 günlük seri"
    const foot = strip;   // (missions-menu.js puts its entry buttons here on every screen)

    const credit = el('div', 'gkm-credit', ui, '');
    const creditText = () => { credit.textContent = $t`${(mapInfo && mapInfo.creditsLine) || CREDITS_LINE} · Ticari olmayan hayran projesi`; };
    creditText();
    credit.title = $t('Künye');
    credit.addEventListener('click', () => openCredits(container, mapInfo));

    // ---- right panel: map choice · map preview, the chosen start, day / night · start list · "Uç"
    const side = el('aside', 'gkm-side', ui);
    const top = el('div', 'gkm-side-top', side);
    const seg = maps && el('div', 'gkm-maps', top);
    const tabs = maps && mapTabs(maps.list);
    const selectedTab = () => tabs.some(m => m.id === (wanted || mapId)) ? (wanted || mapId) : 'ist';
    if (seg) {
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', $t('Harita'));
      for (const m of tabs) { const b = el('button', null, seg, m.name); b.type = 'button'; b.setAttribute('role', 'radio'); b.onclick = () => switchMap(m.id); }
      seg.addEventListener('keydown', (e) => {   // radio-group arrows (the menu's own arrow keys stay outside the group)
        if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        const i = tabs.findIndex(m => m.id === selectedTab());
        const j = (i + (/Right|Down/.test(e.key) ? 1 : -1) + tabs.length) % tabs.length;
        seg.children[j].tabIndex = 0;
        seg.children[j].focus();
        switchMap(tabs[j].id);
      });
    }
    function selectCity(id) {
      const city = mapInfo?.cities?.find(c => c.id === id);
      const start = currentSpawn();
      if (!city || !start || start.city === id) return;
      if (destination === id) destination = start.city;
      const airborne = start.airborne && !start.final;
      const options = spawns.filter(s => s.city === id && !s.final);
      const next = options.find(s => airborne ? s.airborne : s.airport === city.airport) || options[0];
      if (next) selectSpawn(next.id, true);
    }
    const updatePicker = createRoutePicker(top, { from: selectCity, to: (id) => {
      destination = id;
      spawnManual = true;
      if (id && currentSpawn()?.final) {
        const runway = spawns.find(s => s.city === currentSpawn().city && s.airport);
        if (runway) { selectSpawn(runway.id, true); return; }
      }
      refresh();
      persist();
    } });
    const sideBody = el('div', 'gkm-side-body', side);
    const sideMap = el('div', 'gkm-side-map', sideBody);
    const mapRunways = () => (maps ? maps.load(mapId).then((d) => d.runways) : null);
    const makeStartMap = () => createSpawnMap({ spawns, onSelect: (id) => selectSpawn(id, true), onCity: selectCity, map: mapInfo, runways: mapRunways() });
    let spawnMap = makeStartMap();
    sideMap.appendChild(spawnMap.el);
    const pick = el('div', 'gkm-pick', sideMap);
    el('div', 'gkm-h', pick, $t('Başlangıç noktası'));
    const selLabel = el('div', 'gkm-sel', pick, '');
    const selDetail = el('div', 'gkm-sel-d', pick, '');   // heading · where (desktop: under the map)
    // time of day (free flight): "Gece" starts the world with the night look (src/world-sf/environment.js night)
    const tod = el('div', 'gkm-tod', sideMap);
    tod.setAttribute('role', 'radiogroup');
    tod.setAttribute('aria-label', $t('Günün saati'));
    const todBtns = [['day', $t('Gündüz'), SUN_ICON], ['night', $t('Gece'), MOON_ICON]].map(([id, label, icon]) => {
      const b = el('button', null, tod);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.tod = id;
      b.innerHTML = icon;
      el('span', null, b, label);
      b.setAttribute('aria-label', label);   // (landscape phones show the icon only)
      b.addEventListener('click', () => setTod(id));
      return b;
    });
    tod.addEventListener('keydown', (e) => {   // radio-group arrows (the menu's own arrow keys stay outside the group)
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      setTod(nightPick ? 'day' : 'night');
      todBtns.find((b) => b.getAttribute('aria-checked') === 'true').focus();
    });
    // flight settings (free flight; a mission brings its own): a label and a two-way segment per setting, kept in
    // localStorage (gokyuzu-sf.menu.<id>); addSetting is the one way in (the akrobasi line adds "Flare" through it)
    const sets = el('div', 'gkm-sets', sideMap);
    const settings = new Map();   // id → { value, row, btns, opts }
    // show(aircraft) → false hides the row for that aircraft (e.g. flares: fighters only); its value is kept
    function addSetting({ id, label, options, value, hint = '', show = null, icon = '', note = '' }) {
      const row = el('div', 'gkm-set', sets);
      row.dataset.set = id;
      el('span', 'gkm-h', row, label);
      const ic = el('span', 'gkm-set-i', row);   // (landscape phones: the icon stands for the label)
      ic.setAttribute('aria-hidden', 'true');
      ic.innerHTML = icon;
      ic.title = label;
      const seg = el('div', 'gkm-seg', row);
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', label);
      const st = { value: options.some((o) => o.id === value) ? value : options[0].id, row, opts: options, btns: [], show };
      st.btns = options.map((o) => {
        const b = el('button', null, seg, o.label);
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.dataset.v = o.id;
        if (o.title || hint) b.title = o.title || hint;
        b.addEventListener('click', () => setSetting(id, o.id));
        return b;
      });
      seg.addEventListener('keydown', (e) => {   // radio-group arrows (the menu's own arrow keys stay outside the group)
        if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        const i = st.opts.findIndex((o) => o.id === st.value), n = st.opts.length;
        setSetting(id, st.opts[(i + (/Right|Down/.test(e.key) ? 1 : -1) + n) % n].id);
        st.btns.find((b) => b.dataset.v === st.value).focus();
      });
      if (note) el('div', 'gkm-set-n', row, note);   // (desktop: a line under the segment; phones: the buttons' titles)
      settings.set(id, st);
      paintSetting(st);
      return st;
    }
    function paintSetting(st) {
      st.btns.forEach((b) => { const on = b.dataset.v === st.value; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    }
    function setSetting(id, v) {
      const st = settings.get(id);
      if (!st) return;
      storageSet(`${STORE_KEY}.${id}`, v);   // (also when it is on screen already: a ?fuel= link shows a value not stored)
      if (st.value === v) return;
      st.value = v;
      paintSetting(st);
      refresh();
    }
    const settingOf = (id) => (settings.has(id) ? settings.get(id).value : undefined);
    // fuel: "Gerçekçi" burns it (default), "Sınırsız" holds the tank where it starts (src/sim/view.js setUnlimitedFuel)
    const urlFuel = new URLSearchParams(location.search).get('fuel');
    addSetting({ id: 'fuel', label: $t('Yakıt'), icon: FUEL_ICON, value: urlFuel === 'unlimited' || urlFuel === 'real' ? urlFuel : storageGet(`${STORE_KEY}.fuel`) || 'real',
      options: [{ id: 'real', label: $t('Gerçekçi'), title: $t('Yakıt uçtukça azalır, biterse motor durur') },
        { id: 'unlimited', label: $t('Sınırsız'), title: $t('Yakıt bitmez, düşük yakıt uyarısı yanmaz (görevler her zaman gerçekçi)') }] });
    // flares (fighters; the akrobasi line's game side reads choice.flares, ?flares= and gokyuzu-sf.menu.flares)
    const urlFlares = new URLSearchParams(location.search).get('flares');
    addSetting({ id: 'flares', label: $t('Flare'), icon: FLARE_ICON, show: hasFlares,
      value: urlFlares === 'limited' || urlFlares === 'unlimited' ? urlFlares : storageGet(`${STORE_KEY}.flares`) || 'limited',
      note: $t('Sınırlı: 10 hak, ilk atıştan 2 dk sonra dolar · Sınırsız: basılı tuttukça atar'),
      options: [{ id: 'limited', label: $t('Sınırlı'), title: $t('Havada Boşluk: flare · 10 hak, ilk atıştan 2 dakika sonra hepsi dolar') },
        { id: 'unlimited', label: $t('Sınırsız'), title: $t('Havada Boşluk: basılı tuttukça salvo atar') }] });
    // what hangs under the wings (./loadout.js, a chunk of its own; ?stores= for one visit), kept for each aircraft
    const loadRow = el('div', 'gkm-set', sets);
    loadRow.dataset.set = 'stores';
    el('span', 'gkm-h', loadRow, $t('Yük'));
    const loadIcon = el('span', 'gkm-set-i', loadRow);
    loadIcon.setAttribute('aria-hidden', 'true'); loadIcon.innerHTML = STORES_ICON; loadIcon.title = $t('Mühimmat');
    const loadBtn = el('button', null, el('div', 'gkm-seg', loadRow));
    loadBtn.type = 'button'; loadBtn.setAttribute('aria-haspopup', 'dialog');
    let loadMod = null;
    const askedStores = new URLSearchParams(location.search).get('stores');
    const askedAmmo = new URLSearchParams(location.search).get('ammo');
    const ammoChoices = new Map();
    const ammoKey = id => `${STORE_KEY}.ammo.${id}`;
    const ammoFor = id => ammoChoices.get(id) || (['limited', 'unlimited'].includes(askedAmmo) ? askedAmmo : storageGet(ammoKey(id))) || 'limited';
    const unlimitedFor = (id, text) => text && text !== 'sade' && ammoFor(id) === 'unlimited' && loadMod?.hasAmmo(id, text);
    const own = new Set();   // aircraft that keep their own load: chosen since, or the link's does not fit them
    const fitting = new Set();   // (asked already)
    const storesFor = (a) => (a && carriesStores(a.id, liveryFor(a)) ? (!own.has(a.id) && askedStores) || storageGet(storesKey(a.id)) || 'sade' : '');
    function paintStores() {
      const a = currentAircraft(), text = storesFor(a);
      loadRow.hidden = !a || !carriesStores(a.id);
      loadBtn.disabled = !text;   // (a display team's paint: said, not hidden, as it is the first one the menu shows)
      if (!text) { loadBtn.textContent = $t('Bu boyada takılmaz'); loadBtn.removeAttribute('aria-label'); return; }
      loadBtn.textContent = text === 'sade' ? (a.id === 'f4' ? $t('Boş tanklarla') : $t('Temiz')) : loadMod ? loadMod.loadoutName(a.id, text) : '…';
      loadBtn.setAttribute('aria-label', $t`Mühimmat: ${loadBtn.textContent}`);
      if (unlimitedFor(a.id, text)) {
        loadBtn.setAttribute('aria-label', loadBtn.getAttribute('aria-label') + ' · ' + $t('Sınırsız mühimmat'));
        loadBtn.textContent = '∞ ' + loadBtn.textContent;
      }
      loadBtn.textContent += ' ›';
      if (text !== 'sade' && !loadMod) openStores().then((m) => { if (m) paintStores(); });
      else if (text !== 'sade' && !fitting.has(a.id + text)) {   // (a link's, or one stored before a store's weight changed; the limit is in the aircraft's own chunk)
        fitting.add(a.id + text);
        loadAircraftDefinition(a.id).then((def) => {
          if (loadMod.fits(a.id, text, def.spec)) return;
          if (own.has(a.id) || !askedStores) storageSet(storesKey(a.id), 'sade'); else own.add(a.id);
          paintStores();
        }).catch(() => {});
      }
    }
    const openStores = () => loadCode(() => import('./loadout.js')).then((m) => (loadMod = m)).catch(() => null);
    let loadComing = false;
    loadBtn.addEventListener('click', async () => {
      if (closed || shared.modalOpen || loadComing) return;
      loadComing = true;   // (its code may take seconds: a second press opens no second page, and another window open by then stays alone)
      const a = currentAircraft(), [m, def] = await Promise.all([openStores(), loadAircraftDefinition(a.id).catch(() => null)]);
      loadComing = false;
      if (closed || shared.modalOpen || currentAircraft() !== a) return;
      if (!m || !def) { loadBtn.textContent = $t('Tekrar dene'); loadBtn.removeAttribute('aria-label'); return; }
      shared.modalOpen = (shared.modalOpen || 0) + 1;   // (the menu's keys rest: arrows, digits and Enter are the page's)
      let text = null;
      try {
        text = await m.openLoadout({ aircraft: a, spec: def.spec, text: storesFor(a), ammo: ammoFor(a.id),
          onAmmo(mode) {
            ammoChoices.set(a.id, mode);
            storageSet(ammoKey(a.id), mode);
          } });
      } finally { shared.modalOpen = Math.max(0, (shared.modalOpen || 1) - 1); }
      if (text) { storageSet(storesKey(a.id), text); own.add(a.id); }
      paintStores();
    });
    const listBox = el('div', 'gkm-list', sideBody);
    const heading = el('div', 'gkm-h', listBox, $t('Başlangıç listesi'));
    const planner = el('button', 'gkm-plan', listBox);
    planner.type = 'button';
    planner.onclick = async () => {
      if (closed || wanted || shared.modalOpen) return;
      if (mapId !== 'world') { switchMap(mapId === 'tr' ? 'ist' : 'tr'); return; }
      shared.modalOpen = (shared.modalOpen || 0) + 1;
      try {
        const { planWorld } = await loadCode(() => import('./world-planner.js'));
        const pair = await planWorld(mapInfo.field, mapInfo.arrival);
        if (pair) await chooseField(pair[0].id, false, pair[1]?.id || null);
      } catch { sub.textContent = $t('Arama yapılamadı. Tekrar dene.'); }
      finally { shared.modalOpen--; planner.focus(); }
    };
    function fieldPicker(arrival) {
      const fieldBox = el('div', arrival ? 'gkm-world-dest' : 'gkm-world-input', listBox);
      const caption = el('div', 'gkm-h', fieldBox, arrival ? $t('Varış') : $t('Kalkış', 'departure'));
      caption.style.margin = '0 0 3px';
      const search = el('input', null, fieldBox);
      search.type = 'search'; search.maxLength = 64; search.autocomplete = 'off';
      search.placeholder = arrival ? $t('Varış meydanı (isteğe bağlı)') : $t('Kalkış meydanı');
      search.setAttribute('aria-label', arrival ? $t('Varış meydanı ara') : $t('Kalkış meydanı ara'));
      const warning=el('small',null,fieldBox);
      warning.style.color='#ffbf87';
      const results = el('div', 'gkm-world-results', fieldBox);
      results.setAttribute('aria-live', 'polite');
      let fieldRequest = 0, queueSearch;
      function clearFields() {
        clearTimeout(queueSearch); fieldRequest++;
        results.replaceChildren();
      }
      function setAirportLabel() {
        clearFields();
        fieldBox.hidden = mapId !== 'world';
        const f = arrival ? mapInfo?.arrival : mapInfo?.field;
        const prefix = f ? (f.icao || f.id) + ' · ' : '';
        const full = f ? prefix + f.name : '';
        search.title = full;
        search.value = full.length > 29 ? full.replace(/ (International )?Airport$/i, '') : full;
        search.style.textOverflow = 'ellipsis';
        search.disabled = false;
        if (arrival && f) {
          const {x,z}=mapInfo.runways.airports[1].center;
          caption.textContent=$t('Varış · ')+Math.round(Math.hypot(x,z)/1000).toLocaleString(LOCALE)+' km';
        } else caption.textContent=arrival ? $t('Varış') : $t('Kalkış', 'departure');
      }
      search.addEventListener('focus', () => search.select());
      fieldBox.addEventListener('focusout', e => {
        if (!fieldBox.contains(e.relatedTarget) && !search.disabled) setAirportLabel();
      });
      search.addEventListener('input', () => {
        clearFields();
        const q = search.value.trim(), request = fieldRequest;
        if (arrival && !q && mapInfo?.arrival) { chooseField(null,true); return; }
        if (q.length < 2) return;
        queueSearch = setTimeout(async () => {
          try {
            const { searchAirports } = await loadCode(() => import('../maps/world/catalog.js'));
            const hits = await searchAirports(q);
            if (closed || request !== fieldRequest) return;
            if (!hits.length) el('span', null, results, $t('Meydan bulunamadı'));
            for (const f of hits) {
              if(arrival && f.id===mapInfo?.field?.id) continue;
              const b = el('button', null, results, f.codes + ' · ' + f.name);
              b.type = 'button';
              b.onmousedown = e => e.preventDefault();
              b.onclick = () => chooseField(f.id,arrival);
            }
          } catch { if (request === fieldRequest) el('span', null, results, $t('Arama yapılamadı. Tekrar dene.')); }
        }, 170);
      });
      fieldBox.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); setAirportLabel(); search.focus(); }
        if (e.target === search && e.key === 'Enter') { e.preventDefault(); results.querySelector('button')?.click(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const next = e.key === 'ArrowDown' ? (e.target === search ? results.firstElementChild : e.target.nextElementSibling) : e.target.previousElementSibling || search;
          next?.focus();
        }
      });
      return {setAirportLabel,search,results,clearFields,warning};
    }
    const departurePicker=fieldPicker(false), arrivalPicker=fieldPicker(true);
    function setAirportLabel() {
      const regional = maps && tabs.length < maps.list.length && (mapId === 'tr' || mapId === 'ist') && maps.list.some(m => m.id === 'tr');
      planner.hidden = mapId !== 'world' && !regional;
      heading.hidden = !planner.hidden;
      planner.textContent = mapId === 'world' ? $t('Haritadan rota seç') : mapId === 'tr' ? $t('İstanbul’a dön') : $t('Türkiye görevleri');
      departurePicker.setAirportLabel(); arrivalPicker.setAirportLabel();
    }
    async function chooseField(id,arrival,plannedTo) {
      const {search,results,clearFields}=arrival ? arrivalPicker : departurePicker;
      if (mapId !== 'world' || wanted || closed) return;
      const n = ++switching;
      wanted = mapId; search.disabled = true;
      clearFields();
      try {
        const from=arrival ? mapInfo.field.id : id;
        const to=plannedTo !== undefined ? plannedTo : arrival ? id : (mapInfo.arrival?.id===from ? null : mapInfo.arrival?.id);
        const data = await mapInfo.selectAirport(from,to);
        if (closed || n !== switching) return;
        wanted = ''; spawns = data.spawns;
        if (!arrival) pickedStart = false;
        initSpawn(arrival && pickedStart && !currentSpawn()?.final ? {spawnId,spawnManual:true} : {});
        sub.textContent = mapInfo.title;
        setAirportLabel();
        const next = makeStartMap();
        spawnMap.el.replaceWith(next.el); spawnMap = next;
        buildSpawnList(); refresh(); persist();
        requestAnimationFrame(() => showSpawn(false));
        if (flyThen) fly();
        return data;
      } catch {
        if (closed || n !== switching) return;
        wanted = ''; flyThen = false; flyText.textContent = $t('Uç');
        setAirportLabel();
        el('span', null, results, arrival ? $t('Bu meydan için iniş pisti bulunamadı. Başka bir meydan seç.') : $t('Meydan yüklenemedi. Tekrar dene.'));
      }
    }
    setAirportLabel();
    const compactStart = el('select', 'gkm-region-start', listBox);
    compactStart.setAttribute('aria-label', $t('Başlangıç noktası'));
    compactStart.addEventListener('change', () => selectSpawn(compactStart.value, true));
    const spWrap = el('div', 'gkm-spawns', listBox);
    spWrap.setAttribute('role', 'radiogroup');
    spWrap.setAttribute('aria-label', $t('Başlangıç noktası'));
    const spawnButtons = new Map();
    const order = [];
    let listedCity;
    // A touch layout can shrink the list after the initial selection (thumbnails
    // and the quick-start controls settle separately). Keep the chosen start visible.
    const listSize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (listedCity && !closed) showSpawn(false);
    }) : null;
    listSize?.observe(spWrap);
    function buildSpawnList() {
      spWrap.textContent = ''; spawnButtons.clear(); order.length = 0;
      compactStart.replaceChildren();
      listedCity = currentSpawn()?.city;
      const visible = listedCity ? spawns.filter(s => s.city === listedCity) : spawns;
      for (const g of groupSpawns(visible)) {
        const grp = el('div', 'gkm-group', spWrap);
        const gh = el('div', 'gkm-group-h', grp);
        if (g.key === 'AIR') el('span', null, gh, $t('Havada başla'));
        else {
          const apt = AIRPORTS[g.key];
          el('span', null, gh, apt ? tr(apt.name) : g.key);
          el('span', 'gkm-code', gh, apt ? apt.code : g.key);
          if (g.key === 'KNGZ') el('span', 'gkm-mil', gh, $t('Askeri'));
        }
        for (const s of g.items) {
          if (listedCity) compactStart.add(new Option(s.name, s.id));
          const b = el('button', 'gkm-spawn', grp);
          b.type = 'button';
          b.setAttribute('role', 'radio');
          const idBox = el('span', 'gkm-sp-id', b);
          const ident = spawnIdent(s);
          if (ident) idBox.textContent = ident; else idBox.innerHTML = PLANE_ICON;
          const txt = el('span', 'gkm-sp-txt', b);
          const lab = spawnLabel(s);
          const t = el('span', null, txt);
          el('span', 'gkm-sp-t', t, lab.title);
          const rec = el('span', 'gkm-sp-rec', t, $t('Önerilen'));
          rec.style.display = 'none';
          const deg = Math.round(((((s.heading || 0) * 180 / Math.PI) % 360) + 360) % 360);
          const sm = el('small', null, txt);
          el('i', null, sm, `${String(deg).padStart(3, '0')}°`);
          if (lab.detail) sm.append(` · ${lab.detail}`);
          b.title = lab.detail ? `${lab.title} (${lab.detail})` : lab.title;
          b.addEventListener('click', () => selectSpawn(s.id, true));
          b.addEventListener('dblclick', () => { selectSpawn(s.id, true); fly(); });
          b.addEventListener('mouseenter', () => spawnMap.setHover(s.id));
          b.addEventListener('mouseleave', () => spawnMap.setHover(null));
          b.addEventListener('focus', () => spawnMap.setHover(null));
          spawnButtons.set(s.id, { b, rec });
          order.push(s.id);
        }
      }
    }
    buildSpawnList();

    // fly
    const flyWrap = el('div', 'gkm-fly-wrap', side);
    const flyBtn = el('button', 'gkm-fly', flyWrap);
    flyBtn.type = 'button';
    const flyText = el('span', 'gkm-fly-t', flyBtn, $t('Uç'));
    const fk = el('span', 'gkm-fly-k', flyBtn);
    el('kbd', null, fk, 'Enter');
    fk.insertAdjacentHTML('beforeend', ARROW_ICON);
    flyBtn.addEventListener('click', fly);
    if (touch) el('div', 'gkm-touch-note', side, $t('Uçuş yatay ekranda: telefonu yan çevir'));

    // ---------- time of day ----------
    // The choice is kept across maps. Only maps with a night light bake support it.
    const NIGHT_MAPS = ['sf', 'ist', 'tr', 'world'];
    const urlNight = new URLSearchParams(location.search).get('night');
    let nightPick = urlNight != null ? urlNight === '1' : storageGet(`${STORE_KEY}.tod`) === 'night', night = false;
    function setTod(id) {
      nightPick = id === 'night';
      storageSet(`${STORE_KEY}.tod`, nightPick ? 'night' : 'day');
      refreshTod();
      refresh();
    }
    function refreshTod() {
      const can = NIGHT_MAPS.includes(mapId);
      night = can && nightPick;
      tod.hidden = !can;
      root.classList.toggle('gkm-night', night);
      todBtns.forEach((b) => { const on = (b.dataset.tod === 'night') === night; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    }
    refreshTod();

    // ---------- behaviour ----------
    function currentAircraft() { return list[acIndex] || null; }
    function currentSpawn() { return spawns.find((s) => s.id === spawnId) || null; }

    function renderHero(animate) {
      const a = currentAircraft();
      if (!a) return;
      const info = AIRCRAFT_INFO[a.id] || {};
      const cat = a.category || 'airliner';
      heroText.textContent = '';
      if (animate) { heroText.classList.remove('gkm-swap'); void heroText.offsetWidth; heroText.classList.add('gkm-swap'); }
      el('div', 'gkm-chip', heroText, a.role || CATEGORY_LABEL[cat] || '');
      el('h2', null, heroText, a.name || a.id);
      if (info.blurb) el('p', 'gkm-blurb', heroText, info.blurb);
      if (info.specs) {
        const sp = el('div', 'gkm-specs', heroText);
        for (const [k, v] of info.specs) {
          const t = el('div', 'gkm-spec', sp);
          el('b', null, t, k);
          const [main, ...rest] = String(v).split(' · ');
          el('span', null, t, main);
          if (rest.length) el('small', null, t, rest.join(' · '));
        }
      }
      if (info.extra) {
        const ex = el('div', 'gkm-extra', heroText);
        for (const [k, v] of info.extra) { const s = el('span', null, ex, k); el('b', null, s, v); }
      }
      fetchLiveries(a);
      if (liveriesOf(a).length) renderPaint(a);
    }
    function renderPaint(a) {
      const row = el('div', 'gkm-paint', heroText);
      el('span', 'gkm-h', row, $t('Boya'));
      const group = el('div', 'gkm-paint', row);
      group.style.margin = '0';
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', $t('Boya'));
      const opts = [{ id: '', name: $t('Standart'), swatch: ['#8a9096', '#5d6369'] }, ...liveriesOf(a)];
      const btns = opts.map((o) => {
        const b = el('button', null, group);
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', o.name);
        const dot = el('i', null, b);
        dot.style.background = `linear-gradient(135deg, ${o.swatch[0]} 50%, ${o.swatch[1]} 50%)`;
        el('span', null, b, o.name);
        b.addEventListener('click', () => { liveries[a.id] = o.id; lookedAt(a.id, o.id); storageSet(`${STORE_KEY}.liveries`, liveries); sync(); cardThumb(list.indexOf(a)); renderControls(); refresh(); });
        return b;
      });
      function sync() {
        const cur = liveryFor(a);
        btns.forEach((b, i) => { const on = opts[i].id === cur; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on) show(b); });
      }
      /** The chosen paint in sight when the row is longer than its box: moves this row only (scrollIntoView would shift the menu's boxes too). */
      function show(b) {
        const g = group.getBoundingClientRect(), r = b.getBoundingClientRect();
        if (r.left < g.left) group.scrollLeft -= g.left - r.left; else if (r.right > g.right) group.scrollLeft += r.right - g.right;
      }
      // a plain mouse wheel moves the row as well, while there is something left on that side; sideways scrolling and zooming stay the browser's
      group.addEventListener('wheel', (e) => {
        if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        const at = group.scrollLeft, end = group.scrollWidth - group.clientWidth;
        if (e.deltaY > 0 ? at >= end - 1 : at <= 0) return;
        e.preventDefault();
        group.scrollLeft = at + e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? group.clientWidth : 1);
      }, { passive: false });
      group.addEventListener('keydown', (e) => {   // radio-group arrows
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault(); e.stopPropagation();
        const i = opts.findIndex((o) => o.id === liveryFor(a));
        const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + opts.length) % opts.length;
        btns[j].click(); btns[j].focus();
      });
      sync();
    }
    // a display livery (SoloTürk, Türk Yıldızları): smoke and flares instead of Kokpit / Duraklat (10 rows at most)
    function withDisplay(rows, a) {
      if (!a || a.category !== 'fighter' || !liveryFor(a)) return rows;
      const out = rows.filter((r) => r[1] !== $t('Kokpit') && r[1] !== $t('Duraklat'));
      const at = out.findIndex((r) => r[1] === $t('Tüm kontroller'));
      out.splice(at < 0 ? out.length : at, 0, ['N', $t('Gösteri dumanı')], [$t('Boşluk'), $t('Flare (havada)')]);
      return out;
    }
    function renderControls() {
      const a = currentAircraft();
      const cat = (a && a.category) || 'airliner';
      controlRows(cat).then((rows) => {
        if (closed || !rows || ((currentAircraft() && currentAircraft().category) || 'airliner') !== cat) return;
        ctrlGrid.textContent = '';
        for (const [keys, label] of withDisplay(rows, currentAircraft()).slice(0, 10)) {
          const r = el('div', 'gkm-ctrl-row', ctrlGrid);
          el('span', null, r, label);
          keyChips(r, keys);
        }
      });
      ctrlGrid.textContent = '';
      const common = MENU_CONTROLS.common;
      const extra = MENU_CONTROLS[cat] || [];
      // helicopters replace the stick/throttle rows with cyclic / pedals / collective
      const rows = cat === 'helicopter' ? [extra[2], extra[1], extra[0], ...common.slice(4)] : [...common, ...extra];
      for (const [keys, label] of withDisplay(rows.filter(Boolean), a).slice(0, 10)) {
        const r = el('div', 'gkm-ctrl-row', ctrlGrid);
        el('span', null, r, label);
        keyChips(r, keys);
      }
    }

    function refresh() {
      if (currentSpawn()?.city !== listedCity) buildSpawnList();
      for (const st of settings.values()) st.row.hidden = !!(st.show && !st.show(currentAircraft()));
      paintStores();
      const a = currentAircraft();
      cards.forEach((b, i) => { b.setAttribute('aria-checked', String(i === acIndex)); b.tabIndex = i === acIndex ? 0 : -1; });
      for (const [id, { b, rec }] of spawnButtons) {
        const on = id === spawnId;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
        rec.style.display = a && defSpawn(a) === id ? '' : 'none';
      }
      const s = currentSpawn();
      const lab = s ? spawnLabel(s) : { title: '' };
      const apt = s && !s.airborne && !s.altitude ? AIRPORTS[s.airport] : null;
      selLabel.textContent = s ? `${apt ? `${apt.short} · ` : ''}${lab.title}` : '—';
      selDetail.textContent = '';
      if (s) {
        el('i', null, selDetail, `${String(Math.round(((((s.heading || 0) * 180 / Math.PI) % 360) + 360) % 360)).padStart(3, '0')}°`);
        const where = [s.gate ? (mapInfo?.arrival ? $t('Yer hizmetleri ve taksi') : '') : apt ? tr(apt.name) : s.airborne ? $t('Havada başla') : s.airport, lab.detail].filter(Boolean).join(' · ');
        selDetail.append(` · ${where}`);
      }
      if (mapId==='world') {
        destination=s?.final ? '' : mapInfo?.arrival?.id || '';
        arrivalPicker.warning.textContent=s?.final && mapInfo?.arrival ? $t('Son yaklaşma, kalkış meydanında başlar. Varış rotası devre dışı.') :
          mapInfo.module?.routeWarning?.(mapInfo.runways,a,s,settingOf('fuel')==='unlimited')||'';
        arrivalPicker.search.disabled=!!s?.final;
        arrivalPicker.search.title=s?.final ? $t('Kalkış meydanının son yaklaşmasındasın') :
          mapInfo?.arrival ? (mapInfo.arrival.icao||mapInfo.arrival.id)+' · '+mapInfo.arrival.name : '';
      } else if (s?.final || destination === s?.city) destination = '';
      compactStart.value = spawnId;
      updatePicker(mapInfo, s, spawns, destination, a?.category);
      spawnMap.setSelected(spawnId, destination);
      const info = a ? AIRCRAFT_INFO[a.id] : null;
      const liv = liveriesOf(a).find((l) => l.id === liveryFor(a)) || null;
      flyBtn.setAttribute('aria-label', a ? $t`Uç: ${(info && info.short) || a.name}${liv ? ` ${liv.name}` : ''} · ${apt ? `${tr(apt.short)} ` : ''}${lab.title}${night ? $t(' · gece') : ''}${settingOf('fuel') === 'unlimited' ? $t(' · sınırsız yakıt') : ''}` : $t('Uç'));
    }

    // The phone carousel snaps at card starts. Move only this strip, keeping
    // the previous card alongside the selection when there is room for both.
    function revealAircraft() {
      if (!touch || closed || !cards[acIndex] || row.scrollWidth <= row.clientWidth) return;
      const frame = row.getBoundingClientRect(), card = cards[acIndex].getBoundingClientRect();
      if (card.left >= frame.left - .5 && card.right <= frame.right + .5) return;
      const before = cards[acIndex - 1]?.getBoundingClientRect();
      const pair = before && card.right > frame.right && card.right - before.left <= frame.width - 4;
      row.scrollLeft += (pair ? before.left : card.left) - frame.left;
    }
    function selectAircraft(i, user) {
      if (!list.length) return;
      i = (i + list.length) % list.length;
      const changed = i !== acIndex;
      acIndex = i;
      const a = currentAircraft();
      const rebuild = changed && filterStarts(a);
      if (rebuild && !currentSpawn()) {
        pickedStart = spawnManual = false;
        spawnId = spawns[0]?.id;
      }
      if (!spawnManual && a && defSpawn(a) && spawns.some((s) => s.id === defSpawn(a))) spawnId = defSpawn(a);
      if (rebuild) {
        const next = makeStartMap();
        spawnMap.el.replaceWith(next.el);
        spawnMap = next;
        buildSpawnList();
      }
      refresh();
      showSpawn(false);
      if (changed || !user) { renderHero(changed); renderControls(); }
      if (user) cards[acIndex].focus({ preventScroll: true });
      revealAircraft();
      persist();
    }
    function selectSpawn(id, user) {
      if (!spawns.some((s) => s.id === id)) return;
      spawnId = id;
      const a = currentAircraft();
      if (user && mapId === 'world') pickedStart = true;
      if (user) spawnManual = !!mapInfo?.cities || !(a && defSpawn(a) === id);
      refresh();
      showSpawn(true);
      persist();
    }
    /** The chosen start in view: scrolls the start list only (scrollIntoView would also shift the menu's boxes). */
    function showSpawn(smooth) {
      const sb = spawnButtons.get(spawnId);
      if (!sb) return;
      const r = sb.b.getBoundingClientRect(), w = spWrap.getBoundingClientRect(), m = 16;
      let d = 0;
      if (r.top < w.top + m) d = r.top - w.top - m - (sb.b.previousElementSibling ? 0 : 24);   // (the group's title too)
      else if (r.bottom > w.bottom - m) d = r.bottom - w.bottom + m;
      if (d) spWrap.scrollTo({ top: spWrap.scrollTop + d, behavior: smooth ? 'smooth' : 'auto' });
    }
    function persist() { storageSet(storeKey(), { aircraftId: currentAircraft() && currentAircraft().id, spawnId, spawnManual, destination: destination || undefined }); }
    // ---------- map choice ----------
    const preview = el('div','gkm-map-ready',sideMap);
    sideMap.prepend(preview);
    preview.hidden = true;
    function refreshMaps() {
      const switchingWorld = wanted === 'world' && mapId !== wanted;
      sideBody.inert = switchingWorld;
      sideBody.setAttribute('aria-busy',String(switchingWorld));
      sideBody.classList.toggle('loading-world',switchingWorld);
      flyBtn.disabled = switchingWorld;
      preview.hidden = !switchingWorld;
      if (switchingWorld) {
        preview.style.backgroundImage = '';
        preview.textContent = $t('Harita hazırlanıyor…');
        const code = maps.list.find(m=>m.id==='world')?.field?.id || new URLSearchParams(location.search).get('from')?.toUpperCase() || 'LTFM';
        const image = code==='KSFO'?'bay-map':code==='LTFM'?'ist-map':null;
        if (image) loadBayMap(image).then(card=>{
          if(!preview.hidden && card?.img?.src)preview.style.backgroundImage = 'url("'+card.img.src+'")';
        });
      }
      if (seg) tabs.forEach((m, i) => { const b = seg.children[i]; b.setAttribute('aria-checked', String(m.id === selectedTab())); b.tabIndex = m.id === selectedTab() ? 0 : -1; });
    }
    let switching = 0;
    function switchMap(id) {
      if (closed || shared.modalOpen || !maps || id === (wanted || mapId)) return;
      const n = ++switching;
      wanted = id === mapId ? '' : id; flyThen = false; flyText.textContent = $t('Uç');
      refreshMaps();
      if (!wanted) return;
      maps.load(id).then((d) => {
        if (closed || n !== switching) return;
        persist();
        wanted = ''; mapId = id; mapInfo = maps.list.find((m) => m.id === id); spawns = d.spawns;
        setAirportLabel();
        rememberMap(id);
        pickedStart = false;
        initSpawn(storageGet(storeKey()) || {});
        sub.textContent = mapInfo.title;
        creditText(); sceneArt();
        const next = makeStartMap();
        spawnMap.el.replaceWith(next.el);
        spawnMap = next;
        buildSpawnList();
        refreshTod(); refreshMaps(); refresh();
        requestAnimationFrame(() => showSpawn(false));
        mountMissionsFor(id);
        if (flyThen) fly();
      }).catch((e) => { console.warn('[menu] map', id, e); if (n === switching && !closed) { wanted = ''; flyThen = false; refreshMaps(); sub.textContent = $t('Harita yüklenemedi, sayfayı yenile'); flyText.textContent = $t('Harita gelmedi'); setTimeout(() => { if (n === switching) flyText.textContent = $t('Uç'); }, 4000); } });   // (the line under the name is not there on narrow phones)
    }
    refreshMaps();

    async function fly(online) {
      if (closed || shared.modalOpen) return;
      const a = currentAircraft();
      if (!a) return;
      if (flyBtn.disabled) return;
      if (wanted) { flyThen = true; flyText.textContent = $t('Harita geliyor'); if (touch) enterFullscreen(); return; }
      closed = true;
      persist();
      if (touch) enterFullscreen();   // touch hook: Android Chrome goes fullscreen + landscape inside this tap
      const s = currentSpawn();
      const result = { aircraftId: a.id, spawnId: spawnId || defSpawn(a), map: mapId, livery: liveryFor(a), night, fuel: settingOf('fuel'), flares: settingOf('flares'), stores: storesFor(a) };
      if (online && online.room) {
        result.online = online;
        if (online.start) {
          result.map = online.start.map; result.spawnId = online.start.spawn;
          if (result.map === 'world') destination = online.start.route?.to || '';
          else if (result.map !== mapId || result.spawnId !== spawnId) destination = '';
        }
      }   // (a room just opened; a button hands in its event)
      else if (result.stores && result.stores !== 'sade' && ammoFor(a.id) === 'unlimited') {
        // Enter can beat the lazy import that paints the load row.
        if (!loadMod) await openStores();
        if (unlimitedFor(a.id, result.stores)) result.ammo = 'unlimited';
      }
      if (destination) result.destination = destination;
      shared.choice = { ...result, aircraftName: a.name, spawnName: result.online?.start?.name || s?.name || '', category: a.category };
      cleanup();
      if (hintBox && hintBox.el.isConnected) hintBox.el.remove();
      root.classList.add('gkm-out');
      setTimeout(() => root.remove(), 500);
      resolve(result);
    }

    // missions hook (src/ui/missions-menu.js, CONTRACTS-SF.md §12): "Görevler" + "Günün görevi" entry and panel, loaded
    // once the menu is on screen; a mission closes the menu like "Uç" with { aircraftId, spawnId, mission: { id, daily } }
    function startMission(sel) {
      if (closed || !sel) return;
      closed = true;
      if (touch) enterFullscreen();
      const a = list.find((x) => x.id === (sel.aircraft || '')) || currentAircraft();
      // (sel.map: the weekly challenge may be the other map's mission)
      const result = { aircraftId: a ? a.id : list[0].id, spawnId: spawnId || defSpawn(a), mission: { id: sel.id, daily: sel.daily || null }, map: sel.map || mapId, livery: liveryFor(a) };
      cleanup();
      if (hintBox && hintBox.el.isConnected) hintBox.el.remove();
      root.classList.add('gkm-out');
      setTimeout(() => root.remove(), 600);
      resolve(result);
    }
    // retention hook: free flight into a challenge (Haftanın görevi's free-flight pick, Günün inişi) with the chosen
    // aircraft; the free-flight runtime (src/missions/ff-runtime.js) reads shared.retentionIntent: follow the challenge,
    // maybe onto its final approach. The start point: sel.spawn, else the runway sel.airport / sel.ident of this map.
    function startFree(sel) {
      if (closed || !sel) return;
      const a = currentAircraft();
      if (!a) return;
      closed = true;
      persist();
      if (touch) enterFullscreen();
      let sp = sel.spawn || null;
      if (!sp && sel.airport) {
        const m = spawns.find((x) => x.id === `${sel.airport}-${sel.ident}`) || spawns.find((x) => x.airport === sel.airport && !x.airborne);
        sp = m ? m.id : null;
      }
      const map = sel.map || mapId;
      const result = { aircraftId: a.id, spawnId: sp || (map === mapId ? spawnId || defSpawn(a) : null), map, livery: liveryFor(a), night: nightPick && NIGHT_MAPS.includes(map), fuel: 'real', flares: settingOf('flares') };   // (a scored challenge: always real fuel)   // (a weekly challenge may fly the other map)
      const s = spawns.find((x) => x.id === result.spawnId);
      shared.choice = { ...result, aircraftName: a.name, spawnName: s ? s.name : '', category: a.category };
      shared.retentionIntent = { track: sel.track, final: !!sel.final };
      cleanup();
      if (hintBox && hintBox.el.isConnected) hintBox.el.remove();
      root.classList.add('gkm-out');
      setTimeout(() => root.remove(), 600);
      resolve(result);
    }
    let mounting = 0;
    function mountMissionsFor(id) {
      const n = ++mounting;
      if (shared.missionsMenu && shared.missionsMenu.destroy) shared.missionsMenu.destroy();
      shared.missionsMenu = null;
      if (id === 'world') return;
      loadCode(() => import(new URL('./missions-menu.js', import.meta.url).href))
        .then(async (m) => {
          const runways = await mapRunways();
          const catalog = await m.loadMenuMissions(id, runways);   // (a map without missions yet: no entry)
          if (!closed && n === mounting && catalog) {   // (the last one asked for: a lost file may come late, after another map and back)
            shared.missionsMenu = m.mountMissions({ root, brand: strip, foot, container, touch, catalog, runways,
              start: (sel) => (sel && sel.free ? startFree(sel) : startMission(sel)) });   // (free: retention's free-flight challenges)
          }
        })
        .catch((e) => console.warn('[menu] missions', e));
    }
    setTimeout(() => { if (!closed) mountMissionsFor(mapId); }, 0);

    // ---------- keyboard (captured before the game input sees it) ----------
    function onKey(e) {
      if (closed || shared.modalOpen) return;            // the settings / credits modal handles its own keys
      if (e.target?.closest?.('.gkm-route, .gkm-region-point, .gkm-region-start, .gkm-world-input, .gkm-world-dest')) return;
      // Keep the fly shortcut on the aircraft / start lists. Elsewhere,
      // Enter or Space must activate the focused button itself.
      const nativeAction = e.target?.closest?.('button, a[href], input, select, textarea');
      if (nativeAction && !nativeAction.matches('.gkm-card, .gkm-spawn') &&
          (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) {
        e.stopPropagation();
        return;
      }
      // the paint chips' radio group moves with the arrows itself (its handler stops the event there)
      if ((e.code === 'ArrowRight' || e.code === 'ArrowLeft') && e.target && e.target.closest && e.target.closest('.gkm-paint')) return;
      if (/^Arrow/.test(e.code) && e.target && e.target.closest && e.target.closest('.gkm-tod, .gkm-maps, .gkm-seg')) return;   // (the day / night and map groups)
      e.stopPropagation();
      if (e.type !== 'keydown' || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.code;
      if (k === 'F1') { e.preventDefault(); if (!touch) showControls(ctrl.hidden); return; }
      if (k === 'Escape' && !ctrl.hidden) { e.preventDefault(); showControls(false); return; }
      if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); selectAircraft(acIndex + (k === 'ArrowRight' ? 1 : -1), true); }
      else if (k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault();
        const i = order.indexOf(spawnId);
        const n = order[(i + (k === 'ArrowDown' ? 1 : -1) + order.length) % order.length];
        selectSpawn(n, true);
        const sb = spawnButtons.get(n);
        if (sb && document.activeElement && document.activeElement.classList.contains('gkm-spawn')) sb.b.focus({ preventScroll: true });
      } else if (k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); fly(); }
      else if (/^(Digit|Numpad)[1-9]$/.test(k)) { const i = Number(k.slice(-1)) - 1; if (i < list.length) selectAircraft(i, true); }
    }
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);

    // ---------- parallax + scale ----------
    let raf = 0, tx = 0, ty = 0;
    const still = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function onMove(e) {
      if (still && still.matches) { if (sky.style.transform) { sky.style.transform = ''; scene.style.transform = ''; } return; }   // reduced motion: the scene stays put
      tx = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
      ty = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
      // written on the two moving layers only: a custom property on the root restyled every element of the menu on each
      // pointer move (style recalculation ~93 ms/s on desktop, ~380 ms/s at 4x CPU throttle while the mouse moved)
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        sky.style.transform = `translate(${(tx * -6).toFixed(2)}px, ${(ty * -4).toFixed(2)}px)`;
        scene.style.transform = `translate(${(tx * -14).toFixed(2)}px, ${(ty * -6).toFixed(2)}px)`;
      });
    }
    function layout() {
      const W = window.innerWidth, H = window.innerHeight;
      const u = clamp(Math.min(W / 1440, H / 900), 0.66, 2.6);
      root.style.setProperty('--u', u.toFixed(4));
      // the scene SVG is width-fitted (106% of the viewport); put its water line on the sky's horizon (65.5%)
      const k = (W * 1.06) / SCENE_VB.w;
      const top = H * 0.655 - SCENE_VB.water * k;
      scene.style.top = `${top.toFixed(1)}px`;
      scene.style.height = `${(SCENE_VB.h * k).toFixed(1)}px`;
      const sunX = (-0.03 * W + (SCENE_VB.sunX / SCENE_VB.w) * W * 1.06) / W * 100;
      root.style.setProperty('--sunx', `${sunX.toFixed(2)}%`);
      // At startup the saved aircraft may be several swipes from the first
      // card. Remeasure after rotation, when the carousel width changes.
      if (touch) requestAnimationFrame(revealAircraft);
    }
    root.addEventListener('pointermove', onMove);
    window.addEventListener('resize', layout);
    layout();
    function cleanup() {
      departurePicker.clearFields(); arrivalPicker.clearFields();
      listSize?.disconnect();
      loopClock.stop();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('resize', layout);
      root.removeEventListener('pointermove', onMove);
    }

    renderHero(false);
    renderControls();
    refresh();
    loopClock.adopt();   // (the whole menu exists now: the button sheen too)
    // touch: the chosen start point in view (scrolls the list only: scrollIntoView would also shift the menu itself)
    requestAnimationFrame(() => { if (!closed) showSpawn(false); });
    // retention hook: "Yenilikler" on a return visit (src/data/changelog.json); the quality hint waits for a visit without it
    setTimeout(() => {
      if (closed || shared.modalOpen) return;
      loadCode(() => import(new URL('../retention/whatsnew.js', import.meta.url).href)).then((m) => { if (!closed) m.showWhatsNew(root, { touch }); }).catch((e) => console.warn('[menu] news', e));
    }, 500);
    if (touch) showInAppHint(root);   // social-app webviews: "Tarayıcıda aç"
    else setTimeout(() => { if (!closed && !shared.modalOpen && !root.querySelector('.gkr-news')) hintBox = showQualityHint(root, () => openSettings(container), 'gkm-hint'); }, 1600);
    if (!touch) requestAnimationFrame(() => { if (!closed) flyBtn.focus({ preventScroll: true }); });
  });
}

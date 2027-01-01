// Navigation map (J or a click on the minimap): a large grid-aligned map over the running game — the player keeps flying —
// with pan (drag), zoom (wheel / pinch / buttons), the aircraft, its track trail, airports with their real runways
// (data/sf/runways.json incl. KNGZ), landmarks, bridges, scale bars, and route planning on the shared Route
// (src/nav/route.js) that the autopilot flies (LNAV):
//   click on the map            add a waypoint (appended before an approach)       drag a waypoint   move it
//   click on a leg              insert a waypoint there (drag to place)            click a waypoint  altitude, Direkt git, Sil
//   click a runway end          "Bu piste yaklaş" (approach procedure → ILS / hover) or "Direkt git"
//   side panel                  default altitude + cruise speed, per-point altitude and speed (automatic values shown
//                               as "oto": 250 kt below 10,000 ft for airliners, approach speeds on the procedure legs;
//                               click a set value to return to automatic), "Rotayı uç" (autopilot in NAV), clear
// Same imagery and style as the minimap (baked bay map), sharpened at high zoom by the terrain's NAIP tiles
// (src/ui/map-tiles.js). Esc closes it before it can pause the game. Anonymous telemetry: 'map' (opened) and
// 'route' (flown: point count, approach runway) through src/core/telemetry.js (CONTRACTS-SF.md §11).
import { injectCSS, BASE_CSS } from './styles.js';
import { el, clamp, fmtInt, fmtDec } from './util.js';
import { loadBayMap, BRIDGES } from './baymap.js';
import { AIRPORTS, LANDMARK_NAMES } from './data.js';
import { shared } from './shared.js';
import { touchMode } from './touch-env.js';
import { REGION } from '../geo.js';
import { activeMap } from '../maps/index.js';
import { runwayEnds } from '../flight/fixedwing-autopilot.js';
import { NM } from '../nav/route.js';
import { legSpeed, autoCruise, ROUTE_SPEED, FIXED_SPEED_KINDS } from '../nav/speed.js';
import { drawRoute, drawReturnBase, drawAircraft, drawTrail, fmtFt, chartLeg, chartUnderlay } from './map-draw.js';
import { createDetailTiles } from './map-tiles.js';
import { createChartPages, surveyFrame } from './chart-pages.js';
import { createChartFrame } from './chart-frame.js';
import { chartAirports, chartAirportCenter, chartOccupied } from './chart-symbols.js';
import { chartOffset, coversChart, followCentre, mapBacking } from './map-backing.js';
import { trackEvent } from '../core/telemetry.js';
import { landedFields, countFields } from '../retention/airfields.js';
import { $t, DECIMAL, LANG, tr } from '../i18n/index.js';

const FT = 0.3048, KT = 0.514444, DEG = Math.PI / 180;
const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
const TRAIL_CAP = 480;                       // track trail points (one per ~60 m / 2 s)
const S_MAX = 1.1;                           // max zoom (CSS px per meter)
// Candidate anchor offsets (CSS px). Negative X aligns the right edge,
// positive X the left. Outlying airports may need more room than a marker.
const CENTER = [[0, 0]], SIDES = [[7, 0], [-7, 0]];
const HUB_SLOTS = [
  ...[0, -26, 26, -44, 44].flatMap(dy => [[0, dy], [-20, dy], [20, dy]]),
  ...[0, -26, 26].flatMap(dy => [[-36, dy], [36, dy]]),
];
// The airport anchor is placed 26px above its field. Try both
// sides and an equally close spot below before sending a code north.
const FIELD_SLOTS = [
  [0, 0], [0, 52], [0, -8], [0, -14], [-20, 26], [20, 26],
  [-20, 52], [20, 52], ...HUB_SLOTS.slice(1),
];
const MAJOR_LANDMARKS = ['golden_gate_bridge', 'alcatraz', 'salesforce_tower', 'sutro_tower', 'coit_tower', 'bay_bridge_west'];
const ICON = {
  map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg>',
  fit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  go: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg>',
  plane: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
  rwy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 3 7 21M15 3l2 18M12 5v2.5M12 11v2.5M12 17v2.5"/></svg>',
};

const CSS = `
.gkn { position: absolute; inset: 0; pointer-events: none; opacity: 0; visibility: hidden; transition: opacity .22s ease, visibility 0s linear .22s;
  font-family: var(--gk-sans); color: var(--gk-fg); -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; --gkn-mag: #ff6ee7; }
.gkn.open { opacity: 1; visibility: visible; transition: opacity .18s ease; }
.gkh .gkn.open ~ .gkh-toast {
  top: var(--chart-msg-y) !important; left: var(--chart-msg-x); translate: none;
  box-sizing: border-box; max-width: min(650px, var(--chart-msg-w)); padding: 8px 14px;
  font-size: clamp(13px, 1.6vw, 18px); overflow-wrap: anywhere;
  background-color: rgba(6, 12, 20, .85);
}
/* Very short charts cannot spare half the route for a takeoff
   message. Borrow the title only, never cover a flight warning. */
.gkh:has(> .gkh-toast.show:not([hidden])) .gkn.open .gkn-head.gkn-notice:not(.has-warning) .gkn-title {
  visibility: hidden;
}
.gkh .gkn.open:has(.gkn-head.gkn-notice:not(.has-warning)) ~ .gkh-toast {
  top: var(--chart-note-y) !important; left: var(--chart-note-x); translate: 0 -50%;
  max-width: var(--chart-note-w); padding: 3px 6px; border: 0; border-radius: 8px;
  font-size: clamp(12px, calc(.052 * var(--chart-note-w)), 15px); line-height: 1.16; box-shadow: none;
}
.gkn-scrim { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(3, 8, 16, .34), rgba(2, 6, 12, .6)); }
.gkn-win { position: absolute; left: max(16px, 2.2vw); right: max(16px, 2.2vw); top: max(14px, 2.6vh); bottom: max(14px, 2.6vh);
  max-width: 1640px; margin: 0 auto; display: flex; flex-direction: column; pointer-events: auto; overflow: hidden;
  border-radius: 18px; border: 1px solid rgba(170, 205, 255, .16); background: rgba(7, 13, 24, .94);
  /* no backdrop blur: over (nearly) the whole screen it cost more GPU than the 3D view itself (desktop GPU busy ~35 % in
     flight -> ~55 % with the map open); the 3D view under it is not drawn while the map is open (frame-pacing.js) */
  box-shadow: 0 30px 80px rgba(0, 0, 0, .5), inset 0 1px 0 rgba(255, 255, 255, .06); transform: scale(.985); transition: transform .22s cubic-bezier(.2, .9, .3, 1); }
.gkn.open .gkn-win { transform: none; }
.gkn-head { display: flex; align-items: center; gap: 18px; padding: 10px 12px 10px 18px; border-bottom: 1px solid rgba(255, 255, 255, .07); min-height: 50px; box-sizing: border-box; }
.gkn-title { display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 750; letter-spacing: .01em; white-space: nowrap; }
.gkn-title svg { width: 19px; height: 19px; color: var(--gk-teal); }
.gkn-title small { font-size: 12px; font-weight: 600; color: var(--gk-faint); letter-spacing: .02em; }
.gkn-strip { flex: 1 1 auto; display: flex; justify-content: center; gap: 4px; min-width: 0; overflow: hidden; }
.gkn-strip > span { display: flex; flex-direction: column; align-items: center; padding: 2px 11px; border-radius: 8px; min-width: 54px; }
.gkn-strip i { font-style: normal; font-size: 9px; font-weight: 750; letter-spacing: .14em; color: var(--gk-dim); }
.gkn-strip b { font: 700 14px var(--gk-mono); letter-spacing: -.02em; white-space: nowrap; }
.gkn-strip .gkn-ap b { color: #4be37a; }
.gkn-strip .gkn-ap.off b { color: var(--gk-faint); }
.gkn-strip .gkn-ap.nav b { color: var(--gkn-mag); }
.gkn-strip .gkn-wn { display: none; justify-content: center; padding: 4px 12px; font: 850 12.5px var(--gk-sans); letter-spacing: .14em; border-radius: 8px; border: 2px solid currentColor; }
.gkn-strip .gkn-wn.red { display: flex; color: var(--gk-warn); background: rgba(40, 6, 8, .7); animation: gkn-flash .6s steps(1, end) infinite; }
.gkn-strip .gkn-wn.amber { display: flex; color: var(--gk-caution); background: rgba(30, 20, 2, .7); }
/* The map covers the HUD. Reserve the title's space for the warning on
   narrow screens, including phones with the map controls in the header. */
@media (max-width: 1060px) {
  html:not(.gk-no-warntext) .gkn-head.has-warning .gkn-title small,
  html:not(.gk-no-warntext) .gkn-head.has-warning .gkn-strip > span:nth-child(4) { display: none; }
}
@keyframes gkn-flash { 50% { opacity: .35; } }
.gkn-x { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 7px 10px 7px 12px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, .12);
  background: rgba(255, 255, 255, .05); color: var(--gk-dim); font: 650 12px var(--gk-sans); cursor: pointer; transition: background .15s, color .15s; }
.gkn-x:hover { background: rgba(255, 255, 255, .12); color: var(--gk-fg); }
.gkn-x svg { width: 15px; height: 15px; }
.gkn-x kbd { font: 700 10.5px var(--gk-sans); padding: 1px 5px; border-radius: 4px; border: 1px solid rgba(255, 255, 255, .16); color: var(--gk-dim); }
.gkn-body { flex: 1 1 auto; display: flex; min-height: 0; }
.gkn-map { position: relative; flex: 1 1 auto; min-width: 0; overflow: hidden; background: #0a1729; touch-action: none; cursor: crosshair; }
.gkn-map.pan { cursor: grabbing; }
.gkn-map.over-wp { cursor: grab; }
.gkn-map.over-rw, .gkn-map.over-leg { cursor: pointer; }
.gkn-map canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.gkn-ground:not([hidden]) {position:absolute;top:10px;left:12px;display:flex;
  align-items:center;gap:3px;background:#071316ec;border:1px solid #64756c;border-radius:4px;padding:2px;white-space:nowrap}
.gkn-ground button {color:#ffcf83;cursor:pointer;border:0;background:transparent;padding:8px 10px;
  font:700 12px var(--gk-mono);border-radius:2px}
.gkn-ground button[aria-pressed=true] {background:#ffcf83;color:#0e171b}
.gkn-ground button:focus-visible {outline:2px solid currentColor}
.gkn-map:has(.gkn-ground:not([hidden])) .gkn-cur {top:56px}
.gkn-map:has(.gkn-ground button[aria-pressed=true]) .gkn-cur {opacity:0}
.gkn-ctl { position: absolute; right: 12px; top: 12px; display: flex; flex-direction: column; gap: 6px; }
.gkn-ctl button { width: 36px; height: 36px; display: grid; place-items: center; border-radius: 10px; border: 1px solid rgba(255, 255, 255, .14);
  background: rgba(8, 14, 26, .78); color: var(--gk-fg); cursor: pointer; -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); transition: background .15s, border-color .15s; }
.gkn-ctl button:hover { background: rgba(30, 44, 66, .9); }
.gkn-ctl button.on { border-color: rgba(92, 242, 200, .7); color: var(--gk-teal); }
.gkn-ctl button svg { width: 17px; height: 17px; }
.gkn-ctl hr { width: 22px; margin: 2px auto; border: 0; border-top: 1px solid rgba(255, 255, 255, .1); }
.gkn-hint { position: absolute; left: 0; bottom: 0; right: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; pointer-events: none; padding: 16px 14px 9px;
  background: linear-gradient(180deg, rgba(4, 9, 18, 0), rgba(4, 9, 18, .62));
  font-size: 11.5px; font-weight: 600; color: rgba(220, 232, 248, .62); text-shadow: 0 1px 3px rgba(0, 0, 0, .9); }
.gkn-hint.gkn-overstrip { background: linear-gradient(180deg, rgba(4,9,18,0), rgba(4,9,18,.8) 52%, rgba(4,9,18,.88)); }
.gkn-hint b { color: rgba(240, 246, 255, .92); font-weight: 750; }
.gkn-cur { position: absolute; left: 12px; top: 12px; padding: 5px 9px; border-radius: 8px; background: rgba(8, 14, 26, .72); pointer-events: none;
  font: 650 11.5px var(--gk-mono); color: rgba(236, 244, 255, .85); opacity: 0; transition: opacity .15s; }
.gkn-cur.on { opacity: 1; }
.gkn-pop { position: absolute; z-index: 3; min-width: 214px; max-width: 290px; padding: 12px 12px 11px; border-radius: 13px; display: none;
  background: rgba(10, 17, 30, .95); border: 1px solid rgba(170, 205, 255, .2); box-shadow: 0 16px 44px rgba(0, 0, 0, .5);
  -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); }
.gkn-pop.on { display: block; animation: gkn-pop .16s cubic-bezier(.2, .9, .3, 1.2); }
@keyframes gkn-pop { from { opacity: 0; transform: translateY(4px) scale(.97); } }
.gkn-pop h4 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 750; }
.gkn-pop h4 svg { width: 16px; height: 16px; color: var(--gk-teal); flex: 0 0 auto; }
.gkn-pop p { margin: 4px 0 0; font-size: 12px; line-height: 1.4; color: var(--gk-dim); }
.gkn-pop .gkn-row { display: flex; gap: 6px; margin-top: 10px; }
.gkn-pop .gkn-row .gkn-btn { flex: 1 1 auto; }
.gkn-pop .gkn-altrow { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; font-size: 11.5px; color: var(--gk-dim); font-weight: 650; }
.gkn-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 8px 12px; border-radius: 10px; cursor: pointer; white-space: nowrap;
  font: 700 12.5px var(--gk-sans); color: var(--gk-fg); background: rgba(255, 255, 255, .07); border: 1px solid rgba(255, 255, 255, .15); transition: background .15s, transform .15s, opacity .15s; }
.gkn-btn:hover { background: rgba(255, 255, 255, .13); }
.gkn-btn:active { transform: translateY(1px); }
.gkn-btn svg { width: 15px; height: 15px; }
.gkn-btn.primary { background: var(--gk-teal); color: #04140f; border-color: var(--gk-teal); }
.gkn-btn.primary:hover { background: #7ff7d6; }
.gkn-btn.mag { background: rgba(255, 110, 231, .16); border-color: rgba(255, 110, 231, .55); color: #ffd4f8; }
.gkn-btn.mag:hover { background: rgba(255, 110, 231, .26); }
.gkn-btn.ghost { background: none; border-color: rgba(255, 255, 255, .1); color: var(--gk-dim); font-weight: 650; }
.gkn-btn.ghost:hover { color: var(--gk-fg); background: rgba(255, 255, 255, .06); }
.gkn-btn:disabled { opacity: .42; cursor: default; transform: none; }
.gkn-btn.primary:disabled { opacity: 1; background: rgba(92, 242, 200, .08); border-color: rgba(92, 242, 200, .22); color: rgba(92, 242, 200, .55); }
.gkn-step { display: inline-flex; align-items: center; gap: 2px; border-radius: 9px; background: rgba(255, 255, 255, .05); border: 1px solid rgba(255, 255, 255, .1); }
.gkn-step button { width: 23px; height: 26px; display: grid; place-items: center; border: 0; background: none; color: var(--gk-dim); cursor: pointer; border-radius: 8px; }
.gkn-step button:hover { color: var(--gk-fg); background: rgba(255, 255, 255, .08); }
.gkn-step button svg { width: 13px; height: 13px; }
.gkn-step b { min-width: 56px; text-align: center; font: 700 12.5px var(--gk-mono); color: var(--gk-fg); }
.gkn-step b small { font: 600 10px var(--gk-sans); color: var(--gk-faint); margin-left: 2px; }
.gkn-step b.auto { color: var(--gk-dim); }
.gkn-step b i { font: 800 8px var(--gk-sans); font-style: normal; letter-spacing: .08em; color: var(--gk-teal); margin-left: 3px; vertical-align: 1px; }
.gkn-step b.reset { cursor: pointer; }
.gkn-step b.reset:hover { color: var(--gk-teal); }
.gkn-side { flex: 0 0 clamp(282px, 24vw, 350px); min-width: 0; overflow: hidden; display: flex; flex-direction: column; min-height: 0; border-left: 1px solid rgba(255, 255, 255, .07); background: rgba(5, 10, 19, .5); }
.gkn-sh { padding: 14px 16px 12px; border-bottom: 1px solid rgba(255, 255, 255, .06); }
.gkn-sh h3 { margin: 0; display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--gk-teal); }
.gkn-sh h3 span { font: 650 11.5px var(--gk-mono); letter-spacing: 0; text-transform: none; color: var(--gk-dim); }
.gkn-status { display: flex; align-items: center; gap: 8px; margin: 10px 0 10px; font-size: 12.5px; font-weight: 600; color: var(--gk-dim); line-height: 1.35; }
.gkn-status i { flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; background: rgba(255, 255, 255, .25); }
.gkn-status.nav i { background: var(--gkn-mag); box-shadow: 0 0 10px var(--gkn-mag); }
.gkn-status.nav { color: #ffd4f8; }
.gkn-status.on i { background: #4be37a; }
.gkn-live { display: grid; grid-template-columns: 1fr auto auto; gap: 4px 16px; align-items: baseline;
  margin: 8px 0 10px; font-size: 12px; font-weight: 650; line-height: 1.25; color: var(--gk-dim); }
.gkn-live b { font: 700 12px var(--gk-mono); white-space: nowrap; text-align: right; color: var(--gk-fg); }
.gkn-live > :nth-child(3n) { padding-left: 10px; border-left: 1px solid rgba(180, 210, 240, .16); }
.gkn-live > :nth-child(n + 4) { color: #79dbff; }
@media (max-height: 560px) { .gkn-live { gap: 3px 9px; margin: 5px 0 7px; font-size: 11px; } .gkn-live b { font-size: 11px; } }
.gkn-fly { width: 100%; padding: 10px 12px; font-size: 13.5px; }
.gkn-defs { border-bottom: 1px solid rgba(255, 255, 255, .06); padding: 4px 0; }
.gkn-def { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 16px;
  font-size: 12px; font-weight: 650; color: var(--gk-dim); }
.gkn-list { flex: 1 1 auto; min-height: 0; overflow: auto; margin: 0; padding: 6px 8px 8px; list-style: none; }
.gkn-list::-webkit-scrollbar { width: 8px; } .gkn-list::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .1); border-radius: 8px; }
.gkn-wp { display: flex; align-items: flex-start; gap: 7px; padding: 6px 4px 7px 7px; border-radius: 10px; border-left: 3px solid transparent; cursor: pointer; transition: background .12s; }
.gkn-wp:hover, .gkn-wp.sel { background: rgba(255, 255, 255, .06); }
.gkn-wp.act { border-left-color: var(--gkn-mag); background: rgba(255, 110, 231, .08); }
.gkn-wp.done { opacity: .45; }
.gkn-n { flex: 0 0 auto; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; border: 2px solid var(--gkn-mag); font: 800 11px var(--gk-sans); color: #ffe6fb; }
.gkn-wp.app .gkn-n { border-radius: 5px; transform: rotate(45deg) scale(.82); }
.gkn-wp.app .gkn-n span { transform: rotate(-45deg); font-size: 9px; }
.gkn-wp.act .gkn-n { background: var(--gkn-mag); color: #1a0716; }
.gkn-wm { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.gkn-wt { display: flex; align-items: center; gap: 2px; min-width: 0; }
.gkn-wc { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.gkn-wc .gkn-alt { font: 650 11.5px var(--gk-mono); color: rgba(236, 244, 255, .72); }
.gkn-n { margin-top: 2px; }
.gkn-wl { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.gkn-wl b { font-size: 12.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gkn-wl small { font: 600 10.5px var(--gk-mono); color: var(--gk-faint); white-space: nowrap; }
.gkn-wl small.low { color: var(--gk-caution); }
.gkn-alt { font: 700 12px var(--gk-mono); color: rgba(236, 244, 255, .8); white-space: nowrap; }
.gkn-ic { flex: 0 0 auto; width: 24px; height: 26px; display: grid; place-items: center; border-radius: 8px; border: 0; background: none; color: var(--gk-faint); cursor: pointer; }
.gkn-ic:hover { color: var(--gk-fg); background: rgba(255, 255, 255, .09); }
.gkn-ic svg { width: 14px; height: 14px; }
.gkn-apph { display: flex; align-items: center; gap: 8px; margin: 10px 4px 4px 8px; font-size: 10.5px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #ffb3f1; }
.gkn-apph span { flex: 1 1 auto; }
.gkn-empty { padding: 14px 16px; font-size: 12.5px; line-height: 1.55; color: var(--gk-dim); }
.gkn-empty b { color: var(--gk-fg); }
.gkn-empty ul { margin: 8px 0 0; padding-left: 18px; } .gkn-empty li { margin: 3px 0; }
.gkn-warn { margin: 0 12px 8px; padding: 8px 10px; border-radius: 9px; background: rgba(255, 176, 32, .1); border: 1px solid rgba(255, 176, 32, .35); color: #ffd48a; font-size: 11.5px; line-height: 1.4; font-weight: 600; }
.gkn-warn:empty { display: none; }
.gkn-foot { padding: 10px 12px 12px; border-top: 1px solid rgba(255, 255, 255, .06); display: flex; gap: 8px; }
.gkn-foot .gkn-btn { flex: 1 1 auto; }
@media (max-width: 860px) {
  .gkn-body { flex-direction: column; }
  .gkn-side { flex: 0 0 auto; max-height: 42%; border-left: 0; border-top: 1px solid rgba(255, 255, 255, .08); }
  .gkn-strip { display: none; }
  html:not(.gk-no-warntext) .gkn-head.has-warning .gkn-title,
  .gkn-head.has-warning .gkn-strip > span:not(.gkn-wn) { display: none; }
  html:not(.gk-no-warntext) .gkn-head.has-warning .gkn-strip { display: flex; justify-content: flex-start; }
  .gkn-head.has-warning .gkn-wn { min-width: 0; padding: 3px 6px; text-align: center; font-size: 11.5px; line-height: 13px; letter-spacing: .035em; }
  .gkn-hint { display: none; }
}
@media (max-height: 560px) { .gkn-hint { display: none; } }
@media (max-width: 380px) {
  .gkn-title small:not(.gkn-been) { display: none; }
}
/* The phone panel has one scroll surface. On short screens the header,
   defaults and actions alone can be taller than the entire available space. */
@media (max-width: 860px), (max-height: 560px) {
  .gkn-head { justify-content: space-between; }
  .gkn-side { display: block; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;
    scrollbar-width: thin; scrollbar-color: rgba(177,208,246,.5) transparent; }
  .gkn-sh { padding: 9px 10px; }
  .gkn-sh h3 { gap: 5px; font-size: 12px; }
  .gkn-sh h3 span { font-size: 10.5px; text-align: right; }
  .gkn-status { margin: 6px 0; font-size: 12px; }
  .gkn-def { padding: 2px 10px; gap: 5px; }
  .gkn-list { overflow: visible; padding-inline: 4px; }
  .gkn-wc .gkn-alt { white-space: normal; overflow-wrap: anywhere; }
  .gkn-ic { width: 32px; height: 34px; }
  .gkn-step button { width: 30px; }
  .gkn-foot { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 8px; }
  .gkn-foot .gkn-btn { white-space: normal; min-width: 0; padding: 7px 4px; gap: 4px; }
  .gkn-foot svg { flex-shrink: 0; }
  .gkn-pop { box-sizing: border-box; min-width: min(214px, 100% - 16px); max-width: min(290px, 100% - 16px);
    max-height: calc(100% - 16px); overflow-y: auto; overscroll-behavior: contain; }
  .gkn-pop .gkn-row, .gkn-pop .gkn-altrow { flex-wrap: wrap; }
  .gkn-head .gkn-ctl { position: static; display: flex; align-items: center; flex-direction: row; }
  .gkn-head .gkn-ctl hr { width: 1px; height: 20px; margin: 0 3px; background: rgba(255,255,255,.2); }
}
@media (orientation: landscape) and (max-height: 560px) {
  .gkn-body { flex-direction: row; }
  .gkn-body > .gkn-side, html.gk-touch.gkx-phone .gkn-body > .gkn-side {
    flex: 0 0 clamp(218px, 39vw, 296px); max-height: none;
    border-top: 0; border-left: 1px solid rgba(255, 255, 255, .09); }
  .gkn-ctl { right: 8px; top: 8px; gap: 5px; }
}
@media (max-width: 650px) and (max-height: 560px) {
  /* Keep one continuous title slot next to the controls. */
  .gkn-head .gkn-ctl { margin-left: auto; }
}
@media (max-width: 560px) and (max-height: 560px) {
  .gkn-head { gap: 8px; padding-inline: 10px; }
  .gkh .gkn.open:has(.gkn-head.gkn-notice:not(.has-warning)) ~ .gkh-toast { padding-block: 1px; line-height: 1.12; }
  .gkn-head:has(.gkn-ctl) .gkn-title small:not(.gkn-been) { display: none; }
}
/* The narrowest strip still has a full-size close target and
   accessible text, showing just its cross beside the four map buttons. */
@media (max-width: 499px) and (orientation: landscape) {
  .gkn-head .gkn-ctl { gap: 2px; }
  .gkn-head .gkn-ctl hr { display: none; }
  .gkn-head:has(.gkn-ctl) .gkn-x kbd { display: none; }
  .gkn-head:has(.gkn-ctl) .gkn-x { font-size: 0; gap: 0; width: 42px; min-height: 40px; padding: 0; justify-content: center; }
}
@media (orientation: landscape) and (max-height: 282px) {
  .gkn-map > .gkn-ctl { display: grid; grid-template-columns: auto auto; }
  .gkn-map > .gkn-ctl hr { display: none; }
}
`;

function nmStr(m) { const nm = m / NM; return nm < 10 ? `${fmtDec(nm, 1)} NM` : `${fmtInt(nm)} NM`; }
const pad3 = (d) => String(Math.round(((d % 360) + 360) % 360) % 360).padStart(3, '0');
const bearing = (x0, z0, x1, z1) => ((Math.atan2(x1 - x0, -(z1 - z0)) / DEG) + 360) % 360;

/**
 * createNavMap({ hud, route }) → { element, open(src), close(), toggle(src), isOpen, setFlight(flight, def),
 *   update(dt, flight, world), drawMinimapOverlay(ctx, X, Y, scale, size), setReturnBase(base), setTargeting(handler) }.
 * hud: the HUD (showMessage, mountMap); route: the shared src/nav/route.js Route (attached to the flight model).
 */
export function createNavMap({ hud, route }) {
  injectCSS('base', BASE_CSS);
  injectCSS('navmap', CSS);
  const root = el('div', 'gkn');
  root.setAttribute('lang', LANG);
  el('div', 'gkn-scrim', root);
  const win = el('div', 'gkn-win', root);
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-label', $t('Harita'));
  // header: title, flight strip, close
  const head = el('div', 'gkn-head', win);
  const title = el('div', 'gkn-title', head);
  title.innerHTML = ICON.map;
  title.append($t('Harita'));
  const note = el('small', null, title, $t('rota planlama'));
  const strip = el('div', 'gkn-strip', head);
  const cell = (label, cls) => { const c = el('span', cls, strip); el('i', null, c, label); return el('b', null, c, '—'); };
  const sIas = cell($t('HIZ KT')), sAlt = cell($t('İRTİFA FT')), sHdg = cell($t('BAŞ')), sGs = cell($t('YER HIZI'));
  const apCell = el('span', 'gkn-ap off', strip); el('i', null, apCell, $t('OTOPİLOT')); const sAp = el('b', null, apCell, $t('KAPALI'));
  // the HUD's warnings sit under the map: the most urgent one is repeated here
  const wCell = el('span', 'gkn-wn', strip);
  // Only attach the two live rows in airliner altitude modes. These values
  // must not be part of panelKey: rebuilding a leg loses editing focus.
  const live = document.createElement('div');
  live.className = 'gkn-live';
  el('span', null, live, $t('Anlık'));
  const nowAlt = el('b', null, live), nowSpeed = el('b', null, live);
  el('span', null, live, $t('AP hedefi'));
  const targetAlt = el('b', 'gkn-target-alt', live), targetSpeed = el('b', 'gkn-target-speed', live);
  targetSpeed.title = $t('Otopilotun şu anda uyguladığı hız. Rota seçimin ve uçağın sınırları birlikte hesaba katılır.');
  const closeBtn = el('button', 'gkn-x', head);
  closeBtn.type = 'button';
  closeBtn.innerHTML = ICON.close;
  closeBtn.append($t('Kapat'));
  el('kbd', null, closeBtn, 'J');
  // body: map + side panel
  const body = el('div', 'gkn-body', win);
  const mapEl = el('div', 'gkn-map', body);
  const cv = el('canvas', null, mapEl);
  const ctx = cv.getContext('2d');
  const ctl = el('div', 'gkn-ctl', mapEl);
  const mkCtl = (icon, t) => { const b = el('button', null, ctl); b.type = 'button'; b.innerHTML = icon; b.title = t; b.setAttribute('aria-label', t); return b; };
  const zIn = mkCtl(ICON.plus, $t('Yakınlaştır')), zOut = mkCtl(ICON.minus, $t('Uzaklaştır'));
  el('hr', null, ctl);
  const bFollow = mkCtl(ICON.target, $t('Uçağı ortala ve takip et')), bFit = mkCtl(ICON.fit, $t('Tüm harita / rota'));
  const ground = el('div','gkn-ground',mapEl);
  const pick = el('button','gkn-pick',ground), remove = el('button','gkn-remove',ground,'×');
  pick.type = remove.type = 'button';
  remove.setAttribute('aria-label',$t('Yer hedefini kaldır'));
  ground.hidden = true;
  let targeting = null, picking = false, pickVersion = 0;
  function showPick(message) {
    const marked = targeting?.point;
    ground.hidden = !targeting || (!targeting.available && !marked);
    pick.setAttribute('aria-pressed',String(picking));
    pick.textContent = message || (picking ? $t('Haritada hedef seç') : marked ? $t('Hedefi değiştir') : $t('Yer hedefi'));
    remove.hidden = !marked;
    dirty = true;
    hud?.invalidateMinimap?.();
  }
  pick.addEventListener('click',()=>{
    if (!isOpen || !targeting?.available || pick.disabled) return;
    picking = !picking;
    closePop();
    if (picking && view.s < .028) {
      const focus = targeting.point || flight.position;
      api.lookAt(focus.x,focus.z,.035);
    }
    showPick();
  });
  remove.addEventListener('click',()=>{
    if (!isOpen || !targeting?.point) return;
    ++pickVersion;
    pick.disabled = false;
    targeting.clear();
    picking = false;
    showPick();
  });
  async function pickPoint(x,z) {
    const v = ++pickVersion;
    pick.disabled = true;
    showPick($t('Eğitim hedefleri hazırlanıyor…'));
    let result;
    try { result = await targeting.pick(x,z,()=>v===pickVersion); }
    catch (error) { console.warn('[map] target',error); }
    if (v !== pickVersion) return;
    pick.disabled = false;
    picking = !result;
    showPick(result ? null : $t('Uygun alan seç'));
  }
  function drawGround(c,X,Y,mini) {
    const p = targeting?.point;
    if (!p) return;
    const r = mini ? 5 : 10;
    c.save();
    c.translate(X(p.x,p.z),Y(p.z,p.x));
    c.strokeStyle='#16100d'; c.lineWidth=4;
    c.strokeRect(-r,-r,r*2,r*2);
    c.strokeStyle='#ffbd68'; c.lineWidth=2;
    c.strokeRect(-r,-r,r*2,r*2);
    c.fillStyle='#ffbd68';
    c.fillRect(-2,-2,4,4);
    if (!mini) {
      c.font='800 13px '+MONO; c.textAlign='left'; c.textBaseline='middle';
      c.strokeStyle='#16100d'; c.lineWidth=4;
      c.strokeText('TGT',r+6,0); c.fillText('TGT',r+6,0);
    }
    c.restore();
  }
  const cur = el('div', 'gkn-cur', mapEl);
  const hint = el('div', 'gkn-hint', mapEl);
  const touch = touchMode;   // (this map is made before the on-screen controls set html.gk-touch)
  const TAP = touch() ? $t('Dokun') : $t('Tıkla'), tap = touch() ? $t('dokun') : $t('tıkla');
  hint.innerHTML = $t`<span><b>${TAP}</b> nokta ekle</span><span><b>Sürükle</b> noktayı taşı · haritayı kaydır</span><span><b>${touch() ? $t('İki parmak') : $t('Tekerlek')}</b> yakınlaştır</span><span><b>Pist ucuna ${tap}</b> yaklaşma</span>${touch() ? '' : $t('<span><b>J / Esc</b> kapat</span>')}`;
  const pop = el('div', 'gkn-pop', mapEl);
  const side = el('aside', 'gkn-side', body);
  side.setAttribute('aria-label', $t('Rota ayarları ve noktalar'));

  // ---------------------------------------------------------------- state
  let isOpen = false, flight = null, def = null, world = null, category = 'airliner';
  let refuel = null, others = null;
  let returnBase = null, frameReturn = false;
  let W = 0, H = 0, dpr = 1;
  const view = { cx: 0, cz: -9000, s: 0.03 };
  let fitted = null, headerControls = false, useSheet = true;
  let controlRight = 58, controlBottom = 202;
  const frame = createChartFrame();
  let follow = true, viewInit = false, dirty = true, redrawT = 0, stripT = 0, chartRevision = 0;
  const navHeading=(degrees,p)=>pad3(degrees+(world?.runways?.headingOffset?.(p.x,p.z)||0));
  let localChart, localImage, localComing=false, overview, wideSheet, wideImage, requestedWide, reopened=false;
  const airportInfo = code => localChart?.airportNames?.[code] || AIRPORTS[code];
  function cancelWide(){
    if (requestedWide?.cancel?.()) requestedWide = null;
  }
  function wideLayer(){
    if(!isOpen || !world?.terrain?.chartAround || view.s<.0015)return cancelWide();
    const at=world.terrain.chartAround({x:view.cx,z:view.cz});
    if(requestedWide===at)return;
    requestedWide=at;
    loadBayMap(at.image).then(image=>{
      if(image && requestedWide===at){
        wideSheet=at;wideImage=image;chartRevision++;dirty=true;
      }
    });
  }
  function currentCharts(){
    const point = flight?.position;
    const chart = point && world?.terrain?.chartAt?.(point);
    const changed=chart!==localChart;
    // The HUD can already own a partial sheet for a region entered with J closed.
    const repair=reopened && chart?.reopen?.();
    // All HUD pages may have failed after opening. There is then no
    // partial canvas to return, but the same single retry still applies.
    const retryEmpty=reopened && chart?.geo && !localImage && !chart.imagePending;
    // An already pending HUD read can reveal gaps later. Its completion
    // marks the chart dirty. Keep this opening's repair for that draw,
    // consuming it before J starts any read of its own.
    reopened=!!(reopened && chart?.imagePending);
    if(changed) {
      localImage?.cancel?.();
      if(!chart?.geo)survey.close();
      localChart=chart;
      localImage=repair || null;
      tiles.setWorld(chart || world);
      chartRevision++;
    }
    if(!chart)localComing=false;
    if(chart && (changed || repair || retryEmpty)) {
      localComing=true;
      // (one that never comes must not keep the card below it away)
      setTimeout(()=>{if(localChart===chart&&localComing){localComing=false;chartRevision++;dirty=true;}},3000);
      loadBayMap(chart.image).then(img=>{
        if(localChart===chart) { localComing=false; localImage=img; sourceChart=null; chartRevision++; dirty=true; }
      });
    }
  }
  // Feather only the J overlay, never the original menu or navigation
  // assets. Cache one masked image while zooming; no per-frame readbacks.
  let blended,sourceChart;
  function edgeBlend(img){
    if(sourceChart===img)return blended;
    const layer=document.createElement('canvas');
    const w=layer.width=img.width, h=layer.height=img.height;
    const g=layer.getContext('2d');
    g.drawImage(img,0,0);
    g.globalCompositeOperation='destination-in';
    for(const [x,y] of [[w,0],[0,h]]){
      const gradient=g.createLinearGradient(0,0,x,y);
      for(const [t,a] of [[0,0],[.01,0],[.07,.67],[.118,1],[.882,1],[.93,.67],[.99,0],[1,0]])
        gradient.addColorStop(t,'rgba(0,0,0,'+a+')');
      g.fillStyle=gradient;
      g.fillRect(0,0,w,h);
    }
    sourceChart=img; blended=layer;
    return layer;
  }
  function localLayer(c, x0,z0,x1,z1,s,mpp) {
    const [a,b,k,d,x,z]=localChart.axes;
    const px=t=>t*s;
    const args=[c,x0,z0,x1,z1,px,px,s,mpp];
    c.save();
    c.transform(a,b,k,d,X(x),Y(z));
    const m=localImage.meta;
    if(isOpen && s>=.009) localImage.refine?.(x0,z0,x1,z1,()=>{
      sourceChart=null; chartRevision++; dirty=true;
    });
    // The bay artwork fades in the outer 12%. Keep its backing there too.
    const bleed = wideSheet && s < .032;
    const dx = .118 * (m.maxX - m.minX), dz = .118 * (m.maxZ - m.minZ);
    const cover = bleed ? { minX:m.minX+dx, maxX:m.maxX-dx, minZ:m.minZ+dz, maxZ:m.maxZ-dz } : m;
    tiles.draw(...args, chartUnderlay(localChart.terrain?.nodes?.root, mpp), cover);
    const image=bleed ? edgeBlend(localImage.img) : localImage.img;
    c.drawImage(image, m.minX*s, m.minZ*s, (m.maxX-m.minX)*s, (m.maxZ-m.minZ)*s);
    tiles.draw(...args);
    c.restore();
  }
  let base = null, baseName = '', baseLoading = false, baseAsked = false;   // { img, meta } baked bay map (maps hook: of the flight's map)
  const bakeOf = () => activeMap().mapImage || 'bay-map';
  function loadBase(name) {
    const atlas=activeMap().routeChart;
    overview?.cancel?.();
    overview=null;
    if(atlas) atlas().then(m=>{if(baseName===name){overview=m; chartRevision++;dirty=true;}});
    baseName = name; base = null; baseLoading = baseAsked = false; chartRevision++;
    if (typeof name !== 'function') readBase();
  }
  // The world's card is drawn by the page itself, and the sheet
  // of the small map mostly hides it: only for a view which that does not fill, and once.
  function readBase() {
    const name = baseName;
    baseLoading = baseAsked = true;
    loadBayMap(name).then((m) => { if (baseName === name) { base = m; baseLoading = false; chartRevision++; dirty = true; } });
  }   // (a picture is first asked for by setFlight: the flight's map is known then; one that failed again when the map is
  //      opened, not in every frame)
  // Multiple pages arrive within a few frames. Updating symbols must not
  // wait for them, nor should every page trigger another full raster pass.
  let pendingTiles = false, nextPaint = 0;
  function tilesChanged() {
    if (activeMap().id !== 'world') { chartRevision++; dirty = true; return; }
    pendingTiles = true;
    if (performance.now() >= nextPaint) dirty = true;
  }
  const tiles = createDetailTiles({ changed: tilesChanged });
  const survey = createChartPages(tilesChanged);
  const trail = new Float32Array(TRAIL_CAP * 2);
  let trailHead = 0, trailCount = 0, trailT = 0;
  let sel = null, hover = null;                   // { type: 'wpt' | 'rw' | 'leg', id?, rw?, index? }
  let lastRouteVersion = -1, lastPanelKey = '', low = [];
  const pointers = new Map();
  let gesture = null;                            // { mode: 'pan' | 'drag' | 'pinch' | 'maybe', … }
  const X = (x) => W / 2 + (x - view.cx) * view.s;
  const Y = (z) => H / 2 + (z - view.cz) * view.s;
  // X/Y are the unturned units for the backing and all pointer gestures.
  // PX/PY project pairs to the upright screen for text, pins and routes.
  const PX = (x,z=view.cz) => W/2 + frame.dx(x-view.cx,z-view.cz)*view.s;
  const PY = (z,x=view.cx) => H/2 + frame.dz(x-view.cx,z-view.cz)*view.s;
  PX.heading = frame.heading;
  const wx = (px) => view.cx + (px - W / 2) / view.s;
  const wz = (py) => view.cz + (py - H / 2) / view.s;
  const bounds = REGION.bounds;

  function sMin() {
    if (returnBase && activeMap().id === 'world') return Math.min(W,H) / 41000000;
    if (route.approach?.profile || route.user.some(w => w.via)) return Math.min(W,H) / 41000000;
    return Math.min(W / (bounds.maxX - bounds.minX), H / (bounds.maxZ - bounds.minZ)) * 0.82;
  }
  function clampView() {
    view.s = clamp(view.s, sMin(), S_MAX);
    // On World these bounds describe the launch chart, not the globe.
    if (activeMap().id === 'world' || route.approach?.profile || route.user.some(w => w.via)) return;
    const mx = 6000, mz = 6000;
    view.cx = clamp(view.cx, bounds.minX - mx, bounds.maxX + mx);
    view.cz = clamp(view.cz, bounds.minZ - mz, bounds.maxZ + mz);
  }
  function zoomAt(px, py, k) {
    const x = wx(px), z = wz(py);
    view.s = clamp(view.s * k, sMin(), S_MAX);
    view.cx = x - (px - W / 2) / view.s;
    view.cz = z - (py - H / 2) / view.s;
    clampView();
    dirty = true;
  }
  function fit(x0, z0, x1, z1, pad = 90) {
    // A fit spans the entire route chart, potentially half the Earth.
    // Return to the local survey when the pilot centres the aircraft.
    useSheet = false;
    if (frame.set(null)) chartRevision++;
    const w = Math.max(x1 - x0, 1500), h = Math.max(z1 - z0, 1500);
    // The desktop margin can consume almost the whole phone canvas. Leave
    // space for the plane, the scale and any controls still over the map.
    const compact = W < 640 || H < 420;
    const margin = compact ? Math.min(pad, Math.max(24, Math.min(W, H) * .16)) : pad;
    const onWorld = activeMap().id === 'world';
    const inset = onWorld ? Math.min(W * .5, controlRight + 16) : 0;
    const top = onWorld && compact && activeMap().arrival ? Math.max(40, margin) : margin;
    const right = compact && !headerControls ? Math.max(margin, 64, inset) : margin;
    const bottom = compact && route.waypoints.length ? Math.max(margin, headerControls ? 58 : 80) : margin;
    view.s = clamp(Math.min((W - margin - right) / w, (H - top - bottom) / h), sMin(), 0.25);
    view.cx = (x0 + x1) / 2 + (right - margin) / (2 * view.s);
    view.cz = (z0 + z1) / 2 + (bottom - top) / (2 * view.s);
    clampView();
    dirty = true;
  }
  function fitRoute() {
    // Following the aircraft would undo the procedure centre on the very
    // next frame, cutting off the downwind leg of an asymmetric turn.
    follow = false;
    bFollow.classList.remove('on');
    const p = flight && flight.position;
    let x0 = p ? p.x : 0, x1 = x0, z0 = p ? p.z : 0, z1 = z0;
    function include(w) {
      x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x);
      z0 = Math.min(z0, w.z); z1 = Math.max(z1, w.z);
    }
    for (const w of route.waypoints) include(w);
    if (returnBase) include(returnBase);
    // Departure legs can disappear behind the aircraft in cruise. Keep
    // the same airport positions that are drawn on the planned chart.
    if (activeMap().id === 'world' && activeMap().arrival) {
      for (const field of world?.runways?.airports || []) {
        const point = chartAirportCenter(field, localChart);
        if (point) include(point);
      }
    }
    if (route.waypoints.length || returnBase) fit(x0, z0, x1, z1);
    else fit(bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ, 20);
    fitted = { ...view };
  }

  const notice = hud?.element?.querySelector?.('.gkh-toast');
  function positionNotice() {
    // A clearance can still be on the HUD when the pilot opens J. Keep
    // the message inside the map, clear of the editor and zoom controls.
    // Offsets here are unaffected by the window's opening animation.
    if (!notice || !isOpen) return;
    const titleWidth = (headerControls ? ctl : closeBtn).offsetLeft;
    const useTitle = window.innerWidth <= 860 && titleWidth >= 154;
    head.classList.toggle('gkn-notice', useTitle);
    if (useTitle) {
      notice.style.setProperty('--chart-note-x', (win.offsetLeft + titleWidth / 2) + 'px');
      notice.style.setProperty('--chart-note-y', (win.offsetTop + head.offsetHeight / 2 + 1) + 'px');
      notice.style.setProperty('--chart-note-w', (titleWidth - 12) + 'px');
    }
    const end = headerControls ? W : ctl.offsetLeft;
    notice.style.setProperty('--chart-msg-x', (win.offsetLeft + mapEl.offsetLeft + end / 2) + 'px');
    notice.style.setProperty('--chart-msg-y', (win.offsetTop + mapEl.offsetTop + 10) + 'px');
    notice.style.setProperty('--chart-msg-w', Math.max(1, end - 20) + 'px');
    if (useTitle && !head.classList.contains('has-warning') && notice.offsetHeight > head.offsetHeight)
      head.classList.remove('gkn-notice');
  }
  // The HUD replaces the toast text between clearances. Reconsider its
  // slot even if a previous message needed the full width below the title.
  const noticeText = notice && typeof MutationObserver === 'function' ? new MutationObserver(positionNotice) : null;
  function layout() {
    // The narrow layout hides the telemetry row, freeing room for touch
    // controls above the chart. Keep the original buttons and listeners.
    headerControls = window.innerWidth <= 860 && window.innerHeight <= 560 &&
      head.clientWidth >= (document.documentElement.classList.contains('gkx-phone') ? 400 : 384);
    if (headerControls && ctl.parentElement !== head) head.insertBefore(ctl, closeBtn);
    if (!headerControls && ctl.parentElement !== mapEl) mapEl.insertBefore(ctl, cur);
    W = Math.max(1, mapEl.clientWidth); H = Math.max(1, mapEl.clientHeight);
    // Short landscape screens wrap the map buttons into two columns.
    // Capture their actual footprint once per layout, outside the draw loop.
    if (!headerControls && activeMap().id === 'world' && ctl.offsetLeft > 0) {
      controlRight = W - ctl.offsetLeft + 4;
      controlBottom = ctl.offsetTop + ctl.offsetHeight + 4;
    } else {
      controlRight = 58; controlBottom = 202;
    }
    positionNotice();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(W * dpr), height = Math.round(H * dpr);
    if (cv.width !== width) cv.width = width;
    if (cv.height !== height) cv.height = height;
    // Rotate a fitted chart around its route. Preserve a pilot's manual zoom.
    if (fitted && !follow && fitted.s === view.s && fitted.cx === view.cx && fitted.cz === view.cz) fitRoute();
    else clampView();
    dirty = true;
  }
  window.addEventListener('resize', () => { if (isOpen) layout(); });
  // The touch layout may change the header or editor height after the
  // resize event. Only observe the live chart, not the background flight.
  const chartBox = typeof ResizeObserver === 'function' && new ResizeObserver(() => {
    if (!isOpen) return;
    if (W !== mapEl.clientWidth || H !== mapEl.clientHeight) layout();
    else if (notice && !noticeText) positionNotice();
  });

  // ---------------------------------------------------------------- world data
  const airports = () => { const r = (world && world.runways) || shared.runways; return r?.nearby?.length ? r.airports.concat(r.nearby) : r && Array.isArray(r.airports) ? r.airports : []; };
  const rwEnds = () => runwayEnds((world && world.runways) || shared.runways);
  const landmarks = () => (world && world.landmarks && Array.isArray(world.landmarks.landmarks) ? world.landmarks.landmarks : []);
  const heli = () => category === 'helicopter';
  const altStep = () => (heli() ? 100 : 500) * FT;

  // ---------------------------------------------------------------- hit testing (CSS px)
  function hitTest(px, py) {
    const Wp = route.waypoints;
    let best = null, bd = 14;
    for (let i = Wp.length - 1; i >= 0; i--) {
      if (Wp[i].hiddenFix) continue;
      const d = Math.hypot(X(Wp[i].x) - px, Y(Wp[i].z) - py);
      if (d < bd) { bd = d; best = { type: 'wpt', id: Wp[i].id }; }
    }
    if (best) return best;
    // runway ends: the threshold and the first ~12 % of the runway
    let rb = null, rd = 16;
    for (const e of rwEnds()) {
      const tx = X(e.x), ty = Y(e.z);
      let d = Math.hypot(tx - px, ty - py);
      const ux = e.dx, uz = e.dz, L = Math.min(e.length * 0.14, 500) * view.s;
      const ax = px - tx, ay = py - ty, t = clamp(ax * ux + ay * uz, 0, L);
      d = Math.min(d, Math.hypot(ax - ux * t, ay - uz * t) + 3);
      if (d < rd) { rd = d; rb = e; }
    }
    if (rb) return { type: 'rw', rw: rb };
    // legs into user points and into the first approach point: insert a user waypoint
    const nu = route.user.length;
    for (let i = 0; i < Wp.length && i <= nu; i++) {
      if (Wp[i].via || Wp[i].departure || (i < route.active && route.hasActive)) continue;
      const a = route.legStart(i);
      if (!a) continue;
      const x0 = X(a.x), y0 = Y(a.z), x1 = X(Wp[i].x), y1 = Y(Wp[i].z);
      const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
      if (L2 < 400) continue;
      const t = clamp(((px - x0) * dx + (py - y0) * dy) / L2, 0.08, 0.92);
      if (Math.hypot(x0 + dx * t - px, y0 + dy * t - py) < 7) return { type: 'leg', index: i };
    }
    return null;
  }

  // ---------------------------------------------------------------- actions
  function say(text, ms = 2200) { if (hud && hud.showMessage) hud.showMessage(text, ms); }
  function airborne() { return !!flight && !flight.crashed && !flight.onGround && !(flight.agl < 25); }
  function acId() { return (def && def.id) || (flight && flight.spec && flight.spec.id) || ''; }
  function ensureDefaultAlt() {
    if (route.defaultAlt != null || !flight) return;
    const cur = Math.round((flight.altitude || 0) / (500 * FT)) * 500 * FT;
    const floor = (flight.onGround ? (heli() ? 1000 : 3000) : (heli() ? 500 : 1500)) * FT;
    route.setDefaultAlt(Math.max(cur, floor));
  }
  function envForRoute() {
    if (!world) return null;
    return {
      groundAt: (x, z) => { const h = world.getGroundHeight(x, z); return Number.isFinite(h) ? h : 0; },
      obstacleAt: world.getObstacleHeight ? (x, z) => world.getObstacleHeight(x, z) : null,
      bounds: activeMap().id === 'world' ? null : (world.region && world.region.local) || bounds,
      terrain: world.runways?.relief,   // (World: the mountains around the two fields of the flight)
    };
  }
  /** Engage / switch the autopilot to the route (LNAV). */
  function flyRoute(kind = 'fly') {
    if (!flight || !route.hasActive) return false;
    if (!airborne()) { say($t('Otopilot yerde açılamaz: kalkıştan sonra O tuşu ya da «Rotayı uç»'), 2600); return false; }
    const was = flight.autopilot && flight.autopilot.on;
    const man = was && flight.autopilot.athr === false;
    const ok = flight.engageNav ? flight.engageNav() : false;
    if (!ok) { say($t('Otopilot şu an rotaya bağlanamıyor'), 1800); return false; }
    const A = route.approach;
    // anonymous: aircraft, number of user points, approach runway (e.g. KSFO28R), how it was engaged (fly / dir / app)
    trackEvent('route', { ac: acId(), pt: route.user.filter(w => !w.via && !w.departure).length, rw: A ? A.name.replace(/\s+/g, '') : '', k: kind });
    if (!was) say(heli() ? $t('AFCS rotada: NAV') : $t('Otopilot rotada: LNAV'), 1600);
    else if (man) say($t('A/THR: rota hızı yeniden tutuluyor'), 1400);
    dirty = true; lastPanelKey = '';
    return true;
  }
  function addPoint(x, z, index) {
    ensureDefaultAlt();
    const w = route.add(x, z, index == null ? {} : { index });
    sel = { type: 'wpt', id: w.id };
    return w;
  }
  function directTo(id) {
    route.directTo(id);
    if (!flyRoute('dir') && !airborne()) say($t('Direkt rota hazır: kalkıştan sonra O ile otopilotu aç'), 2200);
    sel = null; closePop();
  }
  function approach(rw) {
    const cat = category;
    route.env = envForRoute();
    if (flight && cat === 'airliner') {
      const v = flight.velocity;
      const track = v && Math.hypot(v.x,v.z) > 3 ? Math.atan2(v.x, -v.z) : flight.heading * DEG;
      const departure = flight.onGround && world?.departureRunway;
      const p = departure || flight.position;
      route.setPosition(p.x, p.z, departure ? departure.heading : track);
      route.setApproach(rw, cat, { ...route.env, flight });
    } else route.setApproach(rw, cat, { ...route.env, flight });
    const code = airportInfo(rw.airport)?.code || rw.airport;
    sel = null; closePop();
    const cfg = category === 'airliner' ? $t(' · flap ve iniş takımı zamanında otomatik iner') : category === 'fighter' ? $t(' · iniş takımı zamanında otomatik iner') : '';
    if (flyRoute('app')) say($t`${code} ${rw.ident} yaklaşması: otopilot ${heli() ? $t('piste getirip askıda tutacak') : $t('ILS ile indirecek')}${cfg}`, 3400);
    else if (!airborne()) say($t`${code} ${rw.ident} yaklaşması hazır: kalkıştan sonra «Rotayı uç»`, 2400);
    const hills = route.env?.terrain?.warn?.(route.approach);
    if (hills) say(hills, 8500);
    const apt = route.approach;
    if (apt?.profile) fitRoute();
    else if (apt) {                                   // show the whole procedure
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const w of apt.points) { x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x); z0 = Math.min(z0, w.z); z1 = Math.max(z1, w.z); }
      if (flight) { x0 = Math.min(x0, flight.position.x); x1 = Math.max(x1, flight.position.x); z0 = Math.min(z0, flight.position.z); z1 = Math.max(z1, flight.position.z); }
      follow = false; bFollow.classList.remove('on');
      fit(x0, z0, x1, z1, 70);
    }
  }
  function setAlt(id, dir) {
    const w = route.byId(id);
    if (!w || w.fixedAlt) return;
    const cur = route.altFor(w) ?? (flight ? flight.altitude : 1000);
    const st = altStep();
    route.setAlt(id, clamp(Math.round(cur / st) * st + dir * st, (heli() ? 200 : 1000) * FT, (heli() ? 10000 : 39000) * FT));
  }
  function setDefault(dir) {
    const st = altStep();
    const cur = route.defaultAlt ?? (flight ? flight.altitude : 1000);
    route.setDefaultAlt(clamp(Math.round(cur / st) * st + dir * st, (heli() ? 200 : 1000) * FT, (heli() ? 10000 : 39000) * FT));
  }
  // speeds: the leg's effective speed (own / route default / automatic), stepped in 10 kt or Mach 0.01–0.05
  const _sp = { ias: NaN, mach: NaN, auto: true, src: 'auto' };
  const legAlt = (w) => route.altFor(w) ?? (flight ? flight.altitude : 0);
  const spdOf = (w) => legSpeed(route, w, category, legAlt(w), _sp);
  const spdNum = (sp) => (Number.isFinite(sp.mach) ? `M${sp.mach.toFixed(2)}` : String(Math.round(sp.ias / KT)));
  const spdUnit = (sp) => (Number.isFinite(sp.mach) ? '' : 'kt');
  function stepSpeed(sp, dir) {
    const P = ROUTE_SPEED[category] || ROUTE_SPEED.airliner;
    if (Number.isFinite(sp.mach)) {
      const st = P.machStep || 0.05;
      return { mach: Math.round(clamp(Math.round(sp.mach / st) * st + dir * st, P.machMin, P.machMax) * 100) / 100 };
    }
    return { ias: clamp(Math.round(sp.ias / KT / P.step) * P.step + dir * P.step, P.min, P.max) * KT };
  }
  function setSpd(id, dir) { const w = route.byId(id); if (w && !w.fixedSpd) route.setSpeed(id, stepSpeed({ ...spdOf(w) }, dir)); }
  function defaultSpd() {
    if (route.defaultSpd != null) return { ias: route.defaultSpd, mach: NaN, auto: false };
    if (route.defaultMach != null) return { ias: NaN, mach: route.defaultMach, auto: false };
    const a = autoCruise(category, route.defaultAlt ?? (flight ? flight.altitude : 0), {});
    a.auto = true;
    return a;
  }
  function spdStepper(w) {
    const sp = spdOf(w);
    const view = () => { const v = spdOf(w); return { text: spdNum(v), unit: spdUnit(v), dim: v.src !== 'wpt', auto: v.auto, reset: v.src === 'wpt' }; };
    return stepper(view, (d) => setSpd(w.id, d), () => route.setSpeed(w.id, {}));
  }
  /** Map label: "250 kt" (automatic values too), '' where the final's own logic flies. */
  function speedText(w) {
    if (w.kind === 'thr' || w.kind === 'hov') return '';
    const sp = spdOf(w);
    return Number.isFinite(sp.mach) ? `M${sp.mach.toFixed(2)}` : `${Math.round(sp.ias / KT)} kt`;
  }

  // ---------------------------------------------------------------- popup
  function closePop() { pop.classList.remove('on'); pop.textContent = ''; popFor = null; popStale = false; }
  let popFor = null;
  function showPop(target) {
    popFor = target; popStale = false;
    pop.textContent = '';
    if (target.type === 'wpt') {
      const w = route.byId(target.id);
      if (!w) { closePop(); return; }
      const h4 = el('h4', null, pop);
      if (w.kind === 'wpt' && !w.fixedAlt) {
        h4.append($t`Nokta ${w.name}`);
        const i = route.indexOf(w.id);
        const prev = i > 0 ? route.waypoints[i - 1] : (flight ? { x: flight.position.x, z: flight.position.z } : null);
        if (prev) el('p', null, pop, `${i > 0 ? $t('Önceki noktadan') : $t('Uçaktan')} ${nmStr(Math.hypot(w.x - prev.x, w.z - prev.z))} · ${navHeading(bearing(prev.x, prev.z, w.x, w.z),prev)}°`);
        const ar = el('div', 'gkn-altrow', pop);
        el('span', null, ar, $t('İrtifa'));
        ar.append(altStepper(w));
        const sr = el('div', 'gkn-altrow', pop);
        el('span', null, sr, $t('Hız'));
        sr.append(spdStepper(w));
        const row = el('div', 'gkn-row', pop);
        btn(row, 'mag', $t`${ICON.go}Direkt git`, () => directTo(w.id));
        btn(row, 'ghost', $t`${ICON.del}Sil`, () => { route.remove(w.id); sel = null; closePop(); });
      } else {
        h4.innerHTML = ICON.rwy;
        const rwN = w.rw ? w.rw.replace(/^(\w+)\s/, (m, a) => `${airportInfo(a)?.code || a} `) : '';
        const what = { base: $t('Giriş noktası (45° ile son yaklaşmaya bağlanır)'), if: $t('IF · ara yaklaşma noktası'), faf: $t('FAF · süzülüş başlangıcı'), thr: $t('Pist eşiği'), hov: $t('Askıda kalma noktası') }[w.kind] || tr(w.name);
        h4.append(w.kind === 'thr' ? $t`Pist ${w.name}` : tr(w.name));
        const rwEnd = route.approach && route.approach.rw;
        const dThr = rwEnd ? Math.hypot(w.x - rwEnd.x, w.z - rwEnd.z) : 0;
        el('p', null, pop, `${what}${rwN ? ` · ${rwN}` : ''}${w.kind !== 'thr' && w.kind !== 'hov' && dThr ? ` · ${nmStr(dThr)}` : ''}${w.alt != null && w.kind !== 'thr' ? ` · ${fmtFt(w.alt)} ft` : ''}`);
        if (!w.fixedSpd) { const sr = el('div', 'gkn-altrow', pop); el('span', null, sr, $t('Hız')); sr.append(spdStepper(w)); }
        else if (w.kind === 'faf') el('p', null, pop, $t`Hız ${speedText(w)}, G/S yakalanınca yaklaşma hızına iner.`);
        const row = el('div', 'gkn-row', pop);
        if (w.kind !== 'thr' && !w.via && !w.departure) btn(row, 'mag', $t`${ICON.go}Direkt git`, () => directTo(w.id));
        btn(row, 'ghost', $t`${ICON.del}Yaklaşmayı kaldır`, () => { route.clearApproach(); sel = null; closePop(); });
      }
    } else if (target.type === 'rw') {
      const e = target.rw;
      const code = airportInfo(e.airport)?.code || e.airport;
      const h4 = el('h4', null, pop);
      h4.innerHTML = ICON.rwy;
      h4.append($t`${code} · Pist ${e.ident}`);
      el('p', null, pop, `${tr(airportInfo(e.airport)?.name || e.airport)} · ${navHeading(e.course / DEG,e)}° · ${fmtInt(e.length)} m`);
      const land = e.landing !== false;               // departure-only runway end (e.g. LTFM 09/27): no approach offered
      el('p', null, pop, !land ? $t('Yalnız kalkış pisti: inişe kapalı, yaklaşma yok.')
        : heli() ? $t('Yaklaşma: 1,5 NM son yaklaşma, pist başında askıda kalma.') : $t('Yaklaşma: giriş, IF, ILS ile süzülüş ve otomatik iniş.'));
      const row = el('div', 'gkn-row', pop);
      if (land) btn(row, 'primary', $t`${ICON.rwy}Bu piste yaklaş`, () => approach(e));
      btn(row, 'ghost', $t`${ICON.go}Direkt git`, () => { ensureDefaultAlt(); route.directToPoint(e.x, e.z); directTo(route.waypoints[0].id); });
    }
    pop.classList.add('on');
    placePop();
  }
  function placePop() {
    if (!popFor) return;
    let x, z;
    if (popFor.type === 'wpt') { const w = route.byId(popFor.id); if (!w) { closePop(); return; } x = w.x; z = w.z; }
    else { x = popFor.rw.x; z = popFor.rw.z; }
    const px = PX(x,z), py = PY(z,x);
    const pw = pop.offsetWidth || 240, ph = pop.offsetHeight || 120;
    let left = px + 22, top = py - ph / 2;
    if (left + pw > W - 56) left = px - 22 - pw;
    left = clamp(left, 8, Math.max(8, W - pw - 8)); top = clamp(top, 8, Math.max(8, H - ph - 8));
    pop.style.left = `${Math.round(left)}px`; pop.style.top = `${Math.round(top)}px`;
  }
  function btn(parent, cls, html, fn) {
    const b = el('button', `gkn-btn ${cls}`, parent);
    b.type = 'button'; b.innerHTML = html;
    b.addEventListener('click', (ev) => { ev.stopPropagation(); b.blur(); fn(); dirty = true; });
    return b;
  }
  /**
   * −/+ stepper. view() → { text, unit, dim (from a default), auto ("oto" tag), reset (a click on the value returns to
   * the default) }. The value re-renders in place and the panel / popup rebuild waits for a pause in the clicking, so
   * quick repeated clicks all land on the same buttons.
   */
  function stepper(view, fn, reset = null) {
    const s = el('span', 'gkn-step');
    const m = el('button', null, s); m.type = 'button'; m.innerHTML = ICON.minus; m.title = $t('Azalt');
    const b = el('b', null, s);
    const p = el('button', null, s); p.type = 'button'; p.innerHTML = ICON.plus; p.title = $t('Artır');
    const render = () => {
      const v = view();
      b.textContent = '';
      b.className = `${v.dim ? 'auto' : ''}${v.reset && reset ? ' reset' : ''}`;
      b.title = v.reset && reset ? $t('Otomatiğe / varsayılana dön') : '';
      b.append(v.text);
      if (v.unit) el('small', null, b, v.unit);
      if (v.auto) el('i', null, b, $t('oto'));
    };
    const act = (ev, f) => { ev.stopPropagation(); f(); uiHoldUntil = performance.now() + 700; render(); dirty = true; };
    b.addEventListener('click', (ev) => { if (reset && b.classList.contains('reset')) act(ev, reset); });
    m.addEventListener('click', (ev) => act(ev, () => fn(-1)));
    p.addEventListener('click', (ev) => act(ev, () => fn(1)));
    render();
    return s;
  }
  let uiHoldUntil = 0, popStale = false;
  function altStepper(w) {
    const view = () => { const a = route.altFor(w); return { text: a != null ? fmtFt(a) : $t('mevcut'), unit: a != null ? 'ft' : '', dim: w.alt == null, reset: w.alt != null }; };
    return stepper(view, (d) => setAlt(w.id, d), () => route.setAlt(w.id, null));
  }

  // ---------------------------------------------------------------- side panel (rebuilt when the route / AP state changes)
  function panelKey() {
    const ap = flight && flight.autopilot;
    return `${route.version}|${route.active}|${route.finished}|${ap && ap.on}|${ap && ap.lnav}|${ap && ap.athr}|${ap && ap.mode}|${airborne()}|${sel && (sel.id || '')}`;
  }
  let sum = null;   // the heading's distance and time to go: the panel is built rarely, these change all the time (updateStrip)
  const sumText = () => $t`${route.waypoints.filter(w => !w.hiddenFix).length} nokta · ${nmStr(route.hasActive ? route.remaining() : 0)}${gsEta()}`;
  function buildPanel() {
    // Altitude edits and automatic leg changes rebuild the panel. Retain
    // the phone's position instead of dropping back to the first waypoint.
    const scroll = side.scrollTop;
    side.textContent = '';
    const sh = el('div', 'gkn-sh', side);
    const h3 = el('h3', null, sh, $t('Rota'));
    const n = route.waypoints.length;
    sum = n ? el('span', null, h3, sumText()) : null;
    const ap = flight && flight.autopilot;
    const onNav = !!(ap && ap.on && ap.lnav);
    const st = el('div', `gkn-status${onNav ? ' nav' : ap && ap.on ? ' on' : ''}`, sh);
    el('i', null, st);
    let txt;
    if (!n) txt = $t`Rota yok: haritaya ${touch() ? $t('dokunarak') : $t('tıklayarak')} nokta ekle.`;
    else if (!route.hasActive) txt = $t('Rota tamamlandı.');
    else if (onNav && ap.athr === false) txt = $t('Otopilot rotada, gaz sende (A/THR kapalı). «A/THR aç» ile hız yeniden tutulur.');
    else if (onNav) txt = heli() ? $t('AFCS rotayı uçuyor (NAV).') : $t`Otopilot rotayı uçuyor (${String(ap.mode || 'NAV').split(' ')[0]}${category === 'fighter' ? ', A/THR' : ''}).`;
    else if (ap && ap.on) txt = $t('Otopilot açık, rota beklemede (HDG).');
    else if (!airborne()) txt = $t('Yerde: kalkıştan sonra otopilot rotaya bağlanır.');
    else txt = $t('Otopilot kapalı: rota rehber olarak gösteriliyor.');
    el('span', null, st, txt);
    if (category === 'airliner' && ap?.on && /^(NAV|HDG) (ALT|CLB|DES)$/.test(ap.mode)) {
      sh.append(live);
      updateTargets(flight, ap);
    }
    const manThr = onNav && ap.athr === false;
    const fly = btn(sh, 'primary gkn-fly', `${ICON.plane}${manThr ? $t('A/THR aç') : onNav ? $t('Rotada') : $t('Rotayı uç')}`, () => flyRoute('fly'));
    fly.disabled = !route.hasActive || (onNav && !manThr) || !airborne();
    fly.title = $t('Otopilotu rotada (LNAV) açar · O tuşu da rota varken rotayı uçar');
    // route defaults: altitude and cruise speed
    const defs = el('div', 'gkn-defs', side);
    const dRow = el('div', 'gkn-def', defs);
    el('span', null, dRow, $t('Varsayılan irtifa'));
    dRow.append(stepper(() => ({ text: route.defaultAlt != null ? fmtFt(route.defaultAlt) : $t('mevcut'), unit: route.defaultAlt != null ? 'ft' : '', dim: route.defaultAlt == null }), setDefault));
    const sRow = el('div', 'gkn-def', defs);
    el('span', null, sRow, $t('Seyir hızı'));
    const dsView = () => { const v = defaultSpd(); return { text: spdNum(v), unit: spdUnit(v), dim: v.auto, auto: v.auto, reset: !v.auto }; };
    sRow.append(stepper(dsView, (d) => route.setDefaultSpeed(stepSpeed(defaultSpd(), d)), () => route.setDefaultSpeed({})));
    sRow.title = category === 'airliner' ? $t('Otomatik: 10.000 ft altında 250 kt, üstünde 290 kt / M0.78') : category === 'fighter' ? $t('Otomatik: 350 kt, 25.000 ft üstünde M0.85') : $t('Otomatik: 110 kt (40–150 kt)');
    // list
    const list = el('ol', 'gkn-list', side);
    if (!n) {
      const e = el('div', 'gkn-empty', side);
      e.innerHTML = $t`<b>Nasıl kullanılır</b><ul><li>Haritaya ${tap}: nokta ekle, sürükle: taşı.</li><li>Bir noktaya ${tap}: irtifa, <b>Direkt git</b>, sil.</li><li>Bir pist ucuna ${tap}: <b>Bu piste yaklaş</b>. Otopilot yaklaşmayı uçar` + (heli() ? $t(', pist başında askıda kalır.') : $t(', ILS ile indirir.')) + '</li>' + (touch() ? $t('<li><b>Rotayı uç</b>: otopilot rotayı izler; çubukla dönmek yön moduna geçirir.</li></ul>') : $t('<li><b>Rotayı uç</b> ya da O: otopilot rotayı izler; A / D ile dönmek yön moduna geçirir.</li></ul>'));
      list.remove();
    }
    const W0 = route.waypoints, act = route.hasActive ? route.active : n;
    const warn = [];
    for (let i = 0; i < n; i++) {
      const w = W0[i];
      if (route.approach && i === route.user.length) {
        const hdr = el('li', 'gkn-apph', list);
        const rw = route.approach.rw;
        el('span', null, hdr, $t`Yaklaşma · ${airportInfo(rw.airport)?.code || rw.airport} ${rw.ident}`);
        const x = el('button', 'gkn-ic', hdr); x.type = 'button'; x.innerHTML = ICON.del; x.title = $t('Yaklaşmayı kaldır');
        x.addEventListener('click', (ev) => { ev.stopPropagation(); route.clearApproach(); dirty = true; });
      }
      if (w.hiddenFix) continue;
      const vector = w.via || w.departure;
      const leg = chartLeg(route, i, low);
      const li = el('li', `gkn-wp${w.kind !== 'wpt' ? ' app' : ''}${leg.active ? ' act' : ''}${i < act ? ' done' : ''}${sel && sel.id === w.id ? ' sel' : ''}`, list);
      const nEl = el('span', 'gkn-n', li);
      el('span', null, nEl, vector ? '↗' : w.kind === 'wpt' ? w.name : w.kind === 'thr' ? '▲' : w.kind === 'hov' ? 'H' : w.kind === 'base' ? $t('G', 'entry') : w.kind === 'if' ? 'IF' : 'F');
      const main = el('div', 'gkn-wm', li);
      const top = el('div', 'gkn-wt', main);
      const wl = el('span', 'gkn-wl', top);
      el('b', null, wl, vector ? tr(vector) : w.kind === 'wpt' ? $t`Nokta ${w.name}` : w.kind === 'thr' ? $t`Pist ${w.name}` : w.kind === 'hov' ? $t`Askı · ${w.name}` : tr(w.name));
      const prev = route.legStart(i);
      const exit = prev && navHeading(bearing(prev.x, prev.z, w.x, w.z), prev);
      const small = el('small', leg.warning >= 0 ? 'low' : null, wl,
        prev ? `${nmStr(leg.distance)} · ${leg.curved ? $t('çıkış ') : ''}${exit}°` : '');
      if (leg.warning >= 0) small.textContent += $t(' · alçak!');
      if (!vector && i >= act && w.kind !== 'thr') {
        const d = el('button', 'gkn-ic', top); d.type = 'button'; d.innerHTML = ICON.go; d.title = $t('Direkt git');
        d.addEventListener('click', (ev) => { ev.stopPropagation(); directTo(w.id); dirty = true; });
      }
      if (w.kind === 'wpt' && !vector) {
        const x = el('button', 'gkn-ic', top); x.type = 'button'; x.innerHTML = ICON.del; x.title = $t('Sil');
        x.addEventListener('click', (ev) => { ev.stopPropagation(); route.remove(w.id); if (sel && sel.id === w.id) { sel = null; closePop(); } dirty = true; });
      }
      // altitude + speed of the leg into this point (steppers ahead of the aircraft, text for the rest)
      const cr = el('div', 'gkn-wc', main);
      const altTxt = w.kind === 'thr' ? '' : route.altFor(w) != null ? `${fmtFt(route.altFor(w))} ft` : '';
      if (w.kind === 'thr') el('span', 'gkn-alt', cr, heli() ? '' : category === 'airliner' ? $t('ILS · otomatik iniş') : $t('ILS · teker koyunca devir'));
      else if (w.kind === 'hov') el('span', 'gkn-alt', cr, $t`${altTxt ? `${altTxt} · ` : ''}yavaşla, askıda kal`);
      else if (i < act) el('span', 'gkn-alt', cr, `${altTxt}${altTxt ? ' · ' : ''}${speedText(w)}`);
      else {
        if (w.kind === 'wpt' && !vector) cr.append(altStepper(w)); else if (altTxt) el('span', 'gkn-alt', cr, altTxt);
        if (w.fixedSpd) el('span', 'gkn-alt', cr, `${altTxt ? '· ' : ''}${speedText(w)}`);
        else cr.append(spdStepper(w));
      }
      li.addEventListener('click', () => { sel = { type: 'wpt', id: w.id }; follow = false; bFollow.classList.remove('on'); centerOn(w.x, w.z); showPop(sel); dirty = true; lastPanelKey = ''; });
      const j = leg.warning;
      if (j >= 0 && i >= act) warn.push($t`${j > 0 ? tr(W0[j - 1].name) : $t('Uçak')} → ${tr(w.name)}: arazi / engel ${fmtFt(lowTop[j])} ft, rota ${fmtFt(route.altFor(W0[j]) ?? (flight ? flight.altitude : 0))} ft`);
    }
    const wEl = el('div', 'gkn-warn', side);
    if (warn.length) wEl.textContent = $t`Dikkat, alçak bacak: ${warn.slice(0, 2).join(' · ')}`;
    const foot = el('div', 'gkn-foot', side);
    const clr = btn(foot, 'ghost', $t`${ICON.del}Rotayı temizle`, () => { route.clear(); sel = null; closePop(); });
    clr.disabled = !n;
    const fitB = btn(foot, 'ghost', $t`${ICON.fit}Rotayı göster`, () => { follow = false; bFollow.classList.remove('on'); fitRoute(); });
    fitB.disabled = !n;
    if (scroll && n) side.scrollTop = scroll;
  }
  function gsEta() {
    const gs = flight && flight.velocity ? Math.hypot(flight.velocity.x, flight.velocity.z) : 0;
    if (gs < 20 || !route.hasActive) return '';
    const min = route.remaining() / gs / 60;
    return $t` · ~${min < 1 ? '<1' : Math.round(min)} dk`;
  }
  function centerOn(x, z) { view.cx = x; view.cz = z; clampView(); dirty = true; }

  // terrain / obstacle clearance of the legs (recomputed after edits)
  let lowTop = [];
  function updateClearance() {
    const env = envForRoute();
    if (!env) { low = []; lowTop = []; return; }
    const tops = route.clearance(env);
    lowTop = tops;
    low = tops.map((t, i) => {
      const w = route.waypoints[i];
      if (!w || w.kind === 'thr' || w.kind === 'hov' || w.kind === 'faf') return false;
      const a = route.altFor(w) ?? (flight ? flight.altitude : Infinity);
      return Number.isFinite(t) && a < t + (heli() ? 60 : 150);
    });
  }

  // ---------------------------------------------------------------- pointer input
  function localXY(e) {
    const r = cv.getBoundingClientRect(), x=e.clientX-r.left-W/2, z=e.clientY-r.top-H/2;
    return [W/2+frame.east(x,z), H/2+frame.south(x,z)];
  }
  /** The dragged point stays here: now find the way over the mountains from it. */
  function settle() {
    const w = gesture?.mode === 'drag' && route.byId(gesture.hit.id);
    if (w) route.move(w.id, w.x, w.z);
  }
  mapEl.addEventListener('pointerdown', (e) => {
    if (e.target !== cv) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.isPrimary) { settle(); pointers.clear(); }   // (the first finger down: whatever is still listed never said that it had gone)
    if (pointers.size > 1) return;   // (a third finger or the palm while two of them zoom)
    try { cv.setPointerCapture(e.pointerId); } catch { /* pointer already gone (iOS cancel) or synthetic: keep going without capture */ }
    const [px, py] = localXY(e);
    pointers.set(e.pointerId, { x: px, y: py });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      settle();
      gesture = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), s0: view.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, wx: wx((a.x + b.x) / 2), wz: wz((a.y + b.y) / 2) };
      return;
    }
    gesture = { mode: 'maybe', x0: px, y0: py, cx: view.cx, cz: view.cz, hit: picking ? null : hitTest(px, py), id: e.pointerId };
  });
  mapEl.addEventListener('pointermove', (e) => {
    const [px, py] = localXY(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: px, y: py });
    if (!gesture) {
      // hover feedback + cursor readout
      const h = e.target === cv ? hitTest(px, py) : null;
      const key = h ? `${h.type}${h.id || (h.rw && h.rw.name) || h.index}` : '';
      const old = hover ? `${hover.type}${hover.id || (hover.rw && hover.rw.name) || hover.index}` : '';
      if (key !== old) { hover = h; dirty = true; }
      mapEl.classList.toggle('over-wp', !!h && h.type === 'wpt');
      mapEl.classList.toggle('over-rw', !!h && h.type === 'rw');
      mapEl.classList.toggle('over-leg', !!h && h.type === 'leg');
      if (flight && e.target === cv) {
        const x = wx(px), z = wz(py), p = flight.position;
        cur.textContent = h && h.type === 'rw' ? `${airportInfo(h.rw.airport)?.code || h.rw.airport} ${h.rw.ident} · ${navHeading(h.rw.course / DEG,h.rw)}°` : `${navHeading(bearing(p.x, p.z, x, z),p)}° · ${nmStr(Math.hypot(x - p.x, z - p.z))}`;
        cur.classList.add('on');
      }
      return;
    }
    if (gesture.mode === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      view.s = clamp(gesture.s0 * d / Math.max(gesture.d0, 1), sMin(), S_MAX);
      view.cx = gesture.wx - (mx - W / 2) / view.s; view.cz = gesture.wz - (my - H / 2) / view.s;
      clampView(); follow = false; bFollow.classList.remove('on'); dirty = true;
      return;
    }
    if (e.pointerId !== gesture.id) return;
    const moved = Math.hypot(px - gesture.x0, py - gesture.y0);
    if (gesture.mode === 'maybe' && moved > 5) {
      const h = gesture.hit;
      if (h && h.type === 'wpt' && route.byId(h.id) && route.byId(h.id).kind === 'wpt' && !route.byId(h.id).fixedAlt) gesture.mode = 'drag';
      else if (h && h.type === 'leg') {
        const w = addPoint(wx(px), wz(py), h.index);
        gesture.hit = { type: 'wpt', id: w.id }; gesture.mode = 'drag';
      } else { gesture.mode = 'pan'; mapEl.classList.add('pan'); follow = false; bFollow.classList.remove('on'); }
      closePop();
    }
    if (gesture.mode === 'drag') { route.move(gesture.hit.id, wx(px), wz(py), true); sel = { type: 'wpt', id: gesture.hit.id }; dirty = true; }
    else if (gesture.mode === 'pan') {
      view.cx = gesture.cx - (px - gesture.x0) / view.s; view.cz = gesture.cz - (py - gesture.y0) / view.s;
      clampView(); dirty = true;
    }
  });
  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.mode === 'pinch') { if (pointers.size === 0) gesture = null; return; }
    if (e.pointerId !== gesture.id) return;
    const g = gesture;
    settle();
    gesture = null;
    mapEl.classList.remove('pan');
    if (e.type === 'pointercancel') return;
    if (g.mode === 'drag') { sel = { type: 'wpt', id: g.hit.id }; lastPanelKey = ''; return; }
    if (g.mode !== 'maybe') return;
    // Ground selection consumes one tap without inserting or moving a waypoint.
    if (picking) {
      if (!pick.disabled) { const [px,py] = localXY(e); pickPoint(wx(px),wz(py)); }
      return;
    }
    // a click
    const h = g.hit;
    // (a click on the empty map while a popup is open only dismisses it; otherwise it adds a point — no popup, so a
    // route is built with a quick series of clicks)
    if (h && (h.type === 'wpt' || h.type === 'rw')) { sel = h; showPop(h); }
    else if (popFor) { sel = null; closePop(); }
    else if (h && h.type === 'leg') { const [px, py] = localXY(e); addPoint(wx(px), wz(py), h.index); }
    else { const [px, py] = localXY(e); addPoint(wx(px), wz(py)); }
    dirty = true; lastPanelKey = '';
  };
  mapEl.addEventListener('pointerup', endPointer);
  mapEl.addEventListener('pointercancel', endPointer);
  mapEl.addEventListener('pointerleave', () => { if (!gesture) { cur.classList.remove('on'); if (hover) { hover = null; dirty = true; } } });
  mapEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [px, py] = localXY(e);
    const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022) * (e.deltaMode === 1 ? 16 : 1));
    zoomAt(px, py, k);
    follow = false; bFollow.classList.remove('on');
    placePop();
  }, { passive: false });
  mapEl.addEventListener('contextmenu', (e) => e.preventDefault());
  zIn.addEventListener('click', () => { zoomAt(W / 2, H / 2, 1.6); placePop(); });
  zOut.addEventListener('click', () => { zoomAt(W / 2, H / 2, 1 / 1.6); placePop(); });
  bFollow.addEventListener('click', () => { useSheet = follow = true; bFollow.classList.add('on'); if (view.s < 0.05) view.s = 0.07; clampView(); dirty = true; });
  bFit.addEventListener('click', () => { follow = false; bFollow.classList.remove('on'); fitRoute(); });
  closeBtn.addEventListener('click', () => api.close());
  // Esc closes the popup, then the map (before the game's pause); Delete / Backspace removes the selected point
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    const t = e.target;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '')) return;
    if (e.code === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (popFor) { sel = null; closePop(); dirty = true; } else api.close();
    } else if ((e.code === 'Delete' || e.code === 'Backspace') && sel && sel.type === 'wpt') {
      const w = route.byId(sel.id);
      if (w && w.kind === 'wpt' && !w.fixedAlt) { e.preventDefault(); route.remove(w.id); sel = null; closePop(); dirty = true; }
    }
  }, true);
  let clearT = 0, clearDirty = true;
  route.on(() => { dirty = true; clearDirty = true; });
  // buttons never keep the keyboard focus (Space = brake, Enter … must reach the game, not click a focused button)
  root.addEventListener('mousedown', (e) => { if (e.target.closest && e.target.closest('button')) e.preventDefault(); });

  // ---------------------------------------------------------------- drawing
  const placed = [];
  function label(str, x, y, color, font, prefer = 'right', halo = 'rgba(4,9,18,0.8)') {
    ctx.font = font;
    const w = ctx.measureText(str).width, h = 13;
    const field = prefer === 'field', hub = field || prefer === 'hub';
    if (hub && (x < 0 || y < (field ? -26 : 0) || x > W || y > H)) return false;
    const slots = field ? FIELD_SLOTS : hub ? HUB_SLOTS : prefer === 'center' ? CENTER : SIDES;
    for (const [dx, dy] of slots) {
      const cy = y + dy, y0 = cy - h / 2;
      let x0 = dx < 0 ? x + dx - w : dx > 0 ? x + dx : x - w / 2;
      if (hub && !dx) x0 = clamp(x0, 5, W - w - (!headerControls && cy < controlBottom + 8 ? controlRight + 7 : 5));
      if (x0 < 4 || x0 + w > W - 4 || y0 < 4 || y0 + h > H - 4) continue;
      if (chartOccupied(placed, x0, y0, x0 + w, y0 + h)) continue;
      placed.push(x0, y0, x0 + w, y0 + h);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 3.2; ctx.strokeStyle = halo; ctx.strokeText(str, x0, cy);
      ctx.fillStyle = color; ctx.fillText(str, x0, cy);
      return true;
    }
    return false;
  }

  // Paint imagery at its final resolution. During a drag or while following,
  // keep a small border so whole-pixel movement needs just one canvas copy.
  const sheet = document.createElement('canvas');
  const background = sheet.getContext('2d');
  let savedRevision = -1, anchorX = 0, anchorZ = 0, lastScale, lastDpr;
  function chart(c, x0, z0, x1, z1, s, pad) {
    pendingTiles = false;
    nextPaint = performance.now() + 100;
    const mpp = 1 / (s * dpr);
    c.setTransform(dpr, 0, 0, dpr, pad, pad);
    c.fillStyle = '#0a1729';
    c.fillRect(-pad / dpr, -pad / dpr, W + 2 * pad / dpr, H + 2 * pad / dpr);
    // Full extent of the source artwork including the panned border.
    const w=(x1-x0)/2+pad*mpp, h=(z1-z0)/2+pad*mpp;
    const bounds=frame.bounds(view.cx,view.cz,w,h,localChart?.axes);
    [x0,z0,x1,z1]=bounds;
    c.save();
    frame.apply(c,W/2,H/2);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    // Keep every layer when blending at route scale. Otherwise a dense
    // inset can hide the full 430 km sheet and the continental chart.
    const full = s >= .003;
    const inside = full && localChart?.geo && localImage &&
      coversChart(localImage.meta, frame.bounds(view.cx,view.cz,w+2*mpp,h+2*mpp,localChart.axes), wideSheet && s < .032);
    const covered = inside || (full && wideSheet?.geo && wideImage &&
      coversChart(wideImage.meta, frame.bounds(view.cx,view.cz,w+2*mpp,h+2*mpp,wideSheet.axes)));
    if (overview) {
      const m=overview.meta;
      if(isOpen && s<.003) overview.refine?.(frame.bounds(view.cx,view.cz,w,h),()=>{
        chartRevision++;dirty=true;
      });
      else overview.cancel?.();
      if (!covered) c.drawImage(overview.img, X(m.minX),Y(m.minZ),(m.maxX-m.minX)*s,(m.maxZ-m.minZ)*s);
    }
    // At whole-route scale a tiny airport inset is a visible hard square.
    // Keep the continuous route artwork, then bring in the survey and
    // the aircraft sheet together as the pilot zooms in.
    if(overview && s<=.0015){survey.pause();c.restore();return;}
    if(overview && s<.003)c.globalAlpha=(s-.0015)/.0015;
    if(!inside && wideSheet && s>=.0015) {
      const [a,b,k,d,x,z]=wideSheet.axes, m=wideImage.meta;
      c.save();
      c.transform(a,b,k,d,X(x),Y(z));
      c.drawImage(wideImage.img,m.minX*s,m.minZ*s,(m.maxX-m.minX)*s,(m.maxZ-m.minZ)*s);
      c.restore();
    }
    if(!localChart) tiles.draw(c, x0, z0, x1, z1, X, Y, s, mpp, 4, base?.meta);
    if (!inside && !(localImage && wideSheet && s<.032)) {
      const m = base?.meta;
      if (m) c.drawImage(base.img, X(m.minX), Y(m.minZ), (m.maxX - m.minX) * s, (m.maxZ - m.minZ) * s);
      else if (isOpen && !baseAsked && !localComing) readBase();
    }
    const at=isOpen && surveyFrame(localChart,requestedWide,localImage?.meta,bounds,s);
    if(!at)survey.pause();
    // Keep the original SF and Istanbul ink above all survey tiles, even
    // when only a small corner of the local sheet remains on screen.
    if(at && !localChart.geo)drawSurvey(c,at,w,h,s,mpp);
    if(localChart && localImage) localLayer(c,x0,z0,x1,z1,s,mpp);
    else if(!localChart) tiles.draw(c, x0, z0, x1, z1, X, Y, s, mpp);
    if(at && localChart.geo)drawSurvey(c,at,w,h,s,mpp);
    c.restore();
  }

  function drawSurvey(c,at,w,h,s,mpp) {
    const [a,b,k,d,x,z]=at.axes;
    c.save();
    c.transform(a,b,k,d,X(x),Y(z));
    survey.draw(c,at.geo,frame.bounds(view.cx,view.cz,w,h,at.axes),s,mpp);
    c.restore();
  }

  function draw() {
    if (baseName !== bakeOf()) loadBase(bakeOf());
    currentCharts();
    if (!gesture && useSheet && frame.set(localChart,world?.runways,view.cx,view.cz)) chartRevision++;
    wideLayer();
    if (!localChart && !tiles.available && world) tiles.setWorld(world);
    const s = view.s;
    const x0 = wx(0), x1 = wx(W), z0 = wz(0), z1 = wz(H);
    const changingScale = lastScale !== s || lastDpr !== dpr;
    if (pendingTiles && performance.now() >= nextPaint) chartRevision++;
    lastScale = s; lastDpr = dpr;
    if (changingScale || !background || gesture?.mode === 'pinch') {
      savedRevision = -1;
      chart(ctx, x0, z0, x1, z1, s, 0);
    } else {
      const pad = follow || gesture?.mode === 'pan' ? mapBacking(cv.width, cv.height) : 0;
      if (sheet.width !== cv.width + 2 * pad || sheet.height !== cv.height + 2 * pad) {
        sheet.width = cv.width + 2 * pad; sheet.height = cv.height + 2 * pad;
        savedRevision = -1;
      }
      const x=frame.gridX(view.cx,view.cz), z=frame.gridZ(view.cx,view.cz);
      let left = chartOffset(x, anchorX, s * dpr, pad);
      let top = chartOffset(z, anchorZ, s * dpr, pad);
      if (savedRevision !== chartRevision || left < 0 || top < 0) {
        chart(background, x0, z0, x1, z1, s, pad);
        anchorX = x; anchorZ = z;
        left = top = pad;
        savedRevision = chartRevision;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(sheet, -left, -top);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const tilesOn = tiles.available && 1 / (s * dpr) < 15;
    // grid (km)
    const grid = s > 0.25 ? 500 : s > 0.08 ? 1000 : s > 0.03 ? 2000 : [5000,10000,20000,50000,100000,200000,500000,1000000].find(m=>m*s>=54) || 2000000;
    ctx.beginPath();
    const gx = frame.gridX(view.cx,view.cz), gz = frame.gridZ(view.cx,view.cz);
    for (let x = Math.ceil((gx-W/(2*s))/grid)*grid; x < gx+W/(2*s); x += grid) {
      const px = Math.round(W/2+(x-gx)*s)+.5; ctx.moveTo(px,0); ctx.lineTo(px,H);
    }
    for (let z = Math.ceil((gz-H/(2*s))/grid)*grid; z < gz+H/(2*s); z += grid) {
      const py = Math.round(H/2+(z-gz)*s)+.5; ctx.moveTo(0,py); ctx.lineTo(W,py);
    }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.stroke();
    // bridges
    ctx.lineCap = 'round';
    const localPoint=([x,z])=>{
      if(!localChart)return [PX(x,z),PY(z,x)];
      const [a,b,c,d,u,v]=localChart.axes;
      const i=u+a*x+c*z, j=v+b*x+d*z;
      return [PX(i,j),PY(j,i)];
    };
    for (const br of (localChart?localChart.bridges||[]:BRIDGES)) {
      ctx.beginPath(); ctx.moveTo(...localPoint(br.a)); ctx.lineTo(...localPoint(br.b));
      ctx.lineWidth = Math.max(2.2, 27 * s); ctx.strokeStyle = 'rgba(255,122,74,0.85)'; ctx.stroke();
    }
    // runways (real width), then end labels when zoomed in
    ctx.lineCap = 'butt';
    const apts = chartAirports(airports(), localChart);
    let underScale = false, underHint = false;
    for (const a of apts) for (const r of a.runways || []) {
      const [e0, e1] = r.ends || [];
      if (!e0 || !e1) continue;
      const x0=PX(e0.x,e0.z), y0=PY(e0.z,e0.x), x1=PX(e1.x,e1.z), y1=PY(e1.z,e1.x);
      ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1);
      const w = Math.max(2.4, r.width * s);
      if (!underHint && Math.max(y0,y1)>H-34-w/2 && Math.min(y0,y1)<H+w/2 &&
          Math.max(x0,x1)>0 && Math.min(x0,x1)<W) underHint=true;
      if (!underScale && Math.min(x0,x1)<224+w/2 && Math.max(x0,x1)>8-w/2 &&
          Math.max(y0,y1)>H-74-w/2 && Math.min(y0,y1)<H+w/2) underScale=true;
      if (w < 14 || !tilesOn) {
        ctx.lineWidth = w + 2.5; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
        ctx.lineWidth = w; ctx.strokeStyle = a.military ? '#cfe3ff' : '#e9eef5'; ctx.stroke();
      } else {
        // zoomed in over the aerial imagery: the real runway shows, outlined
        const ux = (e1.x - e0.x) / r.length, uz = (e1.z - e0.z) / r.length, hw = r.width / 2;
        ctx.beginPath();
        ctx.moveTo(PX(e0.x - uz * hw,e0.z + ux * hw), PY(e0.z + ux * hw,e0.x - uz * hw)); ctx.lineTo(PX(e1.x - uz * hw,e1.z + ux * hw), PY(e1.z + ux * hw,e1.x - uz * hw));
        ctx.lineTo(PX(e1.x + uz * hw,e1.z - ux * hw), PY(e1.z - ux * hw,e1.x + uz * hw)); ctx.lineTo(PX(e0.x + uz * hw,e0.z - ux * hw), PY(e0.z - ux * hw,e0.x + uz * hw)); ctx.closePath();
        ctx.fillStyle = 'rgba(233,238,245,0.08)'; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = a.military ? 'rgba(207,227,255,0.85)' : 'rgba(233,238,245,0.85)'; ctx.stroke();
      }
    }
    placed.length = 0;
    const overview = s < .0025 && (activeMap().id==='world' || W < 640 || H < 420);
    const hubs = overview ? activeMap().cities?.filter(c => !c.minor) : null;
    // reserved: controls (top right), cursor readout, scale bars (bottom left)
    const worldChart = activeMap().id === 'world';
    // The world scale reaches 5,000 km. A 20 NM allowance puts the
    // airport code through the ruler when fitting a whole continent.
    placed.push(W - (headerControls ? 34 : controlRight), 0, W, headerControls ? 44 : controlBottom,
      0, H - (headerControls ? 46 : 80), overview && !worldChart ? 68 + 20 * NM * s : 240, H);
    // At very short landscape heights the buttons form two columns.
    const twoColumns = worldChart && window.innerHeight <= 282 && window.innerWidth > window.innerHeight;
    const inset = headerControls ? 20 : twoColumns ? 106 : 80;
    const nx = worldChart ? Math.max(14, W - inset) : W - inset;
    if (worldChart && !headerControls) placed.push(nx - 14, 10, nx + 14, 44);
    else if (overview && !headerControls) placed.push(W - 92, 10, W - 68, 44);
    if (overview && flight?.position) {
      const x = PX(flight.position.x,flight.position.z), y = PY(flight.position.z,flight.position.x);
      placed.push(x - 16, y - 16, x + 16, y + 16);
    }
    const scaleEdge = headerControls ? 16 : 42;
    const guardScale = worldChart && !headerControls && activeMap().arrival;
    let scaleDrop = 0;
    // At country scale, reserve the symbols first. City names take priority
    // over altitude labels, which are also available in the waypoint list.
    for (const [i, w] of route.waypoints.entries()) {
      if (w.hiddenFix) continue;
      const prev = route.legStart(i);
      const x = PX(w.x,w.z), y = PY(w.z,w.x);
      // Ease both rulers into the 8 px gap above the desktop hint
      // as a waypoint approaches the top ticks. The fix must not move.
      if (guardScale && x >= 0 && x <= 224) {
        const gap = H - scaleEdge - 20 - y;
        scaleDrop = Math.max(scaleDrop, Math.min(8, 18 - gap, gap + 8, 224 - x));
      }
      placed.push(x - 14, y - 14, x + (overview ? 14 : 86), y + (overview ? 14 : 16));
      if (overview && prev) {
        // Protect the route line too, especially on diagonal city pairs.
        const dx = PX(prev.x,prev.z) - x, dy = PY(prev.z,prev.x) - y;
        const n = Math.min(256, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 8));
        for (let i = 1; i < n; i++) {
          const px = x + dx * i / n, py = y + dy * i / n;
          if (px > -5 && py > -5 && px < W + 5 && py < H + 5) placed.push(px - 5, py - 5, px + 5, py + 5);
        }
      }
    }
    if (returnBase && flight?.position) drawReturnBase(ctx, returnBase, flight.position, PX, PY, W, H, false, placed);
    if (hubs) for (const c of hubs) label(tr(c.name), PX(c.x,c.z), PY(c.z,c.x), '#fafcff', '700 14px system-ui, sans-serif', 'hub');
    const hovRw = hover && hover.type === 'rw' ? hover.rw : null, selRw = sel && sel.type === 'rw' ? sel.rw : null;
    const appRw = route.approach ? route.approach.rw.name : null;
    if (s > 0.018) {
      for (const e of rwEnds()) {
        const hl = e === hovRw || e === selRw, app = e.name === appRw;
        const tx = PX(e.x,e.z), ty = PY(e.z,e.x);
        if (tx < -40 || tx > W + 40 || ty < -40 || ty > H + 40) continue;
        if (hl || app) {
          ctx.beginPath(); ctx.arc(tx, ty, 9, 0, Math.PI * 2);
          ctx.lineWidth = 2.4; ctx.strokeStyle = app && !hl ? '#ff6ee7' : '#5cf2c8'; ctx.stroke();
        }
        if (s > 0.045 || hl || app) {
          const off = 16 + Math.min(e.width * s, 30);
          label(e.ident, tx - frame.dx(e.dx,e.dz) * off, ty - frame.dz(e.dx,e.dz) * off, hl ? '#5cf2c8' : app ? '#ffc6f5' : 'rgba(236,244,255,0.82)', `800 ${hl ? 12.5 : 11}px ${MONO}`, 'center');
        }
      }
    }
    // airports; "81 meydan" on the Türkiye map: ✓ for those landed on (a dot where the name has no room), counted in the title
    const landed = activeMap().id === 'tr' ? landedFields() : null, been = landed ? countFields({ airports: apts }, landed) : 0;
    setText(note, been ? $t`${been}/${apts.length} meydan` : $t('rota planlama'));
    note.classList.toggle('gkn-been', been > 0);   // (a phone hides the small print, not the count: touch.js)
    // A nearby alternate can project onto the departure symbol at
    // whole-route scale. Reserve this zoom for the actual flight pair,
    // and use spare slots around each endpoint if a fix blocks the top.
    const planned=worldChart && overview && activeMap().arrival && world?.runways?.airports;
    for (const a of planned || apts) {
      if (returnBase && a.icao === returnBase.icao) continue; // the rearm tag replaces this airport label
      const c = chartAirportCenter(a,localChart); if (!c) continue;
      const x = PX(c.x,c.z), y = PY(c.z,c.x);
      if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
      const info = airportInfo(a.icao) || (a.name && {name:a.name,code:a.icao});
      const off = 26 + Math.min(s * 900, 60);
      const done = !!landed?.[a.icao];
      const code = planned ? a.icao : info?.code || a.icao;
      if (!label(code + (done ? ' ✓' : ''), x, y - off, '#5cf2c8', `800 13px ${MONO}`, planned ? 'field' : 'center') && done) {
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#5cf2c8'; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(4,9,18,0.8)'; ctx.stroke();
      }
      if (s > 0.035 && info) label(tr(info.name), x, y - off + 15, 'rgba(160,250,222,0.75)', `650 11px ${SANS}`, 'center');
    }
    // Shared symbol and label style on the original and panned charts.
    function markPlace(x,y,name,major,named,protect) {
      if (x < 2 || x > W - 2 || y < 2 || y > H - 2) return;
      if (protect) {
        if (chartOccupied(placed, x - 7, y - 7, x + 7, y + 7)) return;
        placed.push(x - 7, y - 7, x + 7, y + 7);
      }
      ctx.beginPath(); ctx.arc(x, y, major ? 3 : 2.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,190,150,0.9)'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(4,9,18,0.8)'; ctx.stroke();
      if (named) label(name, x, y, 'rgba(255,214,190,0.9)', `650 ${major ? 11.5 : 10.5}px ${SANS}`);
    }
    for (const l of localChart?.landmarks || landmarks()) {
      if (l.id === 'sfo_tower') continue;
      const major = MAJOR_LANDMARKS.includes(l.id) || !!l.major;
      if (!major && s < 0.045) continue;
      const [x,y] = localPoint([l.x,l.z]);
      // Preserve ICAO text when the Golden Gate is projected over KSFO.
      markPlace(x,y,tr(LANDMARK_NAMES[l.id] || l.name),major,major || s>.06,planned);
    }
    // Leave every native label in place while any part of its sheet
    // is on screen. The visible window rotates on long-haul arrivals.
    const m=localImage?.meta;
    let remote=!!localChart?.geo;
    if(!remote && m && localChart?.axes && requestedWide?.geo && s>=.0015){
      const [l,t,r,b]=frame.bounds(view.cx,view.cz,W/(2*s),H/(2*s),localChart.axes);
      remote=r<m.minX || b<m.minZ || l>m.maxX || t>m.maxZ;
    }
    remote=remote && !!requestedWide?.geo;
    const named=remote && s>.004 ? [] : null;
    if(s>.004) {
      const labels=remote?requestedWide.labels:localChart?.labels;
      for(const l of labels||[]){
        if(s<(l.min||(l.k==='water'?.004:.012)))continue;
        const [x,y]=remote?[PX(l.routeX,l.routeZ),PY(l.routeZ,l.routeX)]:localPoint([l.x,l.z]);
        if(remote && l.k==='lm'){
          markPlace(x,y,tr(l.t),true,true,true);
          continue;
        }
        const water=l.k==='water';
        if(label(tr(l.t),x,y,water?'#96c8f0cc':'#dce8f8a3',(water?'italic 650 12px ':'700 11px ')+SANS,'center'))
          named?.push(l);
      }
    }
    // The continental chart does not render the original city sheets.
    // Otherwise keep their custom typography, zoom cutoffs and names.
    const continental = planned && s <= .0015;
    const towns = isOpen && worldChart && s <= .1 && (continental || remote)
      ? activeMap().chartTowns?.() : null;
    const places = continental && towns ? null : localChart?.drawPlaces || activeMap().drawPlaces;
    if (places) places(ctx, PX, PY, (t, x, y, color, font) => {
      if (!hubs?.some(c => tr(c.name) === t)) return label(t, x, y, color, font, 'center');
    }, s / 0.012, true);
    // track trail, route, aircraft
    const f = flight;
    drawTrail(ctx, trail, trailHead, trailCount, TRAIL_CAP, PX, PY, 2.6);
    drawRoute(ctx, route, PX, PY, { big: true, selectedId: sel && sel.type === 'wpt' ? sel.id : null,
      hoverId: hover && hover.type === 'wpt' ? hover.id : null, low, speedText: overview ? null : speedText,
      occupied: overview ? placed : null, textBounds: towns ? placed : null, player: f?.position,
      protectControls: worldChart && !!activeMap().arrival,
      width: headerControls ? W : W - 52, height: overview ? H : H - 70 });
    towns?.({ctx,view,W,H,PX,PY,route,placed,player:f?.position,scaleEdge,twoColumns:twoColumns&&!headerControls,
      labels:named,label,sans:SANS});
    if (f && f.position) {
      const px = PX(f.position.x,f.position.z), py = PY(f.position.z,f.position.x);
      if (refuel) refuel(ctx, PX, PY, W, H);
      others?.(ctx, PX, PY, true);
      const gs = f.velocity ? Math.hypot(f.velocity.x, f.velocity.z) : 0;
      if (gs > 3) {
        // one minute ahead along the present track
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + frame.dx(f.velocity.x,f.velocity.z) * 60 * s, py + frame.dz(f.velocity.x,f.velocity.z) * 60 * s);
        ctx.setLineDash([4, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(92,242,200,0.75)'; ctx.stroke(); ctx.setLineDash([]);
      }
      drawAircraft(ctx, px, py, frame.heading((f.heading || 0) * DEG) / DEG, 28, heli());
    }
    drawGround(ctx,PX,PY,false);
    // north arrow + scale bars (km and NM)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 13px ${SANS}`;
    // Grid bearings gain the local offset for the heading strip. True north
    // on that grid turns the other way. Sample the chart centre when panned.
    const north = worldChart ? frame.heading(-(world?.runways?.headingOffset?.(view.cx, view.cz) || 0) * DEG) : 0;
    // The letter stays upright as it turns with the tip inside a 28 px box.
    const kx = nx + 6 * Math.sin(north), ky = 28 - 6 * Math.cos(north);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText($t('K', 'north'), kx, ky);
    ctx.fillStyle = '#ff9a6a'; ctx.fillText($t('K', 'north'), kx, ky);
    ctx.save();
    ctx.translate(nx, 28);
    ctx.rotate(north);
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(-4, 12); ctx.lineTo(0, 9); ctx.lineTo(4, 12); ctx.closePath();
    ctx.fill();
    ctx.restore();
    const edge = scaleEdge - scaleDrop;
    // An intersecting strip may be exactly as bright as the scale.
    // Keep the position and both spans; increase only the local halo.
    const rolling = worldChart && !!localChart?.geo;
    const contrast = underScale && rolling;
    hint.classList.toggle('gkn-overstrip', underHint && rolling);
    scaleBar(16, H - edge - 20, s, 1000, 'km', contrast);
    scaleBar(16, H - edge, s, NM, 'NM', contrast);
  }
  function scaleBar(x, y, s, unit, name, contrast) {
    const nice = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    let n = nice[0];
    const limit = Math.min(150, Math.max(24, W - 84));
    for (const v of nice) if (v * unit * s <= limit) n = v;
    const w = n * unit * s;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.moveTo(x + w, y - 4); ctx.lineTo(x + w, y + 4);
    if (contrast) { ctx.fillStyle = 'rgba(4,9,18,0.85)'; ctx.fillRect(x+w, y-4, 9, 8); }
    ctx.lineWidth = contrast ? 6 : 3.4; ctx.strokeStyle = contrast ? 'rgba(4,9,18,0.85)' : 'rgba(0,0,0,0.5)'; ctx.stroke();
    ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.font = `700 11px ${SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const t = `${String(n).replace('.', DECIMAL)} ${name}`;
    ctx.lineJoin = 'round'; ctx.lineWidth = contrast ? 6 : 3; ctx.strokeStyle = 'rgba(4,9,18,0.8)'; ctx.strokeText(t, x + w + 8, y);
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillText(t, x + w + 8, y);
  }

  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function updateTargets(f, ap) {
    setText(nowAlt, fmtInt(f.altitude / FT) + ' ft');
    setText(nowSpeed, Math.round(f.ias / KT) + ' kt');
    setText(targetAlt, fmtInt(ap.altitude / FT) + ' ft');
    setText(targetSpeed, Math.round(ap.speed / KT) + ' kt');
  }

  function updateStrip() {
    const f = flight;
    if (!f) return;
    setText(sIas, String(Math.round(Math.max(0, f.ias || 0) / KT)));
    setText(sAlt, category === 'airliner' ? fmtInt((f.altitude || 0) / FT) : fmtFt(f.altitude || 0));
    setText(sHdg, `${navHeading(f.heading || 0,f.position)}°`);
    setText(sGs, String(Math.round(Math.hypot(f.velocity.x, f.velocity.z) / KT)));
    const ap = f.autopilot;
    const on = !!(ap && ap.on), nav = on && !!ap.lnav;
    const cls = `gkn-ap${on ? (nav ? ' nav' : '') : ' off'}`;
    if (apCell.className !== cls) apCell.className = cls;
    setText(sAp, !on ? $t('KAPALI') : heli() ? String(ap.mode || '').toUpperCase() || 'AFCS' : String(ap.mode || 'AP').split(' ').slice(0, 2).join(' '));
    if (on && live.isConnected) updateTargets(f, ap);
    if (sum) setText(sum, sumText());
    const w = f.warnings || {};
    const red = w.pullUp ? 'PULL UP' : w.stall ? 'STALL' : w.overspeed ? 'OVERSPEED' : '';
    const amber = w.sinkRate ? 'SINK RATE' : w.bank ? 'BANK ANGLE' : w.gear ? 'GEAR' : shared.terrainAdvisory ? $t('ÖNDE ARAZİ') : '';
    const warning = red || amber;
    if (wCell.textContent !== warning) {
      head.classList.toggle('has-warning', !!warning);
      wCell.className = `gkn-wn${red ? ' red' : amber ? ' amber' : ''}`;
      wCell.textContent = warning;
      if (notice?.classList.contains('show')) positionNotice();
    }
  }

  // ---------------------------------------------------------------- public
  const api = {
    element: root,
    get isOpen() { return isOpen; },
    open(src = 'key') {
      if (isOpen || !flight) return;                     // only in flight (J is live in the menu too)
      isOpen = true;
      if (targeting) showPick();
      if (!base && baseAsked && !baseLoading) baseName = '';
      // A failed HUD sheet can recover without moving the aircraft.
      // The terrain still deduplicates reads if one is in progress.
      if (localChart?.geo && !localImage) localChart = null;
      // A partially loaded sheet stays visible during its one retry per open.
      reopened=true;
      shared.mapOpen = true;                             // the HUD under the map window stops redrawing (src/ui/hud.js)
      root.classList.add('open');
      layout();
      noticeText?.observe(notice, { childList: true });
      if (chartBox) {
        chartBox.observe(mapEl);
        if (notice && !noticeText) chartBox.observe(notice);
      }
      if (frameReturn && returnBase) {
        // On the first open after a call, show both ends, including on a
        // rotated chart. Later opens respect the pilot's pan and zoom.
        frameReturn = false;
        viewInit = follow = useSheet = true;
        fitted = null;
        view.cx = flight.position.x;
        view.cz = flight.position.z;
        const radius = Math.hypot(returnBase.x - view.cx, returnBase.z - view.cz);
        view.s = Math.min(W,H) / Math.max(22000, radius * 3);
      } else if (!viewInit && flight) {
        viewInit = true;
        if (route.waypoints.length) { follow = false; fitRoute(); }
        else { view.cx = flight.position.x; view.cz = flight.position.z; view.s = clamp(Math.min(W, H) / 22000, sMin(), S_MAX); follow = true; }
      } else if (follow && flight) { view.cx = flight.position.x; view.cz = flight.position.z; }
      bFollow.classList.toggle('on', follow);
      clampView();
      clearDirty = true; clearT = stripT = 0;
      lastPanelKey = ''; dirty = true;
      trackEvent('map', { ac: acId(), src });
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      picking = false; pick.disabled = false; ++pickVersion;
      reopened = false;
      noticeText?.disconnect();
      if (chartBox) chartBox.disconnect();
      // A stationary map reuses its backing until the next revision. If
      // closing J interrupted a fetch or batched paint, recreate that work
      // on reopen. Keep a completed sheet without requesting it twice.
      cancelWide();
      const local = localImage?.cancel?.();
      const wide = overview?.cancel?.();
      const pages = survey.suspend();
      if (local || wide || pages || pendingTiles) chartRevision++;
      pendingTiles = false; nextPaint = 0;
      shared.mapOpen = false;
      root.classList.remove('open');
      closePop(); settle(); sel = null; hover = null; gesture = null; pointers.clear();
      cur.classList.remove('on');
      // hand the keyboard back to the game (a focused button would swallow Space / keys)
      if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    },
    toggle(src) { if (isOpen) api.close(); else api.open(src); },
    /** The flight model changed (aircraft loaded): route messages, category. */
    setFlight(f, d) {
      flight = f; def = d || def;
      if (baseName !== bakeOf()) loadBase(bakeOf());
      category = (f && f.spec && f.spec.category) || 'airliner';
      // another aircraft category: its own approach procedure to the same runway (airliner ILS ↔ helicopter hover)
      if (route.approach && route.approach.category !== category) route.setApproach(route.approach.rw, category);
      trailCount = 0; trailHead = 0;
      if (f && f.on) {
        f.on('nav', (e) => {
          if (e.type === 'hdg') say(route.empty ? $t('Yaklaşma bırakıldı: otopilot yönü tutuyor (HDG) · yeniden kurmak için otopilotu kapatıp aç') : $t('Rota: yön moduna geçildi (HDG) · haritada «Rotayı uç» ile geri dön'), route.empty ? 4200 : 2600);
          else if (e.type === 'end') say($t('Rota tamamlandı: otopilot yönü koruyor'), 2200);
          else if (e.type === 'athr') say($t('A/THR kapandı: gaz sende · haritada «A/THR aç» ile geri aç'), 2600);
          else if (e.type === 'unstable') say($t('Yaklaşma oturmadı (çok yüksek ya da hızlı): pas geçiliyor · yeniden inmek için haritadan pisti seç'), 4200);
          else if (e.type === 'hold') say(!route.approach || (flight.position && Math.hypot(flight.position.x - route.approach.rw.x, flight.position.z - route.approach.rw.z) > 60000) ? $t('İleride dağ var: otopilot tırmanıp daire çizerek bekliyor · otopilotu kapatıp elle uç ya da haritadan yeni rota seç')
            : e.on ? $t('Yaklaşma yolunda dağ var: otopilot tırmanıp daire çizerek bekliyor · otopilotu kapatıp elle in ya da haritadan başka pist seç')
            : $t('Pas geçiliyor, ilerisi dağlık: otopilot tırmanıp daire çizerek bekliyor · yeniden inmek için haritadan pisti seç ya da otopilotu kapatıp elle in'), 9500);
          else if (e.type === 'down') say($t('Piste göre çok yüksek: otopilot daire çizerek alçalıyor, sonra inişe devam edecek'), 4200);
        });
      }
      lastPanelKey = '';
    },
    /** Every frame: trail sampling (always), redraw (open, ≤ 30 Hz or on interaction). */
    update(dt, f, w) {
      if (f && f !== flight) api.setFlight(f);
      if (w && w !== world) { world = w; chartRevision++; tiles.setWorld(w); currentCharts(); if (!route.env) route.env = envForRoute(); }
      if (f && f.position && !f.crashed) {
        trailT += dt;
        const p = f.position;
        const li = ((trailHead - 1 + TRAIL_CAP) % TRAIL_CAP) * 2;
        const moved = trailCount ? Math.hypot(p.x - trail[li], p.z - trail[li + 1]) : Infinity;
        if (moved > 3000) { trailCount = 0; }                     // reset / teleport: new trail
        if (moved > 60 || (trailT > 2 && moved > 5)) {
          trail[trailHead * 2] = p.x; trail[trailHead * 2 + 1] = p.z;
          trailHead = (trailHead + 1) % TRAIL_CAP; trailCount = Math.min(trailCount + 1, TRAIL_CAP); trailT = 0;
        }
      }
      if (!isOpen) return;
      if (f && f.crashed) { api.close(); return; }          // the crash card (under the map) takes over
      if (follow && f && !gesture) {
        const x = followCentre(frame.gridX(f.position.x,f.position.z), view.s*dpr);
        const z = followCentre(frame.gridZ(f.position.x,f.position.z), view.s*dpr);
        view.cx = frame.routeX(x,z);
        view.cz = frame.routeZ(x,z);
        clampView();
      }
      clearT -= dt;
      if (clearDirty && clearT <= 0 && !(gesture && gesture.mode === 'drag')) { clearDirty = false; clearT = 0.3; updateClearance(); lastPanelKey = ''; }
      redrawT += dt; stripT -= dt;
      if (stripT <= 0) {
        stripT = 0.25;
        updateStrip();
        const key = panelKey();
        if (key !== lastPanelKey && performance.now() > uiHoldUntil) { lastPanelKey = key; buildPanel(); }
      }
      if (popStale && performance.now() > uiHoldUntil && popFor) { popStale = false; showPop(popFor); }   // e.g. edited in the list
      if (route.version !== lastRouteVersion) {
        lastRouteVersion = route.version; dirty = true;
        if (popFor && !(gesture && gesture.mode === 'drag')) popStale = true;
      }
      if (dirty || redrawT > 1 / 30) {
        dirty = false; redrawT = 0;
        draw();
        placePop();
      }
    },
    /** Test hook: centre the open map on (x, z) at scale s (CSS px per m), follow off. */
    lookAt(x, z, s) { follow = false; bFollow.classList.remove('on'); if (s) view.s = s; centerOn(x, z); },
    /** Test hook: client (page) coordinates of a world point on the open map. */
    project(x, z) { const r = cv.getBoundingClientRect(); return { x: r.left + PX(x,z), y: r.top + PY(z,x) }; },
    /** A temporary display point, independent of the flight plan and autopilot. */
    setTargeting(controller) {
      targeting = controller;
      picking = false;
      pick.disabled = false;
      ++pickVersion;
      showPick();
    },
    setReturnBase(base) {
      if (returnBase === base) return;
      returnBase = base;
      frameReturn = !!base;
      dirty = true;
      hud?.invalidateMinimap?.();
    },
    setRefuelOverlay(draw) { refuel = draw; dirty = true; },
    /** The other players of an online room (src/online/runtime.js): draw(ctx, PX, PY, big). */
    setOthers(draw) { others = draw; dirty = true; },
    drawMinimapOverlay(c, PX, PY, scale, size) {
      if (route.waypoints.length) drawRoute(c, route, PX, PY, { big: false });
      if (returnBase && flight?.position) drawReturnBase(c, returnBase, flight.position, PX, PY, size, size, true);
      drawGround(c,PX,PY,true);
      if (refuel) refuel(c, PX, PY);
      others?.(c, PX, PY, false);
    },
  };
  if (hud && hud.mountMap) hud.mountMap(root);
  else if (hud && hud.mountLayer) hud.mountLayer(root);
  else document.body.appendChild(root);
  return api;
}

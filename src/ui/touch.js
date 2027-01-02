// On-screen touch controls for phones and tablets (landscape), feeding the same input as the keyboard / gamepad
// (src/flight/input.js: input.touch axes, setTouchLever, trigger(action)).
//
//   Fixed wing   left thumb   floating stick (pitch + roll; dead zone, expo, springs back). No rudder pedals: in the air
//                             the fly-by-wire / yaw dampers coordinate the turns, on the ground the stick's sideways
//                             travel also steers the nose wheel ("auto rudder") — two thumbs are already busy with the
//                             stick and the lever, and a third control would be missed exactly on the takeoff roll.
//                right thumb  throttle slider that stays where it is left (relative drag, 1:1); fighters: the lever stops
//                             at MIL and passes into afterburner with a little extra push (and back); airliners: below
//                             IDLE on the ground is the reverse range (engages / stows the reversers).
//                buttons      FLAP ▲ / FLAP ▼, TAKIM, FREN (hold) next to the lever; AP, H.FREN top right;
//                             ❚❚, HARİTA, KAMERA, KOKPİT top left.
//   Helicopter   left stick = cyclic, right slider = collective (no spring, follows the hover-hold back-drive), a
//                spring-loaded PEDAL strip, ASKIDA TUT (hover hold) and FREN.
//   Tilt         optional (Ayarlar): phone rotation / tilt added to the stick (src/ui/touch-tilt.js), "ORTALA" button.
// Touches in the middle of the screen still reach the canvas (camera look / orbit, double tap = centre) and two fingers
// there zoom. Portrait on a phone pauses the flight behind a "telefonu yan çevir" prompt; leaving the page pauses too.
// Layout: safe-area insets, sizes from the short screen side; the HUD's compact columns, the tutorial stack and the map
// are fitted around the controls (hud.setTouchLayout, CSS variables on <html class="gk-touch">).
//
//   createTouchControls(hudRoot, { input, hud, getState }) → { update(dt, flight, info), sample(), enable(), get active(), debug() }
//   sample() writes the stick / tilt / pedal axes into input.touch; main.js calls it on every refresh right before
//   input.update(), so the flight step of that refresh uses the latest finger position (written after the step, as part
//   of update(), a stick movement reached the flight model one simulation step later: +33 ms at 30 fps).
import { injectCSS, BASE_CSS } from './styles.js';
import { el, clamp } from './util.js';
import { shared } from './shared.js';
import { touchMode, isPhoneSize, mobileOS, inAppBrowser } from './touch-env.js';
import { browserIntentUrl, copyText, gameLink, inAppMenuPath } from './touch-gate.js';
import { getTilt } from './touch-tilt.js';
import { CAMERA_NAMES } from './camera-modes.js';
import { loadSettings } from '../core/settings.js';
import { trackEvent } from '../core/telemetry.js';
import { $t, LANG, LOCALE, tr } from '../i18n/index.js';

const STICK_DEAD = 0.07;
const GATE = 0.07;                 // slider travel (fraction of the track) to push through the MIL / IDLE gates
const REV_ZONE = 0.16;             // airliner slider: reverse range below IDLE (fraction of the track)
const MIL_POS = 0.75;              // fighter slider: MIL detent drawn at 75 % of the track (AB gets the top quarter)
const GATE_HOLD_MS = 400;          // a swipe arriving at MIL / IDLE stays there this long before it can push through

const ICON = {
  pause: '<path d="M8 5v14M16 5v14"/>',
  map: '<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  camera: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
  cockpit: '<path d="M3.2 15.5l2.6-7h12.4l2.6 7z"/><path d="M12 8.5v7M2.5 19h19"/>',
  gear: '<circle cx="12" cy="16" r="3.6"/><path d="M12 3v9.4M8 6.5h8"/>',
  flapUp: '<path d="M4 13h11l5-2"/><path d="M12 9l3-3 3 3"/>',
  flapDn: '<path d="M4 9h11l4 5"/><path d="M12 15l3 3 3-3"/>',
  brake: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.6"/><path d="M3 12h1.5M19.5 12H21"/>',
  speedbrake: '<path d="M3 15h18"/><path d="M8 15l4-7 4 7"/>',
  flare: '<circle cx="12" cy="9" r="2.6"/><path d="M12 2.5v2M5.5 9h-2M20.5 9h-2M7.4 4.4l1.4 1.4M16.6 4.4l-1.4 1.4"/><path d="M10.5 12c-1 3-3 5-6 7.5M13.5 12c1 3 3 5 6 7.5"/>',
  smoke: '<path d="M3 16c3 0 3-3 6-3s3 3 6 3 3-3 6-3"/><path d="M3 10c3 0 3-3 6-3s3 3 6 3 3-3 6-3"/>',
  ap: '<circle cx="12" cy="12" r="8"/><path d="M4 12h5l3 4 3-4h5"/>',
  hover: '<path d="M3 7h18M12 7v4"/><path d="M7 14h10l-1.5 4h-7z"/><path d="M12 20.5v.5"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  tilt: '<rect x="6" y="3" width="12" height="18" rx="2.5" transform="rotate(-20 12 12)"/><path d="M11 18h2" transform="rotate(-20 12 12)"/>',
};
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const CSS = `
html.gk-touch, html.gk-touch body { overscroll-behavior: none; -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
html.gk-touch body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: none; }
html.gk-touch #app canvas { touch-action: none; }
.gkx { position: absolute; inset: 0; pointer-events: none; font-family: var(--gk-sans); color: var(--gk-fg); --u: 1; -webkit-user-select: none; user-select: none;
  -webkit-touch-callout: none; touch-action: none; transition: opacity .25s ease; }
.gkx * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
.gkx.gkx-off { opacity: 0; visibility: hidden; transition: opacity .2s ease, visibility 0s linear .2s; }
.gkx-glass { background: linear-gradient(180deg, rgba(16, 26, 42, .58), rgba(6, 11, 20, .56)); border: 1px solid rgba(255, 255, 255, .14);
  box-shadow: 0 8px 24px rgba(0, 0, 0, .25), inset 0 1px 0 rgba(255, 255, 255, .07); -webkit-backdrop-filter: blur(10px) saturate(1.2); backdrop-filter: blur(10px) saturate(1.2); }

/* buttons */
.gkx-btn { position: absolute; pointer-events: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(1px * var(--ub, var(--u)));
  width: var(--b); height: var(--b); padding: 0; border-radius: calc(14px * var(--ub, var(--u))); color: rgba(236, 244, 255, .92); cursor: pointer; touch-action: none;
  font: 750 calc(9.5px * var(--ub, var(--u))) var(--gk-sans); letter-spacing: .06em; transition: transform .08s ease, background .15s ease, border-color .15s ease, color .15s ease; }
.gkx-btn svg { width: calc(var(--b) * .42); height: calc(var(--b) * .42); flex: 0 0 auto; }
.gkx-btn span { line-height: 1; white-space: nowrap; }
.gkx-btn[data-id=hover] span { white-space: normal; text-align: center; width: min-content; }   /* (two words, two rows) */
html[lang="en"] .gkx-btn { letter-spacing: 0; }   /* (COCKPIT, MISSION) */
.gkx-btn small { position: absolute; bottom: calc(3px * var(--ub, var(--u))); font: 700 calc(8px * var(--ub, var(--u))) var(--gk-mono); letter-spacing: 0; color: var(--gk-dim); white-space: nowrap; }
.gkx-btn.has-sub span { margin-bottom: calc(6px * var(--ub, var(--u))); }
.gkx-btn.down { transform: scale(.92); background: rgba(92, 242, 200, .22); border-color: rgba(92, 242, 200, .7); }
.gkx-btn.on { color: #4be37a; border-color: rgba(75, 227, 122, .75); box-shadow: 0 0 0 1px rgba(75, 227, 122, .25), 0 0 18px rgba(75, 227, 122, .22), inset 0 1px 0 rgba(255, 255, 255, .07); }
.gkx-btn.amber { color: var(--gk-caution); border-color: rgba(255, 176, 32, .75); }
.gkx-btn.hot { color: #ff9a55; border-color: rgba(255, 138, 61, .8); }
.gkx-btn i.led { position: absolute; top: calc(5px * var(--ub, var(--u))); right: calc(5px * var(--ub, var(--u))); width: calc(6px * var(--ub, var(--u))); height: calc(6px * var(--ub, var(--u))); border-radius: 50%; background: rgba(255, 255, 255, .16); }
.gkx-btn.on i.led { background: #4be37a; box-shadow: 0 0 6px #4be37a; }
.gkx-btn.amber i.led { background: var(--gk-caution); box-shadow: 0 0 6px var(--gk-caution); }
/* "use this": the glow is a picture of its own (highlight() puts it in) and only its opacity moves. A border and shadow that
   move are painted again for every frame, with everything on that layer (the whole screen): a Galaxy A54 fell from 60 to 15 fps. */
.gkx-glow { position: absolute; inset: -2px; border-radius: inherit; pointer-events: none; opacity: 0; will-change: opacity; animation: gkx-flash .9s ease-in-out infinite;
  border: 2px solid rgba(92, 242, 200, .95); box-shadow: 0 0 0 1.5px rgba(92, 242, 200, .35), 0 0 22px rgba(92, 242, 200, .45); }
@keyframes gkx-flash { 50% { opacity: 1; } }

/* stick */
.gkx-zone { position: absolute; pointer-events: auto; touch-action: none; }
.gkx-stick { position: absolute; left: 0; top: 0; width: calc(var(--R) * 2); height: calc(var(--R) * 2); margin: calc(var(--R) * -1) 0 0 calc(var(--R) * -1);
  border-radius: 50%; pointer-events: none; transition: opacity .25s ease; opacity: .55;
  background: radial-gradient(circle, rgba(6, 12, 22, .1) 0 55%, rgba(6, 12, 22, .32) 100%); border: 1.5px solid rgba(255, 255, 255, .28); }
.gkx-stick::before, .gkx-stick::after { content: ""; position: absolute; background: rgba(255, 255, 255, .16); }
.gkx-stick::before { left: 50%; top: 12%; bottom: 12%; width: 1px; }
.gkx-stick::after { top: 50%; left: 12%; right: 12%; height: 1px; }
.gkx-stick.live { opacity: 1; border-color: rgba(92, 242, 200, .55); transition: none; }
.gkx-stick b { position: absolute; left: 50%; top: 50%; width: calc(var(--K) * 2); height: calc(var(--K) * 2); margin: calc(var(--K) * -1) 0 0 calc(var(--K) * -1); border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, rgba(255, 255, 255, .95), rgba(200, 222, 240, .78) 60%, rgba(150, 180, 210, .7));
  box-shadow: 0 4px 14px rgba(0, 0, 0, .35); z-index: 1; transition: transform .16s cubic-bezier(.2, .9, .3, 1.3); }
.gkx-stick.live b { transition: none; box-shadow: 0 4px 14px rgba(0, 0, 0, .35), 0 0 18px rgba(92, 242, 200, .45); }
.gkx-stick em { position: absolute; left: 50%; bottom: 100%; transform: translate(-50%, -6px); font: 700 calc(9.5px * var(--u)) var(--gk-sans); font-style: normal; letter-spacing: .12em;
  color: rgba(236, 244, 255, .6); white-space: nowrap; text-shadow: 0 1px 3px rgba(0, 0, 0, .8); }
.gkx-stick.live em { display: none; }
.gkx-stick.flash { opacity: .9; }

/* throttle / collective slider */
.gkx-thr { position: absolute; pointer-events: auto; touch-action: none; border-radius: calc(18px * var(--u)); }
.gkx-track { position: absolute; left: 50%; top: calc(26px * var(--u)); bottom: calc(10px * var(--u)); width: calc(10px * var(--u)); margin-left: calc(-5px * var(--u)); border-radius: 6px;
  background: rgba(255, 255, 255, .1); overflow: hidden; }
.gkx-fill { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 6px; background: linear-gradient(0deg, rgba(92, 242, 200, .35), rgba(92, 242, 200, .85)); }
.gkx-zab { position: absolute; left: 0; right: 0; top: 0; background: linear-gradient(0deg, rgba(255, 138, 61, .25), rgba(255, 138, 61, .6)); }
.gkx-zrev { position: absolute; left: 0; right: 0; bottom: 0; background: repeating-linear-gradient(135deg, rgba(255, 176, 32, .45) 0 4px, rgba(255, 176, 32, .12) 4px 8px); }
.gkx-mark { position: absolute; left: calc(5px * var(--u)); right: calc(5px * var(--u)); height: 0; border-top: 1.5px solid rgba(255, 255, 255, .45); pointer-events: none; }
.gkx-mark i { position: absolute; left: 0; bottom: 1px; font: 750 calc(7.5px * var(--u)) var(--gk-sans); font-style: normal; letter-spacing: 0;
  color: rgba(236, 244, 255, .78); white-space: nowrap; text-shadow: 0 1px 2px rgba(0, 0, 0, .9); }
.gkx-mark.low i { bottom: auto; top: 2px; }
.gkx-mark.mil { border-color: rgba(255, 170, 110, .9); }
.gkx-mark.mil i { color: #ffc7a1; }
.gkx-mark.idle { border-color: rgba(255, 196, 90, .9); }
.gkx-thr-h { position: absolute; left: calc(4px * var(--u)); right: calc(4px * var(--u)); height: calc(34px * var(--u)); margin-top: calc(-17px * var(--u)); border-radius: calc(10px * var(--u));
  display: flex; align-items: center; justify-content: center; font: 750 calc(12px * var(--u)) var(--gk-mono); letter-spacing: -.02em; color: #04140f;
  background: linear-gradient(180deg, #e9fff8, #9fe9d2); box-shadow: 0 4px 14px rgba(0, 0, 0, .4), inset 0 1px 0 rgba(255, 255, 255, .8); }
.gkx-thr-h::before, .gkx-thr-h::after { content: ""; position: absolute; left: 22%; right: 22%; height: 1px; background: rgba(4, 20, 15, .25); }
.gkx-thr-h::before { top: 5px; } .gkx-thr-h::after { bottom: 5px; }
.gkx-thr.ab .gkx-thr-h { background: linear-gradient(180deg, #ffe0c8, #ff9a55); color: #2a0e00; }
.gkx-thr.rev .gkx-thr-h { background: linear-gradient(180deg, #ffe7b8, #ffb020); color: #2a1a00; }
.gkx-thr.live .gkx-thr-h { box-shadow: 0 4px 14px rgba(0, 0, 0, .4), 0 0 0 2px rgba(255, 255, 255, .55); }
.gkx-thr-t { position: absolute; left: 0; right: 0; top: calc(6px * var(--u)); text-align: center; font: 800 calc(8.5px * var(--u)) var(--gk-sans); letter-spacing: .12em; color: var(--gk-dim); }

/* pedal strip (helicopter) */
.gkx-ped { position: absolute; pointer-events: auto; touch-action: none; border-radius: calc(14px * var(--u)); }
.gkx-ped::before { content: ""; position: absolute; left: 50%; top: 22%; bottom: 22%; width: 1px; background: rgba(255, 255, 255, .3); }
.gkx-ped b { position: absolute; top: 50%; left: 50%; width: calc(40px * var(--u)); height: calc(30px * var(--u)); margin: calc(-15px * var(--u)) 0 0 calc(-20px * var(--u)); border-radius: calc(9px * var(--u));
  background: linear-gradient(180deg, #e9fff8, #9fe9d2); box-shadow: 0 3px 10px rgba(0, 0, 0, .35); transition: transform .16s cubic-bezier(.2, .9, .3, 1.3); }
.gkx-ped.live b { transition: none; }
.gkx-ped span { position: absolute; top: 50%; transform: translateY(-50%); font: 800 calc(9px * var(--u)) var(--gk-sans); letter-spacing: .1em; color: var(--gk-dim); pointer-events: none; }
.gkx-ped span.l { left: calc(10px * var(--u)); } .gkx-ped span.r { right: calc(10px * var(--u)); }

/* portrait prompt */
.gkx-rot { position: fixed; inset: 0; z-index: 90; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px;
  text-align: center; pointer-events: auto; touch-action: none; font-family: var(--gk-sans); color: var(--gk-fg);
  background: radial-gradient(ellipse 90% 60% at 50% 40%, #16233d, #04070d); }
.gkx-rot.on { display: flex; }
.gkx-rot svg { width: 92px; height: 92px; color: var(--gk-teal); animation: gkx-rot 2.4s cubic-bezier(.6, 0, .3, 1) infinite; }
@keyframes gkx-rot { 0%, 20% { transform: rotate(0); } 55%, 80% { transform: rotate(-90deg); } 100% { transform: rotate(-90deg); opacity: 0; } }
.gkx-rot h2 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -.01em; }
.gkx-rot p { margin: 0; max-width: 300px; font-size: 14.5px; line-height: 1.5; color: rgba(226, 236, 250, .8); }
.gkx-rot p.gkx-rot-iab { max-width: 320px; margin-top: 6px; padding: 10px 14px; border-radius: 12px; font-size: 13.5px; background: rgba(92, 242, 200, .07);
  border: 1px solid rgba(92, 242, 200, .25); }
.gkx-rot p.gkx-rot-iab b { color: var(--gk-teal); }
.gkx-rot button { min-height: 44px; padding: 10px 20px; border-radius: 12px; border: 0; cursor: pointer; font: 750 15px var(--gk-sans); color: #04140f;
  background: var(--gk-teal); touch-action: manipulation; -webkit-tap-highlight-color: transparent; }

/* Android (Chromium): no backdrop blur over the live 3D view. Every blurred element (12 control buttons, the slider,
   the tapes, the autopilot strip…) costs the compositor an extra render pass of the screen area behind it, every
   frame: measured in Chromium at a phone's pixel ratio 3 and the 30 fps flight cap, the GPU process spends 150–180 ms
   of CPU per second with the blur and 55–65 without (M4 Max; several times that on a phone). The glass keeps its tint,
   a little denser. iOS / iPadOS keep the blur (WebKit hands it to the system compositor). */
html.gk-touch.gk-noblur * { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
html.gk-touch.gk-noblur .gkx-glass { background: linear-gradient(180deg, rgba(16, 26, 42, .7), rgba(6, 11, 20, .68)); }
html.gk-touch.gk-noblur .gkh-tape { background: linear-gradient(180deg, rgba(10, 18, 32, .5), rgba(4, 9, 18, .56)); }
html.gk-touch.gk-noblur .gkh.gkh-compact .gkh-tape { background: linear-gradient(180deg, rgba(10, 18, 32, .26), rgba(4, 9, 18, .34)); }
html.gk-touch.gk-noblur .gkh-panel { background: linear-gradient(180deg, rgba(16, 26, 42, .66), rgba(6, 11, 20, .64)); }
html.gk-touch.gk-noblur .gkn-win { background: rgba(7, 13, 24, .95); }

/* the rest of the game UI in touch mode */
html.gk-touch .gkh-map, html.gk-touch .gkh-sys, html.gk-touch .gkh-info, html.gk-touch .gkc, html.gk-touch .gkt-f1, html.gk-touch .gkh-pinfo, html.gk-touch .gkh-pbtn kbd { display: none !important; }
html.gk-touch .gkt-stack { left: var(--gkx-mid-x, 50%); bottom: var(--gkx-mid-b, 12px); max-width: var(--gkx-mid-w, calc(100vw - 32px)); }
html.gk-touch .gkt-card { width: min(calc(500px * var(--ts)), var(--gkx-mid-w, 100vw)); pointer-events: none; }
html.gk-touch .gkt-kc { min-width: 0; max-width: var(--gkx-mid-w, 100vw); pointer-events: none; }
html.gk-touch .gkt-kc-grid { grid-template-columns: repeat(2, auto); }
html.gk-touch .gkt-skip { pointer-events: auto; padding: 6px 6px; }
html.gk-touch .gkt-hint { max-width: var(--gkx-mid-w, 100vw); }
/* Touch lessons use the top row. In cockpit view they sit beside the flight strip. */
html.gk-touch .gkt-stack { top: var(--gkx-top, 60px); bottom: auto; left: 50%;
  transform: translateX(-50%); flex-direction: column-reverse; align-items: center; max-width: var(--gkx-top-w, calc(100vw - 32px)); }
html.gk-touch.gkx-phone .gkt-card { width: min(calc(480px * var(--ts)), var(--gkx-top-w, 100vw)); }
html.gk-touch.gkx-phone .gkt-kc, html.gk-touch.gkx-phone .gkt-hint { max-width: var(--gkx-top-w, 100vw); }
html.gk-touch.gkx-phone .gkt-glass { background: linear-gradient(180deg, rgba(12, 20, 34, .72), rgba(5, 9, 16, .68)); }
html.gk-touch.gkx-phone .gkh-toast, html.gk-touch.gkx-phone .gkh-warn { translate: 0 var(--gk-top-stack, 0px); transition: opacity .45s ease, translate .25s ease; }
html.gk-touch.gkx-phone .gkh-toast { font-size: 17px; padding: 8px 18px; }
html.gk-touch.gkx-phone .gkt-chips { display: none; }
html.gk-touch.gkx-phone .gkt-card { padding: 8px 12px 10px; }
html.gk-touch.gkx-phone .gkt-body { margin-top: 4px; }
html.gk-touch.gkx-phone .gkt-title { font-size: 14.5px; }
html.gk-touch.gkx-phone .gkt-text { font-size: 12.5px; line-height: 1.4; }
html.gk-touch.gkx-phone .gkt-prog i { width: 10px; }
/* A collapsed lesson in the pilot's view leaves both the runway and the
   full instrument strip readable. The lesson opens only when requested. */
html.gk-touch .gkh-strip { width:max-content; max-width:min(438px,calc(100vw - 216px - env(safe-area-inset-left) - env(safe-area-inset-right))); gap:2px; box-sizing:border-box; }
html.gk-touch .gkh-st { min-width:0; flex:1 1 auto; box-sizing:border-box; padding-inline:clamp(2px, .55vw, 7px); }
html.gk-touch .gkh-st b { font-size:clamp(11px,1.65vw,15px) }
html.gk-touch .gkh-st i { font-size:clamp(8px,1.1vw,10px); letter-spacing:.07em; }
html.gk-touch .gkt-card.on > .gkt-summary { pointer-events:auto; cursor:pointer; touch-action:manipulation; width:100%; min-height:42px; display:flex; flex-direction:column;
  align-items:flex-start; justify-content:center; border:0; padding:5px 24px 5px 10px; background:none; color:var(--gk-fg); font:650 12px/1.3 var(--gk-sans); min-width:0; box-sizing:border-box; }
html.gk-touch .gkt-summary::after { content:""; width:6px; height:6px; border-right:2px solid; border-bottom:2px solid; position:absolute; top:15px; right:12px; transform:rotate(45deg) }
html.gk-touch .gkt-summary[aria-expanded=true]::after { transform:rotate(225deg);top:19px }
html.gk-touch .gkt-summary span { font-size:11px; white-space:nowrap; color:var(--gk-teal) }
html.gk-touch .gkt-summary b { width:100%; overflow:hidden; text-overflow:ellipsis; text-align:left; white-space:nowrap }
html.gk-touch .gkt-card:not(.gkt-expanded) :is(.gkt-head,.gkt-body),html.gk-touch .gkt-expanded .gkt-summary b { display:none }
html.gk-touch .gkt .gkt-card.on { padding:0; width:min(256px,var(--gkx-top-w,70vw)); background:rgba(7,20,34,.89); }
html.gk-touch .gkt .gkt-card.gkt-expanded { padding:0 10px 10px; width:min(370px,calc(100vw - 40px)); pointer-events:auto; max-height:calc(100dvh - var(--gkx-top,60px) - 12px); overflow-y:auto; touch-action:pan-y; }
html.gk-touch .gkt-expanded .gkt-summary { min-height:36px;padding-left:0; }
html.gk-touch .gkt-expanded .gkt-head :is(.gkt-tag,.gkt-step) { display:none; }
html.gk-touch .gkt-expanded .gkt-skip { min-height:36px }
html.gk-touch .gkt-expanded .gkt-prog { margin-left:0; margin-right:auto }
html.gk-touch .gkt.gkt-cockpit .gkt-stack {
  left:calc(8px + env(safe-area-inset-left)); top:var(--gkx-top,60px); bottom:auto; transform:none; align-items:flex-start; max-width:none }
html.gk-touch .gkt.gkt-cockpit .gkt-card.on:not(.gkt-expanded) { width:clamp(92px,calc(50vw - 247px - env(safe-area-inset-left)),230px) }
html.gk-touch .gkt.gkt-cockpit .gkt-hint.info { max-width:clamp(92px,calc(50vw - 247px - env(safe-area-inset-left)),238px); padding:7px 8px; font-size:11px; border-radius:11px; }
html.gk-touch .gkt.gkt-cockpit .gkt-hint.info .gkt-hint-i { display:none }
@media(max-width:720px){
 html.gk-touch .gkt-cockpit .gkt-summary b { display:none; }
 html.gk-touch .gkt-cockpit .gkt-summary span { font-size:10px; }
}
@media(prefers-reduced-motion:reduce){html.gk-touch .gkt-card.on{animation:none}}
html.gk-touch .gkh-pause { gap: 12px; padding: 12px; }
html.gk-touch.gkx-phone .gkh-pt { font-size: 30px; }
html.gk-touch .gkh-pbtns { flex-wrap: wrap; justify-content: center; max-width: 560px; }
html.gk-touch .gkh-pbtn { min-height: 46px; touch-action: manipulation; }
html.gk-touch .gkh-help-card { box-sizing: border-box; max-height: calc(100dvh - 24px); padding: 18px 18px 14px; width: min(calc(100vw - 48px), 900px); }
html.gk-touch.gkx-phone .gkh-help-grid { column-gap: 18px; }
html.gk-touch.gkx-phone .gkh-hrow { font-size: 12.5px; padding: 5px 0; }
html.gk-touch.gkx-phone .gkh-help-tut { position: static; flex-direction: row; align-items: center; max-width: none; margin: 8px 0 4px; }
html.gk-touch .gkh-ccard { min-width: 0; width: min(86vw, calc(420px * var(--ps))); }
html.gk-touch .gkn-win { left: max(8px, env(safe-area-inset-left)); right: max(8px, env(safe-area-inset-right)); top: max(6px, env(safe-area-inset-top)); bottom: max(6px, env(safe-area-inset-bottom)); border-radius: 14px; }
html.gk-touch .gkn-x kbd, html.gk-touch .gkn-hint span:last-child { display: none; }
html.gk-touch .gkn-x { min-height: 40px; }
html.gk-touch .gkn-ctl button { width: 42px; height: 42px; }
html.gk-touch.gkx-phone .gkn-head { min-height: 44px; padding: 5px 8px 5px 12px; gap: 10px; }
html.gk-touch.gkx-phone .gkn-title small:not(.gkn-been), html.gk-touch.gkx-phone .gkn-hint { display: none; }
html.gk-touch.gkx-phone .gkn-strip > span { min-width: 0; padding: 2px 6px; }
html.gk-touch.gkx-phone .gkn-strip > span:nth-child(4) { display: none; }
html.gk-touch.gkx-phone .gkn-side { flex-basis: clamp(200px, 34vw, 280px); }
html.gk-touch .gkn-btn, html.gk-touch .gkn-step button { min-height: 34px; }
`;

const ROT_SVG = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="15" y="5" width="18" height="34" rx="3.5"/><path d="M22 34h4"/><path d="M38 20a14 14 0 0 1-4 12M36 33l-2.5-.8.6-2.6"/></svg>';

/**
 * Where the free-flight challenges tab (GÖREV) goes on a phone: the next free slot of the top-right row (xr), unless
 * it would cover the middle half of the heading tape, where the heading reads (a 667 px landscape phone with DUMAN and
 * FLARE showing; the tape's ends it may cover, as before FLARE): then after the top-left buttons (xl) when they leave
 * room before the tape, else under the row's last shown button (xv), the top banner
 * (topW, centred) narrowed to stay clear of it. tape: the heading tape's box { left, right } or null.
 * → { x, y, topW }
 */
export function challengeSlot({ xr, xv, xl, T, B, gap, W, topW, tape }) {
  const q = tape ? (tape.right - tape.left) / 4 : 0;
  if (!tape || !(xr < tape.right - q && xr + B > tape.left + q)) return { x: xr, y: T, topW };
  if (xl + B <= tape.left - gap) return { x: xl, y: T, topW };
  // (at least half the narrowest banner, 240 px, plus a gap right of the centre: the banner is clamped to 240 at least)
  const x = Math.max(xv, Math.ceil(W / 2 + 120 + gap));
  return { x, y: T + B + gap, topW: Math.max(240, Math.min(topW, 2 * (x - W / 2) - 16)) };
}

export function createTouchControls(hudRoot, { input, hud, getState = () => ({}) } = {}) {
  let active = false, built = false;
  // what main.js set before the controls were built (a hybrid's first touch comes mid-flight): applied on build
  const pend = { smoke: [false, false], flares: false };
  const api = {
    get active() { return active; },
    enable() { if (!active) { active = true; build(); } },
    update() {},
    sample() {},
    debug() { return { active }; },
    setSmoke(has, on = false) { pend.smoke = [!!has, !!on]; },
    setFlares(has) { pend.flares = !!has; },
    setFlareState() {},
  };
  if (touchMode()) api.enable();
  else if (typeof window !== 'undefined') {
    // hybrids (touch laptop / tablet with a keyboard): the controls appear with the first finger on the game
    const first = (e) => {
      if (e.pointerType !== 'touch' || !getState().flying) return;
      window.removeEventListener('pointerdown', first, true);
      api.enable();
    };
    window.addEventListener('pointerdown', first, true);
  }

  function build() {
    if (built) return;
    built = true;
    injectCSS('base', BASE_CSS);
    injectCSS('touch', CSS);
    const html = document.documentElement;
    html.classList.add('gk-touch');
    if (mobileOS() === 'android') html.classList.add('gk-noblur');   // (see the CSS: backdrop blur is a compositor pass per frame)
    shared.touchMode = true;
    if (input && input.setTouchMode) input.setTouchMode(true);
    // iOS Safari: no pinch / double-tap page zoom over the game
    for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    // ... and a quick second tap on the on-screen controls: WebKit does not honour touch-action for double-tap zoom on
    // absolutely positioned elements (bug 218015). The controls act on pointerdown and ignore clicks, so the second
    // touchend is cancelled there (the canvas keeps its double tap = centre: camera.js listens to dblclick).
    let lastEnd = -1e9;
    document.addEventListener('touchend', (e) => {
      const t = e.target;
      if (!t || !t.closest || !t.closest('.gkx')) return;
      if (e.timeStamp - lastEnd < 450 && e.cancelable) e.preventDefault();
      lastEnd = e.timeStamp;
    }, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName || '')) e.preventDefault(); });
    Object.assign(api, createControls(hudRoot, { input, hud, getState, api }));
    api.setSmoke(...pend.smoke);
    api.setFlares(pend.flares);
  }
  return api;
}

function createControls(hudRoot, { input, hud, getState }) {
  const root = el('div', 'gkx');
  root.setAttribute('lang', LANG);
  // under the onboarding cards, the map, toasts, help and pause (they cover the controls), above the instruments
  const before = hudRoot.querySelector('.gkt') || hudRoot.querySelector('.gkn') || null;
  if (before) hudRoot.insertBefore(root, before); else if (hud && hud.mountLayer) hud.mountLayer(root); else hudRoot.appendChild(root);
  const safeProbe = el('div', null, document.body);
  safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  const rot = el('div', 'gkx-rot', document.body);
  rot.innerHTML = ROT_SVG;
  el('h2', null, rot, $t('Telefonu yan çevir'));
  const rotateText = el('p', null, rot, $t('Uçuş kontrolleri yatay ekranda: sol başparmak çubuk, sağ başparmak gaz. Uçuş bu sırada duraklatıldı.'));
  // social-app webviews often cannot turn to landscape (live telemetry 23-27 Sep 2026: 2 of 180 pages of the X app on
  // iPhone and 5 of 141 on Android opened in landscape, against 27 % in Safari and 18 % in Chrome; 0 of 111 X iPhone
  // flights and 6 of 50 X Android flights took off, 64 % in Chrome from portrait): the prompt shows the way out
  const iab = inAppBrowser();
  let rotSeen = false;
  if (iab) {
    const how = el('p', 'gkx-rot-iab', rot, '');
    el('b', null, how, $t('Ekran dönmüyorsa: '));
    how.append($t`${iab.name} içindeki tarayıcı yan çevirmeye izin vermiyor olabilir. Oyunu tarayıcıda aç (${inAppMenuPath(iab)}).`);
    const b = el('button', null, rot, iab.os === 'android' ? $t('Tarayıcıda aç') : $t('Bağlantıyı kopyala'));
    b.type = 'button';
    b.addEventListener('click', async () => {
      if (iab.os === 'android') { trackEvent('iab', { id: iab.id, x: 'browser', via: 'rot' }); location.href = browserIntentUrl(); return; }
      const ok = await copyText(gameLink());
      b.textContent = ok ? $t('Kopyalandı: Safari’de yapıştır') : $t('Kopyalanamadı');
      trackEvent('iab', { id: iab.id, x: ok ? 'copy' : 'copyfail', via: 'rot' });
    });
  }

  const flightRef = { f: null, cat: 'airliner', det: null, hasRev: false };
  const vib = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* ignore */ } };

  // ---------- generic button ----------
  const buttons = {};
  function button(id, icon, label, { onDown, onUp, title = label } = {}) {
    const b = el('button', 'gkx-btn gkx-glass', root);
    b.type = 'button';
    b.dataset.id = id;
    b.setAttribute('aria-label', title);
    if (icon) b.insertAdjacentHTML('beforeend', svg(ICON[icon]));
    const lab = label ? el('span', null, b, label) : null;
    el('i', 'led', b);
    const sub = el('small', null, b, '');
    let pid = null;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (pid != null) return;
      pid = e.pointerId;
      try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      b.classList.add('down');
      vib(8);
      if (onDown) onDown();
    });
    const up = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      b.classList.remove('down');
      if (onUp) onUp();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });   // actions fire on pointerdown
    const o = { b, lab, sub, id, subText: '', cls: '', label, release() { if (pid != null) { pid = null; b.classList.remove('down'); if (onUp) onUp(); } } };
    buttons[id] = o;
    return o;
  }
  const act = (a) => () => input.trigger(a);
  const setSub = (o, t) => { if (o.subText !== t) { o.subText = t; o.sub.textContent = t; o.b.classList.toggle('has-sub', !!t); } };
  const setState = (o, cls) => { if (o.cls !== cls) { o.b.classList.remove('on', 'amber', 'hot'); if (cls) o.b.classList.add(cls); o.cls = cls; } };

  // top left: game / view
  const bPause = button('pause', 'pause', '', { onDown: () => { if (!getState().online) input.trigger('pause'); }, title: $t('Duraklat') });
  bPause.b.addEventListener('click', () => { if (getState().online) input.trigger('menu'); });
  const bMap = button('map', 'map', $t('HARİTA'), { onDown: act('map') });
  const bCam = button('camera', 'camera', $t('KAMERA'), { onDown: act('camera') });
  const bView = button('view', 'cockpit', $t('KOKPİT'), { onDown: act('view') });
  const fsOk = !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  const bFull = fsOk ? button('full', 'full', '', { onDown: () => enterFullscreen(), title: $t('Tam ekran') }) : null;
  // systems
  const bAP = button('ap', 'ap', 'AP', { onDown: act('autopilot'), title: $t('Otopilot') });
  const bSB = button('speedbrake', 'speedbrake', $t('H.FREN'), { onDown: act('speedbrake'), title: $t('Hava freni') });
  const bFlUp = button('flapsUp', 'flapUp', 'FLAP ▲', { onDown: act('flapsUp'), title: $t('Flap topla') });
  const bFlDn = button('flapsDown', 'flapDn', 'FLAP ▼', { onDown: act('flapsDown'), title: $t('Flap indir') });
  const bGear = button('gear', 'gear', $t('TAKIM'), { onDown: act('gear'), title: $t('İniş takımı') });
  const bBrake = button('brake', 'brake', $t('FREN'), { onDown: () => { input.touch.brake = 1; }, onUp: () => { input.touch.brake = 0; }, title: $t('Tekerlek freni') });
  const bHover = button('hover', 'hover', $t('ASKIDA TUT'), { onDown: act('autopilot'), title: $t('Askıda tut') });
  const bTilt = button('tilt', 'tilt', $t('ORTALA'), { onDown: () => { tilt.calibrate(); hud && hud.showMessage && hud.showMessage($t('Eğim ortalandı'), 900); }, title: $t('Eğimi ortala') });
  // failures hook (src/flight/failures.js): emergency procedure (fire handle, alternate gear, APU, relight), shown while a failure is active
  const bEmerg = button('emergency', null, $t('ACİL'), { onDown: act('emergency'), title: $t('Acil durum prosedürü') });
  bEmerg.b.style.display = 'none';
  // display liveries (src/app/smoke.js): DUMAN cycles the show smoke (the 'reverser' action of a smoke aircraft)
  const bSmoke = button('smoke', 'smoke', $t('DUMAN'), { onDown: act('reverser'), title: $t('Gösteri dumanı') });
  let hasSmoke = false;
  // display flares (fighters, src/app/flares.js): shown in the air only; held = the salvo repeats (unlimited mode)
  const bFlare = button('flare', 'flare', 'FLARE', { onDown: () => { input.touch.flare = true; input.touch.flareTap = true; }, onUp: () => { input.touch.flare = false; }, title: $t('Gösteri flare\'ı') });
  let hasFlares = false, flareShown = false;
  bFlare.b.style.display = 'none';

  // ---------- stick ----------
  const zone = el('div', 'gkx-zone', root);
  const stick = el('div', 'gkx-stick', zone);
  const knob = el('b', null, stick);
  el('em', null, stick, $t('ÇUBUK'));
  const st = { pid: null, ox: 0, oy: 0, x: 0, y: 0, hx: 0, hy: 0, R: 60 };
  function stickSet(dx, dy) {
    const R = st.R;
    let vx = dx / R, vy = dy / R;
    const m = Math.hypot(vx, vy);
    if (m > 1) { vx /= m; vy /= m; }
    st.x = vx; st.y = vy;
    knob.style.transform = `translate(${(vx * R).toFixed(1)}px, ${(vy * R).toFixed(1)}px)`;
  }
  function startStick(e) {
    st.pid = e.pointerId;
    try { zone.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const r = zone.getBoundingClientRect();
    // floating origin at the thumb, kept fully inside the screen
    st.ox = clamp(e.clientX, r.left + st.R * 0.6, window.innerWidth - st.R);
    st.oy = clamp(e.clientY, st.R + 4, window.innerHeight - st.R * 0.6);
    stick.style.left = `${(st.ox - r.left).toFixed(1)}px`;
    stick.style.top = `${(st.oy - r.top).toFixed(1)}px`;
    stick.classList.add('live');
    stickSet(e.clientX - st.ox, e.clientY - st.oy);
  }
  zone.addEventListener('pointerdown', (e) => {
    if (st.pid != null) return;
    e.preventDefault();
    startStick(e);
  });
  // On the 737 these two buttons sit over the floating stick zone. Preserve
  // taps, but let a deliberate drag steer from the original point of contact.
  let landingPress = null, lastDrag = null;
  hudRoot.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.target.matches?.('.gka-737 .gka-btn, .gka-737 .gka-app .gka-x')) return;
    if (e.target === lastDrag?.target) lastDrag = null;
    if (landingPress || st.pid != null) return;
    const r = zone.getBoundingClientRect();
    const { clientX, clientY, pointerId, target } = e;
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom)
      landingPress = { clientX, clientY, pointerId, target };
  });
  // Some browsers still deliver a click to the original button after a
  // capture change. Never swallow keyboard activation or the next press.
  hudRoot.addEventListener('click', e => {
    if (!lastDrag || e.target !== lastDrag.target || e.detail === 0 || e.timeStamp > lastDrag.until) return;
    lastDrag = null;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  const stickMove = (e) => {
    if (e.pointerId === landingPress?.pointerId &&
        Math.hypot(e.clientX - landingPress.clientX, e.clientY - landingPress.clientY) >= 9) {
      lastDrag = { target: landingPress.target, pointerId: e.pointerId, until: Infinity };
      if (st.pid == null) startStick(landingPress);
      landingPress = null;
    }
    if (e.pointerId === st.pid) stickSet(e.clientX - st.ox, e.clientY - st.oy);
  };
  const stickUp = (e) => {
    if (lastDrag?.pointerId === e.pointerId) lastDrag.until = e.timeStamp + 400;
    if (landingPress?.pointerId === e.pointerId) landingPress = null;
    if (e.pointerId !== st.pid) return;
    st.pid = null;
    stickSet(0, 0);
    stick.classList.remove('live');
    stick.style.left = `${st.hx}px`; stick.style.top = `${st.hy}px`;
  };
  // (window listeners only: captured and bubbling pointer events all reach it once)
  window.addEventListener('pointermove', stickMove);
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, stickUp);
  const shapeAxis = (v) => {
    const a = Math.abs(v);
    if (a < STICK_DEAD) return 0;
    const x = (a - STICK_DEAD) / (1 - STICK_DEAD);
    return Math.sign(v) * (0.4 * x + 0.6 * x * x * x);   // expo: fine corrections near the centre
  };

  // ---------- throttle / collective slider ----------
  const thr = el('div', 'gkx-thr gkx-glass', root);
  const thrT = el('div', 'gkx-thr-t', thr, $t('GAZ'));
  const track = el('div', 'gkx-track', thr);
  const zRev = el('div', 'gkx-zrev', track);
  const zAB = el('div', 'gkx-zab', track);
  const fill = el('div', 'gkx-fill', track);
  const marks = el('div', null, thr);
  const handle = el('div', 'gkx-thr-h', thr, '0');
  const sl = { pid: null, y0: 0, p0: 0, off: 0, H: 200, top: 0, pos: 0, gateAt: -1e9, stowed: false, last: 0 };
  // lever ↔ track position (0 = bottom … 1 = top)
  function posOf(lever, rev) {
    const c = flightRef.cat;
    if (c === 'fighter' && flightRef.det) { const d = flightRef.det; return lever <= d ? (lever / d) * MIL_POS : MIL_POS + ((lever - d) / (1 - d)) * (1 - MIL_POS); }
    if (flightRef.hasRev) return rev ? REV_ZONE * (1 - lever) : REV_ZONE + lever * (1 - REV_ZONE);
    return lever;
  }
  function leverOf(p) {
    const c = flightRef.cat;
    if (c === 'fighter' && flightRef.det) { const d = flightRef.det; return p <= MIL_POS ? (p / MIL_POS) * d : d + ((p - MIL_POS) / (1 - MIL_POS)) * (1 - d); }
    if (flightRef.hasRev) return p >= REV_ZONE ? (p - REV_ZONE) / (1 - REV_ZONE) : (REV_ZONE - p) / REV_ZONE;
    return p;
  }
  const revCmd = () => { const f = flightRef.f; return !!(f && (f.reverserCmd !== undefined ? f.reverserCmd : f.sys && f.sys.reverserCmd)); };   // (FlightView: a root field)
  function buildMarks() {
    marks.textContent = '';
    const mark = (p, text, cls = '') => {
      const m = el('div', `gkx-mark ${cls}${p > 0.9 ? ' low' : ''}`, marks);
      m.style.top = `${(sl.top + (1 - p) * sl.H).toFixed(1)}px`;
      if (text) el('i', null, m, text);
    };
    const c = flightRef.cat;
    zAB.style.display = c === 'fighter' && flightRef.det ? '' : 'none';
    zRev.style.display = flightRef.hasRev ? '' : 'none';
    zAB.style.height = `${(1 - MIL_POS) * 100}%`;
    zRev.style.height = `${REV_ZONE * 100}%`;
    if (c === 'fighter' && flightRef.det) { mark(1, 'AB'); mark(MIL_POS, 'MIL', 'mil'); mark(MIL_POS / 2, $t`%${50}`); mark(0, 'IDLE'); }
    else if (flightRef.hasRev) { mark(1, 'TOGA'); mark(REV_ZONE + 0.9 * (1 - REV_ZONE), $t`%${90}`); mark(REV_ZONE + 0.5 * (1 - REV_ZONE), $t`%${50}`); mark(REV_ZONE, 'IDLE', 'idle'); mark(0, 'REV'); }
    else { mark(1, $t`%${100}`); mark(0.75, $t`%${75}`); mark(0.5, $t`%${50}`); mark(0.25, $t`%${25}`); mark(0, $t`%${0}`); }
    thrT.textContent = c === 'helicopter' ? $t('KOLEKTİF', 'short') : $t('GAZ', 'short');
  }
  function setLeverFromPos(p) {
    const lever = clamp(leverOf(clamp(p, 0, 1)), 0, 1);
    input.setTouchLever(lever);
  }
  thr.addEventListener('pointerdown', (e) => {
    if (sl.pid != null) return;
    e.preventDefault(); e.stopPropagation();
    sl.pid = e.pointerId;
    try { thr.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    sl.y0 = e.clientY; sl.p0 = posOf(input.state.throttle, revCmd()); sl.off = 0; sl.gateAt = -1e9; sl.stowed = false;   // a fresh touch is not latched
    sl.last = sl.p0;
    thr.classList.add('live');
  });
  function sliderMove(e) {
    if (e.pointerId !== sl.pid) return;
    const f = flightRef.f;
    const raw = sl.p0 + (sl.y0 - e.clientY) / sl.H;
    const cur = posOf(input.state.throttle, revCmd());
    // the lever moved without the finger since the last move (assisted flight's take-off power or lift-off collective,
    // the lever sync after a reset or an autopilot disconnect): the drag goes on from there. Writing the finger's
    // position again undid them while the thumb rested on the slider (A320: 0.9 → 0.27, no take-off roll; UH-60: no lift-off)
    if (Math.abs(cur - sl.last) > 1e-4) { sl.off += cur - sl.last; sl.stowed = false; }
    let p = raw + sl.off;
    const EPS = 1e-4, now = performance.now();
    // stop at a gate: the handle stays there and the finger's extra travel so far is discarded; a swipe that arrives
    // at the gate stays latched for GATE_HOLD_MS (a fast full swipe ends at MIL / IDLE, passing is a second push)
    const hold = (at) => { sl.off = at - raw; sl.gateAt = now; return at; };
    const latched = now - sl.gateAt < GATE_HOLD_MS;
    if (flightRef.cat === 'fighter' && flightRef.det) {
      // MIL detent: however fast the swipe, the lever stops at MIL; GATE more travel pushes through (both ways)
      if (cur < MIL_POS - EPS && p > MIL_POS - EPS) p = hold(MIL_POS);   // (one that ends exactly there too)
      else if (cur > MIL_POS + EPS && p < MIL_POS + EPS) p = hold(MIL_POS);
      else if (Math.abs(cur - MIL_POS) <= EPS) {
        if (latched && p !== MIL_POS) { sl.off = MIL_POS - raw; p = MIL_POS; }   // (rebased, the latch is not extended)
        else if (p > MIL_POS) { if (p - MIL_POS < GATE) p = MIL_POS; else { p = Math.max(p - GATE, MIL_POS + 0.02); sl.off = p - raw; vib(22); } }   // (clear of the detent, and the finger's place moved with it: one that comes to the gate's end to the pixel, or trembles there, would stand before it again)
        else if (p < MIL_POS) { if (MIL_POS - p < GATE) p = MIL_POS; else { p = Math.min(p + GATE, MIL_POS - 0.02); sl.off = p - raw; vib(22); } }
      }
    } else if (flightRef.hasRev) {
      const rev = revCmd();
      if (!rev && p < REV_ZONE) {
        // IDLE gate: stop at IDLE; pulling on (on the ground) engages the reversers, the depth sets reverse thrust
        const canRev = f && f.onGround && !f.crashed;
        if (cur > REV_ZONE + EPS) p = hold(REV_ZONE);
        else if (latched && canRev) { sl.off = REV_ZONE - raw; p = REV_ZONE; }
        else if (!canRev || REV_ZONE - p < GATE * 0.6) p = REV_ZONE;
        else {
          input.setTouchLever(0);
          input.trigger('reverser');
          if (revCmd()) { vib(22); sl.off += GATE * 0.6; p += GATE * 0.6; } else p = REV_ZONE;
        }
      } else if (rev && p > REV_ZONE) {
        // back above IDLE: stow the reversers; forward thrust after the lever has been at idle (the model's lever lock)
        input.setTouchLever(0);
        input.trigger('reverser');
        vib(15);
        p = hold(REV_ZONE); sl.stowed = true;
      } else if (!rev && p > REV_ZONE && sl.stowed) { sl.off = REV_ZONE - raw; p = REV_ZONE; }   // the finger that stowed them stays at IDLE, however slow it is: power is a new touch
    }
    setLeverFromPos(p);
    sl.last = posOf(input.state.throttle, revCmd());
  }
  const sliderUp = (e) => { if (e.pointerId !== sl.pid) return; sl.pid = null; thr.classList.remove('live'); };
  window.addEventListener('pointermove', sliderMove);
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, sliderUp);

  // ---------- pedal strip (helicopter) ----------
  const ped = el('div', 'gkx-ped gkx-glass', root);
  el('span', 'l', ped, '◀ PEDAL');
  el('span', 'r', ped, 'PEDAL ▶');
  const pedKnob = el('b', null, ped);
  const pd = { pid: null, v: 0, r: null };
  function pedSet(clientX) {
    const r = pd.r || (pd.r = ped.getBoundingClientRect());   // measured once per touch (no layout read per move)
    const half = Math.max(20, r.width / 2 - 22);
    const v = clamp((clientX - (r.left + r.width / 2)) / half, -1, 1);
    pd.v = Math.abs(v) < 0.08 ? 0 : v;
    pedKnob.style.transform = `translateX(${(v * half).toFixed(1)}px)`;
  }
  ped.addEventListener('pointerdown', (e) => {
    if (pd.pid != null) return;
    e.preventDefault(); e.stopPropagation();
    pd.pid = e.pointerId; pd.r = null;
    try { ped.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    ped.classList.add('live');
    pedSet(e.clientX);
  });
  const pedMove = (e) => { if (e.pointerId === pd.pid) pedSet(e.clientX); };
  const pedUp = (e) => { if (e.pointerId !== pd.pid) return; pd.pid = null; pd.v = 0; pedKnob.style.transform = ''; ped.classList.remove('live'); };
  window.addEventListener('pointermove', pedMove);
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, pedUp);

  // ---------- two-finger zoom on the canvas (camera.js zooms on wheel events) ----------
  const canvas = document.querySelector('#app canvas');
  if (canvas) {
    const pts = new Map();
    let d0 = 0;
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) d0 = 0; } });
    canvas.addEventListener('pointermove', (e) => {
      const q = pts.get(e.pointerId);
      if (!q) return;
      q[0] = e.clientX; q[1] = e.clientY;
      if (pts.size !== 2) return;
      let a = null, b = null;
      for (const v of pts.values()) { if (a) b = v; else a = v; }
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d0 > 0 && d > 0) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: Math.log(d0 / d) * 600, deltaMode: 0, bubbles: true, cancelable: true }));
      d0 = d;
    });
    const end = (e) => { pts.delete(e.pointerId); d0 = 0; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  // ---------- tilt ----------
  const tilt = getTilt();
  const tiltOut = { pitch: 0, roll: 0 };
  let tiltOn = false;
  function applyTiltSetting(s) {
    const want = !!(s && s.tilt);
    if (want === tiltOn) return;
    tiltOn = want;
    if (tiltOn) { tilt.start(); tilt.calibrate(); } else tilt.stop();
    layout();
  }
  window.addEventListener('gokyuzu:settings', (e) => applyTiltSetting(e.detail));

  // ---------- layout ----------
  let W = 0, H = 0, phone = false, u = 1, B = 48;
  const place = (node, x, y, w, h) => {
    node.style.left = `${Math.round(x)}px`; node.style.top = `${Math.round(y)}px`;
    if (w != null) node.style.width = `${Math.round(w)}px`;
    if (h != null) node.style.height = `${Math.round(h)}px`;
  };
  function safeInsets() {
    try {
      const cs = getComputedStyle(safeProbe);
      return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    } catch { return { t: 0, r: 0, b: 0, l: 0 }; }
  }
  function layout() {
    W = window.innerWidth; H = window.innerHeight;
    if (!(W > 1 && H > 1)) return;
    const sa = safeInsets();
    phone = isPhoneSize();
    document.documentElement.classList.toggle('gkx-phone', phone);
    u = clamp(Math.min(W, H) / 390, 0.82, 1.4);
    root.style.setProperty('--u', u.toFixed(3));
    const heli = flightRef.cat === 'helicopter';
    const gap = 8 * u, m = 10 * u;
    const L = sa.l + m, R = sa.r + m, T = sa.t + 8 * u, Bm = sa.b + 10 * u;
    // top rows: 4 buttons each side of the HUD heading tape (≈ 210 px at phone scale)
    const headW = 230 * clamp(Math.min(H / 900, W / 1240), 0.6, 2.4) / 0.6 * 0.6;
    const sideW = (W - headW) / 2 - Math.max(L, R) - gap;
    const nLeft = 4 + (bFull ? 1 : 0);
    const fitB = (sideW - gap * (nLeft - 1)) / nLeft;
    B = Math.round(clamp(Math.min(50 * u, fitB), 38, 62));
    root.style.setProperty('--b', `${B}px`);
    // button labels / corners follow a button the width squeezed: a narrow portrait screen with a large short side (an
    // unfolded Fold, a tablet upright) got 42 px buttons with labels sized for 70 px ("KAMERA" spilled over its
    // neighbours); elsewhere (B = 50 u, or the 62 px cap on tablets) the labels keep the u scale
    root.style.setProperty('--ub', (fitB < Math.min(50 * u, 62) ? Math.min(u, B / 50) : u).toFixed(3));
    let x = L;
    for (const o of [bPause, bMap, bCam, bView, ...(bFull ? [bFull] : [])]) { place(o.b, x, T); x += B + gap; }
    // throttle / collective slider at the right edge
    const sw = Math.round(58 * u);
    const sTop = T + B + gap * 1.5, sBot = H - Bm;
    place(thr, W - R - sw, sTop, sw, sBot - sTop);
    sl.top = 26 * u; sl.H = Math.max(60, (sBot - sTop) - sl.top - 10 * u);
    buildMarks();
    // top right: AP, H.FREN (fixed wing) / FREN (helicopter), tilt centre
    // (FLARE takes a slot only while it shows, in the air: a landscape phone's row has no room to spare)
    const topR = heli ? [bHover, bEmerg] : [bAP, bSB, ...(hasSmoke ? [bSmoke] : []), ...(flareShown ? [bFlare] : []), bEmerg];
    bSmoke.b.style.display = hasSmoke && !heli ? '' : 'none';
    if (tiltOn) topR.push(bTilt);
    let xr = W - R - B;
    let xv = xr;   // (the row's last shown button: ACİL keeps its slot hidden)
    for (const o of topR) { place(o.b, xr, T); if (o.b.style.display !== 'none') xv = xr; xr -= B + gap; }
    const xl = x;   // (the next free slot of the top-left row)
    // next to the slider: FLAP ▲ / FLAP ▼ | TAKIM / FREN (fixed wing), pedal strip + FREN (helicopter)
    const colR = W - R - sw - gap - B, colL = colR - gap - B;
    const row2 = H - Bm - B, row1 = row2 - gap - B;
    let bandR = colL - gap;
    if (heli) {
      const pw = Math.round(clamp(W * 0.26, 150, 260)), ph = Math.round(46 * u);
      place(bBrake.b, colR, Math.min(row1, H - Bm - ph - gap - B));   // (above the strip, also where the width squeezed the buttons)
      place(ped, W - R - sw - gap - pw, H - Bm - ph, pw, ph);
      bandR = W - R - sw - gap - pw - gap;
    } else {
      place(bFlUp.b, colL, row1); place(bFlDn.b, colL, row2);
      place(bGear.b, colR, row1); place(bBrake.b, colR, row2);
    }
    for (const o of [bFlUp, bFlDn, bGear, bSB, bAP]) o.b.style.display = heli ? 'none' : '';
    bHover.b.style.display = heli ? '' : 'none';
    bTilt.b.style.display = tiltOn ? '' : 'none';
    ped.style.display = heli ? '' : 'none';
    // stick: the zone is the lower left of the screen; the idle ring sits in the corner
    st.R = Math.round(clamp(Math.min(W, H) * 0.16, 50, 84));
    stick.style.setProperty('--R', `${st.R}px`);
    stick.style.setProperty('--K', `${Math.round(st.R * 0.42)}px`);
    const zTop = T + B + gap;
    const zW = Math.min(W * 0.46, bandR - gap);
    place(zone, 0, zTop, zW, H - zTop);
    st.hx = Math.round(L + st.R + 12 * u); st.hy = Math.round(H - zTop - Bm - st.R - 10 * u);
    if (st.pid == null) { stick.style.left = `${st.hx}px`; stick.style.top = `${st.hy}px`; }
    // the free band at the bottom centre (tutorial cards, hints) and the HUD columns
    const bandL = L + st.R * 2 + 24 * u;
    const html = document.documentElement.style;
    html.setProperty('--gkx-mid-x', `${Math.round((bandL + bandR) / 2)}px`);
    html.setProperty('--gkx-mid-w', `${Math.round(Math.max(220, bandR - bandL))}px`);
    html.setProperty('--gkx-mid-b', `${Math.round(Bm)}px`);
    html.setProperty('--gkx-top', `${Math.round(T + B + gap)}px`);
    const controlsTop = Math.min(row1, st.hy + zTop - st.R);
    html.setProperty('--gkx-controls-top', `${Math.floor(controlsTop)}px`);
    if (hud && hud.setTouchLayout) {
      hud.setTouchLayout({ left: L, right: R + sw + gap, top: T + B + gap, bottom: H - controlsTop + gap,
        tape: Math.min(W / 2 - (xl - gap), xv - W / 2) - 4 });
    }
    // phones: the top banner fits between the HUD's speed and altitude columns
    const tapes = hudRoot.querySelectorAll('.gkh-layer .gkh-tape');
    const lt = tapes[0] && tapes[0].getBoundingClientRect(), rt = tapes[1] && tapes[1].getBoundingClientRect();
    let topW = lt && rt && lt.width > 0 && rt.left > lt.right ? rt.left - lt.right - 16 : W - 2 * (L + 110);
    // free-flight challenges hook (src/ui/challenges-panel.js): the tab takes the next free slot of the top-right row;
    // the open panel uses the side area right of the stick's ring (preferably right of the stick zone), left of the
    // altitude column and of the buttons next to the lever, between the top row and the bottom controls
    // … unless it would sit on the heading tape (a 667 px landscape phone with DUMAN and FLARE): then after the top-left
    // buttons when they leave room before the tape, else under the row's last button (the top banner narrows to stay
    // clear of it)
    const ht = tapes[2] && tapes[2].getBoundingClientRect();
    const slot = challengeSlot({ xr, xv, xl, T, B, gap, W, topW, tape: ht && ht.width > 0 ? ht : null });
    const slotX = slot.x, slotT = slot.y;
    topW = slot.topW;
    html.setProperty('--gkx-top-w', `${Math.round(clamp(topW, 240, 560))}px`);
    html.setProperty('--gkx-slot-l', `${Math.round(slotX)}px`);
    html.setProperty('--gkx-slot-t', `${Math.round(slotT)}px`);
    html.setProperty('--gkx-slot-s', `${B}px`);
    const colLeft = rt && rt.width > 0 ? rt.left : W - R - sw - gap - 70 * u;
    // Above flaps and gear, clear of the altitude tape on a short screen.
    const armsRight = rt && rt.bottom > row1 - gap - 56 ? colLeft - gap : colR + B;
    html.setProperty('--gkx-arms-r', `${Math.round(W - armsRight)}px`);
    html.setProperty('--gkx-arms-b', `${Math.round(H - row1 + gap)}px`);
    const sx1 = Math.min(colLeft, heli ? colR : colL) - gap;
    const ring = st.hx + st.R + 16 * u;
    const sx0 = Math.max(ring, Math.min(zW + gap, sx1 - 260 * u));
    let sy1 = H - Bm;
    if (heli && sx1 > W - R - sw - gap - Math.round(clamp(W * 0.26, 150, 260))) sy1 = H - Bm - Math.round(46 * u) - gap;   // above the pedal strip
    html.setProperty('--gkx-side-x0', `${Math.round(sx0)}px`);
    html.setProperty('--gkx-side-x1', `${Math.round(sx1)}px`);
    html.setProperty('--gkx-side-y0', `${Math.round(T + B + gap)}px`);
    html.setProperty('--gkx-side-y1', `${Math.round(sy1)}px`);
    orient();
  }

  // ---------- portrait (phones) ----------
  let autoPaused = false;
  function orient() {
    const portrait = H > W && W < 700;
    rot.classList.toggle('on', portrait && flightRef.f != null);
    if (iab && !rotSeen && rot.classList.contains('on')) { rotSeen = true; trackEvent('iab', { id: iab.id, st: 'rot' }); }
    const s = getState();
    if (!s.online && portrait && s.flying && !s.paused && !autoPaused) { autoPaused = true; input.trigger('pause'); }
    else if (!portrait && autoPaused) { autoPaused = false; if (getState().paused) input.trigger('pause'); }
  }
  // leaving the page (app switch, notification, lock) pauses the flight and lets go of every control
  function releaseAll() {
    landingPress = lastDrag = null;
    st.pid = null; stickSet(0, 0); stick.classList.remove('live');
    stick.style.left = `${st.hx}px`; stick.style.top = `${st.hy}px`;
    sl.pid = null; thr.classList.remove('live');
    pd.pid = null; pd.v = 0; pedKnob.style.transform = ''; ped.classList.remove('live');
    for (const o of Object.values(buttons)) o.release();
    input.touch.pitch = input.touch.roll = input.touch.yaw = input.touch.brake = 0; input.touch.flare = false;
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    releaseAll();
    const s = getState();
    if (!s.online && s.flying && !s.paused) input.trigger('pause');
  });
  window.addEventListener('blur', releaseAll);
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => { setTimeout(layout, 250); setTimeout(layout, 800); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
  layout();
  applyTiltSetting(safeSettings());   // (after the layout state above exists: it re-lays out when tilt is on)

  // ---------- per frame ----------
  let tutKey = '', lastCam = '', hideOn = null;
  function setAircraft(f) {
    flightRef.f = f;
    const spec = (f && f.spec) || {};
    const cat = spec.category === 'fighter' || spec.category === 'helicopter' ? spec.category : 'airliner';
    flightRef.cat = cat;
    flightRef.det = cat === 'fighter' && spec.abDetent ? spec.abDetent : null;
    flightRef.hasRev = cat === 'airliner' && !!(f && f.hasReverser !== undefined ? f.hasReverser : f && f.pp ? f.pp.hasRev : true);   // (FlightView: a root field)
    releaseAll();
    layout();
  }

  let wasPaused = false;
  // axes: stick (+ tilt), ground steering from the stick for fixed wing, pedals for the helicopter (see sample() above)
  function sample() {
    const f = flightRef.f;
    if (!f) return;
    let px = shapeAxis(st.x), py = shapeAxis(st.y);
    if (tiltOn && tilt.read(tiltOut)) { px = clamp(px + tiltOut.roll, -1, 1); py = clamp(py + tiltOut.pitch, -1, 1); }
    input.touch.roll = px;
    input.touch.pitch = py;
    if (flightRef.cat === 'helicopter') input.touch.yaw = pd.v * Math.abs(pd.v) * 0.5 + pd.v * 0.5;
    else input.touch.yaw = f.onGround ? px : 0;
  }
  // last values written to the DOM: update() only touches what changed (the lever position includes the layout's sl.top / sl.H)
  const ui = { top: NaN, fill: NaN, ab: null, rev: null, txtRev: null, txtAb: null, pct: NaN, fail: false, fs: null };
  function update(dt, f, info = {}) {
    if (f !== flightRef.f) setAircraft(f);
    if (!f) return;
    const s = getState();
    // a flight that became live behind the portrait prompt (started in portrait: orient() ran while it was loading) is
    // paused like one turned upright; it ran on at 15 simulation steps / s with nobody at the controls (air starts)
    if (!s.online && !autoPaused && s.flying && !s.paused && rot.classList.contains('on')) { autoPaused = true; input.trigger('pause'); }
    // tilt: the pose the phone is held in when the flight resumes becomes the new neutral (it may have been put down)
    if (wasPaused && !s.paused && tiltOn) tilt.calibrate();
    if (s.online && !bPause.b.dataset.online) {
      rotateText.textContent = $t('Online uçuş sürüyor. Kontroller için telefonu yan çevir.');
      bPause.b.dataset.online = 'yes';
      bPause.b.title = $t('Ana menü');
      bPause.b.setAttribute('aria-label', bPause.b.title);
      bPause.b.textContent = '☰';
    }
    wasPaused = !!s.paused;
    const nav = s.mapOpen;
    const hide = !!nav;
    if (hide !== hideOn) { hideOn = hide; root.classList.toggle('gkx-off', hide); if (hide) releaseAll(); }
    // slider readout (the lever may also move by keys, a reset or the hover hold)
    // (DOM written only on change: a still lever costs no style work)
    const rev = revCmd();
    const lever = input.state.throttle;
    const p = posOf(lever, rev);
    const top = Math.round((sl.top + (1 - p) * sl.H) * 10), fillH = Math.round(clamp(p, 0, 1) * 1000);
    if (top !== ui.top) { ui.top = top; handle.style.top = `${(top / 10).toFixed(1)}px`; }
    if (fillH !== ui.fill) { ui.fill = fillH; fill.style.height = `${(fillH / 10).toFixed(1)}%`; }
    const ab = !!(flightRef.det && lever > flightRef.det + 0.004);
    if (ab !== ui.ab) { ui.ab = ab; thr.classList.toggle('ab', ab); }
    if (rev !== ui.rev) { ui.rev = rev; thr.classList.toggle('rev', rev); }
    const pct = Math.round(lever * 100);
    if (rev !== ui.txtRev || ab !== ui.txtAb || pct !== ui.pct) {
      ui.txtRev = rev; ui.txtAb = ab; ui.pct = pct;
      const txt = rev ? 'REV' : ab ? 'AB' : `${pct}`;
      if (handle.textContent !== txt) handle.textContent = txt;
    }
    // button states
    if (flightRef.cat !== 'helicopter') {
      const g = Number.isFinite(f.gear) ? f.gear : (f.gearHandleDown ? 1 : 0);
      setState(bGear, f.gearHandleDown ? (g > 0.98 ? 'on' : 'amber') : (g > 0.02 ? 'amber' : ''));
      setSub(bGear, f.gearHandleDown ? $t('AŞAĞI') : $t('YUKARI'));
      setSub(bFlDn, String(tr(f.flapsLabel) ?? ''));
      setState(bSB, (f.speedbrake || 0) > 0.05 || (f.spoilers || 0) > 0.3 ? 'amber' : '');
      setState(bAP, f.autopilot && f.autopilot.on ? 'on' : '');
    } else setState(bHover, f.autopilot && f.autopilot.on ? 'on' : '');
    const fail = !!(f.failures && f.failures.active && f.failures.active.size);   // failures hook
    if (fail !== ui.fail) { ui.fail = fail; bEmerg.b.style.display = fail ? '' : 'none'; }
    setState(bEmerg, fail ? 'hot' : '');
    setState(bBrake, input.state.brake > 0.05 || f.parkingBrake ? 'amber' : '');
    setSub(bBrake, f.parkingBrake ? 'PARK' : '');
    const cockpit = info.view === 'cockpit';
    setState(bView, cockpit ? 'on' : '');
    const cam = shared.cameraMode || '';
    if (cam !== lastCam) { lastCam = cam; setSub(bCam, (CAMERA_NAMES[cam] || '').toLocaleUpperCase(LOCALE)); }
    const fs = !!document.fullscreenElement;
    if (bFull && fs !== ui.fs) { ui.fs = fs; bFull.b.style.display = fs ? 'none' : ''; }
    // tutorial focus: the controls named on the current tutorial card pulse
    const chips = shared.tutorialChips || '';
    if (chips !== tutKey) { tutKey = chips; highlight(chips); }
  }
  const CHIP_TARGETS = [
    [/çubuk|stick/i, () => stick], [/sürgü|slider|gaz ▲|gaz ▼|kolektif|collective/i, () => thr], [/pedal/i, () => ped],
    [/^(TAKIM|GEAR)$/, () => bGear.b], [/^FLAP ▲$/, () => bFlUp.b], [/^FLAP ▼$/, () => bFlDn.b], [/^(FREN|BRAKE)$/, () => bBrake.b],
    [/^(H\.FREN|SPDBRK)$/, () => bSB.b], [/^AP$/, () => bAP.b], [/^(ASKIDA TUT|HOVER)$/, () => bHover.b], [/^(KAMERA|CAMERA)$/, () => bCam.b], [/^(KOKPİT|COCKPIT)$/, () => bView.b],
  ];
  const glows = [];
  function highlight(chips) {
    const list = chips ? chips.split('|') : [];
    for (const [, get] of CHIP_TARGETS) get().classList.remove('flash');
    for (const g of glows.splice(0)) g.remove();
    for (const c of list) for (const [re, get] of CHIP_TARGETS) {
      if (!re.test(c) || get().classList.contains('flash')) continue;
      get().classList.add('flash'); glows.push(el('i', 'gkx-glow', get()));
    }
  }

  return {
    update,
    sample,
    layout,
    /** Smoke aircraft: show DUMAN (has), lit while the smoke is on. */
    setSmoke(has, on = false) {
      if (hasSmoke !== !!has) { hasSmoke = !!has; layout(); }
      setState(bSmoke, on ? 'on' : '');
    },
    /** Flares on this aircraft (a slot in the top-right row; the button shows in the air only). */
    setFlares(has) {
      if (hasFlares !== !!has) { hasFlares = !!has; if (!hasFlares) { bFlare.release(); flareShown = false; bFlare.b.style.display = 'none'; } layout(); }
    },
    /** Every frame from main.js: in the air, the count / refill text under the label, `low` = none left. */
    setFlareState(airborne, sub = '', low = false) {
      const show = hasFlares && !!airborne;
      if (show !== flareShown) { flareShown = show; bFlare.b.style.display = show ? '' : 'none'; if (!show) bFlare.release(); layout(); }
      if (show) { setSub(bFlare, sub); setState(bFlare, low ? 'amber' : input.touch.flare ? 'hot' : ''); }
    },
    debug() {
      return {
        active: true, W, H, phone, u, B, stick: { x: st.x, y: st.y, live: st.pid != null }, slider: { live: sl.pid != null, pos: posOf(input.state.throttle, revCmd()) },
        pedal: pd.v, tilt: { on: tiltOn, receiving: tilt.receiving }, rotate: rot.classList.contains('on'),
        rects: Object.fromEntries(['.gkx-thr', '.gkx-zone', '.gkx-ped'].map((q) => { const r = root.querySelector(q).getBoundingClientRect(); return [q, { x: r.left, y: r.top, w: r.width, h: r.height }]; })),
      };
    },
  };
}

function safeSettings() { try { return loadSettings(); } catch { return {}; } }

/** Fullscreen + landscape lock where the browser allows it (Android Chrome; not iPhone Safari or social-app webviews). */
export function enterFullscreen() {
  try {
    const d = document.documentElement;
    if (!document.fullscreenEnabled || document.fullscreenElement || !d.requestFullscreen) return;
    d.requestFullscreen({ navigationUI: 'hide' }).then(() => {
      try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch { /* ignore */ }
    }).catch(() => {});
  } catch { /* ignore */ }
}

/** Tilt steering switch (Ayarlar): asks for the sensor permission (iOS) inside the tap, then saves the setting. */
export function requestTiltSetting(on) {
  const tilt = getTilt();
  if (!on) { trackEvent('touchctl', { tilt: 0 }); return Promise.resolve('off'); }
  return tilt.request().then((r) => {
    trackEvent('touchctl', { tilt: r === 'granted' ? 1 : 0, why: r === 'granted' ? '' : r });
    return r;
  });
}

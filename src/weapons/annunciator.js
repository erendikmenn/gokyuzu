// A small stores annunciator above the gunsight. Leave the main HUD message
// channel for flight controls, navigation and aircraft warnings.
import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { LOCALE } from '../i18n/index.js';

const CSS = `
.gkw-armed .gkh-toast:not(.gkh-quality-tip),.gkw-armed .gkh-chip {
  border-radius:2px;border:1px solid #749e8a80;border-left:3px solid #87cfaf;background:#091915dd;
  box-shadow:0 2px 8px #0002;font:600 clamp(11px,calc(15px * var(--s)),16px)/1.3 var(--gk-mono);letter-spacing:.02em;
  padding:6px 12px;color:#e5f6eb}
.gkw-armed .gkh-w,.gkw-armed .gkh-terrain {border-radius:2px;border-width:1px 4px;font-family:var(--gk-mono)}
.gkw-armed .gkh-w.red {background:#2c0e0ef5;color:#ff7976;box-shadow:0 2px 8px #0003}
.gkw-armed .gkh-w.amber {background:#221b0df5;color:#ffca6c}
.gkw-armed .gkh-w small {font-family:var(--gk-sans);font-size:max(11px,calc(12px * var(--s)))}
.gkw-armed:has(.gkh-w.on,.gkh-terrain.on) .gkw-note {visibility:hidden}
.gkw-note:not([hidden]) {
  --ink:#94ffac; display:flex; align-items:center; gap:11px; pointer-events:none;
  position:absolute; left:50%; top:23%; transform:translateX(-50%); width:max-content; max-width:54%;
  padding:8px 17px; background:#081915e6; color:var(--ink); font:700 14px/1.25 var(--gk-mono);
  letter-spacing:.055em; font-variant-numeric:tabular-nums; box-shadow:0 2px 8px #00130e26;
}
.gkw-note::before,.gkw-note::after {content:'';position:absolute;inset:0 auto 0 0;width:6px;
 border:2px solid var(--ink);border-right:none}
.gkw-note::after {left:auto;right:0;transform:rotate(180deg)}
.gkw-note[data-tone="caution"] {--ink:#ffca6c;background:#201906ed}
.gkw-note[data-tone="info"] {--ink:#ace4ff}
.gkw-note strong {font:inherit;text-shadow:0 0 8px color-mix(in srgb,var(--ink) 28%,transparent)}
.gkw-note span:not(:empty) {border-left:1px solid #d8ffef50;padding-left:11px;color:#f1fff9;font:600 13px/1.35 var(--gk-sans);letter-spacing:0}
.gkw-note span:empty {display:none}
.gkw-note i {width:12px;height:12px;box-shadow:inset 0 0 0 1.5px;position:relative;flex-shrink:0}
.gkw-note i::before {content:'';position:absolute;inset:4px;background:currentColor}
.gkw-note[data-tone="caution"] i {transform:rotate(45deg)}
.gkw-note[data-tone="info"] i {border-radius:50%}
.gk-touch .gkw-note {top:29%;padding:5px 9px;gap:6px;font-size:11px;max-width:44%}
.gk-touch .gkw-note span:not(:empty) {font-size:11px;padding-left:6px}
@media(max-height:540px) {
 .gkw-armed:has(.gkw-note:not([hidden])) .gkh-toast:not(.gkh-quality-tip) {visibility:hidden}
 .gkw-note:not([hidden]) {top:29%}
}
@media(max-width:850px){.gkw-note:not([hidden]){font-size:12px;max-width:44%}}
`;
export function annunciator(hud) {
  injectCSS('gkw-note', CSS);
  hud.element.classList.add('gkw-armed');
  const strip = el('div','gkw-note',hud.element);
  strip.hidden = true;
  strip.setAttribute('role','status');
  strip.setAttribute('aria-atomic','true');
  el('i',null,strip).setAttribute('aria-hidden','true');
  const title = el('strong', null, strip), detail = el('span', null, strip);
  let left = 0;
  function show(text, sub = '', tone = 'track', duration = 1.9) {
    strip.setAttribute('data-tone',tone);
    title.textContent = text.toLocaleUpperCase(LOCALE);
    detail.textContent = sub;
    left = duration;
  }
  function update(dt, hide) {
    if (left > 0) left -= dt;
    const hidden = hide || left <= 0;
    if (strip.hidden !== hidden) strip.hidden = hidden;
  }
  return { show, update, get idle() { return left <= 0; }, reset() { left = 0; strip.hidden = true; }, dispose() { hud.element.classList.remove('gkw-armed'); strip.remove(); } };
}

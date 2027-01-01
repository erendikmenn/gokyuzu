import { Vector3 } from 'three';
import { el, fmtDec } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { returnCue } from '../avionics/return-cue.js';

// The diamond is attached to the runway. The turn cue is attached to the
// aircraft heading, so looking over a shoulder never reverses the instruction.
const CSS = `
.gkw-rtb:not([hidden]) {
  position:absolute;left:50%;top:44%;pointer-events:none;transform:translate(-50%,-50%);
  color:#75ff8e;font:700 clamp(12px,1.08vw,16px)/1.16 var(--gk-mono);letter-spacing:.025em;
  white-space:nowrap;filter:drop-shadow(0 1px 1px #001406) drop-shadow(0 0 2px #001605);
  --offset:min(23vw,240px);--size:22px
}
.gkw-rtb[data-mode="left"] {left:calc(50% - var(--offset))}
.gkw-rtb[data-mode="right"] {left:calc(50% + var(--offset))}
.gkw-rtb i {display:block;width:var(--size);height:var(--size);position:relative}
.gkw-rtb i::before,.gkw-rtb i::after {position:absolute;content:'';box-sizing:border-box}
.gkw-rtb i::before {inset:10%;transform:rotate(45deg);border:2px solid}
.gkw-rtb i::after {inset:43%;background:currentColor}
.gkw-rtb:is([data-mode="left"],[data-mode="right"]) i::before,
.gkw-rtb:is([data-mode="left"],[data-mode="right"]) i::after {
  inset:14%;border:solid currentColor;border-width:0 3px 3px 0;background:none;transform:rotate(-45deg)}
.gkw-rtb:is([data-mode="left"],[data-mode="right"]) i::after {left:-28%;right:56%}
.gkw-rtb[data-mode="left"] i {transform:rotate(180deg)}
.gkw-rtb span {position:absolute;left:calc(100% + 9px);top:50%;transform:translateY(-50%);white-space:pre}
.gkw-rtb.flip span {left:auto;right:calc(100% + 9px);text-align:right}
/* Aligned but outside the camera view: no false runway marker. */
.gkw-rtb[data-mode="ahead"] i {display:none}
.gkw-rtb[data-mode="ahead"] span {position:static;display:block;text-align:center}
/* Two dots either side of the centred ring. The needles move towards
   the correction, leaving the projected runway and the horizon clear. */
.gkw-final:not([hidden]) {position:absolute;left:50%;top:35%;transform:translate(-50%,-50%);
 width:104px;height:104px;pointer-events:none;color:#75ff8e;
 filter:drop-shadow(0 1px 1px #001406) drop-shadow(0 0 2px #001605)}
.gkw-final i {position:absolute;inset:calc(50% - 6px);border:1.5px solid;border-radius:50%}
.gkw-final i::before,.gkw-final i::after {content:'';position:absolute;width:4px;height:4px;
 top:calc(50% - 2px);left:calc(50% - 2px);border-radius:50%;
 box-shadow:-40px 0,-20px 0,20px 0,40px 0}
.gkw-final i::after {transform:rotate(90deg)}
.gkw-final b {position:absolute;background:currentColor}
.gkw-final .loc {height:28px;width:2px;top:calc(50% - 14px);left:calc(50% - 1px)}
.gkw-final .gs {width:28px;height:2px;left:calc(50% - 14px);top:calc(50% - 1px)}
@media (max-height:540px), (max-width:800px) {
 .gkw-final:not([hidden]) {top:37%;transform:translate(-50%,-50%) scale(.64)}
 .gkw-rtb:not([hidden]) {--size:16px;--offset:19vw;font-size:11px;top:46%}
 .gkw-rtb.high span {left:50%;right:auto;top:auto;bottom:calc(100% + 5px);transform:translateX(-50%);text-align:center}
 .gkw-radio:not([hidden]) ~ .gkw-rtb[data-mode="left"] {--offset:6vw}
}
`;

export function createReturnHud(hud,camera) {
  injectCSS('gkw-rtb',CSS);
  const mark = el('div','gkw-rtb',hud.element);
  el('i',null,mark);
  const label = el('span',null,mark);
  const final = el('div','gkw-final',hud.element);
  el('i',null,final);
  const loc = el('b','loc',final), gs = el('b','gs',final);
  const needle = dots => Math.round(20 * Math.max(-2.5,Math.min(2.5,dots)));
  final.hidden = true;
  const point = new Vector3();
  mark.hidden = true;
  const compact = window.matchMedia?.('(max-height:540px), (max-width:800px)');
  let mode;
  function update(view,hide,speaking) {
    const cue = !hide && returnCue(view);
    const showFinal = !!cue?.target?.final;
    if (final.hidden === showFinal) final.hidden = !showFinal;
    if (showFinal) {
      loc.style.transform = 'translateX(' + needle(cue.target.loc) + 'px)';
      gs.style.transform = 'translateY(' + needle(-cue.target.gs) + 'px)';
    }
    if (!cue) { if (!mark.hidden) mark.hidden = true; return; }
    const {base,turn,target} = cue;
    // The look-ahead point drives the heading bug. Keep the diamond on
    // the actual runway once established, even high or low on the slope.
    const pointOfInterest = showFinal ? base : target ?? base;
    camera.updateMatrixWorld();
    point.set(pointOfInterest.x,pointOfInterest.elev,pointOfInterest.z).applyMatrix4(camera.matrixWorldInverse);
    const forward = point.z < 0;
    if (forward) point.applyMatrix4(camera.projectionMatrix);
    // A runway under the radio, throttle or return button is still outside
    // the usable sight picture. Keep the turn cue until the diamond fits.
    const narrow = compact?.matches;
    const clear = narrow
      ? point.x > (speaking ? -.14 : -.6) && point.x < .55 && point.y < .37 &&
        point.y > -.32 && !(point.x > .08 && point.y < -.06)
      : Math.abs(point.x) < .76 && point.y > -.45 && point.y < (speaking ? .26 : .54);
    const visible = forward && clear;
    const degrees = Math.round(Math.abs(turn));
    const next = visible ? 'field' : degrees < 2 ? 'ahead' : turn < 0 ? 'left' : 'right';
    if (mode !== next) {
      mode = next;
      mark.setAttribute('data-mode',mode);
      mark.style.left = mark.style.top = '';
    }
    if (visible) {
      mark.style.left = (50 + point.x*50) + '%';
      mark.style.top = (50 - point.y*50) + '%';
    }
    mark.classList.toggle('flip',visible ? point.x > .18 : mode === 'right');
    // On phone-sized glass, a label above the diamond would cover the
    // glide needle. Dock it to the right of the scale until final ends.
    const dock = visible && narrow && showFinal;
    mark.classList.toggle('high',!dock && visible && narrow && point.y < -.04);
    label.style.left = dock ? 'calc(50% + 42px - ' + point.x*50 + 'vw)' : '';
    label.style.top = dock ? 'calc(50% + ' + (point.y*50-13) + 'vh)' : '';
    let detail = degrees < 2 ? fmtDec(base.distance/1000) + ' KM' : degrees + '°';
    if (visible && degrees >= 2) detail = turn < 0 ? '← ' + detail : detail + ' →';
    const name = target ? 'RWY ' + target.ident : 'RTB ' + base.icao;
    const text = name + '\n' + detail;
    if (label.textContent !== text) label.textContent = text;
    if (mark.hidden) mark.hidden = false;
  }
  return { update, dispose() { mark.remove(); final.remove(); } };
}

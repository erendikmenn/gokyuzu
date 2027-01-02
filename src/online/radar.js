import { Vector3 } from 'three';
import { shortName } from './words.js';
import { FLAG } from './protocol.js';
import { LOCK_RANGE, LOCK_COS, GUN_RANGE, TRACK_COS, opponent } from './armament.js';
import { $t } from '../i18n/index.js';
import { el } from '../ui/util.js';

export const radarStyle = `
.gko-scope{position:absolute;left:0;top:0;width:42px;height:42px;pointer-events:none;color:#ffcb85;filter:drop-shadow(0 1px 2px #001323cf)}
.gko-scope[data-ready=yes]{color:#9affdd}
.gko-scope:before{content:'';position:absolute;inset:0;--line:linear-gradient(currentColor,currentColor);
background:var(--line) left top,var(--line) right top,var(--line) left bottom,var(--line) right bottom,
var(--line) left top,var(--line) right top,var(--line) left bottom,var(--line) right bottom;
background-size:10px 2px,10px 2px,10px 2px,10px 2px,2px 10px,2px 10px,2px 10px,2px 10px;background-repeat:no-repeat}
.gko-scope[data-track=yes]:after{content:'';position:absolute;inset:-7px;border:1px solid;border-radius:100%;border-top-color:transparent;border-bottom-color:transparent}
.gko-scope[data-edge=yes]:before{clip-path:polygon(50% 0,82% 76%,50% 60%,18% 76%);transform:rotate(var(--turn));background:currentColor}
.gko-scope[data-edge=yes]:after{display:none}
.gko-id{position:absolute;bottom:calc(100% + 4px);left:calc(100% + 18px);min-width:86px;white-space:nowrap;text-shadow:0 1px 2px #03131d,0 0 4px #03131d}
.gko-id:before{content:'';position:absolute;right:100%;top:calc(100% - 1px);width:25px;transform-origin:right center;transform:rotate(-42deg);border-top:1px solid currentColor}
.gko-id b{font:800 14px var(--gk-sans);letter-spacing:.4px;color:#fff}
.gko-id span{font:600 12px var(--gk-mono);margin-left:9px}
.gko-id i{height:3px;display:block;margin-top:4px;background:#06142399;border-top:1px solid currentColor}
.gko-id i:after{content:'';display:block;height:100%;background:currentColor;transform-origin:left;transform:scaleX(var(--life,1));transition:transform .15s}
.gko-id small{position:absolute;top:calc(100% + 4px);left:0;font:700 10px var(--gk-mono);letter-spacing:1px}
.gko-scope[data-flip=yes] .gko-id{left:auto;right:calc(100% + 18px)}
.gko-scope[data-flip=yes] .gko-id:before{left:100%;right:auto;transform-origin:left;transform:rotate(42deg)}
.gko-scope[data-low=yes] .gko-id{bottom:auto;top:calc(100% + 8px)}
.gko-scope[data-low=yes] .gko-id:before{display:none}
.gko-alert{position:absolute;top:26%;left:50%;transform:translateX(-50%);padding:6px 26px;white-space:nowrap;background:linear-gradient(90deg,transparent,#170d0bd9 17%,#170d0bd9 83%,transparent);color:#ffca74;font:750 13px var(--gk-mono);letter-spacing:1px;text-shadow:0 1px 3px #000;pointer-events:none}
.gko-alert[data-danger=yes]{color:#fff;background:linear-gradient(90deg,transparent,#ad2018ed 18%,#ad2018ed 82%,transparent)}
.gko-alert[data-safe=yes]{color:#afffe3;background:linear-gradient(90deg,transparent,#061926db 17%,#061926db 83%,transparent)}
.gko-loss{position:absolute;inset:0;background:linear-gradient(0deg,#030910ed,transparent 32%),linear-gradient(180deg,#03091072,transparent 22%);color:white;pointer-events:none;text-shadow:0 2px 8px #0007;--edge:5vw}
.gko-loss strong,.gko-loss span,.gko-loss b,.gko-loss em{position:absolute;left:var(--edge);bottom:7vh;font:800 clamp(26px,3.5vw,54px)/1 var(--gk-sans);letter-spacing:-.04em}
.gko-loss em{bottom:calc(7vh + clamp(26px,3.5vw,54px) + 9px);font:700 12px var(--gk-mono);color:#ffa272;letter-spacing:.22em}
.gko-loss span{bottom:3.4vh;letter-spacing:.08em;color:#dbe6eb;font:600 12px var(--gk-mono)}
.gko-loss b{left:auto;right:var(--edge);bottom:5vh;font:600 13px var(--gk-mono);letter-spacing:.04em;padding-bottom:9px;border-bottom:2px solid #ffffff35}
.gko-loss b:after{content:'';position:absolute;bottom:-2px;left:0;right:0;border-bottom:2px solid #ffad7c;transform-origin:left;animation:gko-time 5s linear both}
@keyframes gko-time{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media(prefers-reduced-motion:no-preference){.gko-loss:not([hidden]){animation:gko-in .45s ease-out}@keyframes gko-in{from{opacity:0;transform:translateY(10px)}}}
@media(max-height:550px){.gko-loss strong{bottom:10vh}.gko-loss em{bottom:calc(10vh + 36px)}.gko-loss span,.gko-loss b,.gko-alert{font-size:11px}.gko-scope{width:32px;height:32px}.gko-id b,.gko-id span{font-size:11px}}
`;
const busy = FLAG.ground | FLAG.crashed | FLAG.away;
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export function createRadar({ client, state, root, self, others, camera, canvas, aim, can, loaded, say }) {
  const scope = el('div', 'gko-scope', root);
  const nose = new Vector3(), pos = new Vector3(), local = new Vector3();
  const id = el('div', 'gko-id', scope), model = el('b', '', id), range = el('span', '', id);
  const hp = el('i', '', id), cue = el('small', '', id);
  scope.hidden = true;
  let cursor = null, target = null, ready = false;
  const valid = (me, o) => o?.seen && opponent(me, o.player) && o.player.hp > 0 && !o.player.runway && !o.player.protectedMs &&
    !(o.track.newest.flags & busy) && o.d >= 3;
  function point(o, w, h) {
    pos.copy(o.pose.pos).project(camera);
    o.rx = (pos.x + 1) * w / 2;
    o.ry = (1 - pos.y) * h / 2;
    return pos.z > -1 && pos.z < 1;
  }
  function under(x, y, radius) {
    let best = null;
    for (const o of others.values()) {
      if (!valid(self(), o) || !point(o, canvas.clientWidth, canvas.clientHeight)) continue;
      let distance = Math.hypot(x - o.rx, y - o.ry);
      if (o.up && Math.abs(x - o.x) < o.w / 2 && Math.abs(y - o.y + (o.lift || 0) + 9) < 13) distance = 0;
      if (distance < radius) { best = o; radius = distance; }
    }
    return best;
  }
  function select(o) {
    if (o && self().mark !== o.player.slot) client.mark(o.player.slot);
    else if (self().mark != null) client.mark(null);
    else say($t('İmleci rakibin üzerine getir'));
  }
  function move(e) {
    if (e.pointerType !== 'touch') cursor = { x: e.clientX, y: e.clientY };
  }
  function click(e) {
    if (!can() || e.button || e.target?.closest?.('button,input,dialog,.gkh-map,.gko-panel,.gkx')) return;
    const o = under(e.clientX, e.clientY, e.pointerType === 'touch' ? 42 : 26);
    if (o) { e.preventDefault(); e.stopImmediatePropagation(); select(o); }
  }
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerdown', click, true);
  function toggle() {
    if (!can()) return;
    const o = cursor && under(cursor.x, cursor.y, 42);
    select(o || target || under(canvas.clientWidth / 2, canvas.clientHeight / 2, 100));
  }
  function update(active, t) {
    const previous = target;
    scope.hidden = aim.hidden = true;
    target = null; ready = false;
    if (!active) { if (previous) delete previous.tag.dataset.focus; return; }
    const f = state.view, me = self(), w = canvas.clientWidth, h = canvas.clientHeight;
    nose.set(0, 0, -1).applyQuaternion(f.quaternion);
    pos.copy(f.position).addScaledVector(nose, 1000).project(camera);
    aim.hidden = pos.z > 1 || pos.z < -1 || Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1;
    aim.style.transform = 'translate(' + ((pos.x + 1) * w / 2).toFixed(1) + 'px,' + ((1 - pos.y) * h / 2).toFixed(1) + 'px) translate(-50%,-50%)';
    let best = LOCK_COS;
    for (const o of others.values()) {
      const marked = me.mark === o.player.slot;
      if (o.tag.dataset.selected !== (marked ? 'yes' : 'no')) o.tag.dataset.selected = marked ? 'yes' : 'no';
      if (!valid(me, o)) continue;
      const cos = pos.subVectors(o.pose.pos, f.position).dot(nose) / o.d;
      o.cos = cos;
      if (marked || (me.mark == null && o.d <= LOCK_RANGE && cos >= best)) { best = cos; target = o; }
    }
    const manual = me.mark != null;
    ready = !!target && target.d <= LOCK_RANGE && target.cos >= (manual ? TRACK_COS : LOCK_COS);
    aim.dataset.lock = scope.dataset.ready = ready ? 'yes' : 'no';
    if (target !== previous && previous) delete previous.tag.dataset.focus;
    if (!target) return;
    if (previous !== target) target.tag.dataset.focus = 'yes';
    scope.dataset.track = manual ? 'yes' : 'no';
    scope.hidden = false;
    const { player, d, cos } = target;
    const front = point(target, w, h);
    let x = target.rx, y = target.ry, angle = 0;
    const edge = !front || x < 30 || x > w - 30 || y < 32 || y > h - 32;
    if (edge) {
      local.copy(target.pose.pos).applyMatrix4(camera.matrixWorldInverse);
      angle = Math.atan2(local.x, local.y || -1e-6);
      x = w * (.5 + .32 * Math.sin(angle)); y = h * (.5 - .31 * Math.cos(angle));
    }
    scope.dataset.edge = edge ? 'yes' : 'no';
    scope.dataset.flip = x > w - 200 ? 'yes' : 'no';
    scope.dataset.low = y < 94 ? 'yes' : 'no';
    scope.style.setProperty('--turn', angle + 'rad');
    scope.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
    const gun = d <= GUN_RANGE && (1 - cos * cos) * d * d <= (12 + .012 * d) ** 2;
    const label = d > LOCK_RANGE ? $t('MENZİL DIŞI') : !ready ? $t('HEDEFE DÖN') :
      !loaded(t) ? '' : manual ? (gun ? $t('TOP + FÜZE') : $t('FÜZE HAZIR')) : '';
    set(cue, label);
    set(model, shortName(player.aircraft));
    set(range, d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');
    hp.style.setProperty('--life', player.hp / 100);
    scope.setAttribute('aria-label', player.name + ' ' + range.textContent + ' ' + label);
  }
  return { update, toggle, fire() {
    update(can(), performance.now());
    return ready ? target.player.slot : null;
  }, dispose() {
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerdown', click, true);
  } };
}

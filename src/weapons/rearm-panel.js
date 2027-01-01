import { $t } from '../i18n/index.js';
import { setReturnCue } from '../avionics/return-cue.js';
import { shared } from '../ui/shared.js';
import { el, fmtDec } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { openLoadout } from '../ui/loadout.js';
import { activeMap } from '../maps/index.js';
import { airframe } from './loaded-spec.js';
import { readLoad, writeLoad } from './carry.js';
import { atBase, findBase, rearmService, LOAD_SECONDS } from './rearm.js';
import { chooseLoad, setupMenu, showCall } from './rearm-menu.js';
import { exchange } from './rearm-calls.js';
import { createReturnHud } from './return-hud.js';
import { rearmRadio } from './rearm-radio.js';

const CSS = `
.gkw button[hidden] {display:none}
.gkw .gkw-base {order:-1;color:var(--gk-teal);background:#47e6d41c;box-shadow:inset 0 0 0 1px #4cf7db45}
.gkw-base span {white-space:pre-line}
.gk-touch .gkw-base span {white-space:normal;max-width:74px;line-height:1.24}
.gkw-radio:not([hidden]) {--signal:#9af9b2; position:absolute;left:50%;top:19%;transform:translateX(-50%);
 width:max-content;max-width:min(470px,51vw);padding:10px 15px;pointer-events:none;
 color:#f4fff6;background:#071614ed;border:1px solid #69948094;
 box-shadow:0 3px 14px #020f1426;font:600 14px/1.35 var(--gk-sans);text-wrap:pretty}
.gkw-radio[data-dir="RX"] {--signal:#99e3ff;background:#07191fed}
.gkw-radio header {display:flex;align-items:center;gap:10px;color:var(--signal);font:700 12px var(--gk-mono);letter-spacing:.05em;margin-bottom:6px}
.gkw-radio header b {font:inherit;color:#071611;background:var(--signal);padding:2px 5px}
.gkw-radio header i {margin-left:auto;width:16px;height:13px;background:currentColor;clip-path:polygon(0 75%,15% 75%,15% 100%,28% 100%,28% 50%,43% 50%,43% 100%,57% 100%,57% 25%,72% 25%,72% 100%,85% 100%,85% 0,100% 0,100% 100%,0 100%)}
.gkw-radio small:not(:empty) {display:block;border-top:1px solid #87d4b340;padding-top:6px;margin-top:7px;color:var(--signal);
 font:600 12px/1.35 var(--gk-mono);white-space:normal}
@media(max-height:540px), (max-width:800px) {
 .gkw-radio:not([hidden]) {top:30%;left:10px;transform:none;font-size:11px;max-width:36vw;padding:6px 8px}
 .gkw-radio header {margin-bottom:3px;font-size:10px;gap:6px}
 .gkw-radio small:not(:empty){font-size:10px;padding-top:3px;margin-top:3px}
}
@media (orientation:landscape) and (max-height:440px) {
 .gk-touch .gkw-radio:not([hidden]):has(small:not(:empty)) {
   top:auto;bottom:calc(var(--gkx-arms-b) + 55px);max-width:42vw;line-height:1.23;
 }
}
@media(max-width:490px) {
 .gkw-radio:not([hidden]) {max-width:78vw;left:50%;top:22%;transform:translateX(-50%)}
}
`;

export function rearmPanel({ state, camera, hud, bar, audio, blocked, deliver, announce }) {
  injectCSS('gkw-rearm', CSS);
  setupMenu();
  const button = el('button', 'gkw-base', bar), title = el('span', null, button);
  button.hidden = true;
  button.type = 'button';
  button.setAttribute('aria-keyshortcuts', 'F9');
  button.addEventListener('mousedown', e => e.preventDefault());
  el('kbd', null, button, 'F9');
  const speech = el('div', 'gkw-radio', hud.element);
  const header = el('header', null, speech), dir = el('b',null,header), speaker = el('strong', null, header);
  el('i',null,header).setAttribute('aria-hidden','true');
  const line = el('span', null, speech), list = el('small', null, speech);
  speech.hidden = true;
  speech.setAttribute('role', 'status');
  speech.setAttribute('aria-atomic','true');
  const radio = rearmRadio(audio, turn => {
    const pilot = turn.role === 'Pilot';
    dir.textContent = pilot ? 'TX' : 'RX';
    speech.setAttribute('data-dir',dir.textContent);
    const station = turn.field + (turn.tower ? ' TWR' : '');
    speaker.textContent = pilot ? 'FALCON 1  →  ' + station : station + '  →  FALCON 1';
    if (turn.role === 'Tower') service.order.approach.cleared = true;
    return showCall(line,list,turn);
  });
  const steering = createReturnHud(hud,camera);
  let pending, dialog;
  function notify(event, order, view) {
    if (event === 'unavailable') return announce(order.base.icao + ' TWR',
      $t('İniş için uygun pist bulunamadı.'), 'caution', 5);
    const parked = event === 'request' && view.onGround && atBase(order.base, view.position);
    // A parked pilot can request service and start loading in the same frame.
    // Let both speakers finish before announcing the latest service state.
    radio.play(exchange(event,order,parked,state.stores), event === 'loading' || event === 'loaded');
  }
  const service = rearmService({ world:state.world, map:activeMap(), deliver, notify,
    markBase(base,cue) {
      state.navMap.setReturnBase(base);
      setReturnCue(state.view,cue);
    } });
  const km = m => fmtDec(m/1000) + ' km';
  async function open() {
    if (pending || service.order?.delivering || blocked() || (!state.stores.canRearm && !service.order)) return;
    const abort = pending = new AbortController();
    const s = state.stores, original = writeLoad(s.load), current = readLoad(s.aircraft, s.id) ? s.id : original;
    let text = service.order?.text || current, same = service.order?.same ?? true, action, list, base;
    radio.prepare();
    // Freeze the solo sim while the pilot reads the request and edits stations.
    shared.modalOpen = (shared.modalOpen || 0) + 1;
    state.paused = true;
    audio.setPaused?.(true, 'rearm');
    try {
      base = service.order?.base;
      if (!base) {
        const map = activeMap();
        if (map?.id === 'world') {
          const box = dialog = el('dialog','gkw-dialog lookup',document.body);
          const message = el('h2',null,box,$t('En yakın askerî üs aranıyor…'));
          message.tabIndex = -1;
          message.autofocus = true;
          box.addEventListener('keydown',e=>e.stopPropagation());
          box.addEventListener('cancel',()=>abort.abort());
          el('button',null,box,$t('Vazgeç')).addEventListener('click',()=>abort.abort());
          box.showModal();
        }
        try { base = await findBase(state.world.runways, state.view.position, map, abort.signal, state.view.onGround); }
        finally { dialog?.close(); dialog?.remove(); dialog = null; }
        if (abort.signal.aborted) return;
      }
      if (!base) return announce($t('Mühimmat ikmali'), $t('Bu haritada ikmal yapabilen askerî üs bulunamadı.'), 'caution',4.5);
      while (!abort.signal.aborted) {
        dialog = el('dialog','gkw-dialog',document.body);
        try {
          ({ action, text, same, list } = await chooseLoad({ box:dialog, base, aircraft:s.aircraft,
            spec:airframe(state.def.spec), original:current, text, same, changing:!!service.order }));
        } finally { dialog.remove(); dialog = null; }
        if (action !== 'custom') break;
        const chosen = await openLoadout({ aircraft:{id:s.aircraft,name:state.def.name || s.aircraft.toUpperCase()},
          spec:airframe(state.def.spec), text, rearm:true });
        if (chosen) { text = chosen; same = writeLoad(readLoad(s.aircraft,text)) === original; }
      }
    } catch (e) {
      if (!abort.signal.aborted) { console.warn('[rearm]',e); announce($t('Mühimmat ikmali'), $t('Üs bilgisi alınamadı. Tekrar dene.'), 'caution',3.5); }
      return;
    } finally {
      shared.modalOpen--;
      pending = null;
      state.paused = false;
      audio.setPaused?.(false, 'rearm');
    }
    if (abort.signal.aborted || blocked()) return;
    if (action === 'send') service.request(base,text,list,same,state.view);
    if (action === 'cancel') service.cancel();
  }
  button.addEventListener('click',open);
  function update(dt, hide) {
    if (radio.active && (state.view.crashed || state.leaving)) radio.stop();
    service.update(dt,state.view,!radio.active && !blocked());
    // Touchdown or a replacement grid can invalidate a pending reply.
    if (radio.tower && !service.order?.approach?.end) radio.stop();
    radio.update(dt);
    steering.update(state.view,hide,radio.active);
    if (speech.hidden !== (hide || !radio.active)) speech.hidden = hide || !radio.active;
    const o = service.order;
    const showButton = state.stores.canRearm || !!o;
    if (button.hidden === showButton) button.hidden = !showButton;
    if (button.hidden) return;
    const label = !o ? $t('ÜSSE DÖN') : o.phase === 'loading' ? $t('Yükleniyor') + ' ' + Math.ceil(LOAD_SECONDS-o.timer) + ' s' :
      o.phase === 'stop' ? $t('İkmal için dur') : o.base.icao + '  ' + String(o.course).padStart(3,'0') + '° · ' + km(o.distance);
    if (title.textContent !== label) title.textContent=label;
  }
  function reset() {
    pending?.abort(); dialog?.close(); service.cancel(true); radio.stop();
    steering.update(state.view,true);
    speech.hidden = true;
  }
  return { open, update, reset, get speaking() { return radio.active; }, get order() { return service.order; }, dispose() { reset(); steering.dispose(); speech.remove(); button.remove(); } };
}

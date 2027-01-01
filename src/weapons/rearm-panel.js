import { $t } from '../i18n/index.js';
import { shared } from '../ui/shared.js';
import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { openLoadout } from '../ui/loadout.js';
import { activeMap } from '../maps/index.js';
import { airframe } from './loaded-spec.js';
import { readLoad, writeLoad } from './carry.js';
import { atBase, findBase, manifest, summary, rearmService, LOAD_SECONDS } from './rearm.js';
import { rearmRadio, requestLine } from './rearm-radio.js';

const CSS = `
.gkw button[hidden] {display:none}
.gkw .gkw-base {color:var(--gk-teal);background:#47e6d41c;box-shadow:inset 0 0 0 1px #4cf7db45}
.gkw-base span {white-space:pre-line}
.gkw-radio {position:absolute;left:50%;top:22%;transform:translateX(-50%);pointer-events:none;
 width:max-content;max-width:min(510px,60vw);padding:9px 14px;border-radius:9px;
 background:#06101ee6;box-shadow:inset 3px 0 #54e7cf;font:600 14px/1.42 var(--gk-sans);color:white;white-space:pre-line}
.gkw-radio strong{display:block;color:var(--gk-teal);font:700 12px var(--gk-mono);margin-bottom:3px}
.gk-touch .gkw-radio {top:29%;font-size:11px;max-width:48vw}
.gkw-dialog {box-sizing:border-box; width:min(500px,94vw);max-height:94dvh;padding:22px;border:1px solid #ffffff30;
 border-radius:18px;background:#0c1623;color:#ecf5ff;font:500 15px/1.4 var(--gk-sans);box-shadow:0 22px 90px #0007}
.gkw-dialog::backdrop{background:#06101cb5}
.gkw-dialog h2{font-size:21px;margin:0 0 14px}
.gkw-dialog h3{font-size:16px;margin:2px 0}
.gkw-dialog p{margin:5px 0;color:#afc3d9;font-size:14px}
.gkw-dialog .gkw-code{font:700 13px var(--gk-mono);color:#64e6ce}
.gkw-dialog .gkw-list{padding:12px;background:#17293a;border-radius:8px;margin:14px 0;line-height:1.6;font-size:14px}
.gkw-dialog button{font:600 14px var(--gk-sans);min-height:43px;cursor:pointer;border-radius:9px;
 color:#e8f4ff;background:#ffffff0c;border:1px solid #ffffff25;padding:8px 12px}
.gkw-dialog button:focus-visible{outline:2px solid #fff}
.gkw-dialog button:hover{border-color:#64e6ce}
.gkw-dialog button[aria-pressed=true]{border-color:#55ebd6;color:#70f2df;background:#54e7cf20}
.gkw-dialog .choices,.gkw-dialog .actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}
.gkw-dialog .choices button{flex:1}
.gkw-dialog .actions{justify-content:flex-end}
.gkw-dialog .send{background:#60e5ce;color:#042420}
.gkw-dialog .cancel{color:#ffb387;margin-right:auto}
@media(max-height:465px){.gkw-dialog{padding:12px 16px}.gkw-dialog h2{font-size:17px;margin-bottom:4px}
.gkw-dialog .gkw-list,.gkw-dialog .choices,.gkw-dialog .actions{margin:7px 0}.gkw-dialog .gkw-list{padding:7px 10px}}
`;

export function rearmPanel({ state, hud, bar, audio, blocked, deliver }) {
  injectCSS('gkw-rearm', CSS);
  const button = el('button', 'gkw-base', bar), title = el('span', null, button);
  button.hidden = true;
  button.type = 'button';
  button.setAttribute('aria-keyshortcuts', 'F9');
  button.addEventListener('mousedown', e => e.preventDefault());
  el('kbd', null, button, 'F9');
  const speech = el('div', 'gkw-radio', hud.element), speaker = el('strong', null, speech), line = el('span', null, speech);
  speech.hidden = true;
  speech.setAttribute('role', 'status');
  const radio = rearmRadio(audio);
  let time = 0, next, pending, dialog, groundCall = false;
  function say(who, text, duration) {
    speaker.textContent = who;
    line.textContent = text;
    time = duration;
  }
  function notify(event, order, view) {
    next = null;
    const field = order.base.icao, list = summary(order.list);
    if (event === 'request') {
      const onSite = groundCall = view.onGround && atBase(order.base, view.position);
      const msg = onSite ? $t('Yerdeyim, mühimmat ikmali istiyorum.') : $t('Mühimmatım bitti. Üsse dönüyorum.');
      say('FALCON 1 → ' + field, msg + '\n' + (order.same ? $t('Önceki yükün aynısı') : $t('İstenen mühimmat')) + ' · ' + list, 6);
      radio.play(onSite ? 'parked' : 'empty', requestLine(order), ...(onSite ? [] : ['copy']));
      if (!onSite) next = () => say(field + ' → FALCON 1', $t('Anlaşıldı. İnişten sonra tamamen dur. Yükün hazır olacak.'), 4.5);
    } else {
      // A parked pilot can be served immediately. Let the request finish instead of
      // replacing its first syllable with the loading acknowledgement.
      if (event === 'loading' && groundCall && time > 0) { groundCall = false; return; }
      groundCall = false;
      const messages = { loading:$t('Konumunu koru. Mühimmat yükleniyor.'), loaded:$t('İkmal tamamlandı. Kalkışa hazırsın.'),
        cancel:$t('İkmal talebi iptal edildi.'), failed:$t('Yük takılamadı. Yerde durup tekrar dene.') };
      say(field + ' → FALCON 1', messages[event] + (event === 'loaded' ? '\n' + list : ''), 4);
      if (event !== 'failed') radio.play(event);
    }
  }
  const service = rearmService({ world:state.world, map:activeMap(), deliver, notify });
  const km = m => (m/1000).toFixed(1) + ' km';
  function choose(base, same, list) {
    const box = dialog = el('dialog','gkw-dialog',document.body);
    box.setAttribute('aria-labelledby','gkw-title');
    el('h2',null,box,$t('Mühimmat ikmali')).id = 'gkw-title';
    el('div','gkw-code',box,base.icao + '  ·  ' + km(base.distance) + '  ·  ' + $t('Pist') + ' ' + base.id);
    el('h3',null,box,base.name);
    el('p',null,box,$t('Bu üsse inip tamamen dur. Yer ekibi seçtiğin yükü takacak.'));
    const choices = el('div','choices',box);
    const btn = (parent,cls,text,action) => {
      const b = el('button',cls,parent,text);
      b.type = 'button';
      b.addEventListener('click',()=>box.close(action));
      return b;
    };
    const previous = btn(choices,'same',$t('Önceki yükün aynısı'),'same');
    previous.setAttribute('aria-pressed', String(same));
    btn(choices,'custom',$t('Yeni yük seç'),'custom').setAttribute('aria-pressed',String(!same));
    el('div','gkw-list',box,summary(list));
    const actions = el('div','actions',box);
    if (service.order) btn(actions,'cancel',$t('Talebi iptal et'),'cancel');
    btn(actions,'back',$t('Kapat'),'close');
    btn(actions,'send',service.order ? $t('Talebi güncelle') : $t('Talep gönder'),'send');
    box.addEventListener('keydown',e=>e.stopPropagation());
    return new Promise(resolve=>{
      box.addEventListener('close',()=>{ box.remove();dialog=null;resolve(box.returnValue); },{once:true});
      box.showModal();
    });
  }
  async function open() {
    if (pending || blocked() || state.stores.selected) return;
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
          const box = dialog = el('dialog','gkw-dialog',document.body);
          el('h2',null,box,$t('En yakın askerî üs aranıyor…'));
          box.addEventListener('keydown',e=>e.stopPropagation());
          box.addEventListener('cancel',()=>abort.abort());
          el('button',null,box,$t('Vazgeç')).addEventListener('click',()=>abort.abort());
          box.showModal();
        }
        try { base = await findBase(state.world.runways, state.view.position, map, abort.signal); }
        finally { dialog?.close(); dialog?.remove(); dialog = null; }
        if (abort.signal.aborted) return;
      }
      if (!base) return hud.showMessage($t('Bu haritada ikmal yapabilen askerî üs bulunamadı.'),4500);
      while (!abort.signal.aborted) {
        list = manifest(s.aircraft,readLoad(s.aircraft,text));
        action = await choose(base,same,list);
        if (action === 'same') { text = current; same = true; continue; }
        if (action !== 'custom') break;
        const chosen = await openLoadout({ aircraft:{id:s.aircraft,name:state.def.name || s.aircraft.toUpperCase()},
          spec:airframe(state.def.spec), text, rearm:true });
        if (chosen) { text = chosen; same = writeLoad(readLoad(s.aircraft,text)) === original; }
      }
    } catch (e) {
      if (!abort.signal.aborted) { console.warn('[rearm]',e); hud.showMessage($t('Üs bilgisi alınamadı. Tekrar dene.'),3500); }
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
    service.update(dt,state.view);
    if (time > 0 && (time -= dt) <= 0 && next) { const call = next; next = null; call(); }
    if (speech.hidden !== (hide || time <= 0)) speech.hidden = hide || time <= 0;
    const o = service.order;
    if (button.hidden !== !!state.stores.selected) button.hidden = !!state.stores.selected;
    if (button.hidden) return;
    const label = !o ? $t('ÜSSE DÖN') : o.phase === 'loading' ? $t('Yükleniyor') + ' ' + Math.ceil(LOAD_SECONDS-o.timer) + ' s' :
      o.phase === 'stop' ? $t('İkmal için dur') : o.base.icao + '  ' + String(o.course).padStart(3,'0') + '° · ' + km(o.distance);
    if (title.textContent !== label) title.textContent=label;
  }
  function reset() {
    pending?.abort(); dialog?.close(); service.cancel(true); radio.stop();
    time = 0; next = null; speech.hidden = true;
  }
  return { open, update, reset, get order() { return service.order; }, dispose() { reset(); speech.remove(); button.remove(); } };
}

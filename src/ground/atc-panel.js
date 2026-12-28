import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';

const CSS=`
.gk-apron .gk-atc { margin-top:8px; padding:8px; border-radius:8px; background:#031022b8; border:1px solid #91cbef30; }
.gk-apron .gk-atc header { font-size:10px; letter-spacing:.04em; }
.gk-apron .gk-atc p { margin:4px 0 0; font-weight:550; font-size:12px; line-height:1.35; color:#edf4fc; }
.gk-apron .gk-atc .channel { color:#adc5dc; }
.gk-apron .gk-atc .air { color:#ffce87; }
.gk-apron .gk-atc button { margin-top:7px; width:100%; padding:7px 4px; color:#a0fbeb; border-color:#62ded2a8; border-radius:7px; }
.gk-apron .gk-atc button:disabled { color:#b4cbdb; border-color:#a3c4d72b; cursor:default; }
.gk-apron article:has(.gk-atc:not([hidden])) { max-height:calc(100dvh - 150px); overflow-y:auto; }
`;
const write=(e,s)=>{if(e.textContent!==s)e.textContent=s;};

export function createATCStrip(card,act) {
  injectCSS('ground-atc',CSS);
  const box=el('div','gk-atc',card);
  box.hidden=true;
  box.title='Oyun için sadeleştirilmiş yer ve kule konuşmaları';
  const head=el('header','',box),role=el('span','',head);
  const channel=el('span','channel',head);
  const text=el('p','',box);
  text.lang='en';
  text.setAttribute('aria-live','polite');
  const send=el('button','',box);
  send.type='button';
  send.addEventListener('click',e=>{
    e.stopPropagation();send.blur();
    if(!send.disabled && !send.hidden)act(send.dataset.op);
  });
  function update(t){
    const a=t.atc;
    box.hidden=!a;
    if(!a)return false;
    const {stage}=a;
    write(channel,a.cleared?'Teyit edildi':'ATC · Oyun');
    const pilot=stage==='calling'||stage==='reading'||a.cleared;
    const caption=stage==='standby'?'Ground crew on interphone.':
      stage==='idle'||stage==='calling'?a.request:pilot?a.readback:a.instruction;
    write(role,pilot?'PILOT':stage==='idle'?'PILOT → '+a.role.toUpperCase():a.role.toUpperCase());
    role.className=pilot?'':'air';
    write(text,caption);
    send.hidden=a.cleared;
    send.disabled=stage!=='idle' && stage!=='reply';
    send.dataset.op=stage==='reply'?'atc-readback':'atc';
    write(send,stage==='idle'?a.action:stage==='reply'?'İzni tekrar et':stage==='reading'?'Teyit iletiliyor…':
      stage==='standby'?'Yer ekibi konuşuyor…':stage==='calling'?'Çağrı iletiliyor…':'İzin dinleniyor…');
    return !a.cleared;
  }
  return {update};
}

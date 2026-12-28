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
.gk-apron article:has(.gk-atc:not([hidden]),.gk-flight-atc:not([hidden])) { max-height:calc(100dvh - 150px); overflow-y:auto; }
.gk-flight-atc { position:absolute; top:calc(112px * var(--ps,1)); left:50%; transform:translateX(-50%);
  box-sizing:border-box; width:max-content; max-width:min(520px,70vw); padding:8px 13px; border-radius:9px;
  background:#061629e8; color:#f0f6ff; text-align:center; font:600 13px/1.4 var(--gk-sans); pointer-events:none; }
.gk-flight-atc b { color:#ffce87; margin-right:8px; font:700 11px var(--gk-mono); }
.gk-flight-atc small { display:block; color:#a8f4e3; margin-top:2px; font-size:12px; }
.gk-apron .gk-flight-atc { position:static; transform:none; width:100%; margin-top:6px; padding:6px;
  font-size:11px; line-height:1.3; text-align:left; }
.gk-apron .gk-flight-atc small { font:600 11px/1.3 var(--gk-sans); }
.gk-flight-atc[hidden],body:has(.gkn.open) .gk-flight-atc { display:none!important; }
@media(max-height:520px) { .gk-flight-atc { top:54px; font-size:11px; padding:5px 8px; } }
`;
const write=(e,s)=>{if(e.textContent!==s)e.textContent=s;};

// Share one status region between the flight HUD and the open taxi panel.
export function flightCaption() {
  const box=el('div','gk-flight-atc');
  box.hidden=true;
  box.setAttribute('role','status');
  const role=el('b','',box),line=el('span','',box),hint=el('small','',box);
  line.lang='en';
  hint.lang='tr';
  function show(row){
    box.hidden=!row;
    if(!row)return;
    write(role,row.role.toUpperCase());
    write(line,row.line);
    write(hint,row.hint);
  }
  return {box,show};
}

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
    write(channel,a.cleared?'Teyit edildi':stage==='reply'?'Teyit bekliyor':stage==='idle'?'Çağrı hazır':'Bekle');
    const station=a.role==='Tower'?'KULE':'YER';
    const pilot=stage==='calling'||stage==='reading'||a.cleared;
    const caption=stage==='standby'?'Ground crew on interphone.':
      stage==='idle'||stage==='calling'?a.request:pilot?a.readback:a.instruction;
    write(role,pilot?'PİLOT':stage==='idle'?'PİLOT → '+station:stage==='standby'?'YER EKİBİ':station);
    role.className=pilot?'':'air';
    write(text,caption);
    send.hidden=a.cleared;
    send.disabled=stage!=='idle' && stage!=='reply';
    send.dataset.op=stage==='reply'?'atc-readback':'atc';
    write(send,a.cleared?'':stage==='idle'?a.action:stage==='reply'?'İzni tekrar et':stage==='reading'?'Teyit iletiliyor…':
      stage==='standby'?'Yer ekibi konuşuyor…':stage==='calling'?'Çağrı iletiliyor…':'İzin dinleniyor…');
    return !a.cleared;
  }
  return {update};
}

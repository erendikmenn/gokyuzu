import { el } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { $t, LANG } from '../i18n/index.js';

export const ATC_KEY='F9';
// Keep the gear and route cues in the same space when the call times out.
const guidance=':has(.gk-flight-atc.on,.gka-cue.on,.gka-app.on,.gka-btn.on)';
const CSS=`
.gk-apron .gk-atc { margin-top:8px; padding:8px; border-radius:8px; background:#031022b8; border:1px solid #91cbef30; }
.gk-apron .gk-atc header { font-size:10px; letter-spacing:.04em; }
.gk-apron .gk-atc p { margin:4px 0 0; font-weight:550; font-size:12px; line-height:1.35; color:#edf4fc; }
.gk-apron .gk-atc .channel { color:#adc5dc; }
.gk-apron .gk-atc .air { color:#ffce87; }
.gk-apron .gk-atc button { margin-top:7px; width:100%; padding:7px 4px; color:#a0fbeb; border-color:#62ded2a8; border-radius:7px; }
.gk-apron .gk-atc button:disabled { color:#b4cbdb; border-color:#a3c4d72b; cursor:default; }
.gk-apron .gk-atc kbd { display:inline-block; margin-left:5px; padding:0 3px; font:700 11px/1.25 var(--gk-mono);
  border:1px solid #a0fbeb80; border-radius:4px; }
html.gk-touch .gk-apron .gk-atc kbd { display:none; }
.gk-flight-atc { position:absolute; top:calc(112px * var(--ps,1)); left:50%; transform:translateX(-50%);
  box-sizing:border-box; width:max-content; max-width:min(520px,70vw); padding:8px 13px; border-radius:9px;
  background:#061629e8; color:#f0f6ff; text-align:center; font:600 13px/1.4 var(--gk-sans); pointer-events:none; }
.gk-flight-atc b { color:#ffce87; margin-right:8px; font:700 11px var(--gk-mono); }
.gk-flight-atc small { display:block; color:#a8f4e3; margin-top:2px; font-size:12px; }
.gk-apron .gk-flight-atc { position:static; transform:none; width:100%; margin-top:6px; padding:6px;
  font-size:11px; line-height:1.3; text-align:left; }
.gk-apron .gk-flight-atc small { font:600 11px/1.3 var(--gk-sans); }
.gk-flight-atc[hidden],html.gk-result-open .gk-flight-atc,body:has(.gkn.open) .gk-flight-atc { display:none!important; }
@media(max-height:520px) { .gk-flight-atc { top:54px; font-size:11px; padding:5px 8px; } }
/* Stack the call with the gear cue. Leave the touch controls and the full HUD's horizon clear. */
.gka-col .gk-flight-atc { position:static; transform:none; max-width:100%; flex-shrink:0; }
.gka-col${guidance} { width:max-content; padding-bottom:var(--gkl-room,0px); }
.gkh${guidance} .gkh-chip { bottom:max(6px,var(--gk-bottom,0px) + 4px,var(--gkx-mid-b,0px)); margin-bottom:var(--gkl-room,0px); }
.gkh:has(.gkh-chip.show) .gka-col${guidance} { margin-bottom:calc(42px * var(--ps)); }
html:not(.gk-touch) .gka-col .gk-flight-atc { order:-1; }
html:not(.gk-touch) .gka-col${guidance} { top:max(105px,124px * var(--ps),var(--fma-top,0px) + 42px * var(--s)); }
.gkh:not(.gkh-top,.gkh-touch) .gka-col${guidance} {
  top:auto; bottom:max(12px * var(--ps),var(--gk-bottom,0px) + 8px); max-width:min(100vw - 670px * var(--ps),550px * var(--s)); }
@media(max-width:760px) {
  html:not(.gk-touch) .gka-col${guidance} { top:112px; max-width:min(100vw - 164px,420px); }
  .gk-flight-atc { font-size:11px; padding:4px 7px; line-height:1.25; }
  .gk-flight-atc small { font-size:11px; }
}
@media(max-width:900px) {
  .gkh:not(.gkh-touch) .gka-row { flex-direction:column; max-width:100%; }
  .gkh:not(.gkh-touch) .gka-app.on { display:grid; grid-template-columns:1fr auto 1fr 22px; justify-items:center;
    box-sizing:border-box; max-width:100%; padding:6px; gap:4px; }
  .gkh:not(.gkh-touch) .gka-txt { grid-column:1/-1; grid-row:1; text-align:center; }
  .gkh:not(.gkh-touch) .gka-txt > div { white-space:normal; }
  .gkh:not(.gkh-touch) .gka-x { grid-column:4; }
}
@media(max-width:530px) {
  .gkh:not(.gkh-touch) .gka-cue b { display:none; }
  .gkh:not(.gkh-top,.gkh-touch) .gka-col${guidance} { bottom:184px; max-width:min(240px,100% - 90px); }
}
@media(min-width:531px) and (max-width:760px),(min-width:531px) and (max-height:490px) {
  .gkh:not(.gkh-touch):has(> .gkh-layer:not(.gkh-off) .gkh-map) .gka-col${guidance} {
    top:auto; bottom:8px; left:calc(50% - 36px); max-width:min(100% - 366px,280px); }
}
@media(min-width:531px) and (max-width:760px) {
  .gkh:not(.gkh-touch)${guidance} .gkh-sys { scale:.75; transform-origin:bottom right; }
  .gkh:not(.gkh-touch)${guidance} .gkh-map { scale:.75; transform-origin:bottom left; }
}
`;
const write=(e,s)=>{if(e.textContent!==s)e.textContent=s;};

/** The hint names the B key; brakeKey() says what brakes on this device. */
export const brakeHint=(hint,brakeKey)=>hint?.replace(/^B(?= ile )/,()=>brakeKey()).replace(/(with )B(?=\.)/,(all,w)=>w+brakeKey());

// Share one status region between the flight HUD and the open taxi panel.
export function flightCaption(brakeKey) {
  const box=el('div','gk-flight-atc');
  box.hidden=true;
  box.setAttribute('role','status');
  const role=el('b','',box),line=el('span','',box),hint=el('small','',box);
  line.lang='en';
  hint.lang=LANG;
  function show(row){
    box.hidden=!row;
    box.classList.toggle('on',!!row);
    if(!row)return;
    write(role,row.role.toUpperCase());
    write(line,row.line);
    // Change the local key hint without altering the recorded radio call.
    write(hint,brakeKey ? brakeHint(row.hint,brakeKey) : row.hint);
  }
  return {box,show};
}

export function createATCStrip(card,act) {
  injectCSS('ground-atc',CSS);
  const box=el('div','gk-atc',card);
  box.hidden=true;
  box.title=$t('Oyun için sadeleştirilmiş yer ve kule konuşmaları');
  const head=el('header','',box),role=el('span','',head);
  const channel=el('span','channel',head);
  const text=el('p','',box);
  text.lang='en';
  text.setAttribute('aria-live','polite');
  const send=el('button','',box);
  send.type='button';
  const label=el('span','',send),key=el('kbd','',send,ATC_KEY);
  key.setAttribute('aria-hidden','true');
  function transmit(){
    if(box.hidden || send.disabled || send.hidden)return false;
    act(send.dataset.op);
    return true;
  }
  send.addEventListener('click',e=>{
    e.stopPropagation();send.blur();
    transmit();
  });
  function update(t,keyboard=true){
    const a=t.atc;
    box.hidden=!a;
    send.disabled=!a || !!a.cleared || (a.stage!=='idle' && a.stage!=='reply');
    key.hidden=!keyboard || send.disabled;
    if (key.hidden) send.removeAttribute('aria-keyshortcuts');
    else send.setAttribute('aria-keyshortcuts',ATC_KEY);
    if(!a)return false;
    const {stage}=a;
    write(channel,a.cleared?$t('Teyit edildi'):stage==='reply'?$t('Teyit bekliyor'):stage==='idle'?$t('Çağrı hazır'):$t('Bekle'));
    const station=a.role==='Tower'?$t('KULE'):$t('YER');
    const pilot=stage==='calling'||stage==='reading'||a.cleared;
    const caption=stage==='standby'?'Ground crew on interphone.':
      stage==='idle'||stage==='calling'?a.request:pilot?a.readback:a.instruction;
    write(role,pilot?$t('PİLOT'):stage==='idle'?$t`PİLOT → ${station}`:stage==='standby'?$t('YER EKİBİ'):station);
    role.className=pilot?'':'air';
    write(text,caption);
    send.hidden=a.cleared;
    send.dataset.op=stage==='reply'?'atc-readback':'atc';
    write(label,a.cleared?'':stage==='idle'?a.action:stage==='reply'?$t('İzni tekrar et'):stage==='reading'?$t('Teyit iletiliyor…'):
      stage==='standby'?$t('Yer ekibi konuşuyor…'):stage==='calling'?$t('Çağrı iletiliyor…'):$t('İzin dinleniyor…'));
    return !a.cleared;
  }
  return {update,transmit};
}

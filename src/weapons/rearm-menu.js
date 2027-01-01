// Quick choices always use the same preset definitions and weight check as the hangar.
import { $t } from '../i18n/index.js';
import { el, fmtDec, svgEl } from '../ui/util.js';
import { injectCSS } from '../ui/styles.js';
import { readLoad, writeLoad, overweight } from './carry.js';
import { stationsOf, storeOf } from './mounts.js';
import { manifest, summary } from './rearm.js';

const quick = {
  f16: ['hava','mk82'],
  f22: ['hava','aim120c'],
  f35: ['hava','gbu12'],
  f4: ['hava','mk82'],
  kaan: ['ic','hgk84'],
};
export function optionsFor(aircraft, spec, original) {
  const names = [$t('Önceki yükün aynısı'), $t('Hava-hava'), aircraft === 'f22' ? '6 × AIM-120C' : aircraft === 'f4' ? $t('Bomba') : $t('Karma yük')];
  return [original, ...quick[aircraft]].map((text, i) => {
    const load = readLoad(aircraft, text);
    if (!load || overweight(spec, aircraft, load) > 0) return null;
    return { text, id:['same','air','strike'][i], name:names[i], load, list:manifest(aircraft,load) };
  });
}

// Top-down silhouettes. Slots are spaced for readability, in left-to-right station order.
const profiles = {
  f22:'M0 2 L7 20 8 27 17 26 18 37 52 59 47 68 18 64 15 71 29 83 26 92 10 87 9 92 H0',
  f35:'M0 2 Q6 9 8 24 L13 28 15 40 45 62 43 69 13 64 10 73 24 86 21 91 7 86 5 94 H0',
  f16:'M0 2 Q5 6 6 23 L9 34 49 58 49 65 10 60 7 74 23 86 23 92 5 88 5 94 H0',
  f4:'M0 2 Q5 4 6 24 L10 22 12 34 39 53 52 57 52 64 13 61 8 78 24 87 24 92 6 88 4 92 H0',
  kaan:'M0 3 L8 22 8 28 15 31 16 37 54 62 48 71 16 63 12 70 29 84 25 91 9 86 9 92 2 92 0 88',
};
function aircraftPlan(id, load) {
  const side = profiles[id];
  const stations = stationsOf(id).slice().sort((a,b) => a.x-b.x || a.z-b.z);
  const slots = stations.map((s, i) => {
    const x = id === 'f35' && !s.bay ? s.side * 37 :
      id === 'kaan' && s.bay ? s.side * (Math.abs(s.x) > .6 ? 11 : 3.6) :
      (i - (stations.length-1)/2) * (id === 'f16' ? 14 : 8);
    const store = load[s.id], tank = store && storeOf(store).fuelKg;
    const y = s.bay ? (id === 'kaan' ? (s.z < 0 ? 38 : 60) : 51) : 61 - Math.max(0, 42 - Math.abs(x)) * .22;
    const shape = !store ? '<path d="M-2 0H2" stroke="#749588"/>' :
      tank ? '<ellipse rx="2.4" ry="10" fill="#93c3be"/>' :
      '<path d="M0 -10 1.6 -5 1.6 3 3 7 3 9 0 8 -3 9 -3 7 -1.6 3 -1.6 -5Z" fill="currentColor"/>';
    return '<g transform="translate('+x+' '+y+')">'+shape+'</g>';
  }).join('');
  return svgEl('<svg aria-hidden="true" viewBox="-92 0 184 96" class="gkw-plan">'+
    '<g stroke="#426858" fill="none" stroke-width=".6"><path d="M-91 48H91M0 0V96" stroke-dasharray="3 4"/>'+
    '<path d="M-85 14V6h8M85 14V6h-8M-85 82v8h8M85 82v8h-8"/></g>'+
    '<g fill="#233e36" stroke="#90b7a5" stroke-width="1"><path d="'+side+'"/><path transform="scale(-1 1)" d="'+side+'"/>'+
    '<path d="M0 14q-6 8 0 18q6-10 0-18ZM0 67V90" fill="#0b1915"/></g>'+slots+'</svg>');
}

// Each quantity starts one highlight. The last ground cue confirms the whole load.
export function showCall(line, list, turn) {
  line.textContent = turn.text;
  list.replaceChildren();
  if (!turn.list) return;
  const items = turn.list.map((item,i) => {
    if (i) list.append('  ·  ');
    return el('span','gkw-store',list,summary([item]));
  });
  return index => {
    items[index-1]?.classList.remove('spoken');
    items[index]?.classList.add('spoken');
    if (index === items.length && turn.confirm) line.textContent = turn.text + ' ' + turn.confirm;
  };
}

const CSS = `
.gkw-store {white-space:nowrap}
.gkw-store.spoken {color:#051910;background:var(--signal,#9af9b2);box-shadow:0 0 0 2px var(--signal,#9af9b2)}
.gkw-dialog { --lit:#99f8b1; --dim:#a2bcb0; --edge:#37574a; --mono:var(--gk-mono);
 box-sizing:border-box; width:min(614px,96vw); max-width:none; max-height:95dvh; padding:0;
 font:500 14px/1.35 var(--gk-sans); color:#edf7f0; border:1px solid #709783;
 border-radius:6px; background:#0b1816; color-scheme:dark; box-shadow:0 16px 70px #0009; }
.gkw-dialog::backdrop {background:rgba(3,12,16,.56);backdrop-filter:blur(2px)}
.gkw-dialog * {box-sizing:border-box}
.gkw-dialog .gkw-top {display:flex;align-items:center;justify-content:space-between;background:#152923;
 padding:0 10px 0 20px;min-height:39px;border-bottom:1px solid var(--edge);color:var(--lit);
 font:700 12px var(--mono);letter-spacing:.09em}
.gkw-dialog .gkw-top span {display:flex;align-items:center;gap:10px}
.gkw-top svg {width:21px;height:18px}
.gkw-dialog .gkw-body {padding:17px 20px 16px}
.gkw-dialog h2 {font:700 23px/1.14 var(--gk-sans);letter-spacing:-.02em;margin:0 0 8px}
.gkw-dialog .gkw-field {display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;margin-bottom:16px;
 color:var(--dim);font:600 13px var(--gk-sans)}
.gkw-dialog .gkw-code {color:var(--lit);font:700 13px var(--mono)}
.gkw-dialog .gkw-field small {margin-left:auto;font:600 12px var(--mono)}
.gkw-dialog .gkw-layout {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:12px}
.gkw-dialog .choices {display:grid;gap:6px;grid-template-rows:repeat(4,1fr)}
.gkw-dialog button {font:650 14px var(--gk-sans);cursor:pointer;touch-action:manipulation;padding:9px 12px;
 color:inherit;background:none;border:1px solid transparent;border-radius:3px;min-height:40px}
.gkw-dialog .choices button,.gkw-dialog .send {display:flex;align-items:center;gap:12px;text-align:left}
.gkw-dialog .choices button {background:#132520;border-color:var(--edge);min-height:48px;}
.gkw-dialog .choices button[aria-pressed=true] {background:#1b3b2c;border-color:var(--lit);color:var(--lit)}
.gkw-dialog .choices button[aria-pressed=true]::after {content:'✓';margin-left:auto}
.gkw-dialog .choices .custom:not([aria-pressed=true])::after {content:'›';font-size:22px;margin-left:auto;line-height:1;}
.gkw-dialog kbd {color:var(--dim);font:600 12px var(--mono);border:1px solid #93b8a260;
 min-width:23px;line-height:21px;text-align:center;padding:0 4px;border-radius:3px}
.gkw-dialog [aria-pressed=true] kbd {background:var(--lit);border-color:transparent;color:#091a13}
.gkw-dialog .gkw-readout {background:#071210;border:1px solid var(--edge);padding:10px 14px;
 display:flex;flex-direction:column;justify-content:center;gap:5px;color:var(--lit)}
.gkw-dialog .gkw-type {display:flex;justify-content:space-between;letter-spacing:.07em;font:700 12px var(--mono)}
.gkw-dialog .gkw-type span {color:var(--dim)}
.gkw-dialog .gkw-plan {display:block;align-self:center;width:100%;height:100px;margin:auto}
.gkw-dialog .gkw-list {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px;
 border-top:1px dashed var(--edge);padding-top:8px;font:600 12px/1.45 var(--mono);color:#e0f0e7}
.gkw-dialog .gkw-list b {color:var(--lit)}
.gkw-dialog .gkw-list div {white-space:nowrap}
.gkw-dialog .actions {display:flex;gap:8px;align-items:center;justify-content:space-between;border-top:1px solid var(--edge);padding:13px 20px}
.gkw-dialog .actions p {max-width:290px;color:var(--dim);font-size:13px;margin:0}
.gkw-dialog .actions .cancel {color:#ffcb80;border:1px solid #97692e}
.gkw-dialog .send {justify-content:center;background:var(--lit);color:#081c10;font-weight:750;min-height:44px}
.gkw-dialog .send kbd {border-color:#14412560;color:inherit}
.gkw-dialog .back {font:400 22px var(--mono);padding:0;min-width:38px;min-height:38px}
.gkw-dialog button:disabled {opacity:.5;cursor:default}
.gkw-dialog button:enabled:hover {border-color:#d0ffdc;filter:brightness(1.12)}
.gkw-dialog button:focus-visible {outline:2px solid #eefaf2;outline-offset:2px}
.gkw-dialog.lookup {width:max-content;max-width:94vw;padding:18px}
.gkw-dialog.lookup h2 {font-size:17px}
.gkld.gkw-editor {background:#0b1816;color:#edf7f0;border:1px solid #709783;border-radius:6px;accent-color:#99f8b1}
.gkld.gkw-editor::backdrop {background:#030c1090;backdrop-filter:blur(2px)}
.gkld.gkw-editor p {color:#b3c8bf}
.gkld.gkw-editor button,.gkld.gkw-editor select,.gkld.gkw-editor label.st b,.gkw-editor .gkld-sum {
 border-radius:3px;background:#132520;border-color:#416356}
.gkld.gkw-editor button[aria-pressed=true] {background:#1b3b2c;border-color:#99f8b1;color:#99f8b1}
.gkld.gkw-editor .go {background:#99f8b1;color:#081c10}
.gkld.gkw-editor label.bad select {border-color:#ff846a}
.gkld.gkw-editor label.st b,.gkw-editor .gkld-sum {font:600 12px var(--gk-mono);color:#b3e6c2}
@media(max-height:490px) {
 .gkw-editor .gkld-end {position:sticky;bottom:-18px;padding:8px 0;background:#0b1816;
 border-top:1px solid #416356;box-shadow:0 -8px 14px #0b1816bb}
}
@media (max-height:490px), (max-width:620px) {
 .gkw-dialog .gkw-top {padding:0 6px 0 12px;min-height:28px;font-size:11px}
 .gkw-dialog .back {min-width:34px;min-height:30px}
 .gkw-dialog .gkw-body {padding:9px 12px}
 .gkw-dialog h2 {font-size:17px;margin-bottom:5px}
 .gkw-dialog .gkw-field {margin-bottom:8px;font-size:12px;gap:3px 8px}
 .gkw-dialog .gkw-layout {gap:8px}
 .gkw-dialog .choices {gap:4px}
 .gkw-dialog .choices button,.gkw-dialog .actions button {min-height:40px;font-size:13px;padding:6px 8px;gap:8px}
 .gkw-dialog .gkw-readout {padding:6px 9px}
 .gkw-dialog .gkw-plan {height:73px}
 .gkw-dialog .gkw-list {font-size:11px;gap:2px 4px}
 .gkw-dialog .actions {padding:8px 12px}
 .gkw-dialog .actions p {font-size:12px}
 .gkw-dialog .gkw-type {font-size:11px}
 .gkw-dialog .send kbd {display:none}
}
@media(max-width:525px) {
 .gkw-dialog .gkw-layout {grid-template-columns:1fr}
 .gkw-dialog .gkw-field small {margin-left:0}
 .gkw-dialog .choices {grid-template-columns:1fr 1fr;grid-template-rows:repeat(2,1fr)}
 .gkw-dialog .choices button {min-height:46px}
 .gkw-dialog .choices button::after {display:none}
 .gkw-dialog .actions {flex-wrap:wrap}
 .gkw-dialog .actions .send {flex-grow:1}
 .gkw-dialog .actions p {max-width:100%}
}
@media(max-height:340px) {
 .gkw-dialog .gkw-top {min-height:24px}
 .gkw-dialog .gkw-body {padding-block:5px}
 .gkw-dialog .choices button {min-height:36px}
 .gkw-dialog .actions {padding-block:6px}
}
`;

export function setupMenu() { injectCSS('gkw-menu', CSS); }
export function chooseLoad({ box, base, aircraft, spec, original, text, same, changing }) {
  const choices = optionsFor(aircraft, spec, original);
  const selected = readLoad(aircraft, text);
  const chosen = same ? 0 : choices.findIndex((c,i) => i > 0 && c && writeLoad(c.load) === writeLoad(selected));
  let selection = { text, same, list:manifest(aircraft,selected) };
  function button(parent, cls, label, click, key) {
    const b = el('button',cls,parent);
    b.type = 'button';
    if (key) el('kbd',null,b,key).setAttribute('aria-hidden','true');
    el('span',null,b,label);
    b.addEventListener('click',click);
    return b;
  }
  box.setAttribute('aria-labelledby','gkw-title');
  const top = el('div','gkw-top',box);
  const link = el('span',null,top);
  link.appendChild(svgEl('<svg viewBox="0 0 24 18" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M2 7v4m4-8v12m4-10v8m4-13v18m4-14v10m4-7v4"/></svg>'));
  el('span',null,link,'COM 1  /  FALCON 1  →  '+base.icao);
  const close = button(top,'back','×',()=>box.close('close'));
  close.setAttribute('aria-label',$t('Kapat'));
  const body = el('div','gkw-body',box);
  el('h2',null,body,$t('Mühimmat ikmali')).id = 'gkw-title';
  const field = el('div','gkw-field',body);
  el('b','gkw-code',field,base.icao);
  el('span',null,field,base.name);
  el('small',null,field,fmtDec(base.distance/1000)+' km  ·  '+$t('Pist')+' '+base.id);
  const layout = el('div','gkw-layout',body);
  const row = el('div','choices',layout), display = el('div','gkw-readout',layout);
  const type = el('div','gkw-type',display,({f16:'F-16C',f22:'F-22A',f35:'F-35A',f4:'F-4E',kaan:'KAAN'})[aircraft]);
  el('span',null,type,$t('YÜK'));
  const drawing = el('div',null,display);
  const contents = el('div','gkw-list',display);
  contents.setAttribute('role','status');
  function paint(index, load) {
    buttons.forEach((b,i)=> b.setAttribute('aria-pressed', String(index===i)));
    drawing.replaceChildren(aircraftPlan(aircraft, load));
    contents.replaceChildren();
    for (const entry of selection.list) {
      const item = el('div',null,contents);
      el('b',null,item,entry.count+'× ');
      el('span',null,item,entry.name);
    }
  }
  const buttons = choices.map((c,i) => {
    const b = button(row,c?.id || 'unavailable',c?.name || '—',()=>{
      selection = {text:c.text, same:i===0, list:c.list};
      paint(i,c.load);
    },String(i+1));
    b.disabled = !c;
    return b;
  });
  buttons.push(button(row,'custom',$t('Yeni yük seç'),()=>box.close('custom'),'4'));
  buttons.forEach((b,i)=>b.setAttribute('aria-keyshortcuts',String(i+1)));
  paint(chosen < 0 ? 3 : chosen, selected);
  const actions = el('div','actions',box);
  if (changing) button(actions,'cancel',$t('Talebi iptal et'),()=>box.close('cancel'));
  else el('p',null,actions,$t('Üsse in ve 6 saniye dur.'));
  const send = button(actions,'send',changing ? $t('Talebi güncelle') : $t('Talep gönder'),()=>box.close('send'));
  el('kbd',null,send,'Enter').setAttribute('aria-hidden','true');
  send.autofocus = true;
  box.addEventListener('keydown',e=>{
    e.stopPropagation();
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.repeat) return;
    if (/^[1-4]$/.test(e.key)) {
      e.preventDefault();
      buttons[Number(e.key)-1].click();
      if (box.open) send.focus();
    } else if (e.key === 'Enter' && buttons.slice(0,3).includes(e.target)) {
      e.preventDefault();
      e.target.click();
      send.click();
    }
  });
  return new Promise(resolve=>{
    box.addEventListener('close',()=>resolve({ ...selection, action:box.returnValue }),{once:true});
    box.showModal();
  });
}

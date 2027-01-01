import { AIRFRAMES, PILOTS } from './rules.js';
import { arenaChoice, cityOf } from './areas.js';
import { assetUrl } from '../core/assets.js';
import { injectCSS } from '../ui/styles.js';
import { $t } from '../i18n/index.js';

const CSS = `
.gkd-lobby{--ice:#b5e0bf;position:fixed;width:min(700px,94vw);max-width:94vw;max-height:94dvh;margin:auto;padding:0;overflow:auto;overscroll-behavior:contain;color:#e5eee6;background:#101a1ef7;border:1px solid #637579;border-radius:3px;box-shadow:0 12px 32px #0004;font:500 15px/1.4 var(--gk-sans);color-scheme:dark;touch-action:pan-y}
.gkd-lobby::backdrop{background:rgba(3,9,18,.78)}
.gkd-lobby *{box-sizing:border-box}
.gkd-lobby button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;touch-action:manipulation}
.gkd-lobby button:focus-visible{outline:3px solid #fff;outline-offset:2px}
.gkd-lhead{padding:25px 28px 20px;position:relative;isolation:isolate;overflow:hidden;border-bottom:1px solid #435357}
.gkd-lhead h2{font-size:32px;letter-spacing:-.02em;line-height:1.1;margin:9px 0;font-weight:650}
.gkd-lhead p,.gkd-lobby p{margin:0}
.gkd-lhead p{font-size:14px;color:#dde9f2;max-width:92%}
.gkd-lhead small,.gkd-lobby legend{display:block;color:var(--ice);font:700 11px/1.2 var(--gk-mono);letter-spacing:1.65px}
.gkd-lobby button.gkd-close{position:absolute;top:12px;right:14px;background:transparent;border-radius:2px;font-size:23px;width:36px;height:36px;line-height:1}
.gkd-body{padding:20px 28px 25px;display:grid;gap:17px}
.gkd-lobby fieldset{padding:0;margin:0;border:none;min-width:0}
.gkd-lobby legend{padding:0;color:#aec1bd;margin:0 0 8px}
.gkd-options{display:grid;gap:9px;grid-auto-flow:column;grid-auto-columns:1fr}
.gkd-options button{border:1px solid #435357;background:#172328;border-radius:2px;font:600 14px var(--gk-mono);padding:9px 4px;overflow:hidden}
.gkd-options button:hover{background:#283638}
.gkd-options button[aria-pressed=true]{color:var(--ice);border-color:var(--ice);background:#20372e;box-shadow:inset 0 -2px var(--ice)}
.gkd-options button small{display:block;line-height:1.2;color:#b0c4d6;font-size:12px;font-weight:500;margin:2px 0}
.gkd-options .gkd-jet{padding:0 0 7px}
.gkd-options img{display:block;width:100%;aspect-ratio:2.6;object-fit:cover;margin-bottom:6px}
.gkd-lobby .gkd-help{font-size:14px;color:#c7d6e4}
.gkd-lobby .gkd-submit{border-radius:2px;background:var(--ice);color:#0b1912;text-align:left;display:flex;justify-content:space-between;align-items:center;padding:13px 18px;font:600 15px var(--gk-mono)}
.gkd-submit span{font:700 13px var(--gk-mono)}
@media(max-height:640px) and (orientation:landscape){
.gkd-lobby{width:min(840px,96vw);max-height:96dvh;border-radius:3px}
.gkd-lhead{padding:13px 18px}.gkd-lhead h2{font-size:30px;margin:3px 0 0}.gkd-lhead p{position:absolute;left:33%;top:31%;max-width:48%;font-size:13px}
.gkd-body{padding:12px 18px;grid-template-columns:1fr 1fr;gap:10px 18px}
.gkd-lobby legend{margin-bottom:4px}.gkd-options{gap:5px}.gkd-options button{font-size:13px;padding:7px 2px}.gkd-options .gkd-jet{padding-bottom:4px}
.gkd-planes{grid-row:1/3;align-self:center}.gkd-lobby .gkd-submit{grid-column:2;grid-row:3}.gkd-lobby .gkd-help{grid-column:1/3;text-align:center}.gkd-planes img{aspect-ratio:1.25}.gkd-lobby .gkd-help{font-size:12px;align-self:center}
.gkd-lobby .gkd-submit{font-size:16px;padding:11px 13px;align-self:center}
}
@media(max-height:380px) and (orientation:landscape){.gkd-lobby .gkd-help{display:none}.gkd-body{gap:6px 12px;padding-block:8px}.gkd-lhead{padding-block:8px}}
@media(max-width:540px){.gkd-lhead{padding:22px 16px 16px}.gkd-lhead h2{font-size:27px}.gkd-lhead p{max-width:95%;font-size:13px}
.gkd-body{padding:16px;gap:15px}.gkd-options button{font-size:13px}.gkd-options img{aspect-ratio:1.45}.gkd-options{gap:6px}.gkd-lobby .gkd-help{font-size:13px}}
@media(max-width:760px){
 .gkd-options button{font:600 clamp(11px,2vw,13px)/1.15 var(--gk-sans);padding-inline:1px;white-space:normal}
 .gkd-options[data-group=area]{grid-template-columns:1fr .94fr .75fr 1.26fr}
 .gkd-options button small{font-size:11px}
}
@media(max-width:760px) and (max-height:640px) and (orientation:landscape){
 .gkd-lhead p{left:46%;top:50%;transform:translateY(-50%);max-width:43%;font-size:12px}
 .gkd-lhead small{letter-spacing:.07em;font-size:10px}
}
`;

export function chooseMatch({map,city,aircraft,night,touch}) {
  injectCSS('duel-lobby',CSS);
  const {aircraftId}=arenaChoice(map,aircraft,undefined,city);
  let jet=aircraftId, level='normal', ammo='limited', area=map==='tr'?cityOf(city,aircraft).toLowerCase():map==='sf'?'sf':'ist';
  const dialog=document.createElement('dialog');
  dialog.className='gkd-lobby';dialog.setAttribute('aria-labelledby','gkd-title');
  dialog.innerHTML=`
  <div class="gkd-lhead">
    <small>${$t('1 × 1 · BİLGİSAYARA KARŞI')}</small><h2 id="gkd-title">${'Dogfight'}</h2>
    <p>${$t('Süre sınırı yok. Rakibini top veya füzeyle düşür.')}</p>
    <button type="button" class="gkd-close" aria-label="${$t('Kapat')}">×</button>
  </div>
  <div class="gkd-body">
    <fieldset class="gkd-planes"><legend>${$t('UÇAĞIN')}</legend><div class="gkd-options" data-group="jet"></div></fieldset>
    <fieldset><legend>${$t('UÇUŞ BÖLGESİ')}</legend><div class="gkd-options" data-group="area"></div></fieldset>
    <fieldset><legend>${$t('RAKİP PİLOT')}</legend><div class="gkd-options" data-group="level"></div></fieldset>
    <fieldset><legend>${$t('MÜHİMMAT · İKİ UÇAK')}</legend><div class="gkd-options" data-group="ammo"></div></fieldset>
    <p class="gkd-help">${touch?$t('TOP basılı tut · FÜZE kilitlenince · FLARE savunma'):
      $t('1 basılı tut · Backspace füze · Enter flare')}</p>
    <button type="button" class="gkd-submit">${$t('Düelloya başla')} <span>→</span></button>
  </div>`;
  function options(key,choices,value,change) {
    const group=dialog.querySelector('[data-group='+key+']');
    for (const [id,label] of choices) {
      const b=document.createElement('button');b.type='button';b.dataset.id=id;
      b.setAttribute('aria-pressed',String(id===value));
      if(key==='jet'){
        b.className='gkd-jet';
        const img=new Image();img.alt='';img.src=assetUrl('renders/aircraft/'+id+'/thumb.jpg');b.append(img);
      }
      b.append(label);
      if (key==='level') {const sub=document.createElement('small'); sub.textContent=PILOTS[id].level;b.append(sub);}
      b.onclick=()=>{change(id);for (const other of group.children) other.setAttribute('aria-pressed',String(other===b));};
      group.append(b);
    }
  }
  options('jet',Object.entries(AIRFRAMES),jet,v=>{jet=v;});
  options('area',[['ist',$t('İstanbul')],['ank','Ankara'],['izm',$t('İzmir')],['sf','San Francisco']],area,v=>{area=v;});
  options('ammo',[['limited',$t('Sınırlı')],['unlimited',$t('Sınırsız')]],ammo,v=>{ammo=v;});
  options('level',Object.entries(PILOTS).map(([id,p])=>[id,p.name]),level,v=>{level=v;});
  document.body.append(dialog);
  return new Promise(resolve=>{
    const finish=go=>{
      dialog.close();dialog.remove();
      const region=area==='ank'||area==='izm'||(area==='ist'&&map==='tr');
      resolve(go ? {...arenaChoice(region?'tr':area,jet,level,area),night:area!=='sf'&&!!night,fromLobby:true,duelAmmo:ammo}:null);
    };
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('keyup',e=>e.stopPropagation());
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
    dialog.querySelector('.gkd-close').onclick=()=>finish(false);
    const launch=dialog.querySelector('.gkd-submit');launch.onclick=()=>finish(true);
    dialog.showModal();launch.focus({preventScroll:true});
  });
}

import { AIRFRAMES, PILOTS, LIMIT, GOAL } from './rules.js';
import { arenaChoice, cityOf } from './areas.js';
import { assetUrl } from '../core/assets.js';
import { injectCSS } from '../ui/styles.js';
import { $t } from '../i18n/index.js';

const CSS = `
.gkd-lobby{--peach:#ff9164;--ice:#71eddf;position:fixed;width:min(700px,94vw);max-width:94vw;max-height:94dvh;margin:auto;padding:0;overflow:auto;overscroll-behavior:contain;color:#f3f7fb;background:#0b1420;border:1px solid #526177;border-radius:22px;box-shadow:0 24px 90px #000b;font:500 15px/1.4 var(--gk-sans);color-scheme:dark;touch-action:pan-y}
.gkd-lobby::backdrop{background:rgba(3,9,18,.78)}
.gkd-lobby *{box-sizing:border-box}
.gkd-lobby button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;touch-action:manipulation}
.gkd-lobby button:focus-visible{outline:3px solid #fff;outline-offset:2px}
.gkd-lhead{padding:25px 28px 20px;position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(118deg,#233e58,#132437 58%,#1f2e3a);border-bottom:1px solid #334356}
.gkd-lhead>svg{position:absolute;width:47%;top:0;right:0;height:100%;z-index:-1}
.gkd-lhead h2{font-size:42px;letter-spacing:-2px;line-height:1;margin:7px 0 10px;font-weight:850}
.gkd-lhead p,.gkd-lobby p{margin:0}
.gkd-lhead p{font-size:14px;color:#dde9f2;max-width:65%}
.gkd-lhead small,.gkd-lobby legend{display:block;color:var(--ice);font:700 11px/1.2 var(--gk-mono);letter-spacing:1.65px}
.gkd-lobby button.gkd-close{position:absolute;top:12px;right:14px;background:#0c1826b8;border-radius:50%;font-size:23px;width:36px;height:36px;line-height:1}
.gkd-body{padding:20px 28px 25px;display:grid;gap:17px}
.gkd-lobby fieldset{padding:0;margin:0;border:none;min-width:0}
.gkd-lobby legend{padding:0;color:#acbed3;margin:0 0 8px}
.gkd-options{display:grid;gap:9px;grid-auto-flow:column;grid-auto-columns:1fr}
.gkd-options button{border:1px solid #2d4054;background:#142232;border-radius:11px;font-weight:680;padding:9px 4px;overflow:hidden}
.gkd-options button:hover{background:#1d3348}
.gkd-options button[aria-pressed=true]{color:#ffbe99;border-color:#ff9568;background:#38251f;box-shadow:inset 0 0 0 1px #ff95685c}
.gkd-options button small{display:block;line-height:1.2;color:#b0c4d6;font-size:12px;font-weight:500;margin:2px 0}
.gkd-options .gkd-jet{padding:0 0 7px}
.gkd-options img{display:block;width:100%;aspect-ratio:2.6;object-fit:cover;margin-bottom:6px}
.gkd-lobby .gkd-help{font-size:14px;color:#c7d6e4}
.gkd-lobby .gkd-submit{border-radius:12px;background:linear-gradient(105deg,#ff7143,#ffae57);color:#111924;text-align:left;display:flex;justify-content:space-between;align-items:center;padding:13px 18px;font-size:18px;font-weight:800}
.gkd-submit span{font:700 13px var(--gk-mono)}
@media(max-height:640px) and (orientation:landscape){
.gkd-lobby{width:min(840px,96vw);max-height:96dvh;border-radius:15px}
.gkd-lhead{padding:13px 18px}.gkd-lhead h2{font-size:30px;margin:3px 0 0}.gkd-lhead p{position:absolute;left:33%;top:31%;max-width:48%;font-size:13px}
.gkd-lhead>svg{opacity:.4;width:25%}.gkd-body{padding:12px 18px;grid-template-columns:1fr 1fr;gap:10px 18px}
.gkd-lobby legend{margin-bottom:4px}.gkd-options{gap:5px}.gkd-options button{font-size:13px;padding:7px 2px}.gkd-options .gkd-jet{padding-bottom:4px}
.gkd-planes{grid-row:1/3;align-self:center}.gkd-planes img{aspect-ratio:1.25}.gkd-lobby .gkd-help{font-size:12px;align-self:center}
.gkd-lobby .gkd-submit{font-size:16px;padding:11px 13px;align-self:center}
}
@media(max-width:540px){.gkd-lhead{padding:22px 16px 16px}.gkd-lhead h2{font-size:37px}.gkd-lhead p{max-width:95%;font-size:13px}.gkd-lhead>svg{opacity:.5}
.gkd-body{padding:16px;gap:15px}.gkd-options button{font-size:13px}.gkd-options img{aspect-ratio:1.45}.gkd-options{gap:6px}.gkd-lobby .gkd-help{font-size:13px}}
`;

export function chooseMatch({map,city,aircraft,night,touch}) {
  injectCSS('duel-lobby',CSS);
  const {aircraftId}=arenaChoice(map,aircraft,undefined,city);
  let jet=aircraftId, level='normal', area=map==='tr'?cityOf(city,aircraft).toLowerCase():map==='sf'?'sf':'ist';
  const dialog=document.createElement('dialog');
  dialog.className='gkd-lobby';dialog.setAttribute('aria-labelledby','gkd-title');
  dialog.innerHTML=`
  <div class="gkd-lhead">
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <g fill="none" stroke="#9ebcd342"><circle cx="163" cy="66" r="120"/><circle cx="163" cy="66" r="86"/><circle cx="163" cy="66" r="50"/><path d="M0 66h320M163 0v150" stroke-dasharray="4 7"/></g>
      <path d="M28 169Q119 166 226 39" fill="none" stroke="#71eddf" stroke-width="3"/><path d="M141 157Q296 55 172 17Q96-4 101 80" fill="none" stroke="#ff9264" stroke-width="2.5" stroke-dasharray="7 5"/>
      <g transform="translate(231 33) rotate(40)"><path fill="#71eddf" d="M0-25L4-6L23 6V10L5 6L4 14L11 20H-11L-4 14L-5 6L-23 10V6L-4-6Z"/></g>
      <g transform="translate(104 85) rotate(164) scale(.78)"><path fill="#ff9264" d="M0-25L4-6L23 6V10L5 6L4 14L11 20H-11L-4 14L-5 6L-23 10V6L-4-6Z"/></g>
    </svg>
    <small>${$t('1 × 1 · BİLGİSAYARA KARŞI')}</small><h2 id="gkd-title">${'Dogfight'}</h2>
    <p>${$t`Rakibe ${GOAL} füze isabet ettir veya süre bitene kadar üstünlüğünü koru.`}</p>
    <button type="button" class="gkd-close" aria-label="${$t('Kapat')}">×</button>
  </div>
  <div class="gkd-body">
    <fieldset class="gkd-planes"><legend>${$t('UÇAĞIN')}</legend><div class="gkd-options" data-group="jet"></div></fieldset>
    <fieldset><legend>${$t('UÇUŞ BÖLGESİ')}</legend><div class="gkd-options" data-group="area"></div></fieldset>
    <fieldset><legend>${$t('RAKİP PİLOT')}</legend><div class="gkd-options" data-group="level"></div></fieldset>
    <p class="gkd-help">${touch?$t('RADAR ile hedefi izle. Yeşil kare kapanınca ATEŞ’e dokun. Füze uyarısında FLARE kullan.'):
      $t('F8 ile radarı aç. Yeşil kare kapanınca Backspace ile ateş et. Füze uyarısında Enter ile flare at.')}</p>
    <button type="button" class="gkd-submit">${$t('Düelloya başla')} <span>${LIMIT/60}:00 &nbsp; →</span></button>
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
  options('level',Object.entries(PILOTS).map(([id,p])=>[id,p.name]),level,v=>{level=v;});
  document.body.append(dialog);
  return new Promise(resolve=>{
    const finish=go=>{
      dialog.close();dialog.remove();
      const region=area==='ank'||area==='izm'||(area==='ist'&&map==='tr');
      resolve(go ? {...arenaChoice(region?'tr':area,jet,level,area),night:area!=='sf'&&!!night,fromLobby:true}:null);
    };
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('keyup',e=>e.stopPropagation());
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
    dialog.querySelector('.gkd-close').onclick=()=>finish(false);
    const launch=dialog.querySelector('.gkd-submit');launch.onclick=()=>finish(true);
    dialog.showModal();launch.focus({preventScroll:true});
  });
}

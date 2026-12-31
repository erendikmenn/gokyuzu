import * as THREE from 'three';
import { injectCSS } from '../ui/styles.js';
import { LIMIT, GOAL, DEG, AIRFRAMES, RANGE, RECOVERY, EXTRA, SHIELD_REST } from './rules.js';
import { DUEL_CSS } from './style.js';
import { $t, DECIMAL } from '../i18n/index.js';

const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const set=(element,value)=>{if (element.textContent!==value) element.textContent=value;};
const hide=(element,value)=>{if (element.hidden!==value) element.hidden=value;};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const cap=(x,y)=>'translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0)';

export function duelOverlay({camera,state,goToMenu,touch,onPlay,onNew,onAuto,onShield,onLight}) {
  injectCSS('duel',DUEL_CSS);
  const root=document.createElement('div');
  root.className='gd'+(touch?' gd-touch':'');
  root.innerHTML=`
  <div class="gd-flight">
    <div class="gd-score" aria-label="${$t('Skor')}">
      <div class="gd-side"><strong>${$t('SEN')}</strong><span class="gd-me">0</span></div>
      <div class="gd-time"><small>${'DOGFIGHT'}</small><b>02:00</b></div>
      <div class="gd-side gd-foe"><span class="gd-them">0</span><strong></strong></div>
    </div>
    <div class="gd-gate"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="none" stroke="currentColor" stroke-width=".7" stroke-dasharray="3 4"/><path fill="none" stroke="currentColor" stroke-width="1" d="M43 1.5Q50 .6 57 1.5M43 98.5Q50 99.4 57 98.5M1.5 43Q.6 50 1.5 57M98.5 43Q99.4 50 98.5 57"/></svg></div>
    <div class="gd-mark"><i></i><span></span></div>
    <div class="gd-edge"><b>➤</b><span></span></div>
    <div class="gd-threat"><b>${$t('TAKİP ALTINDASIN')}</b><i></i></div>
    <div class="gd-pulse"></div>
    <div class="gd-hit"></div>
    <div class="gd-event" role="status" aria-live="polite" aria-atomic="true"></div>
    <button type="button" class="gd-auto" aria-label="${$t('Otomatik ışık')}" aria-pressed="false">${$t('Oto ışık')}</button>
    <div class="gd-dock">
      <div class="gd-status"><strong></strong><div><i></i></div><small></small></div>
      <button type="button" class="gd-light" aria-label="${$t('Işık')}" hidden>${$t('Işık')}</button>
      <button type="button" class="gd-guard" aria-label="${$t('Kalkan')}">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2 3.5 5v6q0 6.5 8.5 11Q20.5 17.5 20.5 11V5Z" fill="none" stroke="currentColor" stroke-width="2"/>
          <path d="M8.5 11.5 11 14l4.5-5" fill="none" stroke="currentColor" stroke-width="2"/>
        </svg>
        <span>${$t('Kalkan')}</span><i></i>
      </button>
    </div>
    <div class="gd-aura"></div>
    <div class="gd-risk" hidden></div>
  </div>
  <div class="gd-count"></div>
  <div class="gd-cover">
    <section class="gd-card" role="dialog" aria-modal="true" aria-labelledby="gd-title">
      <div class="gd-kicker">${$t('DOGFIGHT &nbsp; / &nbsp; 1 × 1')} <span></span></div>
      <h1 id="gd-title"></h1><p></p>
      <div class="gd-match"><span></span><b></b><span></span></div>
      <div class="gd-brief"></div>
      <div class="gd-buttons">
        <button type="button" class="gd-exit">${$t('Menü')}</button>
        <button type="button" class="gd-option" aria-pressed="false"></button>
        <button type="button" class="gd-new" hidden>${$t('Yeni tur')}</button>
        <button type="button" class="gd-play"></button>
      </div>
    </section>
  </div>`;
  document.body.append(root);
  const el=sel=>root.querySelector(sel);
  const flight=el('.gd-flight'), count=el('.gd-count'), cover=el('.gd-cover'),play=el('.gd-play');
  const me=el('.gd-me'),them=el('.gd-them'),time=el('.gd-time b'),clockTitle=el('.gd-time small');
  const autoButton=el('.gd-auto'),gate=el('.gd-gate'),marker=el('.gd-mark'),label=el('.gd-mark span');
  const option=el('.gd-option'),newRound=el('.gd-new');
  const guard=el('.gd-guard'),aura=el('.gd-aura'),shieldText=el('.gd-guard span'),shade=el('.gd-risk');
  const rest=el('.gd-guard i'),hold=el('.gd-light');
  const edge=el('.gd-edge'),arrow=el('.gd-edge b'),edgeText=el('.gd-edge span'),threat=el('.gd-threat'),risk=el('.gd-threat i');
  const status=el('.gd-status strong'),small=el('.gd-status small'),meter=el('.gd-status i'),flash=el('.gd-event');
  const pulse=el('.gd-pulse'),hit=el('.gd-hit');
  const a=new THREE.Vector3(), b=new THREE.Vector3();
  let w,h,last=0,held=0,auto=false,finger=null;
  const resize=()=>{w=innerWidth;h=innerHeight;};
  resize(); window.addEventListener('resize',resize);
  el('.gd-exit').onclick=goToMenu;
  play.onclick=onPlay;
  option.onclick=onAuto;
  newRound.onclick=onNew;
  autoButton.onclick=()=>{autoButton.blur();onAuto();};
  guard.onclick=()=>{guard.blur();onShield();};
  function release(e) {
    if(finger==null || (e && e.pointerId!==finger)) return;
    finger=null; hold.classList.remove('gd-down');onLight(false);
  }
  hold.onpointerdown=e=>{
    if(finger!==null || e.button!==0) return;
    e.preventDefault();
    hold.setPointerCapture(e.pointerId);finger=e.pointerId;
    hold.classList.add('gd-down');onLight(true);
  };
  hold.onpointerup=hold.onpointercancel=hold.onlostpointercapture=release;
  hold.oncontextmenu=e=>e.preventDefault();
  const cards=(s,record,awards=[])=>{
    const result=s.result;
    release();flight.hidden=true;count.hidden=true;cover.hidden=false;
    option.hidden=!!result;newRound.hidden=!result;
    set(el('.gd-kicker span'),$t('TUR ')+String(s.seed).padStart(4,'0'));
    set(el('.gd-foe strong'),s.pilot.name);
    set(el('#gd-title'),!result?$t('Hava düellosu'):result.winner==='you'?$t('Düelloyu kazandın'):result.winner==='draw'?$t('Berabere'):$t`${s.pilot.name} kazandı`);
    const why={crash:$t('Uçak düştü'),points:$t('Beş puan tamamlandı'),time:$t('Süre doldu'),golden:$t('Altın puan'),tie:$t('Uzatma bitti')};
    set(el('.gd-card p'),!result?state.spawn.name+' · '+AIRFRAMES[state.def.id]+' · '+s.pilot.level:why[result.reason]+' · '+stamp(Math.floor(result.seconds+1e-6))+$t(' · En iyi seri ')+result.bestCombo);
    const row=el('.gd-match');
    set(row.firstElementChild,$t('Sen'));set(row.lastElementChild,s.pilot.name);set(row.querySelector('b'),result?result.score+' – '+result.rivalScore:'VS');
    const note=el('.gd-brief');
    if (!result) {
      note.innerHTML=`<div><b>${touch?$t('Işık'):$t('Boşluk')}</b><span class="gd-how"></span></div>
        <div><b>${touch?$t('Kalkan'):'Enter'}</b><span>${$t('Turuncu çubuk dolmadan kalkanı aç.')}</span></div>
        <div><b>${touch?$t('Çubuk'):'A D · W S'}</b><span>${$t('Yön değiştirerek takipten kurtul.')}</span></div>
        <div><b>${stamp(LIMIT)}</b><span>${$t`İlk ${GOAL} puan veya süre sonunda üstünlük kazandırır. Düşersen kaybedersin.`}</span></div>`;
      setAuto(auto);
    } else {
      note.innerHTML=`<div><b>${$t('Bu tur')}</b><span></span></div><div><b></b><span></span></div>`;
      set(note.querySelector('span'),$t`${s.evades} kaçış · ${s.saves} kalkan kurtarışı`);
      set(note.lastChild.firstChild,s.pilot.name);
      set(note.lastChild.lastChild,$t`${record.played} maç · ${record.wins} galibiyet · En iyi seri ${record.best}`);
      if(awards.length) {
        const row=document.createElement('div');
        row.className='gd-awards';
        for(const award of awards) {
          const badge=document.createElement('span');
          badge.textContent=(award.fresh?'★ ':'✓ ')+award.name;
          if(award.fresh)badge.className='fresh';
          row.append(badge);
        }
        note.append(row);
      }
    }
    set(play,result?$t('Rövanş →'):$t('Başla →'));
    play.focus({preventScroll:true});
  };
  function tab(reverse) {
    const buttons=[...cover.querySelectorAll('button:not([hidden]):not(:disabled)')];
    const current=buttons.indexOf(document.activeElement), n=buttons.length;
    (current<0 ? play : buttons[(current+(reverse?-1:1)+n)%n]).focus();
  }
  function setAuto(on) {
    auto=on;
    if(on)release();
    hold.hidden=!touch||on;
    option.setAttribute('aria-pressed',String(on));
    set(option,on?$t('Oto ışık açık'):$t('Oto ışık kapalı'));
    const how=el('.gd-how');
    if(how)set(how,on?$t('Rakibi çemberde tut. Işık otomatik yanar.'):
      touch?$t('Rakip çemberdeyken Işık düğmesini basılı tut.'):$t('Rakip çemberdeyken tuşu basılı tut.'));
    autoButton.setAttribute('aria-pressed',String(auto));
    set(autoButton,touch?(auto?$t('Oto açık'):$t('Oto kapalı')):(auto?$t('Oto ışık açık'):$t('Oto ışık')));
  }
  function start() {
    play.blur();cover.hidden=true;count.hidden=false;flight.hidden=true;
    last=held=0;flash.hidden=true;hit.hidden=true;pulse.hidden=true;
  }
  function draw(s,p,pressed) {
    hide(count,true);hide(flight,false);
    const t=s.elapsed;
    set(me,String(s.score));set(them,String(s.rivalScore));
    set(time,stamp(Math.max(0,Math.ceil(LIMIT+(s.bonusTime?EXTRA:0)-t-1e-6))));
    set(clockTitle,s.bonusTime?$t('ALTIN PUAN'):'DOGFIGHT');
    const bot=s.bot;
    // All directions use the current camera matrix, even in free look and cockpit.
    camera.updateMatrixWorld();
    a.set(bot.x,bot.y,bot.z).applyMatrix4(camera.matrixWorldInverse);
    let dx=a.x,dy=-a.y;
    const behind=a.z>=0;
    a.applyMatrix4(camera.projectionMatrix);
    const mx=w*(.5+a.x*.5), my=h*(.5-a.y*.5);
    const safeX=Math.min(w*.17,135), safeY=Math.min(h*.26,132);
    const deck=touch && state.cameraRig.view==='cockpit';
    const underStrip=deck && Math.abs(mx-w*.5)<222 && my<Math.min(h*.19,90)+50;
    const onScreen=!behind && !underStrip && mx>34 && mx<w-34 && my>(touch?66:56) && my<h-40;
    hide(marker,!onScreen);hide(edge,onScreen);
    const dist=s.distance>999?(s.distance/1000).toFixed(1).replace('.',DECIMAL)+' km':Math.round(s.distance)+' m';
    if(onScreen){
      marker.style.transform=cap(mx,my);
      const upper=touch?(h<570?145:186):171;
      marker.classList.toggle('gd-below',my<upper && Math.abs(mx-w*.5)<200);
      set(label,dist);
    }else{
      if (Math.abs(dx)+Math.abs(dy)<.001) dy=1;
      const f=Math.min((w/2-safeX)/Math.max(.001,Math.abs(dx)),(h/2-safeY)/Math.max(.001,Math.abs(dy)));
      const edgeY=deck ? clamp(h*.5+dy*f,Math.min(h*.18,85)+57,h-112) : h*.5+dy*f;
      edge.style.transform=cap(w*.5+dx*f,edgeY);
      arrow.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
      set(edgeText,(behind?$t('Arkada · '):'')+dist);
    }
    const d=clamp(s.distance,100,950);
    b.set(p.x+p.fx*d,p.y+p.fy*d,p.z+p.fz*d).applyMatrix4(camera.matrixWorldInverse);
    hide(gate,b.z>=-1);
    b.applyMatrix4(camera.projectionMatrix);
    const gx=w*(.5+b.x*.5),gy=h*(.5-b.y*.5);
    if(!gate.hidden) {
      const radius=h*.5*camera.projectionMatrix.elements[5]*Math.tan(s.pilot.arc*DEG);
      gate.style.transform=cap(gx,gy)+' scale('+clamp(radius/100,.55,4).toFixed(3)+')';
    }
    if (touch) root.classList.toggle('gd-deck',state.cameraRig.view==='cockpit');
    root.classList.toggle('gd-in',s.inRing);
    root.classList.toggle('gd-active',s.inRing&&pressed);
    const danger=s.rivalMeter>.025;
    hide(shade,!danger);
    if(danger) shade.style.opacity=(.15+s.rivalMeter*.75).toFixed(2);
    hide(aura,s.shield<=0);
    if (guard.disabled!==(s.rest>0)) guard.disabled=s.rest>0;
    guard.classList.toggle('gd-urgent',danger && !guard.disabled);
    set(shieldText,s.shield>0?$t('Açık'):s.rest>0?Math.ceil(s.rest)+$t(' sn'):$t('Kalkan'));
    hide(rest,s.rest<=0);
    if(s.rest>0)rest.style.transform='scaleX('+(1-s.rest/SHIELD_REST).toFixed(3)+')';
    hide(threat,!danger);
    if(danger) risk.style.transform='scaleX('+s.rivalMeter+')';
    const ready=s.cooldown<=0;
    const msg=!ready?$t('Yenileniyor'):s.inRing?(pressed?$t('Işık darbesi'):touch?$t('Işığa bas'): $t('Boşluk tuşunu basılı tut')):danger?$t('Yön değiştir'):s.distance>RANGE?$t('Rakibe yaklaş'):behind?$t('Oku izle'):touch?$t('Çembere al'):$t('Rakibi çembere al');
    set(status,msg);
    set(small,touch?(auto?$t('Otomatik ışık açık'):$t('Oto ışık düğmesine dokun')):auto?$t('Otomatik ışık açık   ·   Enter ile kalkan'):$t('Boşluk · Işık       Enter · Kalkan'));
    meter.style.transform='scaleX('+(!ready?1-s.cooldown/RECOVERY:s.playerMeter)+')';
    if(last!==s.serial){
      last=s.serial;held=t;flash.hidden=false;
      const point=s.cue==='point', won=s.last==='you';
      const name=won?$t('Sen'):s.pilot.name;
      const final=(won?s.score:s.rivalScore)===GOAL-1;
      const series=won && s.combo>1?$t(' · Seri ×')+s.combo:'';
      set(flash,point?'+1 · '+name+(final?$t(' · Maç puanı'):series):
        s.cue==='golden'?$t('Altın puan'):s.cue==='save'?$t('Kalkan kurtarışı'):$t('Takipten çıktın'));
      flash.classList.toggle('lost',point&&!won);
      hit.hidden=!point;
      if(point) {
        hit.classList.toggle('lost',!won);
        hit.style.left=(won && onScreen?mx:w*.5)+'px'; hit.style.top=(won && onScreen?my:h*.5)+'px';
      }
    }
    if(!flash.hidden && t-held>1.15) flash.hidden=true;
    if(!hit.hidden) {
      const n=(t-held)*2.3;
      hit.hidden=n>=1;hit.style.opacity=String(1-n);
      hit.style.transform='scale('+(1+2*n)+')';
    }
    hide(pulse,!(onScreen && s.inRing && pressed));
    if(!pulse.hidden) pulse.style.transform=cap(mx,my)+' scale('+(1.95-s.playerMeter)+')';
  }
  return {cards,tab,setAuto,start,draw,hide:v=>{if(v)release();hide(root,v);},countdown:seconds=>{
    set(count,String(Math.ceil(seconds)));
  }};
}

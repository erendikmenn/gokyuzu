import * as THREE from 'three';
import { injectCSS } from '../ui/styles.js';
import { ready, RACK, FLARES, BELT } from './engagement.js';
import { AIRFRAMES } from './rules.js';
import { DUEL_CSS } from './style.js';
import { $t, DECIMAL } from '../i18n/index.js';

const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const set=(element,value)=>{if (element.textContent!==value) element.textContent=value;};
const hide=(element,value)=>{if (element.hidden!==value) element.hidden=value;};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function health(bar,hp) {
  const label=hp+'%';
  if (bar.textContent===label) return;
  bar.textContent=label;
  bar.style.setProperty('--hp',label);
  bar.classList.toggle('gd-critical',hp<=25);
}
const cap=(x,y)=>'translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0)';

export function duelOverlay({camera,state,goToMenu,touch,onPlay,onNew,onCommand}) {
  injectCSS('duel',DUEL_CSS);
  const root=document.createElement('div');
  root.className='gd'+(touch?' gd-touch':'');
  root.innerHTML=`
  <div class="gd-flight">
    <div class="gd-score" aria-label="${$t('Gövde durumu')}">
      <div class="gd-side"><strong>${$t('SEN')}</strong><span class="gd-me"></span></div>
      <div class="gd-side gd-foe"><span class="gd-them"></span><strong></strong></div>
    </div>
    <div class="gd-nose" hidden aria-hidden="true"><svg viewBox="0 0 28 14"><path d="M1 5H9L14 10L19 5H27M14 1V5"/></svg></div>
    <div class="gd-mark" hidden>
      <svg viewBox="-20 -20 40 40" aria-hidden="true">
        <path class="gd-contact" d="M-8 -6L0 -12L8 -6"/>
        <path class="gd-acquire" d="M-8 -15H-15V-8M8 -15H15V-8M15 8V15H8M-8 15H-15V8"/>
        <path class="gd-track" d="M-15 -15H15V15H-15ZM-20 0H-15M15 0H20"/>
        <path class="gd-seeker" d="M0 -8L8 0L0 8L-8 0Z"/>
      </svg>
      <span></span>
    </div>
    <div class="gd-edge" hidden><b><svg viewBox="0 0 22 20"><path d="M2 2L19 10L2 18L7 10Z"/></svg></b><span></span></div>
    <div class="gd-threat" hidden>
      <svg viewBox="-32 -32 64 64" aria-hidden="true">
        <path d="M0 -9V10M-9 3L0 -2L9 3M-4 9H4M0 -29V-23M0 23V29M-29 0H-23M23 0H29M-20 -20L-17 -17M20 20L17 17M-20 20L-17 17M20 -20L17 -17"/>
        <path class="gd-vector" d="M-6 -29L0 -18L6 -29ZM0 -18V-12"/>
      </svg>
      <div><b role="alert"></b><span></span><em></em></div>
    </div>
    <div class="gd-event" role="status" aria-live="polite" aria-atomic="true"></div>
    <div class="gd-dock">
      <button type="button" class="gd-gun"><kbd>1</kbd><b>${$t('TOP','weapon')}</b><span></span></button>
      <button type="button" class="gd-fire"><kbd>⌫</kbd><b>${$t('FÜZE')}</b><span></span></button>
      <button type="button" class="gd-flare"><kbd>Enter</kbd>FLARE<span></span></button>
    </div>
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
        <button type="button" class="gd-new" hidden>${$t('Yeni tur')}</button>
        <button type="button" class="gd-play"></button>
      </div>
    </section>
  </div>`;
  document.body.append(root);
  const el=sel=>root.querySelector(sel);
  const flight=el('.gd-flight'), count=el('.gd-count'), cover=el('.gd-cover'),play=el('.gd-play');
  const me=el('.gd-me'),them=el('.gd-them'),gun=el('.gd-gun'),belt=el('.gd-gun span');
  const nose=el('.gd-nose'),marker=el('.gd-mark'),label=el('.gd-mark span');
  const newRound=el('.gd-new'),fire=el('.gd-fire'),flare=el('.gd-flare');
  const ammo=el('.gd-fire span'),left=el('.gd-flare span'),warning=el('.gd-threat b'),bearing=el('.gd-threat span');
  const edge=el('.gd-edge'),arrow=el('.gd-edge b'),edgeText=el('.gd-edge span'),threat=el('.gd-threat'),vector=el('.gd-vector'),action=el('.gd-threat em');
  const flash=el('.gd-event');
  const a=new THREE.Vector3(), b=new THREE.Vector3();
  let w,h,last=0,held=0;
  const resize=()=>{w=innerWidth;h=innerHeight;};
  resize(); window.addEventListener('resize',resize);
  el('.gd-exit').onclick=goToMenu;
  play.onclick=onPlay;
  newRound.onclick=onNew;
  for (const [button,action] of [[fire,'fire'],[flare,'flare']]) {
    button.onclick=()=>{button.blur();onCommand(action);};
  }
  let pointer=null;
  gun.onpointerdown=e=>{
    if (pointer!==null || e.button!==0) return;
    e.preventDefault();
    pointer=e.pointerId;
    gun.setPointerCapture(pointer);
    onCommand('gun');
  };
  gun.onpointerup=gun.onpointercancel=gun.onlostpointercapture=e=>{
    if (pointer!==e.pointerId) return;
    pointer=null;onCommand('release');
  };
  gun.onclick=e=>{
    gun.blur();
    if (!e.detail) {onCommand('gun');onCommand('release');}
  };
  const cards=(s,record,awards=[])=>{
    pointer=null;
    const result=s.result;
    flight.hidden=true;count.hidden=true;cover.hidden=false;
    newRound.hidden=!result;
    set(el('.gd-kicker span'),$t('TUR ')+String(s.seed).padStart(4,'0'));
    set(el('.gd-foe strong'),s.pilot.name);
    set(el('.gd-side strong'),AIRFRAMES[state.def.id]);
    set(el('#gd-title'),!result?$t('Hava düellosu'):result.winner==='you'?$t('Düelloyu kazandın'):result.winner==='draw'?$t('Berabere'):$t`${s.pilot.name} kazandı`);
    const why={crash:$t('Uçak düştü'),down:result?.winner==='draw'?$t('İki uçak da düştü'):$t('Uçak vuruldu'),empty:$t('İki uçağın da mühimmatı bitti')};
    const mode=s.unlimited?$t('Sınırsız mühimmat'):$t('Sınırlı mühimmat');
    set(el('.gd-card p'),!result?state.spawn.name+' · '+AIRFRAMES[state.def.id]+' · '+s.pilot.level+' · '+mode:why[result.reason]+' · '+stamp(Math.floor(result.seconds+1e-6))+' · '+mode);
    const row=el('.gd-match');
    set(row.firstElementChild,$t('Sen'));set(row.lastElementChild,s.pilot.name);
    set(row.querySelector('b'),result?s.you.hp+'% – '+s.enemy.hp+'%':'VS');
    const note=el('.gd-brief');
    if (!result) {
      note.innerHTML=`<div><b>${touch?$t('TOP','weapon'):'1'}</b><span>${$t('Yakında burnu hedefe çevir ve basılı tut. Kilit gerekmez.')}</span></div>
        <div><b>${touch?$t('FÜZE'):'Backspace'}</b><span>${$t('Kare içinde baklava belirdiğinde ısı güdümlü füze atılabilir.')}</span></div>
        <div><b>${touch?'FLARE':'Enter'}</b><span>${$t('Radar kilidinden manevrayla çık. Füze gelince flare at.')}</span></div>
        <div><b>${$t('İki uçak')}</b><span></span></div>`;
      set(note.lastChild.lastChild,s.unlimited?$t('Sınırsız top, füze ve flare. Süre sınırı yok.'):$t`${BELT} mermi · ${RACK} füze · ${FLARES} flare · İkmal yok`);
    } else {
      note.innerHTML=`<div><b>${$t('Bu tur')}</b><span></span></div><div><b></b><span></span></div>`;
      set(note.querySelector('span'),$t`${result.strikes}/${result.rounds} top isabeti · ${s.you.hits}/${result.shots} füze isabeti · ${result.saves} flare kurtarışı`);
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
  function start() {
    play.blur();cover.hidden=true;count.hidden=false;flight.hidden=true;
    last=held=0;flash.hidden=true;
  }
  function draw(s,p) {
    hide(count,true);hide(flight,false);
    const t=s.elapsed;
    const {you,enemy}=s;
    health(me,you.hp);health(them,enemy.hp);
    if (s.result) {
      for (const panel of [marker,edge,nose,threat,flash]) hide(panel,true);
      fire.disabled=gun.disabled=flare.disabled=true;
      return;
    }
    const bot=s.bot;
    // All directions use the current camera matrix, even in free look and cockpit.
    camera.updateMatrixWorld();
    a.set(bot.x,bot.y,bot.z).applyMatrix4(camera.matrixWorldInverse);
    let dx=a.x,dy=-a.y;
    const behind=a.z>=0;
    a.applyMatrix4(camera.projectionMatrix);
    const mx=w*(.5+a.x*.5), my=h*(.5-a.y*.5);
    const safeX=Math.min(w*.21,180), safeY=Math.min(h*.26,132);
    const deck=touch && state.cameraRig.view==='cockpit';
    const underStrip=deck && Math.abs(mx-w*.5)<222 && my<Math.min(h*.19,90)+50;
    const onScreen=!behind && !underStrip && mx>34 && mx<w-34 && my>(touch?66:56) && my<h-40;
    hide(marker,!onScreen);hide(edge,onScreen);
    const dist=s.distance>999?(s.distance/1000).toFixed(1).replace('.',DECIMAL)+' km':Math.round(s.distance)+' m';
    if(onScreen){
      marker.style.transform=cap(mx,my);
      marker.classList.toggle('gd-left',mx>w-110);
      const mode=you.lock===1?'TRK':you.lock?'ACQ':'';
      set(label,mode?mode+'\n'+dist:dist);
      marker.style.setProperty('--capture',String(1+(1-you.lock)*.55));
    }else{
      if (Math.abs(dx)+Math.abs(dy)<.001) dy=1;
      const f=Math.min((w/2-safeX)/Math.max(.001,Math.abs(dx)),(h/2-safeY)/Math.max(.001,Math.abs(dy)));
      // The idle stick can reach higher than the gear and flap buttons.
      // Leave 18px below the arrow centre, a line of text and 4px clearance.
      const top=deck?Math.min(h*.18,85)+57:Math.min(h*.51,h>570?210:165);
      const controlsTop=touch && parseFloat(document.documentElement.style.getPropertyValue('--gkx-controls-top'));
      const limit=controlsTop ? controlsTop-38 : Math.max(top,h-112);
      const edgeY=clamp(h*.5+dy*f,Math.min(top,limit),limit);
      edge.style.transform=cap(w*.5+dx*f,edgeY);
      arrow.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
      set(edgeText,(behind?$t('Arkada · '):'')+dist);
    }
    // Project a small aircraft-axis reference. The sight follows the
    // aircraft's nose even while the pilot looks around the cockpit.
    const d=clamp(s.distance,120,1100);
    b.set(p.x+p.fx*d,p.y+p.fy*d,p.z+p.fz*d).applyMatrix4(camera.matrixWorldInverse);
    const visible=b.z<-1;
    if(visible) b.applyMatrix4(camera.projectionMatrix);
    const x=w*(.5+b.x*.5),y=h*(.5-b.y*.5);
    hide(nose,!visible);
    nose.classList.toggle('gd-aim',you.aligned && !!you.rounds);
    if(!nose.hidden) nose.style.transform=cap(x,y);
    if (touch) root.classList.toggle('gd-deck',state.cameraRig.view==='cockpit');
    const locked=you.lock===1, missile=enemy.shot;
    const incoming=missile && !missile.diverted && !missile.lost;
    const tracking=enemy.lock>0 && !missile && !enemy.reload;
    const danger=!!(incoming || tracking);
    root.classList.toggle('gd-in',you.lock>0);
    root.classList.toggle('gd-active',locked);
    root.classList.toggle('gd-ready',ready(you));
    hide(threat,!danger);
    if(danger) {
      const source=incoming?missile:bot;
      const angle=Math.atan2(source.x-p.x,p.z-source.z)-p.heading;
      const clock=(Math.round(angle*6/Math.PI)+24)%12||12;
      vector.setAttribute('transform','rotate('+Math.round(angle*180/Math.PI)+')');
      threat.classList.toggle('gd-incoming',!!incoming);
      set(warning,incoming?$t('FÜZE') : enemy.lock===1?$t('RADAR KİLİDİ'):$t('RADAR TAKİBİ'));
      const mode=incoming?'IR':enemy.lock===1?'STT':'RWR';
      const gap=incoming ? Math.round(Math.hypot(source.x-p.x,source.y-p.y,source.z-p.z)/10)*10 : 0;
      set(bearing,$t`Saat ${clock}`+(incoming?'  '+gap+' m':''));
      set(action,mode);
    }
    gun.disabled=!you.rounds;
    gun.classList.toggle('gd-firing',you.burst>0);
    set(belt,s.unlimited?'∞':String(you.rounds));
    fire.disabled=!ready(you);
    flare.disabled=!!you.rest || !you.flares;
    flare.classList.toggle('gd-urgent',!!incoming && !flare.disabled);
    set(ammo,s.unlimited?'IR ∞':'IR '+String(you.missiles).padStart(2,'0'));
    set(left,you.rest ? Math.ceil(you.rest)+$t(' sn') : s.unlimited?'∞':String(you.flares).padStart(2,'0'));
    if(last!==s.serial){
      last=s.serial;held=t;flash.hidden=false;
      const lost=s.cue==='damage';
      const events={hit:$t('İsabet'),damage:$t('Hasar aldın'),save:$t('Füze şaşırtıldı'),
        evade:$t('Takipten çıktın'),miss:$t('Füze ıskaladı'),decoy:$t('Rakip flare attı')};
      const text=events[s.cue];
      flash.hidden=!text;
      if(text)set(flash,text);
      flash.classList.toggle('lost',lost);
    }
    if(!flash.hidden && t-held>1.3) flash.hidden=true;
  }
  return {cards,tab,start,draw,hide:v=>hide(root,v),countdown:seconds=>{
    set(count,String(Math.ceil(seconds)));
  }};
}

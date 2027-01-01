import * as THREE from 'three';
import { injectCSS } from '../ui/styles.js';
import { MIN_RANGE, RANGE, ready } from './engagement.js';
import { LIMIT, GOAL, DEG, AIRFRAMES, EXTRA } from './rules.js';
import { DUEL_CSS } from './style.js';
import { $t, DECIMAL } from '../i18n/index.js';

const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const set=(element,value)=>{if (element.textContent!==value) element.textContent=value;};
const hide=(element,value)=>{if (element.hidden!==value) element.hidden=value;};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const health=n=>'▰'.repeat(GOAL-n)+'▱'.repeat(n);
const cap=(x,y)=>'translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0)';

export function duelOverlay({camera,state,goToMenu,touch,onPlay,onNew,onCommand}) {
  injectCSS('duel',DUEL_CSS);
  const root=document.createElement('div');
  root.className='gd'+(touch?' gd-touch':'');
  root.innerHTML=`
  <div class="gd-flight">
    <div class="gd-score" aria-label="${$t('Skor')}">
      <div class="gd-side"><strong>${$t('SEN')}</strong><span class="gd-me"></span></div>
      <div class="gd-time"><small>${'DOGFIGHT'}</small><b>02:00</b></div>
      <div class="gd-side gd-foe"><span class="gd-them"></span><strong></strong></div>
    </div>
    <div class="gd-gate"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="none" stroke="currentColor" stroke-width=".7" stroke-dasharray="3 4"/><path fill="none" stroke="currentColor" stroke-width="1" d="M43 1.5Q50 .6 57 1.5M43 98.5Q50 99.4 57 98.5M1.5 43Q.6 50 1.5 57M98.5 43Q99.4 50 98.5 57"/></svg></div>
    <div class="gd-mark"><i></i><span></span></div>
    <div class="gd-edge"><b>➤</b><span></span></div>
    <div class="gd-threat" hidden><b role="alert"></b><span></span><i></i></div>
    <div class="gd-hit"></div>
    <div class="gd-event" role="status" aria-live="polite" aria-atomic="true"></div>
    <button type="button" class="gd-radar" aria-pressed="false"><kbd>F8</kbd>RADAR</button>
    <div class="gd-dock">
      <div class="gd-status"><strong></strong><div><i></i></div><small></small></div>
      <button type="button" class="gd-fire"><kbd>⌫</kbd><b>${$t('ATEŞ')}</b><span></span></button>
      <button type="button" class="gd-flare"><kbd>Enter</kbd>FLARE<span></span></button>
    </div>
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
        <button type="button" class="gd-new" hidden>${$t('Yeni tur')}</button>
        <button type="button" class="gd-play"></button>
      </div>
    </section>
  </div>`;
  document.body.append(root);
  const el=sel=>root.querySelector(sel);
  const flight=el('.gd-flight'), count=el('.gd-count'), cover=el('.gd-cover'),play=el('.gd-play');
  const me=el('.gd-me'),them=el('.gd-them'),time=el('.gd-time b'),clockTitle=el('.gd-time small');
  const radar=el('.gd-radar'),gate=el('.gd-gate'),marker=el('.gd-mark'),label=el('.gd-mark span');
  const newRound=el('.gd-new'),shade=el('.gd-risk'),fire=el('.gd-fire'),flare=el('.gd-flare');
  const ammo=el('.gd-fire span'),left=el('.gd-flare span'),warning=el('.gd-threat b'),bearing=el('.gd-threat span');
  const edge=el('.gd-edge'),arrow=el('.gd-edge b'),edgeText=el('.gd-edge span'),threat=el('.gd-threat'),risk=el('.gd-threat i');
  const status=el('.gd-status strong'),small=el('.gd-status small'),meter=el('.gd-status i'),flash=el('.gd-event');
  const hit=el('.gd-hit');
  const a=new THREE.Vector3(), b=new THREE.Vector3();
  let w,h,last=0,held=0;
  const resize=()=>{w=innerWidth;h=innerHeight;};
  resize(); window.addEventListener('resize',resize);
  el('.gd-exit').onclick=goToMenu;
  play.onclick=onPlay;
  newRound.onclick=onNew;
  for (const [button,action] of [[radar,'radar'],[fire,'fire'],[flare,'flare']]) {
    button.onclick=()=>{button.blur();onCommand(action);};
  }
  const cards=(s,record,awards=[])=>{
    const result=s.result;
    flight.hidden=true;count.hidden=true;cover.hidden=false;
    newRound.hidden=!result;
    set(el('.gd-kicker span'),$t('TUR ')+String(s.seed).padStart(4,'0'));
    set(el('.gd-foe strong'),s.pilot.name);
    set(el('#gd-title'),!result?$t('Hava düellosu'):result.winner==='you'?$t('Düelloyu kazandın'):result.winner==='draw'?$t('Berabere'):$t`${s.pilot.name} kazandı`);
    const why={crash:$t('Uçak düştü'),points:$t('Uçak vuruldu'),time:$t('Süre doldu'),golden:$t('Son isabet'),tie:$t('Uzatma bitti')};
    set(el('.gd-card p'),!result?state.spawn.name+' · '+AIRFRAMES[state.def.id]+' · '+s.pilot.level:why[result.reason]+' · '+stamp(Math.floor(result.seconds+1e-6))+$t(' · En iyi seri ')+result.bestCombo);
    const row=el('.gd-match');
    set(row.firstElementChild,$t('Sen'));set(row.lastElementChild,s.pilot.name);set(row.querySelector('b'),result?result.score+' – '+result.rivalScore:'VS');
    const note=el('.gd-brief');
    if (!result) {
      note.innerHTML=`<div><b>${touch?'RADAR':'F8'}</b><span>${$t('Radarı aç ve rakibi nişangâhta tut.')}</span></div>
        <div><b>${touch?$t('ATEŞ'):'Backspace'}</b><span>${$t('Yeşil kare kapanınca ısı güdümlü füze at.')}</span></div>
        <div><b>${touch?'FLARE':'Enter'}</b><span>${$t('Radar kilidinden manevrayla çık. Füze gelince flare at.')}</span></div>
        <div><b>${stamp(LIMIT)}</b><span>${$t`${GOAL} isabet kaydeden veya süre bitince önde olan kazanır.`}</span></div>`;
    } else {
      note.innerHTML=`<div><b>${$t('Bu tur')}</b><span></span></div><div><b></b><span></span></div>`;
      set(note.querySelector('span'),$t`${result.shots} atış · ${result.evades} kaçış · ${result.saves} flare kurtarışı`);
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
    last=held=0;flash.hidden=true;hit.hidden=true;
  }
  function draw(s,p) {
    hide(count,true);hide(flight,false);
    const t=s.elapsed;
    const {you,enemy}=s;
    set(me,health(s.rivalScore));set(them,health(s.score));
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
      set(label,(you.lock===1?'TRK  ':you.lock?'ACQ  ':'')+dist);
    }else{
      if (Math.abs(dx)+Math.abs(dy)<.001) dy=1;
      const f=Math.min((w/2-safeX)/Math.max(.001,Math.abs(dx)),(h/2-safeY)/Math.max(.001,Math.abs(dy)));
      // Leave room for the complete arrow and label between the warning
      // above and the two rows of controls on small landscape screens.
      const top=deck?Math.min(h*.18,85)+57:Math.min(h*.51,h>570?210:165);
      const bottom=touch && w<=640 ? 145 : 112;
      const edgeY=clamp(h*.5+dy*f,top,Math.max(top,h-bottom));
      edge.style.transform=cap(w*.5+dx*f,edgeY);
      arrow.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
      set(edgeText,(behind?$t('Arkada · '):'')+dist);
    }
    const d=clamp(s.distance,100,950);
    b.set(p.x+p.fx*d,p.y+p.fy*d,p.z+p.fz*d).applyMatrix4(camera.matrixWorldInverse);
    hide(gate,!you.radar || b.z>=-1);
    b.applyMatrix4(camera.projectionMatrix);
    const gx=w*(.5+b.x*.5),gy=h*(.5-b.y*.5);
    if(!gate.hidden) {
      const radius=h*.5*camera.projectionMatrix.elements[5]*Math.tan(s.pilot.arc*DEG);
      gate.style.transform=cap(gx,gy)+' scale('+clamp(radius/100,.55,4).toFixed(3)+')';
    }
    if (touch) root.classList.toggle('gd-deck',state.cameraRig.view==='cockpit');
    const locked=you.lock===1, missile=enemy.shot;
    const incoming=missile && !missile.diverted && !missile.lost;
    const tracking=enemy.lock>0 && !missile && !enemy.reload;
    const danger=!!(incoming || tracking);
    root.classList.toggle('gd-in',you.lock>0);
    root.classList.toggle('gd-active',locked);
    radar.setAttribute('aria-pressed',String(you.radar));
    hide(shade,!danger);hide(threat,!danger);
    if(danger) {
      const source=incoming?missile:bot;
      const angle=Math.atan2(source.x-p.x,p.z-source.z)-p.heading;
      const clock=(Math.round(angle*6/Math.PI)+24)%12||12;
      const bar=incoming ? missile.age/missile.duration : enemy.lock;
      shade.style.opacity=(incoming ? .75 : .12+bar*.3).toFixed(2);
      threat.classList.toggle('gd-incoming',!!incoming);
      set(warning,incoming?$t('FÜZE') : enemy.lock===1?$t('RADAR KİLİDİ'):$t('RADAR TAKİBİ'));
      const advice=incoming && you.flares && !you.rest?'FLARE':$t('MANEVRA');
      const gap=incoming ? Math.round(Math.hypot(source.x-p.x,source.y-p.y,source.z-p.z)/10)*10 : 0;
      set(bearing,$t`Saat ${clock}`+(incoming?' · '+gap+' m':'')+' · '+advice);
      risk.style.transform='scaleX('+bar+')';
    }
    fire.disabled=!ready(you);
    flare.disabled=!!you.rest || !you.flares;
    flare.classList.toggle('gd-urgent',!!incoming && !flare.disabled);
    set(ammo,'IR ×'+you.missiles);
    set(left,you.rest ? Math.ceil(you.rest)+$t(' sn') : '×'+you.flares);
    const msg=!you.missiles?$t`İkmal ${Math.ceil(you.reload)} sn`:you.shot?$t('Füze havada'):
      !you.radar?$t('Radarı aç'):locked?$t('Kilit tamam'):you.lock?$t('Kilitleniyor'):
      s.distance<MIN_RANGE?$t('Çok yakın'):s.distance>RANGE?$t('Rakibe yaklaş'):$t('Hedefe dön');
    set(status,msg);
    set(small,locked?'TRK  /  IR':you.lock?'ACQ  /  IR':you.radar?'RDR  /  SCAN':'RDR  /  OFF');
    meter.style.transform='scaleX('+you.lock+')';
    if(last!==s.serial){
      last=s.serial;held=t;flash.hidden=false;
      const won=s.cue==='hit', lost=s.cue==='damage';
      const events={hit:$t('İsabet'),damage:$t('Hasar aldın'),golden:$t('Son isabet'),save:$t('Füze şaşırtıldı'),
        evade:$t('Takipten çıktın'),miss:$t('Füze ıskaladı'),decoy:$t('Rakip flare attı')};
      const text=events[s.cue];
      flash.hidden=!text;
      if(text)set(flash,text);
      flash.classList.toggle('lost',lost);
      hit.hidden=!won&&!lost;
      if(won||lost) {
        hit.classList.toggle('lost',lost);
        hit.style.left=(won && onScreen?mx:w*.5)+'px'; hit.style.top=(won && onScreen?my:h*.5)+'px';
      }
    }
    if(!flash.hidden && t-held>1.15) flash.hidden=true;
    if(!hit.hidden) {
      const n=(t-held)*2.3;
      hit.hidden=n>=1;hit.style.opacity=String(1-n);
      hit.style.transform='scale('+(1+2*n)+')';
    }
  }
  return {cards,tab,start,draw,hide:v=>hide(root,v),countdown:seconds=>{
    set(count,String(Math.ceil(seconds)));
  }};
}

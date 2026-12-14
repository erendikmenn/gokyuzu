// A local mission adapter: the existing SimHost continues to own all player physics.
// Keep the computer pilot, score, visuals and replay entirely in the browser.
import * as THREE from 'three';
import { createMatch, launchMatch, stepMatch, shield, STEP, DEG } from './rules.js';
import { createRacer } from './racer.js';
import { duelOverlay } from './overlay.js';

function readRecord(key) {
  let r;
  try { r=JSON.parse(localStorage.getItem(key)); } catch { /* storage is optional */ }
  const valid=v=>Number.isSafeInteger(v)&&v>=0?v:0;
  return { played:valid(r?.played),wins:valid(r?.wins),best:valid(r?.best) };
}

export function createDuel(ctx) {
  const {state,scene,input,audio,level,touch,resetFlight}=ctx;
  const store='gokyuzu.duel.v1.'+level;
  const record=readRecord(store);
  const racer=createRacer(scene,touch);
  const dir=new THREE.Vector3();
  const p={};
  let phase='loading', match, countdown=0, remaining=0, floor=0, floorAge=0;
  let held=false, auto=touch, replay=false, run=0, placed=false;
  const obscured=()=>!!(state.paused || state.helpVisible || state.navMap?.isOpen || document.hidden);
  const hud=duelOverlay({...ctx,onPlay:play,onAuto:toggleAuto,onShield:protect});
  hud.hide(true);hud.setAuto(auto);
  function readPlayer(){
    const f=state.view, v=f.velocity;
    dir.set(0,0,-1).applyQuaternion(f.quaternion);
    p.x=f.position.x;p.y=f.position.y;p.z=f.position.z;
    p.heading=f.heading*DEG;p.speed=Math.hypot(v.x,v.y,v.z);
    p.fx=dir.x;p.fy=dir.y;p.fz=dir.z;
    p.crashed=f.crashed;
  }
  function atStart(){
    readPlayer();
    launchMatch(match,p);
    racer.update(match.bot,0,true);
    placed=true;
  }
  function stop(value) {
    held=false;audio.setPaused(value,'mission');
  }
  function prepare(){
    match=createMatch(level,++run); remaining=0;floorAge=0;floor=0;placed=false;
    const s=state.spawn;
    state.view.reset({x:s.x,z:s.z,heading:s.heading,altitude:s.altitude,speed:state.def.spec.spawnSpeed},state.world);
    state.view.setAssist?.(state.settings?.assist!==false);
    state.simHost.afterSync(atStart);
    if(phase!=='loading'){
      phase='brief';stop(true);hud.cards(match,record);
      if(replay) { replay=false;play(); }
    }
  }
  function play() {
    if (phase==='result') { replay=true;resetFlight();return; }
    if (phase!=='brief')return;
    phase='countdown';countdown=2.7;
    hud.start();hud.countdown(countdown);hud.setAuto(auto);
    state.cameraRig.select('chase');
  }
  function toggleAuto(){
    if (phase!=='run') return;
    auto=!auto;hud.setAuto(auto);
  }
  function protect(){
    if(phase==='run'&&!obscured()) shield(match);
  }
  function finish() {
    phase='result';stop(true);
    record.played++; if(match.result.winner==='you')record.wins++;
    record.best=Math.max(record.best,match.bestCombo);
    try{localStorage.setItem(store,JSON.stringify(record));}catch{/* private mode */}
    hud.cards(match,record);
  }
  function key(e) {
    if(e.code==='Space' && e.type==='keyup')held=false;
    if(phase==='loading'||obscured()||e.metaKey||e.ctrlKey||e.altKey) return;
    if(phase==='brief' || phase==='result'){
      if(e.code==='Tab') {
        e.stopImmediatePropagation();
        return;
      }
      if(e.code==='Escape' && e.type==='keydown'){e.preventDefault();e.stopImmediatePropagation();ctx.goToMenu();return;}
      if (e.target.closest?.('.gd-buttons button') && (e.code==='Enter'||e.code==='Space')) {
        e.preventDefault();e.stopImmediatePropagation();
        if(e.type==='keydown'&&!e.repeat)e.target.closest('.gd-buttons button').click();
        return;
      }
      if (e.code==='Enter'||e.code==='NumpadEnter'){
        e.preventDefault();e.stopImmediatePropagation();
        if(e.type==='keydown'&&!e.repeat)play();
      }
      return;
    }
    if (e.code==='Space' || e.code==='Enter' || e.code==='NumpadEnter'){
      e.preventDefault();e.stopImmediatePropagation();
      if (e.code==='Space') held=e.type==='keydown';
      else if (e.type==='keydown'&&!e.repeat) protect();
    }
  }
  window.addEventListener('keydown',key,true);
  window.addEventListener('keyup',key,true);
  window.addEventListener('blur',()=>{held=false;});
  input.setExtraBindings([{keys:'Boşluk',touch:'Işık',label:'Dogfight · çemberde ışık darbesi'},
    {keys:'Enter',touch:'Kalkan',label:'Dogfight · kısa süreli kalkan'}]);
  return {
    mission:{id:'dogfight'},
    get hold(){return phase!=='run' || obscured();},
    get phase(){return phase;},
    get match(){return match;},
    resetFlight:prepare,
    claimCrash:()=>true,
    begin(){
      if(!placed)atStart();
      phase='brief'; stop(true);hud.hide(false);hud.cards(match,record);
      if(ctx.autoStart)play();
    },
    update(dt,{paused}) {
      if (phase==='loading')return;
      const covered=paused||obscured();
      hud.hide(covered);
      if (covered || !placed) {held=false;return;}
      if (phase==='countdown'){
        countdown-=dt;
        if(countdown>0){hud.countdown(countdown);return;}
        const down=held;
        phase='run';stop(false);held=down;
      }
      if(phase!=='run')return;
      readPlayer();
      if((floorAge-=dt)<=0) {
        floorAge=.25;
        const b=match.bot;
        floor=state.world.terrain?.getHeight?.(b.x+Math.sin(b.heading)*280,b.z-Math.cos(b.heading)*280)||0;
      }
      remaining=Math.min(.15,remaining+dt);
      while (remaining>=STEP && !match.result) {
        stepMatch(match,p,held||auto,STEP,floor);
        remaining-=STEP;
      }
      racer.update(match.bot,match.elapsed);
      racer.light(match,p);
      if(match.result)finish();
      else hud.draw(match,p,held||auto);
    },
    status(){return {id:'dogfight',phase,score:match.score,rival:match.rivalScore,auto,held,elapsed:match.elapsed};}
  };
}

// A local mission adapter: the existing SimHost continues to own all player physics.
// Keep the computer pilot, score, visuals and replay entirely in the browser.
import * as THREE from 'three';
import { createMatch, launchMatch, stepFrame, shield, DEG, roundNumber, newRound } from './rules.js';
import { createRacer } from './racer.js';
import { duelOverlay } from './overlay.js';
import { finishRecord, readRecord } from './record.js';
import { trackEvent } from '../core/telemetry.js';
import { explainCrash } from '../ui/hints.js';

export function createDuel(ctx) {
  const {state,scene,input,audio,level,touch,resetFlight}=ctx;
  const store='gokyuzu.duel.v1.'+level;
  // statistics: start, win / lose / draw (why, score, seconds), quit = the page was left or the round restarted
  const area=ctx.map==='tr'?String(state.spawn?.city||'').toLowerCase():ctx.map;
  // `as` 1 = with assisted flight on; a round lost in a crash adds `r`, what was hit or went wrong (the codes of explainCrash)
  const track=(st,more)=>trackEvent('duel',{st,lv:level,ar:area,ac:state.choice?.aircraftId,as:state.view.assist?.on?1:0,...more});
  const quit=why=>{if(phase==='run'||phase==='countdown')track('quit',{why,sec:Math.round(match.elapsed)});};
  window.addEventListener('pagehide',()=>quit('page'));
  const record=readRecord(store);
  const racer=createRacer(scene,touch);
  const dir=new THREE.Vector3();
  const p={};
  let phase='loading', match, countdown=0;
  let held=false, pointer=false, auto=state.choice.autoLight??touch, replay=false, placed=false, heard=0;
  let seed=roundNumber(state.choice.round??1+Math.floor(Math.random()*9999));
  const obscured=()=>!!(state.paused || state.helpVisible || state.navMap?.isOpen || document.hidden);
  const hud=duelOverlay({...ctx,onPlay:play,onNew:()=>{seed=newRound(seed);play();},onAuto:toggleAuto,onShield:protect,
    onLight:down=>{pointer=down&&phase==='run'&&!obscured();}});
  const sampleFloor=b=>state.world.terrain?.getHeight?.(b.x+Math.sin(b.heading)*280,b.z-Math.cos(b.heading)*280)||0;
  const currentPlayer=()=>p, lightPressed=()=>held||pointer||auto;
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
    held=pointer=false;audio.setPaused(value,'mission');
  }
  function prepare(){
    quit('restart');
    match=createMatch(level,seed);placed=false;heard=0;
    const s=state.spawn;
    state.view.reset({x:s.x,z:s.z,heading:s.heading,altitude:s.altitude,speed:state.def.spec.spawnSpeed},state.world);
    state.view.setAssist?.(state.settings?.assist===true);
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
    track('start');
    hud.start();hud.countdown(countdown);hud.setAuto(auto);
    state.cameraRig.select('chase');
  }
  function toggleAuto(){
    if ((phase!=='run' && phase!=='brief') || obscured()) return;
    auto=!auto;pointer=false;hud.setAuto(auto);
  }
  function protect(){
    if(phase==='run'&&!obscured()&&shield(match)) audio.play('click');
  }
  let unread=0;   // s: the keys of the light and the shield, pressed as the round ends, do not close the result nobody has read
  function finish() {
    phase='result';unread=0.9;stop(true);
    const r=match.result;
    track(r.winner==='you'?'win':r.winner==='draw'?'draw':'lose',{why:r.reason,sc:`${r.score}-${r.rivalScore}`,sec:Math.round(r.seconds),
      ...(r.reason==='crash'?{r:explainCrash(state.view.crashReason,state.def.category).code}:{})});
    const awards=finishRecord(record,match.result);
    try{localStorage.setItem(store,JSON.stringify(record));}catch{/* private mode */}
    hud.cards(match,record,awards);
  }
  function key(e) {
    if(e.code==='Space' && e.type==='keyup')held=false;
    // (Ctrl only over the cards: in the round a Mac's player holds it to throttle back, src/flight/input.js)
    if(phase==='loading'||obscured()||e.metaKey||e.altKey||e.ctrlKey&&phase!=='run'&&phase!=='countdown') return;
    if(phase==='result' && unread>0 && (e.code==='Enter'||e.code==='NumpadEnter'||e.code==='Space')){e.preventDefault();e.stopImmediatePropagation();return;}
    if(phase==='brief' || phase==='result'){
      if(e.code==='Tab') {
        e.preventDefault();e.stopImmediatePropagation();
        if(e.type==='keydown')hud.tab(e.shiftKey);
        return;
      }
      if(e.code==='Escape' && e.type==='keydown'){e.preventDefault();e.stopImmediatePropagation();ctx.goToMenu();return;}
      if (e.target.closest?.('.gd-card button') && (e.code==='Enter'||e.code==='Space'||e.code==='NumpadEnter')) {
        e.preventDefault();e.stopImmediatePropagation();
        if(e.type==='keydown'&&!e.repeat)e.target.closest('.gd-card button').click();
        return;
      }
      if (e.code==='Enter'||e.code==='NumpadEnter'){
        e.preventDefault();e.stopImmediatePropagation();
        if(e.type==='keydown'&&!e.repeat)play();
      }
      if(e.type==='keydown') e.stopImmediatePropagation();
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
  window.addEventListener('blur',()=>{held=pointer=false;});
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
      if (covered || !placed) {held=pointer=false;return;}
      if (phase==='countdown'){
        countdown-=dt;
        if(countdown>0){hud.countdown(countdown);return;}
        const down=held;
        phase='run';stop(false);held=down;
      }
      if(phase==='result')unread-=dt;
      if(phase!=='run')return;
      readPlayer();
      stepFrame(match,dt,currentPlayer,lightPressed,sampleFloor);
      racer.update(match.bot,match.elapsed);
      racer.light(match,p);
      if(heard!==match.serial) {
        heard=match.serial;
        if(match.cue!=='save') audio.play('click');
      }
      if(match.result)finish();
      else hud.draw(match,p,lightPressed());
    },
    status(){return {id:'dogfight',phase,score:match.score,rival:match.rivalScore,seed,auto,held:held||pointer,elapsed:match.elapsed};}
  };
}

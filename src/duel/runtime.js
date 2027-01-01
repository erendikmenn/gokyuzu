// A local mission adapter: the existing SimHost continues to own all player physics.
// Keep the computer pilot, score, visuals and replay entirely in the browser.
import * as THREE from 'three';
import { createMatch, launchMatch, stepFrame, fire, flare, trigger, DEG, roundNumber, newRound } from './rules.js';
import { duelEffects } from './effects.js';
import { createRacer } from './racer.js';
import { duelOverlay } from './overlay.js';
import { finishRecord, readRecord } from './record.js';
import { trackEvent } from '../core/telemetry.js';
import { $t } from '../i18n/index.js';

export function createDuel(ctx) {
  const {state,scene,input,audio,level,touch,resetFlight}=ctx;
  const store='gokyuzu.duel.v1.'+level;
  // statistics: start, win / lose / draw (why, score, seconds), quit = the page was left or the round restarted
  const area=ctx.map==='tr'?String(state.spawn?.city||'').toLowerCase():ctx.map;
  const track=(st,more)=>trackEvent('duel',{st,lv:level,ar:area,ac:state.choice?.aircraftId,...more});
  const quit=why=>{if(phase==='run'||phase==='countdown')track('quit',{why,sec:Math.round(match.elapsed)});};
  window.addEventListener('pagehide',()=>quit('page'));
  const record=readRecord(store);
  const racer=createRacer(scene,touch,ctx.camera);
  const effects=duelEffects(ctx,racer.plane);
  const dir=new THREE.Vector3();
  const p={};
  let phase='loading', match, countdown=0, aftermath=0;
  let replay=false, placed=false, awards;
  let seed=roundNumber(state.choice.round??1+Math.floor(Math.random()*9999));
  const obscured=()=>!!(state.paused || state.helpVisible || state.navMap?.isOpen || state.warming || state.leaving || document.hidden);
  const hud=duelOverlay({...ctx,onPlay:play,onNew:()=>{seed=newRound(seed);play();},onCommand:command});
  const sampleFloor=b=>state.world.terrain?.getHeight?.(b.x+Math.sin(b.heading)*280,b.z-Math.cos(b.heading)*280)||0;
  const previous={}, sample={};
  function currentPlayer(time,fraction) {
    // The host publishes one snapshot per frame. Substeps need distinct
    // positions at 24/30 Hz, notably when crossing the missile's path.
    sample.x=previous.x+(p.x-previous.x)*fraction;
    sample.y=previous.y+(p.y-previous.y)*fraction;
    sample.z=previous.z+(p.z-previous.z)*fraction;
    const turn=p.heading-previous.heading;
    sample.heading=previous.heading+Math.atan2(Math.sin(turn),Math.cos(turn))*fraction;
    sample.fx=previous.fx+(p.fx-previous.fx)*fraction;
    sample.fy=previous.fy+(p.fy-previous.fy)*fraction;
    sample.fz=previous.fz+(p.fz-previous.fz)*fraction;
    sample.speed=p.speed;sample.crashed=p.crashed;
    return sample;
  }
  hud.hide(true);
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
    if (value) effects.silence();
    audio.setPaused(value,'mission');
  }
  function prepare(){
    quit('restart');
    match=createMatch(level,seed,state.choice.duelAmmo);placed=false;effects.clear();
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
    hud.start();hud.countdown(countdown);
    state.cameraRig.select('chase');
  }
  function stopGun() {
    if (!match) return;
    match.you.trigger=match.you.tap=false;
  }
  window.addEventListener('blur',stopGun);
  document.addEventListener('visibilitychange',stopGun);
  function command(action) {
    if (action==='release') { if(match)trigger(match,false);return; }
    if (phase!=='run' || obscured() || !placed || state.view.crashed) return;
    if (action==='gun') trigger(match,true);
    if (action==='fire') fire(match,p);
    if (action==='flare') flare(match,p);
  }
  function saveResult() {
    const r=match.result;
    track(r.winner==='you'?'win':r.winner==='draw'?'draw':'lose',{why:r.reason,sc:`${r.score}-${r.rivalScore}`,sec:Math.round(r.seconds)});
    awards=finishRecord(record,match.result);
    try{localStorage.setItem(store,JSON.stringify(record));}catch{/* private mode */}
  }
  function finish() {
    phase='result';stop(true);
    hud.cards(match,record,awards);
  }
  function key(e) {
    if (actions[e.code]==='gun' && e.type==='keyup') command('release');
    // (Ctrl only over the cards: in the round a Mac's player holds it to throttle back, src/flight/input.js)
    if(phase==='loading'||obscured()||e.metaKey||e.altKey||e.ctrlKey&&phase!=='run'&&phase!=='countdown') return;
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
    if (e.isComposing || e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
    const action=actions[e.code];
    if (action) {
      e.preventDefault();e.stopImmediatePropagation();
      if (e.type==='keydown' && !e.repeat) command(action);
    }
  }
  const actions={Digit1:'gun',Numpad1:'gun',Backspace:'fire',Enter:'flare',NumpadEnter:'flare'};
  window.addEventListener('keydown',key,true);
  window.addEventListener('keyup',key,true);
  input.setExtraBindings([
    {keys:'1',touch:$t('TOP','weapon'),label:$t('Dogfight · seri top atışı için basılı tut')},
    {keys:'Backspace',touch:$t('FÜZE'),label:$t('Dogfight · kilitli hedefe füze at')},
    {keys:'Enter',touch:'FLARE',label:$t('Dogfight · gelen füzeyi flare ile şaşırt')}
  ],'duel');
  return {
    mission:{id:'dogfight'},
    prepare:()=>Promise.all([effects.prepare(),racer.prepare(ctx.loader)]),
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
      if (covered || !placed) {stopGun();effects.silence();return;}
      if (phase==='countdown'){
        countdown-=dt;
        if(countdown>0){hud.countdown(countdown);return;}
        // The host still held the player for this entire frame. Advance
        // both pilots together starting with the next flight snapshot.
        phase='run';stop(false);hud.draw(match,p);return;
      }
      if(phase==='impact'){
        aftermath+=dt;
        effects.impact(match,dt,aftermath);
        if (aftermath>=1.6) finish();
        return;
      }
      if(phase!=='run')return;
      Object.assign(previous,p);
      readPlayer();
      const before=match.elapsed;
      stepFrame(match,dt,currentPlayer,sampleFloor);
      racer.update(match.bot,match.elapsed);
      effects.update(match,match.elapsed-before);
      // Credit the outcome at impact. Only the card waits for the animation.
      if (match.result) saveResult();
      if (match.result?.reason==='down' && ctx.webgl) {
        phase='impact';aftermath=0;
        hud.draw(match,p);
      } else if(match.result)finish();
      else hud.draw(match,p);
    },
    status(){return {id:'dogfight',phase,score:match.score,rival:match.rivalScore,seed,elapsed:match.elapsed,
      health:match.you.hp,rivalHealth:match.enemy.hp,rounds:match.you.rounds,unlimited:match.unlimited,
      locked:match.you.lock===1,missiles:match.you.missiles,flares:match.you.flares};}
  };
}

import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { distance, groundGame, land, models } from './ground-game.mjs';
import { atStand } from '../src/ground/stands.js';
import { sample } from './world-airfield-fixtures.mjs';
import { createOnboarding } from '../src/ui/tutorial.js';
import { patchSettings } from '../src/core/settings.js';
import { gateLoad } from '../src/ground/gate-load.js';
import jet from '../src/aircraft/a350/spec.js';

// A gate start skips the runway lesson. The assist HUD may attach after
// the ground panel, and the player can also change the setting during taxi.
for(const make of models)for(const manual of [true,false]){
  const g=groundGame('LTFM',{make,configure(state){ state.gateLoad=gateLoad(jet,null,false); }});
  const {ops,state,document,f,until,press,permit,step}=g;
  state.groundOps=ops;globalThis.__game=state;
  const o=createOnboarding(document.body,{input:{on(){},state:g.lever}});
  const update=()=>{o.update(.1,f,{view:'exterior'});step(.1);};
  state.settings=patchSettings({assist:manual});
  if(!manual)update();
  ops.beginGate();update();
  if(!manual){state.settings=patchSettings({assist:true});update();}
  assert.ok(!f.assist?.on,'late attach or a settings change must respect ground control');
  until('connect');press('skip');permit('push','next');
  until('start');press('next');permit('route','autoTaxi');
  until('taxiOut',()=>ops.active.driver.travelled>20);
  assert.ok(!f.assist?.on);
  if(manual){
    press('manual');update();
    assert.ok(!f.assist?.on && ops.manualTaxi && state.settings.assist);
    assert.equal(o.assist.debug().chip.state,'off','saved preference is not active during manual taxi');
    state.settings=patchSettings({tutorial:false});update();
    assert.ok(!f.assist?.on,'an unrelated setting must not reapply the saved preference');
    const chip=document.querySelector('.gka-chip-main');
    chip.dispatchEvent(new g.Ev('click',{isTrusted:false}));update();
    assert.ok(!f.assist?.on);
    chip.click();update();
    assert.ok(f.assist?.on,'the player can explicitly re-enable the paused assist');
    assert.equal(o.assist.debug().chip.state,'on');
  } else {
    permit('holdShort','lineUp');permit('ready','depart');update();
    assert.ok(!ops.manualTaxi && f.assist.on);
    assert.equal(o.assist.debug().chip.state,'on');
  }
  delete globalThis.__game;g.dispose();
}
console.log('PASS assist setting waits for the runway handover and stays off in manual taxi');

for (const id of ['LTFJ','ZZGR']) {
  const g=groundGame(id,{assist:true});
  const {ops,f,press,permit,until,lever,gate}=g;
  assert.equal(g.request(),true);
  assert.equal(ops.active.stop.ref,id==='LTFJ'?'14':'01');
  assert.equal(ops.active.phase,'parked');
  press('next');until('connect');
  press('skip');permit('push','next');
  until('start');press('next');until('route');
  assert.ok(!ops.active.driver && !ops.active.atc && !g.button('autoTaxi'));
  assert.ok(f.parkingBrake && distance(f.position,gate)>45);
  press('next');
  assert.ok(!ops.active && !g.state.owner && !f.assist.on,'free taxi must not command takeoff power');
  lever.throttle=.3;
  for(let i=0;i<60;i++)g.step(.1);
  assert.ok(f.groundSpeed>.1 && f.groundSpeed<6 && !f.parkingBrake);
  g.dispose();
  console.log('PASS',id,'push and manual release with no surveyed route');
}

// A visible assigned stand and its local apron can outlive the nav data.
{
  const g=groundGame('LTFJ',{configure(state){state.world.runways=null;delete state.navMap;}});
  assert.ok(g.request());
  g.press('next');g.until('connect');g.press('skip');
  g.permit('push','next');
  g.until('start');g.press('next');g.until('route');
  assert.ok(!g.ops.active.departure && !g.button('route'));
  g.press('next');
  assert.ok(!g.ops.active && !g.state.owner && g.f.parkingBrake);
  g.dispose();
  console.log('PASS no runway catalogue or nav UI, keep parking and manual taxi');
}

// The visible lead-in at Park 14 ends on the apron. The next parallel
// taxiway is across a gap in the native ground mesh, not a straight exit.
for(const id of ['LTFJ','ZZGR']){
  if (id === 'LTFJ' && !hasAirportMesh(id)) continue;
  const g=groundGame(id,{assist:true,spawn({ends}){
    const r=ends.find(e=>e.ident===(id==='LTFJ'?'06R':'10L'));
    return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};
  }});
  if(id==='LTFJ'){
    const stop={...g.gate.stop,h:g.gate.headingDeg};
    const paved=d=>g.gate.paved(atStand(stop,-d));
    assert.ok(paved(105) && !paved(150) && paved(192));
  } else assert.equal(g.gate.mapped,false);
  assert.ok(g.request() && g.ops.active.phase==='taxi');
  assert.ok(!g.button('planIn') && !g.button('atc'));
  const panel=()=>g.document.querySelector('article').textContent;
  assert.match(panel(),/Elle taksi.*Park (önünde|sağında|solunda|arkanda)/);
  assert.match(panel(),/Otomatik taksi yolu yok.*3 ile hareket et/);
  assert.doesNotMatch(panel(),/Park yönü|Yeşil hat/);
  g.lever.throttle=.3;
  for(let i=0;i<40;i++)g.step(.1);
  assert.ok(g.f.groundSpeed>.1 && !g.f.assist.on);
  assert.match(panel(),/Taksi çizgilerini izle.*Q \/ E.*B ile frenle/);
  assert.doesNotMatch(panel(),/3 ile hareket et/);
  g.press('cancel');
  assert.ok(!g.ops.active && !g.state.owner && !g.f.assist.on,'no takeoff assist while taxiing');
  g.step(.1);
  assert.ok(g.f.throttle<.4 && !g.f.parkingBrake);
  g.dispose();
  console.log('PASS',id,'no false clearance or takeoff thrust on manual release');
}

// Even the straight push must fit the mounted apron under all wheels.
if (hasAirportMesh('LTFJ')) {
  const g=groundGame('LTFJ');
  const paved=g.gate.paved;
  g.gate.paved=p=>paved(p) && distance(p,g.gate.stop)<49;
  assert.ok(!g.request() && !g.ops.active && !g.state.owner);
  g.dispose();
  console.log('PASS reject missing native pavement behind Park 14');
}

// The landing result can stay on screen while a tile is replaced. Recheck
// the stand on click. A failed reservation must dismiss the result without
// losing the pilot's controls or the ability to try F8 again.
{
  const g=groundGame('LTFJ'),paved=g.gate.paved;
  await land(g,'06R',{expectGate:false,onFrame(){
    if(g.state.landing.ending)g.gate.paved=()=>false;
  }});
  assert.match(g.messages.at(-1),/Park yeri ayrılamadı.*Taksi kontrolü sende.*F8/);
  const before={...g.f.position},resets=g.f.resets;
  g.gate.paved=paved;
  g.window.dispatchEvent(new g.Ev('keydown',{code:'F8'}));
  assert.ok(g.ops.active?.stop.ref==='14' && g.ops.active.phase==='taxi' && !g.button('planIn'));
  assert.ok(distance(before,g.f.position)<.01 && g.f.resets===resets);
  g.press('cancel');
  g.dispose();
  console.log('PASS landing card slot lost after rollout, Turkish handoff and F8 retry at Park 14');
}

// Fly the last, visibly aligned 40 m under pilot power. This is a separate
// final-stop fixture, not a claimed route across the unmapped apron.
for(const make of models)for(const id of ['LTFJ','ZZGR','SBGR']){
  const g=groundGame(id,{make,record:id==='SBGR'?sample(id):null,assist:true,spawn({gate}){
    return {...atStand({...gate,h:gate.headingDeg},-40),heading:gate.heading};
  }});
  const {ops,window,Ev,button,step,press,until,lever,f}=g;
  const resets=f.resets;
  window.dispatchEvent(new Ev('keydown',{code:'F8'}));
  const t=ops.active;
  assert.ok(t && !button('next') && !button('planIn') && !f.assist.on);
  assert.match(g.document.body.textContent,/Park yönü \d{3}°/);
  assert.match(g.document.body.textContent,/Yer ekibi · Yavaş ilerle/);
  press('throttle');
  assert.equal(lever.throttle,.3);
  let peak=0;
  for(let i=0;i<1200 && !button('next');i++){
    if(f.groundSpeed>1)lever.throttle=Math.min(.2,lever.throttle);
    step();
    peak=Math.max(peak,f.groundSpeed);
  }
  assert.ok(t.guide.ready && t.guide.distance<2.5 && peak<5.5);
  assert.match(g.document.body.textContent,/Yer ekibi · DUR/);
  press('next');
  assert.ok(f.parkingBrake && t.phase==='parked');
  press('next');until('connect');
  assert.ok(f.engines.every(e=>e.out) && f.resets===resets);
  console.log('PASS',id,'F8 and manual stop',t.guide.distance.toFixed(2),'m, peak',(peak*1.94384).toFixed(1),'kt');
  g.dispose();
}

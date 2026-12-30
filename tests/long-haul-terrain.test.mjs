// A terrain wait can resume cruise only while the selected flight plan stays intact.
import {createRoute} from '../src/nav/route.js';
import assert from 'node:assert/strict';
import {createCruise} from '../src/flight/long-haul.js';
import {mountCruise} from '../src/ui/long-haul.js';
import {setupPage} from './small-dom.mjs';
import {el} from '../src/ui/util.js';

function rig(target=16,panel=false){
  let gap=false,low=false,ticks=0;
  const view={
    autopilot:{on:true,athr:true,mode:'NAV ALT',altitude:6096,lnav:true},
    nav:{valid:true,phase:'enroute',remaining:82000,alt:6096},
    warnings:{},failures:{active:new Set()},engines:[{},{}],fuel:27000,
    agl:5900,altitude:6096,ias:150,pitch:2,roll:0,verticalSpeed:0,
    position:{x:0,y:6096,z:0},velocity:{x:220,z:0},
  };
  const world={playable:true,region:{id:'world'},terrain:{
    surveyPages:{uGlobalFade:{value:.35}},stats:{pending:1},levelAt:x=>gap&&x>1500?-1:2,
  },getGroundHeight:x=>low&&x>1500?5400:196};
  const input={throttle:.73,pitch:0,roll:0,yaw:0};
  const state={view,readyAt:1,world,navRoute:{version:8},input:{state:input},def:{spec:{category:'airliner'}},
    simHost:{kind:'thread',model:view,step(){ticks++;}}};
  let ui,root;
  const events=[],messages=[];
  if(panel){
    const {document}=setupPage({search:'?telemetry=0'});
    root=document.body;
    el('div','gkh-pause',root);
    state.hud={element:root,mountLayer:b=>root.append(b),showMessage:m=>messages.push(m)};
    ui=mountCruise(state,{active:true});
  }
  const c=ui?.cruise??createCruise(state,(rate,why)=>events.push([rate,why]));
  const cycle=(n=1,dt=1/60)=>{
    const prev=ticks;c.elapsed=dt;
    for(let i=0;i<n;i++) {
      if(state.cruise)c.advance(dt,input);
      else state.simHost.step(dt,input,world);
    }
    return ticks-prev;
  };
  const begin=()=>{
    gap=true;
    assert.equal(c.select(target),false,'do not arm a new request in a gap');
    gap=false;
    assert.ok(c.select(target));
    assert.equal(cycle(2),2*target);
    gap=true;
    assert.equal(cycle(),1);
    assert.equal(c.clock.rate,1);
    assert.equal(c.waitingRate,target);
  };
  return {c,cycle,state,view,input,world,events,begin,ui,root,messages,
    restore(){gap=false;},miss(){gap=true;},unsafe(){low=true;}};
}
for(const target of [2,4,8,16]){
  const q=rig(target);q.begin();
  assert.equal(q.cycle(90),90);
  assert.equal(q.c.clock.pending,0);
  q.restore();
  assert.equal(q.cycle(80),80);
  assert.equal(q.c.clock.rate,1);
  assert.equal(q.c.resumingIn,1);
  q.cycle(120);
  assert.equal(q.c.clock.rate,target);
  assert.equal(q.c.waitingRate,0);
  assert.deepEqual(q.events.map(e=>e[0]),[target,1,...[2,4,8,16].filter(n=>n<=target)]);
  assert.equal(q.cycle(),target,'no playback of time held');
}
// A full eight seconds is available to load measured terrain. Once it is
// present, the safety check still needs 1.5 uninterrupted seconds of its own.
for (const target of [2,4,8,16]) {
  const q=rig(target);q.begin();q.cycle(419); // 7.0 s since the first gap
  q.restore();q.cycle(85);
  assert.equal(q.c.waitingRate,target,'near-deadline clearance still has to settle');
  assert.equal(q.c.clock.rate,1);
  q.cycle(120);
  assert.equal(q.c.clock.rate,target,'stable terrain arrived before the deadline');
}
{
  const q=rig();q.begin();q.cycle(455);
  q.restore();q.cycle(43);
  q.miss();q.cycle();
  assert.equal(q.state.cruise,null,'a second gap beyond the deadline must not extend the wait');
}
{
  const q=rig();q.begin();q.cycle(455);
  q.restore();q.cycle(43);
  q.input.roll=.25;q.cycle();
  assert.equal(q.state.cruise,null,'control input during the final check still wins');
}
// Measure from observed samples. A long frame that ends in clear terrain
// provides no evidence that the missing surface was ready during that frame.
{
  const q=rig();q.begin();
  q.cycle(15,.5);q.cycle(1,.4);
  q.restore();q.cycle(1,.5);
  assert.equal(q.state.cruise,null,'first clear sample was after the eight-second deadline');
  assert.equal(q.c.clock.rate,1);
}
{
  const q=rig(2);q.begin();q.cycle(14,.5);q.cycle(1,.4);
  q.restore();q.cycle(1,.5);
  assert.equal(q.c.resumingIn,2,'the clear sample starts its own stability interval');
  q.cycle(2,.5);q.cycle(1,.45);
  assert.equal(q.c.clock.rate,1,'less than 1.5 seconds of continuous clearance');
  q.cycle(1,.06);
  assert.equal(q.c.clock.rate,2,'the last clear interval completed the check');
}
{
  const q=rig();q.begin();q.cycle(14,.5);
  q.restore();q.cycle(1,.2);
  q.miss();q.cycle(1,.5);
  q.restore();q.cycle(1,.4);
  assert.equal(q.state.cruise,null,'an interrupted safety check keeps the original deadline');
}
// Transport the approach of a diversion with a moving World grid while
// waiting for relief. Only an actual pilot edit should cancel recovery.
for(const edit of [false,true]){
  const q=rig(16),route=q.state.navRoute=createRoute();
  route.setPosition(0,0,0);
  const first=route.add(0,-60000,{alt:6096});
  const end={name:'TEST 18',x:350,z:-70000,course:Math.PI};
  route.approach={rw:end,points:[{...end}]};
  q.begin();
  const before=route.version;
  route.realignApproach({...end,x:320});
  assert.equal(route.version,before+1);
  assert.equal(route.approach.points[0].x,380);
  if(edit)route.setAlt(first.id,5000);
  q.cycle(2);q.restore();q.cycle(240);
  assert.equal(q.c.clock.rate,edit?1:16,'only a pilot edit cancels recovery');
}
const cases={
  cancel:q=>q.c.stop(), one:q=>q.c.select(1), invalid:q=>q.c.select(3),
  change:q=>q.c.select(4), pitch:q=>q.input.pitch=.3, yaw:q=>q.input.yaw=.5, roll:q=>q.input.roll=.1,
  brake:q=>q.input.brake=true, lever:q=>q.input.throttle=.1,
  nav:q=>q.view.autopilot.lnav=false, edited:q=>q.state.navRoute.version++, replaced:q=>q.state.navRoute={version:8},
  approach:q=>q.view.nav.phase='approach', end:q=>q.view.nav.remaining=3000, assist:q=>q.view.assist={app:true},
  descent:q=>q.view.verticalSpeed=-3, climb:q=>q.view.autopilot.mode='NAV CLB',
  altitude:q=>q.view.autopilot.altitude-=100, gear:q=>q.view.gearHandleDown=true,
  failure:q=>q.view.engines[1].failed=true, warning:q=>q.view.warnings.pullUp=true,
  AP:q=>q.view.autopilot.on=false, AT:q=>q.view.autopilot.athr=false,
  pause:q=>q.state.paused=true, menu:q=>q.state.navMap={isOpen:true}, free:q=>q.state.mission={},
  loading:q=>q.world.playable=false, loadingState:q=>q.state.warming=true, host:q=>q.state.simHost.resetting=true,
  hidden:q=>q.c.stop('hidden'), restore:q=>q.state.simHost.model={...q.view}, level:q=>q.unsafe(),
  jobs:q=>q.world.terrain.stats.pending=25, saturated:q=>q.world.terrain.stats.inflight=12,
  data:q=>q.world.terrain.surveyPages.uGlobalFade.value=1, world:q=>q.state.world={...q.world},
  hitch:q=>q.cycle(1,.51), timeout:q=>q.cycle(480)
};
for(const [why,trigger] of Object.entries(cases)){
  const q=rig();q.begin();trigger(q);q.cycle(2);
  assert.equal(q.c.waitingRate,0,why);
  assert.equal(q.c.clock.rate,1,why);
  assert.equal(q.state.cruise,null,why);
  q.restore();assert.equal(q.cycle(180),180,why);
}
{
  const q=rig();q.begin();q.restore();
  q.cycle(95);assert.equal(q.c.clock.rate,2);
  q.miss();q.cycle();
  assert.equal(q.state.cruise,null,'do not resume twice when the ramp is interrupted');
}
{
  const q=rig(8,true);q.begin();q.ui.update(500);
  const button=q.root.querySelector('.gkl-return');
  assert.match(button.textContent,/1× → 8×.*Arazi yükleniyor.*İptal/);
  assert.ok(button.classList.contains('gkl-waiting'));
  assert.equal(button.textContent,button.getAttribute('aria-label'));
  q.restore();q.cycle(60);q.ui.update(1000);
  assert.match(button.textContent,/1× → 8×.*1 sn/);
  assert.match(q.messages.at(-1),/Arazi hazır.*8×/);
  q.miss(); q.cycle(); q.ui.update(1200);
  assert.match(q.messages.at(-1),/yeniden yükleniyor/);
  q.restore(); q.cycle(60); q.ui.update(1400);
  assert.match(q.messages.at(-1),/Arazi hazır.*8×/);
  q.cycle(35);q.ui.update(1600);
  assert.match(button.textContent,/2× → 8×.*Hızlanıyor/);
  button.click();q.ui.update(2100);
  assert.equal(q.state.cruise,null);
  assert.equal(q.c.clock.rate,1);
  assert.doesNotMatch(button.textContent,/8×/);
  assert.equal(button.classList.contains('gkl-waiting'),false);
}
console.log('PASS World measured terrain wait, explicit cancel, four stepped rates, HUD, '+Object.keys(cases).length+' interruption guards');

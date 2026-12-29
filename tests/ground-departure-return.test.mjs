import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { distance, groundGame, models } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { departureReturn } from '../src/ground/departure-return.js';

function departure(make,id='LTFM',record) {
  const g=groundGame(id,{make,record,assist:true});
  if(id==='KJFK')g.world.departureRunway={airport:id,ident:'22L'};
  assert.ok(g.request());
  g.press('next');g.until('connect');g.press('skip');g.permit('push','next');
  g.until('start');g.press('next');g.until('route');
  return g;
}
function handover(g,method='manual') {
  const {ops,f,step,press,lever,button,state}=g;
  const t=ops.active;
  assert.ok(t.phase==='taxiOut' && f.groundSpeed>.25 && !f.parkingBrake);
  if(method==='manual')press('manual');
  else {lever[method]=.18;step(.05);lever[method]=0;}
  assert.ok(!ops.active && !state.owner && ops.manualTaxi && !f.assist.on && !f.parkingBrake);
  const buttonAtSpeed=button('rejoin');
  assert.ok(buttonAtSpeed,g.messages.join(' / '));
  assert.ok(buttonAtSpeed.textContent.includes(t.departure.ident));
  press('rejoin');
  assert.match(g.messages.at(-1),/B ile dur/);
  assert.ok(!ops.active && !state.owner && !f.parkingBrake);
  lever.brake=1;
  for(let i=0;i<300 && f.groundSpeed>=.025;i++)step(.05);
  assert.ok(f.groundSpeed<.09);
  lever.brake=0;
  return buttonAtSpeed;
}
function resume(g,method) {
  const {ops,press,f,button,state,step,permit}=g;
  const t=ops.active,{driver,leg}=t;
  const s=driver.travelled,resets=f.resets;
  const old=handover(g,method);
  const start={...f.position};
  press('rejoin');
  old.click();
  assert.ok(ops.active===t && state.owner===ops && t.driver===driver && t.leg===leg);
  assert.equal(t.phase,'route');
  assert.equal(t.atc?.role,'Ground');
  assert.equal(t.atc?.stage,'idle');
  assert.ok(!t.atc?.cleared && !button('autoTaxi') && !button('resume') && !button('rejoin'));
  assert.ok(f.parkingBrake && !f.assist.on && !ops.manualTaxi);
  assert.ok(distance(start,f.position)<.001 && driver.travelled>=s && f.resets===resets);
  for(let i=0;i<60;i++)step(.1);
  assert.ok(distance(start,f.position)<.1 && f.parkingBrake && !button('autoTaxi'));
  permit('route','autoTaxi');
  assert.ok(t.phase==='taxiOut' && !f.parkingBrake && f.resets===resets);
  assert.ok(Math.abs(driver.travelled-s)<20);
}

for(const make of models){
  for(const id of ['LTFM','KSFO']){
    const g=departure(make,id);
    const {ops,permit,until,f}=g;
    const t=ops.active,resets=f.resets;
    permit('route','autoTaxi');until('taxiOut',()=>t.driver.travelled>40);
    resume(g,id==='LTFM'?'manual':'brake');
    until('holdShort');permit('holdShort','lineUp');
    until('ready');permit('ready','depart');
    assert.ok(!ops.active && !g.button('rejoin') && f.resets===resets);
    g.dispose();
    console.log('PASS',id,'hand-back secure, fresh Ground and Tower clearances, original hold and heading');
  }
}

for (const scenario of ['map','assignment','reset','obstacle','takeover','fresh','clearance','lineup']) {
  const g=departure(models[0]);
  const {ops,world,permit,until,press,step,button,f}=g;
  const t=ops.active;
  permit('route','autoTaxi');until('taxiOut',()=>t.driver.travelled>38);
  if(scenario==='lineup'){
    permit('holdShort','lineUp');
    until('lineUp',()=>f.groundSpeed>.5);
    press('manual');
  } else {
    const stale=handover(g,scenario==='takeover'?'yaw':'manual');
    if(scenario==='map')world.runways=null;
    if(scenario==='assignment')world.departureRunway.ident='00';
    if(scenario==='reset')ops.reset();
    if(scenario==='obstacle'){
      const flooded=sampleLane(t.lane.points,t.driver.travelled+8);
      world.isWater=(x,z)=>distance({x,z},flooded)<2;
      press('rejoin');
      permit('route','autoTaxi');
      until('taxiStop');
      assert.ok(t.driver.blocked && f.parkingBrake);
      press('manual');
    }
    if(scenario==='clearance'){
      press('rejoin');
      press('atc');
      until('route',()=>button('atc-readback'));
      press('atc-readback');
      until('route',()=>button('autoTaxi'));
      world.departureRunway.ident='00';
      press('autoTaxi');
      assert.ok(f.parkingBrake && t.driver.blocked && !button('resume'));
      press('manual');
    }
    if(scenario==='takeover'){
      stale.click();
      assert.equal(t.atc?.stage,'idle');
      press('manual');
      assert.ok(button('rejoin'));
      ops.reset();
    }
    if(scenario==='fresh'){
      assert.ok(g.request());
      assert.ok(ops.active!==t && ops.active.phase==='taxi');
    }
    stale.click();
    step(.05);
  }
  assert.ok(!button('rejoin') && ops.active!==t && !button('autoTaxi'));
  console.log('PASS unavailable',scenario);
  g.dispose();
}

// Manual travel in the wrong direction must not be recovered by U-turning
// or jumping to a later bend on the same route.
{
  const f={position:{x:0,z:0},heading:180,onGround:true,resets:3,spec:{length:63,span:66}};
  const lane={points:[{x:0,z:0,s:0},{x:0,z:-160,s:160}],hold:140};
  const departure={ident:'09',airport:'TEST',px:0,pz:-300,width:45,length:3000,dx:1,dz:0};
  const guide={travelled:0,locate:p=>{guide.travelled=-p.z;return Math.abs(p.x);}};
  const t={icao:'TEST',stop:{x:0,z:0,h:0,nose:0},lane,departure,returnFrom:'taxiOut',
    driver:{current:()=>true,guide:()=>guide}};
  const ticket=departureReturn(t,f,{});
  assert.match(ticket.inspect(),/yön/);
  f.heading=0;f.position.x=10;
  assert.match(ticket.inspect(),/çizgisinden/);
  f.position.x=0;f.position.z=-139;
  assert.match(ticket.inspect(),/çizgisinden/);
  for(let d=10;d<=130;d+=10){
    f.position.z=-d;
    assert.equal(ticket.inspect(),'');
  }
  f.position.z=-139;
  assert.match(ticket.inspect(),/sınırına/);
}

const baseURL=new URL('../.cache/world-airports/',import.meta.url);
if(existsSync(new URL('manifest.json',baseURL))){
  const db=createWorldAirports({baseURL,loadJSON:async url=>JSON.parse(readFileSync(new URL(url)))});
  const record=await db.get('KJFK');
  for(const make of models) {
    const g=departure(make,'KJFK',record),t=g.ops.active;
    const {until,permit}=g;
    const approvals=[],handovers=[];
    assert.deepEqual(t.lane.legs.map(l=>l.strip?.ident||'-'),['-','13L','-','04L','-']);
    for(const leg of t.lane.legs){
      const crossing=leg.phase==='cross';
      until(leg.phase);
      assert.equal(t.leg,leg);
      const start=t.driver.travelled;
      permit(leg.phase,crossing?'autoIn':'autoTaxi');
      if(crossing)approvals.push(leg.strip.ident);
      if(leg.clearOf && !crossing && leg.goal-start>125){
        until('taxiOut',()=>t.driver.travelled>start+42);
        resume(g,'manual');
        handovers.push(leg.clearOf.ident);
        assert.equal(t.leg,leg);
        assert.equal(t.driver.current(),true);
      }
    }
    until('holdShort');
    assert.deepEqual(approvals,['13L','04L']);
    assert.deepEqual(handovers,['13L','04L']);
    assert.ok(g.f.parkingBrake);
    g.dispose();
    console.log('PASS JFK original sequence cross 13L, cross 04L and hold short 22L');
  }
  const g=departure(models[0],'KJFK',record);
  g.permit('route','autoTaxi');
  g.permit('cross','autoIn');
  g.until('taxiOut',()=>g.f.groundSpeed>.5);
  g.press('manual');
  assert.ok(!g.ops.active && !g.button('rejoin'));
  assert.match(g.messages.at(-1),/geçişini elle tamamla/);
  g.dispose();
}

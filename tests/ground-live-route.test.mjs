import assert from 'node:assert/strict';
import { distance, groundGame, models } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { atStand } from '../src/ground/stands.js';

function atExit(make) {
  const g=groundGame('LTFM',{make,assist:true,spawn({ends}){
    const r=ends.find(r=>r.ident==='36');
    return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};
  }});
  assert.ok(g.request());
  g.press('planIn');g.until('vacate');
  return g;
}

for(const make of models)for(const resume of [false,true]){
  const g=atExit(make);
  const {ops,world,permit,press,until,f,step,button}=g;
  const t=ops.active;
  if(resume){
    permit('vacate','autoIn');
    until('taxiIn',()=>t.driver.travelled>30);
    press('stop');until('taxiStop');
    assert.ok(button('resume'));
  }
  const before={...f.position},p=sampleLane(t.lane.points,t.driver.travelled+8);
  world.isWater=(x,z)=>distance({x,z},p)<2;
  // An approval is not a guarantee that the lane remained clear while
  // the pilot was reading back the clearance or waiting to resume.
  if(resume)press('resume');else permit('vacate','autoIn');
  assert.equal(t.phase,'taxiStop');
  assert.ok(f.parkingBrake && t.driver.blocked && !button('resume') && !t.atc);
  for(let i=0;i<20;i++){
    step();
    assert.ok(f.parkingBrake && distance(f.position,before)<.05);
  }
  press('manual');
  assert.ok(ops.active===t && t.phase==='taxi' && !f.assist.on && !t.manualGuide);
  assert.ok(f.parkingBrake);
  assert.match(g.messages.at(-1),/Kontrol sende.*Park freni çekili/);
  g.dispose();
}
console.log('PASS recheck before first brake release and on resume,',models.length,'models');

for(const granted of [false,true]){
  const g=atExit(models[0]),t=g.ops.active;
  if(granted){
    g.permit('vacate','autoIn');
    g.until('taxiIn',()=>t.driver.travelled>35);
    g.lever.brake=1;
    g.step();
  } else g.press('manual');
  assert.ok(!t.driver && t.phase==='taxi' && !t.atc);
  assert.equal(!!t.manualGuide,granted);
  if(!granted){
    assert.match(g.messages.at(-1),/Kontrol sende.*izin yok/i);
    assert.ok(g.f.parkingBrake);
    assert.match(g.messages.at(-1),/Park freni çekili/);
  }
  g.world.runways=null;
  g.step();
  assert.ok(!t.manualGuide && !g.button('autoIn') && !g.button('planIn'));
  g.until('taxi',()=>g.f.groundSpeed<.15);
  g.step(.15);
  const hint=g.document.querySelector('article').querySelector('p').textContent;
  assert.match(hint,/Dur.*izin/);
  assert.doesNotMatch(hint,/hareket et|gaz ver|Yeşil hattı/);
  g.dispose();
}
console.log('PASS only a current, approved line can guide manual taxi after takeover');

{
  const g=atExit(models[0]), t=g.ops.active, turn=t.lane.turn;
  t.lane.turn=null;
  for(let i=0;i<8;i++)g.step(.1);
  assert.ok(!t.atc && !g.button('autoIn') && g.button('manual'));
  assert.match(g.document.body.textContent,/İzin alınamıyor/);
  t.lane.turn=turn;
  g.until('vacate',()=>g.button('atc'));
  assert.ok(!g.button('autoIn') && g.f.parkingBrake);
  g.dispose();
  console.log('PASS no movement button without a valid Tower exchange');
}

{
  const g=atExit(models[0]),t=g.ops.active;
  const stop=t.stop;
  g.permit('vacate','autoIn');
  g.until('taxiIn',()=>t.driver.travelled>20);
  g.press('manual');
  assert.ok(t.manualGuide);
  // Steer deliberately away from the cleared route. Keep the reservation
  // and controls, but do not suggest that an offset shortcut is cleared.
  g.lever.yaw=.85;
  g.lever.throttle=.26;
  g.until('taxi',()=>!t.manualGuide);
  assert.ok(!t.driver && !t.atc && t.stop===stop && !g.f.assist.on);
  assert.ok(g.f.groundSpeed>0 && g.lever.throttle===.26);
  g.lever.yaw=g.lever.throttle=0;
  g.lever.brake=1;
  g.until('taxi',()=>g.f.groundSpeed<.15 && g.button('planIn'));
  assert.match(g.document.body.textContent,/yeniden izin/);
  g.dispose();
  console.log('PASS manual deviation clears the approved line without seizing controls');
}

// The A350 nose swings outside the centreline in a bend. Keep the
// actual wheel paths and the nominal line protected at the same time.
for(const kind of ['main','nose']){
  const g=atExit(models[0]),t=g.ops.active;
  g.permit('vacate','autoIn');
  g.until('taxiIn',()=>t.driver.travelled>110);
  g.press('stop');g.until('taxiStop');
  const c=g.f.spec.contacts.find(c=>c.kind===kind).position;
  const tyre=atStand({...g.f.position,h:g.f.heading},-c.z,c.x);
  const station=t.driver.travelled;
  for(let s=station;s<=station+12;s++)assert.ok(distance(tyre,sampleLane(t.lane.points,s))>1.5);
  g.world.isWater=(x,z)=>distance({x,z},tyre)<1;
  g.press('resume');
  assert.ok(g.f.parkingBrake && t.driver.blocked && !g.button('resume'),kind);
  g.press('manual');
  assert.ok(t.phase==='taxi' && !t.driver);
  g.dispose();
}
console.log('PASS live water check under the main and outer nose-wheel tracks');

{
  const g=atExit(models[0]),t=g.ops.active;
  g.permit('vacate','autoIn');
  g.until('taxiIn',()=>t.driver.travelled>40);
  const paved=g.gate.paved;
  g.gate.paved=null; // regional ground unloaded, static taxi lines still resident
  g.until('taxiStop');
  assert.ok(g.f.parkingBrake && t.driver.blocked && !t.atc);
  g.press('manual');
  assert.ok(!g.button('planIn') && t.phase==='taxi');
  g.gate.paved=paved;
  g.until('taxi',()=>g.button('planIn'));
  g.dispose();
  console.log('PASS regional pavement eviction requires a new taxi request');
}

for(const rolling of [false,true]){
  const g=atExit(models[0]);
  const {ops,f,world,press,button,until}=g,t=ops.active;
  if(rolling){
    g.permit('vacate','autoIn');
    until('taxiIn',()=>t.driver.travelled>40);
  } else {
    press('atc');until('vacate',()=>button('atc-readback'));
  }
  const runways=world.runways,before={...f.position};
  world.runways=null;
  until('taxiStop');
  assert.equal(ops.active,t);
  assert.ok(f.parkingBrake && !t.atc && !button('resume') && distance(before,f.position)<22);
  press('manual');
  assert.ok(!button('planIn') && ops.active===t && t.phase==='taxi');
  world.runways=structuredClone(runways);
  until('taxi',()=>button('planIn'));
  press('planIn');until('vacate');
  assert.ok(t.atc.stage==='idle' && !button('autoIn'),'fresh request after reacquiring the runway');
  g.dispose();
}
console.log('PASS nav loss during readback and taxi, same gate after reacquisition');

// A full scene eviction loses the reservation as well as the route. The
// host has copied the last automatic thrust setting back into the lever.
for(const make of models){
  const g=atExit(make),t=g.ops.active;
  g.permit('vacate','autoIn');
  g.until('taxiIn',()=>t.driver.travelled>35 && g.lever.throttle>.08);
  const before={...g.f.position};
  g.world.terrain.fields=[];
  g.step(.1);
  assert.equal(g.lever.throttle,0,'do not hand back the last auto thrust');
  for(let i=0;i<120;i++)g.step(.1);
  assert.ok(!g.state.owner && !g.ops.active && !t.atc);
  assert.ok(g.f.parkingBrake && g.f.groundSpeed<.1 && distance(before,g.f.position)<22);
  assert.match(g.messages.at(-1),/Park yeri/);
  g.dispose();
}
console.log('PASS full field loss brakes to a stop before handover');

for(const phase of ['unload','towing']){
  const g=groundGame('LTFM');
  assert.ok(g.request());
  g.press('next');g.until('connect');
  if(phase==='unload'){g.press('next');g.until('unload');}
  else {g.press('skip');g.permit('push','next');g.until('towing',()=>g.ops.active.moved>5);}
  const t=g.ops.active,before={...g.f.position};
  g.world.terrain.fields=[];
  for(let i=0;i<220;i++){
    g.step(.1);
    if(t.tug || t.dock || t.carts)assert.ok(g.f.engines.every(e=>e.out),'keep engines off until detached');
  }
  assert.ok(!t.tug && !t.dock && !t.carts && !g.ops.active && !g.state.owner);
  assert.ok(g.f.parkingBrake && distance(before,g.f.position)<.2);
  g.dispose();
}
console.log('PASS full field loss disconnects vehicles before releasing the aircraft');

// A runway may arrive without an identifier or direction. Its absence
// must not be interpreted as a clearance, including the other direction.
for(const key of ['ident','headingTrue']){
  const g=groundGame('LTFM',{spawn({ends}){
    const r=ends.find(r=>r.ident==='36');
    return {x:r.px+r.dx*1200,z:r.pz+r.dz*1200,heading:r.course};
  },configure(state,{airport}){
    delete airport.runways.flatMap(r=>r.ends).find(e=>e.ident==='36')[key];
  }});
  assert.ok(g.request() && !g.button('planIn') && !g.button('atc'));
  g.press('cancel');
  assert.ok(!g.ops.active && !g.state.owner);
  g.dispose();
}
console.log('PASS incomplete runway leaves manual steering available');

// Fault injection: a progress target alone must never declare a runway
// vacated. Stop too early and check the actual jet is still on the strip.
{
  const g=atExit(models[0]);
  const t=g.ops.active;
  t.leg.goal=45;
  g.permit('vacate','autoIn');
  g.until('taxiStop');
  assert.ok(g.world.isOnRunway(g.f.position.x,g.f.position.z));
  assert.ok(g.f.parkingBrake && !t.atc && t.driver.blocked && !g.button('resume'));
  g.press('manual');
  assert.ok(t.phase==='taxi' && g.ops.active===t);
  g.dispose();
  console.log('PASS no vacated call while the aircraft is on the runway');
}

// Shift the very last point off the declared centreline. The tracking
// error can be small while the real fuselage is not lined up for takeoff.
{
  const g=groundGame('LTFM');
  assert.ok(g.request());
  const {press,permit,until,ops,f}=g,t=ops.active;
  press('next');until('connect');press('skip');permit('push','next');
  until('start');press('next');permit('route','autoTaxi');until('holdShort');
  const last=t.lane.points.at(-1),r=t.departure;
  last.x+=r.dz*8;last.z-=r.dx*8;
  permit('holdShort','lineUp');
  until('taxiStop');
  assert.ok(f.parkingBrake && !t.atc && t.driver.blocked && !g.button('depart'));
  assert.match(t.driver.reason,/hiza/);
  press('manual');
  assert.ok(!ops.active && !g.state.owner);
  g.dispose();
  console.log('PASS no takeoff clearance with incorrect physical alignment');
}

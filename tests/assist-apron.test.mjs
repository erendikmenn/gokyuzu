// Assisted flight gives take-off power on a runway only. On the apron and the
// taxiways the lever stays where the player put it. Both flight models.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { models } from './ground-game.mjs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { rollsFrom } from '../src/flight/assist.js';

const runways=JSON.parse(readFileSync(new URL('../data/sf/runways.json',import.meta.url)));
const r=runwayEnds(runways).find(e=>e.name==='KSFO 28L');
const at=(along,side=0,turn=0)=>({x:r.px+r.dx*along-r.dz*side,z:r.pz+r.dz*along+r.dx*side,heading:r.course+turn*Math.PI/180});
const taxiway=at(1000,-150), crossing=at(1000,0,90), threshold=at(60);
const flat=runways=>({runways,getGroundHeight:()=>4,isWater:()=>false,isOnRunway:()=>false,hitTest:()=>null});
const KT=.514444;

assert.ok(!rollsFrom(runways,taxiway.x,taxiway.z,taxiway.heading));
assert.ok(!rollsFrom(runways,crossing.x,crossing.z,crossing.heading));
assert.ok(rollsFrom(runways,threshold.x,threshold.z,threshold.heading));
assert.ok(rollsFrom(runways,r.px+40000,r.pz+40000,0),'no known runway near');
assert.ok(rollsFrom({airports:[]},0,0,0));
const exit=at(1000,20,30),edge=at(1000,r.width/2+10);
assert.ok(!rollsFrom(runways,exit.x,exit.z,exit.heading),'a high-speed exit');
assert.ok(!rollsFrom(runways,edge.x,edge.z,edge.heading) && rollsFrom(runways,edge.x,edge.z),'beside the edge');

function game(make,spec,start,world=flat(runways)) {
  const f=make(spec,{}),events=[];
  f.on('assist',e=>events.push(e.type));
  f.setAssist(true);
  f.reset({...start},world);
  f.command('ground',{op:'brake',value:0});
  const g={f,events,lever:0,t:0,run(seconds,lever=g.lever,input={}){
    g.lever=lever;
    for(let i=0;i<seconds*60;i++){
      f.step(1/60,{pitch:0,roll:0,yaw:0,brake:0,...input,throttle:g.lever},world);
      // The input module takes a lever the model moved.
      if(f.pendingThrottle!=null){g.lever=f.pendingThrottle;f.pendingThrottle=null;}
      assert.ok(!f.crashed,f.crashReason);
      g.t+=1/60;
    }
  }};
  g.run(1,0);
  return g;
}

const rows=[];
for(const [n,make] of models.entries())for(const id of ['a320neo','f16','f22']) {
  const {default:spec}=await import(`../src/aircraft/${id}/spec.js`);
  const name=id+(n?' wasm':' js');
  const powered=g=>g.events.includes('takeoffPower');
  for(const [where,start] of [['taxiway',taxiway],['crossing',crossing],['high-speed exit',exit]]) {
    const g=game(make,spec,start);
    for(const lever of [.1,.2,.3])g.run(.5,lever);
    assert.equal(g.lever,.3,name+' '+where);
    assert.equal(g.f.assist.phase,'ground');
    assert.ok(!powered(g) && g.f.assist.cue==='',name+' '+where);
  }

  // Rolled onto the runway at a shallow angle with the lever untouched, and
  // off its other side: a push is a take-off only between the two edges.
  const g=game(make,spec,at(1000,-60,18));
  const side=()=>(g.f.position.z-r.pz)*r.dx-(g.f.position.x-r.px)*r.dz;
  const roll=until=>{while(side()<until && g.t<120)g.run(.1,.2,{brake:g.f.groundSpeed>6 ? 1 : 0});};
  roll(0);
  assert.equal(g.f.assist.phase,'takeoff',name+' on the runway');
  roll(r.width/2+25);
  assert.ok(g.t<120);
  assert.equal(g.f.assist.phase,'ground',name+' off the runway');
  g.run(.2,.25);
  assert.ok(g.lever===.25 && !powered(g),name+' off the runway '+g.lever);

  // A fast join: above 30 m/s on the way in, full lever on the runway. The
  // take-off is protected, as is one at the player's own full lever anywhere.
  // (the second start lies beyond the crossing 01L and 01R)
  const beside=at(1850,-150);
  for(const start of [at(1000,-60,18),beside]) {
    const g=game(make,spec,start);
    while(g.f.groundSpeed<32 && g.t<150)g.run(.1,.4);
    g.run(.2,1);
    assert.equal(g.f.assist.phase,'takeoff',name+' fast join');
    for(let most=0;g.f.onGround && g.f.ias<g.f.vSpeeds.vr-4*KT && g.t<200;){
      g.run(.1,1,{pitch:1});most=Math.max(most,g.f.pitch);
      assert.ok(most<4,name+' no early rotation '+most);
    }
    if(start!==beside)continue;
    // Given up beside the runway: a take-off while it is fast, then a taxi.
    while(g.f.groundSpeed>27 && g.t<260) {
      g.run(.1,.2,{brake:1});
      if(g.f.groundSpeed>25)assert.equal(g.f.assist.phase,'takeoff',name+' still fast');
    }
    while(g.f.groundSpeed>23 && g.t<260)g.run(.1,.2,{brake:1});
    assert.ok(g.t<260);
    assert.equal(g.f.assist.phase,'ground',name+' slow beside the runway');
  }

  // Once per roll: a weave on the runway does not arm the power again.
  {
    const g=game(make,spec,at(1000,-10));
    g.run(.2,.2);
    assert.ok(powered(g));
    g.events.length=0;
    const off=()=>Math.abs(((g.f.heading-r.course*180/Math.PI)%360+540)%360-180);
    const turn=(yaw,check)=>{while(check() && g.t<120)g.run(.1,.2,{yaw,brake:g.f.groundSpeed>6 ? 1 : 0});};
    turn(1,()=>off()<42);turn(-1,()=>off()>8);
    assert.ok(g.t<120);
    g.run(.2,.25,{brake:g.f.groundSpeed>6 ? 1 : 0});
    assert.ok(g.lever===.25 && !powered(g),name+' weave '+g.lever);
  }

  // Onto the runway with the lever held still, then a nudge to turn off it.
  {
    const g=game(make,spec,at(1000,-10));
    g.f.setAssist(false);g.run(.5,.2);g.f.setAssist(true);
    const off=()=>Math.abs(((g.f.heading-r.course*180/Math.PI)%360+540)%360-180);
    while(off()<60 && g.t<120)g.run(.1,.2,{yaw:1,brake:g.f.groundSpeed>6 ? 1 : 0});
    assert.equal(g.f.assist.phase,'takeoff');
    assert.equal(g.f.assist.cue,'',name+' no cue across the runway');
    g.run(.2,.25);
    assert.equal(g.f.assist.cue,'',name+' nor after the nudge');
    assert.ok(g.lever===.25 && !powered(g),name+' nudged across the runway '+g.lever);
  }

  // Switched on with the lever already up: that is no push.
  {
    const g=game(make,spec,threshold);
    g.f.setAssist(false);g.run(.5,.2);g.f.setAssist(true);g.run(.5,.2);
    assert.ok(g.lever===.2 && !powered(g),name+' switched on');
    assert.equal(g.f.assist.cue,'thr',name+' asks for the push');
    g.run(.2,.25);
    assert.ok(powered(g),name+' pushed');
  }

  // The same lever, and then no engine left to take off with.
  {
    const g=game(make,spec,threshold);
    g.f.setAssist(false);g.run(.5,.2);g.f.setAssist(true);g.run(.5,.2);
    assert.equal(g.f.assist.cue,'thr');
    g.f.failures.inject('engineAll',{restartable:false});g.run(.2,.2);
    assert.equal(g.f.assist.cue,'',name+' no cue without an engine');
  }

  // A third of the lever while still turning onto the runway: no power then.
  // Lined up, the cue asks for the push that gives it, and leaves with speed
  // or with the lever back at idle.
  for(const then of ['push','roll','stop']) {
    const g=game(make,spec,at(1000,-20,35));
    const off=()=>Math.abs(((g.f.heading-r.course*180/Math.PI)%360+540)%360-180);
    g.run(.5,.3);
    assert.ok(!powered(g) && g.f.assist.cue==='',name+' still turning');
    while(off()>8 && g.t<120)g.run(.1,.3,{yaw:-1,brake:g.f.groundSpeed>6 ? 1 : 0});
    assert.ok(g.t<120 && g.lever===.3 && !powered(g));
    assert.equal(g.f.assist.cue,'thr',name+' lined up');
    if(then==='push') {
      g.run(.2,.35);
      assert.ok(powered(g) && g.lever>=.85,name+' pushed after the turn '+g.lever);
    } else {
      while(g.f.groundSpeed<20 && g.t<240)g.run(.1);
      assert.equal(g.f.assist.cue,'thr',name+' still asks on the roll');
      if(then==='stop')g.run(.1,0);
      else while(g.f.groundSpeed<26 && g.t<240)g.run(.1);
      assert.ok(g.t<240 && !powered(g),name+' '+then);
    }
    assert.equal(g.f.assist.cue,'',name+' no cue on the roll');
  }

  for(const [where,world,start] of [['runway',flat(runways),threshold],['no runway data',flat(undefined),taxiway],['empty data',flat({airports:[]}),taxiway]]) {
    const g=game(make,spec,start,world);
    g.run(.5,.2);
    assert.ok(powered(g) && g.lever>=.85,name+' '+where+' '+g.lever);
    if(where!=='runway')continue;
    while(g.f.onGround && g.t<80)g.run(.1,g.lever,{pitch:g.f.ias>g.f.vSpeeds.vr ? 1 : 0});
    assert.ok(!g.f.onGround,name+' takes off');
    rows.push(name+' '+g.t.toFixed(1)+' s '+Math.round(g.f.ias/KT)+' kt');
  }
}
console.log('PASS the assist leaves the lever alone off the runway, take-off:',rows.join(', '));

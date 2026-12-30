// Exercise the ground radio against real approach geometry and recorded cue sheets.
import assert from 'node:assert/strict';
import { runwayEnds, approachGeometry } from '../src/flight/fixedwing-autopilot.js';
import { planSpeech } from '../src/audio/atc-bank.js';
import { speakable } from '../src/audio/atc-radio.js';
import { createGroundATC } from '../src/ground/atc.js';

const banks={};
for(const role of ['Pilot','Tower']) {
  const load=kind=>import('../src/audio/atc-'+role.toLowerCase()+kind+'-bank.js');
  const [core,parallel,landing]=await Promise.all(['','-parallel','-landing'].map(load));
  let end=3600;
  for(const [start,n] of Object.values(landing.cues)){
    assert.ok(start>end && n>3600);
    end=start+n;
  }
  assert.ok(Math.abs(Buffer.from(landing.mp3,'base64').length/7000-end/24000)<.25);
  banks[role]={core,parallel,landing};
}

function recording(role,line){
  const {core,parallel,landing}=banks[role];
  const spoken=speakable(line);
  assert.equal(planSpeech(spoken,core.cues,parallel.cues),null,'never speak half a clearance');
  for(const take of [0,1,2]){
    const plan=planSpeech(spoken,core.cues,parallel.cues,take,landing.cues);
    assert.equal(plan?.parts.filter(p=>p.landing).length,1,spoken);
    assert.equal(plan.parts.filter(p=>p.extra).length,/runway \d+[LRC]/.test(line)?1:0);
    assert.ok(planSpeech(spoken,core.cues,null,take,landing.cues),'unavailable parallel bank');
  }
}

function game({cancelOnAlert=false,id='a350',ident='07C',icao='EDDF',landing=true,width=45,surface='ASP',length=3700}={}) {
  const runways={airports:[{icao,elevation:111,runways:[{width,surface,ends:[
    {ident,x:100,z:0,headingTrue:70,displaced:74,landing},
    {ident:'25C',x:length,z:-length*.36,headingTrue:250},
  ]}]}]};
  const [rw]=runwayEnds(runways);
  const f={spec:{id,category:'airliner'},position:{},heading:70,roll:0,resets:1,
    gearHandleDown:true,verticalSpeed:-4,onGround:false,throttle:.42,
    autopilot:{on:true,mode:'LOC G/S',approachRunway:rw.name}};
  const state={view:f,world:{runways},navRoute:{approach:{rw}},audio:{},cruise:{clock:{rate:1}}};
  const move=(d,lateral=0)=>{
    const p=f.position;
    p.x=rw.x-rw.dx*d-rw.dz*lateral;
    p.z=rw.z-rw.dz*d+rw.dx*lateral;
    p.y=f.altitude=approachGeometry(rw,p.x,p.z).gsAlt;
    f.agl=f.altitude-rw.elevation;
  };
  move(9600);
  let remaining=0,time=0;
  const calls=[],warm=[],captions=[],cuts=[];
  const atc=createGroundATC(state,{
    warm:(role,line)=>warm.push(line),
    play(role,line,guard){
      assert.equal(remaining,0,'never talk across the previous voice');
      remaining=role==='Pilot'?7.4:4.5;
      calls.push({role,line,time,guard});
      return true;
    },
    pending:()=>remaining>0,
    busy(){
      if(cancelOnAlert && state.audio.alertActive)this.stop();
      return remaining>0;
    },
    stop(){if(remaining>0)cuts.push(calls.at(-1).line);remaining=0;},
  },row=>captions.push(row?.line));
  function tick(seconds){
    for(let n=0;n<Math.round(seconds*20);n++){
      time+=.05;
      remaining=Math.max(0,remaining-.05);
      atc.update(null,.05);
    }
  }
  return {f,state,tick,move,atc,calls,captions,cuts,warm};
}

for(const [id,call,ident,icao] of [
  ['a350','Turkish 350 Heavy','28R','KSFO'],
  ['a320neo','Irtifa 320','07C','EDDF'],
  ['b737','Irtifa 737','35R','LTFM'],
]){
  const {tick,state,f,calls,captions,cuts,warm,atc}=game({id,ident,icao});
  const before=JSON.stringify(f);
  state.cruise.clock.rate=16;
  tick(25);assert.deepEqual(warm,[]);
  state.cruise.clock.rate=1;
  state.audio.alertActive=true;
  tick(5);assert.deepEqual(calls,[]);
  state.audio.alertActive=false;
  tick(85);
  assert.equal(calls.length,3);
  assert.ok(calls[0].line.endsWith('Tower, '+call+', on final, runway '+ident+'.'));
  assert.equal(calls[1].line,call+', runway '+ident+', cleared to land.');
  assert.equal(calls[2].line,'Cleared to land, runway '+ident+', '+call+'.');
  assert.ok(calls[1].time-calls[0].time>=7.4 && calls[2].time-calls[1].time>=4.5);
  assert.deepEqual(calls.map(p=>p.role),['Pilot','Tower','Pilot']);
  assert.deepEqual(captions,[...warm,undefined]);
  assert.deepEqual(cuts,[]);
  assert.equal(before,JSON.stringify(f),'narration must not control the aircraft');
  atc.goAround();atc.goAround();tick(24);
  assert.equal(calls.length,5,'one missed report, no clearance from a stale guidance frame');
  assert.ok(calls[3].line.endsWith('Tower, '+call+', going around.'));
  assert.equal(calls[4].line,call+', roger.');
  for(const {role,line} of calls)recording(role,line);
  f.verticalSpeed=6;tick(4);f.verticalSpeed=-4;tick(60);
  assert.deepEqual(calls.slice(5).map(p=>p.line),warm.slice(0,3));
  assert.deepEqual(cuts,[]);
}

for(const change of [
  g=>g.f.heading+=180,g=>g.f.roll=30,g=>g.move(9200,190),g=>g.move(2100),
  g=>g.f.gearHandleDown=false,g=>g.f.verticalSpeed=1,g=>g.f.altitude+=250,
  g=>g.f.autopilot.mode='NAV ALT',g=>g.f.autopilot.approachRunway='EDDF 25C',
  g=>g.state.paused=true,g=>g.state.leaving=true,g=>g.f.ditched=true,g=>g.f.crashed=true,
]){
  const g=game();
  change(g);g.tick(25);assert.deepEqual(g.calls,[],String(change));
}
for(const config of [{landing:false},{ident:'08H'},{ident:'35L',icao:'LTFM'},{width:38},{length:2100},{surface:'GRASS'}]){
  const g=game(config);g.tick(30);assert.deepEqual(g.calls,[]);
}
{
  const g=game();
  g.tick(5);g.f.autopilot.approachRunway='EDDF 25C';g.tick(20);
  assert.equal(g.calls.length,1,'withdraw immediately after retargeting');
  assert.equal(g.cuts.length,1);
}
{
  const g=game();
  g.tick(5);g.f.resets++;g.f.onGround=true;g.tick(20);
  assert.equal(g.calls.length,1);assert.equal(g.captions.at(-1),undefined);
  g.f.onGround=false;g.tick(30);assert.equal(g.calls.length,4);
  g.atc.reset();g.tick(30);assert.equal(g.calls.length,7);
}
{
  const g=game();
  g.f.autopilot.on=false;
  g.tick(6);g.f.verticalSpeed=4;g.f.throttle=.98;g.tick(22);
  assert.equal(g.calls.length,3);
  assert.match(g.calls[1].line,/going around/);
  assert.match(g.calls[2].line,/roger/);
  assert.equal(g.cuts.length,1);
}
{
  const g=game();
  g.tick(5);g.state.audio.alertActive=true;g.tick(9);
  assert.equal(g.calls.length,1);
  g.move(2300);g.tick(1);g.state.audio.alertActive=false;g.tick(30);
  assert.equal(g.calls.length,1,'no stale permission on very short final');
}
{
  const g=game();
  g.tick(5);g.f.roll=16;g.tick(.4);
  assert.equal(g.cuts.length,1);
  g.f.roll=0;g.tick(1);
  assert.equal(g.calls.length,1,'require a fresh stable capture');
  g.tick(45);
  assert.deepEqual(g.calls.map(c=>c.role),['Pilot','Pilot','Tower','Pilot']);
  assert.equal(g.calls[0].line,g.calls[1].line);
  g.f.roll=16;g.tick(.4);g.f.roll=0;g.tick(30);
  assert.equal(g.calls.length,4,'a finished readback must not be repeated');
}
{
  const g=game();
  g.tick(5);g.state.audio.alertActive=true;g.tick(6);
  g.state.audio.alertActive=false;
  g.f.autopilot.approachRunway='EDDF 25C';
  g.tick(.05);
  assert.equal(g.calls.length,1,'do not issue 07C on the first frame after selecting 25C');
  assert.equal(g.captions.at(-1),undefined);
}
{
  const g=game();
  g.tick(40);g.move(-200);g.f.agl=35;g.tick(.4);
  g.move(-620);g.f.agl=35;g.atc.goAround();g.tick(24);
  assert.equal(g.calls.length,5);
  assert.match(g.calls[3].line,/going around/);
  assert.match(g.calls[4].line,/roger/);
}
{
  const g=game();
  g.tick(40);g.move(-4100);g.f.agl=35;g.tick(.4);
  g.atc.goAround();g.tick(24);
  assert.equal(g.calls.length,3,'forget the last tower beyond the far end');
}
{
  // The pilot can still finish all three calls after a short bank just
  // inside the normal initial call distance, while descending at 75 m/s.
  const g=game();
  g.f.groundSpeed=75;
  for(let i=0;i<700;i++){
    g.move(6100-75*i/20);
    g.f.roll=i>=100 && i<108?16:0;
    g.tick(.05);
  }
  assert.deepEqual(g.calls.map(c=>c.role),['Pilot','Pilot','Tower','Pilot']);
  assert.equal(g.cuts.length,1);
}
{
  const g=game();
  g.tick(22.35);g.f.roll=16;g.tick(.4);g.f.roll=0;g.tick(30);
  assert.deepEqual(g.cuts,[]);
  assert.equal(g.calls.length,3,'do not rearm a readback already heard');
}
{
  const g=game();
  g.tick(40);g.move(-4100);g.f.agl=35;
  g.atc.goAround();g.tick(24);
  assert.equal(g.calls.length,3,'reject same-frame go-around after far end');
}
{
  const g=game();
  g.tick(12);
  const guard=g.calls.at(-1).guard;
  assert.equal(guard(),true);
  g.f.autopilot.approachRunway='EDDF 25C';
  assert.equal(guard(),false,'delayed audio must recheck selection even before the next frame');
}
function manualParallel() {
  const g=game({ident:'07L'});
  const old=g.state.world.runways.airports[0];
  const first=old.runways[0],rw=g.state.navRoute.approach.rw;
  const parallel={...first,ends:first.ends.map((end,i)=>({
    ...end,ident:i?'25L':'07R',x:end.x-rw.dz*230,z:end.z+rw.dx*230,
  }))};
  g.state.world.runways={airports:[{...old,runways:[first,parallel]}]};
  g.f.autopilot.on=false;g.state.navRoute=null;
  return g;
}
{
  const g=manualParallel();
  g.tick(5);g.move(8800,230);g.tick(35);
  assert.deepEqual(g.calls.map(c=>c.line.match(/runway (\w+)/)[1]),['07L','07R','07R','07R']);
  assert.equal(g.cuts.length,1,'cancel the old tower on a manual sidestep');
}
for(const [d,expected] of [[-620,5],[-4100,3]]){
  const g=manualParallel();
  g.tick(40);
  g.move(5000,230);g.tick(6);
  assert.equal(g.calls.length,3,'late sidestep cannot clear the new runway');
  g.move(d,230);g.f.agl=35;g.tick(.4);
  g.atc.goAround();g.tick(22);
  assert.equal(g.calls.length,expected,'only keep the previous tower until the far end');
  if(expected===5){
    assert.match(g.calls[3].line,/EDDF Tower, Turkish 350 Heavy, going around/);
    assert.match(g.calls[4].line,/roger/);
  }
}
for(const delay of [0,.05,.55]){
  const g=game({cancelOnAlert:true});
  g.tick(16.5);
  g.state.audio.alertActive=true;g.tick(delay);
  g.f.roll=16;g.tick(.4);
  g.f.roll=0;g.state.audio.alertActive=false;g.tick(45);
  assert.equal(g.cuts.length,1);
  assert.equal(g.calls.length,4,'retry the cancelled readback without issuing a second landing clearance');
  assert.deepEqual(g.calls.map(c=>c.role),['Pilot','Tower','Pilot','Pilot']);
  assert.equal(g.cuts[0],g.calls[2].line);
  assert.equal(g.calls[3].line,g.calls[2].line);
}
for(const t of [6,12,16.5]){
  const g=game({cancelOnAlert:true});
  g.f.groundSpeed=75;
  for(let i=0;i<720;i++){
    g.move(6100-75*i/20);
    g.state.audio.alertActive=i>=t*20 && i<t*20+8;
    g.f.roll=i>t*20 && i<t*20+8 ? 16 : 0;
    g.tick(.05);
  }
  assert.equal(g.cuts.length,1);
  const interrupted=g.calls.findIndex(e=>e.line===g.cuts[0]);
  assert.equal(interrupted,t===6?0:t===12?1:2);
  assert.equal(g.calls[interrupted+1].line,g.cuts[0]);
  assert.deepEqual(g.calls.filter((_,i)=>i!==interrupted).map(e=>e.role),['Pilot','Tower','Pilot']);
}
{
  const g=game({cancelOnAlert:true});
  g.tick(16.5);g.state.audio.alertActive=true;g.tick(.2);
  g.move(3800);g.state.audio.alertActive=false;g.tick(30);
  assert.equal(g.cuts.length,1);
  assert.equal(g.calls.length,3,'do not replay a readback too close to the threshold');
}
{
  const g=game({cancelOnAlert:true});
  g.tick(16.5);g.state.audio.alertActive=true;g.tick(14);
  g.state.audio.alertActive=false;g.tick(45);
  assert.deepEqual(g.calls.slice(3).map(c=>c.line),g.calls.slice(0,3).map(c=>c.line),
    'start afresh after a long interruption');
}
{
  const g=game({cancelOnAlert:true});
  g.f.groundSpeed=75;
  for(let i=0;i<1300;i++){
    g.move(9600-75*i/20);
    g.state.audio.alertActive=(i>=330 && i<338) || (i>=370 && i<670);
    g.tick(.05);
  }
  assert.equal(g.cuts.length,1);
  assert.deepEqual(g.calls.slice(3).map(c=>c.line),g.calls.slice(0,3).map(c=>c.line),
    'the gap includes the second alert during the opening pause');
}
{
  const g=game();
  g.state.audio.alertActive=true;
  g.tick(10);g.move(4600);g.state.audio.alertActive=false;g.tick(45);
  assert.deepEqual(g.calls,[],'an alert consumed the time for a full exchange');
}
{
  const g=game();
  g.f.groundSpeed=75;
  for(let i=0;i<800;i++){
    g.move(6100-75*i/20);
    g.f.roll=i>=200 && i<208?16:0;
    g.tick(.05);
  }
  assert.equal(g.cuts.length,1);
  assert.equal(g.calls.length,1,'avoid restarting when a delayed readback could exceed the safe speaking interval');
}
console.log('PASS final ATC · 3 jets, L/C/R, 16×, alerts, go-around, fresh capture and stale call cancellation');

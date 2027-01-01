// The arrow over a stand is for an airliner on its way in: after a landing or
// a call for a stand, until it is parked, and never for one that starts on the
// runway or leaves.
import assert from 'node:assert/strict';
import { groundField, groundGame, land } from './ground-game.mjs';
import { atStand } from '../src/ground/stands.js';
import airbus from '../src/aircraft/a320neo/spec.js';

const atRunway=({ends})=>({x:ends[0].x+ends[0].dx*60,z:ends[0].z+ends[0].dz*60,heading:ends[0].course});
{
  const g=groundGame('LTFM',{spawn:atRunway}),{gate,step}=g;
  const arrow=()=>!!gate.inbound;
  for(let i=0;i<30;i++)step(.05);
  assert.ok(!arrow(),'lined up for departure');
  assert.ok(g.request());
  assert.ok(arrow(),'called for the stand');
  g.press('cancel');
  for(let i=0;i<30;i++)step(.05);
  assert.ok(!arrow(),'the call was taken back');
  assert.ok(g.request());
  g.ops.reset();
  assert.ok(!arrow());
  await land(g,'36');
  assert.ok(arrow(),'landed');
  g.press('cancel');
  for(let i=0;i<30;i++)step(.05);
  assert.ok(arrow(),'still taxiing in without the service');
  g.ops.reset();
  for(let i=0;i<30;i++)step(.05);
  assert.ok(!arrow(),'a new flight');
  g.dispose();
}
// The model's own events, without the landing card: nothing on the approach,
// the arrow from the touchdown, still there after a hop (a takeoff event and no
// second touchdown), and gone once the aircraft climbs away.
{
  const g=groundGame('LTFM',{spawn:atRunway}),{gate,step,f}=g;
  const wait=(onGround,agl,event)=>{
    g.host.step=()=>{};
    Object.defineProperties(f,{onGround:{configurable:true,set(){},get:()=>onGround},agl:{configurable:true,set(){},get:()=>agl}});
    if(event)f._dispatch(event,{onRunway:true});
    for(let i=0;i<30;i++)step(.05);
    return !!gate.inbound;
  };
  assert.ok(!wait(false,300),'approach');
  f._dispatch('touchdown',{ditched:true});
  assert.ok(!gate.inbound,'on the water');
  f._dispatch('touchdown',{belly:true});
  assert.ok(!gate.inbound,'on its belly');
  assert.ok(wait(true,0,'touchdown'),'touchdown');
  assert.ok(wait(false,1,'takeoff'),'hop');
  assert.ok(wait(true,0),'rolling out after the hop');
  assert.ok(!wait(false,120,'takeoff'),'climbing away');
  assert.ok(!wait(true,0),'only a touchdown starts it');
  g.dispose();
}
// Parked by hand, after a landing or only a call: the arrow goes out for good,
// also when the service is then called off and the aircraft taxis away.
for(const landed of [true,false]) {
  const g=groundGame('LTFM',{spec:airbus,parkingBrake:false,spawn({gate}){
    return {...atStand({...gate.stop,h:gate.headingDeg},-75),heading:gate.heading};
  }}),{gate,step,f,lever}=g;
  const arrow=()=>!!gate.inbound;
  if(landed)f._dispatch('touchdown',{onRunway:true});
  assert.ok(g.request());
  assert.ok(arrow(),'on the way to the stand');
  lever.throttle=.15;
  for(let i=0;i<9000 && !g.button('next');i++)step(1/60);
  assert.ok(arrow() && g.ops.active.phase==='taxi','at the line, not yet parked');
  g.press('next');
  assert.equal(g.ops.active.phase,'parked');
  assert.ok(!arrow(),'parked by hand');
  g.press('cancel');
  lever.throttle=.15;
  for(let i=0;i<30;i++)step(.05);
  assert.ok(!g.ops.active && !arrow(),'still out once the service is gone');
  g.dispose();
}
// Parked with the parking brake and no service at all: that puts the arrow out
// at the stand, not on the way to it.
for(const short of [75,0]) {
  const g=groundGame('LTFM',{spec:airbus,parkingBrake:false,spawn({gate}){
    return {...atStand({x:gate.x,z:gate.z,h:gate.headingDeg},-short),heading:gate.heading};
  }}),{gate,step,f}=g;
  const arrow=brake=>{
    Object.defineProperty(f,'parkingBrake',{configurable:true,set(){},get:()=>brake});
    for(let i=0;i<30;i++)step(.05);
    return !!gate.inbound;
  };
  f._dispatch('touchdown',{onRunway:true});
  assert.ok(arrow(false),'taxiing in');
  assert.equal(arrow(true),short>0,'stopped '+short+' m short');
  assert.equal(arrow(false),short>0,'moves again');
  g.dispose();
}
// Parked by the automatic taxi, then pushed back: out from the stop to the tow.
{
  const g=groundGame('LTFM',{spec:airbus,parkingBrake:false,spawn({ends}){
    const r=ends.find(r=>r.ident==='35R');
    return {x:r.px+r.dx*1700,z:r.pz+r.dz*1700,heading:r.course};
  }}),{gate,ops,press,until}=g;
  assert.ok(g.request());
  press('planIn');until('vacate');
  while(ops.active.phase!=='parked') {
    const leg=ops.active.phase;
    press('atc');until(leg,()=>g.button('atc-readback'));press('atc-readback');
    until(leg,()=>g.button('autoIn'));press('autoIn');
    assert.ok(gate.inbound,'taxiing in');
    for(let n=0;n<60000 && ops.active.phase==='taxiIn';n++)g.step(.05);
    assert.ok(!ops.active.driver?.blocked,ops.active.driver?.reason);
  }
  assert.ok(!gate.inbound,'parked by the driver');
  press('next');until('connect');press('skip');g.permit('push','next');
  assert.equal(ops.active.phase,'towing');
  assert.ok(!gate.inbound,'pushed back');
  g.dispose();
}
// A gate start is at its stand already.
{
  const g=groundGame('LTFM');
  assert.ok(g.request());
  assert.ok(g.ops.active.phase==='parked' && !g.gate.inbound,'starts parked');
  g.press('next');g.until('connect');g.press('skip');g.permit('push','next');
  assert.ok(g.ops.active.phase==='towing' && !g.gate.inbound,'pushed back');
  g.dispose();
}
// Without a surveyed stand a field of the region has "Park 01" where the map
// invents it: on bare ground at LTAG, on the field's own pavement at LTBL. The
// arrow, the call button, the parked vehicles and the service keep off bare
// ground, whether or not the field's pavement is there to ask.
for(const [id,surveyed,usable] of [['LTAC',true,true],['LTBL',false,true],['LTAG',false,false]]) {
  let display;
  const g=groundGame(id,{prepareField:(id,record)=>groundField(id,record,'tr'),
    spawn:atRunway,hud:{onGroundDisplay:fn=>display=fn}});
  const objects=()=>{let n=0;g.scene.traverse(()=>n++);return n;};
  const landed=async()=>{
    g.f._dispatch('touchdown',{onRunway:true});
    await Promise.resolve();
    for(let i=0;i<30;i++)g.step(.05);
  };
  const empty=objects();
  assert.equal(!!g.gate.mapped,surveyed,id);
  // The airport mesh is a separate download. Without it: a stop on pavement
  // in both, and only at LTBL a paved way on to the entry.
  if(!surveyed && !g.loaded)g.gate.paved=p=>usable || p===g.gate.stop;
  await landed();
  assert.equal(!!g.gate.inbound,usable,id+' after the landing');
  assert.equal(!!g.button('call'),usable,id+' call button');
  assert.equal(g.ops.label(id)!==null,usable,id+' on the landing card');
  if(!usable)assert.equal(objects(),empty,id+' has nothing parked');
  if(!surveyed) {
    const paved=g.gate.paved;
    g.gate.paved=null;
    await landed();
    assert.ok(!g.request() && !g.gate.inbound && !g.button('call'),id+' without its pavement probe');
    // The probe arrives after the landing: the HUD's next reading shows the
    // button, which is the only way to call on a touch screen.
    g.gate.paved=paved;
    display(g.f);
    assert.equal(!!g.button('call'),usable,id+' once its pavement is there');
  }
  assert.equal(g.request(),usable,id+' answers the call at '+g.gate.label);
  // The same when a service ends while the pavement is away.
  if(!surveyed && usable) {
    const paved=g.gate.paved;
    g.gate.paved=null;
    g.press('cancel');
    assert.ok(!g.ops.active && !g.button('call'),id+' called off without its pavement');
    g.gate.paved=paved;
    display(g.f);
    assert.ok(g.button('call'),id+' called off, and its pavement is back');
  }
  g.dispose();
}
// An invented stand outside the regions has a drawn pad and keeps both.
{
  const g=groundGame('ZZGR',{spawn:atRunway});
  assert.ok(!g.gate.mapped && g.request() && g.gate.inbound);
  g.dispose();
}
console.log('PASS the stand arrow shows on the way in only');

// The lever and the pedals during an automatic taxi: no snap to idle, no
// to and fro between thrust and brake on a straight, a lever that only runs
// down while the brakes are on, and a stop short of every line. The same on the
// taxiway friction of today and on that of a runway.
import assert from 'node:assert/strict';
import { groundGame, models } from './ground-game.mjs';
import { createInput } from '../src/flight/input.js';
import { EASE, stopAssist } from '../src/ground/guidance.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { atStand } from '../src/ground/stands.js';
import wide from '../src/aircraft/a350/spec.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const FALL=.2;                                       // lever travel per second
const near=(a,b)=>Math.abs(a-b)<1e-9;

{
  const input=createInput(null),f={onGround:true,groundSpeed:3};
  input.setThrottle(.15);
  input.easeThrottle(EASE);
  input.update(.05);
  assert.ok(near(input.state.throttle,.15-EASE*.05));
  for(let i=0;i<30;i++)input.update(.05);
  assert.equal(input.state.throttle,0);
  input.setThrottle(.5);                             // the pilot's own lever stays
  input.update(.05);
  assert.equal(input.state.throttle,.5);
  input.easeThrottle(EASE);input.update(.05);
  input.setTouchLever(.4);input.update(.05);
  assert.equal(input.state.throttle,.4,'a moved lever is the pilot\'s again');
  globalThis.__game={paused:true};
  input.easeThrottle(EASE);input.update(.05);
  assert.equal(input.state.throttle,.4,'not while paused');
  delete globalThis.__game;
  input.easeThrottle(EASE);input.touch.brake=1;input.update(.05);
  assert.equal(input.state.throttle,0,'the brakes close it');

  const g={lined:true,left:5},pilot={throttle:.2,brake:0,yaw:0};
  const eased=stopAssist(f,g,pilot,.05);
  assert.ok(near(eased.throttle,.2) && eased.brake>.2,'the brakes first');
  assert.ok(near(stopAssist(f,g,pilot,.05,.2).throttle,.2-EASE*.05),'then the lever');
  assert.ok(near(stopAssist(f,g,{...pilot,throttle:.2-EASE*.05},.05,.2).throttle,.2-EASE*.05),'two easings are one');
  assert.equal(stopAssist(f,g,{...pilot,throttle:.21},.05,.2).throttle,0,'pushed against the stop');
  assert.equal(stopAssist(f,g,{...pilot,throttle:.5},.05).throttle,0,'more than the brakes should hold');
  assert.equal(stopAssist({...f,groundSpeed:6},g,pilot,.05).throttle,0,'far too fast for the line');
}

function taxi(make,id,ident,spec,station,fps,{mass,smooth}={}) {
  if(smooth)spec={...spec,gear:{...spec.gear,rollingFrictionGrass:spec.gear.rollingFriction??.015}};
  const g=groundGame(id,{make,spec,parkingBrake:false,
    configure(state){if(mass)state.dispatch={mass,fuel:spec.mass.fuelCapacity*.9};},
    spawn({ends}){
      const r=ends.find(r=>r.ident===ident);
      return {x:r.px+r.dx*station,z:r.pz+r.dz*station,heading:r.course};
    }});
  const {f,ops,press}=g,dt=1/fps;
  const name=[spec.id,Math.round(f.mass/1000)+' t',id,fps+' fps',smooth?'runway friction':''].join(' ');
  assert.ok(g.request());
  const t=ops.active;
  let mode='',was=null,peak=0,straight=0,flips=0,most=0,worst=0;
  const control=ops.control.bind(ops);
  let cmd;
  ops.control=(input,d)=>cmd=control(input,d);
  const until=check=>{
    for(let n=0;n<120000;n++){
      if(check())return;
      assert.ok(!t.driver?.blocked,name+' '+t.driver?.reason);
      const driving=t.phase==='taxiIn' && t.driver;
      g.step(dt);
      if(!driving || t.phase!=='taxiIn'){was=null;mode='';continue;}
      if(was!==null){
        worst=Math.max(worst,(was-cmd.throttle)/dt);
        assert.ok(!cmd.brake || !cmd.throttle || cmd.throttle<was,name+' thrust held against the brakes');
      }
      was=cmd.throttle;peak=Math.max(peak,was);
      // Count changes between thrust and brake along each straight, from
      // the moment the speed has settled.
      const s=t.driver.travelled,a=sampleLane(t.lane.points,Math.max(0,s-2)),b=sampleLane(t.lane.points,Math.min(t.lane.length,s+36));
      const turn=Math.atan2(b.x-a.x,a.z-b.z)-f.heading*Math.PI/180;
      if(Math.cos(turn)>.998 && f.groundSpeed>4.6 && t.remaining>40){
        const now=cmd.brake>0?'brake':was>.02?'thrust':mode;
        if(mode && now!==mode)flips++;
        mode=now;straight+=dt;most=Math.max(most,flips);
      } else {mode='';flips=0;}
    }
    assert.fail(name+' stuck in '+t.phase);
  };
  press('planIn');until(()=>t.phase==='vacate');
  while(t.phase!=='parked'){
    press('atc');until(()=>g.button('atc-readback'));press('atc-readback');
    until(()=>g.button('autoIn'));press('autoIn');
    until(()=>t.phase!=='taxiIn');
    if(t.phase!=='parked')assert.ok(t.leg && f.parkingBrake);
  }
  assert.ok(worst<=FALL,name+' lever fell '+worst.toFixed(2)+'/s');
  assert.ok(straight>60 && most<=1,name+' '+most+' changes on a straight');
  assert.ok(peak<(f.mass>250000?.28:.22),name+' peak '+peak.toFixed(3));
  // Still short of the line, never over it.
  assert.ok(t.guide.ready && t.guide.left>.1 && t.guide.left<1.1,name+' '+t.guide.left);
  console.log('PASS',name,'peak lever',peak.toFixed(3),'fastest fall /s',worst.toFixed(2),
    'straight s',Math.round(straight),'stop m',t.guide.left.toFixed(2));
  g.dispose();
}
for(const smooth of [false,true])for(const fps of smooth?[60]:[60,30]){
  taxi(models[0],'LTFM','35R',airbus,1700,fps,{smooth});
  taxi(models[0],'KSFO','28L',boeing,1850,fps,{smooth});
  taxi(models[0],'LTFM','36',wide,1350,fps,{smooth});
  taxi(models[0],'LTFM','36',wide,1350,fps,{smooth,mass:282700});
}
if(models[1])taxi(models[1],'LTFM','36',wide,1350,60,{mass:282700});

// Dur two metres before a line and on again: the jet reaches it under power.
// The lever still runs down gently, also where the parking brake answers a
// step later (?sim=worker), and nobody takes it for the pilot's.
for(const late of [false,true]){
  const g=groundGame('LTFM',{parkingBrake:false,configure(state){state.dispatch={mass:282700,fuel:95000};},
    spawn({ends}){const r=ends.find(r=>r.ident==='36');return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};}});
  const {f,ops,press}=g,command=f.command.bind(f);
  let brakes=[];
  if(late)f.command=(name,order)=>name==='ground' && order.op==='brake' ? void brakes.push(order) : command(name,order);
  const step=()=>{const now=brakes;brakes=[];g.step(1/60);for(const order of now)command('ground',order);};
  const until=check=>{for(let n=0;n<60000;n++){if(check())return;step();}assert.fail('stuck in '+ops.active?.phase);};
  assert.ok(g.request());
  const t=ops.active;
  press('planIn');until(()=>t.phase==='vacate');
  press('atc');until(()=>g.button('atc-readback'));press('atc-readback');
  until(()=>g.button('autoIn'));press('autoIn');
  until(()=>t.driver.remaining<2.6);
  press('stop');until(()=>t.phase==='taxiStop');
  press('resume');
  let was=0,worst=0;
  const control=ops.control.bind(ops);
  ops.control=(input,dt)=>{const cmd=control(input,dt);worst=Math.max(worst,(was-cmd.throttle)/dt);was=cmd.throttle;return cmd;};
  for(let n=0;n<3000 && t.phase==='taxiIn';n++)step();
  assert.equal(t.phase,'inbound','the next leg, not the pilot\'s controls');
  assert.ok(worst>0 && worst<=FALL,'lever fell '+worst.toFixed(2)+'/s');
  console.log('PASS on again just before a line',late?'late brake':'','fastest fall /s',worst.toFixed(2));
  g.dispose();
}

// Rolling up to the stand by hand: the assist says once that it takes the
// power off, eases the lever and still stops short of the line.
for(const [spec,lever] of [[airbus,.15],[airbus,.25],[boeing,.2],[wide,.2]]){
  const g=groundGame('LTFM',{spec,parkingBrake:false,spawn({gate}){
    return {...atStand({...gate.stop,h:gate.headingDeg},-75),heading:gate.heading};
  }});
  assert.ok(g.request());
  const t=g.ops.active;
  g.lever.throttle=lever;
  let worst=0;
  for(let i=0;i<9000 && !t.guide.ready;i++){
    const was=g.lever.throttle;
    g.step(1/60);
    worst=Math.max(worst,(was-g.lever.throttle)*60);
  }
  assert.ok(t.guide.ready && t.guide.left>.2,spec.id+' '+t.guide.left);
  assert.ok(worst>0 && worst<=FALL,spec.id+' lever fell '+worst.toFixed(2)+'/s');
  assert.equal(g.messages.filter(m=>/Durma desteği gazı kısıp/.test(m)).length,1);
  console.log('PASS manual roll to the stand',spec.id,lever,'stop m',t.guide.left.toFixed(2));
  g.dispose();
}

// A pilot who keeps the throttle key pressed, or taps it for a while, still
// stops short: from a roll, and standing just before the line.
const before=(spec,metres)=>groundGame('LTFM',{spec,parkingBrake:false,spawn({gate}){
  return {...atStand({...gate.stop,h:gate.headingDeg},-metres),heading:gate.heading};
}});
for(const spec of [airbus,boeing,wide]){
  const probe=before(spec,80);
  assert.ok(probe.request());
  const nose=80-probe.ops.active.guide.left;
  probe.dispose();
  for(const [start,from,lever,push] of [[15,6,.25,60],[1.2,1.2,0,60],[3,3,0,3],[3,3,.6,0]]){
    const g=before(spec,nose+start),name=`${spec.id} ${from} m, lever ${lever}, pushed ${push} s`;
    assert.ok(g.request());
    const t=g.ops.active;
    assert.ok(Math.abs(t.guide.left-start)<.1,name+' '+t.guide.left);
    g.lever.throttle=lever;
    for(let i=0,pushing=0;pushing<60*45;i++){
      assert.ok(i<60*90,name+' never got there');
      if(t.guide.left<=from+.1 && pushing++<push*60)g.lever.throttle=Math.min(1,g.lever.throttle+.45/60);
      g.step(1/60);
      assert.ok(t.guide.left>0,name+' over the line');
    }
    assert.ok(g.f.groundSpeed<.1);
    console.log('PASS',name,'stop m',t.guide.left.toFixed(2));
    g.dispose();
  }
}

// Taken over by hand, the lever runs down slowly. Assisted flight switched on
// meanwhile must not take it for a take-off, on the runway or off it.
for(const make of models)for(const where of ['runway','taxiway']){
  const g=groundGame('LTFM',{make,parkingBrake:false,configure(state){state.dispatch={mass:282700,fuel:95000};},
    spawn({ends}){const r=ends.find(r=>r.ident==='36');return {x:r.px+r.dx*1350,z:r.pz+r.dz*1350,heading:r.course};}});
  const {f,ops,press,lever,world}=g,events=[];
  f.on('assist',e=>events.push(e.type));
  const until=check=>{for(let n=0;n<60000;n++){if(check())return;g.step(1/60);}assert.fail('stuck in '+ops.active?.phase);};
  const onRunway=()=>world.isOnRunway(f.position.x,f.position.z);
  // A runway rolls easily: there the heavy jet needs little more than .12.
  const power=where==='runway'?.128:.16;
  assert.ok(g.request());
  const t=ops.active;
  press('planIn');until(()=>t.phase==='vacate');
  for(let ready=false;!ready;){
    press('atc');until(()=>g.button('atc-readback'));press('atc-readback');
    until(()=>g.button('autoIn'));press('autoIn');
    until(()=>t.phase!=='taxiIn' || (ready=lever.throttle>power && onRunway()===(where==='runway')));
    assert.notEqual(t.phase,'parked','never under power on the '+where);
  }
  f.clearPendingThrottle();                         // the one from the start
  press('manual');
  const from=lever.throttle;
  assert.ok(from>.125,'handed over under power');
  f.setAssist(true);
  for(let i=0;i<60*4;i++){
    const was=lever.throttle;
    g.step(1/60);
    // The input module takes a lever the model moved.
    if(f.pendingThrottle!=null){lever.throttle=f.pendingThrottle;f.clearPendingThrottle();}
    assert.ok(lever.throttle<=was,where+' lever '+was+' > '+lever.throttle);
    if(!i)assert.ok(lever.throttle>.12,'still running down');
  }
  assert.ok(f.assist.on && lever.throttle===0 && !events.includes('takeoffPower'));
  console.log('PASS assist switched on after the handover,',where,'from lever',from.toFixed(3));
  g.dispose();
}

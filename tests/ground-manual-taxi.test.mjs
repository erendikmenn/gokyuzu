// Scripted keyboard pilot. Project the nose on the approved line independently
// of the HUD, then fly the actual input and flight model without the taxi driver.
import assert from 'node:assert/strict';
import { groundGame, models, distance, wheelSurface } from './ground-game.mjs';
import { createInput } from '../src/flight/input.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { atStand } from '../src/ground/stands.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

function manual(make,id,ident,station,ref,spec){
  const g=groundGame(id,{make,spec,assist:true,spawn({ends}){
    const r=ends.find(e=>e.ident===ident);
    return {x:r.px+station*r.dx,z:r.pz+station*r.dz,heading:r.course};
  }});
  const {window,Ev,f,ops,press,step,until,lever,button}=g;
  const input=createInput(window);
  input.setAircraft(spec);
  const held=new Set(),used=new Set();
  function key(code,on){
    if(on===held.has(code))return;
    window.dispatchEvent(new Ev(on?'keydown':'keyup',{code,key:code}));
    if(on){held.add(code);used.add(code);}else held.delete(code);
  }
  function tap(code){key(code,true);key(code,false);}
  function tick(){
    input.update(.05);
    Object.assign(lever,input.state);
    step(.05);
    input.setThrottle(lever.throttle);
  }
  const solid=wheelSurface(g);
  tap('F8');
  const t=ops.active,resets=f.resets;
  assert.equal(t.stop.ref,ref);
  let total=0,peak=0,maxError=0;
  for(const phase of ['vacate','inbound']){
    press('planIn');until(phase);
    const {lane,leg}=t,exit=phase==='vacate';
    assert.ok(!t.manualGuide && !t.atc.cleared);
    press('atc');until(phase,()=>button('atc-readback'));
    press('atc-readback');until(phase,()=>button('autoIn'));
    assert.ok(t.atc.cleared && f.parkingBrake);
    press('manual');
    assert.equal(t.phase,'taxi');
    assert.ok(!t.driver && !f.assist.on && !t.atc);
    assert.match(g.document.body.textContent,/Yeşil hattı/);
    assert.equal(t.manualGuide.lane,lane);
    assert.equal(t.manualGuide.leg,leg);
    let s=0;
    for(let i=0;i<45000;i++){
      const nose=t.guide.p;
      const error=at=>distance(sampleLane(lane.points,at),nose);
      while(s+.25<lane.length && error(s+.25)<error(s))s+=.25;
      const aim=sampleLane(lane.points,s+9);
      const heading=Math.atan2(aim.x-nose.x,nose.z-aim.z)*180/Math.PI;
      const turn=(heading-f.heading+540)%360-180;
      const left=leg.goal-s,speed=f.groundSpeed;
      maxError=Math.max(maxError,error(s));peak=Math.max(peak,speed);
      assert.ok(maxError<2 && peak<3.6,id+' '+phase+' '+s);
      assert.ok(Math.abs(t.manualGuide.travelled-s)<.6);
      if(exit ? left<3 && speed<.12 && f.throttle<.05 : t.guide.ready && button('next'))break;
      key('KeyQ',turn<-.45 && input.state.yaw>turn/64);
      key('KeyE',turn>.45 && input.state.yaw<turn/64);
      const throttle=left<(exit?5:3)?0:speed<1.7?2:speed>2.7?0:1;
      if(throttle && Math.abs(input.state.throttle-throttle/10)>.001)tap('Digit'+throttle);
      key('KeyZ',!throttle);
      key('KeyB',speed>3.4 || (exit && left<2.4));
      tick();
      assert.ok(f.onGround && !t.driver && t.phase==='taxi' && !f.assist.on);
      for(const c of f.spec.contacts){
        const tyre=atStand({...f.position,h:f.heading},-c.position.z,c.position.x);
        assert.ok(solid(tyre),id+' '+phase+' '+s+' '+c.kind);
      }
      assert.ok(i<44999,'stalled at '+s);
    }
    for(const code of [...held])key(code,false);
    for(let i=0;i<10;i++)tick();
    assert.ok(f.groundSpeed<.15 && f.throttle<.05);
    if(exit)assert.ok(button('planIn') && !g.world.isOnRunway(f.position.x,f.position.z));
    total+=s;
  }
  assert.ok(t.guide.ready && t.guide.distance<1.4 && Math.abs(t.guide.turn)<1);
  for(const code of ['F8','KeyQ','KeyE','Digit2','Digit1','KeyZ','KeyB'])assert.ok(used.has(code),code);
  press('next');
  assert.ok(f.parkingBrake && t.phase==='parked' && !t.manualGuide);
  press('next');until('connect');
  assert.ok(f.engines.every(e=>e.out) && f.resets===resets);
  console.log('PASS',id,ident,ref,spec.id,Math.round(total)+'m',(peak*1.944).toFixed(2)+'kt',
    'max offset',maxError.toFixed(2),'stop',t.guide.distance.toFixed(2));
  g.dispose();
}
for(const make of models){
  manual(make,'LTFM','36',1350,'D16',airbus);
  manual(make,'KSFO','28L',1850,'A7',boeing);
}

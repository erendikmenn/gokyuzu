// Scripted keyboard pilot. Project the nose on a reference line independently
// of the HUD, then fly the actual input and flight model without the taxi driver.
import assert from 'node:assert/strict';
import { groundGame, models, distance, wheelSurface } from './ground-game.mjs';
import { createInput } from '../src/flight/input.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { atStand } from '../src/ground/stands.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import wide from '../src/aircraft/a350/spec.js';

function keyboardPilot(g,id,ref){
  const {window,Ev,f,ops,press,step,until,lever,button}=g;
  const spec=f.spec;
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
  function drive(phase,lane,goal){
    const exit=phase==='vacate',apron=phase==='apron';
    let s=0,start=0;
    for(let i=0;i<45000;i++){
      const nose=t.guide.p;
      const error=at=>distance(sampleLane(lane.points,at),nose);
      while(s+.25<lane.length && error(s+.25)<error(s))s+=.25;
      if(!i)start=s;
      const aim=sampleLane(lane.points,s+9);
      const heading=Math.atan2(aim.x-nose.x,nose.z-aim.z)*180/Math.PI;
      const turn=(heading-f.heading+540)%360-180;
      const left=goal-s,speed=f.groundSpeed;
      maxError=Math.max(maxError,error(s));peak=Math.max(peak,speed);
      assert.ok(maxError<(apron?4.5:2) && peak<3.6,id+' '+phase+' '+s);
      if(apron)assert.ok(!t.manualGuide && !t.atc && !button('planIn'));
      else assert.ok(Math.abs(t.manualGuide.travelled-s)<.6);
      if(exit ? left<3 && speed<.12 && f.throttle<.05 : t.guide.ready && button('next'))break;
      key('KeyQ',turn<-.45 && input.state.yaw>turn/64);
      key('KeyE',turn>.45 && input.state.yaw<turn/64);
      const lowPower=spec.id==='a350' && speed<.5?3:2;
      const throttle=left<(exit?5:3)?0:speed<1.7?lowPower:speed>2.7?0:1;
      if(throttle && Math.abs(input.state.throttle-throttle/10)>.001)tap('Digit'+throttle);
      key('KeyZ',!throttle);
      key('KeyB',speed>3.4 || (exit && left<2.4));
      tick();
      assert.ok(f.onGround && !t.driver && t.phase==='taxi' && !f.assist.on);
      for(const c of f.spec.contacts){
        const tyre=atStand({...f.position,h:f.heading},-c.position.z,c.position.x);
        assert.ok(solid(tyre),id+' '+phase+' '+s+' '+c.kind);
      }
      if(apron){
        const pose={...f.position,h:f.heading};
        for(let r=-spec.span/2+1;r<spec.span/2;r+=3.5){
          const wing=atStand(pose,-.43*Math.abs(r),r);
          assert.ok(!g.world.hitTest(wing.x,g.airport.elevation+4.2,wing.z,2.8),'wing at '+s);
        }
      }
      assert.ok(i<44999,'stalled at '+s);
    }
    for(const code of [...held])key(code,false);
    for(let i=0;i<10;i++)tick();
    assert.ok(f.groundSpeed<.15 && f.throttle<.05);
    if(exit)assert.ok(button('planIn') && !g.world.isOnRunway(f.position.x,f.position.z));
    if(apron)assert.ok(s-start>400,'short apron approach');
    total+=s-start;
  }
  function park(ident,tolerance){
    assert.ok(t.guide.ready && t.guide.distance<1.4 && Math.abs(t.guide.turn)<tolerance);
    press('next');
    assert.ok(f.parkingBrake && t.phase==='parked' && !t.manualGuide);
    press('next');until('connect');
    assert.ok(f.engines.every(e=>e.out) && f.resets===resets);
    console.log('PASS',id,ident,ref,spec.id,Math.round(total)+'m',(peak*1.944).toFixed(2)+'kt',
      'max offset',maxError.toFixed(2),'stop',t.guide.distance.toFixed(2),'heading error',t.guide.turn.toFixed(2));
    g.dispose();
  }
  return {t,used,drive,park};
}

function manual(make,id,ident,station,ref,spec){
  const g=groundGame(id,{make,spec,assist:true,spawn({ends}){
    const r=ends.find(e=>e.ident===ident);
    return {x:r.px+station*r.dx,z:r.pz+station*r.dz,heading:r.course};
  }});
  const {f,press,until,button}=g;
  const {t,used,drive,park}=keyboardPilot(g,id,ref);
  for(const phase of ['vacate','inbound']){
    press('planIn');until(phase);
    const {lane,leg}=t;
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
    drive(phase,lane,leg.goal);
  }
  for(const code of ['F8','KeyQ','KeyE','Digit2','Digit1','KeyZ','KeyB'])assert.ok(used.has(code),code);
  park(ident,1);
}

// The 105 m parking stripe points into a gap in the pavement. A human
// can take the painted connector 114 m left, then use the open apron.
// Pilot inputs only. No surveyed route, runway crossing or ATC clearance.
function sabihaApron(make,spec){
  const g=groundGame('LTFJ',{make,spec,assist:true,spawn({gate}){
    const p=atStand({...gate.stop,h:gate.headingDeg},-193,-272);
    return {...p,heading:gate.heading+Math.PI/2};
  }});
  const {t,drive,park}=keyboardPilot(g,'LTFJ','14');
  assert.ok(!t.driver && !t.atc && !g.button('planIn'));
  const stop={...g.gate.stop,h:g.gate.headingDeg},points=[];
  function mark(behind,right){
    const p=atStand(stop,-behind,right),prev=points.at(-1);
    p.s=prev?prev.s+distance(prev,p):0;
    points.push(p);
  }
  // Lead the nose wide enough to keep the A350's inner main on the bend.
  for(const [d,r] of [[193,-272],[194,-200],[198,-167],[197,-147],[192,-131],[184,-120],
    [174,-114],[163,-110],[152,-108],[140,-108],[128,-111]])mark(d,r);
  const apron=94,R=32,D=Math.PI/180;
  for(let a=0;a<=90;a+=5)mark(apron+R-R*Math.sin(a*D),-114+R-R*Math.cos(a*D));
  for(let a=0;a<=90;a+=5)mark(apron-R+R*Math.cos(a*D),-R+R*Math.sin(a*D));
  mark(0,0);
  const length=points.at(-1).s;
  drive('apron',{points,length},length);
  park('apron',4);
}
for(const make of models){
  manual(make,'LTFM','36',1350,'D16',airbus);
  manual(make,'KSFO','28L',1850,'A7',boeing);
  for(const spec of [airbus,boeing,wide])sabihaApron(make,spec);
}

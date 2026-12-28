// Scripted keyboard pilot. Project the nose onto test coordinates and
// fly the actual input and flight model without the taxi driver.
import assert from 'node:assert/strict';
import { distance, wheelSurface } from './ground-game.mjs';
import { createInput } from '../src/flight/input.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { atStand } from '../src/ground/stands.js';

export function keyboardPilot(g,id,ref,{solid=wheelSurface(g),elevation=g.airport.elevation}={}){
  const {window,Ev,f,ops,press,step,lever,button}=g;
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
  if(!ops.active)tap('F8');
  const t=ops.active,resets=f.resets;
  assert.equal(t.stop.ref,ref);
  let total=0,peak=0,maxError=0;
  function drive(phase,lane,goal){
    const exit=phase==='vacate',apron=phase==='apron';
    let offStrip=!g.world.isOnRunway(f.position.x,f.position.z);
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
        const onStrip=g.world.isOnRunway(f.position.x,f.position.z);
        assert.ok(!offStrip || !onStrip,'runway re-entry at '+s);
        if(!onStrip)offStrip=true;
        const pose={...f.position,h:f.heading};
        for(let r=-spec.span/2+1;r<spec.span/2;r+=3.5){
          const wing=atStand(pose,-.43*Math.abs(r),r);
          assert.ok(!g.world.hitTest(wing.x,elevation+4.2,wing.z,2.8),'wing at '+s);
        }
      }
      assert.ok(i<44999,'stalled at '+s);
    }
    for(const code of [...held])key(code,false);
    for(let i=0;i<10;i++)tick();
    assert.ok(f.groundSpeed<.15 && f.throttle<.05);
    if(exit)assert.ok(button('planIn') && !g.world.isOnRunway(f.position.x,f.position.z));
    if(apron)assert.ok(offStrip && s-start>400,'incomplete apron approach');
    total+=s-start;
  }
  function park(tolerance){
    assert.ok(t.guide.ready && t.guide.distance<1.4 && Math.abs(t.guide.turn)<tolerance);
    press('next');
    assert.ok(f.parkingBrake && t.phase==='parked' && !t.manualGuide);
    assert.equal(f.resets,resets);
    return {total,peak,maxError};
  }
  return {t,used,drive,park};
}

// The 105 m parking stripe points into a gap in the pavement. A human
// can take the painted connector 114 m left, then use the open apron.
// Pilot inputs only. No surveyed route, runway crossing or ATC clearance.
export function parkAtSabiha(g,{from06L=false,gate=g.gate,...opts}={}){
  const {t,drive,park}=keyboardPilot(g,'LTFJ','14',opts);
  assert.ok(!t.driver && !t.atc && !g.button('planIn'));
  // Gate paint is fixed. The assigned nose position on the last straight
  // depends on the type of aircraft, and is farther back for narrow bodies.
  const stop={...gate.stop,h:gate.headingDeg},points=[];
  function mark(behind,right){
    const p=atStand(stop,-behind,right),prev=points.at(-1);
    p.s=prev?prev.s+distance(prev,p):0;
    points.push(p);
  }
  if(from06L){
    assert.ok(g.world.isOnRunway(g.f.position.x,g.f.position.z));
    // Local coordinates in metres behind and right of the parking mark.
    // Follow 06L's painted left turn, then the parallel taxiway.
    points.push({...t.guide.p,s:0});
    for(const [d,r] of [[407,-1064],[403,-1047],[397,-1015],[388,-983],[383,-968],
      [365,-920],[345,-878],[316,-827],[269,-750],[249,-715],[219,-662],[202,-623],[197,-611],
      [198,-539],[199,-428],[195,-229]])mark(d,r);
  }else mark(193,-272);
  // Lead the nose wide enough to keep the A350's inner main on the bend.
  for(const [d,r] of [[194,-200],[198,-167],[197,-147],[192,-131],[184,-120],
    [174,-114],[163,-110],[152,-108],[140,-108],[128,-111]])mark(d,r);
  const apron=94,R=32,D=Math.PI/180;
  for(let a=0;a<=90;a+=5)mark(apron+R-R*Math.sin(a*D),-114+R-R*Math.cos(a*D));
  for(let a=0;a<=90;a+=5)mark(apron-R+R*Math.cos(a*D),-R+R*Math.sin(a*D));
  points.push({...t.stop,s:points.at(-1).s+distance(points.at(-1),t.stop)});
  const length=points.at(-1).s;
  drive('apron',{points,length},length);
  const metrics=park(4);
  if(from06L)assert.ok(metrics.total>1200);
  return metrics;
}

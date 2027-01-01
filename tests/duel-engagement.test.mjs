import assert from 'node:assert/strict';
import { station, track, launch, ready, flyShot, dispense, tickStation, FLARES, RACK, RELOAD } from '../src/duel/engagement.js';

const from={x:0,y:1000,z:0}, target={...from,z:-400,heading:0};
const a=station(), b=station(), dt=1/60;
const step=()=>{
  tickStation(a,dt); tickStation(b,dt);
  return flyShot(a,target,dt);
};
function resolve() {
  for(let i=0;i<300;i++) {
    const result=step();
    if(result) return result;
  }
  assert.fail('missile never retired');
}
track(a,true,3,1);
assert.equal(a.lock,0);
a.radar=true;
track(a,true,.5,1);
assert.ok(!launch(a,from,target,400));
assert.equal(a.missiles,RACK);
track(a,true,.5,1);
assert.ok(ready(a));
assert.ok(dispense(b,null,target),'early release');
assert.ok(launch(a,from,target,400));
assert.equal(a.missiles,RACK-1);
assert.ok(!launch(a,from,target,400));
assert.ok(!dispense(b,a.shot,target),'salvo still on cooldown');
for(let i=0;i<30;i++) step();
assert.ok(a.shot.z<0 && a.shot.z>target.z);
assert.equal(a.hits,0);
track(a,false,dt,1);
assert.equal(a.lock,0);
assert.equal(resolve(),'hit','IR independent of radar after launch');
assert.equal(a.hits,1);
for(let i=0;i<60;i++) step();
track(a,true,1,1);
assert.ok(launch(a,from,target,400));
assert.ok(dispense(b,a.shot,target));
assert.equal(a.lock,1,'a flare does not jam the radar');
assert.equal(resolve(),'decoy');
assert.equal(b.saves,1);
assert.equal(b.flares,FLARES-2);
assert.ok(launch(a,from,target,400));
target.heading=1.4;
assert.equal(resolve(),'miss');
assert.equal(a.hits,1);
assert.ok(launch(a,from,target,400));
assert.equal(resolve(),'hit');
assert.ok(!ready(a));
tickStation(a,RELOAD);
assert.equal(a.missiles,RACK);
for(let i=0;i<FLARES-2;i++){tickStation(b,5);assert.ok(dispense(b,null,target));}
tickStation(b,5);
assert.ok(!dispense(b,null,target));
assert.equal(b.flares,0);
for (const speed of [180,220,260,280,350,390,416,550]) {
  const pilot=station(), moving={...target,heading:0};
  pilot.lock=1;
  assert.ok(launch(pilot,{...from,speed,heading:0},moving,400));
  for (let i=0;i<200 && pilot.shot;i++) {
    moving.z-=speed*dt;
    flyShot(pilot,moving,dt);
  }
  assert.equal(pilot.hits,1,'straight target at '+speed);
}
console.log('PASS radar interlock, flight, decoys, manoeuvres and independent magazines');

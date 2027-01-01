import assert from 'node:assert/strict';
import { station, track, launch, ready, flyShot, dispense, tickStation, FLARES, RACK, BELT, cannon } from '../src/duel/engagement.js';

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
track(a,false,3,1);
assert.equal(a.lock,0);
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
tickStation(a,600);
assert.equal(a.missiles,0);
assert.equal(ready(a),false);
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

const origin={x:0,y:0,z:0},at={x:0,y:0,z:-530};
for(const unlimited of [true,false]) {
  const c=station(unlimited);
  c.lock=1;
  c.trigger=true;
  for(let i=0;i<200;i++) {
    tickStation(c,.05);
    assert.equal(cannon(c,origin,0,0,-1,at),unlimited||i<BELT/3?3:0);
    assert.equal(cannon(c,origin,0,0,-1,at),0,'rate limit');
  }
  assert.equal(c.rounds,unlimited?BELT:0);
  assert.equal(c.strikes,unlimited?600:BELT);
  for(let i=0;i<8;i++){
    tickStation(c,4);
    assert.equal(dispense(c,null,origin),unlimited||i<FLARES);
    assert.equal(dispense(c,null,origin),false);
    assert.equal(launch(c,origin,at,530),unlimited||i<RACK);
    assert.equal(launch(c,origin,at,530),false);
    if(c.shot)flyShot(c,at,4);
  }
  assert.equal(c.flares,unlimited?FLARES:0);
  assert.equal(c.missiles,unlimited?RACK:0);
  assert.equal(c.salvos,unlimited?8:FLARES);
}
const gun=station();
gun.trigger=true;
for(const aim of [[1,0,0,at],[0,0,1,at],[0,0,-1,{...at,z:-900}]]) {
  tickStation(gun,.05);
  assert.equal(cannon(gun,origin,...aim),0);
}
assert.equal(gun.spent,9);
assert.equal(gun.strikes,0);
console.log('PASS cannon aim, cooldowns and finite or unlimited stores');

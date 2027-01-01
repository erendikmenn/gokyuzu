import assert from 'node:assert/strict';
import {
  STEP, PILOTS,
  launchMatch, createMatch, stepFrame, stepMatch, fire, flare, roundNumber, newRound
} from '../src/duel/rules.js';

import { IR_DAMAGE } from '../src/duel/engagement.js';
assert.equal(STEP,1/60);
const straight=(t,speed=180)=>({x:0,y:1150,z:-speed*t,heading:0,speed,fx:0,fy:0,fz:-1});
function run(fps,seed) {
  const s=createMatch('normal',seed);
  const at=t=>({...straight(t),x:100*Math.sin(t*.3),y:1270+60*Math.sin(.15*t)});
  launchMatch(s,at(0));
  const samples=[];
  const floor=b=>{samples.push([b.x,b.z]); return 350+300*Math.sin(b.z*.001);};
  for(let i=0;i<fps*30;i++) stepFrame(s,1/fps,at,floor);
  assert.equal(s.tick,1800);
  assert.equal(samples.length,120);
  assert.ok(Math.abs(s.pendingTime)<1e-8);
  return [s.bot,s.score,s.rivalScore,s.phase,s.pass,s.you.evades,s.enemy,samples];
}
const signatures=new Set();
for (const seed of [1,8,15,22,35,47,9061]) {
  const ref=run(60,seed);
  for (const hz of [24,30,60,90,120,144]) assert.deepEqual(run(hz,seed),ref);
  signatures.add(JSON.stringify(ref[0]));
}
assert.ok(signatures.size>=5);
for(const value of [null,0,'10000',1.2,'bad',-1,Infinity]) assert.equal(roundNumber(value),1);
assert.equal(roundNumber('0762'),762);
for(const seed of [1,2,7777,9999]) {
  for (const r of [0,.1,.4567,.99999999]) {
    const n=newRound(seed,r);
    assert.ok(n>=1 && n<=9999 && n!==seed);
  }
}
let trials=0;
for(const level of Object.keys(PILOTS)) for (const speed of [160,180]) {
  for(let seed=1;seed<=64;seed++) {
    const s=createMatch(level,seed);
    launchMatch(s,straight(0,speed));
    let first=0;
    for(let i=0;i<180;i++) {
      stepMatch(s,straight(s.elapsed+STEP,speed));
      if (!s.inScan) break;
      first+=STEP;
    }
    assert.ok(first>=s.pilot.charge+.09,level+' '+speed+' #'+seed+' opening '+first);
    trials++;
  }
}
{
  const s=createMatch('normal',2);
  const p=straight(0,0);
  launchMatch(s,p);
  stepFrame(s,30,()=>p,()=>0);
  assert.equal(s.tick,9,'no catch-up of an entire hidden period');
  for(let i=0;i<50;i++)stepMatch(s,p);
  assert.equal(s.you.lock,1);
  assert.equal(s.score,0);
}
function chase() {
  const s=createMatch(),p=straight(0,0);
  launchMatch(s,p);
  Object.assign(s.bot,{x:0,y:p.y,z:620,heading:0,pitch:0});
  s.phase='chase';
  for(let i=0;i<100;i++) stepMatch(s,p);
  assert.equal(s.enemy.lock,1);
  assert.ok(!s.enemy.shot,'hard-lock warning precedes launch');
  return {s,p};
}
{
  const {s,p}=chase();
  p.x=750;
  stepMatch(s,p);
  assert.equal(s.enemy.lock,0);
  assert.equal(s.you.evades,1);
  assert.equal(s.launchIn,0);
}
for(const defend of [false,true]) {
  const {s,p}=chase();
  for(let i=0;i<49;i++) stepMatch(s,p);
  assert.ok(s.enemy.shot);
  assert.equal(s.rivalScore,0);
  if (defend) assert.ok(flare(s,p));
  for(let i=0;i<135;i++) stepMatch(s,p);
  assert.equal(s.rivalScore-s.enemy.strikes,defend?0:IR_DAMAGE);
  assert.equal(s.you.saves,defend?1:0);
}
const finish=createMatch('easy',7);
launchMatch(finish,straight(0));
finish.elapsed=3600-STEP;
finish.enemy.hp=IR_DAMAGE;
stepMatch(finish,straight(0));
assert.equal(finish.result,null);
for(let i=0;i<40;i++)stepMatch(finish,straight(i*STEP));
assert.ok(fire(finish,straight(40*STEP)));
for(let i=40;i<220;i++)stepMatch(finish,straight(i*STEP));
assert.equal(finish.result.seed,7);
assert.equal(finish.result.reason,'down');
console.log('PASS seeded replay, 24–144 fps, '+trials+' openings, radar break, flare and untimed shootdown');

// A fast or high player used to get permanently stranded outside contact
// after defeating the fourth missile. The rival must be able to close again.
for(const speed of [110,180,350,390,420,445,520]) {
  for(const level of ['easy','normal','hard']) {
    const s=createMatch(level,1);
    launchMatch(s,straight(0,speed));
    for(let i=1;i<=60*420 && !s.result;i++){
      const p=straight(i*STEP,speed);
      p.y+=Math.min(7350,i*STEP*120);
      if (s.enemy.shot?.age>.3 && !s.enemy.shot.diverted) flare(s,p);
      stepMatch(s,p);
    }
    assert.equal(s.enemy.hits,0);
    assert.ok(s.enemy.strikes>0 && s.result?.winner==='bot',level+' at '+speed);
  }
}
const close=createMatch('easy',1);
const slow=straight(0,110);
launchMatch(close,slow);
Object.assign(close.bot,{x:0,y:slow.y,z:65,heading:0});
close.phase='chase';
stepMatch(close,slow);
assert.equal(close.enemy.strikes,3);
for(const [speed,altitude] of [[180,230],[400,150],[665,8500]]) {
  const s=createMatch('normal',1);
  launchMatch(s,straight(0,speed));
  for(let i=1;i<=60*300 && !s.result;i++){
    const p=straight(i*STEP,speed);
    p.y=1150+Math.sign(altitude-1150)*Math.min(Math.abs(altitude-1150),i*STEP*90);
    if (s.enemy.shot?.age>.3 && !s.enemy.shot.diverted) flare(s,p);
    stepMatch(s,p);
    assert.ok(s.bot.y>0,'maintain ground clearance');
  }
  assert.ok(!s.enemy.hits && s.enemy.strikes>0 && s.result?.winner==='bot',speed+' m/s at '+altitude+' m');
}
console.log('PASS close-range, low and high altitude and fast gun passes after decoys');

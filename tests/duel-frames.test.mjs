import assert from 'node:assert/strict';
import {
  LIMIT, GOAL, EXTRA, RANGE, STEP, SHIELD_REST, RECOVERY, PILOTS,
  launchMatch, createMatch, stepFrame, stepMatch, shield, tag, roundNumber, newRound
} from '../src/duel/rules.js';

assert.deepEqual([LIMIT,GOAL,EXTRA,RANGE,STEP,SHIELD_REST,RECOVERY],[120,5,30,1100,1/60,24,1.8]);
const straight=(t,speed=180)=>({x:0,y:1150,z:-speed*t,heading:0,speed,fx:0,fy:0,fz:-1});
function run(fps,seed) {
  const s=createMatch('normal',seed);
  const at=t=>({...straight(t),x:100*Math.sin(t*.3),y:1270+60*Math.sin(.15*t)});
  launchMatch(s,at(0));
  const samples=[];
  const floor=b=>{samples.push([b.x,b.z]); return 350+300*Math.sin(b.z*.001);};
  for(let i=0;i<fps*60;i++) stepFrame(s,1/fps,at,t=>(t%8)<3,floor);
  assert.equal(s.tick,3600);
  assert.equal(samples.length,240);
  assert.ok(Math.abs(s.pendingTime)<1e-8);
  return [s.bot,s.score,s.rivalScore,s.phase,s.pass,s.evades,samples];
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
      stepMatch(s,straight(s.elapsed+STEP,speed),false);
      if (!s.inRing) break;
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
  stepFrame(s,30,()=>p,()=>false,()=>0);
  assert.equal(s.tick,9,'no catch-up of an entire hidden period');
  tag(s,'you');
  for(let i=0;i<100;i++)stepMatch(s,p,true);
  assert.equal(s.playerMeter,0);
  assert.equal(s.score,1);
}
function evade(mode) {
  const s=createMatch(), p=straight(0,0);
  launchMatch(s,p);
  Object.assign(s.bot,{x:0,y:p.y,z:350,heading:0,pitch:0});
  Object.assign(s,{phase:'chase',rivalMeter:.7});
  stepMatch(s,p,false);
  assert.ok(s.threatened);
  if (mode==='shield') shield(s);
  if (mode==='return') s.phase='cross';
  p.x=370;
  for(let i=0;i<37;i++) {
    if (i===2 && mode==='brief') p.x=0;
    stepMatch(s,p,false);
  }
  return s;
}
const escaped=evade('turn');
assert.equal(escaped.evades,1);
assert.equal(escaped.cue,'evade');
assert.equal(evade('brief').evades,0);
assert.equal(evade('return').evades,0);
const saved=evade('shield');
assert.equal(saved.evades,0);
assert.equal(saved.saves,1);
assert.equal(saved.cue,'save');
const finish=createMatch('easy',7);
launchMatch(finish,straight(0));
finish.elapsed=LIMIT-STEP;
stepMatch(finish,straight(0),false);
assert.equal(finish.cue,'golden');
stepMatch(finish,straight(0),false);
assert.equal(finish.serial,1);
tag(finish,'you');
assert.equal(finish.result.seed,7);
assert.equal(finish.result.reason,'golden');
console.log('PASS seeded replay, 24–144 fps, '+trials+' openings, shield, evade and overtime');

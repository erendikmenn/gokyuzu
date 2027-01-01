// Every engine out on the take-off roll, near the rotation speed and above it:
// assisted flight gives the take-off up. It does not ask for the nose, does
// not raise it itself as the runway runs out, and brakes to a stop. Both
// flight models.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { models } from './ground-game.mjs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';

const runways=JSON.parse(readFileSync(new URL('../data/sf/runways.json',import.meta.url)));
const r=runwayEnds(runways).find(e=>e.name==='KSFO 28L');
const KT=.514444;
const world={runways,getGroundHeight:()=>4,isWater:()=>false,hitTest:()=>null,
  isOnRunway:(x,z)=>{const a=(x-r.px)*r.dx+(z-r.pz)*r.dz;return a>-60 && a<r.length+60 && Math.abs((z-r.pz)*r.dx-(x-r.px)*r.dz)<r.width/2;}};

// Full take-off power from `from` metres down the runway. `fail` is injected
// at `kt` knots, or `over` knots above the rotation speed, then `pitch` held.
function roll(make,spec,{from=300,over=0,kt=0,fail='engineAll',pitch=0,secs=90}) {
  const f=make(spec,{}),events=[];
  f.on('assist',e=>events.push(e.type));
  f.setAssist(true);
  f.reset({x:r.px+r.dx*from,z:r.pz+r.dz*from,heading:r.course},world);
  const along=()=>(f.position.x-r.px)*r.dx+(f.position.z-r.pz)*r.dz;
  const out={cues:new Set(),events,nose:-Infinity,air:false,lever:Infinity,held:0};
  let lever=0,t=0;
  const step=(pitch=0)=>{
    f.step(1/60,{pitch,roll:0,yaw:0,brake:0,throttle:lever},world);
    if(f.pendingThrottle!=null){lever=f.pendingThrottle;f.pendingThrottle=null;}
    assert.ok(!f.crashed,spec.id+' '+f.crashReason);
    t+=1/60;
  };
  step();lever=.3;
  while(f.ias<(kt ? kt*KT : f.vSpeeds.vr+over*KT) && t<90)step();
  assert.ok(t<90 && f.onGround && lever>=.85,spec.id+' reaches the speed');
  Object.assign(out,{kt:f.ias/KT,at:along()});
  if(fail)f.failures.inject(fail,{index:0,restartable:false});
  events.length=0;
  for(const end=t+secs;t<end && !(f.onGround && f.groundSpeed<.3) && !out.air;) {
    step(pitch);
    out.cues.add(f.assist.cue);
    out.nose=Math.max(out.nose,f.pitch);out.lever=Math.min(out.lever,lever);
    if(pitch)out.held=Math.max(out.held,f.brakes);
    out.air||=!f.onGround;
  }
  return Object.assign(out,{gs:f.groundSpeed,end:along()});
}
const say=(name,o)=>`${name}: failed at ${o.kt.toFixed(0)} kt, ${o.at.toFixed(0)} m; cue ${[...o.cues].filter(Boolean).join(' ') || '-'}, said ${o.events.join(' ') || '-'}, nose ${o.nose.toFixed(1)}°, ${o.air?'airborne':o.gs<.3?'stopped':'still '+(o.gs/KT).toFixed(0)+' kt'} at ${o.end.toFixed(0)} of ${r.length.toFixed(0)} m`;

const rows=[],bad=[];
const check=(name,o,ok)=>{rows.push(say(name,o));if(!ok)bad.push(say(name,o));};
const quiet=o=>!o.cues.has('rotate') && !o.events.includes('rotate') && !o.air && o.nose<4 && o.gs<.3;
for(const [n,make] of models.entries())for(const id of ['a320neo','b737','f16','f22']) {
  const {default:spec}=await import(`../src/aircraft/${id}/spec.js`);
  const name=id+(n?' wasm':' js');
  for(const at of [{over:-2},{over:2},...(id==='a320neo' ? [{kt:144}] : [])]) {
    const o=roll(make,spec,at);
    check(name+' hands off',o,quiet(o) && o.end<r.length && o.lever>=.85);
  }
  // Faster, and so far down the runway that its end comes near while the speed
  // is still above the rotation speed: there the assist raised the nose itself.
  const far=roll(make,spec,{over:20,secs:0}).at-300;
  const late=roll(make,spec,{over:20,from:Math.max(60,r.length-1200-far)});
  check(name+' near the end',late,quiet(late));
  // The player's own pull still raises the nose, and no brake works against it.
  // (not the 737's nose: both engines out leave it in manual reversion, with less than half the elevator)
  const own=roll(make,spec,{over:10,pitch:.6,secs:4});
  check(name+' own pull',own,(id==='b737' || own.air || own.nose>5) && !own.held);
  // With an engine left, and with all of them, the take-off goes on.
  for(const fail of spec.engines>1 ? ['engine',null] : [null]) {
    const on=roll(make,spec,{over:0,fail,secs:1});
    check(name+(fail?' one engine out':' all well'),on,on.cues.has('rotate'));
  }
}
console.log(rows.join('\n'));
assert.equal(bad.length,0,'\n'+bad.join('\n'));
console.log('PASS every engine out on the roll: the assist stops the aircraft');

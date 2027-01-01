// A take-off given up without engines, what comes with the brakes: a nose the
// assist has begun to raise stays from lifting the aircraft off, the aircraft
// stays where it has stopped, on a slope too, and a hard turn on the brakes
// does not roll it over.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { models } from './ground-game.mjs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';

const runways=JSON.parse(readFileSync(new URL('../data/sf/runways.json',import.meta.url)));
const r=runwayEnds(runways).find(e=>e.name==='KSFO 28L');
const KT=.514444;
const on=(x,z)=>(x-r.px)*r.dx+(z-r.pz)*r.dz;
// The runway, `grade` up (+) or down along the roll.
const field=(grade=0)=>({runways,getGroundHeight:(x,z)=>40+grade*on(x,z),isWater:()=>false,hitTest:()=>null,isOnRunway:()=>true});

function start(make,spec,{from=300,grade=0}) {
  const f=make(spec,{}),world=field(grade),said=[],s={f,said,lever:0,t:0};
  f.on('assist',e=>said.push(e.type));
  f.setAssist(true);
  f.reset({x:r.px+r.dx*from,z:r.pz+r.dz*from,heading:r.course},world);
  s.along=()=>on(f.position.x,f.position.z);
  s.step=(raw={})=>{
    f.step(1/60,{pitch:0,roll:0,yaw:0,brake:0,...raw,throttle:s.lever},world);
    if(f.pendingThrottle!=null){s.lever=f.pendingThrottle;f.pendingThrottle=null;}
    s.t+=1/60;
  };
  s.until=(done,secs,raw)=>{for(const end=s.t+secs;s.t<end && !f.crashed;){if(done())return true;s.step(raw);}return done();};
  s.go=done=>{s.step();s.lever=.3;assert.ok(s.until(done,90) && f.onGround,spec.id+' reaches the speed');};
  // (the WASM model's tanks are not the test's to empty: tests/sim-wasm.test.mjs has it run dry)
  s.fail=kind=>{if(kind==='fuel')f.fuel=0;else f.failures.inject(kind,{index:0,restartable:false});};
  return s;
}
const spec=async id=>(await import(`../src/aircraft/${id}/spec.js`)).default;
const bad=[],row=(ok,text)=>{console.log((ok?'  ':'! ')+text);if(!ok)bad.push(text);};

for(const [n,make] of models.entries()) {
  const on=n?' wasm':' js';
  // ---- 1. the engines lost `wait` seconds after the assist has begun to raise the nose
  for(const id of ['a320neo','b737','a350','f16','f22','f35','kaan','nf5','f4']) {
    const S=await spec(id);
    const probe=start(make,S,{});probe.go(()=>probe.f.ias>probe.f.vSpeeds.vr+20*KT);
    const from=Math.max(60,r.length-1200-(probe.along()-300));
    const hop=(wait,change,own)=>{
      const s=start(make,S,{from}),f=s.f;let sink=0;
      f.on('touchdown',e=>{sink=Math.max(sink,-e.verticalSpeed);});
      s.go(()=>s.said.includes('rotate'));
      s.until(()=>false,wait-1e-6);
      const o={kt:f.ias/KT,nose:f.pitch,up:!f.onGround,air:0,high:0,peak:f.pitch,drop:0};if(!own)s.fail('engineAll');
      if(change)change(f);
      let last=f.pitch,y=f.position.y;
      s.until(()=>{
        if(!f.onGround)o.air+=1/60;
        o.high=Math.max(o.high,f.position.y-y);o.peak=Math.max(o.peak,f.pitch);
        if(f.onGround)o.drop=Math.max(o.drop,(last-f.pitch)*60);
        last=f.pitch;return f.onGround && f.groundSpeed<.3;
      },120);
      return Object.assign(o,{sink,crash:f.crashed&&f.crashReason,end:s.along()});
    };
    for(const wait of [0,.1,.2,.3,.4,.5,.6,.8]) {
      const o=hop(wait);
      row(wait>.4 || o.up || !o.air && !o.crash,`${id}${on} nose up for ${wait} s, ${o.kt.toFixed(0)} kt, ${o.nose.toFixed(1)}°${o.up?', airborne before the failure':''}: ${o.air.toFixed(1)} s in the air, ${o.high.toFixed(1)} m high, nose to ${o.peak.toFixed(1)}°, down at up to ${o.drop.toFixed(1)}°/s, touched down at ${o.sink.toFixed(1)} m/s, ${o.crash?'CRASH '+o.crash:'stopped at '+o.end.toFixed(0)+' m'}`);
    }
    // (to choose by, the JS model only: the hydraulics kept for a while after the engines stop, as their pumps run down; with the tanks empty they stay)
    if(!n)for(const [name,kind,keep,push,hold] of [['hydraulics kept','fuel',0,0],['kept, push','fuel',0,.6],['kept, hold','fuel',0,0,1],['kept, push + hold','fuel',0,.6,1],['kept 1 s','engineAll',1,0],['kept 2 s','engineAll',2,0],['kept 3 s','engineAll',3,0],['kept 2 s, push','engineAll',2,.6]]) {
      const change=f=>{
        const a=f.assist,ground=a._groundFrame.bind(a),air=a._initialFrame.bind(a);
        a._groundFrame=(...x)=>{const o=ground(...x);if(push && a.phase==='takeoff' && f.wow && o.pitch<=.15 && f.pitch>.5)o.pitch=-push*Math.min(1,f.pitch/3);return o;};
        a._initialFrame=dt=>{const c=a.climbout;if(hold)a.climbout=false;air(dt);a.climbout=c;};
        if(kind==='fuel')f.fuel=0;
        else {   // the engines stop now, their effects on the controls come `keep` seconds later
          f.failures.inject('engineAll',{index:0,restartable:false});
          const lost={...f.fx},was=a.input.bind(a);let t=0;
          const set=v=>{for(const k of ['law','pitchAuth','rollAuth','rateScale','assistScale','trimRate','trimFrozen','brakeScale','steer'])f.fx[k]=v[k];};
          const good={law:'normal',pitchAuth:1,rollAuth:1,rateScale:1,assistScale:1,trimRate:1,trimFrozen:false,brakeScale:1,steer:true};
          set(good);
          a.input=(dt,...x)=>{t+=dt;if(t<keep)set(good);else if(t-dt<keep)set(lost);return was(dt,...x);};
        }
      };
      console.log(`  trial ${id} ${name}: `+[.2,.3,.4,.5,.6,.8,1,1.3].map(w=>{const o=hop(w,change,true);return `${w} s ${o.up?'UP ':''}${o.air.toFixed(1)} s ${o.high.toFixed(1)} m ${o.peak.toFixed(0)}° sink ${o.sink.toFixed(1)} drop ${o.drop.toFixed(0)}${o.crash?' CRASH':''}`;}).join(' | '));
    }
  }
  // ---- 2. stopped on a slope, hands off: still there half a minute later
  for(const id of ['a320neo','b737','a350','f16','f4'])for(const kind of n?['engineAll']:['fuel','engineAll'])for(const grade of [0,.02,-.02,.03,-.03])for(const cut of [true,false]) {
    const s=start(make,await spec(id),{grade}),f=s.f;
    s.go(()=>f.ias>90*KT);s.fail(kind);if(cut)s.lever=0;
    const stopped=s.until(()=>f.groundSpeed<.3,90),at=s.along();
    let fast=0;s.until(()=>{fast=Math.max(fast,f.groundSpeed);return false;},30);
    const went=s.along()-at;
    row(stopped && Math.abs(went)<1 && !f.crashed,`${id}${on} ${kind}, ${(grade*100).toFixed(0)} % slope, throttle ${cut?'cut':'up'}: ${stopped?'stopped':'NOT stopped'}, then ${went.toFixed(1)} m in 30 s, up to ${fast.toFixed(2)} m/s, parking brake ${f.parkingBrake??f.sys?.parkingBrake}, brakes ${f.brakes.toFixed(2)}`);
  }
  // (the player lets it roll again: the brake pressed and let go, or the throttle moved; held to the stop, it is set when let go)
  for(const id of ['a320neo','f16']) {
    const park=async()=>{const s=start(make,await spec(id),{grade:-.03});s.go(()=>s.f.ias>90*KT);s.fail('engineAll');s.lever=0;return s;};
    const tap=await park();tap.until(()=>tap.f.groundSpeed<.3,90);tap.until(()=>false,2);
    const set=tap.f.parkingBrake,at=tap.along();tap.until(()=>false,1,{brake:1});tap.until(()=>false,10);
    const push=await park();push.until(()=>push.f.groundSpeed<.3,90);push.until(()=>false,2);push.lever=.2;push.until(()=>false,2);
    const held=await park();held.until(()=>held.f.groundSpeed<.3,90,{brake:1});held.until(()=>false,2,{brake:1});
    const own=held.f.parkingBrake,here=held.along();held.until(()=>false,10);
    row(set && !tap.f.parkingBrake && !push.f.parkingBrake && !own && held.f.parkingBrake && Math.abs(held.along()-here)<1,`${id}${on} parking brake: set ${set}; after a tap of the brake ${tap.f.parkingBrake}, rolled ${(tap.along()-at).toFixed(1)} m; after the throttle ${push.f.parkingBrake}; the player's brake held ${own}, let go ${held.f.parkingBrake}, rolled ${(held.along()-here).toFixed(1)} m`);
  }
  // ---- 3. a whole pedal held on the way to the stop
  const turn=(s,secs,raw)=>{let bank=0;s.until(()=>{bank=Math.max(bank,Math.abs(s.f.bank??s.f.roll??0));return false;},secs,raw);return `${s.f.crashed?'CRASH '+s.f.crashReason:'stays up'}, bank to ${bank.toFixed(1)}°`;};
  for(const id of ['f16','f22','f35','kaan','nf5','f4','a320neo','b737','a350'])for(const kind of n?['engineAll']:['fuel','engineAll']) {
    const out=[];let over=false;
    for(const kt of [50,40,35,30,26,23,20,17,14,10])for(const yaw of [1,-1]) {
      const s=start(make,await spec(id),{}),f=s.f;
      s.go(()=>f.ias>70*KT);s.fail(kind);s.lever=0;
      s.until(()=>f.groundSpeed<kt*KT,60);
      const text=turn(s,25,{yaw});over||=f.crashed;out.push(`${kt*yaw} kt ${text}`);
    }
    row(!over,`${id}${on} ${kind}, pedal at: ${out.join('; ')}`);
  }
  // (for comparison, with the engines running: the player's own brake in the same turn)
  for(const id of ['f16','f22','f35','kaan'])for(const brake of [0,.2,.4,.6,.8,1]) {
    const out=[];
    for(const kt of [50,40,35,30,26,23,20,17,14]) {
      const s=start(make,await spec(id),{}),f=s.f;
      s.go(()=>f.ias>70*KT);s.lever=0;
      s.until(()=>f.groundSpeed<kt*KT,60,{brake:1});
      out.push(`${kt} kt ${turn(s,5,{yaw:1,brake})}`);
    }
    row(true,`${id}${on} engines running, brake ${brake}: ${out.join('; ')}`);
  }
}
assert.equal(bad.length,0,`\n${bad.length} rows:\n`+bad.join('\n'));
console.log('PASS a take-off given up without engines: no hop, no creep, no roll-over');

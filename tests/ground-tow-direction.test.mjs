import assert from 'node:assert/strict';
import {towOptions} from '../src/ground/tow-path.js';
import jet from '../src/aircraft/a350/spec.js';

const stop={x:0,z:0,h:0,nose:25.91};
const point=x=>({x,z:95});
for (const side of [1,-1]) for (const reverse of [true,false]) {
  const lane=[point(-82*side),point(60*side)];
  const continuation=[point(60*side),point(200*side)];
  const paths=reverse ? [continuation.reverse(),lane.reverse()] : [lane,continuation];
  const options=towOptions(stop,jet,paths);
  assert.ok(options[0].exit.h*side>0,'follow the extended lane irrespective of point order');
  const through=reverse ? [point(220),point(-220)] : [point(-220),point(220)];
  const target={x:side*1200,z:95};
  assert.ok(towOptions(stop,jet,[through],target)[0].exit.h*side>0,'face the selected departure end');
  assert.ok(towOptions(stop,jet,[through],{...target,x:-target.x})[0].exit.h*side<0);
}
const link=[point(-116),point(69)];
link.apronExit=true;
assert.ok(towOptions(stop,jet,[link],point(1300)).every(p=>p.exit.h<0),'mapped apron exit must not reverse');
console.log('PASS mirrored dead ends, split paths, opposing departures and one-way apron links');

import {turnaround} from '../src/ground/turnaround.js';
import {gatePositions} from '../data/world/airfield-gates.js';
import {taxiNetwork} from '../src/ground/tow-path.js';
const [, , lon,lat,bx,by]=gatePositions.KSFO;
const fwd=(x,y)=>[(x-lon)*111225*Math.cos(lat*Math.PI/180),(y-lat)*111225];
const [dx,dn]=fwd(bx,by);
const a7={...stop,h:Math.atan2(-dx,-dn)*180/Math.PI};
const taxi=taxiNetwork('KSFO',fwd,a7);
const a7Plan=towOptions(a7,jet,taxi)[0];
assert.ok(Math.cos((a7Plan.exit.h-208)*Math.PI/180)>.999,'A7 must leave facing the connected lane, not 028°');
const [,,lng,lt,lng2,lt2]=gatePositions.LTFM;
const ist=(x,y)=>[(x-lng)*111225*Math.cos(lt*Math.PI/180),(y-lt)*111225];
const [east,north]=ist(lng2,lt2);
const d16={...stop,h:Math.atan2(-east,-north)*180/Math.PI};
const exits=towOptions(d16,jet,taxiNetwork('LTFM',ist,d16));
assert.ok(Math.cos(exits[0].exit.h*Math.PI/180)>.999 && exits[0].turnOff<115);
assert.ok(exits[0].parts[0].length>=jet.length*.22 && exits[0].parts.every(k=>Math.abs(k.k)<.06));
assert.ok(exits.some(p=>Math.cos(p.exit.h*Math.PI/180)<-.999));
for(const blocked of [false,true]){
  const f={spec:jet,heading:0,position:{x:0,z:stop.nose},engines:[{out:true,n1:0}],onGround:true,
    parkingBrake:true,throttle:0,groundSpeed:0,command(_,c){if(c.op==='brake')this.parkingBrake=!!c.value;}};
  const through=[point(-250),point(250)];
  const all=towOptions(stop,jet,[through]);
  const left=all.find(p=>p.exit.h<0), right=all.find(p=>p.exit.h>0);
  let open=true;
  const t=turnaround(f,stop,{canTow:()=>false,planTow:()=>open?[left,right]:left});
  t.act('next');t.act('next');t.control({},.1);t.act('skip');
  for(let i=0;i<60&&t.phase!=='push';i++)t.control({},.25);
  assert.equal(t.phase,'push');
  t.act('direction');
  assert.ok(t.path===right&&f.parkingBrake);
  open=!blocked;t.act('next');
  if(blocked){
    assert.ok(t.phase==='push'&&t.path===left&&t.replanned&&f.parkingBrake);
    t.act('next');
  }
  assert.ok(t.phase==='towing'&&!f.parkingBrake);
  t.act('direction');
  assert.equal(t.path,blocked?left:right);
}
console.log('PASS A7 mapped departure, preview, revalidation, brake and lockout');

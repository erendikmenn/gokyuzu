import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { taxiSpace } from '../src/maps/world/world-airfield-taxi.js';
import { inside } from '../src/maps/world/world-airfield-clearance.js';

const lanes=[
  [{x:1200,z:-1250},{x:30,z:45},{x:-1090,z:1120}],
  [{x:-1700,z:-280},{x:1900,z:183}],
  [{x:-512,z:690},{x:-512,z:140},{x:-512,z:140},{x:-546,z:-647}],
  [{x:-640,z:512},{x:1140,z:512}],
];
const ring=a=>a.map(([u,v])=>new Vector2(u,v));
const pads=[
  [ring([[-610,-390],[940,-320],[520,830],[-90,76],[-500,649]]),
    ring([[-130,-256],[-150,-32],[384,-64],[422,-300]])],
  [ring([[-896,0],[-672,0],[-608,320],[-1024,576]])],
];
const service={contains:(x,z,m)=>Math.abs(x-930)<38+m && Math.abs(z+711)<72+m};
const {clear}=taxiSpace(lanes,pads,{clearance:{service}});
function brute(x,z,radius,margin) {
  if (service.contains(x,z,margin)) return false;
  if (pads.some(([outer,...holes])=>inside(x,z,outer)&&!holes.some(r=>inside(x,z,r)))) return false;
  for (const lane of lanes) for (let i=1;i<lane.length;i++) {
    const a=lane[i-1], b=lane[i], u=b.x-a.x, v=b.z-a.z;
    const t=Math.max(0,Math.min(1,((x-a.x)*u+(z-a.z)*v)/(u*u+v*v||1)));
    if ((x-a.x-u*t)**2+(z-a.z-v*t)**2<radius*radius) return false;
  }
  return true;
}
for (let i=0;i<18000;i++) {
  const x=(i%10===0 ? i%39-19 : 23*Math.sin(i*1.725))*64;
  const z=(i%7===0 ? i%41-20 : 20*Math.cos(i*2.111))*64;
  const r=[11,13.1,16,17][i%4],m=i%5;
  assert.equal(clear(x,z,r,m),brute(x,z,r,m),'lane or apron clearance at '+[x,z]);
}
console.log('PASS 18,000 taxi apron, hole, ramp, seam and long diagonal clearance comparisons');

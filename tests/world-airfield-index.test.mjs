import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { taxiMarkings, taxiSpace } from '../src/maps/world/world-airfield-taxi.js';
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

// Each edge has three stations. The shared middle is exposed on the
// right, blocked on the left. Do not repeat the full clearance query.
const joins=new Set();
const line=[0,8,16].map(x=>({x,z:0,nx:0,nz:1}));
const bend=taxiMarkings([line],{clear(x,z) {
  const key=x+','+z;
  assert.ok(!joins.has(key),'repeated edge test at '+key);
  joins.add(key);
  return x!==8 || z>0;
}},0);
assert.equal(joins.size,6);
assert.equal(bend.geometry.index.count,24,'two centre segments, two right edges, no left edge');
bend.geometry.dispose();
bend.material.dispose();

// Multiple edge runs on a single long leg can exceed the initial estimate.
// Also exercise the WebGL element-index boundary on a synthetic dense chart.
const path=[{x:0,z:7,nx:0,nz:1},{x:640,z:7,nx:0,nz:1}];
const split={clear:x=>x%40<=20};
for (const n of [1,530]) {
  const m=taxiMarkings(Array(n).fill(path),split,0);
  const {index,attributes:{position,normal,stripe}}=m.geometry;
  assert.equal(position.count,4*33*n);
  assert.equal(normal.count,position.count);
  assert.equal(stripe.count,position.count);
  assert.equal(index.array.at(-1),position.count-1);
  assert.equal(index.array.BYTES_PER_ELEMENT,n===1?2:4);
  assert.equal(stripe.getY(0),0);
  assert.equal(stripe.getY(4),1);
  assert.equal(stripe.getX(5),1);
  assert.equal(normal.getY(5),1);
  assert.equal(position.getX(position.count-1),620);
  m.geometry.dispose();
  m.material.dispose();
}
console.log('PASS fragmented long edges and 16/32 bit taxi paint indices');

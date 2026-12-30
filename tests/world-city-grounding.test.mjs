import assert from 'node:assert/strict';
import { imprintLots } from '../src/maps/world/city-grounding.js';

const size=514,extent=2048,span=1024;
const target=()=>{
  const data=new Uint8Array(4*size*size);
  for(let i=3;i<data.length;i+=4)data[i]=255;
  return data;
};
const at=(u,v)=>4*((1+v)*size+1+u);
const plan=(x,z,yaw=0,key=29)=>{
  const a=Math.cos(yaw),b=Math.sin(yaw);
  const ring=[[-13,-6],[13,-6],[13,6],[-13,6],[-13,-6]].map(([u,v])=>
    ({x:2*(x+u*a-v*b),y:2*(z+u*b+v*a)}));
  return {key,zone:'residential',area:312,height:7,base:0,rings:[ring]};
};
const apply=(data,...plans)=>imprintLots(data.buffer,plans,span,extent,size);
const home=plan(501,501),tilted=plan(501,501,Math.PI/4);
const data=target();
apply(data,home);
const alpha=(x,z)=>data[at(x,z)+3];
assert.ok(alpha(250,250)>=224&&alpha(250,250)<=231,'roof');
assert.ok(alpha(250,253)>alpha(250,251)&&alpha(250,253)<alpha(250,255),'wall');
assert.ok(alpha(250,255)<255&&alpha(250,258)===255,'yard');
assert.ok(alpha(255,250)<235&&alpha(250,255)>239,'long wall follows the footprint');
const pixels=target();
apply(pixels,tilted);
assert.ok(pixels[at(254,254)+3]<238&&pixels[at(254,246)+3]>239);
const protectedCells=[[0,0,255,255],[0,128,0,255],[0,255,0,255],[235,0,0,255],
  ...[1,2,3,4,5,6].map(v=>[164,0,0,v*32])];
for(const [i,rgba] of protectedCells.entries())data.set(rgba,at(245+i,250));
apply(data,home,tilted);
for(const [i,rgba] of protectedCells.entries()){
  const p=at(245+i,250);
  assert.deepEqual([...data.subarray(p,p+4)],rgba);
}
const fwd=target(),rev=target();
apply(fwd,home,tilted);apply(rev,tilted,home);
assert.deepEqual(fwd,rev);
for(const extra of [{rings:[...home.rings,...home.rings]},{zone:'industrial'},{height:130},{base:6},
  {area:18},{area:1730},{area:63},{rings:plan(2,502).rings}]) {
  const p=target();
  apply(p,{...home,...extra});
  assert.deepEqual(p,target());
}
for(let i=0;i<fwd.length;i+=4) {
  assert.equal(fwd[i]|fwd[i+1]|fwd[i+2],0);
  assert.ok(fwd[i+3]>=224);
}
console.log('PASS oriented lot contact, clipped edges, holes, other land use, masks, bounds and order independence');

import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { lowSun } from '../src/maps/world/landmark-light.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

const up=new Vector3(0,1,0),west=new Vector3(-.91,.34,.23).normalize();
const east=new Vector3(.91,.34,-.23).normalize();
const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
const site=id=>landmarkSites.find(s=>s.id===id);
const layer=(angle,sunDirection,{night=0,cloud=0,shadows=true,turns=false}={})=>{
  const c=Math.cos(angle),s=Math.sin(angle),group=new Group();
  const utm={fwd(lon,lat) {
    const x=lon*84000,y=lat*111111;
    return [c*x-s*y,s*x+c*y];
  }};
  const model=gameLandmarks(group,utm,night,()=>5,{sunDirection,sunTurns:turns,quality:{cityShadows:shadows},air:{cover:cloud}});
  function move(id) {
    const {lon,lat}=site(id),[x,n]=utm.fwd(lon,lat);
    model.update({x,z:-n,altitudeM:335});
    return group.getObjectByName('world-landmark-'+id);
  }
  return {group,move,dispose:model.dispose};
};

// A grid rotation must not change the baked exposure if the light and scene
// turn together. Surface positions, indices and lamp colours are invariant.
for(const id of ['empire-state','chrysler','us-bank-tower','eiffel','louvre-pyramid']) {
  const a=layer(0,west),b=layer(.62,west.clone().applyAxisAngle(up,.62));
  const m=a.move(id),n=b.move(id);
  assert.ok(m.castShadow&&n.castShadow);
  const colors=mesh=>mesh.geometry.attributes.color.array;
  assert.ok(colors(m).every((v,i)=>Math.abs(v-colors(n)[i])<=1),id+' true bearing');
  a.dispose();b.dispose();
  for(const detail of [false,true]) {
    const A=landmarkGeometry(site(id),0,detail,west),B=landmarkGeometry(site(id),0,detail,east);
    assert.ok(same(A.attributes.position.array,B.attributes.position.array));
    assert.ok(same(A.index.array,B.index.array));
    const l=A.attributes.color.array,r=B.attributes.color.array;
    assert.ok(l.some((v,i)=>v>r[i]+25)&&r.some((v,i)=>v>l[i]+25),id+' opposite lit surfaces');
    const night=landmarkGeometry(site(id),1,detail,west),studio=landmarkGeometry(site(id),1,detail);
    assert.ok(same(night.attributes.color.array,studio.attributes.color.array));
    for(const g of [A,B,night,studio])g.dispose();
  }
}
// The free grid turns on a long flight, by 75 degrees from London by New York
// to Agra, and the live sun turns with it. The walls keep the side it is on.
for(const angle of [-2.4,.62,1.31]) {
  const a=layer(0,west,{turns:true}),b=layer(angle,west,{turns:true}),c=layer(angle,west);
  const [m,n,fixed]=[a,b,c].map(l=>l.move('taj-mahal').geometry.attributes.color.array);
  assert.ok(m.every((v,i)=>Math.abs(v-n[i])<=1),'lit side after a turn of '+angle);
  assert.ok(m.some((v,i)=>Math.abs(v-fixed[i])>25));
  for(const l of [a,b,c])l.dispose();
}
for(const [options,expected] of [[{},true],[{cloud:1},false],[{shadows:false},false],[{night:1},false]]) {
  const {move,group,dispose}=layer(0,west,options);
  const a=move('empire-state'),b=move('chrysler');
  const batch=group.getObjectByName('world-landmark-manhattan');
  assert.equal(a.castShadow,expected);
  assert.equal(b.castShadow,expected);
  assert.equal(batch.castShadow,expected);
  assert.ok(!a.visible&&!b.visible&&batch.visible);
  dispose();
  assert.equal(group.children.length,0);
}
// The light goes down with the sun, blue first, and nothing changes from the
// default sun (20 degrees) upward, under a closed sky or at night.
const at=el=>{const e=el*Math.PI/180;return new Vector3(-Math.cos(e),Math.sin(e),0);};
const light=(el,options={})=>{
  const {move,dispose}=layer(0,at(el),options),{array}=move('taj-mahal').geometry.attributes.color;
  const sum=[0,0,0],full=array instanceof Uint16Array?65535:255;
  array.forEach((v,i)=>{sum[i%3]+=v;});
  // Eight bits by day, as ever. A low sun would show their steps.
  assert.equal(array.constructor,el<20&&!options.night&&!options.cloud?Uint16Array:Uint8Array);
  dispose();
  return sum.map(v=>v/full/(array.length/3));
};
const shares=el=>Object.values(lowSun(Math.sin(el*Math.PI/180))).flat();
assert.ok([20,35,70].every(el=>shares(el).every(v=>v===1)));
assert.ok(shares(19.99).every(v=>v>.99&&v<=1),'no step at the default sun');
assert.ok(shares(-.01).every(v=>v>=0&&v<.3));
const day=light(20);
let last=day;
for(const el of [12,6,3,1]) {
  const now=light(el);
  assert.ok(now.every((v,i)=>v<last[i]),'darker at '+el);
  assert.ok(now[2]/now[0]<last[2]/last[0]||el<3,'redder at '+el);
  last=now;
}
// As measured in the game on a white box at 3 degrees: less than half of the
// red and a quarter of the green are left.
const low=light(3).map((v,i)=>v/day[i]);
assert.ok(low[0]>.3&&low[0]<.5&&low[1]>.17&&low[1]<.32&&low[2]>.1&&low[2]<.3,low.join(' '));
assert.deepEqual(lowSun(.05,.5),lowSun(1));
assert.ok(light(3,{cloud:.5}).every((v,i)=>v>light(3)[i]));
// A roof loses more than a wall in the sun, whose light comes in level.
const {sun:[wall],roof,level}=lowSun(Math.sin(3*Math.PI/180));
assert.ok(roof<.25&&roof<wall&&level.every(v=>v<.25));
assert.equal(lowSun(Math.sin(20*Math.PI/180)-1e-16),lowSun(1),'rounding of a direction');
const roofs=el=>{
  const g=landmarkGeometry(site('taj-mahal'),0,true,at(el)),{position:p,color:c}=g.attributes,i=g.index.array;
  const v=[0,1,2].map(()=>new Vector3());
  let sum=0;
  for(let t=0;t<i.length;t+=3) {
    v.forEach((a,k)=>a.fromBufferAttribute(p,i[t+k]));
    const n=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
    if(n.y>.99*n.length())sum+=c.getX(i[t])*n.length();
  }
  g.dispose();
  return sum;
};
assert.ok(roofs(3)<.2*roofs(20),'level roofs go down with the sun');
// Dusk has the unlit stone of the night, not that of the day.
const dusk=light(-1,{night:1/8}),studio=light(20,{night:0});
assert.ok(dusk.every((v,i)=>v<.4*studio[i]),'dark after sunset');
for(const id of ['empire-state','chrysler']) {
  const {move,group,dispose}=layer(0,at(3));
  move('empire-state');move('chrysler');
  const batch=group.getObjectByName('world-landmark-manhattan').geometry.attributes.color;
  const own=group.getObjectByName('world-landmark-'+id).geometry.attributes.color;
  assert.equal(batch.array.constructor,own.array.constructor);
  assert.ok(batch.normalized);
  assert.ok(batch.array.join().includes(own.array.subarray(0,60).join()),id+' keeps its colours in the shared draw');
  dispose();
}
console.log('PASS landmark daylight, low sun, LOD, grid convergence, shared city shadow budget and night lamps');

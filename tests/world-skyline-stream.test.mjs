import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import * as T from 'three';
import { gameCity } from '../src/maps/world/game-city.js';
import { skylineCount } from '../src/maps/world/game-skyline.js';
import { skylineWhole,skylinePage } from '../src/maps/world/skyline.js';
import { skylineBlocks,packPage,packCell } from '../tools/geo/world/skyline-layout.mjs';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';

// The layer leaves work for the next frame once a frame has used its share of
// real time. A busy machine must not decide which frame this test looks at.
performance.now=()=>0;

const plans=Array.from({length:6},(_,k)=>{
  const u=500+25*k,v=511;
  const ring=[[u,v],[u+15,v],[u+15,v+12],[u,v+12],[u,v]].map(([x,y])=>({x,y}));
  return {rings:[ring],zone:'',tags:{},corners:4,height:80-k,area:180,base:0,key:k,cx:u+7.5-512,cz:5};
});
// Towers whose crown comes before the shaft that carries it.
{
  const block=(u,base,height,size=15,v=511)=>({...plans[0],base,height,area:400,cx:u+size/2-512,
    rings:[[[u,v],[u+size,v],[u+size,v+size],[u,v+size],[u,v]].map(([x,y])=>({x,y}))]});
  const whole=(...list)=>{
    const blocks=skylineBlocks(list,1024,1024,0,0);
    assert.deepEqual(blocks.map(b=>b.rank),list.map((_,i)=>i),'keep the order of the test');
    return [...skylineWhole(skylinePage(Uint8Array.from(packPage(1024,1024,[packCell(8192,8192,blocks)])).buffer,{x:1024,y:1024})[0])];
  };
  const house=block(700,0,90),crown=block(500,100,140),shaft=block(503,0,100,9);
  assert.deepEqual(whole(house,house,house),[0,1,2,3]);
  assert.deepEqual(whole(shaft,crown,house),[0,1,2,3],'the shaft is there already');
  assert.deepEqual(whole(house,crown,house,shaft,house),[0,1,4,4,4,5],'draw as far as the shaft');
  assert.deepEqual(whole(block(500,140,180),house,crown,house,shaft,house),[0,5,5,5,5,5,6],'the crown stands on a part that is raised too');
  assert.deepEqual(whole(block(500,10,90),house,block(500,0,10)),[0,1,2,3],'a low gap does not show from afar');
  assert.deepEqual(whole(crown,house,block(560,0,100)),[0,1,2,3],'a shaft beside it carries nothing');
  assert.deepEqual(whole(crown,house,block(560,0,100,15,570)),[0,1,2,3],'nor one that lies across the corner');
  assert.deepEqual(whole(crown,house,block(503,0,80,9)),[0,1,2,3],'nothing in the cell reaches the crown');
}

const lon=.5*360/16384,lat=Math.atan(Math.sinh(-Math.PI/16384))*180/Math.PI;
const key='skyline52/1024-1024';
const blocks=skylineBlocks(plans,1024,1024,lat,lon);
let buf=gzipSync(packPage(1024,1024,[packCell(8192,8192,blocks)]));
let calls=0,origin=0,gnd=37,avoid=false;
globalThis.irtifaHasAsset=k=>k===key;
globalThis.irtifaSurface=async k=>{assert.equal(k,key);calls++;return buf;};
const group=new T.Group(),stats={},ctx={quality:{cityLodScale:1}};
const utm={fwd:(u,v)=>[(u-lon)*111195+origin,(v-lat)*111195]};
const layer=gameCity(group,utm,()=>gnd,()=>avoid,false,stats,null,ctx);
const run=(alt=100,dt=.1)=>layer.update({lon,lat,x:origin,z:0,altitudeM:alt},dt);
run();
for(let j=0;j<50&&stats.skylineBlocks!==6;j++) {
  await new Promise(resolve=>setTimeout(resolve,5));
  run();
}
assert.equal(stats.skylineBlocks,6);
assert.equal(stats.skylinePages,1);
assert.equal(calls,1);
const far=group.getObjectByName('world-skyline-8192-8192');
assert.ok(far.visible);
assert.equal(far.geometry.attributes.position.getY(0),117);
const total=far.geometry.drawRange.count;
const tile={key:'8192-8192',x:8192,y:8192,slot:0};
const detailed=n=>makeCityMesh(plans.slice(0,n),{road:()=>0},{x:tile.x,lat,size:768},1024,1024);
layer.install(tile,detailed(2));
run();
assert.equal(stats.buildings,2);
assert.equal(stats.skylineBlocks,4);
assert.ok(far.geometry.drawRange.start>0);
assert.equal(far.geometry.drawRange.count+far.geometry.drawRange.start,total);
// The outline of a palace in front and an added house behind are not in the archive. They take no far building away.
layer.install(tile,makeCityMesh([{...plans[0],place:0},...plans.slice(0,2).map((p,i)=>({...p,place:i+1})),{...plans[5],height:6,inferred:true}],
  {road:()=>0},{x:tile.x,lat,size:768},1024,1024));
run();
assert.equal(stats.buildings,4);
assert.equal(stats.skylineBlocks,4,'far buildings behind a palace');
layer.install(tile,detailed(6));
run();
assert.equal(stats.skylineBlocks,0);
assert.equal(far.visible,false);
layer.install(tile,null);
run();
assert.equal(stats.skylineBlocks,6);
assert.equal(far.geometry.drawRange.start,0);
origin=2500;gnd=46;
layer.reproject();run(150,2);
assert.ok(Math.abs(far.matrix.elements[12]-origin)<.001);
assert.equal(far.geometry.attributes.position.getY(0),126);
avoid=true;run(150,2);
assert.equal(stats.skylineBlocks,0);
avoid=false;
ctx.quality.cityLodScale=.55;run();
assert.equal(stats.skylineBlocks,2);
run(14000,3);
assert.equal(stats.skylineBlocks,0);
assert.equal(stats.skylineCells,0);
assert.equal(group.children.length,0);
run();
assert.equal(calls,1,'a climb retains the same compact page without keeping its geometry');
assert.equal(stats.skylineBlocks,2);
group.visible=false;run();
assert.equal(group.children.length,0);
layer.dispose();
{
  // In low quality two of these six blocks fit. The first is a crown, and its shaft is the fifth.
  const list=plans.map((p,i)=>i===0?{...p,base:60}:i===4?{...p,rings:plans[0].rings,cx:plans[0].cx}:p);
  buf=gzipSync(packPage(1024,1024,[packCell(8192,8192,skylineBlocks(list,1024,1024,lat,lon))]));
  origin=0;
  const view=new T.Group(),seen={},city=gameCity(view,utm,()=>gnd,()=>false,false,seen,null,{quality:{cityLodScale:.55}});
  const step=()=>city.update({lon,lat,x:0,z:0,altitudeM:100},.1);
  for(let j=0;j<50&&!seen.skylineBlocks;j++) {
    step();
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.equal(seen.skylineBlocks,5,'the crown is drawn with its shaft');
  step();
  assert.equal(seen.skylineBlocks,5,'and keeps it');
  city.dispose();
}
delete globalThis.irtifaSurface;delete globalThis.irtifaHasAsset;
let n=256;
for(let m=0;m<=14000;m++) {
  const count=skylineCount(256,m,14000);
  assert.ok(count<=n&&n-count<=1);
  n=count;
}
assert.equal(n,0);
console.log('PASS skyline load, rank handoff, reprojection, ground resample, exclusion, altitude, lower quality, cache reuse, cleanup and taper');

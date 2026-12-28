import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cityZones } from '../src/maps/world/city-zones.js';
import { canopy, species } from '../src/maps/world/city-canopy.js';
import { wholeTreeTile } from '../src/world-sf/city_trees.js';

const inventory='assets/sf/city/trees/trees.json';
if(fs.existsSync(inventory))assert.deepEqual(species,JSON.parse(fs.readFileSync(inventory)).species);
const ring=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([x,y])=>({x,y}));
const layer=(properties,geometry,type=3)=>({extent:256,length:1,feature:()=>({type,properties,loadGeometry:()=>geometry})});
const span=2048;
const layers={
  landcover:layer({class:'wood',subclass:'forest'},[ring(0,0,256,256),ring(90,80,50,40).reverse()]),
  landuse:layer({class:'pitch'},[ring(110,120,40,40)]),
  transportation:layer({class:'primary'},[[{x:0,y:214},{x:256,y:214}]],2),
  aeroway:layer({class:'apron'},[ring(0,0,60,31)]),
  water:layer({class:'lake'},[ring(148,17,35,67)]),
};
const zones=cityZones(layers,span);
zones.clearBuilding(200,55,226,77,256);
const job={x:6059,y:9280,lat:-23.5,size:768};
const dense=canopy(zones,job);
assert.deepEqual(dense,canopy(zones,{...job,night:true}));
assert.equal(canopy(cityZones({},span),job),undefined);
assert.equal(cityZones({},span).submerged(100,100),false);
assert.equal(canopy(cityZones({landcover:layer({class:'grass',subclass:'grass'},[ring(0,0,256,256)])},span),job),undefined);
for(const [data,max] of [[dense,23600],[canopy(zones,{...job,size:512}),6500]]) {
  assert.ok(wholeTreeTile(data.buffer));
  assert.equal(String.fromCharCode(...data.slice(0,4)),'TRE1');
  const d=new DataView(data.buffer),n=d.getUint32(12,true);
  assert.ok(n<=max&&n>max*.70);
  const quadrants=[0,0,0,0];
  for(let i=0;i<n;i++) {
    const off=16+12*i;
    const x=d.getFloat32(off,true),z=d.getFloat32(off+4,true);
    const u=Math.floor(x/8+128),v=Math.floor(z/8+128);
    assert.ok(u>=0&&u<256&&v>=0&&v<256);
    assert.ok(!(u>=90&&u<140&&v>=80&&v<120));
    assert.ok(!(u>=110&&u<150&&v>=120&&v<160));
    assert.ok(!(u>=148&&u<183&&v>=17&&v<84));
    assert.ok(!(u>=200&&u<226&&v>=55&&v<77));
    assert.ok(!(u<60&&v<31));
    assert.ok(Math.abs(v-214)>1);
    assert.ok(data[off+8]<species.length&&data[off+9]>0);
    quadrants[(x>=0?1:0)+(z>=0?2:0)]++;
  }
  assert.ok(quadrants.every(q=>q>.15*n));
}
const half=canopy(cityZones({landcover:layer({class:'wood'},[ring(0,0,128,256)])},span),job);
const full=canopy(cityZones({landcover:layer({class:'wood'},[ring(0,0,256,256)])},span),job);
function points(data) {
  const view=new DataView(data.buffer),result=[];
  for(let i=16;i<data.length;i+=12) {
    const x=view.getFloat32(i,true);
    if(x<0)result.push([x,view.getFloat32(i+4,true)]);
  }
  return result;
}
assert.deepEqual(points(half),points(full),'unrelated woods never change the density of this forest');
console.log('PASS deterministic SF tree records, quality budgets, distributed coverage, road, airport, water, building and field exclusions');

const cover=[
  [{class:'grass',subclass:'scrub'},ring(8,12,70,228)],
  [{class:'rock',subclass:'scree'},ring(80,12,70,228)],
  [{class:'sand',subclass:'beach'},ring(150,12,75,228)],
  [{class:'wood'},ring(0,0,256,256)],
];
const mixed=cover=>cityZones({landcover:{extent:256,length:cover.length,feature(i){
  const [properties,area]=cover[i];
  return {type:3,properties,loadGeometry:()=>[area]};
}}},span);
const mix=canopy(mixed(cover),job);
assert.deepEqual(mix,canopy(mixed([...cover].reverse()),job));
const view=new DataView(mix.buffer);
let shrubs=0;
for(let i=16;i<mix.length;i+=12){
  const x=view.getFloat32(i,true)/8+128,y=view.getFloat32(i+4,true)/8+128;
  if(y<12||y>=240)continue;
  assert.ok(x<80||x>=225,'scree and beach must stay clear');
  if(x>=8&&x<78) {
    assert.equal(species[mix[i+8]],'shrub');
    assert.ok(mix[i+9]/4<=3);
    shrubs++;
  }
}
assert.ok(shrubs>60);

// Dry cell centres can still yield a jittered root beyond a diagonal bank.
const wood=layer({class:'wood'},[ring(0,0,256,256)]);
const shore=cityZones({landcover:wood,water:{extent:256,length:3,feature:i=>({
  type:3,properties:{class:'river'},loadGeometry:()=>[
    [ring(1,1,254,254),ring(100,100,32,32).reverse()],
    [ring(120,120,5,5)], [ring(90,90,9,9)]
  ][i]
})}},span);
assert.equal(shore.submerged(110,110),false,'islands stay dry');
assert.equal(shore.submerged(90,90),true,'overlapping features are a union');
assert.equal(shore.submerged(122,122),true,'pond within an island');
assert.equal(shore.submerged(.5,16),false,'edge of clipped geometry');
const [u,v]=points(full).map(([x,z])=>[x/8+128,z/8+128]).find(([x])=>Math.abs(x%1-.5)>.18);
const bank=cityZones({landcover:wood,water:layer({class:'river'},[ring(u-.07,v-.07,.14,.14)])},span);
assert.equal(bank.vegetation[Math.floor(v)*256+Math.floor(u)],2);
assert.ok(bank.submerged(u,v));
const trimmed=canopy(bank,job);
assert.equal(full.length-trimmed.length,12);
assert.deepEqual(points(trimmed),points(full).filter(([x,z])=>x/8+128!==u||z/8+128!==v));
console.log('PASS sub-cell bank crossings keep all neighbouring roots and preserve islands');

const stream=properties=>cityZones({landcover:wood,waterway:layer(properties,[[{x:64,y:64},{x:122,y:64}]],2)},span);
for(const [kind,radius] of [['river',5.5],['canal',3],['stream',1]]) {
  const shore=stream({class:kind});
  assert.equal(shore.submerged(88,64+radius/8-.001),true);
  assert.equal(shore.submerged(88,64+radius/8+.001),false);
  assert.equal(shore.submerged(64-radius/8+.001,64),true,'round end cap');
  assert.equal(shore.submerged(64-radius/8,64+radius/8),false,'outside the round cap');
}
for(const props of [{class:'river',brunnel:'tunnel'},{class:'river',intermittent:1}]) {
  assert.equal(stream(props).submerged(89,64),false);
  assert.deepEqual(canopy(stream(props),job),full);
  assert.deepEqual(canopy(cityZones({landcover:wood,water:layer(props,[ring(0,0,256,256)])},span),job),full);
}
const mouth=cityZones({landcover:wood,water:layer({class:'lake'},[ring(50,50,50,100)]),
  waterway:layer({class:'river'},[ring(88,88,100,30)])},span);
assert.equal(mouth.submerged(91,92),true,'two overlapping water layers');
assert.equal(mouth.submerged(130,93),true);
const fromLeft=cityZones({landcover:wood,waterway:layer({class:'river'},[[{x:-5,y:89},{x:.2,y:89}]],2)},span);
assert.equal(fromLeft.submerged(.7,89),true,'a waterway clipping the tile edge');
console.log('PASS hidden channels, shared water width, round joins and overlapping layers');

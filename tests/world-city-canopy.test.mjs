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

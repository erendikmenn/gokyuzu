import assert from 'node:assert/strict';
import { DataUtils, Group } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { settledSurface } from '../src/maps/world/building-grade.js';

// The city settles within half a millisecond of each frame. On a busy machine
// that can pass before the first lot: here the clock stands.
Object.defineProperty(performance,'now',{value:()=>0});
const uniforms={
  uGlobalFade:{value:1},uPeakArea:{value:{w:0}},
  uRelief:{value:[{x:183,z:1},{x:-1,z:0}]},
};
const stable=settledSurface(uniforms,5);
assert.ok(stable>0);
assert.notEqual(settledSurface(uniforms,6),stable);
assert.equal(settledSurface(uniforms),0);
uniforms.uPeakArea.value.w=.95;
assert.equal(settledSurface(uniforms,5),0);
uniforms.uPeakArea.value.w=1;
assert.notEqual(settledSurface(uniforms,5),stable);
uniforms.uPeakArea.value.w=0;
uniforms.uGlobalFade.value=.75;
assert.equal(settledSurface(uniforms,5),0);
uniforms.uGlobalFade.value=1;
uniforms.uRelief.value[1]={x:182,z:.6};
assert.equal(settledSurface(uniforms,5),0);
uniforms.uRelief.value[1].z=1;

const tile={x:6069,y:9295,key:'lot',slot:0};
const lon=(tile.x+.5)*360/16384-180;
const lat=Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+.5)/16384)))*180/Math.PI;
const grid=freeGrid({lon,lat}),[east]=surfaceFrame(grid,lon,lat);
const group=new Group(),stats={};
let incline=0,altitude=770,queries=0,rim=Infinity,hidden=false;
const ground=x=>{queries++;return altitude+Math.min(rim,incline*x);};
const city=gameCity(group,grid,ground,()=>hidden,false,stats,uniforms);
const ring=[[502,507],[522,507],[522,517],[502,517],[502,507]].map(([x,y])=>({x,y}));
const lot=makeCityMesh([{rings:[ring],corners:4,cx:0,cz:0,height:4,base:0,
  area:200,key:0,zone:'residential',tags:{building:'house','roof:shape':'flat'}}],
  {road:()=>0},{lat,size:768},1024,1024);
city.install(tile,lot);
const mesh=group.getObjectByName('world-city-lot');
const point={x:0,z:0,altitudeM:150};
// The windows on the four walls keep their size however far down they go,
// and what changes in them is sent to the card.
const {position,aFacade,aTint}=mesh.geometry.attributes;
const feet=[];
for(let i=4;i<position.count;i+=4)feet.push(i,i+1);
const size=i=>{
  const top=i%4?i+1:i+3,v=k=>DataUtils.fromHalfFloat(aFacade.array[2*k+1]);
  return (v(top)-v(i))/(position.getY(top)-position.getY(i));
};
const sizes=feet.map(size),card=aFacade.array.slice(),paint=aTint.array.slice();
let shifted=0;
function windows() {
  for(const [j,i] of feet.entries())assert.ok(Math.abs(size(i)/sizes[j]-1)<.01,'stretched windows');
  for(const {start,count} of aFacade.updateRanges) {
    assert.ok(start+count<=aFacade.array.length);
    card.set(aFacade.array.subarray(start,start+count),start);
  }
  shifted+=aFacade.updateRanges.length;
  aFacade.clearUpdateRanges();
  assert.deepEqual(card,aFacade.array,'uploaded');
  for(const {start,count} of aTint.updateRanges)paint.set(aTint.array.subarray(start,start+count),start);
  aTint.clearUpdateRanges();
  assert.deepEqual(paint,aTint.array,'the masonry is uploaded');
}
function refresh(version) {
  queries=0;city.update(point,1,version?{revision:version}:undefined);
  if(hidden){assert.equal(stats.buildings,0);return;}
  const roof=mesh.geometry.attributes.position.getY(0);
  const expected=Math.max(altitude+4,altitude+incline*10*east+1.65);
  assert.ok(Math.abs(roof-expected)<.01,'roof mismatch '+roof+' vs '+expected);
  windows();
}
refresh(5);
assert.ok(queries>1);
refresh(5);
assert.equal(queries,1,'the stable flat lot needs only its anchor check');
incline=.84;
refresh(6);
assert.equal(queries,5,'new relief with the same central elevation');
refresh(6);
assert.equal(queries,5,'a lifted building retains its clearance');
hidden=true;
refresh(6);
hidden=false;
refresh(6);
incline=0;
uniforms.uPeakArea.value.w=.3;
refresh(6);
incline=.72;
refresh(6);
assert.equal(queries,5,'the edge rises during the same summit upload');
uniforms.uPeakArea.value.w=1;
incline=0;
refresh(6);
refresh(6);
assert.equal(queries,1);
incline=1.1;
city.reproject();
refresh(6);
assert.equal(queries,5);
incline=0;
altitude=860;
refresh(6);
assert.equal(queries,5,'an airport elevation can change without a new tile');
refresh(6);
assert.equal(queries,1);
incline=.59;
refresh();
assert.equal(queries,5,'an independent survey supplies no revision');
assert.ok(shifted>0);
assert.ok(feet.every(i=>aTint.getW(i)<.5),'a steep lot stands on masonry');
const known=altitude;
altitude=NaN;
city.update(point,1);
assert.ok(feet.every(i=>aTint.getW(i)<.5),'also while its height is missing');
altitude=known;
const rows=()=>feet.map(i=>aTint.array[4*i+3]&63),few=rows();
incline=2.5;
refresh();
assert.ok(rows().every((n,j)=>n>few[j]),'more floors of windows on a deep drop');
incline=0;
refresh(7);
incline=.8;rim=0;
city.update(point,1,{revision:8});
queries=0;
city.update(point,1,{revision:8});
assert.equal(queries,1);
assert.ok(feet.every(i=>aTint.getW(i)<.5),'and keeps it while nothing changes');
incline=0;
refresh();
assert.ok(feet.every(i=>aTint.getW(i)>.5),'and has its windows back on level ground');
city.dispose();
console.log('PASS streamed hillside lots across elevation, summit, airfield, exclusion, projection and surface changes');

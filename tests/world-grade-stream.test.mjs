import assert from 'node:assert/strict';
import { Group } from 'three';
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
let incline=0,altitude=770,queries=0,hidden=false;
const ground=x=>{queries++;return altitude+incline*x;};
const city=gameCity(group,grid,ground,()=>hidden,false,stats,uniforms);
const ring=[[502,507],[522,507],[522,517],[502,517],[502,507]].map(([x,y])=>({x,y}));
const lot=makeCityMesh([{rings:[ring],corners:4,cx:0,cz:0,height:4,base:0,
  area:200,key:0,zone:'residential',tags:{building:'house','roof:shape':'flat'}}],
  {road:()=>0},{lat,size:768},1024,1024);
city.install(tile,lot);
const mesh=group.getObjectByName('world-city-lot');
const point={x:0,z:0,altitudeM:150};
function refresh(version) {
  queries=0;city.update(point,1,version?{revision:version}:undefined);
  if(hidden){assert.equal(stats.buildings,0);return;}
  const roof=mesh.geometry.attributes.position.getY(0);
  const expected=Math.max(altitude+4,altitude+incline*10*east+1.65);
  assert.ok(Math.abs(roof-expected)<.01,'roof mismatch '+roof+' vs '+expected);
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
city.dispose();
console.log('PASS streamed hillside lots across elevation, summit, airfield, exclusion, projection and surface changes');

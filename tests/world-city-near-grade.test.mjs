// A dense city can keep the worker and the bounded main-thread queue full
// well after the relief below the aircraft has changed. The first view of
// that block must not wait for every distant suburb to finish installing.
import assert from 'node:assert/strict';
import { Group } from 'three';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';

const tile={x:6069,y:9295};
const lon=(tile.x+.5)*360/16384-180;
const lat=Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+.5)/16384)))*180/Math.PI;
const grid=freeGrid({lon,lat});
function block(n) {
  const plans=[];
  for(let i=0;i<n;i++){
    const x=1170+(i%48)*32,y=1170+Math.floor(i/48)*32;
    const ring=[[0,0],[24,0],[24,20],[0,20],[0,0]].map(([a,b])=>({x:x+a,y:y+b}));
    plans.push({rings:[ring],corners:4,area:120,cx:(x+12-2048)/2,cz:(y+10-2048)/2,
      key:12+i,zone:'residential',height:14,base:0,tags:{building:'house','roof:shape':'flat'}});
  }
  return makeCityMesh(plans,{road:()=>0},{lat,x:tile.x,size:768},2048,4096);
}
const busy=block(2304);
const clock=Object.getOwnPropertyDescriptor(globalThis,'performance');
try {
  for(const night of [false,true]){
    let cpu=0,height=610;
    Object.defineProperty(globalThis,'performance',{value:{now:()=>cpu},configurable:true});
    const group=new Group(),stats={};
    const ground=()=>{cpu+=.003;return height;};
    const city=gameCity(group,grid,ground,()=>false,night,stats);
    const near=city.install({...tile,slot:0,key:'centre'},block(64));
    const far=[];
    for(let i=0;i<8;i++){
      const cell=i>=4?i+1:i;
      far.push(city.install({x:tile.x+cell%3-1,y:tile.y+Math.floor(cell/3)-1,
        key:'edge'+i,slot:i+1},structuredClone(busy)));
    }
    assert.equal(near.ready,64);
    const initial=near.mesh.geometry.attributes.position.getY(0);
    height+=127;
    const point={x:0,z:0,altitudeM:1050};
    for(let i=0;i<36;i++)city.update(point,1/60);
    assert.ok(far.some(e=>e.ready<e.target),'test must retain an outstanding distant queue');
    assert.ok(far.some(e=>e.ready>64),'new blocks still make progress');
    assert.equal(near.mesh.geometry.attributes.position.getY(0),initial+127,
      'nearest roofs stay below ground while unloading the distant queue');
    assert.equal(near.mesh.geometry.attributes.position.getY(near.anchors.at(-4)),initial+127);
    for(let i=0;i<330;i++)city.update(point,1/60);
    assert.ok(far.every(e=>e.ready>=e.target),'far blocks must not starve');
    city.dispose();
  }
} finally {Object.defineProperty(globalThis,'performance',clock);}
console.log('PASS near blocks follow changing relief during heavy daytime and night scenery streaming');

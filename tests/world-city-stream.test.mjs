import assert from 'node:assert/strict';
import * as T from 'three';
import { gameCity } from '../src/maps/world/game-city.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { layoutCSV } from '../tools/geo/world/city-layout.mjs';
// A frame places blocks for 1.45 ms. On a busy machine that ended before all
// of these small tiles had their turn.
Object.defineProperty(performance,'now',{value:()=>0});
const point=(x=0,z=0,altitudeM=250)=>({x,z,altitudeM});
let shift=0,height=10,exclude=false;
const tile={x:8192,y:8192};
const lon=(tile.x+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+.5)/16384)))*180/Math.PI;
const utm={fwd:(u,v)=>[(u-lon)*111195+shift,(v-lat)*111195]};
function fixture(count=1){
  const plans=[];
  for(let id=0;id<count;id++) {
    const u=2018+id%40*36,v=2018+Math.floor(id/40)*36;
    plans.push({rings:[[{x:u,y:v},{x:u+26,y:v},{x:u+26,y:v+22},{x:u,y:v+22},{x:u,y:v}]],corners:4,
      area:214.5,cx:(u+13-2048)/2,cz:(v+11-2048)/2,key:192+id,zone:'',height:16,base:0,tags:{}});
  }
  return makeCityMesh(plans,{road:()=>0},{lat,x:tile.x,size:768},2048,4096);
}
for(const night of [false,true]) {
  const group=new T.Group(),stats={};
  shift=0;height=10;exclude=false;
  const city=gameCity(group,utm,()=>height,()=>exclude,night,stats);
  let freed=0;
  for(let j=0;j<24;j++) {
    city.install({...tile,slot:j%3,key:'q'+j},fixture());
    group.getObjectByName('world-city-q'+j).geometry.addEventListener('dispose',()=>freed++);
  }
  assert.equal(group.children.length,3);
  assert.equal(freed,21);
  city.update(point(),.5);
  assert.equal(stats.buildings,3);assert.equal(stats.cityNearTiles,3);
  const mesh=group.children[0];
  const a=mesh.geometry.attributes;
  assert.equal(a.position.getY(0),26);
  assert.ok(a.aFacade.isFloat16BufferAttribute);
  assert.equal(a.aFacade.itemSize,2);assert.equal(a.aLayer.itemSize,2);
  assert.equal(a.aTint.itemSize,4);assert.ok(a.aTint.normalized&&a.normal.normalized);
  assert.ok(mesh.material.isMeshStandardMaterial);
  height=28;city.update(point(),.6);assert.equal(a.position.getY(0),44);
  exclude=true;city.update(point(),.6);assert.equal(stats.buildings,0);
  assert.ok(a.position.getY(0)<-1000);
  exclude=false;city.update(point(),.6);assert.equal(a.position.getY(0),44);
  shift=7200;city.reproject();
  group.updateMatrixWorld(true);
  assert.ok(Math.abs(mesh.matrixWorld.elements[12]-shift)<.001);
  city.update(point(),.5);assert.equal(stats.cityNearTiles,0);
  city.update(point(shift),.5);assert.equal(stats.cityNearTiles,3);
  city.update(point(shift,0,9000),.5);assert.equal(stats.buildings,0);
  city.install({slot:0},null);assert.equal(freed,22);
  const many=fixture(900);
  const csv=layoutCSV(many).trim().split('\n');
  assert.equal(csv.length,901);
  assert.deepEqual(csv[1].split(',').slice(2,6),['-8.5','-9.5','0','16']);
  city.install({...tile,slot:0,key:'large'},many);
  const large=group.getObjectByName('world-city-large');
  // Later buildings live in parts below the first mesh.
  const parts=()=>[large,...large.children.filter(m=>m.name==='world-city-part')];
  const drawn=()=>parts().reduce((n,m)=>n+m.geometry.drawRange.count,0);
  const size=()=>parts().reduce((n,m)=>n+m.geometry.userData.attributeBytes,0);
  for(let i=0;i<20;i++)city.update(point(shift),.1);
  assert.equal(drawn(),many.faces.length);
  city.update(point(shift+6700),.5);
  assert.ok(drawn()<many.faces.length);
  assert.ok(many.ends.includes(drawn()));
  const full=large.geometry,held=parts(),bytes=size();
  for(let i=0;i<6;i++)city.update(point(shift+6700),.25);
  assert.deepEqual(parts(),held);assert.equal(large.geometry,full,'short visits to a distant LOD must not churn buffers');
  for(let i=0;i<48;i++)city.update(point(shift+6700),.25);
  assert.ok(size()<bytes/2);
  assert.ok(parts().every(m=>m.geometry.drawRange.count<=m.geometry.index.count));
  height=90;
  for(let i=0;i<20;i++)city.update(point(shift),.1);
  assert.equal(size(),bytes);
  assert.equal(large.geometry,full,'the near buffers are never sent again');
  assert.equal(drawn(),many.faces.length);
  assert.equal(large.geometry.attributes.position.getY(0),106);
  const tail=parts().at(-1).geometry.attributes.position;
  assert.equal(tail.getY(tail.count-(many.anchors.at(-1)-many.anchors.at(-4))),106);
  group.visible=false;city.update(point(shift),.5);assert.equal(stats.buildingTiles,0);
  city.dispose();assert.equal(group.children.length,0);assert.equal(freed,24);
  city.install({...tile,slot:0},fixture());assert.equal(group.children.length,0);
}
console.log('PASS world city GPU attributes, anchors, dynamic exclusions, LOD, reprojection, lifetime and layout export');

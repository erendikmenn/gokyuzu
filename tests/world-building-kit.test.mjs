import assert from 'node:assert/strict';
import * as T from 'three';
import { placement,types,parseLayout,layoutCSV } from '../src/maps/world/building-layout.js';
import { gameCity } from '../src/maps/world/game-city.js';
const rect=(X,Y)=>[[[0,0],[X,0],[X,Y],[0,Y],[0,0]].map(([x,y])=>({x,y}))];
const values=[[12,6,6],[16,12,8],[20,12,13],[25,11,19],[56,30,9],[18,17,61]]
  .flatMap(([w,d,h])=>placement(rect(w,d),1,64,h,1,41,29));
assert.deepEqual(values.filter((_,i)=>i%8===0),types.map((_,i)=>i));
assert.equal(placement([...rect(16,12),...rect(6,4)],1,64,8,1,41,29),undefined);
const houses=parseLayout(layoutCSV(values));
assert.deepEqual(houses,new Float32Array(values));
for(const bad of ['-1','no-model','', 'NaN']) assert.throws(()=>parseLayout(layoutCSV(values).replace('gable',bad)));
const stats={}, group=new T.Group(), utm={fwd:(lon,lat)=>[lon,lat]};
for(const night of [false,true]){
  let h=8;
  const city=gameCity(group,utm,()=>h,()=>false,night,stats);
  for(let i=0;i<50;i++)city.install({slot:i%3,x:8192+i,y:8192,key:'tile'+i},{houses,pos:new Float32Array(),rgb:new Uint8Array(),faces:new Uint16Array(),uv:new Float32Array(),anchors:new Float32Array()});
  h=23;
  for(let j=0;j<3;j++)city.update({x:0,z:0,altitudeM:250},.5);
  assert.equal(stats.kitInstances,18);assert.equal(group.children.length,3);
  for(const mesh of group.children)assert.equal(mesh.children[0].geometry.attributes.place.getY(0),23);
  city.dispose();assert.equal(group.children.length,0);
}
console.log('PASS house models, CSV, street-block slot reuse, height refresh, day/night and cleanup');

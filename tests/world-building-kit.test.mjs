import assert from 'node:assert/strict';
import * as T from 'three';
import { PbfWriter } from 'pbf';
import { cityGeometry } from '../src/maps/world/city-geometry.js';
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
// Two L-shaped buildings stay on their mapped outlines. At the GPU boundary
// each facade must have one stable style, even on a shaded return wall.
const writer=new PbfWriter();
writer.writeMessage(3, (_,layer)=>{
  layer.writeVarintField(15,2);
  layer.writeStringField(1,'building');
  layer.writeVarintField(5,4096);
  layer.writeStringField(3,'render_height');
  layer.writeMessage(4,(_,v)=>v.writeVarintField(5,96));
  for(const id of [1,2]){
    layer.writeMessage(2,(_,feature)=>{
      feature.writeVarintField(1,id);
      feature.writePackedVarint(2,[0,0]);
      feature.writeVarintField(3,3);
      feature.writePackedVarint(4,[9,3000+id*450,4000,42,280,0,0,110,139,0,0,120,139,0,15]);
    });
  }
});
const bytes=writer.finish();
const tile={size:768,x:4823,lat:40.72};
const day=cityGeometry(bytes,tile),dark=cityGeometry(bytes,{...tile,night:true});
assert.equal(day.anchors.length,6);
assert.deepEqual(day.faces,dark.faces);
assert.deepEqual(day.pos,dark.pos);
assert.equal(day.uv.byteLength,dark.uv.byteLength);
const phases=new Set();
let from=0;
for(let i=2;i<day.anchors.length;i+=3){
  const profile=new Set();
  for(;from<day.anchors[i];from++){
    const u=day.uv[from*2];
    assert.equal(Math.floor(u),dark.uv[from*2]);
    assert.equal(day.uv[from*2+1],dark.uv[from*2+1]);
    if(u<0)assert.equal(u,-1);
    else profile.add(u-Math.floor(u));
  }
  assert.equal(profile.size,1);
  phases.add([...profile][0]);
}
assert.equal(phases.size,2);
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
console.log('PASS stable mapped facade profiles, house models, CSV, street-block slot reuse, height refresh, day/night and cleanup');

// A weak card draws fewer of the small houses in a tile which the infill made dense.
import assert from 'node:assert/strict';
import * as T from 'three';
import {gameCity} from '../src/maps/world/game-city.js';
import {makeCityMesh} from '../src/maps/world/city-mesh.js';
import {cityPrefix,tileScale} from '../src/maps/world/city-density.js';
import {infill} from '../src/maps/world/city-infill.js';
Object.defineProperty(performance,'now',{value:()=>0});

const tiles=(n,added)=>({ends:{length:n},...(added?{added:Uint32Array.of(added)}:{})});
for(const c of ['desktop','midrange','phone','tablet','software',undefined])assert.equal(tileScale(1,tiles(5000,4000),c),1);
for(const c of ['integrated','entry']) {
  assert.equal(tileScale(1,tiles(5000),c),1,'a dense tile of the map itself');
  assert.equal(tileScale(.7,tiles(1600,1500),c),.7);
  const s=tileScale(1,tiles(5000,4000),c);
  assert.ok(s>.6&&s<.7);
  // As many as a tile of 1600 would show, but the nearest stay.
  assert.ok(Math.abs(cityPrefix(5000,4000/s)-cityPrefix(1600,4000))<3);
  assert.equal(cityPrefix(5000,900/s),5000);
  // The 3000 houses of the map are seen from as far as without the infill.
  assert.ok(Math.abs(cityPrefix(5000,4000/tileScale(1,tiles(5000,2000),c))-cityPrefix(3000,4000))<3);
  assert.ok(tileScale(1,tiles(7356,2),c)>.999);
  assert.equal(tileScale(.55,tiles(5000,4000),c),.55,'low sees less far already');
  assert.equal(tileScale(1.25,tiles(5000,4000),c),1.25*s);
}

const tile={x:8192,y:8192},lon=(tile.x+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+.5)/16384)))*180/Math.PI;
const utm={fwd:(u,v)=>[(u-lon)*111195,(v-lat)*111195]};
const plans=mark=>Array.from({length:3000},(_,i)=>{
  const u=300+i%60*56,v=300+Math.floor(i/60)*56;
  return {rings:[[{x:u,y:v},{x:u+26,y:v},{x:u+26,y:v+22},{x:u,y:v+22},{x:u,y:v}]],corners:4,
    area:214.5,cx:(u+13-2048)/2,cz:(v+11-2048)/2,key:i,zone:'',height:6,base:0,tags:mark&&i>=1000?{source:infill}:{}};
});
const shown=(mark,deviceClass,x,out={},cityLodScale=1)=>{
  const stats={},city=gameCity(new T.Group(),utm,()=>0,()=>false,true,stats,{},{quality:{deviceClass,cityLodScale}});
  const mesh=makeCityMesh(plans(mark),{road:()=>0},{lat,x:tile.x,size:768},2048,4096);
  assert.equal(mesh.added?.[0],mark?2000:undefined);
  city.install({...tile,slot:0,key:'a'},mesh);
  for(let i=0;i<40;i++)city.update({x,z:0,altitudeM:300},.1);
  Object.assign(out,stats);
  city.dispose();
  return stats.buildings;
};
const far=3600;
assert.ok(shown(true,'integrated',far)<.8*shown(true,'desktop',far));
assert.equal(shown(false,'integrated',far),shown(false,'desktop',far));
assert.equal(shown(true,'integrated',0),3000);
// What counts as near, with its shadows and roofs, does not change.
const a={},b={};
shown(true,'integrated',2250,a);shown(true,'desktop',2250,b);
assert.equal(a.cityNearTiles,1);assert.equal(b.cityNearTiles,1);
// It draws what the same city draws at the shorter range on another card.
const s=tileScale(1,tiles(3000,2000),'integrated');
assert.equal(shown(true,'integrated',far),shown(true,'desktop',far,{},s));
console.log('world city weak cards: ok');

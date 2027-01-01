// A weak card draws fewer of the small houses in a tile which the infill made dense.
import assert from 'node:assert/strict';
import * as T from 'three';
import {gameCity} from '../src/maps/world/game-city.js';
import {makeCityMesh} from '../src/maps/world/city-mesh.js';
import {cityPrefix,tileScale} from '../src/maps/world/city-density.js';
import {infill} from '../src/maps/world/city-footprints.js';
Object.defineProperty(performance,'now',{value:()=>0});

const ends=n=>({ends:{length:n}}),added=n=>({...ends(n),added:Uint32Array.of(1)});
for(const c of ['desktop','midrange','phone','tablet','software',undefined])assert.equal(tileScale(1,added(5000),c),1);
for(const c of ['integrated','entry']) {
  assert.equal(tileScale(1,ends(5000),c),1,'a dense tile of the map itself');
  assert.equal(tileScale(.7,added(1600),c),.7);
  const s=tileScale(1,added(5000),c);
  assert.ok(s>.6&&s<.7);
  // As many as a tile of 1600 would show, but the nearest stay.
  assert.ok(Math.abs(cityPrefix(5000,4000/s)-cityPrefix(1600,4000))<3);
  assert.equal(cityPrefix(5000,900/s),5000);
}

const tile={x:8192,y:8192},lon=(tile.x+.5)*360/16384-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*(tile.y+.5)/16384)))*180/Math.PI;
const utm={fwd:(u,v)=>[(u-lon)*111195,(v-lat)*111195]};
const plans=mark=>Array.from({length:3000},(_,i)=>{
  const u=300+i%60*56,v=300+Math.floor(i/60)*56;
  return {rings:[[{x:u,y:v},{x:u+26,y:v},{x:u+26,y:v+22},{x:u,y:v+22},{x:u,y:v}]],corners:4,
    area:214.5,cx:(u+13-2048)/2,cz:(v+11-2048)/2,key:i,zone:'',height:6,base:0,tags:mark&&i>1000?{source:infill}:{}};
});
const shown=(mark,deviceClass,x)=>{
  const stats={},city=gameCity(new T.Group(),utm,()=>0,()=>false,true,stats,{},{quality:{deviceClass,cityLodScale:1}});
  const mesh=makeCityMesh(plans(mark),{road:()=>0},{lat,x:tile.x,size:768},2048,4096);
  assert.equal(mesh.added?.[0],mark?1999:undefined);
  city.install({...tile,slot:0,key:'a'},mesh);
  for(let i=0;i<40;i++)city.update({x,z:0,altitudeM:300},.1);
  city.dispose();
  return stats.buildings;
};
const far=3600;
assert.ok(shown(true,'integrated',far)<.8*shown(true,'desktop',far));
assert.equal(shown(false,'integrated',far),shown(false,'desktop',far));
assert.equal(shown(true,'integrated',0),3000);
console.log('world city weak cards: ok');

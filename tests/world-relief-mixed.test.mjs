import assert from 'node:assert/strict';
import {DataUtils} from 'three';
import {reliefSampler} from '../src/maps/world/game-terrain.js';
import {terrainBehind} from '../src/flight/long-haul.js';

const cells=Array.from({length:9},()=>({x:-1,y:-1,z:0}));
const tiles=[],regional=new Float32Array(9);
const u={
  uRelief:{value:cells},uRegional:{value:regional},uGlobalFade:{value:0},
  uGlobalHeight:{value:{image:{data:new Uint8Array([17]),width:1,height:1}}},
  uPeakArea:{value:{w:0}},uHeadroom:{value:9000},
};
const sample=reliefSampler(u,{tiles});
const slot=(x,y)=>x%3+3*(y%3);
const high=new Uint16Array(1200*1200).fill(DataUtils.toHalfFloat(820));
const low=Uint16Array.from({length:91*91},(_,i)=>DataUtils.toHalfFloat(100+i%91+2*Math.floor(i/91)));
function install(x,y,coarse){
  const k=slot(x,y);
  cells[k]={x,y,z:1};
  regional[k]=Number(coarse);
  tiles[k]=coarse ? low : high;
  return cells[k];
}
const close=(a,b,tol=.0001)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
const run=(lat,lon,level=false)=>sample({lon,lat},level);
for(const x of [0,179])for(const horizontal of [true,false])for(const decreasing of [true,false]){
  const iso=horizontal ? x-180 : 0;
  // X changes across the meridian or date line. Z increases south.
  const here=install((x+359)%360,89,decreasing);
  const next=horizontal ? install(x,89,!decreasing) : install((x+359)%360,90,!decreasing);
  const at=(d,level=false)=>horizontal?run(.75,iso+d,level):run(-d,x-180-.75,level);
  const expected=horizontal?145+(decreasing?90:0):122.5+(decreasing?180:0);
  const sign=decreasing?1:-1; // direction into the fine grid
  close(at(0),expected);
  close(at(-1e-8),at(1e-8));
  close(at(sign*.002),.5*(820+expected));
  close(at(sign*.0041),820);
  for(const d of [-.003,-.0001,0,.0001,.003])assert.equal(at(d,true),1);
  for(const item of [next,here]){
    item.z=.5;
    close(at(0),expected*.5);
    close(at(-1e-8),at(1e-8));
    assert.equal(at(sign*.001,true),-1,'partial neighbour without overview');
    u.uGlobalFade.value=1;
    close(at(0),expected*.5+20);
    assert.equal(at(sign*.001,true),0);
    item.z=1;u.uGlobalFade.value=0;
  }
  next.x=(next.x+3)%360;
  close(at(0),0);
  assert.equal(at(-.001,true),-1,'reused slot must not leak');
}
const coarse=install(178,38,true),fine=install(179,38,false);
const point=(x,z)=>({lon:-1.027243+x/69500,lat:51.40684-z/111195});
const terrain={levelAt:(x,z)=>sample(point(x,z),true),stats:{pending:1,inflight:1}};
const world={region:{id:'world'},playable:true,terrain,getGroundHeight:(x,z)=>sample(point(x,z))};
const f={position:{x:0,y:6096,z:0},velocity:{x:210,z:0}};
for(let t=0;t<14;t+=1/60){
  f.position.x=f.velocity.x*t;
  assert.equal(terrainBehind(world,f),false,'fully loaded mixed seam west of Heathrow');
}
f.position.x=0;
for(const cell of [coarse,fine]){
  cell.z=.99;
  assert.equal(terrainBehind(world,f),true,'still fading');
  cell.z=1;
}
terrain.stats.inflight=12;
assert.equal(terrainBehind(world,f),true,'full coarse queue');
terrain.stats.inflight=1;
f.position.y=1350;
assert.equal(terrainBehind(world,f),true,'real low clearance');
console.log('PASS mixed elevation, gradient orientation, four edge directions, date line, EGLL acceleration and fallback');

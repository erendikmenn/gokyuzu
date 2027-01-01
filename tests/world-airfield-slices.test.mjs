// A nearby airport is built over several frames of the flight. It has to come
// out the same, join whole, take the tiles of its frames and leave no half.
import assert from 'node:assert/strict';
import * as T from 'three';
import { sample } from './world-airfield-fixtures.mjs';
import { airfieldSteps, gameAirfield } from '../src/maps/world/game-airfield.js';
import { createGameTerrain } from '../src/maps/world/game-terrain.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { fieldWindow } from '../src/maps/world/vicinity.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { drain } from '../src/core/slices.js';

globalThis.matchMedia=()=>({matches:false});
T.TextureLoader.prototype.load=()=>new T.Texture();
// Each look at the clock costs 5 ms: a frame has time for a single step.
let clock=0;
const clockOf=step=>Object.defineProperty(performance,'now',{configurable:true,value:()=>clock+=step});
clockOf(5);

// Everything the card and the flight would get of it.
function picture(root,value) {
  const out=[];
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    const g=o.geometry;
    out.push([o.name,o.type,o.visible,o.renderOrder,o.count,...o.matrixWorld.elements,
      g?.index?.count,g?.drawRange.start,g?.drawRange.count]);
    for (const [name,a] of Object.entries(g?.attributes||{})) out.push([name,a.itemSize,a.normalized,a.array]);
    if (g?.index) out.push(g.index.array);
    if (o.isInstancedMesh) out.push(o.instanceMatrix.array,o.instanceColor?.array);
  });
  out.push(value.radius,value.elevation,value.taxiPaths(),value.gate.id);
  return out;
}
const fields=['LFPG','KJFK','EGLL','SBGR'].map(id=>{
  const record=sample(id), utm=freeGrid(record);
  return {id,utm,...airportRecord(record,utm)};
});
for (const night of [0,1]) {
  // All four at once, a step of each in turn: no scratch state between them.
  const builds=fields.map(({field,airport,utm})=>{
    const root=new T.Group();
    return {root,steps:airfieldSteps(root,{...field,streamed:true},[airport],utm,night),count:0};
  });
  for (let open=builds.length;open;) for (const b of builds) {
    if (b.value) continue;
    const r=b.steps.next();
    b.count++;
    if (r.done) { b.value=r.value; open--; }
  }
  for (const [i,{field,airport,utm,id}] of fields.entries()) {
    const root=new T.Group();
    const whole=gameAirfield(root,{...field,streamed:true},[airport],utm,night);
    assert.deepEqual(picture(builds[i].root,builds[i].value),picture(root,whole),id);
    assert.ok(builds[i].count>=25,id+' stops '+builds[i].count+' times');
  }
}
console.log('PASS a build in steps is the same airport');

// --- the window of nearby airports
const row=(icao,d)=>({icao,distanceM:d,runways:[{length:3000}]});
function windowOf(limit=1) {
  const log=[], asked=[];
  let shown=[];
  const w=fieldWindow({anchors:[],stats:{},limit,
    find:()=>new Promise(r=>asked.push(r)),project:airport=>({airport}),
    *mount({airport}) {
      let whole=false;
      log.push('start '+airport.icao);
      try { for (let i=0;i<9;i++) yield; whole=true; return airport.icao; }
      finally { if (!whole) log.push('drop '+airport.icao); }
    },
    remove(i){log.push('remove '+i);},changed(items){shown=[...items];}});
  return {w,log,asked,get shown(){return shown;},
    async answer(...rows){asked.pop()(rows);await Promise.resolve();}};
}
const go=(t,x,n,ms)=>{for (let i=0;i<n;i++) t.w.update({x,z:0},undefined,ms);};
{
  const t=windowOf();
  go(t,0,1);
  await t.answer(row('AAAA',20000));
  go(t,0,9);
  assert.deepEqual(t.shown,[],'not before its last step');
  go(t,0,1);
  assert.deepEqual(t.shown,['AAAA']);
  assert.deepEqual(t.log,['start AAAA']);
}
{
  // A newer lookup: the same airport goes on, also against one that is as near.
  const t=windowOf();
  go(t,0,1);
  await t.answer(row('AAAA',20000));
  go(t,0,5);
  go(t,6000,1);
  await t.answer(row('AAAA',20000),row('BBBB',19000));
  go(t,6000,4);
  assert.deepEqual(t.shown,['AAAA']);
  go(t,6000,60);
  assert.deepEqual(t.log,['start AAAA'],'neither restarted nor dropped');
}
{
  // One that fell out of reach is dropped in the middle, the next one comes.
  const t=windowOf();
  go(t,0,1);
  await t.answer(row('AAAA',20000));
  go(t,0,5);
  go(t,6000,1);
  await t.answer(row('BBBB',19000));
  go(t,6000,60);
  assert.deepEqual(t.shown,['BBBB']);
  assert.deepEqual(t.log,['start AAAA','drop AAAA','start BBBB']);
}
{
  // The grid moves: what is half built has old coordinates. A finished airport
  // is replaced in the same call.
  const t=windowOf(2);
  go(t,0,1);
  await t.answer(row('AAAA',10000),row('BBBB',20000));
  go(t,0,40);
  assert.deepEqual(t.shown,['AAAA','BBBB']);
  const u=windowOf(2);
  go(u,0,1);
  await u.answer(row('AAAA',10000),row('BBBB',20000));
  for (let i=0;i<60 && u.log.length<2;i++) go(u,0,1);
  assert.deepEqual(u.shown,['AAAA']);
  u.w.reproject((item,mount)=>mount({airport:{icao:item}}));
  assert.deepEqual(u.shown,['AAAA']);
  assert.deepEqual(u.log,['start AAAA','start BBBB','drop BBBB','start AAAA','remove AAAA']);
  // Behind a loading screen: all of it in one update.
  go(u,0,1);
  await u.answer(row('AAAA',10000),row('BBBB',20000));
  go(u,0,30,Infinity);
  assert.deepEqual(u.shown,['AAAA','BBBB']);
}
{
  const t=windowOf();
  go(t,0,1);
  await t.answer(row('AAAA',20000));
  go(t,0,5);
  t.w.dispose();
  assert.deepEqual(t.log,['start AAAA','drop AAAA']);
  go(t,0,20);
  assert.deepEqual(t.shown,[]);
}
console.log('PASS nearby airports join whole, go on over lookups and leave no half');

// --- in the terrain: survey tiles that come and go while the airport is built
{
  globalThis.fetch=async()=>new Response(null,{status:404});
  globalThis.irtifaStage={};
  globalThis.OffscreenCanvas=class {
    constructor(size) { this.size=size; }
    getContext() {
      return new Proxy({getImageData:()=>({data:new Uint8ClampedArray(4*this.size**2)})},{get:(o,k)=>o[k]??(()=>{})});
    }
  };
  let worker, posted=[], found;
  globalThis.Worker=class {
    constructor(){worker=this;}
    postMessage(job){if (job.bytes) posted.push(job);}
    terminate(){}
  };
  globalThis.irtifaHasAsset=id=>id.startsWith('osm/');
  globalThis.irtifaVector=()=>new Uint8Array(4).buffer;
  const near={id:'NEAR',icao:'NEAR',name:'Near',lat:48.9,lon:2.3,elevationM:60,distanceM:900,runways:[{
    a:{lon:2.29,lat:48.9},b:{lon:2.31,lat:48.9},aIdent:'09',bIdent:'27',widthM:45,lengthM:1466,geometry:'precise',surface:'ASP'}]};
  const survey=job=>({tile:[job.x,job.y],taxiRefs:['A'],gates:[],taxi:[new Float32Array([500,2400,3500,2400])],
    apron:[],buildings:[],anchors:[]});
  // A hall of the city 900 m wide: it reaches over the stand, its middle is 280 m north of the runway.
  const mid=[2.3,48.9025].map((v,i)=>i ? (1-Math.asinh(Math.tan(v*Math.PI/180))/Math.PI)*8192 : (v+180)/360*16384);
  const metres=40030228.88*Math.cos(48.9*Math.PI/180)/16384;
  const hall=job=>Math.floor(mid[0])===job.x && Math.floor(mid[1])===job.y ?
    [0,(mid[0]-job.x-.5)*metres,(mid[1]-job.y-.5)*metres,0,900,900,0,0] : [];
  const turn=()=>new Promise(r=>setImmediate(r));
  // Nine tiles around the airport. `leave` frames into the build the aircraft
  // is three tiles on: every slot gets another tile, out of the field's reach.
  const gone=[], off=T.Object3D.prototype.removeFromParent;
  T.Object3D.prototype.removeFromParent=function(){if (this.name==='nearby-NEAR') gone.push(this);return off.call(this);};
  async function roads(leave,close,playable=true,dt=.016) {
    posted=[];
    const map={id:'world',utm:freeGrid(near),fields:[],regions:{},findFields:()=>new Promise(r=>{found=r;}),projectField:airportRecord};
    const terrain=createGameTerrain({map,runways:{airports:[]},focus:{x:0,y:600,z:0},nightK:0,playable,
      renderer:{isWebGLRenderer:true,capabilities:{maxTextureSize:1024},initTexture(){},copyTextureToTexture(){}},
      quality:{id:'low',deviceClass:'desktop'}});
    const group=()=>terrain.object.getObjectByName('nearby-NEAR');
    let x=0, tiles=0, frames=0;
    async function frame() {
      terrain.update(dt,{position:{x,y:600,z:0}});
      await turn();
      for (const job of posted.splice(0)) {
        worker.onmessage({data:{id:job.id,rgba:new ArrayBuffer(job.size**2*4),counts:{},airport:survey(job),city:{houses:hall(job)}}});
        tiles++;
      }
      await turn();
    }
    async function until(ready) {
      for (let i=0;i<400;i++) { if (ready()) return; await frame(); }
      assert.fail('never ready');
    }
    try {
      await until(()=>tiles===9);
      for (let i=0;i<4;i++) await frame();
      found([near]);
      await turn();
      for (; !group(); frames++) {
        assert.ok(frames<400);
        if (frames===close) return;
        if (frames===leave) x=4900;
        await frame();
      }
      if (leave!==undefined) await until(()=>tiles===18);
      for (let i=0;i<4;i++) await frame();
      const names=[];
      group().traverse(o=>{if (/^aeroways-/.test(o.name)) names.push(o.name);});
      const [u,v]=map.utm.fwd(2.3,48.9025), at=[];
      for (let i=-40;i<=40;i++) for (let j=-40;j<=40;j++) at.push(terrain.fields.at(-1).excludes(u+i/4,-v+j/4));
      return {names,frames,hall:at.includes(true)};
    } finally { terrain.dispose(); }
  }
  const stayed=await roads();
  assert.ok(stayed.names.length>1 && stayed.names.length<=9);
  assert.ok(stayed.frames>15,'over '+stayed.frames+' frames');
  assert.ok(stayed.hall,'the city leaves out the hall on the stand');
  const slow=await roads(undefined,undefined,true,.1);
  assert.ok(slow.frames<.7*stayed.frames,'more of a long frame');
  const loading=await roads(undefined,undefined,false);
  assert.deepEqual(loading.names,stayed.names);
  assert.ok(loading.frames<=2,'before the flight: with its first step, not '+loading.frames);
  for (let leave=0;leave<stayed.frames;leave++) assert.deepEqual((await roads(leave)).names,[],'left at frame '+leave);
  // A flight that ends in the middle gives back what there is.
  for (let close=1;close<stayed.frames;close++) {
    gone.length=0;
    await roads(undefined,close);
    assert.equal(gone.length,1,'closed at frame '+close);
  }
}
console.log('PASS survey tiles reach an airport under construction, and leave it');

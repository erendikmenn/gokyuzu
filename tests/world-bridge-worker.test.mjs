// Cover request → real gzip worker → tile delivery, online mode disabled.
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { once } from 'node:events';
import { coverLayer } from '../src/maps/world/cover.js';
import { vectors, road, tile } from './world-bridge-fixtures.mjs';

const worker=new Worker(new URL('world-bridge-worker.mjs',import.meta.url));
const gzip=gzipSync(vectors([[road,[[350,2048],[3400,2048]]]]));
const packet=()=>Uint8Array.from(gzip).buffer;
try {
  for(const night of [false,true]) {
    const bytes=packet();
    worker.postMessage({...tile,bytes,id:1,bridges:true,night,size:night?512:768},[bytes]);
    const [result]=await once(worker,'message');
    assert.equal(bytes.byteLength,0);
    assert.ok(result.transferred && result.bridges.index.length,'bridge arrays use the cover transfer list');
    assert.equal(result.counts.bridges,1);
    assert.equal(result.city,undefined,'bridge processing is independent of city footprints');
  }
  worker.postMessage({...tile,bytes:packet(),id:2,bridges:false});
  assert.equal((await once(worker,'message'))[0].bridges,undefined);
  console.log('PASS worker transfer lists, day/night reuse and optional output');
} finally { await worker.terminate(); }

// Exercise the actual 3×3 cover queue with a single worker, one resident
// tile and no fallback fetch. Toggling night replaces the plan in-place.
globalThis.matchMedia=()=>({matches:true});
globalThis.OffscreenCanvas=class {};
globalThis.irtifaWorldLive=false;
globalThis.irtifaVector=key=>key==='8192-8192'?packet():null;
let starts=0,stops=0,shutdown;
globalThis.Worker=class {
  constructor() {
    starts++;
    this.thread=new Worker(new URL('world-bridge-worker.mjs',import.meta.url));
    this.thread.on('message',data=>this.onmessage({data}));
    this.thread.on('error',e=>{throw e;});
  }
  postMessage(value,list) { this.thread.postMessage(value,list); }
  terminate() { stops++;shutdown=this.thread.terminate(); }
};
const shared={uLandscape:{value:1},uNight:{value:0}},stats={},arrivals=[];
const point={lon:.01,lat:-.01,altitudeM:150};
const layer=coverLayer({capabilities:{maxTextureSize:4096},initTexture(){},copyTextureToTexture(){}},
  shared,{onBridges:(t,mesh)=>arrivals.push({t,mesh})},{quality:{id:'low'}});
try {
  for(const mode of [0,1]) {
    shared.uNight.value=mode;
    for(let i=0;i<100&&arrivals.length<=mode;i++) {
      layer.update(point,.05,point,stats);
      if(!stats.coverRequests)break;
      await new Promise(r=>setTimeout(r,10));
    }
    assert.equal(arrivals.length,mode+1);
    assert.ok(stats.cover && arrivals[mode].mesh.position.length);
    assert.equal(arrivals[mode].t.key,'8192-8192');
  }
  assert.equal(starts,1);
  assert.ok(arrivals[0].mesh.color[0]>arrivals[1].mesh.color[0]);
} finally { layer.dispose();await shutdown; }
assert.equal(stops,1);
console.log('PASS cover queue day/night replacement, worker reuse and teardown');

import * as T from 'three';
import { createGameTerrain } from '../src/maps/world/game-terrain.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

globalThis.irtifaStage={};
globalThis.irtifaSurface=()=>null;
globalThis.OffscreenCanvas=class { getContext(){return null;} };
globalThis.fetch=()=>{throw Error('Unexpected terrain request');};
T.TextureLoader.prototype.load=()=>new T.Texture();
const map={utm:freeGrid(point),regions:true,field:{id:'TEST'}};
const terrain=createGameTerrain({map,runways:{airports:[]},focus:{x:0,z:0},nightK:0,quality:{id:'low'},
  renderer:{capabilities:{maxTextureSize:1024},initTexture(){},copyTextureToTexture(){}}});
const camera={position:{x:0,y:100,z:0}};
try {
  for(let i=0;i<100;i++) {
    terrain.update(.05,camera);
    if(terrain.stats.cover)break;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.ok(terrain.stats.cover);
  const mesh=terrain.object.getObjectByName('world-bridges');
  assert.equal(mesh?.parent.name,'world-details');
  assert.ok(mesh.visible && terrain.stats.bridgeSpans===1);
  assert.equal(terrain.getHeight(0,0),0,'the deck does not register as collision terrain');
  terrain.setRegionBlend(1);
  terrain.update(.1,camera);
  assert.ok(!mesh.visible);
  const globe=terrain.object.getObjectByName('global-surface');
  terrain.showGlobe(false);
  assert.ok(!globe.visible&&!mesh.parent.visible);
  let owned=false;
  terrain.setSupplement({height:()=>25,excludes:()=>false,bridge:()=>owned});
  terrain.updateSupplement(.1,camera);
  assert.equal(terrain.stats.meanHeight,25);
  assert.ok(!globe.visible&&mesh.parent.visible&&mesh.visible,'only bridge overlays the district');
  owned=true;
  terrain.updateSupplement(.1,camera);
  assert.ok(!mesh.visible,'authored crossing has priority');
  terrain.setSupplement(null);
  assert.ok(!globe.visible&&!mesh.parent.visible);
  terrain.showGlobe(true);
  terrain.setRegionBlend(0);
  terrain.reproject();
  terrain.update(.1,camera);
  assert.ok(mesh.visible);
} finally { terrain.dispose();await shutdown; }
assert.equal(terrain.object.getObjectByName('world-bridges'),undefined);
console.log('PASS global terrain integration without changing the flight surface');

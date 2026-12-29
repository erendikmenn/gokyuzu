// Exercise the offline catalogue, cover queue, gzip worker and original TRE1
// records. The canvas and texture upload are stubs, not a visual test.
import assert from 'node:assert/strict';
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { cityGeometry } from '../src/maps/world/city-geometry.js';
import { coverLayer, coverPlan } from '../src/maps/world/cover.js';
import { vectors } from './world-bridge-fixtures.mjs';

globalThis.fetch=()=>assert.fail('unexpected network read');
globalThis.irtifaStage={};
globalThis.matchMedia=()=>({matches:false});
globalThis.OffscreenCanvas=class {
  constructor(size) { this.size=size; }
  getContext() {
    return new Proxy({getImageData:()=>({data:new Uint8ClampedArray(4*this.size**2)})},
      {get:(o,k)=>o[k]??(()=>{})});
  }
};
let worker,complete;
globalThis.self={postMessage(data,transfer) {
  complete({data,transfer});
  worker.onmessage({data:structuredClone(data,{transfer})});
}};
await import('../src/maps/world/cover-worker.js');
globalThis.Worker=class {
  constructor(){worker=this;}
  postMessage(data){self.onmessage({data});}
  terminate(){worker=null;}
};

async function delivered(point,bytes,has,{compact=false,night=false,live=false}={}) {
  const t=coverPlan(point,3)[0];
  globalThis.irtifaHasAsset=has;
  globalThis.irtifaWorldLive=live;
  globalThis.irtifaVector=key=>key===t.key?Uint8Array.from(bytes).buffer:null;
  const shared={uNight:{value:+night},uLandscape:{value:1}};
  const renderer={capabilities:{maxTextureSize:compact?4096:8192},initTexture(){},copyTextureToTexture(){}};
  let city;
  const cover=coverLayer(renderer,shared,{onCity(tile,plan){assert.equal(tile.key,t.key);city=plan;}});
  try {
    const p={...point,altitudeM:700};
    const ready=new Promise(done=>{complete=done;});
    cover.update(p,.1,p,{});
    const {data,transfer}=await ready;
    assert.ok(!data.failed && !data.counts.cityFailed);
    if(data.city?.trees)assert.ok(transfer.includes(data.city.trees.buffer));
    await new Promise(done=>setImmediate(done));
    cover.update(p,.1,p,{});
    const cell=shared.uCoverSlots.value.find(c=>c.x===t.x && c.y===t.y);
    for(let i=1;i<=7;i++) {
      const age=Math.min(1,i*.17);
      assert.ok(Math.abs(cell.z-age*age*(3-2*age))<1e-6,'the shader receives the eased slot age');
      cover.update(p,.1,p,{});
    }
    return city;
  } finally {cover.dispose();}
}

function coordinates(t) {
  const lat=Math.atan(Math.sinh(Math.PI*(1-(t.y+.5)/8192)))*180/Math.PI;
  return {lat,span:40030228.88*Math.cos(lat*Math.PI/180)/16384};
}
function compare(before,after,span,open) {
  // Exactly the same surviving roots, species, scales, tints and order.
  const src=new DataView(before.buffer),dst=new DataView(after.buffer);
  const n=src.getUint32(12,true),m=dst.getUint32(12,true);
  assert.equal(after.buffer.byteLength,16+12*m);
  assert.deepEqual(after.slice(0,12),before.slice(0,12));
  const bands=[[0,0],[0,0],[0,0]];
  let j=0;
  for(let i=0;i<n;i++) {
    const off=16+i*12,next=16+j*12,x=src.getFloat32(off,true),z=src.getFloat32(off+4,true);
    const d=span/2+Math.min(...open.map(side=>[x,-x,z,-z][side]));
    const kept=j<m && src.getUint32(off,true)===dst.getUint32(next,true) && src.getUint32(off+4,true)===dst.getUint32(next+4,true);
    if(kept) {
      assert.equal(src.getUint32(off+8,true),dst.getUint32(next+8,true));
      j++;
    }
    if(d>=180)assert.ok(kept,'interior and adjoining covered forest stay intact');
    const bin=d<30?0:d<90?1:d<180?2:-1;
    if(bin>=0) {bands[bin][0]+=+kept;bands[bin][1]++;}
  }
  assert.equal(j,m);
  const ratios=bands.map(([retained,total])=>retained/total);
  assert.ok(ratios[0]<.1 && ratios[0]<ratios[1] && ratios[1]<ratios[2] && ratios[2]>.65,
    'tree density eases into the photograph at an open side '+JSON.stringify(bands));
  return {n,m,bands};
}

const point={lon:-179.997,lat:19.82},t=coverPlan(point,3)[0];
const {lat,span}=coordinates(t);
const forest=gzipSync(vectors([],{landcover:[[{class:'wood'},[[-64,-64],[4160,-64],[4160,4160],[-64,4160]],3]]}));
const all=cityGeometry(gunzipSync(forest),{...t,lat,size:768,cityProfile:'high'}).trees;
const sides=['osm/16383-'+t.y,'osm/1-'+t.y,'osm/0-'+(t.y-1),'osm/0-'+(t.y+1)];
const missing=id=>id!==sides[0];
for(const [has,opts] of [[()=>true,{}],[undefined,{}],[id=>missing(id)||undefined,{}],[missing,{live:true}]])
  assert.deepEqual((await delivered(point,forest,has,opts)).trees,all);
const edge=(await delivered(point,forest,missing)).trees;
compare(all,edge,span,[0]);
assert.deepEqual((await delivered(point,forest,missing,{night:true})).trees,edge);
for(let i=1;i<sides.length;i++)compare(all,(await delivered(point,forest,id=>id!==sides[i])).trees,span,[i]);
// An isolated grove close to the same edge has no clipped boundary. A
// second piece of forest crossing further north must not thin the grove.
const wood={class:'wood'};
const grove=[[40,2600],[260,2600],[260,3900],[40,3900]];
const patch=gzipSync(vectors([],{landcover:[[wood,grove,3]]}));
const whole=(await delivered(point,patch,()=>true)).trees;
assert.deepEqual((await delivered(point,patch,missing)).trees,whole);
const woods=gzipSync(vectors([],{landcover:[[wood,grove,3],
  [wood,[[-64,-64],[4100,-64],[4100,1500],[-64,1500]],3]]}));
const mixed=Buffer.from((await delivered(point,woods,missing)).trees);
for(let i=16;i<whole.length;i+=12)
  assert.ok(mixed.includes(whole.subarray(i,i+12)),'a separate uncut stand is unchanged');
// A thin clipped strip and an intact wood can also share exactly the
// same rows. Parks and scrub can be mapped inside the clipped polygon.
const strip=[[-64,2600],[16,2600],[16,3900],[-64,3900]];
for(const landcover of [[[wood,grove,3],[wood,strip,3]],[[wood,[grove,strip],3]]]) {
  const behind=Buffer.from((await delivered(point,gzipSync(vectors([],{landcover})),missing)).trees);
  for(let i=16;i<whole.length;i+=12)
    assert.ok(behind.includes(whole.subarray(i,i+12)),'roots behind a separate clipped strip stay intact');
}
for(const subclass of ['park','scrub']) {
  const inset=[{class:'grass',subclass},grove,3];
  const single=gzipSync(vectors([],{landcover:[inset]}));
  const around=gzipSync(vectors([],{landcover:[[wood,[[-64,0],[512,0],[512,4096],[-64,4096]],3],inset]}));
  const original=(await delivered(point,single,()=>true)).trees;
  const result=Buffer.from((await delivered(point,around,missing)).trees);
  assert.ok(original?.length>16);
  for(let i=16;i<original.length;i+=12)
    assert.ok(result.includes(original.subarray(i,i+12)),subclass+' inside a cut wood stays intact');
}
console.log('PASS intact groves, complete, unknown, live and four open sides at the date line, matching day and night roots');

// Optional local extract © OpenStreetMap contributors, OpenFreeMap, ODbL.
const root='.cache/simge51/';
if(existsSync(root+'map.json')) {
  const index=JSON.parse(readFileSync(root+'map.json','utf8'));
  const puri={lat:19.82043,lon:85.900018},tile=coverPlan(puri,3)[0],key='osm/'+tile.key;
  assert.equal(key,'osm/12101-7271');
  if(index[key]) {
    const [id,start,size]=index[key];
    assert.match(id,/^[a-f0-9]{24}$/);
    assert.ok(Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(size)&&size>0&&start+size<=24*1024*1024);
    const fd=openSync(root+'map/'+id+'.bin','r'),data=Buffer.alloc(size);
    try {assert.equal(readSync(fd,data,0,size,start),size);} finally {closeSync(fd);}
    const {lat,span}=coordinates(tile),has=id=>Object.hasOwn(index,id);
    for(const compact of [false,true]) {
      const before=cityGeometry(gunzipSync(data,{maxOutputLength:6000000}),{...tile,lat,size:compact?512:768,cityProfile:'high'});
      const after=await delivered(puri,data,has,{compact});
      const open=['12100-7271','12102-7271','12101-7270','12101-7272'].flatMap((a,i)=>has('osm/'+a)?[]:[i]);
      if(open.length)console.log('PASS Puri',key,compact?'compact':'desktop',compare(before.trees,after.trees,span,open));
      else assert.deepEqual(after.trees,before.trees);
    }
  }
}

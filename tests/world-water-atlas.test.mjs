import assert from 'node:assert/strict';
import {createAtlas,atlasCrop,isBlueMarble} from '../src/maps/world/world-atlas.js';

for(const n of [1,4,20,50]){
  for(const x of [-1,0,1,119*n+5,360*n-1,360*n]){
    const y=37*n+1;
    const first=atlasCrop({x,y,n}), next=atlasCrop({x:x+1,y,n});
    assert.deepEqual(first,atlasCrop({x:x+360*n,y,n}));
    assert.ok(Math.abs(first.x+first.width-(first.key===next.key?next.x:5))<1e-12);
    assert.equal(first.width,1/n);
    assert.equal(first.y,(y%(5*n))/n);
  }
}
assert.deepEqual(atlasCrop({x:209,y:53,n:1,wholePage:true}),{key:'41-10',x:0,y:0,width:5});
const tile={x:4182,y:1069,n:20};
assert.deepEqual(atlasCrop(tile),{key:'41-10',x:4.1,y:3.45,width:.05});
for(const bad of [null,{x:1,y:180,n:1},{x:0,y:-1,n:4},{x:1,y:2,n:0},{x:.5,y:0,n:4}])assert.equal(atlasCrop(bad),null);

const contexts=[];
let imageReads=0,coastReads=0,cacheCloses=0,done,signal;
globalThis.OffscreenCanvas=class {
  constructor(w,h){this.width=w;this.height=h;this.calls=[];}
  getContext(type,options){
    assert.equal(type,'2d');
    contexts.push(options);
    return {canvas:this,drawImage:(...args)=>this.calls.push(args)};
  }
  transferToImageBitmap(){
    return {width:this.width,height:this.height,calls:this.calls.splice(0),close(){this.width=0;}};
  }
};
globalThis.createImageBitmap=async blob=>{
  const [v]=new Uint8Array(await blob.arrayBuffer());
  const size=v===1?1:v===2?1202:600;
  return {width:size,height:size,close(){this.width=0;cacheCloses++;}};
};
const colour=async()=>{imageReads++;return new Uint8Array([2]);};
const atlas=createAtlas('https://example.test/',colour,(key,s)=>{
  coastReads++;signal=s;
  if(key!=='41-10')return new Uint8Array([1]);
  return new Promise(ok=>{done=ok;});
});
const a=new AbortController();
const first=atlas.waterMask(tile,a.signal), second=atlas.waterMask(tile);
a.abort();assert.ok(!signal.aborted);
assert.equal(imageReads,0);
assert.equal(coastReads,1);
done(new Uint8Array([2]));
assert.equal(await first,null);
const mask=await second;
assert.deepEqual(mask.calls[0].slice(1,5).map(x=>Math.round(x)),[984,828,14,14]);
assert.equal(mask.width,512);
mask.close();
const chart=await atlas({x:209,y:53,n:1});
assert.ok(isBlueMarble(chart));
assert.deepEqual(contexts,[{willReadFrequently:true},{alpha:false,willReadFrequently:true}],
  'both crops in main memory, the chart mask transparent and its own');
assert.equal(chart.calls.length,2);
assert.equal(imageReads,1);assert.equal(coastReads,1);

// Regional J consumes the same cached mask and colour directly. It never
// borrows the texture returned to the terrain or writes into either cache.
const paints=[];
const target={globalCompositeOperation:'source-over',
  save(){this.old=this.globalCompositeOperation;},restore(){this.globalCompositeOperation=this.old;},
  drawImage(image,...args){paints.push([this.globalCompositeOperation,image.width,...args]);}
};
const full={x:209,y:53,n:1,wholePage:true},box=[-2,55,1044,965];
assert.equal(await atlas.drawChartPage(target,full,box),true);
assert.deepEqual(paints,[
  ['source-over',1202,1,1,1200,1200,...box],
  ['destination-out',1202,1,1,1200,1200,...box]
]);
assert.equal(target.globalCompositeOperation,'source-over');
assert.equal(await atlas.drawChartPage(target,full,box,a.signal),false);
assert.equal(await atlas.drawChartPage(target,{...full,wholePage:false},box),false);
assert.equal(paints.length,2);
const distant=await atlas(full);
assert.ok(isBlueMarble(distant));
assert.notEqual(distant,chart);
assert.deepEqual(contexts,[{willReadFrequently:true},{alpha:false,willReadFrequently:true},{alpha:false}],
  'the full page keeps the native colour and coastline resampler');
const again=await atlas({x:209,y:53,n:1});
const secondWide=await atlas(full);
assert.equal(contexts.length,3,'reuse one canvas per colour filter and one chart mask');
again.close();
secondWide.close();
assert.equal(distant.calls.length,2);
assert.equal(distant.calls[0][3],1202,'full page includes the filtering gutter');
distant.close();
assert.equal(chart.width,512);
assert.equal(imageReads,1);assert.equal(coastReads,1);
assert.equal(cacheCloses,0);

const sea=await atlas.waterMask({x:-1,y:0,n:50});
assert.deepEqual(sea.calls[0].slice(1),[0,0,512,512]);
assert.equal(cacheCloses,0);
for(let i=0;i<4;i++)await atlas.waterMask({x:5*i,y:0,n:1});
assert.equal(cacheCloses,2,'evict old masks without invalidating their colour cache');
const b=new AbortController(),c=new AbortController();
const old=atlas.waterMask(tile,b.signal),also=atlas.waterMask(tile,c.signal);
b.abort();c.abort();assert.ok(signal.aborted);done(new Uint8Array([2]));
assert.equal(await old,null);assert.equal(await also,null);
assert.equal(await createAtlas('https://example.test/',colour,async()=>null).waterMask(tile),null);
assert.equal(await createAtlas('https://example.test/',colour,async()=>new Uint8Array([0])).waterMask(tile),null);
const bare=createAtlas('https://example.test/',colour,async()=>null);
assert.equal(await bare.drawChartPage(target,full,box),false);
globalThis.irtifaHasAsset=()=>true;
assert.equal(await bare.drawChartPage(target,full,box),false,'listed mask not delivered');
globalThis.irtifaHasAsset=key=>key==='water42/0-0';
assert.equal(await bare.drawChartPage(target,full,box),true,'all-land page omitted by design');
assert.equal(paints.length,3);
console.log('PASS independent 512² atlas water crops, antimeridian, shared cancellation, gutters, whole pages and mask fallback');

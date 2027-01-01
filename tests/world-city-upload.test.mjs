import assert from 'node:assert/strict';
import { NoColorSpace, SRGBColorSpace } from 'three';
import { createCityMaterial } from '../src/world-sf/city_material.js';

// A four-cell stand-in for the SF and Türkiye facades. Observe the real
// upload loop and each encoder job without depending on a GPU on CI.
const metadata={size:4096,grid:2,cell:2048,layers:[0,1,2,3],images:{albedo:'a',mat:'m',nrm:'n'}};
const old={fetch:globalThis.fetch,bitmap:globalThis.createImageBitmap};
const events=[],strips=[],jobs=[],closed=[],writes=[],rows=new Map(),names=new Map(),gone=new Set();
const live=new Set();
let busy=false,most=0,last;
let ready=false;
globalThis.fetch=async url=>{
  if(String(url).endsWith('atlas.json'))return Response.json(metadata);
  return new Response(String(url).slice(-1));
};
globalThis.createImageBitmap=async (image,...crop)=>{
  if (image instanceof Blob) {
    const id=await image.text();
    await new Promise(setImmediate);
    ready=true;
    return {id,width:metadata.size,height:metadata.size,close(){}};
  }
  const [x,y,width,height,how]=crop;
  assert.deepEqual(how,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
  assert.equal(x,0);
  return {id:image.id,width,height,y,close(){closed.push(this.y);}};
};
const gl={
  texSubImage2D(target,level,x,y,w,h,format,type,src) {
    if(!y){rows.set(last,src.y);names.set(last,src.id);}
    assert.equal(src.y,y+rows.get(last));
    assert.equal(src.width,w);
    assert.equal(src.height,h);
    strips.push([src.id,x,src.y,w,h]);
  },
  generateMipmap(){events.push('mips');}
};
const renderer={
  capabilities:{maxTextureSize:8192,getMaxAnisotropy:()=>8},
  initTexture(t){
    last=t;live.add(t);most=Math.max(most,live.size);t.addEventListener('dispose',()=>{live.delete(t);gone.add(t);});
    events.push([t.source.dataReady,t.flipY,t.colorSpace]);
  },
  state:{activeTexture(){},bindTexture(){},pixelStorei(){}},
  getContext:()=>gl,properties:{get:()=>({})}
};
const encoder={
  family:'bc',
  start(kind,textures,options){
    jobs.push([kind,{...options,cells:options.at.map((p,i)=>[i,...p])}]);
    return {done:Promise.resolve(),free(){},copyTo(){writes.push(kind);}};
  },
  // In flight: the sources come row by row and go again.
  collect(kind,options){
    const cells=[];
    jobs.push([kind,{...options,cells,gentle:true}]);
    return {
      async add(sources,pictures){
        assert.ok(sources.every(t=>t.image.height===2048&&!gone.has(t)),'a row of cells');
        assert.deepEqual(sources.map(t=>names.get(t)),{bc7s:['a'],bc7two:['m','n'],bc5:['n']}[kind]);
        const row=sources.map(t=>rows.get(t));
        assert.equal(new Set(row).size,1,'two pictures, one place');
        await null;
        cells.push(...pictures.map(([i,x,y])=>[i,x,y+row[0]]));
      },
      close(){assert.equal(cells.length,options.count);events.push('read '+kind);},
      get done(){return Promise.resolve();},
      copyTo(){assert.fail('all levels in one frame');},
      async copyPaced(t){assert.equal(busy,false,'one array at a time');busy=true;await new Promise(setImmediate);writes.push(kind);busy=false;},
      free(){}
    };
  }
};
try {
  for(const paced of [false,true]) {
    events.length=strips.length=jobs.length=closed.length=writes.length=most=0;
    ready=false;
    const settings={nightWin:false,litSpread:false,winGain:1.6};
    if(paced)settings.gentleUpload=()=>ready;
    const result=createCityMaterial(renderer,'city/',8,null,encoder,settings);
    settings.gentleUpload=!paced; // the request keeps the original policy
    const bundle=await result;
    assert.deepEqual(events.filter(Array.isArray),
      (paced?[SRGBColorSpace,SRGBColorSpace,NoColorSpace,NoColorSpace,NoColorSpace,NoColorSpace]:
        [SRGBColorSpace,NoColorSpace,NoColorSpace]).map(space=>[!paced,false,space]));
    assert.equal(events.filter(x=>x==='mips').length,paced?6:0);
    assert.deepEqual(strips,paced?[['a',0],['a',2048],['m',0],['n',0],['m',2048],['n',2048]].flatMap(([id,top])=>
      Array.from({length:16},(_,i)=>[id,0,top+128*i,4096,128])):[]);
    // Never more than one row of the last two pictures, nothing left behind.
    assert.equal(most,2);assert.equal(live.size,0);
    assert.deepEqual(writes,['bc7s','bc7two','bc5']);
    assert.equal(closed.length,strips.length);
    assert.deepEqual(jobs.map(([kind])=>kind),['bc7s','bc7two','bc5']);
    for(const [,o] of jobs) {
      assert.deepEqual(o.cells,[[0,0,0],[1,2048,0],[2,0,2048],[3,2048,2048]]);
      assert.equal(o.levels,12);
      assert.equal(o.gentle,paced);
    }
    for(const t of bundle.textures) {
      assert.equal(t.image.width,2048);
      assert.equal(t.image.height,2048);
      assert.equal(t.image.depth,4);
      assert.equal(t.anisotropy,8);
      t.dispose();
    }
    for(const mat of [bundle.material,bundle.materialFar,bundle.materialFarBatch])mat.dispose();
  }
  // The stand-ins behind the last cell are chosen when the atlas is asked for.
  // A border crossed meanwhile must not give a roof the relief of another.
  {
    jobs.length=0;
    let spare=[3,1];
    const result=createCityMaterial(renderer,'city/',8,null,encoder,{nightWin:false,litSpread:false,winGain:1.6,get spare(){return spare;}});
    spare=[0,2];
    const {textures}=await result;
    assert.equal(jobs.length,3);
    for(const [,o] of jobs)assert.deepEqual(o.at.slice(4),[[2048,2048],[2048,0]]);
    assert.ok(textures.every(t=>t.image.depth===6));
  }
  // A small atlas is no load for the card: one piece a picture, not eight.
  {
    Object.assign(metadata,{size:1024,cell:512});
    strips.length=jobs.length=0;
    const spy={...encoder,collect(kind,o){
      const cells=[];jobs.push([kind,cells]);
      return {async add(sources,at){assert.ok(sources.every(t=>t.image.height===1024));cells.push(...at);},close(){},done:Promise.resolve(),async copyPaced(){},free(){}};
    }};
    await createCityMaterial(renderer,'city/',8,null,spy,{nightWin:false,litSpread:false,winGain:1.6,gentleUpload:true});
    assert.equal(strips.length,6);
    for(const [,cells] of jobs)assert.deepEqual(cells,[[0,0,0],[1,512,0],[2,0,512],[3,512,512]]);
  }
  // The city is left while another size is on its way: nothing of it stays.
  {
    live.clear();
    const set=await createCityMaterial(renderer,'small/',8,null,{...encoder,start:(...a)=>({...encoder.start(...a),copyTo:t=>renderer.initTexture(t)}),
      collect:()=>({async add(){},close(){},done:Promise.resolve(),free(){},async copyPaced(t){renderer.initTexture(t);await new Promise(setImmediate);}})},{nightWin:false,litSpread:false,winGain:1.6});
    assert.equal(live.size,3);
    let left=false;
    const coming=set.swap('city/',()=>left);
    left=true;for(const t of set.textures)t.dispose();
    await coming;
    assert.equal(live.size,0);
  }
  // The line fails: what the first pictures became goes again, all of it.
  for(const at of ['the third picture','a strip of it']) {
    const open=new Set(),arrays=[],held=new Set(),fetched=globalThis.fetch,bitmap=globalThis.createImageBitmap;
    const offline=()=>Object.assign(new TypeError('Failed to fetch'),{network:true});
    Object.assign(metadata,{size:4096,cell:2048});
    globalThis.fetch=async url=>{if(at==='the third picture'&&String(url).endsWith('n'))throw offline();return fetched(url);};
    globalThis.createImageBitmap=async(image,...crop)=>{
      if(at!=='the third picture'&&!(image instanceof Blob)&&image.id==='n')throw offline();
      const b=await bitmap(image,...crop),close=b.close;
      open.add(b);b.close=function(){open.delete(b);close.call(this);};
      return b;
    };
    const careful={family:'bc',collect(kind){
      const job={async add(){},close(){},done:Promise.resolve(),free(){held.delete(job);},
        async copyPaced(t){t.addEventListener('dispose',()=>arrays.splice(arrays.indexOf(t),1));arrays.push(t);}};
      held.add(job);
      return job;
    }};
    live.clear();
    try {
      await assert.rejects(createCityMaterial(renderer,'city/',8,null,careful,{nightWin:false,litSpread:false,winGain:1.6,gentleUpload:true}));
      await new Promise(setImmediate);
      assert.deepEqual([arrays.length,held.size,live.size,open.size],[0,0,0,0],'left after '+at+' failed');
    } finally {globalThis.fetch=fetched;globalThis.createImageBitmap=bitmap;}
  }
}finally{
  globalThis.fetch=old.fetch;
  if(old.bitmap)globalThis.createImageBitmap=old.bitmap;else delete globalThis.createImageBitmap;
}
console.log('PASS city upload pacing preserves the original cell order, orientation, colour spaces and mip levels');

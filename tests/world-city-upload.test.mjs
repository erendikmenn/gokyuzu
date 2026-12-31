import assert from 'node:assert/strict';
import { NoColorSpace, SRGBColorSpace } from 'three';
import { createCityMaterial } from '../src/world-sf/city_material.js';

// A four-cell stand-in for the SF and Türkiye facades. Observe the real
// upload loop and each encoder job without depending on a GPU on CI.
const metadata={size:1024,grid:2,cell:512,layers:[0,1,2,3],images:{albedo:'a',mat:'m',nrm:'n'}};
const old={fetch:globalThis.fetch,bitmap:globalThis.createImageBitmap};
const events=[],strips=[],jobs=[],closed=[],writes=[],rows=new Map(),gone=new Set();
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
    return {id,width:1024,height:1024,close(){}};
  }
  const [x,y,width,height,how]=crop;
  assert.deepEqual(how,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
  assert.equal(x,0);
  return {id:image.id,width,height,y,close(){closed.push(this.y);}};
};
const gl={
  texSubImage2D(target,level,x,y,w,h,format,type,src) {
    if(!y)rows.set(last,src.y);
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
        assert.ok(sources.every(t=>t.image.height===512&&!gone.has(t)),'a row of cells');
        assert.equal(sources.length,kind==='bc7two'?2:1);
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
    assert.deepEqual(strips,paced?[['a',0],['a',512],['m',0],['n',0],['m',512],['n',512]].map(([id,y])=>[id,0,y,1024,512]):[]);
    // Never more than one row of the last two pictures, nothing left behind.
    assert.equal(most,2);assert.equal(live.size,0);
    assert.deepEqual(writes,['bc7s','bc7two','bc5']);
    assert.equal(closed.length,strips.length);
    assert.deepEqual(jobs.map(([kind])=>kind),['bc7s','bc7two','bc5']);
    for(const [,o] of jobs) {
      assert.deepEqual(o.cells,[[0,0,0],[1,512,0],[2,0,512],[3,512,512]]);
      assert.equal(o.levels,10);
      assert.equal(o.gentle,paced);
    }
    for(const t of bundle.textures) {
      assert.equal(t.image.width,512);
      assert.equal(t.image.height,512);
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
    for(const [,o] of jobs)assert.deepEqual(o.at.slice(4),[[512,512],[512,0]]);
    assert.ok(textures.every(t=>t.image.depth===6));
  }
}finally{
  globalThis.fetch=old.fetch;
  if(old.bitmap)globalThis.createImageBitmap=old.bitmap;else delete globalThis.createImageBitmap;
}
console.log('PASS city upload pacing preserves the original cell order, orientation, colour spaces and mip levels');

import assert from 'node:assert/strict';
import { NoColorSpace, SRGBColorSpace } from 'three';
import { createCityMaterial } from '../src/world-sf/city_material.js';

// A four-cell stand-in for the SF and Türkiye facades. Observe the real
// upload loop and each encoder job without depending on a GPU on CI.
const metadata={size:1024,grid:2,cell:512,layers:[0,1,2,3],images:{albedo:'a',mat:'m',nrm:'n'}};
const old={fetch:globalThis.fetch,bitmap:globalThis.createImageBitmap};
const events=[],strips=[],jobs=[],closed=[];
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
    assert.equal(src.y,y);
    assert.equal(src.width,w);
    assert.equal(src.height,h);
    strips.push([src.id,x,y,w,h]);
  },
  generateMipmap(){events.push('mips');}
};
const renderer={
  capabilities:{maxTextureSize:8192,getMaxAnisotropy:()=>8},
  initTexture(t){events.push([t.source.dataReady,t.flipY,t.colorSpace]);},
  state:{activeTexture(){},bindTexture(){},pixelStorei(){}},
  getContext:()=>gl,properties:{get:()=>({})}
};
const encoder={
  family:'bc',
  start(kind,textures,options){
    jobs.push([kind,options]);
    return {done:Promise.resolve(),free(){},copyTo(){}};
  }
};
try {
  for(const paced of [false,true]) {
    events.length=strips.length=jobs.length=closed.length=0;
    ready=false;
    const settings={nightWin:false,litSpread:false,winGain:1.6};
    if(paced)settings.gentleUpload=()=>ready;
    const result=createCityMaterial(renderer,'city/',8,null,encoder,settings);
    settings.gentleUpload=!paced; // the request keeps the original policy
    const bundle=await result;
    assert.deepEqual(events.filter(Array.isArray),
      [SRGBColorSpace,NoColorSpace,NoColorSpace].map(space=>[!paced,false,space]));
    assert.equal(events.filter(x=>x==='mips').length,paced?3:0);
    assert.deepEqual(strips,paced?['a','m','n'].flatMap(id=>[[id,0,0,1024,512],[id,0,512,1024,512]]):[]);
    assert.equal(closed.length,strips.length);
    assert.deepEqual(jobs.map(([kind])=>kind),['bc7s','bc7two','bc5']);
    for(const [,o] of jobs) {
      assert.deepEqual(o.at,[[0,0],[512,0],[0,512],[512,512]]);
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

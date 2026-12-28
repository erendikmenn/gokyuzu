import assert from 'node:assert/strict';
import {ShaderLib} from 'three';
import {cityMaterialLayers,cityMaterialState,createCityMaterial} from '../src/world-sf/city_material.js';

// Let four sets of material requests overlap their first await. A
// regional map can start while the global city atlas is still decoding.
const metadata={size:1,grid:1,cell:1,layers:[{}],images:{albedo:'a',mat:'m',nrm:'n'}};
const original={...cityMaterialState},before={fetch:globalThis.fetch,bitmap:globalThis.createImageBitmap,canvas:globalThis.OffscreenCanvas};
const queue=[];
globalThis.fetch=async url=>{
  if(String(url).endsWith('atlas.json')){
    await new Promise(resolve=>queue.push(resolve));
    return Response.json(metadata);
  }
  return new Response(new Uint8Array(4));
};
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
globalThis.OffscreenCanvas=class {
  getContext(){return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray(4)};}};}
};
try{
  const native=()=>createCityMaterial({},'assets/city/');
  const streamed=settings=>createCityMaterial({},'assets/world/',null,null,null,settings);
  Object.assign(cityMaterialState,{nightWin:true,litSpread:true,winGain:1.6});
  const sf=native();
  Object.assign(cityMaterialState,{litSpread:false,winGain:1.4});
  const ist=native();
  const settings={nightWin:true,litSpread:true,winGain:1.02,streetBounce:true};
  const world=streamed(settings);
  settings.nightWin=false;
  const day=streamed(settings);
  Object.assign(cityMaterialState,{nightWin:false,litSpread:false,winGain:0});
  Object.assign(settings,{nightWin:true,litSpread:false,winGain:3,streetBounce:false});
  await new Promise(setImmediate);
  assert.equal(queue.length,4);
  for(const release of queue.reverse())release();
  const bundles=await Promise.all([sf,ist,world,day]);
  for(const name of ['material','materialFar','materialFarBatch']){
    const keys=new Set();
    for(const [i,{[name]:mat}] of bundles.entries()){
      const def=mat.defines;
      assert.equal(!!def.CITY_NIGHT_WIN,i!==3);
      assert.equal(!!def.CITY_LIT_SPREAD,i===0||i===2);
      assert.equal(!!def.CITY_STREET_BOUNCE,i===2);
      assert.equal(def.CITY_WIN_GAIN,['1.600','1.400','1.020',undefined][i]);
      keys.add(mat.customProgramCacheKey());
      mat.dispose();
    }
    assert.equal(keys.size,4,'night variants and day must not reuse the wrong program key');
  }
  // Building a local mip level must produce the same shader without
  // borrowing the active regional map's uniforms or loading its data.
  const shader=mat=>{
    const sh={...ShaderLib.standard,uniforms:{}};
    mat.onBeforeCompile(sh);
    return [sh.vertexShader,sh.fragmentShader,mat.defines,mat.customProgramCacheKey()];
  };
  const local=cityMaterialLayers(bundles[2].textures,
    {nightWin:true,litSpread:true,winGain:1.02,streetBounce:true});
  assert.notEqual(local.uniforms,bundles[2].uniforms);
  local.uniforms.uCityNight.value=1;
  assert.equal(bundles[2].uniforms.uCityNight.value,0);
  for(const name of ['material','materialFar','materialFarBatch']) {
    assert.deepEqual(shader(local[name]),shader(bundles[2][name]));
    local[name].dispose();
  }
  assert.equal(queue.length,4,'the material factory needs no additional request');
  for(const b of bundles)for(const tex of b.textures)tex.dispose();
}finally{
  Object.assign(cityMaterialState,original);
  globalThis.fetch=before.fetch;
  if(before.bitmap)globalThis.createImageBitmap=before.bitmap;else delete globalThis.createImageBitmap;
  if(before.canvas)globalThis.OffscreenCanvas=before.canvas;else delete globalThis.OffscreenCanvas;
}
console.log('PASS concurrent regional and worldwide facade lighting: day, night, gain and optional street reflection on all three materials');

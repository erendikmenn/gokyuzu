// Exercise the real atlas loader with a one-cell in-memory catalogue. Pause
// metadata delivery to check what is actually visible during a slow start.
import assert from 'node:assert/strict';
import {cityMaterials} from '../src/maps/world/city-materials.js';

const old={fetch:globalThis.fetch,createImageBitmap:globalThis.createImageBitmap,OffscreenCanvas:globalThis.OffscreenCanvas};
const meta={size:1,grid:1,cell:1,layers:[{}],images:{albedo:'a',mat:'m',nrm:'n'}};
const delay=[];
let reads=0;
globalThis.fetch=async url=>{
  if(String(url).endsWith('build.json'))return Response.json({});
  reads++;
  if(String(url).endsWith('atlas.json')){
    await new Promise(resolve=>delay.push(resolve));
    return Response.json(meta);
  }
  return new Response(new Uint8Array(4));
};
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
globalThis.OffscreenCanvas=class {
  getContext(){return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray(4)};}};}
};
try {
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  for(const cancelled of [false,true]) {
    const uploads=[],stats={},before=reads;
    let disposed=0;
    const ctx={quality:{deviceClass:'software'},renderer:{initTexture(t){
      uploads.push(t);
      t.addEventListener('dispose',()=>disposed++);
      if(cancelled)materials.dispose();
    }}};
    const materials=cityMaterials(ctx,true,stats);
    assert.equal(stats.cityAtlas,'idle');
    const first=materials.load();
    assert.equal(materials.load(),first,'one concurrent request per atlas');
    await tick();
    assert.equal(delay.length,1);
    assert.equal(reads-before,1);
    assert.equal(stats.cityAtlas,'loading');
    const interim=materials.select(false);
    assert.equal(interim.name,'city_atlas_far');
    assert.equal(materials.select(true).name,'city_atlas');
    assert.ok(interim.visible && interim.userData.uniforms.uCityNight.value===1);
    assert.equal(interim.userData.uniforms,materials.select(true).userData.uniforms);
    assert.equal(interim,materials.select(false));
    let released=0;
    for(const name of ['tCityAlbedo','tCityMat','tCityNrm']) {
      const t=interim.userData.uniforms[name].value;
      assert.equal(t.image.depth,50,'42 shared cells and 8 regional ones');
      t.addEventListener('dispose',()=>released++);
    }
    assert.equal(reads-before,1,'preview did not request a second texture set');
    delay.shift()();
    await first;
    assert.equal(reads-before,4);
    if(cancelled) {
      assert.equal(uploads.length,1,'no further uploads after the map is closed');
      assert.equal(disposed,1);
      assert.equal(materials.load(),undefined);
      assert.equal(released,3);
      assert.equal(materials.select(true),undefined);
      continue;
    }
    assert.equal(stats.cityAtlas,'sf-1');
    assert.ok(Number.isFinite(stats.cityAtlasMs));
    assert.equal(uploads.length,3);
    assert.notEqual(materials.select(false),interim);
    assert.equal(interim.customProgramCacheKey(),materials.select(false).customProgramCacheKey());
    assert.equal(materials.select(false).name,'city_atlas_far');
    assert.equal(materials.select(true).name,'city_atlas');
    assert.equal(materials.select(true).userData.uniforms.uCityNight.value,1);
    assert.equal(materials.load(),first);
    materials.dispose();
    assert.equal(disposed,3);
    assert.equal(released,3);
  }
} finally {
  for(const [k,v] of Object.entries(old))if(v===undefined)delete globalThis[k];else globalThis[k]=v;
}
console.log('PASS visible city during atlas transfer, one shared startup, three staged uploads and cancellation');

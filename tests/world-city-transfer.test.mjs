// A slow metadata request can cross the loading screen. Capture the real
// encoder's per-layer options with delayed, in-memory image responses.
import assert from 'node:assert/strict';
import {createCityMaterial} from '../src/world-sf/city_material.js';

const old={fetch:globalThis.fetch,createImageBitmap:globalThis.createImageBitmap};
const meta={size:8,grid:2,cell:4,layers:[{},{}],images:{albedo:'a',mat:'m',nrm:'n'}};
globalThis.fetch=async url=>String(url).endsWith('atlas.json')?Response.json(meta):new Response(new Uint8Array(4*64));
globalThis.createImageBitmap=async()=>({width:8,height:8,close(){}});
const gl=new Proxy({},{get:()=>()=>{}});
const renderer={initTexture(){},getContext:()=>gl,properties:{get:()=>({})},state:{activeTexture(){},bindTexture(){},pixelStorei(){}},
  capabilities:{getMaxAnisotropy:()=>8,maxTextureSize:4096}};
try {
  for(const family of ['bc','astc'])for(const readyAfter of [0,1,3]) {
    let playable=!readyAfter;
    const trace=[],state={gentleUpload(){return playable;}};
    const encoder={
      family,
      start(kind,textures,options){
        trace.push([kind,options.gentle]);
        const done=Promise.resolve().then(()=>{if(trace.length>=readyAfter)playable=true;});
        // (takeoff during the encoding: the array is not written at once)
        return {done,copyTo(t){assert.ok(t.isTexture&&!playable);},async copyPaced(t){assert.ok(t.isTexture&&playable);},free(){}};
      },
      // By rows of cells: only with the player at the controls.
      collect(kind){
        assert.equal(playable,true);
        trace.push([kind,true]);
        return {async add(){},close(){},done:Promise.resolve(),async copyPaced(t){assert.ok(t.isTexture);},free(){}};
      },
    };
    const set=await createCityMaterial(renderer,'assets/sf/city/atlas/',8,null,encoder,state);
    assert.deepEqual(trace,[['bc7s',readyAfter===0],['bc7two',readyAfter<3],['bc5',readyAfter<3]]);
    for(const o of [set.material,set.materialFar,set.materialFarBatch,...set.textures])o.dispose();
  }
} finally {
  for(const [k,v] of Object.entries(old))if(v===undefined)delete globalThis[k];else globalThis[k]=v;
}
console.log('PASS pace desktop and mobile city atlas layers only after player control becomes available');

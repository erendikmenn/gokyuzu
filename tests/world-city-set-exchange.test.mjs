import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { fillRegion } from '../src/maps/world/city-regional.js';
import { regionalLayer } from '../src/maps/world/city-regions.js';

// A country's eight cells replace another's in flight. Writing over a layer
// makes Direct3D wait for the card, so each frame takes one cell, with all
// three of its maps. A half exchanged set is always finished.
const saved={fetch:globalThis.fetch,bitmap:globalThis.createImageBitmap};
globalThis.fetch=async()=>new Response(new Uint8Array(8));
globalThis.createImageBitmap=async(image,x,y,width,height)=>({width:width??512,height:height??256,close(){}});
const gl=new Proxy({},{get:(_,k)=>/^[A-Z]/.test(String(k))?1:()=>null});
const renderer={
  capabilities:{maxTextureSize:4096},getContext:()=>gl,initTexture(){},resetState(){},
  properties:{get:()=>({})},state:{activeTexture(){},bindTexture(){},pixelStorei(){}}
};
async function run({gentle=true,live=()=>true,open=()=>true}={}) {
  const frames=[],jobs=[];
  let task=0,reads=0,freed=0;
  const timer=setInterval(()=>task++,1);
  const make=(kind,options)=>{
    const job={
      done:Promise.resolve(),free(){freed++;},
      copyTo(texture,layer,part){
        let f=frames.at(-1);
        if(!f||f.cell!==(part?.first??'all'))frames.push(f={cell:part?.first??'all',maps:[],task});
        assert.equal(f.task,task,'the maps of a cell in one task');
        assert.equal(layer,regionalLayer+(part?.first??0));
        if(part)assert.equal(part.count,1);
        f.maps.push([kind,texture]);
      }
    };
    jobs.push([kind,options]);
    return job;
  };
  const encoder={
    start:make,
    collect(kind,options){
      let cells=0;
      return Object.assign(make(kind,options),{
        async add(sources,at){cells+=at.length;assert.deepEqual(at[5],[5,128,128]);},
        close(){assert.equal(cells,8);reads++;}
      });
    }
  };
  const atlas={meta:{cell:128},textures:[{isCompressedArrayTexture:true},{},{}]};
  const ctx={frames,atlas};
  try {
    const done=await fillRegion(renderer,encoder,atlas,'france',{gentle:()=>gentle,live:()=>live(ctx),open:()=>open(ctx)});
    return {done,frames,atlas,jobs,reads,freed};
  } finally {clearInterval(timer);}
}
const whole=({frames,atlas})=>{
  for(const f of frames)assert.deepEqual(f.maps,[['bc7s',atlas.textures[0]],['bc7two',atlas.textures[1]],['bc5',atlas.textures[2]]]);
  return frames.map(f=>f.cell);
};
try {
  {
    const r=await run();
    assert.equal(r.done,true);
    assert.deepEqual(whole(r),[0,1,2,3,4,5,6,7]);
    assert.equal(new Set(r.frames.map(f=>f.task)).size,8,'a frame each');
    assert.equal(r.reads,3);assert.equal(r.freed,3);
  }
  {
    // Behind the loading screen at once.
    const r=await run({gentle:false});
    assert.deepEqual(whole(r),['all']);
    assert.equal(r.reads,0);
  }
  {
    // Over a border before the first cell: nothing is written.
    let asked=0;
    const r=await run({live:()=>++asked<6});
    assert.equal(r.done,false);assert.equal(r.frames.length,0);assert.equal(r.freed,r.jobs.length);
  }
  {
    // After the third: no wall of the old country stays among the new ones.
    const r=await run({live:c=>c.frames.length<3});
    assert.equal(r.done,true);
    assert.equal(whole(r).length,8);
  }
  {
    // The atlas itself went away: its textures must not be made anew.
    const r=await run({open:c=>c.frames.length<3});
    assert.equal(r.done,false);
    assert.equal(whole(r).length,3);
    assert.equal(r.freed,3);
  }
  {
    // The same through the city's own materials: from Rome to Paris and back
    // while the cells change, and an atlas that goes away meanwhile.
    const texture=()=>({isCompressedArrayTexture:true,cells:Array(8).fill('none'),gone:false,dispose(){this.gone=true;}});
    let asked,late=0;
    const job=()=>({async add(){},close(){},done:Promise.resolve(),free(){},
      copyTo(t,layer,part){late+=t.gone;const f=part?.first??0;for(let i=f;i<f+(part?.count??8);i++)t.cells[i]=this.id;steps?.();}});
    let steps;
    const fake={encoder:{family:'bc',collect(){return Object.assign(job(),{id:asked});},start(){return Object.assign(job(),{id:asked});}},made:[]};
    globalThis.__exchange=fake;
    globalThis.fetch=async url=>{asked=String(url).match(/regions\/(\w+)\//)?.[1];return new Response(new Uint8Array(8));};
    fake.atlas=()=>{
      const part=()=>({color:{setRGB(){}},defines:{},onBeforeCompile(){},customProgramCacheKey:()=>'',dispose(){}});
      const a={meta:{cell:128},textures:[texture(),texture(),texture()],uniforms:{uCityNight:{value:0}},material:part(),materialFar:part(),materialFarBatch:part()};
      fake.made.push(a);return a;
    };
    const swaps={
      'gpu-bc.js':'export const textureEncoder=async()=>globalThis.__exchange.encoder;',
      'city_material.js':'export const createCityMaterial=async()=>globalThis.__exchange.atlas();'
    };
    const hooks=registerHooks({resolve(name,context,next){
      const code=swaps[name.split('/').pop()];
      if(!code||!context.parentURL?.endsWith('/city-materials.js'))return next(name,context);
      return {url:'data:text/javascript,'+encodeURIComponent(`export * from '${next(name,context).url}';`+code),shortCircuit:true};
    }});
    const {cityMaterials}=await import('../src/maps/world/city-materials.js');
    hooks.deregister();
    const rome=[41.9,12.48],paris=[48.857,2.352],wait=async f=>{for(let i=0;i<400&&!f();i++)await new Promise(r=>setTimeout(r,5));assert.ok(f());};
    const make=async()=>{
      const stats={},city=cityMaterials({playable:true,quality:{id:'high',deviceClass:'desktop'},renderer:{...renderer,isWebGLRenderer:true}},false,stats);
      city.visit(...rome);await city.load();
      return {stats,city,atlas:fake.made.at(-1)};
    };
    {
      const {stats,city,atlas}=await make();
      let written=0;
      steps=()=>{if(++written===9)city.visit(...paris);};   // after the third cell
      city.visit(...rome);
      await wait(()=>stats.cityRegion==='italy');
      for(const t of atlas.textures)assert.deepEqual(t.cells,Array(8).fill('italy'),'the set is finished first');
      steps=null;
      city.visit(...paris);
      await wait(()=>stats.cityRegion==='france');
      for(const t of atlas.textures)assert.deepEqual(t.cells,Array(8).fill('france'));
      city.dispose();
    }
    {
      const {stats,city}=await make();
      let written=0;
      steps=()=>{if(++written===9)city.dispose();};
      city.visit(...rome);
      await wait(()=>written===9);
      await new Promise(r=>setTimeout(r,60));
      assert.equal(late,0,'written into a released texture');assert.equal(stats.cityRegion,undefined);
    }
  }
} finally {
  globalThis.fetch=saved.fetch;
  if(saved.bitmap)globalThis.createImageBitmap=saved.bitmap;else delete globalThis.createImageBitmap;
}
console.log('PASS a country set is exchanged one whole cell a frame and never left half done');

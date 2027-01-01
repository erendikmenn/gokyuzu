import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { Group, MeshStandardMaterial } from 'three';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { cityMaterials } from '../src/maps/world/city-materials.js';
import { cityPrograms } from '../src/maps/world/city-programs.js';
import { cityPreview } from '../src/maps/world/city-preview.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { gameRoofs } from '../src/maps/world/game-roof.js';
import { cityMaterialLayers } from '../src/world-sf/city_material.js';
import { depthStandIns } from '../src/core/shadow-programs.js';

function setup({playable=true,linking=false,id='high',width=8192,soft=false,lost=false,night=false}={}) {
  const holder=new Group(),material=new MeshStandardMaterial(),calls=[];
  let disposed=0;
  material.addEventListener('dispose',()=>disposed++);
  const ctx={playable,linking,quality:{id,cityShadows:true,deviceClass:soft?'software':'desktop'},
    renderer:{isWebGLRenderer:true,capabilities:{maxTextureSize:width},
      getContext:()=>({isContextLost:()=>lost})},
    precompile(group,warm){
      assert.equal(warm,false);
      assert.equal(group.visible,false);
      calls.push(group.children.slice());
      return Promise.reject(new Error('late link'));
    }};
  const far=material.clone();
  const job=cityPrograms(ctx,holder,{material,materialFar:far},night);
  return {job,ctx,holder,calls,material,disposed:()=>disposed};
}

for(const opts of [{},{id:'medium'},{id:'low'},{width:4096},{soft:true},{night:true}]) {
  const {job,calls,holder,material,disposed}=setup(opts);
  assert.equal(holder.children.length,0);
  assert.equal(calls.length,1);
  const [wall,far,roof]=calls[0];
  assert.notEqual(far.material,wall.material);
  assert.equal(far.castShadow,false);
  assert.ok(wall.isMesh&&!wall.isInstancedMesh);
  assert.equal(wall.material,material);
  assert.equal(wall.castShadow,!opts.night);
  assert.ok(wall.receiveShadow);
  if(opts.soft||opts.id==='low'||opts.width)assert.equal(roof,undefined);
  else {
    assert.equal(roof.isInstancedMesh,true);
    assert.equal(roof.material,wall.material);
    assert.equal(roof.geometry,wall.geometry);
    assert.equal(roof.count,0);
  }
  for(let i=0;i<80;i++)job.update();
  assert.equal(calls.length,1);
  let dropped=0;
  wall.geometry.addEventListener('dispose',()=>dropped++);
  job.dispose();job.dispose();job.update();
  assert.equal(dropped,1);
  assert.equal(disposed(),0);
  assert.equal(wall.parent,null);
  material.dispose();
  far.material.dispose();
}

{
  const {job,holder,calls,ctx}=setup({playable:false,id:'low'});
  assert.equal(calls.length,0);
  assert.equal(holder.children.length,1);
  const root=holder.children[0];
  assert.equal(root.visible,false);
  assert.equal(root.children.length,2);
  ctx.playable=true;
  ctx.quality.id='high';
  job.update();
  assert.equal(calls.length,1);
  assert.equal(root.children.length,3);
  ctx.quality.id='low';job.update();
  ctx.quality.id='high';job.update();
  assert.equal(calls.length,1);
  job.dispose();
  assert.equal(holder.children.length,0);
}
assert.equal(setup({lost:true}).job,undefined);
assert.equal(cityPrograms({renderer:{isWebGPURenderer:true}}),undefined);

// A district behind a native region must not request a single file.
{
  const links=[],stats={};
  const ctx={playable:true,renderer:{isWebGLRenderer:true},precompile:(m,warm)=>links.push([m,warm])};
  const materials=cityMaterials(ctx,false,stats);
  const first={material:materials.select(false)};
  materials.hidden(first);
  materials.hidden({material:materials.select(false)});
  assert.equal(stats.cityAtlas,'idle');
  assert.deepEqual(links,[[first,false]]);
  materials.dispose();
  materials.hidden(first);
  assert.equal(links.length,1);
}

// Behind the loading screen the pass over the whole scene links them, if it
// is still to come. It may be over, or never run at all.
{
  const {job,holder,calls,ctx}=setup({playable:false,linking:true});
  assert.equal(holder.children.length,1,'for the pass');
  assert.equal(calls.length,1,'and not left to it');
  assert.ok(calls[0].some(o=>o.isInstancedMesh),'the rooftops first show in flight');
  ctx.playable=true;
  for(let i=0;i<9;i++)job.update();
  assert.equal(calls.length,1);
  job.dispose();
}
{
  const {job,holder,calls,ctx}=setup({playable:false});
  assert.equal(holder.children.length,1);
  for(let i=0;i<9;i++)job.update();
  assert.equal(calls.length,0,'the lights may still change');
  ctx.linking=true;
  const normal=setup({playable:false});
  normal.ctx.linking=true;normal.ctx.playable=true;
  for(let i=0;i<9;i++)normal.job.update();
  assert.equal(normal.calls.length,0,'they were there for the pass');
  normal.job.dispose();
  ctx.linking=false;
  ctx.playable=true;
  for(let i=0;i<9;i++)job.update();
  assert.equal(calls.length,1,'caught up with once');
  job.dispose();job.update();
  assert.equal(calls.length,1);
}

// The loading screen does not wait for the first block to link them, and no
// file is read for that.
{
  const holder=new Group(),links=[],stats={};
  globalThis.fetch=async()=>assert.fail('nothing is downloaded');
  const ctx={playable:false,linking:true,quality:{id:'high',cityShadows:true,deviceClass:'software'},
    renderer:{isWebGLRenderer:true,capabilities:{maxTextureSize:8192},getContext:()=>({isContextLost:()=>false})},
    precompile:async group=>links.push(group)};
  const materials=cityMaterials(ctx,false,stats,holder);
  for(let i=0;i<5;i++)materials.warm();
  await new Promise(setImmediate);
  materials.warm();
  assert.equal(links.length,1);
  assert.equal(holder.getObjectByName('world-city-programs'),links[0]);
  assert.equal(stats.cityAtlas,'idle');
  assert.equal(links[0].children[0].material,materials.select(true));
  assert.equal(links[0].children[1].material,materials.select(false));
  materials.dispose();
  const flying=cityMaterials({...ctx,playable:true},false,{},holder);
  flying.warm();
  await new Promise(setImmediate);
  assert.equal(links.length,1,'in flight only what is seen');
  flying.dispose();
  // The city asks from its first step, but not under a native region.
  for(const visible of [false,true]) {
    const group=new Group();
    group.visible=visible;links.length=0;
    const city=gameCity(group,{fwd:(lon,lat)=>[lon,lat],inv:(x,n)=>({lon:x,lat:n})},()=>0,()=>false,false,{},{},ctx);
    city.update({lat:48.7,lon:2.4,altitudeM:90},.016);
    await new Promise(setImmediate);
    assert.equal(links.length,+visible);
    city.dispose();
  }
}

// A block that is there before the card's encoder was tested keeps the plain
// preview on the walls until the atlas comes: both layouts are linked then,
// else only the one of the atlas. A phone's encoder can be given up at first
// and answer for the atlas after all. Whatever is on the walls, with the light
// of the hour in its shader, was linked before.
{
  const swaps={
    'gpu-bc.js':'export const textureEncoder=()=>globalThis.__city.encoder();',
    'city_material.js':'export const createCityMaterial=(...a)=>globalThis.__city.atlas(...a);',
  };
  const hooks=registerHooks({resolve(name,context,next){
    const code=swaps[name.split('/').pop()];
    if(!code||!context.parentURL?.includes('/city-materials.js'))return next(name,context);
    return {url:'data:text/javascript,'+encodeURIComponent(`export * from '${next(name,context).url}';`+code),shortCircuit:true};
  }});
  const {cityMaterials:packing}=await import('../src/maps/world/city-materials.js?packing');
  hooks.deregister();
  const settle=async()=>{for(let i=0;i<4;i++)await new Promise(setImmediate);};
  const key=m=>[m.customProgramCacheKey(),m.side,m.alphaTest,JSON.stringify(m.defines),!!m.defines?.CITY_PACKED].join();
  const bc={family:'bc'};
  const hours=[[false,{}],[false,{daylight:{}}],[false,{nightK:.4}],[true,{}],[true,{nightK:.6}]];
  for(const [night,hour] of hours) for(const way of ['first','block','given up','both wait','waiting on','plain atlas']) {
    const links=[],answers=[],holder=new Group();
    globalThis.__city={
      encoder:()=>new Promise(resolve=>answers.push(resolve)),
      atlas:async(r,url,a,k,encoder,state)=>({...cityMaterialLayers(cityPreview(state,!!encoder).textures,state,!!encoder),meta:{cell:128}}),
    };
    const ctx={...hour,playable:false,linking:true,quality:{id:'high',deviceClass:'desktop'},
      renderer:{isWebGLRenderer:true,capabilities:{maxTextureSize:8192},getContext:()=>({isContextLost:()=>false})},
      precompile:async group=>links.push(...group.children.map(o=>[!!o.isInstancedMesh,key(o.material)].join()))};
    const materials=packing(ctx,night,{},holder),name=[way,night,JSON.stringify(hour)].join(' ');
    const walls=()=>{
      for(const mesh of [[false,key(materials.select(true))],[true,key(materials.select(true))],[false,key(materials.select(false))]])
        assert.ok(links.includes(mesh.join()),name+': '+mesh+' is drawn without having been linked');
    };
    if(way==='block')materials.select(false);
    materials.warm();
    if(way==='both wait') {
      const loaded=materials.load();
      answers[1](bc);await settle();
      answers[0](null);await settle();await loaded;
      assert.ok(links.every(l=>l.endsWith('true')),name+': the given up answer came last and is not used');
    } else if(way==='waiting on') {
      const loaded=materials.load();
      answers[0](null);await settle();
      walls(); // the flight may begin before the block has its answer
      answers[1](bc);await settle();await loaded;
    } else if(way==='plain atlas') {
      answers[0](null);await settle();
      // The small atlas did not come: the tiny one is up until the retry.
      const {atlas}=globalThis.__city;
      globalThis.__city.atlas=async(r,url,...rest)=>{
        if(url.includes('atlas_256'))throw new TypeError('Failed to fetch');
        return atlas(r,url,...rest);
      };
      const loaded=materials.load();
      answers[1](null);await settle();await loaded;
      walls();
      assert.ok(!materials.select(true).defines?.CITY_PACKED,name);
      globalThis.__city.atlas=atlas;
      const now=performance.now;
      performance.now=()=>now.call(performance)+1e6;
      const again=materials.load();
      performance.now=now;
      answers[2](bc);await settle();await again;
    } else {
      answers[0](way==='given up'?null:bc);await settle();
      walls();
      const loaded=materials.load();
      answers[1](bc);await settle();await loaded;
    }
    assert.ok(materials.select(true).defines.CITY_PACKED,name);
    walls();
    assert.equal(new Set(links).size,way==='first'||way==='both wait'?3:6,name);
    assert.equal(holder.children.length,1,name);
    materials.dispose();
    assert.equal(holder.children.length,0,name);
  }
  delete globalThis.__city;
}

// three's own code says which program a mesh gets: whatever a near tile draws,
// with the preview still up or with the atlas, has a stand-in with the same.
{
  const lights=Object.fromEntries(['sun','directional','point','spot','spotLightMap','rectArea','hemi',
    'sunShadowMap','directionalShadowMap','pointShadowMap','spotShadowMap'].map(k=>[k,[]]));
  Object.assign(lights,{numSpotLightShadowsWithMaps:0,numLightProbes:0});
  const scene=new THREE.Scene();
  const three=WebGLPrograms({getRenderTarget:()=>null,state:{buffers:{depth:{getReversed:()=>false}}},
    outputColorSpace:THREE.SRGBColorSpace,toneMapping:THREE.ACESFilmicToneMapping,shadowMap:{enabled:true,type:0}},
    {get:()=>null},{has:()=>false},{precision:'highp',getMaxPrecision:p=>p},{},{numPlanes:0,numIntersection:0});
  const key=mesh=>three.getProgramCacheKey(three.getParameters(mesh.material,lights,[],scene,mesh,[]));
  for(const night of [false,true]) {
    const state={nightWin:night,litSpread:true,winGain:1.38,streetBounce:night};
    const shown=cityPreview(state,false),atlas=cityMaterialLayers(shown.textures,state,true);
    assert.notEqual(shown.material.customProgramCacheKey(),atlas.material.customProgramCacheKey());
    const holder=new Group(),ctx={playable:false,linking:false,quality:{id:'high',cityShadows:true,deviceClass:'desktop'},
      renderer:{isWebGLRenderer:true,capabilities:{maxTextureSize:8192},getContext:()=>({isContextLost:()=>false})},precompile(){}};
    const job=cityPrograms(ctx,holder,atlas,night,shown),linked=new Set(),shadows=new Set(depthStandIns(holder).map(key));
    holder.traverse(o=>{if(o.isMesh)linked.add(key(o));});
    assert.equal(linked.size,6);
    for(const {material,materialFar} of [shown,atlas]) {
      const distant=new THREE.Mesh(new THREE.BoxGeometry(),materialFar);
      distant.receiveShadow=true;
      assert.ok(linked.has(key(distant)),'the skyline would link its program in flight');
      const roofs=gameRoofs({}),wall=new THREE.Mesh(new THREE.BoxGeometry(),material);
      wall.castShadow=!night;wall.receiveShadow=true;
      const entry={source:{roofs:new Float32Array([0,1,2,9,0,2,2,1])},near:true,mesh:wall,levels:[0],hidden:new Set(),cameraX:0,cameraZ:0,nextRoof:0};
      assert.equal(roofs.update(entry,1,null,10,1,1),1);
      for(const mesh of [wall,entry.roof]) {
        assert.ok(linked.has(key(mesh)),(mesh.name||'a wall')+' would link its program in flight');
        for(const caster of depthStandIns(mesh))assert.ok(shadows.has(key(caster)),'and its shadow');
      }
      roofs.remove(entry);roofs.dispose();
    }
    job.dispose();
  }
}
console.log('PASS the city has its programs before the first roof is seen');

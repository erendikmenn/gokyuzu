import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Group } from 'three';
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js';
import { depthStandIns } from '../src/core/shadow-programs.js';
import { vectors, road, tile } from './world-bridge-fixtures.mjs';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const grid=freeGrid({lat:tile.lat,lon:.010986328});
const plan=bridgeGeometry(vectors([[road,[[1400,2048],[2696,2048]]]]),tile);
for(const mode of ['hidden','closed','startup','node','miss']) {
  const holder=new Group(),stats={},quality={id:'low'};
  const links=[];
  holder.visible=false;
  const ctx={quality,playable:mode!=='startup',renderer:{isWebGLRenderer:mode!=='node'},
    precompile(obj,upload){
      links.push([obj,upload,obj.visible]);
      if(mode==='miss')throw Error('closing');
      return Promise.reject(new Error('link cancelled'));
    }};
  const bridges=gameBridges(holder,grid,()=>0,stats,{},ctx);
  const closed=mode==='closed';
  if(closed)bridges.dispose();
  bridges.install(tile,null);
  assert.equal(links.length,0);
  bridges.install(tile,plan);
  bridges.install(tile,plan);
  if(mode==='hidden'||mode==='miss'){
    assert.equal(links.length,1);
    const [[mesh,upload,visible]]=links;
    assert.equal(mesh,holder.children[0]);
    assert.equal(upload,false);
    assert.equal(visible,false);
    assert.equal(mesh.geometry.attributes.color.itemSize,4);
    assert.equal(mesh.material.customProgramCacheKey(),'world-bridge-street-v3');
  }else assert.equal(links.length,0);
  bridges.dispose();
  assert.equal(holder.children.length,0);
  assert.equal(stats.bridgeBufferBytes,0);
}

// The loading screen links what is in the scene once. The first plan can come
// before that, or after it, or in flight: three's own code says whether the
// bridges then get a program which was there.
{
  const lights=Object.fromEntries(['sun','directional','point','spot','spotLightMap','rectArea','hemi',
    'sunShadowMap','directionalShadowMap','pointShadowMap','spotShadowMap'].map(k=>[k,[]]));
  Object.assign(lights,{numSpotLightShadowsWithMaps:0,numLightProbes:0});
  const scene=new THREE.Scene();
  const three=WebGLPrograms({getRenderTarget:()=>null,state:{buffers:{depth:{getReversed:()=>false}}},
    outputColorSpace:THREE.SRGBColorSpace,toneMapping:THREE.ACESFilmicToneMapping,shadowMap:{enabled:true,type:0}},
    {get:()=>null},{has:()=>false},{precision:'highp',getMaxPrecision:p=>p},{},{numPlanes:0,numIntersection:0});
  const key=mesh=>three.getProgramCacheKey(three.getParameters(mesh.material,lights,[],scene,mesh,[]));
  for(const u of [{},{uTwilightSun:{value:new THREE.Vector4()}}]) for(const when of ['before','after','flight','never']) {
    const holder=new Group(),stats={},freed=new Set();
    const ctx={quality:{id:'high'},playable:false,renderer:{isWebGLRenderer:true},precompile:async()=>{}};
    const bridges=gameBridges(holder,grid,()=>0,stats,u,ctx);
    const [sample]=holder.children;
    assert.equal(holder.children.length,1);
    assert.equal(sample.visible,false);
    assert.equal(stats.bridgeBufferBytes,0,'the buffers wait for a plan');
    for(const o of [sample.geometry,sample.material])o.addEventListener('dispose',()=>freed.add(o));
    if(when==='before')bridges.install(tile,plan);
    const linked=holder.children.map(key);
    assert.equal(depthStandIns(holder).length,0);
    ctx.playable=when==='flight';
    if(when!=='never')bridges.install(tile,plan);
    if(when!=='never') {
      const [mesh]=holder.children;
      assert.equal(holder.children.length,1,'the sample has gone');
      assert.equal(mesh.name,'world-bridges');
      assert.ok(linked.includes(key(mesh)),when+': the bridges would link their program in flight');
      assert.equal(depthStandIns(mesh).length,0);
      assert.ok(!freed.has(mesh.material),'else its program goes as well');
    }
    bridges.dispose();
    assert.equal(holder.children.length,0);
    assert.ok(freed.has(sample.geometry)&&freed.has(sample.material));
  }
  // A map that opens in flight has no loading screen to link it.
  const holder=new Group();
  gameBridges(holder,grid,()=>0,{},{},{quality:{id:'high'},playable:true,renderer:{isWebGLRenderer:true}}).dispose();
  assert.equal(holder.children.length,0);
}

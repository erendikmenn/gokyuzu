import assert from 'node:assert/strict';
import * as T from 'three';
import { createCityTrees } from '../src/world-sf/city_trees.js';

// Keep this independent of staging URLs and GLTF availability. The native
// collector sees a known species and two records in a projected TRE1 page.
const originalFetch=globalThis.fetch;
const meta={species:['broadleaf'],refHeight:{broadleaf:12},tiles:[],size:2000};
globalThis.fetch=async url=>new Response(JSON.stringify(String(url).includes('trees.json')?meta:{}));
const model=async path=>{
  const scene=new T.Group();
  const mesh=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial());
  mesh.name='broadleaf_lod'+(path.endsWith('near.glb')?'0':'1');
  scene.add(mesh);
  return {scene};
};
let layer;
try {
  const buffer=new ArrayBuffer(40),d=new DataView(buffer);
  d.setUint32(12,2,true);
  for(let i=0;i<2;i++) {
    const off=16+12*i;
    d.setFloat32(off,4+20*i,true);d.setFloat32(off+4,8,true);
    d.setUint8(off+8,0);d.setUint8(off+9,48);d.setUint8(off+10,i*12);d.setUint8(off+11,127);
  }
  const source={buffer,x:10,z:-20,a:1,b:.25,k:.5,d:1};
  const requested=new Map([[5,source]]);
  const treeTiles={nearby:()=>requested,excluded:(x,z)=>x>30,version:0};
  layer=await createCityTrees({
    renderer:{},quality:{deviceClass:'software'},assets:'assets/sf/',indexUrl:'assets/sf/city/trees/trees.json',
    loader:{gltf:{},loadGLTF:model},packs:{city:{trees:{lod1:'far.glb',lod0:'near.glb'}}},
    treeTiles,getH:()=>7,treeOptions:{r0:5,frameBudgetMs:10},
  });
  const camera=new T.PerspectiveCamera(60,1,1,4000);
  camera.position.set(0,220,250);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  const update=()=>{for(let i=0;i<5;i++)layer.update(.1,camera);};
  update();
  assert.equal(layer.stats.instances,1,'the excluded tree is absent');
  const mesh=layer.object.children.find(v=>v.count);
  const m=new T.Matrix4(),p=new T.Vector3();
  mesh.getMatrixAt(0,m);p.setFromMatrixPosition(m);
  assert.ok(p.distanceTo(new T.Vector3(18,6.85,-11))<1e-5);
  // A retained slot can have a new local chart while keeping the very
  // same world positions and transport buffer.
  requested.set(5,{...source,x:-15});treeTiles.version++;update();
  assert.equal(layer.stats.instances,2);
  requested.clear();treeTiles.version++;update();
  assert.equal(layer.stats.tiles,0);assert.equal(layer.stats.instances,0);
  let releases=0;
  mesh.geometry.addEventListener('dispose',()=>releases++);
  layer.disposeStream();assert.equal(releases,1);
} finally {
  layer?.disposeStream();globalThis.fetch=originalFetch;
}
console.log('PASS native tree source projection, exclusions, replacement, eviction and resource ownership');

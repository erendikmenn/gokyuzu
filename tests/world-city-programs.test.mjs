import assert from 'node:assert/strict';
import { Group, MeshStandardMaterial } from 'three';
import { cityMaterials } from '../src/maps/world/city-materials.js';
import { cityPrograms } from '../src/maps/world/city-programs.js';

function setup({playable=true,id='high',width=8192,soft=false,lost=false,night=false}={}) {
  const holder=new Group(),material=new MeshStandardMaterial(),calls=[];
  let disposed=0;
  material.addEventListener('dispose',()=>disposed++);
  const ctx={playable,quality:{id,cityShadows:true,deviceClass:soft?'software':'desktop'},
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

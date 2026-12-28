import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, InstancedMesh, BoxGeometry, MeshBasicMaterial } from 'three';
import { linkArrivalTerrain } from '../src/maps/world/arrival-programs.js';

function arrival(options={}) {
  const calls=[],ctx={renderer:{isWebGLRenderer:true},playable:true,
    precompile(o,soon){calls.push({children:o.children.map(m=>m.name),soon});},...options};
  let wanted=true,ready,fail;
  const terrain={object:new Group(),ready:new Promise((yes,no)=>{ready=yes;fail=no;})};
  const batch=name=>Object.assign(new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),1),{name});
  const first=()=>terrain.object.add(batch('full'),batch('half'));
  return {calls,ctx,first,ready,fail,terrain,leave:()=>{wanted=false;},
    start:()=>linkArrivalTerrain(terrain,ctx,()=>wanted)};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('First selected terrain links while the cold airport downloads and requests no textures',async()=>{
  for(const selected of [false,true]) {
    const {start,first,terrain,calls,ready}=arrival();
    if(selected)first();
    start();
    if(!selected)first();
    await flush();
    assert.deepEqual(calls,[{children:['full','half'],soon:false}]);
    first();
    ready();
    await flush();
    assert.equal(calls.length,1);
    assert.equal(terrain.object.children.length,4);
  }
});

test('An ordinary tile is enough without instancing, and an empty batch can wait for readiness',async()=>{
  for(const withTile of [true,false]) {
    const {start,terrain,calls,ready}=arrival();
    start();
    terrain.object.add(new Mesh());
    await flush();
    assert.equal(calls.length,0);
    if(withTile)terrain.object.add(Object.assign(new Mesh(),{userData:{node:{}}}));
    await flush();
    assert.equal(calls.length,Number(withTile));
    ready();
    await flush();
    assert.equal(calls.length,1);
  }
});

test('No extra links on a native spawn, another renderer, cancelled assembly or disposed scene',async()=>{
  for(const opts of [{playable:false},{renderer:{}},{closed:true},{leave:true}]) {
    const {start,first,leave,calls,ready}=arrival(opts);
    start();first();
    if(opts.leave)leave();
    ready();
    await flush();
    assert.equal(calls.length,0);
  }
  const rejected=arrival();
  rejected.start();
  rejected.fail(new Error('terrain'));
  await flush();
  rejected.first();
  await flush();
  assert.equal(rejected.calls.length,0);
});

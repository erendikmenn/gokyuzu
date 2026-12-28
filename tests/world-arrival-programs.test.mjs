import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, InstancedMesh, BoxGeometry, MeshBasicMaterial } from 'three';
import { arrivalField, arrivalOrder, arrivalUpload, linkArrivalTerrain } from '../src/maps/world/arrival-programs.js';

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

test('First in-flight airport honours the field order, GPU budget and cancellation',async()=>{
  for(const gpuBudgetMB of [900,1699,1700,3000]) {
    const issued=[];
    const ctx=arrival({quality:{gpuBudgetMB},precompile(object,soon) {
      issued.push({object,soon});
      if(object==='paint')throw Error('one failed shader');
    }}).ctx;
    let wanted=true,ticks=0;
    const link=arrivalField(ctx,()=>wanted);
    await link(['pavement','paint','lights','fence'],async()=>{
      ticks++;
      assert.equal(issued.length,ticks);
      if(ticks===3)wanted=false;
    });
    assert.deepEqual(issued.map(k=>k.object),['pavement','paint','lights']);
    if(gpuBudgetMB>=1700) {
      assert.ok(issued[0].soon.stopped);
      for(const e of issued)assert.equal(e.soon,issued[0].soon);
    } else for(const e of issued)assert.equal(e.soon,false);
  }
  for(const opts of [{playable:false},{renderer:{}},{precompile:null}]) {
    assert.equal(arrivalField(arrival(opts).ctx,()=>true),null);
  }
});

test('A stalled driver releases the runway and finishes only the partial texture',async t=>{
  let done,late,job,finished=0,issued=0;
  const deadline=new Promise(resolve=>{done=resolve;});
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{assert.equal(ms,450);done(fn);});
  const pending=new Promise(resolve=>{late=resolve;});
  const ctx=arrival({quality:{gpuBudgetMB:2200},precompile(o,token) {
    issued++;job=token;
    job.upload={finish(){finished++;}};
    return pending;
  }}).ctx;
  const link=arrivalField(ctx,()=>true);
  const running=link(['pavement','lights'],()=>pending);
  const expire=await deadline;
  expire();
  await running;
  assert.equal(job.stopped,true);
  assert.equal(job.upload,null);
  assert.equal(finished,1);
  late();
  await flush();
  assert.equal(issued,1);
});

test('City uploads link all shared-material variants only on their 1px target, then release it before yielding',async()=>{
  const ctx={playable:true},target={},previous={},shared={},meshA={},meshB={};
  const scene={overrideMaterial:shared};
  const list=[{material:meshA},{material:meshB},{material:meshB}];
  let current=previous,pass=0,last;
  const seen=[];
  const variants=['plain','batch'].map(name=>({program:{},isReady:()=>true,getUniforms(){
    assert.equal(current,previous);
    seen.push(name);
  }}));
  ctx.renderer={isWebGLRenderer:true,extensions:{has:()=>true},getContext:()=>({isContextLost:()=>false}),
    getRenderTarget:()=>current,setRenderTarget:t=>{current=t;},
    properties:{get:m=>{assert.equal(m,shared);return {currentProgram:last};}},
    compile(mesh,camera,g){
      assert.equal(current,target);
      assert.equal(g,scene);
      assert.equal(mesh.material,shared);
      last=variants[Math.min(pass++,1)];
    }};
  const load=arrivalUpload(ctx,()=>true);
  const linked=load({target,scene},list);
  assert.equal(current,previous);
  assert.deepEqual(list.map(m=>m.material),[meshA,meshB,meshB]);
  await linked;
  assert.deepEqual(seen,['plain','batch']);
  seen.length=0;
  const cancelled=load({target,scene},list);
  ctx.closed=true;
  await cancelled;
  assert.deepEqual(seen,[]);
  assert.equal(current,previous);
  ctx.closed=false;
  ctx.renderer.compile=()=>{throw Error('driver');};
  await load({target,scene},list);
  assert.equal(current,previous);
  assert.equal(list[0].material,meshA);
  assert.equal(arrivalUpload({...ctx,playable:false},()=>true),null);
  ctx.renderer.extensions.has=()=>false;
  assert.equal(arrivalUpload(ctx,()=>true),null);
});

test('The chosen Bay arrival precedes distant terminals without extra fields, also on a return',()=>{
  const order=Object.freeze(['KOAK','KNGZ','KSFO'].map(icao=>Object.freeze({icao})));
  for(const [route,expected] of [
    [[],['KOAK','KNGZ','KSFO']],
    [['XXXX'],['KOAK','KNGZ','KSFO']],
    [['LTFM','KSFO'],['KSFO','KOAK','KNGZ']],
    [['KSFO'],['KSFO','KOAK','KNGZ']],
    [['KSFO','LTFM'],['KSFO','KOAK','KNGZ']],
    [['KSFO','KOAK'],['KOAK','KNGZ','KSFO']],
    [['KSFO','KNGZ'],['KNGZ','KOAK','KSFO']],
  ]) {
    const actual=arrivalOrder(order,route.map(icao=>({icao})));
    assert.deepEqual(actual.map(f=>f.icao),expected);
    assert.equal(new Set(actual).size,order.length);
    assert.ok(actual.every(a=>order.includes(a)));
    if(expected[0]==='KOAK')assert.equal(actual,order);
  }
  assert.equal(arrivalOrder(order),order);
});

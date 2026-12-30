// Simulate the actual versioned loader, including its 3-attempt retry
// policy. A single long flight may lose and regain its connection.
import assert from 'node:assert/strict';
import {cityMaterials} from '../src/maps/world/city-materials.js';

const restore=[];
function replace(k,value) {
  const saved=Object.getOwnPropertyDescriptor(globalThis,k);
  Object.defineProperty(globalThis,k,{value,configurable:true});
  restore.push(()=>saved?Object.defineProperty(globalThis,k,saved):delete globalThis[k]);
}

try {
  let now=0;
  replace('performance',{now:()=>now});
  replace('navigator',{onLine:true});
  replace('setTimeout',(callback,ms)=>{now+=ms;queueMicrotask(callback);});
  replace('createImageBitmap',async()=>({width:2,height:2,close(){}}));
  replace('OffscreenCanvas',class {
    getContext(){return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray(16)};}};}
  });
  const meta={size:2,grid:1,cell:2,layers:[{}],images:{albedo:'a',mat:'m',nrm:'n'}};
  for(const [base,tiny] of [[503,503],[503,200],[404,503],[404,404]]) {
    const stats={},calls=[0,0];
    let restored=false;
    replace('fetch',async url=>{
      const path=String(url);
      if(path.endsWith('build.json'))return Response.json({});
      if(!path.endsWith('atlas.json'))return new Response(new Uint8Array(16));
      const small=path.includes('atlas_128');
      calls[+small]++;
      const status=restored?200:small?tiny:base;
      return status===200?Response.json({...meta,cell:small?1:2}):new Response(null,{status});
    });
    const c=cityMaterials({quality:{deviceClass:'software'},renderer:{},playable:true},false,stats);
    const pending=c.load();
    await pending;
    const initial=c.select(true);
    assert.ok(initial.visible);
    assert.equal(stats.cityAtlas,tiny===200?'sf-1':'offline');
    const expected=[base===503?3:1,tiny===503?3:1];
    assert.deepEqual(calls,expected);
    restored=true;
    for(let i=0;i<150;i++)assert.equal(c.load(),pending);
    navigator.onLine=false;
    now+=100000;
    assert.equal(c.load(),pending);
    assert.deepEqual(calls,expected);
    let disposed=0;
    initial.addEventListener('dispose',()=>disposed++);
    navigator.onLine=true;
    const resumed=c.load();
    assert.equal(c.load(),resumed);
    assert.equal(c.select(true),initial,'no gap while the connection recovers');
    await resumed;
    assert.equal(disposed,0,'the last rendered frame may still use this atlas');
    if(base===404&&tiny===404) {
      assert.equal(resumed,pending,'permanent failures must not restart');
      assert.equal(stats.cityAtlas,'offline');
    } else {
      assert.notEqual(resumed,pending);
      assert.notEqual(c.select(true),initial);
      assert.equal(stats.cityAtlas,base===404?'sf-1':'sf-2');
      expected[base===404?1:0]++;
    }
    assert.equal(disposed,tiny===200?1:0,'release the fallback only after replacement');
    assert.deepEqual(calls,expected);
    now+=100000;
    assert.equal(c.load(),resumed);
    c.dispose();
    assert.equal(disposed,1);
    assert.equal(c.load(),undefined);
  }
} finally {
  for(const entry of restore.reverse())entry();
}
console.log('PASS temporary loss, offline hold, full-size recovery, permanent misses and shared atlas disposal');

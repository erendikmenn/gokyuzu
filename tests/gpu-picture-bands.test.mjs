import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { uploadPicture } from '../src/core/gpu-bc.js';

function harness(t,{abortAt,failAt,wrapS}={}) {
  const events=[],controller=new AbortController(),{signal}=controller;
  const texture={},image={width:4096,height:2048,close(){events.push('image closed');}};
  let active,disposed=0;
  const gl={
    texSubImage2D(target,level,x,y,w,h,format,type,band) {
      assert.deepEqual([x,y,w,h],[0,band.y,4096,128]);
      assert.ok(!signal.aborted);
      if(failAt===y)throw Error('transfer failed');
      events.push(y);
    },
    generateMipmap(){events.push('complete');},
  };
  const renderer={
    getContext:()=>gl,
    properties:{get(t){assert.equal(t,active);return {__webglTexture:texture};}},
    state:{activeTexture(){},pixelStorei(){},bindTexture(type,t){assert.equal(t,texture);}},
    initTexture(t) {
      active=t;
      t.addEventListener('dispose',()=>disposed++);
      assert.equal(t.wrapS,wrapS??T.ClampToEdgeWrapping);
      assert.equal(t.wrapT,T.ClampToEdgeWrapping);
      assert.equal(t.source.dataReady,false);
      assert.equal(t.colorSpace,T.SRGBColorSpace);
      events.push('allocated');
    },
  };
  const old=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  t.after(()=>old?Object.defineProperty(globalThis,'createImageBitmap',old):delete globalThis.createImageBitmap);
  globalThis.createImageBitmap=async (source,x,y,w,h)=>{
    assert.equal(source,image);
    if(abortAt===y)controller.abort();
    return {y,height:h,close(){events.push('closed '+y);}};
  };
  if(abortAt==='start')controller.abort();
  return {
    run:()=>uploadPicture(renderer,image,{colorSpace:T.SRGBColorSpace},true,{signal,wrapS}),
    events,disposed:()=>disposed,
  };
}

test('An equirectangular picture wraps in longitude from allocation through the last band',async t=>{
  const q=harness(t,{wrapS:T.RepeatWrapping});
  const texture=await q.run();
  assert.deepEqual(q.events.filter(Number.isInteger),Array.from({length:16},(_,i)=>128*i));
  assert.equal(q.events.filter(v=>String(v).startsWith('closed ')).length,16);
  assert.deepEqual(q.events.slice(-2),['complete','image closed']);
  assert.equal(q.disposed(),0);
  assert.deepEqual(texture.image,{width:4096,height:2048});
  assert.equal(texture.wrapS,T.RepeatWrapping);
  texture.dispose();
  assert.equal(q.disposed(),1);
});
test('Cancellation before allocation does not leave a bitmap open',async t=>{
  const q=harness(t,{abortAt:'start'});
  await assert.rejects(q.run(),{name:'AbortError'});
  assert.deepEqual(q.events,['image closed']);
});
test('A crop finishing after cancellation cannot upload into the next scene',async t=>{
  const q=harness(t,{abortAt:128});
  await assert.rejects(q.run(),{name:'AbortError'});
  assert.deepEqual(q.events,['allocated',0,'closed 0','closed 128','image closed']);
  assert.equal(q.disposed(),1);
});
test('A failed driver write releases both pictures and the incomplete texture',async t=>{
  const q=harness(t,{failAt:0});
  await assert.rejects(q.run(),/transfer failed/);
  assert.deepEqual(q.events,['allocated','closed 0','image closed']);
  assert.equal(q.disposed(),1);
});

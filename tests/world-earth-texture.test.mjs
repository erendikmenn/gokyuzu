import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {earthCoverage} from '../src/maps/world/earth-texture.js';

let session=0;
function harness(t,initial=200) {
  let now=0,closed=0,uploaded=0,mips=0,writes=0,disposed=0;
  const abort=new AbortController(),requests=[],stats={},state={code:initial,online:true};
  function replace(name,value) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
  replace('irtifaEarth','memory:overview-'+(++session));
  replace('navigator',{userAgent:'test',get onLine(){return state.online;}});
  replace('performance',{now:()=>now});
  replace('setTimeout',(callback,ms)=>{now+=ms;queueMicrotask(callback);});
  replace('fetch',async (url,init)=>{
    if(String(url).endsWith('build.json'))return Response.json({});
    assert.equal(init.signal.aborted,false);
    requests.push(state.code);
    return state.code===200?new Response(new Uint8Array(14)):new Response(null,{status:state.code});
  });
  replace('createImageBitmap',async (input,options,x,width,height)=>{
    if(input instanceof Blob) {
      assert.equal(options.imageOrientation,'flipY');
      if(state.decode)await state.decode;
      return {width:4096,height:2048,close(){closed++;}};
    }
    assert.equal(input.width,4096);
    return {width,height,close(){closed++;}};
  });
  let page;
  const gl={
    texSubImage2D(target,level,x,y,width,height){
      assert.equal(page.uniform.value.name,'earth-overview-preview');
      assert.equal(width,4096);assert.equal(height,128);assert.equal(y,128*writes);
      writes++;
    },
    generateMipmap(){
      assert.equal(page.uniform.value.name,'earth-overview-preview');
      assert.equal(writes,16);mips++;
    },
  };
  const renderer={getContext:()=>gl,state:{activeTexture(){},bindTexture(){},pixelStorei(){}},
    properties:{get:()=>({})},
    initTexture(t){
      assert.equal(t.wrapS,T.RepeatWrapping);
      assert.equal(t.wrapT,T.ClampToEdgeWrapping);
      assert.equal(t.flipY,false);
      assert.equal(t.colorSpace,T.SRGBColorSpace);
      assert.equal(t.source.dataReady,false);
      uploaded++;
    }};
  page=earthCoverage(renderer,stats,abort.signal);
  const original=page.uniform.value;
  original.addEventListener('dispose',()=>disposed++);
  t.after(()=>{abort.abort();page.uniform.value.dispose();});
  return {abort,original,stats,state,requests,page,advance:()=>{now+=120000;},
    counts:()=>({closed,uploaded,mips,writes,disposed})};
}

test('First draw has a correctly oriented global coverage map before any network response',async t=>{
  const {original,page,counts,stats}=harness(t);
  assert.equal(original.wrapS,T.RepeatWrapping);
  assert.equal(original.wrapT,T.ClampToEdgeWrapping);
  assert.equal(original.colorSpace,T.SRGBColorSpace);
  assert.equal(original.flipY,false);
  const {data,width,height}=original.image;
  assert.equal(width,2*height);
  assert.equal(data.length,4*width*height);
  const sample=(lon,lat)=>{
    const x=Math.floor((lon+180)*width/360),y=Math.floor((90+lat)*height/180);
    return [...data.subarray(4*(x+y*width),4*(x+y*width)+3)];
  };
  for(const lon of [-179.9,179.9]) {
    const [red,,blue]=sample(lon,0);
    assert.ok(blue>red+40);
  }
  assert.ok(sample(0,-89.9).every(c=>c>205),'Antarctica is in the south');
  assert.ok(sample(0,89.9)[0]<160,'Arctic water is in the north');
  assert.ok(sample(32,24)[0]>200,'the Sahara is on land');
  assert.equal(stats.overview,'preview');
  const pending=page.load();
  for(let i=0;i<80;i++)assert.equal(page.load(),pending);
  await pending;
  assert.notEqual(page.uniform.value,original);
  assert.equal(page.uniform.value.wrapS,T.RepeatWrapping);
  assert.equal(page.uniform.value.wrapT,T.ClampToEdgeWrapping);
  assert.equal(stats.overview,'ready');
  assert.deepEqual(counts(),{closed:17,uploaded:1,mips:1,writes:16,disposed:1});
});
test('Exhaust a temporary outage, wait through disconnection and recover while flying',async t=>{
  const {original,page,state,requests,stats,advance,counts}=harness(t,503);
  const first=page.load();
  await first;
  assert.equal(stats.overviewRetry,true);
  assert.equal(page.uniform.value,original);
  assert.equal(page.load(),first);
  state.online=false;advance();
  assert.equal(page.load(),first);
  assert.deepEqual(requests,[503,503,503]);
  state.online=true;state.code=200;
  const retry=page.load();
  assert.notEqual(retry,first);assert.equal(page.load(),retry);
  await retry;
  advance();assert.equal(page.load(),retry);
  assert.equal(stats.overviewRetry,false);
  assert.equal(stats.overview,'ready');
  assert.deepEqual(requests,[503,503,503,200]);
  assert.equal(counts().disposed,1);
});
test('A permanent miss keeps the local globe and stops network requests',async t=>{
  const {original,page,requests,advance,stats}=harness(t,404);
  await page.load();
  for(let i=0;i<12;i++){advance();await page.load();}
  assert.equal(page.uniform.value,original);
  assert.equal(stats.overviewRetry,false);
  assert.deepEqual(requests,[404]);
});
test('Leaving the scene during decode retires the bitmap without GPU work',async t=>{
  const {page,original,state,abort,counts}=harness(t);
  let finish;
  state.decode=new Promise(resolve=>{finish=resolve;});
  const wait=page.load();
  await new Promise(resolve=>setImmediate(resolve));
  abort.abort();finish();
  await wait;
  assert.equal(page.uniform.value,original);
  assert.deepEqual(counts(),{closed:1,uploaded:0,mips:0,writes:0,disposed:0});
});

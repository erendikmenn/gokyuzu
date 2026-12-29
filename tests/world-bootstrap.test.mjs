// One short outage while opening World must not strand the pilot in the SF menu.
import assert from 'node:assert/strict';
import {loadWorldAssets} from '../src/maps/world/game-data.js';

const base=new URL('https://example.test/game/');
const query=new URLSearchParams();
const directory={'taxi/KSFO':['f'.repeat(24),0,256]};
const ok=()=>new Response(JSON.stringify(directory),{headers:{'X-Irtifa-Stream':'v1'}});
const dropped=()=>{throw new TypeError('Failed to fetch');};
const broken=()=>new Response(new ReadableStream({start(controller){controller.error(new TypeError('Connection reset'));}}));
const unavailable=()=>new Response('temporary',{status:502});
const original=globalThis.fetch;

async function check(first,second,waitFor,error){
  let calls=0;
  globalThis.fetch=async(url,options)=>{
    assert.equal(String(url),new URL('map.json',base).href);
    assert.equal(options.credentials,'omit');
    calls++;
    if(calls>2)throw Error('Unbounded directory retries');
    return calls===1 ? first() : second();
  };
  const load=loadWorldAssets(base,query);
  if(error)await assert.rejects(load,error);
  else {
    assert.ok(await load);
    assert.ok(globalThis.irtifaHasAsset('taxi/KSFO'));
  }
  assert.equal(calls,waitFor);
}

try{
  await check(ok,ok,1);
  for(const loss of [dropped,broken,unavailable])await check(loss,ok,2);
  await check(dropped,dropped,2,TypeError);
  await check(unavailable,unavailable,2,/World index unavailable/);
  for(const status of [400,401,403,404,429])await check(()=>new Response('',{status}),ok,1,/World index unavailable/);
  await check(()=>new Response('',{status:503,headers:{'Retry-After':'75'}}),ok,1,/World index unavailable/);
  await check(()=>new Response('{'),ok,1,SyntaxError);
  await check(()=>{throw new DOMException('Stopped','AbortError');},ok,1,{name:'AbortError'});
}finally{
  globalThis.fetch=original;
}
console.log('PASS World menu directory before headers, mid-body, 502, explicit denial, cancellation and malformed data');

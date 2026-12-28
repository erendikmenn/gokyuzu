import assert from 'node:assert/strict';
import {surveyBytes} from '../src/maps/world/survey-bytes.js';

const key='s2/4/1280/217.webp',calls=[];
const has=k=>!k.startsWith('v1/20/');
const source=surveyBytes((key,signal)=>new Promise((resolve,reject)=>{
  calls.push({key,signal,resolve,reject});
}),has);
const flush=()=>new Promise(setImmediate);
const bytes=n=>new Uint8Array([n,7,3]).buffer;
const a=new AbortController(),b=new AbortController();
const terrain=source(key,a.signal), hud=source(key), chart=source(key,b.signal);
await flush();
assert.equal(calls.length,1);
b.abort();
await assert.rejects(chart,{name:'AbortError'});
assert.ok(!calls[0].signal.aborted);
calls[0].resolve(bytes(42));
const got=await terrain;
structuredClone(got,{transfer:[got]});
assert.equal(got.byteLength,0);
assert.deepEqual(await hud,bytes(42));
new Uint8Array(await source(key))[0]=0;
assert.deepEqual(await source(key),bytes(42));
assert.deepEqual(source.stats,{requests:1,joined:2,hits:2,bytes:3});
a.abort();
assert.ok(!calls[0].signal.aborted);
await assert.rejects(source(key,a.signal),{name:'AbortError'});

const other='v1/1/209/53.webp';
const c=new AbortController(),d=new AbortController();
const old=source(other,c.signal), also=source(other,d.signal);
await flush();
c.abort();
assert.ok(!calls[1].signal.aborted);
d.abort();
assert.ok(calls[1].signal.aborted);
await Promise.all([assert.rejects(old,{name:'AbortError'}),assert.rejects(also,{name:'AbortError'})]);
// An old superseded request can resolve late. It must not replace
// the newer bytes or remove the newer pending entry.
const fresh=source(other);await flush();
calls[1].resolve(bytes(1));await flush();
const reader=source(other);await flush();
assert.equal(calls.length,3);
calls[2].resolve(bytes(2));assert.deepEqual(await fresh,bytes(2));assert.deepEqual(await reader,bytes(2));

const failed='s2/50/0/0.webp';
const attempt=source(failed);await flush();calls.at(-1).reject(Error('transient'));
await assert.rejects(attempt,/transient/);
const miss=source(failed);await flush();calls.at(-1).resolve(null);assert.equal(await miss,null);
const retry=source(failed);await flush();calls.at(-1).resolve(bytes(3));assert.deepEqual(await retry,bytes(3));
assert.equal(source.stats.requests,6);

let hits=0;
const large=surveyBytes(async()=>{hits++;return new ArrayBuffer(128*1024);},has);
for(const id of ['v1/20/111/222.webp','v1/dem/45/45.gz','osm/32-19','photo/paris.jpg']){
  await large(id);await large(id);
}
assert.equal(large.stats.bytes,0);assert.equal(hits,8);
for(let i=0;i<60;i++)await large('s2/4/'+i+'/0.webp');
assert.equal(large.stats.bytes,4*1024*1024);
await large('s2/4/59/0.webp');assert.equal(large.stats.hits,1);
await large('s2/4/0/0.webp');assert.equal(large.stats.requests,61);
const tiny=surveyBytes(async()=>bytes(2),has);
for(let i=0;i<80;i++)await tiny('s2/4/'+i+'/0.webp');
assert.equal(tiny.stats.bytes,40*3);
console.log('PASS chart + HUD + terrain image sharing, consumer cancellation, transfer, retry, live gateway and bounded memory');

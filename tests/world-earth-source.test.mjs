import test from 'node:test';
import assert from 'node:assert/strict';
import { earthFile } from '../src/maps/world/earth-source.js';

// No wall-clock assumptions. Hold the underlying response until both the
// terrain and the route chart have had a chance to attach or disconnect.
function server(t) {
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,{signal}={})=>{
    if(String(url).endsWith('build.json'))return Response.json({});
    return new Promise((resolve,reject)=>{
      calls.push({url,signal,reply:(status=200)=>resolve(new Response(new Uint8Array([1,2,3]),{status}))});
      const stop=()=>reject(signal.reason);
      if(signal.aborted)stop();
      else signal.addEventListener('abort',stop,{once:true});
    });
  });
  return calls;
}
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('A chart and a terrain upload own independent leases on one file',async t=>{
  const calls=server(t),closed=new AbortController();
  const a=earthFile('memory:shared',closed.signal),b=earthFile('memory:shared');
  await turn();
  assert.equal(calls.length,1);
  closed.abort();
  assert.equal(calls[0].signal.aborted,false);
  calls[0].reply();
  await assert.rejects(a,{name:'AbortError'});
  const body=await b;
  assert.equal(body.size,3);
  assert.equal(await earthFile('memory:shared'),body);
  assert.equal(calls.length,1);
});
test('The last reader cancels the transfer and the next scene can start again',async t=>{
  const calls=server(t),closed=new AbortController();
  const first=earthFile('memory:cancel',closed.signal);
  await turn();
  closed.abort();
  await assert.rejects(first,{name:'AbortError'});
  assert.equal(calls[0].signal.aborted,true);
  const next=earthFile('memory:cancel');
  await turn();
  assert.equal(calls.length,2);
  calls[1].reply();
  assert.equal((await next).size,3);
});
test('A failed earlier generation cannot clear a newer map',async t=>{
  const calls=server(t);
  const stale=earthFile('memory:old'),current=earthFile('memory:new');
  await turn();
  assert.equal(calls.length,2);
  calls[1].reply();
  const active=await current;
  calls[0].reply(404);
  await assert.rejects(stale,error=>error.status===404);
  assert.equal(await earthFile('memory:new'),active);
  assert.equal(calls.length,2);
});

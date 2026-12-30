import assert from 'node:assert/strict';
import {terrainInputs} from '../src/world-sf/terrain-inputs.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
for(const mode of ['success','early','late','wave404','index502','partly-used']){
  const c=new AbortController(),requests=[];
  let index=new ArrayBuffer(72),disposed=0;
  const image={close(){disposed++;}};
  const load=(url,{signal})=>new Promise((resolve,reject)=>requests.push({url,signal,resolve,reject}));
  const active=terrainInputs('assets/sf/',c.signal,load,load);
  assert.equal(requests.length,2);
  assert.ok(requests[0].url.endsWith('/assets/sf/terrain/index.bin'));
  assert.ok(requests[1].url.endsWith('/assets/sf/terrain/waves_lo.png'));
  for(const request of requests)assert.equal(request.signal,c.signal);
  if(mode==='early')c.abort();
  const missing=Object.assign(new Error(mode),{status:mode==='wave404'?404:502});
  if(mode==='wave404')requests[1].reject(missing);else requests[1].resolve(image);
  if(mode==='index502')requests[0].reject(missing);else requests[0].resolve(index);
  const inputs=await active;
  if(mode==='late')c.abort();
  if(c.signal.aborted){
    await assert.rejects(inputs.index(),{name:'AbortError'});
    await assert.rejects(inputs.waves(),{name:'AbortError'});
    assert.equal(index.byteLength,0);
    assert.equal(disposed,1);
  }else{
    if(mode==='index502')await assert.rejects(inputs.index(),missing);
    else {
      assert.equal(await inputs.index(),index);
      await assert.rejects(inputs.index(),/already consumed/);
    }
    if(mode==='wave404')await assert.rejects(inputs.waves(),missing);
    else if(mode!=='partly-used')assert.equal(await inputs.waves(),image);
    c.abort();
    await tick();
    assert.equal(index.byteLength,72,'claimed memory stays with the live quadtree');
    assert.equal(disposed,mode==='partly-used'?1:0);
  }
  assert.equal(requests.length,2,'no automatic rereads');
}
console.log('PASS parallel, single-use regional file handoff, 404, 502, cancellation and late release');

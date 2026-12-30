// Exercise byte-accurate streaming with transient upstream failures and a moving camera.
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {stageReader} from '../src/maps/world/stage-reader.js';
const id='/.cache/world-airports/manifest.json';
const key='af'.repeat(12);
const raw=gzipSync(JSON.stringify({tiles:[4,8]}));
const index={ [id]:[key,3,raw.length] };
const body=Buffer.concat([Buffer.alloc(3),raw,Buffer.alloc(5)]);
let calls=0,mode='range';
const stage=stageReader(index,new URL('https://example.test/path/'),async(url,opts)=>{
 calls++;
 assert.equal(url.href,'https://example.test/path/map/'+key+'.bin');
 assert.equal(opts.credentials,'omit');
 assert.equal(opts.headers.Range,'bytes=3-'+(raw.length+2));
 if(mode==='whole')return new Response(body);
 if(mode==='bad')return new Response(body,{status:206,headers:{'Content-Range':'bytes 1-5/50'}});
 if(mode==='short')return new Response(body.subarray(0,5));
 return new Response(raw,{status:206,headers:{'Content-Range':'bytes 3-'+(raw.length+2)+'/'+body.length}});
});
assert.equal(await stage.bytes('unlisted'),null);
assert.equal(stage.has('toString'),false);
await assert.rejects(stage.catalog('/example'));
assert.equal(calls,0);
for(mode of ['range','whole'])assert.deepEqual(await stage.catalog(id),{tiles:[4,8]});
for(mode of ['bad','short'])await assert.rejects(stage.bytes(id));
index[id][0]='../anything';
await assert.rejects(stage.bytes(id));
assert.equal(calls,4);
console.log('PASS staged range, whole-file, invalid, absent and truncated world data');

// EGLL–EDDF saw one HTTP 502 for a survey pack containing many nearby
// images. Replay just the failed range, never a full pack or its neighbour.
const survey={'coast':[key,3,raw.length], 'river':[key,0,3]};
// Airport search has its own retry action. Never stall that action or
// duplicate a request when the player types a different code.
{
  let tries=0;
  const reader=stageReader({[id]:survey.coast},'https://example.test/',async()=>{
    if(++tries===1)return new Response(null,{status:502});
    return new Response(body);
  });
  await assert.rejects(reader.catalog(id),/Map 502/);
  assert.equal(tries,1);
  assert.deepEqual(await reader.catalog(id),{tiles:[4,8]});
  assert.equal(tries,2);
}
for(const fault of [502,503,504,'disconnect','body']){
  let tries=0;
  const controller=new AbortController();
  const reader=stageReader(survey,'https://example.test/',async(url,opts)=>{
    assert.equal(url.pathname,'/map/'+key+'.bin');
    assert.equal(opts.headers.Range,'bytes=3-'+(raw.length+2));
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.signal,controller.signal);
    if(++tries===1){
      if(fault==='disconnect')throw new TypeError('network');
      if(fault==='body')return new Response(new ReadableStream({
        start(c){c.error(new TypeError('connection reset'));}
      }));
      return new Response('gateway',{status:fault});
    }
    return new Response(raw,{status:206,headers:{'Content-Range':'bytes 3-'+(raw.length+2)+'/'+body.length}});
  });
  assert.deepEqual(Buffer.from(await reader.bytes('coast',controller.signal)),raw);
  assert.equal(tries,2);
}
for(const [status,headers,expected] of [
  [502,{},2],[503,{'Retry-After':'60'},1],[403,{},1],[404,{},1],[416,{},1],[429,{},1]
]){
  let tries=0;
  const reader=stageReader(survey,'https://example.test/',async()=>{
    tries++;
    return new Response(null,{status,headers});
  });
  await assert.rejects(reader.bytes('coast'),new RegExp('Map '+status));
  assert.equal(tries,expected);
}
{
  const controller=new AbortController();
  let tries=0;
  const reader=stageReader(survey,'https://example.test/',async()=>{
    tries++;
    setTimeout(()=>controller.abort(),5);
    return new Response(null,{status:502});
  });
  await assert.rejects(reader.bytes('coast',controller.signal),{name:'AbortError'});
  await assert.rejects(reader.bytes('coast',controller.signal),{name:'AbortError'});
  assert.equal(tries,1);
}
console.log('PASS bounded map retry, correct range, access errors, retry-after and abort during backoff');

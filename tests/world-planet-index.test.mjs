// Exercise the staged planet directory, shared ranges and live surface queue together.
import { streamTiles } from '../src/maps/world/surface-stream.js';
import { readFileSync } from 'node:fs';
import { nativeCities,nativeVector } from '../src/maps/world/native-areas.js';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { planetId, readPlanet } from '../src/maps/world/planet-index.js';
import { stageReader } from '../src/maps/world/stage-reader.js';

// Independent values from PMTiles zxy_to_tileid, including both sides
// of the date line and cells missing from two airport overflight tests.
for(const [x,y,key] of [[0,0,0],[0,16383,89478485],[16383,0,268435455],
  [16383,16383,178956970],[4822,6163,48650425],[8303,5634,227983089],
  [8192,8192,134217728],[14726,12321,183232189],[0,5432,61932864]]){
  assert.equal(planetId('osm/'+x+'-'+y),key);
}
for(const bad of ['1-2','osm/1-02','osm/0-16384','osm/-1-5','osm/1-1?a','osm/0-0/','skyline52/0-0'])
  assert.equal(planetId(bad),-1);

const le=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const zip=(tag,...fields)=>gzipSync(Buffer.concat([Buffer.from(tag),...fields]));
const id=n=>Buffer.alloc(12,n);
const leaf=(start=0,count=3,size=2)=>zip('P53L',le(2),le(1),id(7),
  le(start),le(2),le(count),le(1),le(0),le(0),le(0),le(2),le(size),le(2));
const root=(...rows)=>zip('P53D',le(rows.length),...rows.flatMap(([i,a,b,size])=>[le(a),le(b),le(size),id(i)]));
const index=leaf(),top=root([8,0,6,index.length]);
for(const [id,box] of nativeCities) {
  const region=JSON.parse(readFileSync(new URL('../data/'+id+'/region.json',import.meta.url)));
  assert.deepEqual(box,region.bboxLonLat);
}
const all=await readPlanet(root([1,0,1<<28,100]),()=>{throw Error('Unexpected download');});
for(const id of ['osm/9494-6120','osm/9530-6153','osm/2614-6327','osm/2633-6345']){
  assert.ok(nativeVector(id));
  assert.equal(all.has(id),false,'native coverage is final before the first leaf is read');
  assert.equal(await all.bytes(id),null);
}
for(const id of ['osm/9493-6120','osm/9531-6153','osm/2614-6326','osm/2633-6346']){
  assert.equal(nativeVector(id),false);
  assert.ok(all.has(id));
}
const sample=Buffer.from('abcd');
const calls=[];
const request=async([hash,lo,size],signal)=>{
  calls.push([hash,lo,size]);
  const bytes=hash===id(8).toString('hex')?index:sample;
  assert.ok(!signal?.aborted);
  return Uint8Array.from(bytes.subarray(lo,lo+size)).buffer;
};
const p=await readPlanet(top,request);
assert.equal(p.count,1);
assert.equal(p.resident,0);
assert.ok(p.has('osm/0-0'));
assert.equal(p.has('osm/4822-6163'),false);
const off=new AbortController();
const one=p.bytes('osm/0-0',off.signal);
const two=p.bytes('osm/1-0');
off.abort();
await assert.rejects(one,{name:'AbortError'});
const text=bytes=>new TextDecoder().decode(bytes);
assert.equal(text(await two),'ab');
assert.equal(calls.length,2);
assert.equal(p.resident,1);
const again=await p.bytes('osm/0-0');
structuredClone(again,{transfer:[again]});
assert.equal(text(await p.bytes('osm/0-0')),'ab');
assert.equal(calls.length,2,'joined range remains valid after worker transfers');
assert.equal(p.has('osm/0-1'),false);
assert.equal(await p.bytes('osm/0-1'),null);
const missing=await readPlanet(top,async()=>{throw Error('test transient');});
await assert.rejects(missing.bytes('osm/0-0'));
assert.equal(missing.resident,0,'failure is retryable');
await assert.rejects(readPlanet(root([8,0,6,10],[9,5,12,10]),request));
await assert.rejects(readPlanet(root([8,0,268435457,20]),request));
await assert.rejects(readPlanet(gzipSync(Buffer.alloc(250000)),request));
for(const bad of [leaf(0,4),leaf(0,0),leaf(1,2),leaf(0,3,6000001),Buffer.from('bad')]){
  const failed=await readPlanet(top,async()=>bad);
  await assert.rejects(failed.bytes('osm/0-0'));
}

// A shared index page can serve dozens of neighbouring cells in one frame.
// Drive a virtual clock to verify a single, cancellable wait per failed page.
{
  const keys=new Map();
  for(let x=0;x<8;x++)for(let y=0;y<8;y++){
    const key='osm/'+x+'-'+y;
    keys.set(planetId(key),key);
  }
  const pages=Array.from({length:7},(_,i)=>leaf(i*6));
  const directory=root(...pages.map((v,i)=>[8+i,6*i,6*i+6,v.length]));
  const timers=new Map(),previous={setTimeout,clearTimeout,now:performance.now};
  let now=0,tries=0;
  const turn=()=>new Promise(resolve=>setImmediate(resolve));
  const advance=async delay=>{
    now+=delay;
    for(const [fn,until] of timers)if(now>=until){timers.delete(fn);fn();}
    await turn();
  };
  const index=await readPlanet(directory,async([hash,start,size],signal)=>{
    signal.throwIfAborted();
    const id=parseInt(hash.slice(0,2),16);
    if(id===8 && ++tries!==3)throw Error('link down');
    return id===7?sample.subarray(start,start+size):pages[id-8];
  });
  try{
    performance.now=()=>now;
    globalThis.setTimeout=(fn,ms)=>{timers.set(fn,now+ms);return fn;};
    globalThis.clearTimeout=fn=>timers.delete(fn);
    await assert.rejects(index.bytes(keys.get(0)),/link down/);
    const cancelled=new AbortController();
    const leaving=index.bytes(keys.get(0),cancelled.signal).catch(e=>e);
    const kept=assert.rejects(index.bytes(keys.get(1)),/link down/);
    await turn();
    cancelled.abort();
    assert.equal(tries,1,'new cells share the failed directory cooldown');
    assert.equal((await leaving).name,'AbortError');
    assert.equal(timers.size,1,'one reader keeps the wait alive');
    assert.equal(text(await index.bytes(keys.get(6))),'ab','other leaves remain independent');
    await advance(249);
    assert.equal(tries,1);
    await advance(1);
    await kept;
    assert.equal(tries,2);
    const last=new AbortController();
    const closing=index.bytes(keys.get(0),last.signal);
    await advance(200);
    last.abort();
    await assert.rejects(closing,{name:'AbortError'});
    assert.equal(timers.size,0,'last reader releases the timer');
    const reopened=index.bytes(keys.get(1));
    await turn();
    await advance(299);
    assert.equal(tries,2,'elapsed wait survives cancellation and reopening');
    await advance(1);
    assert.equal(text(await reopened),'ab');
    assert.equal(tries,3);
    for(let i=1;i<=6;i++)await index.bytes(keys.get(6*i));
    assert.equal(index.resident,6);
    await assert.rejects(index.bytes(keys.get(0)),/link down/);
    const fresh=assert.rejects(index.bytes(keys.get(1)),/link down/);
    await turn();
    await advance(250);
    assert.equal(tries,5,'successful retry reset the penalty even after eviction');
    await fresh;
    for(const wait of [500,1000,2000,4000,4000]){
      const before=tries;
      const retry=assert.rejects(index.bytes(keys.get(0)),/link down/);
      await advance(wait-1);
      assert.equal(tries,before);
      await advance(1);
      await retry;
      assert.equal(tries,before+1);
    }
    assert.equal(timers.size,0);
    await advance(60000);
    assert.equal(tries,10,'offline pages never retry on their own');

    // The stage reader must communicate a server deadline to both shared
    // directory pages and the common ocean ranges they resolve.
    const wall=Date.parse('Tue, 29 Dec 2026 08:00:00 GMT'),clock=Date.now;
    try{
      Date.now=()=>wall;
      for(const [status,header,wait,file,size=2] of [
        [503,'60',60000,8],
        [429,new Date(wall+32000).toUTCString(),32000,7],
        [429,'60',60000,7,9000],
        [503,'1.5',250,8],
        [429,'-1',250,7],
        [503,new Date(wall-60000).toUTCString(),250,7]
      ]){
        let reads=0;
        const page=leaf(0,3,size),dir=root([8,0,6,page.length]);
        const bytes=size===2?sample:Buffer.alloc(size,1);
        const reader=stageReader({planet53:[id(9).toString('hex'),0,dir.length],
            [keys.get(6)]:[id(12).toString('hex'),0,2]},
          new URL('https://example.test/map/'),async url=>{
            const k=parseInt(url.pathname.split('/').pop().slice(0,2),16);
            if(k===file && ++reads===1)
              return new Response(null,{status,headers:{'Retry-After':header}});
            return new Response(k===9?dir:k===8?page:k===7?bytes:sample);
          });
        await reader.openPlanet();
        await assert.rejects(reader.bytes(keys.get(0)),new RegExp('Map '+status));
        assert.equal(timers.size,0,'the server delay is passive');
        if(wait>250){
          // Fill all download slots with neighbours on cooldown. A healthy
          // street cell behind them must reach the GPU on the next frame.
          const plan=[0,1,2,6].map((n,slot)=>({key:keys.get(n),slot,n:1,score:0}));
          const installed=[], requests=[];
          const queue=streamTiles(async(t,signal)=>{
            const read=reader.bytes(t.key,signal);
            requests.push(read);
            const data=await read;
            return {data,close(){}};
          },t=>installed.push(t.key),()=>{});
          queue.plan(plan);
          await turn();
          queue.tick(.016);
          assert.deepEqual(installed,[keys.get(6)],'healthy cell reached the renderer during Retry-After');
          assert.equal(queue.stats.pending,0);
          assert.equal(timers.size,0);
          await advance(wait-1);
          queue.tick(120);   // a long simulated interval cannot expire a server deadline
          queue.plan(plan);
          await turn();
          assert.equal(reads,1);
          await assert.rejects(reader.bytes(keys.get(1)),{retryAfterMs:1});
          await advance(1);
          // A real worker decompresses the directory. Event-loop turns do
          // not measure its progress, especially on a busy Linux runner.
          requests.length=0;
          queue.plan(plan);
          assert.equal(requests.length,3,'all neighbours restart at expiry');
          await Promise.all(requests);
          await turn();
          for(let i=0;i<3;i++)queue.tick(.016);
          assert.equal(installed.length,4);
          assert.equal(reads,size===2?2:4,'large ranges are transferred separately after expiry');
          queue.dispose();
          continue;
        }
        const ctrl=new AbortController();
        const abort=reader.bytes(keys.get(1),ctrl.signal);
        await turn();
        assert.deepEqual([...timers.values()],[now+wait],header);
        ctrl.abort();
        await assert.rejects(abort,{name:'AbortError'});
        assert.equal(timers.size,0);
        await advance(100);
        const later=reader.bytes(keys.get(2));
        await turn();
        await advance(wait-101);
        assert.equal(reads,1,'reopening must respect the remaining delay');
        await advance(1);
        assert.equal(text(await later),'ab');
        assert.equal(reads,2);
        assert.equal(timers.size,0);
      }
    }finally{Date.now=clock;}
  }finally{
    globalThis.setTimeout=previous.setTimeout;
    globalThis.clearTimeout=previous.clearTimeout;
    performance.now=previous.now;
  }
}

const catalog={planet53:[id(9).toString('hex'),0,top.length],'osm/0-0':[id(5).toString('hex'),1,2]};
const stage=stageReader(catalog,new URL('https://example.test/map/'),async(url,opts)=>{
  const key=url.pathname.split('/').pop().split('.')[0];
  const data=key===id(9).toString('hex')?top:key===id(8).toString('hex')?index:sample;
  assert.equal(opts.credentials,'omit');
  return new Response(data);
});
assert.deepEqual(await Promise.all([stage.openPlanet(),stage.openPlanet()]),[1,1]);
assert.equal(text(await stage.bytes('osm/0-0')),'bc','resident airport data wins over global survey');
assert.equal(text(await stage.bytes('osm/1-0')),'ab');
assert.equal(await stage.bytes('osm/4822-6163'),null);
assert.equal(await stageReader({},new URL('https://example.test/map/')).openPlanet(),0);
console.log('PASS planet ranges, high latitudes, resident precedence, gaps, abort, transfer, failure and limits');

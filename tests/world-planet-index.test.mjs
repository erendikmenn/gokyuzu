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

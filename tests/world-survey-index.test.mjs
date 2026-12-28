import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readSurveys} from '../src/maps/world/survey-index.js';
import {stageReader} from '../src/maps/world/stage-reader.js';

const max=24*1024**2, a='00'.repeat(12), b='ff'.repeat(12);
const rows=[
  ['osm/0-0',0,0,0,0,0,21],
  ['osm/16383-16383',0,16383,16383,1,8,100],
  ['s2/1/181/90.webp',1,181,90,1,234,321],
  ['s2/4/1439/719.webp',2,1439,719,0,1,1],
  ['s2/20/0/3599.webp',3,0,3599,1,150,50],
  ['s2/50/17999/8999.webp',4,17999,8999,1,88,44],
  ['h52/359-179',5,359,179,1,0,max],
  ['skyline52/2047-2047',6,2047,2047,0,1111,12],
];
const n=rows.length;
function data(change) {
  const buf=Buffer.alloc(36+16*n);
  buf.write('IWS2');
  buf.writeUInt32LE(n,4);buf.writeUInt32LE(2,8);
  buf.write(a+b,12,24,'hex');
  const columns=new Uint32Array(buf.buffer,buf.byteOffset+36);
  let last=0;
  rows.forEach(([,k,x,y,h,lo,count],i)=>{
    const id=k*2**29+x*16384+y;
    columns[i]=id-last;last=id;columns[n+i]=h;columns[2*n+i]=lo;columns[3*n+i]=count;
  });
  change?.(buf,columns);
  return gzipSync(buf);
}
const raw=data(), reader=await readSurveys(raw);
assert.equal(reader.count,n);
for(const [key,,,,h,lo,count] of rows)assert.deepEqual(reader.range(key),[h?b:a,lo,count]);
for(const key of ['s2/4/1440/0.webp','osm/-1-0','osm/00-0','osm/0-16384','h52/359-180',
    'skyline52/2048-0','s2/50/17999/9000.webp','s2/1/0/0Xwebp','osm/0-0/','__proto__','other']) {
  assert.equal(reader.has(key),false,key);
  assert.equal(reader.range(key),null);
}
for(const change of [b=>b[0]=0,b=>b.writeUInt32LE(500001,4),b=>b.writeUInt32LE(0,8),
  b=>b.fill(0,12,36),(_,v)=>v[1]=0,(_,v)=>v[n]=2,(_,v)=>v[2*n]=max,(_,v)=>v[3*n]=0,
  (_,v)=>v[n-1]=0xffffffff,(_,v)=>v[0]=16384*16384]) await assert.rejects(readSurveys(data(change)));
await assert.rejects(readSurveys(gzipSync(Buffer.alloc(8388609))));
const key='a2'.repeat(12);
let fail=true,calls=0;
const stage=stageReader({survey52:[key,0,raw.length]},'https://example.test/',async(url,opts)=>{
  calls++;
  assert.equal(opts.credentials,'omit');
  if(url.pathname.endsWith(key+'.bin'))return new Response(fail?Buffer.alloc(32):raw);
  assert.equal(url.pathname,'/map/'+a+'.bin');
  return new Response(Buffer.alloc(21,9));
});
await assert.rejects(stage.openSurveys());
assert.equal(stage.has('osm/0-0'),false);
fail=false;
assert.deepEqual(await Promise.all([stage.openSurveys(),stage.openSurveys()]),[n,n]);
assert.equal(await stage.openSurveys(),n);
assert.ok(stage.has('osm/0-0'));
assert.equal(calls,2);
assert.equal((await stage.bytes('osm/0-0')).byteLength,21);
assert.equal(await stage.bytes('osm/0-1'),null);
assert.equal(calls,3);
console.log('PASS indexed imagery, height, vector and skyline pages, overflow, limits and recovery');

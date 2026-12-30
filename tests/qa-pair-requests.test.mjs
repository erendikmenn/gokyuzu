// A successful second request can close a failure only for the same
// range after its body has actually finished downloading.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setImmediate} from 'node:timers/promises';
import {trackPairRequests} from '../tools/qa/pair-requests.mjs';

const page=new EventEmitter(), report={responses:{}};
const unresolved=trackPairRequests(page,report);
const file='/map/3d347630e9d2354ba80e23a5.bin';
const range='bytes=978366-1053841',key=file+' '+range;
const reads=[];
async function expectReads(...expected) {
  // Drain the measurement promises without depending on wall-clock time.
  await setImmediate();
  assert.deepEqual(reads.splice(0),expected);
}
function send(range,status,{path=file,method='GET',headers={},error,finish=true,sizes,body}={}) {
  const req={url:()=> 'https://example.com'+path+'?secret=x',method:()=>method,
    headers:()=>({range}),failure:()=>({errorText:error}),
    sizes:()=>{reads.push('sizes');return sizes?.();}};
  page.emit('request',req);
  if(status)page.emit('response',{request:()=>req,status:()=>status,headers:()=>headers,
    body:()=>{reads.push('body');return body?.();}});
  if(error)page.emit('requestfailed',req);
  else if(finish)page.emit('requestfinished',req);
  return req;
}
const right={'content-range':'bytes 978366-1053841/2692650','content-length':'75476'};
const other={'content-range':'bytes 2563046-2632107/2692650','content-length':'69062'};
const waiting=send(range,206,{headers:right,finish:false});
assert.deepEqual([...unresolved],[key],'first range has headers only');
const duplicate=send(range,206,{headers:right,finish:false});
page.emit('requestfinished',waiting);
assert.deepEqual([...unresolved],[key],'second copy is still loading');
page.emit('requestfinished',duplicate);
assert.equal(unresolved.size,0);
assert.deepEqual(report.responses,{});
send(range,502);
send('bytes=2412776-2492779',200, {headers:{'content-length':'2692650'}});
send('bytes=2563046-2632107',206,{headers:other});
send('',200);
send(range,200,{method:'HEAD'});
assert.deepEqual([...unresolved],[key]);
assert.deepEqual(report.responses[key],[502]);
send(range,206,{headers:other});
send(range,206,{headers:{...right,'content-length':'9'}});
send(range,200,{headers:{'content-length':'75476'}});
assert.deepEqual(report.responses[key].slice(1),['Invalid Content-Range','Incomplete range','Incomplete archive']);
send(range,206,{headers:right,error:'net::ERR_ABORTED'});
send(range,206,{headers:right,error:'net::ERR_CONNECTION_RESET'});
assert.deepEqual([...unresolved],[key]);
assert.deepEqual(reads,[],'do not read valid initial ranges or cancelled transfers');
const retry=send(range,206,{headers:right,finish:false,body:async()=>Buffer.alloc(75476)});
assert.deepEqual([...unresolved],[key]);
page.emit('requestfinished',retry);
await expectReads('body');
assert.equal(unresolved.size,0);
assert.deepEqual(report.responses[key].slice(-2),['net::ERR_CONNECTION_RESET',206]);
send(range,503);
send(range,204);
assert.deepEqual([...unresolved],[key],'empty response cannot repair a map');
assert.deepEqual(report.responses[key].slice(-2),[503,204]);
assert.deepEqual(reads,[],'known lengths, invalid headers, HEAD and ordinary responses need no measurement');
send(range,200,{headers:{'content-encoding':'gzip','content-length':'78965'},body:async()=>Buffer.alloc(1053842)});
await expectReads('body');
assert.equal(unresolved.size,0);
send('',0,{path:'/camera.js',error:'net::ERR_TIMED_OUT'});
send('',304,{path:'/camera.js'});
assert.deepEqual(report.responses['/camera.js'],['net::ERR_TIMED_OUT',304]);
assert.equal(unresolved.size,0);
assert.ok(!JSON.stringify(report).includes('secret'));
assert.equal(report.requestEvents.at(-1).resolved,true);

const first='bytes=0-99',firstKey=file+' '+first;
const partial={'content-range':'bytes 0-99/1000'};
send(first,206,{headers:partial,error:'net::ERR_ABORTED'});
assert.equal(unresolved.size,0);
send(first,502);
send(first,206,{headers:partial,error:'cancelled'});
assert.deepEqual(report.responses[firstKey],[502]);
assert.deepEqual(reads,[],'cancellations and cache revalidation need no reads');
// Chunk framing can make transfer counters either larger or smaller
// than the delivered bytes. Only the decoded slice can settle this retry.
send(first,206,{headers:partial,sizes:async()=>({responseBodySize:100}),body:async()=>Buffer.alloc(9)});
await expectReads('body');
assert.deepEqual(report.responses[firstKey],[502,'Incomplete range']);
assert.deepEqual([...unresolved],[firstKey]);
assert.equal(report.requestEvents.at(-1).resolved,false);
send(first,206,{headers:partial,sizes:async()=>({responseBodySize:96}),body:async()=>Buffer.alloc(101)});
await expectReads('body');
assert.deepEqual(report.responses[firstKey],[502,'Incomplete range','Incomplete range']);
send(first,206,{headers:partial,sizes:async()=>({responseBodySize:95}),body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);
assert.equal(report.responses[firstKey].at(-1),206);

// Chrome exposes a made-up length of 100 for a chunked 206 even if the
// actual decoded slice has only 9 bytes. That applies on first load too.
const synthetic={...partial,'content-length':'100'};
const chunked={...synthetic,'transfer-encoding':'chunked'};
send(first,206,{headers:chunked,body:async()=>Buffer.alloc(9)});
await expectReads('body');
assert.equal(report.responses[firstKey].at(-1),'Incomplete range');
assert.ok(unresolved.has(firstKey));
send(first,206,{headers:chunked,body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);

// With a close-delimited reply there may be no transfer-encoding header.
// Even a copy with plausible headers cannot clear a later error by itself.
const stale=send(first,206,{headers:synthetic,finish:false,body:async()=>Buffer.alloc(9)});
send(first,502);
page.emit('requestfinished',stale);
await expectReads('body');
assert.deepEqual(report.responses[firstKey].slice(-2),[502,'Incomplete range']);
assert.ok(unresolved.has(firstKey));
send(first,206,{headers:synthetic,body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);
send(first,206,{headers:synthetic});
await expectReads();

// Body reads and headers can finish in a different order. A delayed
// success may cover a previous error but never a newer failure, even
// if both attempts received the same HTTP status.
send(first,502);
const old=Promise.withResolvers();
send(first,206,{headers:partial,body:()=>old.promise});
await expectReads('body');
send(first,502);
const eventCount=report.requestEvents.length;
old.resolve(Buffer.alloc(100));
await expectReads();
assert.deepEqual([...unresolved],[firstKey],'an older body cannot clear a newer 502');
assert.equal(report.requestEvents.length,eventCount,'no false recovery event');
assert.deepEqual(report.responses[firstKey].slice(-2),[502,502]);
send(first,206,{headers:synthetic,body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);
assert.equal(report.requestEvents.at(-1).resolved,true);

// Start A, then B for the same range. B fails while A is still waiting
// for headers. Only a new request C can repair B, even if A is complete.
const older=send(first,0,{finish:false});
assert.deepEqual([...unresolved],[firstKey],'wait from request start, even before the first header');
send(first,502);
const before=report.requestEvents.length;
page.emit('response',{request:()=>older,status:()=>206,headers:()=>synthetic,
  body:async()=>{reads.push('body');return Buffer.alloc(100);}});
page.emit('requestfinished',older);
await expectReads('body');
assert.deepEqual([...unresolved],[firstKey],'headers cannot reorder range attempts');
assert.equal(report.requestEvents.length,before);
send(first,206,{headers:synthetic,body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);
assert.deepEqual(report.responses[firstKey].slice(-2),[502,206]);

// Neither an aborted pre-header request nor a redirect may keep the
// report open after all other copies have finished.
send(first,0,{error:'net::ERR_ABORTED',finish:false});
assert.equal(unresolved.size,0);
const quiet=send(first,0,{finish:false,error:''});
send(first,302);
assert.deepEqual([...unresolved],[firstKey]);
page.emit('requestfailed',quiet);
assert.deepEqual([...unresolved],[firstKey],'a late network fault is part of the report');
send(first,206,{headers:synthetic,body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);

// A full archive must include the last requested byte, even for a nonzero offset.
const tail='bytes=50-149',tailKey=file+' '+tail;
const delayed=Promise.withResolvers();
const archive=send(tail,200,{finish:false,body:()=>delayed.promise});
assert.deepEqual(reads,[],'do not measure on headers');
page.emit('requestfinished',archive);
send(tail,200,{headers:{'content-length':'150'}});
await expectReads('body');
assert.deepEqual([...unresolved],[tailKey],'a second copy cannot retire a pending measurement');
assert.equal(report.responses[tailKey],undefined);
delayed.resolve(Buffer.alloc(149));
await expectReads();
assert.deepEqual(report.responses[tailKey],['Incomplete archive']);
send(tail,200,{headers:{'content-length':'unknown'},sizes:async()=>({responseBodySize:145}),body:async()=>Buffer.alloc(150)});
await expectReads('body');
assert.equal(unresolved.size,0);
assert.deepEqual(report.responses[tailKey],['Incomplete archive',200]);

// Encoded transfer sizes can look correct even when decoded bytes are missing.
const compressed={...partial,'content-encoding':'br','content-length':'100'};
send(first,206,{headers:compressed,body:async()=>Buffer.alloc(9)});
await expectReads('body');
assert.equal(report.responses[firstKey].at(-1),'Incomplete range');
send(first,206,{headers:{...compressed,'content-length':'9'},body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);

send(first,304);
assert.deepEqual([...unresolved],[firstKey],'304 cannot prove range coverage');
assert.equal(report.responses[firstKey].at(-1),304);
assert.deepEqual(reads,[]);
const unavailable=async()=>{throw new Error('missing body for ?secret=x');};
send(first,206,{headers:partial,sizes:unavailable,body:unavailable});
await expectReads('body');
assert.deepEqual([...unresolved],[firstKey]);
assert.equal(report.responses[firstKey].at(-1),'Body size unavailable');
assert.ok(!JSON.stringify(report).includes('secret'));
send(first,206,{headers:partial,sizes:async()=>({responseBodySize:-1}),body:async()=>Buffer.alloc(100)});
await expectReads('body');
assert.equal(unresolved.size,0);
console.log('PASS independent byte ranges, full-file fallbacks, measured sizes, encoding, cancellation and retries');

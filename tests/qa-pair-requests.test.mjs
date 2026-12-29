// A successful second request can close a failure only for the same
// range after its body has actually finished downloading.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {trackPairRequests} from '../tools/qa/pair-requests.mjs';

const page=new EventEmitter(), report={responses:{}};
const unresolved=trackPairRequests(page,report);
const file='/map/3d347630e9d2354ba80e23a5.bin';
const range='bytes=978366-1053841',key=file+' '+range;
function send(range,status,{path=file,method='GET',headers={},error,finish=true}={}) {
  const req={url:()=> 'https://example.com'+path+'?secret=x',method:()=>method,
    headers:()=>({range}),failure:()=>({errorText:error})};
  if(status)page.emit('response',{request:()=>req,status:()=>status,headers:()=>headers});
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
const retry=send(range,206,{headers:right,finish:false});
assert.deepEqual([...unresolved],[key]);
page.emit('requestfinished',retry);
assert.equal(unresolved.size,0);
assert.deepEqual(report.responses[key].slice(-2),['net::ERR_CONNECTION_RESET',206]);
send(range,503);
send(range,204);
assert.deepEqual([...unresolved],[key],'empty response cannot repair a map');
assert.deepEqual(report.responses[key].slice(-2),[503,204]);
send(range,200,{headers:{'content-encoding':'gzip','content-length':'78965'}});
assert.equal(unresolved.size,0);
send('',0,{path:'/camera.js',error:'net::ERR_TIMED_OUT'});
send('',304,{path:'/camera.js'});
assert.deepEqual(report.responses['/camera.js'],['net::ERR_TIMED_OUT',304]);
assert.equal(unresolved.size,0);
assert.ok(!JSON.stringify(report).includes('secret'));
assert.equal(report.requestEvents.at(-1).resolved,true);
console.log('PASS independent byte ranges, full-file fallbacks, body errors, cancellation, retry and timing');

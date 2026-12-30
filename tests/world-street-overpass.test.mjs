// The same gzip job must deliver both the unmodified road below a
// viaduct and the elevated mesh. Keep the texture if the mesh cannot fit.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { road,tile,vectors } from './world-bridge-fixtures.mjs';
import { SPAN } from '../src/maps/world/bridge-format.js';

const worker=new Worker(new URL('world-bridge-worker.mjs',import.meta.url));
let id=0;
async function draw(lines,bridges,cityProfile='high') {
  const bytes=Uint8Array.from(gzipSync(vectors(lines))).buffer;
  worker.postMessage({...tile,bytes,bridges,cityProfile,id:++id},[bytes]);
  const [r]=await once(worker,'message');
  assert.equal(r.id,id);
  assert.ok(!r.failed&&!r.counts.bridgeFailed);
  return {mask:new Uint8Array(r.rgba),spans:(r.bridges?.spans.length||0)/SPAN,counts:r.counts};
}
try {
  const upper=[road,[[310,1791],[3720,2318]]];
  const lower=[{class:'minor'},[[2048,85],[2048,4013]]];
  const surface=await draw([lower],false);
  const flat=await draw([upper,lower],false);
  const split=await draw([upper,lower],true);
  assert.equal(split.spans,1);
  assert.equal(split.counts.bridges,1);
  assert.ok(!Buffer.from(flat.mask).equals(surface.mask));
  assert.ok(Buffer.from(split.mask).equals(surface.mask),'the lower road keeps its distance, paint and class');
  const foot=[{class:'path',subclass:'footway'},[[92,222],[3703,3963]]];
  const pier=[{class:'pier',brunnel:'bridge'},[[80,118],[80,334]]];
  const waterfront=await draw([pier,upper],true);
  const shore=await draw([pier],false);
  assert.ok(Buffer.from(waterfront.mask).equals(shore.mask),'retain an unmapped pier in a bridge tile');
  const reset=await draw([foot,upper],false);
  assert.ok(reset.mask.some((v,i)=>i%4===3&&v===192),'disabled bridge layer uses the flat fallback');

  // Retain full ground coverage if even one span was omitted from the
  // lower profile. 480 unrelated straight spans, with no shared nodes.
  const many=Array.from({length:480},(_,i)=>{
    const x=48+i%24*164,y=88+Math.floor(i/24)*198;
    return [road,[[x,y],[x+120,y]]];
  });
  const partial=await draw(many,true,'software');
  assert.ok(partial.spans>0&&partial.spans<many.length);
  const fallback=await draw(many,false,'software');
  assert.ok(Buffer.from(partial.mask).equals(fallback.mask));
  console.log('PASS no duplicate street beneath a complete overpass and a complete fallback for partial plans');
} finally { await worker.terminate(); }

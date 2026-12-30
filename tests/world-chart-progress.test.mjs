// Exercise real draw and request scheduling through a slow projection change.
// The network is deliberately held between zooms, including a late abort.
import assert from 'node:assert/strict';
import {createChartPages} from '../src/ui/chart-pages.js';

let painted=[],bitmap=0,changes=0;
const jobs=[],canvases=[];
const flush=()=>new Promise(setImmediate);
globalThis.irtifaSurface=(name,signal)=>new Promise(resolve=>jobs.push({name,signal,resolve}));
globalThis.irtifaHasAsset=name=>name.startsWith('s2/');
globalThis.createImageBitmap=async()=>({id:++bitmap,width:512,height:512,close(){}});
globalThis.document={createElement(){
  const canvas={width:0,height:0};
  const g={canvas,drawImage(src){canvas.id=src.id;},fillRect(){},
    createLinearGradient:()=>({addColorStop(){}})};
  canvas.getContext=()=>g;
  canvases.push(canvas);
  return canvas;
}};
const view={globalAlpha:1,drawImage(image){painted.push(image.id);}};
const survey=createChartPages(()=>changes++);
const focus={lon:-118.27,lat:34.06};
function draw(mpp,geo=focus,r=520) {
  painted=[];
  survey.draw(view,geo,[-r,-r,r,r],1/mpp,mpp);
  return painted;
}
async function ready(i) {
  const old=bitmap;
  jobs[i].resolve(new Uint8Array(1));await flush();
  assert.equal(bitmap,old+1);
  return bitmap;
}

draw(185);
assert.equal(jobs.length,1);
assert.match(jobs[0].name,/^s2\/1\//);
draw(53);
assert(!jobs[0].signal.aborted,'retain the requested parent while children are not decoded');
assert.match(jobs[1].name,/^s2\/4\//);
const coarse=await ready(0);
assert.deepEqual(draw(53),[coarse]);
draw(13);
assert(!jobs[1].signal.aborted);
const medium=await ready(1);
assert.deepEqual(draw(13),[coarse,medium]);
const close=await ready(2);
assert.deepEqual(draw(13),[close],'drop the previous layers when final coverage is painted');
assert.equal(jobs.length,3,'no new requests for a discarded parent');

// A quick close must stop all work. A brief reopen may reuse only the
// small backdrop while the visible district is requested again.
draw(5);
const previous=jobs.length;
assert.equal(survey.suspend(),true);
assert(jobs.slice(3).every(t=>t.signal.aborted));
assert(canvases.filter(c=>c.width).length<=4);
assert(draw(13).includes(medium));
const retry=jobs.length;
assert(retry>previous && !jobs.at(-1).signal.aborted);
const count=changes;
for(const job of jobs.slice(3,previous))job.resolve(new Uint8Array(1));
await flush();
assert.equal(changes,count);
assert.equal(jobs.length,retry);

// Moving to another city must not let a stalled job occupy either slot.
draw(13,{lon:2.2945,lat:48.8584},5200);
assert(jobs[retry-1].signal.aborted);
assert.equal(jobs.length,retry+2);
assert.deepEqual(painted,[]);
const calls=jobs.length;
survey.close();
assert(canvases.every(c=>!c.width&&!c.height));
for(const job of jobs)job.resolve(new Uint8Array(1));
await flush();
assert.equal(jobs.length,calls);
assert.equal(changes,count);
// Retain only the newest four small overviews while hidden, for at most
// three seconds. Reopening cancels the deadline; closing releases eagerly.
for(let i=0;i<6;i++){
  const geo={...focus,lon:focus.lon+i};
  draw(185,geo);
  const tile=await ready(jobs.length-1);
  assert.deepEqual(draw(185,geo),[tile]);
}
let expiry;
const save=[globalThis.setTimeout,globalThis.clearTimeout];
try{
  globalThis.setTimeout=(fn,ms)=>{
    assert.equal(ms,3000);
    assert(!expiry);
    expiry=fn;
    return 17;
  };
  globalThis.clearTimeout=id=>{if(id===17)expiry=null;};
  survey.suspend();
  assert.equal(canvases.filter(c=>c.width).length,4);
  assert(expiry);
  assert.deepEqual(draw(185,{...focus,lon:focus.lon+5}),[bitmap]);
  assert(!expiry);
  assert.equal(survey.suspend(),false);
  expiry();
  assert(canvases.every(c=>!c.width&&!c.height));
}finally{
  [globalThis.setTimeout,globalThis.clearTimeout]=save;
  survey.close();
}
console.log('PASS chart retains arriving parents across zoom, trims on close and resumes without stale jobs');

import assert from 'node:assert/strict';
import {planTiles,streamTiles} from '../src/maps/world/surface-stream.js';
import {flightCorridor,createSurveyImagery} from '../src/maps/world/survey-imagery.js';

const step=()=>new Promise(done=>setImmediate(done));
for(const [lon,lat,vx,vy] of [[179.996,4,.036,0],[-179.996,-30,-.04,0],[0,89.999,.034,-.027],
  [75,-89.999,0,.03],[0,0,.021,.021],[156,73,-.073,.021]]) {
  const path=flightCorridor({lon,lat},6096,vx,vy,3);
  assert.ok(path.length<=20);
  assert.equal(new Set(path.map(t=>t.key)).size,path.length);
  for(const t of path){
    assert.ok(t.x>=0 && t.x<360*t.n && t.y>=0 && t.y<180*t.n && t.slot<27);
    const at={lon:(t.x+.5)/t.n-180,lat:90-(t.y+.5)/t.n};
    assert.equal(planTiles(at,6096).find(q=>q.key===t.key)?.slot,t.slot);
  }
  if(lon>179)assert.ok(path.some(t=>t.x===0),'east date line');
  if(lon<-179)assert.ok(path.some(t=>t.x===360*t.n-1),'west date line');
  if(lon===0 && lat===0)assert.ok(path.every(t=>(t.x-180*t.n)===(t.y-90*t.n)));
}
assert.equal(flightCorridor({lon:0,lat:0},17000,.03,.03,2).length,0);
assert.ok(flightCorridor({lon:0,lat:0},9000,.03,.03,2).every(t=>t.n===4));

// An ahead page can have exactly the same modulo slot as the current
// page. The renderer must never see it before it becomes a neighbour.
const near={slot:18,key:'20/0/0',n:20},next={slot:18,key:'20/3/0',n:20};
const sent=[],shown=[],closed=[];
const stream=streamTiles(async t=>{sent.push(t.key);return {close(){closed.push(t.key);}};},
  t=>shown.push(t.key),()=>{},t=>t===near);
stream.plan([near],[next]);
await step();
for(let i=0;i<4;i++)stream.tick(.05);
assert.deepEqual(shown,[near.key]);
assert.equal(stream.stats.buffered,1);
stream.plan([next]);
stream.tick(.05);
assert.deepEqual(shown,[near.key,next.key]);
assert.deepEqual(sent,shown);
assert.deepEqual(closed,shown);
assert.equal(stream.stats.promoted,1);
stream.plan([near],[next]);
await step();
stream.tick(.05);
stream.plan([near],[next]);
await step();
stream.reset();
stream.dispose();
assert.equal(closed.length,sent.length);

// Virtual 188 km leg, 210 m/s at 16×. Only the one-degree base is packed.
// A distant server responds in 2.15 s, slower than the fine grid crossings.
async function flight(adaptive) {
  let time=0,now,uploads=0,frames=0,copies=0,created=0,closed=0,requests=0;
  const work=[],visible=new Map(),local=t=>t.n===1;
  const read=(t,signal)=>new Promise(resolve=>{
    if(!local(t))requests++;
    work.push({signal,end:time+(local(t)?.015:2.15),resolve});
  });
  const s=streamTiles(read,t=>{
    assert.ok(now.some(active=>active.key===t.key));
    visible.set(t.slot,{key:t.key,at:time});
    uploads++;
  },()=>{},local);
  const lat=40.639,lon=-73.779,rate=3360/111195,angle=241*Math.PI/180;
  const vx=Math.sin(angle)*rate/Math.cos(lat*Math.PI/180),vy=-Math.cos(angle)*rate;
  let hi=0,mid=0;
  for(let frame=-90;frame<1680;frame++) {
    const t=Math.max(0,frame/30);
    const point={lon:lon+t*vx,lat:lat-t*vy};
    const tiles=planTiles(point,6096,vx,vy);
    if(frame%5===0) {
      now=tiles;
      s.plan(now,adaptive&&t>0?flightCorridor(point,6096,vx,vy,s.stats.liveSeconds??1):null);
    }
    time+=1/30;
    for(let i=work.length-1;i>=0;i--) {
      const job=work[i];
      if(!job.signal.aborted&&job.end>time)continue;
      work.splice(i,1);
      created++;
      job.resolve({close(){closed++;}});
    }
    await step();
    s.tick(1/30);
    assert.ok(s.stats.pending<=3 && s.stats.buffered<=3);
    assert.ok(uploads-copies<=1);
    copies=uploads;
    if(frame<0)continue;
    const best=tiles.slice(0,3).find(tile=>{
      const current=visible.get(tile.slot);
      return current?.key===tile.key && time-current.at>.30;
    });
    assert.ok(best,'no geographic fallback');
    frames++;
    if(best.n===20)hi++;
    if(best.n>=4)mid++;
  }
  const {cancelled}=s.stats;
  s.dispose();
  for(const job of work) {assert.ok(job.signal.aborted);job.resolve(null);}
  await step();
  assert.equal(created,closed);
  return {frames,hi,mid,requests,cancelled};
}
const before=await flight(false),after=await flight(true);
assert.ok(after.hi>after.frames*.65&&after.hi>before.hi*2);
assert.ok(after.mid>after.frames*.97&&after.mid>before.mid);
assert.ok(after.requests<=before.requests+2&&after.cancelled<before.cancelled);
console.log('PASS 16× corridor, 2.15s network, current and future slots',before,after);

// No live route when offline, at normal speed, after a cut, or on pause.
globalThis.irtifaWorldLive=false;
globalThis.irtifaHasAsset=()=>false;
globalThis.irtifaSurface=async()=>null;
const floor=createSurveyImagery({initTexture(){}},{},{id:'low'});
function update(lon,dt=.2) {
  floor.update({lon,lat:40,altitudeM:6096},dt);
  return floor.stats.corridor;
}
assert.equal(update(10),false);
assert.equal(update(10.008),false);
globalThis.irtifaWorldLive=true;
assert.equal(update(10.008),false);
assert.equal(update(10.0085),false);
assert.equal(update(10.0165),true);
assert.equal(update(-120),false);
assert.equal(update(-120),false);
floor.dispose();
console.log('PASS cruise gate, date line, cold and packed traffic, disposal');

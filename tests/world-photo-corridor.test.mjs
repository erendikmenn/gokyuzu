import assert from 'node:assert/strict';
import {streamTiles} from '../src/maps/world/surface-stream.js';
import {flightCorridor,createSurveyImagery,photoPlan} from '../src/maps/world/survey-imagery.js';
import { PerspectiveCamera } from 'three';
import { cruiseWindow, photoSlot, sightCell } from '../src/maps/world/photo-window.js';
import { surfaceFrame } from '../src/maps/world/surface-frame.js';
import { routeProjection } from '../src/maps/world/game-route.js';

const step=()=>new Promise(done=>setImmediate(done));
for(const [lon,lat,vx,vy] of [[179.996,4,.036,0],[-179.996,-30,-.04,0],[0,89.999,.034,-.027],
  [75,-89.999,0,.03],[0,0,.021,.021],[156,73,-.073,.021]]) {
  const path=flightCorridor({lon,lat},6096,vx,vy,3);
  assert.ok(path.length<=20);
  assert.equal(new Set(path.map(t=>t.key)).size,path.length);
  for(const t of path){
    assert.ok(t.x>=0 && t.x<360*t.n && t.y>=0 && t.y<180*t.n && t.slot<27);
    const at={lon:(t.x+.5)/t.n-180,lat:90-(t.y+.5)/t.n};
    assert.equal(photoPlan(at,6096).find(q=>q.key===t.key)?.slot,t.slot);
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
    const tiles=photoPlan(point,6096,vx,vy);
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

// A centre hit alone does not mean the view out the windscreen is loaded.
// Flight samples from the great-circle LTFM–KSFO leg with the chase camera.
// The visible keys use independent ground intersections, not the planner.
const projection=routeProjection({lon:28.75,lat:41.275},{lon:-122.375,lat:37.619});
const camera=new PerspectiveCamera(65.55,1360/768,.25,160000);
const rad=Math.PI/180,cruise=3700/111195;
for(const [lon,lat,headingDeg,pitchDeg,height,keys] of [
  [15.9935,57.3333,327.55,.31,10675,['782/130','783/129','783/130','784/129']],
  [-23.3732,71.8711,291.47,.11,10031,['624/72','623/72','624/71','625/71']],
  [-59.2221,72.7269,257.22,.02,10813,['480/69','481/69','480/68']],
  [-92.6128,66.1746,225.79,-.1,10440,['348/95','347/95','349/96','348/96']],
  [-107.2114,57.7449,212.86,-.19,10272,['290/129','289/129','291/129']],
]) {
  const axes=surfaceFrame(projection,lon,lat);
  const [a,b,k,d]=axes,ex=Math.sin(headingDeg*rad),ez=-Math.cos(headingDeg*rad);
  camera.lookAt(a*ex+k*ez,Math.tan(pitchDeg*rad),b*ex+d*ez);
  camera.updateMatrixWorld();
  const point={lon,lat,altitudeM:10818,axes,camera};
  for(const rate of [0,1]) {
    const vx=rate*cruise*ex/Math.cos(lat*rad),vy=rate*cruise*ez;
    const list=photoPlan(point,height,vx,vy,()=>true);
    const center=list[0].key;
    const path=rate ? flightCorridor(point,height,vx,vy,2.15) : null;
    const plan=cruiseWindow(point,height,vx,vy,2.15,list,path);
    assert.equal(list[0].key,center);
    assert.equal(new Set(list.map(t=>t.slot)).size,list.length);
    assert.equal(list.length,22);
    for(const key of keys)assert.ok(list.some(t=>t.key==='4/'+key),key);
    if(rate) {
      assert.ok(plan.length<=15);
      assert.equal(new Set(plan.map(t=>t.key)).size,plan.length);
      assert.ok(plan.some(t=>t.key===center));
      assert.ok(plan.every(t=>t.n===4 && t.slot===photoSlot(t.x,t.y,9)));
    } else assert.equal(plan,null);
  }
}
// The view crosses hundreds of columns even without moving the aircraft.
for(const sign of [-1,1]) {
  const lat=sign*89.99*rad;
  const code=sightCell(720,Math.cos(lat),Math.sin(lat),17000,0);
  assert.equal(code%1440,1065);
  assert.equal(Math.floor(code/1440),sign>0?0:719);
}
// Simultaneous 3×3 coverage on either side of the date line, and a straight
// polar corridor longer than three pages without evicting the eye position.
for(const x of [0,1,2,8,9,1438,1439]){
  const span=new Set(),square=new Set();
  for(let i=0;i<9;i++){
    span.add(photoSlot((x+i)%1440,60,9));
    square.add(photoSlot((x+i%3)%1440,60+Math.floor(i/3),9));
  }
  assert.equal(span.size,9);
  assert.equal(square.size,9);
}
for(const lat of [-89.99,-75,75,89.99])for(const lon of [-179.99,179.99]){
  const p={lon,lat,altitudeM:12500,camera,axes:[1,0,0,1]};
  camera.rotation.set(-.3,lon<0?1.4:-1.4,.4);
  camera.updateMatrixWorld();
  for(const height of [3000,7200,7300,16001]){
    const list=photoPlan(p,height,.1,0,()=>true);
    const initial=structuredClone(list);
    const path=flightCorridor(p,height,.1,0,4);
    const ahead=cruiseWindow(p,height,.1,0,4,list,path);
    assert.deepEqual(list[0],initial[0]);
    if(height<=7200||height>16000)assert.deepEqual(list,initial);
    assert.equal(new Set(list.map(t=>t.slot)).size,list.length);
    for(const t of [...list,...ahead].filter(t=>t.n===4)) {
      assert.ok(t.x>=0 && t.x<1440 && t.y>=0 && t.y<720);
      assert.equal(t.slot,9+(t.x+3*t.y)%9);
    }
  }
}
console.log('PASS actual cruise camera footprints, rotated chart, coast and polar windows');

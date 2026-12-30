import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';

const ist={lon:28.97,lat:41.02}, sf={lon:-122.4,lat:37.78};
const utm=routeProjection(ist,sf), camera=new PerspectiveCamera();
const point=({lon,lat})=>{const [x,n]=utm.fwd(lon,lat);return {x,z:-n,y:850};};
const sea={x:2400000,z:20000,y:850};
const regions=regionCatalog({loadJSON:async u=>JSON.parse(await readFile(u,'utf8'))});
const registry=Object.fromEntries(['sf','ist'].map(id=>[id,{id,assets:id+'/',data:id+'/'}]));
let free=0,loads=0,moves=0,globe=true,wait;
const factories={
  async terrain(ctx){
    if(wait)await wait;
    return {object:new Group(),tree:{},getHeight:()=>ctx.map.id==='sf'?29:18,isWater:()=>false,
      update(){},dispose(){free++;}};
  },
  layers:['airports','city','landmarks'].map(name=>async ctx=>{
    const object=new Group();object.name=name;
    const [a,b]=await Promise.all([ctx.loader.loadGLTF('bridge'),ctx.loader.loadGLTF('bridge')]);
    assert.equal(a,b);
    return {object,update(){},heightAt:()=>70,hitTest:()=>name};
  }),
};
function create(focus, opts={}){
  const ctx={...opts,focus,map:{utm,fields:[],regions},loader:{loadJSON:async()=>({}),
    async loadGLTF(k,{cache}){assert.equal(cache,false);loads++;return {scene:new Group()};}}};
  return streamRegions(ctx,{object:new Group(),stats:{},warmStart:opts.warmStart,showGlobe(v){globe=v;},getHeight:()=>1,
    levelAt:()=>1,isWater:()=>true,update(){moves++;},dispose(){},updateSigns(){}},registry,factories);
}
function tick(o,p){camera.position.copy(p);o.update(1/60,camera);}
async function settle(o){
  for(let i=0;i<100&&o.stats.regionLoading;i++)await new Promise(ok=>setTimeout(ok,5));
  assert.equal(o.stats.regionLoading,null);
  assert.ok(!o.stats.regionError,o.stats.regionError);
}
const a=point(ist),b=point(sf),o=create(a);
await o.ready;
assert.equal(o.stats.region,'ist');assert.equal(globe,false);
const regional=o.chartAt(a);
assert.equal(regional.image,'bay-map'); // no named map in mock registry
const [ax,bx,cx,dx,tx,tz]=regional.axes;
const spot=(await regions.read('ist')).grid.position(ist);
assert.ok(Math.hypot(ax*spot.x+cx*spot.z+tx-a.x,bx*spot.x+dx*spot.z+tz-a.z)<.001);
assert.equal(o.getHeight(a.x,a.z),18);
assert.equal(o.getHeight(b.x,b.z),1);
assert.equal(o.obstacle.heightAt(b.x,b.z),-Infinity);
assert.equal(o.obstacle.hitTest(a.x,10,a.z,1),'airports');
tick(o,sea);assert.ok(globe);assert.equal(free,1);
assert.equal(o.object.children.length,0);
const sheet=o.chartAt(sea);
assert.equal(o.chartAt({...sea,x:sea.x+7000}),sheet);
assert.notEqual(o.chartAt({...sea,x:sea.x+10000}),sheet);
const far=o.chartAt(b);
assert.ok(far.axes[0]<0 && far.axes[3]<0);
assert.ok(Math.hypot(far.axes[4]-b.x,far.axes[5]-b.z)<.001);
tick(o,b);await settle(o);tick(o,b);
assert.equal(o.stats.region,'sf');
assert.deepEqual(o.stats.regionLayers,['airports','city','landmarks']);
assert.equal(o.object.children.length,1);
assert.equal(o.getHeight(b.x,b.z),29);
assert.equal(o.obstacle.heightAt(b.x,b.z),70);
tick(o,a);await settle(o);tick(o,a);
assert.equal(o.stats.region,'ist');assert.equal(loads,3);
o.dispose();assert.equal(free,3);assert.equal(o.object.children.length,0);
const prev=moves;
const remote=create(sea);await remote.ready;assert.equal(moves,prev+1);
let finish; wait=new Promise(done=>{finish=done;});
tick(remote,a);tick(remote,sea);finish();await settle(remote);
assert.equal(remote.object.children.length,0);assert.equal(free,4);
remote.dispose();tick(remote,a);assert.equal(loads,4);
console.log('PASS native region ownership, delayed activation, disposal, re-entry and stale arrivals');

// A southbound or northbound arrival can spend over a minute between
// requesting the local assets and reaching the switch to the local map.
wait=null;
const edge=point({lon:-122.4,lat:37.45}), warm=[];
let release,finished=0;
const block=new Promise(resolve=>{release=resolve;});
const flight=create(sea,{playable:true,precompile(object,soon){
  assert.equal(soon.stopped,false); soon.upload={finish(){finished++;}}; warm.push(object); return block;
}});
await flight.ready;
tick(flight,edge);await settle(flight);tick(flight,edge);tick(flight,edge);
await Promise.resolve();
assert.equal(warm.length,1);
assert.ok(globe);
tick(flight,b);assert.equal(flight.stats.region,'sf');assert.equal(finished,1);
tick(flight,sea);release();
await new Promise(resolve=>setTimeout(resolve,55));
assert.equal(warm.length,1,'no scheduled work after the scene was released');
flight.dispose();

const ordered=[];
const retry=create(sea,{playable:true,async precompile(o) {
  ordered.push(o.name);
  if(ordered.length===1)throw new Error('test shader failure');
}});
await retry.ready;
tick(retry,edge);await settle(retry);tick(retry,edge);
for(let n=0;n<60 && ordered.length<4;n++) await new Promise(r=>setTimeout(r,5));
assert.deepEqual(ordered,['','airports','city','landmarks']);
tick(retry,b);assert.equal(retry.stats.region,'sf');
retry.dispose();

// The globe's opening survey does not own either native city. It runs at
// the global stand or airborne spawn only, never during a midflight switch.
for(const [spot,regional] of [[a,true],[b,true],[point({lon:2.266,lat:48.841}),false]]) {
  for(const airborne of [true,false]) {
    const start={...spot,airborne},seen=[];
    const page=create(start,{warmStart:async p=>{seen.push(p);}});
    await page.ready;
    assert.deepEqual(seen,regional?[]:[start]);
    tick(page,sea);
    assert.equal(seen.length,regional?0:1);
    page.dispose();
  }
}
console.log('PASS original SF and İstanbul startup paths, surveyed worldwide air and stand starts');

// A failed request on the way into the Bay must not block Istanbul for
// the same 20 seconds, even when it finishes after the route has changed.
for (const stale of [true, false]) {
  const flight=create(sea,{playable:true});
  await flight.ready;
  let deny,begin;
  const requested=new Promise(resolve=>{begin=resolve;});
  wait={then(_resolve,reject){deny=reject;begin();}};
  tick(flight,b);
  await requested;
  if(stale)tick(flight,a);
  wait=null;
  deny(new Error('synthetic regional download failure'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(flight.stats.regionLoading,null);
  if(stale)assert.ok(!flight.stats.regionError,'a cancelled load must not report a failure on the new route');
  else {
    assert.match(flight.stats.regionError,/synthetic regional/);
    tick(flight,b);
    assert.equal(flight.stats.regionLoading,null,'same failed pack keeps its retry timer');
  }
  tick(flight,a);
  assert.equal(flight.stats.regionLoading,'ist','another destination must not wait for the failed pack');
  await settle(flight);
  tick(flight,a);
  assert.equal(flight.stats.region,'ist');
  assert.equal(flight.getHeight(a.x,a.z),18);
  flight.dispose();
}
console.log('PASS a slow failed region never blocks a different approach');

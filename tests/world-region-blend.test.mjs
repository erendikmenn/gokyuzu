import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';

const ist={lon:28.97,lat:41.02},sf={lon:-122.4,lat:37.78};
const utm=routeProjection(ist,sf);
const regions=regionCatalog({loadJSON:async u=>JSON.parse(await readFile(u,'utf8'))});
const camera=new PerspectiveCamera();
function point(lat,lon=sf.lon,y=10330){
  const [x,n]=utm.fwd(lon,lat);return {x,z:-n,y};
}
function create(focus,fields=[]){
  const object=new Group(),globe=new Group();
  const surveyPages={uSurfaceFade:{value:0},uNight:{value:0}};
  let weight;
  object.add(globe);
  const ctx={focus,map:{utm,fields,regions},runways:{headingOffset:()=>179},loader:{loadJSON:async()=>({})}};
  const registry=Object.fromEntries(['sf','ist','tr'].map(id=>[id,{id,assets:id+'/',data:id+'/'}]));
  const world=streamRegions(ctx,{object,surveyPages,stats:{},showGlobe(v){globe.visible=v;},getHeight:()=>1,
    setRegionBlend(w){weight=surveyPages.uSurfaceFade.value=w;},update(){},dispose(){},updateSigns(){}},registry,{
    async terrain(local){
      assert.equal(local.regionBlend,surveyPages.uSurfaceFade,'one fade for both resident surfaces');
      return {object:new Group(),tree:{},getHeight:()=>45,update(){},dispose(){}};
    },
    layers:[],
  });
  const tick=(p,dt=.05)=>{
    camera.position.copy(p);
    world.update(dt,camera);
    assert.equal(weight,world.stats.regionBlend);
    return world.stats.regionBlend;
  };
  return {world,tick,globe};
}
async function settle(world){
  for(let i=0;i<100 && world.stats.regionLoading;i++)await new Promise(ok=>setTimeout(ok,5));
  assert.equal(world.stats.regionLoading,null);
  assert.ok(!world.stats.regionError,world.stats.regionError);
}

const approach=point(37.45),entry=point(37.52),exit=point(37.48);
const {world,tick,globe}=create(approach);
await world.ready;
tick(approach);await settle(world);
const native=world.object.getObjectByName('native-region-sf');
assert.ok(globe.visible&&!native.visible);
const cruiseYaw = 179*Math.PI/180;
assert.equal(world.skyFrame.yaw,cruiseYaw);
assert.equal(tick(entry,0),0);
assert.equal(world.getHeight(entry.x,entry.z),45);
for(let i=1;i<=32;i++){
  const p=point(37.52+i*.0001);
  const previous=world.stats.regionBlend,w=tick(p);
  assert.ok(w>previous && w-previous<.05);
  if(i===16)assert.equal(w,.5);
  const axes=native.matrix.elements, localYaw=Math.atan2(-axes[2],axes[0]);
  const diff=localYaw-cruiseYaw, want=cruiseYaw+w*Math.atan2(Math.sin(diff),Math.cos(diff));
  assert.ok(Math.abs(world.skyFrame.yaw-want)<1e-9, 'light follows the shortest angle into the survey grid');
  assert.equal(globe.visible,i<32);
  assert.ok(native.visible);
  assert.equal(world.stats.region,'sf');
}
const afterHitch=tick(exit,4);
assert.ok(afterHitch>.98 && afterHitch<1,'a hitch must not skip the transition');
assert.equal(world.getHeight(exit.x,exit.z),1);
assert.equal(world.stats.region,null);
assert.ok(globe.visible&&native.visible);
for(let i=0;i<14;i++)tick(exit);
assert.equal(world.stats.regionBlend,.5);
const halfway=tick(entry);
assert.ok(halfway>.5&&halfway<.55);
for(let i=0;i<18;i++)tick(exit);
assert.equal(world.stats.regionBlend,0);
assert.ok(globe.visible&&!native.visible);
assert.equal(world.skyFrame.yaw,cruiseYaw);
tick(point(37.2));
assert.equal(native.parent,null);
world.dispose();

const start=create(point(41.02,28.97,40));
await start.world.ready;
assert.equal(start.world.stats.regionBlend,1);
assert.equal(start.globe.visible,false);
start.world.dispose();

const district=create(point(41,28.39),[{lat:41,lon:28.39,regional:'tr'}]);
await district.world.ready;
assert.equal(district.world.stats.region,'tr');
const districtRoot=district.world.object.getObjectByName('native-region-tr');
for(let i=0;i<16;i++)district.tick(point(41,28.43));
assert.ok(districtRoot.visible&&district.globe.visible);
assert.equal(district.world.stats.regionBlend,.5);
for(let i=0;i<17;i++)district.tick(point(41,28.43));
assert.equal(districtRoot.parent,null);
await settle(district.world);
assert.ok(district.world.object.getObjectByName('native-region-ist'));
district.world.dispose();
console.log('PASS two-way live terrain fade, immediate ground ownership, district handoff and native spawn');

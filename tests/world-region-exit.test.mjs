import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const regions=regionCatalog({loadJSON:async url=>JSON.parse(await readFile(url,'utf8'))});
const registry=Object.fromEntries(['sf','ist','tr'].map(id=>[id,{id,assets:id+'/',data:id+'/',
  includesIstanbul:id==='tr',load:async()=>({MAP:{mapImage:id+'-map'}})}]));
for(const [id,lon,lat,hdg] of [['tr',28.75,41.27,345],['sf',-122.38,37.62,70]]) {
  const utm=freeGrid({lon,lat}),camera=new PerspectiveCamera(),step=.05;
  const heading=hdg*Math.PI/180;
  function at(m,y) {return {x:m*Math.sin(heading),z:-m*Math.cos(heading),y};}
  const focus=at(0,6096),events=[];
  let metres=0,visible=false;
  const world=streamRegions({focus,map:{utm,regions,fields:[]},loader:{loadJSON:async()=>({})}},
    {fields:[],object:new Group(),stats:{},showGlobe(v){visible=v;},setRegionBlend(){},
      getHeight:()=>1,update(){},updateSigns(){},dispose(){},
      prepareOutside(point,y,dt,withCover,eye) {
        assert.equal(eye,camera);
        assert.equal(visible,false);
        assert.ok(y>=1500);
        assert.equal(withCover,false);
        assert.equal(dt,step);
        assert.deepEqual(point,utm.inv(camera.position.x,-camera.position.z));
        events.push(metres);
      }},
    registry,{async terrain(){return {object:new Group(),tree:{},update(){},getHeight:()=>43,dispose(){}};},layers:[]});
  await world.ready;
  function tick(m,y=6096) {
    metres=m;
    camera.position.copy(at(m,y));
    world.update(step,camera);
  }
  // A local pattern, including on ground, must never start a second flight scene.
  for(let m=0;m<20000;m+=100)tick(m,850);
  for(let m=20000;m>0;m-=100)tick(m,850);
  assert.equal(events.length,0);
  assert.equal(world.stats.region,id);
  for(let m=0;m<150000;m+=168) {
    tick(m,id==='sf'?10700:6096);
    if(visible)break;
    assert.equal(world.stats.regionBlend,1);
  }
  assert.ok(visible&&events.length,'separate preparation from presentation');
  const firstVisible=metres;
  assert.ok(firstVisible-events[0]>8000 && firstVisible-events[0]<24000,id+': '+events[0]+' to '+firstVisible);
  const lastCount=events.length;
  for(let m=firstVisible;m>=0;m-=168)tick(m);
  assert.equal(world.stats.regionBlend,1);
  assert.equal(events.length,lastCount,'no speculative work returning to the centre');
  tick(firstVisible-2000);
  tick(firstVisible-2000);
  assert.equal(events.length,lastCount,'no velocity inferred from a cut or stationary camera');
  tick(0);
  for(let m=0;m<firstVisible;m+=168)tick(m,300);
  assert.equal(events.length,lastCount,'no activation in the landing pattern');
  world.dispose();
  console.log('PASS',id,'16× exit, first preparation / visible in metres',events[0],firstVisible);
}

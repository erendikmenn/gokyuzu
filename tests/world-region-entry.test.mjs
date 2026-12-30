import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const regions=regionCatalog({loadJSON:async url=>JSON.parse(await readFile(url,'utf8'))});
const registry=Object.fromEntries(['sf','ist','tr'].map(id=>[id,{id,assets:id+'/',data:id+'/',
  includesIstanbul:id==='tr',load:async()=>({MAP:{mapImage:id+'-map'}})}]));
for(const [id,lon,lat,hdg,start] of [['tr',28.75,41.27,345,140000],['sf',-122.38,37.62,70,74000]]) {
  const utm=freeGrid({lon,lat}),camera=new PerspectiveCamera(),step=.05;
  const heading=hdg*Math.PI/180;
  const point=(m,y)=>({x:m*Math.sin(heading),z:-m*Math.cos(heading),y});
  async function approach(rate) {
    const focus=point(start,6096), stats={};
    const world=streamRegions({focus,playable:true,map:{utm,regions,fields:[]},loader:{loadJSON:async()=>({})}},
      {object:new Group(),stats,showGlobe(){},setRegionBlend(){},getHeight:()=>1,update(){},updateSigns(){},dispose(){}},
      registry,{async terrain(){return {object:new Group(),tree:{},update(){},getHeight:()=>43,dispose(){}};},layers:[]});
    await world.ready;
    const tick=m=>{camera.position.copy(point(m,6096));world.update(step,camera);};
    // A camera cut to the outer band and a subsequent departure do not
    // warrant loading a whole city, even at simulated cruise altitude.
    const outer=id==='tr'?125000:60000;
    for(const m of [outer,outer,outer+168,start]) {
      tick(m);
      assert.ok(!stats.regionLoading && !stats.region);
    }
    let loaded,first,active;
    for(let m=start;m>0;m-=rate*step) {
      tick(m);
      if(!loaded&&stats.regionLoading){
        loaded=m;
        assert.equal(stats.regionLoading,id);
        for(let i=0;i<20&&stats.regionLoading;i++)await new Promise(resolve=>setTimeout(resolve,3));
        assert.equal(stats.regionLoading,null);
        assert.equal(stats.regionError,null);
      }
      if(!first&&stats.regionBlend>0)first=m;
      if(stats.region){active=m;break;}
    }
    assert.ok(loaded>first&&first>active);
    world.dispose();
    return {loaded,first,active};
  }
  const slow=await approach(210),fast=await approach(3360);
  assert.ok(fast.loaded>slow.loaded+5200);
  assert.ok(fast.loaded-fast.first>3360*3.65);
  assert.ok(Math.abs(fast.first-slow.first)<180,'same visible fade at either speed');
  assert.ok(Math.abs(fast.active-slow.active)<180,'same collision boundary');
  console.log('PASS',id,'inbound first request/fade/owner',slow,fast);
}

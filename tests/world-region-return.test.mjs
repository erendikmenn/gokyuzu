import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const regions=regionCatalog({loadJSON:async url=>JSON.parse(await readFile(url,'utf8'))});
const registry=Object.fromEntries(['sf','ist','tr'].map(id=>[id,{id,assets:id+'/',data:id+'/',
  includesIstanbul:id==='tr',load:async()=>({MAP:{mapImage:id+'-map'}})}]));

for(const [id,lon,lat,hdg,cut] of [['tr',28.75,41.27,345,130000],['sf',-122.38,37.62,70,72000]]){
  const utm=freeGrid({lon,lat}), camera=new PerspectiveCamera(),heading=hdg*Math.PI/180;
  const point=(m,y=6096)=>({x:m*Math.sin(heading),z:-m*Math.cos(heading),y});
  async function fixture(){
    const stats={},root=new Group(),timing={built:0,freed:0,updates:0};
    const world=streamRegions({focus:point(0),playable:true,map:{utm,regions,fields:[]},loader:{loadJSON:async()=>({})}},
      {object:root,stats,showGlobe(){},setRegionBlend(){},getHeight:()=>1,update(){},updateSigns(){},dispose(){}},
      registry,{async terrain(){timing.built++;return {object:new Group(),tree:{},getHeight:()=>43,
        update(){timing.updates++;},dispose(){timing.freed++;}};},layers:[]});
    await world.ready;
    const tick=(m,y)=>{camera.position.copy(point(m,y));world.update(.05,camera);};
    return {world,tick,stats,root,timing};
  }
  {
    const {world,tick,stats,root,timing}=await fixture();
    const native=root.children[0];
    tick(cut);
    assert.equal(stats.retainedRegion,id);
    assert.equal(stats.regionBlend,0);
    assert.equal(world.skyFrame.id,null);
    assert.equal(stats.region,null);
    assert.equal(world.getHeight(0,0),1);
    assert.equal(native.visible,false);
    for(let i=0;i<15;i++)tick(cut);
    assert.equal(timing.updates,0);
    for(let d=cut;d>0;d-=168)tick(d);
    assert.equal(stats.regionBlend,1);
    assert.equal(stats.region,id);
    assert.equal(native.visible,true);
    assert.equal(world.getHeight(0,0),43);
    assert.deepEqual(root.children,[native]);
    assert.equal(timing.built,1);
    assert.equal(timing.freed,0);
    world.dispose();
    assert.equal(timing.freed,1);
  }
  for(const reason of ['depart','reverse','distant','dispose','below','timeout']){
    const {world,tick,stats,root,timing}=await fixture();
    if(reason==='depart'){
      for(let d=0;d<=cut;d+=168)tick(d);
    }else if(reason==='distant')tick(cut+90000);
    else if(reason==='below')tick(cut,600);
    else{
      tick(cut);
      assert.equal(stats.retainedRegion,id);
      if(reason==='reverse'){tick(cut-128);tick(cut+150);}
      if(reason==='dispose')world.dispose();
      if(reason==='timeout'){
        const real=performance.now.bind(performance);
        Object.defineProperty(performance,'now',{configurable:true,value:()=>real()+8000});
        try{tick(cut);}finally{delete performance.now;}
      }
    }
    assert.equal(timing.freed,1,reason);
    assert.equal(root.children.length,0);
    if(reason!=='dispose')world.dispose();
    assert.equal(timing.freed,1);
  }
  console.log('PASS',id,'one resident scene after a nearby inbound cut, normal release, reversal, timeout and teardown');
}

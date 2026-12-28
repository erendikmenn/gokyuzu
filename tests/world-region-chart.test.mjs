import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';

const ist={lon:28.97,lat:41.02},sf={lon:-122.4,lat:37.78};
const regions=regionCatalog({loadJSON:async u=>JSON.parse(await readFile(u,'utf8'))});
const camera=new PerspectiveCamera();
for(const [id,image,utm] of [['sf','bay-map',routeProjection(ist,sf)],['ist','ist-map',routeProjection(sf,ist)]]){
  const {grid,region}=await regions.read(id);
  const bounds=JSON.parse(await readFile('src/ui/assets/'+image+'.json','utf8'));
  const {minX,maxX,minZ,maxZ}=region.local;
  for(const key of ['minX','maxX','minZ','maxZ'])assert.equal(region.local[key],bounds[key]);
  const xc=(minX+maxX)/2,zc=(minZ+maxZ)/2;
  function position(x,z,y){
    const ll=grid.point(x,z),[u,n]=utm.fwd(ll.lon,ll.lat);
    return {x:u,z:-n,y};
  }
  const ctx={focus:position(xc,zc,10330),map:{utm,fields:[],regions},loader:{loadJSON:async()=>({})}};
  const world=streamRegions(ctx,{object:new Group(),stats:{},showGlobe(){},update(){},dispose(){},updateSigns(){}},
    {[id]:{id,mapImage:image,assets:id+'/',data:id+'/'}},{
      async terrain(){return {object:new Group(),tree:{},update(){},dispose(){}};},layers:[],
    });
  await world.ready;
  function chart(x,z,y){
    const p=position(x,z,y);
    camera.position.copy(p);
    world.update(1/60,camera);
    assert.equal(world.stats.region,id);
    return world.chartAt(p);
  }
  for(const [x,z] of [[minX-700,zc],[maxX+700,zc],[xc,minZ-700],[xc,maxZ+700]]){
    assert.equal(chart(xc,zc,10330).image,image);
    const outside=chart(x,z,10330);
    assert.equal(typeof outside.image,'function');
    assert.equal(chart(x+200,z,10330),outside);
  }
  assert.equal(typeof chart(xc,maxZ-8200,10330).image,'function');
  assert.equal(chart(xc,maxZ-8200,50).image,image);
  world.dispose();
}
console.log('PASS SF and Istanbul native chart bounds, rotated approaches, altitude and re-entry');

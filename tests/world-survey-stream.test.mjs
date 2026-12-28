import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera, Mesh, ShaderMaterial } from 'three';
import { surveyDistance } from '../src/maps/world/tr-survey.js';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';

const regions=regionCatalog({loadJSON:async url=>JSON.parse(await readFile(url,'utf8'))});
const tr=await regions.read('tr'), city=await regions.read('ist');
const sites=[[28.97,41.02],[29.57,41.01],[30.41,40.75],[32.85,39.92],[29.12,36.54],[39.72,41],[43.4,38.5],[27.14,38.4],[35.5,38.7]];
for(const [lon,lat] of sites)assert.ok(surveyDistance({lon,lat})<0,lon+' '+lat);
for(const [lon,lat] of [[2.35,48.85],[44.8,41.69],[27.91,43.21],[32,35.99],[-122,37]]){
  assert.ok(surveyDistance({lon,lat})>10000,lon+' '+lat);
}
for(const a of tr.runways.airports){
  const p=tr.grid.point(a.center.x,a.center.z);
  assert.ok(surveyDistance(p)<3500,a.icao);
}
for(const x of [-28000,0,31000])for(const z of [-35000,0,20000]){
  assert.deepEqual(tr.grid.point(x,z),city.grid.point(x,z));
}
const utm=routeProjection({lon:28.75,lat:41.27},{lon:-122.37,lat:37.61});
function at(lon,lat){
  const [x,n]=utm.fwd(lon,lat);return {x,z:-n,y:6096};
}
const object=new Group(),globe=new Group(),camera=new PerspectiveCamera();
globe.name='global-surface';
globe.add(new Mesh(undefined,new ShaderMaterial({transparent:true,defines:{WORLD_FLIGHT:1},
  vertexShader:'#include <logdepthbuf_vertex>',fragmentShader:'#include <colorspace_fragment>'})));
object.add(globe);
const registry=Object.fromEntries(['sf','ist','tr'].map(id=>[id,{id,assets:id+'/',data:id+'/',
  includesIstanbul:id==='tr',load:async()=>({MAP:{mapImage:id+'-map'}})}]));
let builds=0;
const focus=at(28.97,41.02),fields=[];
const terrain=streamRegions({focus,map:{utm,regions,fields:[]},loader:{loadJSON:async()=>({})}},
  {fields,object,stats:{},showGlobe(v){globe.visible=v;},getHeight:()=>1,update(){},updateSigns(){},dispose(){}},
  registry,{async terrain(){builds++;return {object:new Group(),tree:{},update(){},getHeight:()=>43,dispose(){}};},layers:[]});
await terrain.ready;
assert.equal(terrain.chartAt(focus).image,'ist-map');
assert.equal(terrain.chartAt(focus).assets,'tr/');
const root=object.getObjectByName('native-region-tr');
let frames=0;
function tick(p){camera.position.copy(p);terrain.update(.05,camera);}
for(const [lon,lat] of [[32.86,39.9],[29.06,40.98],[27.14,38.43],[29.12,36.54],[32.86,39.9],[39.71,39.74],[43.4,38.5]]){
  const p=at(lon,lat),q=camera.position.clone();
  if(!frames)q.copy(focus);
  for(let k=1;k<=1500;k++){
    const pos=q.clone().lerp(p,k/1500);
    tick(pos);
    assert.equal(terrain.stats.region,'tr',JSON.stringify(utm.inv(pos.x,-pos.z)));
    assert.equal(terrain.stats.regionBlend,1);
    assert.equal(terrain.getHeight(pos.x,pos.z),43);
    assert.ok(!globe.visible&&root.visible);
    frames++;
  }
}
assert.equal(builds,1);
assert.equal(terrain.stats.regionMounts,1);
const p=at(43.4,38.5);
fields.push({...p,radius:1000});
tick(p);
assert.equal(terrain.stats.regionBlend,1,'high cruise should not lose scenery over an unmodelled strip');
p.y=120;
for(let i=0;i<40;i++)tick(p);
assert.equal(terrain.getHeight(p.x,p.z),1);
assert.equal(terrain.stats.regionBlend,0);
// LTFM towards KSFO crosses a concave edge of the detailed Black Sea
// coastline. Stay on the middle imagery through the gap, then fade once.
fields.length=0;
const ist=at(28.75,41.27);
for(let i=0;i<40;i++)tick(ist);
let previous=1;
const mounts=terrain.stats.regionMounts;
for(let m=0;m<=145000;m+=160){
  tick({x:ist.x-.392*m,z:ist.z-.92*m,y:ist.y});
  const weight=terrain.stats.regionBlend;
  if(m<90000)assert.equal(weight,1,'premature coastal fade at '+m);
  assert.ok(weight<=previous && previous-weight<.05,'unexpected imagery change at '+m);
  if(m>120000)assert.equal(weight,0,'outside survey at '+m);
  previous=weight;
}
assert.equal(terrain.stats.regionMounts,mounts);
tick(at(2,48));
assert.equal(root.parent,null);
terrain.dispose();
console.log('PASS',frames,'continuous samples, one terrain mount, original city sheet, all surveyed airports, foreign runway protection');

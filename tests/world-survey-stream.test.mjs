import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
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
let regionWeight;
object.add(globe);
const registry=Object.fromEntries(['sf','ist','tr'].map(id=>[id,{id,assets:id+'/',data:id+'/',
  includesIstanbul:id==='tr',load:async()=>({MAP:{mapImage:id+'-map'}})}]));
let builds=0;
const focus=at(28.97,41.02),fields=[];
let player;
const ctx={focus,map:{utm,regions,fields:[]},loader:{loadJSON:async()=>({})},player:()=>player};
const terrain=streamRegions(ctx,
  {fields,object,stats:{},showGlobe(v){globe.visible=v;},setRegionBlend(w){regionWeight=w;},
    getHeight:()=>1,update(){},updateSigns(){},dispose(){}},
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
// LCLK 04 hold short is on World pavement inside the Turkish regional
// imagery. Moving an overhead camera through 400 m briefly swapped the
// runway beneath a parked A350. One airborne tick cancels taxi clearance.
const hold=at(33.6113792,34.8648589);
fields.splice(0,fields.length,{...hold,icao:'LCLK',elevation:2.438,radius:2200});
ctx.playable=false;
player=null;
const park={...hold,y:7.98};
for(let i=0;i<40;i++)tick(park);
assert.equal(terrain.getHeight(park.x,park.z),1,'use focus until the first flight pose');
// Mobile WebKit defers scenery for three seconds after controls unlock.
// The very first live pose already belongs to the aircraft.
player=park;
for(let i=0;i<60;i++){
  tick({...hold,y:408});
  assert.equal(terrain.stats.region,null,'no camera-induced runway change during deferred scenery');
  assert.equal(terrain.getHeight(hold.x,hold.z),1);
}
ctx.playable=true;
for(const camera of [{...hold,y:408},{...hold,y:171},{...hold,z:hold.z+8000,y:5500},player]){
  for(let i=0;i<45;i++) {
    tick(camera);
    assert.equal(terrain.stats.region,null,'the camera must not substitute a regional runway at LCLK');
    assert.equal(terrain.getHeight(hold.x,hold.z),1);
    assert.equal(terrain.stats.regionBlend,0);
  }
}
player=hold;
for(let i=0;i<45;i++)tick({...hold,y:9});
assert.equal(terrain.stats.region,'tr','a low camera must not unload the regional survey in cruise');
player=null;
ctx.playable=false;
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
  assert.equal(regionWeight,weight);
  assert.equal(globe.visible,weight<1);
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

// Fly across different offshore notches. A straight departure used to
// fade in and back out again on the way to the same coverage boundary.
const {freeGrid}=await import('../src/maps/world/free-grid.js');
const departure=freeGrid(utm.inv(ist.x,-ist.z));
let count=0;
for(let hdg=315;hdg<=375;hdg++){
  const angle=hdg*Math.PI/180;
  let last=1;
  for(let metres=0;metres<=215000;metres+=250){
    const point=departure.inv(metres*Math.sin(angle),metres*Math.cos(angle));
    const coverage=surveyDistance(point,1);
    const weight=Math.min(1,Math.max(0,(10000-coverage)/12500));
    assert.ok(weight<=last+.00001,'coastal reversal '+hdg+'° at '+metres);
    assert.ok(last-weight<.035,'abrupt coastal exit '+hdg+'° at '+metres);
    last=weight;
    count++;
  }
  assert.equal(last,0);
}
console.log('PASS',count,'continuous cruise samples across 61 Black Sea departure headings');

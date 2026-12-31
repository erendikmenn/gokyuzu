import assert from 'node:assert/strict';
import { addHouses, measuredGardens } from '../src/maps/world/city-residential.js';
import { cityZones } from '../src/maps/world/city-zones.js';
import { makeCityMesh } from '../src/maps/world/city-mesh.js';
import { footprints } from '../src/maps/world/city-footprints.js';
import { fitToGrade } from '../src/maps/world/building-grade.js';
import { styleFor } from '../src/maps/world/city-styles.js';
import { canopy } from '../src/maps/world/city-canopy.js';

const span=2048;
const box=(a,b,c,d)=>[{x:a,y:b},{x:c,y:b},{x:c,y:d},{x:a,y:d},{x:a,y:b}];
const area=(kind,...rings)=>({type:3,properties:{class:kind},loadGeometry:()=>rings});
const road=(kind,paths,props={})=>({type:2,properties:{class:kind,...props},loadGeometry:()=>paths});
const layer=(...items)=>({extent:span,length:items.length,feature:i=>items[i]});
const streets=Array.from({length:32},(_,i)=>[{x:-24,y:32+i*64},{x:2072,y:32+i*64}]);
const site={landuse:layer(area('residential',box(0,0,span,span),box(260,90,340,1400).reverse()),
                           area('school',box(10,1610,2010,1820))),
  building:layer(area('house',box(900,45,935,85))),
  water:layer(area('lake',box(128,300,248,1600))),
  waterway:layer(road('river',[[{x:580,y:-20},{x:580,y:2100}]])),
  landcover:layer(area('wood',box(679,110,855,1600))),
  transportation:layer(road('minor',streets),road('rail',[[{x:435,y:-20},{x:435,y:2100}]]))};
const job={x:8964,y:7378,lat:32,size:1024,cityProfile:'high'};
const initial=()=>{
  const zones=cityZones(site,span);
  return footprints(site.building,span,job.x,job.y,zones);
};
const plans=initial(),measured=structuredClone(plans);
assert.equal(plans.length,1);
const count=addHouses(plans,site,span,job,span);
assert.ok(count>500 && count<=1500);
assert.deepEqual(plans.slice(0,1),measured);
const boxes=[],heights=new Set(),near=(a,b)=>a[0]<b[2]&&a[1]<b[3]&&b[0]<a[2]&&b[1]<a[3];
const excluded=[[260,90,340,1400],[10,1610,2010,1820],[128,300,248,1600],[574.5,0,585.5,2048],
  [679,110,855,1600],[433,0,437,2048],[879,24,956,106],...streets.map(([a,b])=>[a.x,a.y-2.8,b.x,b.y+2.8])];
for (const h of plans.slice(1)) {
  assert.ok(h.inferred);
  const r=h.rings[0];
  const b=[Math.min(...r.map(p=>p.x)),Math.min(...r.map(p=>p.y)),
           Math.max(...r.map(p=>p.x)),Math.max(...r.map(p=>p.y))];
  assert.ok(Math.min(b[0],b[1],span-b[2],span-b[3])>=5);
  assert.ok(!excluded.some(other=>near(b,other)));
  assert.ok(!boxes.some(other=>near(b,other)));
  boxes.push(b);heights.add(h.height);
}
assert.ok(heights.size>10);
// The same streets can receive a different mix of house plans without
// changing the measured neighbour. Test a dry latitude and a temperate
// one at actual z14 columns, including the notch on flat roofs.
const plansAt=(lon,lat)=>{
  const next=initial();
  const local={...job,x:Math.floor((lon+180)/360*16384),lat};
  const n=addHouses(next,site,span,local,span);
  assert.deepEqual(next.slice(0,1),measured);
  assert.ok(n>=500 && n<=1500);
  const roofs=new Map();
  let recessed=0;
  for (const h of next.slice(1)){
    const r=h.rings[0];
    const area=r.slice(1).reduce((a,p,i)=>a+p.y*r[i].x-p.x*r[i].y,0)/2;
    assert.ok(Math.abs(h.area-area)<.000001);
    assert.equal(h.corners,r.length-1);
    const style=styleFor(h,lat,lon);
    if(h.corners>4){recessed++;assert.ok(!style.pitched);}
    roofs.set(style.roof.name,(roofs.get(style.roof.name)||0)+1);
  }
  const city=makeCityMesh(next,cityZones(site,span),local,span,span);
  assert.ok(city.pos.every(Number.isFinite));
  return {recessed,roofs,n};
};
const gulf=plansAt(55.3,25.2),med=plansAt(27.1,38.4);
assert.ok(gulf.recessed>.25*gulf.n);
assert.ok(gulf.roofs.get('roof_gravel')+gulf.roofs.get('roof_membrane')>.9*gulf.n);
assert.ok(med.roofs.get('roof_tile')>.4*med.n);
const gardens=[];
const withGarden=initial();
addHouses(withGarden,site,span,job,span,gardens);
assert.deepEqual(withGarden,plans);
assert.ok(gardens.length>150 && gardens.length<=count*2);
const occupied=[...boxes,...excluded];
for(const {x,z} of gardens){
  const a=x+span/2,b=z+span/2,box=[a-2.5,b-2.5,a+2.5,b+2.5];
  assert.ok(!occupied.some(p=>near(box,p)),'garden clearance');
  occupied.push(box);
}
const survey=cityZones(site,span);
const forest=canopy(survey,job),combined=canopy(survey,job,gardens);
assert.deepEqual(combined.subarray(16,forest.length),forest.subarray(16));
assert.ok(combined.length>forest.length+100*12);
assert.deepEqual(canopy({...survey,landUse:()=>''},job,gardens),forest);
const noWood={...survey,vegetation:new Uint8Array(survey.vegetation.length)};
assert.ok(canopy(noWood,job,gardens).length>16);
assert.equal(canopy({...noWood,submerged:()=>true},job,gardens),undefined);
assert.equal(new DataView(combined.buffer).getUint32(12,true),(combined.length-16)/12);
for(const profile of ['high','medium','low','software']){
  const again=initial(),subset=[];
  addHouses(again,site,span,{...job,cityProfile:profile,night:true},span,subset);
  assert.deepEqual(again,plans.slice(0,again.length));
  assert.deepEqual(subset,gardens.slice(0,subset.length));
  const zones=cityZones(site,span);
  const city=makeCityMesh(again,zones,{...job,cityProfile:profile},span,span);
  assert.equal(city.inferred[0],1);
  const original=makeCityMesh(measured,zones,job,span,span);
  assert.deepEqual(city.anchors.subarray(0,3),original.anchors);
  assert.deepEqual(city.pos.subarray(0,original.pos.length),original.pos);
  assert.ok(Object.values(city).every(a=>a.buffer instanceof ArrayBuffer));
  const entry={source:city,mesh:{position:{x:0,z:0}},axes:[1,0,0,1]};
  const grade={};
  assert.equal(fitToGrade(grade,entry,city.anchors[2],city.anchors[5],0,5,()=>5,true),0);
  assert.ok(fitToGrade(grade,entry,city.anchors[2],city.anchors[5],0,5,x=>x-city.anchors[3]+5,true)>3.5);
}
for(const replacement of [{landuse:null},{landuse:layer(area('retail',box(0,0,span,span)))},
  {transportation:null},{aeroway:layer(area('apron',box(900,300,1100,400)))},
  ...['primary','rail','service','track'].map(c=>({transportation:layer(road(c,streets))})),
  ...['tunnel','bridge'].map(brunnel=>({transportation:layer(road('minor',streets,{brunnel}))}))]){
  assert.equal(addHouses([],{...site,...replacement},span,job,span),0);
}
assert.equal(addHouses(Array(200),site,span,job,span),0);

// A surveyed neighbourhood can be densely mapped but still contain only
// a few explicit park trees. Preserve every measured lot and forest byte.
const yards=[];
for(let v=0;v<32;v++)for(let u=0;u<60;u++){
  const x=16+u*33,y=9+v*64;
  yards.push(area('house',box(x,y,x+11,y+12)));
}
const district={...site,building:layer(...yards,area('house',box(-30,5,9,1000)))};
const suburban={...job,x:15063,lat:-33.8};
const boundaries=cityZones(district,span);
const surveyed=footprints(district.building,span,suburban.x,suburban.y,boundaries);
const prior=structuredClone(surveyed);
const vacantGardens=(job,site=district)=>{
  const trees=[];
  measuredGardens(surveyed,site,span,job,span,trees);
  return trees;
};
const planted=vacantGardens(suburban);
const dryHome={...prior[50],zone:'residential',base:0,height:7.5,tags:{building:'yes'}};
const roofNames=new Set();
for(let key=0;key<50000;key+=793) {
  const style=styleFor({...dryHome,key},31,54);
  assert.ok(!style.pitched);
  roofNames.add(style.roof.name);
  assert.ok(!style.wall.name.includes('siding'));
}
assert.deepEqual(roofNames,new Set(['roof_membrane','roof_gravel']));
const tiled=styleFor({...dryHome,tags:{'roof:material':'tiles','roof:shape':'gabled','roof:height':2}},31,54);
assert.equal(tiled.roof.name,'roof_tile');
assert.ok(tiled.pitched && tiled.gable && tiled.rise===2);
assert.equal(styleFor({...dryHome,tags:{'roof:material':'metal'}},31,54).roof.name,'roof_metal');
assert.ok(styleFor(dryHome,-33,151).pitched);
assert.ok(styleFor({...dryHome,zone:'industrial'},25,55).ground.name.includes('warehouse'));
assert.ok(planted.length>600 && planted.length<=2100,planted.length);
assert.deepEqual(surveyed,prior);
assert.deepEqual(planted,vacantGardens({...suburban,night:true}));
assert.deepEqual(planted.slice(0,120),vacantGardens({...suburban,cityProfile:'software'}));
assert.ok(vacantGardens({...suburban,x:10700,lat:25}).length<planted.length);
assert.deepEqual(vacantGardens(suburban,{...district,aeroway:layer({})}),[]);
const original=canopy(boundaries,suburban);
const withGardens=canopy(boundaries,suburban,planted);
assert.ok(withGardens.length>original.length);
assert.deepEqual(withGardens.slice(16,original.length),original.slice(16));
for(const g of planted) {
  const x=g.x+span/2,y=g.z+span/2;
  assert.ok(!g.dry);
  assert.ok(x>=5&&x<=span-5&&y>=5&&y<=span-5);
  assert.ok(!near([x-2,y-2,x+2,y+2],[0,5,9,1000]));
  assert.ok(Math.abs(y%64-32)>=4.8);
  assert.ok(!excluded.some((b,i)=>i!==6 && near([x-2,y-2,x+2,y+2],b)));
  const others=surveyed.some(h=>Math.abs(g.x-h.cx)<7.5 && Math.abs(g.z-h.cz)<8);
  assert.ok(!others);
}
console.log('PASS residential lots, surveyed yards, polygon holes, water, rail, apron, steep terrain, profile prefixes and original mesh');

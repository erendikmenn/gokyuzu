// Check approach light placement as shoreline measurements arrive and expire.
import assert from 'node:assert/strict';
import { Group } from 'three';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { createSurveyImagery } from '../src/maps/world/survey-imagery.js';
import { approachShore, runwayLights } from '../src/maps/world/world-airfield-lights.js';

const x=1620000,z=4520000;
const frame=stripFrame({width:40,surface:'ASP',ends:[
  {x,z,ident:'09'},{x:x+2100,z,ident:'27'},
]});

function make(night, compact, plan, runway=frame, coast=true) {
  const strip=new Group();
  const shore={ time:0, probes:0, water(px,pz) {
    shore.probes++;
    return shore.sample?.(px-x,pz-z)??null;
  }};
  const field={x,z,icao:'TEST',radius:2300,elevation:3,compact,shore:coast ? shore : undefined};
  const update=runwayLights(strip,[runway],field,night,null,plan);
  const {geometry}=strip.getObjectByName('apt-lights-TEST');
  // Capture every active attribute, including beam direction and night candela.
  const rows=()=>Array.from({length:geometry.instanceCount},(_,i)=>Object.values(geometry.attributes)
    .filter(a=>a.isInstancedBufferAttribute)
    .flatMap(a=>Array.from(a.array.subarray(i*a.itemSize,(i+1)*a.itemSize))));
  function tick(sample,d=0) {
    shore.sample=sample;
    shore.time+=.6;
    update(d);
    return rows();
  }
  return {strip,geometry,rows,tick,shore,update};
}

for(const night of [0,1]) for(const compact of [false,true]) {
  const {geometry,rows,tick,shore,update}=make(night,compact);
  const base=rows(), arrays=Object.values(geometry.attributes).map(a=>a.array);
  const inland=make(night,compact,null,frame,false);
  const unordered=rows=>rows.map(row=>row.join('/')).sort();
  assert.deepEqual(unordered(base),unordered(inland.rows()),'the same inland budget and optics');
  inland.update.dispose();
  assert.equal(base.filter(([,h])=>Math.abs(h-.32)<.001).length,70);
  const wet=(s,u)=>s< -100&&s> -140 || s>2240&&s<2260&&u>8;
  const expected=base.filter(([s])=>s> -100&&s<2240);
  assert.deepEqual(tick(wet,17000),base,'outside the draw range');
  const masked=tick(wet);
  assert.equal(masked.length,expected.length,'stop each approach on the first unsupported bar');
  assert.deepEqual(masked,expected,'a wet outer lamp removes the whole bar, then the isolated tail');
  assert.deepEqual(tick(()=>null),expected,'an unloaded page cannot restore unsupported lights');
  assert.deepEqual(tick(s=>s< -100),base.filter(([s])=>s> -100),'the reciprocal end can recover independently');
  const probes=shore.probes;
  for(let i=0;i<8;i++)update(0);
  assert.equal(shore.probes,probes,'no steady-frame resampling');
  assert.deepEqual(tick(()=>false),base,'confirmed dry land restores all original optics');
  assert.deepEqual(tick(()=>true),base.filter(([s])=>s>=0 && s<=2100),'keep all runway lights and guidance');
  Object.values(geometry.attributes).forEach((a,i)=>assert.equal(a.array,arrays[i]));
  update.dispose();
}

const displaced=make(1,false,null,{...frame,start:-125,finish:2180});
const paved=displaced.tick(()=>true);
assert.equal(paved.filter(([s,h])=>s< -10&&Math.abs(h-.05)<.001).length,12);
assert.equal(paved.filter(([s,h])=>s>2110&&Math.abs(h-.05)<.001).length,6);
displaced.update.dispose();

const surveyed=make(1,true,{pos:[-240,0,.32],types:[7],headings:[270],params:[0],papi:[]});
const explicit=surveyed.rows();
assert.deepEqual(surveyed.tick(()=>true),explicit);
assert.equal(surveyed.geometry.instanceCount,1,'an explicit regional plan is authoritative');
assert.equal(surveyed.shore.probes,0);
surveyed.update.dispose();

// A vector landing mask can be ready before the first terrain photograph.
// Exercise the same probe that gameTerrain supplies to the lamp geometry.
for(const night of [0,1]){
  const images=createSurveyImagery({initTexture(){}},{},{id:'low'});
  const floor={stats:images.stats,water:p=>images.water(p,q=>q.lon< -100 ? 1 : 0),beach:()=>false};
  const coast=approachShore(floor,{inv:(x,north)=>({lon:x,lat:north})});
  const airfield=make(night,true);
  try {
    assert.ok(!floor.stats.contactPages);
    const active=airfield.tick((s,u)=>coast.water(s,u,2));
    assert.equal(active.length,airfield.geometry.instanceCount);
    assert.ok(active.every(([s])=>s>=-100),'vector-only water must stop a generated approach');
    assert.ok(active.some(([s])=>s>2100),'the unknown reciprocal end remains as planned');
    floor.beach=()=>true;
    assert.equal(coast.water(-200,0,2),false);
    assert.equal(coast.water(-200,0,21),true);
    assert.equal(coast.water(200,0,2),null);
  } finally {airfield.update.dispose();images.dispose();}
}
console.log('PASS wet approach bars, displaced thresholds, regional plans, streaming and light budgets');

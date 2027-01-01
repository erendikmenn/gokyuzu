// The loader may poll surveyReady during its existing, bounded warm start.
// This test does not run a clock, an external queue or a renderer.
import assert from 'node:assert/strict';
import { Group } from 'three';
import { coverPlan } from '../src/maps/world/cover.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { sample } from './world-airfield-fixtures.mjs';

for (const regional of [undefined,'sf','ist','tr']) {
  const record=sample('SBGR'), utm=freeGrid(record);
  const {field,airport}=airportRecord(record,utm);
  const site=gameAirfield(new Group(),{...field,regional},[airport],utm);
  assert.ok(site.surveyReady && !site.needsTiles,'no extra wait for a resident or regional field');
  site.dispose();
}
function initialBoard(object,site) {
  const gate=site.gate;
  gate.inbound=true;   // (the ground services say so from the touchdown)
  const before=structuredClone(gate);
  const marker=object.getObjectByName('world-gate-'+gate.icao);
  const board=marker.getObjectByName(gate.label), locator=marker.getObjectByName('gate-locator');
  assert.ok(board.visible && !locator.visible,'no approach clone at the aircraft origin before the first tick');
  const start=board.position.clone();
  site.update(gate);
  assert.ok(board.visible && !locator.visible);
  site.update({x:gate.x+300,z:gate.z});
  assert.ok(locator.visible && locator.position.y>14,'activate only at approach distance');
  site.update(gate);
  assert.deepEqual(board.position,start);
  assert.deepEqual(site.gate,before);
}
for (const id of ['SBGR','KJFK','EGLL','LFPG']) {
  const record=sample(id),utm=freeGrid(record),{field,airport}=airportRecord(record,utm);
  const object=new Group(),site=gameAirfield(object,field,[airport],utm);
  initialBoard(object,site);
  site.dispose();
}
function fixture(lon,lat=-.0003,half=1400,ctx) {
  const utm=freeGrid({lon,lat});
  const airport={icao:'TEST',runways:[{width:45,surface:'ASP',ends:[
    {x:-154.5,z:half,ident:'36'},{x:-154.5,z:-half,ident:'18'},
  ]}]};
  const object=new Group(), site=gameAirfield(object,{id:airport.icao},[airport],utm,0,ctx);
  initialBoard(object,site);
  const t=coverPlan(utm.inv(site.gate.x,-site.gate.z),3);
  assert.ok(Math.hypot(site.gate.x,site.gate.z)<1e-8);
  return {object,site,t,utm};
}
for (const lon of [.0003,-179.9997]) {
  // The nearest four slots meet at the stand. Slot ids and completion
  // order are arbitrary. A null airport response confirms no airfield.
  const {site,t}=fixture(lon);
  const near=t.filter(p=>p.y<=8192 && p.x!==t[0].x+1);
  assert.equal(near.length,4);
  const [main,...others]=near;
  const old=structuredClone(site.gate);
  assert.ok(site.needsTiles && !site.surveyReady);
  const plan={tile:[main.x,main.y],taxi:[[10,25,4000,40]],apron:[]};
  site.install(main,plan);
  site.update(old);
  assert.ok(!site.surveyReady,'a gate-straddling tile is still missing');
  for (const p of others) site.install(p,null);
  site.update(old);
  assert.ok(site.surveyReady);
  site.install({...main,x:main.x+3,key:(main.x+3)+'-'+main.y},null);
  site.update(old);
  assert.ok(!site.surveyReady,'a reused slot cannot satisfy the old key');
  site.install(main,{...plan,tile:[main.x-1,main.y]});
  assert.ok(!site.surveyReady,'reject mismatched results');
  site.install(main,null);
  site.update(old);
  assert.ok(site.surveyReady,'no local data keeps the fallback');
  assert.deepEqual(site.gate,old);
  site.dispose();
}
globalThis.irtifaHasAsset=()=>false;
const {site}=fixture(.0003);
assert.ok(site.surveyReady,'offline areas without staged OSM cannot delay a start');
site.dispose();
delete globalThis.irtifaHasAsset;
console.log('PASS resident, regional, offline and streamed stand readiness across both tile seams');

// Wait for a staged terminal on the other side of the airport too. A
// live request outside the gate area, an off-chart building or a slot
// the renderer never asks for must not delay a parked start.
for (const live of [false,true]) for (const max of [4096,16384]) {
  globalThis.irtifaWorldLive=live;
  const renderer={capabilities:{maxTextureSize:max}};
  const halfTile=180/16384;
  const {site,utm}=fixture(halfTile,halfTile,3250,{renderer});
  const pos=utm.inv(site.gate.x,-site.gate.z);
  const all=coverPlan(pos,5),main=all[0];
  const tile=(i,j)=>all.find(t=>t.x===main.x+i && t.y===main.y+j);
  const inner=tile(1,0), outer=tile(2,0), outside=tile(2,2);
  const staged=new Set([main,inner,outer,outside].map(t=>'osm/'+t.key));
  globalThis.irtifaHasAsset=key=>staged.has(key);
  const plan=coverPlan(pos,max<8192 ? 3 : 5);
  const submit=(tile,survey)=>{
    site.install(plan.find(t=>t.key===tile.key),survey);
    site.update(site.gate);
  };
  submit(main,null);
  assert.equal(site.surveyReady,false,'a staged terminal outside the immediate gate tile is pending');
  submit(inner,undefined);
  assert.equal(site.surveyReady,false,'a city-only pass did not finish the airport survey');
  submit(inner,null);
  if (max>=8192) {
    assert.equal(site.surveyReady,false,'wide viewport also streams the far concourse');
    submit(outer,null);
  }
  assert.ok(site.surveyReady,'ignore unavailable coverage and distant buildings');
  site.dispose();
}
delete globalThis.irtifaWorldLive;
delete globalThis.irtifaHasAsset;
{
  const focus={x:65,z:0}, renderer={capabilities:{maxTextureSize:4096}};
  const {site,utm}=fixture(-.0002,180/16384,3250,{renderer,focus});
  const chart=coverPlan(utm.inv(focus.x,-focus.z),3);
  const start=coverPlan(utm.inv(site.gate.x,-site.gate.z),3);
  assert.notEqual(chart[0].key,start[0].key);
  globalThis.irtifaHasAsset=()=>true;
  for (const t of chart) site.install(t,null);
  site.update(focus);
  assert.ok(site.surveyReady,'parked camera across a seam uses its actual cover slots');
  site.dispose();
  delete globalThis.irtifaHasAsset;
}
console.log('PASS staged terminal window follows the renderer without waiting for distant network requests');

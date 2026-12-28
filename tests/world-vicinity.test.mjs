import assert from 'node:assert/strict';
import { fieldWindow } from '../src/maps/world/vicinity.js';
const batch=[];
let resident=[],released=[];
function rows(...ids) {
  return ids.map((icao,i)=>({icao,distanceM:2000+i*600,runways:[{length:3000}]}));
}
const start=rows('LTFM','KSFO');
const query=fieldWindow({anchors:start,find:()=>new Promise(r=>batch.push(r)),stats:{},limit:1,
  project:airport=>({airport}),mount:r=>r.airport,remove:a=>released.push(a.icao),
  changed:a=>resident=a.map(f=>f.icao)});
const move=x=>query.update({x:x*1000,z:0});
move(0);move(1);move(30);assert.equal(batch.length,2);
batch[1](rows('LTFM','KSFO','LFPG','LFPO'));await Promise.resolve();move(30);
assert.deepEqual(resident,['LFPG']);
batch[0](rows('KJFK'));await Promise.resolve();move(30);
assert.deepEqual(resident,['LFPG']);
move(200);batch[2]([]);await Promise.resolve();
assert.deepEqual(released,['LFPG']);
move(300);query.dispose();batch[3](rows('RJTT'));await Promise.resolve();move(301);
assert.deepEqual(resident,[]);assert.deepEqual(start.map(f=>f.icao),['LTFM','KSFO']);
console.log('PASS nearby field cap, immutable anchors, stale replies, eviction and disposal');
import { composeQueries } from '../src/sim/world-query.js';
import { nearbyRunways, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
const airport=(icao,x)=>({icao,runways:[{width:45,id:'18/36',ends:[
  {ident:'18',x,z:0,headingTrue:180},{ident:'36',x,z:2000,headingTrue:0}]}]});
const data={airports:[airport('LTFM',0)]}, ends=runwayEnds(data), origin=ends[0];
const sim=composeQueries({},[],data), paris=airport('LFPG',2100000);
assert.equal(sim.runwayAt(2100000,450),null);
nearbyRunways(data,[paris]);
const threshold=ends[2];
assert.equal(ends.length,4);
assert.equal(sim.runwayAt(2100000,450)?.airport,'LFPG');
nearbyRunways(data,[airport('LFPO',2150000),paris]);
assert.equal(ends[4],threshold);
assert.equal(sim.isOnRunway(2150000,520),true);
assert.equal(structuredClone(data).nearby,undefined);
nearbyRunways(data,[]);
assert.equal(runwayEnds(data),ends);
assert.equal(ends.length,2);
assert.equal(ends[0],origin);
assert.equal(sim.isOnRunway(0,520),true);
assert.equal(sim.isOnRunway(2100000,450),false);
assert.equal(sim.isOnRunway(2150000,520),false);
console.log('PASS airborne approach identity and runway contact follow the loaded fields');

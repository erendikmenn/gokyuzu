import assert from 'node:assert/strict';
import {createService,serviceSave} from '../src/maps/world/service.js';
const memory = new Map();
const slot = () => serviceSave(()=>({ getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k) }));
const a=slot(), b=slot();
assert.equal(a.read(),null);
const snap={v:1,mode:'full',from:'LTFM',to:'KJFK',ticks:343.5};
assert.equal(a.save(snap),true);
assert.deepEqual(slot().read(),snap);
assert.equal(b.finish(),false);
assert.equal(b.save({...snap,ticks:12}),false);
assert.equal(a.finish(),true);
assert.equal(slot().read(),null);
for(const bad of [{to:'x/../y'},{ticks:-1},{ticks:'1'},{mode:'bogus'},{ticks:1e18}]) {
  a.save({...snap,...bad});
  assert.equal(slot().read(),null);
}
console.log('PASS service slot validation and concurrent tabs');

function field(id,lat,lon) {
  const a={lat,lon};
  return {...a,id,type:'large_airport',elevationM:50,runways:[
    {a,b:{lat:lat+.03,lon},aIdent:'36',bIdent:'18',geometry:'precise',surface:'ASP',
      lengthM:3336,widthM:45,lengthSource:'reported'}]};
}
const pair=[field('WEST',41,28),field('EAST',40,36)];
const events=[];
const makeLeg=({phase,resumed})=>{
  events.push([phase,resumed]);
  return {frame(){},close(){},save(){}};
};
const trip=createService(pair,'full',null,makeLeg);
for (let i=0;i<520;i++) trip.frame(.1,16);
const copy=createService(pair,'full',JSON.parse(JSON.stringify(trip.snapshot())),makeLeg);
assert.ok(Math.abs(copy.totals.sim-trip.totals.sim)<1e-6);
assert.equal(copy.totals.real,trip.totals.real);
assert.equal(copy.totals.metres,trip.totals.metres);
assert.deepEqual(copy.state.point,trip.state.point);
assert.deepEqual(events.at(-1),['route',true]);
console.log('PASS restored in-flight HUD distance, real/simulated time and per-session counters');

function audit(rate) {
  const logs=[];
  const trip=createService(pair,'full',null,({phase})=>{
    const entry={phase,time:0,metres:0};
    logs.push(entry);
    return {frame(dt,sim,distance){entry.time+=sim;entry.metres+=distance;},close(){}};
  });
  for (let i=0;!trip.state.arrived&&i<90000;i++) trip.frame(.1,rate);
  assert.equal(trip.state.phase,'complete');
  return logs.map(({phase,time,metres})=>[phase,Math.round(time*100),Math.round(metres*10)]);
}
assert.deepEqual(audit(1),audit(16));
console.log('PASS phase duration and distance agree at 1x and 16x');

const older=slot();
const writer=slot();
assert.ok(writer.save(snap));
assert.equal(older.read(),null);
assert.deepEqual(older.refresh(),snap);
assert.ok(writer.finish());
assert.equal(older.read(),null);
console.log('PASS outdated tabs do not re-open a replaced or retired flight');

// A 165 Hz render loop can enclose a fixed physics step in a partial frame.
import {worldLeg} from '../src/maps/world/leg.js';
const parts=[];
const fast=createService(pair,'full',null,opts=>{
  const part=worldLeg(opts,null);
  parts.push(part);
  return part;
});
for (let i=0;i<200000&&!fast.state.arrived;i++) fast.frame(1/165,16);
assert.equal(fast.state.phase,'complete');
for (const k of ['sim','metres']) {
  const recorded=parts.reduce((n,leg)=>n+leg.totals[k],0);
  assert.ok(Math.abs(fast.totals[k]-recorded)<.001,k+' delta '+(fast.totals[k]-recorded));
}
console.log('PASS fixed-step leg telemetry at 165 Hz');

const tail=worldLeg({phase:'takeoff'},null);
tail.frame(1e-10,1e-10,1.41205832,1);
assert.equal(tail.totals.metres,1.41205832);
tail.frame(.0001,.0001,12,1);
assert.equal(tail.totals.metres,1.41205832);
const normal=worldLeg({phase:'route'},null);
normal.frame(1e-10,1e-10,1.41205832);
assert.equal(normal.totals.metres,0);

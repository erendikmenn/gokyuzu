import assert from 'node:assert/strict';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { plannedDeparture, startOptions } from '../src/maps/world/plan-gate.js';
import { startWorldRoute } from '../src/maps/world/game-route.js';
import { taxiStrips } from '../src/ground/runways.js';
import { landingEnds } from '../src/flight/assist.js';
import { offset } from '../src/ground/taxi-graph.js';
import { planTaxi } from '../src/ground/departure-path.js';
import wide from '../src/aircraft/a350/spec.js';

const strip=(aIdent,bIdent,lon)=>({aIdent,bIdent,a:{lat:52.325,lon},b:{lat:52.295,lon},
  widthM:60,lengthM:3338,surface:'ASP',geometry:'precise'});
const field={id:'EHAM',icao:'EHAM',lon:4.75,lat:52.31,elevationM:-3,
  runways:[strip('18R','36L',4.72),strip('18L','36R',4.78)]};
const opts={id:'a350',category:'airliner'};
const names=rows=>rows.map(e=>e.ident).sort();

for(const reverse of [false,true]) {
  const runways=field.runways.map(r=>reverse?
    {...r,a:r.b,b:r.a,aIdent:r.bIdent,bIdent:r.aIdent}:r);
  const site=worldAnchor({...field,runways});
  const airport=site.runways.airports[0], taxi=taxiStrips(airport);
  assert.equal(taxi.length,4,'crossing protection for both strips');
  assert.deepEqual(names(taxi.filter(e=>e.departure)),['18L','36L']);
  assert.deepEqual(names(landingEnds(site.runways)),['18R','36R']);
  assert.equal(plannedDeparture(airport,opts.id).ident,'36L');
  const displayed=startOptions(site.spawns,airport,opts).filter(s=>s.runwayEnd);
  assert.deepEqual(displayed.map(s=>s.runwayEnd).sort(),['18L','36L']);
  const r=taxi.find(t=>t.ident==='18R'),p=offset(r,20);
  const a={x:p.x-r.dz*200,z:p.z+r.dx*200,h:Math.atan2(r.dz,r.dx)*180/Math.PI};
  assert.ok(planTaxi([[a,p]],a,[{...r,departure:true}],wide,'18R'),'reachable control');
  assert.equal(planTaxi([[a,p]],a,[r],wide,'18R'),null);
  // A different field with identical runway designations keeps both
  // directions, even when the aircraft approaches from the south.
  const other={...field,id:'ZZZZ',icao:'ZZZZ',lat:52.19,
    runways:[{...runways[0],a:{lat:52.205,lon:4.73},b:{lat:52.175,lon:4.73}}]};
  const route=worldAnchor(other,{...field,runways});
  assert.equal(landingEnds(route.runways).filter(e=>e.airport==='ZZZZ').length,2);
  let final;
  const nav={user:[],clear(){},setPosition(){},setApproach(e){final=e;}};
  startWorldRoute(nav,route.runways,route.spawns[0],route.arrival,'airliner',{},opts.id);
  assert.equal(final.airport,'EHAM');
  assert.equal(final.ident,'36R','approach avoids the departure-only reciprocal');
}
const renamed=worldAnchor({...field,runways:[strip('18R','36X',4.72)]});
assert.equal(landingEnds(renamed.runways).length,2,'do not guess a changed reciprocal');
assert.equal(field.runways[0].a.departure,undefined);
console.log('PASS Schiphol active direction in spawn, planned gate, route, approach and taxi');

// Frankfurt publishes only takeoffs on 18, no operations on the
// reciprocal and only arrivals on its northwest strip. Preserve the
// entire surface for conflict detection, including the opposing end.
const frankfurt={...field,id:'EDDF',icao:'EDDF',runways:[
  strip('18','36',4.70),strip('07L','25R',4.72),
  strip('07C','25C',4.74),strip('07R','25L',4.76)]};
for(const reverse of [false,true]){
  const runways=frankfurt.runways.map(r=>reverse?
    {...r,a:r.b,b:r.a,aIdent:r.bIdent,bIdent:r.aIdent}:r);
  const site=worldAnchor({...frankfurt,runways});
  const airport=site.runways.airports[0],taxi=taxiStrips(airport);
  const departures=['07C','07R','18','25C','25L'];
  const arrivals=['07C','07L','07R','25C','25L','25R'];
  assert.equal(taxi.length,8,'both endpoints of every physical crossing');
  assert.deepEqual(names(taxi.filter(e=>e.departure)),departures);
  assert.deepEqual(names(landingEnds(site.runways)),arrivals);
  assert.ok(departures.includes(plannedDeparture(airport,opts.id).ident));
  const displayed=startOptions(site.spawns,airport,opts).filter(s=>s.runwayEnd);
  assert.deepEqual(displayed.map(s=>s.runwayEnd).sort(),departures);
}
const changed=worldAnchor({...frankfurt,runways:[strip('18','36R',4.70)]});
assert.equal(landingEnds(changed.runways).length,2);
assert.equal(taxiStrips(changed.runways.airports[0]).filter(e=>e.departure).length,2);
console.log('PASS Frankfurt one-way departure, arrival-only strip and crossing footprint');

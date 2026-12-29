import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { plannedDeparture } from '../src/maps/world/plan-gate.js';
import { createRoute } from '../src/nav/route.js';
import spec from '../src/aircraft/a350/spec.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';
import { gateLoad } from '../src/ground/gate-load.js';
import { routeWarning, routeLoad, routeProjection, startWorldRoute } from '../src/maps/world/game-route.js';
import { distanceM } from '../src/maps/world-airports/geo.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
globalThis.window=globalThis;
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null},configurable:true});
const {worldAnchor}=await import('../src/maps/world/game-map.js');
const sample=(id,lat,lon)=>({id,icao:id,lat,lon,elevationM:5,runways:[{
  a:{lon:lon+.016,lat},b:{lon:lon-.016,lat},aIdent:'28R',bIdent:'10L',
  geometry:'precise',lengthM:2700,widthM:60,surface:'CON',lengthSource:'reported',elevationM:5}]});
const points={LTFM:[41.275,28.752],KJFK:[40.641,-73.778],KSFO:[37.621,-122.379],RJTT:[35.55,139.78]};
const db=createWorldAirports({baseURL:'.cache/world-airports',loadJSON:async f=>JSON.parse(await readFile(f,'utf8'))});
const get=id=>process.argv.includes('--snapshot')?db.get(id):sample(id,...points[id]);
for (const id of ['LTFM','KJFK','RJTT']) {
  const a=await get(id), b=await get('KSFO'), utm=routeProjection(a,b);
  const [x,n]=utm.fwd(b.lon,b.lat), distance=distanceM(a,b);
  assert.ok(Math.abs(distance-Math.hypot(x,n))<.01);
  for(let j=0;j<=100;j++) {
    const p=utm.inv(x*j/100,n*j/100), [u,v]=utm.fwd(p.lon,p.lat);
    assert.ok(Math.hypot(u-x*j/100,v-n*j/100)<.001);
    assert.ok(Math.abs(distanceM(a,p)-distance*j/100)<.01);
  }
  const {runways,spawns,region}=worldAnchor(a,b),route=createRoute();
  const load=routeLoad(spec,runways,spawns[0]);
  assert.ok(load.fuel>30000 && load.mass<=spec.mass.mtow && !load.rangeWarning);
  assert.equal(load.mass-load.fuel,spec.mass.typical-spec.mass.fuelTypical);
  assert.equal(routeLoad(spec,runways,spawns.at(-1)),undefined);
  assert.ok(routeLoad(spec,runways,{x:-2e7,z:-2e7}).rangeWarning);
  const target=startWorldRoute(route,runways,spawns[0],'KSFO','airliner',{region});
  assert.equal(target.id,'KSFO'); assert.equal(route.approach.name,'KSFO 28R');
  assert.ok(route.hasActive && route.user.length>=4 && route.waypoints.every(p=>Number.isFinite(p.x+p.z)));
  for (const r of runways.airports[1].runways) for(const e of r.ends) assert.ok(distanceM(e,utm.inv(e.x,-e.z))<.01);
  console.log('PASS',id,'→ KSFO',Math.round(distance/1000),'km',route.approach.name,route.length,'fixes');
}

// With a 9 t default both narrow-bodies ran dry before reaching the Bay.
// At high fuel load the simulator burned 11.8 t and 13.2 t gate to gate.
for(const [jet,burn] of [[a320neo,11800],[b737,13200]]) {
  const m=jet.mass, dry=m.typical-m.fuelTypical;
  const jfk=await get('KJFK'), sfo=await get('KSFO'), ist=await get('LTFM');
  const {runways,spawns}=worldAnchor(jfk,sfo);
  const start=spawns[0], plan=routeLoad(jet,runways,start);
  assert.ok(plan.fuel>=burn+2000 && plan.fuel<m.fuelCapacity && !plan.rangeWarning);
  assert.equal(plan.mass-plan.fuel,dry);
  assert.ok(plan.mass<=m.mtow);
  assert.equal(gateLoad(jet,plan,false).fuel,plan.fuel);
  assert.equal(gateLoad(jet,plan,true).initial.fuel,plan.fuel);
  assert.equal(routeLoad(jet,runways,spawns.at(-1)),undefined);
  assert.equal(routeLoad(jet,worldAnchor(jfk).runways,start),undefined);
  const local=routeLoad(jet,runways,runways.airports[1].center);
  assert.deepEqual(local,{fuel:m.fuelTypical,mass:m.typical,rangeWarning:false});
  const long=worldAnchor(jfk,ist), limited=routeLoad(jet,long.runways,long.spawns[0]);
  assert.ok(limited.rangeWarning && limited.fuel===m.fuelCapacity && limited.mass<=m.mtow);
  const card={id:jet.id,name:jet.name,category:jet.category};
  assert.match(routeWarning(long.runways,card,long.spawns[0]),/Yakıt yetmeyebilir.*yükle.*yedek/);
  assert.equal(routeWarning(long.runways,card,long.spawns[0],true),'');
  assert.equal(routeWarning(long.runways,card,long.spawns.at(-1)),'');
  assert.equal(routeWarning(runways,card,start),'');
  const lowReserve={...jet,mass:{...m,mtow:plan.mass-1000}};
  assert.match(routeWarning(runways,lowReserve,start),/Yedek yakıt eksik/);
  const payload={...jet,mass:{...m,mtow:dry+10500}};
  assert.deepEqual(routeLoad(payload,runways,start),{fuel:10500,mass:payload.mass.mtow,rangeWarning:true});
  assert.equal(routeLoad({id:'f16'},runways,start),undefined);
}
console.log('PASS both narrow-body loads include the JFK–SFO reserve and respect payload and tank limits');

const short=sample('TINY',42,30);
short.runways[0].widthM=18;
const check=worldAnchor(sample('BASE',42,14),short);
const trip=createRoute();
assert.ok(routeWarning(check.runways,spec));
startWorldRoute(trip,check.runways,check.spawns[0],'TINY','airliner',{},'a350');
assert.ok(!trip.approach && trip.hasActive);
console.log('PASS narrow strip is an overflight without an automatic approach');

// The gate pose faces the building. Dispatch must use the selected runway
// threshold and replace the whole procedure if taxi switches to its reciprocal.
const departure = { x: 500, z: 3150, heading: Math.PI, ident: '18' };
const dep = worldAnchor(sample('BASE',42,14),sample('DEST',47,16));
const chart = createRoute();
const gate = { gate: true, x: 1200, z: 790, heading: .2 };
for (const heading of [Math.PI, 0]) {
  startWorldRoute(chart, dep.runways, gate, 'DEST', 'airliner',
    {departureRunway:{ ...departure, heading }}, 'a350');
  assert.equal(chart.origin.x, departure.x);
  assert.equal(chart.origin.z, departure.z);
  assert.equal(chart.activeWaypoint.name, 'TIRMAN');
  assert.ok(Math.abs(chart.activeWaypoint.x-departure.x)<.01);
  assert.equal(chart.activeWaypoint.z, departure.z-14500*Math.cos(heading));
  assert.ok(chart.user.length <= 256 && chart.user.some(w=>w.via));
  assert.equal(chart.user.filter(w=>w.departure==='TIRMAN').length,1);
}
console.log('PASS departure vectors start at selected runway and replace prior taxi assignment');

// KSEA and other fields have only mixed asphalt/concrete strips. A strip
// offered at the gate must be eligible for an approach on the return leg.
for (const [surface,width,ok] of [['PEM',45,true],['PEM',40,false],['PEMM',60,false]]) {
  const field=sample('MIXD',47,-122);
  Object.assign(field.runways[0],{surface,widthM:width});
  const peer=sample('PEER',49,-123);
  const {runways,spawns}=worldAnchor(peer,field), plan=createRoute();
  assert.equal(!!plannedDeparture(runways.airports[1],'a350'),ok);
  assert.equal(!routeWarning(runways,spec),ok);
  startWorldRoute(plan,runways,spawns[0],'MIXD','airliner',{},'a350');
  assert.equal(plan.approach?.rw.airport==='MIXD',ok);
}
console.log('PASS mixed-pavement departure and arrival respect width and surface limits');

// A dispatch level can round either up or down in the arrival's 100 ft
// samples. Stay at the original cruise target through its first level
// turn and straight until a genuinely lower crossing is requested.
for (const offset of [3.3, 4.5, 5, 20]) {
  const leg=worldAnchor(sample('BASE',42,14),sample('DEST',42,14+offset));
  const route=createRoute();
  startWorldRoute(route,leg.runways,gate,'DEST','airliner',{
    departureRunway:{x:0,z:0,heading:Math.PI/2}
  },'a350');
  const entry=route.user.findIndex(w=>w.via), cruise=route.user[entry-1];
  assert.ok(cruise.dispatch && cruise.spd==null);
  for (const p of route.user.slice(entry,entry+2)) {
    assert.equal(p.alt,cruise.alt,'continuous altitude into the arrival');
    assert.equal(p.spd,null,'carry automatic speed through the level portion');
  }
  assert.ok(route.user.slice(entry).some(w=>w.alt<cruise.alt && w.spd>0));
  route.setSpeed(cruise.id,{ias:125});
  route.move(cruise.id,cruise.x+5,cruise.z);
  assert.equal(cruise.spd,125);
  assert.ok(route.user[entry].spd>130,'do not copy a manual speed into the arrival');
}
console.log('PASS automatic cruise continues to descent and preserves manual edits');

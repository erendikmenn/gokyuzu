// An unplanned departure comes back to the original airfield after the
// free-flight projection has moved. Use the real terrain, runway and flight
// code. No physical aircraft state is teleported during the landing test.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { card, net, quality, seconds } from './small-world.mjs';
import { sample } from './world-airfield-fixtures.mjs';
import { worldAnchor, airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { freeDeparture } from '../src/maps/world/free-airfield.js';
import { distanceM } from '../src/maps/world-airports/geo.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { createSFWorld } from '../src/world-sf/index.js';
import { runwayUnder } from '../src/flight/assist.js';
import { approachGeometry, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createRoute } from '../src/nav/route.js';
import { createFixedWingModel } from './fdm.mjs';
import wide from '../src/aircraft/a350/spec.js';

globalThis.matchMedia=()=>({matches:false});
THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
globalThis.irtifaStage={};
globalThis.irtifaEarth='earth.webp';
globalThis.irtifaWorldLive=true;
globalThis.irtifaSurface=()=>null;
for(const f of ['assets/sf/terrain/detail.png','assets/sf/terrain/waves.png','earth.webp'])
  net.files.set(f,new Uint8Array(8));
const source={...sample('LFPG'),elevationM:119};
const from=(map,p)=>map.utm.inv(p.x,-p.z);
const start={x:0,z:0,y:10842};
const position=(x,z)=>({x,z,y:10842});
function fixture(){
  return {id:'world',...worldAnchor(source),regions:{},findFields:async()=>[],projectField:airportRecord};
}
async function create(map,p=start){
  const renderer=card();
  renderer.capabilities.maxTextureSize=1024;
  renderer.copyTextureToTexture=()=>{};
  return createSFWorld({renderer,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(55,1,.5,100000),
    map,runways:map.runways,slowLine:null,quality:quality('low',14,{shadows:false}),focus:p,night:false});
}
function check(world,map) {
  const {runways,terrain}=world;
  const actual=runways.airports[0],end=runwayEnds(runways)[0];
  const expected=airportRecord(source,map.utm).airport;
  assert.ok(distanceM(from(map,actual.center),source)<.001);
  assert.ok(distanceM(from(map,{x:end.px,z:end.pz}),source.runways[0].a)<.001);
  assert.ok(terrain.object.getObjectByName('LFPG 08L/26R'));
  assert.equal(terrain.fields.length,1);
  assert.equal(terrain.object.children.filter(o=>o.name==='departure-LFPG').length,1);
  const field=terrain.fields[0], gate=worldGate(expected,map.utm);
  assert.ok(gate && field.gate && gate.id===field.gate.id);
  for(const p of [field.gate,field.gate.stop]) {
    const station=p===field.gate?gate:gate.stop;
    assert.ok(Math.hypot(p.x-station.x,p.z-station.z)<.001);
  }
  assert.equal(terrain.levelAt(actual.center.x,actual.center.z),2);
  for(const offset of [90,200,1300,3500]) {
    const x=end.px+end.dx*offset, z=end.pz+end.dz*offset;
    assert.equal(world.getGroundHeight(x,z),source.elevationM);
    assert.equal(world.isWater(x,z),false);
    assert.equal(world.isOnRunway(x,z),true);
    assert.equal(runwayUnder(runways,x,z,end.course),end);
    assert.ok(Math.abs(approachGeometry(end,x,z).lateral)<.001);
  }
}
function land(world) {
  const end=runwayEnds(world.runways)[0];
  const x=end.x-1800*end.dx, z=end.z-1800*end.dz;
  const flight=createFixedWingModel(wide,{contacts:wide.contacts});
  let touchdown;
  flight.on('touchdown',v=>{touchdown=v;});
  flight.reset({x,z,heading:end.course,altitude:approachGeometry(end,x,z).gsAlt},world,{approach:true});
  flight.command('autopilot');
  const input={throttle:0,brake:0,pitch:0,roll:0,yaw:0};
  try{
    for(let i=0;i<60*65&&!touchdown;i++){
      if(flight.pendingThrottle!=null){input.throttle=flight.pendingThrottle;flight.pendingThrottle=null;}
      flight.step(1/60,input,world);
      assert.ok(!flight.crashed,flight.crashReason);
    }
    assert.equal(touchdown?.onRunway,true);
    assert.ok(world.isOnRunway(flight.position.x,flight.position.z));
  } finally { flight.dispose?.(); }
}

const map=fixture(), world=await create(map);
const {runways,terrain}=world;
const list=runwayEnds(runways), end=list[0], apron=terrain.fields[0];
const route=createRoute();
route.setPosition(302000,-10000,Math.PI);
const manual=route.add(70100,-24000);
route.setApproach(end,'airliner');
const fixes=[...route.approach.points], dist=fixes.map(f=>approachGeometry(end,f.x,f.z));
terrain.trackFreeRoute(route);
check(world,map);

// 300 km out and back. A stale ellipsoid origin places the strip more
// than 800 m away from its survey here, even without a very long trip.
for(let i=1;i<=300;i++)terrain.preparePosition(position(i*1000,0));
assert.equal(terrain.fields.length,0);
assert.equal(terrain.object.getObjectByName('LFPG 08L/26R'),undefined);
for(let i=299;i>=0;i--)terrain.preparePosition(position(i*1000,0));
assert.equal(map.utm.revision,1);
assert.ok(distanceM(from(map,start),source)>800);
assert.notEqual(apron,terrain.fields[0]);
assert.equal(runwayEnds(runways),list);
assert.equal(list[0],end);
assert.equal(route.approach.rw,end);
assert.equal(route.user[0],manual);
assert.deepEqual([manual.x,manual.z],[70100,-24000]);
for(const [i,p] of fixes.entries()){
  const at=approachGeometry(end,p.x,p.z);
  assert.equal(p,route.approach.points[i]);
  assert.ok(Math.abs(at.along-dist[i].along)<.001 && Math.abs(at.lateral-dist[i].lateral)<.001);
}
check(world,map);
land(world);

terrain.resetOrigin();
terrain.preparePosition(start);
assert.equal(map.utm.frame,null);
assert.ok(distanceM(from(map,start),source)<.001);
check(world,map);

const p={...start}, prior={x:end.x+350*end.dx,z:end.z+350*end.dz};
assert.ok(world.isOnRunway(prior.x,prior.z));
for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
  for(let i=0;i<12;i++){
    p.x+=dx*100000;p.z+=dz*100000;
    terrain.preparePosition(p);
  }
}
const saved={...p,...from(map,p)},frame=JSON.parse(JSON.stringify(map.utm.frame));
assert.ok(distanceM(saved,source)>27000);
assert.ok(!world.isOnRunway(prior.x,prior.z));
assert.equal(runwayUnder(runways,prior.x,prior.z,end.course),null);
check(world,map);
land(world);
terrain.dispose();
assert.equal(terrain.object.parent,null);

const reload=fixture();
assert.ok(reload.utm.restore(frame,saved));
const restored=await create(reload,saved);
const station=restored.terrain.fields[0], rev=reload.utm.revision;
assert.ok(reload.utm.restore(frame,saved));
restored.terrain.preparePosition(saved);
assert.equal(reload.utm.revision,rev);
assert.equal(restored.terrain.fields[0],station);
check(restored,reload);
land(restored);
let disposed=0;
const release=station.dispose;
station.dispose=()=>{disposed++;release();};
restored.terrain.dispose();
assert.equal(disposed,1,'releasing nearby slots must not remove the primary from the disposal pass');

const trip=worldAnchor(source,sample('KJFK'));
assert.equal(freeDeparture({map:{...trip,projectField:airportRecord},runways:trip.runways}),null);
console.log('PASS free return, datum reset, checkpoint, A350 wheels, approach references and gate');

// A continuously dense area can keep a nearby airport in view until the
// second, mandatory (560 km) grid handoff. Place three fixture strips
// north/south of the crossing. Their lateral errors grow with distance.
{
  const map=fixture(), {utm,runways}=map;
  function offset(id,z) {
    const field=sample(id), local=freeGrid(field);
    function transfer(p) {
      const [x,n]=local.fwd(p.lon,p.lat);
      return utm.inv(560000+x,n-z);
    }
    return {...field,...transfer(field),distanceM:z,elevationM:92,
      runways:field.runways.map(r=>({...r,a:transfer(r.a),b:transfer(r.b)}))};
  }
  const records=[offset('SBGR',4000),offset('EGLL',17000),offset('YSSY',30000)];
  map.findFields=async()=>records;
  const world=await create(map), t=world.terrain;
  const pos=position(556000,0);
  t.updateSigns(pos);
  for(let i=0;i<records.length;i++){
    await seconds(.11);
    t.updateSigns(pos);
  }
  const ends=runwayEnds(runways).filter(e=>e.airport==='YSSY');
  assert.equal(ends.length,2);
  const route=createRoute();
  t.trackFreeRoute(route);
  route.setPosition(pos.x,pos.z,0);
  route.setApproach(ends[0],'airliner');
  const fixes=route.approach.points.map(p=>approachGeometry(ends[0],p.x,p.z));
  assert.equal(t.fields.length,4);
  t.preparePosition(pos);
  assert.equal(utm.revision,0);
  pos.x=560001;
  t.preparePosition(pos);
  assert.equal(utm.revision,1);
  assert.equal(t.fields.length,3);
  assert.equal(route.approach.rw,ends[0]);
  for(const [i,p] of route.approach.points.entries()){
    const at=approachGeometry(ends[0],p.x,p.z);
    assert.ok(Math.abs(at.along-fixes[i].along)<.001 && Math.abs(at.lateral-fixes[i].lateral)<.001);
  }
  for(const record of records){
    const ref=runwayEnds(runways).find(e=>e.airport===record.id);
    const gate=t.fields.find(f=>f.gate?.icao===record.id).gate;
    const current=airportRecord(record,utm).airport;
    const stop=worldGate(current,utm).stop;
    assert.ok(Math.hypot(stop.x-gate.stop.x,stop.z-gate.stop.z)<.001);
    const a=record.runways[0].a;
    const [x,n]=utm.fwd(a.lon,a.lat);
    assert.ok(Math.hypot(ref.px-x,ref.pz+n)<.001);
    assert.equal(world.runwayAt(x+ref.dx*600,-n+ref.dz*600)?.airport,record.id);
    assert.equal(t.object.children.filter(o=>o.name==='nearby-'+record.id).length,1);
  }
  t.resetOrigin();t.preparePosition(start);
  assert.equal(t.fields.length,1);
  assert.equal(runways.nearby.length,0);
  t.dispose();
}
console.log('PASS nearby fields at the mandatory free-flight grid handoff');

// Unplanned diversion. The runway leaves the resident airport list while
// crossing several grids, including with an unsurveyed departure.
for (const field of [source,{...source,runways:[]}]) {
  const map={...worldAnchor(field),projectField:airportRecord}, {runways,utm}=map;
  const departure=freeDeparture({map,runways,fields:[],mount(){},remove(){},changed(){}});
  const survey=()=>runwayEnds({airports:[airportRecord(sample('EGLL'),utm).airport]})[0];
  const route=createRoute(), end=survey();
  route.setPosition(0,0,0);
  assert.ok(route.setApproach(end,'airliner'));
  departure?.track(route);
  const seq=route.seq,version=route.editVersion;
  for (const [lon,lat] of [[-.9,51.3],[-7,53.3],[-3.5,56],[-.9,51.47]]) {
    const [x,north]=utm.fwd(lon,lat), p={x,z:-north};
    assert.ok(utm.follow(p));
    departure?.prepare(p);
    const fresh=survey(), threshold=route.approach.points.at(-1);
    assert.ok(Math.hypot(threshold.x-fresh.x,threshold.z-fresh.z)<.01,'diversion stayed on the surveyed threshold');
    assert.ok(Math.abs(end.course-fresh.course)<1e-7);
    assert.equal(route.seq,seq);
    assert.equal(route.editVersion,version);
  }
}
console.log('PASS unplanned approach follows the physical runway after it streams out');

// Let the real field window unload and publish the airport again, just as
// the pilot sees it in free flight. Neither slot order nor a matching name
// alone is enough for the autopilot's selected runway.
{
  const map=fixture(), airport=sample('EGLL');
  map.findFields=async p=>[{...airport,distanceM:distanceM(p,airport)}];
  const world=await create(map), t=world.terrain, ends=runwayEnds(map.runways);
  async function visit(lon,lat) {
    const [x,n]=map.utm.fwd(lon,lat), p=position(x,-n);
    t.preparePosition(p);
    t.updateSigns(p);await seconds(.11);t.updateSigns(p);
  }
  await visit(airport.lon,airport.lat);
  const selected=ends.find(e=>e.airport==='EGLL');
  assert.ok(selected,'on the first visit the diversion is resident');
  const route=createRoute();
  t.trackFreeRoute(route);
  route.setPosition(0,0,0);
  assert.ok(route.setApproach(selected,'airliner'));
  const {editVersion,seq}=route;
  await visit(-3.5,56);
  assert.ok(!ends.some(e=>e.airport==='EGLL'),'outside the resident window');
  await visit(airport.lon,airport.lat);
  assert.equal(runwayEnds(map.runways),ends);
  assert.equal(ends.filter(e=>e.name===selected.name).length,1);
  assert.equal(ends.find(e=>e.name===selected.name),selected,'the same runway object returns');
  assert.equal(route.approach.rw,selected);
  assert.equal(route.editVersion,editVersion);
  assert.equal(route.seq,seq);
  const threshold=route.approach.points.at(-1);
  assert.ok(Math.hypot(threshold.x-selected.x,threshold.z-selected.z)<.01);
  t.dispose();
}
console.log('PASS reloaded airport restores the selected runway to the live approach table');

process.exit(0);

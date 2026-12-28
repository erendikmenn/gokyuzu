// Optional long test. Run from the checkout with the offline airport catalogue.
// node tests/ground-world-flight.mjs LTFM KSFO [--wasm]
// node tests/ground-world-flight.mjs LTFM LTFJ --chart=path/to/taxi-pages [--wasm]
// node tests/ground-world-flight.mjs LFPG LFPO [--wasm]
// node tests/ground-world-flight.mjs SBGR KJFK [--wasm]
// node tests/ground-world-flight.mjs YSSY KSFO --chart=path/to/taxi-pages [--wasm]
// A pilot-selected approach can be tested with --arrival=17L.
// Real flight host, markings, buttons and dispatch. Native airport colliders
// for Istanbul and San Francisco. No city collisions at other airports.
// Flat airport elevations instead of a renderer, no en-route terrain or audio.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Scene } from 'three';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { parkedColliders } from './ground-parked.mjs';
import { openTaxiPaths } from '../src/ground/stands.js';
import { distance, groundField, groundGame, models } from './ground-game.mjs';
import spec from '../src/aircraft/a350/spec.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { BAG, gateLoad } from '../src/ground/gate-load.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { routeLoad, startWorldRoute } from '../src/maps/world/game-route.js';
import { followDeparture, plannedDeparture } from '../src/maps/world/plan-gate.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { createRoute } from '../src/nav/route.js';

const args=process.argv.slice(2);
const [from='LTFM',to='KSFO']=args.filter(a=>!a.startsWith('--'));
const wasm=args.includes('--wasm');
const charts=args.find(a=>a.startsWith('--chart='))?.slice(8);
const externalCharts=new Set();
if(charts){
  const pages=JSON.parse(await readFile(join(charts,'pages.json'),'utf8'));
  for(const key of Object.keys(pages))if(key.startsWith('taxi/'))externalCharts.add(key.slice(5));
  globalThis.irtifaTaxi=async(id,signal)=>{
    const slot=pages['taxi/'+id];
    if(!slot)return null;
    const [hash,offset,n]=slot;
    assert.match(hash,/^[a-f0-9]{24}$/);
    const page=await readFile(join(charts,hash+'.bin'),{signal});
    assert.equal(createHash('sha256').update(page).digest('hex').slice(0,24),hash);
    assert.ok(Number.isSafeInteger(offset) && Number.isSafeInteger(n) && offset>=0 && n>0 && offset+n<=page.length);
    return page.subarray(offset,offset+n);
  };
}
const selection=args.find(arg=>arg.startsWith('--arrival='))?.slice(10);
assert.ok(!wasm || models.length>1,'Build the WASM flight model first');
const automatic=['LTFM','KSFO','KJFK','SBGR','LFPG','LFPO','OMDB','EGLL','RJTT','YSSY'];
const fieldsInTest=[...automatic,'LTFJ'];
const gateStart=automatic.includes(from) || (from==='LTFJ' && !!charts);
assert.ok(from!==to && fieldsInTest.includes(from) && fieldsInTest.includes(to));
const loader={loadJSON:async file=>JSON.parse(await readFile(file,'utf8'))};
const db=createWorldAirports({baseURL:'.cache/world-airports',...loader});
const regions=regionCatalog(loader);
const airport=async id=>regions.align(await db.get(id));
const data=worldAnchor(await airport(from),await airport(to));
const {runways,utm,fields,spawns}=data;
const packs=await Promise.all(fields.map(field=>field.regional && regions.read(field.regional)));
const object=new Scene(),ends=runwayEnds(runways);
const mounted=[], parked=[];

function setup(state,origin,bindWorld) {
  // Swapping the runway set in place would keep the old airport's cached
  // WASM runway IDs. Bind both models to the dispatched world itself.
  const {view:f}=state;
  const world={...origin.world};
  bindWorld(world);
  fields.forEach((field,i)=>mounted.push(gameAirfield(object,field,[runways.airports[i]],utm)));
  const hits=mounted.map(({gate},i)=>{
    if(!packs[i])return ()=>null;
    const {grid}=packs[i];
    const local=i ? groundField(to) : origin;
    const hit=local.world.hitTest;
    const reserved=local.loaded.reserved;
    let extra;
    parked.push(parkedColliders(local).then(loaded=>{extra=loaded;}));
    const position=p=>grid.position(utm.inv(p.x,-p.z));
    gate.paved=p=>local.gate.paved(position(p));
    if(gate.chartPaths || gate.regionalTaxi)gate.openTaxi=(paths,span)=>openTaxiPaths(reserved,paths,position,span);
    gate.regionalPaint={...local.gate.regionalPaint,position};
    const cab=local.gate.regionalCab;
    if(cab){
      const {lon,lat}=grid.point(cab.x,cab.z),[x,n]=utm.fwd(lon,lat);
      gate.regionalCab={x,z:-n};
    }
    if(i)local.field.dispose();
    return (x,y,z,r)=>{
      const p=position({x,z});
      return hit(p.x,y,p.z,r) || extra?.hitTest(p.x,y,p.z,r);
    };
  });
  const near=p=>distance(p,mounted[0])<distance(p,mounted[1])?0:1;
  Object.assign(world,{runways,region:data.region,terrain:{object,fields:mounted},
    getObstacleHeight:()=>-Infinity,
    getGroundHeight:(x,z)=>mounted[near({x,z})].elevation,
    hitTest(x,y,z,r){
      const i=near({x,z}),site=mounted[i];
      return y-site.elevation>120 || distance({x,z},site)>6000 ? null : hits[i](x,y,z,r);
    },
    isOnRunway:(x,z)=>ends.some(r=>{
      const s=(x-r.px)*r.dx+(z-r.pz)*r.dz;
      return s>=0 && s<=r.length && Math.abs((x-r.px)*r.dz-(z-r.pz)*r.dx)<r.width/2;
    }),
  });
  const selected=world.departureRunway=plannedDeparture(runways.airports[0],spec.id);
  const spawn=state.spawn=spawns.find(s=>gateStart ? s.gate && s.airport===from :
    s.id==='WORLD-'+from+'-'+selected.ident);
  assert.ok(spawn && !!spawn.gate===gateStart);
  const route=state.navRoute=createRoute();
  f.setRoute(route);
  const plan=()=>startWorldRoute(route,runways,spawn,to,spec.category,world,spec.id);
  plan();
  if(gateStart)followDeparture(state,selected,plan);
  const dispatch=state.dispatch=routeLoad(spec,runways,spawn);
  if(gateStart)state.gateLoad=gateLoad(spec,dispatch,false);
}

const g=groundGame(from,{record:packs[0]?null:fields[0],configure:setup,assist:gateStart,make:models[Number(wasm)]});
await Promise.all(parked);
const {state,world,ops,press,step,permit,until,f,lever,document}=g;
const {createLandingCard}=await import('../src/ui/landing.js');
const landing=state.landing=createLandingCard({getWorld:()=>world,gateLabel:id=>ops.label(id)});
landing.attach(f,{spec,id:spec.id});
const resets=f.resets;
let touchdown,takeoffs=0;
f.on('touchdown',e=>touchdown=e);
f.on('takeoff',()=>takeoffs++);
if(charts){
  for(const field of mounted)if(field.gate.prepareTaxi) {
    const {gate}=field;
    await gate.prepareTaxi();
    if(externalCharts.has(gate.icao))assert.ok(gate.chartPaths()?.length,'Unreadable chart for '+gate.icao);
    else {
      // Resident layouts can supply the whole taxi graph themselves.
      // Never accept an empty external directory as a successful run.
      assert.equal(gate.icao,'SBGR','Missing chart for '+gate.icao);
      assert.ok(field.taxiPaths().length,'Resident centre lines unavailable for '+gate.icao);
    }
  }
}
if(gateStart){
  ops.beginGate();
  assert.equal(ops.active.stop.ref,mounted[0].gate.id);
  until('connect');
  press('next');until('empty');
  press('next');until('load');
  press('next');until('loaded');
  assert.ok(Math.abs(f.fuel-state.dispatch.fuel)<1 && Math.abs(f.mass-state.dispatch.mass)<1);
  press('next');permit('push','next');
  until('start');press('next');until('route');
  assert.equal(world.departureRunway.ident,ops.active.departure.ident);
  for(const {phase} of ops.active.lane.legs || [{phase:'route'}]){
    permit(phase,phase==='cross'?'autoIn':'autoTaxi');
  }
  permit('holdShort','lineUp');permit('ready','depart');
}else{
  assert.ok(world.isOnRunway(f.position.x,f.position.z));
  assert.ok(Math.abs(f.mass-state.dispatch.mass)<5);
}
const runway=world.departureRunway.ident;
assert.ok(!ops.active && !state.owner && f.parkingBrake && state.navRoute.hasActive);
// Compare the active plan to the shipped regional chart. Projection may
// have retained the thresholds but lost a departure-only restriction.
const local=packs[1]?runwayEnds(packs[1].runways).filter(r=>r.airport===to):[];
const route=state.navRoute,automaticEnd=route.approach.rw;
const target=selection ? ends.find(r=>r.airport===to && r.ident===selection) : automaticEnd;
assert.ok(target?.landing,'No such arrival runway');
assert.notEqual(local.find(r=>r.ident===target.ident)?.landing,false,
  target.name+' is departure-only in the regional data. Select a permitted runway with --arrival=IDENT.');
const km=Math.round(state.navRoute.remaining()/1000);
const caption=document.querySelector('.gk-flight-atc'),calls=[];
lever.throttle=1;
let engaged=false,selected=false,seconds=0;
while(seconds<62000 && !landing.ending){
  if(!engaged){
    if(!f.onGround && f.agl>12)lever.pitch=0;
    else if(f.ias>=f.vSpeeds.vr)lever.pitch=Math.min(1,lever.pitch+.06);
    if(!f.onGround && f.agl>80){
      if(f.gearHandleDown)f.command('gear');
      f.command('autopilot');
      engaged=true;
    }
  } else if(!f.onGround && f.agl>20)assert.ok(f.autopilot.on,'Autopilot disconnected');
  if(engaged && selection && !selected && distance(f.position,target)<410000){
    // Repeat the map's in-flight "Bu piste yaklaş" once within arrival
    // range. A ground selection would also discard the cruise plan.
    const v=f.velocity;
    route.setPosition(f.position.x,f.position.z,Math.atan2(v.x,-v.z));
    route.setApproach(target,spec.category,{flight:f,groundAt:world.getGroundHeight,obstacleAt:world.getObstacleHeight});
    assert.equal(route.approach.rw,target);
    assert.ok(f.engageNav());
    selected=true;
    console.log('PILOT',automaticEnd.name,'→',target.name);
  }
  if(touchdown){lever.throttle=0;lever.brake=.65;}
  const dt=!engaged || f.agl<600 ? 1/30 : f.agl<3200 ? .08 : .18;
  step(dt);
  if(!caption.hidden && calls.at(-1)!==caption.textContent)calls.push(caption.textContent);
  landing.update(dt,f);
  seconds+=dt;
}
assert.ok(engaged && takeoffs===1 && touchdown?.onRunway && f.onGround && landing.ending);
assert.equal(selected,!!selection);
assert.ok(Math.abs(touchdown.verticalSpeed)<2 && f.fuel>0);
const arrival=landing.last.runway;
assert.equal(arrival,to+' '+target.ident);
assert.equal(calls.length,4,calls.join(' / '));
assert.ok(calls[0].includes('airborne, runway '+runway+'.'));
assert.ok(calls[1].includes('contact Departure'));
assert.ok(calls[2].includes('runway '+arrival.split(' ')[1]+', slow to taxi speed') && calls[2].includes('yavaşla'));
assert.ok(calls[3].includes('Wilco'));
const fuelLeft=Math.round(f.fuel);
await Promise.resolve();
const card=[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Kapıya ilerle'));
const before={...f.position};
assert.ok(card?.textContent.includes(mounted[1].gate.id));
card.click();lever.brake=0;
assert.ok(distance(f.position,before)<.01 && !landing.ending);
const t=ops.active;
assert.equal(t.icao,to);
assert.equal(t.stop.ref,mounted[1].gate.id);
let result='manual taxi';
if(to==='LTFJ' && !charts){
  assert.ok(!g.button('planIn') && !t.atc && t.phase==='taxi');
  press('cancel');
  assert.ok(!state.owner && !ops.active);
} else {
  press('planIn');until('vacate');
  console.log(to,'inbound',Math.round(t.lane.length),'m',t.lane.legs.map(leg=>leg.phase+(leg.strip?.ident||'')).join(' → '));
  for(const leg of t.lane.legs)permit(leg.phase,'autoIn');
  until('parked');
  assert.ok(t.guide.ready && f.parkingBrake && t.guide.distance<1.2);
  result=t.guide.distance.toFixed(2)+' m';
  press('next');until('connect');press('next');until('unload');
  assert.ok(t.dock===1 && t.bags===gateLoad(spec,state.dispatch,false).count);
  const dry=f.mass-f.fuel,bags=t.bags;
  press('next');until('empty');
  assert.equal(t.bags,0);
  assert.ok(Math.abs(f.mass-f.fuel-dry+bags*BAG)<1 && t.fuelTarget>f.fuel);
  press('next');until('refuel',()=>t.tanker===1 && f.fuel>fuelLeft+10);
  assert.ok(f.parkingBrake && f.engines.every(e=>e.out));
  until('load');
  assert.ok(!t.tanker && Math.abs(t.fuelTarget-f.fuel)<1);
  press('next');until('loaded');
  assert.ok(t.bags===bags && Math.abs(f.mass-f.fuel-dry)<1 && f.mass<=spec.mass.mtow+1);
  press('next');until('push');
  assert.ok(!t.dock && !t.carts && t.tug===1 && t.path);
  permit('push','next');until('start');
  assert.ok(f.parkingBrake && !t.tug && t.moved>50 && f.engines.every(e=>e.out));
  result+=' + '+bags+' bags, fuel, push';
}
assert.equal(f.resets,resets);
console.log('PASS',wasm?'WASM':'JS',from,gateStart?mounted[0].gate.id:'runway',runway,'→',arrival,
  t.stop.ref,km+' km',touchdown.verticalSpeed.toFixed(2)+' m/s',result,fuelLeft+' kg on arrival');
g.dispose();
for(const site of mounted)site.dispose();

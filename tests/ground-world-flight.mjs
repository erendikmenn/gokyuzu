// Optional long test. Run from the checkout with the offline airport catalogue.
// node tests/ground-world-flight.mjs LTFM KSFO [--wasm]
// node tests/ground-world-flight.mjs LTFM LTFJ --chart=path/to/taxi-pages [--wasm]
// node tests/ground-world-flight.mjs KJFK KSFO --aircraft=b737 --map=path/to/map.json [--wasm]
// node tests/ground-world-flight.mjs LFPG LFPO [--wasm]
// node tests/ground-world-flight.mjs SBGR SBGL [--wasm]
// node tests/ground-world-flight.mjs SBGR KJFK [--wasm]
// node tests/ground-world-flight.mjs YSSY KSFO --chart=path/to/taxi-pages [--wasm]
// node tests/ground-world-flight.mjs EDDM EHAM --map=path/to/map.json --handover
// node tests/ground-world-flight.mjs LCLK LCEN --map=path/to/map.json --arrival=29R --wheels=LCEN --cross=11R
// A heavy arrival at the close-in 28R exit tests the trailing left truck at the inner fillet:
// node tests/ground-world-flight.mjs KLAX KSFO --map=path/to/map.json --wheels=KSFO --cross=10R,01R,01L --painted-holds --wasm
// node tests/ground-world-flight.mjs KLAX KSFO --aircraft=b737 --map=path/to/map.json --wheels=KSFO --cross=10R --painted-holds
// node tests/ground-world-flight.mjs KSFO RJTT --date-line --map=path/to/map.json --wheels=KSFO --wasm
// node tests/ground-world-flight.mjs RJTT KSFO --date-line --map=path/to/map.json --wheels=KSFO
// --wheels checks each moving contact over the named regional airport mesh.
// --painted-holds verifies the nose stopped before each named crossing's native solid bars.
// --cross checks the ordered arrival crossings and their separate Tower clearances.
// --map reads a complete staged catalogue with adjacent local-files.json,
// or supply --files=... and --dir=... for a separate map range store.
// --aircraft=a350|a320neo|b737 selects the actual airframe and dispatch load.
// --handover interrupts the first departure leg using the real panel.
// A pilot-selected approach can be tested with --arrival=17L.
// Real flight host, markings, buttons and dispatch. Native airport colliders
// for Istanbul and San Francisco. No city collisions at other airports.
// Flat airport elevations instead of a renderer, no en-route terrain or audio.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Scene } from 'three';
import { resume } from './ground-resume.mjs';
import { gatePositions } from '../data/world/airfield-gates.js';
import { airfieldPlans } from '../data/world/airfield-plans.js';
import { loadTaxiCharts } from './ground-charts.mjs';
import { paintedNoseClearance } from './ground-painted-holds.mjs';
import { parkedColliders } from './ground-parked.mjs';
import { openTaxiPaths } from '../src/ground/stands.js';
import { distance, groundField, groundGame, models, wheelContact, wheelSurface } from './ground-game.mjs';
import a350 from '../src/aircraft/a350/spec.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { BAG, gateLoad } from '../src/ground/gate-load.js';
import { distanceM, validPoint } from '../src/maps/world-airports/geo.js';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { parallelTaxi } from '../src/maps/world/regional-taxi.js';
import { worldAirfieldPlan } from '../src/maps/world/world-airfield-plans.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { routeLoad, startWorldRoute } from '../src/maps/world/game-route.js';
import { followDeparture, plannedDeparture, planGate } from '../src/maps/world/plan-gate.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { createRoute } from '../src/nav/route.js';

const args=process.argv.slice(2);
const [from='LTFM',to='KSFO']=args.filter(a=>!a.startsWith('--'));
const wasm=args.includes('--wasm');
const option=name=>args.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
const aircraft=option('aircraft') || 'a350';
const spec=[a350,a320neo,b737].find(p=>p.id===aircraft);
assert.ok(spec,'Choose --aircraft=a350|a320neo|b737');
const charts=option('chart'),map=option('map'),selection=option('arrival');
const handover=args.includes('--handover');
const wheels=option('wheels'),crossings=option('cross')?.split(',');
const checkHolds=args.includes('--painted-holds');
assert.ok(!checkHolds || crossings?.length,'--painted-holds requires --cross=RUNWAY,...');
assert.ok(!wheels || wheels===from || wheels===to,'--wheels must be one endpoint');
assert.ok(!wasm || models.length>1,'Build the WASM flight model first');
assert.ok(from!==to,'Choose two different fields');
assert.ok(!charts || !map,'Use a staged map or a directory of taxi pages');
const externalCharts=await loadTaxiCharts(charts);
const source=map && await (await import('../tools/qa/stand-source.mjs')).standSource({
  map,files:option('files'),dir:option('dir')});
if(source){
  const index=JSON.parse(await readFile(map,'utf8'));
  for(const id of [from,to])if(Object.hasOwn(index,'taxi/'+id))externalCharts.add(id);
  globalThis.irtifaTaxi=async id=>externalCharts.has(id) ? source.installedChart(id) : null;
}
const loader={loadJSON:async file=>JSON.parse(await readFile(file,'utf8'))};
const db=createWorldAirports({baseURL:'.cache/world-airports',...loader});
const regions=regionCatalog(loader);
const airport=async id=>regions.align(await (source ? source.record(id) : db.get(id)));
const data=worldAnchor(await airport(from),await airport(to));
const {runways,utm,fields,spawns}=data;
function survey(airport){
  const {icao}=airport,gate=worldGate(airport,utm);
  if(!Object.hasOwn(airfieldPlans,icao) && !worldAirfieldPlan(icao) && !externalCharts.has(icao) && !gate?.regionalTaxi){
    // Preserve the existing runway and manual-taxi smoke cases without
    // letting a requested surveyed route silently degrade to either.
    assert.ok(!map && !charts && !handover && (icao==='LTFJ' || icao==='SBGL'),'No usable chart for '+icao);
    return false;
  }
  assert.ok(gate?.mapped && gate.id===gatePositions[icao]?.[0],'No safe surveyed stand for '+icao);
  return true;
}
const [gateStart,gateArrival]=runways.airports.map(survey);
const originID=gateStart && planGate(spawns,runways.airports[0],spec.id,true);
assert.ok(!gateStart || originID,'No compatible gate departure from '+from);
const packs=await Promise.all(fields.map(field=>field.regional && regions.read(field.regional)));
const object=new Scene(),ends=runwayEnds(runways);
const mounted=[], parked=[];
let paved,holdPaint,contacts=0;
function checkWheels(trip,f,phase){
  if(trip.icao!==wheels || !['taxiOut','taxiIn','lineUp','towing'].includes(phase))return;
  for(const {kind,name,position:v} of spec.contacts){
    if(kind!=='main' && kind!=='nose')continue;
    const p=wheelContact(f,v);
    assert.ok(paved(p),wheels+' '+phase+' '+name+' off pavement at '+p.x+', '+p.z);
    contacts++;
  }
}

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
    const local=i ? groundField(to,null,packs[i].id) : origin;
    assert.ok(local.loaded?.reserved,'Missing '+packs[i].id+' regional mesh for '+gate.icao);
    const hit=local.world.hitTest;
    const reserved=local.loaded.reserved;
    let extra;
    parked.push(parkedColliders(local).then(loaded=>{extra=loaded;}));
    const position=p=>grid.position(utm.inv(p.x,-p.z));
    if(gate.icao===wheels){
      // Test the original triangles in the regional grid. A projected
      // centre-line rectangle can differ by decimetres at the strip edge.
      const onMesh=wheelSurface(local,local.loaded.apt,{meshOnly:true});
      paved=p=>onMesh(position(p));
    }
    gate.paved=p=>local.gate.paved(position(p));
    gate.paved.apron=p=>local.gate.paved.apron(position(p));
    if(gate.chartPaths || gate.regionalTaxi){
      const parallel=packs[i].id==='tr' && parallelTaxi(gate.icao,packs[i].runways,grid,utm);
      gate.openTaxi=(paths,span,field)=>openTaxiPaths(reserved,parallel?parallel(paths,field):paths,position,span);
    }
    gate.regionalPaint={...local.gate.regionalPaint,position};
    if(i && checkHolds)holdPaint={...gate.regionalPaint,signs:local.loaded.apt.meta.signs};
    const cab=local.gate.regionalCab;
    if(cab){
      const {lon,lat}=grid.point(cab.x,cab.z),[x,n]=utm.fwd(lon,lat);
      gate.regionalCab={x,z:-n,floor:cab.floor};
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
  const spawn=state.spawn=spawns.find(s=>gateStart ? s.id===originID :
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

const g=groundGame(from,{spec,record:packs[0]?null:fields[0],configure:setup,assist:gateStart,
  observeMotion:wheels && checkWheels,
  prepareField:(id,record)=>groundField(id,record,packs[0]?.id),make:models[Number(wasm)]});
await Promise.all(parked);
assert.ok(!checkHolds || holdPaint?.geometry,'No native paint at '+to);
assert.ok(!wheels || paved,'--wheels needs a native surface at '+wheels);
assert.ok(!crossings || gateArrival,'--cross requires an arrival gate');
const {state,world,ops,press,step,permit,until,f,lever,document}=g;
const {createLandingCard}=await import('../src/ui/landing.js');
const landing=state.landing=createLandingCard({getWorld:()=>world,gateLabel:id=>ops.label(id)});
landing.attach(f,{spec,id:spec.id});
const resets=f.resets;
assert.ok(state.dispatch,'Missing '+spec.id+' dispatch');
const {fuel:fuelPlan,mass:massPlan}=state.dispatch;
assert.ok(fuelPlan<=spec.mass.fuelCapacity && massPlan<=spec.mass.mtow);
assert.equal(massPlan-fuelPlan,spec.mass.typical-spec.mass.fuelTypical);
let touchdown,takeoffs=0;
f.on('touchdown',e=>touchdown=e);
f.on('takeoff',()=>takeoffs++);
if(charts || map){
  for(const field of mounted)if(field.gate.prepareTaxi) {
    const {gate}=field;
    await gate.prepareTaxi();
    if(externalCharts.has(gate.icao))assert.ok(gate.chartPaths()?.length,'Unreadable chart for '+gate.icao);
    else {
      // Resident layouts can supply the whole taxi graph themselves.
      // Never accept an empty external directory as a successful run.
      assert.ok(gate.regionalTaxi?.().length || field.taxiPaths().length,'Resident centre lines unavailable for '+gate.icao);
    }
  }
}
// A taxi chart supplies names and centre lines. A published map also
// installs the real 5×5 apron around each stand. Keep native regional
// surfaces and their original wheel/obstacle probes untouched.
if(source){
  const {coverPlan}=await import('../src/maps/world/cover.js');
  for(const field of mounted)if(field.gate && field.needsTiles && !field.regional){
    const {gate}=field;
    const tiles=coverPlan(utm.inv(gate.x,-gate.z),5);
    let count=0;
    for(const tile of tiles){
      const plan=source.planAt(tile.x,tile.y);
      if(plan)count++;
      field.install(tile,plan);
    }
    field.update(gate);
    const surfaces=field.apronMeshes();
    assert.ok(count>0,'No streamed airport tiles at '+gate.icao);
    assert.ok(surfaces.some(g=>g.index?.count>=3 && g.attributes.position?.count>=3),
      'No streamed apron triangles at '+gate.icao);
    console.log('APRON',gate.icao,count,surfaces.length);
  }
}
if(gateStart){
  ops.beginGate();
  assert.ok(ops.active,'Unavailable stand at '+from+': '+g.messages.at(-1));
  assert.equal(ops.active.stop.ref,mounted[0].gate.id);
  until('connect');
  assert.ok(!g.button('end'),'a gate departure is not the end of an arrival');
  press('next');until('empty');
  press('next');until('load');
  press('next');until('loaded');
  assert.ok(Math.abs(f.fuel-fuelPlan)<1 && Math.abs(f.mass-massPlan)<1);
  press('next');permit('push','next');
  until('start');press('next');until('route');
  assert.equal(world.departureRunway.ident,ops.active.departure.ident);
  let resumed=false;
  for(const {phase} of ops.active.lane.legs || [{phase:'route'}]){
    permit(phase,phase==='cross'?'autoIn':'autoTaxi');
    if(handover && phase==='route' && !resumed){
      const t=ops.active;
      until('taxiOut',()=>t.driver.travelled>Math.min(35,(t.leg?.goal ?? t.lane.length)/3) && f.groundSpeed>.5);
      resume(g,'manual');
      console.log(from,'fresh Ground readback after handover at',Math.round(t.driver.travelled),'m');
      resumed=true;
    }
  }
  assert.equal(resumed,handover);
  permit('holdShort','lineUp');permit('ready','depart');
}else{
  assert.ok(world.isOnRunway(f.position.x,f.position.z));
  assert.ok(Math.abs(f.mass-massPlan)<5);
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
// Watch the actual flight state on both sides of the antimeridian. A
// wrapped longitude should never insert a discontinuity into the local
// position, or move the aircraft farther than it flew in that step.
function dateLineObserver() {
  const [a,b]=runways.airports;
  const eastbound=a.lon>b.lon;
  assert.ok(Math.abs(a.lon-b.lon)>180,'--date-line requires a trans-Pacific route');
  let last,crossing,maxStep=0;
  return {
    step(dt) {
      const {x,z}=f.position,geo=utm.inv(x,-z);
      assert.ok(validPoint(geo),'Bad coordinates at '+f.simTime);
      if(last){
        const ground=distanceM(last.geo,geo);
        const local=Math.hypot(x-last.x,z-last.z);
        const limit=Math.max(f.groundSpeed,last.speed)*dt+2;
        assert.ok(local<=limit && ground<=limit,'Flight discontinuity at '+f.simTime);
        maxStep=Math.max(maxStep,ground);
        if(Math.abs(last.geo.lon-geo.lon)>180){
          assert.ok(!crossing,'Repeated date line transition');
          assert.equal(last.geo.lon>0,eastbound,'Date line crossed in the wrong direction');
          assert.ok(Math.abs(local-ground)<.1,'Projected and geographic steps disagree');
          crossing={t:f.simTime,dt,from:last.geo.lon,to:geo.lon,lat:geo.lat,
            bank:f.roll,agl:f.agl,ias:f.ias,fuel:f.fuel,meters:ground};
        }
      }
      last={x,z,geo,speed:f.groundSpeed};
    },
    verify() {
      assert.ok(crossing,'Missing date line transition');
      console.log('DATE',JSON.stringify({...crossing,maxStep}));
    },
  };
}
const lineCheck=args.includes('--date-line') && dateLineObserver();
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
  if(lineCheck && engaged && !f.onGround)lineCheck.step(dt);
  if(!caption.hidden && calls.at(-1)!==caption.textContent)calls.push(caption.textContent);
  landing.update(dt,f);
  seconds+=dt;
}
assert.ok(engaged && takeoffs===1 && touchdown?.onRunway && f.onGround && landing.ending);
assert.equal(selected,!!selection);
if(lineCheck)lineCheck.verify();
assert.ok(Math.abs(touchdown.verticalSpeed)<2 && f.fuel>0);
const arrival=landing.last.runway;
assert.equal(arrival,to+' '+target.ident);
assert.equal(calls.length,7,calls.join(' / '));
assert.ok(calls[0].includes('airborne, runway '+runway+'.'));
assert.ok(calls[1].includes('contact Departure'));
assert.ok(calls[2].includes('on final, runway '+target.ident+'.'));
assert.ok(calls[3].includes('runway '+target.ident+', cleared to land.'));
assert.ok(calls[4].includes('Cleared to land, runway '+target.ident+','));
assert.ok(calls[5].includes('runway '+arrival.split(' ')[1]+', slow to taxi speed') && calls[5].includes('yavaşla'));
assert.ok(calls[6].includes('Wilco'));
const fuelLeft=Math.round(f.fuel);
await Promise.resolve();
const card=[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Kapıya ilerle'));
const before={...f.position};
assert.ok(card?.textContent.includes(mounted[1].gate.id));
assert.equal(document.activeElement,card);
assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Uçuşu bitir' && !b.hidden));
assert.ok(!g.button('call'),'F8 waits for the pilot’s decision');
card.click();lever.brake=0;
assert.ok(distance(f.position,before)<.01 && !landing.ending);
const t=ops.active;
assert.ok(t.arrival && !g.button('end'),'finish or continue at the stand, not while taxiing');
assert.equal(t.icao,to);
assert.equal(t.stop.ref,mounted[1].gate.id);
let result='manual taxi';
if(!gateArrival){
  assert.ok(!g.button('planIn') && !t.atc && t.phase==='taxi');
  press('cancel');
  assert.ok(!state.owner && !ops.active);
} else {
  press('planIn');until('vacate');
  console.log(to,'inbound',Math.round(t.lane.length),'m',t.lane.legs.map(leg=>leg.phase+(leg.strip?.ident||'')).join(' → '));
  if(crossings)assert.deepEqual(t.lane.legs.filter(l=>l.phase==='cross').map(l=>l.strip.ident),crossings);
  for(const leg of t.lane.legs){
    if(leg.short || leg.phase==='cross'){
      until(leg.phase);
      assert.ok(f.parkingBrake && f.groundSpeed<.12 && !g.button('autoIn') && !g.button('resume'));
      if(leg.short)assert.ok(t.atc.instruction.includes('hold short of runway '+leg.short.ident));
      if(leg.phase==='cross'){
        if(checkHolds) {
          const r=leg.strip.ident;
          const bar=paintedNoseClearance(holdPaint,r,f);
          assert.ok(bar,to+' '+r+' no matching native hold bar');
          assert.ok(bar.distance>0,to+' '+r+' nose passed hold bar by '+(-bar.distance).toFixed(2)+' m');
          console.log(to,r,bar.sign,bar.distance.toFixed(2),'m nose to hold bar');
        }
        assert.equal(t.atc.role,'Tower');
        assert.ok(t.atc.instruction.includes('cross runway '+leg.strip.ident));
        assert.ok(t.atc.readback.includes('runway '+leg.strip.ident));
      }
    }
    permit(leg.phase,'autoIn');
  }
  until('parked');
  assert.ok(t.guide.ready && f.parkingBrake && t.guide.distance<1.2);
  result=t.guide.distance.toFixed(2)+' m';
  press('next');until('connect');
  assert.ok(g.button('end') && g.button('next'));
  press('next');until('unload');
  assert.ok(t.dock===1 && t.bags===gateLoad(spec,state.dispatch,false).count);
  const dry=f.mass-f.fuel,bags=t.bags;
  press('next');until('empty');
  assert.equal(t.bags,0);
  assert.equal(g.button('end').className,'primary');
  assert.ok(Math.abs(f.mass-f.fuel-dry+bags*BAG)<1 && t.fuelTarget>f.fuel);
  press('next');until('refuel',()=>t.tanker===1 && f.fuel>fuelLeft+10);
  assert.ok(!g.button('end'));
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
if(wheels){
  assert.ok(contacts>0,'No wheel measurements for '+wheels);
  console.log(wheels,contacts,'moving wheel samples on pavement');
}
assert.equal(f.resets,resets);
console.log('PASS',wasm?'WASM':'JS',spec.id,from,gateStart?mounted[0].gate.id:'runway',runway,'→',arrival,
  t.stop.ref,km+' km',touchdown.verticalSpeed.toFixed(2)+' m/s',result,fuelLeft+' kg on arrival');
g.dispose();
for(const site of mounted)site.dispose();

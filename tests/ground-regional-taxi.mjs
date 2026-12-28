// Use verified chart slices, native airport surfaces, parked props, tower
// clearances and the real aircraft controls. Run from an offline checkout:
// node tests/ground-regional-taxi.mjs --chart=path/to/taxi [--all] [--wasm]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { loadField } from './ground-field.mjs';
import { loadTaxiCharts } from './ground-charts.mjs';
import { groundGame, land, models, wheelSurface } from './ground-game.mjs';
import { parkedColliders } from './ground-parked.mjs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { regionalGrid, alignThresholds } from '../src/maps/world/region-grid.js';
import { parallelTaxi } from '../src/maps/world/regional-taxi.js';
import { atStand, reserveArrival, parkBridges, arrivalCab, openTaxiPaths } from '../src/ground/stands.js';
import { pavement } from '../src/ground/guidance.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { Colliders } from '../src/world-sf/colliders.js';
import { across } from '../src/ground/taxi-graph.js';
import wide from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const chart=process.argv.find(v=>v.startsWith('--chart='))?.slice(8);
assert.ok(chart,'--chart=path/to/taxi is required');
const available=await loadTaxiCharts(chart), make=models[+process.argv.includes('--wasm')];
assert.ok(make,'WASM flight model required for --wasm');
const read=path=>JSON.parse(readFileSync(path));
const db=createWorldAirports({baseURL:'.cache/world-airports',loadJSON:read});
const grid=regionalGrid(read('data/tr/region.json')), survey=read('data/tr/runways.json');
const scenarios={LTBJ:['16L','34R'],LTDB:['03R','21L'],LTFE:['10L','28R']};

function prepareField(id,record) {
  const aligned=alignThresholds(record,{id:'tr',runways:survey,grid});
  const {runways,utm}=worldAnchor(aligned),[airport]=runways.airports;
  assert.equal(aligned.regional,'tr');
  const ends=runwayEnds(runways);
  assert.deepEqual(ends.map(e=>e.ident).sort(),scenarios[id],'only the published active strip');
  const object=new Scene(), field=gameAirfield(object,{id,regional:'tr'},[airport],utm);
  const gate=field.gate,loaded=loadField('tr',id,{paint:true,runways:true});
  const {apt}=loaded, ground=()=>airport.elevation;
  const toLocal=p=>grid.position(utm.inv(p.x,-p.z));
  const stop=toLocal(gate.stop),entry=toLocal(gate.entry);
  const h=Math.atan2(stop.x-entry.x,entry.z-stop.z)*180/Math.PI;
  const mark={...stop,h};
  const reserved=loaded.reserved=reserveArrival(parkBridges(apt.meta,mark),mark);
  const cab=arrivalCab(reserved,mark);
  assert.ok(cab,id+' bridge');
  const {lat,lon}=grid.point(cab.x,cab.z),[x,north]=utm.fwd(lon,lat);
  gate.regionalCab={x,z:-north,floor:cab.floor};
  const test=pavement(apt,mark,520,{indexed:true});
  gate.paved=p=>test(toLocal(p));
  gate.regionalPaint={geometry:apt.ground.getObjectByName('apt-marks').geometry,
    origin:apt.meta.origin,position:toLocal};
  const parallel=parallelTaxi(id,survey,grid,utm);
  gate.openTaxi=(paths,span,field)=>openTaxiPaths(reserved,parallel(paths,field),toLocal,span);
  const boxes=new Colliders();
  boxes.addAirport(reserved,{terrain:{getHeight:ground}});
  const world={layers:[],runways,terrain:{object,fields:[field]},getGroundHeight:ground,isWater:()=>false,
    hitTest(x,y,z,r){const p=toLocal({x,z});return boxes.hitTest(p.x,y,p.z,r);},
    isOnRunway:(x,z)=>ends.some(r=>{
      const s=(x-r.px)*r.dx+(z-r.pz)*r.dz;
      return s>=0 && s<=r.length && Math.abs((x-r.px)*r.dz-(z-r.pz)*r.dx)<r.width/2;
    })};
  return {airport,world,gate,ends,field,loaded,toLocal};
}

async function exercise(id,ident,spec,inbound,record) {
  const g=groundGame(id,{make,spec,record,prepareField});
  const {world,gate,ops,f,toLocal,press,until,permit}=g;
  const label=[id,ident,spec.id,inbound?'in':'out'].join(' ');
  try {
    const props=await parkedColliders(g), test=world.hitTest;
    world.hitTest=(x,y,z,r)=>{
      const p=toLocal({x,z});
      return test(x,y,z,r)||props.hitTest(p.x,y,p.z,r);
    };
    await gate.prepareTaxi();
    assert.ok(gate.chartPaths().length,label);
    const {ground,meta}=g.loaded.apt;
    // Count only the draped taxiway, apron and physical strip triangles.
    // The spare strip is never added to the active runway test.
    const children=ground.children.filter(m=>m.name!=='apt-pad').map(m=>
      m.name==='apt-runway'?{...m,name:'apt-taxiway'}:m);
    const surface=wheelSurface({world:{isOnRunway:()=>false}},{meta,ground:{children}});
    const wheels=spec.contacts.filter(c=>c.kind==='nose'||c.kind==='main');
    let count=0;
    const tick=()=>{
      g.step();
      const pose={...f.position,h:f.heading};
      for(const {position:p,name} of wheels) {
        const q=atStand(pose,-p.z,p.x);
        assert.ok(surface(toLocal(q)),label+' '+name+' off the rendered pavement at '+count);
        count++;
      }
    };
    if(inbound) {
      await land(g,ident);
      press('planIn');until('vacate');
    } else {
      world.departureRunway={airport:id,ident};
      assert.ok(g.request(),label);
      press('next');until('connect');press('skip');permit('push','next');
      until('start');press('next');until('route');
      assert.equal(ops.active.departure?.ident,ident,label);
    }
    const trip=ops.active;
    const legs=inbound?trip.lane.legs:[...(trip.lane.legs||[{phase:'route'}]),{phase:'holdShort'}];
    for(const {phase} of legs) {
      permit(phase,phase==='holdShort'?'lineUp':phase==='route'?'autoTaxi':'autoIn');
      let n=0;
      while(['taxiIn','taxiOut','lineUp'].includes(trip.phase)) {
        assert.ok(n++<35000&&!trip.driver.blocked,label);
        tick();
      }
    }
    assert.equal(trip.phase,inbound?'parked':'ready',label);
    assert.ok(inbound?trip.guide.distance<1:Math.abs(across(trip.departure,f.position))<.5,label);
    assert.ok(count>1000 && f.parkingBrake,label);
    console.log('PASS',label,count,'wheel samples');
  } finally {g.dispose();}
}
for(const [id,ends] of Object.entries(scenarios)) {
  assert.ok(available.has(id),id+' missing chart');
  const record=await db.get(id);
  for(const spec of process.argv.includes('--all')?[wide,narrow,boeing]:[wide])
    for(const ident of ends)for(const inbound of [false,true])await exercise(id,ident,spec,inbound,record);
}

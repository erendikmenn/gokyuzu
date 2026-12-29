// Exercise the actual city exclusion predicate in an oblique route chart,
// including transoceanic arrivals where single-precision world positions
// would be off by a metre. No rendering or asset requests.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { Group, Raycaster, Vector3 } from 'three';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { cityGeometry } from '../src/maps/world/city-geometry.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { sample } from './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';

const records=available ? id=>directory.get(id) : sample;
const pairs=[['YSSY','KJFK'],['SBGR','EGLL'],['EGLL','SBGR'],['RJTT','LFPG'],
  ['EGLL','RJTT'],['KJFK','YSSY'],['LFPG','OMDB'],['SBGR','LFPO']];
if (available) pairs.push(['EGLL','KORD'],['KJFK','EDDF']);
for (const [origin,id] of pairs) {
  const record=await records(id), utm=routeProjection(await records(origin),record);
  const {field,airport}=airportRecord(record,utm);
  const root=new Group(),site=gameAirfield(root,field,[airport],utm,1);
  assert.ok(Math.hypot(site.x,site.z)>5e6);
  const gate=site.gate,initial=worldGate(airport,utm),cab=site.cab;
  const city=gameCity(root,utm,()=>site.elevation,(x,z)=>site.excludes(x,z),true,{});
  let checked=0;
  if (available) for (const t of tiles(record)) {
    const job={...t,size:768,night:true}, raw=gunzipSync(t.bytes);
    const plan=airportGeometry(raw,job);
    const blocks=cityGeometry(raw,job);
    site.install(t,plan,blocks);
    const entry=city.install(t,blocks);
    if (!blocks || !plan?.anchors) continue;
    // Exercise the deferred batches at close range. At install time the
    // renderer has only sampled its nearest prefix of 64 buildings.
    const focus={...entry.mesh.position,altitudeM:site.elevation};
    for(let i=0;i<120 && entry.ready<blocks.ends.length;i++)city.update(focus,.05);
    assert.equal(entry.ready,blocks.ends.length,'all footprint exclusions evaluated');
    // Check both the selected outline and its covered lower parts.
    const owned=new Set();
    for (const a of [plan.anchors,plan.covered]) {
      for (let j=0;j<a.length;j+=2) owned.add(a[j]+','+a[j+1]);
    }
    let start=0;
    for (let j=0;j<blocks.anchors.length;j+=3) {
      const a=blocks.anchors, end=a[j+2];
      if (owned.has(a[j]+','+a[j+1])) {
        const where=id+' duplicated city shell at '+t.key+' building '+j/3;
        assert.ok(entry.hidden.has(j/3),where);
        // Anchors count vertices. Positions have three components per vertex.
        for(let i=3*start+1;i<end*3;i+=3)assert.ok(blocks.pos[i]<site.elevation-100,where);
        checked++;
      }
      start=end;
    }
  }
  site.update(gate);
  city.update({...gate,altitudeM:site.elevation},1);
  if (id==='EDDF') {
    const [x,north]=utm.fwd(8.5815361,50.0492795);
    assert.equal(gate.id,'C15B');
    assert.ok(gate.mapped && Math.hypot(gate.stop.x-x,gate.stop.z+north)<.01,
      'C15B surveyed nose stop on the arriving chart');
  }
  assert.equal(!!site.cab,['EGLL','KJFK','OMDB','LFPG','SBGR','EDDF'].includes(id),id+' bridge');
  assert.equal(site.cab,cab,'no bridge exchange on city arrival');
  assert.deepEqual(gate,initial);
  if (available) assert.ok(checked>0,id+' actual city footprint overlap');
  root.updateMatrixWorld();
  // A hidden shell sits below the terrain. Restrict the test to the actual
  // stand from its pavement through and above a parked aircraft.
  const walls=[],ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,500.1);
  root.traverseVisible(m=>{
    if (m.name.startsWith('world-city-') || m.name==='terminals') walls.push(m);
  });
  const c=Math.cos(gate.heading),s=Math.sin(gate.heading);
  for (let side=-36;side<=36;side+=6) for (let aft=-42;aft<=100;aft+=7) {
    ray.ray.origin.set(gate.x+c*side-s*aft,site.elevation+500,gate.z+s*side+c*aft);
    assert.equal(ray.intersectObjects(walls,false).length,0,id+' blocked at '+[side,aft]);
  }
  city.dispose();
  release(site,root);
  console.log('PASS',origin,id,checked,'overlapping city shells hidden, stable stop and wing clearance');
}

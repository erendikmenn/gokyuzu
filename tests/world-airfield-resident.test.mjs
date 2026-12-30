// Hub geometry must exist before the first city tile or service request.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { Group, Mesh, Raycaster, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { extract } from './world-airfield-pack.mjs';
import { worldAirfieldPlan } from '../src/maps/world/world-airfield-plans.js';
import { sample } from './world-airfield-fixtures.mjs';

function startup(object,field,airport,utm) {
  const trace=Mesh.prototype.raycast, ranges=[];
  Mesh.prototype.raycast=function(...args) {
    if (this.name==='terminals') ranges.push({...this.geometry.drawRange});
    return trace.apply(this,args);
  };
  try {
    return {site:gameAirfield(object,field,[airport],utm,.9),ranges};
  } finally {
    Mesh.prototype.raycast=trace;
  }
}

// Points inside the two Guarulhos piers, Heathrow satellites and CDG
// central hall / eastern concourses, in the local frame of each record.
for (const [id,bay,n,contact,probes] of [
  ['SBGR','511',315,true,[[-1320,-255],[-1030,-290],[-1764,-603]]],
  ['EGLL','417',450,true,[[-1484,-52],[-1125,-88],[-163.5,-231.4,20],[-266.7,126.5,20],[39,10.4,20]]],
  ['LFPG','A38',850,true,[[-897,-605],[2254,514],[2666,486]]],
  ['KJFK','B47',207,true,[[-1119.4,-1203.7,12],[-1064,-940,31]]],
  ['RJTT','6',790,false,[[-490,-226.3,22],[-251.8,105.4,22]]],
  ['OMDB','B22',399,true,[[-101.6,550.5,20],[-68.6,629.6,20],[237.6,778.6,20]]],
  ['YSSY','53',350,false,[]],
  ['LFPO','E42',180,false,[[870,129,20],[1127.7,25.7,20]]],
]) {
  if (available) {
    const plan=worldAirfieldPlan(id);
    assert.ok(JSON.stringify(plan)===JSON.stringify(await extract(id)),id+' differs from the archive');
    // KJFK keeps its pre-existing centre lines. All other resident routes
    // must match the full worker including fractional tile intersections.
    if (plan.taxi) {
      let index=0;
      for (const t of tiles(await directory.get(id))) {
        const result=airportGeometry(gunzipSync(t.bytes),{...t,size:768});
        const dx=t.x-plan.tile[0], dy=t.y-plan.tile[1];
        for (const p of result?.taxi || []) {
          assert.deepEqual(plan.taxi[index++],Array.from(p,(v,i)=>v+4096*(i%2?dy:dx)),id+' taxi path '+t.key);
        }
      }
      assert.equal(index,plan.taxi.length);
    }
  }
  for (const record of available ? [sample(id),await directory.get(id)] : [sample(id)]) {
    const utm = freeGrid(record);
    const {field,airport} = airportRecord(record,utm);
    const object = new Group();
    const {site,ranges}=startup(object,field,airport,utm);
    const hub = object.getObjectByName('airfield-'+id);
    assert.ok(hub && !site.needsTiles && !object.getObjectByName('regional-station'),id+' has a resident survey');
    assert.deepEqual(site.gate,worldGate(airport,utm));
    assert.equal(site.gate.mapped,!!bay);
    if (bay) assert.equal(site.gate.id,bay);
    else assert.ok(object.getObjectByName('gate-underlay'),'preserve the existing open stand when no stop is known');
    const cab = site.cab, paths = site.taxiPaths();
    assert.equal(!!cab,contact);
    assert.ok(paths.length>=n);
    const lights=object.getObjectByName('apt-lights-'+id);
    const {iPos,iPar}=lights.geometry.attributes;
    let units=0;
    for (let k=0;k<iPos.count;k++) if (iPar.getX(k)===2) {
      const x=site.x+iPos.getX(k), z=site.z+iPos.getZ(k);
      for (const path of paths) for (let i=1;i<path.length;i++) {
        const a=path[i-1], b=path[i], u=b.x-a.x, v=b.z-a.z;
        const t=Math.max(0,Math.min(1,((x-a.x)*u+(z-a.z)*v)/(u*u+v*v||1)));
        assert.ok((x-a.x-u*t)**2+(z-a.z-v*t)**2>=16.999**2,id+' PAPI on a taxi lane');
      }
      units++;
    }
    assert.ok(units>=4 && units%4===0,id+' complete PAPI rows');
    if (airport.runways.length>1 && ['SBGR','EGLL','KJFK','LFPG'].includes(id)) {
      assert.equal(units,['SBGR','EGLL'].includes(id)?16:32,id+' both landing directions');
    }
    const hall = hub.getObjectByName('terminals');
    assert.ok(hall.geometry.index.count>500);
    if (contact) assert.equal(ranges.length,4,id+' four corners of the bridge');
    for (const {start,count} of ranges) {
      assert.ok(start>=0 && count>0 && count<hall.geometry.index.count,id+' only possible contact walls');
      assert.ok(start%3===0 && count%3===0 && start+count<=hall.geometry.index.count);
    }
    assert.deepEqual(hall.geometry.drawRange,{start:0,count:Infinity},id+' restore all concourses');
    object.updateMatrixWorld();
    for (const [x,z,height] of probes) {
      const ray = new Raycaster(new Vector3(x,site.elevation+180,z),new Vector3(0,-1,0));
      const hits=ray.intersectObject(hall,false);
      assert.equal(hits.length,1,id+' single roof above '+[x,z]);
      if (height) assert.ok(Math.abs(hits[0].point.y-site.elevation-height)<.01,id+' roof height at '+[x,z]);
    }
    assert.ok(hub.getObjectByName('aprons').geometry.index.count>300);
    const initial = site.gate;
    for (let i=0;i<25;i++) {
      site.install({slot:i,x:0,y:0,key:'0-0'},null);
      site.update(initial);
      assert.equal(site.gate,initial);
      assert.equal(site.cab,cab);
      assert.equal(site.taxiPaths(),paths);
      assert.equal(hub.getObjectByName('terminals'),hall);
    }
    console.log('PASS',id,paths.length,'paths and stable terminal at initial stand');
    site.dispose();
  }
}

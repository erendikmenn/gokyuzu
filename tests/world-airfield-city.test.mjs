// Mirror game-terrain's synchronous order. Keep the worker arrays read-only
// until gameCity settles them, including instanced building-kit placements.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { Group, Raycaster, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { cityGeometry } from '../src/maps/world/city-geometry.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { release } from './world-airfield-resources.mjs';
import './world-airfield-fixtures.mjs';

const lat=Math.atan(Math.sinh(-Math.PI/16384))*180/Math.PI;
const utm=freeGrid({lon:180/16384,lat});
const airport={icao:'TEST',runways:[{width:45,ends:[
  {x:-154.5,z:1400,ident:'36'}, {x:-154.5,z:-1400,ident:'18'},
]}]};
const root=new Group(),site=gameAirfield(root,{id:'TEST'},[airport],utm);
const tile={x:8192,y:8192,key:'8192-8192',slot:3};
const plan={tile:[tile.x,tile.y],taxi:[],apron:[]};
// The stop faces east. The first narrow shed stretches across a wing.
// The next one, at the same distance, is parallel and clear. The two
// triangles have the same bounds and only one touches the tug's lane.
const city={
  houses:new Float32Array([4,0,60,90,70,6,12,0, 4,0,-60,0,70,6,12,0]),
  anchors:new Float32Array([75,58,3, 75,-58,6, 70,-45,9]),
  pos:new Float32Array([35,8,28, 115,8,28, 35,8,88, 115,8,-28, 115,8,-88, 35,8,-88,
    35,24,-10, 105,24,-10, 35,24,-80]),
  faces:new Uint16Array([0,1,2,3,4,5,6,7,8]),
};
const copy=structuredClone(city);
site.install(tile,plan,city);
assert.deepEqual(city,copy,'airfield never mutates delivered city geometry');
assert.ok(site.excludes(0,60) && !site.excludes(0,-60),'rotated hangar across the wing');
assert.ok(site.excludes(75,58) && !site.excludes(75,-58),'only the actual roof triangle blocks');
assert.ok(!site.excludes(70,-45),'a raised part above tail height remains');
site.install({...tile,slot:1},null);
assert.ok(site.excludes(0,60),'an unrelated slot cannot clear the guard');
site.install(tile,plan,{});
assert.ok(!site.excludes(0,60) && !site.excludes(75,58),'release the old slot');
release(site,root);
site.install(tile,plan,city);
assert.ok(!site.excludes(75,58),'late city delivery after teardown');
console.log('PASS city roof and rotated kit clearance without modifying worker arrays');

if (available) for (const [id,u,v] of [
  ['NZWN',-3,-43],['RPMD',-33,-43],['TNCA',-25,-43],['ZJSY',-37,-43],
  ['VNKT',-11,-43],['LPPD',23,-19],['LXGB',21,5],['LIRA',-1,-43],
]) {
  const record=await directory.get(id), utm=freeGrid(record);
  const {airport,field}=airportRecord(record,utm);
  const group=new Group(),site=gameAirfield(group,field,[airport],utm,1);
  const city=gameCity(group,utm,()=>site.elevation,(x,z)=>site.excludes(x,z),true,{});
  const g=site.gate,c=Math.cos(g.heading),s=Math.sin(g.heading);
  let total=0,hangars=0;
  for (const t of tiles(record,1)) {
    const job={...t,size:768,night:true},raw=gunzipSync(t.bytes);
    const blocks=cityGeometry(raw,job);
    site.install(t,airportGeometry(raw,job),blocks);
    const e=city.install(t,blocks);
    if(e) {
      const focus={...e.mesh.position,altitudeM:site.elevation};
      for(let k=0;k<120 && e.ready<blocks.ends.length;k++)city.update(focus,.05);
      assert.equal(e.ready,blocks.ends.length,id+' full tile settled');
      if(id==='NZWN' && t.key==='16147-10260') {
        const {pos,anchors:a}=blocks;
        for(let i=0;i<a.length;i+=3)if(Math.abs(a[i]-88.25)<.01 && Math.abs(a[i+1]-889.04)<.01) {
          assert.ok(e.hidden.has(i/3),'remove blocking hangar from the settled mesh');
          const first=i?a[i-1]:0;
          assert.ok(a[i+2]>first);
          for(let j=first;j<a[i+2];j++)assert.ok(pos[3*j+1]<site.elevation-100);
          hangars++;
        }
      }
    }
    if (blocks?.pos.some(Boolean)) total++;
  }
  if(id==='NZWN')assert.equal(hangars,1);
  for(let i=0;i<5;i++)city.update({...g,altitudeM:site.elevation},.1);
  const walls=[];
  group.traverse(m=>{if(m.name.startsWith('world-city-'))walls.push(m);});
  group.updateMatrixWorld();
  // Buried meshes are outside the service corridor. Include the pavement,
  // plus everything from a parked aircraft up to the tallest local tower.
  const ray=new Raycaster(new Vector3(g.x+c*u-s*v,site.elevation+500,g.z+s*u+c*v),new Vector3(0,-1,0),0,500.1);
  assert.ok(total>0 && walls.length,id+' city is still present');
  assert.equal(ray.intersectObjects(walls,false).length,0,id+' city shell across the service corridor');
  city.dispose();
  release(site,group);
  console.log('PASS',id,'open stand and retained city');
}

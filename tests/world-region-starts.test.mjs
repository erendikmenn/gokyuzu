import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildSpawns as bay } from '../src/app/spawns.js';
import { buildSpawns as ist } from '../src/maps/ist.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { regionalViews } from '../src/maps/world/region-starts.js';
import { worldAnchor } from '../src/maps/world/game-map.js';

const regions=regionCatalog({loadJSON:async url => JSON.parse(await readFile(url,'utf8'))});
async function field(id,icao) {
  const {grid,runways}=await regions.read(id);
  const {center}=runways.airports.find(a=>a.icao===icao);
  return regions.align({id:icao,icao,runways:[],...grid.point(center.x,center.z)});
}
const across={ist:await field('sf','KSFO'),sf:await field('ist','LTFM')};
let n=0;
for(const [id,build,ids] of [
  ['ist',ist,{'IST-AIR-HALIC':'CITY','IST-AIR-BOGAZ':'BRIDGE','IST-AIR-KIZKULESI':'KIZKULESI'}],
  ['sf',bay,{'AIR-CITY':'CITY','AIR-GGB':'BRIDGE'}],
]){
  const {grid,runways}=await regions.read(id);
  const native=build(runways).filter(s=>s.id in ids);
  assert.equal(native.length,Object.keys(ids).length);
  for(const apt of runways.airports){
    const record=await field(id,apt.icao);
    const views=await regionalViews(regions,record);
    for(const arrival of [null,across[id]]){
      const {spawns,utm}=worldAnchor(record,arrival,views);
      for(const s of native){
        const p=spawns.find(p=>p.id==='WORLD-'+ids[s.id]+'-'+apt.icao);
        assert.ok(p?.airborne && !p.final);
        assert.equal(p.altitude,s.altitude);
        const {x,z}=grid.position(utm.inv(p.x,-p.z));
        assert.ok(Math.hypot(s.x-x,s.z-z)<.002);
        const front=grid.position(utm.inv(p.x+25*Math.sin(p.heading),-p.z+25*Math.cos(p.heading)));
        const bearing=Math.atan2(front.x-x,z-front.z);
        assert.ok(Math.abs(Math.sin(bearing-s.heading))<.00001 && Math.cos(bearing-s.heading)>0);
        n++;
      }
    }
  }
}
assert.equal(await regionalViews(regions,{regional:'tr'}),undefined);
console.log('PASS',n,'original views and headings across free flight and transcontinental projections');

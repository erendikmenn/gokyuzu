// Terrain viewport r83/01209 (Ramon) showed only its three neighbours.
// Use the same selection as the renderer and the normal route entry.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createWorldAirports,runwaySuitability} from '../src/maps/world-airports/index.js';
import {completeRunway} from '../src/maps/world-airports/runway-survey.js';
import {routeEntry,precise} from '../src/maps/world/catalog.js';
import {airportRecord} from '../src/maps/world/game-map.js';
import {freeGrid} from '../src/maps/world/free-grid.js';
import {nearbySelection} from '../src/maps/world/vicinity.js';
import {createUtm} from '../src/maps/utm.js';

const rev='f97cfec47c17f59994b6d01bd597bfda99e2de1461895af9f2face54b0847067';
const raw={
  id:'LLER',icao:'LLER',sourceId:'330388',type:'large_airport',country:'IL',lat:29.727009,lon:35.014116,
  elevationM:87.782,runways:[{id:'330389',geometry:'precise',lengthSource:'reported',
    aIdent:'01',a:{lat:29.711388,lon:35.00964},bIdent:'19',b:{lat:29.742928,lon:35.018459},
    lengthM:3599.993,widthM:null,surface:null}],
};
const original=structuredClone(raw);
assert.equal(precise(raw,raw.runways[0]),false,'do not weaken the width check');
const repaired=completeRunway(raw,rev);
assert.deepEqual(raw,original);
assert.equal(completeRunway(repaired,rev),repaired);
assert.equal(completeRunway(raw,'b'.repeat(64)),raw);
for(const changed of [{id:'IL-1'},{icao:'LLEV'},{type:'heliport'},{country:'EG'},{sourceId:'0'}]){
  const f={...raw,...changed};
  assert.equal(completeRunway(f,rev),f);
}
for(const changed of [{id:'0'},{geometry:'estimated'},{aIdent:'19'},{bIdent:'01'},
    {a:{lat:29.7,lon:35}},{widthM:22},{lengthM:3700},{surface:'GRASS'}]) {
  const f={...raw,runways:[{...raw.runways[0],...changed}]};
  assert.equal(completeRunway(f,rev),f);
}
function check(f,length,ends) {
  const [r]=f.runways;
  assert.ok(precise(f,r));
  assert.equal(r.aIdent+'/'+r.bIdent,ends);
  assert.equal(r.widthM,45);
  assert.equal(r.lengthM,length);
  assert.ok(Math.abs(Math.hypot(...freeGrid(r.a).fwd(r.b.lon,r.b.lat))-length)<1.5);
  assert.equal(runwaySuitability(f,'airliner',45).status,'ok');
  assert.match(r.widthSource,/AIP|ERSA/);
}
check(repaired,3600,'01/19');
const south={id:'235171',aIdent:'12R',bIdent:'30L',surface:'ASP'};
const north={id:'347965',aIdent:'12L',bIdent:'30R',a:{lat:34.53950119018555,lon:113.84100341796875},
  b:{lat:34.527198791503906,lon:113.87699890136719},widthM:60.046,lengthM:3599.993,
  geometry:'precise',lengthSource:'reported',surface:null};
const hub={id:'ZHCC',country:'CN',icao:'ZHCC',type:'large_airport',sourceId:'27199',runways:[south,north]};
const joined=completeRunway(hub,rev);
assert.equal(joined.runways[0],south);
assert.equal(joined.runways[1].surface,'CONCRETE');
assert.equal(north.surface,null);
assert.equal(completeRunway(joined,rev),joined);
for(const changed of [{id:'0'},{geometry:'estimated'},{aIdent:'12R'},{bIdent:'30L'},
    {a:{lat:34.54,lon:113.84}},{widthM:null},{lengthM:3500},{surface:'ASPHALT'}]) {
  const f={...hub,runways:[south,{...north,...changed}]};
  assert.equal(completeRunway(f,rev),f);
}

if (process.argv.includes('--snapshot')) {
  const db=createWorldAirports({baseURL:'.cache/world-airports',loadJSON:path=>JSON.parse(readFileSync(path))});
  for(const [id,strip,surface] of [['WICA','14','ASPHALT'],['ZGDY','08','CONCRETE'],['ZHCC','12L','CONCRETE']]){
    const f=await db.get(id),r=f.runways.find(x=>x.aIdent===strip);
    assert.ok(precise(f,r));
    assert.match(r.surfaceSource,/DGCA|AIP/);
    assert.equal(r.surface,surface);
    assert.equal(runwaySuitability({...f,runways:[r]},'airliner',45).status,'ok');
    const entry=await routeEntry(new URLSearchParams({from:id,to:'LFPG'}),db);
    assert.ok(entry.route.fields[0].runways.some(x=>x.aIdent===strip && x.surface===surface));
    if(id==='ZHCC')assert.equal(f.runways.find(x=>x.aIdent==='12R').surface,'ASP');
  }
  const project=f=>airportRecord(f,freeGrid(raw));
  const previous=new Map(['OJAQ','HETB','LLOV'].map(id=>[id,true]));
  for(const [id,code,iata,length,ends] of [['LLER','LLER','ETM',3600,'01/19'],
    ['AU-0539','YSWS','WSI',3700,'05/23'],['RKJB','RKJB','MWX',3160,'01/19']]){
    const f=await db.get(id);
    check(f,length,ends);
    for(const q of [code,iata])assert.equal((await db.search(q,{by:'code'}))[0].id,id);
    for(const p of id==='LLER'?[raw,{lat:29.723308381,lon:35.027903147}]:[f]){
      const rows=await db.nearby({lat:p.lat,lon:p.lon,radiusKm:41,limit:750});
      const wanted=nearbySelection(rows,new Set(),previous,project);
      assert.equal([...wanted.keys()][0],code);
      assert.ok(wanted.size<=3);
    }
    const entry=await routeEntry(new URLSearchParams({from:iata,to:'LFPG'}),db);
    assert.equal(entry.route.fields[0].id,id);
    assert.equal(entry.route.fields[0].runways[0].widthM,45);
    if(id==='AU-0539'){
      // The northern-grid helper omits the southern 10,000 km false northing.
      const grid=createUtm('EPSG:32656'), [r]=f.runways;
      for(const [e,x,y] of [[r.a,286914.061,6247443.790],[r.b,290067.115,6249379.830]]){
        const [a,b]=grid.fwd(e.lon,e.lat);
        assert.ok(Math.hypot(a-x,b+1e7-y)<.01);
      }
    }
  }
}
console.log('PASS runway source joins, surveyed limits, nearby fields and flight picker');

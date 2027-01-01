import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { assignRunway, resolveRunway } from '../src/weapons/return-approach.js';
import { landingEnds } from '../src/flight/assist.js';
import { military, nearestBase, atBase } from '../src/weapons/rearm.js';
import { createWorldAirports, distanceM } from '../src/maps/world-airports/index.js';
import { precise } from '../src/maps/world/catalog.js';

for (const name of ['Joint Base West', 'RAF Sample', 'Base aérienne 200', 'Hava Üssü', 'Fliegerhorst', 'Test Naval Air Station', 'Base Aérea Militar',
  'Naval Auxiliary Landing Field', 'Naval Outlying Field', 'Space Force Base', 'Estación Aeronaval', 'JGSDF Test', 'National Guard Base']) {
  assert.equal(military({ name }), true, name);
}
for (const name of ['Base Lake Seaplane Base', 'Rafter Airport', 'Civil Airport', 'Grass Field', 'Base Camp Airstrip', 'Base ULM', 'General FAP Example International Airport']) assert.equal(military({ name }), false);
for (const [country, name] of [['US','Test NAS JRB'], ['CA','CFB Sample'], ['IN','INS Sample']]) {
  assert.equal(military({country, name}), true);
  assert.equal(military({country:'FR', name}), false);
}
assert.equal(military({ name: 'Military Airport', military:false }), false);
assert.equal(military({ name: 'West', use:'ortak' }), true);
const fake = [
  {id:'North',lon:-179,lat:1,name:'Training Air Base'}, {id:'Far',lon:155,lat:1,name:'Training Air Base'},
  {id:'Civil',lon:179,lat:1,name:'Municipal Airport'}
];
const tiles = {}, index = { schema:1, revision:'0'.repeat(64),tileDegrees:4,tiles:{},countries:{},codes:[] };
for (const a of fake) {
  const k = Math.floor((a.lat+90)/4)*90 + Math.floor((a.lon+180)/4);
  (tiles[k] ??= []).push({...a,runways:[]});
  index.tiles[k] = tiles[k].length;
}
const dir = createWorldAirports({loadJSON:async p=>p.endsWith('manifest.json')?index:tiles[p.match(/(\d+)\.json$/)[1]]});
assert.equal((await dir.nearestMatching({lat:1,lon:179},military)).id,'North');
assert.equal((await dir.nearestMatching({lat:1,lon:135},military)).id,'Far');
assert.equal(await dir.nearestMatching({lat:1,lon:135},()=>false),null);
console.log('PASS joint bases, international designations, civilian exclusions, date line and distant fields');

if (existsSync('.cache/world-airports/manifest.json')) {
  const {airportRecord} = await import('../src/maps/world/game-map.js');
  const {freeGrid} = await import('../src/maps/world/free-grid.js');
  const all = new Map(), reader = createWorldAirports({loadJSON:async p=>JSON.parse(readFileSync('.'+p))});
  const ok = f=>military(f) && f.runways.some(r=>precise(f,r)&&r.aIdent&&r.bIdent);
  const data = await reader.manifest();
  for(const key of Object.keys(data.tiles)){
    const rows=JSON.parse(readFileSync('.cache/world-airports/'+data.revision+'/tiles/'+key+'.json'));
    for(const f of rows) if(military(f)) all.set(f.id, f);
  }
  const match=[];
  for(const f of all.values()) {
    const actual = await reader.get(f.id);
    if(actual && ok(actual))match.push(actual);
  }
  assert.ok(match.length>0);
  // A directory match must also work as a landing site in the flight's local frame.
  let arrivals = 0;
  for (const f of match) {
    const {airport} = airportRecord(f, freeGrid(f));
    const base = nearestBase([{...airport, military:true}], {x:0,z:0});
    assert.ok(base && Number.isFinite(base.distance) && atBase(base, base), f.id);
    // Test the catalogue geometry independently of terrain streaming.
    const eligible = landingEnds({airports:[airport]},1400);
    const selected = assignRunway(airport,{position:{x:0,z:11000},heading:0});
    assert.equal(!!selected,eligible.length>0,f.id);
    if (selected) {
      assert.equal(selected.airport,airport.icao);
      assert.deepEqual(resolveRunway(airport,selected.ident),selected,f.id);
      arrivals++;
    }
  }
  console.log('PASS',arrivals,'fields with fighter approaches,',match.length-arrivals,'below minimum length');
  const points = [[-36,146],[49,3],[45,-74],[-15,-47],[14,121],[38,33],[35,140],[-25,23],[0,-160],[70,24],[64,-152],[51,-2],[37,-122],[27,81]];
  for (const [lat,lon] of points) {
    const p={lat,lon}, result=await reader.nearestMatching(p,ok);
    assert.ok(result && ok(result));
    assert.ok(result.distanceM<=Math.min(...match.map(f=>distanceM(p,f)))+.01);
  }
  console.log('PASS', Object.values(data.tiles).reduce((a,b)=>a+b,0), 'catalog entries,',all.size,'possible,',match.length,'with game runways,',new Set(match.map(f=>f.country)).size,'country codes,',points.length,'global nearest checks');
}

// Run with --all for a complete local catalog sweep. This exercises the
// game reader, arrival selection and sim, without a renderer or network.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorldAirports, distanceM } from '../src/maps/world-airports/index.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { regionalWidths } from '../src/maps/world/widths.js';
import { nearbySelection } from '../src/maps/world/vicinity.js';
import { composeQueries } from '../src/sim/world-query.js';
import { nearbyRunways,runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
globalThis.window=globalThis;
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null},configurable:true});
const {airportRecord}=await import('../src/maps/world/game-map.js');
const grid=freeGrid({lon:28.75,lat:41.26});

const empty=new Set(),data={airports:[]},sim=composeQueries({},[],data);
const ends=runwayEnds(data);
const a={lat:49.01,lon:2.52}, b={lat:49.03,lon:2.52};
const hub={id:'DEMO',distanceM:201, ...a,runways:[{a,b,aIdent:'36',bIdent:'18',lengthM:2224,widthM:45,geometry:'precise'}]};
let fields=0, catalog=0, strips=0, checked=0, worst=0;
const countries=new Set(), missed=[];
let relativeError=0;
function check(row,rows) {
  // Reproduce a free-flight arrival from the same unselected origin
  // independently for each site, including the far side of the globe.
  const local=freeGrid({lon:28.75,lat:41.26});
  const [x,n]=grid.fwd(row.lon,row.lat);
  local.follow({x,z:-n});
  const project=f=>airportRecord(f,local);
  const code=row.icao||row.id;
  const list=nearbySelection(rows,empty,empty,project);
  if(!list.has(code)){missed.push(code);return;}
  const group=[...list.values()].map(r=>r.airport);
  assert.ok(group.length<=3);
  nearbyRunways(data,group);
  const current=list.get(code).airport;
  assert.ok(ends.some(e=>e.airport===code),code);
  for(const r of current.runways) {
    const {x,z}=r.center;
    assert.ok(sim.isOnRunway(x,z),code);
    const span=distanceM(...r.ends);
    relativeError=Math.max(relativeError,Math.abs(r.length/span-1));
    assert.ok(Math.abs(r.length/span-1)<.008,code);
    for(const e of r.ends) {
      const err=distanceM(e,local.inv(e.x,-e.z));
      assert.ok(err<.01,code);
      worst=Math.max(worst,err);
    }
    checked++;
  }
  nearbyRunways(data,[]);
  assert.ok(!sim.isOnRunway(current.center.x,current.center.z));
  assert.equal(ends.length,0);
}
check(hub,[hub]);checked=0;
console.log('PASS overflight contact and automatic removal');
if(process.argv.includes('--all')){
  const baseURL='.cache/world-airports';
  const loadJSON=async path=>JSON.parse(await readFile(path,'utf8'));
  const db=createWorldAirports({baseURL,loadJSON}),regions=regionCatalog({loadJSON});
  const widths=regionalWidths((await loadJSON('data/tr/airfields.json')).airfields);
  const {tiles,revision,stats}=await db.manifest();
  for(const k of Object.keys(tiles)){
    const tile=await loadJSON(baseURL+'/'+revision+'/tiles/'+k+'.json');
    for(const row of tile){
      catalog++;
      const f=await regions.align(widths(row));
      const {airport}=airportRecord(f,grid);
      if(!airport.runways.length)continue;
      fields++;strips+=airport.runways.length;
      if(row.country)countries.add(row.country);
      const rows=await db.nearby({...row,radiusKm:41,limit:750});
      check(row,await Promise.all(rows.map(f=>regions.align(widths(f)))));
    }
  }
  console.log(JSON.stringify({catalog,fields,strips,checked,countries:countries.size,worst,relativeError,missed}));
  assert.equal(catalog,stats.airports.kept);
  assert.equal(checked,strips);
}

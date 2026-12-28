import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group, PerspectiveCamera } from 'three';
import { MAPS } from '../src/maps/index.js';
import { streamRegions } from '../src/maps/world/region-stream.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { routeProjection } from '../src/maps/world/game-route.js';
import { createChartFrame } from '../src/ui/chart-frame.js';
import { chartAirports } from '../src/ui/chart-symbols.js';

const loadJSON=path=>path.endsWith('packs.json') ? {} : readFile(path,'utf8').then(JSON.parse);
const regions=regionCatalog({loadJSON});
const {grid,runways}=await regions.read('tr');
const airport=runways.airports.find(f=>f.icao==='LTBS');
const lagoon={lon:29.1028,lat:36.5402};
const utm=routeProjection({lon:-122.4,lat:37.78},lagoon);
const project=({lon,lat})=>{const [x,n]=utm.fwd(lon,lat);return {x,z:-n,y:930};};
const focus=project(lagoon),camera=new PerspectiveCamera();
const ctx={focus,map:{utm,fields:[],regions},loader:{loadJSON}};
const world=streamRegions(ctx,{object:new Group(),stats:{},showGlobe(){},update(){},dispose(){},updateSigns(){}},
  MAPS,{async terrain(){return {object:new Group(),tree:{},update(){},dispose(){}};},layers:[]});
await world.ready;
const sheet=p=>{
  const q=project(p);
  camera.position.copy(q);world.update(.05,camera);
  const chart=world.chartAt(q),frame=createChartFrame();
  frame.set(chart);
  const {x,z}=grid.position(p);
  assert.ok(Math.hypot(x-frame.gridX(q.x,q.z),z-frame.gridZ(q.x,q.z))<.05);
  return chart;
};
const tr=sheet(lagoon);
assert.ok(tr.country);
assert.equal(tr.geo,undefined,'do not request S2 and native imagery for the same surface');
assert.equal(tr.image,'tr-map');
assert.equal(tr.assets,'assets/tr/');
assert.equal(tr.airportNames.LTBS.code,'DLM');
assert.equal(world.surveyAt(focus).airportNames.LTBS.code,'DLM');
assert.equal(tr.fields.length,81);
assert.equal(tr.fields.find(a=>a.icao==='LTBS'),airport);
assert.equal(typeof tr.drawPlaces,'function');
assert.equal(chartAirports([],tr).length,81);
for(const [lon,lat] of [[27.13,38.42],[32.85,39.92],[39.72,41],[43.4,38.5]]) {
  assert.equal(sheet({lon,lat}),tr);
}
const city=sheet({lon:28.97,lat:41.02});
assert.equal(city.image,'ist-map');
assert.equal(city.axes,tr.axes);
assert.equal(city.terrain,tr.terrain);
assert.equal(city.fields.length,3);
assert.equal(sheet(lagoon),tr);
world.dispose();
console.log('PASS native Turkish chart and all 81 symbols, rotated arrival, lagoon / Aegean / Black Sea / east and back through Istanbul');

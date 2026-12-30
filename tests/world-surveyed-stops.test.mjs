import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {standPosition} from '../tools/geo/world/stand-position.mjs';
import {gatePositions} from '../data/world/airfield-gates.js';
import {airfieldPlans} from '../data/world/airfield-plans.js';
import {worldGate} from '../src/maps/world/game-gate.js';
import {worldAirfieldPlan} from '../src/maps/world/world-airfield-plans.js';
import {freeGrid} from '../src/maps/world/free-grid.js';

const lines=JSON.parse(readFileSync(new URL('../data/world/stand-lines.json',import.meta.url)));
const origins=new Set();
// The 28 later stops must not disappear when the two generated files
// are regenerated together. Verify all their selected references below.
assert.ok(Object.keys(lines).length>=92);
for (const id of ('DTTA EDDB EDDF EDDH ENGM ESGG HEAT HEGN HESH KBOI KIAD KMCI KSKA KSLC KSMF '+
  'LEMG LFLL LIEE MHLM OJAI OJAQ ORBI RPLL SKBO UTAA UUWW ZPPP ZSQD').split(' ')) {
  assert.ok(Object.hasOwn(lines,id),id+' measured stand missing');
}
for(const [icao,row] of Object.entries(lines)){
  const [id,lat,lon,heading,contact,way]=row;
  assert.match(icao,/^[A-Z]{4}$/);
  assert.ok(!worldAirfieldPlan(icao) && !Object.hasOwn(airfieldPlans,icao));
  assert.ok(!['LTFM','LTBA','LTFJ','KSFO','KOAK'].includes(icao));
  assert.equal(row.length,6);
  assert.ok(Number.isSafeInteger(way) && way>0 && !origins.has(way),icao);
  origins.add(way);
  assert.equal(typeof contact,'boolean');
  assert.equal(typeof id,'string');
  const stored=gatePositions[icao], computed=standPosition(row,contact);
  assert.equal(stored.length,computed.length,icao);
  assert.deepEqual(stored.slice(0,4),computed.slice(0,4),icao);
  // Only the projected end of the 80 m line uses trigonometry. Allow
  // cross-platform rounding there, below a micrometre on the ground.
  for (const axis of [4,5]) {
    assert.ok(Number.isFinite(stored[axis]) && Math.abs(stored[axis]-computed[axis])<=1e-12,
      icao+' projected coordinate '+axis);
  }

  // Isolate the streamed stand selection before terrain loads. A broad
  // parallel strip keeps this independent of the current airport catalog.
  const grid=freeGrid({lon,lat});
  const airport={icao,elevation:88,center:{x:0,z:0},runways:[
    {width:60,ends:[{x:-1400,z:540},{x:1400,z:540}]},
  ]};
  const gate=worldGate(airport,grid);
  assert.ok(gate.mapped && gate.id===id,icao);
  assert.equal(gate.label,(contact?'Kapı ':'Park ')+id);
  assert.ok(Math.hypot(gate.stop.x,gate.stop.z)<.001,icao);
  assert.ok(Math.abs((gate.headingDeg-heading+540)%360-180)<.00001,icao);
  const [, , , , bx,by]=gatePositions[icao];
  const [u,v]=grid.fwd(bx,by);
  assert.ok(Math.abs(Math.hypot(u,v)-80)<.001,icao);
  assert.ok((gate.entry.x-gate.stop.x)*u-(gate.entry.z-gate.stop.z)*v>0,icao);
}
for(const [code,id,link,way] of [
  ['KATL','A33',true,1192770308],['EDDM','302A',true,509473615],
  ['FACT','A8',false,293591850],['ZBAA','220',true,409562460],
]) {
  assert.equal(lines[code][5],way);
  assert.deepEqual(gatePositions[code].slice(0,2),[id,link]);
}
console.log('PASS',origins.size,'independent OSM stand references, labels and final straight directions');

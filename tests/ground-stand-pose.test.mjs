// Pass --survey to exercise every Turkish airliner stand on the full terrain tree.
// GK_FDM_WASM enables the same reset and control checks in the compiled model.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gateLoad } from '../src/ground/gate-load.js';
import { models } from './ground-game.mjs';
import wide from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const fleet = [wide, narrow, boeing];
const idle = { pitch:0, roll:0, yaw:0, throttle:0, brake:0 };
const surface = getGroundHeight => ({ getGroundHeight, isWater:()=>false, isOnRunway:()=>false });

function parked(make, spec, start, world, label) {
  const f = make(spec, { failureSeed:123 });
  const load = gateLoad(spec, null, false);
  f.reset(start, world, load.initial);
  load.shutDownAtGate(f);
  let dy = 0;
  const initial = f.altitude;
  for (let k=0; k<600; k++) {
    f.step(1/60, idle, world);
    assert.ok(!f.crashed && f.onGround && f.parkingBrake, label);
    assert.ok(f.groundSpeed < .005, label+' brake hold');
    assert.ok(Math.hypot(f.position.x-start.x, f.position.z-start.z) < .005, label+' horizontal shift');
    dy = Math.max(dy, Math.abs(f.altitude-initial));
  }
  assert.ok(dy < .01, label+' vertical excursion '+dy);
  assert.ok(f.getVisualState().gearCompression.every(v=>v>0 && v<1), label+' each strut loaded');
  return { f, dy };
}

for (const make of models) for (const spec of fleet) for (const grade of [-.08, .08]) {
  const start = { x:0, z:0, heading:0 }, world = surface((x,z)=>90-grade*z);
  const { f } = parked(make,spec,start,world,spec.id+' '+grade);
  assert.ok(Math.sign(f.pitch) === Math.sign(grade));
  // Removing the brake must restore normal downhill physics, including
  // rollback with the nose uphill. No stationary constraint survives reset.
  f.command('ground', { op:'brake', value:0 });
  for (let i=0; i<180; i++) f.step(1/60,idle,world);
  assert.ok(!f.parkingBrake && f.position.z * Math.sign(grade) > .2, 'roll downhill '+spec.id);
  for (let i=0; i<240; i++) f.step(1/60,{ ...idle, brake:1 },world);
  assert.ok(f.groundSpeed < .025 && !f.crashed, 'manual brake '+spec.id);
  f.command('ground', { op:'brake', value:1 });
  const stop = f.position.z;
  for (let i=0; i<180; i++) f.step(1/60,idle,world);
  assert.ok(f.parkingBrake && Math.abs(f.position.z-stop) < .01, 'brake re-engaged '+spec.id);
  // Runway, moving and airborne starts keep the original reset.
  f.reset(start,world,{parkingBrake:true});
  assert.ok(f.pitch === 0);
  f.reset(start,world,{atStand:true,parkingBrake:false});
  assert.ok(f.pitch === 0);
  f.reset({...start,altitude:2000,speed:135},world,gateLoad(spec,null,false).initial);
  assert.ok(!f.onGround && f.altitude===2000);
  f.dispose?.();
}
console.log('PASS both slope directions, brake release and braking for three airliners in',models.length,'models');

if (process.argv.includes('--survey')) {
  const { loadRegionalTerrain } = await import('./tr-data.mjs');
  const { createWorldAirports } = await import('../src/maps/world-airports/index.js');
  const { worldAnchor } = await import('../src/maps/world/game-map.js');
  const { worldGate } = await import('../src/maps/world/game-gate.js');
  const { regionalGrid, alignThresholds } = await import('../src/maps/world/region-grid.js');
  const { gatePositions } = await import('../data/world/airfield-gates.js');
  const { airfieldPlans } = await import('../data/world/airfield-plans.js');
  const read = f=>JSON.parse(readFileSync(f));
  const db = createWorldAirports({baseURL:'.cache/world-airports',loadJSON:read});
  const { fly, mirror } = loadRegionalTerrain();
  const grid = regionalGrid(read('data/tr/region.json')), survey = read('data/tr/runways.json');
  const codes = Object.keys({...gatePositions,...airfieldPlans}).filter(k=>/^LT[A-Z]{2}$/.test(k));
  assert.ok(codes.includes('LTAC') && codes.includes('LTBJ'));
  let worst = 0, n = 0;
  for (const id of codes) {
    const aligned = alignThresholds(await db.get(id),{id:'tr',runways:survey,grid});
    const { runways, utm } = worldAnchor(aligned, await db.get(id==='LTAI'?'LTAC':'LTAI'));
    const gate = worldGate(runways.airports[0],utm);
    const point = (x,z)=>grid.position(utm.inv(x,-z));
    const world = surface((x,z)=>{ const p=point(x,z); return mirror.getHeight(p.x,p.z); });
    const h = gate.heading, s = Math.sin(h), c = Math.cos(h);
    for (const spec of fleet) {
      const nose = -spec.contacts.find(w=>w.kind==='nose').position.z;
      const start = {x:gate.stop.x-s*nose,z:gate.stop.z+c*nose,heading:h};
      // Pin every relevant finest-level height tile before the first reset.
      for (const wheel of spec.contacts) {
        const {x,z} = wheel.position;
        const p = point(start.x+c*x-s*z,start.z+s*x+c*z);
        fly(p.x,p.z);
      }
      for (const make of models) {
        const {f,dy} = parked(make,spec,start,world,id+' '+gate.id+' '+spec.id);
        f.dispose?.();
        worst = Math.max(worst,dy); n++;
      }
    }
  }
  console.log('PASS', n, 'stand starts at', codes.length, 'airports, worst vertical excursion', (1000*worst).toFixed(3),'mm');
}

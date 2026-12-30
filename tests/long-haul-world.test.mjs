// Fixed-wing free flight beyond the World's initial 125 km chart and a paused AP capture.
import assert from 'node:assert/strict';
import { createCruise } from '../src/flight/long-haul.js';
import { onMap } from '../src/flight/long-haul-save.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createFixedWingModel, FDM } from './fdm.mjs';
import spec from '../src/aircraft/a350/spec.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

const local = { minX:-125000, maxX:125000, minZ:-125000, maxZ:125000 };
const region = { id:'world', originUTM:[0,0], local };
const world = { region, playable:true, terrain:{ levelAt:()=>2 }, getGroundHeight:()=>0,
  isWater:()=>false, hitTest:()=>null };
const simHost = createInThreadHost({world});
const view = simHost.attach(createFixedWingModel(spec,{failureSeed:70}));
view.reset({x:150000,z:0,heading:Math.PI/2,altitude:10668,speed:238},world);
view.command('autopilot');
const input = { pitch:0, roll:0, yaw:0, brake:0, throttle:view.throttle };
const state = { readyAt:1, simHost, world, view, input:{state:input}, def:{spec} };
const c = createCruise(state,()=>{});
assert.equal(view.autopilot.lnav,false);
assert.equal(c.limit(),'');
region.id='ist';
assert.equal(c.limit(),'terrain');
region.id='world';
const utm = freeGrid({lon:28.75,lat:41.25});
const map = {id:'world',region,module:{utm}};
const pos = {map:'world',x:150000,z:0,...utm.inv(150000,0)};
assert.ok(onMap(pos,map));
assert.ok(!onMap({...pos,lon:0},map));
for (const rate of [2,4,8,16]) {
  assert.ok(c.select(rate), c.limit());
  const tick = simHost.tick;
  c.elapsed = 1/30;
  for (let i=0; i<30; i++) { c.advance(c.elapsed,input); simHost.frame(); }
  assert.equal(simHost.tick-tick,60*rate);
  assert.ok(Math.abs(c.clock.effectiveRate-rate)<1e-6);
}
world.terrain.levelAt = () => -1;
c.advance(c.elapsed,input);
assert.equal(c.clock.reason,'terrain');
assert.equal(c.clock.rate,1);
assert.equal(c.clock.effectiveRate,1);

// Reproduce CLB and a small DES correction before AP takes the first tick.
// No time from a climb or altitude capture can be replayed at the new rate.
world.terrain.levelAt=()=>2;
const model = { ...simHost.model, warnings:{}, failures:{active:new Set()}, engines:[{}], position:view.position,
  velocity:view.velocity, altitude:10668, agl:10668, ias:140, fuel:15000, roll:0, pitch:2, verticalSpeed:0,
  autopilot:{on:true, athr:true, mode:'HDG CLB', altitude:10800} };
let ticks=0;
const fake = { ...state, simHost:{kind:'thread',model,step(){ticks++;}} };
const pending = createCruise(fake,()=>{});
pending.elapsed=1/30;
for (const [mode,altitude] of [['HDG CLB',10800],['HDG DES',10658]]) {
  Object.assign(model.autopilot,{mode,altitude});
  assert.equal(pending.select(16),true);
  assert.equal(pending.armed,16);
  assert.equal(pending.clock.rate,1);
  ticks=0;
  pending.advance(1/30,input);
  assert.equal(ticks,1);
  Object.assign(model.autopilot,{mode:'HDG ALT',altitude:10668});
  pending.advance(1/30,input);
  assert.equal(ticks,33);
  assert.equal(pending.clock.rate,16);
  model.warnings.overspeed=true;
  pending.advance(1/30,input);
  assert.equal(pending.clock.rate,1);
  assert.equal(pending.clock.reason,'warning');
  model.warnings.overspeed=false;
}
model.autopilot.mode='HDG CLB';
model.autopilot.altitude=11000;
assert.ok(pending.select(16));
input.roll=.1;
pending.advance(1/30,input);
assert.equal(pending.armed,0);
assert.equal(pending.clock.reason,'manual');
console.log('PASS World A350 HDG outside chart, measured rates, capture and safety',FDM);

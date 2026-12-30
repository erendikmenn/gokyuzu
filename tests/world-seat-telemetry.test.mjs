// node tests/world-seat-telemetry.test.mjs
import assert from 'node:assert/strict';
import { aircraft, def } from './world-a350-fixture.mjs';
import { createFlightState, readFlight, FPM, KT } from '../src/avionics/core.js';
import { distanceM } from '../src/maps/world-airports/geo.js';
const { worldAnchor } = await import('../src/maps/world/game-map.js');
const { createDisplay, draw } = await import('./small-canvas.mjs');

const a = {lat:10,lon:-179.99}, b = {lat:10,lon:-179.959};
const world = worldAnchor({ id:'DATE', ...a, runways:[{a,b,aIdent:'09L',bIdent:'27R',geometry:'precise',
  lengthM:3400,widthM:60,surface:'ASP'}] });
const [x,n] = world.utm.fwd(179.99,10);
const data = { position:{x,y:100,z:-n}, velocity:{x:140/KT,y:0,z:0}, spec:def.spec, heading:90,
  altitude:100, ias:134/KT, airspeed:138/KT, verticalSpeed:-710/FPM, fuel:21450.3, mass:196450,
  engines:[{n1:.605},{n1:.716}], simTime:4 };
const panels = new Map();
function check(name, ...expected) {
  if (!panels.has(name)) panels.set(name,createDisplay('a350.'+name));
  const { words } = draw(panels.get(name),data,world,.5);
  assert.doesNotMatch(words.join(' '),/NaN|undefined|Infinity/);
  for (const text of expected) assert.ok(words.includes(text),name+' missing '+text+' in '+words);
  return words;
}
check('capt','134','GS 140 TAS 138','-710','328','DATE 09L','1.2 NM');
check('chart','THR 09L','1.18 NM','GS 140 KT','HDG 090°','VECTOR   30 S');
check('isis','134','328');
check('fcu','SPD','V/S','FD');
check('ecam','60.5','71.6','21450');
check('data','21450');
check('mfd','DATE 09L','140 KT','328 FT');
data.engines[1].n1 = NaN;
data.engines[0].n1 = data.fuel = 0;
const ecam = check('ecam','0.0','0');
assert.ok(!ecam.includes('71.6') && !ecam.includes('21450'));
console.log('PASS  A350 sensors, fuel and airport vector across the antimeridian');

// A time warp, a frozen panel and a teleport must not turn a height delta
// into a false VSI reading. The game supplies a vertical velocity in m/s.
data.simTime += 1.6;
data.verticalSpeed = 1280/FPM;
data.altitude += 1.6*data.verticalSpeed;
check('capt','1280');
const panel = panels.get('capt'), before = panel.texture.version;
check('capt','1280');
assert.equal(panel.texture.version,before);
data.simTime += .1;
data.verticalSpeed = 0;
data.altitude = 10668;
data.position.x += 100000;
data.resets = 1;
const jumped = check('capt','35000','10 NM');
assert.ok(!jumped.includes('1280') && !jumped.includes('1.2 NM'));
for (const p of panels.values()) p.dispose();

const s = createFlightState();
for (const [origin,altitude,heading,gs,feet] of [
  [{lat:41.045,lon:29.035},1150,42,240,3773],
  [{lat:-1.999999,lon:-179.999999},-30.48,-1,0,-100],
  [{lat:90,lon:40},NaN,33,NaN,0],
]) {
  const field = worldAnchor({ ...origin, id:'TEST', runways:[] });
  assert.ok(distanceM(field.utm.inv(0,0),origin)<.001);
  readFlight(s,{altitude,heading,velocity:{x:gs,z:0}},field,.1);
  assert.equal(Math.round(s.alt), feet);
  assert.equal(Math.round(s.gs), Number.isFinite(gs) ? Math.round(gs*KT) : 0);
  assert.equal(s.hdg,(heading+360)%360);
}
readFlight(s,{velocity:{x:51.4444,z:0},gear:NaN,airspeed:Infinity,verticalSpeed:NaN},world,.1);
assert.equal(Math.round(s.gs),100);
assert.ok([s.tas,s.ias,s.gear,s.vs,s.alt].every(Number.isFinite));

const { view, host, world: live } = await aircraft();
view.reset(live.spawns.find(p=>p.final),live,{approach:true});
const controls = { throttle:view.throttle, pitch:0, roll:0, yaw:0, brake:0 };
for (let i=0; i<96; i++) host.step(1/60,controls);
host.frame();
readFlight(s,view,live,.1);
assert.ok(Math.abs(view.simTime-1.6)<1e-5);
assert.equal(s.vs,view.verticalSpeed*FPM);
assert.ok(s.vs < 0 && s.ias > 100);
const capt = createDisplay('a350.capt');
const last = draw(capt,view,live,.2).words;
assert.ok(last.includes(String(Math.round(s.vs/10)*10)));
capt.dispose();
console.log('PASS  units, coordinate edges, invalid sensors, time warp, hold, seek and actual FDM descent');

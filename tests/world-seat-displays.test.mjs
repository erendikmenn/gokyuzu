// node tests/world-seat-displays.test.mjs
import assert from 'node:assert/strict';
import { aircraft, def, loadDeck } from './world-a350-fixture.mjs';
import { panelClock, panelFactory } from '../src/app/flight-deck.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { pages } from '../src/aircraft/a350/displays.js';
const { createDisplay } = await import('./small-canvas.mjs');

const { world, host, view, rig } = await aircraft();
const deck = await loadDeck();
rig.attachCockpit(deck);
rig.setView('cockpit');
rig.update(0,host.frame());
const make = panelFactory(createDisplay,def.id,false);
const screens = Object.entries(def.model.displays).map(([name,type]) => {
  const mesh = rig.screens[name], display = make(type);
  assert.equal(mesh, deck.getObjectByName(name));
  assert.ok(display.texture.flipY && display.texture.image === display.canvas);
  assert.ok(mesh.geometry.attributes.uv.version > 0);
  return { mesh, type, display };
});
assert.equal(screens.length, 8);
const screen = id => screens.find(s => s.type === 'a350.'+id).display;
const clock = panelClock(screens);
let time = 1000;
function tick(urgent = false) {
  clock(1/60,.05,view,world,urgent,time);
  time += 1000/60;
}
for (let i=0; i<180; i++) tick();
const words = id => screen(id).canvas.getContext().texts.map(t=>t.s);
const capt = words('capt'), fo = words('fo');
for (const row of [capt,fo]) {
  for (const item of ['VR 141','GS 0 TAS 0','KJFK 13R','GEAR DN','5 NM']) assert.ok(row.includes(item),item);
}
assert.ok(capt.indexOf('VR 141') < capt.indexOf('KJFK 13R'));
assert.ok(fo.indexOf('VR 141') > fo.indexOf('KJFK 13R'));
assert.ok(words('chart').includes('THR 13R'));
assert.ok(words('data').includes('205000'));
assert.ok(words('ecam').includes('PARK BRK'));
assert.ok(words('mfd').includes('KJFK 13R'));
assert.ok(words('isis').includes('1013 HPA'));
assert.ok(words('fcu').includes('FD'));

// Primary panels and the standby instrument are staggered. Drawing an
// identical set of commands must not upload another texture.
const versions = () => screens.map(s=>s.display.texture.version);
const start = versions(), draws = screens.map(s=>s.display.draws);
for (let i=0; i<60; i++) {
  const a = screen('capt').draws, b = screen('isis').draws;
  tick();
  assert.ok(screen('capt').draws === a || screen('isis').draws === b);
}
assert.deepEqual(versions(),start);
for (const [i,{type,display}] of screens.entries()) {
  const rate = display.draws - draws[i];
  const limit = Math.min(15,pages[type][1]);
  assert.ok(rate >= Math.floor(limit*.7) && rate <= limit, type+' '+rate);
}
view.reset(world.spawns.find(s=>s.final),world,{approach:true});
view.command('autopilot');
host.step(1/60,{ throttle:.5,pitch:0,yaw:0,roll:0,brake:0 });
const visual = host.frame();
rig.update(1/60,visual);
tick(true);
assert.ok(screen('capt').texture.version > start[1]);
assert.ok(words('fcu').includes('AP 1'));
assert.ok(words('capt').includes('FLAPS FULL'));
for (const {display} of screens) {
  const {texts} = display.canvas.getContext();
  assert.doesNotMatch(texts.map(t=>t.s).join(' '), /NaN|Infinity|undefined|TEST 36|NO DATA/);
  assert.ok(texts.every(t=>Number.isFinite(t.x) && Number.isFinite(t.y)));
  display.dispose();
}
console.log('PASS  eight A350 screens, captain/FO layout, shared clock, upload suppression and AP refresh');

// Record the application's actual A350 pages before rasterization.
const state = createFlightState(), tyres = [], turns = [], labels = [];
const ctx = new Proxy({
  roundRect(x,y,w,h) { if (h === 22 || h === 32) tyres.push(y); },
  rotate(angle) { turns.push(angle); },
  fillText(text) { labels.push(String(text)); },
}, { get: (o,k) => o[k] ?? ((...args) => {
  for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a),k);
}) });
readFlight(state,{ gear:.5,roll:18,flaps:.75,gearHandleDown:true },world,.01);
pages['a350.ecam'][0](ctx,state);
assert.deepEqual(Object.values(Object.groupBy(tyres,y=>y)).map(r=>r.length).sort(),[2,4,4]);
assert.ok(labels.includes('50%'));
pages['a350.data'][0](ctx,state);
assert.ok(labels.includes('TRANSIT'));
for (const id of ['capt','isis']) {
  turns.length = 0;
  pages['a350.'+id][0](ctx,state,null);
  assert.ok(turns.some(t=>Math.abs(t+Math.PI/10)<1e-8));
}
rig.update(.1,{ ...visual, gear:.5, flaps:.75 });
assert.equal(deck.getObjectByName('gear_handle').rotation.x,0);
assert.equal(deck.getObjectByName('lever_R').rotation.x,-.75 + .75*1.45);
rig.update(.1,{ ...visual, gear:1, flaps:0 });
assert.equal(deck.getObjectByName('gear_handle').rotation.x,.625);
assert.equal(deck.getObjectByName('lever_R').rotation.x,-.75);
console.log('PASS  five axles, attitude rotations, gear transit, flap and gear levers');

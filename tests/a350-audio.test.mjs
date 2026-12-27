import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import p from '../src/audio/profiles/a350.js';
import small from '../src/audio/profiles/a320neo.js';
import { clearMechanics, updateMotion } from '../src/audio/mechanics.js';

const layer = id => p.layers.find(l => l.id === id);
assert.equal(new Set(p.layers.map(l => l.id)).size, p.layers.length);
const fans = ['lo', 'mid', 'hi'].map(n => layer('fan_' + n));
for (let step = 22; step <= 100; ++step) {
  const n1s = step / 100, e = { n1s, pow: (n1s - .22) / .78, on: 1, lit: 1 };
  for (const [i, l] of fans.entries()) {
    if (l.gain({}, e) > .001) assert.ok(Math.abs(l.rate({}, e) * [.25,.58,.92][i] - n1s) < .0001);
  }
  for (const id of ['ip', 'hp', 'buzzsaw', 'jet_lo', 'jet_hi']) {
    const l = layer(id);
    assert.ok(l.file.startsWith('a350/') && l.perEngine && Number.isFinite(l.rate({}, e)));
    assert.equal(l.gain({}, { ...e, on: 0 }), 0);
  }
}
const windmill = { on: 1, lit: 0, pow: .15, rev: 1, n1s: .34 };
assert.equal(layer('jet_lo').gain({}, windmill), 0);
assert.equal(layer('reverse').gain({}, windmill), 0);
assert.ok(layer('reverse').gain({}, { ...windmill, lit: 1 }) > 0);
for (const id of ['squeal', 'brake_moan']) {
  const gain = layer(id).gain;
  const s = { mainContact: true, brakes: .9, gs: 6 };
  assert.ok(gain(s) > 0);
  for (const c of [{ mainContact:false }, { gs:0 }, { brakes:0 }]) assert.equal(gain({ ...s, ...c }),0);
}
const events = [], I = { profile:p };
clearMechanics(I);
let frame = { t:0, gear:1, gearHandle:true, thr:.3, rev:0, flapsIndex:0, flaps:0, slats:0, brakePanel:0 };
function step(dt, changes) {
  const before = frame;
  frame = { ...frame, t:frame.t+dt, ...changes };
  updateMotion(I, frame, before, (_, key) => events.push(key));
}
step(.1, { slats:.04, flapsIndex:1 });
assert.equal(layer('flap_motor').gain(frame), 1);
step(.2, {});
assert.equal(layer('flap_motor').gain(frame), 0);
for (const gear of [.99,.85,.20,.15,0]) step(.1, { gearHandle:false, gear });
assert.equal(frame.gearMoving, 0);
assert.deepEqual(events, ['flapLever','gearLever','gearUnlock','gearDoor','gearLockUp','gearDoorShut']);
step(.2, { onGround:true, brakePanel:1 });
assert.deepEqual(events.slice(-2), ['spoiler','brakeLever']);
const fwc = p.alerts.systems[0]();
assert.equal(small.alerts.systems[0]().loops.crc.file,'a320neo/crc');
assert.equal(fwc.loops.crc.file,'a350/crc');
const tones = [], speech = [], loops = {};
const io = { now:10, speakingSystem:()=>false, speaking:()=>false, endedAt:()=>0,
  say:(_, file)=>speech.push(file), tone:file=>tones.push(file), loop:(k,on)=>{loops[k]=on;}, stop(){} };
const state = { dt:.05, w:{}, wHas:{}, kt:155, ft:1800, fpm:-700, gear:1, thr:.32, rev:0, n1max:.55,
  flapsIndex:5, landIdx:5, fuelKg:26000, onGround:false };
function sample(delta) { io.now += .05; fwc.update({ ...state, ...delta },io,{}); }
sample({}); sample({ w:{engineFail:true} });
assert.deepEqual(tones,['a350/single_chime']);
sample({ w:{engineFail:true}, n1max:.02 });
assert.equal(loops.crc,true);
sample({}); assert.equal(loops.crc,false);
sample({ w:{overspeed:true} }); assert.equal(loops.crc,true);
sample({ ft:505 }); assert.ok(speech.includes('a320neo/v_500'));
sample({ ft:300, w:{stall:true} }); assert.ok(speech.includes('a320neo/v_stall'));
sample({ ft:35 }); sample({ ft:20 }); assert.ok(speech.includes('a320neo/v_20_retard'));
if (process.argv[2]) {
  const m = JSON.parse(readFileSync(process.argv[2],'utf8'));
  const systems = p.alerts.systems.map(mk=>mk());
  const loops = [...p.layers, ...systems.flatMap(s => Object.values(s.loops || {}))].map(l => l.file);
  const all = new Set([...loops, ...Object.values(p.shots), ...systems.flatMap(s => s.files),
    p.alerts.chime, p.alerts.apDisconnect, p.alerts.apDisconnectLoop, p.alerts.apButton]);
  for (const file of all) assert.ok(m[file]?.m4a && m[file].dur > 0, file);
  for (const file of loops) assert.ok(m[file].loopStart > 0 && m[file].loopDur > .1, file);
  for (const file of Object.keys(m).filter(f => f.startsWith('a350/'))) assert.ok(all.has(file),file);
  console.log(all.size, 'audio paths in staging manifest');
}
console.log('A350 spool matching, cutoff, reverse, rolling contacts, slats, gear, spoilers, cautions, alarms and callouts passed');

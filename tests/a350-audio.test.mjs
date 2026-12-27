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
const roll = layer('roll'), runway = { cockpit:true, rolling:1, gs:55 };
assert.ok(roll.gain(runway) > 0 && roll.rate(runway) > 1.6);
assert.equal(roll.gain({ ...runway, rolling:0 }), 0);
assert.equal(roll.gain({ ...runway, gs:0 }), 0);
assert.ok(roll.lp(runway) > roll.lp({ ...runway, gs:20 }));
assert.ok(roll.lp(runway) < 110 && roll.lp({ ...runway, cockpit:false }) > 3000);
assert.equal(roll.rate({ ...runway, cockpit:false }), .55 + 55 / 70);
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
sample({ ft:505 }); assert.ok(speech.includes('a350/v_500'));
sample({ ft:300, w:{stall:true} }); assert.ok(speech.includes('a350/v_stall'));
sample({ ft:35 }); sample({ ft:20 }); assert.ok(speech.includes('a350/v_20_retard'));
const systems = p.alerts.systems.map(mk => mk());
const voiceFiles = systems.flatMap(s => s.files).filter(file => file.includes('/v_'));
assert.ok(voiceFiles.every(file => file.startsWith('a350/')));
assert.equal(new Set(voiceFiles).size, 62);
const terrain = systems.find(s => s.name === 'egpws');
terrain.update({ ...state, ft:470, gear:0 }, io, {});
assert.equal(speech.at(-1), 'a350/v_toolow_gear');
terrain.update({ ...state, ft:450, w:{pullUp:true} }, io, {});
assert.equal(speech.at(-1), 'a350/v_terrainahead_pullup');
assert.equal(small.alerts.apDisconnect, 'a320neo/cavalry');
assert.ok(small.alerts.systems[0]().files.includes('a320neo/v_500'));

// A full simulated approach through the actual voice queue and AP event listener.
// small-audio is a Web Audio stand-in and never opens an audio device.
const { flight, listen, sources, tick, wait } = await import('./small-audio.mjs');
const spec = (await import('../src/aircraft/a350/spec.js')).default;
const a = await listen('a350'), f = flight(spec, {
  gear:1, gearHandleDown:true, flaps:1, slats:1, flapsIndex:5, airspeed:78, ias:78, throttle:.32,
  velocity:{x:0, y:-3.048, z:-78}, verticalSpeed:-3.048,
});
async function run(frames) {
  for (let i = 0; i < frames; ++i) tick(a, f);
  await wait(1);
}
await run(40);
f.emit('autopilot', {on:false, refused:true});
assert.equal(a.apdActive, false);
f.emit('autopilot', {on:false, reason:'pilot'});
await run(1);
const source = name => sources.findLast(s => s.buffer?.file?.includes('/a350/' + name + '.'));
assert.ok(source('ap_button'));
assert.equal(!!source('cavalry').loop, false);
await run(20);
assert.equal(a.apdActive, false);
f.emit('autopilot', {on:false, reason:'engines'});
await run(1);
assert.equal(source('cavalry_loop').loop, true);
await run(42);
assert.ok(a.apdActive);
a.acknowledge();
assert.ok(!a.apdActive && source('cavalry_loop').stopped > 0);
a.setAlertPrefs({chimes:false});
f.emit('autopilot', {on:false, reason:'engines'});
assert.equal(a.apdActive, false);
a.setAlertPrefs({chimes:true});

for (const autoland of [false, true]) {
  f.resets++;
  f.autopilot = {on:autoland, mode:'', athr:autoland};
  const from = a.trace.length;
  for (let h = 3100; h > 0; h -= .5) {
    f.agl = f.altitude = f.position.y = h * .3048;
    f.position.z -= 3.9;
    if (autoland) f.autopilot.mode = h < 50 ? 'FLARE' : h < 400 ? 'LAND' : 'GS';
    f.throttle = h <= 21 ? 0 : .32;
    tick(a, f);
    if (h % 2 === 0) await Promise.resolve();
  }
  const said = a.trace.slice(from).filter(e => e.kind === 'voice').map(e => e.rel);
  const expected = [2500, 1000, 500, 400, 'hundredabove', 'minimum', 100, 50, 40, 30,
    ...(autoland ? [20, '10_retard'] : ['20_retard', 10]), 5];
  assert.deepEqual(said, expected.map(id => 'a350/v_' + id));
}
// Leaving the levers up repeats RETARD without repeating the height. IDLE clears it.
f.resets++;
f.autopilot = {on:false};
f.throttle = .32;
const beforeFlare = a.trace.length;
for (let h = 85; h > 0; h -= .25) {
  f.agl = f.altitude = f.position.y = h * .3048;
  f.position.z -= 3.9;
  f.verticalSpeed = f.velocity.y = -1.524;
  if (h <= 11) f.throttle = 0;
  tick(a, f);
  if (h % 1 === 0) await Promise.resolve();
}
const flare = a.trace.slice(beforeFlare).filter(e => e.id === 'fwc:retard' && e.kind === 'voice');
assert.deepEqual(flare.map(e => e.rel), ['a350/v_20_retard', 'a350/v_retard']);
if (process.argv[2]) {
  const m = JSON.parse(readFileSync(process.argv[2],'utf8'));
  const loops = [...p.layers, ...systems.flatMap(s => Object.values(s.loops || {}))].map(l => l.file);
  loops.push(p.alerts.apDisconnectLoop);
  const all = new Set([...loops, ...Object.values(p.shots), ...systems.flatMap(s => s.files),
    p.alerts.chime, p.alerts.apDisconnect, p.alerts.apDisconnectLoop, p.alerts.apButton]);
  for (const file of all) assert.ok(m[file]?.m4a && m[file].dur > 0, file);
  for (const file of loops) assert.ok(m[file].loopStart > 0 && m[file].loopDur > .1, file);
  for (const file of Object.keys(m).filter(f => f.startsWith('a350/'))) assert.ok(all.has(file),file);
  for (const file of voiceFiles) {
    assert.ok(m[file].peak <= -2 && m[file].lufs > -25 && m[file].lufs < -17, file);
    assert.ok(!m[file].loopDur, file);
    assert.notEqual(m[file].h?.m4a, m[file.replace('a350/', 'a320neo/')]?.h?.m4a, file);
  }
  const low = m[p.alerts.apDisconnect], high = m[p.alerts.apDisconnectLoop];
  assert.equal(low.dur, .8);
  assert.equal(high.loopDur, .4);
  assert.ok(high.lufs - low.lufs >= 4);
  console.log(all.size, 'audio paths in staging manifest');
}
console.log('A350 spool matching, cutoff, reverse, rolling contacts, slats, gear, spoilers, cautions, alarms and callouts passed');

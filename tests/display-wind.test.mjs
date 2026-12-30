// The wind on the navigation displays (src/avionics/core.js) is the wind there is: none in still air, whatever the aircraft does, and the
// one that was set otherwise. The A320's and the 737's displays read 5 to 11 kt in every climb and turn of a still day.
//   node tests/display-wind.test.mjs
import assert from 'node:assert/strict';
import { createDisplay, draw } from './small-canvas.mjs';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';

const DECL = 13, world = { runways: { airports: [], magneticDeclination: DECL }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const clamp = (v) => Math.max(-1, Math.min(1, v)), wrap = (a) => ((a % 360) + 540) % 360 - 180;
const UP = 30 ** (1 / 7);   // the wind is given at 10 m and grows with height up to 300 m (weather.js)
let looks = 0; const worst = {};
for (const id of ['a320neo', 'b737', 'f16', 'kaan']) for (const wind of [null, { windFromDeg: 300, windKt: 25 }, { windFromDeg: 40, windKt: 12 }]) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}), S = createFlightState();
  if (wind) m.setWeather(wind);
  m.reset({ x: 0, z: 0, heading: 1, altitude: 1500, speed: spec.spawnSpeed }, world); m.setAssist(false);
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.9, brake: 0 }; m.pendingThrottle = null;
  for (let i = 0; i < 150 * 60; i++) {   // level, a climb, a turn, a steep one the other way, a descent, each 30 s; a pedal now and then
    const leg = Math.floor(i / 1800), pitch = [3, 11, 4, 6, -4][leg], bank = [0, 0, 25, -45, 0][leg];
    inp.pitch = clamp((pitch - m.pitch) * 0.08); inp.roll = clamp((bank - m.roll) * 0.03); inp.yaw = i % 1200 < 200 ? 0.4 : 0; inp.throttle = leg === 4 ? 0.3 : 0.9;
    m.step(1 / 60, inp, world);
    if (i % 2) readFlight(S, m, world, 1 / 30);
    if (i < 1200 || i % 30) continue;
    looks++; const want = wind ? wind.windKt * UP : 0, off = Math.abs(S.windSpd - want); worst[id] = Math.max(worst[id] || 0, off);
    assert.ok(off < 2, `${id}, ${JSON.stringify(wind)}, ${(i / 60).toFixed(0)} s, pitch ${m.pitch.toFixed(0)}°, bank ${m.roll.toFixed(0)}°: the display says ${S.windSpd.toFixed(1)} kt`);
    if (wind) assert.ok(Math.abs(wrap(S.windDir - (wind.windFromDeg - DECL))) < 6, `${id}: from ${S.windDir.toFixed(0)}° magnetic, it blows from ${wind.windFromDeg}° true`);
  }
}
// and the words on the screen, in a climbing turn
for (const [id, type] of [['a320neo', 'a320.nd'], ['b737', 'b737.nd']]) for (const wind of [null, { windFromDeg: 300, windKt: 25 }]) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}); if (wind) m.setWeather(wind);
  m.reset({ x: 0, z: 0, heading: 1, altitude: 1500, speed: spec.spawnSpeed }, world);
  const fly = (s) => { for (let i = 0; i < Math.round(s * 60); i++) m.step(1 / 60, { pitch: clamp((9 - m.pitch) * 0.08), roll: clamp((25 - m.roll) * 0.03), yaw: 0, throttle: 0.9, brake: 0 }, world); };
  fly(15); const words = draw(createDisplay(type), m, world, 20, fly).words, said = words.filter((w) => /^\d{3}°?\/\s*\d+/.test(w)).pop() ?? '', kt = Number(said.split('/')[1]);
  assert.ok(said && (wind ? Math.abs(kt - 25 * UP) <= 2 : kt === 0), `${type}, ${wind ? `${(25 * UP).toFixed(0)} kt` : 'still air'}: it says "${said}"`); looks++;
}
console.log(`PASS the wind on the displays: ${looks} looks, at most ${Math.max(...Object.values(worst)).toFixed(2)} kt off`);

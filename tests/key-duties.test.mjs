// Every key of the help does what the help says, in every aircraft: the digits set the throttle, G, F, V, K, N, U, B and O move what they name, a held
// K is for as long as it is held, and with the autopilot on the steering keys move its targets the way they would move the aircraft. The keys go through
// the shipped input source into the flight models, wired as src/app/main.js does it. The rows of the help are read next to it: the pad's row names no
// button that does nothing in this aircraft.   node tests/key-duties.test.mjs [ids]   (GK_FDM=wasm: over the Rust core)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInput } from '../src/flight/input.js';
import { createFixedWingModel, createHelicopterModel } from './fdm.mjs';

const ACTIONS = JSON.parse(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8').match(/SYSTEM_ACTIONS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
const WORLD = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const wrap = (a) => ((a % 360) + 540) % 360 - 180, over = (f) => Math.hypot(f.velocity.x, f.velocity.z);
let count = 0;
/** An aircraft at a place with the keyboard on it. */
async function sit(id, start) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = (spec.category === 'helicopter' ? createHelicopterModel : createFixedWingModel)(spec, {}), h = {};
  f.reset({ x: 0, z: 0, heading: 1, ...start }, WORLD); f.setAssist(false);
  const input = createInput({ addEventListener: (t, fn) => { h[t] = fn; } }); input.setAircraft(spec); input.setThrottle(f.pendingThrottle ?? f.throttle ?? 0); f.pendingThrottle = null;
  for (const a of ACTIONS) input.on(a, () => f.command(a));
  const run = (s) => { for (let k = 0; k < Math.round(s * 60); k++) { input.update(1 / 60); f.step(1 / 60, input.state, WORLD); } }, ev = (code) => ({ code, key: code, repeat: false, target: null, preventDefault() {} });
  const hold = (code, s = 0.05) => { h.keydown(ev(code)); run(s); h.keyup(ev(code)); };
  run(1);
  return { f, input, run, hold, spec, ok: (what, right, saw) => { count++; assert.ok(right, `${id}, ${what}: ${saw}`); } };
}
/** The text of a help row (a key with several rows: all of them). */
const help = (s) => (key) => s.input.bindings.filter((r) => r.keys === key).map((r) => r.label).join(' · ');
for (const id of (process.argv[2] || 'a320neo,b737,f16,f4,f22,f35,kaan,nf5').split(',').filter((x) => x !== 'uh60')) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, fighter = spec.category === 'fighter', AIR = { altitude: 2500, speed: spec.spawnSpeed }, SLOW = { altitude: 1500, speed: fighter ? 120 : 85 };
  let s = await sit(id, AIR), { f } = s; const row = help(s), pad = row('Oyun kolu');
  s.ok('the help of F / V', fighter ? /^Flap: iniş konumu \/ otomatik/.test(row('F / V')) : /^Flap .*indir \/ topla/.test(row('F / V')), row('F / V')); s.ok('the help of the pad', /B \/ X: flap/.test(pad) && /D-pad ↑ takım, ↓ hava freni, ← otopilot/.test(pad) && /L3: ters itki/.test(pad) === !fighter, pad);
  const detent = spec.engines?.abDetent ?? spec.abDetent ?? 0.9;
  for (let d = 1; d <= 10; d++) { s.hold(`Digit${d % 10}`); s.run(0.3); const want = d === 10 ? 1 : fighter && d === 9 ? detent : d / 10; s.ok(`${d % 10}: throttle`, Math.abs(f.throttle - want) < 0.02, `${f.throttle}, ${want} expected`); }
  ({ f } = s = await sit(id, AIR)); assert.ok(!f.gearHandleDown); s.hold('KeyG'); s.run(20); s.ok('G: gear down', f.gearHandleDown && f.gear > 0.98, f.gear); s.hold('KeyG'); s.run(20); s.ok('G again: up', !f.gearHandleDown && f.gear < 0.02, f.gear);
  // flaps: whatever the step moves, the flaps, the slats or (a fighter's manual setting) the handle
  ({ f } = s = await sit(id, SLOW)); const wing = () => f.flaps + (f.getVisualState().slats || 0); s.hold('KeyV'); s.hold('KeyV'); s.hold('KeyV'); s.hold('KeyV'); s.hold('KeyV'); s.run(40); const up = [wing(), f.flapsLabel]; s.hold('KeyF'); s.run(14); const down = [wing(), f.flapsLabel]; s.hold('KeyV'); s.run(14); const back = [wing(), f.flapsLabel];
  s.ok('F: flaps down', down[0] > up[0] + 0.05 && down[1] !== up[1], `${up} → ${down}`); s.ok('V: and up again', back[1] === up[1], `${down} → ${back}`);
  ({ f } = s = await sit(id, AIR)); s.hold('KeyK'); s.run(3); const out = f.speedbrake; s.hold('KeyK'); s.run(3); s.ok('K: out and in', out > 0.3 && f.speedbrake < 0.05, `${out}, ${f.speedbrake}`); s.hold('KeyK', 2); const held = f.speedbrake; s.run(3); s.ok('K held: as long as it is held', held > 0.3 && f.speedbrake < 0.05, `${held}, ${f.speedbrake}`);
  // the autopilot's targets
  ({ f } = s = await sit(id, AIR)); s.hold('KeyO'); s.run(2); s.ok('O: autopilot', f.autopilot.on, f.autopilot.on);
  for (const [key, what, way, by] of [['KeyS', 'altitude', 1, 5], ['KeyW', 'altitude', -1, 5], ['KeyD', 'heading', 1, 0.5], ['KeyA', 'heading', -1, 0.5], ['KeyX', 'speed', 1, 0.5], ['KeyZ', 'speed', -1, 0.5]]) {
    const was = f.autopilot[what]; s.hold(key, 1.5); s.run(0.3); const now = f.autopilot[what], d = way * (what === 'heading' ? wrap(now - was) : now - was); s.ok(`${key} with the autopilot: its ${what}`, f.autopilot.on && d > by, `${was} → ${now}`);
  }
  s.hold('KeyO'); s.ok('O again: off', !f.autopilot.on, f.autopilot.on);
  // on the ground
  ({ f } = s = await sit(id, {})); s.input.setThrottle(0.7); while (over(f) < (fighter ? 30 : 45)) s.run(0.5); s.input.setThrottle(0); s.run(1);
  let v = over(f); s.run(2); const coast = v - over(f); v = over(f); s.hold('KeyB', 2); s.ok('B: brakes', v - over(f) > coast + 2, `${(v - over(f)).toFixed(1)} m/s in 2 s, ${coast.toFixed(1)} without`);
  if (fighter) { ({ f } = s = await sit(id, {})); const was = f.canopy; s.hold('KeyU'); s.run(9); const open = f.canopy; s.hold('KeyU'); s.run(9); s.ok('U: canopy', Math.abs(open - was) > 0.5 && Math.abs(f.canopy - was) < 0.05, `${was}, ${open}, ${f.canopy}`); }
  else { ({ f } = s = await sit(id, {})); s.input.setThrottle(0.8); while (over(f) < 31) s.run(0.1); s.input.setThrottle(0); s.run(2); assert.ok(!f.autobrakeActive); v = over(f); s.run(6); const free = v - over(f); s.hold('KeyN'); s.run(1); v = over(f); s.hold('KeyX', 6); s.ok('N and the throttle: reverse', f.reverser > 0.5 && v - over(f) > free + 1, `${(v - over(f)).toFixed(1)} m/s in 6 s, ${free.toFixed(1)} without`); s.input.setThrottle(0); s.run(1); s.hold('KeyN'); s.run(4); s.ok('N again: stowed', f.reverser < 0.05, f.reverser); }
}
if (!process.argv[2] || process.argv[2].includes('uh60')) {
  let s = await sit('uh60', { altitude: 60, speed: 0 });
  for (let d = 1; d <= 10; d++) { s.hold(`Digit${d % 10}`); s.ok(`${d % 10}: collective`, Math.abs(s.input.state.throttle - d / 10) < 0.02, s.input.state.throttle); }
  const row = help(s), pad = row('Oyun kolu'); s.ok('the help of O', /asılı/.test(row('O')) && /hızlıyken hızı, irtifayı ve yönü tutar/.test(row('O')), row('O')); s.ok('the help of the pad', /D-pad ← havada asılı kalma/.test(pad) && !/flap|takım|ters|hava freni/i.test(pad), pad);
  s = await sit('uh60', { altitude: 200, speed: 18 }); s.hold('KeyO'); s.run(40); s.ok('O, slow: it stops and stays', s.f.autopilot.mode === 'hover' && over(s.f) < 1.5 && Math.abs(s.f.altitude - 200) < 15, `${s.f.autopilot.mode}, ${over(s.f).toFixed(1)} m/s, ${s.f.altitude.toFixed(0)} m`);
  s = await sit('uh60', { altitude: 300, speed: 50 }); s.hold('KeyO'); s.run(40); s.ok('O, fast: it keeps speed, height and heading', s.f.autopilot.mode === 'cruise' && Math.abs(over(s.f) - 50) < 4 && Math.abs(s.f.altitude - 300) < 15 && Math.abs(wrap(s.f.heading - 57.3)) < 3, `${s.f.autopilot.mode}, ${over(s.f).toFixed(1)} m/s, ${s.f.altitude.toFixed(0)} m, ${s.f.heading.toFixed(0)}°`);
  // the hold that is on keeps the heading at every speed it holds: pressed in a bank it levels, and a turn ends with the key (below ≈ 41 kt it kept the bank)
  const still = (s) => { s.run(20); const h = s.f.heading; s.run(15); return Math.abs(wrap(s.f.heading - h)) < 5 && Math.abs(s.f.roll) < 6; };
  for (const [kt, key] of [[41, 'KeyD'], [41, 'KeyA'], [44, 'KeyD'], [60, 'KeyA']]) { s = await sit('uh60', { altitude: 500, speed: kt * 0.5144 }); s.hold(key, 1.2); s.hold('KeyO'); s.ok(`O in a bank at ${kt} kt: it levels`, s.f.autopilot.mode === 'hover' || still(s), `${s.f.autopilot.mode}, bank ${s.f.roll.toFixed(0)}°, still turning`); }
  for (const key of ['KeyD', 'KeyA']) {
    s = await sit('uh60', { altitude: 500, speed: 28 }); s.hold('KeyO'); s.run(2); s.hold('KeyS', 1.5); s.run(8);
    assert.ok(s.f.autopilot.mode === 'cruise' && over(s.f) < 20, `uh60: slowed down to ${over(s.f).toFixed(1)} m/s, ${s.f.autopilot.mode}`); const was = s.f.heading; s.hold(key, 1.5); s.run(1); const by = wrap(s.f.heading - was);
    s.ok(`${key} in the slow hold: a turn that ends with the key`, (key === 'KeyD' ? by : -by) > 2 && still(s), `turned ${by.toFixed(0)}°, bank ${s.f.roll.toFixed(0)}°, still turning`);
  }
}
console.log(`PASS the keys do what the help says: ${count} times`);

// The clouds' air in the flight models (setWeather({ clouds }), docs/visual/hava.md): one list of kinds everywhere; JS and the WASM core fly the same
// storm to the last bit; an airliner is moved slowly and a fighter knocked hard and briefly; still air away from the clouds; the autopilot lands in
// rain and beside a storm without false calls; a wet runway is longer. Run: node tests/weather-flight.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createWasmFixedWing, createWasmHelicopter } from '../src/flight/wasm-model.js';
import { tasFromCas } from '../src/flight/fixedwing-atmosphere.js';
import { createWeatherField } from '../src/flight/weather-field.js';
import { CLOUD_KINDS, normalizeWeather } from '../src/flight/weather.js';
import { CLOUD_KINDS as WASM_KINDS, loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import { WEATHERS } from '../src/world-sf/clouds-gate.js';
import { clearPlaces } from '../src/world-sf/cloud-field.js';
import { flyApproach } from './autopilot-scenarios.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), KT = 0.514444;
const world = { getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null, runways: { airports: [] } };
const SPEC = {}; for (const id of ['a320neo', 'f16', 'uh60']) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const make = (id) => (id === 'uh60' ? createHelicopterModel : createFixedWingModel)(SPEC[id], {}), stick = (m) => ({ pitch: 0, roll: 0, yaw: 0, throttle: m.pendingThrottle ?? 0.6, brake: 0 });

// ---- the kinds stand in four places (the core knows them by number; its loader has no imports) ----
assert.deepEqual(WASM_KINDS, CLOUD_KINDS);
assert.deepEqual(WEATHERS.filter((k) => k !== 'levha'), CLOUD_KINDS, 'every weather one can see has an air');
assert.deepEqual(JSON.parse(read('rust/gokyuzu-fdm/src/weather.rs').match(/CLOUD_KINDS: \[&str; \d\] = (\[[^\]]*\])/)[1]), CLOUD_KINDS);
// what goes to a worker comes out the same, and is what the picture got
{
  const keepClear = clearPlaces(JSON.parse(read('data/tr/runways.json')).airports, [[1, 2, 0.5]]), n = normalizeWeather({ clouds: { kind: 'firtina', seed: 7, keepClear } });
  assert.deepEqual(normalizeWeather(structuredClone(n)), n); assert.deepEqual(n.clouds.keepClear, keepClear.map((p) => ({ ...p, y: p.y || 0 })), 'all the places of the picture');
  for (const [share, is] of [[undefined, 1], [0.15, 0.15], [0, 0], [7, 1], [NaN, 0]]) assert.equal(normalizeWeather({ clouds: { kind: 'firtina', share } }).clouds.share, is);
  assert.ok(read('src/world-sf/clouds.js').includes('createCloudField(air)') && read('src/world-sf/clouds.js').includes('view.setWeather({ clouds: { ...air, share } })'), 'the picture and the flight get one and the same');
}

const field = createWeatherField({ kind: 'firtina', seed: 1 }), clouds = { kind: 'firtina', seed: 1, keepClear: [] }, cells = field.field.cells(-150000, -150000, 150000, 150000);
/** Straight through a cloud on the autopilot. */
function through(id, c, y, V, each, weather = { clouds }) {
  const m = make(id); m.setWeather(weather); m.reset({ x: c.x, z: c.z + c.r * 1.2, heading: 0, altitude: y, speed: V }, world); const s = stick(m); m.step(1 / 60, s, world); m.command('autopilot');
  for (let i = 1; i < c.r * 2.4 / V * 60; i++) { m.step(1 / 60, s, world); each(m, i / 60); }
  return m;
}

// ---- JS = WASM ----
const wasm = process.env.GK_FDM_WASM || fileURLToPath(new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url)); let twins = 0;
if (existsSync(wasm)) {
  const core = await loadFdmWasm(readFileSync(wasm)), high = [{ x: 60000, z: 0, r: 14000, y: 1757 }];
  for (const id of Object.keys(SPEC)) for (const kind of ['firtina', 'yagmur']) {
    const a = make(id), b = (id === 'uh60' ? createWasmHelicopter : createWasmFixedWing)(core, SPEC[id], {}), c = createWeatherField({ kind, seed: 2, keepClear: high }).field.cells(-90000, -90000, 90000, 90000).find((q) => q.kind !== 'heap'), sa = stick(a);
    for (const m of [a, b]) { m.setWeather({ clouds: { kind, seed: 2, keepClear: high } }); m.reset({ x: c.x, z: c.z + 3000, heading: 0.1, altitude: 900, speed: id === 'uh60' ? 55 : SPEC[id].spawnSpeed }, world); }
    for (let i = 0; i < 2400; i++) {
      if ([700, 1000, 1500].includes(i)) for (const m of [a, b]) m.setWeather({ clouds: { kind, seed: 2, keepClear: high, share: i === 700 ? 0.15 : i === 1000 ? 0 : 1 } });   // (it goes, and comes back)
      sa.pitch = 0.1 * Math.sin(i * 0.02); sa.roll = 0.2 * Math.sin(i * 0.013); for (const m of [a, b]) m.step(1 / 60, sa, world);
      if (i % 40 === 0) for (const k of ['position', 'velocity']) for (const x of ['x', 'y', 'z']) assert.ok(Object.is(a[k][x], b[k][x]), `${id} ${kind} step ${i}: ${k}.${x} ${a[k][x]} / ${b[k][x]}`);
    }
    twins++; b.dispose?.();
  }
}

// ---- how each takes it ----
const feel = {};
for (const [id, kt] of [['a320neo', 280], ['f16', 400]]) for (const kind of ['tower', 'storm']) {
  let n = 0, sum = 0, jerk = 0, knocks = 0, lo = 1, hi = 1, off = 0, calls = 0;
  for (const c of cells.filter((q) => q.kind === kind && q.top > 5200).slice(0, 3)) {
    const y = kind === 'storm' ? 4500 : 3400; let was = 0, last = 1;
    through(id, c, y, tasFromCas(kt * KT, y), (m) => { const g = m.ad.nz; sum += (g - 1) ** 2; jerk += ((g - last) * 60) ** 2; last = g; n++; lo = Math.min(lo, g); hi = Math.max(hi, g); const s = g > 1.03 ? 1 : g < 0.97 ? -1 : was; if (s !== was) { was = s; knocks++; } if (!m.autopilot.on) off++; if (m.stalled) calls++; assert.ok(!m.crashed, m.crashReason); });
  }
  feel[`${id} ${kind}`] = { rms: Math.sqrt(sum / n), jerk: Math.sqrt(jerk / n), knocks: knocks / 2 / (n / 60), lo, hi }; assert.equal(off, 0, `${id}: the autopilot let go in a ${kind}`); assert.equal(calls, 0, `${id} stalled`);
}
const show = Object.entries(feel).map(([k, f]) => `${k} ${f.lo.toFixed(1)} .. ${f.hi.toFixed(1)} g, ${f.knocks.toFixed(2)} knocks a second, ${f.jerk.toFixed(1)} g/s`).join('; ');
for (const k of ['tower', 'storm']) { const a = feel[`a320neo ${k}`], f = feel[`f16 ${k}`]; assert.ok(f.knocks > 1.6 * a.knocks && f.jerk > 1.6 * a.jerk, show); assert.ok(a.rms > 0.15 && a.rms < 0.5 && f.rms > 0.12 && f.rms < 0.5, show); }
assert.ok(feel['a320neo storm'].hi - 1 > 1 && feel['a320neo storm'].lo > -1 && feel['a320neo storm'].hi < 3, `severe, within what an airframe takes: ${show}`);
{ // the helicopter: its disc tilts, it keeps its height under a storm, and hovers
  let bank = 0, high = 0; const c = cells.find((q) => q.kind === 'storm'); through('uh60', c, 400, 60, (m) => { bank = Math.max(bank, Math.abs(m.roll)); high = Math.max(high, Math.abs(m.position.y - 400)); assert.ok(m.autopilot.on && !m.crashed); }); assert.ok(bank > 5 && bank < 30 && high < 40, `${bank} deg, ${high} m`);
}
{ // the clouds go out of the picture in the middle of a storm, and come back: the air goes and comes within three seconds, without a jolt
  const c = cells.find((q) => q.kind === 'storm'); field.airAt(c.x, 3000, c.z, 0, {});
  for (const [id, V] of [['a320neo', 190], ['f16', 230]]) {
    const m = make(id), at = { x: c.air.upX, z: c.air.upZ + 400, heading: 0, altitude: 4500, speed: V }, s = stick(m), speed = () => { const w = m.windAt(); return Math.hypot(w.x, w.y, w.z); }; m.setWeather({ clouds }); m.reset(at, world); m.step(1 / 60, s, world); m.command('autopilot'); for (let i = 0; i < 60; i++) m.step(1 / 60, s, world);
    let worst = 0, w = speed(), was; const go = (share, frames) => { m.setWeather({ clouds: { ...clouds, share } }); for (let i = 0; i < frames; i++) { was = w; m.step(1 / 60, s, world); w = speed(); worst = Math.max(worst, Math.abs(w - was)); } }, before = w;
    assert.ok(before > 8, `${before} m/s of air`); go(0, 185); assert.equal(w, 0, 'none of it is left'); assert.ok(worst < 1.2 && m.autopilot.on, `${id}: ${worst.toFixed(2)} m/s in one frame`);
    m.reset(at, world); w = speed(); assert.equal(w, 0, 'a reset without the clouds'); m.step(1 / 60, s, world); m.command('autopilot'); worst = 0; go(1, 60); assert.ok(w > 0 && worst < 1.2 && m.autopilot.on, `${id}: ${worst.toFixed(2)} m/s in one frame`);
  }
}
{ // a microburst at approach speed: the air sinks under it, the thrust stays on (the autopilot's speed was a guess that took the sinking air for a dive) and
  // the fighters' autopilot does not let go at the stall
  for (const id of ['f16', 'f22', 'f4']) for (const c of cells.filter((q) => q.kind === 'storm').slice(0, 4)) {
    const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, {}); field.airAt(c.x, 100, c.z, 0, {}); m.setWeather({ clouds }); m.reset({ x: c.air.burstX, z: c.air.burstZ + 5000, heading: 0, altitude: 303 }, world, { approach: true }); const s = stick(m); m.step(1 / 60, s, world); m.command('autopilot');
    let low = 1e9, sink = 0; for (let i = 0; i < 6600; i++) { m.step(1 / 60, s, world); low = Math.min(low, m.position.y); sink = Math.min(sink, m.windAt().y); assert.ok(m.autopilot.on, `${id}: let go at ${(m.ias / KT).toFixed(0)} kt after ${(i / 60).toFixed(0)} s`); }
    assert.ok(sink < -6 && low > 290, `${id}: down to ${low.toFixed(0)} m in air that sinks with ${-sink.toFixed(0)} m/s`);
  }
}
{ // away from the clouds the air is still: the flight is the one in no weather, but for the wind laws of the autopilot
  const far = createWeatherField({ kind: 'parcali', seed: 4 }), o = {}; let at = null;
  for (let i = 0; !at && i < 4000; i++) { const x = (i * 7919) % 200000 - 100000, z = (i * 6131) % 200000 - 100000; let still = true; for (let k = -2; still && k <= 14; k++) { far.airAt(x, 6000, z - k * 250, 0, o); still = o.x === 0 && o.y === 0 && o.z === 0 && o.shake === 0; } if (still) at = { x, z }; }
  assert.ok(at); const m = make('f16'); m.setWeather({ clouds: { kind: 'parcali', seed: 4 } }); m.reset({ ...at, heading: 0, altitude: 6000, speed: 200 }, world); const s = stick(m); let worst = 0; for (let i = 0; i < 900; i++) { m.step(1 / 60, s, world); if (i > 300) worst = Math.max(worst, Math.abs(m.ad.nz - 1)); } assert.ok(worst < 0.02, `${worst} g in clear air`);
}

// ---- landings on the autopilot in the game's own weathers ----
const keepClear = clearPlaces(JSON.parse(read('data/sf/runways.json')).airports, []); let landed = 0; const stop = [];
for (const weather of [null, ...[1, 2].map((seed) => ({ clouds: { kind: 'yagmur', seed, keepClear } })), { clouds: { kind: 'firtina', seed: 3, keepClear } }]) for (const id of ['a320neo', 'f16']) {
  const r = await flyApproach(id, { high: 0, fast: 0, nm: 12, weather }), name = `${id} ${weather ? `${weather.clouds.kind} ${weather.clouds.seed}` : 'calm'}`; landed++;
  assert.ok(!r.crash && r.touch && r.touch.onRunway && Math.abs(r.touch.lateral) < 5 && r.touch.fpm < 400 && r.stop.onRunway, `${name}: ${JSON.stringify({ touch: r.touch, stop: r.stop, crash: r.crash })}`);
  assert.ok(!r.warnings.some((w) => ['stall', 'lowEnergy', 'alphaFloor', 'lowSpeed', 'pullUp', 'sinkRate'].includes(w)), `${name}: called ${r.warnings}`);
  if (id === 'a320neo') stop.push(r.stop.past);
}
assert.ok(stop[1] > stop[0] && stop[2] > stop[0], `a wet runway is longer: ${stop}`);
// full brakes from 120 kt on wet ground: the tyres hold 1 / 1.32, the drag of the air stays
{
  const wet = createWeatherField({ kind: 'yagmur', seed: 1 }), run = (at, weather) => { const m = make('a320neo'); m.setWeather(weather); m.reset({ ...at, heading: 0 }, world); const s = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: 0 }; let from = null; for (let i = 0; i < 12000; i++) { if (!from && m.groundSpeed > 62) { s.throttle = 0; s.brake = 1; from = m.position.z; } if (from !== null && m.groundSpeed < 1) return from - m.position.z; m.step(1 / 60, s, world); } return NaN; };
  let at = null; for (let i = 0; !at && i < 40000; i++) { const x = (i * 377) % 90000 - 45000, z = (i * 911) % 90000 - 45000; let ok = true; for (let k = 0; ok && k <= 14; k++) ok = Math.abs(wet.wetAt(x, z - k * 200, 0) - 1) < 0.02; if (ok) at = { x, z }; }
  const ratio = run(at, { clouds: { kind: 'yagmur', seed: 1 } }) / run({ x: 0, z: 0 }, null); assert.ok(ratio > 1.15 && ratio < 1.35, `${ratio}`);
}
console.log(`PASS weather flight: ${twins ? `${twins} flights the same in JS and WASM` : 'JS = WASM SKIPPED, no WASM build'}; ${show}; ${landed} landings`);

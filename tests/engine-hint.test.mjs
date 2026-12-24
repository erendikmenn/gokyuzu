// One engine out in an airliner: the hint (src/ui/hints.js) names a pedal only to who flies by hand, and the right one. With the autopilot or the
// assisted flight on, which hold the rudder themselves, it says to leave the pedals alone: held down they spoiled the landing. And a player who
// does what it says stays in the air, near the heading. On the take-off run below Vr it says to stop, and who does that with the keys it names
// stops on the runway (a fighter's names no pedal: half a second of it puts the wing tip on the ground); after that, and after a landing, it is silent.
// With the only engine gone (F-16, F-35) it says so at any speed on the wheels, and in the air "the engine", not two; both at once it says on the
// ground too; after a landing it says to brake, not to give up a take-off; and nothing to an aircraft afloat.   node tests/engine-hint.test.mjs
import assert from 'node:assert/strict';
import { RULES } from '../src/ui/hints.js';
import { keySet } from '../src/ui/tutorial-keys.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { createInput } from '../src/flight/input.js';

const rule = RULES.find((r) => r.id === 'failEngine'), world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const wrap = (a) => ((a % 360) + 540) % 360 - 180; let count = 0;
for (const id of ['a320neo', 'b737']) for (const index of [0, 1]) for (const how of ['by hand', 'assisted', 'autopilot']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = createFixedWingModel(spec, {}), on = {}, input = createInput({ addEventListener: (n, h) => { on[n] = h; } });
  f.reset({ x: 0, z: 0, heading: 1, altitude: 600, speed: 90 }, world); f.setAssist(how === 'assisted'); input.setAircraft(spec); input.setThrottle(how === 'autopilot' ? f.pendingThrottle ?? 0.6 : 0.95); f.pendingThrottle = null;
  const key = (type, code) => on[type]({ code, key: '', repeat: false, target: null, preventDefault() {} });
  const step = () => { input.update(1 / 60); if (how !== 'autopilot') input.state.pitch = Math.max(-1, Math.min(1, (6 - f.pitch) * 0.05)); f.step(1 / 60, input.state, world); };
  for (let i = 0; i < 120; i++) step(); if (how === 'autopilot') f.command('autopilot'); for (let i = 0; i < 60; i++) step();
  assert.equal(f.autopilot.on, how === 'autopilot'); f.failures.inject('engine', { index }); for (let i = 0; i < 30; i++) step();
  const c = { cat: 'airliner', f, ap: f.autopilot.on, assistOn: how === 'assisted', spec }; assert.ok(rule.cond(c), `${id}: no hint`);
  const says = Object.fromEntries(['kb', 'pad', 'touch'].map((d) => [d, rule.text(keySet(d, 'airliner'), c)])), chip = (side) => keySet('kb', 'airliner').chip(side);
  const live = index === 0 ? 'yawRight' : 'yawLeft', dead = index === 0 ? 'yawLeft' : 'yawRight', what = `${id}, engine ${index + 1}, ${how}: "${says.kb}"`;
  assert.equal(says.kb.includes(chip(live)), how === 'by hand', what); assert.ok(!says.kb.includes(chip(dead)) && !/undefined|NaN/.test(Object.values(says).join()), what);
  assert.equal(/basma/.test(says.kb), how !== 'by hand', what); assert.ok(!/dümen/.test(says.touch), `touch: ${says.touch}`);
  const from = f.heading, code = live === 'yawRight' ? 'KeyE' : 'KeyQ', side = live === 'yawRight' ? -1 : 1; let down = false, off = 0;
  for (let i = 0; i < 60 * 60; i++) { if (says.kb.includes(chip(live)) && i % 12 === 0) { const want = side * wrap(f.heading - from) > 1; if (want !== down) { key(want ? 'keydown' : 'keyup', code); down = want; } } step(); off = Math.max(off, Math.abs(wrap(f.heading - from))); assert.ok(!f.crashed, `${what}: ${f.crashReason}`); }
  assert.ok(off < 15 && Math.abs(f.roll) < 15, `${what}: up to ${off.toFixed(0)}° off the heading, bank ${f.roll.toFixed(0)}°`); count++;
}
// the take-off run
// (a runway 45 m wide in the runway data, as in the game: the assisted flight steers along its centreline, and without one an A320 that lost an engine at 110 kt rolled out 27 m beside it)
const KT = 0.514444, rwy = { ...world, isOnRunway: () => true, runways: { airports: [{ icao: 'TEST', elevation: 0, runways: [{ width: 45, ends: [{ ident: '36', x: 0, z: 60, headingTrue: 0 }, { ident: '18', x: 0, z: -3940, headingTrue: 180 }] }] }] } };
for (const id of ['a320neo', 'b737', 'f22', 'kaan', 'f4', 'nf5', 'f16', 'f35']) for (const index of ['f16', 'f35'].includes(id) ? [0] : [0, 1]) for (const kt of ['a320neo', 'b737'].includes(id) ? [30, 60, 110] : [30, 60, 100]) for (const how of ['by hand', 'assisted']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = createFixedWingModel(spec, {}), on = {}, input = createInput({ addEventListener: (n, h) => { on[n] = h; } }), cat = ['a320neo', 'b737'].includes(id) ? 'airliner' : 'fighter';
  f.reset({ x: 0, z: 0, heading: 0 }, rwy); f.setAssist(how === 'assisted'); input.setAircraft(spec); input.setThrottle(0.9);
  const key = (type, code) => on[type]({ code, key: '', repeat: false, target: null, preventDefault() {} }), vr = f.vSpeeds?.vr ? f.vSpeeds.vr / KT : 130;
  const step = () => { input.update(1 / 60); f.step(1 / 60, input.state, rwy); }, ctx = () => ({ cat, f, ap: false, assistOn: how === 'assisted', spec, lever: input.state.throttle, kt: f.ias / KT, vr });
  for (let i = 0; i < 60 * 60 && f.ias < kt * KT; i++) step(); assert.ok(f.ias >= kt * KT && f.onGround, `${id}: ${kt} kt not reached on the ground`);
  f.failures.inject('engine', { index }); for (let i = 0; i < 60 * 2.1; i++) step();
  const what = `${id}, engine ${index + 1} at ${kt} kt, ${how}`, k = keySet('kb', cat); assert.ok(rule.cond(ctx()), `${what}: no hint`);
  const text = rule.text(k, ctx()), pedal = [['yawLeft', 'KeyQ', 1], ['yawRight', 'KeyE', -1]].find(([n]) => text.includes(k.chip(n)));
  assert.ok(text.includes(k.chip('thrDown')) && text.includes(k.chip('brake')) && !/V2|tırman|tutuyor/.test(text), `${what}: "${text}"`);
  assert.equal(pedal?.[0], how === 'by hand' && cat === 'airliner' ? (index === 0 ? 'yawRight' : 'yawLeft') : undefined, `${what}: "${text}"`);
  for (const d of ['pad', 'touch']) assert.ok(!/undefined|NaN/.test(rule.text(keySet(d, cat), ctx())), `${what}: ${d}`);
  key('keydown', 'KeyZ'); key('keydown', 'KeyB'); let down = false, side = Math.abs(f.position.x), t = 0;
  for (; f.groundSpeed > 0.5 && t < 60 * 60; t++) { if (pedal && t % 12 === 0) { const want = pedal[2] * wrap(f.heading) > 0.5; if (want !== down) { key(want ? 'keydown' : 'keyup', pedal[1]); down = want; } } step(); side = Math.max(side, Math.abs(f.position.x)); }
  assert.ok(f.groundSpeed <= 0.5 && !f.crashed && side < (how === 'assisted' ? 5 : 22) && -f.position.z < 2000, `${what}: ${side.toFixed(0)} m off the centre line, ${(-f.position.z).toFixed(0)} m along, ${(f.groundSpeed / KT).toFixed(0)} kt`);
  assert.ok(!rule.cond(ctx()), `${what}: still says something to a stopped aircraft`);
  if (f.engines.length < 2) { assert.match(rule.text(k, { ...ctx(), kt: vr + 5 }), /^Motor durdu, kalkıştan vazgeç/, `${what}: no engine left, at Vr too`); count++; continue; }
  assert.match(rule.text(k, { ...ctx(), kt: vr }), cat === 'fighter' ? /tutuyor/ : /V2/, `${what}: at Vr it goes on`); const last = cat === 'airliner' && how === 'by hand' ? vr - 10 : vr;   // (read as the nose comes up, "stop" drops an airliner back on the runway)
  assert.match(rule.text(k, { ...ctx(), kt: last - 1 }), /vazgeç/, `${what}: just below ${last.toFixed(0)} kt it stops`); assert.doesNotMatch(rule.text(k, { ...ctx(), kt: last + 0.5 }), /vazgeç/, `${what}: at ${last.toFixed(0)} kt it goes on`); count++;
}
// all of them at once: on the run, after a landing with the throttle left up, afloat, in the air
for (const id of ['a320neo', 'b737', 'f22', 'f16', 'f35']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = createFixedWingModel(spec, {}), cat = ['a320neo', 'b737'].includes(id) ? 'airliner' : 'fighter', k = keySet('kb', cat), inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.9, brake: 0 };
  f.reset({ x: 0, z: 0, heading: 0 }, rwy); f.setAssist(false); for (let i = 0; i < 3600 && f.ias < 80 * KT; i++) f.step(1 / 60, inp, rwy);
  f.failures.inject('engineAll'); for (let i = 0; i < 90; i++) f.step(1 / 60, inp, rwy); const one = f.engines.length < 2;
  const c = (ev) => ({ cat, f, ap: false, assistOn: false, spec, lever: 0.9, kt: f.ias / KT, vr: f.vSpeeds.vr / KT, ev }); assert.ok(f.onGround && rule.cond(c({ takeoff: false, touchdown: false })), `${id}: every engine gone on the run, no hint`);
  const run = rule.text(k, c({ takeoff: false, touchdown: false })), landing = rule.text(k, c({ takeoff: true, touchdown: true }));
  assert.match(run, one ? /^Motor durdu, kalkıştan vazgeç: / : /^İki motor da durdu, kalkıştan vazgeç: /, `${id}: "${run}"`); assert.ok(run.includes(k.chip('brake')) && !/dümenle/.test(run), `${id}: "${run}"`);
  assert.ok(!/vazgeç/.test(landing) && landing.includes(k.chip('thrDown')) && landing.includes(k.chip('brake')), `${id}, after a landing: "${landing}"`);
  assert.ok(!rule.cond({ ...c({}), f: Object.assign(Object.create(f), { ditched: true, onGround: true }) }), `${id}: says to brake on the water`); count++;
  const air = RULES.find((r) => r.id === 'failFlameout'); if (cat !== 'fighter') continue;
  f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 180 }, world); f.failures.inject('engineAll'); for (let i = 0; i < 90; i++) f.step(1 / 60, inp, world);
  for (const restartable of [true, false]) { const cx = { ...c({ takeoff: true }), f: Object.assign(Object.create(f), { failInfo: { ...f.failInfo, restartable, relighting: false } }) }; assert.ok(air.cond(cx), `${id}: no hint in the air`); const t = air.text(k, cx);
    assert.equal(/İki motor/.test(t), !one, `${id}, in the air: "${t}"`); assert.equal(/EPU/.test(t), id === 'f16' && restartable, `${id}: "${t}"`); }
}
// a fire: "discharge the extinguisher" only where there is one (without it the fire is out 10 s after the fuel is cut, with it in 5 s at most)
for (const id of ['a320neo', 'b737', 'f22', 'kaan', 'f4', 'nf5', 'f16', 'f35']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = createFixedWingModel(spec, {}), cat = ['a320neo', 'b737'].includes(id) ? 'airliner' : 'fighter', inp = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, brake: 0 };
  f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 180 }, world); f.failures.inject('fire', { index: 0 }); for (let i = 0; i < 60; i++) f.step(1 / 60, inp, world);
  const fire = RULES.find((r) => r.id === 'failFire'), c = { cat, f, spec }; assert.ok(fire.cond(c), `${id}: on fire, no hint`);
  const text = fire.text(keySet('kb', cat), c); f.command('emergency'); let t = 0; for (; t < 30 && f.failures.active.has('fire'); t += 1 / 60) f.step(1 / 60, inp, world);
  assert.ok(t < 30, `${id}: the fire does not go out`); assert.equal(/söndürücüyü boşalt/.test(text), t < 7, `${id}, out in ${t.toFixed(0)} s: "${text}"`); assert.equal(/süzülerek/.test(text), f.engines.length < 2, `${id}: "${text}"`); count++;
}
// the tanks run dry: first "nearly empty" (not in a mission), then why it is quiet, and nobody asks for power. The normal gear lever is enough then
for (const id of ['a320neo', 'b737', 'f22', 'kaan', 'f4', 'nf5', 'f16', 'f35', 'uh60']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = id === 'uh60', f = heli ? createHelicopterModel(spec, {}) : createFixedWingModel(spec, {}), cat = heli ? 'helicopter' : ['a320neo', 'b737'].includes(id) ? 'airliner' : 'fighter', k = keySet('kb', cat);
  f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: heli ? 40 : 150 }, world); f.setAssist(false); if (f.autopilot.on) f.command('autopilot'); f.pendingThrottle = null;
  const inp = { pitch: 0, roll: 0, yaw: 0, throttle: heli ? 0.6 : 1, brake: 0 }, ctx = () => ({ cat, f, ap: false, assistOn: false, spec, lever: inp.throttle, ab: (f.engines[0]?.afterburner || 0) > 0.02, kt: f.ias / KT, vr: 130, k, inp, ev: { takeoff: true, touchdown: false }, floor: null });
  const flags = { ctrl: false, ktRate: -1, sinceTakeoff: 100, apd: false }, said = () => RULES.filter((r) => { try { return r.cond(ctx(), flags); } catch { return false; } }), ids = () => said().map((r) => r.id);
  for (let i = 0; i < 60; i++) f.step(1 / 60, inp, world); assert.ok(!/fuel/i.test(ids().join()), `${id}: a full tank, ${ids()}`);
  f.fuel = 0.09 * (spec.mass.fuelCapacity || spec.mass.fuel); assert.ok(ids().includes('fuelLow'), `${id}: nearly empty, not said`); const low = RULES.find((r) => r.id === 'fuelLow').text(k, ctx()); assert.equal(/art yakıcı/.test(low), ctx().ab, `${id}: "${low}"`);
  globalThis.__game = { mission: {} }; assert.ok(!ids().includes('fuelLow'), `${id}: said in a mission too`); globalThis.__game = undefined;
  f.fuel = 0.2; for (let i = 0; i < 30; i++) f.step(1 / 60, inp, world); const now = heli ? 'failAutorotation' : 'failFuel'; assert.ok(ids().includes(now) && !/fuelLow|failDual|failFlameout/.test(ids()), `${id}: dry, ${ids()}`);
  const seen = new Set(); for (let i = 0; i < 60 * 150 && !f.crashed && f.agl > 100; i++) { inp.pitch = heli ? 0 : Math.min(1, Math.max(0, -f.verticalSpeed * 0.1)); if (heli) inp.throttle = 0; f.step(1 / 60, inp, world); if (i % 30) continue; flags.ktRate = -1; for (const r of said()) { seen.add(r.id); for (const d of ['kb', 'pad', 'touch']) { const t = r.text(keySet(d, cat), ctx()); assert.ok(!/gaz ver|gazı a|güç ver|undefined|NaN/.test(t), `${id}, dry, ${r.id}: "${t}"`); } } }
  if (heli) { assert.match(RULES.find((r) => r.id === 'failAutorotation').text(k, ctx()), /^Yakıt bitti, iki motor/); count++; continue; }
  const text = RULES.find((r) => r.id === 'failFuel').text(k, ctx()); assert.equal(/motorlar sustu/.test(text), f.engines.length > 1, `${id}: "${text}"`); assert.ok(seen.has('failFuel') && (seen.has('stall') || seen.has('lowSpeed') || seen.has('lowEnergy') || id === 'f35'), `${id}: held level and never slow: ${[...seen]}`);
  f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 110 }, world); f.fuel = 0; if (!f.gearHandleDown) f.command('gear'); inp.pitch = 0; for (let i = 0; i < 60 * 30; i++) f.step(1 / 60, inp, world); assert.ok(f.gear > 0.99, `${id}: dry, the gear lever leaves it at ${f.gear}`); count++;
}
console.log(`PASS one engine out: the hint names the pedal of the live engine by hand, none with help; who does as it says stays within 15° in the air and stops on the runway below Vr (${count} flights)`);

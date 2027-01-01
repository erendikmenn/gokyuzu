// The autopilot's approach among hills (synthetic ridges around KSFO 28R): a hill in the way of the final or of the
// go-around is climbed away from in a circle beside it, a final entered too high is reached by a circle down where the
// ground leaves room, and a hill passed close under the final is not taken for the runway.
import assert from 'node:assert/strict';
import { FDM } from './fdm.mjs';
import { FIGHTERS, flyApproach } from './autopilot-scenarios.mjs';
import { approachGeometry, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { makeWorld } from './sim-worker-world.mjs';

const END = runwayEnds(makeWorld('sf', 4).runways).find((e) => e.name === 'KSFO 28R');

const TAN = Math.tan(3 * Math.PI / 180);
/** A ridge across the final, `at` m before the threshold (negative: beyond), `top` m high and about `w` m wide. */
const ridge = (at, top, w = 1500, half = Infinity) => (along, side) => (Math.abs(side) > half ? 0 : top * Math.exp(-(((along - at) / w) ** 2)));
const lowest = (r, from = 0) => Math.min(...r.trace.filter((s) => s.t >= from).map((s) => s.agl));
const at = (r, type) => r.events.indexOf(`nav:${type}`);
const off = (r) => r.events.some((e) => e.startsWith('off'));

for (const id of ['f16', 'f4', 'a320neo', 'b737']) {
  // a ridge that stands 60 m out of the glide path
  const top = 9000 * TAN + 80, a = await flyApproach(id, { high: 0, fast: 0, nm: 12, seconds: 600, relief: ridge(9000, top) });
  assert.ok(!a.crash && at(a, 'hold') === 0 && !a.touch && !off(a), `${id}: the ridge in the final is not flown into (${a.crash} ${a.events})`);
  assert.ok(lowest(a) > 60 && a.trace.at(-1).agl > 250, `${id}: ${lowest(a).toFixed(0)} m over it at the least`);
  const late = a.trace.filter((s) => s.t > 400).map((s) => s.dist);
  assert.ok(Math.max(...late) < 40000 && Math.min(...late) > -25000, `${id}: it waits near the field`);

  // (15 s after the turn: a fighter climbs with the speed it has over VLS = VAPP - 5 kt)
  if (FIGHTERS.includes(id)) {
    const from = a.trace.findIndex((s) => s.mode.startsWith('HDG')) + 15, spare = Math.min(...a.trace.slice(from).map((s) => s.ias - s.vapp + 5));
    assert.ok(from > 15 && spare > 10, `${id}: ${spare.toFixed(0)} kt over VLS in the climb`);
  }

  // too high near the runway, and mountains beyond it
  const b = await flyApproach(id, { high: 700, fast: 40, nm: 3, seconds: 600, relief: ridge(-14000, 1900, 3000) });
  assert.ok(!b.crash && at(b, 'unstable') === 0 && at(b, 'hold') > 0 && !b.touch, `${id}: the go-around turns away from the mountains (${b.crash} ${b.events})`);
  assert.ok(lowest(b, 60) > 100, `${id}: ${lowest(b, 60).toFixed(0)} m over the ground`);

  // the same without them: straight ahead, as ever
  const c = await flyApproach(id, { high: 700, fast: 40, nm: 3, seconds: 300 });
  assert.deepEqual(c.events, ['nav:unstable'], `${id}: level ahead over flat land`);

  // too high far out: down in a circle, then the landing
  const d = await flyApproach(id, { high: 1500, fast: 0, nm: 7 });
  assert.ok(at(d, 'down') === 0 && at(d, 'unstable') < 0 && d.touch?.onRunway && d.touch.past < 900, `${id}: circled down and landed (${d.events} ${JSON.stringify(d.touch)})`);

  // … not in a valley narrower than the circle
  const e = await flyApproach(id, { high: 1500, fast: 0, nm: 7, seconds: 300, relief: (along, side) => (along > 0 && Math.abs(side) > 1200 ? 1300 : 0) });
  assert.ok(at(e, 'down') < 0 && !e.crash, `${id}: no circle between the walls (${e.crash} ${e.events})`);

  // a hill close under the final is passed, and the flare waits for the runway
  const g = await flyApproach(id, { high: 0, fast: 0, nm: 8, relief: ridge(2300, 2600 * TAN - (FIGHTERS.includes(id) ? 12 : 6), 250) });
  assert.ok(!g.events.some((x) => x.startsWith('nav:')) && g.touch?.onRunway && g.touch.past < 900 && g.touch.fpm < 400, `${id}: landed past the hill (${g.events} ${JSON.stringify(g.touch)})`);

  // a hill that comes with later terrain data, on the circle and higher than it: over it
  const spot = {};
  let later = 0, height = 0;
  const l = await flyApproach(id, { high: 0, fast: 0, nm: 12, seconds: 800,
    relief: (along, side) => Math.max(ridge(9000, top)(along), height * Math.exp(-(((along - spot.distThreshold) ** 2 + (side - spot.lateral) ** 2) / 600 ** 2)) || 0),
    act: (t, f) => {
      if (t > 400 && !later) { later = f.altitude + 60; approachGeometry(END, f.position.x, f.position.z, spot); }
      if (t > 460) height = later;
    } });
  assert.ok(!l.crash && !off(l) && lowest(l, 465) > 150, `${id}: ${lowest(l, 465).toFixed(0)} m over the new hill (${l.crash})`);

  let saved = 0;
  // the stick takes the aircraft out of the circle, as out of an approach: the pilot flies
  const h = await flyApproach(id, { high: 0, fast: 0, nm: 12, seconds: 206, relief: ridge(9000, top), act: (t, f, input) => { input.roll = t > 200 && t < 202 ? 0.5 : 0; if (t > 199 && t < 199.1) saved = f.navTargets(); } });
  assert.equal(saved, null, `${id}: no saved flight in the circle, which would be lost`);
  assert.deepEqual(h.events, ['nav:hold', 'off:stick'], `${id}: the pilot takes over in the circle`);

  // ground a few metres higher than the runway is no hill, however low the approach is broken off
  const n = await flyApproach(id, { high: 0, fast: 0, nm: 4, seconds: 120, relief: () => 30, act: (t, f) => { if (f.gearHandleDown) f.command('gear'); } });
  assert.deepEqual(n.events, ['nav:unstable'], `${id}: straight ahead over flat land`);

  // a ridge on the way to the circle, between walls: over it
  const w = await flyApproach(id, { high: 700, fast: 0, nm: 2.9, seconds: 300, relief: (along, side) =>
    Math.max(along < 7000 && along > -3400 && Math.abs(side) > 900 ? 3.5 * Math.min(1000, Math.abs(side) - 900) : 0, 1200 * Math.exp(-(((along + 3000) / 500) ** 2))) });
  assert.ok(!w.crash && at(w, 'hold') >= 0 && lowest(w, 20) > 150, `${id}: ${lowest(w, 20).toFixed(0)} m over the ridge on the way to the circle (${w.crash} ${w.events})`);

  // in the circle down: a hill that comes with later terrain data is climbed away from …
  let since = 0, alt = 0;
  const u = await flyApproach(id, { high: 1500, fast: 0, nm: 7, seconds: 400,
    relief: (along, side) => alt * Math.exp(-(((along - spot.distThreshold) ** 2 + (side - spot.lateral) ** 2) / 900 ** 2)) || 0,
    act: (t, f, input, events) => {
      if (!since && events.includes('nav:down')) { since = t; approachGeometry(END, f.position.x, f.position.z, spot); }
      if (since && t > since + 15) alt = f.altitude > 0 && !alt ? 1150 : alt;
    } });
  assert.ok(!u.crash && at(u, 'hold') > at(u, 'down') && lowest(u) > 60, `${id}: up again from the circle down (${lowest(u).toFixed(0)} m, ${u.crash} ${u.events})`);

  // … and on a plain ILS it ends with the gear and the flaps up: the heading selected is flown, past where the circle began
  let from = 0, nose = 0;
  const v = await flyApproach(id, { plain: true, high: FIGHTERS.includes(id) ? 1500 : 700, fast: 0, nm: 7, seconds: 420, act: (t, f, input, events) => {
    if (!from && events.includes('nav:down')) from = t;
    if (from && t > from + 40 && t < from + 50) { if (f.gearHandleDown) f.command('gear'); f.command('flapsUp'); }
    if (from && t > from + 55) f.autopilot.heading = 90;
    nose = f.heading;
  } });
  assert.ok(!v.crash && from && Math.abs(nose - 90) < 2, `${id}: heading ${nose.toFixed(0)}° (${v.crash} ${v.events})`);
  // a route without a runway to land on: the ridge before its end, and one after it
  for (const [ahead, told] of [[9000, 'nav:hold'], [-9000, 'nav:hold'], [-17000, 'nav:end,nav:hold']]) {
    const r = await flyApproach(id, { over: { at: 3000, alt: 900 }, high: 300, fast: 40, nm: 14, seconds: 700, relief: ridge(ahead, 1500) });
    assert.ok(!r.crash && r.events.join() === told && lowest(r) > 60, `${id}: no runway, ridge at ${ahead} m: ${lowest(r).toFixed(0)} m (${r.crash} ${r.events})`);
  }
  console.log('PASS', FDM, id, `ridge in the final ${lowest(a).toFixed(0)} m, go-around ${lowest(b, 60).toFixed(0)} m over the ground, circled down and landed`);
}

// a slow go-around in rough air, the gear up: the nose stays well under the 30° at which the autopilot lets go
for (const id of ['f22', 'f16']) for (const seed of [1, 8]) {
  let nose = 0;
  const r = await flyApproach(id, { high: 220, fast: -40, nm: 4, seconds: 150, weather: { windFromDeg: 298, windKt: 25, turbulence: 'moderate', seed }, act: (t, f, input, events) => {
    if (events.length) nose = Math.max(nose, f.pitch); else if (f.agl < 330 && f.gearHandleDown) f.command('gear');
  } });
  assert.ok(at(r, 'unstable') === 0 && !off(r) && nose > 5 && nose < 26, `${id}: nose ${nose.toFixed(0)}° (${r.events})`);
}

// a hill beside the turn to the final, in wind
{
  const r = await flyApproach('f16', { high: 100, fast: 120, nm: 6, seconds: 420, from: { side: 9000, turn: 180 }, weather: { windFromDeg: 208, windKt: 25 },
    relief: (along, side) => 822 * Math.exp(-(((along - 14429) ** 2 + (side - 5272) ** 2) / 350 ** 2)) });
  assert.ok(!r.crash && at(r, 'hold') === 0 && lowest(r) > 300, `f16: ${lowest(r).toFixed(0)} m over the hill beside the turn (${r.crash} ${r.events})`);
}

// flat land: a fighter that already sinks fast as its circle down begins levels off in time
{
  let down = 0;
  for (const nm of [5, 6]) for (const high of [500, 700]) for (const arm of [8, 16]) {
    const r = await flyApproach('f4', { high, fast: -20, nm, seconds: 200, act: (t, f, input, events) => {
      if (t < arm) { f.autopilot.lnav = false; f.autopilot.altitude = 300; if (f.gearHandleDown) f.command('gear'); } else if (!f.gearHandleDown && !f.onGround) { f.command('gear'); for (let i = 0; i < 6; i++) f.command('flapsDown'); }
    } });
    down += r.events.includes('nav:down');
    assert.ok(!r.crash, `f4 ${nm} NM +${high} m, ${arm} s: ${r.crash} ${r.events}`);
  }
  assert.ok(down > 2, `${down} circles`);
}

// the runway chosen again while it circles: the way back to it looks at the hills too, on a climb and past the runway
for (const id of ['f16', 'f4']) for (const retryAt of [130, 205, 310]) {
  const r = await flyApproach(id, { high: 700, fast: 40, nm: 3, seconds: 700, relief: ridge(-14000, 1900, 3000), retryAt });
  assert.ok(!r.crash && at(r, 'hold') > 0, `${id}: again after ${retryAt} s (${r.crash} ${r.events})`);
}

// climbing along a route towards a ridge that the climb does not clear: seen in time to circle up beside it
for (const [id, via, alt, high, nm, ridgeAt, top, w] of [['nf5', 28800, 2660, -315, 15.86, 20600, 2470, 1280], ['f4', 28920, 3470, -660, 15.82, 21020, 2460, 1200], ['a350', 28750, 2010, -475, 16.71, 21660, 2070, 1230]]) {
  const r = await flyApproach(id, { over: { via, at: 3000, alt }, high, fast: 0, nm, seconds: 400, relief: ridge(ridgeAt, top, w) });
  assert.ok(!r.crash && at(r, 'hold') === 0 && lowest(r) > 300, `${id}: ${lowest(r).toFixed(0)} m over the ridge ahead of the climb (${r.crash} ${r.events})`);
}

// another route chosen after a go-around, over a ridge wider than a circle: its first leg is looked at as well
for (const id of ['a320neo', 'b737']) for (const [ridgeAt, top] of [[-18000, 3000], [-20000, 3400]]) {
  let chosen = false;
  const r = await flyApproach(id, { high: 700, fast: 40, nm: 3, seconds: 420, relief: ridge(ridgeAt, top, 2500), act: (t, f, input, events) => {
    if (chosen || t < 45 || !events.length) return;
    chosen = true;
    const p = f.position;
    f.route.clear();
    f.route.setPosition(p.x, p.z, f.heading * Math.PI / 180);
    f.route.add(p.x + 40000 * END.dx, p.z + 40000 * END.dz, { alt: 3500 });
    f.command('nav');
  } });
  assert.ok(!r.crash && r.events.join().startsWith('nav:unstable,nav:hold') && lowest(r) > 300, `${id}: ${lowest(r).toFixed(0)} m on the new route to the ridge (${r.crash} ${r.events})`);
}

// a fighter that comes down steeply to a low point, over a ridge: seen from as high as it will be there
for (const id of ['f16', 'f35']) {
  const r = await flyApproach(id, { over: { at: 10000, alt: 300 }, high: 2000, fast: 100, nm: 15, seconds: 150, relief: ridge(20000, 1500, 700) });
  assert.ok(!r.crash && at(r, 'hold') === 0 && lowest(r) > 300, `${id}: ${lowest(r).toFixed(0)} m over the ridge in a steep descent (${r.crash} ${r.events})`);
}

// … and over one so narrow that it stands between two points a second apart
for (const [id, top, ats] of [['f16', 1000, [19050]], ['f35', 1000, [19050]], ['nf5', 1500, [19000, 19100, 19150]]]) for (const ridgeAt of ats) {
  const r = await flyApproach(id, { over: { at: 10000, alt: 300 }, high: 2000, fast: 100, nm: 15, seconds: 120, relief: ridge(ridgeAt, top, 100) });
  assert.ok(!r.crash && at(r, 'hold') === 0 && lowest(r) > 300, `${id}: ${lowest(r).toFixed(0)} m over the narrow ridge at ${ridgeAt} m (${r.crash} ${r.events})`);
}

// back to a leg after a wide turn, a hill beside the leg but on the way across to it
for (const id of ['f16', 'f35', 'f4', 'nf5']) {
  let begun = false;
  const r = await flyApproach(id, { high: 200, fast: 50, nm: 16, seconds: 200, from: { side: -4000, turn: 180 },
    relief: (along, side) => 1400 * Math.exp(-(((along - 23900) ** 2 + (side - 1280) ** 2) / 500 ** 2)), act: (t, f) => {
      if (begun) return;
      begun = true;
      f.route.addSteps([22000, 18000].map((m) => ({ x: END.x - m * END.dx, z: END.z - m * END.dz, alt: 1150 })));
      f.command('nav');
      if (f.gearHandleDown) f.command('gear');
      for (let i = 0; i < 6; i++) f.command('flapsUp');
    } });
  assert.ok(!r.crash && at(r, 'hold') === 0 && lowest(r) > 500, `${id}: ${lowest(r).toFixed(0)} m over the hill beside the leg (${r.crash} ${r.events})`);
}

// up a valley too narrow for a circle, level on the way for a moment: on along the plan, which clears the ridge ahead
for (const id of ['a320neo', 'b737', 'a350']) {
  const r = await flyApproach(id, { over: { via: 24000, viaAlt: 700, at: 3000, alt: 2400 }, high: -1350, fast: 40, nm: 17.5, seconds: 200,
    relief: (along, side) => Math.max(Math.abs(side) > 1500 && along < 29500 ? 2600 : 0, ridge(15000, 1300, 700)(along)) });
  assert.ok(!r.crash && at(r, 'hold') < 0 && lowest(r) > 120, `${id}: ${lowest(r).toFixed(0)} m over the ridge in the valley (${r.crash} ${r.events})`);
}

// a climb along the plan towards a ridge too high for it, with both engines and with one: a circle while there is room
for (const id of ['a320neo', 'b737', 'a350']) for (const fail of [false, true]) {
  const r = await flyApproach(id, { over: { via: 34000, viaAlt: 3500, at: 1500, alt: 3500 }, high: -1200, fast: 40, nm: 20, seconds: 150, relief: ridge(26000, 1400, 1500), act: (t, f) => {
    if (t === 0) { if (f.gearHandleDown) f.command('gear'); for (let i = 0; i < 6; i++) f.command('flapsUp'); }
    if (fail && t === 8) f.failures.inject('engine', { index: 0 });
  } });
  assert.ok(!r.crash && at(r, 'hold') >= 0 && lowest(r) > 250, `${id}, ${fail ? 'one engine' : 'climbing'}: ${lowest(r).toFixed(0)} m over the ground beside the ridge (${r.crash} ${r.events})`);
}

// … with one engine in rough air towards a ridge that a climb of 5 % clears and this one does not: not taken for steeper than it is
for (const id of ['a320neo', 'b737', 'a350']) {
  const r = await flyApproach(id, { over: { via: 34000, viaAlt: 3500, at: 1500, alt: 3500 }, high: -1200, fast: 40, nm: 20, seconds: 220, relief: ridge(26000, 1000, 1500),
    weather: { windFromDeg: 298, windKt: 5, turbulence: 'moderate', seed: 2 }, act: (t, f) => {
      if (t === 0) { if (f.gearHandleDown) f.command('gear'); for (let i = 0; i < 6; i++) f.command('flapsUp'); }
      if (t === 8) f.failures.inject('engine', { index: 0 });
    } });
  assert.ok(!r.crash && at(r, 'hold') >= 0 && lowest(r) > 400, `${id}, one engine in rough air: ${lowest(r).toFixed(0)} m over the ground beside the ridge (${r.crash} ${r.events})`);
}

// flat land is no hill: on the way down to a low point with a high one after it, nor at a low altitude after the route's end
for (const id of ['f16', 'f4', 'a320neo']) {
  for (const via of [28000, 30000, 32000, 34000]) {
    const r = await flyApproach(id, { over: { via, viaAlt: 150, at: 3000, alt: 2000 }, high: 500, fast: 60, nm: 21, seconds: 120 });
    assert.ok(!r.crash && at(r, 'hold') < 0, `${id}: down to 150 m and up again (${r.crash} ${r.events})`);
  }
  const r = await flyApproach(id, { over: { at: 9000, alt: 100 }, high: -500, fast: 40, nm: 8, seconds: 200 });
  assert.ok(!r.crash && r.events.join() === 'nav:end' && Math.abs(r.trace.at(-1).agl - 97) < 15, `${id}: ${r.trace.at(-1).agl.toFixed(0)} m kept after the end of the route (${r.crash} ${r.events})`);
}
console.log('PASS', FDM, 'a go-around in rough air, a sinking turn, the runway chosen again');

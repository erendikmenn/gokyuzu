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

  // a hill 12 m under the final is passed, and the flare waits for the runway
  const g = await flyApproach(id, { high: 0, fast: 0, nm: 8, relief: ridge(2300, 2600 * TAN - 12, 250) });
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

  // the circle ends when the pilot turns
  let mode = 0, course = null;
  const h = await flyApproach(id, { high: 0, fast: 0, nm: 12, seconds: 420, relief: ridge(9000, top), act: (t, f, input) => {
    input.roll = t > 200 && t < 202 ? 0.5 : 0;
    if (t > 203 && course === null) course = f.autopilot.heading;
    if (t > 240 && Math.abs(f.autopilot.heading - course) < 0.01) mode++;
  } });
  assert.ok(at(h, 'hold') === 0 && mode > 100, `${id}: the heading is the pilot's again`);
  console.log('PASS', FDM, id, `ridge in the final ${lowest(a).toFixed(0)} m, go-around ${lowest(b, 60).toFixed(0)} m over the ground, circled down and landed`);
}

// a go-around in rough air: the nose stays well under the 30° at which the autopilot lets go
for (const id of ['f22', 'f16']) for (const seed of [1, 8]) {
  let nose = 0;
  const r = await flyApproach(id, { high: 120, fast: -40, nm: 2, seconds: 90, weather: { windFromDeg: 298, windKt: 25, turbulence: 'moderate', seed }, act: (t, f) => { if (t > 5) nose = Math.max(nose, f.pitch); } });
  assert.ok(at(r, 'unstable') === 0 && !off(r) && nose < 25, `${id}: nose ${nose.toFixed(0)}° (${r.events})`);
}

// the wind carries a fast turn wide of the legs, to a hill beside them
{
  const r = await flyApproach('f16', { high: 100, fast: 120, nm: 6, seconds: 420, from: { side: 9000, turn: 180 }, weather: { windFromDeg: 208, windKt: 25 },
    relief: (along, side) => 822 * Math.exp(-(((along - 14429) ** 2 + (side - 5272) ** 2) / 350 ** 2)) });
  assert.ok(!r.crash && at(r, 'hold') === 0 && lowest(r) > 300, `f16: ${lowest(r).toFixed(0)} m over the hill beside the turn (${r.crash} ${r.events})`);
}
console.log('PASS', FDM, 'a go-around in rough air, a turn carried wide by the wind');

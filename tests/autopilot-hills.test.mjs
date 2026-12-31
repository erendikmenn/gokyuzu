// The autopilot's approach among hills (synthetic ridges around KSFO 28R): a hill in the way of the final or of the
// go-around is climbed away from in a circle beside it, a final entered too high is reached by a circle down where the
// ground leaves room, and a hill passed close under the final is not taken for the runway.
import assert from 'node:assert/strict';
import { FDM } from './fdm.mjs';
import { flyApproach } from './autopilot-scenarios.mjs';

const TAN = Math.tan(3 * Math.PI / 180);
/** A ridge across the final, `at` m before the threshold (negative: beyond), `top` m high and about `w` m wide. */
const ridge = (at, top, w = 1500, half = Infinity) => (along, side) => (Math.abs(side) > half ? 0 : top * Math.exp(-(((along - at) / w) ** 2)));
const lowest = (r, from = 0) => Math.min(...r.trace.filter((s) => s.t >= from).map((s) => s.agl));
const at = (r, type) => r.events.indexOf(`nav:${type}`);

for (const id of ['f16', 'f4', 'a320neo', 'b737']) {
  // a ridge that stands 60 m out of the glide path
  const top = 9000 * TAN + 80, a = await flyApproach(id, { high: 0, fast: 0, nm: 12, seconds: 600, relief: ridge(9000, top) });
  assert.ok(!a.crash && at(a, 'hold') === 0 && !a.touch && !a.apOff, `${id}: the ridge in the final is not flown into (${a.crash} ${a.events})`);
  assert.ok(lowest(a) > 60 && a.trace.at(-1).agl > 250, `${id}: ${lowest(a).toFixed(0)} m over it at the least`);
  const late = a.trace.filter((s) => s.t > 400).map((s) => s.dist);
  assert.ok(Math.max(...late) < 40000 && Math.min(...late) > -25000, `${id}: it waits near the field`);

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

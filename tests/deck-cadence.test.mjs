import assert from 'node:assert/strict';
import { panelClock } from '../src/app/flight-deck.js';

// Both pilot and copilot reference one core. Their elapsed time must be
// counted once; two independent non-shared screens still receive all ticks.
function sample(rate, step, seconds) {
  let now = 0, frame = 0, lastA = 0, lastB = 0;
  const calls = [];
  const screen = (type, log) => ({ type, draws: 1, update(dt, _f, _w, force) {
    calls.push([type, frame, dt, force]);
    if (log) log(dt);
  } });
  const a = screen('a320.pfd', dt => { lastA += dt; });
  const b = screen('a320.nd', dt => { lastB += dt; });
  const c = screen('a320.sd');
  const d = screen('a320.sd');
  const tick = panelClock([a, b, c, d, a, b].map(display => ({ display })));
  let legacy = 0, oldTicks = 0;
  for (; frame < rate * seconds; frame++) {
    const dt = 1/rate + (frame % 2 ? .0003 : -.0003);
    now += dt;
    legacy += dt;
    if (legacy > step) { legacy = 0; oldTicks++; }
    tick(dt, step, {}, {}, false);
  }
  const count = type => calls.filter(x => x[0] === type).length;
  assert.ok(count(a.type) >= oldTicks - 1 && count(b.type) >= oldTicks - 1, 'no rate cut');
  assert.ok(count(a.type) <= Math.ceil(seconds/step)+1);
  assert.ok(count(c.type) >= 2*(oldTicks-1));
  const primary = new Set(calls.filter(x => x[0] === a.type).map(x => x[1]));
  assert.equal(count(a.type), primary.size);
  if (rate >= 2/step) {
    const overlap = calls.filter(x => x[0] === b.type && primary.has(x[1]));
    assert.ok(overlap.length < 3, 'separate main canvas uploads');
  }
  tick(.001, step, {}, {}, true);
  assert.ok(calls.slice(-4).every(x=>x[1]===frame && x[3]===true), 'urgent frame repaints all immediately');
  assert.ok(Math.abs(lastA - now - .001)<1e-8 && Math.abs(lastB - lastA)<1e-8);
}
for (const hz of [30,60,90,120,144]) sample(hz, hz===30?1/15:1/30, 9);
sample(30,1/30,6);
sample(15,1/15,3);
console.log('PASS display cadence, shared surfaces, separate phases, elapsed time and warning updates');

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
// A fighter: the HUD and the screens below it never on the same frame, as long as there are frames in between.
{
  const calls = new Map(), screen = type => ({ type, draws: 1, update() { calls.set(type, [...calls.get(type) || [], frame]); } });
  const tick = panelClock(['f16.hud', 'f16.mfd.left', 'f16.mfd.right'].map(t => ({ display: screen(t) })));
  let frame = 0; for (; frame < 600; frame++) tick(1/60, 1/30 - 1e-4, {}, {}, false);
  const hud = calls.get('f16.hud'), below = calls.get('f16.mfd.left');
  assert.ok(hud.length >= 295 && below.length >= 295, `${hud.length} ${below.length}`);
  assert.deepEqual(below, calls.get('f16.mfd.right')); assert.equal(hud.filter(f => below.includes(f)).length, 0);
  calls.clear(); for (frame = 0; frame < 450; frame++) tick(1/45, 1/30, {}, {}, false);   // long frames: together
  assert.deepEqual(calls.get('f16.hud').slice(2), calls.get('f16.mfd.left').slice(-calls.get('f16.hud').length + 2)); assert.ok(calls.get('f16.hud').length > 200);
}
sample(30,1/30,6);
sample(15,1/15,3);
// Capped phones may switch between 60 Hz and a 30 Hz low-power mode while
// flying. A missing idle callback must never lose a tick or hide an alert.
{
  const uploads = [], active = [], stale = [];
  const screen = (type, ticks, seen) => ({
    type, texture: {version: 1}, draws: 1, watched: true, lastSeen: seen,
    update(dt, f, w, urgent, now) { ticks.push({dt, urgent, now}); this.texture.version++; },
  });
  const primary = screen('b737.pfd',active,995);
  const map = screen('b737.nd',stale,5);
  const tick = panelClock([primary,primary,map].map(display => ({display})), t => uploads.push(t));
  const sim = (urgent=false) => tick(.034,1/15,{}, {},urgent);
  const idle = () => tick.idle({}, {},1000);
  sim(); idle(); sim();
  assert.equal(active.length,0);
  idle(); idle();
  assert.deepEqual(uploads,[primary.texture]);
  assert.equal(active.length,1);
  assert.equal(stale.length,1);
  assert.equal(active[0].now,1000);
  assert.equal(stale[0].now,active[0].now,'same sampling timestamp across uploads');
  sim(); idle(); sim(); sim();
  assert.equal(active.length,2,'flush after a missing idle slot');
  idle(); sim(); sim(true); idle();
  assert.equal(active.length,3);
  assert.ok(active.at(-1).urgent && stale.at(-1).urgent);
  for (const list of [active,stale]) {
    assert.ok(Math.abs(list.reduce((sum,t)=>sum+t.dt,0)-7*.034)<1e-8);
  }
  assert.equal(uploads.length,1,'an alert cancels pending work');
  const slot = () => tick.idle({}, {}, 1200);
  assert.equal(slot(),false);
  tick(.068, .1, {}, {}, false, 1100);
  slot();
  tick(.034, .1, {}, {}, false, 1134);
  assert.equal(slot(),true);
  assert.equal(slot(),false);
  assert.equal(active.at(-1).now,1134,'use the simulation time, even on late browser refreshes');
}
console.log('PASS display cadence, shared surfaces, separate phases, elapsed time and warning updates');

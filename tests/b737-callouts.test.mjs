// The 737's altitude callouts and MINIMUMS (src/audio/alertlogic.js, egpws mode 6) on a descent that starts, or whose sound
// comes back, below 1000 ft: they were armed only above 1000 ft, so those landings were silent.
// Run: node tests/b737-callouts.test.mjs
import assert from 'node:assert/strict';
import { egpws } from '../src/audio/alertlogic.js';

const CALLS = [[2500, 'v_2500'], [1000, 'v_1000'], [500, 'v_500'], [100, 'v_100'], [50, 'v_50'], [40, 'v_40'], [30, 'v_30'], [20, 'v_20'], [10, 'v_10']];
/** One flight; path: [{ to, fpm, reset, gear }] legs from ft0; returns what the callouts said, in order, without the directory. */
function flight(ft0, path, { ground = false } = {}) {
  const m = egpws('b', { mode6: true, callouts: CALLS, dh: 200 }), said = [], dt = 0.05;
  let now = 100, ft = ft0;
  const io = new Proxy({ get now() { return now; }, say: (tag, file) => { said.push(file.replace('b/v_', '')); }, speaking: () => false }, { get: (o, k) => (k in o ? o[k] : () => {}) });
  const s = { dt, kt: 140, thr: 0.45, gear: 1, w: {}, wHas: {}, flapsIndex: 6, gpwsLandIdx: 5, landIdx: 6, roll: 0, onGround: false };
  if (ground) for (let i = 0; i < 20; i++, now += dt) m.update({ ...s, onGround: true, ft: 0, fpm: 0 }, io, null);
  for (const leg of path) {
    if (leg.reset) m.reset();
    while (leg.fpm < 0 ? ft > leg.to : ft < leg.to) { ft += leg.fpm / 60 * dt; now += dt; m.update({ ...s, ft, fpm: leg.fpm, gear: leg.gear ?? 1, roll: 0 }, io, null); }
  }
  return said.join(' ');
}
const LOW = '100 50 40 30 20 10';
const full = flight(1300, [{ to: 3, fpm: -740 }]);
assert.equal(full, `1000 500 apprmin minimums ${LOW}`, 'a whole approach');
assert.equal(flight(800, [{ to: 3, fpm: -740 }]), full.replace('1000 ', ''), 'a flight that starts at 800 ft on final');
assert.equal(flight(1300, [{ to: 800, fpm: -740 }, { to: 3, fpm: -740, reset: true }]), full, 'the sound comes back at 800 ft');
assert.equal(flight(1300, [{ to: 300, fpm: -740 }, { to: 3, fpm: -740, reset: true }]), full, '… at 300 ft: the rest, and nothing that is above it');
assert.equal(flight(1300, [{ to: 150, fpm: -740 }, { to: 3, fpm: -740, reset: true }]), full, '… at 150 ft: MINIMUMS is not said again');
assert.equal(flight(980, [{ to: 990, fpm: 20 }, { to: 3, fpm: -740 }]), full.replace('1000 ', ''), 'an air start in level flight below 1000 ft');
// a take-off stays silent: from the runway, and with the sound back in the climb; so does the sink after it
assert.equal(flight(0, [{ to: 700, fpm: 1800 }, { to: 560, fpm: -200 }, { to: 900, fpm: 1800 }], { ground: true }), '', 'a take-off with a sink');
assert.equal(flight(0, [{ to: 400, fpm: 1800 }, { to: 520, fpm: 1800, reset: true }, { to: 480, fpm: -200 }], { ground: true }), '', 'the sound back in the climb: still a take-off');
// low, but not landing: the sound back in level flight after a take-off, then a sink with the gear up; the gear down later = a landing
const heights = (x) => x.split(' ').filter((w) => !w.startsWith('toolow')).join(' ');   // (TOO LOW GEAR is right there)
const low = [{ to: 700, fpm: 1800, gear: 0 }, { to: 720, fpm: 60, gear: 0, reset: true }, { to: 460, fpm: -300, gear: 0 }];
assert.equal(heights(flight(0, low, { ground: true })), '', 'a low flight with the gear up');
assert.equal(heights(flight(0, [...low, { to: 3, fpm: -740 }], { ground: true })), `apprmin minimums ${LOW}`, '… and its landing');
assert.equal(flight(1300, [{ to: 3, fpm: -740, gear: 0 }]).split(' ')[0], '1000', 'from above 1000 ft the gear does not matter, as before');
// each once per approach; armed again above 1000 ft
assert.equal(flight(800, [{ to: 450, fpm: -740 }, { to: 700, fpm: 1500 }, { to: 3, fpm: -740 }]).split(' ').filter((x) => x === '500').length, 1, 'once');
assert.equal(flight(800, [{ to: 450, fpm: -740 }, { to: 1100, fpm: 1500 }, { to: 3, fpm: -740 }]).split(' ').filter((x) => x === '500').length, 2, 'the next approach');
console.log('b737-callouts: PASS');

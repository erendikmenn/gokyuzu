// Mechanical sample edges, independent of the browser's decoding speed.
import assert from 'node:assert/strict';
import { clearMechanics, updateMotion } from '../src/audio/mechanics.js';

function recorder(mech) {
  const I = { profile: { mech }, timers: [] }, events = [];
  const s = { t: 0, dt: 1/60, gear: 1, flaps: 0, slats: 0, flapsIndex: 0 };
  clearMechanics(I);
  function sample(frame, dt = s.dt) {
    const P = { ...s };
    Object.assign(s, frame);
    s.t += dt;
    updateMotion(I, s, P, (_, name) => events.push(name));
  }
  return { I, events, sample, s };
}

for (const id of ['a320neo', 'b737']) {
  const { default: spec } = await import(`../src/aircraft/${id}/spec.js`);
  const { default: profile } = await import(`../src/audio/profiles/${id}.js`);
  const { events, sample, s } = recorder(profile.mech);
  for (let i = 1; i < spec.flapDetents.length; i++) {
    const prev = spec.flapDetents[i - 1], next = spec.flapDetents[i];
    const steps = next.time * 60;
    for (let k = 1; k <= steps; k++) {
      sample({ flapsIndex: i, flaps: prev.value + (next.value - prev.value) * k / steps,
        slats: prev.slats + (next.slats - prev.slats) * k / steps });
      assert.equal(s.flapMoving, 1, id + ' travels throughout detent ' + i);
    }
    sample({}, .2);
    assert.equal(s.flapMoving, 0);
    assert.equal(events.length, i, 'one lever click per detent');
  }
  assert.ok(events.every(e => e === 'flapLever'));
}

{
  const { I, s, sample, events } = recorder({ flapLever: false });
  sample({ gear: .97, flaps: .0001 });
  assert.equal(s.gearMoving, 1);
  assert.equal(s.flapMoving, 0, 'automatic trim stays quiet');
  sample({ gear: .34 });
  sample({ gear: .73 }); // reversed before reaching a stop
  sample({ gear: .999999999999 });
  sample({ gear: 1 });
  sample({ gear: 1 });
  assert.equal(s.gearMoving, 0);
  assert.deepEqual(events, ['gearUnlock', 'gearLockDown']);
  sample({ gear: .4 });
  sample({}, .05); // worker published a repeated snapshot
  assert.equal(s.gearMoving, 1);
  sample({}, .2);
  assert.equal(s.gearMoving, 0, 'stopped in transit');
  sample({ gear: .1 });
  sample({ gear: 0 });
  assert.deepEqual(events, ['gearUnlock', 'gearLockDown', 'gearUnlock', 'gearLockUp']);
  sample({ gear: .2, flaps: .1 });
  I.timers.push({ t: 4 });
  clearMechanics(I);
  sample({});
  assert.equal(s.gearMoving + s.flapMoving + I.timers.length, 0, 'reset or crash clears all pending movement');
}

{
  const { sample, events } = recorder({ spoilers: true });
  sample({ onGround: true, speedbrake: 1, brakePanel: 0 });
  assert.deepEqual(events, [], 'armed lever, panels stowed');
  for (const brakePanel of [.02, .08, .45, .6, 1, .55, .04, .06, .01]) sample({ brakePanel });
  assert.deepEqual(events, ['spoiler', 'speedbrake'], 'one automatic extension, one retraction');
  sample({ onGround: false, brakePanel: .07 });
  sample({ brakePanel: .3 });
  sample({ onGround: true, brakePanel: .38 });
  sample({ brakePanel: .75 });
  assert.deepEqual(events.slice(2), ['speedbrake', 'spoiler'], 'flight panels extend further on landing');
}

console.log('PASS gear, flaps, slats, pauses in motion, resets, panel hysteresis and automatic spoilers');

// Mechanical sample edges, independent of the browser's decoding speed.
import assert from 'node:assert/strict';
import { clearMechanics, updateContact, updateMotion, wheelState } from '../src/audio/mechanics.js';

function recorder(mech) {
  const I = { profile: { mech } }, events = [];
  const s = { t: 0, dt: 1/60, gear: 1, flaps: 0, slats: 0, flapsIndex: 0, canopy: 0 };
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
  clearMechanics(I);
  sample({});
  assert.equal(s.gearMoving + s.flapMoving, 0, 'reset or crash clears all pending movement');
}

{
  const { sample, s, events } = recorder({ canopy: true });
  for (const canopy of [.001, .0015, .5, .7, .2, .001, 0]) sample({ canopy });
  assert.deepEqual(events, ['canopyUnlock', 'canopyLock', 'canopySeal'], 'one latch sound despite very small steps');
  assert.equal(s.canopyMoving, 0);
  sample({ canopy: .4 });
  assert.equal(s.canopyMoving, 1);
  sample({ canopy: 1 });
  assert.equal(s.canopyMoving, 0);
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

{
  const { I, s, events } = recorder({});
  I.s = s;
  Object.assign(s, { gs: 62, onGround: false, vs: -.9, pitch: 0 });
  function sample(ground, compression, time) {
    const P = { ...s };
    s.t = time;
    s.onGround = ground;
    wheelState(s, compression, false);
    updateContact(I, s, P, (_, name) => events.push(name));
  }
  sample(false, [0, 0, 0], 1);
  sample(true, [0, 0, 0], 1.01);
  assert.equal(s.rolling, false, 'body contact');
  I.impactAt = 1.02;
  I.impactSpeed = -2.8;
  sample(true, [0, .3, 0], 1.03);
  sample(true, [0, .4, .4], 1.07);
  assert.deepEqual(events, ['touchdownHeavy'], 'the impact speed wins over the last sampled descent');
  sample(false, [0, 0, 0], 1.1);
  sample(true, [0, .3, .3], 1.24);
  sample(true, [0, .3, .3], 6);
  assert.deepEqual(events, ['touchdownHeavy'], 'no extra strike after bounce or four seconds without nose compression');
  sample(true, [.1, .3, .3], 6.1);
  assert.deepEqual(events, ['touchdownHeavy', 'noseTouch']);
  assert.equal(s.rolling, true);
  wheelState(s, [.3, .3, .3], true);
  assert.equal(s.rolling, false);
  s.gear = 0;
  wheelState(s, null, false);
  assert.equal(s.rolling, false, 'no rolling with the gear stowed');
  s.gear = 1;
  s.dead = true;
  wheelState(s, [.3, .3, .3], false);
  assert.equal(s.rolling, false, 'no rolling during a crash hold');
  s.dead = false;
  clearMechanics(I);
  events.length = 0;
  sample(false, [0,0,0], 8);
  sample(false, [0,0,0], 9.1);
  sample(true, [.25,.3,.3], 9.2);
  assert.deepEqual(events, ['touchdownLight']);
  sample(true, [.35,.3,.3], 9.3);
  assert.deepEqual(events, ['touchdownLight', 'noseTouch'], 'simultaneous contacts stay distinct');
  sample(false, [0,0,0], 10.5);
  sample(true, [.35,.3,.3], 10.6);
  assert.deepEqual(events, ['touchdownLight', 'noseTouch'], 'a short hop over a seam is not another landing');
}

console.log('PASS gear, flaps, slats, resets, spoilers, tyre contact, bounce, nose, ditch and crash');

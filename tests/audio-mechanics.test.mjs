// Mechanical sample edges, independent of the browser's decoding speed.
import assert from 'node:assert/strict';
import { clearMechanics, newFlight, updateContact, updateMotion, wheelState } from '../src/audio/mechanics.js';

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

{
  // the gear of each model in steps: lever, doors, legs, doors, in the order and at the shares of its own animation
  const run = async (id, from, to) => {
    const { default: p } = await import(`../src/audio/profiles/${id}.js`);
    const { events, sample, s } = recorder(p.mech);
    const at = [];
    sample({ gear: from, gearHandle: from === 1 }); events.length = 0;
    for (let k = 0; k <= 100; k++) {
      const n = events.length;
      sample({ gear: from + (to - from) * k / 100, gearHandle: to === 1 });
      for (const e of events.slice(n)) at.push(`${e}@${s.gear.toFixed(2)}`);
      if (k && k < 100) assert.equal(s.gearMoving, 1);
    }
    assert.equal(s.gearMoving, 0);
    return at.join(' ');
  };
  assert.equal(await run('f16', 0, 1), 'gearLever@0.00 gearUnlock@0.01 gearDoor@0.20 gearLockDown@0.85', 'its doors stay open');
  assert.equal(await run('f16', 1, 0), 'gearLever@1.00 gearUnlock@0.99 gearLockUp@0.20 gearDoorShut@0.00');
  // KAAN: every door shuts over the legs again; F-35: the long doors above the wheels do. 737 and F-4: legs down at 0.92
  assert.match(await run('kaan', 0, 1), /gearDoor@0\.15 gearLockDown@0\.85 gearDoorShut@1\.00$/);
  assert.match(await run('f35', 0, 1), /gearDoor@0\.17 gearLockDown@0\.93 gearDoorShut@1\.00$/);
  assert.match(await run('f35', 1, 0), /gearDoor@0\.90 gearLockUp@0\.1[67] gearDoorShut@0\.00$/);
  assert.match(await run('b737', 0, 1), /gearDoor@0\.18 gearLockDown@0\.92$/);
  assert.match(await run('f22', 0, 1), /gearDoor@0\.22 gearLockDown@0\.85$/);
  // NF-5: the legs stop at 0.85, its doors stand open from 0.80 downwards
  assert.equal(await run('nf5', 0, 1), 'gearLever@0.00 gearUnlock@0.01 gearDoor@0.20 gearLockDown@0.85 gearDoorShut@1.00');
  assert.equal(await run('nf5', 1, 0), 'gearLever@1.00 gearUnlock@0.99 gearDoor@0.80 gearLockUp@0.20 gearDoorShut@0.00');
  assert.match(await run('f4', 0, 1), /gearDoor@0\.22 gearLockDown@0\.92$/);
  assert.equal(await run('a320neo', 0, 1), 'gearLever@0.00 gearUnlock@0.01 gearDoor@0.18 gearLockDown@0.85 gearDoorShut@1.00');
  assert.equal(await run('a320neo', 1, 0), 'gearLever@1.00 gearUnlock@0.99 gearDoor@0.85 gearLockUp@0.24 gearDoorShut@0.00');
  assert.match(await run('b737', 1, 0), /gearLockUp@0\.24 gearDoorShut@0\.00$/);
  // … whose wheels strike 0.85 s later: when the legs stop (0.18 of 13 s; 737: main legs 0.12 of 7 s)
  for (const [id, stop, sec] of [['a320neo', .18, 13], ['b737', .12, 7]]) {
    const { default: p } = await import(`../src/audio/profiles/${id}.js`);
    assert.ok(Math.abs(p.mech.gearSteps.stow - .85 / sec - stop) < .01, id);
  }
}

{
  // A320 at its own times: over 17 s down and 13 s up the pump runs from the first door to the last, and the airstream roars
  // with the open doors before the legs come, and less again once they are shut
  const { default: p } = await import('../src/audio/profiles/a320neo.js');
  const drag = p.layers.find((l) => l.id === 'gear_drag'), at = (gear) => drag.gain({ dead: false, onGround: 0, gear, qn: .4, speedbrake: 0 });
  assert.equal(at(0), 0);
  assert.ok(at(.18) > .25 * at(1) && at(.18) < .4 * at(1), 'doors open, legs still up');
  assert.ok(at(.86) > 1.25 * at(1), 'legs down, doors still open');
  for (const [from, to, sec] of [[0, 1, 17], [1, 0, 13]]) {
    const { events, sample, s } = recorder(p.mech);
    sample({ gear: from, gearHandle: from === 1, thr: .5 }); events.length = 0;
    let ran = 0;
    for (let k = 1; k <= sec * 60; k++) { sample({ gear: from + (to - from) * k / (sec * 60), gearHandle: to === 1 }); ran += s.gearMoving; }
    assert.ok(ran >= sec * 60 - 1, `the pump runs for ${sec} s`);
    assert.equal(events.length, 5);
  }
}

{
  // A320 thrust levers: one click in each notch, none between idle and CL, none while the autothrust moves the thrust
  const { default: p } = await import('../src/audio/profiles/a320neo.js');
  const { I, events, sample } = recorder(p.mech);
  const to = (from, x, frame = {}) => { events.length = 0; for (let k = 0; k <= 120; k++) sample({ ...frame, thr: from + (x - from) * k / 120 }); return events.filter((e) => e === 'thrustNotch').length; };
  assert.equal(to(0, 0, { onGround: 1 }), 0, 'at rest');
  assert.equal(to(0, .6), 0); assert.equal(to(.6, .9), 1, 'CL');
  assert.equal(to(.9, .93), 1, 'FLX'); assert.equal(to(.93, 1), 1, 'TO/GA');
  assert.equal(to(1, .88, { onGround: 0 }), 2, 'back through FLX to CL');
  assert.equal(to(.88, .3, { athr: true }), 0, 'autothrust'); assert.equal(to(.3, .95), 0);
  assert.equal(to(0, 0, { onGround: 1 }), 1, 'touchdown: the levers come back to idle');
  assert.equal(to(0, 1, { athr: false, rev: 1 }), 0, 'reverse thrust has no forward notches'); assert.equal(to(1, 0), 0);
  assert.equal(to(0, 0, { rev: 0 }), 1, 'and back at idle');
  assert.equal(to(0, .5), 0);
  // off the runway with FLX: the autothrust brings the levers back to CL, one click, and none when it lets go of them there
  assert.equal(to(.5, .93, { onGround: 1 }), 2, 'CL, FLX'); assert.equal(to(.93, .93, { onGround: 0, athr: true }), 1, 'FLX to CL');
  assert.equal(to(.93, .89), 0); assert.equal(to(.89, .89, { athr: false }), 0);
  // alpha floor and the assisted approach move the thrust, not the levers; the hand finds them where the thrust is
  assert.equal(to(.5, 1, { athrMode: 'A.FLOOR' }), 0, 'alpha floor'); assert.equal(to(1, 1, { athrMode: '' }), 0);
  assert.equal(to(1, 0, { assistThr: true }), 0, 'assisted approach'); assert.equal(to(0, 0, { assistThr: false, onGround: 1 }), 0, 'its touchdown');
  assert.equal(to(0, .5, { onGround: 0 }), 0);
  for (let k = 0; k < 40; k++) sample({ thr: k % 2 ? .861 : .859 });
  assert.equal(events.filter((e) => e === 'thrustNotch').length, 1, 'no rattle on the edge of a notch');
  clearMechanics(I); events.length = 0; sample({ thr: 1 }); assert.equal(events.length, 0, 'a pause moves nothing');
}

{
  // burner gate both ways
  const { events, sample } = recorder({ gate: .9 });
  for (const thr of [.5, .95, 1, .8]) sample({ thr });
  assert.deepEqual(events, ['throttleGate', 'throttleGate']);
}

{
  // F-4 slats, compared with its model's own lines: the strike comes at the end of each travel that gets there
  const { default: p } = await import('../src/audio/profiles/f4.js');
  const { I, events, sample, s } = recorder({ slats: p.mech.slats });
  const m = { out: false, slat: 0, ends: 0 };
  const hold = (sec, frame) => { for (let k = 0; k < sec * 60; k++) {
    sample(frame);
    m.out = s.flaps > .05 || (!s.onGround && (m.out ? s.aoa > 3.6 : s.aoa > 4.6));
    const was = m.slat; m.slat += Math.max(-s.dt / 1.5, Math.min(s.dt / 1.5, m.out - m.slat));
    if (m.slat !== was && m.slat === +m.out) m.ends++;
  } };
  const same = (n, why) => { assert.equal(events.length, n, why); assert.equal(m.ends, n, 'model: ' + why); };
  hold(1, { onGround: 0, aoa: 2, flaps: 0 }); same(0, 'in');
  hold(1.2, { aoa: 5 }); same(0, 'still on the way');
  hold(.6, { aoa: 4 }); same(1, 'out, and hysteresis keeps them there');
  hold(2, { aoa: 3 }); same(2, 'in again');
  hold(2, { flaps: 1 }); same(3, 'the flaps push them out at a low angle');
  for (const aoa of [6, 3, 6, 3]) hold(2, { aoa });
  same(3, 'with the flaps down the angle moves nothing');
  hold(2, { flaps: 0, aoa: 3 }); same(4, 'flaps up');
  hold(2, { onGround: 1, aoa: 9 }); same(4, 'not on the ground');
  hold(2, { onGround: 0 }); same(5, 'they open after lift-off');
  hold(.5, { aoa: 2 }); hold(2, { aoa: 6 }); same(6, 'turned round on the way: only the stop they come back to');
  clearMechanics(I); hold(1, {}); assert.equal(events.length, 6, 'a pause moves nothing');
}

{
  // 737: the trim wheels run in short bursts after the stabilizer, in the air; the speedbrake lever runs back at touchdown
  const { default: p } = await import('../src/audio/profiles/b737.js');
  const { I, events, sample, s } = recorder(p.mech);
  I.profile.shots = p.shots;
  const fly = (secs, trim) => { let on = 0, bursts = 0; for (let i = 0; i < secs * 60; i++) { const was = s.trimMoving; sample({ onGround: 0, elevator: .05, trim: trim(i / 60) }); on += s.trimMoving / 60; if (s.trimMoving && !was) bursts++; } return [bursts, on]; };
  sample({ onGround: 1, trim: .2, brakePanel: 0 }); assert.equal(s.trimMoving, 0);
  assert.deepEqual(fly(60, (t) => .2 + .015 * Math.sin(3 * t)), [0, 0], 'a stabilizer that only trembles, or a load on the elevator, turns nothing');
  const [bursts, on] = fly(60, (t) => .2 + .13 * t / 60);
  assert.ok(bursts === 3 && on > 1.5 && on < 2.5, `slowing down: three bursts of two thirds of a second, ${bursts} in ${on.toFixed(1)} s`);
  events.length = 0;
  sample({ onGround: 1, trim: .4 }, .2); assert.equal(s.trimMoving, 0, 'not on the ground');
  sample({ brakePanel: .2 }); sample({ brakePanel: 1 });
  assert.deepEqual(events, ['spoiler', 'brakeLever']);
}

{
  // A320 power transfer unit: one engine out on the ground, or in the air while something moves; never with both or none
  const { sample, s } = recorder({ ptu: true });
  const eng = (a, b) => [{ burning: a }, { burning: b }];
  sample({ eng: eng(true, true), onGround: 1, gs: 0 }); assert.equal(s.ptu, 0);
  sample({ eng: eng(true, false) }); assert.equal(s.ptu, 1);
  sample({ eng: eng(false, false) }); assert.equal(s.ptu, 0);
  sample({ eng: eng(true, false), onGround: 0, gs: 80 }, 3); assert.equal(s.ptu, 0, 'quiet in cruise');
  sample({ gear: .5 }); assert.equal(s.ptu, 1);
}

{
  // UH-60 doors: handle, stop of the rail, latch; no canopy seal
  const I = { profile: { mech: { canopy: true, doors: .6 }, shots: { canopyStop: 'x' } } }, events = [];
  const s = { t: 0, dt: 1 / 60, gear: 1, flaps: 0, slats: 0, canopy: 0 };
  clearMechanics(I);
  for (const canopy of [.3, 1, .4, 0]) { const P = { ...s }; s.canopy = canopy; s.t += s.dt; updateMotion(I, s, P, (_, n) => events.push(n)); }
  assert.deepEqual(events, ['canopyUnlock', 'canopyStop', 'canopyLock']);
}

{
  // F-4: the brake parachute by its model's rule, once per landing; let go at the end of the roll or with power
  const { default: p } = await import('../src/audio/profiles/f4.js');
  const { I, events, sample, s } = recorder(p.mech);
  const fly = (sec) => { for (let k = 0; k < sec * 60; k++) sample({ onGround: false, noseContact: false, gs: 80, thr: .2, aoa: 0 }); };
  fly(2); events.length = 0;
  sample({ onGround: true, noseContact: true });
  assert.deepEqual(events, [], 'a hop is no landing');
  fly(5); events.length = 0;
  sample({ onGround: true, noseContact: false });
  assert.deepEqual(events, [], 'not before the nose wheel is down');
  sample({ noseContact: true });
  assert.deepEqual(events, ['chute']); assert.equal(s.chute, 0, 'still in its bag');
  for (let k = 0; k < 120; k++) sample({ gs: 70 });
  assert.equal(s.chute, 1);
  sample({ gs: 13 });
  assert.deepEqual(events, ['chute', 'chuteDrop']); assert.equal(s.chute, 0);
  for (let k = 0; k < 300; k++) sample({ gs: 60 });
  assert.equal(events.length, 2, 'one parachute');
  fly(5); events.length = 0; sample({ onGround: true, noseContact: true, gs: 75 }); sample({ thr: .8 });
  assert.deepEqual(events, ['chute', 'throttleGate', 'chuteDrop'].filter((e) => e !== 'throttleGate'), 'a go-around drops it');

  // a pause keeps it, before the landing and with the parachute out; a new flight does not
  fly(5); events.length = 0; clearMechanics(I);
  sample({ onGround: true, noseContact: true, gs: 75, thr: .1 }); assert.deepEqual(events, ['chute'], 'paused on final');
  for (let k = 0; k < 120; k++) sample({});
  clearMechanics(I); sample({}); assert.equal(s.chute, 1, 'paused on the roll');
  sample({ gs: 13 }); assert.deepEqual(events, ['chute', 'chuteDrop']);
  fly(5); events.length = 0; newFlight(I);
  sample({ onGround: true, noseContact: true, gs: 75, thr: .1 }); assert.deepEqual(events, [], 'a new flight on the runway');
  // landed with power on (no parachute), stopped: the next run on the ground is a take-off
  fly(5); sample({ onGround: true, noseContact: true, gs: 75, thr: .5 }); sample({ gs: 10, thr: .1 }); events.length = 0;
  sample({ gs: 60 }); assert.deepEqual(events, [], 'a rejected take-off has none');
}

for (const [id, panel] of [['f16', 1], ['f22', 0], ['kaan', 0], ['f35', 0]]) {      // speedbrake: a panel, or only rudders and flaperons
  const { default: p } = await import(`../src/audio/profiles/${id}.js`), { events, sample } = recorder(p.mech);
  sample({ brakePanel: 0 }); events.length = 0;
  sample({ brakePanel: .5 }); sample({ brakePanel: 0 });
  assert.equal(events.filter((e) => e === 'speedbrake').length, 2 * panel, id);
}

console.log('PASS gear, gear steps, burner gate, thrust notches, slats, PTU, cabin doors, flaps, slats, resets, spoilers, tyre contact, bounce, nose, ditch and crash');

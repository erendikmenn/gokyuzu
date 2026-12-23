// Gamepads and joysticks (src/flight/input.js): a pad with the browser's standard layout is preferred and works as before;
// one without it (joystick, wheel) steers with its first two axes only, and with none of them that rests at an end.
import assert from 'node:assert/strict';
import { createInput } from '../src/flight/input.js';

const pad = (mapping, axes, index = 0, id = `pad ${index}`) => ({ index, id, connected: true, mapping, axes, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
let pads = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
function fly(list, then = () => {}) {
  pads = list;
  const i = createInput(null); i.setAircraft({ category: 'airliner' }); i.setThrottle(0.5);
  const run = (s) => { for (let k = 0; k < s * 60; k++) i.update(1 / 60); };
  run(3); then(run);
  return { pitch: +i.state.pitch.toFixed(2), roll: +i.state.roll.toFixed(2), yaw: +i.state.yaw.toFixed(2), throttle: +i.state.throttle.toFixed(2) };
}
const none = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5 };
let s = fly([pad('standard', [0, 0.5, 0.6, 0])]); assert.ok(s.pitch > 0.15 && s.yaw > 0.2, 'a standard pad: both sticks');
s = fly([pad('standard', [0, 0, 0, -1])]); assert.equal(s.throttle, 1, 'its right stick is the throttle');
assert.ok(fly([pad('standard', [0, 0.9, 0, 0])]).pitch > 0.6, 'a standard stick held when first read counts at once');
s = fly([pad('', [0, 0.4, 1, -1])]); assert.ok(s.pitch > 0.05); assert.deepEqual([s.yaw, s.throttle], [0, 0.5], 'a joystick with its throttle and twist at an end: no rudder, the lever stays');
assert.deepEqual(fly([pad('', [0, 1, 1, 1])]), none, 'a wheel with a pedal on the second axis');
s = fly([pad('', [0, 0, 1, -1], 0), pad('standard', [0.8, 0, 0, 0], 1)]); assert.ok(s.roll > 0.4 && s.yaw === 0, 'the standard one of two');
s = fly([null, pad('', [0.4, 0, 0, 0], 1)]); assert.ok(s.roll > 0.05, 'an empty first place');
// a stick that was at its end just when it was first read: it counts once it has stood in the middle for a second
const stick = pad('', [0, 1, 0, 0]);
s = fly([stick], (run) => { assert.ok(true); stick.axes[1] = 0; run(1.2); stick.axes[1] = 0.8; run(0.5); }); assert.ok(s.pitch > 0.4, 'after it was let go');
stick.axes[1] = 1; s = fly([stick], (run) => { for (let k = 0; k < 5; k++) { stick.axes[1] = 0; run(0.3); stick.axes[1] = 1; run(0.3); } }); assert.equal(s.pitch, 0, 'a pedal passing the middle does not');
// two at once: the one that is moved flies, whichever lies still; the button that takes over does nothing else
{
  const stick = pad('', [0, 0, 1, -1], 0, 'stick'), xbox = pad('standard', [0, 0, 0, 0], 1, 'xbox'); let gear = 0;
  pads = [stick, xbox];
  const i = createInput(null); i.setAircraft({ category: 'airliner' }); i.setThrottle(0.5); i.on('gear', () => gear++);
  const run = (s) => { for (let k = 0; k < s * 60; k++) i.update(1 / 60); return i.state; };
  run(2); stick.axes[1] = 0.8; assert.ok(run(1).pitch > 0.4, 'a joystick beside an idle pad'); assert.ok(run(6).pitch > 0.4, 'held steady: still his');
  stick.axes[1] = 0; run(3); xbox.axes[0] = 0.8; assert.ok(run(1).roll > 0.4, 'the pad when it is taken up');
  xbox.axes[0] = 0; run(3); stick.axes[0] = -0.7; assert.ok(run(1).roll < -0.3, 'and the joystick again'); stick.axes[0] = 0; run(3);
  for (let b = 0; b < 17; b++) { xbox.buttons[b].pressed = true; run(0.1); xbox.buttons[b].pressed = false; run(0.1); if (b === 0) { gear = 0; stick.axes[0] = -0.7; run(0.5); stick.axes[0] = 0; run(3); } }
  assert.ok(gear <= 1, `${gear} times the gear`);
}
// a stick with its throttle and pedals as devices of their own: moving those does not take the aircraft from the stick
{
  const stick = pad('', [0, 0], 0, 'stick'), throttle = pad('', [0, 0, -1], 1, 'throttle');
  pads = [stick, throttle];
  const i = createInput(null); i.setAircraft({ category: 'airliner' });
  const run = (s) => { for (let k = 0; k < s * 60; k++) i.update(1 / 60); return i.state; };
  run(1); stick.axes[0] = 0.4; const roll = run(3).roll; assert.ok(roll > 0.05);
  throttle.axes[0] = 1; assert.equal(run(1).roll, roll, 'the throttle pushed'); throttle.axes[0] = -1; run(1);
  throttle.buttons[2].pressed = true; assert.equal(run(1).roll, roll, 'a switch on it');
  const xbox = pad('standard', [0, 0, 0, 0], 2, 'xbox'); pads.push(xbox); run(2);
  xbox.axes[2] = 0.8; const yaw = run(1).yaw; assert.ok(Math.abs(yaw) > 0.3 && Math.abs(i.state.roll) < 1e-6, 'a pad taken up by its right stick');
}
// two of one kind: the one whose stick is moved flies, the other was never touched; a throttle pushed first is no stick
{
  const two = (a, b, then) => { pads = [a, b]; const i = createInput(null); i.setAircraft({ category: 'airliner' }); const run = (s) => { for (let k = 0; k < s * 60; k++) i.update(1 / 60); return i.state; }; run(1); return then(run); };
  const stick = pad('', [0, 0], 1, 'stick'), second = pad('standard', [0, 0, 0, 0], 1, 'second');
  assert.ok(two(pad('', [0, 0], 0, 'ghost'), stick, (run) => { stick.axes[0] = 0.8; return run(1).roll; }) > 0.4, 'a joystick behind the ghost of one');
  assert.ok(two(pad('standard', [0, 0, 0, 0], 0, 'first'), second, (run) => { second.axes[0] = 0.8; return run(1).roll; }) > 0.4, 'the second of two pads');
  const lever = pad('', [-1, 0], 0, 'lever'), late = pad('', [0, 0], 1, 'late');
  assert.ok(two(lever, late, (run) => { lever.axes[0] = 1; run(2); late.axes[0] = 0.8; return run(1).roll; }) > 0.4, 'the throttle is the first device, the stick the second');
  const own = pad('', [0, 0], 0, 'own'), other = pad('', [-1, 0], 1, 'other');
  assert.ok(Math.abs(two(own, other, (run) => { other.axes[0] = 1; return run(2).roll; })) < 1e-6, 'a throttle pushed before the stick was touched does not roll the aircraft');
}
// in the menu a pad's buttons do nothing to the flight to come; one held while it opens does not count, the next press does
{
  const xbox = pad('standard', [0, 0, 0, 0]); pads = [xbox]; const done = [];
  const i = createInput(null); i.setAircraft({ category: 'fighter' }); i.setPadActions(false);
  for (const a of ['pause', 'camera', 'view', 'hud', 'help', 'reset', 'gear', 'autopilot']) i.on(a, () => done.push(a));
  const run = (n) => { for (let k = 0; k < n; k++) i.update(1 / 60); }, press = (b, on) => { xbox.buttons[b] = { pressed: on, value: +on }; run(6); };
  run(30); for (let b = 0; b < 17; b++) { press(b, true); press(b, false); } assert.deepEqual(done, []); assert.equal(i.kind, 'pad', 'still seen');
  press(9, true); i.setPadActions(true); run(10); assert.deepEqual(done, []); press(9, false); press(9, true); press(9, false); assert.deepEqual(done, ['pause']);
}
console.log('PASS standard and other pads, resting axes, two at once, two of one kind, stick and throttle apart');
process.exit(0);

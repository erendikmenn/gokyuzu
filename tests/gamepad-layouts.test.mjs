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
console.log('PASS standard and other pads, resting axes');
process.exit(0);

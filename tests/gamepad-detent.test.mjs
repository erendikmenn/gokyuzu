// A gamepad and the MIL detent of a fighter (src/flight/input.js): the throttle stops there and goes on when trigger or stick is let go and
// moved again, however slowly. A pull that stood between 0.1 and 0.2 for one frame used the permit up: at 60 Hz every pull of a quarter of a
// second was stuck, and the right stick never passed.
//   node tests/gamepad-detent.test.mjs
import assert from 'node:assert/strict';
import { createInput } from '../src/flight/input.js';

const MIL = 0.9, pad = { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
const set = { rt: (v) => { pad.buttons[7] = { pressed: v > 0.12, value: v }; }, lt: (v) => { pad.buttons[6] = { pressed: v > 0.12, value: v }; }, up: (v) => { pad.axes[3] = -v; }, down: (v) => { pad.axes[3] = v; } };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (10 - 15 * x + 6 * x * x));   // a finger's pull
function lever(throttle, hz = 60) {
  for (const f of Object.values(set)) f(0);
  const i = createInput(null); i.setAircraft({ category: 'fighter', abDetent: MIL }); i.setThrottle(throttle);
  const run = (s, f = () => {}) => { for (let k = 0; k < Math.round(s * hz); k++) { f((k + 1) / hz); i.update(1 / hz); } return i.state.throttle; };
  run(1.2);
  return run;
}
let pulls = 0;
for (const hz of [30, 60, 144, 240]) for (const what of ['rt', 'lt', 'up', 'down']) for (const time of [0.06, 0.1, 0.25, 0.4, 0.8]) for (const late of [0, 0.3, 0.7]) {
  const run = lever(MIL, hz), t = run(time + 0.6, (s) => set[what](smooth((s - late / hz) / time)));
  assert.ok(what === 'rt' || what === 'up' ? t > MIL + 0.01 : t < MIL - 0.01, `${what} pulled in ${time * 1000} ms at ${hz} Hz: ${t.toFixed(3)}`);
  pulls++;
}
// the detent holds what comes to it in one pull, full or half, and lets it go after the next one
for (const [what, from, value] of [['rt', 0.5, 1], ['rt', 0.8, 0.15], ['up', 0.8, 0.5], ['lt', 1, 1], ['down', 1, 0.4]]) {
  const run = lever(from), stop = run(4, () => set[what](value));
  assert.ok(Math.abs(stop - MIL) < 1e-3, `${what} held at ${value} from ${from}: ${stop.toFixed(3)}`);
  assert.ok(Math.abs(run(1, () => set[what](1)) - MIL) < 1e-3, `${what} pulled further without letting go`);
  run(0.3, () => set[what](0));
  assert.ok(Math.abs(run(0.6, (s) => set[what](smooth(s / 0.25))) - MIL) > 0.01, `${what} again after it was let go`);
}
// a worn stick or trigger that does not rest at zero moves nothing by itself, and the other control still passes
for (const rest of [0.05, 0.08]) {
  const run = lever(MIL); run(1.2, () => set.down(rest));
  assert.ok(run(0.6, (s) => set.rt(smooth(s / 0.25))) > MIL + 0.01, `a stick that rests at ${rest}`);
}
{ const run = lever(MIL); assert.ok(Math.abs(run(3, () => { set.rt(1); set.lt(1); }) - MIL) < 1e-3, 'both triggers at once'); }
console.log(`PASS the MIL detent with a gamepad: ${pulls} pulls pass it, a held one stops there`);

// Steering by tilting the phone (src/ui/touch-tilt.js): a phone is turned in space, the browser's alpha / beta / gamma are worked out from that by
// the specification's own matrix, and the aircraft has to go where a steering wheel would take it: right side down banks right, the top edge away
// from you lowers the nose. In both landscapes, upright, on a tablet that is landscape by nature, held steeply and nearly flat, and past the
// place where beta and gamma jump; in the lap, flat, and over the head of somebody who lies in bed.
// node tests/touch-tilt.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
const DEG = Math.PI / 180; let clock = 1000, on = null, angle = 0;
performance.now = () => clock;
globalThis.window = globalThis; globalThis.DeviceOrientationEvent = class {}; globalThis.addEventListener = (t, f) => { if (t === 'deviceorientation') on = f; }; globalThis.removeEventListener = () => { on = null; };
Object.defineProperty(globalThis, 'screen', { value: { orientation: { get angle() { return angle; } } }, configurable: true });
const { getTilt } = await import('../src/ui/touch-tilt.js');
const tilt = getTilt(), out = { pitch: 0, roll: 0 }, V = (x, y, z) => new THREE.Vector3(x, y, z), turn = (axis, deg) => new THREE.Matrix4().makeRotationAxis(axis, deg * DEG);
/**
 * The browser's angles for a phone in front of somebody who looks north (world: x east, y north, z up). `lean`: the glass leans back from upright by
 * so many degrees; `wheel`: turned in the plane of its glass like a steering wheel, + = right side down; `dip`: the right edge lower than the left by
 * so many degrees (the same thing upright, the only one there is for a phone that lies flat); `held`: how the phone was turned to get this screen (its angle).
 */
function pose({ lean, wheel = 0, dip = 0, held }) {
  // upright, glass toward the reader (south), its own top edge up: x east, y up, z south
  const m = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0));
  m.premultiply(turn(V(0, -1, 0), held));                         // seen from the reader, counter-clockwise by the screen's angle
  m.premultiply(turn(V(0, -1, 0), -wheel));                       // the steering wheel, clockwise
  m.premultiply(turn(V(1, 0, 0), -lean));                         // the top edge away from the reader
  m.premultiply(turn(V(0, -1, 0), -dip));                         // the right edge down, the hands staying where they are
  const e = m.elements, R = (r, c) => e[c * 4 + r];               // device → earth = Rz(alpha) Rx(beta) Ry(gamma)
  let beta, gamma;                                                // third row: (−cos β sin γ, sin β, cos β cos γ); gamma in [−90, 90), beta in [−180, 180)
  if (Math.abs(R(2, 2)) < 1e-9) { gamma = R(2, 0) > 0 ? -90 : 90; beta = Math.asin(R(2, 1)) / DEG; } else { gamma = Math.atan(-R(2, 0) / R(2, 2)) / DEG; const c = R(2, 2) / Math.cos(gamma * DEG); beta = Math.atan2(R(2, 1), c) / DEG; }
  return { alpha: 0, beta, gamma };
}
const feel = (p) => { for (let i = 0; i < 40; i++) { clock += 16; on(pose(p)); tilt.read(out); } return { roll: out.roll, pitch: out.pitch }; };
let tried = 0;
tilt.start();
for (const held of [90, 270, 0, 180]) for (const lean of [5, 20, 45, 60, 75, 90, 110, 140]) {
  angle = held; const at = { held, lean, wheel: 0 }, about = `screen at ${held}°, leaning ${lean}°`;
  tilt.calibrate(); let s = feel(at); assert.ok(Math.abs(s.roll) < 1e-3 && Math.abs(s.pitch) < 1e-3, `${about}: held still it steers ${JSON.stringify(s)}`);
  for (const by of lean > 60 ? ['dip'] : ['dip', 'wheel']) for (const w of [10, 25]) for (const side of [1, -1]) { s = feel({ ...at, [by]: w * side }); assert.ok(side * s.roll > 0.1 && Math.abs(s.pitch) < 0.35, `${about}, ${side > 0 ? 'right' : 'left'} side down ${w}°: ${JSON.stringify(s)}`); tried++; }
  for (const d of [8, 15]) for (const way of [1, -1]) { s = feel({ ...at, lean: lean + d * way }); assert.ok(-way * s.pitch > 0.1 && Math.abs(s.roll) < 1e-3, `${about}, top edge ${way > 0 ? 'away' : 'closer'} ${d}°: ${JSON.stringify(s)}`); tried++; }
}
// a phone turned far like a wheel, up to a right angle, banks and does nothing else; in the lap the wheel still steers, weaker
for (const held of [90, 270]) for (const lean of [0, 20, 45, 55]) for (const side of [1, -1]) for (let w = 30; w <= 90; w += 5) {
  angle = held; tilt.calibrate(); feel({ held, lean }); const s = feel({ held, lean, wheel: w * side }); assert.ok(side * s.roll > 0.99 && Math.abs(s.pitch) < 0.05, `screen at ${held}°, leaning ${lean}°, wheel ${w * side}°: ${JSON.stringify(s)}`); tried++;
}
for (const held of [90, 270]) for (const [lean, least] of [[65, 0.99], [70, 0.7], [75, 0.45]]) for (const side of [1, -1]) {
  angle = held; tilt.calibrate(); feel({ held, lean }); const s = feel({ held, lean, wheel: 30 * side }); assert.ok(side * s.roll > least, `screen at ${held}°, leaning ${lean}°, wheel ${30 * side}°: ${JSON.stringify(s)}`); tried++;
}
// no pose is a cliff: the hand moves by half a degree, the stick by little; what a hand can do from a phone in the lap, 40° every way
let most = 0;
for (const held of [90, 270]) for (const lean of [30, 65, 80]) {
  angle = held; tilt.calibrate(); feel({ held, lean, wheel: 0 });
  for (let d = 0; d <= 40; d += 0.5) for (const [k, l] of [[1, 0], [-1, 0], [0, 1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7]]) {
    const a = feel({ held, lean: lean + d * l, dip: d * k }), b = feel({ held, lean: lean + (d + 0.5) * l, dip: (d + 0.5) * k }), jump = Math.max(Math.abs(a.roll - b.roll), Math.abs(a.pitch - b.pitch));
    most = Math.max(most, jump); assert.ok(jump < 0.13, `screen at ${held}°, from ${lean}°, ${d}° toward ${k}/${l}: half a degree moves the stick by ${jump.toFixed(2)}`); tried++;
  }
}
tilt.stop(); assert.equal(tilt.read(out), false); assert.deepEqual(out, { pitch: 0, roll: 0 });
console.log(`PASS steering by tilt: ${tried} movements go the way of the hand, half a degree moves the stick by ${most.toFixed(2)} at most`);

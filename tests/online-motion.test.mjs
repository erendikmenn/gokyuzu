// Exercise the same wire parser on both ends and sample at 60 Hz from 15 Hz frames.
import assert from 'node:assert/strict';
import { Object3D } from 'three';
import { control, roomCode, displayCode, parseCode, protocolCode, subprotocol, settings,
  frame, encode, decode, FRAME_BYTES, FLAGS } from '../src/online/protocol.js';
import { MotionTrack } from '../src/online/motion.js';

const codes = new Set();
for (let i = 0; i < 1000; i++) {
  const code = roomCode();
  codes.add(code);
  assert.equal(parseCode(displayCode(code).toLowerCase()), code);
  assert.equal(protocolCode(subprotocol(code)), code);
}
assert.equal(codes.size, 1000);
for (const raw of [null, 19, {}, '__proto__', 'IO10ABCDEFG', 'A,B', 'abcde1ghij', 'A'.repeat(100)]) assert.equal(parseCode(raw), '');
for (const raw of ['null', '{', '{}', '[1, 2]', '{"t":"X"}'.repeat(300)]) assert.equal(control(raw), null);
const setup = { map: 'ist', spawn: 'LTFM-35L', night: true, mode: 'free' };
assert.deepEqual(settings({ ...setup, extra: 90 }), setup);
for (const bad of [{ map: 'toString' }, { map: 'sf' }, { mode: 'constructor' }, { spawn: '../config' }, { night: 'false' }]) {
  assert.equal(settings({ ...setup, ...bad }), null);
}

const v = new DataView(new ArrayBuffer(FRAME_BYTES));
const plane = { position: { x: 456123.5, y: 3000.25, z: -370000.5 }, quaternion: { x: 0, y: -0.6, z: 0, w: 0.8 },
  velocity: { x: 201.125, y: 0.25, z: -56.875 }, onGround: false, visual: { gear: 0.5 }, agl: 2800 };
assert.ok(encode(v, plane, FLAGS.paused));
const s = frame();
assert.ok(decode(v, s));
assert.equal(s.x, plane.position.x);
assert.equal(s.z, plane.position.z);
assert.equal(s.vx, plane.velocity.x);
assert.equal(s.vz, plane.velocity.z);
assert.equal(s.flags, FLAGS.paused);
assert.ok(Math.abs(s.qy + 0.6) < 0.00002);
assert.ok(Math.abs(s.gear - 0.5) < 0.004);
assert.equal(s.display, false);
for (const gear of [0, 0.25, 0.5, 0.75, 1]) for (const display of [true, false]) {
  const copy = new DataView(v.buffer.slice(0)), out = frame();
  assert.ok(encode(copy, { ...plane, visual: { gear } }, 0, display) && decode(copy, out));
  assert.equal(out.display, display);
  assert.ok(Math.abs(out.gear - gear) < 0.004);
  for (const red of [false, true]) {
    assert.ok(encode(copy, { ...plane, visual: { gear } }, FLAGS.smoke, display, red) && decode(copy, out));
    assert.equal(out.display, display);
    assert.equal(out.red, red);
    assert.ok(Math.abs(out.gear - gear) < 0.008);
  }
}
assert.equal(s.agl, 2800);
const initial = { ...s };
for (const breakFrame of [
  (d) => d.setUint8(0, 0), (d) => d.setUint8(1, 255), (d) => d.setUint8(2, 64),
  (d) => d.setFloat32(8, NaN, true), (d) => d.setFloat32(12, Infinity, true),
  (d) => d.setFloat32(16, 700000, true), (d) => d.setInt16(26, 0, true),
  (d) => d.setInt16(28, 32767, true),
]) {
  const bad = new DataView(v.buffer.slice(0));
  breakFrame(bad);
  assert.equal(decode(bad, s), false);
  assert.deepEqual(s, initial);
}
assert.equal(decode(new DataView(new ArrayBuffer(2)), s), false);
assert.equal(encode(v, { ...plane, position: { x: NaN, y: 0, z: 1 } }, 0), false);

const motion = new MotionTrack(), dest = new Object3D();
const shot = (t) => ({ ...frame(), x: t * 0.2, vx: 200, stamp: t });
assert.equal(motion.sample(1, dest), false);
motion.push(shot(0), 1000);
motion.push({ ...shot(100), qy: 1, qw: 0 }, 1100);
assert.equal(motion.push(shot(50), 1150), false);
assert.ok(motion.sample(1150, dest));
assert.ok(Math.abs(dest.position.x - 10) < 0.0001);
assert.ok(Math.abs(dest.quaternion.y - Math.SQRT1_2) < 0.0001);
assert.ok(motion.sample(1800, dest));
assert.equal(dest.position.x, 50); // predictions stop at 150 ms
assert.equal(motion.sample(3100, dest), false);
motion.push({ ...shot(200), flags: FLAGS.reset | FLAGS.paused, x: 10000 }, 1200);
assert.ok(motion.sample(1300, dest));
assert.equal(dest.position.x, 10000);
assert.ok(motion.sample(1900, dest));
assert.equal(dest.position.x, 10000);
motion.reset();
motion.push(shot(0xfffffff0), 10);
assert.ok(motion.push(shot(48), 74));
motion.reset();
let maxErr = 0;
for (let t = 0; t < 5000; t += 1000 / 60) {
  const i = Math.round(t * 60 / 1000);
  if (i % 4 === 0) {
    const packet = shot(Math.round(t));
    motion.push(packet, t + (i % 3) * 5);
    packet.x = 99999; // the decoder reuses its one scratch frame
  }
  assert.ok(motion.sample(t, dest));
  if (t > 200) maxErr = Math.max(maxErr, Math.abs(dest.position.x - (t - 100) * 0.2));
}
assert.ok(maxErr < 2, 'constant-velocity error ' + maxErr);
console.log('PASS online protocol, room identifiers, invalid frames, interpolation, reset and stale peers');

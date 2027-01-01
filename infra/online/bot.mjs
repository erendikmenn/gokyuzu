// A player the server flies: round a circle, for a room that is short of people. It is a record like everybody's (protocol.js), 60 times a
// second, and nothing else: it aims at nobody and fires nothing. Whoever asked for it says where the ground lets it fly (runtime.js).
import { FLAG, RECORD, SEND_HZ, writeState } from '../../src/online/protocol.js';

const SPEED = { uh60: 65, a320neo: 140, b737: 140 }, FAST = 210;      // m/s
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

/** m: { x, z, y, radius } as asked → what it flies, or null. */
export function botPath(m, aircraft, { reach, roof }) {
  const x = num(m.x, -reach, reach), z = num(m.z, -reach, reach), y = num(m.y, 30, roof - 200), radius = num(m.radius, 400, 12000);
  return x === null || z === null || y === null || radius === null ? null : { x, z, y, radius, speed: SPEED[aircraft] || FAST };
}
/** The records due at t (ms), at most `most` of them. */
export function botRecords(bot, slot, t, most) {
  const out = [], every = 1000 / SEND_HZ, { x, z, y, radius, speed } = bot.path, w = speed / radius, place = slot * Math.PI / 4;      // (two on one circle are never at one place)
  if (!(t - bot.due < 200)) bot.due = t;      // (the first one, or nobody was there to see it)
  for (; bot.due <= t && out.length < most; bot.due += every) {
    const s = bot.due / 1000, a = (place + w * s) % (2 * Math.PI), yaw = (Math.PI - a) / 2, bank = -Math.atan(speed * w / 9.81) / 2, r = new Uint8Array(RECORD);
    writeState(new DataView(r.buffer), 0, {
      slot, epoch: bot.epoch, count: bot.count++ & 255, flags: FLAG.nav | FLAG.strobe, t: s % 400000,
      pos: { x: x + radius * Math.cos(a), y, z: z + radius * Math.sin(a) }, vel: { x: -speed * Math.sin(a), y: 0, z: speed * Math.cos(a) },
      quat: { x: Math.sin(yaw) * Math.sin(bank), y: Math.sin(yaw) * Math.cos(bank), z: Math.cos(yaw) * Math.sin(bank), w: Math.cos(yaw) * Math.cos(bank) }, gear: 0, burner: 0, throttle: 0.7, rotor: 1,
    });
    out.push(r);
  }
  return out;
}

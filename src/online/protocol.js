// The online room's messages: one module for both sides, like src/net/names.js (the page, and infra/online/ on the server).
//
// Everything that happens now and then (coming, going, names, choices) is a JSON text message. Where an aircraft is goes
// 60 times a second as a fixed binary record of RECORD bytes, little endian:
//   client → server   [ STATE, record ]
//   server → client   [ STATES, count, record × count ]      the records that came in since the last tick, one per player
// Its last byte counts the records up, so that the others can tell how many never came.
//   both ways         [ PING, u32 ]                           the server sends it back as it is
// A record's place is in centimetres of the map's own frame (every player of a room flies on the same map), its time in
// tenths of a millisecond of the sender's flight clock: at 250 m/s one whole millisecond would already be 25 cm.
export const VERSION = 3;
export const MAX_PLAYERS = 8;
export const SEND_HZ = 60;
export const HOLD_MS = 30000;          // a lost connection's place is kept this long
export const GHOST_NEAR = 1200; // m
export const MODES = ['unarmed', 'armed', 'ghost'];
export const ROOM_MAPS = ['sf', 'ist', 'tr'];   // (World's grid belongs to each flight: two players' x and z cannot be compared there)
export const AIRCRAFT = ['a320neo', 'b737', 'f16', 'f22', 'uh60', 'nf5', 'kaan', 'f35', 'f4'];   // = src/sim/schema.js AIRCRAFT_IDS
export const ROOM_RE = /^[A-Za-z0-9_-]{22}$/;    // 128 random bits
export const PASS_MIN = 6, PASS_MAX = 24;    // a room's password, letters of it
export const TEAMS = ['blue', 'red'];     // a player's team, where the room has teams
export const GROUND = { n: 30, unit: 25 };     // the ground round the owner, for the bots: n × n squares, the highest place of each in a byte, in units of so many metres
export const PATH = '/online';
export const LINES_MS = 2000;          // the server tells everybody how long each player's line takes, there and back ({ type: 'lines', ms: [by slot] })
export const REPORT_MS = 10000;        // what a page measured goes to the server this often ({ type: 'report', … }: REPORT)
/** What a report may hold, and the most each number can be. */
export const REPORT = {
  rtt50: 60000, rtt95: 60000, rttMax: 60000, jitter: 60000,       // ms
  behind50: 10000, behind95: 10000, uneven95: 10000, guess95: 10000,   // ms: the others' aircraft as drawn (behind: an estimate, below 0 when ahead)
  off50: 1e6, off95: 1e6,                                          // m: what each new record put right in the picture
  weak: 1000, lost: 1000, cuts: 1000, missing: 100,                // times somebody stood still on the screen or went, own line down, % of the others' records that never came (by their count)
  secs: 86400,                                                     // s this report is about
  fps: 1000, frame95: 60000, frameMax: 60000, slow: 100000, hidden: 100, paced: 100,   // frames a second, ms, frames over 50 ms, % of the time at the back, and drawn slowly on purpose (not in fps)
  others: 8, near: 1e7, inKB: 1e6, outKB: 1e6,
};

export const STATE = 1, STATES = 2, PING = 3;
export const RECORD = 37;
export const FLAG = { ground: 1, crashed: 2, away: 4, nav: 8, strobe: 16, landing: 32 };

/** Can an aircraft be found by radar, on the map or by a lock? A ghost never: every such list must ask here. */
export const isTarget = (player) => player.mode !== 'ghost';

const clamp = (v, lo, hi) => (v > lo ? (v < hi ? v : hi) : lo);   // (NaN → lo)
const i16 = (v) => Math.round(clamp(v, -32767, 32767));
const LIM = 2147483647;

/** s: { slot, epoch, flags, t (s), pos, vel, quat, gear, burner, throttle, rotor } */
export function writeState(view, at, s) {
  view.setUint8(at, s.slot); view.setUint8(at + 1, s.epoch & 255); view.setUint8(at + 2, s.flags);
  view.setUint8(at + 3, Math.round(clamp(s.gear, 0, 1) * 255));
  view.setUint32(at + 4, Math.round(s.t * 1e4) >>> 0, true);
  view.setInt32(at + 8, Math.round(clamp(s.pos.x * 100, -LIM, LIM)), true);
  view.setInt32(at + 12, Math.round(clamp(s.pos.y * 100, -LIM, LIM)), true);
  view.setInt32(at + 16, Math.round(clamp(s.pos.z * 100, -LIM, LIM)), true);
  view.setInt16(at + 20, i16(s.vel.x * 32), true); view.setInt16(at + 22, i16(s.vel.y * 32), true); view.setInt16(at + 24, i16(s.vel.z * 32), true);
  view.setInt16(at + 26, i16(s.quat.x * 32767), true); view.setInt16(at + 28, i16(s.quat.y * 32767), true);
  view.setInt16(at + 30, i16(s.quat.z * 32767), true); view.setInt16(at + 32, i16(s.quat.w * 32767), true);
  view.setUint8(at + 34, Math.round(clamp(s.burner, 0, 1) * 15) << 4 | Math.round(clamp(s.throttle, 0, 1) * 15));
  view.setUint8(at + 35, Math.round(clamp(s.rotor, 0, 1.2) * 200));
  view.setUint8(at + 36, s.count & 255);
}

export function readState(view, at) {
  const power = view.getUint8(at + 34);
  const q = { x: view.getInt16(at + 26, true), y: view.getInt16(at + 28, true), z: view.getInt16(at + 30, true), w: view.getInt16(at + 32, true) };
  const n = Math.hypot(q.x, q.y, q.z, q.w);
  if (n > 0) { q.x /= n; q.y /= n; q.z /= n; q.w /= n; } else q.w = 1;
  return {
    slot: view.getUint8(at), epoch: view.getUint8(at + 1), flags: view.getUint8(at + 2), gear: view.getUint8(at + 3) / 255,
    t: view.getUint32(at + 4, true) / 1e4,
    pos: { x: view.getInt32(at + 8, true) / 100, y: view.getInt32(at + 12, true) / 100, z: view.getInt32(at + 16, true) / 100 },
    vel: { x: view.getInt16(at + 20, true) / 32, y: view.getInt16(at + 22, true) / 32, z: view.getInt16(at + 24, true) / 32 },
    quat: q,
    burner: (power >> 4) / 15, throttle: (power & 15) / 15, rotor: view.getUint8(at + 35) / 200, count: view.getUint8(at + 36),
  };
}

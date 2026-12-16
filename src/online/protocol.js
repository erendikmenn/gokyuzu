// The browser, the Worker and the Node adapter share this wire format. Only the
// version and an opaque room key go in the WebSocket subprotocol. No account,
// nickname, URL, text message or link travels between players.
export const MAX_PLAYERS = 8;
export const CAP = { free: MAX_PLAYERS, tag: 2 };
export const PILOTS = ['Kuzey', 'Mercan', 'Atlas', 'Nil', 'Ege', 'Tuna', 'Deniz', 'Yağmur'];
export const SIGNALS = ['Hazırım', 'Beni izle', 'Bekle', 'Yanındayım', 'İnişe geçiyorum', 'Tebrikler!'];
export const PLANES = ['f16', 'f22', 'a320neo', 'b737', 'nf5', 'uh60', 'kaan', 'f35'];
export const MAP_IDS = ['ist', 'sf', 'tr'];
export const supportsNight = (map) => map === 'ist' || map === 'tr';
export const TAG_PLANES = ['f16', 'f22', 'nf5', 'kaan', 'f35'];
export const HZ = 15;
export const TAG_ARC = 14;
export const FRAME_BYTES = 36;
export const FLAGS = { ground: 1, paused: 2, crashed: 4, reset: 8, light: 16, smoke: 32 };
export const ENDPOINT = '/mp/v1';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /^[A-HJ-NP-Z2-9]{10}$/;
const START = /^[A-Z0-9-]{2,48}$/;
// Identify the coordinate frame from the local map's spawn namespace. The
// lobby separately checks exact membership against the loaded map data.
const SF = /^(?:AIR-|KSFO-|KNGZ-|KOAK-)/;
const IST = /^(?:IST-|LTFM-|LTFJ-|LTBA-)/;
const TR = /^TR-(?:(?:AIR|FINAL)-(IST|ANK|IZM)|(LTFM|LTFJ|LTBA|LTAC|LTBJ|LTBL)-[0-3][0-9][LCR]?)$/;
const CITY = { LTFM: 'IST', LTFJ: 'IST', LTBA: 'IST', LTAC: 'ANK', LTBJ: 'IZM', LTBL: 'IZM' };
export const DESTINATIONS = ['IST', 'ANK', 'IZM'];
export function regionalCity(spawn) {
  const match = TR.exec(spawn);
  return match ? match[1] || CITY[match[2]] : '';
}
export const roomCode = () => {
  let code = '';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  for (const byte of bytes) code += ALPHABET[byte & 31];
  return code;
};
export const parseCode = (raw) => {
  if (typeof raw !== 'string' || raw.length > 32 || !/^[A-Za-z2-9 -]+$/.test(raw)) return '';
  const code = raw.replace(/[- ]/g, '').toUpperCase();
  return CODE.test(code) ? code : '';
};
export const displayCode = (code) => code.slice(0, 5) + '-' + code.slice(5);
export const subprotocol = (code) => 'gk1.' + code;
export const protocolCode = (raw) => {
  const code = typeof raw === 'string' && raw.startsWith('gk1.') && raw.slice(4);
  return code && CODE.test(code) ? code : '';
};
export const validId = (id) => Number.isInteger(id) && id >= 0 && id < MAX_PLAYERS;
export const validSignal = (id) => Number.isInteger(id) && id >= 0 && id < SIGNALS.length;
export const validTicket = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
export const validPlane = (plane, mode) => (mode === 'tag' ? TAG_PLANES : PLANES).includes(plane);

/** Allow a host to choose a known map / spawn *identifier*, never input a URL
 * or a position. The joining client must also find the id in its local map. */
export function settings(o) {
  if (!o || !MAP_IDS.includes(o.map) || !['free', 'tag'].includes(o.mode)
      || typeof o.spawn !== 'string' || !START.test(o.spawn) || typeof o.night !== 'boolean') return null;
  if ((o.night && !supportsNight(o.map)) || (o.map === 'ist' && !IST.test(o.spawn)) ||
      (o.map === 'sf' && !SF.test(o.spawn))) return null;
  const city = o.map === 'tr' && regionalCity(o.spawn);
  if (o.map === 'tr' && !city) return null;
  const result = { map: o.map, spawn: o.spawn, mode: o.mode, night: o.night };
  if (o.destination !== undefined) {
    if (!city || o.mode !== 'free' || o.spawn.startsWith('TR-FINAL-') ||
        !DESTINATIONS.includes(o.destination) || city === o.destination) return null;
    result.destination = o.destination;
  }
  return result;
}

export function control(raw, max = 1024) {
  if (typeof raw !== 'string' || !raw.length || raw.length > max) return null;
  let o;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o.t !== 'string' || o.t.length > 16) return null;
  return o;
}

// Wire bytes in little-endian order
// [op=1, seat, flags, gear:7 + display paint:1, u32 time] [3 f32 metres] [4 i16 quaternion]
// [3 i16 m/s × 32] [u16 AGL]. Server stamps seat and time on validation.
// While display smoke is active the gear uses 6 bits, leaving one for red.
// No scene objects or animation logs are serialized. Each browser reuses
// one DataView on its send path and a small fixed ring on its render path.
export function frame() {
  return { id: 0, flags: 0, gear: 0, display: false, red: false, stamp: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1,
    vx: 0, vy: 0, vz: 0, agl: 0, at: 0 };
}

const limit = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export function encode(view, flight, flags, display = false, red = false) {
  const p = flight.position, q = flight.quaternion, v = flight.velocity;
  if (!Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z + q.x + q.y + q.z + q.w)) return false;
  view.setUint8(0, 1);
  view.setUint8(1, 0);
  view.setUint8(2, flags | (flight.onGround ? FLAGS.ground : 0) | (flight.crashed ? FLAGS.crashed : 0));
  const gear = limit(flight.visual?.gear ?? 0, 0, 1);
  const packed = flags & FLAGS.smoke ? (Math.round(gear * 63) << 2) | (red ? 2 : 0) : Math.round(gear * 127) << 1;
  view.setUint8(3, packed | (display ? 1 : 0));
  view.setUint32(4, 0, true);
  view.setFloat32(8, p.x, true);
  view.setFloat32(12, p.y, true);
  view.setFloat32(16, p.z, true);
  view.setInt16(20, Math.round(q.x * 32767), true);
  view.setInt16(22, Math.round(q.y * 32767), true);
  view.setInt16(24, Math.round(q.z * 32767), true);
  view.setInt16(26, Math.round(q.w * 32767), true);
  view.setInt16(28, Math.round(limit(v.x, -1000, 1000) * 32), true);
  view.setInt16(30, Math.round(limit(v.y, -1000, 1000) * 32), true);
  view.setInt16(32, Math.round(limit(v.z, -1000, 1000) * 32), true);
  view.setUint16(34, Math.round(limit(flight.agl || 0, 0, 65000)), true);
  return true;
}

export function decode(view, dest) {
  if (!view || view.byteLength !== FRAME_BYTES || view.getUint8(0) !== 1) return false;
  const id = view.getUint8(1), flags = view.getUint8(2);
  if (!validId(id) || flags & ~63) return false;
  const x = view.getFloat32(8, true), y = view.getFloat32(12, true), z = view.getFloat32(16, true);
  // Negative predicates would accept NaN. Reject a partial/invalid pose before
  // writing any field, so the last good pose survives a damaged frame.
  if (!(Math.abs(x) <= 650000 && y >= -300 && y <= 50000 && Math.abs(z) <= 650000)) return false;
  const a = view.getInt16(20, true), b = view.getInt16(22, true);
  const c = view.getInt16(24, true), d = view.getInt16(26, true);
  const n = Math.sqrt(a * a + b * b + c * c + d * d);
  if (Math.abs(n - 32767) > 3) return false;
  const vx = view.getInt16(28, true) / 32, vy = view.getInt16(30, true) / 32, vz = view.getInt16(32, true) / 32;
  if (vx * vx + vy * vy + vz * vz > 1000 * 1000) return false;
  dest.id = id;
  dest.flags = flags;
  const packed = view.getUint8(3);
  dest.gear = flags & FLAGS.smoke ? (packed >> 2) / 63 : (packed >> 1) / 127;
  dest.display = !!(packed & 1);
  dest.red = !!(flags & FLAGS.smoke && packed & 2);
  dest.stamp = view.getUint32(4, true);
  dest.x = x; dest.y = y; dest.z = z;
  dest.qx = a / n; dest.qy = b / n; dest.qz = c / n; dest.qw = d / n;
  dest.vx = vx; dest.vy = vy; dest.vz = vz;
  dest.agl = view.getUint16(34, true);
  return true;
}

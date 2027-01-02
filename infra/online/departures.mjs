// One departure strip per room. The owner supplies its geometry from the
// active map, like the elevation grid. Human clients only use a local spawn ID.
import { FLAG, readState } from '../../src/online/protocol.js';
import { RETURN_MS, PROTECTION_MS } from '../../src/online/armament.js';
import { takeoff } from './bot.mjs';

export function strip(m, limits) {
  const { id, x, y, z, heading } = m;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) ||
      ![x, y, z, heading].every(Number.isFinite) || Math.max(Math.abs(x), Math.abs(z)) > limits.reach ||
      y < limits.floor || y > 6500 || Math.abs(heading) > 7) return null;
  return { id, x, y, z, heading };
}
export const concealed = p => !p.life.hp || !!p.life.until;
export const protectedLife = p => concealed(p) || !!p.life.rolling;

export function down(room, p, t) {
  p.life.hp = 0;
  p.life.back = t + RETURN_MS;
  p.life.rolling = false;
  p.life.until = 0;
  p.mark = null;
  p.pending = [];
  if (p.bot) p.bot.on = null;
  for (const other of room.places) if (other?.mark === p.slot) other.mark = null;
  room.dirty = true;
  if (room.strip && (p.bot || p.departures)) (room.line ??= []).push(p);
}

function occupying(p, strip, t) {
  if (!p || !p.life.hp || (!p.bot && !p.conn)) return false;
  if (p.life.rolling) return true;
  if (!p.last || !(p.last[2] & FLAG.ground) || (!p.bot && t - p.at > 3000)) return false;
  const { pos } = readState(new DataView(p.last.buffer), 0);
  const dx = pos.x - strip.x, dz = pos.z - strip.z;
  const cos = Math.cos(strip.heading), sin = Math.sin(strip.heading);
  const along = dx * sin - dz * cos;
  return along > -100 && along < 4200 && Math.abs(dx * cos + dz * sin) < 55;
}

export function departures(room, t, message) {
  for (const p of room.places) {
    if (!p) continue;
    const s = p.life;
    // Release a lost reservation, never leave two pilots assigned.
    if (s.rolling && !p.bot && (!p.conn || t - (p.last ? p.at : p.epochAt) > 12000)) {
      down(room, p, t);
      continue;
    }
    if (s.rolling && p.last && !(p.last[2] & (FLAG.ground | FLAG.away | FLAG.crashed))) {
      s.rolling = false;
      s.until = t + PROTECTION_MS;
      room.dirty = true;
    }
    if (s.until && t >= s.until) { s.until = 0; room.dirty = true; }
    if (!s.back || t < s.back || room.line?.includes(p)) continue;
    // A legacy room or pilot without the runway protocol.
    s.back = 0; s.hp = 100;
    message(room, { kind: 'return', to: p.slot });
  }
  if (!room.line?.length) return;
  const length = room.line.length;
  room.line = room.line.filter(p => room.places[p.slot] === p && !p.life.hp);
  if (length !== room.line.length) room.dirty = true;
  const i = room.line.findIndex(p => p.bot || p.conn);
  if (i < 0 || t < room.line[i].life.back || room.places.some(p => occupying(p, room.strip, t))) return;
  const [p] = room.line.splice(i, 1);
  Object.assign(p.life, { hp: 100, back: 0, rolling: true, until: 0 });
  p.last = null; p.pending = []; p.epochAt = t;
  if (p.bot) takeoff(p.bot, room.strip, t);
  message(room, { kind: 'return', to: p.slot, runway: room.strip.id });
  room.dirty = true;
}

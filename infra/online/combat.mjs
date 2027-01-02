// Room combat. Times are the room clock in ms. There is at most one
// missile per slot. Only the server can award damage, a kill or a return.
import { FLAG, readState } from '../../src/online/protocol.js';
import { GUN, MISSILE, FLARE, GUN_MS, RELOAD_MS, GUN_RANGE, LOCK_RANGE, LOCK_COS, TRACK_COS, armed, fighter, opponent } from '../../src/online/armament.js';
import { departures, down, protectedLife } from './departures.mjs';
import { floorAt } from './bot.mjs';

const busy = FLAG.ground | FLAG.away | FLAG.crashed;
const ready = (p, t) => armed(p) && p.last && !protectedLife(p) && !(p.last[2] & busy) && (p.bot || (p.conn && t - p.at < 500));
const pose = (p) => readState(new DataView(p.last.buffer), 0);
const nose = ({ x, y, z, w }) => ({ x: -2 * (x * z + w * y), y: 2 * (w * x - y * z), z: 2 * (x * x + y * y) - 1 });
const at = (p, d, n) => ({ x: p.x + d.x * n, y: p.y + d.y * n, z: p.z + d.z * n });
const point = (p) => [Math.round(p.x), Math.round(p.y), Math.round(p.z)];
const towards = (a, b) => ({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });
const size = (d) => Math.hypot(d.x, d.y, d.z);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

export function armour() {
  return { hp: 100, back: 0, shot: null, gun: 0, missile: 0, flare: 0, shield: 0, score: 0 };
}

// The bot grid stores a conservative terrain height with a 450 m flight
// margin. Use only the terrain itself, and only inside a surveyed square.
function blocked(room, p) {
  for (const g of room.ground) {
    if (Math.abs(g.x - p.x) < g.half && Math.abs(g.z - p.z) < g.half) return p.y < floorAt(room.ground, p.x, p.z) - 450;
  }
  return p.y < 0;
}
function message(room, event) {
  const text = JSON.stringify({ type: 'combat', ...event });
  for (const p of room.places) if (p?.conn && p.combat && (event.kind !== 'flight' || p.conn.waiting() < 65536)) p.conn.send(text);
}
function hit(room, p, o, t, damage) {
  const life = o.life, tracking = p.mark === o.slot && p.marked === o.token;
  life.hp = Math.max(0, life.hp - damage);
  if (!life.hp) {
    down(room, o, t);
    p.life.score++;
  }
  message(room, { kind: 'hit', from: p.slot, to: o.slot, hp: life.hp, weapon: damage === 60 ? 'missile' : 'gun',
    tracked: tracking ? Math.max(0, Math.floor((t - p.markAt) / 1000)) : null, score: p.life.score });
}
function choose(room, p, pos, dir, t, gun, slot) {
  let best = Infinity, target = null;
  for (const o of room.places) {
    if ((slot != null && o?.slot !== slot) || !opponent(p, o) || !ready(o, t) || (p.bot && o.bot)) continue;
    const delta = towards(pos, pose(o).pos), range = size(delta), along = dot(delta, dir);
    if (range < 3 || along <= 0 || range > (gun ? GUN_RANGE : LOCK_RANGE)) continue;
    if (gun) {
      if (range * range - along * along > (12 + 0.012 * range) ** 2) continue;
    } else if (along < (slot === p.mark && p.marked === o.token ? TRACK_COS : LOCK_COS) * range) continue;
    if (!gun && o.slot === p.mark && p.marked === o.token) return o;
    if (range < best) { best = range; target = o; }
  }
  return target;
}

export function press(room, p, key, t, slot) {
  if (!ready(p, t)) return;
  const s = p.life;
  if (key === FLARE) {
    if (t < s.flare) return;
    s.flare = t + 1800; s.shield = t + 900;
    message(room, { kind: 'flare', from: p.slot });
    return;
  }
  const gun = key === GUN;
  if (gun ? t < s.gun : key !== MISSILE || t < s.missile || s.shot) return;
  const { pos, quat } = pose(p), dir = nose(quat), o = choose(room, p, pos, dir, t, gun, slot);
  if (gun) {
    s.gun = t + (p.bot ? 650 : GUN_MS);
    if (p.bot && !o) {
      // Show near misses during pursuit. They do no damage.
      const prey = room.places[p.bot.on];
      if (!opponent(p, prey) || !ready(prey, t) || prey.bot) return;
      const delta = towards(pos, pose(prey).pos), range = size(delta);
      if (range > GUN_RANGE || dot(delta, dir) < 0.985 * range) return;
    }
    const target = o && pose(o).pos;
    let distance = target ? size(towards(pos, target)) : GUN_RANGE, struck = target && !blocked(room, target);
    for (let d = 0; d <= distance; d += 80) {
      if (blocked(room, at(pos, dir, d))) { distance = d; struck = false; break; }
    }
    message(room, { kind: 'gun', from: p.slot, end: point(at(pos, dir, distance)) });
    if (struck) hit(room, p, o, t, p.bot ? 5 : 12);
  } else if (o) {
    s.missile = t + RELOAD_MS;
    s.shot = { pos, target: o.token, slot: o.slot, until: t + 8500, time: t, next: t, jump: o.epochAt };
    message(room, { kind: 'launch', from: p.slot, to: o.slot, pos: point(pos) });
  } else p.conn?.send('{"type":"combat","kind":"no-lock"}');
}

function move(room, p, m, t) {
  const o = room.places[m.slot];
  if (t >= m.until || !ready(p, t) || !opponent(p, o) || o.token !== m.target || !ready(o, t) ||
      o.epochAt !== m.jump || t < o.life.shield) return false;
  const target = pose(o).pos, delta = towards(m.pos, target), distance = size(delta);
  const step = Math.min(100, t - m.time) * 0.85;
  m.time = t;
  m.pos = at(m.pos, delta, Math.min(1, step / Math.max(0.01, distance)));
  if (blocked(room, m.pos)) return false;
  if (distance <= step + 12) { hit(room, p, o, t, 60); return false; }
  if (t >= m.next) {
    m.next = t + 80;
    message(room, { kind: 'flight', from: p.slot, pos: point(m.pos) });
  }
  return true;
}
export function fight(room, t) {
  departures(room, t, message);
  for (const p of room.places) {
    if (!p) continue;
    const s = p.life;
    if (s.shot && !move(room, p, s.shot, t)) {
      s.shot = null;
      message(room, { kind: 'end', from: p.slot });
    }
    if (p.bot && fighter(p) && t >= s.gun && p.bot.on !== null) press(room, p, GUN, t);
  }
}

// Players the server flies. Each has a character of its own (how bold, how hard it turns, how high it likes to be) and looks around three
// times a second: it goes after an opponent, gets away from whoever is behind it, helps a team mate who has somebody behind them, flies
// beside one, or goes from place to place. What comes out is a record like everybody's (protocol.js), 60 times a second. It aims at nobody
// and fires nothing: "going after" is flying, and the mark that shows it is the players' own sign (room.mjs).
//
//   bot = createBot({ aircraft, home, place, random })        place: 0 to 7, one's own on the circle; home: { x, z, y, radius } (botHome): a circle that is clear of the ground
//   botRecords(bot, slot, t, most, sky)                the records due at t (ms), at most `most`
//       sky = { ground: [groundOf(…), newest first], teams, all: [{ slot, team, bot, on, found, x, y, z, vx, vy, vz }] }     found: may be gone after
//   bot.on                                             the slot of whom it goes after, or null
//
// The server knows no terrain. The owner's page measures it (src/online/ground.js) and sends the highest ground of each square round it;
// until that is there, and it is high enough for it, a bot keeps to its circle.
import { FLAG, GROUND, RECORD, SEND_HZ, writeState } from '../../src/online/protocol.js';

const G = 9.81, DT = 1 / SEND_HZ, CLEAR = 450;      // m over the highest ground: a building further off may not be known
export const FAR = 2.2;                              // of the measured square's half: further off than this it starts anew near the middle
const SLOPE = 0.25;                                 // how steep the lowest height a bot may fly at rises at most: always less than it can climb
const JET = { slow: 150, fast: 320, g: 7, roll: 3.2, climb: 0.7, roof: 11000 };
const KIND = { f4: { ...JET, g: 6, roll: 2.4 }, nf5: { ...JET, g: 6, fast: 290 }, uh60: { slow: 35, fast: 75, g: 1.7, roll: 0.9, climb: 0.42, roof: 3500, calm: true } };
KIND.a320neo = KIND.b737 = { slow: 140, fast: 230, g: 1.5, roll: 0.3, climb: 0.42, roof: 10000, calm: true };
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), speedOf = (o) => Math.hypot(o.vx, o.vy, o.vz);

// ---- the ground, as a page has measured it
/** m: { x, z, cell, h } as sent → the lowest heights, or null. */
export function groundOf(m, { reach }) {
  const { n, unit } = GROUND, x = num(m.x, -reach, reach), z = num(m.z, -reach, reach), cell = num(m.cell, 200, 2000);
  if (x === null || z === null || cell === null || typeof m.h !== 'string') return null;
  const h = Buffer.from(m.h, 'base64'); if (h.length !== n * n) return null;
  // a height for each corner: the highest of the squares round it, and never so much lower than another that the way there is too steep
  const k = n + 1, low = new Float32Array(k * k); let most = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const y = h[j * n + i] * unit; most = Math.max(most, y); for (const c of [j * k + i, j * k + i + 1, (j + 1) * k + i, (j + 1) * k + i + 1]) low[c] = Math.max(low[c], y); }
  const from = (c, d, far) => { low[c] = Math.max(low[c], low[d] - SLOPE * far * cell); }, D = Math.SQRT2;
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const c = j * k + i; if (i) from(c, c - 1, 1); if (j) from(c, c - k, 1); if (i && j) from(c, c - k - 1, D); if (j && i < n) from(c, c - k + 1, D); }
  for (let j = k - 1; j >= 0; j--) for (let i = k - 1; i >= 0; i--) { const c = j * k + i; if (i < n) from(c, c + 1, 1); if (j < n) from(c, c + k, 1); if (i < n && j < n) from(c, c + k + 1, D); if (j < n && i) from(c, c + k - 1, D); }
  return { x, z, cell, low, most, half: n * cell / 2 };
}
/** How low a bot may fly over a place: the newest measurement that reaches there, or the highest ground of them all. */
export function floorAt(grounds, x, z) {
  const k = GROUND.n + 1;
  for (const g of grounds) {
    const u = (x - g.x + g.half) / g.cell, v = (z - g.z + g.half) / g.cell; if (!(u >= 0 && v >= 0 && u < GROUND.n && v < GROUND.n)) continue;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, c = j * k + i;
    return (g.low[c] * (1 - a) + g.low[c + 1] * a) * (1 - b) + (g.low[c + k] * (1 - a) + g.low[c + k + 1] * a) * b + CLEAR;
  }
  return Math.max(...grounds.map((g) => g.most)) + CLEAR;
}

/** m: { x, z, y, radius } as asked → the circle, or null. */
export function botHome(m, { reach, roof }) {
  const x = num(m.x, -reach, reach), z = num(m.z, -reach, reach), y = num(m.y, 30, roof - 200), radius = num(m.radius, 400, 12000);
  return x === null || z === null || y === null || radius === null ? null : { x, z, y, radius };
}
export function createBot({ aircraft, home, place = 0, random = Math.random }) {
  const kind = KIND[aircraft] || JET, r = (lo, hi) => lo + (hi - lo) * random(), a = (place + r(0, 0.3)) * Math.PI / 4, side = random() < 0.5 ? -1 : 1;
  const s = { kind, home, random, side, on: null, due: NaN, count: 0, epoch: Math.floor(random() * 256), secs: 0,
    bold: random(), g: kind.calm ? kind.g : kind.g * r(0.65, 1), likes: r(-250, 900), pace: r(0.25, 0.75), gap: r(260, 620), patience: r(11, 24), rest: 0, sway: r(0, 7), escort: random() < 0.4,
    x: home.x + home.radius * Math.cos(a), y: home.y, z: home.z + home.radius * Math.sin(a), dx: -Math.sin(a), dy: 0, dz: Math.cos(a), v: 0, bank: 0, rolling: 0, lift: G, show: 0,
    does: null, free: false, past: null, look: 0, till: 0, goal: null, speed: 0, hard: 0.5 };
  s.v = s.speed = kind.slow + (kind.fast - kind.slow) * s.pace;
  return s;
}
/** The person nearest to it who can be found: what the bots do should be where somebody sees it. */
const nearest = (s, sky) => sky.all.filter((o) => !o.bot && o.found).sort((a, b) => flat(a, s) - flat(b, s))[0];
/** The height it likes to be at: about that of the people who fly here, each bot its own way off it. */
function level(s, sky) {
  const near = nearest(s, sky), low = floorAt(sky.ground, s.x, s.z);
  return Math.min(s.kind.roof - 300, near ? Math.max(low + 150, near.y + s.likes) : low + 600 + s.likes);
}
const r = (s, lo, hi) => lo + (hi - lo) * s.random();
const where = (o, secs = 0) => ({ x: o.x + o.vx * secs, y: o.y + o.vy * secs, z: o.z + o.vz * secs });
/** Has `t` got `o` before its nose, and comes from behind it? */
function behind(t, o, far) {
  const d = away(t, o), vt = speedOf(t), vo = speedOf(o); if (d > far || d < 1 || vt < 60 || vo < 20) return false;
  const x = (o.x - t.x) / d, y = (o.y - t.y) / d, z = (o.z - t.z) / d;
  return (x * t.vx + y * t.vy + z * t.vz) / vt > 0.93 && (x * o.vx + y * o.vy + z * o.vz) / vo > 0.25;
}

// ---- what to do
function start(s, does, secs, more) { s.does = does; s.till = s.secs + secs; s.on = null; Object.assign(s, { flip: 0, out: false, hard: 1 }, more); }
function flee(s, sky, from) {
  const high = s.y - level(s, sky), ways = ['turn', 'weave', high > 700 ? 'dive' : 'climb', ...(s.bold < 0.6 ? ['dive', 'dive'] : ['turn'])], way = ways[Math.floor(s.random() * ways.length)];
  const right = (from.x - s.x) * -s.dz + (from.z - s.z) * s.dx > 0 ? 1 : -1;      // (into them: whoever is behind has to turn harder)
  start(s, 'flee', r(s, 5, 10), { way, turn: way === 'dive' ? -right : right, from: from.slot });
}
function wander(s, sky, me) {
  const g = sky.ground[0], people = sky.all.filter((o) => !o.bot && o.found && flat(o, g) < g.half * 0.6), near = people.length && s.random() < 0.75 ? people[Math.floor(s.random() * people.length)] : null;
  const a = r(s, 0, 2 * Math.PI), d = near ? r(s, 800, 5000) : g.half * 0.75 * Math.sqrt(s.random()), c = near || g, x = c.x + d * Math.cos(a), z = c.z + d * Math.sin(a);
  start(s, 'wander', 90, { to: { x, z, y: Math.min(s.kind.roof - 300, Math.max(floorAt(sky.ground, x, z) + 50, level(s, sky) + r(s, -400, 700))) }, hard: r(s, 0.3, 0.7), speed: s.kind.slow + (s.kind.fast - s.kind.slow) * clamp(s.pace + r(s, -0.25, 0.25), 0, 1), weave: s.random() < 0.3 ? r(s, 200, 700) : 0 });
  if (!s.kind.calm && !s.show && s.random() < 0.25) s.show = 2 * Math.PI * s.side;      // (a roll, for the joy of it)
}
function think(s, sky, me) {
  const others = sky.all.filter((o) => o.slot !== me.slot), foe = (o) => o.found && !(sky.teams && o.team === me.team), foes = others.filter(foe), mates = sky.teams ? others.filter((o) => o.team === me.team) : [];
  const free = (x) => sky.all.filter((b) => b.bot && b.slot !== me.slot && b.on === x.slot).length < 2;      // (never more than two after the same player)
  const g = sky.ground[0], left = s.till - s.secs, inside = (o) => flat(o, g) < g.half * 0.8;
  if (flat(s, g) > g.half * (s.kind.calm ? 0.65 : 0.85)) { if (s.does !== 'back') start(s, 'back', 60, { speed: s.kind.fast * 0.85, hard: 0.7 }); return; }
  if (s.does === 'back' && flat(s, g) > g.half * 0.55) return;
  const person = nearest(s, sky);      // (left behind by those who fly here: after them first)
  if (person && inside(person) && flat(person, s) > (s.does === 'join' ? 4000 : 7500)) { if (s.does !== 'join') start(s, 'join', 90, { speed: s.kind.fast * r(s, 1.15, 1.35), hard: 0.6, wide: r(s, -900, 900) }); return; }
  if (s.kind.calm) { if (s.does !== 'wander' || left <= 0 || flat(s, s.to) < 1200) wander(s, sky, me); return; }
  // somebody behind: the careful see it from further away
  const on = foes.filter((o) => behind(o, me, 4200 - 1800 * s.bold)).sort((a, b) => away(a, s) - away(b, s))[0];
  if (s.does === 'flee') { if (left > 0) return; if (on && s.random() < 0.75) { flee(s, sky, on); return; } if (on || foes.some((o) => o.slot === s.from)) { const o = on || foes.find((x) => x.slot === s.from); if (s.random() < s.bold && free(o)) { hunt(s, o); return; } } s.does = null; }
  else if (on && s.does !== 'leave') { flee(s, sky, on); return; }
  // a team mate with somebody behind them comes before everything of one's own
  const help = foes.find((o) => inside(o) && o.on !== me.slot && free(o) && mates.some((m) => m.found && behind(o, m, 3000)) && !mates.some((m) => m.bot && m.on === o.slot && m.slot < me.slot));
  if (help && s.on !== help.slot && away(help, s) < 12000 && s.does !== 'leave') { hunt(s, help); return; }
  if (s.does === 'hunt') { const o = foes.find((x) => x.slot === s.on); if (o && inside(o) && left > 0) return; s.rest = s.secs + 6 + r(s, 4, 34) * (1.1 - s.bold); start(s, 'leave', r(s, 5, 9), { turn: s.random() < 0.5 ? -1 : 1, up: s.y > level(s, sky) + 200 ? r(s, -0.5, -0.1) : r(s, 0, 0.4), speed: s.kind.fast * r(s, 0.75, 1), hard: 0.8 }); return; }
  if (s.does === 'leave' && left > 0) return;
  const lead = s.escort && mates.find((m) => !m.bot && m.found && inside(m));
  if (foes.length && s.secs > s.rest && (s.does === null || left <= 0 || s.random() < 0.08 + 0.25 * s.bold)) {
    const o = foes.filter((x) => inside(x) && away(x, s) < (lead ? 5000 : 15000) && free(x)).map((x) => [x, away(x, s) * r(s, 0.6, 1.5) * (x.bot ? 1.5 : 1) ]).sort((a, b) => a[1] - b[1])[0];
    if (o && s.random() < 0.35 + 0.6 * s.bold) { hunt(s, o[0]); return; }
  }
  if (lead) { if (s.does !== 'beside' || s.lead !== lead.slot || left <= 0) { const taken = mates.filter((m) => m.bot && m.slot < me.slot).length; start(s, 'beside', 40, { lead: lead.slot, right: (taken % 2 ? -1 : 1) * (90 + 55 * Math.floor(taken / 2)), back: 70 + 60 * Math.floor(taken / 2), hard: 0.8 }); } return; }
  if (s.does !== 'wander' || left <= 0 || flat(s, s.to) < 1200) wander(s, sky, me);
}
function hunt(s, o) { start(s, 'hunt', s.patience * r(s, 0.7, 1.3), { high: r(s, -60, 60), wide: r(s, 20, 90) * (s.random() < 0.5 ? -1 : 1) }); s.on = o.slot; }

// ---- where to, this moment
function aim(s, sky, me) {
  const { fast, slow } = s.kind, head = Math.hypot(s.dx, s.dz) || 1, hx = s.dx / head, hz = s.dz / head;
  const turned = (a, up, far = 2000) => { const c = Math.cos(a), n = Math.sin(a); s.goal = { x: s.x + (hx * c - hz * n) * far, y: s.y + up * far, z: s.z + (hx * n + hz * c) * far }; };      // (a > 0: to the right)
  if (!s.free) {      // round its circle: until the ground is known, and up from there until it is as high as it may fly anywhere
    const h = s.home, x = s.x - h.x, z = s.z - h.z, d = Math.hypot(x, z) || 1, into = s.v * 1.1 / h.radius / 1.4 + clamp((d - h.radius) / 300, -0.8, 0.8), c = Math.cos(into) / d, n = Math.sin(into) / d;      // (along it, and into it by what the turn takes)
    s.goal = { x: s.x + (-z * c - x * n) * 1000, y: sky.ground.length ? s.y + 300 : h.y, z: s.z + (x * c - z * n) * 1000 }; s.hard = 1; s.speed = Math.min(s.speed, Math.sqrt(h.radius * G * s.kind.g * 0.5)); return;
  }
  if (s.does === 'back') { const g = sky.ground[0]; s.goal = { x: g.x, y: Math.max(s.y, floorAt(sky.ground, s.x, s.z) + 300), z: g.z }; return; }
  const p = s.does === 'join' && nearest(s, sky); if (p) { const q = where(p, Math.min(20, flat(p, s) / s.v)); s.goal = { x: q.x - hz * s.wide, y: level(s, sky), z: q.z + hx * s.wide }; return; }
  if (s.does === 'leave') { turned(s.turn * 0.5, s.up); return; }
  if (s.does === 'flee') {
    if (s.way === 'weave' && s.secs > s.flip) { s.turn = -s.turn; s.flip = s.secs + r(s, 2, 3.6); }
    s.speed = s.way === 'turn' ? (slow + fast) / 2 : fast;
    if (s.way === 'dive') turned(s.turn * 0.35, -0.5); else turned(s.turn * (s.way === 'weave' ? 1.1 : 1.5), s.way === 'climb' ? (s.y > level(s, sky) + 900 ? -0.1 : 0.45) : s.bold * 0.3 - 0.2);
    return;
  }
  const o = (s.does === 'hunt' || s.does === 'beside') && sky.all.find((x) => x.slot === (s.does === 'hunt' ? s.on : s.lead));
  if (o) {
    const vo = speedOf(o), d = away(o, s), ox = vo > 1 ? o.vx / vo : hx, oy = vo > 1 ? o.vy / vo : 0, oz = vo > 1 ? o.vz / vo : hz;
    if (vo < slow * 0.75) {      // too slow to stay behind or beside: past it, out, and in again
      if (d < 600) s.out = true; else if (d > 3200) s.out = false;
      if (s.out) turned(0, 0.06, 2500); else { const q = where(o, 1); s.goal = { x: q.x - hz * 160, y: q.y + 90, z: q.z + hx * 160 }; }
      s.speed = (slow + fast) / 2; return;
    }
    if (s.does === 'beside') {
      const q = where(o), x = q.x - oz * s.right - ox * s.back, z = q.z + ox * s.right - oz * s.back, along = (x - s.x) * ox + (q.y - s.y) * oy + (z - s.z) * oz;
      s.goal = { x: x + o.vx * 3, y: q.y + 15 + o.vy * 3, z: z + o.vz * 3 }; s.speed = clamp(vo + along * 0.25, slow, fast); if (d > 4000) s.goal = where(o, 3); return;
    }
    const tail = ((o.x - s.x) * ox + (o.y - s.y) * oy + (o.z - s.z) * oz) / (d || 1);      // 1: straight behind it
    if (tail > 0.75 && d < 2.5 * s.gap) { s.goal = { x: o.x + o.vx * 1.5 - oz * s.wide, y: o.y + o.vy * 1.5 + s.high, z: o.z + o.vz * 1.5 + ox * s.wide }; s.speed = clamp(vo + (d - s.gap) * 0.15, slow, fast); }
    else if (d > 2500) { s.goal = where(o, Math.min(8, d / s.v) * 0.7); s.speed = fast; }
    else {      // round after it: slower, which turns tighter, and above or below its circle by turns, or both would go round without end
      const nose = ((o.x - s.x) * s.dx + (o.y - s.y) * s.dy + (o.z - s.z) * s.dz) / (d || 1), swing = (1 - Math.max(0, nose)) * 700 * Math.sin(s.secs * 0.45 + s.sway);
      s.goal = { x: o.x - ox * s.gap * 0.5, y: o.y + s.high + swing, z: o.z - oz * s.gap * 0.5 }; s.speed = nose > 0.7 ? clamp(vo * 1.05 + 20, slow, fast) : slow + (fast - slow) * 0.3;
    }
    return;
  }
  if (!s.to) { s.does = null; turned(0, 0); return; }
  const w = s.weave ? Math.sin(s.secs * 0.35) * s.weave * 2 : 0; s.goal = { x: s.to.x - hz * w, y: s.to.y, z: s.to.z + hx * w };
}

// ---- how it flies: a point with speed, lift and bank, each with its limits
function fly(s, sky) {
  const { kind } = s, d = away(s.goal, s) || 1, known = sky.ground.length > 0;
  let gx = (s.goal.x - s.x) / d, gy = (s.goal.y - s.y) / d, gz = (s.goal.z - s.z) / d;
  // clear of who comes too near
  for (const o of sky.all) {
    if (o.slot === s.slot) continue;
    const x = o.x - s.x, y = o.y - s.y, z = o.z - s.z, vx = o.vx - s.dx * s.v, vy = o.vy - s.dy * s.v, vz = o.vz - s.dz * s.v, vv = vx * vx + vy * vy + vz * vz, at = clamp(-(x * vx + y * vy + z * vz) / (vv || 1), 0, 3), mx = x + vx * at, my = y + vy * at, mz = z + vz * at, miss = Math.hypot(mx, my, mz);
    if (miss > 70) continue;
    const most = (1 - miss / 70) * 0.9, up = my > 0 ? -1 : 1, n = miss > 5 ? miss : 1; gx -= mx / n * most; gy += miss > 5 ? -my / n * most : up * most; gz -= mz / n * most;
  }
  // never so steep that the ground is too near before it is level again, and up in time
  let rise = clamp(gy / (Math.hypot(gx, gz) || 1e-3), -0.9, kind.climb), must = -Infinity;
  if (s.y > kind.roof) rise = Math.min(rise, -0.05);
  const room = known ? s.y - floorAt(sky.ground, s.x, s.z) : s.y - s.home.y + 150, curve = 1 - clamp(room, 0, 1e5) * G * s.g * 0.45 / (s.v * s.v);
  if (known) for (const t of [1.5, 3, 6, 10]) must = Math.max(must, (floorAt(sky.ground, s.x + s.dx * s.v * t, s.z + s.dz * s.v * t) - s.y) / (s.v * t));
  rise = Math.max(rise, curve < 0.7 ? -0.9 : -Math.tan(Math.acos(Math.min(1, curve))), Math.min(kind.climb, must + (room < 0 ? 0.1 : 0)));
  // up and to the right of the way it flies; what it takes to climb and to come round (each by itself: together they would carry it over the top), with its weight
  const h = Math.hypot(s.dx, s.dz), rx = -s.dz / h, rz = s.dx / h, ux = -s.dy * s.dx / h, uy = h, uz = -s.dy * s.dz / h;
  let round = Math.atan2(gx * rx + gz * rz, gx * s.dx / h + gz * s.dz / h); if (Math.abs(round) > 2.9) round = s.side * 2.9;      // (straight behind: one way or the other)
  const most = G * Math.max(1.2, 1 + (s.g - 1) * (kind.calm ? 1 : s.hard)), lup = clamp(clamp((Math.atan(rise) - Math.asin(s.dy)) * 1.4, -1.5, 1.5) * s.v + G * h, -G * 0.6, most), left = Math.sqrt(Math.max(0, most * most - lup * lup)), lside = clamp(clamp(round * 1.4, -1.5, 1.5) * s.v * h, -left, left);
  const bank = Math.atan2(lside, Math.max(lup, G * 0.25)), turn = clamp((bank - s.bank) * 3.5, -kind.roll, kind.roll);
  s.rolling += (turn - s.rolling) * DT / 0.16; s.bank += s.rolling * DT;
  const cb = Math.cos(s.bank), sb = Math.sin(s.bank); s.lift += (clamp(lup * cb + lside * sb, -G * 0.6, most) - s.lift) * DT / 0.22;
  const bx = ux * cb + rx * sb, by = uy * cb, bz = uz * cb + rz * sb, k = DT / s.v;
  s.dx += (s.lift * bx - G * ux) * k; s.dy += (s.lift * by - G * uy) * k; s.dz += (s.lift * bz - G * uz) * k;
  const l = Math.hypot(s.dx, s.dy, s.dz); s.dx /= l; s.dy /= l; s.dz /= l;
  s.push = clamp((s.speed - s.v) * 0.5, -9, kind.calm ? 3 : 9); s.v = clamp(s.v + (s.push - 3 * s.dy - 0.05 * (s.lift / G) ** 2) * DT, kind.slow * 0.9, kind.fast * 1.4);
  s.x += s.dx * s.v * DT; s.y += s.dy * s.v * DT; s.z += s.dz * s.v * DT; s.secs += DT;
  if (s.show) { const less = Math.min(Math.abs(s.show), 3 * DT); s.show -= Math.sign(s.show) * less; if (Math.abs(s.show) < 1e-6) s.show = 0; }
}
/** Nose up a little into its lift, banked. */
function attitude(s) {
  const h = Math.hypot(s.dx, s.dz), a = s.bank + s.show, cb = Math.cos(a), sb = Math.sin(a), rx = -s.dz / h, rz = s.dx / h, ux = -s.dy * s.dx / h, uy = h, uz = -s.dy * s.dz / h;
  const X = [rx * cb - ux * sb, -uy * sb, rz * cb - uz * sb], Y = [ux * cb + rx * sb, uy * cb, uz * cb + rz * sb], n = clamp(s.lift / G * 0.022, -0.02, 0.2), cn = Math.cos(n), sn = Math.sin(n), D = [s.dx, s.dy, s.dz];
  const Z = D.map((v, i) => -(v * cn + Y[i] * sn)), U = Y.map((v, i) => v * cn - D[i] * sn), w = X[0] + U[1] + Z[2];
  const q = w > 0 ? [U[2] - Z[1], Z[0] - X[2], X[1] - U[0], 1 + w] : X[0] > U[1] && X[0] > Z[2] ? [1 + X[0] - U[1] - Z[2], U[0] + X[1], Z[0] + X[2], U[2] - Z[1]]
    : U[1] > Z[2] ? [U[0] + X[1], 1 + U[1] - X[0] - Z[2], Z[1] + U[2], Z[0] - X[2]] : [Z[0] + X[2], Z[1] + U[2], 1 + Z[2] - X[0] - U[1], X[1] - U[0]], m = Math.hypot(...q);
  return { x: q[0] / m, y: q[1] / m, z: q[2] / m, w: q[3] / m };
}
/** Everybody is somewhere else by now (the owner flew to another city): there again, as somebody who starts anew. */
function follow(s, sky) {
  const g = sky.ground[0]; if (!g || flat(s, g) < FAR * g.half) return;
  const a = r(s, 0, 2 * Math.PI), d = g.half * 0.35; s.x = g.x + d * Math.cos(a); s.z = g.z + d * Math.sin(a); s.dx = -Math.cos(a); s.dz = -Math.sin(a); s.dy = s.bank = s.rolling = s.show = 0; s.lift = G;
  s.y = Math.min(s.kind.roof, floorAt(sky.ground, s.x, s.z) + 400); s.epoch = (s.epoch + 1) & 255; s.does = s.to = null; s.on = null; s.free = true;
}
export function botRecords(s, slot, t, most, sky) {
  const out = [], me = sky.all.find((o) => o.slot === slot), every = 1000 / SEND_HZ;
  if (s.past && sky.ground[0] && flat(s.past, sky.ground[0]) < s.past.half) sky = { ...sky, ground: [] };      // (that ground is somewhere else: the one where this bot is has not come yet)
  s.slot = slot; if (!(t - s.due < 200)) { if (s.count) s.epoch = (s.epoch + 1) & 255; s.due = t; }      // (the first one, or nobody was there to see it)
  for (; s.due <= t && out.length < most; s.due += every) {
    if (s.roll) climb(s);
    else {
    follow(s, sky);
    s.free ||= sky.ground.length > 0 && s.y >= floorAt(sky.ground, s.x, s.z); if (s.free && s.secs >= s.look) { s.look = s.secs + r(s, 0.25, 0.45); think(s, sky, me); }
    aim(s, sky, me); fly(s, sky);
    }
    Object.assign(me, { x: s.x, y: s.y, z: s.z, vx: s.dx * s.v, vy: s.dy * s.v, vz: s.dz * s.v, on: s.on });
    const rec = new Uint8Array(RECORD);
    writeState(new DataView(rec.buffer), 0, { slot, epoch: s.epoch, count: s.count++ & 255, flags: FLAG.nav | FLAG.strobe | (s.roll?.ground ? FLAG.ground : 0), t: (s.due / 1000) % 400000, pos: s, vel: { x: me.vx, y: me.vy, z: me.vz }, quat: attitude(s),
      gear: s.roll ? clamp((115 - s.v) / 25, 0, 1) : 0, burner: !s.kind.calm && s.push > 4 ? 1 : 0, throttle: clamp(0.5 + s.push / 12 + 0.3 * (s.v / s.kind.fast - 0.5), 0.1, 1), rotor: 1 });
    out.push(rec);
  }
  return out;
}

// Ground roll, rotation and initial climb use the actual strip, not the
// coarse avoidance grid (which includes a 450 m margin above the terrain).
export function takeoff(s, strip, t) {
  Object.assign(s, { x: strip.x, z: strip.z, y: strip.y + 1.8, dx: Math.sin(strip.heading),
    dz: -Math.cos(strip.heading), dy: 0, bank: 0, rolling: 0, lift: 0, v: 0, push: 10,
    show: 0, on: null, goal: null, does: null, free: true, due: t, look: 0,
    epoch: (s.epoch + 1) & 255, roll: { heading: strip.heading, height: strip.y, ground: true } });
}

function climb(s) {
  const r = s.roll;
  s.v = Math.min(210, s.v + 10 * DT);
  r.ground = s.v < 78;
  const angle = clamp((s.v - 78) * .009, 0, .4);
  s.dy = Math.sin(angle);
  s.dx = Math.sin(r.heading) * Math.cos(angle);
  s.dz = -Math.cos(r.heading) * Math.cos(angle);
  s.x += s.dx * s.v * DT; s.z += s.dz * s.v * DT; s.y += s.dy * s.v * DT;
  s.lift = r.ground ? 0 : G; s.secs += DT;
  if (s.y - r.height > 700) { s.roll = null; s.free = false; s.to = null; }
}

// The online rooms (docs/arch/online.md): who is in which room, what may be sent and how often, and the passing on of the
// aircraft's places. No sockets and no timers here: server.mjs hands in connections and calls tick(); tests/online-room.test.mjs
// does the same by hand.
//
//   rooms = createRooms({ now, log, random })       now() in ms, monotonic; log(what, conn, details): 'open' | 'enter' | 'mode' | 'teams' | 'mark' | 'bot' | 'away' | 'idle' | 'report' | 'leave' | 'refused' | 'struck' (put out for what it kept sending)
//   link = rooms.open({ ip, send(data), close(code), waiting(), rtt() })      link.message(data, isBinary)  link.closed()
//   rooms.tick()                            120 times a second: passes on what came in, lets places and rooms run out
//   rooms.forget(id)                        as if this server had been started again (tests)
//   rooms.info(id)                          what an invitation shows before its room is entered, or null
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cleanName } from '../../src/net/names.js';
import { sharedLoad } from '../../src/weapons/carry.js';
import { VERSION, MAX_PLAYERS, HOLD_MS, MODES, ROOM_MAPS, AIRCRAFT, ROOM_RE, TEAMS, STATE, STATES, PING, RECORD, FLAG, GHOST_NEAR, LINES_MS, REPORT_MS, REPORT, PASS_MIN, PASS_MAX, isTarget, readState } from '../../src/online/protocol.js';
import { ACTION, GUN, MISSILE, FLARE, armed } from '../../src/online/armament.js';
import { concealed, protectedLife, strip, down } from './departures.mjs';
import { armour, fight, press } from './combat.mjs';
import { FAR, botHome, botRecords, createBot, groundOf } from './bot.mjs';

// A new arrival without a position cannot see ghosts. Check each queued
// sample separately, including a last sample from before a restart.
function nearGhost(viewer, sample) {
  if (!viewer.last) return false;
  const a = new DataView(viewer.last.buffer), b = new DataView(sample.buffer);
  const x = a.getInt32(8, true) - b.getInt32(8, true);
  const y = a.getInt32(12, true) - b.getInt32(12, true);
  const z = a.getInt32(16, true) - b.getInt32(16, true);
  return x * x + y * y + z * z <= (GHOST_NEAR * 100) ** 2;
}
function visible(viewer, other) {
  if (!other || other === viewer || concealed(other)) return [];
  return !other.pending.length || isTarget(other) ? other.pending : other.pending.filter((r) => nearGhost(viewer, r));
}

export const LIMITS = {
  rooms: 100, roomsPerIp: 10, roomsPerMember: 3, roomsPerIpMs: 600000, passTries: 5, passTriesAll: 40, passMs: 60000, markMs: 1000, botMarkMs: 4000,   // rooms at once; made from one address, by one member in ten minutes
  roomsHeldPerIp: Infinity,         // with people in them at once, opened from one address
  entriesPerSec: 1, entryBurst: 60,                    // coming in: one member, or one address where there are none
  entriesPerSecIp: 10, entryBurstIp: 300,              // all members behind one address (a school, a mobile network)
  statesPerSec: 80, stateBurst: 80, textsPerSec: 2, textBurst: 12, strikes: 600,   // (a connection that goes on over its limits is closed)
  strikeFade: 1,                    // strikes forgotten in a second: a line that stalls now and then is no flood
  textBytes: 1536, emptyMs: 300000, idleMs: 1200000, idleM: 5, modeMs: 3000,
  perTick: 4,                       // records of one player passed on in one go
  waiting: 64 * 1024,               // bytes a slow line may owe before places are left out
  speed: 1200, slack: 400, reach: 2e6, floor: -500, roof: 40000,   // m/s, m: further than this is not flying
};
const FLAGS = Object.values(FLAG).reduce((a, b) => a | b, 0);
const airportId = (id) => typeof id === 'string' && id.length <= 16 && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(id);
const SPAWN = /^[A-Za-z0-9_-]{1,48}$/;
const newId = () => randomBytes(16).toString('base64url');
const AWAY_RE = /^[\w-]{16}$/, AWAY_TOLD = 10;      // those sent away, as the insiders keep them for a room brought back
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

function bucket(rate, burst, now) {
  let left = burst, at = now();
  return () => { const t = now(); left = Math.min(burst, left + (t - at) * rate / 1000); at = t; if (left < 1) return false; left--; return true; };
}

/** Only the numbers a report may hold, none out of its range. */
export function cleanReport(m) {
  const out = {};
  for (const [k, most] of Object.entries(REPORT)) if (Number.isFinite(m[k]) && m[k] >= (k.startsWith('behind') ? -most : 0)) out[k] = Math.min(most, k.startsWith('off') ? Math.round(m[k] * 100) / 100 : Math.round(m[k] * 10) / 10);
  return out;
}

export function createRooms({ now = () => performance.now(), limits: L = LIMITS, log = () => {}, random = Math.random } = {}) {
  let linesAt = -Infinity;
  const rooms = new Map(), made = new Map(), entries = new Map();     // id → room; ip → times rooms were made; ip → its entries' bucket

  const someone = (room) => room.places.some((p) => p && !p.bot);
  /** Whoever opened the room, or the first one still there: may add bots and send somebody away. */
  const ownerOf = (room) => { const o = room.places[room.owner]; if (!o || o.bot) room.owner = room.unownedTill > now() ? -1 : room.places.findIndex((p) => p && !p.bot); return room.owner; };      // (a room brought back waits a while for whoever opened it)
  const worldLimits = { ...L, reach: 21e6 };
  const bounds = (room) => room.map === 'world' ? worldLimits : L;
  const markOf = (room, p) => { const o = p.mark === null ? null : room.places[p.mark]; if (!o || o === p || o.token !== p.marked || !isTarget(o) || protectedLife(o) || protectedLife(p) || (p.bot && room.teams && p.team === o.team)) p.mark = null; return p.mark; };
  const listOf = (room) => room.places.flatMap((p) => (p ? [{ slot: p.slot, name: p.name, aircraft: p.aircraft, mode: p.mode, stores: p.stores, here: !!p.conn || !!p.bot, ...(p.bot && { bot: true }), ...(p.combat && { combat: true }), ...((p.combat || p.bot) && { hp: p.life.hp, score: p.life.score,
    ...(!p.life.hp && { queue: (room.line?.indexOf(p) ?? -1) + 1 }), ...(p.life.rolling && { runway: room.strip.id }),
    ...(p.life.until && { protectedMs: Math.max(1, Math.ceil(p.life.until - now())) }) }), ...(room.teams && { team: p.team }), mark: markOf(room, p) }] : []));
  /** Where one more goes: to the team with fewer people (a bot: with fewer of all). */
  function teamFor(room, bot = false) {
    const more = (f) => TEAMS.map((c) => room.places.filter((p) => p && p.team === c && f(p)).length).reduce((blue, red) => red - blue), people = more((p) => !p.bot), all = more(() => true);
    return (bot ? all || people : people || all) < 0 ? 'red' : 'blue';
  }
  function setTeams(room, on) {
    room.teams = on; for (const p of room.places) if (p) { p.side = p.team || p.side; p.team = on ? p.side || null : null; }      // (made again: everybody where they were)
    if (on) for (const bot of [false, true]) for (const p of room.places) if (p && !p.team && !!p.bot === bot) p.team = teamFor(room, bot);
    const { teams, ...back } = room.back; room.back = { ...back, ...(on && { teams: true }) }; tell(room, { type: 'reopen', reopen: room.back });      // (brought back after a restart it has them again)
  }
  /** What the bots see: everybody who is in the air. */
  const skyOf = (room, t) => ({ ground: room.ground, teams: room.teams, all: room.places.flatMap((p) => {
    if (!p || !p.life.hp || (!p.bot && protectedLife(p))) return [];
    if (p.bot) { const b = p.bot; return [{ slot: p.slot, team: p.team, bot: true, on: b.on, found: !protectedLife(p), x: b.x, y: b.y, z: b.z, vx: b.dx * b.v, vy: b.dy * b.v, vz: b.dz * b.v }]; }
    if (!p.conn || !p.last || p.last[2] & (FLAG.ground | FLAG.crashed)) return [];
    const { pos, vel } = readState(new DataView(p.last.buffer), 0), s = Math.min(0.3, (t - p.at) / 1000);
    return [{ slot: p.slot, team: p.team, bot: false, on: null, found: isTarget(p) && !(p.last[2] & FLAG.away), x: pos.x + vel.x * s, y: pos.y + vel.y * s, z: pos.z + vel.z * s, vx: vel.x, vy: vel.y, vz: vel.z }];
  }) });
  const sha = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(`${p.length}:`).update(p); return h.digest(); };
  const digest = (pass, salt) => sha(salt, pass.normalize('NFKC'));
  // A room's id is made from what it is: a secret only those inside are told, the map, its password, its owner. So whoever brings
  // it back after a restart can bring back nothing but the same room, and nobody else's page has to be believed.
  const idOf = ({ secret, map, night, spawn, owner, route }, pass) => sha(secret, map, ...(route ? [route.from, route.to || ''] : []), night ? '1' : '0', spawn, owner, pass ? digest(pass, secret).toString('base64url') : '').toString('base64url').slice(0, 22);
  // Who was sent away stays away when the room is brought back: everybody inside is told a digest for each and brings them along. A
  // member's number is told to nobody, so nobody can make one up that fits somebody; those that fit nobody are kept apart (`brought`, ten
  // from each member, the first ones they brought), so that they push out none of the owner's (`away`, the oldest first). Whom somebody else
  // sent away while the owner was gone (`lent`) has a digest of another kind, which cannot be passed off as the owner's, and stays away only
  // until the owner is back. Both are made for this room alone: from another one nobody brings a digest that fits.
  const awayMark = (room, member, kind = 'away') => sha(kind, room.id, room.back.secret, member.id).toString('base64url').slice(0, 16);
  function isAway(room, member) {
    if (!member) return false;
    const mark = awayMark(room, member), lent = awayMark(room, member, 'lent'); if (room.away.has(mark) || room.lent.has(lent) || [...room.broughtLent.values()].some((l) => l.includes(lent))) return true;
    for (const marks of room.brought.values()) if (marks.includes(mark)) { room.away = new Set([mark, ...room.away]); return true; }      // (it fits somebody: a true one)
    return false;
  }
  // Who opened it: a member is known by their number, on every device of theirs and after a restart; at home, where there are no members, by
  // a key that the browser keeps.
  const ownerMark = (secret, { id }) => sha('owner', secret, id).toString('base64url');
  const opened = (room, key, member) => (member ? same(ownerMark(room.back.secret, member), room.back.owner) : typeof key === 'string' && key.length < 50 && same(sha(key).toString('base64url'), room.back.owner));
  function tellAway(room) {
    const first = (own, brought) => [...new Set([...[...own].reverse(), ...Array.from({ length: AWAY_TOLD }, (_, k) => [...brought.values()].flatMap((l) => l[k] ?? [])).flat()])].slice(0, AWAY_TOLD);      // (the newest, then everybody's first, everybody's second)
    const away = first(room.away, room.brought), lent = first(room.lent, room.broughtLent);
    if (JSON.stringify([away, lent]) === JSON.stringify([room.back.away || [], room.back.lent || []])) return;
    room.back = { ...room.back, away, lent }; tell(room, { type: 'reopen', reopen: room.back });
  }
  /** What an insider of the room as it was before knows of those sent away; whoever opened it is believed. */
  function bringAway(room, old, member, owns) {
    if (!member || !old || typeof old !== 'object' || typeof old.secret !== 'string' || !same(old.secret, room.back.secret)) return;
    const marksOf = (l) => (Array.isArray(l) ? l : []).slice(0, AWAY_TOLD).filter((x) => typeof x === 'string' && AWAY_RE.test(x));
    const marks = marksOf(old.away);
    if (owns) room.away = new Set([...marks.filter((x) => !room.away.has(x)).reverse().slice(0, Math.max(0, 200 - room.away.size)), ...room.away]);
    else if (marks.length && !room.brought.has(member.id) && room.brought.size < 200) room.brought.set(member.id, marks);
    const lent = marksOf(old.lent); if (!owns && !room.ownerCame && lent.length && !room.broughtLent.has(member.id) && room.broughtLent.size < 200) room.broughtLent.set(member.id, lent);
    let out = false;
    for (const p of room.places) if (p?.member && !p.owns && !(owns && p.member === member.id) && isAway(room, { id: p.member })) { const c = p.conn; p.conn = null; room.places[p.slot] = null; out = true; c?.close(4002); }
    tellAway(room); if (out) everyone(room);
  }
  const passOk = (v) => typeof v === 'string' && v.length >= PASS_MIN && v.length <= PASS_MAX;
  /** → null: may come in, or why not */
  function opens(room, pass, who, secret) {
    if (!room.lock) return null;
    const t = now(), tries = (room.tries.get(who) || []).filter((x) => t - x < L.passMs);
    room.wrong = room.wrong.filter((x) => t - x < L.passMs);
    if (tries.length >= L.passTries || (tries.length && room.wrong.length >= L.passTriesAll && !(typeof secret === 'string' && same(secret, room.back.secret)))) return 'slow';      // (many accounts guess hardly faster than a few, and keep nobody out who knows it: the first try of each minute always counts)
    if (passOk(pass) && timingSafeEqual(digest(pass, room.back.secret), room.lock)) return null;
    if (pass !== undefined) { tries.push(t); room.wrong.push(t); if (room.tries.size > 1000) for (const [k, l] of room.tries) if (t - l.at(-1) >= L.passMs) room.tries.delete(k); room.tries.set(who, tries); }
    return 'pass';
  }
  const tell = (room, message) => { const text = JSON.stringify(message); for (const p of room.places) if (p?.conn) p.conn.send(text); };
  const everyone = (room) => tell(room, { type: 'players', players: listOf(room), owner: ownerOf(room), teams: room.teams });

  function mayEnter({ ip, member }) {
    const may = (key, rate, burst) => { if (!entries.has(key)) { if (entries.size >= 5000) entries.clear(); entries.set(key, bucket(rate, burst, now)); } return entries.get(key)(); };
    return member ? may(`member ${member.id}`, L.entriesPerSec, L.entryBurst) && may(ip, L.entriesPerSecIp, L.entryBurstIp) : may(ip, L.entriesPerSec, L.entryBurst);
  }
  /** A name somebody there has already gets a number, and nobody is called like a bot. */
  function nameIn(room, slot, wanted) {
    const name = wanted && !/^bot[\s_-]*\d*$/i.test(wanted) ? wanted : `Pilot ${slot + 1}`, taken = new Set(room.places.filter((p) => p && p.slot !== slot).map((p) => p.name?.toLocaleLowerCase('tr')));
    let out = name; for (let n = 2; taken.has(out.toLocaleLowerCase('tr')); n++) out = `${name} ${n}`;
    return out;
  }
  /** Has this address its share of the rooms with people in them? A room is held by the address that came into it while it was empty, and
   *  when nobody from there is left, by another one's there that has room for it. */
  const held = (ip) => [...rooms.values()].filter((r) => r.ip === ip && someone(r)).length;
  function holdsMany({ ip, member }) {
    for (const r of rooms.values()) if (someone(r) && !r.places.some((p) => p && !p.bot && p.ip === r.ip)) { const p = r.places.find((x) => x && !x.bot && held(x.ip) < L.roomsHeldPerIp); if (p) r.ip = p.ip; }
    return [...rooms.values()].filter((r) => r.ip === ip && r.places.some((p) => p && !p.bot && !(member && p.member === member.id))).length >= L.roomsHeldPerIp;
  }
  function mayMake({ ip, member }) {
    const t = now(), keys = [[ip, L.roomsPerIp], ...(member ? [[`member ${member.id}`, L.roomsPerMember]] : [])];
    const lists = keys.map(([k]) => (made.get(k) || []).filter((x) => t - x < L.roomsPerIpMs));
    if (lists.some((l, i) => l.length >= keys[i][1])) return false;
    if (holdsMany({ ip, member })) return false;
    if (rooms.size >= L.rooms) {      // (an empty room is kept for those who come back, not before those who want to fly now)
      let old = null; for (const r of rooms.values()) if (!someone(r) && (!old || r.emptyAt < old.emptyAt)) old = r;
      if (!old) return false;
      rooms.delete(old.id);
    }
    lists.forEach((l, i) => { l.push(t); made.set(keys[i][0], l); });
    return true;
  }
  /** A member flies in one place at a time: the one they had is given up, or taken over in the same room. */
  function onlyHere(member, target) {
    for (const r of rooms.values()) for (const p of r.places) {
      if (!p || p.member !== member.id || r === target) continue;
      const old = p.conn; p.conn = null; r.places[p.slot] = null; old?.close(4001); everyone(r);
    }
    return target.places.find((p) => p && p.member === member.id);
  }
  function packet(records) {
    const out = new Uint8Array(2 + records.length * RECORD);
    out[0] = STATES; out[1] = records.length;
    records.forEach((r, i) => out.set(r, 2 + i * RECORD));
    return out;
  }

  function open(conn) {
    let room = null, me = null, out = false, strikes = 0, struckAt = now();
    const actionOk = bucket(16, 20, now), stateOk = bucket(L.statesPerSec, L.stateBurst, now), textOk = bucket(L.textsPerSec, L.textBurst, now);
    const strike = () => { const t = now(); strikes = Math.max(0, strikes - (t - struckAt) * L.strikeFade / 1000) + 1; struckAt = t; if (strikes >= L.strikes) { if (!out) log('struck', conn, {}); out = true; conn.close(1008); } };
    const no = (why) => { conn.send(JSON.stringify({ type: 'no', why })); if (why !== 'wait') log('refused', conn, { why }); };
    let reportAt = -Infinity;

    function enter(m) {
      if (me) return;
      if (m.version !== VERSION) return no('version');
      if (!mayEnter(conn)) return no('slow');
      const name = cleanName(m.name);
      if (!name.ok) return no(`name-${name.reason}`);
      if (!AIRCRAFT.includes(m.aircraft) || !MODES.includes(m.mode)) return no('bad');
      let target;
      const known = typeof m.room === 'string' && ROOM_RE.test(m.room);
      if (known) target = rooms.get(m.room);
      // (reopen: a player who was in a room that this server has lost, by a restart, brings it back under its old name)
      const c = m.create || (known && !target && m.reopen);
      if (c) {
        if (typeof c !== 'object' || !ROOM_MAPS.includes(c.map) || typeof c.spawn !== 'string' || !SPAWN.test(c.spawn)) return no('bad');
        let route;
        if (c.map === 'world') {
          const { from, to } = c.route || {};
          if (!airportId(from) || (to != null && (!airportId(to) || from === to))) return no('bad');
          route = { from, to: to ?? null };
        }
        if (m.pass !== undefined && !passOk(m.pass)) return no('pass');
        const text = (v) => typeof v === 'string' && v.length > 0 && v.length < 50, key = m.create && !conn.member ? newId() : null, secret = m.create ? newId() : c.secret;
        if (!m.create && !(text(c.secret) && text(c.owner))) return no('gone');
        const back = { map: c.map, ...(route && { route }), night: c.night === true, spawn: c.spawn, secret, owner: !m.create ? c.owner : key ? sha(key).toString('base64url') : ownerMark(secret, conn.member), ...(c.teams === true && { teams: true }) }, made = idOf(back, m.pass);
        if (!m.create && made !== m.room) return no('gone');      // (another password, or none, or another room)
        if (!mayMake(conn)) return no('busy');
        target = { id: made, ip: conn.ip, map: back.map, night: back.night, spawn: back.spawn, back, places: Array(MAX_PLAYERS).fill(null), emptyAt: now(), owner: m.create ? 0 : -1, unownedTill: m.create ? 0 : now() + HOLD_MS, lock: m.pass ? digest(m.pass, back.secret) : null, wrong: [], tries: new Map(), away: new Set(), brought: new Map(), lent: new Set(), broughtLent: new Map(), ownerCame: false, teams: c.teams === true, ground: [] };
        if (key) m.key = key;
        rooms.set(target.id, target); log('open', conn, { map: c.map, reopened: !m.create });
      } else if (!target) return no('gone');
      let place = target.places.find((p) => p && typeof m.token === 'string' && same(m.token, p.token) && (!conn.member || p.member === conn.member.id));
      const owns = opened(target, m.key, conn.member);
      if (!owns && isAway(target, conn.member)) return no('sent-away');      // (nobody is sent away from a room of their own)
      const mineAlready = place || (conn.member && target.places.find((p) => p && p.member === conn.member.id));
      if ((!mineAlready || (m.pass !== undefined && !place)) && !c) { const shut = opens(target, m.pass, conn.member?.id ?? conn.ip, m.reopen?.secret); if (shut) return no(shut); }
      bringAway(target, m.reopen, conn.member, owns); if (!owns && isAway(target, conn.member)) return no('sent-away');
      if (!mineAlready && !target.places.some((p) => !p || p.bot)) return no('full');
      if (!c && !someone(target)) { if (holdsMany(conn)) return no('busy'); target.ip = conn.ip; }
      if (conn.member) place = onlyHere(conn.member, target) || place;
      if (place) { const old = place.conn; place.conn = null; old?.close(4001); place.last = null; if (old) everyone(target); }        // (the same player again: the older line is dead or another tab; the others hear of it, a new line has a new length)
      else {
        let slot = target.places.indexOf(null);
        if (slot < 0 && target.teams) { const team = TEAMS.includes(m.team) ? m.team : teamFor(target); slot = target.places.findLastIndex((p) => p.bot && p.team === team); }      // (one of their own team's first)
        if (slot < 0) slot = target.places.findLastIndex((p) => p.bot);      // (a bot makes room for a person)
        if (slot < 0) return no('full');
        place = target.places[slot] = { slot, token: newId(), pending: [], last: null, at: 0, epochAt: -1e9, member: conn.member?.id ?? null };
      }
      place.life ??= armour();
      if (place.life.rolling) down(target, place, now());
      Object.assign(place, { departures: m.departures === true, combat: m.combat === true, name: nameIn(target, place.slot, name.name), movedAt: now(), aircraft: m.aircraft, mode: m.mode, stores: sharedLoad(m.aircraft, m.stores), modeAt: now(), conn, ip: conn.ip, owns: owns || !!place.owns, pending: [], leftAt: 0, mark: null, markAt: -1e9 });
      place.team = !target.teams ? null : place.team || (TEAMS.includes(m.team) ? m.team : teamFor(target));
      // (`owns` stays when a page at home that has lost its key takes its place back)
      if (owns) {
        target.owner = place.slot; target.ownerCame = true;
        if (target.lent.size || target.broughtLent.size) { target.lent.clear(); target.broughtLent.clear(); tellAway(target); }      // (whom somebody else sent away while the owner was gone may come again)
      }      // (whoever opened it has it again, also after a restart)
      room = target; me = place; log('enter', conn, { room: room.id, member: conn.member?.id ?? null, player: me.token, slot: me.slot, name: me.name, aircraft: me.aircraft, mode: me.mode, map: room.map, players: listOf(room).length });
      conn.send(JSON.stringify({ type: 'welcome', departures: true, combat: true, room: room.id, token: me.token, slot: me.slot, map: room.map, night: room.night, spawn: room.spawn, ...(room.back.route && { route: room.back.route }), players: listOf(room), owner: ownerOf(room), teams: room.teams, locked: !!room.lock, reopen: room.back, ...(!conn.member && owns && { key: m.key }) }));
      const seen = room.places.filter((p) => p && p !== me && p.last && !concealed(p) && (isTarget(p) || nearGhost(me, p.last))).map((p) => p.last);
      if (seen.length) conn.send(packet(seen));
      everyone(room);
    }

    function state(data) {
      if (!me || data.length !== 1 + RECORD) return strike();
      if (!stateOk()) return strike();
      if (!me.life.hp) return;
      const r = Uint8Array.from(data.subarray(1)), v = new DataView(r.buffer), t = now();
      r[0] = me.slot; r[2] &= FLAGS;
      const x = v.getInt32(8, true) / 100, y = v.getInt32(12, true) / 100, z = v.getInt32(16, true) / 100;
      // A great-circle route can span half the Earth. Coordinates are signed centimetres.
      const { reach } = bounds(room);
      if (Math.abs(x) > reach || Math.abs(z) > reach || y < L.floor || y > L.roof) return strike();
      // Ignore packets in transit from the previous flight. A departure
      // starts with a real ground sample at the reserved threshold.
      if (me.life.rolling && !me.last && (!(r[2] & FLAG.ground) || (r[2] & (FLAG.crashed | FLAG.away)) ||
          Math.hypot(x - room.strip.x, z - room.strip.z) > 150)) return;
      if (!me.last) { me.movedAt = t; me.stood = [x, y, z]; }
      else {
        const o = new DataView(me.last.buffer), d = Math.hypot(x - o.getInt32(8, true) / 100, y - o.getInt32(12, true) / 100, z - o.getInt32(16, true) / 100);
        if (d > L.slack + L.speed * (t - me.at) / 1000) {          // further than an aircraft gets: a new start, once a second
          if (me.last[1] === r[1] || t - me.epochAt < 1000) return strike();
          me.epochAt = t;
        }
        if (Math.hypot(x - me.stood[0], y - me.stood[1], z - me.stood[2]) > L.idleM) { me.movedAt = t; me.stood = [x, y, z]; }
      }
      if ((r[2] & FLAG.crashed) && room.strip && me.departures && armed(me) && me.mode === 'armed') {
        down(room, me, t); return;
      }
      me.last = r; me.at = t;
      conn.states = (conn.states || 0) + 1;
      me.pending.push(r); if (me.pending.length > L.perTick) me.pending.shift();
    }

    return {
      get inside() { return !!me; },
      message(data, binary) {
        if (me && me.conn !== conn) return;                      // (the player went on over a newer line: this one has no say any more)
        if (binary) {
          if (data[0] === STATE) return state(data);
          if (data[0] === ACTION && (data.length === 2 || (data.length === 3 && data[1] === MISSILE && data[2] < MAX_PLAYERS)) && data[1] >= GUN && data[1] <= FLARE && me?.combat && actionOk()) {
            return press(room, me, data[1], now(), data[2]);
          }
          if (data[0] === PING && data.length === 5 && textOk()) return conn.send(Uint8Array.from(data));
          return strike();
        }
        if (data.length > L.textBytes || !textOk()) return strike();
        let m; try { m = JSON.parse(data.toString()); } catch { return strike(); }
        if (!m || typeof m !== 'object') return strike();
        if (m.type === 'enter') return enter(m);
        if (!me) return strike();
        if (m.type === 'strip') {
          if (!room.strip && ownerOf(room) === me.slot && me.departures) room.strip = strip(m, bounds(room));
        } else if (m.type === 'mode') {
          if (!MODES.includes(m.mode)) return strike();
          if (m.mode === me.mode) return;
          if (now() - me.modeAt < L.modeMs) return no('wait');
          me.mode = m.mode; me.modeAt = now(); everyone(room); log('mode', conn, { mode: me.mode });
        } else if (m.type === 'stores') {      // (what hangs under the wings, told once the flight is made; what does not fit is nothing)
          const stores = sharedLoad(me.aircraft, m.stores);
          if (stores !== me.stores) { me.stores = stores; everyone(room); }
        } else if (m.type === 'mark') {      // (preference only, never overrides range or protection)
          const o = Number.isInteger(m.slot) ? room.places[m.slot] : null;
          if (o && (o === me || !isTarget(o))) return no('wait');
          if ((o ? o.slot : null) === markOf(room, me)) return;
          if (now() - me.markAt < (me.departures ? 180 : L.markMs)) return no('wait');
          me.markAt = now(); me.mark = o ? o.slot : null; me.marked = o ? o.token : null; everyone(room); log('mark', conn, { on: o ? (o.bot ? 'bot' : 'player') : null });
        } else if (m.type === 'bot') {
          if (ownerOf(room) !== me.slot) return no('wait');
          const slot = room.places.indexOf(null), home = AIRCRAFT.includes(m.aircraft) && botHome(m, bounds(room));
          if (slot < 0) return no('full');
          if (!home) return strike();
          const taken = new Set(room.places.map((p) => p?.name)); let n = 1; while (taken.has(`Bot ${n}`)) n++;
          const bot = createBot({ aircraft: m.aircraft, home, place: slot, random }), known = room.ground[0];
          if (known && Math.hypot(home.x - known.x, home.z - known.z) > FAR * known.half) bot.past = known;      // (the owner has flown on: it waits for the new ground on its circle)
          room.places[slot] = { slot, token: newId(), bot, life: armour(), team: room.teams ? (TEAMS.includes(m.team) ? m.team : teamFor(room, true)) : null, name: `Bot ${n}`, aircraft: m.aircraft, mode: 'unarmed', stores: '', pending: [], last: null, conn: null, member: null, mark: null, markAt: 0 };
          everyone(room); log('bot', conn, { aircraft: m.aircraft, players: listOf(room).length });
        } else if (m.type === 'ground') {      // (from the owner's page, for the bots)
          if (ownerOf(room) !== me.slot) return;
          const ground = groundOf(m, bounds(room)); if (!ground) return strike();
          room.ground = [ground, ...room.ground.filter((g) => g.x !== ground.x || g.z !== ground.z)].slice(0, 3);
        } else if (m.type === 'teams') {
          if (ownerOf(room) !== me.slot) return no('wait');
          if (typeof m.on !== 'boolean') return strike();
          if (m.on !== room.teams) { setTeams(room, m.on); everyone(room); log('teams', conn, { on: m.on }); }
        } else if (m.type === 'team') {      // (one's own, or anybody's for the owner)
          const o = m.slot === undefined ? me : Number.isInteger(m.slot) ? room.places[m.slot] : null;
          if (!TEAMS.includes(m.team)) return strike();
          if (!room.teams || !o || (o !== me && (ownerOf(room) !== me.slot || o.name !== m.name))) return no('wait');
          if (o.team !== m.team) { o.team = m.team; everyone(room); }
        } else if (m.type === 'away') {      // (the owner sends somebody away: a bot, or a player, who does not come back as the same member)
          const o = Number.isInteger(m.slot) ? room.places[m.slot] : null;
          if (ownerOf(room) !== me.slot || !o || o === me || o.name !== m.name || !!o.bot !== !!m.bot) return no('wait');      // (somebody else may have that place by now)
          room.places[o.slot] = null; const old = o.conn; o.conn = null; old?.close(4002);
          if (o.member) { const mark = awayMark(room, { id: o.member }, me.owns ? 'away' : 'lent'), to = me.owns ? room.away : room.lent; to.delete(mark); to.add(mark); tellAway(room); }
          everyone(room); log('away', conn, { bot: !!o.bot });
        } else if (m.type === 'report') {
          if (now() - reportAt < REPORT_MS / 2) return strike();
          reportAt = now(); log('report', conn, cleanReport(m));
        } else if (m.type === 'leave') { const r = room; log('leave', conn, {}); r.places[me.slot] = null; me = room = null; everyone(r); conn.close(1000); }
        else strike();
      },
      closed() {
        if (!me || me.conn !== conn) return;
        me.conn = null; me.leftAt = now(); me.pending = [];
        everyone(room);
        me = room = null;
      },
    };
  }

  function tick() {
    const t = now(), lines = t - linesAt >= LINES_MS;
    if (lines) linesAt = t;
    for (const room of rooms.values()) {
      let some = false, left = false;
      const watched = room.places.some((p) => p?.conn), sky = watched && room.places.some((p) => p?.bot) && skyOf(room, t);
      for (const p of room.places) {
        if (!p) continue;
        if (p.bot && !p.life.hp) continue;
        if (p.bot) { if (!watched) p.last = null; else { p.pending = botRecords(p.bot, p.slot, t, L.perTick, sky); const o = p.bot.on === null ? null : room.places[p.bot.on]; if (t - p.markAt >= L.botMarkMs && (p.mark !== (o ? o.slot : null) || (o && p.marked !== o.token))) { p.mark = o ? o.slot : null; p.marked = o ? o.token : null; p.markAt = t; left = true; } if (p.pending.length) { p.last = p.pending.at(-1); some = true; } } continue; }
        if (!p.conn && t - p.leftAt > HOLD_MS) { room.places[p.slot] = null; left = true; continue; }
        if (p.conn && t - p.movedAt > L.idleMs) { const old = p.conn; log('idle', old, {}); p.conn = null; room.places[p.slot] = null; old.close(4003); left = true; continue; }      // (a forgotten tab does not keep a room)
        if (p.pending.length) some = true;
      }
      if (watched) fight(room, t);
      if (some) {
        for (const p of room.places) {
          if (!p?.conn || p.conn.waiting() > L.waiting) continue;
          const records = room.places.flatMap((o) => visible(p, o));
          if (records.length) p.conn.send(packet(records));
        }
        for (const p of room.places) if (p) p.pending = [];
      }
      if (lines && watched && listOf(room).length > 1) tell(room, { type: 'lines', ms: room.places.map((p) => p?.bot ? 0 : p?.conn?.rtt?.() ?? null) });
      if (room.owner < 0 && room.unownedTill && t >= room.unownedTill) { room.unownedTill = 0; left = true; }
      if (left || room.dirty) { room.dirty = false; everyone(room); }
      if (someone(room)) room.emptyAt = t;
      else if (t - room.emptyAt > L.emptyMs) rooms.delete(room.id);
    }
    if (made.size > 1000) for (const [ip, times] of made) if (t - times.at(-1) > L.roomsPerIpMs) made.delete(ip);
  }

  function info(id) {
    const room = ROOM_RE.test(id) && rooms.get(id);
    return !room ? null : { map: room.map, night: room.night, spawn: room.spawn, ...(room.back.route && { route: room.back.route }), free: room.places.filter((p) => !p || p.bot).length, locked: !!room.lock, inside: listOf(room).filter((p) => !p.bot).length, players: room.lock ? [] : listOf(room).map(({ name, aircraft, mode }) => ({ name, aircraft, mode })) };      // (a locked room does not say who is in it)
  }
  return { open, tick, info, forget: (id) => rooms.delete(id), get size() { return rooms.size; } };
}

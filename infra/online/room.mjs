// The online rooms (docs/arch/online.md): who is in which room, what may be sent and how often, and the passing on of the
// aircraft's places. No sockets and no timers here: server.mjs hands in connections and calls tick(); tests/online-room.test.mjs
// does the same by hand.
//
//   rooms = createRooms({ now, log })       now() in ms, monotonic; log(what, conn, details): 'open' | 'enter' | 'mode' | 'report' | 'leave' | 'refused' | 'closed'
//   link = rooms.open({ ip, send(data), close(code), waiting(), rtt() })      link.message(data, isBinary)  link.closed()
//   rooms.tick()                            120 times a second: passes on what came in, lets places and rooms run out
//   rooms.forget(id)                        as if this server had been started again (tests)
//   rooms.info(id)                          what an invitation shows before its room is entered, or null
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { cleanName } from '../../src/net/names.js';
import { sharedLoad } from '../../src/weapons/carry.js';
import { VERSION, MAX_PLAYERS, HOLD_MS, MODES, ROOM_MAPS, AIRCRAFT, ROOM_RE, STATE, STATES, PING, RECORD, FLAG, LINES_MS, REPORT_MS, REPORT } from '../../src/online/protocol.js';

export const LIMITS = {
  rooms: 100, roomsPerIp: 10, roomsPerMember: 3, roomsPerIpMs: 600000,   // rooms at once; made from one address, by one member in ten minutes
  entriesPerSec: 1, entryBurst: 60,                    // coming in, from one address
  statesPerSec: 80, stateBurst: 80, textsPerSec: 2, textBurst: 12, strikes: 600,   // (a connection that goes on over its limits is closed)
  strikeFade: 1,                    // strikes forgotten in a second: a line that stalls now and then is no flood
  textBytes: 1024, emptyMs: 300000, modeMs: 3000,
  perTick: 4,                       // records of one player passed on in one go
  waiting: 64 * 1024,               // bytes a slow line may owe before places are left out
  speed: 1200, slack: 400, reach: 2e6, floor: -500, roof: 40000,   // m/s, m: further than this is not flying
};
const FLAGS = Object.values(FLAG).reduce((a, b) => a | b, 0);
const SPAWN = /^[A-Za-z0-9_-]{1,48}$/;
const newId = () => randomBytes(16).toString('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

function bucket(rate, burst, now) {
  let left = burst, at = now();
  return () => { const t = now(); left = Math.min(burst, left + (t - at) * rate / 1000); at = t; if (left < 1) return false; left--; return true; };
}

/** Only the numbers a report may hold, none out of its range. */
export function cleanReport(m) {
  const out = {};
  for (const [k, most] of Object.entries(REPORT)) if (Number.isFinite(m[k]) && m[k] >= (k.startsWith('behind') ? -most : 0)) out[k] = Math.min(most, Math.round(m[k] * 10) / 10);
  return out;
}

export function createRooms({ now = () => performance.now(), limits: L = LIMITS, log = () => {} } = {}) {
  let linesAt = -Infinity;
  const rooms = new Map(), made = new Map(), entries = new Map();     // id → room; ip → times rooms were made; ip → its entries' bucket

  const listOf = (room) => room.places.flatMap((p) => (p ? [{ slot: p.slot, name: p.name, aircraft: p.aircraft, mode: p.mode, stores: p.stores, here: !!p.conn }] : []));
  const tell = (room, message) => { const text = JSON.stringify(message); for (const p of room.places) if (p?.conn) p.conn.send(text); };
  const everyone = (room) => tell(room, { type: 'players', players: listOf(room) });

  function mayEnter(ip) {
    if (!entries.has(ip)) { if (entries.size >= 1000) entries.clear(); entries.set(ip, bucket(L.entriesPerSec, L.entryBurst, now)); }
    return entries.get(ip)();
  }
  function mayMake({ ip, member }) {
    const t = now(), keys = [[ip, L.roomsPerIp], ...(member ? [[`member ${member.id}`, L.roomsPerMember]] : [])];
    const lists = keys.map(([k]) => (made.get(k) || []).filter((x) => t - x < L.roomsPerIpMs));
    if (lists.some((l, i) => l.length >= keys[i][1])) return false;
    if (rooms.size >= L.rooms) {      // (an empty room is kept for those who come back, not before those who want to fly now)
      let old = null; for (const r of rooms.values()) if (!r.places.some((p) => p) && (!old || r.emptyAt < old.emptyAt)) old = r;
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
    let room = null, me = null, strikes = 0, struckAt = now();
    const stateOk = bucket(L.statesPerSec, L.stateBurst, now), textOk = bucket(L.textsPerSec, L.textBurst, now);
    const strike = () => { const t = now(); strikes = Math.max(0, strikes - (t - struckAt) * L.strikeFade / 1000) + 1; struckAt = t; if (strikes >= L.strikes) conn.close(1008); };
    const no = (why) => { conn.send(JSON.stringify({ type: 'no', why })); if (why !== 'wait') log('refused', conn, { why }); };
    let reportAt = -Infinity;

    function enter(m) {
      if (me) return;
      if (m.version !== VERSION) return no('version');
      if (!mayEnter(conn.ip)) return no('busy');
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
        if (!mayMake(conn)) return no('busy');
        target = { id: m.create ? newId() : m.room, map: c.map, night: c.night === true, spawn: c.spawn, places: Array(MAX_PLAYERS).fill(null), emptyAt: now() };
        rooms.set(target.id, target); log('open', conn, { map: c.map, reopened: !m.create });
      } else if (!target) return no('gone');
      let place = target.places.find((p) => p && typeof m.token === 'string' && same(m.token, p.token) && (!conn.member || p.member === conn.member.id));
      if (conn.member) place = onlyHere(conn.member, target) || place;
      if (place) { const old = place.conn; place.conn = null; old?.close(4001); place.last = null; }        // (the same player again: the older line is dead or another tab)
      else {
        const slot = target.places.indexOf(null);
        if (slot < 0) return no('full');
        place = target.places[slot] = { slot, token: newId(), pending: [], last: null, at: 0, epochAt: -1e9, member: conn.member?.id ?? null };
      }
      Object.assign(place, { name: name.name || `Pilot ${place.slot + 1}`, aircraft: m.aircraft, mode: m.mode, stores: sharedLoad(m.aircraft, m.stores), modeAt: now(), conn, pending: [], leftAt: 0 });
      room = target; me = place; log('enter', conn, { room: room.id, member: conn.member?.id ?? null, player: me.token, slot: me.slot, name: me.name, aircraft: me.aircraft, mode: me.mode, map: room.map, players: listOf(room).length });
      conn.send(JSON.stringify({ type: 'welcome', room: room.id, token: me.token, slot: me.slot, map: room.map, night: room.night, spawn: room.spawn, players: listOf(room) }));
      const seen = room.places.filter((p) => p && p !== me && p.last).map((p) => p.last);
      if (seen.length) conn.send(packet(seen));
      everyone(room);
    }

    function state(data) {
      if (!me || data.length !== 1 + RECORD) return strike();
      if (!stateOk()) return strike();
      const r = Uint8Array.from(data.subarray(1)), v = new DataView(r.buffer), t = now();
      r[0] = me.slot; r[2] &= FLAGS;
      const x = v.getInt32(8, true) / 100, y = v.getInt32(12, true) / 100, z = v.getInt32(16, true) / 100;
      if (Math.abs(x) > L.reach || Math.abs(z) > L.reach || y < L.floor || y > L.roof) return strike();
      if (me.last) {
        const o = new DataView(me.last.buffer), d = Math.hypot(x - o.getInt32(8, true) / 100, y - o.getInt32(12, true) / 100, z - o.getInt32(16, true) / 100);
        if (d > L.slack + L.speed * (t - me.at) / 1000) {          // further than an aircraft gets: a new start, once a second
          if (me.last[1] === r[1] || t - me.epochAt < 1000) return strike();
          me.epochAt = t;
        }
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
          if (data[0] === PING && data.length === 5 && textOk()) return conn.send(Uint8Array.from(data));
          return strike();
        }
        if (data.length > L.textBytes || !textOk()) return strike();
        let m; try { m = JSON.parse(data.toString()); } catch { return strike(); }
        if (!m || typeof m !== 'object') return strike();
        if (m.type === 'enter') return enter(m);
        if (!me) return strike();
        if (m.type === 'mode') {
          if (!MODES.includes(m.mode)) return strike();
          if (m.mode === me.mode) return;
          if (now() - me.modeAt < L.modeMs) return no('wait');
          me.mode = m.mode; me.modeAt = now(); everyone(room); log('mode', conn, { mode: me.mode });
        } else if (m.type === 'stores') {      // (what hangs under the wings, told once the flight is made; what does not fit is nothing)
          const stores = sharedLoad(me.aircraft, m.stores);
          if (stores !== me.stores) { me.stores = stores; everyone(room); }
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
      for (const p of room.places) {
        if (!p) continue;
        if (!p.conn && t - p.leftAt > HOLD_MS) { room.places[p.slot] = null; left = true; continue; }
        if (p.pending.length) some = true;
      }
      if (some) {
        for (const p of room.places) {
          if (!p?.conn || p.conn.waiting() > L.waiting) continue;
          const records = room.places.flatMap((o) => (o && o !== p ? o.pending : []));
          if (records.length) p.conn.send(packet(records));
        }
        for (const p of room.places) if (p) p.pending = [];
      }
      if (lines && room.places.filter((p) => p?.conn).length > 1) tell(room, { type: 'lines', ms: room.places.map((p) => p?.conn?.rtt?.() ?? null) });
      if (left) everyone(room);
      if (room.places.some((p) => p)) room.emptyAt = t;
      else if (t - room.emptyAt > L.emptyMs) rooms.delete(room.id);
    }
    if (made.size > 1000) for (const [ip, times] of made) if (t - times.at(-1) > L.roomsPerIpMs) made.delete(ip);
  }

  function info(id) {
    const room = ROOM_RE.test(id) && rooms.get(id);
    return !room ? null : { map: room.map, night: room.night, spawn: room.spawn, free: room.places.filter((p) => !p).length, players: listOf(room).map(({ name, aircraft, mode }) => ({ name, aircraft, mode })) };
  }
  return { open, tick, info, forget: (id) => rooms.delete(id), get size() { return rooms.size; } };
}

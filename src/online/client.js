// The page's side of the room connection (protocol.js, infra/online/). It never makes the flight wait: a record that the line
// cannot take now is left out, and a line that goes down is opened again behind the running flight.
//
//   client = createClient({ url })
//   await client.enter({ room | create: { map, night, spawn }, name, aircraft, mode, session, pass })   → the welcome; rejects with { why }
//   client.send(state)  client.setMode(mode)  client.setStores(text)  client.leave()      (text: src/weapons/carry.js; '' for nothing)
//   client.mark(slot | null)  client.addBot({ aircraft, x, z, y, radius, team })  client.sendAway(player)    (the last two: the owner's)
//   client.setTeams(on)  client.setTeam(team, player)  client.ground(measured)      (the owner's, but for one's own team: no player given)
//   client.teams                            whether the room has teams (null: this server knows none): then every player has a team, 'blue' | 'red'
//   client.owner, client.locked             whose room it is (slot), and whether it has a password
//   await client.again()                    after 'over': into the same room once more, under the same flight; rejects with { why }
//   client.action(key)                     gun, missile or flare, only after both sides negotiated combat
//   client.on('players' | 'combat' | 'states' | 'link' | 'lines' | 'rtt' | 'refused', fn)      link: 'on' | 'off' (trying again) | 'over' (client.why)
//   client.report(numbers)                  what this page measured (protocol.js REPORT)
//   client.players, slot, room, rtt (ms), lines [ms by slot], bytes { in, out }
import { ACTION } from './armament.js';
import { VERSION, STATE, STATES, PING, RECORD, HOLD_MS, writeState, readState } from './protocol.js';

const KEY = 'gokyuzu.online', MINE = 'gokyuzu.online.mine';
const RETRY = [300, 700, 1500, 3000, 5000], TRIES = 64, ANSWER_MS = 8000, SILENT_PINGS = 4, OWED = 4 * RECORD;
/** What a page loaded again needs to take its own place back (this tab only). */
export function lastEntry(room) { try { const e = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return e && e.room === room ? e : null; } catch { return null; } }
const remember = (e) => { try { if (e) sessionStorage.setItem(KEY, JSON.stringify(e)); else sessionStorage.removeItem(KEY); } catch { /* no storage: a reload enters as somebody new */ } };

/** The key of the room this browser opened last: its owner, also after leaving for the menu. */
const mine = (room, key) => { try { if (key) localStorage.setItem(MINE, JSON.stringify({ room, key })); const m = JSON.parse(localStorage.getItem(MINE) || 'null'); return m?.room === room ? m.key : undefined; } catch { return undefined; } };

export const fail = (why) => Object.assign(new Error(`online: ${why}`), { why });

export function createClient({ url, WebSocket: Socket = globalThis.WebSocket, answerMs = ANSWER_MS, retry = RETRY, most = TRIES }) {
  const handlers = {}, out = new Uint8Array(1 + RECORD), view = new DataView(out.buffer), ping = new DataView(new ArrayBuffer(5));
  let ws = null, me = null, waiting = null, tries = 0, downAt = 0, timer = 0, late = 0, beat = 0, unanswered = 0, renewed = false, trouble = null;      // trouble: why the newest try to come in failed, when it was not the line
  const say = (type, x) => { for (const f of handlers[type] || []) { try { f(x); } catch (e) { console.error(e); } } };

  const client = {
    players: [], latest: new Map(), owner: -1, locked: false, teams: false, slot: -1, room: null, link: 'new', why: null, rtt: null, lines: [], bytes: { in: 0, out: 0 },
    on(type, f) { (handlers[type] ||= []).push(f); },
    enter(wish) {
      renewed = false;
      me = { ...wish, token: 'token' in wish ? wish.token : lastEntry(wish.room)?.token, key: 'key' in wish ? wish.key : wish.room && mine(wish.room) };
      return new Promise((done, bad) => {
        const late = setTimeout(() => settle(fail('silent')), ANSWER_MS);
        const settle = (r) => { if (waiting !== settle) return; clearTimeout(late); waiting = null; if (r instanceof Error) { bad(r); } else done(r); };
        waiting = settle;
        if (ws && ws.readyState === 1) hello(); else connect();
      });
    },
    async again() {
      if (client.link !== 'over' || !client.room || waiting) return;
      startBeat();
      try { await client.enter({ ...me, room: client.room }); } catch (e) { end(e.why); throw e; }
    },
    /** → whether it was sent. */
    send(s) {
      if (client.link !== 'on' || ws.readyState !== 1 || ws.bufferedAmount > OWED) return false;
      out[0] = STATE; writeState(view, 1, s); ws.send(out); client.bytes.out += out.length;
      return true;
    },
    action(key, slot) {
      if (!client.combat || client.link !== 'on' || ws.readyState !== 1 || ws.bufferedAmount > OWED) return false;
      const msg = client.departures && Number.isInteger(slot) ? Uint8Array.of(ACTION, key, slot) : Uint8Array.of(ACTION, key);
      ws.send(msg); client.bytes.out += msg.length; return true;
    },
    setMode(mode) {
      if (client.link === 'on') { ws.send(JSON.stringify({ type: 'mode', mode })); return; }
      if (client.link !== 'off') return;
      me.mode = mode;                                 // (the line is away: told with the next entry)
      client.players = client.players.map((p) => (p.slot === client.slot ? { ...p, mode } : p)); say('players', client.players);
    },
    setStores(stores) {
      if ((me.stores || '') === stores) return;
      me.stores = stores;                             // (told again with every entry)
      if (client.link === 'on') ws.send(JSON.stringify({ type: 'stores', stores }));
    },
    mark(slot) { if (client.link === 'on') ws.send(JSON.stringify({ type: 'mark', slot })); },
    addBot(o) { if (client.link === 'on') ws.send(JSON.stringify({ type: 'bot', ...o })); },
    setTeams(on) { if (client.link === 'on') ws.send(JSON.stringify({ type: 'teams', on })); },
    setTeam(team, o) { if (client.link === 'on') ws.send(JSON.stringify({ type: 'team', team, ...(o && { slot: o.slot, name: o.name }) })); },
    /** What the ground is like round here (ground.js), for the bots. → whether it was sent. */
    strip(m) { if (client.departures && client.link === 'on') ws.send(JSON.stringify({ type: 'strip', ...m })); },
    ground(m) { if (client.link !== 'on' || ws.bufferedAmount > OWED) return false; ws.send(JSON.stringify({ type: 'ground', ...m })); return true; },
    sendAway({ slot, name, bot }) { if (client.link === 'on') ws.send(JSON.stringify({ type: 'away', slot, name, bot })); },
    /** → whether it was sent. */
    report(numbers) { if (client.link !== 'on' || ws.readyState !== 1 || ws.bufferedAmount > OWED) return false; ws.send(JSON.stringify({ type: 'report', ...numbers })); return true; },
    leave() {
      if (client.room) remember(null);               // (never let in: the place kept for this tab is still its own)
      if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ type: 'leave' })); }
      end('left');
    },
  };
  async function hello(fresh = false) {
    const s = ws, { room, create, name, aircraft, mode, stores, token, reopen, pass, key, team } = me;
    // (a member's session, made fresh for every entry: it may have run out during a long flight)
    let session; if (me.session) { try { session = await me.session(fresh); } catch (e) { if (ws === s) { if (e.why && e.why !== 'line') trouble = e.why === 'slow' ? 'slow' : 'ours'; s.close(); } return; } if (ws !== s || s.readyState !== 1) return; }
    // Flight controls are installed once. Reconnecting to a newer server
    // must never make an older flight vulnerable without those controls.
    s.send(JSON.stringify({ type: 'enter', version: VERSION, departures: true, combat: client.combat !== false, ...(room ? { room, token, reopen, key, team } : { create }), name, aircraft, mode, stores, session, pass }));
  }
  function setLink(link, why = null) { client.why = why; if (client.link !== link) { client.link = link; say('link', link); } }
  function end(why) { clearTimeout(timer); clearTimeout(late); clearInterval(beat); const w = ws; ws = null; if (w) w.close(); setLink('over', why); }
  function connect() {
    let s; trouble = null;
    try { s = ws = new Socket(url); } catch { waiting?.(fail('silent')); return; }
    s.binaryType = 'arraybuffer';
    unanswered = 0;
    // (every try has its time: a socket that opens into a dead line would be waited for without end)
    clearTimeout(late); late = setTimeout(() => { if (ws === s && client.link !== 'on') { s.onclose({ code: 1006 }); s.close(); } }, answerMs);
    s.onopen = () => { if (ws === s) hello(); };
    s.onmessage = (e) => {
      if (ws !== s) return;
      unanswered = 0;
      if (typeof e.data === 'string') { client.bytes.in += e.data.length; text(JSON.parse(e.data)); return; }
      client.bytes.in += e.data.byteLength;
      const v = new DataView(e.data), kind = v.getUint8(0);
      if (kind === STATES) { const list = []; for (let i = 0, n = v.getUint8(1); i < n; i++) list.push(readState(v, 2 + i * RECORD)); const at = performance.now() / 1000; for (const s of list) client.latest.set(s.slot, { s, at }); say('states', list); }
      else if (kind === PING) { const ms = (performance.now() - v.getUint32(1, true) / 10) ; client.rtt = client.rtt === null ? ms : client.rtt + (ms - client.rtt) * 0.25; say('rtt', ms); }
    };
    s.onclose = (e) => {
      if (ws !== s) return;
      ws = null;
      if (waiting) { waiting(fail(trouble || 'silent')); return; }
      if (client.link === 'over' || client.link === 'new') return;
      if (e.code === 4001) { end('elsewhere'); return; }
      if (e.code === 4002) { end('sent-away'); return; }
      if (e.code === 4003) { end('idle'); return; }
      if (client.link === 'on') { downAt = performance.now(); tries = 0; setLink('off'); }
      again();
    };
    s.onerror = () => {};
  }
  function again() {
    if (tries >= most) { end(trouble || 'lost'); return; }        // (five minutes awake: a laptop's sleep does not count)
    clearTimeout(timer);
    timer = setTimeout(connect, retry[Math.min(tries++, retry.length - 1)]);
  }
  function text(m) {
    if (m.type === 'welcome') {
      client.latest.clear();
      client.start = { map: m.map, spawn: m.spawn, route: m.route };
      Object.assign(client, { departures: !!m.departures, combat: client.combat !== false && m.combat === true, room: m.room, slot: m.slot, players: m.players, owner: m.owner ?? -1, locked: !!m.locked, teams: m.teams ?? null });
      clearTimeout(late); tries = 0; renewed = false;
      me = { ...me, room: m.room, token: m.token, create: undefined, reopen: m.reopen, key: m.key || me.key };
      if (m.key) mine(m.room, m.key);
      remember({ room: m.room, token: m.token, name: me.name, mode: me.mode, aircraft: me.aircraft, pass: me.pass, shown: client.players.find((p) => p.slot === client.slot)?.name });
      setLink('on'); waiting?.(m); say('players', m.players);
    } else if (m.type === 'players') {
      client.players = m.players; client.owner = m.owner ?? -1; client.teams = m.teams ?? null; for (const slot of client.latest.keys()) if (!m.players.some((p) => p.slot === slot)) client.latest.delete(slot);
      const mine = m.players.find((p) => p.slot === client.slot);
      me.team = mine?.team;      // (told again when the room is brought back)
      if (mine && mine.mode !== me.mode) { me.mode = mine.mode; remember({ room: me.room, token: me.token, name: me.name, mode: me.mode, aircraft: me.aircraft, pass: me.pass, shown: client.players.find((p) => p.slot === client.slot)?.name }); }
      say('players', m.players);
    } else if (m.type === 'combat' && client.combat) {
      if (m.kind === 'hit' || m.kind === 'return') {
        for (const p of client.players) {
          if (p.slot === m.to) p.hp = m.hp ?? 100;
          if (p.slot === m.from) p.score = m.score;
        }
      }
      say('combat', m);
    } else if (m.type === 'reopen') { me.reopen = m.reopen;      // (the room as it would be brought back after a restart: who was sent away is in it)
    } else if (m.type === 'lines') { client.lines = Array.isArray(m.ms) ? m.ms : []; say('lines', client.lines);
    } else if (m.type === 'no') {
      // (the session is not taken: a new one from the members' side, and only when that has none the player is asked)
      if (m.why === 'member' && me.session && !renewed && client.link !== 'on') { renewed = true; hello(true); return; }
      if (waiting) waiting(fail(m.why));
      else if (client.link === 'on') say('refused', m.why);
      else if (client.link === 'off') { if (m.why === 'busy' || (m.why === 'full' && performance.now() - downAt < HOLD_MS)) { trouble = m.why; ws.close(); } else end(m.why); }
    }
  }
  // a ping a second; a line that leaves four unanswered is dead, whatever the browser still believes (a changed Wi-Fi)
  const pulse = () => {
    if (!ws || ws.readyState !== 1 || client.link !== 'on') return;
    if (unanswered++ >= SILENT_PINGS) { const s = ws; s.onclose({ code: 1006 }); s.close(); return; }
    ping.setUint8(0, PING); ping.setUint32(1, Math.round(performance.now() * 10) >>> 0, true);
    ws.send(ping.buffer);
  };
  function startBeat() { clearInterval(beat); beat = setInterval(pulse, 1000); beat.unref?.(); }   // (the tests' Node)
  startBeat();
  return client;
}

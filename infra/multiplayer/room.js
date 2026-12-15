// One private, ephemeral room. No API or transport dependency. Both relay
// adapters deliver one logical clock, complete text messages or ArrayBuffers,
// and a socket with send, close and (where available) bufferedAmount.
import { CAP, MAX_PLAYERS, FLAGS, FRAME_BYTES, control, decode, frame, settings,
  validPlane, validSignal, validTicket } from '../../src/online/protocol.js';
import { Round } from './round.js';

const HELLO_MS = 9000, IDLE_MS = 45000, REJOIN_MS = 65000;
const SOCKET_BACKLOG = 65536;
const RATE = 28, BURST = 36;
const ticket = () => crypto.randomUUID().replaceAll('-', '');

function send(socket, data) {
  if ((socket.bufferedAmount || 0) > SOCKET_BACKLOG) {
    try { socket.close(4010, 'slow'); } catch { /* transport already gone */ }
    return;
  }
  try { socket.send(data); } catch { /* the close event reclaims the slot */ }
}

export class Room {
  constructor() {
    this.setup = null;
    this.round = null;
    this.links = new Map();
    this.seats = Array(MAX_PLAYERS).fill(null);
    this.scratch = frame();
    this.nextSweep = -1;
  }

  get idle() {
    return !this.setup && this.links.size === 0;
  }

  attach(socket, now) {
    this.sweep(now);
    if (this.links.size >= MAX_PLAYERS + 4) {
      socket.close(4003, 'busy');
      return;
    }
    this.links.set(socket, { joined: now, last: now, budget: BURST, faults: 0, pilot: null });
  }

  // A normal departure frees a seat. A broken network reserves that exact
  // seat for its original session to resume. Tickets never enter a broadcast.
  detach(socket, now, leave = false) {
    const link = this.links.get(socket);
    if (!link) return;
    this.links.delete(socket);
    const p = link.pilot;
    if (!p || p.socket !== socket) return;
    p.connected = false;
    p.socket = null;
    p.until = now + REJOIN_MS;
    if (leave) this.forget(p);
    this.announce();
    this.updateRound(now);
  }

  forget(p) {
    this.seats[p.id] = null;
    if (this.round) this.round.wait();
    if (!this.seats.some(Boolean)) this.setup = this.round = null;
  }

  reject(socket, now, reason) {
    send(socket, JSON.stringify({ t: 'error', reason }));
    this.detach(socket, now, true);
    try { socket.close(4003, reason); } catch { /* socket terminated */ }
  }

  sweep(now) {
    for (const [ws, link] of this.links) {
      if (now - link.last < (link.pilot ? IDLE_MS : HELLO_MS)) continue;
      this.detach(ws, now);
      try { ws.close(4010, 'idle'); } catch { /* socket terminated */ }
    }
    let expired = false;
    for (const p of this.seats) {
      if (p && !p.connected && p.until <= now) {
        this.forget(p);
        expired = true;
      }
    }
    if (expired) this.announce();
    this.nextSweep = now + 1000;
  }

  tick(now) {
    if (now >= this.nextSweep) this.sweep(now);
    this.updateRound(now);
  }

  updateRound(now, force = false) {
    if (!this.round) return;
    this.round.tick(now, this.seats[0], this.seats[1]);
    const packet = this.round.snapshot(now, force);
    if (packet) this.broadcast(JSON.stringify(packet));
  }

  broadcast(data, sender) {
    for (const p of this.seats) {
      if (!p?.connected || p === sender || (sender && (!p.flying || p.away))) continue;
      send(p.socket, data);
    }
  }

  roster() {
    return this.seats.filter(Boolean).map(({ id, plane, flying, connected, away }) => ({ id, plane, flying, connected, away }));
  }

  announce() {
    this.broadcast(JSON.stringify({ t: 'roster', pilots: this.roster() }));
  }

  handshake(socket, link, msg, now) {
    const reject = (why) => this.reject(socket, now, why);
    if (msg?.t !== 'hello' || !['create', 'join', 'resume'].includes(msg.kind)) return reject('protocol');
    const create = msg.kind === 'create';
    if (create && this.setup) return reject('busy');
    if (!create && !this.setup) return reject('closed');
    const options = create ? settings(msg.setup) : this.setup;
    if (!options || !validPlane(msg.plane, options.mode)) return reject(options?.mode === 'tag' ? 'jet' : 'protocol');
    let p;
    if (msg.kind === 'resume') {
      if (!validTicket(msg.ticket)) return reject('expired');
      p = this.seats.find((seat) => seat && seat.ticket === msg.ticket && seat.plane === msg.plane);
      if (!p) return reject('expired');
      if (p.socket) {
        // A half-open mobile connection may still be present. Its delayed
        // close must have no way of removing the new connection.
        this.links.delete(p.socket);
        try { p.socket.close(4001, 'replaced'); } catch { /* connection already closed */ }
      }
    } else {
      const index = this.seats.indexOf(null);
      if (index < 0 || index >= CAP[options.mode]) return reject('full');
      if (create) {
        this.setup = options;
        if (options.mode === 'tag') this.round = new Round();
      }
      p = this.seats[index] = { id: index, plane: msg.plane, ticket: ticket(), pose: null,
        flying: false, lastSignal: -Infinity, lastReset: -Infinity };
    }
    link.pilot = p;
    p.connected = true;
    p.socket = socket;
    p.away = false;
    send(socket, JSON.stringify({ t: 'welcome', id: p.id, ticket: p.ticket, setup: this.setup, pilots: this.roster() }));
    this.announce();
    this.updateRound(now, true);
  }

  receive(socket, raw, now) {
    const link = this.links.get(socket);
    if (!link) return;
    const refill = Math.max(0, now - link.last) * RATE / 1000;
    link.budget = Math.min(BURST, link.budget + refill);
    link.last = now;
    if (link.budget < 1) {
      if (++link.faults >= 24) this.reject(socket, now, 'rate');
      return;
    }
    link.budget--;
    const p = link.pilot;
    if (!p) return this.handshake(socket, link, control(raw), now);
    if (typeof raw !== 'string') {
      if (!p.flying || p.away) return;
      if (!(raw instanceof ArrayBuffer) || raw.byteLength !== FRAME_BYTES || !this.pose(p, new DataView(raw), now)) {
        if (++link.faults >= 8) this.reject(socket, now, 'protocol');
      }
      return;
    }

    const msg = control(raw);
    if (!msg) return this.reject(socket, now, 'protocol');
    switch (msg.t) {
      case 'ping':
        if (Number.isInteger(msg.at) && msg.at >= 0 && msg.at < 2 ** 32) {
          send(socket, JSON.stringify({ t: 'pong', at: msg.at }));
        }
        return;
      case 'leave':
        this.detach(socket, now, true);
        socket.close(1000, 'leave');
        return;
      case 'flight':
        if (!p.flying) {
          p.flying = true;
          this.announce();
        }
        break;
      case 'away':
        if (typeof msg.value !== 'boolean' || p.away === msg.value) return;
        p.away = msg.value;
        this.announce();
        break;
      case 'signal':
        if (!p.flying || !validSignal(msg.id) || now - p.lastSignal < 2000) return;
        p.lastSignal = now;
        this.broadcast(JSON.stringify({ t: 'signal', from: p.id, id: msg.id }));
        return;
      case 'ready':
        if (!this.round || !p.flying || p.away || !['waiting', 'result'].includes(this.round.phase)) return;
        this.round.markReady(p.id, now);
        if (this.round.phase === 'countdown') {
          for (const seat of this.seats) if (seat) seat.pose = null;
        }
        break;
      case 'shield':
        if (p.flying && !p.away && this.round?.phase === 'run') this.round.shield(p.id, now);
        break;
      default:
        this.reject(socket, now, 'protocol');
        return;
    }
    this.updateRound(now);
  }

  pose(p, view, now) {
    const next = this.scratch;
    if (!decode(view, next)) return false;
    const last = p.pose;
    const marked = !!(next.flags & FLAGS.reset);
    if (last) {
      const dt = now - last.at;
      if (dt < 22) return true; // coalesced TCP burst, never amplify duplicate sends
      const jump = Math.hypot(next.x - last.x, next.y - last.y, next.z - last.z) > dt * 1.05 + 80;
      // Admission and reconnect repeat the marker on a continuous track.
      // Spend the one-second jump allowance only on a real discontinuity.
      if (jump) {
        if (!marked || this.round || now - p.lastReset < 1000) return false;
        p.lastReset = now;
      } else if (this.round || p.marked) next.flags &= ~FLAGS.reset;
    }
    p.marked = marked;
    next.id = p.id;
    next.at = now;
    if (!p.pose) p.pose = frame();
    Object.assign(p.pose, next);
    // Neither seat nor time nor a discarded reset can be forged by a sender.
    view.setUint8(1, p.id);
    view.setUint8(2, next.flags);
    view.setUint32(4, now >>> 0, true);
    this.broadcast(view.buffer, p);
    return true;
  }
}

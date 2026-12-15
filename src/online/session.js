// One invitation-only socket. The lobby opens it, the flight keeps it, and
// closing the room or the page releases it. No polling, network or timers in a
// solo flight. A reconnect ticket stays in memory and is never copied to a URL.
import { CAP, FRAME_BYTES, HZ, FLAGS, decode, encode, control, frame, protocolCode, subprotocol,
  settings, validId, validPlane, validSignal, validTicket } from './protocol.js';
import { relayAddress } from './address.js';

const HANDSHAKE = 12000, PING = 4000, LOST = 14000, RETRY = 60000;
const delays = [500, 1000, 1800, 3200, 5000];
const statusMessages = {
  busy: 'Oda kodu kullanımda. Yeni bir oda kur.',
  closed: 'Oda bulunamadı. Kodu veya davet bağlantısını kontrol et.',
  full: 'Oda dolu. Bir pilot ayrılınca tekrar dene.',
  jet: 'Bu oda bir ışık düellosu. Bir jet seç ve tekrar dene.',
  protocol: 'Oyun sürümleri farklı. Sayfayı yenileyip tekrar dene.',
  rate: 'Çok sık istek gönderildi. Lütfen biraz bekle.',
  expired: 'Bağlantı süresi doldu. Menüden odaya tekrar katıl.',
  network: 'Oda sunucusuna ulaşılamadı. Bağlantını kontrol edip tekrar dene.',
  replaced: 'Oturum başka bir bağlantıda açıldı.',
  left: 'Odadan ayrıldın. Serbest uçuş sürüyor.',
};

function rosterOK(pilots, mode, id) {
  if (!Array.isArray(pilots) || pilots.length > CAP[mode]) return false;
  let mask = 0;
  for (const p of pilots) {
    if (!p || !validId(p.id) || p.id >= CAP[mode] || mask & (1 << p.id) || !validPlane(p.plane, mode)
        || typeof p.connected !== 'boolean' || typeof p.away !== 'boolean' || typeof p.flying !== 'boolean') return false;
    mask |= 1 << p.id;
  }
  return !!(mask & (1 << id));
}

const pair = (a, ok) => Array.isArray(a) && a.length === 2 && a.every(ok);
const bool = (x) => typeof x === 'boolean';
const ms = (x) => Number.isFinite(x) && x >= 0 && x <= 300000;
const rounded = (x) => Number.isInteger(x) && x >= 0 && x <= 100;
function roundOK(o) {
  return ['waiting', 'countdown', 'run', 'hold', 'result'].includes(o.phase)
    && Number.isSafeInteger(o.round) && ms(o.time) && ms(o.cooldown) && bool(o.extra)
    && pair(o.ready, bool) && pair(o.score, rounded) && pair(o.aligned, bool)
    && pair(o.meter, rounded) && pair(o.shield, ms) && pair(o.rest, ms)
    && (o.phase !== 'result' ? o.result == null : [-1, 0, 1].includes(o.result?.winner)
      && ['points', 'time', 'crash', 'draw', 'golden'].includes(o.result.reason));
}

export class OnlineSession {
  #env;
  #code;
  #ticket = '';
  #socket = null;
  #interval = null;
  #timeout = null;
  #retry = null;
  #lostAt = 0;
  #attempt = 0;
  #replyAt = 0;
  #hasFlight = false;
  #covered = false;
  #nextSend = 0;
  #lastSend = -Infinity;
  #idle = 0;
  #reset = 0;
  #out = new DataView(new ArrayBuffer(FRAME_BYTES));
  #incoming = frame();

  constructor({ code, plane, setup = null }, env = globalThis) {
    this.#env = env;
    this.address = relayAddress(env.location.origin);
    this.plane = plane;
    this.#code = code;
    this.setup = setup;
    this.id = -1;
    this.pilots = [];
    this.status = 'new';
    this.reason = '';
    this.round = null;
    this.latency = null;
    this.onChange = null;
    this.onPose = null;
    this.visibility = () => {
      if (this.status !== 'online') return;
      this.emit({ t: 'away', value: this.#covered || env.document.hidden });
      if (!env.document.hidden) this.heartbeat();
    };
    this.leaving = (event) => { if (!event.persisted) this.close(); };
  }

  get code() { return this.#code; }
  get message() { return statusMessages[this.reason] || statusMessages.network; }
  get online() { return this.status === 'online'; }

  connect() {
    if (this.status !== 'new') return;
    if (!this.address || !protocolCode(subprotocol(this.code))) return this.close('protocol');
    this.#env.document.addEventListener('visibilitychange', this.visibility);
    this.#env.addEventListener('pagehide', this.leaving);
    this.status = 'connecting';
    this.dial();
  }

  dial() {
    const env = this.#env;
    if (this.status === 'closed') return;
    if (this.#ticket && env.performance.now() - this.#lostAt > RETRY) return this.close('expired');
    let socket;
    try {
      socket = this.#socket = new env.WebSocket(this.address, subprotocol(this.code));
    } catch { this.interrupted(); return; }
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      if (socket !== this.#socket) return;
      const hello = { t: 'hello', plane: this.plane, kind: this.#ticket ? 'resume' : this.setup ? 'create' : 'join' };
      if (this.#ticket) hello.ticket = this.#ticket;
      else if (this.setup) hello.setup = this.setup;
      this.emit(hello);
    };
    socket.onmessage = (event) => {
      if (socket === this.#socket) this.receive(event.data);
    };
    socket.onerror = () => {}; // a browser also dispatches close after a failed upgrade
    socket.onclose = (event) => {
      if (socket !== this.#socket) return;
      if (event.code === 4001 || event.code === 4003) this.close(event.code === 4001 ? 'replaced' : 'protocol');
      else this.interrupted();
    };
    this.#timeout = env.setTimeout(() => this.interrupted(), HANDSHAKE);
  }

  receive(raw) {
    if (typeof raw !== 'string') {
      if (!this.online || !this.onPose || !(raw instanceof ArrayBuffer) || raw.byteLength !== FRAME_BYTES) return;
      const p = this.#incoming;
      if (decode(new DataView(raw), p) && p.id !== this.id) this.onPose(p, this.#env.performance.now());
      return;
    }
    const o = control(raw, 4096);
    if (!o) return this.close('protocol');
    if (o.t === 'error') return this.close(Object.hasOwn(statusMessages, o.reason) ? o.reason : 'network');
    const now = this.#env.performance.now();
    if (o.t === 'welcome') {
      const setup = settings(o.setup);
      if (this.online || !setup || !validTicket(o.ticket) || !validId(o.id) ||
          !rosterOK(o.pilots, setup.mode, o.id) || o.pilots.find((p) => p.id === o.id).plane !== this.plane ||
          (this.#ticket && this.id !== o.id) ||
          (this.setup && (setup.mode !== this.setup.mode || setup.spawn !== this.setup.spawn ||
            setup.map !== this.setup.map || setup.night !== this.setup.night || setup.destination !== this.setup.destination))) {
        return this.close('protocol');
      }
      this.#env.clearTimeout(this.#timeout);
      this.#timeout = null;
      this.id = o.id;
      this.#ticket = o.ticket;
      this.setup = setup;
      this.pilots = o.pilots;
      this.#lostAt = this.#attempt = 0;
      this.#replyAt = now;
      this.status = 'online';
      this.#interval = this.#env.setInterval(() => this.heartbeat(), PING);
      this.heartbeat();
      if (this.#hasFlight) this.enterFlight();
      if (this.#env.document.hidden || this.#covered) this.visibility();
      this.onChange?.('welcome');
      return;
    }
    if (!this.online) return;
    switch (o.t) {
      case 'pong':
        if (Number.isInteger(o.at)) {
          this.#replyAt = now;
          this.latency = Math.min(9999, (Math.round(now) - o.at) >>> 0);
        }
        break;
      case 'roster':
        if (!rosterOK(o.pilots, this.setup.mode, this.id)) return this.close('protocol');
        this.pilots = o.pilots;
        break;
      case 'round':
        if (this.setup.mode !== 'tag' || !roundOK(o)) return this.close('protocol');
        this.round = o;
        break;
      case 'signal':
        if (!validSignal(o.id) || !validId(o.from)) return;
        break;
      default: return;
    }
    this.onChange?.(o.t, o);
  }

  enterFlight() {
    this.#hasFlight = true;
    this.#nextSend = 0;
    this.noteReset();
    this.emit({ t: 'flight' });
  }

  // Pausing or covering a duel holds both pilots. A tab becoming visible
  // should not undo a still-open pause screen, even after a reconnect.
  setCovered(value) {
    if (value === this.#covered) return;
    this.#covered = value;
    if (this.online) this.emit({ t: 'away', value: value || !!this.#env.document.hidden });
  }

  emit(packet) {
    const ws = this.#socket;
    if (!ws || ws.readyState !== 1 || ws.bufferedAmount > 16384) return false;
    try { ws.send(JSON.stringify(packet)); return true; }
    catch { this.interrupted(); return false; }
  }

  // TCP can deliver two frames in one relay tick. Repeat the discontinuity
  // marker briefly in case the first lands inside the duplicate filter.
  noteReset() { this.#reset = 3; }

  sendPose(flight, flags, now, display = false, red = false) {
    const ws = this.#socket;
    if (!this.online || !this.#hasFlight || !ws || now < this.#nextSend || ws.readyState !== 1 || ws.bufferedAmount > 4096) return;
    // A parked or paused aircraft needs only a 2 Hz presence refresh. Keep
    // the 15 Hz deadline for changes, takeoff, resets and active light games.
    let idle = 0;
    if (this.setup.mode === 'free' && !this.#reset) {
      const v = flight.velocity;
      if (flags & FLAGS.paused) idle = 1;
      else if (flight.onGround && !flight.crashed && Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z) < .2) idle = 2;
    }
    if (idle && idle === this.#idle && now - this.#lastSend < 500) return;
    const interval = 1000 / HZ;
    this.#nextSend = Math.max(now + interval * 0.75, this.#nextSend + interval);
    if (!encode(this.#out, flight, flags | (this.#reset ? FLAGS.reset : 0), display, red)) return;
    try {
      ws.send(this.#out.buffer);
      this.#lastSend = now;
      this.#idle = idle;
      if (this.#reset) this.#reset--;
    }
    catch { this.interrupted(); }
  }

  heartbeat() {
    if (!this.online) return;
    const now = this.#env.performance.now();
    if (now - this.#replyAt > LOST) return this.interrupted();
    this.emit({ t: 'ping', at: Math.round(now) >>> 0 });
  }

  interrupted() {
    if (this.status === 'closed') return;
    this.drop();
    if (!this.#ticket) return this.close('network');
    const now = this.#env.performance.now();
    if (this.status !== 'retry') this.#lostAt = now;
    if (now - this.#lostAt > RETRY) return this.close('expired');
    this.status = 'retry';
    this.latency = null;
    this.onChange?.('retry');
    const delay = delays[Math.min(this.#attempt++, delays.length - 1)];
    this.#retry = this.#env.setTimeout(() => this.dial(), delay);
  }

  drop(code = 4010) {
    const env = this.#env;
    env.clearInterval(this.#interval);
    env.clearTimeout(this.#retry);
    env.clearTimeout(this.#timeout);
    this.#interval = this.#retry = this.#timeout = null;
    const old = this.#socket;
    this.#socket = null;
    if (old && old.readyState < 2) {
      try { old.close(code); } catch { /* already closing */ }
    }
  }

  close(reason = 'left') {
    if (this.status === 'closed') return;
    const open = this.online;
    this.status = 'closed';
    this.reason = reason;
    if (open && this.#socket?.readyState === 1) {
      try { this.#socket.send('{"t":"leave"}'); } catch { /* socket already closed */ }
    }
    this.drop(1000);
    this.#ticket = '';
    this.#env.document.removeEventListener('visibilitychange', this.visibility);
    this.#env.removeEventListener('pagehide', this.leaving);
    this.onChange?.('closed');
    this.onChange = this.onPose = null;
  }
}

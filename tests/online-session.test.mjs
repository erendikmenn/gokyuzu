// An isolated browser double using the real Room and actual control frames.
// Advance its clock explicitly, including lost/late events after reconnect.
import assert from 'node:assert/strict';
import { Room } from '../infra/multiplayer/room.js';
import { OnlineSession } from '../src/online/session.js';
import { roomCode, protocolCode } from '../src/online/protocol.js';

const code = roomCode();
const setup = { map: 'ist', spawn: 'IST-AIR-BOGAZ', mode: 'free', night: false };
const room = new Room(), queue = [], timers = new Set();
let now = 1000;

function flush(ms = 0) {
  now += ms;
  room.tick(now);
  for (const timer of [...timers]) {
    if (now >= timer.next && timers.has(timer)) {
      if (timer.interval) timer.next = now + timer.interval; else timers.delete(timer);
      timer.fn();
    }
  }
  let runaway = 0;
  while (queue.length) {
    assert.ok(++runaway < 200, 'bounded traffic');
    queue.shift()();
  }
}

function browser(plane, options) {
  const sockets = [];
  class Socket {
    constructor(url, protocol) {
      assert.equal(url, 'ws://localhost:9999/mp/v1');
      assert.equal(protocolCode(protocol), code);
      this.readyState = 0;
      this.bufferedAmount = 0;
      this.server = {
        send: (text) => queue.push(() => this.onmessage({ data: text })),
        close: (status) => queue.push(() => this.close(status)),
      };
      sockets.push(this);
      queue.push(() => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        room.attach(this.server, now);
        this.onopen();
      });
    }
    send(data) {
      const blob = typeof data === 'string' ? data : data.slice(0);
      queue.push(() => room.receive(this.server, blob, now));
    }
    close(status) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      queue.push(() => { room.detach(this.server, now, status === 1000); this.onclose({ code: status }); });
    }
  }
  const env = Object.assign(new EventTarget(), {
    WebSocket: Socket, document: new EventTarget(), location: new URL('http://localhost:9999/'),
    performance: { now: () => now },
    setTimeout(fn, ms) { const t = { next: now + ms, fn }; timers.add(t); return t; },
    setInterval(fn, ms) { const t = { next: now + ms, fn, interval: ms }; timers.add(t); return t; },
    clearTimeout(t) { timers.delete(t); }, clearInterval(t) { timers.delete(t); },
  });
  const s = new OnlineSession({ code, plane, setup: options }, env);
  s.connect(); flush();
  return { s, env, sockets };
}

const a = browser('a320neo', setup), b = browser('nf5');
assert.ok(a.s.online && b.s.online);
assert.equal(a.s.pilots.length, 2);
assert.equal(b.s.id, 1);
assert.equal(JSON.stringify(a.s).includes(room.seats[0].ticket), false);
assert.equal(JSON.stringify(a.s).includes(code), false);
assert.equal(a.s.code, code);
a.s.enterFlight(); b.s.enterFlight(); flush();
let frames = 0;
b.s.onPose = (s) => { assert.equal(s.id, 0); assert.equal(s.y, 1200); frames++; };
for (let i = 0; i < 120; i++) {
  a.s.sendPose({ position: { x: i, y: 1200, z: 0 }, velocity: { x: 60, y: 0, z: 0 },
    quaternion: { x: 0, y: 0, z: 0, w: 1 } }, 0, now);
  flush(1000 / 60);
}
assert.ok(frames >= 29 && frames <= 31);
const stopped = { position: { x: 120, y: 1200, z: 0 }, onGround: true, velocity: { x: 0, y: 0, z: 0 },
  quaternion: { x: 0, y: 0, z: 0, w: 1 } };
let was = frames;
for (let i = 0; i < 120; i++) {
  a.s.sendPose(stopped, 0, now);
  flush(1000 / 60);
}
assert.ok(frames - was >= 3 && frames - was <= 5, 'idle pilots need only two updates per second');
was = frames;
stopped.velocity.x = 5;
for (let i = 0; i < 10; i++) {
  a.s.sendPose(stopped, 0, now);
  flush(1000 / 60);
}
assert.ok(frames - was >= 2, 'movement immediately restores flight cadence');
b.env.document.hidden = true;
b.env.document.dispatchEvent(new Event('visibilitychange')); flush();
assert.equal(a.s.pilots[1].away, true);
b.env.document.hidden = false;
b.env.document.dispatchEvent(new Event('visibilitychange')); flush();
assert.equal(a.s.pilots[1].away, false);
b.sockets[0].close(1006); flush();
assert.equal(b.s.status, 'retry');
assert.equal(a.s.pilots[1].connected, false);
flush(600);
assert.ok(b.s.online);
assert.equal(b.sockets.length, 2);
assert.equal(b.s.id, 1);
assert.equal(a.s.pilots[1].connected, true);
assert.equal(a.s.pilots[1].flying, true);
b.sockets[0].onclose({ code: 4001 });
assert.ok(b.s.online, 'late close from stale socket ignored');
b.env.dispatchEvent(new Event('pagehide')); flush();
assert.equal(b.s.status, 'closed');
assert.equal(a.s.pilots.length, 1);
a.s.close();
flush();
assert.ok(room.idle);
assert.equal(timers.size, 0);
const gone = browser('f16');
assert.equal(gone.s.status, 'closed');
assert.equal(gone.s.reason, 'closed');
assert.equal(timers.size, 0);

const x = browser('f16', { ...setup, mode: 'tag' }), y = browser('f22');
x.s.enterFlight(); y.s.enterFlight();
x.s.emit({ t: 'ready' }); y.s.emit({ t: 'ready' });
flush();
assert.equal(x.s.round.phase, 'countdown');
flush(3000);
assert.equal(y.s.round.phase, 'run');
assert.deepEqual(x.s.round, y.s.round);
y.s.setCovered(true); flush();
assert.equal(x.s.round.phase, 'hold');
y.env.document.hidden = false;
y.env.document.dispatchEvent(new Event('visibilitychange')); flush();
assert.equal(x.s.round.phase, 'hold');
y.s.setCovered(false); flush();
assert.equal(x.s.round.phase, 'countdown');
flush(3000);
assert.equal(x.s.round.phase, 'run');
y.sockets[0].onmessage({ data: '{"t":"round","score":[99,99]}' });
flush();
assert.equal(y.s.status, 'closed');
assert.equal(y.s.reason, 'protocol');
assert.equal(x.s.round.phase, 'waiting');
x.s.close(); flush();
assert.equal(timers.size, 0);
console.log('PASS online session pairing, movement, visibility, resume, leaving, rejections and ready clock');

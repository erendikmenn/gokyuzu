// Transport-free membership and rate controls. A fake socket stores just the
// bytes each browser is allowed to see, including after a reconnect race.
import assert from 'node:assert/strict';
import { Room } from '../infra/multiplayer/room.js';
import { encode, decode, frame, FRAME_BYTES, FLAGS, validTicket, MAX_PLAYERS } from '../src/online/protocol.js';

const setup = { mode: 'free', map: 'tr', spawn: 'TR-AIR-IZM', night: false };
const start = 10000;
const join = (room, kind, extra = {}, at = start) => {
  const inbox = [];
  const socket = {
    inbox, closed: 0,
    send(packet) { inbox.push(typeof packet === 'string' ? JSON.parse(packet) : packet.slice(0)); },
    close(code) { this.closed = code; },
    latest(t) { return inbox.findLast((m) => m.t === t); },
    tx(t, args = {}, time = at) { room.receive(socket, JSON.stringify({ t, ...args }), time); },
  };
  room.attach(socket, at);
  if (kind) socket.tx('hello', { kind, plane: 'f16', setup, ...extra });
  return socket;
};
const sample = (x = 3, flags = 0) => {
  const d = new DataView(new ArrayBuffer(FRAME_BYTES));
  encode(d, { position: { x, y: 600, z: -4 }, quaternion: { x: 0, y: 0, z: 0, w: 1 },
    velocity: { x: 0, y: 0, z: -98 } }, flags);
  d.setUint8(1, 7); d.setUint32(4, 1234, true);
  return d.buffer;
};

{
  const room = new Room();
  const host = join(room, 'create');
  host.tx('flight');
  // The client repeats reset markers on entry and recovery from a drop.
  for (let i = 0; i < 3; i++) room.receive(host, sample(i, FLAGS.reset), start + 70 * i);
  room.receive(host, sample(45000, FLAGS.reset), start + 350);
  assert.equal(room.seats[0].pose.x, 45000, 'the first actual regroup must still work');
  assert.ok(room.seats[0].pose.flags & FLAGS.reset);
  room.receive(host, sample(90000, FLAGS.reset), start + 420);
  assert.equal(room.seats[0].pose.x, 45000, 'a second immediate jump is dropped');
  room.receive(host, sample(90000, FLAGS.reset), start + 1550);
  assert.equal(room.seats[0].pose.x, 90000, 'the limit expires before the next enabled regroup');
}

{
  const room = new Room();
  const trip = { ...setup, destination: 'ANK' };
  const host = join(room, 'create', { setup: trip });
  const friend = join(room, 'join', { setup: { ...trip, destination: 'IST' } });
  assert.deepEqual(friend.latest('welcome').setup, trip, 'guest cannot change the shared route');
  const previous = host.latest('welcome');
  room.detach(host, start + 300);
  const back = join(room, 'resume', { ticket: previous.ticket }, start + 400);
  assert.deepEqual(back.latest('welcome').setup, trip, 'reconnect preserves route');
  const old = join(new Room(), 'create');
  assert.deepEqual(old.latest('welcome').setup, setup, 'v1 room without a destination');
  assert.equal(join(new Room(), 'create', { setup: { ...trip, map: 'ist' } }).latest('error').reason, 'protocol');
}

{
  const room = new Room();
  assert.equal(join(room, 'join').latest('error').reason, 'closed');
  assert.equal(join(room, 'create', { plane: 'constructor' }).latest('error').reason, 'protocol');
  assert.equal(room.idle, true);
  const host = join(room, 'create', { plane: 'kaan' });
  assert.equal(host.latest('welcome').id, 0);
  assert.ok(validTicket(host.latest('welcome').ticket));
  assert.equal(join(room, 'create').latest('error').reason, 'busy');
  const friend = join(room, 'join', { plane: 'b737', setup: { map: 'sf' }, name: 'invalid', id: 0 });
  const seat = friend.latest('welcome');
  assert.equal(seat.id, 1);
  assert.deepEqual(seat.setup, setup);
  assert.equal(host.latest('roster').pilots.length, 2);
  assert.ok(!JSON.stringify(host.inbox).includes(seat.ticket));
  assert.ok(!JSON.stringify(friend.inbox).includes(host.latest('welcome').ticket));
  assert.ok(!JSON.stringify(host.inbox).includes('invalid'));
  host.tx('flight');
  room.receive(host, sample(), start + 50);
  assert.ok(!friend.inbox.some((p) => p instanceof ArrayBuffer), 'lobby receives no live frames');
  friend.tx('flight');
  room.receive(host, sample(), start + 120);
  const snap = frame();
  assert.ok(decode(new DataView(friend.inbox.at(-1)), snap));
  assert.equal(snap.id, 0);
  assert.equal(snap.stamp, start + 120);
  assert.equal(snap.x, 3);
  room.receive(host, sample(80000), start + 190);
  assert.equal(room.seats[0].pose.x, 3, 'impossible jump dropped');
  assert.equal(friend.inbox.filter((p) => p instanceof ArrayBuffer).length, 1);
  friend.tx('signal', { id: 2, other: 'data' }, start + 220);
  friend.tx('signal', { id: 3 }, start + 225);
  assert.deepEqual(host.latest('signal'), { t: 'signal', from: 1, id: 2 });
  friend.tx('signal', { id: 200 }, start + 2500);
  assert.equal(host.latest('signal').id, 2);
  friend.tx('away', { value: true }, start + 2600);
  room.receive(host, sample(), start + 2800);
  assert.equal(friend.inbox.filter((p) => p instanceof ArrayBuffer).length, 1);
  room.detach(friend, start + 3000);
  assert.equal(host.latest('roster').pilots[1].connected, false);
  const stolen = join(room, 'resume', { ticket: '0'.repeat(32) }, start + 3100);
  assert.equal(stolen.latest('error').reason, 'expired');
  const correct = { plane: 'b737', ticket: seat.ticket };
  const back = join(room, 'resume', correct, start + 3130);
  assert.equal(back.latest('welcome').id, 1);
  const newer = join(room, 'resume', correct, start + 3240);
  assert.equal(back.closed, 4001);
  room.detach(back, start + 3270);
  assert.equal(room.seats[1].socket, newer);
  newer.tx('leave', {}, start + 3300);
  assert.equal(host.latest('roster').pilots.length, 1);
  const again = join(room, 'join', { plane: 'f35' }, start + 3400);
  assert.equal(again.latest('welcome').id, 1);
  host.tx('leave', {}, start + 3500);
  assert.equal(room.setup.map, 'tr', 'the room survives the creator');
  room.tick(start + 50000);
  assert.equal(again.closed, 4010);
  room.tick(start + 120000);
  assert.ok(room.idle);
}
{
  const room = new Room();
  const empty = join(room);
  room.tick(start + 9999);
  assert.equal(empty.closed, 4010);
  const clients = [join(room, 'create')];
  for (let i = 1; i < MAX_PLAYERS; i++) clients.push(join(room, 'join'));
  assert.equal(join(room, 'join').latest('error').reason, 'full');
  const bad = clients[1];
  bad.tx('flight');
  for (let i = 0; i < 10; i++) room.receive(bad, new ArrayBuffer(2), start + i);
  assert.equal(bad.closed, 4003);
  const spam = clients[3];
  for (let i = 0; i < 100; i++) spam.tx('ping', { at: 7 });
  assert.equal(spam.latest('error').reason, 'rate');
  const slow = clients[2];
  slow.bufferedAmount = 100000;
  slow.tx('ping', { at: 50 });
  assert.equal(slow.closed, 4010);
  assert.equal(clients[0].closed, 0);
}
{
  const room = new Room();
  const a = join(room, 'create', { setup: { ...setup, mode: 'tag' } });
  assert.equal(join(room, 'join', { plane: 'a320neo' }).latest('error').reason, 'jet');
  const b = join(room, 'join');
  assert.equal(join(room, 'join').latest('error').reason, 'full');
  a.tx('ready');
  assert.deepEqual(room.round.ready, [false, false]);
  a.tx('flight'); b.tx('flight'); a.tx('ready'); b.tx('ready');
  assert.equal(a.latest('round').phase, 'countdown');
  room.tick(start + 3000);
  assert.equal(a.latest('round').phase, 'run');
  a.tx('shield', {}, start + 3040);
  assert.equal(b.latest('round').shield[0], 2400);
  b.tx('away', { value: true }, start + 4000);
  assert.equal(a.latest('round').phase, 'hold');
  b.tx('away', { value: false }, start + 6000);
  assert.equal(a.latest('round').phase, 'countdown');
  b.tx('leave', {}, start + 6300);
  assert.equal(a.latest('round').phase, 'waiting');
  a.tx('score', { points: 9000 });
  assert.equal(a.latest('error').reason, 'protocol');
  assert.ok(room.idle);
}
console.log('PASS online room capacity, validation, framing, signals, tickets, reconnect, backpressure and shared tag');

// The online rooms' rules (infra/online/room.mjs), by hand and without sockets.   Run: node tests/online-room.test.mjs
import assert from 'node:assert/strict';
import { createRooms, LIMITS } from '../infra/online/room.mjs';
import { HOLD_MS, PING, RECORD, STATE, STATES, VERSION, readState, writeState } from '../src/online/protocol.js';

let t = 0;
const rooms = createRooms({ now: () => t });
function player(ip = '10.0.0.2') {
  const p = { texts: [], states: [], closed: null, owes: 0 };
  p.link = rooms.open({ ip, waiting: () => p.owes, close: (code) => { p.closed = code; }, send: (d) => { if (typeof d === 'string') p.texts.push(JSON.parse(d)); else if (d[0] === STATES) { const v = new DataView(d.buffer); for (let i = 0; i < d[1]; i++) p.states.push(readState(v, 2 + i * RECORD)); } else p.pong = d; } });
  p.say = (m) => p.link.message(Buffer.from(typeof m === 'string' ? m : JSON.stringify(m)), false);
  p.enter = (o) => { p.say({ type: 'enter', version: VERSION, name: 'Ada', aircraft: 'f16', mode: 'unarmed', ...o }); p.me = p.texts.findLast((m) => m.type === 'welcome'); return p; };
  p.fly = (x, o = {}) => { const b = Buffer.alloc(1 + RECORD); b[0] = STATE; writeState(new DataView(b.buffer, b.byteOffset), 1, { slot: 7, epoch: 1, flags: 0, t: t / 1000, pos: { x, y: 500, z: 0 }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, gear: 0, burner: 0, throttle: 0, rotor: 0, ...o }); p.link.message(b, true); };
  p.last = (type) => p.texts.findLast((m) => m.type === type);
  return p;
}
const create = { map: 'ist', night: true, spawn: 'LTFM-35L' };

const a = player().enter({ create });
assert.ok(a.me && a.me.slot === 0 && a.me.map === 'ist' && a.me.night === true);
const room = a.me.room;
assert.equal(room.length, 22);
const b = player('10.0.0.3').enter({ room, name: '  Işık  ', aircraft: 'uh60', mode: 'ghost' });
assert.deepEqual(a.last('players').players.map((p) => [p.slot, p.name, p.mode, p.here]), [[0, 'Ada', 'unarmed', true], [1, 'Işık', 'ghost', true]]);
assert.ok(!JSON.stringify(a.texts).includes(b.me.token), 'a place\'s token is its player\'s alone');
assert.ok(!JSON.stringify(rooms.info(room)).includes(a.me.token) && rooms.info(room).free === 6);

// ---- places are passed on to the others only, under the sender's own number
a.fly(100); rooms.tick();
assert.equal(a.states.length, 0); assert.equal(b.states.length, 1); assert.equal(b.states[0].slot, 0); assert.equal(b.states[0].pos.x, 100);
rooms.tick(); assert.equal(b.states.length, 1, 'once');
t += 33; a.fly(5000); rooms.tick(); assert.equal(b.states.length, 1, 'nobody flies 5 km in 33 ms');
t += 1200; a.fly(5000, { epoch: 2 }); rooms.tick(); assert.equal(b.states.length, 2, 'a new start may be anywhere');
b.owes = LIMITS.waiting + 1; t += 33; a.fly(5001, { epoch: 2 }); rooms.tick(); assert.equal(b.states.length, 2, 'a line that is behind is spared'); b.owes = 0;

// ---- who comes later sees where the others are at once; eight, and no ninth
const more = Array.from({ length: 6 }, (_, i) => player('10.0.0.4').enter({ room, name: '' }));
assert.equal(more[0].states.length, 1); assert.equal(more[5].me.slot, 7); assert.equal(more[0].last('players').players[2].name, 'Pilot 3');
assert.equal(player().enter({ room }).last('no').why, 'full');

// ---- the connection drops: the place waits, only its own player gets it, then it is free
b.link.closed();
assert.equal(a.last('players').players[1].here, false);
assert.equal(player().enter({ room, token: 'x'.repeat(22) }).last('no').why, 'full');
const b2 = player('10.0.0.3').enter({ room, name: 'Işık', aircraft: 'uh60', mode: 'ghost', token: b.me.token });
assert.equal(b2.me.slot, 1);
const b3 = player('10.0.0.3').enter({ room, token: b.me.token });
assert.equal(b2.closed, 4001, 'the older tab is told'); assert.equal(b3.me.slot, 1);
b2.fly(3); b2.say({ type: 'leave' }); assert.equal(a.last('players').players.length, 8, 'the older line has no say any more');
b2.link.closed(); assert.equal(a.last('players').players[1].here, true, 'the older line\'s end does not take the newer one\'s place');
b3.link.closed(); t += HOLD_MS + 1; rooms.tick();
assert.equal(a.last('players').players.length, 7);
assert.equal(player('10.0.0.9').enter({ room }).me.slot, 1);

// ---- what hangs under the wings: only what fits that aircraft, told to everybody, kept by whoever comes back
{
  const p = player('10.0.2.1').enter({ create, aircraft: 'f16', mode: 'armed', stores: '9:aim120c,1:aim120c' }), of = (q, slot = 0) => q.last('players').players.find((x) => x.slot === slot).stores;
  assert.equal(of(p), '1:aim120c,9:aim120c'); const q = player('10.0.2.2').enter({ room: p.me.room, aircraft: 'a320neo', stores: '1:aim120c' });
  assert.equal(q.me.players[0].stores, '1:aim120c,9:aim120c', 'whoever comes later sees it too'); assert.equal(of(q, 1), '', 'an airliner carries nothing');
  for (const bad of ['5:mk82', '1:nuke', '99:mk82', '<b>', 'x'.repeat(201), 7, null, { toString: 1 }, ['1:aim120c'], undefined]) { t += 3000; p.say({ type: 'stores', stores: bad }); assert.equal(of(q), '', JSON.stringify(bad)); p.say({ type: 'stores', stores: '1:aim120c' }); assert.equal(of(q), '1:aim120c'); }
  const n = q.texts.length; t += 3000; p.say({ type: 'stores', stores: '1:aim120c' }); assert.equal(q.texts.length, n, 'the same again: nobody is told');
  assert.equal(p.closed, null); p.link.closed(); player('10.0.2.1').enter({ room: p.me.room, token: p.me.token, stores: '2:aim9x' }); assert.equal(of(q), '2:aim9x');
}
// ---- choices, names and nonsense
a.say({ type: 'mode', mode: 'armed' }); assert.equal(a.last('players').players[0].mode, 'armed');
a.say({ type: 'mode', mode: 'ghost' }); assert.equal(a.last('no').why, 'wait');
for (const [o, why] of [[{ name: 'x'.repeat(17) }, 'name-long'], [{ name: '<b>hey</b>' }, 'name-chars'], [{ aircraft: 'ufo' }, 'bad'], [{ mode: 'god' }, 'bad'], [{ version: 0 }, 'version'], [{ room: 'nope', create: undefined }, 'gone'], [{ create: { map: 'world', spawn: 'x' } }, 'bad'], [{ create: { map: 'sf', spawn: '../x' } }, 'bad'], [{ create: { map: 'sf', spawn: { toString: 1 } } }, 'bad'], [{ create: { map: 'sf', spawn: ['KSFO'] } }, 'bad'], [{ create: { map: 'sf', spawn: null } }, 'bad'], [{ create: undefined, room: { toString: 1 } }, 'gone'], [{ name: { toString: 1 } }, 'name-chars']]) {
  const p = player('10.0.1.1').enter({ create, ...o }); assert.equal(p.last('no')?.why, why, JSON.stringify(o)); assert.ok(!p.me);
}
const noisy = player('10.0.1.2').enter({ room: undefined, create });
for (const junk of ['{', 'null', '5', '{"type":"mode","mode":"x"}', 'x'.repeat(2000)]) noisy.say(junk);
assert.equal(noisy.closed, null);
for (let i = 0; i < LIMITS.strikes + LIMITS.stateBurst; i++) noisy.fly(i % 5);
assert.equal(noisy.closed, 1008, 'a flood is cut off');
const pinger = player('10.0.1.3'); pinger.link.message(Buffer.from([PING, 1, 2, 3, 4]), true); assert.deepEqual([...pinger.pong], [PING, 1, 2, 3, 4]);

// ---- a line that stalls now and then is no flood
const slow = player('10.0.1.4').enter({ create });
for (let n = 0; n < 12; n++) { t += 300000; for (let i = 0; i < 90; i++) slow.fly(i % 5); }
assert.equal(slow.closed, null);

// ---- the server was started again: who was inside brings the room back, the others find it there
const lost = 'r'.repeat(22), reopen = { map: 'tr', night: true, spawn: 'LTAC-03R' };
assert.equal(player('10.0.1.5').enter({ room: lost }).last('no').why, 'gone');
assert.equal(player('10.0.1.5').enter({ room: lost, token: 'old', reopen }).me.room, lost);
const second = player('10.0.1.6').enter({ room: lost, token: 'old', reopen }); assert.equal(second.me.slot, 1); assert.equal(second.me.map, 'tr');

// ---- what the others learn, and what is not believed
const c1 = player('10.9.9.1').enter({ create }), c2 = player('10.9.9.2').enter({ room: c1.me.room });
assert.deepEqual(Object.keys(c2.me.players[0]).sort(), ['aircraft', 'here', 'mode', 'name', 'slot', 'stores'], 'no address, no token');
assert.deepEqual(Object.keys(rooms.info(c1.me.room).players[0]).sort(), ['aircraft', 'mode', 'name']);
assert.ok(!JSON.stringify([c2.texts, rooms.info(c1.me.room)]).includes('10.9.9.'));
const got = () => { const n = c2.states.length; rooms.tick(); return c2.states.length - n; };
c1.fly(1, { flags: 255 }); assert.equal(got(), 1); assert.equal(c2.states.at(-1).flags, 63, 'only the flags there are');
for (const pos of [{ x: 3e6, y: 500, z: 0 }, { x: 0, y: 500, z: -3e6 }, { x: 0, y: 50000, z: 0 }, { x: 0, y: -600, z: 0 }]) { const p = player('10.9.9.3').enter({ room: c1.me.room }); p.fly(0, { pos }); assert.equal(got(), 0, JSON.stringify(pos)); p.say({ type: 'leave' }); }
t += 2000; c1.fly(90000, { epoch: 2 }); assert.equal(got(), 1); t += 500; c1.fly(1, { epoch: 3 }); assert.equal(got(), 0, 'one new start a second');
const talker = player('10.9.9.4').enter({ room: c1.me.room }), before = talker.texts.length;
talker.say(`{"type":"mode","mode":"ghost","x":"${'x'.repeat(LIMITS.textBytes)}"}`); assert.equal(talker.texts.length, before, 'too long to be read');
for (let i = 0; i < 50; i++) talker.link.message(Buffer.from([PING, i, 0, 0, 0]), true);
assert.ok(talker.pong[1] < LIMITS.textBurst, 'pings have a limit');
const asker = player('10.9.9.4'); for (let i = 0; i < 50; i++) asker.say({ type: 'enter', version: 0 });
assert.equal(asker.texts.length, LIMITS.textBurst, 'and so have texts');

// ---- nobody comes and goes without end
let inside = 0;
for (let i = 0; i < 200; i++) { const p = player('10.9.9.5').enter({ room: c1.me.room }); if (p.me) { inside++; p.say({ type: 'leave' }); } else assert.equal(p.last('no').why, 'busy'); }
assert.equal(inside, LIMITS.entryBurst); t += 1100; assert.ok(player('10.9.9.5').enter({ room: c1.me.room }).me);

// ---- rooms run out, and nobody makes them without end
for (let i = 0; i < LIMITS.roomsPerIp; i++) assert.ok(player('10.0.2.1').enter({ create }).me);
assert.equal(player('10.0.2.1').enter({ create }).last('no').why, 'busy');
const alone = player('10.0.3.1').enter({ create }), id = alone.me.room;
alone.say({ type: 'leave' }); assert.equal(alone.closed, 1000);
t += LIMITS.emptyMs - 10; rooms.tick(); assert.ok(rooms.info(id)); t += 20; rooms.tick(); assert.equal(rooms.info(id), null);
for (let i = 0; i < 2 * LIMITS.rooms; i++) player(`10.8.0.${i}`).enter({ create });
assert.equal(rooms.size, LIMITS.rooms, 'and not from many addresses either');

// ---- members: three rooms in ten minutes, one place at a time, and an empty room makes way when the server is full
{
  const few = createRooms({ now: () => t, limits: { ...LIMITS, rooms: 2 } });
  const member = (id, ip) => { const p = { texts: [], closed: null }; p.link = few.open({ ip, member: { id }, waiting: () => 0, close: (c) => { p.closed = c; p.link.closed(); }, send: (d) => { if (typeof d === 'string') p.texts.push(JSON.parse(d)); } }); p.enter = (o) => { p.link.message(Buffer.from(JSON.stringify({ type: 'enter', version: VERSION, name: id, aircraft: 'f16', mode: 'unarmed', ...o })), false); return p.texts.findLast((m) => m.type === 'welcome' || m.type === 'no'); }; return p; };
  const one = member('ada', '10.1.0.1'), first = one.enter({ create }), two = member('ada', '10.1.0.2'), second = two.enter({ create });
  assert.equal(second.type, 'welcome'); assert.equal(one.closed, 4001, 'the older line of the same member goes'); assert.equal(few.info(first.room).free, 8);
  const can = member('can', '10.1.0.3'); assert.equal(can.enter({ create }).type, 'welcome', 'the empty room makes way'); assert.equal(few.info(first.room), null);
  const again = member('ada', '10.1.0.4').enter({ room: second.room }); assert.equal(again.slot, second.slot, 'the same room: the same place, without its token'); assert.equal(two.closed, 4001);
  assert.equal(member('ece', '10.1.0.5').enter({ create }).why, 'busy', 'rooms with people in them stay');
  const thief = member('ece', '10.1.0.5').enter({ room: second.room, token: again.token }); assert.notEqual(thief.slot, again.slot, "another member's token opens nothing");
  const many = createRooms({ now: () => t }), made = Array.from({ length: 5 }, (_, i) => { let said = null; const l = many.open({ ip: `10.2.0.${i}`, member: { id: 'x' }, waiting: () => 0, close: () => {}, send: (d) => { if (typeof d === 'string') said ||= JSON.parse(d); } }); l.message(Buffer.from(JSON.stringify({ type: 'enter', version: VERSION, name: 'x', aircraft: 'f16', mode: 'unarmed', create })), false); return said.type; });
  assert.deepEqual(made, ['welcome', 'welcome', 'welcome', 'no', 'no'], 'from whatever address');
}
console.log('online-room ok');

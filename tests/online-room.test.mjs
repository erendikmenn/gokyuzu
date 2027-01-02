// The online rooms' rules (infra/online/room.mjs), by hand and without sockets.   Run: node tests/online-room.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRooms, LIMITS } from '../infra/online/room.mjs';
import { HOLD_MS, PING, RECORD, STATE, STATES, VERSION, readState, writeState } from '../src/online/protocol.js';

let t = 0;
let rooms = createRooms({ now: () => t });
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
assert.equal(b2.closed, 4001, 'the older tab is told'); assert.deepEqual(a.texts.filter((m) => m.type === 'players').slice(-2).map((m) => m.players[1].here), [false, true], 'a new line for the others too: how long it is has to be learnt anew'); assert.equal(b3.me.slot, 1);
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
const first = player('10.0.1.5').enter({ create: { map: 'tr', night: true, spawn: 'LTAC-03R' } }).me, lost = first.room, { reopen } = first; rooms.forget(lost);
assert.equal(player('10.0.1.5').enter({ room: lost, token: 'old', reopen: { ...reopen, map: 'sf' } }).last('no').why, 'gone', 'no other room under that link');
assert.equal(player('10.0.1.5').enter({ room: lost }).last('no').why, 'gone');
assert.equal(player('10.0.1.5').enter({ room: lost, token: 'old', reopen }).me.room, lost);
const second = player('10.0.1.6').enter({ room: lost, token: 'old', reopen }); assert.equal(second.me.slot, 1); assert.equal(second.me.map, 'tr');

// ---- what the others learn, and what is not believed
const c1 = player('10.9.9.1').enter({ create }), c2 = player('10.9.9.2').enter({ room: c1.me.room });
assert.deepEqual(Object.keys(c2.me.players[0]).sort(), ['aircraft', 'here', 'mark', 'mode', 'name', 'slot', 'stores'], 'no address, no token');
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
for (let i = 0; i < 200; i++) { const p = player('10.9.9.5').enter({ room: c1.me.room }); if (p.me) { inside++; p.say({ type: 'leave' }); } else assert.equal(p.last('no').why, 'slow'); }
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
rooms = createRooms({ now: () => t });      // (the one above is full)
// ---- a password: asked of everybody but whoever is inside already, not to be guessed, nowhere to be read
{
  assert.equal(player('10.3.0.1').enter({ create, pass: 'kısa1' }).last('no').why, 'pass', 'too short'); assert.equal(player('10.3.0.1').enter({ create, pass: { toString: 1 } }).last('no').why, 'pass');
  const host = player('10.3.0.2').enter({ create, pass: 'boğaz 42' }), at = host.me.room; assert.equal(host.me.locked, true); assert.equal(rooms.info(at).locked, true);
  assert.ok(!JSON.stringify([host.texts, rooms.info(at)]).includes('boğaz'), 'the password is told to nobody');
  const guest = player('10.3.0.3'); assert.equal(guest.enter({ room: at }).last('no').why, 'pass'); assert.equal(guest.enter({ room: at, pass: 'bogaz 42' }).last('no').why, 'pass');
  assert.ok(guest.enter({ room: at, pass: 'boğaz 42'.normalize('NFD') }).me, 'however the keyboard writes its letters');
  guest.link.closed(); assert.equal(player('10.3.0.3').enter({ room: at, token: guest.me.token }).me.slot, guest.me.slot, 'whoever was inside comes back without it');
  const thief = player('10.3.0.4'); for (let i = 0; i < LIMITS.passTries; i++) assert.equal(thief.enter({ room: at, pass: `guess${i}` }).last('no').why, 'pass');
  assert.equal(thief.enter({ room: at, pass: 'boğaz 42' }).last('no').why, 'slow', 'after five wrong ones even the right one waits'); assert.ok(player('10.3.0.5').enter({ room: at, pass: 'boğaz 42' }).me, 'but not somebody else\'s');
  t += LIMITS.passMs + 1; assert.ok(thief.enter({ room: at, pass: 'boğaz 42' }).me);
  assert.equal(rooms.info(at).players.length, 0, 'who is inside is not told outside'); assert.ok(rooms.info(at).inside > 1);
  const twice = player('10.3.0.5'); assert.equal(twice.enter({ room: at, pass: 'yanlış' }).last('no').why, 'pass');
  for (let i = 0; i < LIMITS.passTriesAll; i++) player(`10.3.1.${i}`).enter({ room: at, pass: `all${i}` }); {
    const friend = player('10.3.2.1'); assert.equal(friend.enter({ room: at, pass: 'yanlış 1' }).last('no').why, 'pass'); assert.equal(friend.enter({ room: at, pass: 'boğaz 42' }).last('no').why, 'slow', 'many addresses: one try a minute each'); assert.ok(friend.enter({ room: at, pass: 'boğaz 42', reopen: host.me.reopen }).me, 'who was inside is let in all the same');
    assert.ok(player('10.3.2.2').enter({ room: at, pass: 'boğaz 42' }).me, 'and who knows it is not kept out by those who guess');
  } t += LIMITS.passMs + 1;
  // the server is started again: the same room or none, and its owner's
  rooms.forget(at); const { reopen } = guest.me, back = { room: at, token: 'x', reopen }; assert.ok(!('key' in guest.me) && host.me.key);
  for (const o of [{}, { pass: 'başka 1' }, { reopen: { ...reopen, secret: 'x' } }, { reopen: { map: 'ist', night: true, spawn: 'x' } }, { pass: 'boğaz 42', reopen: { ...reopen, owner: 'x' } }]) assert.equal(player('10.3.0.6').enter({ ...back, ...o }).last('no').why, 'gone', JSON.stringify(o));
  const g2 = player('10.3.0.6').enter({ ...back, pass: 'boğaz 42' }); assert.equal(g2.me.locked, true); assert.equal(g2.me.owner, -1, 'not the first who comes: whoever opened it is waited for');
  const h2 = player('10.3.0.7').enter({ ...back, pass: 'boğaz 42', key: host.me.key }); assert.equal(h2.me.owner, h2.me.slot, 'whoever opened it has it again'); assert.equal(player('10.3.0.8').enter({ ...back, pass: 'boğaz 42', key: 'x' }).me.owner, h2.me.slot);
}
// ---- whose room it is: bots, and sending somebody away
{
  const host = player('10.4.0.1').enter({ create }), at = host.me.room, guest = player('10.4.0.2').enter({ room: at, name: 'Can' }), ring = { type: 'bot', aircraft: 'f16', x: 1000, z: -2000, y: 900, radius: 2500 };
  assert.equal(guest.me.owner, 0); guest.say(ring); assert.equal(guest.last('no').why, 'wait', 'only the owner'); guest.say({ type: 'away', slot: 0, name: 'Ada' }); assert.equal(host.closed, null);
  host.say(ring); const bot = guest.last('players').players[2]; assert.deepEqual([bot.name, bot.bot, bot.here, bot.mode], ['Bot 1', true, true, 'unarmed']);
  for (const bad of [{ x: NaN }, { x: undefined }, { y: '900' }, { radius: null }, { aircraft: 'ufo' }]) host.say({ ...ring, ...bad }); assert.equal(host.last('players').players.length, 3, 'nonsense adds none');
  // it flies: on its circle, nose first, as fast as it says, 60 times a second
  guest.states.length = 0; for (let i = 0; i < 480; i++) { t += 1000 / 120; rooms.tick(); } const f = guest.states.filter((s) => s.slot === 2); assert.ok(Math.abs(f.length - 240) <= 2, `${f.length}`);
  for (let i = 1; i < f.length; i++) {
    const [p, s] = [f[i - 1], f[i]], dt = s.t - p.t, { x, y, z, w } = s.quat, nose = [-2 * (x * z + w * y), -2 * (y * z - w * x), -(1 - 2 * (x * x + y * y))], v = Math.hypot(s.vel.x, s.vel.z);
    assert.ok(Math.abs(Math.hypot(s.pos.x - 1000, s.pos.z + 2000) - 2500) < 30); assert.ok(Math.hypot((s.pos.x - p.pos.x) / dt - s.vel.x, (s.pos.z - p.pos.z) / dt - s.vel.z) < 3); assert.ok((nose[0] * s.vel.x + nose[2] * s.vel.z) / v > 0.99 && Math.abs(nose[1]) < 0.15, 'nose first');
    const lean = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z)]; if (i === 120) assert.ok(Math.sign(2 * (x * y + w * z)) === -Math.sign((1000 - s.pos.x) * lean[0] + (-2000 - s.pos.z) * 2 * (x * z - w * y)), 'it leans into its turn');
  }
  // two asked for with the same words do not fly in one another; nobody looking: nothing is flown
  host.say(ring); guest.states.length = 0; t += 500; rooms.tick(); t += 20; rooms.tick(); { const at = (s) => guest.states.findLast((o) => o.slot === s).pos; assert.ok(Math.hypot(at(2).x - at(3).x, at(2).z - at(3).z) > 300); } host.say({ type: 'away', slot: 3, name: 'Bot 2', bot: true }); assert.equal(host.last('players').players.length, 3); t += 3000;
  // full of bots: a person takes the place of one; nobody left but bots: an empty room
  for (let i = 0; i < 9; i++) { t += 2000; host.say(ring); } assert.equal(host.last('players').players.length, 8); assert.equal(host.last('no').why, 'full'); assert.equal(rooms.info(at).free, 6);
  const late = player('10.4.0.3').enter({ room: at, name: 'Ece' }); assert.equal(late.me.slot, 7); assert.equal(late.me.players.filter((p) => p.bot).length, 5);
  host.say({ type: 'away', slot: 7, name: 'Bot 6', bot: true }); assert.equal(late.closed, null, 'meant for the bot that was there'); host.say({ type: 'away', slot: 6, name: 'Bot 5', bot: true }); assert.equal(host.last('players').players.length, 7); host.say({ type: 'away', slot: 7, name: 'Ece' }); assert.equal(late.closed, 4002); host.say({ type: 'away', slot: 0, name: 'Ada' }); assert.equal(host.last('no').why, 'wait', 'not oneself');
    rooms.tick(); host.say({ type: 'leave' }); assert.equal(guest.last('players').owner, 1, 'the room passes on, and never to a bot'); guest.say({ type: 'leave' });
  t += LIMITS.emptyMs - 10; rooms.tick(); assert.ok(rooms.info(at)); t += 20; rooms.tick(); assert.equal(rooms.info(at), null, 'bots alone keep no room');
  // a member sent away does not come back
  const awayOf = (room, secret, id, kind = 'away') => { const h = createHash('sha256'); for (const x of [kind, room, secret, id]) h.update(`${x.length}:`).update(x); return h.digest('base64url').slice(0, 16); };
  const m = (id, ip = '10.4.1.1') => { const p = { texts: [], closed: null }; p.link = rooms.open({ ip, member: { id }, waiting: () => 0, close: (c) => { p.closed = c; p.link.closed(); }, send: (d) => { if (typeof d === 'string') p.texts.push(JSON.parse(d)); } }); p.say = (o) => p.link.message(Buffer.from(JSON.stringify(o)), false); p.enter = (o) => { p.say({ type: 'enter', version: VERSION, name: id, aircraft: 'f16', mode: 'unarmed', ...o }); return p.texts.at(-2)?.type === 'welcome' ? p.texts.at(-2) : p.texts.at(-1); }; return p; };
  const own = m('ada'), r = own.enter({ create, pass: 'kilit 1' }), bad = m('can'), b = bad.enter({ room: r.room, pass: 'kilit 1' }); assert.equal(m('can').enter({ room: r.room, pass: 'kilid 1' }).why, 'pass', 'a second device too'); assert.equal(bad.closed, null); own.say({ type: 'away', slot: b.slot, name: 'can' }); assert.equal(bad.closed, 4002); assert.equal(m('can').enter({ room: r.room, token: b.token }).why, 'sent-away');
  // nor by bringing the room back after a restart: it is not theirs then, and the first who was inside takes them out again
  const pal = m('ece'), told = pal.enter({ room: r.room, pass: 'kilit 1' }).reopen; assert.equal(told.away.length, 1); assert.ok(!JSON.stringify(told.away).includes('can'), 'no member is named'); assert.deepEqual(own.texts.findLast((x) => x.type === 'reopen').reopen, told);
  rooms.forget(r.room); const back = { room: r.room, pass: 'kilit 1' }, sly = m('can'), s = sly.enter({ ...back, reopen: b.reopen }); assert.equal(s.type, 'welcome'); assert.equal(s.owner, -1);
  sly.say({ type: 'bot', aircraft: 'f16', x: 0, z: 0, y: 900, radius: 2000 }); assert.equal(sly.texts.at(-1).why, 'wait', 'nobody owns it yet');
  const p2 = m('ece').enter({ ...back, reopen: told }); assert.equal(p2.type, 'welcome'); assert.equal(sly.closed, 4002); assert.equal(m('can').enter({ ...back, reopen: b.reopen }).why, 'sent-away');
  assert.equal(m('ada').enter({ ...back, reopen: told, key: r.key }).owner, 2 - 1, 'whoever opened it has it again');
  // made-up ones, and ones from outside, do nothing
  const before = JSON.stringify(m('eda').enter({ ...back, reopen: { ...told, secret: 'x', away: ['a'.repeat(16)] } }).reopen); assert.equal(before, JSON.stringify(told)); assert.equal(JSON.stringify(m('eda').enter({ ...back, reopen: { ...told, away: [1, 'x', null, {}] } }).reopen), before);
  // made-up ones push out nobody's: not on a running server, not in what the others keep, not after a restart; also when the room is full
  const junk = (k) => Array.from({ length: 10 }, (_, i) => `${k}`.padStart(4, '0') + `${i}`.padStart(12, '0'));
  { const o = m('o1'), w = o.enter({ create }), x = m('x1'), xw = x.enter({ room: w.room }); let me = x; for (let k = 0; k < 22; k++) { me = m('x1'); assert.equal(me.enter({ room: w.room, token: xw.token, reopen: { ...xw.reopen, away: junk(k) } }).type, 'welcome'); }
    o.say({ type: 'away', slot: xw.slot, name: 'x1' }); assert.equal(me.closed, 4002); assert.equal(m('x1').enter({ room: w.room }).why, 'sent-away');
    m('y1').enter({ room: w.room, reopen: { ...xw.reopen, away: junk(77) } }); const kept = o.texts.findLast((q) => q.type === 'reopen').reopen; assert.equal(kept.away.length, 10);
    rooms.forget(w.room); const first = m('x1'); for (let k = 0; k < 22; k++) m('x1').enter({ room: w.room, reopen: { ...xw.reopen, away: junk(k) } }); first.enter({ room: w.room, reopen: xw.reopen }); for (let i = 0; i < 7; i++) assert.equal(m(`f${i}`).enter({ room: w.room }).type, 'welcome'); assert.equal(m('f9').enter({ room: w.room }).why, 'full');
    const again = m('o1').enter({ room: w.room, reopen: kept, key: w.key }); assert.equal(again.type, 'welcome'); assert.equal(first.closed, 4002); assert.equal(m('x1').enter({ room: w.room }).why, 'sent-away'); assert.ok(again.reopen.away.includes(kept.away[0]), 'kept for the next restart');
    // the others see who was taken out; and whoever opened a room is not shut out of it
    rooms.forget(w.room); const sly2 = m('x1'); sly2.enter({ room: w.room, reopen: xw.reopen }); const eye = m('f1'); eye.enter({ room: w.room }); o.say({ type: 'leave' }); const both = { ...kept, away: [...kept.away.slice(0, 8), awayOf(w.room, kept.secret, 'f2')] }; assert.equal(m('f2').enter({ room: w.room, reopen: both }).why, 'sent-away', 'also by somebody who may not stay'); assert.ok(!eye.texts.findLast((q) => q.type === 'players').players.some((q) => q.name === 'x1'));
    rooms.forget(w.room); const g = m('f3'); g.enter({ room: w.room, reopen: kept }); t += HOLD_MS + 1; rooms.tick(); const o9 = m('o1'), nine = o9.enter({ room: w.room }); assert.equal(nine.owner, nine.slot, 'also after a restart, on any device'); g.say({ type: 'away', slot: nine.slot, name: 'o1' }); assert.equal(o9.closed, null); assert.ok(!('key' in w)); }
  // nor by the owner's own page, after their line dropped once; nor by whoever was sent away, first back after a restart
  { rooms = createRooms({ now: () => t }); let o = m('own'); const w = o.enter({ create }), x = m('bad'), xw = x.enter({ room: w.room }), list = (p) => p.texts.findLast((q) => q.reopen).reopen; o.say({ type: 'away', slot: xw.slot, name: 'bad' }); const real = list(o).away[0];
    const mate = m('mate').enter({ room: w.room, reopen: { ...xw.reopen, away: junk(1) } }), had = list(o); o.link.closed(); o = m('own'); o.enter({ room: w.room, token: w.token, key: w.key, reopen: had }); assert.equal(list(o).away[0], real, 'what is brought is older than what was decided here'); o.say({ type: 'away', slot: mate.slot, name: 'mate' }); assert.ok(list(o).away.slice(0, 2).includes(real));
    const told = { ...list(o), away: [real] }; rooms.forget(w.room); m('own').enter({ room: w.room, key: w.key, reopen: { ...told, away: junk(5) } }); const kept = m('n1').enter({ room: w.room }).reopen; assert.deepEqual(kept.away, junk(5), 'whoever holds the key is believed, in their order');
    rooms.forget(w.room); const s = m('bad'); s.enter({ room: w.room, reopen: { ...xw.reopen, away: junk(2) } }); s.say({ type: 'leave' }); let e = m('eve'); e.enter({ room: w.room, reopen: told }); assert.ok(list(e).away.includes(real), 'each who brings some has a share of what is told'); for (const away of [[], ['x'], null, junk(3)]) m('eve').enter({ room: w.room, reopen: { ...told, away } }); assert.equal(m('bad').enter({ room: w.room }).why, 'sent-away', 'and takes back nothing');
    // the owner inside without the key, then with it and a list that names them
    const sha1 = (id) => awayOf(w.room, told.secret, id), ph = m('own').enter({ room: w.room }), own2 = m('own').enter({ room: w.room, token: ph.token, key: w.key, reopen: { ...told, away: [sha1('own')] } }); assert.ok(own2.players.some((p) => p.name === 'own')); assert.notEqual(m('new').enter({ room: w.room }).slot, own2.slot);
    m('n2').enter({ room: w.room, reopen: { ...told, away: [sha1('own')] } }); assert.ok(m('n3').enter({ room: w.room }).players.some((p) => p.name === 'own'), 'nor by anybody else\'s');
    // those who mark themselves do not push the owner's out
    for (let i = 0; i < 10; i++) { m(`p${i}`).enter({ room: w.room, reopen: { ...told, away: [sha1(`p${i}`)] } }); } assert.equal(m('p3').enter({ room: w.room }).why, 'sent-away'); }
  { rooms = createRooms({ now: () => t }); const o = m('own'), w = o.enter({ create }), xw = m('bad').enter({ room: w.room }), list = () => o.texts.findLast((q) => q.reopen).reopen.away; o.say({ type: 'away', slot: xw.slot, name: 'bad' }); const [real] = list(), digest = (id) => awayOf(w.room, w.reopen.secret, id);
    m('help').enter({ room: w.room, reopen: { ...w.reopen, away: Array.from({ length: 10 }, (_, i) => digest(`q${i}`)) } }); for (let i = 0; i < 10; i++) assert.equal(m(`q${i}`).enter({ room: w.room }).why, 'sent-away'); m('help2').enter({ room: w.room, reopen: { ...w.reopen, away: junk(9) } }); assert.equal(list()[0], real, 'first of all still');
    rooms.forget(w.room); m('bad').enter({ room: w.room, reopen: { ...w.reopen, away: junk(4) } }); assert.equal(m('own').enter({ room: w.room, key: w.key, reopen: { ...w.reopen, away: [real] } }).reopen.away[0], real, 'whoever holds the key before all others');
    rooms.forget(w.room); m('bad').enter({ room: w.room, reopen: { ...w.reopen, away: junk(4) } }); assert.equal(m('own').enter({ room: w.room, key: w.key, reopen: { ...w.reopen, away: [digest('zed')] } }).reopen.away[0], digest('zed'), 'also for somebody who is not there'); }
  rooms = createRooms({ now: () => t }); { const again = m('ada'); again.enter({ ...back, reopen: told, key: r.key }); }
  // whom somebody else sent away while the owner was gone may come again when the owner is back; whom the owner sent away may not
  { rooms = createRooms({ now: () => t }); let o = m('own'); const w = o.enter({ create }), g = m('gast'); const gw = g.enter({ room: w.room }), one = m('one'), ow = one.enter({ room: w.room }), two = m('two'), tw = two.enter({ room: w.room }); o.say({ type: 'away', slot: ow.slot, name: 'one' });
    const had = g.texts.findLast((q) => q.reopen).reopen; o.link.closed(); t += HOLD_MS + 1; rooms.tick(); assert.equal(g.texts.at(-1).owner, gw.slot); g.say({ type: 'away', slot: tw.slot, name: 'two' }); assert.equal(m('two').enter({ room: w.room }).why, 'sent-away'); const list = g.texts.findLast((q) => q.reopen).reopen; assert.deepEqual([list.away.length, list.lent.length], [1, 1], 'kept over a restart too, each as what it is');
    m('gast').enter({ room: w.room, token: gw.token, reopen: list }); o = m('own'); o.enter({ room: w.room, key: w.key, reopen: had }); m('gast').enter({ room: w.room, token: gw.token, reopen: list }); assert.equal(m('two').enter({ room: w.room }).type, 'welcome'); assert.equal(m('one').enter({ room: w.room }).why, 'sent-away');
    o.say({ type: 'away', slot: m('two').enter({ room: w.room }).slot, name: 'two' }); m('gast').enter({ room: w.room, token: gw.token, reopen: list }); assert.equal(m('two').enter({ room: w.room }).why, 'sent-away'); }
  { // what the key holder's page brings is their word, also for somebody a guest sent away too; and who has been there brings it on a device without the key
    const start = () => { rooms = createRooms({ now: () => t }); const o = m('own'), w = o.enter({ create }); return { o, w, list: (p) => p.texts.findLast((q) => q.reopen).reopen, away: (p, id) => p.say({ type: 'away', slot: p.texts.findLast((q) => q.type === 'players').players.find((q) => q.name === id).slot, name: id }), gone() { t += HOLD_MS + 1; rooms.tick(); } }; };
    { const { o, w, list, away, gone } = start(), at = { room: w.room }; m('bad').enter(at); const b2 = m('bad2').enter(at); away(o, 'bad'); const had = list(o); rooms.forget(w.room); const s = m('bad2'); s.enter({ ...at, reopen: b2.reopen }); m('bad').enter(at); gone(); away(s, 'bad'); const e = m('own'); e.enter({ ...at, key: w.key, reopen: had }); assert.equal(m('bad').enter(at).why, 'sent-away'); assert.deepEqual(list(e).away, had.away); }
    { const { w, list, away } = start(), at = { room: w.room }; m('x').enter(at); const phone = m('own'), p = phone.enter(at); assert.equal(p.owner, p.slot); away(phone, 'x'); m('own').enter({ ...at, key: w.key, reopen: list(phone) }); assert.equal(m('x').enter(at).why, 'sent-away'); }
    { const { w, list, away } = start(), at = { room: w.room }; m('x').enter(at); const phone = m('own'); phone.enter(at); away(phone, 'x'); m('own').enter({ ...at, key: w.key }); assert.equal(m('x').enter(at).why, 'sent-away', 'also when its page knows nothing of it'); }
    { const { o, w, list, away, gone } = start(), at = { room: w.room }; m('x').enter(at); m('gast').enter(at); o.link.closed(); gone(); const phone = m('own'), p = phone.enter({ ...at, key: 'no' }); assert.equal(p.owner, p.slot, 'the owner again, whoever else is there'); assert.ok(!('key' in p)); away(phone, 'x'); phone.link.closed(); gone(); m('own').enter({ ...at, key: w.key }); assert.equal(m('x').enter(at).why, 'sent-away', 'also when the old place has run out'); }
    // a lifting is told, not undone by who hears of it late, and taken back by the owner
    const { o, w, list, away, gone } = start(), at = { room: w.room }, g = m('gast'); g.enter(at); const eve = m('eve'); eve.enter(at); m('x').enter(at); o.link.closed(); gone(); away(g, 'x'); const late = list(eve); assert.equal(late.lent.length, 1); const o2 = m('own'); o2.enter({ ...at, key: w.key }); assert.deepEqual([list(eve).away, list(eve).lent], [[], []]); m('eve').enter({ ...at, reopen: late }); assert.equal(m('x').enter(at).type, 'welcome');
    away(o2, 'x'); rooms.forget(w.room); m('new').enter({ ...at, reopen: list(o2) }); assert.equal(m('x').enter(at).why, 'sent-away'); gone();
    o2.link.closed(); rooms = createRooms({ now: () => t }); const o3 = m('own'), w3 = o3.enter({ create }), at3 = { room: w3.room }, g3 = m('gast'); g3.enter(at3); m('x').enter(at3); o3.link.closed(); gone(); away(g3, 'x'); const old = list(g3); const o4 = m('own'); o4.enter({ ...at3, key: w3.key }); m('x').enter(at3); away(o4, 'x'); o4.link.closed(); gone(); m('own').enter({ ...at3, key: w3.key, reopen: old }); assert.equal(m('x').enter(at3).why, 'sent-away'); }
  { // after a restart: whom a guest had sent away waits for the owner, and no old page brings that back once the owner has been there
    rooms = createRooms({ now: () => t }); const o = m('own'), w = o.enter({ create }), at = { room: w.room }, g = m('gast'); g.enter(at); const ex = m('x').enter(at), list = (p) => p.texts.findLast((q) => q.reopen).reopen; o.link.closed(); t += HOLD_MS + 1; rooms.tick(); g.say({ type: 'away', slot: ex.slot, name: 'x' }); const old = list(g);
    rooms.forget(w.room); const early = m('x'); early.enter({ ...at, reopen: ex.reopen }); assert.equal(early.closed, null); const g2 = m('gast'); g2.enter({ ...at, reopen: old }); assert.equal(early.closed, 4002); assert.equal(m('x').enter(at).why, 'sent-away'); assert.equal(list(g2).lent.length, 1);
    m('own').enter({ ...at, reopen: old }); assert.deepEqual([list(g2).away, list(g2).lent], [[], []], 'the owner brings it along and does not make it theirs'); assert.equal(m('x').enter(at).type, 'welcome'); const sits = m('x'); sits.enter(at); m('late').enter({ ...at, reopen: old }); assert.equal(sits.closed, null); assert.equal(m('x').enter(at).type, 'welcome');
    rooms.forget(w.room); const there = m('x'); there.enter({ ...at, reopen: ex.reopen }); m('own').enter({ ...at, reopen: old }); m('gast').enter({ ...at, reopen: old }); assert.equal(there.closed, null, 'the owner takes nobody out by it'); assert.equal(m('x').enter(at).type, 'welcome', 'nor when the owner was first'); }
  { // who was sent away by the owner cannot make a guest's word of it, which would end when the owner is back; nor a guest's word the owner's
    rooms = createRooms({ now: () => t }); const o = m('own'), w = o.enter({ create }), at = { room: w.room }, x = m('bad').enter(at), g = m('gast'); g.enter(at); const list = (p) => p.texts.findLast((q) => q.reopen).reopen; o.say({ type: 'away', slot: x.slot, name: 'bad' }); const told = list(g); rooms.forget(w.room);
    assert.equal(m('bad').enter({ ...at, reopen: { ...x.reopen, lent: [awayOf(w.room, w.reopen.secret, 'bad', 'lent')] } }).why, 'sent-away'); m('own').enter({ ...at, reopen: w.reopen }); m('gast').enter({ ...at, reopen: told }); assert.equal(m('bad').enter(at).why, 'sent-away');
    rooms.forget(w.room); const swap = awayOf(w.room, w.reopen.secret, 'y', 'lent'); m('gast').enter({ ...at, reopen: { ...w.reopen, away: [swap] } }); assert.equal(m('y').enter(at).type, 'welcome');
    // a guest brings a list of its own sending away once, and its second one changes nothing; nothing at all is no list
    rooms.forget(w.room); const lent = (id) => awayOf(w.room, w.reopen.secret, id, 'lent'), tell = (l) => m('gast').enter({ ...at, reopen: { ...w.reopen, lent: l } }); m('new').enter({ ...at, reopen: w.reopen }); tell([]); tell([lent('l1')]); tell([lent('l2')]); assert.equal(m('l1').enter(at).why, 'sent-away'); assert.equal(m('l2').enter(at).type, 'welcome');
    // so many bring one, and no more are kept; and nobody brings any once the owner has been there
    rooms.forget(w.room); m('new').enter({ ...at, reopen: w.reopen }); for (let i = 0; i < 201; i++) { const p = m(`k${i}`); assert.equal(p.enter({ ...at, reopen: { ...w.reopen, lent: [lent(`v${i}`)] } }).type, 'welcome'); p.say({ type: 'leave' }); } for (const [id, want] of [['v0', 'sent-away'], ['v199', 'sent-away'], ['v200', undefined]]) { const p = m(id); assert.equal(p.enter(at).why, want, id); p.say({ type: 'leave' }); }
    // nor is a digest from another room with the same secret any good here
    rooms.forget(w.room); m('own').enter({ ...at, reopen: w.reopen }); const y = m('y'); y.enter(at); m('gast').enter({ ...at, reopen: { ...w.reopen, away: [awayOf('z'.repeat(22), w.reopen.secret, 'y')] } }); assert.equal(y.closed, null);
    assert.equal(w.reopen.owner, createHash('sha256').update('5:owner').update(`${w.reopen.secret.length}:`).update(w.reopen.secret).update('3:own').digest('base64url'), 'made with the room\'s secret'); }
  { // somebody else with the same browser, and whatever it has kept, is not the owner
    rooms = createRooms({ now: () => t }); const o = m('own'), w = o.enter({ create }), two = m('brother').enter({ room: w.room, key: w.key, token: w.token, reopen: w.reopen }); assert.equal(two.owner, w.slot); assert.notEqual(two.slot, w.slot); rooms.forget(w.room); const b = m('brother').enter({ room: w.room, reopen: w.reopen }); assert.equal(b.owner, -1); }
  rooms = createRooms({ now: () => t }); m('ada').enter({ ...back, reopen: told, key: r.key });
  // whoever opened it does not come: after a while it is the first one's
  rooms.forget(r.room); const first = m('ece'); assert.equal(first.enter({ ...back, reopen: told }).owner, -1); t += HOLD_MS + 1; rooms.tick(); assert.equal(first.texts.at(-1).owner, 0);
  // a made-up secret does not lift the limit on guesses
  for (let i = 0; i < LIMITS.passTriesAll; i++) m(`g${i}`).enter({ room: r.room, pass: `guess ${i}` }); const g = m('g0'); assert.equal(g.enter({ room: r.room, pass: 'kilit 1', reopen: { ...told, secret: 'made up' } }).why, 'slow'); assert.equal(g.enter({ room: r.room, pass: 'kilit 1', reopen: told }).type, 'welcome');
  for (let i = 0; i < 1100; i++) m(`h${i}`, `10.9.${i >> 8}.${i & 255}`).enter({ room: r.room, pass: `guess ${i}` }); assert.equal(m('h1', '10.9.0.1').enter({ room: r.room, pass: 'kilit 1' }).why, 'slow', 'a thousand accounts get no second try either'); t += LIMITS.passMs + 1; assert.equal(m('h1', '10.9.0.1').enter({ room: r.room, pass: 'kilit 1' }).type, 'welcome');
}
// ---- locked on to somebody: everybody is told, a ghost is never marked, and it ends with whoever it was on
{
  const p = player('10.5.0.1').enter({ create }), q = player('10.5.0.2').enter({ room: p.me.room }), at = (x) => q.last('players').players.find((o) => o.slot === x)?.mark;
  p.say({ type: 'mark', slot: 1 }); assert.equal(at(0), 1); const n = q.texts.length; p.say({ type: 'mark', slot: 1 }); assert.equal(q.texts.length, n, 'the same again: nobody is told'); p.say({ type: 'mark', slot: null }); assert.equal(at(0), 1, 'once a second'); t += 1001; p.say({ type: 'mark', slot: null }); assert.equal(at(0), null);
  for (const slot of [0, 5, -1, '1', 1.5]) { t += 1000; p.say({ type: 'mark', slot }); assert.equal(at(0), null, String(slot)); }
  t += 1001; p.say({ type: 'mark', slot: 1 }); t += 60000; q.say({ type: 'mode', mode: 'ghost' }); assert.equal(at(0), null, 'gone when it turns into a ghost'); p.say({ type: 'mark', slot: 1 }); assert.equal(p.last('no').why, 'wait');
  t += 60000; q.say({ type: 'mode', mode: 'unarmed' }); assert.equal(at(0), null, 'and not back by itself'); p.say({ type: 'mark', slot: 1 }); q.say({ type: 'leave' });
  const s = player('10.5.0.3').enter({ room: p.me.room }); assert.equal(s.me.slot, 1); assert.equal(s.me.players[0].mark, null, 'not on whoever takes the place');
  for (let i = 0; i < 9; i++) { t += 2000; p.say({ type: 'bot', aircraft: 'f16', x: 0, z: 0, y: 900, radius: 2000 }); } p.say({ type: 'mark', slot: 7 }); assert.equal(s.last('players').players[0].mark, 7); const u = player('10.5.0.4').enter({ room: p.me.room }); assert.equal(u.me.slot, 7); assert.equal(u.me.players[0].mark, null, "nor on whoever takes a bot's");
  assert.equal(rooms.info(p.me.room).inside, 3, 'bots are not people'); const z = s.texts.length; t += 5000; p.say({ type: 'mark', slot: null }); assert.equal(s.texts.length, z, 'no mark again: nobody is told');
}
// ---- a name is one player's in a room, and no person is called like a bot
{
  rooms = createRooms({ now: () => t }); const p = player('10.3.0.1').enter({ create, name: 'Işık' }), names = () => p.last('players').players.map((x) => x.name);
  const q = player('10.3.0.2').enter({ room: p.me.room, name: 'ışık' }); player('10.3.0.3').enter({ room: p.me.room, name: 'Bot 1' }); p.say({ type: 'bot', aircraft: 'f35', x: 0, z: 0, y: 2000, radius: 2500 });
  assert.deepEqual(names(), ['Işık', 'ışık 2', 'Pilot 3', 'Bot 1']);
  q.link.closed(); player('10.3.0.2').enter({ room: p.me.room, name: 'ışık', token: q.me.token }); assert.deepEqual(names()[1], 'ışık 2', 'whoever comes back keeps it');
}
// ---- who has not moved for long gives the place up, and with it the room
{
  rooms = createRooms({ now: () => t }); const p = player('10.3.1.1').enter({ create }), q = player('10.3.1.2').enter({ room: p.me.room });
  for (let m = 0; m < 25; m++) { t += 60000; p.fly(m * 100); q.fly(7); rooms.tick(); }
  const h = player('10.3.1.3').enter({ room: p.me.room, aircraft: 'uh60' }); for (let i = 0; i < 60 * 25 * 30; i++) { t += 1000 / 30; if (i % 30 === 0) p.fly(2400 - i / 30); h.fly(i / 30 * 2, { epoch: 1 }); rooms.tick(); } assert.equal(h.closed, null, 'two metres a second is no standing still'); h.say({ type: 'leave' });
  assert.equal(p.closed, null); assert.equal(q.closed, 4003); assert.equal(p.last('players').players.length, 1);
}
// ---- members behind one address do not use up each other's entries; and one address holds only so many rooms with people in them
{
  rooms = createRooms({ now: () => t, limits: { ...LIMITS, roomsHeldPerIp: 2 } });
  const member = (id, ip = '10.3.2.1') => { const p = { texts: [] }; p.link = rooms.open({ ip, member: { id }, waiting: () => 0, close() {}, send: (d) => { if (typeof d === 'string') p.texts.push(JSON.parse(d)); } }); p.enter = (o) => { p.link.message(Buffer.from(JSON.stringify({ type: 'enter', version: VERSION, name: 'Ada', aircraft: 'f16', mode: 'unarmed', ...o })), false); return p.texts.at(-1); }; p.any = () => p.texts.find((m) => m.type === 'welcome'); return p; };
  for (let i = 0; i < LIMITS.entryBurst + 5; i++) member('noisy').enter({ room: 'x'.repeat(22) });
  assert.equal(member('noisy').enter({ create }).why, 'slow'); const one = member('m1'); one.enter({ create }); assert.ok(one.any());
  const two = member('m2'); two.enter({ create }); assert.ok(two.any()); assert.equal(member('m3').enter({ create }).why, 'busy');
  const three = member('m3', '10.3.2.2'); three.enter({ create }); assert.ok(three.any(), 'another address');
  // not by going into rooms that were left empty either; back into one's own, and to somebody who is there, is free
  const at = three.any().room; three.link.message(Buffer.from('{"type":"leave"}'), false); const four = member('m4'); assert.equal(four.enter({ room: at }).why, 'busy'); const back = member('m3', '10.3.2.2'); back.enter({ room: at }); assert.ok(back.any()); four.enter({ room: at }); assert.ok(four.any());
  { const again = member('m1'); again.enter({ create }); assert.ok(again.any(), 'the room one is alone in does not count: it is given up'); }
  two.link.message(Buffer.from('{"type":"leave"}'), false); const five = member('m5', '10.3.2.3'); five.enter({ room: two.any().room }); assert.ok(five.any()); const six = member('m6'); six.enter({ create }); assert.ok(six.any(), 'the room is that address\'s now');
  // whoever opened it has gone and somebody at another address flies on: it is counted there, but not past that one's share
  rooms = createRooms({ now: () => t, limits: { ...LIMITS, roomsHeldPerIp: 2 } }); const A = '10.3.5.1', B = '10.3.5.2', gone = (p) => p.link.message(Buffer.from('{"type":"leave"}'), false);
  const open = (id, ip) => { const p = member(id, ip); p.enter({ create }); return p; }, join = (id, ip, p) => { const q = member(id, ip); q.enter({ room: p.any().room }); assert.ok(q.any()); return q; };
  const r1 = open('a1', A), r2 = open('a2', A); join('b1', B, r1); join('b2', B, r2); assert.ok(!open('a3', A).any()); gone(r1); gone(r2); const r3 = open('a3', A); assert.ok(r3.any(), 'the address has left them'); assert.ok(!open('b3', B).any(), 'the other one holds them now');
  join('b4', B, r3); gone(r3); assert.ok(open('a4', A).any()); assert.ok(!open('a5', A).any(), 'two full shares hold no third room between them');
}
// ---- one person and bots: the lines are told too, or the bots would be drawn late
{
  rooms = createRooms({ now: () => t }); const p = player('10.3.3.1').enter({ create }); t += 3000; rooms.tick(); assert.equal(p.last('lines'), undefined);
  p.say({ type: 'bot', aircraft: 'f35', x: 0, z: 0, y: 2000, radius: 2500 }); t += 3000; rooms.tick(); assert.equal(p.last('lines').ms[1], 0);
}
// ---- a page's report: only the numbers it may hold reach the measurements
{
  const logged = []; rooms = createRooms({ now: () => t, log: (what, conn, details) => logged.push([what, details]) }); const p = player('10.3.4.1').enter({ create }); t += 60000;
  p.say({ type: 'mode', mode: 'ghost' }); p.say({ type: 'mode', mode: 'armed' }); assert.equal(p.last('no').why, 'wait'); player('10.3.4.2').enter({ room: 'z'.repeat(22) }); assert.deepEqual(logged.filter(([what]) => what === 'refused'), [['refused', { why: 'gone' }]], 'who only has to wait is not written down'); logged.length = 0; t += 60000;
  p.say({ type: 'report', fps: 60, mail: 'a@b.example', behind: 1e12, offAvg: -3 }); const told = logged.find(([what]) => what === 'report')[1]; assert.equal(told.fps, 60); assert.ok(!('mail' in told) && !('type' in told)); for (const v of Object.values(told)) assert.ok(Number.isFinite(v) && v >= 0 && v < 1e9, JSON.stringify(told));
}

// World anchors survive invitations and restarts. A long leg carries the
// terrain, bots and human flight records beyond the regional map limits.
{
  rooms = createRooms({ now: () => t });
  const route = { from: 'LTFM', to: 'KJFK' };
  const start = { map: 'world', spawn: 'WORLD-LTFM-17L', route };
  for (const bad of [null, { from: 'LTFM', to: 'LTFM' }, { from: 'bad/' }, { from: 'LTFM', to: [] }])
    assert.equal(player().enter({ create: { ...start, route: bad } }).last('no').why, 'bad');
  const host = player().enter({ create: start }), { room, reopen } = host.me;
  assert.deepEqual(rooms.info(room).route, route);
  const guest = player().enter({ room, name: 'Can' });
  assert.deepEqual(guest.me.route, route);
  const x = -6245028, z = -5042110;
  host.fly(x, { pos: { x, y: 1500, z } });
  host.say({ type: 'ground', x, z, cell: 1000, h: Buffer.alloc(900).toString('base64') });
  host.say({ type: 'bot', aircraft: 'f16', x, z, y: 1500, radius: 2500 });
  for (let i = 0; i < 15; i++) { t += 16; rooms.tick(); }
  assert.equal(guest.states.find(s => s.slot === 0).pos.x, x);
  const bot = guest.states.find(s => s.slot === 2);
  assert.ok(Math.hypot(bot.pos.x-x,bot.pos.z-z) < 3000);
  rooms.forget(room);
  assert.equal(player().enter({ room, reopen: { ...reopen, route: { ...route, to: 'KLAX' } } }).last('no').why, 'gone');
  assert.deepEqual(player().enter({ room, reopen }).me.route, route);
}
console.log('online-room ok');

// End-to-end at the room boundary. No socket, graphics or wall clock.
import assert from 'node:assert/strict';
import { createRooms } from '../infra/online/room.mjs';
import { FLAG, RECORD, STATE, STATES, VERSION, writeState } from '../src/online/protocol.js';
import { ACTION, GUN, MISSILE, FLARE } from '../src/online/armament.js';

function pair(other = {}, options = {}, teams = false) {
  let t = 10000;
  const rooms = createRooms({ now: () => t });
  function join(choice) {
    const messages = [];
    const link = rooms.open({ ip: '127.0.0.1', waiting: () => 0, close() {},
      send(d) { messages.push(typeof d === 'string' ? JSON.parse(d) : d[0]); } });
    const say = (m) => link.message(Buffer.from(JSON.stringify(m)), false);
    say({ type: 'enter', version: VERSION, mode: 'armed', combat: true, aircraft: 'f16', ...choice });
    const me = messages.find((m) => m.type === 'welcome');
    assert.ok(me?.combat);
    function fly(z, flags = 0, epoch = 1) {
      const b = Buffer.alloc(1 + RECORD); b[0] = STATE;
      writeState(new DataView(b.buffer, b.byteOffset), 1, { slot: 7, t: t / 1000, epoch, flags,
        pos: { x: 0, y: 1500, z }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 } });
      link.message(b, true);
    }
    return { me, say, fly, messages, leave: () => link.closed(), press: (key) => link.message(Buffer.from([ACTION, key]), true),
      events: (kind) => messages.filter((m) => m.kind === kind) };
  }
  const a = join({ create: { map: 'ist', night: false, spawn: 'LTFM-35L', teams }, name: 'Ada', ...options });
  const b = join({ room: a.me.room, name: 'Bora', ...other });
  const tick = (ms) => { t += ms; rooms.tick(); };
  const fly = (z = -850) => { a.fly(0); b.fly(z); tick(0); };
  return { a, b, tick, fly, join };
}

{
  const { a, b, fly, tick } = pair();
  fly(); a.say({ type: 'combat', kind: 'hit', to: 1, hp: 0 });
  assert.equal(b.events('hit').length, 0);
  for (let i = 0; i < 9; i++) {
    fly(); a.press(GUN); a.press(GUN);
    assert.equal(b.events('hit').length, i + 1);
    assert.equal(a.events('hit').at(-1).hp, Math.max(0, 100 - 12 * (i + 1)));
    tick(100);
  }
  assert.equal(b.events('hit').at(-1).score, 1);
  b.press(GUN); a.press(GUN); assert.equal(a.events('hit').length, 9);
  assert.equal(a.events('gun').length, 10);
  tick(4899); assert.equal(b.events('return').length, 0);
  tick(1); assert.equal(b.events('return').length, 1);
  fly(); a.press(GUN); assert.equal(b.events('hit').at(-1).hp, 88);
}
for (const protectedPilot of [{ mode: 'ghost' }, { mode: 'unarmed' }, { aircraft: 'a320neo' }, { combat: false }]) {
  const { a, b, fly } = pair(protectedPilot);
  fly(); a.press(GUN); a.press(MISSILE); b.press(GUN);
  assert.equal(a.events('hit').length, 0);
  assert.equal(a.events('gun').length, 1);
  assert.equal(a.events('no-lock').length, 1);
}
for (const flag of [FLAG.ground, FLAG.crashed, FLAG.away]) {
  const { a, b } = pair();
  a.fly(0); b.fly(-850, flag); a.press(MISSILE); b.press(GUN);
  assert.equal(a.events('launch').length + a.events('gun').length, 0);
}
for (const z of [50, -6001]) {
  const { a, fly } = pair(); fly(z); a.press(MISSILE); a.press(GUN);
  assert.equal(a.events('no-lock').length, 1);
  assert.equal(a.events('hit').length, 0);
}
for (const reason of ['flare', 'friend', 'stale', 'jump', 'gone', 'hit']) {
  const { a, b, tick, fly } = pair({ team: 'red' }, { team: 'blue' }, true);
  fly(); a.press(MISSILE); a.press(MISSILE);
  assert.equal(b.events('launch').length, 1);
  if (reason === 'flare') { b.press(FLARE); b.press(FLARE); assert.equal(a.events('flare').length, 1); }
  if (reason === 'friend') { b.say({ type: 'team', team: 'blue' }); a.press(GUN); }
  if (reason === 'gone') b.leave();
  if (reason === 'jump') b.fly(-4000, 0, 2);
  for (let i = 0; i < 11; i++) {
    tick(100);
    if (reason === 'hit') { a.fly(0); b.fly(-850, 0, i + 2); }
  }
  assert.equal(a.events('end').length, 1, reason);
  assert.deepEqual(a.events('hit').map((m) => m.hp), reason === 'hit' ? [40] : [], reason);
  if (reason === 'hit') {
    a.press(MISSILE); assert.equal(a.events('launch').length, 1);
    tick(3900); fly(); a.press(MISSILE); assert.equal(a.events('launch').length, 2);
  }
}
{
  const { a, b, join, tick } = pair({ mode: 'ghost' });
  b.fly(-1250); tick(0);
  const c = join({ room: a.me.room, name: 'Cem' });
  assert.ok(!c.messages.includes(STATES));
  a.fly(0); b.fly(-1250); tick(0);
  assert.ok(!a.messages.includes(STATES));
  tick(200); a.fly(-100); b.fly(-1250); tick(0);
  assert.ok(a.messages.includes(STATES));
}
console.log('Online combat, protection, visibility, timing and returns passed.');

// No wall clock, sockets or graphics. Exercise the same room tick as the service.
import assert from 'node:assert/strict';
import { createRooms, LIMITS } from '../infra/online/room.mjs';
import { departures, down, strip } from '../infra/online/departures.mjs';
import { createBot, botRecords } from '../infra/online/bot.mjs';
import { armour } from '../infra/online/combat.mjs';
import { FLAG, RECORD, STATE, STATES, VERSION, writeState } from '../src/online/protocol.js';
import { ACTION, MISSILE, GUN } from '../src/online/armament.js';

const field = { id: 'LTBA-05', x: 0, y: 28, z: 0, heading: 0 };
assert.equal(strip({ ...field, heading: Infinity }, LIMITS), null);
assert.equal(strip({ ...field, x: LIMITS.reach + 1 }, LIMITS), null);
assert.deepEqual(strip({ ...field, extra: 5 }, LIMITS), field);

function game() {
  let t = 10000, id;
  const rooms = createRooms({ now: () => t });
  function pilot(name, token) {
    const log = [], slots = [];
    const link = rooms.open({ ip: '127.0.0.1', waiting: () => 0, close() {},
      send(data) {
        if (data[0] === STATES) for (let i = 0; i < data[1]; i++) slots.push(data[2 + i * RECORD]);
        log.push(typeof data === 'string' ? JSON.parse(data) : data[0]); } });
    const say = m => link.message(Buffer.from(JSON.stringify(m)), false);
    say({ type: 'enter', version: VERSION, name, token, departures: true, combat: true, mode: 'armed', aircraft: 'f16',
      ...(id ? { room: id } : { create: { map: 'ist', spawn: 'IST-AIR-BOGAZ' } }) });
    const welcome = log.find(m => m.type === 'welcome');
    id = welcome.room;
    function fly(flags, x = 0, z = 0) {
      const b = Buffer.alloc(1 + RECORD); b[0] = STATE;
      writeState(new DataView(b.buffer, b.byteOffset), 1, { slot: 0, t: t / 1000, epoch: 1, flags,
        pos: { x, y: 30, z }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 } });
      link.message(b, true);
    }
    return { log, slots, welcome, say, fly, leave: () => link.closed(), press: (...args) => link.message(Buffer.from([ACTION, ...args]), true),
      last: () => log.findLast(m => m.type === 'players').players, returns: () => log.filter(m => m.kind === 'return').map(m => m.to) };
  }
  const host = pilot('Ada');
  host.say({ type: 'strip', ...field });
  return { host, pilot, tick(ms) { t += ms; rooms.tick(); } };
}
{
  const { host, pilot, tick } = game();
  const line = Array.from({ length: 5 }, (_, k) => pilot('Jet' + k));
  host.fly(FLAG.ground);
  for (const p of line) p.fly(FLAG.crashed);
  tick(1);
  assert.deepEqual(host.last().slice(1).map(p => p.queue), [1, 2, 3, 4, 5]);
  tick(5000); host.fly(FLAG.ground); tick(1);
  // A ground sample must still be current.
  host.fly(0); tick(1);
  for (let i = 0; i < 5; i++) {
    const p = line[i];
    assert.deepEqual(host.returns(), line.slice(0, i + 1).map(q => q.welcome.slot));
    assert.equal(host.last().filter(q => q.runway).length, 1);
    p.fly(FLAG.crashed); p.fly(0); tick(100);
    assert.equal(host.last()[i + 1].runway, field.id);
    p.fly(FLAG.ground); tick(100);
    assert.equal(host.returns().length, i + 1);
    p.fly(0, 0, -100); tick(100); tick(10);
    assert.ok(host.last()[i + 1].protectedMs > 0);
  }
  host.log.length = 0;
  host.fly(0); line[4].fly(0, 0, -150); tick(10);
  assert.ok(!host.log.includes(STATES));
  assert.deepEqual(pilot('Deniz').slots, [0], 'a new arrival sees only the host');
  host.press(GUN);
  assert.ok(!host.log.some(m => m.kind === 'hit'));
  tick(9979);
  assert.ok(host.last()[5].protectedMs > 0);
  tick(1); host.fly(0); line[4].fly(0, 0, -150); tick(1);
  assert.ok(host.log.includes(STATES));
  host.press(GUN); assert.equal(host.log.findLast(m => m.kind === 'hit').to, 5);
}
{
  const { host, pilot, tick } = game();
  const a = pilot('Ari'), b = pilot('Burak'), c = pilot('Can');
  for (const p of [a, b, c]) p.fly(FLAG.crashed);
  tick(5001); a.leave(); tick(1);
  pilot('Ari', a.welcome.token); tick(1);
  assert.deepEqual(host.last().filter(p => p.runway).map(p => p.slot), [2]);
  tick(12001);
  assert.deepEqual(host.last().filter(p => p.runway).map(p => p.slot), [3]);
}
{
  const { host, pilot, tick } = game();
  const near = pilot('Firat'), selected = pilot('Deniz');
  host.fly(0); near.fly(0, 0, -100); selected.fly(0, 300, -300); tick(1);
  host.press(MISSILE, 2); assert.equal(host.log.at(-1).kind, 'no-lock');
  host.say({ type: 'mark', slot: 2 });
  host.press(MISSILE, 2); assert.equal(host.log.at(-1).to, 2);
}
{
  const room = { strip: field, places: Array.from({ length: 5 }, (_, slot) => ({
    slot, life: armour(), bot: createBot({ aircraft: 'f16', place: slot, home: { x: 0, y: 1500, z: 0, radius: 1200 } })
  })) };
  const times = [], sky = { all: room.places.map(p => ({ slot: p.slot })), ground: [] };
  for (const p of room.places) down(room, p, 0);
  for (let t = 5000; t < 50000; t += 20) {
    departures(room, t, () => times.push(t));
    assert.ok(room.places.filter(p => p.life.rolling).length <= 1);
    for (const p of room.places) if (p.life.rolling) {
      const r = botRecords(p.bot, p.slot, t, 4, sky).at(-1);
      if (r) p.last = r;
    }
  }
  assert.equal(times.length, 5);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 7700);
}
console.log('Online runway, five departures, reconnect, protection and missile selection passed.');

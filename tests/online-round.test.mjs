// A deterministic two-seat light game, including the exact deadline and a
// suspend/resume interval. No browser, transport, wall clock or random input.
import assert from 'node:assert/strict';
import { Round } from '../infra/multiplayer/round.js';
import { frame, FLAGS } from '../src/online/protocol.js';
import { GOAL, LIMIT, EXTRA } from '../src/duel/rules.js';

const ready = (p) => ({ flying: true, connected: true, away: false, pose: p });
function start() {
  const r = new Round();
  const a = ready({ ...frame(), z: 150, flags: FLAGS.light });
  const b = ready({ ...frame(), z: -150, qy: 1, qw: 0 });
  let time = 10000;
  function at(now) {
    time = now;
    a.pose.at = b.pose.at = now;
    r.tick(now, a, b);
  }
  function run(ms) {
    const end = time + ms;
    while (time < end) at(Math.min(end, time + 50));
  }
  r.markReady(0, time);
  r.markReady(0, time);
  assert.equal(r.phase, 'waiting');
  r.markReady(1, time);
  assert.equal(r.phase, 'countdown');
  at(time + 3000);
  assert.equal(r.phase, 'run');
  assert.equal(r.number, 1);
  return { r, a, b, at, run, now: () => time };
}

for (let seat = 0; seat < 2; seat++) {
  const { r, a, b, at, run, now } = start();
  const winner = seat ? b : a, other = seat ? a : b;
  winner.pose.flags = FLAGS.light;
  other.pose.flags = 0;
  run(600);
  assert.equal(r.score[seat], 0);
  run(50);
  assert.equal(r.score[seat], 1);
  run(1000);
  assert.equal(r.charges[seat], 0);
  run(20000);
  assert.equal(r.score[seat], GOAL);
  assert.deepEqual(r.result, { winner: seat, reason: 'points' });
  r.markReady(seat, now());
  assert.equal(r.phase, 'result');
  r.markReady(1 - seat, now());
  assert.deepEqual(r.score, [0, 0]);
  assert.equal(r.number, 2);
  run(3000);
  assert.equal(r.remaining, LIMIT * 1000);
  r.score[seat] = 1;
  at(r.deadline);
  assert.deepEqual(r.result, { winner: seat, reason: 'time' });
  const extra = start();
  extra.at(extra.r.deadline);
  assert.equal(extra.r.remaining, EXTRA * 1000);
  extra.a.pose.flags = seat ? 0 : FLAGS.light;
  extra.b.pose.flags = seat ? FLAGS.light : 0;
  extra.run(700);
  assert.deepEqual(extra.r.result, { winner: seat, reason: 'golden' });
}

{
  const { a, b, r, run, now, at } = start();
  run(600);
  r.shield(1, now());
  const reload = r.reload[1];
  assert.equal(r.charges[0], 0);
  run(1500);
  r.shield(1, now());
  assert.equal(r.reload[1], reload);
  assert.deepEqual(r.score, [0, 0]);
  b.connected = false;
  run(5000);
  assert.equal(r.phase, 'hold');
  const before = r.remaining;
  b.connected = true;
  run(50);
  assert.equal(r.phase, 'countdown');
  run(3000);
  assert.equal(r.remaining, before);
  assert.ok(r.guards[1] > now());
  a.pose.flags = FLAGS.paused | FLAGS.light;
  run(3500);
  assert.deepEqual(r.score, [0, 0]);
  a.pose.flags = FLAGS.light;
  b.pose.flags = FLAGS.light;
  run(800);
  assert.deepEqual(r.score, [0, 0], 'simultaneous charges have no slot advantage');
  at(r.deadline);
  at(r.deadline);
  assert.deepEqual(r.result, { winner: -1, reason: 'draw' });
}
{
  const { r, b, run } = start();
  b.pose.flags = FLAGS.crashed;
  run(50);
  assert.deepEqual(r.result, { winner: 0, reason: 'crash' });
}
{
  const { r, a, b, run, now } = start();
  a.pose.z = -250;
  run(3000);
  assert.deepEqual(r.score, [0, 0], 'pointing away');
  a.pose.z = 150;
  run(500);
  r.tick(now() + 1000, a, b);
  assert.deepEqual(r.charges, [0, 0], 'stale snapshots cannot score');
}
console.log('PASS online tag timing, mirrored scoring, replay, shield, stale poses, interruption and overtime');

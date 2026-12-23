// Fuel through the boom (src/refuel/transfer.js): what flowed stays, at the receiver's rate, never more than the tank
// holds, whatever the sim host's answer time.
import assert from 'node:assert/strict';
import { createTransfer } from '../src/refuel/transfer.js';

const DT = 1 / 60;
function tank({ fuel = 1000, unlimited = false, lag = 0, burn = 0 } = {}) {
  const queue = [], state = { def: { spec: { mass: { fuelCapacity: 3200 } } }, refuelUsed: false, fuelUnlimited: unlimited, simHost: { afterSync: (fn) => queue.push({ fn, n: lag }) } };
  const flight = { fuel, command(name, f) { assert.equal(name, 'refill'); assert.ok(f > 0 && f <= 1); pending = () => { flight.fuel += (3200 - flight.fuel) * f; }; } };
  let pending = null, failed = 0, live = true;
  const t = createTransfer({ state, flight, current: () => live, failed: () => failed++ });
  return {
    t, flight, state, get failed() { return failed; }, kill() { live = false; },
    run(sec, latched = true) { for (let i = 0; i < sec * 60; i++) { flight.fuel -= burn * DT; t.advance(DT, latched); while (queue.length && queue[0].n-- <= 0) { pending?.(); pending = null; queue.shift().fn(); } } },
  };
}
{
  const a = tank({ fuel: 640, lag: 3 }); a.t.start(); a.run(30);
  assert.ok(Math.abs(a.flight.fuel - 640 - 32 * 30) < 70, `${a.flight.fuel} kg after 30 s`);
  a.run(0.2, false); const kept = a.flight.fuel; a.run(20, false); assert.equal(a.flight.fuel, kept, 'the gauge keeps what was received');
  a.t.start(); a.run(80); assert.ok(a.t.full && a.flight.fuel <= 3200 && a.flight.fuel > 3190);
  assert.ok(Math.abs(a.t.delivered - (a.flight.fuel - 640)) < 5 && a.state.refuelUsed && !a.failed);
  const b = tank({ fuel: 3000, burn: 0.8, lag: 1 }); b.t.start(); b.run(20); assert.ok(!b.t.full, 'an almost full tank is topped up slowly'); b.run(20); assert.ok(b.t.full && !b.failed, 'engines burning meanwhile');
  const u = tank({ unlimited: true }); u.t.start(); u.run(46); assert.ok(u.t.full && u.flight.fuel === 1000 && !u.state.refuelUsed, 'a rehearsal moves no fuel');
  const p = tank({ unlimited: true }); p.t.start(); p.run(40); const so = p.t.level; p.run(1, false); p.t.start(); p.run(0.1);
  assert.ok(so > 0.85 && p.t.level >= so, `the boom came off: the rehearsal goes on at ${p.t.level.toFixed(2)}, not from the start`); p.run(6); assert.ok(p.t.full);
  const k = tank({ lag: 5 }); k.t.start(); k.run(1.03); k.kill(); k.run(2); assert.equal(k.t.delivered, 0, 'late answers belong to nobody');
}
console.log('refuel-transfer ok');

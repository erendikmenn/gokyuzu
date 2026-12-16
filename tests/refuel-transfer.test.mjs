import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransfer } from '../src/refuel/transfer.js';
import { HOLD_TIME } from '../src/refuel/meeting.js';

function harness() {
  const replies = [], commands = [], completed = [];
  let failed = 0;
  const state = { def:{ spec:{ mass:{ fuelCapacity:2000 } } }, refuelUsed:false,
    simHost:{ afterSync: fn => replies.push(fn) } };
  const flight = { fuel:650, command(name,fraction) {
    assert.equal(name,'refill');
    assert.ok(fraction>0 && fraction<=1);
    commands.push(() => { flight.fuel += (2000-flight.fuel)*fraction; });
    return undefined;  // worker prediction
  } };
  const transfer = createTransfer({ state, flight, current:()=>!state.reset,
    failed:()=>failed++, completed:kg=>completed.push(kg) });
  return { transfer, flight, state, commands, replies, completed, get failed() { return failed; },
    commit() { commands.shift()(); replies.shift()(); } };
}

test('partial contact delivers progressively without duplicating fuel or the final receipt', () => {
  const h=harness(), t=h.transfer;
  t.advance(.98);
  assert.equal(h.commands.length,0);
  for(let k=1; k<=HOLD_TIME; ++k) {
    const before=h.flight.fuel;
    t.advance(k);
    t.advance(k);
    assert.equal(h.commands.length,1);
    h.commit();
    assert.equal(t.confirmed,k);
    assert.ok(h.flight.fuel>before && h.state.refuelUsed);
    assert.ok(Math.abs(h.flight.fuel-(650+1350*k/HOLD_TIME))<1e-6);
    if (k<HOLD_TIME) {
      assert.ok(h.flight.fuel<2000 && !t.done);
      h.flight.fuel-=1;
    }
  }
  t.advance(HOLD_TIME);
  assert.equal(h.completed.length,1);
  assert.equal(h.completed[0],1350+HOLD_TIME-1);
  assert.ok(t.done && h.flight.fuel===2000 && h.commands.length===0);
});

test('worker lag coalesces contact seconds and a late callback cannot score or mutate a reset', () => {
  const h=harness(), t=h.transfer;
  t.advance(1);
  for(let i=2;i<=8;i++) t.advance(i);
  assert.equal(h.commands.length,1);
  h.commit();
  t.advance(9);
  h.commit();
  assert.equal(h.flight.fuel,785);
  t.advance(HOLD_TIME);
  h.state.reset=true;
  h.state.refuelUsed=false;
  h.replies.shift()();
  assert.ok(!h.state.refuelUsed && !t.done && !h.failed && !h.completed.length);
});

test('the first rejected command restores scoring, a later rejection preserves supplied fuel', () => {
  for (const partial of [false,true]) {
    const h=harness();
    if(partial) { h.transfer.advance(4); h.commit(); }
    const before=h.flight.fuel;
    h.flight.command=()=>false;
    h.transfer.advance(7);
    h.replies.shift()();
    assert.equal(h.failed,1);
    assert.equal(h.state.refuelUsed,partial);
    assert.equal(h.flight.fuel,before);
    assert.equal(h.completed.length,0);
  }
});

test('an unchanged worker snapshot does not confirm a small delivery', () => {
  const h=harness();
  h.flight.fuel=1960;
  h.transfer.advance(1);
  h.replies.shift()();
  assert.equal(h.failed,1);
  assert.ok(!h.state.refuelUsed && !h.transfer.done);
  assert.equal(h.transfer.confirmed,0);
});

test('reconnecting after a detour does not refund missed consumption at once', () => {
  const h=harness();
  h.transfer.advance(30);
  h.commit();
  assert.equal(h.flight.fuel,1100);
  h.transfer.advance(30,false);
  h.flight.fuel-=300;
  h.transfer.advance(31);
  h.commit();
  assert.equal(h.flight.fuel,820);
  assert.equal(h.transfer.confirmed,31);
  h.transfer.advance(HOLD_TIME);
  h.commit();
  assert.equal(h.flight.fuel,2000);
});

test('practice never changes the aircraft or submits fuel commands', () => {
  const h=harness();
  h.state.fuelUnlimited=true;
  h.transfer.advance(HOLD_TIME/2);
  h.transfer.advance(HOLD_TIME);
  assert.ok(h.transfer.done && !h.commands.length && !h.state.refuelUsed);
  assert.deepEqual(h.completed,[0]);
  assert.equal(h.flight.fuel,650);
});

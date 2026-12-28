import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createInThreadHost } from '../src/sim/host.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { loadWasmFactories } from '../src/flight/wasm-load.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import { turnaround } from '../src/ground/turnaround.js';
import { atStand, createStandAllocator } from '../src/ground/stands.js';
import { clearStrip, PUSH } from '../src/ground/guidance.js';
import { loadField } from './ground-field.mjs';

const wasm = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url);
const factories = [createFixedWingModel];
if (existsSync(wasm)) factories.push((await loadWasmFactories(readFileSync(wasm))).fixedWing);
const sf = loadField('sf', 'KSFO');
const world = sf?.world || { getGroundHeight: () => 3, isWater: () => false, isOnRunway: () => false, hitTest: () => null };

function run(make, spec, ref, mode) {
  const host = createInThreadHost({ world });
  const f = host.attach(make(spec, { failureSeed: 123 }));
  const stop = sf ? createStandAllocator(sf.apt.meta).reserve(spec, { back: PUSH, clear: (p) => p.ref === ref })
    : { x: 3, z: 4, h: 88, nose: -spec.contacts[0].position.z };
  const unlimited = mode === 'unlimited';
  f.setUnlimitedFuel(unlimited);
  f.reset({ ...atStand(stop, -stop.nose - 32), heading: stop.h * Math.PI / 180 }, world);
  const options = { unlimited, manifest: {}, canTow: (p, d) => mode !== 'blocked' && (!sf || clearStrip(sf.apt, world, spec, p, d)) };
  let t = turnaround(f, stop, options);
  t.act('next');
  assert.equal(t.phase, 'taxi', 'cannot park 32 m short');
  let throttle = 0.2;
  function until(phase, ready = () => true) {
    const limit = ['empty','loaded'].includes(phase) ? 550 : 400;
    for (let i = 0; i < limit; i++) {
      const input = t.control({ throttle, brake: 0, yaw: 0, roll: 0, pitch: 0 }, 0.1);
      throttle = input.throttle;
      host.step(0.1, input); host.frame();
      assert.ok(!f.crashed, f.crashReason);
      if (t.phase === phase && ready()) return;
      assert.notEqual(t.phase, 'done', t.reason);
    }
    assert.fail('stuck at ' + t.phase + ', expected ' + phase);
  }
  until('taxi', () => t.guide.ready);
  const next = (phase) => { t.act('next'); until(phase); };
  next('parked');
  throttle = 1;
  next('connect');
  assert.ok(!throttle && f.parkingBrake);
  const initial = f.mass, fuel = f.fuel;
  if (mode === 'blocked') {
    t.act('skip'); until('push'); next('done');
    assert.ok(t.reason && f.parkingBrake && f.engines.every((e) => !e.out));
  } else {
    next('unload');
    assert.equal(t.dock, 1);
    if (mode === 'cancel') {
      t.act('next');
      until('unloading', () => t.bags < 40);
      const partial = t.bags;
      t.act('cancel');
      assert.ok(t.phase==='unloading' && t.aborting && t.carts===1);
      const frozen=f.mass-f.fuel;
      until('disconnect');
      assert.equal(t.bags,partial);
      assert.equal(f.mass-f.fuel,frozen);
      assert.ok(t.carts===1 && t.dock===1 && f.parkingBrake);
      until('start'); next('done');
      assert.ok(partial > 0 && partial < 40 && f.parkingBrake);
      t = turnaround(f, stop, options);
      next('parked'); next('connect'); next('unload');
      assert.equal(t.bags, partial, 'resume the remaining bags');
    }
    next('empty');
    assert.equal(f.mass - f.fuel, initial - fuel - 1200);
    if (mode === 'cancel') {
      t.act('cancel');
      until('disconnect',()=>t.progress>.1);
      assert.ok(t.dock===1 && f.engines.every(e=>e.out));
      until('start'); next('done');
      assert.ok(t.phase === 'done' && f.parkingBrake && f.engines.every((e) => !e.out));
      t = turnaround(f, stop, options);
      next('parked'); next('connect'); next('empty');
      const current = f.fuel;
      assert.equal(t.bags, 0);
      t.act('noFuel'); until('load');
      next('loaded');
      assert.equal(f.fuel, current);
      assert.equal(f.mass - f.fuel, initial - fuel, 'only reload the original complement');
      next('push');
      t.act('next'); until('towing', () => t.moved > 4);
      t.act('cancel');
      assert.equal(t.phase,'unhook');
      assert.ok(f.parkingBrake && f.engines.every(e=>e.out));
      until('start'); next('done');
      assert.ok(f.parkingBrake && f.engines.every((e) => !e.out));
    } else {
      next('load');
      assert.equal(f.fuel, unlimited ? fuel : spec.mass.fuelCapacity);
      next('loaded');
      assert.equal(f.mass, initial - fuel + f.fuel);
      next('push');
      assert.ok(!t.dock && !t.carts && !t.tanker && t.tug === 1);
      next('start');
      assert.ok(f.parkingBrake && !t.tug && Math.abs(t.moved - PUSH) < 0.1);
      t.act('next');
      until('starting',()=>t.progress>.5);
      assert.ok(f.engines.every(e=>e.out && e.n1>.04 && e.n1<.17));
      until('route');
      next('done');
      assert.ok(f.engines.every((e) => !e.out));
    }
  }
  host.model.dispose?.();
}
for (const make of factories) {
  run(make, airbus, 'A15', 'full');
  run(make, boeing, 'G6', 'full');
  run(make, boeing, 'G6', 'cancel');
  run(make, airbus, 'A15', 'blocked');
  run(make, airbus, 'A15', 'unlimited');
}
console.log('PASS ground turnaround: manual roll, services, fuel modes, blocked tow, skip, cancel and departure', factories.length, 'model(s)');

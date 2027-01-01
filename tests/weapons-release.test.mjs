// The trigger in free flight. Run: node tests/weapons-release.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inventory } from '../src/weapons/inventory.js';
import { flightLoad, readLoad, writeLoad } from '../src/weapons/carry.js';
import { PRESETS, countOf, stationsOf, storeOf } from '../src/weapons/mounts.js';
import { loadedSpec } from '../src/weapons/loaded-spec.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createWasmFixedWing } from '../src/flight/wasm-model.js';
import { loadFdmWasm } from '../rust/gokyuzu-wasm/js/fdm-wasm.mjs';
import f16 from '../src/aircraft/f16/spec.js';

// Practice must repeat the same release sequence, including multi-bomb
// racks, without touching the mounted load or the saved counts.
for (const [id, presets] of Object.entries(PRESETS)) {
  for (const preset of presets) {
    const practice = inventory(id, preset.id, false, 'unlimited');
    if (!practice.armed) continue;
    const snapshot = practice.text, original = structuredClone(practice.flight);
    for (let i = 0; i < practice.typesLeft; i++) {
      const finite = inventory(id, preset.id);
      finite.selectType(finite.findType(k => k === practice.selected.id));
      const salvo = Array.from({ length: finite.selected.count }, () => finite.take());
      for (let n = 0; n < 3; n++) {
        for (const piece of salvo) assert.deepEqual(practice.take(), piece);
      }
      practice.next();
    }
    for (let i = 0; i < 500; i++) assert.ok(practice.fireGun());
    assert.equal(practice.gun, 480);
    assert.equal(practice.canRearm, false);
    assert.deepEqual(practice.spent, {});
    assert.equal(practice.text, snapshot);
    assert.deepEqual(practice.flight, original);
    const first = practice.take();
    practice.reset();
    assert.deepEqual(practice.take(), first);
  }
}
assert.equal(inventory('f16', '4:tank370', false, 'unlimited').unlimited, false);
assert.equal(inventory('f16', '1:aim9x:1', true, 'unlimited').unlimited, false);

for (const [id, presets] of Object.entries(PRESETS)) {
  for (const { id: name, load } of presets) {
    const inv = inventory(id, name), original = flightLoad(id, load);
    assert.deepEqual(inv.flight, original);
    const left = new Set(inv.flight.list.filter(r => !r.name.endsWith('tank')).map(r => r.name));
    while (inv.selected) {
      const before = inv.flight, round = inv.take();
      const store = storeOf(round.model);
      assert.ok(left.has(store.name));
      assert.equal(before.mass - inv.flight.mass, store.massKg);
      assert.equal(before.fuel, inv.flight.fuel);
      assert.equal(inv.flight.list.reduce((n, e) => n + e.count, 0), before.list.reduce((n, e) => n + e.count, 0) - 1);
      const back = inventory(id, inv.text, true);
      assert.deepEqual(back.flight, inv.flight);
      assert.deepEqual(back.spent, inv.spent);
      if (!inv.flight.list.some(r => r.name === store.name)) left.delete(store.name);
    }
    assert.equal(left.size, 0);
    assert.equal(inv.take(), null);
    assert.equal(inv.next(), null);
    inv.reset();
    assert.equal(inv.text, writeLoad(load));
    assert.deepEqual(inv.flight, original);
  }
  for (const s of stationsOf(id)) for (const model of s.takes) {
    const inv = inventory(id, s.id + ':' + model);
    if (storeOf(model).fuelKg) { assert.equal(inv.take(), null); continue; }
    for (let i = 0; i < countOf(s, model); i++) {
      const p = inv.take();
      assert.equal(p.model, model);
      assert.equal(p.station, s.id);
      assert.ok(Number.isFinite(p.x + p.y + p.z + p.pitch + p.roll));
    }
    assert.equal(inv.selected, null);
  }
}
const rack = inventory('f16', 'mk82');
assert.equal(rack.next().id, 'aim120c');
rack.next(); rack.next();
assert.equal(rack.selected.id, 'mk82');
assert.equal(rack.selected.count, 6);
assert.deepEqual(Array.from({ length: 6 }, () => rack.take().station), ['3','7','3','7','3','7']);
assert.equal(rack.selected.id, 'aim120c');
assert.equal(inventory('f16', '3:mk82:4', true), null);
assert.equal(inventory('f16', '3:mk82:1'), null);
assert.equal(inventory('f16', '4:tank370:1', true), null);
assert.equal(inventory('f16', '1:aim120c:1,1:aim9x', true), null);
assert.equal(inventory('f16', 'sade'), null);
assert.deepEqual(readLoad('f16', 'mk82'), PRESETS.f16.find(p => p.id === 'mk82').load);

const world = { getGroundHeight: () => 0, isWater: () => false, hitTest: () => null, getObstacleHeight: () => -Infinity };
const start = { x: 0, z: 0, altitude: 900, heading: 0, speed: 200 };
const wasm = new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url);
const factories = [createFixedWingModel];
if (existsSync(wasm)) {
  const core = await loadFdmWasm(readFileSync(wasm));
  factories.push(spec => createWasmFixedWing(core, spec, {}));
}
const results = [];
for (const make of factories) {
  const inv = inventory('f16', '1:aim120c,9:aim120c'), spec = loadedSpec(f16, inv.flight);
  const host = createInThreadHost({ world }), model = make(spec), v = host.attach(model);
  v.reset(start, world);
  const original = v.mass, fuel = v.fuel, drag = spec.aero.CD0Mach.y[0];
  for (const bad of [{ mass: -1e6 }, { fuel: 10 }, { drag: -1e6 }, { drag: NaN }]) {
    assert.equal(v.command('stores', { ...inv.flight, ...bad }), false);
    assert.equal(v.mass, original);
    assert.equal(v.spec.load, inv.flight);
  }
  for (let i = 1; i <= 2; i++) {
    inv.take();
    assert.equal(v.command('stores', inv.flight), true);
    assert.equal(v.mass, original - i * 161);
    assert.equal(v.fuel, fuel);
    assert.equal(v.spec.load.list.length, 2 - i);
    assert.ok(v.spec.aero.CD0Mach.y[0] < drag);
  }
  for (let i = 0; i < 60; i++) host.step(1 / 60, { throttle: 0.6, pitch: 0, yaw: 0, roll: 0, brake: 0 });
  host.frame();
  results.push([v.mass, ...v.position.toArray()]);
  inv.reset();
  v.command('stores', inv.flight);
  v.reset(start, world);
  assert.equal(v.mass, original);
  assert.equal(v.spec.aero.CD0Mach.y[0], drag);
  assert.ok(!f16.load);
  const heavier = inventory('f16', 'yerli');
  assert.equal(v.command('rearm', heavier.flight), false);
  v.reset({ ...start, altitude: undefined, speed: 0 }, world);
  const groundMass = v.mass, groundFuel = v.fuel;
  assert.equal(v.command('rearm', heavier.flight), true);
  assert.equal(v.fuel, groundFuel);
  assert.equal(v.mass, groundMass + heavier.flight.mass - inv.flight.mass);
  assert.equal(v.spec.mass.fuelCapacity, f16.mass.fuelCapacity + heavier.flight.fuel);
  v.reset({ ...start, altitude: undefined, speed: 0 }, world);
  assert.equal(v.command('rearm', inv.flight), true);
  assert.equal(v.spec.mass.fuelCapacity, f16.mass.fuelCapacity);
  assert.equal(v.fuel, Math.min(f16.mass.fuelCapacity, groundFuel + heavier.flight.fuel));
  assert.equal(v.mass - v.fuel, groundMass - groundFuel);
  model.dispose?.();
}
assert.deepEqual(results[0], results.at(-1));
console.log('PASS every station, partial racks, tanks, reset, save and live mass / drag on ' + results.length + ' flight model(s)');

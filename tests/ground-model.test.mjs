// Same commands over FlightView and the real JS / Rust flight models, including engine rundown.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createInThreadHost } from '../src/sim/host.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { loadWasmFactories } from '../src/flight/wasm-load.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const wasm = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', import.meta.url);
const factories = [createFixedWingModel];
if (existsSync(wasm)) factories.push((await loadWasmFactories(readFileSync(wasm))).fixedWing);
else console.log('SKIP ground model WASM: no local build');

const world = { getGroundHeight: () => 4, isWater: () => false, isOnRunway: () => false, hitTest: () => null };
for (const spec of [airbus, boeing]) {
  const results = [];
  for (const make of factories) {
    const host = createInThreadHost({ world });
    const f = host.attach(make(spec, { failureSeed: 123 }));
    const cmd = (op, value) => f.command('ground', { op, value });
    const idle = (n) => {
      for (let i = 0; i < n; i++) { host.step(0.1, { throttle: 0, yaw: 0, roll: 0, pitch: 0, brake: 0 }); host.frame(); }
    };
    const start = { x: 1, z: 3, heading: 0.8 };
    f.reset({ ...start, altitude: 900, speed: 125 }, world);
    assert.equal(cmd('brake', 1), false);
    assert.equal(cmd('engines', 0), false);
    f.reset(start, world, { parkingBrake: false });
    assert.equal(cmd('engines', 0), false);
    assert.ok(cmd('brake', 1));
    assert.ok(f.parkingBrake);
    idle(5);
    assert.equal(cmd('fuel', 12000), false);
    assert.ok(cmd('engines', 0));
    assert.equal(cmd('zfw', 54000), false, 'wait for spool down');
    const fuel = f.fuel;
    idle(50);
    assert.ok(f.engines.every((e) => e.out && !e.failed && e.n1 < 0.05 && !e.fuelFlow));
    assert.equal(f.failures.active.size, 0);
    assert.equal(f.fuel, fuel);
    assert.equal(cmd('fuel', NaN), false);
    assert.equal(cmd('zfw', spec.mass.empty - 1), false);
    assert.equal(cmd('fuel', 25000), false);
    assert.ok(cmd('zfw', 54000));
    assert.equal(f.mass, 54000 + fuel);
    assert.ok(cmd('fuel', 12000));
    assert.ok(cmd('zfw', 56000));
    assert.equal(f.mass, 68000);
    assert.equal(cmd('tow', 0.3), false);
    assert.ok(cmd('brake', 0));
    assert.equal(cmd('tow', 2), false);
    const p = f.position.clone();
    for (let i = 0; i < 20; i++) { assert.ok(cmd('tow', 0.3)); idle(1); }
    assert.ok(Math.abs(f.position.distanceTo(p) - 6) < 0.05);
    assert.ok(f.position.x < p.x && f.position.z > p.z);
    const arc = curvature => f.command('ground', {op:'tow', value:.25, curvature});
    assert.equal(arc(.08), false);
    assert.equal(arc(Infinity), false);
    const h = f.heading;
    for (let i = 0; i < 80; i++) { assert.ok(arc(.025)); idle(1); }
    assert.ok(Math.abs(f.heading - h - .5 * 180 / Math.PI) < .02, 'reverse turn about the main wheels');
    for (let i = 0; i < 80; i++) { assert.ok(arc(-.025)); idle(1); }
    assert.ok(Math.abs(f.heading - h) < .02);
    assert.ok(cmd('brake', 1));
    assert.ok(cmd('engines', 1));
    idle(10);
    assert.ok(f.fuel < 12000 && f.engines.every((e) => e.n1 > 0.1 && !e.out));
    results.push([f.fuel, f.mass, f.heading, ...f.position.toArray()]);
    assert.ok(cmd('engines', 0));
    f.reset(start, world);
    idle(10);
    assert.ok(f.engines.every((e) => !e.out));
    f.failures.inject('engine', { index: 0 });
    cmd('engines', 1);
    assert.ok(f.engines[0].out && f.engines[0].failed);
    host.model.dispose?.();
  }
  if (results.length === 2) assert.deepEqual(results[0], results[1]);
  console.log('PASS ground model', spec.id, factories.length === 2 ? 'JS + WASM' : 'JS');
}

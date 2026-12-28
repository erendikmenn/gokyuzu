// node tests/ground-ltfj-flight.mjs --chart=path/to/taxi-pages [--wasm] [--all]
// Real touchdown, stop, Tower and Ground handoffs and every wheel on the
// native airport. No telemetry, system speech, network access or renderer.
import assert from 'node:assert/strict';
import { groundGame, land, models, wheelSurface } from './ground-game.mjs';
import { atStand } from '../src/ground/stands.js';
import { parkedColliders } from './ground-parked.mjs';
import { loadTaxiCharts } from './ground-charts.mjs';
import jet from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const args = process.argv.slice(2);
const make = models[Number(args.includes('--wasm'))];
assert.ok(make, 'Build the WASM flight model first');
const charts = await loadTaxiCharts(args.find(a => a.startsWith('--chart='))?.slice(8));
assert.ok(charts.has('LTFJ'), 'Pass --chart= with a pack containing taxi/LTFJ');
const full = args.includes('--all');
const frame = Number(args.find(a => a.startsWith('--hz='))?.slice(5));
assert.ok(!frame || frame >= 8 && frame <= 120);
for (const spec of full ? [jet, narrow, boeing] : [jet]) {
  for (const id of full ? ['06R','24L','06L','24R'] : ['06R','24L']) {
    const g = groundGame('LTFJ', {make, spec});
    const {world, f, permit, ops, gate, step} = g;
    try {
      await gate.prepareTaxi();
      const extra = await parkedColliders(g), hit = world.hitTest;
      world.hitTest = (...a) => extra.hitTest(...a) || hit(...a);
      const solid = wheelSurface(g);
      const wheels = spec.contacts.filter(c => c.kind === 'main' || c.kind === 'nose');
      const label = spec.id + ' LTFJ ' + id;
      await land(g, id);
      const t = ops.active, resets = f.resets;
      g.press('planIn');
      g.until('vacate');
      const {lane, driver} = t;
      if (id==='06R' || id==='24L') assert.ok(lane.legs.some(l => l.phase==='cross'));
      let frames = 0;
      for (const leg of lane.legs) {
        permit(leg.phase,'autoIn');
        while (t.phase === 'taxiIn') {
          assert.ok(frames++ < 2200*(frame||10), label + ' stalled');
          step(frame ? 1/frame : undefined);
          const pose = {...f.position, h:f.heading};
          for (const {name,position:p} of wheels) {
            assert.ok(solid(atStand(pose,-p.z,p.x)),label + ' ' + name +
              ' off pavement at ' + driver.travelled.toFixed(1) + ' m');
          }
        }
        assert.ok(f.parkingBrake && !driver.blocked, driver.reason);
      }
      assert.ok(t.phase==='parked' && t.guide.ready && f.resets===resets);
      assert.ok(!f.autobrake && !f.flapsIndex && !f.flaps);
      console.log('PASS', label, '→', gate.id, 'nose error', t.guide.distance.toFixed(2),
        'm,', frames*wheels.length, 'wheel samples');
    } finally {
      g.dispose();
    }
  }
}

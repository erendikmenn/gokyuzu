// Worker SimHost prerequisites and host (docs/arch/sim-split.md "Worker host"): the host-seeded random-failure
// scheduler, … Run: node tests/sim-worker.test.mjs
// No framework: prints a PASS/FAIL table, exits 1 on failure.
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { newSeed } from '../src/sim/host.js';

const rows = [];
function check(name, ok, detail = '') { rows.push({ name, ok: !!ok, detail: String(detail) }); }
const SPECS = {};
for (const id of ['a320neo', 'b737', 'f16', 'f22', 'uh60']) SPECS[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;
const FLAT = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const model = (id, opts) => (SPECS[id].category === 'helicopter' ? createHelicopterModel : createFixedWingModel)(SPECS[id], opts);

// ---- 1. random failures seeded by the host ------------------------------------------------------------------------
{
  const draws = (id, seed) => {
    const m = model(id, { failureSeed: seed });
    const r = m.failures.random, out = [];
    for (let i = 0; i < 12; i++) { out.push(r.fire('rare', 'cruise')); m.failures.clear(); }
    return { out: out.join(','), source: r.source };
  };
  let same = true, differ = true, auto = true;
  for (const id of Object.keys(SPECS)) {
    const a = draws(id, 12345), b = draws(id, 12345), c = draws(id, 54321), z1 = draws(id, 0), z2 = draws(id, 0);
    if (a.out !== b.out || z1.out !== z2.out) same = false;
    if (a.out === c.out && id !== 'uh60') differ = false;   // (the UH-60 has fewer failure kinds: a repeat is possible)
    if (a.source !== 'auto') auto = false;
  }
  check('failureSeed: two models with the host\'s seed draw the same random failures (5 aircraft × 12 draws, seeds 12345 and 0)', same);
  check('failureSeed: another seed draws another sequence (per aircraft); source stays \'auto\' (seed() would make it \'manual\')', differ && auto);
  const s1 = newSeed(), s2 = newSeed();
  check('newSeed(): 32-bit unsigned integers from the platform CSPRNG', Number.isInteger(s1) && s1 >= 0 && s1 < 2 ** 32 && s1 !== s2, `${s1} ${s2}`);
  // a host without window.__game (the worker): settings and tutorial state through setHost
  const m = model('a320neo', { failureSeed: 7 }), r = m.failures.random;
  r.setHost({ mode: 'realistic', hold: true });
  r._readHost();
  const held = r.mode === 'realistic' && r._hostHold === true;
  r.setHost({ mode: 'off', hold: false });
  r._readHost();
  check('setHost({ mode, hold }): the scheduler reads the host\'s settings instead of window.__game', held && r.mode === 'off' && r._hostHold === false);
  // through tick(): no window.__game here; a held host never fires, a hosted mode fires (realistic, after the 60 s grace)
  const run = (hold) => {
    const f = model('a320neo', { failureSeed: 99 });
    f.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 200 }, FLAT);   // (cruise: parked has no hazard)
    f.failures.random.setHost({ mode: 'realistic', hold });
    f.failures.random.elapsed = 1e4;
    for (let i = 0; i < 100000 && !f.failures.active.size; i++) f.failures.random.tick(1);
    return f.failures.active.size;
  };
  check('setHost through tick(): a hosted mode fires without window.__game, hold: true never does', globalThis.__game === undefined && run(false) > 0 && run(true) === 0);
}

let failed = 0;
console.log('\n=== sim worker ' + '='.repeat(80));
for (const r of rows) { if (!r.ok) failed++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(112)} ${r.detail}`); }
console.log(`\n${rows.length - failed}/${rows.length} passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);

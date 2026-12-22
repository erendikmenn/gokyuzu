// Route approaches entered fast and high: either a stabilised approach and a landing in the touchdown zone, or a broken-off
// approach that keeps the autopilot engaged and tells the pilot. Never a dive at the runway, never a long landing, and
// after a fighter's autopilot landing the wheels are braked until the pilot takes over.
import assert from 'node:assert/strict';
import { FDM, createFixedWingModel } from './fdm.mjs';
import { AIRCRAFT, FIGHTERS, FT, flyApproach, specOf } from './autopilot-scenarios.mjs';
import { makeWorld } from './sim-worker-world.mjs';

const ENTRIES = [
  { high: 0, fast: 0 }, { high: 0, fast: 80, nm: 7 }, { high: 300, fast: 30 }, { high: 600, fast: 60 }, { high: 1200, fast: 60 },
  { high: 900, fast: 100, nm: 4 },
];
for (const id of AIRCRAFT) {
  const fighter = FIGHTERS.includes(id), said = [];
  for (const e of ENTRIES) {
    const r = await flyApproach(id, { ...e, seconds: 420 }), what = `${id} +${e.high} m +${e.fast} kt ${e.nm ?? 12} NM`;
    assert.ok(!r.crash, `${what}: no crash (${r.crash})`);
    assert.ok(r.overVle <= 0 && r.overVfe <= 0 && r.overVmo <= 0, `${what}: gear and flaps inside their limits`);
    assert.ok(r.sbCount <= 3, `${what}: no speedbrake hunting (${r.sbCount})`);
    assert.ok(!r.warnings.includes('pullUp') && !r.warnings.includes('sinkRate'), `${what}: no GPWS alert (${r.warnings})`);
    const off = r.events.includes('nav:unstable');
    said.push(off ? 'broken off' : 'landed');
    if (off) {
      assert.ok(!r.touch && !r.events.some((x) => x.startsWith('off:')), `${what}: not landed, the autopilot stays engaged (${r.events})`);
      const last = r.trace[r.trace.length - 1];
      assert.ok(last.agl > 800 && Math.abs(last.vs) < 2, `${what}: level at the missed-approach height (${last.agl.toFixed(0)} m)`);
      assert.ok(Math.min(...r.trace.map((s) => s.agl)) > 60, `${what}: broken off in time`);
      continue;
    }
    // 150 m above the runway: on the path, near VAPP, the gear down
    const gate = r.trace.find((s) => s.agl < 150);
    assert.ok(Math.abs(gate.dev) < 20 && gate.ias < gate.vapp + 25 && gate.gear > 0.98, `${what}: stabilised at 150 m`);
    assert.ok(r.touch && r.touch.onRunway && r.touch.past > 150 && r.touch.past < 900 && r.touch.fpm < 400, `${what}: touchdown ${JSON.stringify(r.touch)}`);
    assert.ok(r.stop.left > 300 && r.stop.gs < 0.5 && r.stop.onRunway && Math.abs(r.stop.lateral) < 5, `${what}: stopped on the runway, hands off (${JSON.stringify(r.stop)})`);
    assert.equal(r.wheelBrakeAir, 0, `${what}: no wheel brake in the air`);
    assert.equal(r.events[r.events.length - 1], fighter ? 'off:touchdown' : 'off:rollout');
  }
  assert.deepEqual(said.slice(0, 4), ['landed', 'landed', 'landed', 'landed'], `${id}: +600 m / +60 kt is still landed (${said})`);
  assert.equal(said[5], 'broken off', `${id}: +900 m at 4 NM is not`);
  console.log('PASS', FDM, id, said.join(', '));
}

// the airliners' hot entries with room to spare, not on the limit of the 150 m gate (VAPP + 25 kt): a start a little
// further in, or the game's own frame times, must not turn the landing into a broken-off approach
for (const id of ['a320neo', 'b737']) {
  const left = [];
  for (const e of [{ high: 600, fast: 60, nm: 12 }, { high: 600, fast: 60, nm: 11.5 }, { high: 600, fast: 60, nm: 11 }, { high: 900, fast: 40, nm: 14 }]) {
    const r = await flyApproach(id, { ...e, seconds: 420 }), what = `${id} +${e.high} m +${e.fast} kt ${e.nm} NM`;
    assert.ok(r.touch && r.touch.onRunway && r.touch.past < 900 && !r.events.includes('nav:unstable'), `${what}: landed (${r.events})`);
    const gate = r.trace.find((s) => s.t > 5 && s.agl < 150);
    assert.ok(gate.ias < gate.vapp + 12, `${what}: ${(gate.ias - gate.vapp).toFixed(0)} kt above VAPP at 150 m`);
    assert.ok(r.sbCount <= 2, `${what}: speedbrake ×${r.sbCount}`);
    left.push(`${(gate.ias - gate.vapp).toFixed(0)}`);
  }
  console.log('PASS', FDM, id, `hot and high from 11 to 14 NM: ${left.join(' / ')} kt above VAPP at 150 m`);
}

for (const id of ['f16', 'a320neo']) {
  const r = await flyApproach(id, { high: 900, fast: 100, nm: 4, retry: true });
  assert.ok(r.events[0] === 'nav:unstable' && r.touch && r.touch.onRunway && r.touch.past < 900 && r.stop.left > 300, `${id}: ${r.events} ${JSON.stringify(r.touch)}`);
  console.log('PASS', FDM, id, 'the runway selected again after a broken-off approach: landed');
}

// the light brake after a fighter's autopilot landing: the pedal or thrust ends it, and it does not survive a take-off
{
  const world = makeWorld('sf', 4), spec = await specOf('f16');
  for (const act of ['pedal', 'thrust']) {
    const r = await flyApproach('f16', { high: 0, fast: 0, nm: 5, keep: true }), f = r.model;
    assert.ok(f.onGround && f.groundSpeed > 30 && f.autobrake === 'LO' && f.brakes > 0.2, `braking after the touchdown (${f.autobrake}, ${f.brakes})`);
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: f.pendingThrottle ?? 0 };
    f.pendingThrottle = null;
    if (act === 'pedal') input.brake = 1; else input.throttle = 0.5;
    f.step(1 / 30, input, world); f.step(1 / 30, input, world);
    assert.equal(f.autobrake, '', `${act}: the pilot has the brakes`);
    input.brake = 0;
    for (let i = 0; i < 30; i++) f.step(1 / 30, input, world);
    assert.equal(f.brakes, 0);
    f.dispose?.();
  }
  const f = createFixedWingModel(spec, {});
  f.reset({ x: 0, z: 0, altitude: 800, speed: 120, heading: 0 }, world);
  assert.equal(f.autobrake, '');
  console.log('PASS', FDM, 'f16 the pedal or thrust ends the brake after the autopilot landing');
}

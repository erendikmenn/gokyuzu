// Route approaches entered fast and high: either a stabilised approach and a landing in the touchdown zone, or a broken-off
// approach that keeps the autopilot engaged and tells the pilot. Never a dive at the runway, never a long landing, and
// after a fighter's autopilot landing the wheels are braked until the pilot takes over.
import assert from 'node:assert/strict';
import { FDM, createFixedWingModel } from './fdm.mjs';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { AIRCRAFT, FIGHTERS, KT, flyApproach, specOf } from './autopilot-scenarios.mjs';
import { makeWorld } from './sim-worker-world.mjs';

const ENTRIES = [
  { high: 0, fast: 0 }, { high: 0, fast: 80, nm: 7 }, { high: 300, fast: 30 }, { high: 600, fast: 60 }, { high: 1200, fast: 60 },
  { high: 900, fast: 100, nm: 3 },
];
for (const id of new Set([...AIRCRAFT, 'a350'])) {
  const fighter = FIGHTERS.includes(id), said = [];
  for (const e of ENTRIES) {
    const r = await flyApproach(id, { ...e, seconds: e.high > 900 ? 900 : 420 }), what = `${id} +${e.high} m +${e.fast} kt ${e.nm ?? 12} NM`;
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
  assert.equal(said[5], 'broken off', `${id}: +900 m at 3 NM is not`);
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

// the same in moderate turbulence: no hunting on the glide slope either
for (const id of ['a320neo', 'b737']) for (const e of [{ high: 300, fast: 30 }, { high: 600, fast: 60 }]) {
  const r = await flyApproach(id, { ...e, seconds: 420, weather: { windFromDeg: 280, windKt: 15, turbulence: 'moderate', seed: 7 } });
  assert.ok(r.touch && r.touch.onRunway && r.sbCount <= 3, `${id} +${e.high} m in turbulence: landed, speedbrake ×${r.sbCount} (${r.events})`);
}

// a plain ILS (no route, the pilot's flaps and selected speed): the speed on the glide slope is the pilot's, the
// autopilot neither brakes below it nor works the thrust against the speedbrake
{
  const world = makeWorld('sf', 4), e = runwayEnds(world.runways).find((x) => x.name === 'KSFO 28R'), d = 10 * 1852;
  for (const id of ['a320neo', 'b737']) {
    const f = createFixedWingModel(await specOf(id), {}), altitude = e.elevation + (d + 300) * e.gsTan - 60;
    f.reset({ x: e.x - d * e.dx, z: e.z - d * e.dz, heading: Math.atan2(e.dx, -e.dz), altitude, speed: 225 * KT }, world, { gearDown: true, flapIndex: 1 });
    const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: f.pendingThrottle ?? 0.4 };
    f.pendingThrottle = null;
    f.step(0, input, world);
    f.command('autopilot');
    f.autopilot.altitude = altitude; f.autopilot.speed = 220 * KT;
    let onPath = 0, brake = 0, slowest = Infinity;
    for (let i = 0; i < 100 * 60 && f.agl > 350; i++) {
      if (f.pendingThrottle != null) { input.throttle = f.pendingThrottle; f.pendingThrottle = null; }
      f.step(1 / 60, input, world);
      if (!/G\/S/.test(f.autopilot.mode) || ++onPath < 1800) continue;
      brake = Math.max(brake, f.speedbrake); slowest = Math.min(slowest, f.ias / KT);
    }
    assert.ok(onPath > 2400 && brake < 0.02 && slowest > 215, `${id} ILS at the pilot's 220 kt: speedbrake ${brake.toFixed(2)}, down to ${slowest.toFixed(0)} kt`);
    f.dispose?.();
  }
  console.log('PASS', FDM, 'plain ILS: the selected speed is held, no speedbrake');
}

for (const id of ['f16', 'a320neo']) {
  const r = await flyApproach(id, { high: 900, fast: 100, nm: 3, retry: true });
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

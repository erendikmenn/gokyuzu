// Fighters, autopilot engaged: too fast → it brakes by itself, too high → it really comes down, both at once, and the
// pilot's hand on the speedbrake or the throttle always wins. The targets must be reached AND held to the end.
import assert from 'node:assert/strict';
import { FDM, createFixedWingModel } from './fdm.mjs';
import { FIGHTERS, FT, KT, flyCase, flySequence, specOf } from './autopilot-scenarios.mjs';
import { makeWorld } from './sim-worker-world.mjs';

const GUSTS = { windFromDeg: 300, windKt: 15, turbulence: 'moderate', seed: 3 };
const healthy = (r, what) => {
  assert.ok(!r.apOff && !r.crash, `${what}: the autopilot stays engaged (${r.apOff || r.crash})`);
  assert.ok(r.nMin > -0.3 && r.nMax < 3 && r.bankMax < 5, `${what}: gentle, n ${r.nMin.toFixed(2)}…${r.nMax.toFixed(2)}`);
  assert.ok(r.overVmo <= 0 && r.overMmo <= 0, `${what}: inside VMO / MMO`);
  assert.equal(r.wheelBrakeAir, 0, `${what}: no wheel brake in the air`);
};
const held = (r, what, alt, spd) => {
  assert.ok(r.tAlt != null && r.tAlt <= alt, `${what}: altitude reached and held after ${r.tAlt} s (≤ ${alt})`);
  assert.ok(r.altOver < 10, `${what}: no altitude overshoot (${r.altOver.toFixed(1)} m)`);
  assert.equal(r.stuck, 0, `${what}: never level high above the target`);
  if (spd) assert.ok(r.tSpd != null && r.tSpd <= spd, `${what}: speed reached and held after ${r.tSpd} s (≤ ${spd})`);
  assert.ok(r.end.sb < 0.01, `${what}: speedbrake in at the end`);
};

for (const id of FIGHTERS) {
  const slow = await flyCase(id, 'slow');
  healthy(slow, `${id} speed cut`);
  held(slow, `${id} speed cut`, 5, 75);
  assert.ok(slow.sbMax > 0.95 && slow.sbCount === 1 && slow.sbFlips <= 2, `${id}: speedbrake out once and back in (${slow.sbCount}×, ${slow.sbFlips} reversals)`);

  for (const [name, alt, spd] of [['drop', 150, 130], ['both', 230, 215], ['limit', 170, 150]]) {
    const r = await flyCase(id, name), what = `${id} ${name}`;
    healthy(r, what); held(r, what, alt, spd);
    assert.ok(r.sbMax > 0.5 && r.sbCount === 1 && r.sbFlips <= 3, `${what}: speedbrake works without hunting (${r.sbCount}×, ${r.sbFlips} reversals)`);
    // (it comes down no faster than its brakes allow: `vsMax` in its spec.js; before that it ran 21 kt too fast)
    if (id === 'kaan' && name === 'drop') assert.ok(Math.max(...r.trace.map((s) => s.ias)) / KT < 350 + 13, `${what}: keeps its speed`);
  }
  const nav = await flyCase(id, 'both', { nav: true });
  healthy(nav, `${id} NAV`); held(nav, `${id} NAV`, 230, 215);

  const climb = await flyCase(id, 'climb');
  healthy(climb, `${id} climb`); held(climb, `${id} climb`, 190, 190);
  assert.equal(climb.sbTime, 0, `${id}: no speedbrake in a climb with a higher speed`);

  // the pilot's thrust on a route (A/THR off): the height is still flown, the speedbrake does not work against the lever …
  const manual = await flyCase(id, 'manual');
  assert.ok(!manual.apOff && !manual.crash);
  held(manual, `${id} A/THR off`, 150);
  assert.equal(manual.sbTime, 0, `${id}: no speedbrake against the pilot's thrust`);
  // … and with the lever back at idle the speedbrake holds the speed on the way down (the height comes
  // first: some knots over the target are allowed, only the aircraft's limits would slow the descent)
  const idle = await flyCase(id, 'idle');
  assert.ok(!idle.apOff && !idle.crash && idle.tAlt != null && idle.tAlt < 135 && idle.stuck === 0, `${id} idle: down`);
  assert.ok(idle.sbMax > 0.5 && Math.max(...idle.trace.map((s) => s.ias)) / KT < 350 + 40, `${id} idle: braked`);
  console.log('PASS', FDM, id, `speed cut ${slow.tSpd} s, both ${nav.tAlt} s / ${nav.tSpd} s, A/THR off ${manual.tAlt} s`);
}

for (const id of ['f16', 'nf5']) {
  const r = await flySequence(id);
  assert.ok(!r.apOff && !r.crash);
  for (const l of r.legs) {
    assert.ok(l.tAlt != null && l.tAlt < 160 && l.tSpd != null && l.tSpd < 150, `${id} ${l.ft} ft: reached and held (${l.tAlt} s, ${l.tSpd} s)`);
    assert.ok(l.sbEnd < 0.01 && /ALT/.test(l.mode));
  }
  console.log('PASS', FDM, id, 'down, up and down again in one flight, every selection held');
}

for (const id of ['f16', 'f22']) for (const name of ['slow', 'both', 'drop']) {
  const r = await flyCase(id, name, { weather: GUSTS });
  assert.ok(!r.apOff && !r.crash && r.tAlt != null && r.stuck === 0);
  assert.ok(r.sbMax > 0.5 && r.sbCount <= 3, `${id} ${name} in moderate turbulence: ${r.sbCount} deployments`);
}
console.log('PASS', FDM, 'no speedbrake hunting in moderate turbulence');

// the pilot's own speedbrake selection wins, out as well as in
{
  const spec = await specOf('f16'), f = createFixedWingModel(spec, {}), world = makeWorld('sf', 4);
  f.reset({ x: 0, z: 0, altitude: 10000 * FT, speed: 260, heading: 0 }, world);
  const input = { pitch: 0, roll: 0, yaw: 0, brake: 0, throttle: 1 };
  const fly = (s) => { for (let i = 0; i < s * 30; i++) f.step(1 / 30, input, world); };
  f.pendingThrottle = null; f.step(0, input, world); f.command('autopilot'); fly(1);
  input.throttle = 0.2; fly(4);
  assert.ok(f.speedbrake > 0.8, 'the autopilot brakes');
  f.command('speedbrake'); fly(5);
  assert.equal(f.speedbrake, 0, 'the first press brings it in, and it stays in although the aircraft is still fast');
  assert.ok(f.autopilot.on && f.ias > f.autopilot.speed + 20 * KT);
  f.command('speedbrake'); fly(30);
  assert.equal(f.speedbrake, 1, 'out by the pilot: it stays out, below the target speed as well');
  console.log('PASS', FDM, 'f16 manual speedbrake takeover');
}

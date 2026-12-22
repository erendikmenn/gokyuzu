// Airliners, autopilot engaged: a large speed cut in level flight, descents with and without one, from the speed limit,
// and up / down selections in one flight. Spoilers help where the aircraft allows them; the targets are reached and held.
import assert from 'node:assert/strict';
import { FDM } from './fdm.mjs';
import { AIRLINERS, flyCase, flySequence } from './autopilot-scenarios.mjs';

const GUSTS = { windFromDeg: 300, windKt: 15, turbulence: 'moderate', seed: 3 };
const healthy = (r, what) => {
  assert.ok(!r.apOff && !r.crash, `${what}: the autopilot stays engaged (${r.apOff || r.crash})`);
  assert.ok(r.nMin > 0.35 && r.nMax < 1.4 && r.bankMax < 5, `${what}: n ${r.nMin.toFixed(2)}…${r.nMax.toFixed(2)}`);
  assert.ok(r.overVmo <= 0 && r.overMmo <= 0, `${what}: inside VMO / MMO`);
  assert.equal(r.wheelBrakeAir, 0, `${what}: no wheel brake in the air`);
  assert.ok(r.vlsMin > 0, `${what}: never below VLS (${r.vlsMin.toFixed(1)} kt)`);
};
const held = (r, what, alt, spd) => {
  assert.ok(r.tAlt != null && r.tAlt <= alt, `${what}: altitude reached and held after ${r.tAlt} s (≤ ${alt})`);
  assert.ok(r.altOver < 10, `${what}: no altitude overshoot (${r.altOver.toFixed(1)} m)`);
  assert.equal(r.stuck, 0, `${what}: never level high above the target`);
  assert.ok(r.tSpd != null && r.tSpd <= spd, `${what}: speed reached and held after ${r.tSpd} s (≤ ${spd})`);
  assert.ok(r.end.sb < 0.01, `${what}: speedbrake in at the end`);
};

for (const id of AIRLINERS) {
  const slow = await flyCase(id, 'slow');
  healthy(slow, `${id} speed cut`); held(slow, `${id} speed cut`, 5, 100);
  assert.ok(slow.sbMax > 0.95 && slow.sbCount === 1 && slow.sbFlips <= 2, `${id}: spoilers out once and back in`);
  assert.ok(slow.nMin > 0.95, `${id}: extended gently in level flight (n ${slow.nMin.toFixed(2)})`);
  for (const [name, alt, spd] of [['drop', 460, 460], ['both', 560, 560], ['limit', 500, 500]]) {
    const r = await flyCase(id, name), what = `${id} ${name}`;
    healthy(r, what); held(r, what, alt, spd);
    assert.ok(r.sbCount === 1 && r.sbFlips <= 5, `${what}: no hunting (${r.sbCount}×, ${r.sbFlips} reversals)`);
  }
  const climb = await flyCase(id, 'climb');
  healthy(climb, `${id} climb`); held(climb, `${id} climb`, 480, 480);
  assert.equal(climb.sbTime, 0, `${id}: no spoilers in a climb with a higher speed`);

  const r = await flySequence(id);
  assert.ok(!r.apOff && !r.crash);
  for (const l of r.legs) {
    assert.ok(l.tAlt != null && l.tAlt < 340 && l.tSpd != null && l.tSpd < 345, `${id} ${l.ft} ft: reached and held (${l.tAlt} s, ${l.tSpd} s)`);
    assert.ok(l.sbEnd < 0.01 && /ALT/.test(l.mode));
  }
  for (const [name, most] of [['slow', 3], ['both', 3], ['drop', 20]]) {
    const g = await flyCase(id, name, { weather: GUSTS });
    assert.ok(!g.apOff && !g.crash && g.tAlt != null && g.stuck === 0);
    assert.ok(g.sbCount <= most, `${id} ${name} in moderate turbulence: ${g.sbCount} deployments (≤ ${most})`);
  }
  console.log('PASS', FDM, id, `speed cut ${slow.tSpd} s, every selection reached and held, no hunting in turbulence`);
}

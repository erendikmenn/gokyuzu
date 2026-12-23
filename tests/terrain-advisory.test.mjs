// Visual HUD only. A cancelled approach can retain a runway and stale route
// metadata while tracking the player's heading with landing gear still down.
import assert from 'node:assert/strict';
import { createTerrainAdvisory } from '../src/ui/terrain-advisory.js';

function hold() {
  return {
    position: { x: 0, z: 0 }, velocity: { x: 12, y: 0, z: -100 },
    roll: 0, heading: 359.8, altitude: 1000, gearHandleDown: true, flapsIndex: 2,
    nav: { appArm: true },
    autopilot: { on: true, mode: 'HDG ALT', heading: 0.1, altitude: 1000, approachRunway: 'LTBJ 16L' },
  };
}
function world(getHeight) {
  return { terrain: { getHeight, levelAt: () => 6 }, isOnRunway: () => false };
}

for (const id of ['a320neo', 'b737']) {
  const f = hold(), cue = createTerrainAdvisory();
  // A ridge one minute away on the actual ground track, outside the path
  // predicted by heading alone. The heading hold straddles north.
  const field = world((x, z) => x >= 720 && z <= -6000 ? 1050 : 600);
  let first;
  for (let i = 0; i < 20 * 60; i++) {
    const t = i / 60;
    f.position.x = 12 * t;
    f.position.z = -100 * t;
    const on = cue.update(t, id, f, field, false);
    if (on && !first) first = t;
    if (first) assert.ok(on, 'continuous warning on a sustained conflict');
  }
  assert.ok(60 - first >= 40 && 60 - first <= 50, id + ' early warning lead');
  assert.equal(cue.update(20, id, f, field, true), false, 'urgent warning preempts without waiting for another scan');
  assert.equal(cue.update(20.01, id, f, field, false), false, 'no stale warning after interruption');
  assert.equal(cue.update(22.1, id, f, field, false), false);
  assert.equal(cue.update(22.6, id, f, field, false), true);
  cue.reset();
  assert.equal(cue.update(22.65, id, f, field, false), false, 'new flight');
}

// No terrain reads off the two civil types, in missions, while manoeuvring,
// on the runway, or on any part of a legitimate approach.
const ineligible = [
  { id: 'c172' }, { id: 'kaan' }, { blocked: true }, { f: { crashed: true } }, { f: { onGround: true } },
  { ap: { on: false } }, { ap: { lnav: true } }, { ap: { heading: 18 } }, { f: { roll: -8 } },
  { f: { assist: { app: { stage: 'descend' } } } }, { runway: true },
  ...['NAV ALT', 'HDG CLB', 'HDG DES', 'HDG ALT APP', 'LOC ALT', 'LOC G/S', 'LAND', 'FLARE', 'ROLLOUT'].map(mode => ({ ap: { mode } })),
];
for (const { id = 'a320neo', blocked = false, f: patch, ap, runway } of ineligible) {
  const f = Object.assign(hold(), patch);
  Object.assign(f.autopilot, ap);
  const cue = createTerrainAdvisory();
  const field = world(() => assert.fail('unexpected height lookup'));
  if (runway) field.isOnRunway = () => true;
  for (const t of [0, 2, 2.5, 3]) assert.equal(cue.update(t, id, f, field, blocked), false);
}

{
  const f = hold(), cue = createTerrainAdvisory();
  const field = world(() => assert.fail('tiles are not loaded'));
  field.terrain.levelAt = () => -1;
  const update = t => cue.update(t, 'b737', f, field, false);
  for (const t of [0, 2, 2.5, 3]) assert.equal(update(t), false);
  field.terrain.levelAt = () => 8;
  let height = 1100;
  field.terrain.getHeight = () => height;
  assert.equal(update(3.5), false);
  height = NaN;
  assert.equal(update(4), false, 'isolated hit');
  height = 1100;
  assert.equal(update(4.5), false);
  assert.equal(update(5), true);
  f.autopilot.heading += 0.1;
  assert.equal(update(5.01), false, 'small target edits suppress the cue before bank develops');
  for (let i = 1; i <= 40; i++) {
    f.autopilot.heading += .02;
    assert.equal(update(5.01 + i / 10), false);
  }
  assert.equal(update(11.1), false);
  assert.equal(update(11.6), true);
  f.autopilot.altitude++;
  assert.equal(update(11.61), false);
}

{
  let reads = 0;
  const f = hold(), cue = createTerrainAdvisory();
  const field = world(() => { reads++; return 999; });
  for (let i = 0; i < 10 * 120; i++) assert.equal(cue.update(i / 120, 'a320neo', f, field, false), false);
  assert.equal(reads, 8 * 2 * 24, 'two scans per second after settling, at most 24 samples per scan');
}
console.log('PASS civil HUD terrain advisory');

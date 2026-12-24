// Who has the controls during a refuelling: the virtual pilot, the autopilot or the player, never two of them, and the engines
// follow whoever it is. Real input module, host, flight model and autopilot (refuel-game.mjs).
import assert from 'node:assert/strict';
import { game, KT } from './refuel-game.mjs';

/** Seconds to the contact; the lever that the player sees and the engines agree all the way. */
function join(g, label) {
  let apart = 0;
  const t = g.fly(200, () => { if (Math.abs(g.view.throttle - g.input.state.throttle) > 0.05) apart += 1 / 60; return g.contact || g.view.crashed || !g.refuel.trip; });
  assert.ok(g.contact, `${label}: no contact after ${t.toFixed(0)} s, ${(g.view.ias / KT).toFixed(0)} kt${g.view.crashed ? ', crashed' : ''}`);
  assert.ok(apart < 2, `${label}: the engines did not follow the lever for ${apart.toFixed(0)} s`);
  console.log(`${label}: contact after ${t.toFixed(0)} s`);
}

{ // ---- the player's lever stood wide open under an autopilot that flew 250 kt
  const g = await game({ ias: 250, lever: 1 });
  g.tap('KeyO'); g.fly(10); assert.ok(g.view.autopilot.on);
  assert.ok(await g.call(), g.said.at(-1));
  g.frame(); assert.ok(!g.view.autopilot.on, 'the virtual pilot flies alone');
  join(g, 'from the autopilot');
}
{ // ---- the same with "İnişe geç", whose engines idle on the way down
  const g = await game({ ias: 300, lever: 1, assist: true });
  g.fly(0.5); assert.ok(g.view.assist.requestApproach());
  g.fly(25); assert.ok(g.view.throttle < 0.3, `engines at ${g.view.throttle}`);
  assert.ok(await g.call(), g.said.at(-1));
  join(g, 'from the landing aid');
}
for (const [label, assist, wait] of [['far away', false, 20], ['close by, assisted', true, 112]]) { // ---- O: the autopilot takes over; F3 gives back
  const g = await game({ assist });
  assert.ok(await g.call(), g.said.at(-1));
  g.fly(wait); assert.ok(g.refuel.trip.assisted);
  if (assist) assert.ok(g.refuel.trip.range < 160, `${g.refuel.trip.range} m`);
  g.tap('KeyO'); g.frame();
  assert.ok(!g.refuel.trip.assisted && g.view.autopilot.on && /Otopilot/.test(g.said.at(-1)), `${label}: ${g.said.at(-1)}`);
  g.fly(5); assert.ok(g.view.autopilot.on && !g.refuel.trip.assisted && !g.refuel.trip.place.on, `${label}: it stays with the autopilot`);
  g.tap('F3'); g.frame(); g.frame();
  assert.ok(g.refuel.trip.assisted && !g.view.autopilot.on, `${label}: F3 gives it back`);
  if (!assist) join(g, 'after O and F3');
}
{ // ---- a challenge he follows from now on ends it, and says so; a crash says nothing about it
  const ffc = { tracked: null, entries: [] }, g = await game({ ffc });
  assert.ok(await g.call());
  g.fly(5); ffc.tracked = 'gg'; g.frame();
  assert.ok(!g.refuel.trip && /İkmal bitti · Kumanda sende/.test(g.said.at(-1)), g.said.at(-1));
}
console.log('refuel-controls ok');
process.exit(0);

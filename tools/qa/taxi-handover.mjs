// Interrupt the departure leg with actual panel/keyboard events. The new
// clearance must be obtained without nudging the aircraft onto the route.
import assert from 'node:assert/strict';

export function checkTaxiHandover({moving,manual,denied,stopped,rejoin,resumed}) {
  assert.ok(moving.phase === 'taxiOut' && moving.speedKt > 1 && !moving.parking);
  assert.ok(!manual.phase && !manual.parking && manual.speedKt > .4, 'Unexpected brake or taxi command at takeover');
  assert.ok(!denied.phase && !denied.parking && denied.speedKt > .3, 'Moving handback must stay manual');
  assert.ok(!stopped.phase && stopped.speedKt < .2 && !stopped.parking, 'Manual brakes must stop the aircraft');
  assert.ok(rejoin.phase === 'route' && rejoin.parking && !rejoin.atc?.cleared && rejoin.speedKt < .2,
    'Fresh permission required at rest');
  const shiftM = Math.hypot(stopped.x-rejoin.x, stopped.z-rejoin.z);
  const turnDeg = Math.abs((rejoin.heading-stopped.heading+540)%360-180);
  assert.ok(shiftM < .5 && turnDeg < 2, 'Handback changed position or heading');
  assert.ok(moving.runway && moving.runway === rejoin.runway && resumed.runway === moving.runway &&
    Math.abs(rejoin.remaining-moving.remaining) < 35, 'Departure leg changed');
  assert.ok(resumed.phase === 'taxiOut' && !resumed.parking && resumed.remaining < rejoin.remaining,
    'Taxi did not resume towards the hold point');
  return {shiftM,turnDeg,runway:moving.runway,beforeM:moving.remaining,afterM:rejoin.remaining,resumedM:resumed.remaining};
}

export async function exerciseTaxiHandover(page,{press,record,action,phase,authorize}) {
  await page.waitForFunction(() => window.__game.view.groundSpeed > 2.5, null, {timeout:28000});
  await page.waitForTimeout(4900);
  const moving = await record('moving');
  await press('manual');
  await page.waitForTimeout(150);
  const manual = await record('manual');
  assert.match(await action('rejoin').textContent(),/Otomatik taksiye dön/);
  await press('rejoin');
  await page.waitForTimeout(160);
  const denied = await record('denied');
  let stopped;
  await page.keyboard.down('b');
  try {
    await page.waitForFunction(() => window.__game.view.groundSpeed < .03, null, {polling:40,timeout:12000});
    stopped = await record('stopped');
  } finally {
    await page.keyboard.up('b');
  }
  await press('rejoin');
  await phase('route',4800);
  const rejoin = await record('rejoin');
  assert.equal(await action('autoTaxi').count(),0,'Taxi offered before a new readback');
  await authorize('taxiretry','autoTaxi','Ground');
  await phase('taxiOut',5000);
  await page.waitForFunction(() => window.__game.view.groundSpeed > 1.7, null, {timeout:17000});
  await page.waitForTimeout(1600);
  const resumed = await record('resumed');
  return checkTaxiHandover({moving,manual,denied,stopped,rejoin,resumed});
}

// Exercise a manual handover and explicit Ground clearance through the same HUD as the game.
import assert from 'node:assert/strict';
import { distance } from './ground-game.mjs';

export function handover(g,method='manual') {
  const {ops,f,step,press,lever,button,state}=g;
  const t=ops.active;
  assert.ok(t.phase==='taxiOut' && f.groundSpeed>.25 && !f.parkingBrake);
  if(method==='manual')press('manual');
  else {lever[method]=.18;step(.05);lever[method]=0;}
  assert.ok(!ops.active && !state.owner && ops.manualTaxi && !f.assist.on && !f.parkingBrake);
  const buttonAtSpeed=button('rejoin');
  assert.ok(buttonAtSpeed,g.messages.join(' / '));
  assert.ok(buttonAtSpeed.textContent.includes(t.departure.ident));
  press('rejoin');
  const prompt=g.messages.at(-1);
  assert.match(prompt,/B ile dur/);
  const already=g.dismissed.length;
  assert.ok(!ops.active && !state.owner && !f.parkingBrake);
  lever.brake=1;
  for(let i=0;i<300 && f.groundSpeed>=.025;i++)step(.05);
  assert.ok(f.groundSpeed<.09);
  assert.deepEqual(g.dismissed.slice(already),[prompt],'release the stop instruction before F7 is pressed again');
  lever.brake=0;
  return buttonAtSpeed;
}
export function resume(g,method) {
  const {ops,press,f,button,state,step,permit}=g;
  const t=ops.active,{driver,leg}=t;
  const s=driver.travelled,resets=f.resets;
  const old=handover(g,method);
  const start={...f.position},brakePrompt=g.messages.at(-1);
  press('rejoin');
  assert.ok(brakePrompt.includes('B ile dur') && g.dismissed.at(-1)===brakePrompt);
  old.click();
  assert.ok(ops.active===t && state.owner===ops && t.driver===driver && t.leg===leg);
  assert.equal(t.phase,'route');
  assert.equal(t.atc?.role,'Ground');
  assert.equal(t.atc?.stage,'idle');
  assert.ok(!t.atc?.cleared && !button('autoTaxi') && !button('resume') && !button('rejoin'));
  assert.ok(f.parkingBrake && !f.assist.on && !ops.manualTaxi);
  assert.ok(distance(start,f.position)<.001 && driver.travelled>=s && f.resets===resets);
  for(let i=0;i<60;i++)step(.1);
  assert.ok(distance(start,f.position)<.1 && f.parkingBrake && !button('autoTaxi'));
  permit('route','autoTaxi');
  assert.ok(t.phase==='taxiOut' && !f.parkingBrake && f.resets===resets);
  assert.ok(Math.abs(driver.travelled-s)<20);
}

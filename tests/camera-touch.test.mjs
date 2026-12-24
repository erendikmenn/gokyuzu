// Fingers on the picture (src/ui/camera.js): one turns the view, two zoom (src/ui/touch.js) and leave the view where it is.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createCameraRig } from '../src/ui/camera.js';

function picture(mode) {
  const on = {}, cam = new PerspectiveCamera(60, 844 / 390, 0.5, 1e5);
  const dom = { clientWidth: 844, clientHeight: 390, addEventListener: (n, f) => { on[n] = f; }, setPointerCapture() {}, releasePointerCapture() {} };
  const rig = createCameraRig(cam, dom, { getGroundHeight: () => 0 });
  const f = { position: new Vector3(0, 1000, 0), quaternion: new Quaternion(), velocity: new Vector3(0, 0, -120), onGround: false, agl: 1000, heading: 0, roll: 0, pitch: 0, gForce: 1 };
  rig.setAircraft({ object: null, bounds: { length: 15, span: 10, height: 4, radius: 8 } }, { id: 'f16', spec: { category: 'fighter' } });
  rig.setMode(mode);
  const step = (n) => { for (let i = 0; i < n; i++) rig.update(1 / 60, f); };
  const angle = () => Math.atan2(cam.position.x - f.position.x, cam.position.z - f.position.z) * 180 / Math.PI;
  const send = (type, id, x, o = {}) => on[type]({ pointerId: id, pointerType: 'touch', isPrimary: id === 1, button: type === 'pointermove' ? -1 : 0, clientX: x, clientY: 200, ...o });
  step(120);
  let from = angle();
  const ahead = new Vector3();
  return { rig, send, step, /** deg the picture looks to the left of the nose */ looks: () => { cam.getWorldDirection(ahead); return Math.atan2(-ahead.x, -ahead.z) * 180 / Math.PI; }, slide(id, a, b, o) { for (let i = 1; i <= 20; i++) { send('pointermove', id, a + (b - a) * i / 20, o); step(1); } },
    turned() { step(40); const d = ((angle() - from + 540) % 360) - 180; from = angle(); return d; } };
}

for (const mode of ['chase', 'orbit']) {
  let p = picture(mode);
  p.send('pointerdown', 1, 380); p.slide(1, 380, 480);
  const one = p.turned(); assert.ok(one < -30, `${mode}: one finger turns the view, ${one}`);
  p.send('pointerup', 1, 480); p.slide(1, 480, 580); if (mode === 'orbit') assert.ok(Math.abs(p.turned()) < 0.5, 'lifted');   // (chase goes back behind the aircraft)

  // two fingers apart by 80 px each: 35° and 40° before
  p = picture(mode);
  p.send('pointerdown', 1, 380); p.send('pointerdown', 2, 460);
  for (let i = 1; i <= 20; i++) { p.send('pointermove', 1, 380 - i * 4); p.send('pointermove', 2, 460 + i * 4); p.step(1); }
  assert.ok(Math.abs(p.turned()) < 0.5, `${mode}: two fingers leave the view`);
  // both lifted, one a moment later and not quite still
  p.send('pointerup', 1, 300); p.send('pointermove', 2, 546); p.send('pointerup', 2, 548); assert.ok(Math.abs(p.turned()) < 0.5, `${mode}: lifting the hand`);

  // the finger that stays goes on turning the view, from where it is
  for (const [stays, goes] of [[1, 2], [2, 1]]) {
    p = picture(mode);
    p.send('pointerdown', 1, 380); p.send('pointerdown', 2, 700); p.slide(stays, 380, 200); p.send('pointerup', goes, 700);
    assert.ok(Math.abs(p.turned()) < 0.5, `${mode}: no jump`);
    p.slide(stays, 200, 300); const d = p.turned();
    assert.ok(d < 0.8 * one && d > one - 1, `${mode}: finger ${stays} goes on, ${d}`);
  }

  // a finger whose end never came does not block the next one
  p = picture(mode); p.send('pointerdown', 1, 380); p.send('pointerdown', 2, 460);
  p.send('pointerdown', 3, 380, { isPrimary: true }); p.slide(3, 380, 480); assert.ok(Math.abs(p.turned() - one) < 1, `${mode}: a new hand`);

  // the mouse as before
  p = picture(mode); const mouse = { pointerType: 'mouse', isPrimary: true };
  p.send('pointerdown', 1, 380, mouse); p.slide(1, 380, 480, mouse); assert.ok(Math.abs(p.turned() - one) < 1, `${mode}: mouse`);
}
console.log('PASS one finger turns the view, two leave it, the one that stays goes on');
// a mission turns the view to an aircraft beside us (glance()): from the moment the player looks around himself, his is the view, and it stays
for (const mode of ['chase', 'cockpit']) {
  const run = () => { const p = picture(mode); let yaw = 0; return Object.assign(p, { glance(to, s) { for (let i = 0; i < s * 60; i++) { yaw += (to - yaw) * 0.05; p.rig.glance(Math.abs(yaw) < 0.002 && !to ? 0 : yaw); p.step(1); } } }); };
  let p = run(); p.glance(0.6, 4); const there = p.looks(); assert.ok(Math.abs(Math.abs(there) - 34.4) < 4, `${mode}: the mission turns it, ${there}`);
  p.send('pointerdown', 1, 380); p.glance(0.6, 0.5); assert.ok(Math.abs(p.looks() - there) < 1, `${mode}: a finger that does not move leaves it`);
  const from = p.looks(); let worst = 0, was = from; for (let i = 1; i <= 20; i++) { p.send('pointermove', 1, 380 - i * 5); p.glance(0.6, 1 / 60); worst = Math.max(worst, Math.abs(p.looks() - was)); was = p.looks(); }
  p.glance(0.6, 0.6); const his = p.looks(); assert.ok(Math.abs(his - from) > 8 && worst < 6, `${mode}: his finger turns it at once, without a jump: ${from} → ${his}, ${worst} in a frame`);
  p.send('pointerup', 1, 280); p.glance(0.6, 8); assert.ok(Math.abs(p.looks() - his) < 1, `${mode}: it stays where he left it, ${his} → ${p.looks()}`);
  p.glance(0, 6); assert.ok(Math.abs(p.looks()) < 3, `${mode}: ahead again once there is nothing to look at, ${p.looks()}`);
  p.glance(0.6, 4); assert.ok(Math.abs(p.looks() - there) < 3, `${mode}: the next aircraft is shown to him again, ${p.looks()}`);
  p.send('pointerdown', 1, 380); p.send('pointermove', 1, 377); p.send('pointerup', 1, 377); p.glance(0, 6); assert.ok(Math.abs(p.looks()) < 3, `${mode}: a tap that slips does not take the view, ${p.looks()}`);
  p.glance(0.6, 4); p.send('pointerdown', 1, 380); for (let i = 1; i <= 20; i++) { p.send('pointermove', 1, 380 - i * 5); p.glance(0.6, 1 / 60); } p.send('pointerup', 1, 280);
  if (mode === 'chase') { p.rig.lookBack(true); p.glance(0.6, 3); assert.ok(Math.abs(Math.abs(p.looks()) - 180) < 3, `${mode}: straight back, not from where he looked, ${p.looks()}`); p.rig.lookBack(false); p.glance(0.6, 4); }
  else { p.rig.setMode('chase'); p.glance(0.6, 1); p.rig.setMode(mode); p.glance(0.6, 4); }
  assert.ok(Math.abs(p.looks() - there) < 3, `${mode}: then the mission shows it again, ${p.looks()}`);
}
console.log('PASS the player\'s own look goes before a mission\'s, and stays');

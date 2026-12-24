// While a mission's step waits on the ground (a stretcher on its way, the alarm not yet rung) nothing tells the player to take off: neither the
// assisted flight's line (src/ui/assist-hud.js) nor the hint without it (src/ui/hints.js). Free flight and every other step keep both.
// Run: node tests/mission-stay-hint.test.mjs
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { HelicopterModel } = await import('../src/flight/helicopter.js');
const { createAssistHud, missionStays } = await import('../src/ui/assist-hud.js');
const { createHints } = await import('../src/ui/hints.js');
const { keySet } = await import('../src/ui/tutorial-keys.js');
const { shared } = await import('../src/ui/shared.js');
const { patchSettings } = await import('../src/core/settings.js');
const { objectives: rescue } = await import('../src/missions/systems/rescue/objectives.js');
const { objectives: air } = await import('../src/missions/systems/air/steps.js');
const DT = 1 / 60, world = { runways: { airports: [] }, getGroundHeight: () => 30, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const find = (n, c, out = []) => { for (const k of n.children || []) { if (String(k.className || '').split(' ').includes(c) || k.classList?.contains(c)) out.push(k); find(k, c, out); } return out; };
const mission = (stay, phase = 'run') => ({ mission: { id: 'x', objectives: [] }, phase, objective: stay == null ? null : { stay } });
globalThis.__game = {};

// ---- the assisted flight's line, a helicopter and a fighter standing with the lever down
patchSettings({ assist: true });
for (const [id, Model] of [['uh60', (s) => new HelicopterModel(s, [])], ['f16', (s) => createFixedWingModel(s, {})]]) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = Model(spec), layers = [];
  m.reset({ x: 0, z: 0, heading: 0 }, world, { gearDown: true, flapIndex: 0 });
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, setThrottle(v) { input.state.throttle = v; } }; shared.camera = new PerspectiveCamera();
  const hud = createAssistHud({ hud: { mode: 'full', mountLayer: (n) => layers.push(n), showMessage() {}, invalidateMinimap() {} }, input }); hud.attach(m, { id, spec, name: id }); m.setAssist?.(true);
  const box = { children: layers.length ? layers : page.document.body.children }, line = find(box, 'gka-cue')[0]; assert.ok(line, 'the line is there');
  const says = (r) => { globalThis.__game.mission = r; for (let i = 0; i < 260; i++) { m.step(DT, input.state, world); hud.update(DT, m, { view: 'chase' }); } return line.classList.contains('on') ? line.children[1].textContent : ''; };
  assert.ok(m.onGround, `${id} stands`);
  const free = says(null); assert.match(free, /^Kalkış: /, `${id}: free flight`);
  assert.equal(says(mission(false)), free, `${id}: a step that does not wait`); assert.equal(says(mission()), free, `${id}: no step`);
  assert.equal(says(mission(true)), '', `${id}: the step waits`);
  assert.equal(says(mission(true, 'brief')), free, `${id}: not before the mission runs`);
  assert.equal(says(mission(false)), free, `${id}: back when the wait is over`);
}

// ---- the hint without the assisted flight
{
  const parent = page.document.createElement('div'), hints = createHints(parent), pill = find(parent, 'gkt-hint')[0];
  const c = { f: { onGround: true, agl: 0, verticalSpeed: 0, warnings: {}, collective: 0 }, inp: { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }, k: keySet('kb'), cat: 'helicopter', view: 'chase', kt: 0, gsKt: 0, vr: 0, lever: 0, ev: {}, assistOn: false, stay: true };
  const run = (s) => { for (let t = 0; t < s; t += 0.1) hints.update(0.1, c); return pill.classList.contains('on'); };
  assert.equal(run(60), false, 'a waiting step: no hint'); c.stay = false; assert.equal(run(19), false); assert.equal(run(2), true, 'then as before, after 20 s');
}

// ---- the steps themselves
{
  const said = [], o = new rescue.board({ x: 0, y: 30, z: 0, r: 20, dist: 14, speed: 1.4, load: 4, comeText: 'Sedye geliyor' }, { sys: {}, say: (t) => said.push(t), score: {} }); o.start();
  const s = { x: 5, y: 30, z: 0, gs: 0, onGround: false, dt: 0.1, agl: 3 }, on = (n) => { for (let i = 0; i < n; i++) o.update(s); return o.stay; };
  assert.equal(on(5), false, 'in the air'); s.onGround = true; assert.equal(on(1), true, 'from the touch of the wheels, before the landing is scored');
  o.onLanding({ stars: 3, points: 90, fpm: 60, label: 'iyi' }, { x: 5, z: 0 }); assert.equal(on(60), true, 'while they come');
  s.onGround = false; assert.equal(on(1), false, 'off again'); s.onGround = true; let n = 0; while (o.status !== 'done' && n++ < 600) o.update(s);
  assert.equal(o.status, 'done'); assert.equal(o.stay, false, 'aboard: take off');
  const far = new rescue.board({ x: 0, y: 30, z: 0, r: 20, dist: 14 }, { sys: {}, say() {}, score: {} }); far.start(); far.onLanding({ stars: 3, points: 90, fpm: 60, label: 'iyi' }, { x: 40, z: 0 });
  far.update({ ...s, x: 40 }); assert.equal(far.stay, false, 'landed too far away: he has to take off again');
}
{
  const o = new air['air-scramble']({ wait: 5 }, { sys: { air: { tone() {}, alarm() {}, crash: false } }, say() {}, score: {} }); o.start();
  const s = { onGround: true, agl: 0, gs: 0, dt: 0.1 }; o.update(s); assert.equal(o.stay, true, 'on readiness'); for (let i = 0; i < 60; i++) o.update(s); assert.equal(o.stay, false, 'the alarm has rung');
}
globalThis.__game = undefined; assert.equal(missionStays(), false);
console.log('PASS nobody says "take off" while the mission waits on the ground');
process.exit(0);

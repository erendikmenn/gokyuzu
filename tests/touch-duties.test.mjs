// The on-screen controls do to the real aircraft what they are named for: a finger on the stick, the throttle, the pedals and every button, in all
// nine, by hand and with the assisted flight. (touch-controls.test.mjs has the controls themselves, over a stand-in; key-duties.test.mjs the keys.)
//   node tests/touch-duties.test.mjs [ids]   (GK_FDM=wasm: over the Rust core)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setupPage, Ev, SmallNode } from './small-dom.mjs';
import { createFixedWingModel, createHelicopterModel } from './fdm.mjs';

let clock = 1000, B = 48;
performance.now = () => clock;
const page = setupPage({ search: '?touch=1' }), w = page.window;
globalThis.getComputedStyle = w.getComputedStyle = () => ({ getPropertyValue: () => '', paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' });
SmallNode.prototype.getBoundingClientRect = function () {
  const px = (v) => parseFloat(v) || 0, s = this.style, btn = this.classList.contains('gkx-btn'), left = px(s.left), top = px(s.top), width = btn ? B : px(s.width), height = btn ? B : px(s.height);
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
};
const { createInput } = await import('../src/flight/input.js');
const { createTouchControls } = await import('../src/ui/touch.js');
const ACTIONS = JSON.parse(readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8').match(/SYSTEM_ACTIONS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
const WORLD = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const wrap = (a) => ((a % 360) + 540) % 360 - 180, over = (f) => Math.hypot(f.velocity.x, f.velocity.z), W = 844, H = 390;
let count = 0;
Object.assign(w, { innerWidth: W, innerHeight: H }); Object.assign(globalThis, { innerWidth: W, innerHeight: H });

/** A phone with an aircraft in the air or on the ground. */
async function sit(id, start, assist = false) {
  for (const n of [...document.body.children]) n.remove();
  w._l = []; document._l = [];
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', f = (heli ? createHelicopterModel : createFixedWingModel)(spec, {});
  f.reset({ x: 0, z: 0, heading: 1, ...start }, WORLD); f.setAssist(assist);
  const root = document.createElement('div'); document.body.append(root);
  const input = createInput({ addEventListener() {} }); input.setAircraft(spec); input.setThrottle(f.pendingThrottle ?? f.throttle ?? 0); f.pendingThrottle = null;
  for (const a of ACTIONS) input.on(a, () => f.command(a));
  const t = createTouchControls(root, { input, hud: { setTouchLayout() {}, showMessage() {} }, getState: () => ({ flying: true, paused: false, mapOpen: false }) });
  const run = (s) => { for (let k = 0; k < Math.round(s * 60); k++) { clock += 1000 / 60; t.sample(); input.update(1 / 60); f.step(1 / 60, input.state, WORLD); t.update(1 / 60, f, { view: 'chase' }); B = t.debug().B ?? B; } };
  run(0.1); t.layout(); run(0.5);
  const $ = (s) => root.querySelector(s), at = (n, type, pid, x, y) => n.dispatchEvent(new Ev(type, { pointerId: pid, pointerType: 'touch', clientX: x, clientY: y, button: 0, target: n, timeStamp: clock }));
  const mid = (n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const btn = (name) => { const b = root.querySelectorAll('.gkx-btn').find((x) => x.dataset.id === name); assert.ok(b && b.style.display !== 'none', `${id}: no button ${name}`); return b; };
  const tap = (name, s = 0.1) => { const b = btn(name), p = mid(b); at(b, 'pointerdown', 7, ...p); run(s); at(b, 'pointerup', 7, ...p); run(0.05); };
  const u = t.debug().u, R = t.debug().R ?? 60;
  const stick = (dx, dy, s) => { const z = $('.gkx-zone'); at(z, 'pointerdown', 1, 150, 250); at(z, 'pointermove', 1, 150 + dx * 200, 250 + dy * 200); run(s); at(z, 'pointerup', 1, 150, 250); };
  // a slow finger along the throttle, by a part of its travel (+ up); `more`: a second push after the stop at MIL / IDLE
  const thr = $('.gkx-thr'), travel = () => Math.max(60, thr.getBoundingClientRect().height - 36 * u);
  const slide = (part, pushes = 1) => { for (let k = 0; k < pushes; k++) { let y = 200; at(thr, 'pointerdown', 2, 800, y); run(0.05); for (let n = 0; n < 30; n++) { y -= part * travel() / 30; at(thr, 'pointermove', 2, 800, y); run(1 / 60); } run(0.4); at(thr, 'pointerup', 2, 800, y); run(0.1); } };
  // a finger that creeps `px` pixels, one at a time, and trembles by one on the way (a slow thumb, a coarse touch screen)
  const creep = (px) => { let y = 250; at(thr, 'pointerdown', 2, 800, y); run(0.4); for (let n = 0; n < Math.abs(px); n++) { y -= Math.sign(px); at(thr, 'pointermove', 2, 800, y); run(1 / 60); at(thr, 'pointermove', 2, 800, y + Math.sign(px)); run(2 / 60); } at(thr, 'pointerup', 2, 800, y); run(0.1); };
  const pedal = (dx, s) => { const p = $('.gkx-ped'), [x, y] = mid(p); at(p, 'pointerdown', 3, x, y); at(p, 'pointermove', 3, x + dx * p.getBoundingClientRect().width / 2, y); run(s); at(p, 'pointerup', 3, x, y); };
  return { f, input, run, tap, stick, slide, creep, pedal, spec, ok: (what, right, saw) => { count++; assert.ok(right, `${id}${assist ? ', assisted' : ''}, ${what}: ${saw}`); } };
}
const n1 = (v) => (typeof v === 'number' ? v.toFixed(1) : String(v));
for (const id of (process.argv[2] || 'a320neo,b737,f16,f4,f22,f35,kaan,nf5').split(',').filter((x) => x !== 'uh60')) for (const assist of [false, true]) {
  const { default: spec } = await import(`../src/aircraft/${id}/spec.js`), fighter = spec.category === 'fighter', AIR = { altitude: 2500, speed: spec.spawnSpeed }, SLOW = { altitude: 1500, speed: fighter ? 120 : 85 };
  let s, f;
  for (const [dx, name] of [[1, 'right'], [-1, 'left']]) { ({ f } = s = await sit(id, AIR, assist)); const was = f.roll; s.stick(dx, 0, id === 'f4' ? 0.8 : fighter ? 0.4 : 1.5); s.ok(`stick ${name}: bank`, dx * wrap(f.roll - was) > 8, `${n1(was)} → ${n1(f.roll)}°`); }
  for (const [dy, name] of [[1, 'back'], [-1, 'forward']]) { ({ f } = s = await sit(id, AIR, assist)); const was = f.pitch; s.stick(0, dy, 1.5); s.ok(`stick ${name}: nose`, dy * (f.pitch - was) > 2, `${n1(was)} → ${n1(f.pitch)}°`); }
  ({ f } = s = await sit(id, AIR, assist)); s.input.setThrottle(0.5); s.run(0.2); s.slide(0.2); s.ok('throttle up', f.throttle > 0.6, f.throttle); const up = f.throttle; s.slide(-0.3); s.ok('throttle down', f.throttle < up - 0.2, f.throttle);
  if (fighter && spec.abDetent) { ({ f } = s = await sit(id, AIR, assist)); s.input.setThrottle(spec.abDetent - 0.2); s.run(0.2); s.slide(0.5); s.ok('throttle: it stops at MIL', Math.abs(f.throttle - spec.abDetent) < 0.01, f.throttle); s.slide(0.3); s.ok('throttle: a second push is the afterburner', f.throttle > spec.abDetent + 0.05, f.throttle); }
  if (fighter && spec.abDetent) for (const way of [1, -1]) {   // the same gate, crept through: it is passed once, and for good
    ({ f } = s = await sit(id, AIR, assist)); s.input.setThrottle(spec.abDetent - way * 0.05); s.run(0.2); let back = 0, passed = false, last = 0;
    const seen = () => { const over = way * (f.throttle - spec.abDetent) > 0.004; if (passed && !over) back++; passed ||= over; last = f.throttle; }, run = s.f.step.bind(s.f); s.f.step = (...a) => { run(...a); seen(); };
    s.creep(way * 90); s.ok(`throttle: a creeping finger goes ${way > 0 ? 'up' : 'down'} through MIL`, passed && !back, `${last.toFixed(3)}, MIL ${spec.abDetent}, fell back ${back} times`);
  }
  ({ f } = s = await sit(id, AIR, assist)); s.tap('speedbrake'); s.run(3); const out = f.speedbrake; s.tap('speedbrake'); s.run(3); s.ok('H.FREN: out and in', out > 0.3 && f.speedbrake < 0.05, `${out}, ${f.speedbrake}`);
  ({ f } = s = await sit(id, AIR, assist)); if (!assist) { s.tap('gear'); s.run(20); s.ok('TAKIM: down', f.gearHandleDown && f.gear > 0.98, f.gear); s.tap('gear'); s.run(20); s.ok('TAKIM again: up', !f.gearHandleDown && f.gear < 0.02, f.gear); }
  if (!assist) { ({ f } = s = await sit(id, SLOW)); const wing = () => f.flaps + (f.getVisualState().slats || 0); for (let k = 0; k < 5; k++) s.tap('flapsUp'); s.run(40); const a = wing(); s.tap('flapsDown'); s.run(14); const b = wing(); s.tap('flapsUp'); s.run(14); s.ok('FLAP ▼ and ▲', b > a + 0.05 && wing() < b - 0.05, `${a} → ${b} → ${wing()}`); }
  // the autopilot, and its targets under the stick
  ({ f } = s = await sit(id, AIR, assist)); s.tap('ap'); s.run(2); s.ok('AP: on', f.autopilot.on, f.autopilot.on);
  for (const [what, dx, dy, way] of [['heading', 1, 0, 1], ['heading', -1, 0, -1], ['altitude', 0, 1, 1], ['altitude', 0, -1, -1]]) { const was = f.autopilot[what]; s.stick(dx, dy, 1.5); s.run(0.3); const d = what === 'heading' ? wrap(f.autopilot[what] - was) : f.autopilot[what] - was; s.ok(`stick with AP on: its ${what}`, f.autopilot.on && way * d > 0.5, `${n1(was)} → ${n1(f.autopilot[what])}`); }
  { const was = f.autopilot.speed; s.slide(0.2); s.run(0.5); const more = f.autopilot.speed; s.slide(-0.35); s.run(0.5); s.ok('throttle with AP on: its speed', more > was + 0.5 && f.autopilot.speed < more - 0.5, `${n1(was)} → ${n1(more)} → ${n1(f.autopilot.speed)}`); }
  s.tap('ap'); s.ok('AP again: off', !f.autopilot.on, f.autopilot.on);
  // on the ground
  for (const [dx, name] of [[1, 'right'], [-1, 'left']]) { ({ f } = s = await sit(id, {}, assist)); s.input.setThrottle(0.5); while (over(f) < 8) s.run(0.25); s.input.setThrottle(0); const was = f.heading; s.stick(dx, 0, 2); s.ok(`stick ${name} on the ground: it steers`, dx * wrap(f.heading - was) > 2, `${n1(wrap(f.heading - was))}°`); }
  ({ f } = s = await sit(id, {}, assist)); s.input.setThrottle(0.8); while (over(f) < 30) s.run(0.25); s.input.setThrottle(0); s.run(1); let v = over(f); s.run(2); const coast = v - over(f); v = over(f); s.tap('brake', 2); s.ok('FREN: it brakes', v - over(f) > coast + 2, `${n1(v - over(f))} m/s in 2 s, ${n1(coast)} without`);
  if (!fighter) { ({ f } = s = await sit(id, {}, assist)); s.input.setThrottle(0.8); while (over(f) < 40) s.run(0.25); s.input.setThrottle(0); s.run(3); s.slide(-0.5, 2); s.run(3); s.ok('throttle under IDLE: reverse', f.reverser > 0.5 && f.throttle > 0.3, `${f.reverser}, ${f.throttle}`); s.slide(0.6, 1); s.run(4); s.ok('and back over it: stowed', f.reverser < 0.05 && f.throttle < 0.05, `${f.reverser}, ${f.throttle}`); }
}
if (!process.argv[2] || process.argv[2].includes('uh60')) for (const assist of [false, true]) {
  let s, f; const HOVER = { altitude: 60, speed: 0 }, side = (f0) => { const h = 1; return { fwd: f0.velocity.x * Math.sin(h) - f0.velocity.z * Math.cos(h), right: f0.velocity.x * Math.cos(h) + f0.velocity.z * Math.sin(h) }; };
  for (const [dx, dy, what] of [[1, 0, 'right'], [-1, 0, 'left'], [0, -1, 'forward'], [0, 1, 'back']]) { ({ f } = s = await sit('uh60', HOVER, assist)); s.run(2); const a = side(f); s.stick(dx * 0.6, dy * 0.6, 2.5); const b = side(f), d = dx ? dx * (b.right - a.right) : -dy * (b.fwd - a.fwd); s.ok(`stick ${what} in the hover: it goes there`, d > 1, `${n1(d)} m/s`); }
  for (const [part, what] of [[0.15, 'up'], [-0.15, 'down']]) { ({ f } = s = await sit('uh60', HOVER, assist)); s.run(2); const was = f.altitude; s.slide(part); s.run(4); s.ok(`collective ${what}`, Math.sign(part) * (f.altitude - was) > 1, `${n1(was)} → ${n1(f.altitude)} m`); }
  for (const [dx, what] of [[1, 'right'], [-1, 'left']]) { ({ f } = s = await sit('uh60', HOVER, assist)); s.run(2); const was = f.heading; s.pedal(dx, 1.5); s.ok(`PEDAL ${what}`, dx * wrap(f.heading - was) > 5, `${n1(wrap(f.heading - was))}°`); }
  ({ f } = s = await sit('uh60', { altitude: 200, speed: 15 }, assist)); s.tap('hover'); s.run(40); s.ok('HOVER: it stops and stays', f.autopilot.mode === 'hover' && over(f) < 1.5, `${f.autopilot.mode}, ${n1(over(f))} m/s`); s.tap('hover'); s.ok('HOVER again: off', assist || !f.autopilot.on, f.autopilot.on);
}
console.log(`PASS the on-screen controls do what they are named for: ${count} times`);

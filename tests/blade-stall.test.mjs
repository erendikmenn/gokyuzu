// "STALL / Hız kaybı" is an aeroplane's: a helicopter's stall flag is its rotor blades', from too much lift asked of them, and the cure is the lever down
// (the player was told the opposite). src/ui/hud.js names it so, only when it lasts, and not near the ground, where the lever must stay up. The good
// pilot of the missions sees none of it when nothing is wrong.   Run: node tests/blade-stall.test.mjs
import assert from 'node:assert/strict';
import { setupPage, SmallNode } from './small-dom.mjs';
import { Canvas } from './strict-canvas.mjs';

let clock = 1e6; performance.now = () => clock;
setupPage(); globalThis.Image = class { set src(v) {} }; globalThis.fetch = async () => new Response('', { status: 404 }); globalThis.OffscreenCanvas = Canvas;
SmallNode.prototype.getContext = function (k) { if (this.tagName !== 'CANVAS' || k !== '2d') return null; return (this._cv ||= new Canvas().getContext('2d')); };
Object.defineProperty(SmallNode.prototype, 'content', { get() { return this; } });
document.createDocumentFragment = () => document.createElement('fragment');
const { createHUD } = await import('../src/ui/hud.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js'), { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const world = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const spec = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
const hud = createHUD(document.body), box = () => { const w = document.querySelectorAll('.gkh-w.on'); return [...w].map((n) => n.children.map((c) => c.textContent).join(' / ')); };
/** The HUD for `s` seconds over a flight that stands still in the air with these warnings → the warnings on it, and how long after they began. */
const show = (f, warnings, s) => { Object.assign(f.warnings, { stall: false, sinkRate: false, pullUp: false, overspeed: false }, warnings); f.stalled = !!warnings.stall; let first = null; const t0 = clock;
  for (let i = 0; i < s * 60; i++) { clock += 1000 / 60; hud.update(f, { world, view: 'chase' }); if (first == null && box().length) first = (clock - t0) / 1000; } return { now: box(), first }; };

const heli = createHelicopterModel(await spec('uh60'), {}); heli.reset({ x: 0, z: 0, heading: 0, altitude: 900, speed: 40 }, world);
hud.setAircraft({ id: 'uh60', name: 'UH-60M', spec: heli.spec }, { quiet: true });
assert.deepEqual(show(heli, {}, 0.5).now, [], 'nothing is wrong: nothing is said');
assert.deepEqual(show(heli, { stall: true }, 0.4), { now: [], first: null }, 'a pull of 0.4 s: nothing');
show(heli, {}, 0.1); assert.equal(show(heli, { stall: true }, 0.4).first, null, 'the time starts again with every pull');
const long = show(heli, { stall: true }, 0.6); assert.deepEqual(long.now, ['ROTOR ZORLANIYOR / Kolektifi azalt, yavaşla']);
show(heli, {}, 1.2); show(heli, { stall: true }, 0.55); assert.deepEqual(show(heli, {}, 0.8).now, long.now, 'once said it stays long enough to be read'); assert.deepEqual(show(heli, {}, 0.4).now, [], 'and goes');
show(heli, { stall: true }, 3); assert.deepEqual(show(heli, {}, 0.05).now, [], 'after a long one it goes with it');
show(heli, { stall: true }, 0.7); heli.onGround = true; assert.deepEqual(show(heli, {}, 0.05).now, [], 'on the ground it is gone (back on the runway with R)'); heli.onGround = false;
show(heli, { stall: true }, 0.55); assert.deepEqual(show(heli, { pullUp: true }, 0.05).now, ['PULL UP / Burnu kaldır!'], 'near the ground it goes at once');
show(heli, {}, 1.2); show(heli, { stall: true }, 0.1); hud.setPaused(true); assert.deepEqual(show(heli, { stall: true }, 5).now, [], 'the pause does not count'); hud.setPaused(false); assert.equal(show(heli, { stall: true }, 0.3).first, null); show(heli, {}, 1.2);
assert.deepEqual(show(heli, { stall: true, sinkRate: true }, 1).now, ['SINK RATE / Alçalma hızı yüksek'], 'sinking onto the ground nobody is told to lower the lever');
assert.deepEqual(show(heli, { stall: true, pullUp: true }, 1).now, ['PULL UP / Burnu kaldır!']);

show(heli, {}, 1.2); show(heli, { stall: true }, 0.6); hud.setAircraft({ id: 'uh60', name: 'UH-60M', spec: heli.spec }, { quiet: true }); assert.deepEqual(show(heli, {}, 0.1).now, [], 'a new flight begins without it');

const jet = createFixedWingModel(await spec('f16'), {}); jet.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: 150 }, world);
hud.setAircraft({ id: 'f16', name: 'F-16C', spec: jet.spec }, { quiet: true }); show(jet, {}, 0.2);
const wing = show(jet, { stall: true }, 0.2); assert.deepEqual(wing.now, ['STALL / Hız kaybı'], 'an aeroplane as before'); assert.ok(wing.first < 0.05, 'and at once');
hud.setAircraft({ id: 'uh60', name: 'UH-60M', spec: heli.spec }, { quiet: true }); assert.deepEqual(show(heli, { stall: true }, 0.7).now, ['ROTOR ZORLANIYOR / Kolektifi azalt, yavaşla'], 'and the helicopter after it again');
console.log('PASS the helicopter\'s blade stall has its own words, its own cure and half a second to go away; an aeroplane\'s stall is as before');

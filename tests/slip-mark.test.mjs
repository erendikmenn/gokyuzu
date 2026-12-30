// "Step on the ball": the slip mark under the bank pointer stands on the side of the pedal that takes the slip away, on the displays over the picture
// and on every cockpit display that has one, in all nine aircraft. Which pedal that is comes from flying it. (The mark over the picture stood on the
// other side; with the pedals turned the wrong way in seven aircraft it looked right.)   node tests/slip-mark.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setupPage, SmallNode } from './small-dom.mjs';
import { Canvas, Ctx } from './strict-canvas.mjs';

let clock = 1e6; performance.now = () => clock;
const page = setupPage();
globalThis.Image = class { set src(v) {} }; globalThis.fetch = async () => new Response('', { status: 404 });
SmallNode.prototype.getContext = function (k) {
  if (this.tagName !== 'CANVAS' || k !== '2d') return null;
  if (!this._cv) { const self = this, c = new Canvas(); Object.defineProperties(c, { width: { get: () => self.width || 300 }, height: { get: () => self.height || 150 } }); this._cv = c.getContext('2d'); }
  return this._cv;
};
globalThis.OffscreenCanvas = Canvas;
Object.defineProperty(SmallNode.prototype, 'content', { get() { return this; } }); document.createDocumentFragment = () => document.createElement('fragment');
const MARK = 'roundRect 18×5';
let boxes = [];   // every box drawn since the last look: the middle of it, along the line it slides on
for (const name of ['fillRect', 'strokeRect', 'roundRect']) { const own = Ctx.prototype[name]; Object.defineProperty(Ctx.prototype, name, { configurable: true, writable: true, value(x, y, w, h, ...a) { boxes.push([`${name} ${w}×${h} at ${y}`, x + w / 2]); return own.call(this, x, y, w, h, ...a); } }); }

const { createHUD } = await import('../src/ui/hud.js');
const { shared } = await import('../src/ui/shared.js');
const { createDisplay, DISPLAY_TYPES } = await import('../src/avionics/index.js');
const { createInput } = await import('../src/flight/input.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const WORLD = { runways: { airports: [], magneticDeclination: 0 }, region: null, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
Object.assign(shared, { mapOpen: false, cameraMode: 'chase', lookingBack: false, camera: new THREE.PerspectiveCamera(60, 16 / 9, 1, 6e4) });
Object.assign(page.window, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 }); Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720 });

/** What moves sideways when only the sideslip changes from −6° to +6°: [what, how far]. `show(flight)` draws. */
function marks(f, show) {
  const at = (deg) => {   // (a picture is drawn anew only when something changed: the latest place of every box counts)
    const g = Object.create(f, { sideslip: { value: deg } }), all = new Map();
    for (let i = 0; i < 25; i++) { clock += 100; boxes = []; show(g); const nth = {}; for (const [n, x] of boxes) all.set(`${n}, no. ${nth[n] = (nth[n] || 0) + 1}`, x); }
    return all;
  };
  const a = at(-6), b = at(6);
  return [...a].flatMap(([n, x]) => (b.has(n) && Math.abs(b.get(n) - x) > 2 ? [[n, b.get(n) - x]] : []));
}
let hud = 0, stepped = 0; const cockpit = new Set();
for (const A of AIRCRAFT) {
  const spec = (await import(`../src/aircraft/${A.id}/spec.js`)).default, heli = spec.category === 'helicopter', make = () => { const f = (heli ? createHelicopterModel : createFixedWingModel)(spec, {}); f.reset({ x: 0, z: 0, heading: 1, altitude: 1500, speed: spec.spawnSpeed }, WORLD); f.setAssist(false); return f; };
  const slip = (yaw) => { const f = make(), i = { pitch: 0, roll: 0, yaw, throttle: f.pendingThrottle ?? f.throttle, brake: 0 }; f.pendingThrottle = null; for (let k = 0; k < 60; k++) f.step(1 / 60, i, WORLD); return f.sideslip; };
  const right = slip(0.5) - slip(-0.5); assert.ok(Math.abs(right) > 2, `${A.id}: the pedals change the sideslip by ${right.toFixed(1)}°`);
  const way = right < 0 ? 1 : -1;   // more sideslip is taken away by the right pedal (1) or the left one: that is where the mark has to go
  const see = (where, list) => { for (const [n, d] of list) assert.ok(d * way > 0, `${A.id}, ${where}: with the slip that the ${way > 0 ? 'right' : 'left'} pedal takes away the mark (${n}) goes ${Math.abs(d).toFixed(0)} to the ${d > 0 ? 'right' : 'left'}`); };
  const f = make(), root = document.createElement('div'); document.body.append(root); f.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? f.throttle, brake: 0 }, WORLD); f.pendingThrottle = null;
  const h = createHUD(root), input = createInput({ addEventListener() {} }); input.setAircraft?.(spec); h.setAircraft({ id: A.id, name: A.name, spec }); assert.equal(h.setMode('full'), 'full');   // (the compact displays have no bank pointer)
  // the rule itself: a slip is there (the other pedal made it), the mark is looked up, the pedal on its side is pressed, and the slip goes
  if (!heli) for (const assist of [false, true]) for (const first of [0.5, -0.5]) for (const bank of [0, 30, -30]) {
    const f = make(), i = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? f.throttle, brake: 0 }; f.pendingThrottle = null; f.setAssist(assist);
    const fly = (secs) => { for (let k = 0; k < secs * 60; k++) { i.roll = Math.max(-1, Math.min(1, (bank - f.roll) * 0.03)); f.step(1 / 60, i, WORLD); } };
    const root = document.createElement('div'); document.body.append(root); const h = createHUD(root); h.setAircraft({ id: A.id, name: A.name, spec }); h.setMode('full');
    const mark = () => { boxes = []; for (let k = 0; k < 8; k++) { clock += 100; h.update(f, { world: WORLD, view: 'exterior' }); } return boxes.filter(([n]) => n.startsWith(MARK)).pop()?.[1]; };
    fly(4); i.yaw = first; fly(1.5); const slip = f.sideslip, x = mark(); assert.ok(Math.abs(slip) > 1.5 && Math.abs(x) > 2, `${A.id}: slip ${slip.toFixed(1)}°, mark at ${x}`);
    i.yaw = Math.sign(x) * 0.5; fly(1.5);
    assert.ok(f.sideslip * Math.sign(slip) < Math.abs(slip) - 1, `${A.id}, bank ${bank}°, ${assist ? 'assisted' : 'by hand'}: the mark stood on the ${x > 0 ? 'right' : 'left'}, with that pedal the slip went from ${slip.toFixed(1)}° to ${f.sideslip.toFixed(1)}°`);
    stepped++; root.remove();
  }
  const m = marks(f, (g) => h.update(g, { world: WORLD, view: 'exterior' })); see('over the picture', m); assert.equal(m.length, 1, `${A.id}: ${m.length} slip marks over the picture`); hud++; root.remove();
  for (const type of DISPLAY_TYPES.filter((t) => t.startsWith({ a320neo: 'a320.' }[A.id] || `${A.id}.`))) { const d = createDisplay(type, { shared: false }), list = marks(f, (g) => d.update(0.1, g, WORLD, false, clock)); see(type, list); if (list.length) cockpit.add(type); }
}
for (const t of ['a320.pfd', 'a320.isis', 'b737.pfd', 'uh60.mfd.pfd']) assert.ok(cockpit.has(t), `${t}: no slip mark found`);
console.log(`PASS the slip mark: over the picture in ${hud} aircraft and on ${[...cockpit].join(', ')} it stands on the pedal to press; pressed ${stepped} times, the slip went each time`);

// "Destekli uçuş" and the virtual pilot of the refuelling (src/refuel/runtime.js) never fly together: the setting decides what holds afterwards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Scene } from 'three';
import { setupPage } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;
const { createRefuel } = await import('../src/refuel/runtime.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { tasFromCas } = await import('../src/flight/fixedwing-atmosphere.js');
const { createAssistHud } = await import('../src/ui/assist-hud.js');
const { patchSettings } = await import('../src/core/settings.js');
const spec = (await import('../src/aircraft/f16/spec.js')).default;
// (the panel of the refuelling is written as HTML: an element that takes everything)
const node = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t && k !== 'length' && k !== 'name' ? t[k] : k === 'children' ? [node(), node(), node(), node()] : k === 'textContent' ? '' : k === 'width' ? 0
  : k === 'querySelectorAll' ? () => [] : (t[k] = node())), set: (t, k, v) => { t[k] = v; return true; }, apply: () => node() });
const DT = 1 / 60, read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const world = { runways: read('data/ist/runways.json'), bounds: read('data/ist/region.json').local, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null,
  layers: [{ query: { kind: 'colliders' }, colliders: { items: [], addCircle() {} } }] };

async function game(settings) {
  patchSettings({ muted: false, ...settings });
  const m = createFixedWingModel(spec, {}), said = [];
  m.reset({ x: 0, z: 0, altitude: 3000, heading: 1, speed: tasFromCas(180, 3000) }, world, { gearDown: false, flapIndex: 0, approach: false });
  m.fuel = spec.mass.fuelCapacity * 0.8; m.simTime = 0; m.resets ??= 1;
  const input = { state: { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, setThrottle(v) { input.state.throttle = v; } };
  const camera = new PerspectiveCamera(60, 16 / 9), state = { view: m, def: { id: 'f16', spec, name: 'F-16' }, world, readyAt: 1, rig: null, audio: { refuel() {} }, simHost: { resetting: false, afterSync: (f) => f() } };
  const hud = { mode: 'full', mountLayer() {}, showFlightStatus() {}, showMessage: (t) => said.push(t), invalidateMinimap() {} };
  createAssistHud({ hud, input }).attach(m, state.def);
  const real = page.document.createElement; page.document.createElement = node;
  const r = createRefuel({ state, scene: new Scene(), loader: null, hud, camera, input, navMap: { isOpen: false, setRefuelOverlay() {} }, track() {} });
  r.toggle(); for (let i = 0; i < 200 && !r.trip; i++) await new Promise((ok) => setTimeout(ok, 5));
  page.document.createElement = real;
  assert.ok(r.trip?.assisted, 'the virtual pilot flies');
  const fly = (n) => { for (let i = 0; i < n; i++) { const inp = r.control(input.state, DT); m.step(DT, inp, world); m.simTime += DT; if (inp !== input.state) input.state.throttle = inp.throttle; camera.position.copy(m.position); r.fly(); } assert.ok(!m.crashed && r.trip); };
  said.length = 0;
  return { m, r, fly, said };
}

// any other setting (M, H, the volume): the layer goes on resting, no message about it
let g = await game({ assist: true }); g.fly(60); assert.equal(g.m.assist.on, false);
patchSettings({ muted: true }); patchSettings({ hudMode: 'full' }); patchSettings({ volumes: { engine: 0.5 } }); assert.equal(g.m.assist.on, false); g.fly(60);
assert.deepEqual(g.said, []); g.r.toggle(); assert.equal(g.r.trip, null); assert.equal(g.m.assist.on, true, 'back afterwards');
patchSettings({ muted: false }); assert.equal(g.m.assist.on, true);

// switched off meanwhile: said, and off afterwards (by the button, and by a new flight)
for (const end of ['toggle', 'reset']) {
  g = await game({ assist: true }); g.fly(60); patchSettings({ assist: false }); assert.match(g.said.join(), /kapalı/);
  g.fly(30); if (end === 'toggle') g.r.toggle(); else { g.m.resets++; g.r.fly(); }
  assert.equal(g.r.trip, null); assert.equal(g.m.assist.on, false, end);
}

// switched on meanwhile: rests at once, holds afterwards
g = await game({ assist: false }); g.fly(60); patchSettings({ assist: true }); g.fly(1); assert.equal(g.m.assist.on, false, 'rests');
g.fly(60); g.r.toggle(); assert.equal(g.m.assist.on, true);
// off all along
g = await game({ assist: false }); g.fly(60); patchSettings({ muted: true }); g.r.toggle(); assert.ok(!g.m.assist?.on);
console.log('PASS assisted flight rests while the virtual pilot flies, and the setting decides what comes after');
process.exit(0);

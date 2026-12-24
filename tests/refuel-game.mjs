// A refuelling with the game's own parts around it (tests/refuel-controls, refuel-challenges): the real input module (keys, lever),
// the real host and flight view, one frame in the order of src/app/main.js. Only the page is a stand-in.
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Scene } from 'three';

const node = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t && k !== 'length' && k !== 'name' ? t[k]
    : k === 'children' ? [node(), node(), node(), node()] : k === 'textContent' ? '' : k === 'width' ? 0 : k === 'querySelectorAll' ? () => [] : (t[k] = node())),
  set: (t, k, v) => { t[k] = v; return true; }, apply: () => node(),
});
const chosen = (assist) => JSON.stringify({ assist, assistChosen: assist });      // ("Destekli uçuş" as its switch stores it)
const kept = { 'gokyuzu.settings': chosen(true) };
globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } };
globalThis.document = { createElement: node, head: node(), documentElement: node(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
globalThis.innerWidth = 1440; globalThis.innerHeight = 810;

const { createRefuel } = await import('../src/refuel/runtime.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createInput } = await import('../src/flight/input.js');
const { createInThreadHost } = await import('../src/sim/host.js');
const { tasFromCas } = await import('../src/flight/fixedwing-atmosphere.js');
export const KT = 0.514444;
const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
export const runways = read('data/ist/runways.json');
const bounds = read('data/ist/region.json').local;

/** An F-16 (or `id`) in the air over İstanbul. lever: where the player left it; assist: "Destekli uçuş" on. */
export async function game({ id = 'f16', ias = 350, altitude = 3000, fuel = 0.8, lever = null, assist = false, ffc = null } = {}) {
  kept['gokyuzu.settings'] = chosen(assist);
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, model = createFixedWingModel(spec, {}), said = [], keys = {};
  const world = { runways, bounds, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null,
    layers: [{ query: { kind: 'colliders' }, colliders: { items: [], addCircle(x, z, r, base, top, name) { this.items.push({ x, z, r, base, top, name }); } } }] };
  const input = createInput({ addEventListener: (k, f) => { (keys[k] ||= []).push(f); }, removeEventListener() {} });
  input.setAircraft(spec);
  const host = createInThreadHost({ world }), view = host.attach(model);
  view.reset({ x: 0, z: 0, altitude, heading: 1, speed: tasFromCas(ias * KT, altitude) }, world, { gearDown: false, flapIndex: 0, approach: false });
  model.fuel = spec.mass.fuelCapacity * fuel;
  input.setThrottle(view.throttle ?? 0);
  if (assist) view.setAssist(true);
  host.frame();
  const camera = new PerspectiveCamera(60, 16 / 9), scene = new Scene();
  const state = { view, def: { id, spec, name: id }, world, readyAt: 1, fuelUnlimited: false, rig: null, ffc, audio: { refuel() {} }, simHost: host, input };
  const hud = { mode: 'full', mountLayer() {}, showFlightStatus: (t) => said.push(t), showMessage: (t) => said.push(t), invalidateMinimap() {} };
  const refuel = state.refuel = createRefuel({ state, scene, loader: null, hud, camera, input, navMap: { isOpen: false, setRefuelOverlay() {} }, track() {} });
  input.on('autopilot', () => view.command('autopilot'));
  input.on('refuel', () => refuel.toggle());
  input.on('refuelPilot', () => refuel.swap());
  const g = {
    view, world, input, refuel, said, state,
    tap(code) { for (const type of ['keydown', 'keyup']) for (const f of keys[type] || []) f({ code, key: '', target: null, repeat: false, preventDefault() {}, stopPropagation() {} }); },
    frame(dt = 1 / 60) {
      input.update(dt);
      if (!view.crashed) {
        const inp = refuel.control(input.state, dt);
        host.step(dt, inp, world);
        if (inp !== input.state) input.state.throttle = inp.throttle;
      }
      host.frame(); camera.position.copy(view.position);
      refuel.fly(); refuel.film(dt); refuel.update();
      state.ffc?.update?.(dt);
    },
    fly(seconds, until = () => false) { let t = 0; while (t < seconds && !until()) { g.frame(); t += 1 / 60; } return t; },
    async call() { g.tap('F2'); for (let i = 0; i < 40 && !refuel.trip; i++) await new Promise((ok) => setTimeout(ok, 5)); return !!refuel.trip; },
    get contact() { return refuel.trip?.unit.boom.stage === 'contact'; },
  };
  if (lever !== null) { g.frame(); input.setThrottle(lever); g.frame(); }
  return g;
}

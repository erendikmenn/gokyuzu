// The UH-60's three displays say which engine is out (both pages, beside a low rotor's warning, not over it) and that engine's turbine
// leaves the rotor's speed; with a route planned the flight page and the map lead to its next point, not to the airport ahead. And fuel
// used, on every aircraft's display, is what the flight burned: nothing while it is paused and the displays are drawn on.
// The UH-60's tanks add up to the total, and the 737's two engine displays agree on the fuel flow.
//   node tests/uh60-displays.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Canvas, Ctx } from './strict-canvas.mjs';

globalThis.OffscreenCanvas = Canvas;
let clock = 1e6; performance.now = () => clock; Date.now = () => 1.8e12;
globalThis.document = { createElement: () => new Canvas(), documentElement: { classList: { contains: () => true } } };
let said = [];
const was = Ctx.prototype.fillText; Ctx.prototype.fillText = function (t, x, y, ...r) { said.push([String(t), Math.round(x), Math.round(y)]); return was.call(this, t, x, y, ...r); };
const { createDisplay } = await import('../src/avionics/index.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { createRoute } = await import('../src/nav/route.js');
const spec = (await import('../src/aircraft/uh60/spec.js')).default;
const world = { runways: JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')), getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
const text = (d, m, secs = 3) => { for (let k = 0; k < secs * 10; k++) { clock += 100; said = []; d.update(0.1, m, world, true); } return said; };
const fly = () => { const m = createHelicopterModel(spec, {}); m.reset({ x: 0, z: 0, heading: 0.3, altitude: 300, speed: 50 }, world); step(m, 2); return m; };
const step = (m, secs) => { for (let k = 0; k < secs * 60; k++) m.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: m.throttle, brake: 0 }, world); };
const PAGES = ['uh60.mfd.pfd', 'uh60.mfd.nd', 'uh60.mfd.eng'].map((t) => [t, createDisplay(t, { shared: false })]), has = (seen, s) => seen.some(([t]) => t === s);
const pages = (m) => Object.fromEntries(PAGES.map(([t, d]) => [t, text(d, m)]));

let m = fly(), p = pages(m);
for (const t of ['uh60.mfd.pfd', 'uh60.mfd.eng']) assert.ok(!p[t].some(([s]) => /ENG .*(OUT|FIRE)/.test(s)), `${t}: nothing is wrong yet`);
for (const [index, line] of [[0, 'ENG 1 OUT'], [1, 'ENG 2 OUT']]) {
  m = fly(); m.failures.inject('engine', { index }); step(m, 5); p = pages(m);
  for (const t of ['uh60.mfd.pfd', 'uh60.mfd.eng']) assert.ok(has(p[t], line), `${t}: ${line} is not on it`);
}
m = fly(); m.failures.inject('engineAll'); step(m, 4); m.warnings.lowRotor = true; p = pages(m);
for (const t of ['uh60.mfd.pfd', 'uh60.mfd.eng']) {
  const out = p[t].find(([s]) => s === 'ENG 1+2 OUT'), low = p[t].find(([s]) => s === 'LOW ROTOR RPM');
  assert.ok(out && low && (Math.abs(out[2] - low[2]) > 35 || Math.abs(out[1] - low[1]) > 300), `${t}: both warnings, one beside the other: ${JSON.stringify([out, low])}`);
}

m = fly(); p = pages(m); const ahead = p['uh60.mfd.pfd'].filter(([, x]) => x === 16).map(([t]) => t);
m.route ||= createRoute(); m.route.add(9000, -4000); m.route.add(12000, 3000); step(m, 1);
p = pages(m); const led = p['uh60.mfd.pfd'].filter(([, x]) => x === 16).map(([t]) => t);
assert.ok(led.includes('WPT01') && !ahead.includes('WPT01'), `the flight page leads to ${led[0]}, before the route to ${ahead[0]}`);
assert.ok(p['uh60.mfd.nd'].some(([t]) => /^WPT01 .*NM$/.test(t)) && has(p['uh60.mfd.nd'], 'WPT02'), 'the map shows the route and its next point');

// fuel used: a flight whose clock runs, stands (paused, the displays drawn on), runs on, and starts again
for (const [type, id] of [['a320.sd', 'a320neo'], ['b737.lower', 'b737']]) {
  const f = { spec: (await import(`../src/aircraft/${id}/spec.js`)).default, simTime: 0, fuel: 9000, heading: 0, ias: 130, altitude: 3000, agl: 3000, pitch: 2, roll: 0, gear: 0, onGround: false, warnings: {},
    engines: [0, 1].map(() => ({ n1: 0.8, running: true, fuelFlow: 0.4 })), position: { x: 0, y: 3000, z: 0 }, velocity: { x: 0, y: 0, z: -200 } }, d = createDisplay(type, { shared: false });
  const used = (secs, on) => { for (let k = 0; k < secs * 10; k++) { clock += 100; if (on) f.simTime += 0.1; said = []; d.update(0.1, f, world, true); } return said.map(([t]) => t).join(' '); };
  const flown = used(300, true), paused = used(300, false), on = used(300, true);
  assert.equal(paused, flown, `${type}: five minutes paused burned fuel`); assert.notEqual(on, flown, `${type}: the fuel used does not go on`);
}
// the two tanks add up to the total, also when they are dry ("-10" LB stood there); and the 737 gives its fuel flow in the same unit on both engine displays
for (const fuel of [0, 4, 9, 400, 1000, 1090]) {
  m = fly(); m.fuel = fuel; const eng = text(PAGES[2][1], m), [one, two, all] = [608, 650, 692].map((y) => +eng.find(([, x, at]) => x === 320 && at === y)[0]);
  assert.ok(one >= 0 && two >= 0 && one + two === all && Math.abs(all - fuel * 2.2046) <= 5.01, `${fuel} kg: ${one} + ${two} = ${all} LB`);
}
{ const f = { heading: 0, ias: 130, altitude: 3000, agl: 3000, pitch: 2, roll: 0, gear: 0, onGround: false, warnings: {}, fuel: 9000, engines: [0, 1].map(() => ({ n1: 0.9, running: true, fuelFlow: 2400 / 3600 })), position: { x: 0, y: 3000, z: 0 }, velocity: { x: 0, y: 0, z: -200 } };
  const flow = (type, y) => text(createDisplay(type, { shared: false }), f, 30).filter(([, , at]) => at === y).map(([t]) => t).filter((t) => /^\d\.\d\d$/.test(t)), up = flow('b737.eicas', 790), low = flow('b737.lower', 380);
  assert.ok(up.length === 2 && up[0] === '5.29' && low.every((t) => t === '5.29') && low.length === 2, `fuel flow above ${up}, below ${low}`); }
console.log('PASS the UH-60 names the engine that is out and leads along the route; paused, the fuel used stands; tanks and fuel flow add up');

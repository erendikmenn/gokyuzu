// UH-60, "Direkt git" and drawn routes (src/nav/lnav.js): the last point of a route is reached from every side, at every speed, also when it
// has been flown past. The leg's course leads away from a point that is behind: the helicopter flew on for good with NAV on the display.
//   node tests/helicopter-direct.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { createRoute } from '../src/nav/route.js';
import spec from '../src/aircraft/uh60/spec.js';

const RAD = Math.PI / 180, world = { getGroundHeight: () => 4, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
function start(speed, heading = 0, altitude = 300) {
  const f = createHelicopterModel(spec, {}), route = createRoute();
  f.reset({ x: 0, z: 0, heading: heading * RAD, altitude, speed }, world);
  route.env = { groundAt: () => 4 }; f.setRoute(route);
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: f.collective, brake: 0 }, step = () => f.step(1 / 60, input, world);
  for (let k = 0; k < 60; k++) step();
  return { f, route, step };
}
const at = (f, side, d) => { const a = (side + f.heading) * RAD; return [f.position.x + d * Math.sin(a), f.position.z - d * Math.cos(a)]; };
/** Flies until the route is over: seconds and the lowest height more than 250 m away, or null after `s` seconds. */
function fly({ f, route, step }, w, s) {
  let low = 1e9;
  for (let k = 0; k < s * 60; k++) {
    step(); assert.ok(!f.crashed);
    if (Math.hypot(f.position.x - w.x, f.position.z - w.z) > 250) low = Math.min(low, f.agl);
    if (route.finished) return { t: k / 60, low };
  }
  return null;
}
const lost = [];
let n = 0, slowest = 0;
const count = (what, r) => { n++; if (r) slowest = Math.max(slowest, r.t); else lost.push(what); };

for (const speed of [20, 40, 55, 70]) for (const side of [0, 60, 90, -120, 150, 180]) for (const d of [150, 400, 900, 2000]) {
  const o = start(speed); o.route.setDefaultAlt(300);
  const w = o.route.add(...at(o.f, side, d)); o.route.directTo(w.id); o.f.engageNav();
  count(`direct to a point ${d} m away at ${side}°, ${speed} m/s`, fly(o, w, 400));
}
for (const turn of [90, 150]) for (const last of [150, 300, 600, 1500]) { // a drawn route: a turn before a short last leg
  const o = start(50); o.route.setDefaultAlt(300);
  const [x, z] = at(o.f, 0, 2500), a = turn * RAD; o.route.add(x, z);
  const w = o.route.add(x + last * Math.sin(a), z - last * Math.cos(a)); o.f.engageNav();
  count(`a turn of ${turn}° before the last ${last} m`, fly(o, w, 500));
}
for (const past of [500, 2500]) for (const how of ['O', 'the map']) { // flown past by hand, then the autopilot
  const o = start(50); o.route.setDefaultAlt(300);
  const w = o.route.add(0, -800);
  while (Math.hypot(o.f.position.x - w.x, o.f.position.z - w.z) < past || o.f.position.z > w.z) o.step();
  if (how === 'O') o.f.command('autopilot'); else o.f.engageNav();
  count(`${past} m past it by hand, ${how}`, fly(o, w, 500));
}
assert.deepEqual(lost, [], 'every last point is reached');
{ // the hover point of a runway, passed: back to it at height, not low over the houses
  const end = runwayEnds(JSON.parse(fs.readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8'))).find((e) => e.name === 'KSFO 28R');
  let low = 1e9;
  for (const side of [120, 180]) for (const heading of [0, 90, 270]) {
    const o = start(50, heading, 200), [x, z] = at(o.f, side, 1000);
    o.route.setApproach({ ...end, x, z }, 'helicopter', o.route.env);
    const w = o.route.waypoints.at(-1); o.route.directTo(w.id); o.f.engageNav();
    const r = fly(o, w, 500); assert.ok(r, `the hover point ${side}° away`); low = Math.min(low, r.low);
  }
  assert.ok(low > 15, `${low.toFixed(0)} m at the lowest`);
  console.log(`PASS the last point of a route is reached: ${n} flights, at most ${slowest.toFixed(0)} s; the hover point of a runway not below ${low.toFixed(0)} m on the way`);
}

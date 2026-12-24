// What lies to the right is drawn to the right: the route's next point and an airport on every display that shows them (the fighters' steerpoint is
// that point, not a round tour of the map's own), and the wind arrow of the
// airliners' navigation displays flies with the wind (down for a head wind, to the left for one from the right). It had the wind from behind.
//   node tests/display-directions.test.mjs
import assert from 'node:assert/strict';
import { createDisplay, draw } from './small-canvas.mjs';
import { createRoute } from '../src/nav/route.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';

const RAD = Math.PI / 180, ID = { a320: 'a320neo' }, clamp = (v) => Math.max(-1, Math.min(1, v));
let looks = 0;
async function sit(type, heading, { route, airport, wind }) {
  const id = ID[type.split('.')[0]] || type.split('.')[0], spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter';
  const at = ([rel, d]) => [d * Math.sin((heading + rel) * RAD), -d * Math.cos((heading + rel) * RAD)], airports = [];
  if (airport) { const [x, z] = at(airport); airports.push({ icao: 'TEST', name: 'Test', elevation: 0, x, z, runways: [{ id: '18/36', width: 60, elevation: 0, ends: [{ ident: '36', x, z, headingTrue: 0 }, { ident: '18', x, z: z - 3000, headingTrue: 180 }] }] }); }
  const world = { runways: { magneticDeclination: 6, airports }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null };
  const m = (heli ? createHelicopterModel : createFixedWingModel)(spec, {}); if (wind != null) m.setWeather({ windFromDeg: (heading + wind + 360) % 360, windKt: 25 });
  m.reset({ x: 0, z: 0, heading: heading * RAD, altitude: 1500, speed: heli ? 40 : 120 }, world); m.pendingThrottle = null; m.setAssist(false);
  if (route) { const r = createRoute(); r.add(...at(route)); m.setRoute(r); }
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, fly = (s) => { for (let k = 0; k < Math.round(s * 60); k++) { input.pitch = clamp((2 - m.pitch) * 0.08); input.roll = clamp(-m.roll * 0.03); m.step(1 / 60, input, world); } };
  m.step(0, input, world);
  return { m, world, fly, display: createDisplay(type) };
}
// (the point by its name beside its symbol, the airport by its runway, the first outline of four corners)
const SEEN = { route: (p) => p.texts.filter((e) => e.s === 'WPT01' && e.y > 100).pop()?.x, airport: (p) => { const l = p.lines.find((e) => e.length === 4); return l && l.reduce((a, [x]) => a + x / 4, 0); } };
for (const type of ['a320.nd', 'b737.nd', 'uh60.mfd.nd']) for (const heading of [40, 250]) for (const what of ['route', 'airport']) {
  const x = {}; for (const rel of [-35, 35]) { const s = await sit(type, heading, { [what]: [rel, 12000] }); x[rel] = SEEN[what](draw(s.display, s.m, s.world, 1.5)); }
  assert.ok(x[35] > x[-35] + 100, `${type}, heading ${heading}°: the ${what} 35° to the right stands at ${x[35]}, to the left at ${x[-35]}`); looks++;
}
// The fighters' steerpoint is the point of the player's route that is flown to: bearing, distance and number; without a route the map's own tour.
for (const [type, re] of [['f16.mfd.right', /^(\d{3})° ()(\d+)$/], ['f22.pmfd', /^STPT (\d+) (\d{3})\/([\d.]+)$/]]) for (const heading of [40, 250]) for (const rel of [-35, 35]) {
  const s = await sit(type, heading, { route: [rel, 12000] }), brg = ((heading + rel - 6) % 360 + 360) % 360, say = () => draw(s.display, s.m, s.world, 1.5).words;
  const read = (words) => { const m = words.map((w) => re.exec(w)).find(Boolean); return m && (type[1] === '1' ? [Number(m[1]), Number(m[3])] : [Number(m[2]), Number(m[3])]); };
  const got = read(say()); assert.ok(got && Math.abs(got[0] - brg) < 1.1 && Math.abs(got[1] - 12000 / 1852) < 0.6, `${type}, heading ${heading}°: the steerpoint reads ${got}, the route's point is at ${brg}°, 6.5 NM`); looks++;
  s.m.setRoute(null); s.m.step(1 / 60, { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, brake: 0 }, s.world); const tour = read(say()); assert.ok(tour && tour[1] > 8, `${type}: without a route it reads ${tour}`);
}
// The arrow: a shaft and two barbs that begin at its tip.
for (const type of ['a320.nd', 'b737.nd']) for (const heading of [40, 250]) for (const rel of [0, 60, 90, 180, -90, -135]) {
  const s = await sit(type, heading, { wind: rel }); s.fly(2);
  const lines = draw(s.display, s.m, s.world, 14, s.fly).lines.filter((l) => l.length === 2), same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
  const i = lines.findIndex((l, k) => lines[k + 2] && same(l[1], lines[k + 1][0]) && same(l[1], lines[k + 2][0]) && l[0][0] < 200 && l[0][1] < 250);
  assert.ok(i >= 0, `${type}: no wind arrow`);
  const [a, b] = lines[i], tip = Math.atan2(b[0] - a[0], -(b[1] - a[1])) / RAD, up = type === 'b737.nd' ? Math.atan2(s.m.velocity.x, -s.m.velocity.z) / RAD : s.m.heading;
  const want = heading + rel + 180 - up, off = Math.abs(((tip - want) % 360 + 540) % 360 - 180);
  assert.ok(off < 8, `${type}, heading ${heading}°, wind from ${rel}°: the arrow points to ${tip.toFixed(0)}°, the wind blows to ${(((want % 360) + 360) % 360).toFixed(0)}° on the picture`); looks++;
}
console.log(`PASS right is right on the displays: ${looks} looks at route, airport and wind`);

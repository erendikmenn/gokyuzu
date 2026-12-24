// Out of Ağrı, between hills, on the autopilot along the planned route (src/maps/tr.js startRoute): both airliners stay well clear of the
// ground on their first 40 km. The whole journeys: tests/tr-flight.mjs. Run: node tests/tr-takeoff.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

if (!existsSync(new URL('../assets/tr/terrain/index.bin', import.meta.url))) { console.log('SKIP tr-takeoff: no terrain'); process.exit(0); }
const { createFixedWingModel } = await import('./fdm.mjs'), { createRoute } = await import('../src/nav/route.js'), { buildSpawns, cities, startRoute } = await import('../src/maps/tr.js'), { loadRegionalTerrain } = await import('./tr-data.mjs');
const data = (p) => JSON.parse(readFileSync(new URL('../data/tr/' + p, import.meta.url))), runways = data('runways.json'), region = data('region.json'), spawns = buildSpawns(runways);
const { mirror, fly, tree } = loadRegionalTerrain();
const world = { region, runways, terrain: { tree, getHeight: fly }, getGroundHeight: fly, isWater: (x, z) => { fly(x, z); return mirror.isWater(x, z); }, isOnRunway: (x, z) => runways.airports.some((a) => a.center && Math.hypot(x - a.center.x, z - a.center.z) < 5000), getObstacleHeight: () => -Infinity, hitTest: () => null };
const from = cities.find((c) => c.id === 'LTCO'), spawn = spawns.find((s) => s.id === `TR-${from.airport}-${from.runway}`), DT = 1 / 60;
assert.ok(spawn && !spawn.airborne);
for (const id of ['a320neo', 'b737']) for (const to of ['LTAI', 'IZM']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, f = createFixedWingModel(spec, {}), route = createRoute(), input = { pitch: 0, roll: 0, yaw: 0, brake: 1, throttle: 0.5 };
  f.reset(spawn, world); f.setRoute(route); assert.ok(startRoute(route, runways, spawn, to, spec.category, world), `a way to ${to}`);
  assert.deepEqual(route.user.slice(0, 3).map((w) => (w.spd == null ? null : Math.round(w.spd * 3600 / 1852))), [250, 250, null]);
  let on = false, up = false, least = Infinity, at = '', warned = 0;
  for (let t = 0; t < 480 && !f.crashed; t += DT) {
    if (t > 9) { input.brake = 0; input.throttle = 1; }
    if (!on) {
      if (f.ias >= f.vSpeeds.vr) up = true;
      if (up) { const want = f.onGround ? Math.min(12, f.tailStrikeDeg - 2.5) : 13, stick = 0.12 * (want - f.pitch) - 0.12 * f.ad.q * 180 / Math.PI; input.pitch = f.onGround && f.pitch < want - 1 ? Math.min(1, input.pitch + 1.8 * DT) : Math.max(-1, Math.min(1, stick)); }
      if (!f.onGround && f.agl > 75) { input.pitch = 0; f.command('gear'); f.command('autopilot'); on = true; }
    }
    f.step(DT, input, world);
    if (f.warnings?.terrain || f.warnings?.pullUp) warned += DT;
    const far = Math.hypot(f.position.x - spawn.x, f.position.z - spawn.z), free = f.altitude - fly(f.position.x, f.position.z);
    if (far > 5000 && far < 40000 && free < least) { least = free; at = `${(far / 1000).toFixed(0)} km`; }
  }
  assert.ok(on && !f.crashed && least > 120 && warned < 0.5, `${id} from Ağrı to ${to}: ${f.crashed ? 'crashed, ' : ''}${least.toFixed(0)} m above the ground at ${at}, ${warned.toFixed(0)} s of terrain warning`);
  console.log(`${id} Ağrı → ${to}: at least ${least.toFixed(0)} m above the ground (${at})`);
  f.dispose?.();
}
console.log('PASS tr-takeoff');
process.exit(0);

// Without ?hava= nothing of the clouds may reach a flight: the sums over every step of these flights were taken from the models before they knew the
// clouds' air (commit 96e30a0c) and have to stay the same to the last bit. Beside that: no weather, an empty one and one taken away again are the same
// flight, and weathers with wind and turbulence (the missions) are as they were.
//   node tests/weather-off.test.mjs            compare
//   node tests/weather-off.test.mjs --write    new sums, after a change of the flight models that was meant
// The sums belong to a processor (tests/weather-off.json: V8's sin and exp differ between arm64 and x64 in the last bit) and to the aircraft's data: a
// type whose spec has changed is left out until the sums are written again.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createHelicopterModel } from '../src/flight/helicopter.js';
import { normalizeWeather } from '../src/flight/weather.js';

// Apple silicon with Node 22 uses different last bits for V8 math.
// Its separate reference is from 771aac46, recorded with Node 22.24.0.
const apple22 = process.platform === 'darwin' && process.arch === 'arm64' && process.versions.node.startsWith('22.');
const FILE = new URL(apple22 ? './fixtures/weather-off-darwin-arm64-node22.json' : './weather-off.json', import.meta.url);
const write = process.argv.includes('--write');
const IDS = ['a320neo', 'b737', 'f16', 'f22', 'f35', 'f4', 'nf5', 'kaan', 'uh60'], HZ = 60;
const world = {
  getGroundHeight: (x, z) => 3 + (Math.abs(x) > 60 ? 12 * (1 - Math.cos((Math.abs(x) - 60) / 900)) : 0) + (z < -9000 ? (-9000 - z) * 0.01 : 0),
  isWater: () => false, isOnRunway: (x, z) => Math.abs(x) < 60 && Math.abs(z) < 4000, getObstacleHeight: () => -Infinity, hitTest: () => null, runways: { airports: [] },
};
const sha = (v) => createHash('sha256').update(v).digest('hex').slice(0, 16);

/** Three flights of a type: a take-off by hand, cruise and turns on the autopilot, and a descent with the stick; `weather(m)` before each. */
function sum(spec, weather) {
  const heli = spec.category === 'helicopter', h = createHash('sha256'), row = new Float64Array(16);
  const starts = heli
    ? [[{ x: 0, z: 2000, heading: 0 }, 25], [{ x: 500, z: 0, heading: 1, altitude: 600, speed: 55 }, 30], [{ x: -300, z: 900, heading: 4, altitude: 250, speed: 30 }, 25]]
    : [[{ x: 0, z: 2000, heading: 0 }, 45], [{ x: 500, z: 0, heading: 1, altitude: 3000, speed: spec.spawnSpeed }, 40], [{ x: -300, z: 9000, heading: 0.3, altitude: 900, speed: spec.spawnSpeed }, 30]];
  for (const [n, [start, secs]] of starts.entries()) {
    const m = heli ? createHelicopterModel(spec, {}) : createFixedWingModel(spec, {}); if (weather) weather(m);
    m.reset(start, world); const c = { pitch: 0, roll: 0, yaw: 0, throttle: m.pendingThrottle ?? 0.6, brake: 0 };
    for (let i = 0; i < secs * HZ; i++) {
      const t = i / HZ;
      if (n === 0) { c.throttle = t < 1 ? 0.3 : heli ? 0.72 : 1; c.pitch = m.ias > 75 || heli ? 0.12 * Math.sin(t * 0.7) + 0.1 : 0; c.roll = t > 20 ? 0.15 * Math.sin(t) : 0; }
      if (n === 1 && i === 5) m.command('autopilot');
      if (n === 1 && t === 12) m.setAutopilotTargets?.({ heading: 100, altitude: heli ? 700 : 3300 });
      if (n === 2) { c.pitch = 0.3 * Math.sin(t * 0.9); c.roll = 0.4 * Math.sin(t * 0.5); c.yaw = 0.2 * Math.sin(t * 0.3); c.throttle = 0.35 + 0.2 * Math.sin(t * 0.2); if (i === 600) m.command('gear'); }
      m.step(1 / HZ, c, world);
      const p = m.position, v = m.velocity, q = m.quaternion; row.set([p.x, p.y, p.z, v.x, v.y, v.z, q.x, q.y, q.z, q.w, m.ias, m.gForce, m.throttle ?? 0, m.fuel ?? 0, m.agl, m.crashed ? 1 : 0]);
      h.update(new Uint8Array(row.buffer));
    }
  }
  return h.digest('hex').slice(0, 32);
}

const WIND = { windFromDeg: 300, windKt: 18, gustKt: 27, turbulence: 'moderate', oatDevC: 8, seed: 5 };
const want = write ? {} : JSON.parse(readFileSync(FILE, 'utf8')), arch = process.arch, had = want[arch], out = { ...want, [arch]: {} };
let compared = 0; const old = [];
const MEANT = 'If the flight model was changed on purpose (and not for the weather), write the sums again: node tests/weather-off.test.mjs --write';
for (const id of IDS) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, data = sha(JSON.stringify(spec));
  const calm = sum(spec), wind = sum(spec, (m) => m.setWeather(WIND));
  out[arch][id] = { spec: data, calm, wind };
  if (!write && had && had[id]) {
    if (had[id].spec !== data) old.push(id);
    else { compared++; assert.equal(calm, had[id].calm, `${id}: a flight without weather is not what it was before the clouds' air. ${MEANT}`); assert.equal(wind, had[id].wind, `${id}: a flight in wind without clouds is not what it was before the clouds' air. ${MEANT}`); }
  }
  if (['a320neo', 'f16', 'uh60'].includes(id)) for (const [name, weather] of [['null', (m) => m.setWeather(null)], ['an empty weather', (m) => m.setWeather({})], ['clouds nobody knows', (m) => m.setWeather({ clouds: { kind: 'levha', seed: 1 } })],
    ['clouds taken away again', (m) => { m.setWeather({ clouds: { kind: 'firtina', seed: 1 } }); m.setWeather(null); }]]) assert.equal(sum(spec, weather), calm, `${id}: ${name} is not still air`);
  assert.notEqual(wind, calm);
}
assert.ok(!('clouds' in (normalizeWeather(WIND) || {})), 'a weather without clouds is told nothing of them');
if (write) { writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n'); console.log(`written: ${Object.keys(out[arch]).length} types, ${arch}`); }
else {
  console.log(`${had ? 'PASS' : 'SKIPPED'} weather off: ${had ? `${compared} of ${IDS.length} types fly as before the clouds to the last bit` : `on ${arch} there are no sums from before the clouds, the flights were compared with themselves only`}${old.length ? ` (SKIPPED ${old.join(', ')}: the aircraft's data changed, write the sums again)` : ''}`);
}

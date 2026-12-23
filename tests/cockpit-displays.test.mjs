// Every cockpit display of every aircraft, drawn from flights with random sticks, keys, failures, autopilot, routes and weather: nothing that is
// drawn is without a place, no word on the glass is "NaN" or "undefined", and nothing is asked of the canvas that a browser answers with an
// error (a display that throws shows a red cross to the pilot). The displays (src/avionics), the flight models and the routes are the shipped
// code; the canvas is a stand-in with the browser's own refusals. Run: node tests/cockpit-displays.test.mjs [display type]
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { seen, Canvas } from './strict-canvas.mjs';

globalThis.OffscreenCanvas = Canvas;
let clock = 1e6; performance.now = () => clock;
const warnings = []; console.warn = (...a) => warnings.push(a.map((x) => (x instanceof Error ? `${x.message} ${(x.stack || '').split('\n').find((l) => /src\/avionics/.test(l))?.trim().replace(/.*src\//, '') ?? ''}` : String(x))).join(' '));

const { DISPLAY_TYPES, createDisplay } = await import('../src/avionics/index.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { FAILURE_KINDS } = await import('../src/flight/failures.js');
const { createRoute } = await import('../src/nav/route.js');
const { FW_ACTIONS, HE_ACTIONS } = await import('../rust/gokyuzu-wasm/js/fdm-wasm.mjs');
const { rng } = await import('../src/missions/util.js');

const only = process.argv[2] || null;
const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const MAPS = ['sf', 'ist'].map((m) => { const runways = json(`../data/${m}/runways.json`); return { runways, ends: runwayEnds(runways), region: json(`../data/${m}/region.json`) }; });
const hills = (x, z) => Math.max(0, 40 * Math.sin(x / 700) + 60 * Math.cos(z / 900) + 30);
/** Whose cockpit a display is in. */
const OWNER = { a320: 'a320neo', b737: 'b737', f16: 'f16', f22: 'f22', f35: 'f35', uh60: 'uh60', nf5: 'nf5', f4: 'f4' };
const ids = ['a320neo', 'b737', 'f16', 'f22', 'f35', 'uh60', 'nf5', 'f4', 'kaan'];
const listFor = (id) => DISPLAY_TYPES.filter((t) => (OWNER[t.split('.')[0]] ?? 'kaan') === id);

let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 70) ? `  ${detail}` : ''}`); };
check(`${DISPLAY_TYPES.length} kinds of display, each in a cockpit`, ids.every((id) => listFor(id).length) && ids.reduce((n, id) => n + listFor(id).length, 0) === DISPLAY_TYPES.length, ids.map((id) => `${id} ${listFor(id).length}`).join(', '));

for (const id of ids) {
  const types = listFor(id).filter((t) => !only || t === only); if (!types.length) continue;
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', keys = heli ? HE_ACTIONS : FW_ACTIONS;
  // (as the cockpit makes them, and small as on a phone)
  const set = types.flatMap((t) => [createDisplay(t, { shared: false }), createDisplay(t, { shared: false, size: 256 })]);
  const errors = new Map(); let draws = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const r = rng(seed * 977 + id.length), pick = (a) => a[Math.floor(r() * a.length)], M = pick(MAPS);
    const world = { runways: M.runways, region: M.region, getGroundHeight: hills, isWater: (x, z) => hills(x, z) <= 0, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
    const f = (heli ? createHelicopterModel : createFixedWingModel)(spec, { failureSeed: seed }), log = [];
    const place = () => { const e = pick(M.ends), far = r() < 0.5 ? 0 : 3000 + r() * 40000, s = { x: e.x - e.dx * far + (far ? (r() - 0.5) * 9000 : 0), z: e.z - e.dz * far, heading: r() < 0.6 ? Math.atan2(e.dx, -e.dz) : r() * 6.283 }; if (far) { s.altitude = 200 + r() * (heli ? 2000 : 9000); s.speed = (heli ? 60 : spec.spawnSpeed) * (0.5 + r()); } return s; };
    f.reset(place(), world);
    if (r() < 0.5) f.setWeather({ windFromDeg: r() * 360, windKt: r() * 45, gustKt: 50, turbulence: 'moderate', oatDevC: r() * 40 - 20, seed });
    const input = { pitch: 0, roll: 0, yaw: 0, throttle: f.pendingThrottle ?? 0.6, brake: 0 }; f.pendingThrottle = null;
    for (let i = 0; i < 1500; i++) {
      if (r() < 0.02) { input.pitch = r() < 0.5 ? 0 : r() * 2 - 1; input.roll = r() < 0.5 ? 0 : r() * 2 - 1; input.yaw = r() < 0.7 ? 0 : r() * 2 - 1; input.brake = r() < 0.7 ? 0 : r(); }
      if (r() < 0.01) input.throttle = pick([0, 1, r(), 0.9]);
      const e = r();
      if (e < 0.02) { const k = pick(keys); if (k !== 'unlimitedFuel') { f.command(k, pick([1, 0.5])); log.push(k); } } else if (e < 0.024) { const k = pick(FAILURE_KINDS); f.failures.inject(k, pick([{}, { index: 1 }])); log.push(k); } else if (e < 0.025) f.failures.clear();
      else if (e < 0.027) { f.reset(place(), world); log.push('reset'); } else if (e < 0.03) f.setAssist(r() < 0.6);
      else if (e < 0.036) { const q = createRoute(); q.add(f.position.x + (r() - 0.5) * 20000, f.position.z + (r() - 0.5) * 20000); if (r() < 0.7) q.add((r() - 0.5) * 60000, (r() - 0.5) * 60000); if (r() < 0.5) q.setApproach(pick(M.ends), spec.category, null); f.setRoute(q); f.engageNav(); log.push('route'); } else if (e < 0.037) f.setRoute(null);
      if (r() < 0.001) f.fuel = r() * 200;
      f.step(1 / 30, input, world); f.getVisualState();
      clock += 1000 / 30;
      if (i % 10) continue;
      const flight = i % 1000 === 990 ? null : f, w = i % 700 === 690 ? null : world;   // (before a flight, before a world)
      for (const d of set) {
        warnings.length = 0; draws++;
        d.update(1 / 3, flight, w, true);
        const c = d.canvas.getContext('2d'); if (c.depth) { warnings.push(`${c.depth} save without restore`); c.depth = 0; }
        if (warnings.length) { const k = `${d.type}: ${warnings[0].replace(/^\[avionics\] \S+ draw error /, '')}`; if (!errors.has(k)) errors.set(k, `flight ${seed}, picture ${i}, ${f.crashed ? 'crashed, ' : ''}last: ${log.slice(-3)}`); }
      }
    }
  }
  const quiet = set.filter((d) => !d.draws || d.texture.version === 0).map((d) => d.type);
  check(`${id}: ${types.length} displays, six flights`, !errors.size && !quiet.length, errors.size ? [...errors].slice(0, 8).map(([k, v]) => `\n      ${k}  (${v})`).join('') : quiet.length ? `never drawn: ${quiet}` : `${draws} pictures`);
}
check('there was something to read', only || seen.words.size > 1500, `${seen.words.size} different words, ${seen.calls} strokes`);
assert.ok(count);
console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);

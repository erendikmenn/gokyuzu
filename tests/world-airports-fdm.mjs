// Two local feed starts through the real models. Flat ground at field elevation, no terrain or obstacles.
// python3 -B tools/geo/world/build.py, then node tests/world-airports-fdm.mjs (also with GK_FDM=wasm).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFixedWingModel, FDM } from './fdm.mjs';
import { createWorldAirports, runwayStart, runwaySuitability } from '../src/maps/world-airports/index.js';
import airliner from '../src/aircraft/a320neo/spec.js';
import fighter from '../src/aircraft/f16/spec.js';

const db = createWorldAirports({ baseURL: new URL('../.cache/world-airports/', import.meta.url),
  loadJSON: async url => JSON.parse(await readFile(new URL(url))) });

for (const [code, spec, end] of [['IST', airliner, 'a'], ['KSFO', fighter, 'b']]) {
  const [airport] = await db.search(code, { by: 'code' });
  const start = runwayStart(airport, spec, end);
  assert.ok(start, code);
  const { runway } = runwaySuitability(airport, spec);
  const first = runway[end], last = runway[end === 'a' ? 'b' : 'a'];
  // Independent short-distance projection, x east and z south. Check both offset and heading against the CSV ends.
  const rad = Math.PI / 180, scale = 6371008.8 * rad;
  const local = p => ({ x: ((p.lon - first.lon + 540) % 360 - 180) * scale * Math.cos(first.lat * rad),
    z: (first.lat - p.lat) * scale });
  const { x, z } = local(last), length = Math.hypot(x, z);
  const along = p => (x * p.x + z * p.z) / length;
  const onStrip = p => along(p) >= 0 && along(p) <= length && Math.abs(x * p.z - z * p.x) / length < runway.widthM / 2;
  const world = { getGroundHeight: () => start.elevationM, getObstacleHeight: () => -Infinity,
    isWater: () => false, isOnRunway: (x, z) => onStrip({ x, z }), hitTest: () => null };
  const flight = createFixedWingModel(spec);
  try {
    flight.reset({ ...local(start), heading: start.headingDeg * rad }, world);
    assert.ok(Math.abs(along(flight.position) - 55) < 0.1);
    const input = { pitch: 0, yaw: 0, roll: 0, brake: 1, throttle: 1 };
    for (let tick = 0; tick < 60 * 90 && flight.agl < 2; tick++) {
      input.brake = tick < 240 ? 1 : 0;
      if (flight.ias >= flight.vSpeeds.vr) input.pitch = Math.min(1, input.pitch + 0.03);
      flight.step(1 / 60, input, world);
      assert.ok(!flight.crashed && onStrip(flight.position), `${code} left the runway before lift-off`);
    }
    assert.ok(!flight.onGround && flight.agl >= 2);
    console.log(`PASS  ${FDM} ${airport.id} ${start.endIdent} ${spec.id} 2 m AGL at ${Math.round(along(flight.position))} m`);
  } finally {
    flight.dispose?.();
  }
}

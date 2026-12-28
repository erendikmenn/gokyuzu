import assert from 'node:assert/strict';
import { worldGate } from '../src/maps/world/game-gate.js';
import { localFrame } from '../src/maps/world/geo.js';
import spec from '../src/aircraft/a350/spec.js';
const nose = -spec.contacts.find(c => c.kind === 'nose').position.z;
for (const [icao, id, lon, lat] of [
  ['LTFM', 'D16', 28.7437026, 41.2679209],
  ['KJFK', 'B47', -73.7803833, 40.6362086],
  ['KSFO', 'A7', -122.388676, 37.6127366],
  ['EGLL', '417', -.444432, 51.4617964],
  ['LFPG', 'A38', 2.5591042, 49.0017582],
  ['SBGR', '511', -46.4740038, -23.4282983],
  ['RJTT', '6', 139.7847953, 35.5449026],
  ['OMDB', 'B22', 55.3632107, 25.2467727],
  ['YSSY', '51', 151.1659099, -33.9383371],
]) {
  const frame = localFrame({ lat, lon });
  const x = 9200000, z = -4310000;
  const utm = { fwd(lon, lat) { const p = frame.toLocal({ lon, lat }); return [x + p.x, -z - p.z]; } };
  const r = { ends: [{ x: x - 800, z: z - 1300 }, { x: x - 800, z: z + 1300 }], width: 60 };
  const airport = { icao, elevation: 32, runways: [r] };
  const gate = worldGate(airport, utm);
  assert.deepEqual(gate, worldGate(structuredClone(airport), utm));
  assert.equal(gate.label, 'Kapı ' + id);
  assert.ok(gate.mapped);
  assert.ok(Math.hypot(gate.x + nose * Math.sin(gate.heading) - x, gate.z - nose * Math.cos(gate.heading) - z) < .001);
  assert.ok(Math.abs(Math.hypot(gate.x - gate.entry.x, gate.z - gate.entry.z) - 65) < .001);
}
assert.equal(worldGate({ runways: [] }), null);
for (const cross of [false, true]) {
  const runways = [{ ends: [{ x: 0, z: 1450 }, { x: 0, z: -1450 }], width: 45 }];
  if (cross) runways.push({ ends: [{ x: 900, z: 0 }, { x: -900, z: 0 }], width: 30 });
  const airport = { icao: 'UNK', center: { x: -35, z: 0 }, runways };
  const g = worldGate(airport);
  assert.equal(g.label, 'Park 01');
  assert.ok(!g.mapped && g.link && g.x < -120 && g.entry.x < -60);
  if (cross) assert.ok(Math.abs(g.z) > 150);
}
console.log('PASS recorded OSM stop points, nose offset, distant coordinates and fallback parking clear of intersecting strips');

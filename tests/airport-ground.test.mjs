import assert from 'node:assert/strict';
import { airportCheckpoint } from '../src/world-sf/airport-stream.js';
import { buildGround, LAYERS, SINK, walkway } from '../src/world-sf/airports_ground.js';

// The pavement materials request images lazily. Keep this geometry test offline.
globalThis.navigator ||= { userAgent: 'test' };
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
globalThis.fetch = async () => new Response(new Uint8Array(1));

const meta = { icao: 'TEST', origin: [350, -110], e16Scale: [0.5, 0.25, 0.125, 0.75] };
const count = 11001;
const tri = new Uint16Array([0, 1, 2]);
const data = {
  'surf.apron.p': new Float32Array([0, 0, 0, 11, 15, 0]), 'surf.apron.i': tri,
  'surf.runway.p': new Float32Array([1, 1, 1, 7, 6, 1]), 'surf.runway.i': tri,
  'surf.runway.e': Float32Array.from({ length: 12 }, (_, i) => i * .5),
  'marks.p': Float32Array.from({ length: count * 2 }, (_, i) => (i * 13) % 311),
  'marks.i': Uint16Array.from({ length: count }, (_, i) => i),
  'marks.c': Uint8Array.from({ length: count }, (_, i) => i % 7),
  'marks.e16': Int16Array.from({ length: count * 4 }, (_, i) => (i % 211) - 97),
};
let samples = 0, tick = 0;
const ctx = { terrain: { getHeight(x, z) { samples++; return (x - z) / 100; } } };
const start = await buildGround(meta, data, ctx);
assert.equal(samples, count + 6);
samples = 0;
const frames = [];
const checkpoint = airportCheckpoint(async () => {
  frames.push(samples);
  tick += 17;
}, () => tick + samples / 1000);
const streamed = await buildGround(meta, data, ctx, { checkpoint });
assert.equal(samples, count + 6);
assert.ok(frames.length >= 2 && frames.length <= 3);
assert.ok(frames[0] > 3000 && frames[0] < 5000);
assert.ok(frames[1] > 7000 && frames[1] < 9000);
assert.deepEqual(Object.keys(streamed.meshes), ['apron', 'runway', 'marks']);
for (const [key, mesh] of Object.entries(streamed.meshes)) {
  const a = mesh.geometry, b = start.meshes[key].geometry;
  for (const k in b.attributes) assert.deepEqual(a.attributes[k].array, b.attributes[k].array);
  assert.deepEqual(a.index.array, b.index.array);
  assert.deepEqual(a.boundingSphere, b.boundingSphere);
}
const attr = (key, name) => streamed.meshes[key].geometry.attributes[name].array;
assert.deepEqual(attr('runway', 'aRw'), data['surf.runway.e']);
assert.deepEqual([...attr('apron', 'aRw').subarray(0, 4)], [0, -1, -5000, -5000]);
const rw = attr('marks', 'aRw');
assert.deepEqual(rw, Float32Array.from(data['marks.e16'], (v, i) => v * meta.e16Scale[i % 4]));
assert.ok(attr('marks', 'normal').every((v, i) => v === (i % 3 === 1 ? 1 : 0)));
const full = await buildGround(meta, { ...data, 'marks.e': rw, 'marks.e16': undefined }, ctx);
assert.deepEqual(full.meshes.marks.geometry.attributes.aRw.array, rw);
// close to the camera every layer sinks to about 2 cm; the higher layer and the paint stay above the lower one, also in
// the middle of a 120 m triangle whose corners sink by different amounts
const height = (l, d) => { const t = Math.min(1, Math.max(0, (d-SINK.from)/(SINK.to-SINK.from))); return l.off-(l.off-l.near)*(1-t*t*(3-2*t)); };
for (const l of Object.values(LAYERS)) assert.ok(l.near >= .018 && l.near < l.off && l.near <= .05);
// where the triangles follow the ground every layer sinks; elsewhere only the even runway and the paint on it
const fitted = await buildGround({ ...meta, fitted: true }, data, ctx), sink = (b, key, name = 'uSink') => b.meshes[key].material.userData.uniforms[name].value;
for (const key of ['apron', 'runway', 'marks']) {
  assert.ok(Math.abs(sink(fitted, key)-(LAYERS[key].off-LAYERS[key].near)) < 1e-9, key);
  assert.equal(sink(streamed, key), key === 'runway' ? sink(fitted, key) : 0, key);
}
assert.equal(sink(streamed, 'marks', 'uSinkRw'), sink(fitted, 'marks'));
// a taxi line on the runway goes down with its paint (max(aRw.z, aRw.w) > -1000), the same line beside it does not
const lines = { ...data, 'marks.p': new Float32Array([10, 0, 60, 0, 20, 5]), 'marks.i': tri, 'marks.c': new Uint8Array(3), 'marks.e': Float32Array.from({ length: 12 }, (_, i) => (i % 4 < 2 ? 0 : -5000)) };
const crossed = await buildGround(meta, lines, { ...ctx, runways: { airports: [{ icao: 'TEST', runways: [{ width: 30, ends: [{ x: 350, z: -110 }, { x: 390, z: -110 }] }] }] } });
const line = crossed.meshes.marks.geometry.attributes.aRw.array;
assert.deepEqual([0, 1, 2].map((i) => Math.max(line[4 * i + 2], line[4 * i + 3]) > -1000), [true, false, true]);
for (const l of [LAYERS.runway, LAYERS.runway2]) assert.ok(LAYERS.marks.near-l.near > .0199 && Math.abs((LAYERS.marks.off-LAYERS.marks.near)-(l.off-l.near)) < 1e-9, 'the paint sinks with the runway');
for (let d = 0; d < 700; d += 5) {
  for (const key of ['shoulder', 'road', 'apron', 'taxiway', 'pad', 'blast', 'runway', 'runway2']) {
    const l = LAYERS[key], chord = (height(l, Math.max(0, d-60))+height(l, d+60))/2;
    assert.ok(height(LAYERS.marks, d)-chord > .012, `paint above ${key} at ${d} m`);
  }
}
// approach lights: a pier from the shore over the water; only masts on land, also where it falls away
const row = (...p) => p.map(([h, water], k) => [k, 0, h, !!water]);
assert.deepEqual(walkway(row([.3], [1.4], [9], [3, 1], [3, 1])).map((p) => p[0]), [1, 3, 4]);
assert.deepEqual(walkway(row([.3], [2], [49])), []);
// the runways' fine grain is one texture for all airports: the last one built does not decide its size for the others
{
  const grain = (m) => m.meshes.runway.material.normalMap.repeat.x, plain = await buildGround({ ...meta, icao: 'A' }, data, ctx), was = grain(plain);
  const concrete = await buildGround({ ...meta, icao: 'B', surface: { runway: 'concrete' } }, data, ctx);
  assert.equal(concrete.meshes.runway.material.normalMap, plain.meshes.runway.material.normalMap);
  assert.ok(was === 4 && grain(plain) === was, `2 m of grain on an asphalt runway: ${was}, after a concrete one ${grain(plain)}`);
}
console.log('PASS staged airport assembly, direct and quantised runway attributes, normals, near height and frame budget');

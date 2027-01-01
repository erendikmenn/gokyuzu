// Lightning (src/world-sf/lightning.js): never more than three flashes in a second, whatever the storm; softer for who asks for it; the same
// storm twice; thunder after the light by the distance; the channel ends on the ground.
import assert from 'node:assert/strict';
import { createCloudField } from '../src/world-sf/cloud-field.js';
import { createLightning, boltPath, SOUND } from '../src/world-sf/lightning.js';
import { stormUniforms } from '../src/world-sf/cloud-storm.js';

const run = (seed, { reduced = false, seconds = 900, dt = 1 / 60, at = { x: 17000, y: 1200, z: 84000 }, v = 0 } = {}) => {
  const field = createCloudField({ kind: 'firtina', seed }), l = createLightning({ field, reduced: () => reduced }), light = [], events = [], heard = []; let last = null;
  for (let t = 0; t < seconds; t += dt) { const cam = { ...at, x: at.x + v * t }, e = l.step(t, cam); if (e && e.id !== last) { last = e.id; events.push({ ...e }); } light.push(e ? e.light : 0); for (const s of l.heard(t)) heard.push({ t, ...s }); }
  return { light, events, heard, dt };
};
/** Rises of the light that are followed by a fall, as the eye counts them: a fall below half of the peak ends a flash. */
const flashes = ({ light, dt }) => { const out = []; let low = 0, peak = 0, up = false; light.forEach((v, i) => { if (!up) { low = Math.min(low, v); if (v > low + 0.06) { up = true; peak = v; out.push(i * dt); } } else { peak = Math.max(peak, v); if (v < peak * 0.75) { up = false; low = v; } } }); return out; };
const most = (times) => { let m = 0; for (let i = 0; i < times.length; i++) { let k = i; while (k < times.length && times[k] - times[i] <= 1) k++; m = Math.max(m, k - i); } return m; };

let thunders = 0;
for (const seed of [1, 2, 3, 4, 5, 6]) for (const dt of [1 / 60, 1 / 144]) {
  const r = run(seed, { dt, v: seed % 2 ? 230 : 0, seconds: 600 }), f = flashes(r), strokes = r.events.flatMap((e) => e.strokes.map((s) => e.t + s)).sort((a, b) => a - b);
  assert.ok(r.events.length > 40 && r.events.length < 400, `seed ${seed}: ${r.events.length} discharges in ten minutes`);
  assert.ok(most(strokes) <= 3 && most(f) <= 3, `seed ${seed}: ${most(strokes)} strokes, ${most(f)} flashes in one second`);
  assert.ok(Math.max(...r.light) <= 1 && Math.min(...r.light) >= 0);
  for (const s of r.heard) { const e = r.events.find((x) => Math.abs(x.far - s.far) < 1e-9); assert.ok(e && Math.abs(s.t - e.t - e.far / SOUND) <= dt * 1.01, 'thunder comes at the speed of sound'); }
  assert.ok(r.events.some((e) => e.ground) && r.events.some((e) => !e.ground)); thunders += r.heard.length;
}
assert.ok(thunders > 20);
assert.deepEqual(run(3, { seconds: 120 }).events, run(3, { seconds: 120 }).events, 'the same storm twice');

const soft = run(1, { reduced: true, seconds: 600 }), sf = flashes(soft);
assert.ok(soft.events.every((e) => e.strokes.length === 1) && Math.max(...soft.light) <= 0.35 + 1e-9 && most(sf) <= 1, 'less motion: one weak glow');
assert.ok(soft.light.every((v, i) => !i || Math.abs(v - soft.light[i - 1]) < 0.02), 'and never a jump');

const none = createLightning({ field: createCloudField({ kind: 'parcali', seed: 1 }) }); for (let t = 0; t < 200; t += 0.1) assert.equal(none.step(t, { x: 0, y: 0, z: 0 }), null);

const e = run(2, { seconds: 300 }).events.find((x) => x.ground), hill = (x, z) => 40 + 0.5 * (x - e.x) + 0.3 * (z - e.z), runs = boltPath(e, () => 40), channel = runs[0], onHill = boltPath(e, hill)[0].at(-1);
assert.ok(Math.abs(onHill.y - (hill(onHill.x, onHill.z) - 5)) < 1e-6 && Math.hypot(onHill.x - e.x, onHill.z - e.z) > 5, 'it ends on the ground where it ends, not on that under its beginning');
assert.ok(runs.length >= 4 && channel[0].y > e.base && Math.abs(channel.at(-1).y - 35) < 1e-9 && channel.length === 65);
assert.ok(runs.slice(1).every((r) => r.at(-1).y > 40 && r.at(-1).w < r[0].w) && channel.every((p) => Number.isFinite(p.x + p.y + p.z)));
assert.deepEqual(boltPath(e, () => 40), runs); assert.ok(runs.reduce((n, r) => n + r.length - 1, 0) <= 320, 'all of it fits the buffer of cloud-storm.js');
assert.ok([runs.at(-4), runs.at(-2)].every((r) => r.every((p) => p.y < e.base + 1200 && p.y > e.base - 1600) && Math.hypot(r.at(-1).x - r[0].x, r.at(-1).z - r[0].z) > 1400), 'two arms crawl along under the cloud');
assert.ok(channel[0].y >= e.base + 800 && runs.slice(-4).every((r) => r.slice(1).every((p) => p.y <= e.base - 90)), 'the channel begins inside the cloud, its arms never go back into it');
const on = (p, r) => r.some((q) => q.x === p.x && q.y === p.y && q.z === p.z); assert.ok(runs.slice(1).every((r) => runs.some((o) => o !== r && on(r[0], o))), 'no loose piece: every branch begins on another');
// (rain without a storm has the light of a discharge in its shaders too, and nobody there to put one out)
for (const night of [false, true]) assert.deepEqual(stormUniforms(night).uBolt.value.map((b) => b.w), [0, 0], 'no flash before a storm sends one');
console.log('PASS lightning: three flashes a second at most, a soft glow with reduced motion, thunder by distance, channels to the ground');

// Per-frame cost of the JS fixed-wing model on recorded scenarios (same inputs as the Rust bench):
//   node rust/gokyuzu-parity/js/bench.mjs <recording.json ...> [--reps N]
import { readFileSync } from 'node:fs';
import { createFixedWingModel } from '../../../src/flight/fixedwing.js';

const args = process.argv.slice(2);
const ri = args.indexOf('--reps');
const reps = ri >= 0 ? Number(args.splice(ri, 2)[1]) : 5;
const ROOT = new URL('../../../', import.meta.url);
const SF = JSON.parse(readFileSync(new URL('data/sf/runways.json', ROOT), 'utf8'));
const TEST = { airports: [{ icao: 'TEST', elevation: 4, runways: [{ id: '18/36', width: 60, elevation: 4,
  ends: [{ ident: '36', x: 0, z: 0, headingTrue: 0 }, { ident: '18', x: 0, z: -4000, headingTrue: 180 }] }] }] };
const RECTS = [];
for (const apt of SF.airports) for (const r of apt.runways) {
  const [a, b] = r.ends; const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  RECTS.push({ ax: a.x, az: a.z, ux: dx / len, uz: dz / len, len, half: r.width / 2 });
}
const realRunway = (x, z) => RECTS.some((r) => { const px = x - r.ax, pz = z - r.az, al = px * r.ux + pz * r.uz; return al >= 0 && al <= r.len && Math.abs(px * -r.uz + pz * r.ux) <= r.half; });
const num = (x) => (x === '-0' ? -0 : typeof x === 'string' ? Number(x) : x);

for (const file of args) {
  const rec = JSON.parse(readFileSync(file, 'utf8'));
  const world = { runways: rec.runways === 'test' ? TEST : SF, getGroundHeight: () => 4, isWater: () => false,
    isOnRunway: (x, z) => (Math.abs(x) < 30 && z < 50 && z > -4050) || realRunway(x, z), getObstacleHeight: () => -Infinity, hitTest: () => null };
  const ops = rec.ops.map((o) => (o.op === 'step' ? { op: 'step', dt: num(o.dt), i: { pitch: num(o.i[0]), roll: num(o.i[1]), yaw: num(o.i[2]), throttle: num(o.i[3]), brake: num(o.i[4]) } } : o));
  let best = Infinity, frames = 0;
  for (let r = 0; r < reps; r++) {
    const f = createFixedWingModel(rec.spec);
    let t = 0; frames = 0;
    for (const o of ops) {
      if (o.op === 'reset') f.reset(o.start, world, o.opts);
      else if (o.op === 'cmd') f.command(o.a);
      else if (o.op === 'inject') f.failures.inject(o.kind, o.opts);
      else { const t0 = process.hrtime.bigint(); f.step(o.dt, o.i, world); t += Number(process.hrtime.bigint() - t0); frames++; }
    }
    best = Math.min(best, t);
  }
  console.log(`${rec.aircraft}-${rec.scenario}`.padEnd(20), String(frames).padStart(6), 'frames', (best / frames / 1000).toFixed(2).padStart(8), 'µs/frame (best of', reps + ')');
}

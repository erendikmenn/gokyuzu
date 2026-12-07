// Replays the parity recordings (record.mjs) on the WASM core in Node and compares it with the recorded JS state,
// then times the WASM and the JS model on the same ops (best of N, step() only):
//   node rust/gokyuzu-parity/js/wasm-replay.mjs <gokyuzu_wasm.wasm> <recording.json ...> [--reps N]
// The WASM must be built with --features host-math (it then uses this Node's Math.*: bit-exact expected).
import { readFileSync } from 'node:fs';
import { loadFdmWasm, FW_STATE as S, FW_FLAG, EVENT_TYPES } from '../../gokyuzu-wasm/js/fdm-wasm.mjs';
import { createFixedWingModel } from '../../../src/flight/fixedwing.js';

const args = process.argv.slice(2);
const ri = args.indexOf('--reps');
const reps = ri >= 0 ? Number(args.splice(ri, 2)[1]) : 5;
const wasmPath = args.shift();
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
const mkWorld = (rw) => ({ runways: rw === 'test' ? TEST : SF, getGroundHeight: () => 4, isWater: () => false,
  isOnRunway: (x, z) => (Math.abs(x) < 30 && z < 50 && z > -4050) || realRunway(x, z), getObstacleHeight: () => -Infinity, hitTest: () => null });

// recorded field → state block getter
const flag = (st, b) => ((st[S.FLAGS] & b) ? 1 : 0);
const MAP = {
  'position.x': (s) => s[S.POS], 'position.y': (s) => s[S.POS + 1], 'position.z': (s) => s[S.POS + 2], 'quaternion.w': (s) => s[S.QUAT + 3],
  'vel.x': (s) => s[S.VEL], 'vel.y': (s) => s[S.VEL + 1], 'vel.z': (s) => s[S.VEL + 2],
  'omega.x': (s) => s[S.OMEGA], 'omega.y': (s) => s[S.OMEGA + 1], 'omega.z': (s) => s[S.OMEGA + 2],
  ias: (s) => s[S.IAS], mach: (s) => s[S.MACH], aoa: (s) => s[S.AOA], sideslip: (s) => s[S.SIDESLIP], agl: (s) => s[S.AGL],
  heading: (s) => s[S.HEADING], pitch: (s) => s[S.PITCH], roll: (s) => s[S.ROLL], verticalSpeed: (s) => s[S.VS], gForce: (s) => s[S.G],
  throttle: (s) => s[S.THROTTLE], groundSpeed: (s) => s[S.GROUND_SPEED], buffet: (s) => s[S.BUFFET], fuel: (s) => s[S.FUEL], mass: (s) => s[S.MASS],
  crashed: (s) => flag(s, FW_FLAG.CRASHED), onGround: (s) => flag(s, FW_FLAG.ON_GROUND), stalled: (s) => flag(s, FW_FLAG.STALLED),
  warnings: (s) => s[S.WARNINGS], 'ap.on': (s) => flag(s, FW_FLAG.AP_ON), 'ap.altitude': (s) => s[S.AP_ALTITUDE],
  'ap.heading': (s) => s[S.AP_HEADING], 'ap.speed': (s) => s[S.AP_SPEED],
  'eng0.n1': (s) => s[S.ENG], 'eng0.thrust': (s) => s[S.ENG + 1],
};

const fdm = await loadFdmWasm(readFileSync(wasmPath));
let bad = 0;
for (const file of args) {
  const rec = JSON.parse(readFileSync(file, 'utf8'));
  const world = mkWorld(rec.runways);
  const cols = rec.fields.map((n, k) => [n, k, MAP[n]]).filter((c) => c[2]);
  const ops = rec.ops.map((o) => (o.op === 'step' ? { ...o, dt: num(o.dt), inp: { pitch: num(o.i[0]), roll: num(o.i[1]), yaw: num(o.i[2]), throttle: num(o.i[3]), brake: num(o.i[4]) } } : o));
  // ---- parity
  const fw = fdm.createFixedWing(rec.spec);
  fw.setWorld(world);
  let mism = null, evMism = null, maxPos = 0;
  ops.forEach((o, oi) => {
    if (o.op === 'reset') fw.reset(o.start, o.opts);
    else if (o.op === 'cmd') fw.command(o.a);
    else if (o.op === 'inject') fw.inject(o.kind, o.opts);
    else fw.step(o.dt, o.inp);
    const st = fw.state;
    for (const [n, k, g] of cols) {
      const js = num(o.s[k]), rs = g(st);
      if (!Object.is(js, rs) && !(Number.isNaN(js) && Number.isNaN(rs))) {
        if (!mism) mism = `op ${oi} ${n}: js ${js} wasm ${rs}`;
        if (n.startsWith('position.')) maxPos = Math.max(maxPos, Math.abs(js - rs));
      }
    }
    const want = o.ev.map((e) => e[0]).join(' ');
    const got = Array.from({ length: fw.eventCount }, (_, i) => EVENT_TYPES[fw.eventAt(i)[0]]).join(' ');
    if (!evMism && want !== got) evMism = `op ${oi}: js [${want}] wasm [${got}]`;
  });
  fw.dispose();
  // ---- timing (step only), WASM then JS
  const time = (mk) => {
    let best = Infinity, frames = 0;
    for (let r = 0; r < reps; r++) {
      const m = mk();
      let t = 0; frames = 0;
      for (const o of ops) {
        if (o.op === 'reset') m.reset(o.start, o.opts);
        else if (o.op === 'cmd') m.command(o.a);
        else if (o.op === 'inject') m.inject(o.kind, o.opts);
        else { const t0 = process.hrtime.bigint(); m.step(o.dt, o.inp); t += Number(process.hrtime.bigint() - t0); frames++; }
      }
      m.dispose?.();
      best = Math.min(best, t);
    }
    return best / frames / 1000;
  };
  const tw = time(() => { const m = fdm.createFixedWing(rec.spec); m.setWorld(world); return m; });
  const tj = time(() => {
    const f = createFixedWingModel(rec.spec);
    return { reset: (s, o) => f.reset(s, world, o), command: (a) => f.command(a), inject: (k, o) => f.failures.inject(k, o), step: (dt, i) => f.step(dt, i, world) };
  });
  const ok = !mism && !evMism;
  if (!ok) bad++;
  console.log(`${rec.aircraft}-${rec.scenario}`.padEnd(20), String(ops.length).padStart(6), 'ops',
    (ok ? 'bit-exact' : 'DIFF').padEnd(9), `wasm ${tw.toFixed(2)} µs  js ${tj.toFixed(2)} µs  (×${(tj / tw).toFixed(2)})`);
  if (mism) console.log('   first diff:', mism, '| max |Δpos|', maxPos);
  if (evMism) console.log('   events:', evMism);
}
process.exit(bad ? 1 : 0);

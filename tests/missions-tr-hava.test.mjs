// The alert force's missions (src/missions/tr/alert.js) flown in Node from "Başla" to the result card, with the real flight
// model, by a simple pilot who only knows what the screen tells him: the pointer's place and the step he is in.
// Run: node tests/missions-tr-hava.test.mjs [mission id | behaviour | marks] [-v]
import { missing, trWorld, flyMission, brief, liftOff } from './tr-mission-flight.mjs';
import { KT, DEG, bearing, clamp, wrap180 } from '../src/missions/util.js';

if (missing) { console.log(`SKIP  ${missing}`); process.exit(0); }
let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  [${detail}]` : ''}`); };

/** Hands: towards a heading, a climb rate and a speed. */
export function fly(f, inp, hdg, vs, kt, { maxBank = 60, ab = false, gain = 2.2, lean = 0 } = {}) {
  if (f.agl < 500) maxBank = Math.min(maxBank, 25);
  const V = Math.max(80, f.airspeed || f.ias), bank = clamp(lean + wrap180(hdg - (f.track ?? f.heading)) * gain, -maxBank, maxBank);
  inp.roll = clamp((bank - f.roll) * 0.016, -0.6, 0.6);
  inp.pitch = clamp((vs - f.verticalSpeed) * 0.026 * Math.min(1, 130 / V) - (f.ad?.q || 0) * 0.5 + (Math.abs(f.roll) > 15 ? 0.12 * (1 / Math.max(0.35, Math.cos(f.roll * DEG)) - 1) : 0), -0.6, 0.9);
  const e = kt - (f.groundSpeed ?? Math.hypot(f.velocity.x, f.velocity.z)) / KT;      // (over the ground: the others are in the same wind)
  inp.integ = clamp((inp.integ || 0) + e * 0.0004, -0.4, 0.4);
  inp.throttle = clamp(0.55 + e * 0.03 + inp.integ, 0, ab ? 1 : 0.89);
  if (!!inp.air !== e < -25) { inp.air = e < -25; f.command(inp.air ? 'speedbrakeHold' : 'speedbrakeRelease'); }
}
/** To a place that moves at `v` (m/s vector), overtaking less the nearer it is. */
export function to(f, inp, p, v, { ab = false, over = 160, lag = 9, turn = null } = {}) {
  const dx = p.x - f.position.x, dy = p.y - f.position.y, dz = p.z - f.position.z, d = Math.hypot(dx, dz) || 1, vx = v ? v.x : 0, vz = v ? v.z : 0;
  const k = Math.min(over / d, 1 / lag, Math.sqrt(4 * d) / d), wx = vx + dx * k, wz = vz + dz * k;
  fly(f, inp, bearing(0, 0, wx, wz), clamp(dy / Math.max(6, Math.min(d / 120, 30)), -45, ab ? 120 : 45) + (v ? v.y : 0), Math.hypot(wx, wz) / KT, { ab, gain: d < 400 && v ? 1.6 : 2.2, maxBank: d < 400 && v ? 30 : 60, lean: d < 400 && turn ? Math.atan((turn.x * -v.z + turn.z * v.x) / Math.hypot(v.x, v.z) / 9.8) / DEG : 0 });
}

/** The whole pilot: he reads the step he is in. opts.lazy: he rocks late and holds loosely. */
export function pilot(opts = {}) {
  const st = {};
  let rockT = 0, was = null, broke = null, geared = false;
  return (f, inp, rt, t) => {
    let o = rt.objective; const duty = o && o.def.type === 'air-duty'; if (duty) o = o.cur;
    if (!o) return;
    if (o !== was) { was = o; rockT = 0; broke = null; opts.log?.(`${t.toFixed(0)} s ${o.label}`); }
    const air = rt.systems.air, c = o.def.id ? air.find(o.def.id) : null, type = o.def.type;
    if (type === 'air-scramble' || !st.up) {
      if (type === 'air-scramble' && o.left > 0) { inp.brake = 1; inp.throttle = 0.1; return; }
      if (f.onGround || !st.up) { inp.roll = clamp(-f.roll * 0.016, -0.3, 0.3); if (liftOff(f, inp, st, { power: 1, climb: 14 })) st.up = true; return; }
    }
    if (type === 'altitude') {
      const next = duty ? rt.systems.air.crafts[0] : rt.systems.air.crafts[0], h = next ? bearing(f.position.x, f.position.z, next.pos.x, next.pos.z) : f.heading;
      fly(f, inp, h, f.ias > 170 ? 70 : 20, 480, { ab: true }); return;
    }
    if (type === 'air-point' || type === 'air-lead') {
      const p = o.target, d = Math.hypot(p.x - f.position.x, p.z - f.position.z);
      if (type === 'air-point') { fly(f, inp, bearing(f.position.x, f.position.z, p.x, p.z), clamp((p.y + 60 - f.position.y) * 0.25, -60, f.ias > 160 ? 110 : 20), duty ? 400 : d > 6500 ? 640 : 380, { ab: true, maxBank: 70 }); return; }
      const gap = c.pos.distanceTo(f.position);
      fly(f, inp, bearing(f.position.x, f.position.z, p.x, p.z), clamp((p.y - f.position.y) / Math.max(20, d / 125), -9, 9), gap > 1600 ? 235 : 262, { maxBank: 22, gain: 1 }); return;
    }
    if (type === 'air-overfly') {
      const e = o.e; if (!geared) { geared = true; if (!f.gearHandleDown) f.command('gear'); }
      const along = (f.position.x - e.x) * e.dx + (f.position.z - e.z) * e.dz, ax = e.x + e.dx * (along + 1500), az = e.z + e.dz * (along + 1500);
      fly(f, inp, bearing(f.position.x, f.position.z, ax, az), clamp((e.elevation + 180 - f.position.y) * 0.12, -10, 6), 220, { maxBank: 25 }); return;
    }
    if (type === 'air-break') {
      broke ??= f.heading - 100; fly(f, inp, broke, 45, 330, { maxBank: 65, ab: false }); return;
    }
    if (type === 'air-join') { fly(f, inp, st.hdg ??= f.heading, 0, 290); return; }
    if (type === 'air-fuel') return;
    if (type === 'air-rock') {
      // slightly ahead on its left, then the wings
      const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v, l = o.def.follow ? 420 : 120, p = { x: c.pos.x + fx * 90 + fz * l, y: c.pos.y + 25, z: c.pos.z + fz * 90 - fx * l };
      to(f, inp, p, c.vel, { turn: c.acc });
      const ahead = (f.position.x - c.pos.x) * fx + (f.position.z - c.pos.z) * fz;
      if (!o.asked && ahead > -40) { rockT += 1 / 60; const want = Math.sin(rockT / 2.6 * 2 * Math.PI) > 0 ? 20 : -20; inp.roll = clamp((want - f.roll) * 0.06, -0.8, 0.8); }
      return;
    }
    // to the place he is shown; from behind and never through the aircraft
    const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v, d = c.pos.distanceTo(f.position);
    const l = o.def.left ? (o.def.left[0] + o.def.left[1]) / 2 : 250, back = type === 'air-find' ? 500 : clamp(d - 700, 0, 900);
    to(f, inp, { x: c.pos.x - fx * back + fz * l, y: c.pos.y + 15, z: c.pos.z - fz * back - fx * l }, c.vel, { ab: d > 9000, turn: c.acc });
  };
}

/** A beginner's hands: late, uneven, and he sways about where he wants to be. */
function clumsy(fly, seed = 1) {
  const o = { pitch: 0, roll: 0, throttle: 0 }, k = 1 - Math.exp(-1 / 60 / 0.22);
  return (f, inp, rt, t) => {
    fly(f, inp, rt, t);
    if (f.onGround) { o.pitch = inp.pitch; o.roll = inp.roll; o.throttle = inp.throttle; return; }
    o.pitch += (inp.pitch + 0.035 * Math.sin(t * 0.9 + seed) - o.pitch) * k; o.roll += (inp.roll + 0.05 * Math.sin(t * 0.63 + seed * 2.1) - o.roll) * k;
    o.throttle += (inp.throttle + 0.10 * Math.sin(t * 0.37 + seed * 3.3) - o.throttle) * k * 0.5;
    inp.pitch = o.pitch; inp.roll = o.roll; inp.throttle = clamp(o.throttle, 0, 1);
  };
}

/** The long patrol, with the game's own refuelling (src/refuel/) around the raw model: only the page and the rig are stand-ins. */
async function tankerPilot({ hand = false, log = null } = {}) {
  await import('./refuel-game.mjs');      // (a page for the panel and the film)
  const { createTanker } = await import('../src/missions/systems/air/tanker.js'), { Scene, PerspectiveCamera } = await import('three'), spec = (await import('../src/aircraft/f16/spec.js')).default;
  const camera = new PerspectiveCamera(60, 16 / 9), scene = new Scene(), fly1 = pilot({ log }), said = [], out = { said, scene, seen: 0 };
  let state = null, fuel0 = 0;
  const p = (f, inp, rt, t) => {
    const air = rt.systems.air;
    if (!state) {
      let time = 0; Object.defineProperties(f, { simTime: { get: () => time, set: (v) => { time = v; } }, resets: { value: 0 } });
      state = { view: f, def: { id: 'f16', spec, name: 'f16' }, world: W0, readyAt: 1, simHost: { resetting: false, kind: 'thread', afterSync: (fn) => fn() }, mission: rt, fuelUnlimited: false, rig: null, audio: { refuel() {} } };
      fuel0 = f.fuel; out.fuel0 = fuel0;
      const hud = { mode: 'full', mountLayer() {}, showFlightStatus: (x) => said.push(x), showMessage: (x) => said.push(x), invalidateMinimap() {} };
      return createTanker({ state, scene, loader: null, hud, camera, input: { state: inp, setThrottle(v) { inp.throttle = v; }, setExtraBindings(b) { out.keys = b.map((x) => x.keys); } }, mission: rt.mission, plan: { start: { x: f.position.x, z: f.position.z, heading: f.heading * DEG, altitude: f.position.y } }, compile: async () => { out.warm = scene.children.length; } }).then((x) => { air.tanker = x; out.tanker = x; });
    }
    f.simTime += 1 / 60; camera.position.copy(f.position);
    const R = state.refuel; R.fly(); R.film(1 / 60); if (Math.abs(t % 0.1) < 1 / 120) R.update();
    if (rt.objective.def.type === 'air-fuel') {
      if (!R.trip) fly(f, inp, 88, 0, 400);
      if (hand && R.trip && !out.took && R.trip.range < 24) { out.took = true; R.swap(); }
      const own = R.control(inp, 1 / 60);
      if (own !== inp) Object.assign(inp, { pitch: own.pitch, roll: own.roll, yaw: own.yaw, throttle: own.throttle });
      else if (R.trip) byHand(f, inp, R.trip);
    } else fly1(f, inp, rt, t);
    out.fuel1 = f.fuel;
    return R.active && !R.trip ? new Promise((ok) => setImmediate(ok)) : null;      // (the rig is on its way)
  };
  return Object.assign(p, { out });
}
/** Keeping the boom's place by hand: the tanker's own frame, small corrections. */
function byHand(f, inp, t) {
  const u = t.unit, w = t.full ? t.way.point : u.boom.contact, e = { r: w.x - t.port.x, u: w.y - t.port.y, a: t.port.z - w.z }, V = u.flight.model.velocity;
  const hdg = Math.atan2(V.x, -V.z) / DEG, bank = clamp((e.r * 0.9 - t.speed.x * 2.2) * 1.2, -12, 12) + (u.flight.model.roll || 0);
  inp.roll = clamp((bank - f.roll) * 0.02, -0.4, 0.4); inp.yaw = 0;
  inp.pitch = clamp((clamp(e.u * 0.35, -2, 2) - t.speed.y) * 0.05 + (V.y - 0) * 0, -0.3, 0.3);
  inp.throttle = clamp((inp.hold ??= inp.throttle) + clamp(e.a * 0.02, -0.06, 0.06) + t.speed.z * 0.06, 0, 0.89); inp.hold += clamp(e.a * 0.02 + t.speed.z * 0.05, -0.05, 0.05) / 60 * 0.3;
  void hdg;
}
let W0 = null;

const args = process.argv.slice(2).filter((a) => a !== '-v'), verbose = process.argv.includes('-v');
const DAYS = ['20261225', '20270108', '20270303', '20270619'];
const FLIGHTS = [
  ...['tr-alarm', 'tr-kim', 'tr-telsiz', 'tr-gece-alarm', 'tr-refakat'].flatMap((id) => [{ id, stars: 3 }, ...DAYS.map((day) => ({ id, day, stars: 1 })), { id, clumsy: 1, stars: 1 }, { id, clumsy: 2, stars: 1 }]),
  ...Array.from({ length: 24 }, (_, i) => ({ id: 'tr-nobet', params: { seed: 11 + i * 7 }, stars: 1, clumsy: i % 3 === 2 ? i : 0 })),
];
if (args[0] === 'tanker') {
  const W = trWorld({ fields: [] }), log = verbose ? (x) => console.error('      ' + x) : null, day = args[2] === '-' ? null : args[2], p = await tankerPilot({ hand: args[1] === 'hand', log }); W0 = { ...W, bounds: W.region.local, layers: [] };
  const r = await flyMission('tr-devriye', { world: W, day, pilot: p, secs: 800, watch: log && ((f, rt, t) => { if (Math.abs(t % 10) < 1 / 60) log(`${t.toFixed(0)} s  ${Math.round(f.airspeed / KT)} kt ${Math.round(f.position.y)} m  fuel ${Math.round(f.fuel)}  «${rt.objective.label}: ${rt.objective.progress}» hand ${rt.objective.hand?.toFixed(2)}`); }) });
  if (log) { for (const x of r.rows) log(x.join(' · ')); log(r.says.join(' | ')); log(p.out.said.join(' | ')); }
  console.log(JSON.stringify({ ok: r.result.ok, stars: r.result.stars, text: brief(r), fuel: [p.out.fuel0, p.out.fuel1], keys: p.out.keys, warm: p.out.warm, scene: p.out.scene.children.length,  })); process.exit(0);
}
/** What goes wrong when it should, and how the others behave: one flight after another. */
if (args[0] === 'wrong') {
  const W = trWorld({ fields: ['LTBF', 'LTBU', 'LTAP', 'LTBL', 'LTBY'] }), out = [], say = (name, ok, text = '') => out.push({ name, ok: !!ok, text: String(text) }), base = () => pilot();
  const near = (f, c) => c.pos.distanceTo(f.position);
  // too near an airliner: a warning, no points for the distance, but not the end
  let r, low = 1e9, seen = [];
  r = await flyMission('tr-telsiz', { world: W, secs: 120, pilot: (f, inp, rt) => { const c = rt.systems.air.find('yolcu'); low = Math.min(low, near(f, c)); const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v; to(f, inp, { x: c.pos.x + fz * 170, y: c.pos.y + 20, z: c.pos.z - fx * 170 }, c.vel, { turn: c.acc }); } });
  say('beside an airliner at 170 m: told to keep 300 m', low < 230 && low > 60 && r.says.some((x) => /300 m'den uzak/.test(x)) && r.result.reason === 'no end', `${Math.round(low)} m · ${r.says.join(' | ')}`);
  // through it
  r = await flyMission('tr-telsiz', { world: W, secs: 120, pilot: (f, inp, rt) => { const c = rt.systems.air.find('yolcu'); to(f, inp, { x: c.pos.x, y: c.pos.y, z: c.pos.z }, c.vel, { turn: c.acc, over: 60 }); } });
  say('into an airliner: over, with the reason', !r.result.ok && /çarpıştı/.test(r.result.reason), r.result.reason);
  // runs away from the one he leads
  const lead = base();
  r = await flyMission('tr-telsiz', { world: W, secs: 460, pilot: (f, inp, rt, t) => { if (rt.objective.def.type === 'air-lead') fly(f, inp, 48, 20, 640, { ab: true }); else lead(f, inp, rt, t); } });
  say('runs away from it: told to slow down, then lost', /gözden kaybetti/.test(r.result.reason) && r.says.some((x) => /Yavaşla/.test(x)), r.result.reason);
  // over the runway with the wheels up: once more
  const up = base(); let passes = 0;
  r = await flyMission('tr-telsiz', { world: W, secs: 330, pilot: (f, inp, rt, t) => { up(f, inp, rt, t); if (rt.objective.def.type === 'air-overfly' && f.gearHandleDown && !passes) f.command('gear'); } });
  say('over the runway with the wheels up: told why it does not count', r.says.some((x) => /Takımların kapalı/.test(x)) && !r.result.ok, r.says.at(-1));
  // rolls before the bell
  r = await flyMission('tr-nobet', { world: W, params: { seed: 11 }, secs: 14, pilot: (f, inp, rt, t) => { if (rt.objective.cur.left > 0) seen.push(rt.objective.progress); inp.throttle = 1; } });
  say('rolls before the bell: told to wait', r.says.some((x) => /Alarm çalmadan/.test(x)), r.says.join(' | '));
  // rocks from behind: not seen
  r = await flyMission('tr-kim', { world: W, secs: 200, pilot: (() => { const p = base(); let hold = 0; return (f, inp, rt, t) => { const c = rt.systems.air.find('kim'); if (rt.objective.def.type !== 'air-rock' || hold > 25) return p(f, inp, rt, t); hold += 1 / 60; const v = Math.hypot(c.vel.x, c.vel.z), fx = c.vel.x / v, fz = c.vel.z / v; to(f, inp, { x: c.pos.x - fx * 260 + fz * 60, y: c.pos.y, z: c.pos.z - fz * 260 - fx * 60 }, c.vel, { turn: c.acc }); seen.push(rt.objective.progress); }; })() });
  say('behind it they do not see him: told to go ahead', seen.some((x) => /Öne geç: seni görmüyorlar/.test(x)) && r.result.ok, brief(r));
  // how they answer: late, and as gently as their aircraft allows
  for (const [id, who, lo, hi, g] of [['tr-telsiz', 'yolcu', 8, 16, 1.4], ['tr-kim', 'kim', 13, 24, 1.8], ['tr-gece-alarm', 'karanlik', 11, 24, 1.8]]) {
    const p = base(); let asked = -1, first = -1, max = 0, load = 0, lit = 0, dark = 0, follow = 0;
    r = await flyMission(id, { world: W, secs: 500, pilot: p, watch: (f, rt, t) => {
      const c = rt.systems.air.find(who); if (!c) return; const o = rt.objective; load = Math.max(load, c.n ?? 0);
      if (o.def.type !== 'air-rock' && asked < 0 && c.lights.nav) dark++;
      if (o.asked && asked < 0) asked = t;
      if (asked >= 0 && t - asked < 18) { if (first < 0 && Math.abs(c.roll) > 5) first = t - asked; max = Math.max(max, Math.abs(c.roll)); if (c.lights.landing) lit++; }
      if (c.brain.mode === 'follow') follow++;
    } });
    say(`${id}: they answer after 3 to 8 s, rock ${lo}–${hi}° and flash their lights`, r.result.ok && first > 2.5 && first < 8 && max > lo && max < hi && lit > 20, `after ${first.toFixed(1)} s, ${max.toFixed(0)}°, lit ${lit} frames, ${load.toFixed(2)} g`);
    say(`${id}: nothing sudden`, load < g, `${load.toFixed(2)} g`);
    if (id === 'tr-gece-alarm') say('the dark one shows no light before he is beside it', dark === 0, dark);
    if (id === 'tr-telsiz') { say('it follows, and lowers its wheels for the runway', follow > 3000 && r.rt.systems.air.find(who)?.brain.lowered, `${follow} frames`); }
  }
  // again: nobody left over, another event
  const names = new Set(); let count = 0;
  r = await flyMission('tr-nobet', { world: W, params: { seed: 5 }, secs: 2, pilot: () => {} });
  let prev = '', same = 0;
  for (let i = 0; i < 12; i++) { r.rt.resetFlight(); const a = r.rt.systems.air; names.add(a.scene.name); if (a.scene.kind === prev) same++; prev = a.scene.kind; count = Math.max(count, a.crafts.length); }
  say('a new attempt: a new event, nobody left over', names.size >= 3 && same === 0 && count <= 1, `${[...names].join(', ')} · ${count} aircraft`);
  console.log(JSON.stringify(out)); process.exit(0);
}
/** This file runs itself once per share of the flights, all at the same time. */
if (args[0] === 'part') {
  const [, k, n, id] = args, W = trWorld({ fields: ['LTBF', 'LTAP', 'LTBU', 'LTBL', 'LTBY'] }), out = [];
  for (const [i, F] of FLIGHTS.filter((x) => !id || x.id === id).entries()) {
    if (i % +n !== +k) continue;
    const log = verbose ? (s) => console.error('      ' + s) : null, p = pilot({ log });
    const r = await flyMission(F.id, { world: W, day: F.day, params: F.params, pilot: F.clumsy ? clumsy(p, F.clumsy) : p, secs: 700,
      watch: log && ((f, rt, t) => { if (Math.abs(t % 10) < 1 / 60) log(`${t.toFixed(0)} s  ${Math.round(f.airspeed / KT)} kt ${Math.round(f.position.y)} m  bank ${Math.round(f.roll)}  «${rt.objective.progress}»`); }) });
    if (log) { for (const x of r.rows) log(x.join(' · ')); log(r.says.join(' | ')); }
    const best = r.rt.mission.score.duty ? r.result.score <= 2500 : true;
    out.push({ i, F, ok: r.result.ok && r.result.stars >= F.stars && best && r.warned < 3, text: brief(r), scene: r.rt.systems.air.scene?.name || '' });
  }
  console.log(JSON.stringify(out)); process.exit(0);
}
const { spawn } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), N = Math.max(2, Math.min(6, (await import('node:os')).availableParallelism() - 3));
/** This file with other arguments, its last line of output as JSON. */
const self = (...a) => new Promise((done, fail) => {
  const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...a.map(String), ...(verbose ? ['-v'] : [])], { stdio: ['ignore', 'pipe', verbose ? 'inherit' : 'ignore'] }); let s = '';
  c.stdout.on('data', (d) => { s += d; }); c.on('close', (code) => (code ? fail(new Error(`${a.join(' ')}: ${code}`)) : done(JSON.parse(s.trim().split('\n').pop()))));
});
const parts = Array.from({ length: N }, (_, k) => self('part', k, N, ...args));
if (!args.length || args[0] === 'tr-devriye') for (const [name, how, day, stars] of [['on its own', 'auto', '-', 2], ['by hand', 'hand', '-', 3], ['on 20261225', 'auto', '20261225', 2]]) {
  const r = await self('tanker', how, day);
  check(`tr-devriye, ${name}`, r.ok && r.stars === stars && r.fuel[0] < 1700 && r.fuel[1] > 3000 && r.warm >= 1, `${r.text}, fuel ${Math.round(r.fuel[0])} → ${Math.round(r.fuel[1])} kg`);
}
if (!args.length || args[0] === 'behaviour') for (const r of await self('wrong')) check(r.name, r.ok, r.text.slice(0, 160));
const all = (await Promise.all(parts)).flat().sort((a, b) => a.i - b.i);
for (const { F, ok, text, scene } of all) check(`${F.id}${F.day ? ` on ${F.day}` : ''}${F.params ? ` watch ${F.params.seed}` : ''}${F.clumsy ? ', a beginner' : ''}${scene ? `: ${scene}` : ''}`, ok, text);
if (!args.length) check('a watch brings every kind of event', new Set(all.map((x) => x.scene).filter(Boolean)).size >= 4, [...new Set(all.map((x) => x.scene).filter(Boolean))].join(', '));
if (!args.length || args[0] === 'marks') await marks();
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);

/** Whose marks each paint carries: a Turkish aircraft has red ones and no blue, a Greek one blue ones and no red, the others neither
 *  nation's (counted on the maps themselves; one small patch of plain red is the glass of the wing-tip light). */
async function marks() {
  const { existsSync, readFileSync } = await import('node:fs'), { createRequire } = await import('node:module'), { PAINTS, DIR } = await import('../src/missions/systems/air/fleet.js');
  const file = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), lib = file('node_modules/three/examples/jsm/libs/basis/');
  if (!existsSync(file(`${DIR}f16-tr.glb`)) || !existsSync(`${lib}basis_transcoder.wasm`)) { console.log('SKIP  the marks: no asset files here'); return; }
  const m = { exports: {} }; new Function('module', 'exports', 'require', '__dirname', '__filename', `${readFileSync(`${lib}basis_transcoder.js`, 'utf8')};module.exports=BASIS`)(m, m.exports, createRequire(import.meta.url), lib, `${lib}x.js`);
  const B = await new Promise((ok) => { m.exports({ wasmBinary: readFileSync(`${lib}basis_transcoder.wasm`) }).then((b) => { delete b.then; b.initializeBasis(); ok({ b }); }); });
  for (const [type, P] of Object.entries(PAINTS)) for (const [paint, { nation, marks: list }] of Object.entries(P)) for (const phone of ['', '.phone']) {
    const path = file(`${DIR}${type}-${paint}${phone}.glb`); if (!existsSync(path)) continue;
    const buf = readFileSync(path), n = buf.readUInt32LE(12), j = JSON.parse(buf.subarray(20, 20 + n)), v = j.bufferViews[j.images[0].bufferView], at = 28 + n + (v.byteOffset || 0);
    const k = new B.b.KTX2File(new Uint8Array(buf.subarray(at, at + v.byteLength))), all = k.getWidth() * k.getHeight(); k.startTranscoding();
    const px = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, 13)); k.transcodeImage(px, 0, 0, 0, 13, 0, -1, -1); k.close(); k.delete();
    let red = 0, blue = 0;
    for (let i = 0; i < px.length; i += 4) { const r = px[i], g = px[i + 1], b = px[i + 2]; if (r > 140 && g < 70 && b < 70) red++; else if (b > 110 && r < 60 && g < 110 && b - g > 45) blue++; }
    const r = red / all * 1e6, b = blue / all * 1e6, patch = 260;      // (parts of a million; the glass: 32² of 2048²)
    const ok = nation === 'tr' ? r > 1500 && b === 0 && list.every((x) => !/blue|Greek/i.test(x)) : nation === 'gr' ? b > 2500 && r < patch && list.every((x) => !/red|Turkish/i.test(x)) : r < patch && b < 600 && !list.some((x) => /roundel|flag/i.test(x));
    check(`${type} '${paint}'${phone && ' (phone)'}: ${nation === 'tr' ? 'Turkish marks, nothing Greek' : nation === 'gr' ? 'Greek marks, nothing Turkish' : 'no nation'}`, ok, `red ${Math.round(r)}, blue ${Math.round(b)} per million · ${list.join(', ') || 'none'}`);
  }
}

// The rescue missions of the Türkiye map (src/missions/tr/rescue.js, src/missions/systems/rescue/), flown from "Başla" to the
// result card with the real helicopter model over the shipped ground: a good pilot, and beginners with late hands on a keyboard.
// Run: node tests/missions-tr-kurtarma.test.mjs [id]
import { trWorld, flyMission, missing, brief } from './tr-mission-flight.mjs';
import { heliPilot } from './tr-heli-pilot.mjs';
import { buildMission, missionById } from '../src/missions/tr/catalog.js';
import { createFire } from '../src/missions/systems/rescue/fire-sim.js';
import { createTank, createFootprint, fallTime, TANK } from '../src/missions/systems/rescue/water.js';
import { createWinch, HOIST } from '../src/missions/systems/rescue/winch.js';

if (missing) { console.log(`SKIP  ${missing}`); process.exit(0); }
const only = process.argv[2];
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const DT = 1 / 60, IDS = ['tr-orman-yangini', 'tr-ege-arama', 'tr-erciyes-dagci', 'tr-kar-koyu', 'tr-kaza-kirim'];
const BEGINNER = { lag: 0.35, keys: true, late: 1.7, wander: 5, think: 1.6, kt: 75, noise: 0.25 };
const day = (i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10).replace(/-/g, '');
const world = trWorld({ fields: ['LTBS', 'LTCI', 'LTAN'] }), H = world.getGroundHeight;

// ---- fire, water, hoist: the numbers behind them
if (!only) {
  const site = missionById('tr-orman-yangini'), M = buildMission(site.id).rescue.fire;
  const burn = (wind, s = 240) => { const f = createFire({ ...M, groundAt: H, windFromDeg: 168, windKt: wind }), v = Array.from(f.v); for (let t = 0; t < s; t += DT) f.update(DT); let up = 0; for (let i = 0; i < f.n; i++) up += f.v[i] - v[i]; return { f, up: up / f.n }; };
  const calm = burn(0), windy = burn(16);
  check('the fire climbs the slope, faster with the wind behind it', calm.up > 4 && windy.up > calm.up * 1.5 && windy.up < 120, `${calm.up.toFixed(0)} m and ${windy.up.toFixed(0)} m in four minutes`);
  check('left alone it grows', calm.f.strength > 1.03 && calm.f.strength < 1.6, calm.f.strength.toFixed(2));
  const f = createFire({ ...M, groundAt: H, windFromDeg: 225, windKt: 0 }), r = { a: {}, b: {}, mid: {} }; f.run(TANK.swath, r);
  const L = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z), ux = (r.b.x - r.a.x) / L, uz = (r.b.z - r.a.z) / L, v = 34, drop = (h, side, l = TANK.litres) => createFootprint().set(r.a.x - ux * 37 - uz * side, r.a.z - uz * 37 + ux * side, h, ux * v, uz * v, 0, 0, l, TANK.swath / v);
  const d = (h, s) => f.wouldDouse(drop(h, s));
  check('a drop along the front works best low and in the middle', d(40, 0) > 0.35 && d(40, 0) > d(40, 25) * 1.5 && d(40, 0) > d(120, 0) * 1.3, [d(40, 0), d(40, 25), d(120, 0)].map((x) => x.toFixed(2)).join(' '));
  const foot = drop(40, 0); let sum = 0; for (let a = -80; a <= 260; a += 4) for (let b = -70; b <= 70; b += 4) sum += foot.depth(r.a.x + ux * a - uz * b, r.a.z + uz * a + ux * b) * 16;
  check('the water on the ground is the water in the tank', Math.abs(sum / TANK.litres - 1) < 0.12, `${sum.toFixed(0)} of ${TANK.litres} l`);
  check('one drop never ends it, three good ones do', d(40, 0) < 0.55, d(40, 0).toFixed(2));
  const tank = createTank(); let t = 0; tank.reset(0); for (; !tank.full && t < 100; t += DT) tank.fill(DT, true);
  check('the snorkel fills 2,500 l in about half a minute (the full 1,000 gal tank in 40-45 s)', t > 26 && t < 32 && 3785 / TANK.rate > 40 && 3785 / TANK.rate < 45, `${t.toFixed(1)} s`);
  check('water falls faster from low', fallTime(20) < fallTime(40) && fallTime(40) > 2.8 && fallTime(40) < 4);
  const w = createWinch({ y: 0, work: 7 }), timed = (up) => { let s = 0; w.reset(); for (; w.state !== 'in' && s < 200; s += DT) w.update(DT, true, up + HOIST.y); return s; }, a = timed(10), b = timed(20);
  check('the hoist: half a minute from 10 m, longer from higher up', a > 22 && a < 45 && b > a + 12, `${a.toFixed(0)} s, ${b.toFixed(0)} s`);
}

// ---- the places
if (!only) for (const id of IDS) for (let k = 0; k < 20; k++) {
  const m = buildMission(id, k ? day(k) : null), faults = [];
  for (const o of m.objectives) {
    if (o.type === 'fill' && !(world.isWater(o.x, o.z) && world.isWater(o.x + 70, o.z) && world.isWater(o.x - 70, o.z) && world.isWater(o.x, o.z + 70) && world.isWater(o.x, o.z - 70))) faults.push('fill not over open water');
    if (o.type === 'hoist' && Math.abs(H(o.x, o.z) - o.y) > 1.5 && !(o.y === 0 && world.isWater(o.x, o.z))) faults.push(`hoist ${H(o.x, o.z).toFixed(1)}`);
    if (o.type === 'board' || o.type === 'deliver') {
      let lo = 1e9, hi = -1e9, top = 0; for (let a = 0; a < 24; a++) for (const q of [0, 5, 10, 15]) { const x = o.x + Math.cos(a / 12 * Math.PI) * q, z = o.z + Math.sin(a / 12 * Math.PI) * q, y = H(x, z), s = world.getObstacleSpan(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); if (s.top > y + 0.5) top++; }
      if (hi - lo > 3.2 || top || Math.abs(H(o.x, o.z) - o.y) > 1.6) faults.push(`${o.label}: ${(hi - lo).toFixed(1)} m uneven, ${top} obstacles, ground ${H(o.x, o.z).toFixed(1)} for ${o.y}`);
    }
  }
  const s = m.start; if (s.alt - H(s.x, s.z) < 40) faults.push(`starts ${(s.alt - H(s.x, s.z)).toFixed(0)} m over the ground`);
  if (faults.length || k === 19) check(`${id}: level, free places and open water${k === 19 ? ' on 20 days' : ` (${day(k)})`}`, !faults.length, faults.join(' · '));
  if (faults.length) break;
}

// ---- the flights
for (const id of IDS) {
  if (only && only !== id) continue;
  const m = buildMission(id);
  const good = await flyMission(id, { world, pilot: heliPilot(world, { self: id === 'tr-orman-yangini' }), assist: true, secs: 700 });
  check(`${id}: a good pilot`, good.result.ok && good.result.stars >= 2 && good.result.time < 400 && m.limit > good.result.time * 1.3, brief(good));
  let won = 0; const times = [], why = [];
  for (let i = 0; i < 9; i++) {
    const r = await flyMission(id, { world, day: i ? day(i * 7) : null, pilot: heliPilot(world, { ...BEGINNER, seed: i + 1 }), assist: true, secs: 760 });
    if (r.result.ok) { won++; times.push(Math.round(r.result.time)); } else why.push(r.result.reason);
  }
  check(`${id}: beginners succeed two times out of three`, won >= 6, `${won} of 9 in ${Math.min(...times)}-${Math.max(...times)} s${why.length ? `; ${why.join(', ')}` : ''}`);
}
console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);

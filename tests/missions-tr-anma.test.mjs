// Commemorative and holiday flights (src/missions/tr/remember.js) and what they are made of (src/missions/systems/show/): the
// heart's shape, the objectives' rules, then every flight from "Başla" to the end card by the real flight models over the real
// ground (tests/tr-mission-flight.mjs), by a good pilot and by a beginner. One flight: node tests/missions-tr-anma.test.mjs kalp
import { heartLine, judge } from '../src/missions/systems/show/heart.js';
import { objectives } from '../src/missions/systems/show/objectives.js';
import { missing, trWorld, flyMission, brief, pathPilot, landPilot, liftOff, RUNWAYS } from './tr-mission-flight.mjs';

const only = process.argv[2];
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const part = (name, run) => (!only || name.includes(only) ? run() : null);

// ---- the heart -------------------------------------------------------------------------------------------------------
await part('kalp sekli', () => {
  const H = heartLine(), flat = (f) => H.pts.flatMap(f), of = (a) => judge(a, a.length / 2, H);
  const end = H.pts[H.pts.length - 1], P = H.pts;
  check('the line closes and is as wide as it is high, give or take', Math.hypot(P[0].x - end.x, P[0].y - end.y) < 1 && H.w / H.h > 1 && H.w / H.h < 1.3, `${Math.round(H.w)} × ${Math.round(H.h)} m, ${Math.round(H.len)} m long`);
  check('a perfect one is 100 %, whatever its size, place and direction', of(flat((p) => [p.x, p.y])).shape === 1 && of(flat((p) => [0.6 * (p.x * 0.8 - p.y * 0.6) + 900, 0.6 * (p.x * 0.6 + p.y * 0.8)])).shape > 0.999);
  const wobble = of(flat((p) => [p.x + 130 * Math.sin(p.s / 700), p.y + 130 * Math.cos(p.s / 500)]));
  check('130 m of swaying is still a fine heart', wobble.shape > 0.85, wobble.shape.toFixed(2));
  const r = H.len / 2 / Math.PI, circle = of(P.flatMap((p, i) => { const t = i / (P.length - 1) * 2 * Math.PI; return [-Math.sin(t) * r, -Math.cos(t) * r]; })), line = of(P.flatMap((p, i) => [i, 2 * i]));
  check('a circle is no heart, a straight line nothing at all', circle.shape < 0.65 && line.shape === 0 && line.close === 0, `${circle.shape.toFixed(2)}, ${line.shape}`);
});

// ---- the rules -------------------------------------------------------------------------------------------------------
await part('kurallar', () => {
  /** A straight flight past an objective at x = 0, z = 0: heading 0, `side` m right of it. */
  const fly = (o, { side = 0, y = 300, roll = 0, v = 150, from = 3000, back = false, t0 = 0 } = {}) => {
    const s = { t: t0, dt: 0.1, first: true, x: side, z: back ? -from : from, y, roll, gs: v, pitch: 0, onGround: false }, said = [];
    for (let i = 0; i < 2 * from / v * 10 && o.status === 'active'; i++) {
      s.px = s.x; s.py = s.y; s.pz = s.z; s.t += 0.1; s.z += (back ? 1 : -1) * v * 0.1; s.roll = typeof roll === 'function' ? roll(s) : roll;
      o.update(s); s.first = false;
      if (o.message) { said.push(o.message); o.message = null; }
    }
    return said;
  };
  const make = (type, d, score = {}, sys = {}) => { const o = new objectives[type]({ type, x: 0, z: 0, y: 50, hdg: 0, name: 'Anıt', ...d }, { score, sys }); o.start(); return o; };
  const band = { half: 150, hmin: 200, hmax: 400 };
  let o = make('pass', band); fly(o); check('pass: over the point, level: done', o.status === 'done');
  o = make('pass', band); fly(o, { back: true }); check('pass: the other way along the line counts too', o.status === 'done');
  for (const [why, how, word] of [['beside', { side: 400 }, 'solunda'], ['too high', { y: 600 }, 'Yüksekten'], ['too low', { y: 120 }, 'Alçaktan'], ['banked', { roll: 40 }, 'yatık']]) {
    o = make('pass', band); const said = fly(o, how); check(`pass: ${why}: no failure, a word, and it can be flown again`, o.status === 'active' && said.length === 1 && said[0].includes(word), said.join());
    fly(o); check(`pass: … and the second time is right (${why})`, o.status === 'done');
  }
  o = make('pass', { ...band, due: 40 }); let said = fly(o); check('pass on time: 20 s early is early', o.status === 'active' && said[0].startsWith('Erken'));
  o = make('pass', { ...band, due: 20 }); fly(o); check('pass on time: to the second', o.status === 'done' && Math.abs(o.time - 20) < 0.3 && o.progress === 'vaktinde', `${o.time} ${o.progress}`);
  o = make('pass', { ...band, due: 10 }); fly(o); check('pass on time: late still counts (the two minutes of silence)', o.status === 'done');
  o = make('pass', { ...band, guide: [{ x: 0, y: 300, z: 1500, r: 50 }] }); const first = o.target.z; said = fly(o, { side: 100 }); check('pass: its ring is a guide, missing it says nothing', o.status === 'done' && o.index === 1 && first === 1500 && o.target.z === 0 && !said.length, said.join());
  o = make('rock', { r: 1500, n: 2 }, { rock: 300 }); fly(o, { roll: (s) => 25 * Math.sin(s.t * 1.5) }); check('rock: twice left and right near the place', o.status === 'done' && o.points > 200, `${o.points}`);
  o = make('rock', { r: 1500, n: 2 }); said = fly(o); check('rock: flown past without it: a word, not a failure', o.status === 'active' && said.length === 2, said.join(' | '));
  o = make('rock', { r: 1500, n: 2 }); fly(o, { side: 4000, roll: (s) => 25 * Math.sin(s.t * 1.5) }); check('rock: far away does not count', o.status === 'active' && o.k === 0);
  o = make('depart', { climb: 200, t: 12 }); const s = { dt: 0.1, y: 300 }; let n = 0; while (o.status === 'active') { o.update(s); n++; } check('depart: over after its seconds without a climb', Math.abs(n - 120) < 2, `${n}`);
});

if (missing) { console.log(`SKIP missions-tr-anma flights: ${missing}`); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0); }
const { buildMission, useRunways } = await import('../src/missions/tr/catalog.js');
useRunways(RUNWAYS);
const { from, heading, end, onFinal } = await import('../src/missions/tr/geo.js');
const { clamp, KT } = await import('../src/missions/util.js');

// ---- the flights -----------------------------------------------------------------------------------------------------
const HANDS = { good: {}, beginner: { lag: 0.45, weave: 45 } };
const up = (p, y) => ({ x: p.x, z: p.z, y });
const tribute = (r) => r.result.ok && r.result.stars === 0 && r.result.score === 0;
const seen = (r) => `${brief(r)}${r.says.length > 1 ? ` · ${r.says.join(' / ')}` : ''}`;
/** Along points, then rocking the wings while the greeting asks for it. */
const greeter = (steer) => (f, inp, rt, t) => {
  steer(f, inp);
  const o = rt.objective;
  if (o && o.def.type === 'rock' && o.was) inp.roll = clamp((28 * Math.sign(Math.sin(t * 2.6)) - f.roll) * 0.03, -0.7, 0.7);
};
/** A helicopter's hands: heading, height and speed. */
const heliAlong = (P, { kt, lag = 0, weave = 0 }) => {
  let pitch = 0, roll = 0, time = 0, k = 1;
  return (f, inp) => {
    time += 1 / 60;
    const { x, z } = f.position;
    while (k < P.length - 1 && Math.hypot(P[k].x - x, P[k].z - z) < 500) k++;
    const b = P[k], want = heading({ x, z }, b) + (weave ? 6 * Math.sin(time / 5) : 0), turn = ((want - f.heading) % 360 + 540) % 360 - 180, g = lag ? 1 - Math.exp(-1 / 60 / lag) : 1;
    const wantPitch = clamp(-(kt - f.ias / KT) * 0.35 - 3, -14, 8), bank = clamp(turn * 1.2, -18, 18);
    pitch += (clamp((wantPitch - f.pitch) * 0.06 - f.angularVelocity.x * 0.5, -0.6, 0.6) - pitch) * g; roll += (clamp((bank - f.roll) * 0.03, -0.5, 0.5) - roll) * g;
    inp.pitch = pitch; inp.roll = roll; inp.yaw = 0;
    inp.throttle = clamp(inp.throttle + ((b.y - f.altitude) * 0.02 - f.verticalSpeed * 0.08) / 60, 0.2, 1);
  };
};
const world = trWorld({ fields: ['LTBA', 'LTBI', 'LTAF', 'LTBL', 'LTFH'] });

for (const [who, hands] of Object.entries(HANDS)) {
  const good = who === 'good';
  await part('tr-sehitler-abidesi', async () => {
    const m = buildMission('tr-sehitler-abidesi'), o = m.objectives[0], P = [up(m.start, 270), up(o, 270), up(from(o, o.hdg, 1500), 330), up(from(o, o.hdg, 9000), 1900)];
    const r = await flyMission(m.id, { world, pilot: pathPilot(P, { kt: 300, ...hands, up: 45 }), secs: 200 });
    check(`Şehitler Abidesi, ${who}`, tribute(r) && r.result.time < 120 && r.low.free > 90, seen(r));
  });
  await part('tr-bogaza-kalp', async () => {
    const m = buildMission('tr-bogaza-kalp'), rt = {}, H = heartLine(), d = m.objectives[0];
    const P = [up(m.start, d.y), ...H.pts.filter((p, i) => i % 8 === 0).map((p) => ({ x: d.x + p.x, z: d.z - p.y, y: d.y })), up({ x: d.x, z: d.z + H.h / 2 }, d.y)];
    const r = await flyMission(m.id, { world, pilot: pathPilot(P, { kt: 275, ...hands, look: 420, maxBank: 72 }), secs: 300 });
    const fig = r.rt.objectives[0];
    check(`Boğaz'a kalp, ${who}`, r.result.ok && r.result.stars >= (good ? 3 : 2) && fig.gates.length <= 16, `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  await part('tr-conkbayiri', async () => {
    const m = buildMission('tr-conkbayiri'), o = m.objectives[0], P = [up(m.start, 230), up(from(o, o.hdg + 180, 7000), 260), up(from(o, o.hdg + 180, 1500), 350), up(from(o, o.hdg, 6000), 420)];
    const r = await flyMission(m.id, { world, pilot: heliAlong(P, { kt: 150, ...hands }), secs: 420 });
    check(`Conkbayırı, ${who}`, tribute(r) && r.result.time < 345 && r.low.free > 40, seen(r));
  });
  await part('tr-anitkabir', async () => {
    const m = buildMission('tr-anitkabir'), o = m.objectives[0], g = o.guide[0], P = [up(m.start, 1240), up(g, 1240), up(o, 1240), up(from(o, o.hdg, 1500), 1300), up(from(o, o.hdg, 9000), 2600)];
    const r = await flyMission(m.id, { world, pilot: pathPilot(P, { kt: 300, ...hands, up: 45 }), secs: 240 });
    check(`Anıtkabir, ${who}`, tribute(r) && r.says.length < 2 && r.result.time < 150 && r.low.free > 150, seen(r));
  });
  await part('tr-10-kasim', async () => {
    const m = buildMission('tr-10-kasim'), o = m.objectives[0], P = [up(m.start, 1300), up(o, 1270), up(from(o, o.hdg, 20000), 1400)];
    const lazy = pathPilot(P, { kt: 270, ...hands }), left = [];
    const r = await flyMission(m.id, { world, pilot: (f, inp, rt, t) => {
      lazy(f, inp);
      if (good) { const d = Math.hypot(f.position.x - o.x, f.position.z - o.z), want = d / Math.max(3, o.due - t), v = f.groundSpeed; if (t < o.due - 3) inp.throttle = clamp(0.5 + (want - v) * 0.05, 0, 0.89); }
    }, secs: 240, watch: (f, rt, t) => { if (Math.abs(t - 1) < 0.01) left.push(rt.objective.progress); } });
    check(`10 Kasım, ${who}`, tribute(r) && (!good || Math.abs(r.rt.objectives[0].time - o.due) < 1.5), `${seen(r)} · over it at ${r.rt.objectives[0].time?.toFixed(1)} of ${o.due} s · at the start: ${left[0]}`);
  });
  await part('tr-eksik-adam', async () => {
    let worst = 0, start = 0, others = [];
    const r = await flyMission('tr-eksik-adam', { world, secs: 260, pilot: (f, inp, rt, t) => {
      const o = rt.objective, F = rt.systems.show.formation;
      if (o.def.type === 'place') { inp.pitch = good ? 0 : 0.5 * Math.sin(t * 0.7); inp.roll = good ? 0 : 0.6 * Math.sin(t * 0.5); if (t > 3) worst = Math.max(worst, F.gap); else start = Math.max(start, F.gap); inp.throttle = f.throttle; }
      else { inp.pitch = f.pitch < (good ? 78 : 62) ? 0.7 : clamp((70 - f.pitch) * 0.05, -0.3, 0.3); inp.roll = 0; inp.throttle = 1; others = rt.systems.air.crafts.map((c) => [c.id, Math.round(c.pos.y), Math.round(Math.hypot(c.pos.x - F.lead.pos.x, c.pos.z - F.lead.pos.z))]); }
    } });
    check(`Eksik adam, ${who}`, tribute(r) && worst < 25 && start < 12 && others.length === 3 && others.every(([, y, d]) => Math.abs(y - 640) < 25 && d < 90), `${seen(r)} · up to ${worst.toFixed(1)} m from the place (first seconds ${start.toFixed(1)}) · the others ${JSON.stringify(others)}`);
  });
  await part('tr-1914-yesilkoy', async () => {
    const m = buildMission('tr-1914-yesilkoy'), st = {}, G = m.objectives[1].gates, P = [up(m.route[0], 500), ...G, up(from(G[2], 125, 6000), G[2].y)];
    let steer = null;
    const r = await flyMission(m.id, { world, secs: 330, pilot: (f, inp) => { if (!liftOff(f, inp, st)) return; steer ||= pathPilot([{ x: f.position.x, z: f.position.z, y: f.altitude + 40 }, ...P], { kt: 300, ...hands, maxBank: 50 }); steer(f, inp); } });
    check(`1914 Yeşilköy, ${who}`, r.result.ok && r.result.stars >= (good ? 3 : 2), `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  await part('tr-1914-afyon', async () => {
    const m = buildMission('tr-1914-afyon'), G = [...m.objectives[0].gates, ...m.objectives[1].gates], P = [up(m.start, 1480), ...G, up(from(G[3], 105, 6000), 1850)];
    const r = await flyMission(m.id, { world, secs: 300, pilot: pathPilot(P, { kt: 340, ...hands, maxBank: 65 }) });
    check(`1914 Afyon, ${who}`, r.result.ok && r.result.stars >= (good ? 3 : 2) && r.low.free > 80, `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  await part('tr-1914-toros', async () => {
    const m = buildMission('tr-1914-toros'), G = m.objectives[1].gates, P = [up(m.start, 2500), up(m.route[0], 3560), ...G, up(from(G[1], m.start.hdg, 9000), 3300)];
    const r = await flyMission(m.id, { world, secs: 360, pilot: pathPilot(P, { kt: 320, ...hands, up: 40 }) });
    check(`1914 Toroslar, ${who}`, r.result.ok && r.result.stars >= (good ? 3 : 2) && r.low.free > 300, `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  await part('tr-zafer-yolu', async () => {
    const m = buildMission('tr-zafer-yolu'), G = m.objectives[0].gates, Z = m.objectives[1], P = [up(m.start, 2070), ...G, up(Z, 1430), up(from(Z, 324, 9000), 1500)];
    const r = await flyMission(m.id, { world, secs: 360, pilot: greeter(pathPilot(P, { kt: 430, ...hands, look: 1400, up: 40, down: 40 })) });
    check(`Zafer Yolu, ${who}`, r.result.ok && r.result.stars >= (good ? 3 : 2) && r.low.free > 60, `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  for (const [id, name, e] of [['tr-1914-eskisehir', '1914 Eskişehir', 'LTBI 08'], ['tr-1914-adana', '1914 Adana', 'LTAF 05']]) await part(id, async () => {
    const r = await flyMission(id, { world, secs: 330, pilot: landPilot(end(e), { lag: hands.lag }) });
    check(`${name}, ${who}`, r.result.ok && r.result.stars >= (good ? 2 : 1), `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  for (const [id, name, e, dist] of [['tr-9-eylul', '9 Eylül', 'LTBL 35', 7500], ['tr-19-mayis', '19 Mayıs', 'LTFH 13', 8000]]) await part(id, async () => {
    const m = buildMission(id), o = m.objectives[0], F = onFinal(e, dist), way = from(o, m.start.hdg, 900), E = end(e);
    const steer = greeter(pathPilot([up(m.start, m.start.alt), up(way, m.start.alt), ...m.route.map((q) => up(q, q.alt)), up(E, E.elevation + 60)], { kt: 260, ...hands, maxBank: 45 })), land = landPilot(E, { lag: hands.lag });
    let final = false;
    const r = await flyMission(id, { world, secs: 420, pilot: (f, inp, rt, t) => {
      final ||= rt.objective?.def.type === 'land' && Math.hypot(f.position.x - F.x, f.position.z - F.z) < 1500;
      (final ? land : steer)(f, inp, rt, t);
    } });
    check(`${name}, ${who}`, r.result.ok && r.result.stars >= (good ? 2 : 1), `${seen(r)} · ${JSON.stringify(r.rows)}`);
  });
  await part('tr-sarikamis', async () => {
    const m = buildMission('tr-sarikamis'), o = m.objectives[0], P = [up(m.start, 3150), up(o, 3300), up(from(o, o.hdg, 8000), 3500)];
    const r = await flyMission(m.id, { world, pilot: heliAlong(P, { kt: 118, ...hands }), secs: 420 });
    check(`Sarıkamış, ${who}`, tribute(r) && r.result.time < 330 && r.low.free > 40, seen(r));
  });
}

console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);

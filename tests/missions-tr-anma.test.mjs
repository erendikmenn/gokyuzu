// Commemorative and holiday flights (src/missions/tr/remember.js) and what they are made of (src/missions/systems/show/): the
// heart's shape, the objectives' rules, then every flight from "Başla" to the end card by the real flight models over the real
// ground (tests/tr-mission-flight.mjs), by a good pilot and by a beginner. One flight: node tests/missions-tr-anma.test.mjs kalp
import { heartLine, judge } from '../src/missions/systems/show/heart.js';
import { objectives } from '../src/missions/systems/show/objectives.js';
import { smokeLight } from '../src/missions/systems/show/index.js';
import { Group, Mesh } from 'three';
import { createPilots } from './tr-anma-pilots.mjs';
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
  const light = smokeLight([2.1, 1.7, 1.2], [0.3, 0.34, 0.4]);
  check('its smoke is bright in daylight (environment-atmosphere.js keeps the light as [r, g, b])', light.length === 3 && light.every((v) => v > 0.6 && v <= 1.25), light.map((v) => v.toFixed(2)).join());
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
  for (const [why, how, word] of [['beside', { side: 400 }, 'sağından'], ['too high', { y: 600 }, 'Yüksekten'], ['too low', { y: 120 }, 'Alçaktan'], ['banked', { roll: 40 }, 'yatık']]) {
    o = make('pass', band); const said = fly(o, how); check(`pass: ${why}: no failure, a word, and it can be flown again`, o.status === 'active' && said.length === 1 && said[0].includes(word), said.join());
    fly(o); check(`pass: … and the second time is right (${why})`, o.status === 'done');
  }
  for (const [rotor, how, after] of [[false, 'kanatları düzelt', 'Kanatlar yatıktı'], [true, 'yatışı azalt', 'Yatık geçtin']]) {
    o = make('pass', { ...band, rotor }); let on = ''; const said = fly(o, { roll: (s) => { if (s.z > 200 && s.z < 1200) on = o.progress; return 40; } });
    check(`pass, banked: ${rotor ? 'a helicopter has no wings to level' : 'what to do, not what it is'}`, on === how && said[0].startsWith(after), `${on} · ${said.join()}`);
  }
  o = make('pass', { ...band, due: 40 }); let said = fly(o); check('pass on time: 20 s early is early', o.status === 'active' && said[0].startsWith('Erken'));
  o = make('pass', { ...band, due: 20 }); fly(o); check('pass on time: to the second', o.status === 'done' && Math.abs(o.time - 20) < 0.3 && o.progress === 'vaktinde', `${o.time} ${o.progress}`);
  o = make('pass', { ...band, due: 10 }); fly(o); check('pass on time: late still counts (the two minutes of silence)', o.status === 'done');
  o = make('pass', { ...band, guide: [{ x: 0, y: 300, z: 1500, r: 50 }] }); const first = o.target.z; said = fly(o, { side: 100 }); check('pass: its ring is a guide, missing it says nothing', o.status === 'done' && o.index === 1 && first === 1500 && o.target.z === 0 && !said.length, said.join());
  o = make('pass', { ...band, guide: [{ x: -4000, y: 300, z: 6000, r: 300 }, { x: 0, y: 300, z: 6000, r: 300 }] });
  check('pass: a ring before the turn faces the way there, the one in the turn half way round', Math.abs(o.gates[0].nx - 1) < 1e-9 && Math.abs(o.gates[1].nx - 0.555) < 0.01 && Math.abs(o.gates[1].nz + 0.832) < 0.01, JSON.stringify(o.gates.map((g) => [g.nx, g.nz])));
  o = make('pass', band); said = fly(o, { side: 7000, from: 20000 }); check('pass: who flies on and away hears once to turn round', o.status === 'active' && said.length === 1 && said[0] === 'Anıt arkanda kaldı. Geniş dön, oku izle', said.join(' | '));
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
{
  const { MISSIONS } = await import('../src/missions/tr/remember.js');
  check('no flares on any commemorative flight, scored or not', MISSIONS.length === 15 && MISSIONS.every((m) => buildMission(m.id).noFlares));
  const built = MISSIONS.map((m) => buildMission(m.id)), long = built.map((m) => m.short || m.title).filter((t) => t.length > 22);
  check('the name on the strip fits (22 letters)', !long.length, long.join());
  check('a number and its unit stay on one line', built.every((m) => !/\d km/.test(m.brief)) && built.some((m) => /\d\u00a0km/.test(m.brief)));
}
const HANDS = { good: {}, beginner: { lag: 0.9, weave: 220, drift: 40, land: { lag: 0.7, off: -4, weave: 40, feet: false } } };   // (very late, coarse, far off the line and off the speed)
const PILOTS = createPilots({ pathPilot, landPilot, liftOff, from, end, onFinal, heading, clamp, KT, heartLine });
const world = trWorld({ fields: ['LTBA', 'LTBI', 'LTAF', 'LTBL', 'LTFH'] });
const seen = (r) => `${brief(r)}${r.says.length > 1 ? ` · ${r.says.join(' / ')}` : ''}${r.result.score ? ` · ${JSON.stringify(r.rows)}` : ''}`;

for (const [who, hands] of Object.entries(HANDS)) {
  const good = who === 'good';
  /** One flight; `also(r, m)` → [what else must hold, what to say about it]. */
  const RINGS = /1914-(yesil|afyon|toros)|zafer/;   // (three stars there are for a practised hand; a landing's come from the game's landing card, and the assisted flight lands well for everyone)
  const flight = (id, secs, also = () => [true, ''], watch = null) => part(id, async () => {
    const m = buildMission(id), fly = PILOTS[id](m, hands); let red = 0;
    const r = await flyMission(id, { world, secs, pilot: (f, inp, rt, t) => { fly(f, inp, rt, t); const w = f.warnings; if (f.stalled || w.stall || w.overspeed || w.pullUp || w.lowRotor) red += 1 / 60; }, watch });
    const [ok, say] = also(r, m);
    // a tribute ends well for everyone, without points; a holiday's flight: three stars for good hands, at least one for late ones
    const end = m.tribute ? r.result.ok && r.result.stars === 0 && r.result.score === 0 : r.result.ok && r.result.stars >= (good ? 3 : 1) && (good || !RINGS.test(id) || r.result.stars < 3);
    // (and quietly: no red word on the screen and no rotor horn in a tribute, not for a moment, whoever flies)
    check(`${id}, ${who}`, end && ok && r.plan.livery === m.livery && (!m.tribute || !red) && !r.says.some((t) => t.includes('arkanda kaldı')), `${seen(r)}${say ? ` · ${say}` : ''}${red ? ` · a warning for ${red.toFixed(1)} s` : ''}`);
  });
  const clear = (secs, free) => (r) => [r.result.time < secs && r.low.free > free, ''];
  await flight('tr-sehitler-abidesi', 200, clear(120, 90));
  await flight('tr-bogaza-kalp', 300, (r) => [r.rt.objectives[0].gates.length <= 16, '']);
  await flight('tr-conkbayiri', 420, clear(345, 40));
  await flight('tr-anitkabir', 240, (r) => [r.result.time < 150 && r.low.free > 150 && r.says.length < 2, '']);
  // (09.05: the flag of Anıtkabir goes down to half-mast, on the model that is there and on one that arrives later)
  const site = new Group(), model = (n) => { const g = new Group(), c = new Mesh(); c.name = `${n}_cloth`; g.add(c, Object.assign(new Mesh(), { name: `${n}_platinum` })); site.add(g); return g.children; };
  const near = model('anitkabir'), flags = []; let late = null; world.things = { landmark_anitkabir: site };
  await flight('tr-10-kasim', 240, (r, m) => {
    const o = m.objectives[0], at = r.rt.objectives[0].time, due = flags.find(([t]) => t > o.due - 0.1), end = flags.at(-1);
    return [(!good || Math.abs(at - o.due) < 1.5) && due[1] === 0 && end[1] === -11.5 && end[2] === -11.5 && end[3] === 0, `beside it at ${at?.toFixed(1)} of ${o.due} s · flag ${due[1]} → ${end[1]} m`];
  }, (f, rt, t) => { late ||= t > 86 ? model('anitkabir_lod1') : null; flags.push([t, near[0].position.y, late ? late[0].position.y : 0, near[1].position.y]); });
  world.things = null;
  let worst = 0, others = [];
  await flight('tr-eksik-adam', 260, () => [worst < 25 && others.length === 3 && others.every(([, y, d]) => Math.abs(y - 640) < 25 && d < 90), `up to ${worst.toFixed(1)} m from the place · the others ${JSON.stringify(others)}`], (f, rt) => {
    const F = rt.systems.show.formation;
    if (rt.objective?.def.type === 'place') worst = Math.max(worst, F.gap);
    else others = rt.systems.air.crafts.map((c) => [c.id, Math.round(c.pos.y), Math.round(Math.hypot(c.pos.x - F.lead.pos.x, c.pos.z - F.lead.pos.z))]);
  });
  await flight('tr-1914-yesilkoy', 330);
  await flight('tr-1914-eskisehir', 330);
  await flight('tr-1914-afyon', 300, clear(250, 80));
  await flight('tr-1914-toros', 360, clear(320, 300));
  await flight('tr-1914-adana', 330);
  await flight('tr-zafer-yolu', 360, clear(320, 60));
  // … and by somebody who never touches the lever: the clock still leaves a minute (not over the Toros: that climb needs the lever)
  if (good) for (const id of ['tr-1914-afyon', 'tr-zafer-yolu']) await part(id, async () => {
    const m = buildMission(id), fly = PILOTS[id](m, hands); let lever = null;
    const r = await flyMission(id, { world, secs: m.limit + 20, pilot: (f, inp, rt, t) => { lever ??= f.throttle; fly(f, inp, rt, t); inp.throttle = lever; } });
    check(`${id}, the lever left alone`, r.result.ok && r.result.stars >= 2 && r.result.time < m.limit - 60, `${seen(r)} · of ${m.limit} s`);
  });
  await flight('tr-9-eylul', 420);
  await flight('tr-19-mayis', 420);
  await flight('tr-sarikamis', 420, clear(330, 40));
}

// who flies on past Anıtkabir without turning is told once to come round again; who turns never hears it (`flight` above)
await part('tr-anitkabir, nobody at the controls', async () => {
  const r = await flyMission('tr-anitkabir', { world, secs: 300, pilot: () => {} }), told = r.says.filter((t) => t.includes('arkanda kaldı'));
  check('tr-anitkabir, nobody at the controls: told once to turn round', told.length === 1, r.says.join(' / '));
});

// nobody at the controls earns more than one star, whatever the assisted flight does by itself …
{
  const { MISSIONS } = await import('../src/missions/tr/remember.js');
  for (const { id } of MISSIONS) await part(`${id}, nobody at the controls`, async () => {
    const m = buildMission(id); if (m.tribute) return;
    const r = await flyMission(id, { world, secs: m.limit + 20, pilot: () => {} });
    check(`${id}, nobody at the controls`, !r.result.ok || r.result.stars <= 1, brief(r));
  });
  // … and the two landings of 1914 are the pilot's: he turns to the runway, soon or late, and lowers the wheels, or asks for help; both find this runway and not a neighbour's
  for (const [id, name] of [['tr-1914-eskisehir', 'LTBI 08'], ['tr-1914-adana', 'LTAF 05']]) for (const [who, turn, key] of [['a turn, then the wheels', 3, 'gear'], ['a late turn, then the wheels', 30, 'gear'], ['the wheels, then a turn', 12, 'first'], ['the button alone', Infinity, 'button']]) await part(`${id}, ${who}`, async () => {
    const e = end(name); let done = false;
    const r = await flyMission(id, { world, secs: 330, pilot: (f, inp, rt, t) => {
      const off = ((Math.atan2(e.x - f.position.x, f.position.z - e.z) * 180 / Math.PI - f.heading + 540) % 360) - 180; inp.pitch = inp.roll = 0;
      if (!done && (key === 'gear' ? t > turn && Math.abs(off) < 8 : t > 5)) { done = true; if (key === 'button') f.assist.requestApproach(); else f.command('gear'); }
      if (t > turn && !f.assist.app && !f.onGround) inp.roll = clamp((clamp(off * 1.5, -28, 28) - f.roll) * 0.03, -0.5, 0.5);
    } });
    check(`${id}, ${who}`, r.result.ok && r.result.stars >= 2 && r.result.time < 200, brief(r));
  });
}

// the heart stands over the strait, as the pilot flies it and as the card shows it (from above and behind: 1,100 m up, 66° down)
await part('kalp denizde', () => {
  const o = new objectives.figure(buildMission('tr-bogaza-kalp').objectives[0], { score: {}, sys: {} }), T = world.terrain; let dry = 0;
  for (let i = 0; i < o.pts.length; i += 8) for (const back of [0, 490]) for (let a = 0; a < 360; a += 45) {
    const p = from({ x: o.pts[i].x + o.ax.dx * back, z: o.pts[i].z + o.ax.dz * back }, a, 550); if (!T.isWater(p.x, p.z)) dry++;
  }
  check('the heart lies over water, half a kilometre from every shore', dry === 0, `${dry} points on land`);
});

// who leaves the heart at its beginning is sent back to the tip once, draws nothing on the way there, and may then draw it whole
await part('kalp uzakta', () => {
  const m = buildMission('tr-bogaza-kalp'), KT = 0.514444, D = Math.PI / 180;
  const draw = (away) => {
    const o = new objectives.figure(m.objectives[0], { sys: { show: {} }, score: m.score }), tip = o.pts[0], v = 240 * KT, s = { dt: 1 / 30, x: m.start.x, z: m.start.z, y: o.def.y, hdg: m.start.hdg }; let off = null, sent = 0, again = null, t = 0;
    const turn = (h) => { const d = ((h - s.hdg) % 360 + 540) % 360 - 180, most = v / 1250 / D * 1.3 * s.dt; s.hdg += Math.max(-most, Math.min(most, d)); }, to = (p) => Math.atan2(p.x - s.x, -(p.z - s.z)) / D;
    o.start();
    for (; t < m.limit && o.status === 'active'; t += s.dt) {
      if (away && off === null && o.i >= 60) off = s.hdg + away;
      turn(off !== null && !sent ? off : !o.drawing ? to(tip) : to(o.pts[Math.min(o.pts.length - 1, o.i + 12)]));
      s.x += Math.sin(s.hdg * D) * v * s.dt; s.z -= Math.cos(s.hdg * D) * v * s.dt; o.update(s);
      if (/uzaklaştın/.test(o.message || '')) sent++; o.message = null;
      if (sent && o.drawing && again === null) again = Math.hypot(s.x - tip.x, s.z - tip.z);
    }
    return { o, sent, again, like: o.shape ? o.shape.shape : 0 };
  };
  // who passes the tip far to the side at the start and follows the rings from the second one on
  const wide = (side) => {
    const o = new objectives.figure(m.objectives[0], { sys: { show: {} }, score: m.score }), tip = o.pts[0], v = 240 * KT, s = { dt: 1 / 30, x: m.start.x, z: m.start.z, y: o.def.y, hdg: m.start.hdg }, h = m.start.hdg * D, a = { x: tip.x + Math.cos(h) * side, z: tip.z + Math.sin(h) * side }; let k = 0;
    o.start();
    for (let t = 0; t < m.limit && o.status === 'active'; t += s.dt) {
      const g = k ? o.gates[k] : a, d = ((Math.atan2(g.x - s.x, -(g.z - s.z)) / D - s.hdg) % 360 + 540) % 360 - 180, most = v / 1250 / D * 1.3 * s.dt; if (Math.hypot(g.x - s.x, g.z - s.z) < (k ? 180 : 120) && k < o.gates.length - 1) k++;
      s.hdg += Math.max(-most, Math.min(most, d)); s.x += Math.sin(s.hdg * D) * v * s.dt; s.z -= Math.cos(s.hdg * D) * v * s.dt; o.update(s);
    }
    return o;
  };
  const whole = draw(0), back = [90, -90].map(draw), late = [1200, -1200].map(wide);
  check('drawn in one go it is a heart', whole.o.status === 'done' && whole.sent === 0 && whole.o.points > 950, `${whole.o.points} points`);
  check('sent back to the tip once, no smoke on the way, and the second heart counts', back.every((b) => b.o.status === 'done' && b.sent === 1 && b.again < 700 && b.like > 0.6 && b.o.points > 650),
    back.map((b) => `told ${b.sent} times, draws again ${Math.round(b.again)} m from the tip, ${Math.round(b.like * 100)} %, ${b.o.points} points`).join('; '));
  check('past the tip 1.2 km to the side, then along the rings: it still counts', late.every((o) => o.status === 'done' && o.points > 550), late.map((o) => `${o.status}, ${o.points} points`).join('; '));
});

// the heart is steep for a first try: a pad's soft middle, a late hand, and one who never banks past 35° all bring it to an end
await part('tr-bogaza-kalp', async () => {
  const id = 'tr-bogaza-kalp', soft = (v) => Math.sign(v) * (0.35 * Math.abs(v) + 0.65 * Math.abs(v) ** 3);   // (src/flight/input.js)
  for (const [who, hands, pad, least] of [['a practised hand', {}, false, 3], ['a pad', {}, true, 3], ['a pad, late and coarse', { lag: 0.7, weave: 150, drift: 30, maxBank: 58 }, true, 1], ['35° of bank and no more', { maxBank: 35 }, false, 1]]) {
    const fly = PILOTS[id](buildMission(id), hands);
    let gap = 0;   // m from the aircraft to the last smoke while it draws
    const r = await flyMission(id, { world, secs: 430, pilot: (f, inp, rt, t) => {
      fly(f, inp, rt, t);
      const o = rt.objectives[0], q = o.env.sys.show.trail, k = 12 * (q.count - 1), a = q.mesh.geometry.attributes.position.array, m = q.mesh.position;
      if (q.count && o.status === 'active' && o.drawing) gap = Math.hypot(f.position.x - m.x - (a[k] + a[k + 3]) / 2, f.position.z - m.z - (a[k + 2] + a[k + 5]) / 2);
      if (pad) { inp.pitch = soft(inp.pitch); inp.roll = soft(inp.roll); }
    } });
    check(`${id}, ${who}: brought to an end, the smoke all the way`, r.result.ok && r.result.stars >= least && gap < 80, `${gap.toFixed(0)} m · ${seen(r)}`);
  }
});

console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);

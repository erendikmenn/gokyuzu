// Scenery, routes and landings on the Türkiye map (src/missions/tr/routes.js), each flown from "Başla" to the result card by
// the real flight models over the real ground (tests/tr-mission-flight.mjs): by a good pilot, by a beginner (late hands,
// swaying), in every variation that changes the way. One mission: node tests/missions-tr-rota.test.mjs kopru
import { createObjective } from '../src/missions/objectives.js';
import { missing, trWorld, flyMission, brief, pathPilot, smoothWay, landPilot, liftOff, ENDS, RUNWAYS } from './tr-mission-flight.mjs';

if (missing) { console.log(`SKIP missions-tr-rota: ${missing}`); process.exit(0); }
const { missionById, buildMission, BRIDGES, useRunways } = await import('../src/missions/tr/catalog.js');
const { SUMMITS } = await import('../src/missions/tr/geo.js');
const { dirOf } = await import('../src/missions/util.js');

useRunways(RUNWAYS);
const only = process.argv[2];
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const part = (name, run) => (!only || name.includes(only) ? run() : null);
const beyond = (p, hdg, d, y) => { const { dx, dz } = dirOf(hdg); return { x: p.x + dx * d, z: p.z + dz * d, y }; };
const HANDS = { good: {}, beginner: { lag: 0.7, weave: 150, drift: 30 } };   // (late, coarse, off the line and off the speed)
const LATE = { lag: 0.4, off: -2, weave: 22, feet: false };   // … on an approach
const STARS = { good: (n) => n === 3, beginner: (n) => n === 1 || n === 2 };   // three stars are for a good flight, a beginner gets through with one or two

// 36 · under the 1915 Çanakkale bridge, both ways, over the landmark's own towers and deck
await part('kopru', async () => {
  const world = trWorld({ landmarks: ['canakkale1915'] }), b = BRIDGES.canakkale1915, ax = dirOf(b.axis), span = {};
  let low = Infinity, tower = 0;
  for (let u = -b.half + 40; u <= b.half - 40; u += 5) low = Math.min(low, world.getObstacleSpan(b.x + ax.dx * u, b.z + ax.dz * u, span).bottom);
  for (const side of [-1, 1]) for (let u = b.half - 60; u <= b.half + 60; u += 2) if (world.getObstacleSpan(b.x + ax.dx * u * side, b.z + ax.dz * u * side, span).bottom === -Infinity) tower = Math.max(tower, side * u);
  check('1915 Köprüsü: the towers stand where the objective has them, the deck leaves the air it promises', Math.abs(tower - b.half) < 40 && low > b.clear - 1 && low < b.clear + 8, `underside from ${low.toFixed(1)} m, tower at ${tower} m`);
  for (const south of [true, false]) for (const [who, hands] of Object.entries(HANDS)) {
    const m = buildMission('tr-1915-kopru'), hdg = b.axis + (south ? 90 : -90);
    const P = [beyond(b, hdg, -7000, 45), beyond(b, hdg, -2500, 38), beyond(b, hdg, 700, 38), beyond(b, hdg, 1500, 200), beyond(b, hdg, 9000, 1500)];
    const r = await flyMission('tr-1915-kopru', { world, params: { south }, pilot: pathPilot(P, { kt: 300, ...hands, weave: hands.weave ? 60 : 0, up: 60 }), secs: 200 });
    check(`1915 Köprüsü, ${south ? 'southbound' : 'northbound'}, ${who}`, r.result.ok && STARS[who](r.result.stars) && r.low.free > 10 && m.limit > r.result.time * 1.5, brief(r));
  }
  // far beside both frames, still between the towers: the points are gone, the mission is not
  const hdg = b.axis + 90, side = (d, y) => beyond(beyond(b, hdg, d, y), b.axis, 700, y);
  const r = await flyMission('tr-1915-kopru', { world, params: { south: true }, pilot: pathPilot([beyond(b, hdg, -7000, 45), side(-4200, 40), side(700, 40), side(1500, 200), side(9000, 1500)], { kt: 300, up: 60 }), secs: 200 });
  check('1915 Köprüsü: 700 m beside the frames, but under the deck: finished, one star', r.result.ok && r.result.stars === 1, brief(r));
});

/** The ground under a gate: a square frame or a ring, with its tolerance, 100 m to both sides of its plane. */
const under = (world, g, w, hdg) => { const { dx, dz } = dirOf(hdg); let top = -1e9; for (let u = -w; u <= w; u += 20) for (let a = -100; a <= 100; a += 50) top = Math.max(top, world.getObstacleHeight(g.x - dz * u + dx * a, g.z + dx * u + dz * a), world.getGroundHeight(g.x - dz * u + dx * a, g.z + dx * u + dz * a)); return top; };
const headingTo = (a, b) => (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180 / Math.PI + 360) % 360;
const end = (name) => ENDS.find((e) => e.name === name);

// 34 · Iğdır to the ring over the summit of Ağrı, from both runway ends
await part('agri', async () => {
  const world = trWorld({ fields: ['LTCT'] }), a = SUMMITS.agri;
  let top = 0; for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) top = Math.max(top, world.getGroundHeight(a.x + i * 30, a.z + j * 30));
  const ring = buildMission('tr-agri').objectives[0].gates[0];
  check('Ağrı: the summit is where the ground has it, the ring stands clear above it', Math.abs(top - a.y) < 6 && ring.y - ring.r - top > 60, `ground ${top.toFixed(0)} m, the ring from ${ring.y - ring.r} m`);
  for (const rw of ['12', '30']) for (const [who, hands] of Object.entries(HANDS)) {
    const e = end(`LTCT ${rw}`), st = {}, m = buildMission('tr-agri');
    const out = beyond(e, e.course * 180 / Math.PI, rw === '30' ? 3500 : 7000, 1500), P = [{ x: e.x, z: e.z, y: 950 }, out];
    if (rw === '30') P.push({ x: out.x - 500, z: out.z + 3500, y: 1900 }, { x: out.x + 5000, z: out.z + 6500, y: 2700 });   // (left, as the card says)
    P.push({ x: a.x + (P.at(-1).x - a.x) * 0.25, z: a.z + (P.at(-1).z - a.z) * 0.25, y: ring.y }, { x: a.x, z: a.z, y: ring.y }, { x: a.x + (a.x - P.at(-1).x) * 0.5, z: a.z + (a.z - P.at(-1).z) * 0.5, y: ring.y });
    const steer = pathPilot(P, { kt: who === 'good' ? 480 : 380, ab: true, up: who === 'good' ? 90 : 55, look: 1500, ...hands });
    const r = await flyMission('tr-agri', { world, params: { rw }, secs: 500, pilot: (f, inp) => { if (liftOff(f, inp, st)) steer(f, inp); } });
    check(`Ağrı from runway ${rw}, ${who}`, r.result.ok && STARS[who](r.result.stars) && !r.says.some((t) => /Sınıra/.test(t)) && r.low.free > 60 && m.limit > r.result.time * 1.4, brief(r));
  }
});

// 32 · Nemrut at sunrise: from Adıyaman round to the east, past the statues of the terrace, half round the summit, both ways
await part('nemrut', async () => {
  const world = trWorld({ fields: ['LTCP'] }), n = SUMMITS.nemrut, gods = { x: 866914.5, z: 274137.8 };   // (data/tr/city-scenes.json)
  let top = 0; for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) top = Math.max(top, world.getGroundHeight(n.x + i * 30, n.z + j * 30));
  check('Nemrut: the summit is where the ground has it', Math.abs(top - n.y) < 6, `ground ${top.toFixed(0)} m`);
  { // the half round without the way there: on the circle, just inside of where it counts as reached, and well inside; at the height the briefing asks for
    const m = buildMission('tr-nemrut'), d = m.objectives[1], V = 250 * 0.514444, go = (rad) => {
      const o = createObjective(d, { score: m.score, ends: [], cat: 'fighter' }), s = { dt: 0.1, onGround: false, y: (d.ymin + d.ymax) / 2, x: 0, z: 0 }, side = d.dir === 'left' ? -1 : 1; let a = 0, r = d.rmin; o.start();
      for (let t = 0; t < 900 && o.status === 'active'; t += s.dt) { const out = Math.min(rad - r, V * 0.9 * s.dt); r += out; a += side * V * (out ? 0.43 : 1) * s.dt / r; s.x = d.x + Math.sin(a) * r; s.z = d.z - Math.cos(a) * r; o.update(s); }
      return o; };
    const [on, by, in_] = [d.rIdeal, d.rIdeal - d.rTol / 4 - 10, d.rIdeal - d.rTol * 0.9].map(go), near = go(d.rIdeal - d.rTol / 4 + 10);
    check('Nemrut: who turns a little inside the circle loses for the radius alone, and by how much he was off', [on, by, in_, near].every((o) => o.status === 'done' && o.parts[1][2] === 200) && Math.abs(by.points - near.points) < 30 && in_.points < by.points && !/(10000|32808)/.test(JSON.stringify([by.parts, in_.parts])), [on, near, by, in_].map((o) => `${o.points}: ${o.parts[0][1]}, ${o.parts[1][1]}`).join(' | '));
  }
  const [wide, ring] = buildMission('tr-nemrut').objectives[0].gates, hdg = headingTo({ x: ring.from[0], z: ring.from[1] }, ring), d = dirOf(hdg);
  const rim = [wide, ring].map((g) => Math.round(g.y - g.r - under(world, g, g.r, headingTo({ x: g.from[0], z: g.from[1] }, g))));
  let way = Infinity; for (let s = -3000; s <= 3000; s += 25) way = Math.min(way, ring.y - under(world, beyond(ring, hdg, s), 60, hdg));
  check('Nemrut: the rings stand clear of the ground, and so does the straight way through the second and over the summit', Math.min(...rim) > 60 && way > 90, `${rim.join(' ')} m under the rims, ${Math.round(way)} m under the way`);
  const ahead = (gods.x - ring.x) * d.dx + (gods.z - ring.z) * d.dz, left = (gods.x - ring.x) * d.dz - (gods.z - ring.z) * d.dx, face = Math.abs(((hdg + 180 - 72) % 360 + 540) % 360 - 180);
  check('Nemrut: from the second ring the statues are close ahead, to the left, and seen from the front', ahead > 250 && ahead < 450 && left > 60 && left < 130 && face < 45, `${Math.round(ahead)} m ahead, ${Math.round(left)} m to the left, ${Math.round(face)}° off their face`);
  const e = end('LTCP 04'), out = [{ x: e.x, z: e.z, y: 680 }, beyond(e, e.course * 180 / Math.PI, 6000, 1100)], line = (P) => smoothWay(P).map((q) => ({ ...q, kt: q.y > 2500 ? 240 : 270 })), flies = { kt: 270, ab: true, up: 40, look: 1500, hold: 0.6 };
  for (const dir of ['left', 'right']) for (const [who, hands] of Object.entries(HANDS)) {
    const st = {}, m = missionById('tr-nemrut').build({ dir, az: 62 }), steer = pathPilot(line([...out, ...m.route.map((q) => ({ x: q.x, z: q.z, y: q.alt }))]), { ...flies, ...hands });
    const r = await flyMission('tr-nemrut', { world, params: { dir }, secs: 700, pilot: (f, inp) => { if (liftOff(f, inp, st)) steer(f, inp); } });
    check(`Nemrut, ${dir}, ${who}`, r.result.ok && r.result.stars < 3 &&   // (the third star asks for more than this pilot has: tools/missions/ flies for it)
      r.low.free > 60 && m.limit > r.result.time * 1.4, brief(r));
  }
  // through both rings and on at their height, too low for the circle to begin: the message line says so
  const st = {}, m = buildMission('tr-nemrut'), steer = pathPilot(line([...out, ...m.route.slice(0, 4).map((q) => ({ x: q.x, z: q.z, y: Math.min(q.alt, 2250) })), beyond(n, hdg, 9000, 2230)]), flies);
  const r = await flyMission('tr-nemrut', { world, secs: 370, pilot: (f, inp) => { if (liftOff(f, inp, st)) steer(f, inp); } });
  check('Nemrut: too low for the circle, and the player is told', r.says.some((t) => /Tur 7\.500 ft'in üstünde başlar/.test(t)) && !r.says.some((t) => /Tur başladı/.test(t)), r.says.join(' | '));
});

// 35 · down and up the Çakıt valley
await part('toros', async () => {
  const world = trWorld();
  for (const up of [false, true]) {
    const params = { up }, plan = (await flyMission('tr-toros', { world, params, secs: 0, pilot() {} })).plan.mission, o = plan.objectives[0], free = o.gates.map((g) => Math.round(g.y - g.hh - 30 - under(world, g, g.hw + 30, headingTo({ x: g.from[0], z: g.from[1] }, g))));
    check(`Toros, ${up ? 'up' : 'down'}: every gate stands clear of the slopes`, Math.min(...free) >= 25, `${free.join(' ')} m under the frames`);
    const legs = [{ x: plan.start.x, z: plan.start.z, y: plan.start.alt }, ...o.gates].slice(0, -1).map((a, i) => { const b = o.gates[i], hdg = headingTo(a, b), L = Math.hypot(b.x - a.x, b.z - a.z); let w = Infinity; for (let s = 0; s <= L; s += 50) { const q = beyond(a, hdg, s); w = Math.min(w, a.y + (b.y - a.y) * s / L - under(world, q, 400, hdg)); } return Math.round(w); });
    check(`Toros, ${up ? 'up' : 'down'}: the straight way from gate to gate is open, 400 m to both sides`, Math.min(...legs) > 35, `${legs.join(' ')} m`);
    for (const [who, hands] of Object.entries(HANDS)) {
      const P = [{ x: plan.start.x, z: plan.start.z, y: plan.start.alt }, ...o.gates]; P.push(beyond(P.at(-1), headingTo(P.at(-2), P.at(-1)), 4000, P.at(-1).y + 100));
      const r = await flyMission('tr-toros', { world, params, pilot: who === 'good' ? pathPilot(smoothWay(P), { kt: 350, up: 60, down: 40, look: 350, maxBank: 65, hold: 1.2 }) : pathPilot(P, { kt: 340, up: 60, down: 40, look: 900, maxBank: 50, ...hands }), secs: 340 });
      check(`Toros, ${up ? 'up' : 'down'}, ${who}`, r.result.ok && (who === 'good' ? r.result.stars >= 2 : r.result.stars < 3) &&   // (the third star asks for more than this pilot has: tools/missions/ flies for it)
        r.low.free > 40 && plan.limit > r.result.time * 1.4, brief(r));
      if (who === 'good') check(`Toros, ${up ? 'up' : 'down'}: what is said at the gates: how many are behind, the last one ahead, all done (the strip has the count)`, r.says.some((t) => t === '3 kapı geçildi') && r.says.indexOf('Son kapı!') === r.says.indexOf('Kapılar tamam!') - 1 && !r.says.some((t) => /\d\/\d/.test(t)), r.says.join(' | '));
    }
  }
});

// 33 · rings over Göreme, along the Kızılırmak, a landing by hand at Kapadokya
await part('kapadokya', async () => {
  const world = trWorld({ fields: ['LTAZ'] }), m = buildMission('tr-kapadokya'), G = m.objectives[0].gates, e = end('LTAZ 29');
  const free = G.map((g, i) => Math.round(g.y - g.r - 20 - under(world, g, g.r + 20, headingTo(G[i - 1] || m.start, g))));
  check('Kapadokya: every ring stands clear of the rocks and the houses', Math.min(...free) > 60, `${free.join(' ')} m under the rings`);
  // the balloons as the town builder scatters them (`goreme` in data/tr/city-scenes.json, scattered() in tools/geo/tr/towns/structures.py):
  // [x, z, basket above the ground, radius]; the crown is 6 m + 2.92 radii above the basket
  const BALLOONS = [
    [515051,234574,149,10.4], [515913,235834,234,10.5], [516409,236898,264,9.8], [515935,234248,126,9.0], [516013,236295,391,9.7],
    [517530,235877,137,8.5], [516080,234624,124,10.6], [514821,235041,330,10.1], [514968,234866,279,9.4], [517016,235200,203,10.5],
    [514805,236957,123,10.2], [516811,234806,145,10.9], [514378,236929,366,8.8], [517305,234932,395,9.0], [514516,237144,202,9.9],
    [515763,235608,262,9.7], [516290,236132,113,8.6], [515846,237259,190,10.7], [515058,234354,397,8.9], [517482,234666,355,9.5],
    [515897,237764,149,10.3], [516782,236405,271,10.9], [516750,237826,250,11.0], [515172,237482,377,9.6], [516284,236398,403,9.8],
    [514360,236255,410,10.1], [516346,235002,390,9.0], [516263,237518,301,10.0], [515017,236894,134,10.1], [514366,235169,110,10.3],
    [515763,237846,86,10.8], [517106,235891,268,9.0], [515281,236275,179,8.6], [517581,235308,84,9.9], [516658,234057,181,9.3],
    [517777,236631,349,10.7], [517916,235258,294,9.9], [514251,235271,323,9.3], [516191,235068,145,10.1], [517343,235923,300,9.6],
    [517387,237269,259,9.4], [516369,237063,334,8.7], [515467,235852,117,8.8], [518035,236141,362,9.3], [515127,234868,319,9.4],
    [517302,237086,252,8.7],
  ];
  let near = Infinity;
  for (let i = 0; i < G.length; i++) for (const [x, z, up, r] of BALLOONS) {
    const a = i ? G[i - 1] : { x: m.start.x, z: m.start.z, y: m.start.alt }, b = G[i], dx = b.x - a.x, dz = b.z - a.z, foot = under(world, { x, z }, 1, 0) + up, top = foot + 6 + 2.92 * r;
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))), y = a.y + (b.y - a.y) * k;
    near = Math.min(near, Math.hypot(Math.hypot(a.x + dx * k - x, a.z + dz * k - z) - r, Math.max(0, y - top, foot - y)));
  }
  check('Kapadokya: the way from ring to ring stays clear of the balloons', near > 100, `${near.toFixed(0)} m`);
  for (const [who, hands] of Object.entries(HANDS)) {
    const P = [{ x: m.start.x, z: m.start.z, y: m.start.alt }, ...G.slice(0, 4), ...[[515600, 226430], [513070, 225380], [510500, 226450]].map(([x, z]) => ({ x, z, y: 1320 })), G[4], { x: 502300, z: 230600, y: 1480 }, { x: e.x - e.dx * 7000, z: e.z - e.dz * 7000, y: 1310 }], steer = pathPilot(P, { kt: 255, ...hands, weave: hands.weave ? 110 : 0 }), land = landPilot(e, { lag: hands.lag ? 0.25 : 0 });
    const r = await flyMission('tr-kapadokya', { world, secs: 620, pilot: (f, inp, rt) => { if (rt.objective?.def.type === 'land' && Math.hypot(f.position.x - e.x, f.position.z - e.z) < 13500) land(f, inp); else steer(f, inp); } });
    if (who === 'good') check('Kapadokya: the rings are called by their names', r.says.includes('Avanos ✓ · son halka') && r.says.includes('Halkalar tamam!'), r.says.join(' | '));
    check(`Kapadokya, ${who}`, r.result.ok && STARS[who](r.result.stars) && r.low.free > 60 && m.limit > r.result.time * 1.4, brief(r));
  }
});

/** A landing mission flown by hand from its start; `seen`: the most the nose stood off the way over the ground on final (deg). */
async function byHand(id, world, params, hands) {
  const rw = params.rw, m0 = missionById(id), icao = id === 'tr-rize-ruzgar' ? 'LTFO' : 'LTCE', land = landPilot(end(`${icao} ${rw}`), hands); let seen = 0;
  const r = await flyMission(id, { world, params: { ...m0.params, ...params }, secs: 400, pilot: land, watch(f, rt, t) { if (t > 20 && !f.onGround && f.agl > 60) { const off = ((f.heading - Math.atan2(f.velocity.x, -f.velocity.z) * 180 / Math.PI + 540) % 360) - 180; if (Math.abs(off) > Math.abs(seen)) seen = off; } } });
  return { ...r, seen };
}
/** Whether something stands or rises into the glide path of a runway end over the last `d` m. */
const pathFree = (world, e, d) => { let w = Infinity; for (let s = 700; s <= d; s += 50) for (let u = -60; u <= 60; u += 30) { const x = e.x - e.dx * s - e.dz * u, z = e.z - e.dz * s + e.dx * u; w = Math.min(w, e.elevation + (s + 300) * e.gsTan - Math.max(world.getGroundHeight(x, z), world.getObstacleHeight(x, z))); } return Math.round(w); };

// 37 · Rize-Artvin across the wind: every runway, side and strength of the daily variations
await part('rize', async () => {
  const world = trWorld({ fields: ['LTFO'] });
  for (const rw of ['24', '06']) check(`Rize-Artvin ${rw}: the glide path is free`, pathFree(world, end(`LTFO ${rw}`), 10000) > 15, `${pathFree(world, end(`LTFO ${rw}`), 10000)} m`);
  const flyHands = (rw, side, kt, who) => byHand('tr-rize-ruzgar', world, { rw, side, kt, gust: kt === 17 ? 8 : 6 }, who === 'late' ? LATE : {});
  const flown = [];
  for (const rw of ['24', '06']) for (const side of [1, -1]) for (const kt of [14, 17, 23]) for (const who of ['good', 'late']) flown.push([rw, side, kt, who, await flyHands(rw, side, kt, who)]);
  // KNOWN DEFECT (24 Dec 2026, live as well): the game's tyre gives all its side grip (0.7 g) from 0.04 m/s sideways on, a real one's grows over some 10° of slip. Who
  // touches down across his way is thrown onto an engine at once: 10 of 144 landings here at 12-23 kt, none with a tyre that builds its grip up. Seen since these
  // flights have the model's wheels (f847e89d; the spec's hung 0.6 m too high). These landings and no others may end so; the names go with the tyre.
  const KNOWN = { '24 left 23 kt good': 'engine', '24 left 23 kt late': 'engine', '06 left 14 kt late': 'engine', '24 left 23 kt phone': 2 };
  const known = (name, x) => (KNOWN[name] === 'engine' ? /Motor yere çarptı/.test(x.reason || '') : x.ok && x.stars === KNOWN[name]), named = ([rw, side, kt, who]) => `${rw} ${side > 0 ? 'right' : 'left'} ${kt} kt ${who}`;
  const text = ([rw, side, kt, who, r]) => `${rw} ${side > 0 ? 'right' : 'left'} ${kt} kt ${who}: ${r.result.ok ? `${r.result.stars}★ ${r.result.score}` : r.result.reason}, crab ${r.seen.toFixed(0)}°, ${r.card?.fpm} ft/min`;
  check('Rize-Artvin: the nose stands into the wind on every final (the wind blows in the flight model)', flown.every(([, side, kt, , r]) => r.seen * side > kt * 0.3), flown.map(([rw, side, kt, , r]) => `${side > 0 ? '+' : '−'}${kt}: ${r.seen.toFixed(0)}°`).join(' '));
  check('Rize-Artvin: a good hand gets 3★ every time (known defect: 24 left 23 kt, an engine on the runway)', flown.filter((x) => x[3] === 'good').every((x) => (x[4].result.ok && x[4].result.stars === 3) || known(named(x), x[4].result)), flown.filter((x) => x[3] === 'good').map(text).join(' | '));
  check('Rize-Artvin: a late hand lands in most of them, for 3★ only by luck (known defect: 24 left 23 kt and 06 left 14 kt, an engine on the runway)', flown.filter((x) => x[3] === 'late' && (x[4].result.ok || known(named(x), x[4].result))).length >= 8 && flown.filter((x) => x[3] === 'late' && x[4].result.stars === 3).length <= 2, flown.filter((x) => x[3] === 'late').map(text).join(' | '));
  // on a phone: no rudder in the air, on the ground nobody steers for the first two seconds. The nose turns to the runway by itself, as the card there says, and all points can be had
  async function flyPhone(rw, side, kt) {
    const land = landPilot(end(`LTFO ${rw}`), { feet: false }), crs = end(`LTFO ${rw}`).course * 180 / Math.PI, off = (f) => Math.abs(((f.heading - crs + 540) % 360) - 180); let t0 = null, crab = 0, after = null;
    const r = await flyMission('tr-rize-ruzgar', { world, touch: true, params: { ...missionById('tr-rize-ruzgar').params, rw, side, kt }, secs: 400, pilot(f, inp, rt, t) { land(f, inp, rt, t); if (t0 == null && f.onGround) { t0 = t; crab = off(f); } if (t0 != null && t - t0 < 2) inp.yaw = 0; if (after == null && t0 != null && t - t0 >= 2) after = off(f); } });
    return { rw, side, kt, r, crab, after };
  }
  const phone = [];
  for (const rw of ['24', '06']) for (const side of [1, -1]) for (const kt of [14, 23]) phone.push(await flyPhone(rw, side, kt));
  check('Rize-Artvin on a phone: the wheels turn the nose to the runway', phone.every((p) => p.r.result.ok && p.crab > 3 && p.crab - p.after > 1), phone.map((p) => `${p.crab.toFixed(1)}° → ${p.after?.toFixed(1)}°`).join(' | '));
  check('Rize-Artvin on a phone: 3★ without the rudder, no row for it (known: 24 left 23 kt, 2★)', phone.every((p) => (p.r.result.stars === 3 || known(named([p.rw, p.side, p.kt, 'phone']), p.r.result)) && !p.r.rows?.some((x) => /Yengeç/.test(x[0]))), phone.map((p) => `${p.r.result.stars}★ ${p.r.result.score}`).join(' | '));
  { const sum = (o) => Object.values(o).reduce((a, v) => a + v, 0), m = buildMission('tr-rize-ruzgar'); check('Rize-Artvin: the same highest score on a phone', sum(m.score.xw) === sum(m.score.xwTouch) && /kendisi/.test(m.touchBrief) && m.touchBrief.length <= 230 && !/\{/.test(m.touchBrief), `${m.touchBrief.length} characters`); }
  const m = buildMission('tr-rize-ruzgar'); check('Rize-Artvin: time enough', flown.every((x) => !x[4].result.ok || x[4].result.time * 1.4 < m.limit), `${Math.max(...flown.map((x) => x[4].result.time))} s of ${m.limit}`);

  // Repeat with just the optional tyre curve. The score uses the approach and first contact,
  // before the tyre impulse can change the roll. 472 ft/min at 4.2 m earns 1947, short of 1950.
  // 12° is an experimental peak slip angle. Include a hard landing outside the daily variations.
  // For the full 12–23 kt comparison run: node tests/missions-tr-rota.test.mjs rize --sweep
  const a320 = (await import('../src/aircraft/a320neo/spec.js')).default, gear = a320.gear;
  const recovered = { '24 left 23 kt good': 1947, '24 left 23 kt late': 1569, '06 left 14 kt late': 2094 };
  const sameResult = (a, b) => ['ok', 'reason', 'stars', 'score'].every((k) => a.result[k] === b.result[k]);
  const saved = [], changed = [], extra = [], sweep = process.argv.includes('--sweep');
  const beforeResults = [], afterResults = [], strike = (r) => /Motor yere çarptı/.test(r.reason);
  function compare(name, before, after) {
    beforeResults.push(before.result);
    afterResults.push(after.result);
    const fields = ['runway', 'cl', 'side', 'tdz', 'bank', 'crab', 'fpm'];
    if (before.seen !== after.seen || fields.some((k) => before.card?.[k] !== after.card?.[k])) changed.push(`${name} approach or touchdown`);
  }
  const run = async (rw, side, kt, who) => who === 'phone' ? (await flyPhone(rw, side, kt)).r : flyHands(rw, side, kt, who);
  for (const rw of ['24', '06']) for (const side of [1, -1]) for (let kt = 12; kt <= 23; kt++) for (const who of ['good', 'late', 'phone']) {
    if ((who === 'phone' ? [14, 23] : [14, 17, 23]).includes(kt)) continue;
    const hard = rw === '24' && side === -1 && kt === 21 && who === 'late';
    if (sweep || hard) extra.push({ rw, side, kt, who, hard, before: await run(rw, side, kt, who) });
  }
  try {
    a320.gear = { ...gear, peakSlipDeg: 12 };
    for (const flight of flown) {
      const [rw, side, kt, who, before] = flight, name = named(flight);
      const after = await flyHands(rw, side, kt, who);
      compare(name, before, after);
      if (name in recovered) {
        const stars = m.stars.filter((threshold) => recovered[name] >= threshold).length;
        if (after.result.ok && after.card?.onRunway && after.result.score === recovered[name] && after.result.stars === stars) saved.push(text([rw, side, kt, who, after]));
        else changed.push(text([rw, side, kt, who, after]));
      } else if (!sameResult(before, after)) changed.push(text([rw, side, kt, who, after]));
    }
    for (const { rw, side, kt, r } of phone) {
      const p = await flyPhone(rw, side, kt), name = named([rw, side, kt, 'phone']);
      compare(name, r, p.r);
      if (!sameResult(r, p.r) || !p.r.result.ok || !(p.crab > 3 && p.after != null && p.crab - p.after > 1) ||
          p.r.rows.some((x) => /Yengeç/.test(x[0]))) changed.push(name);
    }
    for (const { rw, side, kt, who, hard, before } of extra) {
      const after = await run(rw, side, kt, who), name = named([rw, side, kt, who]);
      compare(name, before, after);
      const ok = hard ? !after.result.ok && after.card?.fpm === 643 && /İniş çok sert/.test(after.result.reason)
        : strike(before.result) ? after.result.ok && after.card?.onRunway : sameResult(before, after);
      if (!ok) changed.push(`${name}: ${after.result.reason || after.result.score}`);
    }
  } finally { a320.gear = gear; }
  const summary = (results) => `${results.filter((r) => r.ok).length} landed, ${results.filter(strike).length} engine strikes`;
  check('Rize-Artvin, 12° tyre peak: all three known engine strikes prevented', saved.length === 3, saved.join(' | '));
  check(`Rize-Artvin, 12° tyre peak: ${afterResults.length} approaches preserve touchdown and phone steering, no engine strikes, 643 ft/min still fails`,
    afterResults.length === (sweep ? 144 : 33) && !afterResults.some(strike) && !changed.length,
    [`${summary(beforeResults)} → ${summary(afterResults)}`, ...changed].join(' | '));
});

// 38 · Erzurum in the snow, 1 757 m up
await part('erzurum', async () => {
  const world = trWorld({ fields: ['LTCE'] });
  for (const rw of ['26R', '08L']) check(`Erzurum ${rw}: the glide path is free`, pathFree(world, end(`LTCE ${rw}`), 12000) > 15, `${pathFree(world, end(`LTCE ${rw}`), 12000)} m`);
  let seed = 38; const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646, limit = buildMission('tr-erzurum-kar').limit, flown = { good: [], late: [] };
  for (let k = 0; k < 12; k++) { const params = missionById('tr-erzurum-kar').daily(rnd); for (const [who, hands] of [['good', {}], ['late', LATE]]) flown[who].push(await byHand('tr-erzurum-kar', world, params, hands)); }
  const text = (L) => L.map((r) => (r.result.ok ? `${r.result.stars}★ ${r.result.score}` : r.result.reason)).join(' | '), n = (L, f) => L.filter((r) => f(r.result)).length;
  // (over 48 days it is 43 of them with the model's wheels, 44 with the ones the spec had: twelve days in which 11 come out were lucky ones. The 6th and the 10th are 2★ now.)
  check('Erzurum, twelve days: a good hand gets 3★ (known: the 6th and the 10th day, 2★)', flown.good.every((r, i) => r.result.ok && (r.result.stars === 3 || ([5, 9].includes(i) && r.result.stars === 2))), text(flown.good));
  check('Erzurum, twelve days: a late hand lands in most of them, for 3★ in a third at most', n(flown.late, (x) => x.ok) >= 8 && n(flown.late, (x) => x.stars === 3) <= 4, text(flown.late));
  check('Erzurum: time enough', [...flown.good, ...flown.late].every((r) => !r.result.ok || r.result.time * 1.4 < limit));
});

// the flying is the player's: nobody wins without it, with no hand on the controls (`hands off`) or with only the keys that let the
// game fly, the autopilot and "İnişe geç" (`keys only`); Başkent's briefing offers the autopilot, so it is not among these
for (const [name, id, ...fields] of [['kopru', 'tr-1915-kopru'], ['agri', 'tr-agri', 'LTCT'], ['nemrut', 'tr-nemrut', 'LTCP'], ['kapadokya', 'tr-kapadokya', 'LTAZ'], ['toros', 'tr-toros'], ['rize', 'tr-rize-ruzgar', 'LTFO'], ['erzurum', 'tr-erzurum-kar', 'LTCE']]) await part(name, async () => {
  const world = trWorld({ fields, landmarks: name === 'kopru' ? ['canakkale1915'] : [] }), won = []; let refused = 0;
  for (const day of [null, '20261226', '20270115']) for (const keys of [false, true]) {
    const st = {}; let at = 1, asked = false;
    const r = await flyMission(id, { world, day, secs: 730, pilot: (f, inp, rt, t) => {
      if (buildMission(id).start.runway && !liftOff(f, inp, st)) return;   // (the take-off is done for them)
      if (!keys) return;
      if (t > at) { at = t + 20; if (!f.autopilot.on) f.command('autopilot'); }
      if (!asked && rt.objective?.def.type === 'land' && t > 3) { asked = true; f.assist?.requestApproach?.(world); }
    } });
    refused += r.says.some((x) => /otopilot yok/.test(x)); if (r.result?.ok) won.push(`${keys ? 'keys only' : 'hands off'} ${day || 'default'} ${brief(r)}`);
  }
  check(`${id}: without the player's hands it is not won, and the autopilot is refused`, !won.length && refused === 3, won.join('; ') || `refused ${refused} times`);
});
await part('erzurum', () => { const m = buildMission('tr-erzurum-kar'); check('Erzurum: its own air, a closed sky and falling snow', m.air.haze > 100 && m.air.cover > 0.3 && m.air.snowLine > 0 && m.snow > 0 && m.systems.includes('snow')); });

// 39 · İstanbul to Ankara on the autopilot's route
await part('baskent', async () => {
  const world = trWorld({ fields: ['LTFM', 'LTAC'] });
  for (const rw of ['16R', '34L', '35R']) {
    const st = {}; let on = false, top = 0;
    const r = await flyMission('tr-baskent', { world, params: { rw }, secs: 4800, pilot: (f, inp) => { if (liftOff(f, inp, st, { climb: 13 }) && !on) { on = true; f.command('autopilot'); } top = Math.max(top, f.altitude); } });
    check(`Başkent seferi from ${rw}: the autopilot flies the route to the end`, r.result.ok && r.result.stars >= 2 && r.card.runway.startsWith('LTAC') && buildMission('tr-baskent').limit > r.result.time * 1.4 && r.low.free > 100, `${brief(r)}, cruise ${Math.round(top)} m`);
  }
});

// what is written on their cards, over a year: whole sentences, at most 230 characters in a briefing (tools/missions/texts.mjs)
await part('metin', async () => {
  const { texts, problems } = await import('../tools/missions/texts.mjs'), mine = new Set((await import('../src/missions/tr/routes.js')).MISSIONS.map((m) => m.id));
  const own = (await texts('tr')).filter((t) => mine.has(t.id)), wrong = problems(own);
  check(`the ${own.length} texts of the ${mine.size} missions`, own.length > 40 && !wrong.length, wrong.join('; '));
});

console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);

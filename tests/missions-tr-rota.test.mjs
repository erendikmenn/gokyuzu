// Scenery, routes and landings on the Türkiye map (src/missions/tr/routes.js), each flown from "Başla" to the result card by
// the real flight models over the real ground (tests/tr-mission-flight.mjs): by a good pilot, by a beginner (late hands,
// swaying), in every variation that changes the way. One mission: node tests/missions-tr-rota.test.mjs kopru
import { missing, trWorld, flyMission, brief, pathPilot } from './tr-mission-flight.mjs';

if (missing) { console.log(`SKIP missions-tr-rota: ${missing}`); process.exit(0); }
const { missionById, buildMission, BRIDGES } = await import('../src/missions/tr/catalog.js');
const { dirOf } = await import('../src/missions/util.js');

const only = process.argv[2];
let bad = 0, ran = 0;
const check = (name, ok, detail = '') => { ran++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const part = (name, run) => (!only || name.includes(only) ? run() : null);
const beyond = (p, hdg, d, y) => { const { dx, dz } = dirOf(hdg); return { x: p.x + dx * d, z: p.z + dz * d, y }; };
const HANDS = { good: {}, beginner: { lag: 0.45, weave: 60 } };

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
    const r = await flyMission('tr-1915-kopru', { world, params: { south }, pilot: pathPilot(P, { kt: 300, ...hands, up: 60 }), secs: 200 });
    check(`1915 Köprüsü, ${south ? 'southbound' : 'northbound'}, ${who}`, r.result.ok && r.result.stars >= (who === 'good' ? 3 : 1) && r.low.free > 10 && m.limit > r.result.time * 1.5, brief(r));
  }
});

console.log(bad ? `${bad} of ${ran} FAILED` : `all ${ran} passed`);
process.exit(bad ? 1 : 0);

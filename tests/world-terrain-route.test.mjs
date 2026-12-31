// World routes over mountains, on synthetic ground: the whole way out, across and down clears it, and level land changes nothing.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createFixedWingModel } from './fdm.mjs';
import a320neo from '../src/aircraft/a320neo/spec.js';
import f16 from '../src/aircraft/f16/spec.js';
import { createRoute } from '../src/nav/route.js';
import { clearance } from '../src/nav/terrain-path.js';
import { plannedDeparture } from '../src/maps/world/plan-gate.js';
import { routeLoad, routeWarning, startWorldRoute } from '../src/maps/world/game-route.js';
import { clearSlopes, groundTop, reliefBlocks, routeRelief, surveyBlocks, useRelief } from '../src/maps/world/route-relief.js';
globalThis.window = globalThis;
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null }, configurable: true });
const { worldAnchor } = await import('../src/maps/world/game-map.js');

const field = (id, lat, lon, elevationM = 100) => ({ id, icao: id, name: id, lat, lon, elevationM, runways: [{
  a: { lon: lon - .018, lat }, b: { lon: lon + .018, lat }, aIdent: '09', bIdent: '27',
  geometry: 'precise', lengthM: 3000, widthM: 60, surface: 'CON', lengthSource: 'reported', elevationM }] });
const pair = () => worldAnchor(field('AAAA', 45, 10), field('BBBB', 45, 13));
const start = m => { const e = plannedDeparture(m.runways.airports[0], 'a320neo'); return m.spawns.find(s => s.runwayEnd === e.ident); };
const plan = (m, spec = a320neo) => {
  const route = createRoute();
  startWorldRoute(route, m.runways, start(m), 'BBBB', spec.category, {}, spec.id);
  return route;
};
const shape = route => route.waypoints.map(p => [p.kind, p.x, p.z, p.alt, p.spd, p.via, p.departure]);
/** A ridge across the x axis: height h, from x0 to x1, for |z| < reach. */
const ridge = (x0, x1, h, reach = 1e9) => (x, z, r = 0) => x > x0 - r && x < x1 + r && Math.abs(z) < reach + r ? h : 0;
const highest = (...all) => (x, z, r) => Math.max(...all.map(f => f(x, z, r)));

// ---- level land: exactly the route without a relief
const plain = pair(), flat = pair();
useRelief(flat.runways, { top: () => 60 });
assert.deepEqual(shape(plan(flat)), shape(plan(plain)));
assert.equal(routeWarning(flat.runways, a320neo), '');
assert.ok(!Object.keys(flat.runways).includes('relief'));
console.log('PASS level land keeps the route as it was');

// ---- heights: block maxima, smoothed summits, unknown pages
{
  const half = v => { if (!v) return 0; const e = Math.floor(Math.log2(v)); return (e + 15 << 10) + Math.round((v / 2 ** e - 1) * 1024); };
  const cell = new Uint16Array(1200 * 1200); cell[700 * 1200 + 500] = half(2048);
  const blocks = surveyBlocks(cell.buffer);
  assert.equal(blocks[Math.floor(700 / 3) * 400 + Math.floor(500 / 3)], 2048);
  assert.equal(blocks.reduce((n, h) => n + (h > 0), 0), 1);
  const page = new Uint8Array(451 * 451), code = Math.round(255 * Math.sqrt(1500 / 9000));
  page[45 * 451 + 45] = code;
  const coarse = reliefBlocks(page, 190, 45), peak = Math.max(...coarse);
  assert.ok(peak > 1500 * 1.3 && peak < 1500 * 1.8, 'a lone summit stands above its smoothed node: ' + peak);
  const utm = { inv: (x, n) => ({ lon: 10 + x / 78600, lat: 45 + n / 111195 }) }, top = groundTop(utm, new Map([['190-45', blocks]]));
  const x = 500.5 / 1200 * 78600, z = 700.5 / 1200 * 111195;
  assert.equal(top(x, z, 500), 2048); assert.equal(top(x + 3000, z, 500), 0); assert.equal(top(x - 78600, z, 500), -Infinity);

  // only installed pages are asked for; the survey cells only where hills stand close to a field
  const asked = [], hilly = new Uint8Array(451 * 451).fill(code);
  const m = pair(), has = k => k.startsWith('relief42/') || k.startsWith('v1/dem/');
  const read = async k => { asked.push(k); return gzipSync(k[0] === 'r' ? hilly : Buffer.from(cell.buffer)); };
  assert.equal(await routeRelief(m.runways, m.utm, { has: () => false, read }), null);
  assert.equal(asked.length, 0);
  const relief = await routeRelief(m.runways, m.utm, { has, read });
  assert.ok(relief.top(120000, 0, 1000) >= 1490 && asked.some(k => k.startsWith('v1/dem/')) && asked.length < 24, String(asked.length));
  asked.length = 0; hilly.fill(0);
  await routeRelief(m.runways, m.utm, { has, read });
  assert.ok(asked.length && asked.every(k => k.startsWith('relief42/')));
  const broken = await routeRelief(m.runways, m.utm, { has, read: async () => { throw new Error('offline'); } });
  assert.equal(broken, null);
}
console.log('PASS heights are block maxima, read only where they are needed');

const fly = (spec, m, top, limit = 7200) => {
  const strips = m.runways.airports.flatMap(a => a.runways), from = start(m), end = m.runways.airports[1];
  const ground = (x, z) => {
    const near = m.runways.airports.find(a => Math.hypot(x - a.center.x, z - a.center.z) < 4000);
    return near ? near.elevation : Math.max(100, top(x, z, 0));
  };
  const on = (x, z) => strips.some(r => { const [a, b] = r.ends, L = r.length, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, s = (x - a.x) * dx + (z - a.z) * dz; return s >= 0 && s <= L && Math.abs((x - a.x) * dz - (z - a.z) * dx) <= 30; });
  const earth = { runways: m.runways, isWater: () => false, getObstacleHeight: () => -Infinity, hitTest: () => null, getGroundHeight: ground, isOnRunway: on };
  const f = createFixedWingModel(spec, { failureSeed: 1 }), route = plan(m, spec), input = { pitch: 0, roll: 0, yaw: 0, brake: 1, throttle: 0 }, dt = 1 / 30;
  let engaged = false, down = null, least = Infinity, t = 0;
  try {
    f.setRoute(route); f.reset(from, earth, routeLoad(spec, m.runways, from)); f.setAssist(true);
    f.on('touchdown', () => { if (engaged && !down) down = { x: f.position.x, z: f.position.z }; });
    for (; t < limit && !(down && (f.groundSpeed < 10 || spec.category !== 'airliner')); t += dt) {
      if (t >= 2) { input.brake = 0; input.throttle = 1; }
      if (!engaged) {
        if (!f.onGround && f.agl > 12) input.pitch = 0; else if (f.ias >= f.vSpeeds.vr) input.pitch = Math.min(1, input.pitch + 1.8 * dt);
        if (!f.onGround && f.agl > 16 && f.gearHandleDown) f.command('gear');
        if (!f.onGround && f.agl > 120) { f.command('autopilot'); engaged = true; }
      }
      f.step(dt, input, earth);
      assert.ok(!f.crashed, spec.id + ' crashed ' + Math.round(Math.hypot(f.position.x - end.center.x, f.position.z - end.center.z) / 1000) + ' km out: ' + f.crashReason);
      const under = ground(f.position.x, f.position.z);
      if (engaged && under > 200) least = Math.min(least, f.position.y - under);
    }
    assert.ok(down, spec.id + ' did not land in ' + limit + ' s');
    assert.ok(Math.hypot(down.x - end.center.x, down.z - end.center.z) < end.runways[0].length / 2);
    return { t: Math.round(t), least: Math.round(least) };
  } finally { f.dispose?.(); }
};

// ---- a wall 16 km behind the runway, a range below the short cruise, and one before the landing
{
  const m = pair(), end = m.runways.airports[1].center.x;
  const top = highest(ridge(16000, 21000, 1700), ridge(100000, 112000, 4300), ridge(end - 34000, end - 27000, 1900));
  const bare = plan(m), first = clearance(bare.waypoints, { ...start(m), alt: 100 }, top, { near: s => s, skip: 4500 });
  assert.ok(first.over > 300, 'the flat plan runs into the hills');
  useRelief(m.runways, { top });
  assert.equal(routeWarning(m.runways, a320neo), '');
  const { least, t } = fly(a320neo, m, top);
  assert.ok(least > 150, 'lowest over a hill ' + least + ' m');
  console.log('PASS A320neo over three ranges,', t, 's, never lower than', least, 'm');
}

// ---- a hill in one final: the open side; one low enough: a steeper glide path; walls all round: the player is told
{
  const m = pair(), [, b] = m.runways.airports, ends = b.runways[0].ends, straight = plan(pair()).approach.rw.ident;
  const west = straight === '09';
  const wall = west ? ridge(b.center.x - 11000, b.center.x - 7000, 1500) : ridge(b.center.x + 7000, b.center.x + 11000, 1500);
  useRelief(m.runways, { top: wall });
  assert.notEqual(plan(m).approach.rw.ident, straight);
  assert.ok(ends.every(e => e.glideslope === undefined), 'no path clears that hill');

  const low = pair(), hill = west ? ridge(b.center.x - 9000, b.center.x - 8500, 520) : ridge(b.center.x + 8500, b.center.x + 9000, 520);
  useRelief(low.runways, { top: hill });
  const { rw } = plan(low).approach, data = low.runways.airports[1].runways[0].ends.find(e => e.ident === straight);
  assert.equal(rw.ident, straight);
  assert.ok(rw.gsDeg > 3 && rw.gsDeg <= 4.5 && data.glideslope === rw.gsDeg && Math.abs(rw.gsTan - Math.tan(rw.gsDeg * Math.PI / 180)) < 1e-12);
  assert.equal(low.runways.airports[0].runways[0].ends.some(e => e.glideslope), false);
  clearSlopes(low.runways, hill);
  assert.equal(data.glideslope, rw.gsDeg);

  const pit = pair(), c = b.center;
  useRelief(pit.runways, { top: (x, z, r = 0) => { const d = Math.hypot(x - c.x, z - c.z); return d > 9000 - r && d < 60000 ? 6000 : 0; } });
  const boxed = plan(pit);
  assert.ok(boxed.hasActive && boxed.approach && boxed.user.length <= 256, 'the plan stays within a saved flight');
  assert.match(routeWarning(pit.runways, a320neo), /dağlık/);
}
console.log('PASS open landing end, steeper glide path, warning in a closed valley');

// ---- a fighter stays high until it is near: its autopilot flies every leg at the leg's own height
{
  const m = pair(), top = ridge(60000, 175000, 1900);
  const { least } = fly(f16, m, top);
  assert.ok(least > 400, 'F-16 without a relief: ' + least + ' m');
  useRelief(m.runways, { top: ridge(60000, 175000, 3600) });
  const high = fly(f16, m, ridge(60000, 175000, 3600));
  assert.ok(high.least > 200, 'F-16 with a relief: ' + high.least + ' m');
  console.log('PASS F-16 descends near the field,', least, 'and', high.least, 'm above the hills');
}

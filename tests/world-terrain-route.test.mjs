// World routes over mountains, on synthetic ground: the whole way out, across and down clears it, and level land changes nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createFixedWingModel } from './fdm.mjs';
import uh60 from '../src/aircraft/uh60/spec.js';
import { clearDeparture, departureVectors } from '../src/nav/arrival.js';
import { climbOut } from '../src/nav/terrain-path.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import f16 from '../src/aircraft/f16/spec.js';
import { createRoute } from '../src/nav/route.js';
import { clearance, raise } from '../src/nav/terrain-path.js';
import { plannedDeparture } from '../src/maps/world/plan-gate.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { arrivalReminder, routeLoad, routeWarning, startWorldRoute } from '../src/maps/world/game-route.js';
import { clearSlopes, groundTop, prepareRoute, reliefBlocks, routeRelief, surveyBlocks, useRelief } from '../src/maps/world/route-relief.js';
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

  // with nothing at all the player is told
  hilly.fill(code);
  const late = pair(), never = () => new Promise(() => {});
  await prepareRoute(late.runways, late.utm, { wait: 20 }, { has, read: never });
  assert.equal(late.runways.relief, undefined);
  assert.match(routeWarning(late.runways, a320neo), /Arazi verisi/);
  await prepareRoute(late.runways, late.utm, { wait: 20 }, { has: () => false, read: never });
  // one page of several does not come: the rest serves, and the player is told
  const part = pair();
  await prepareRoute(part.runways, part.utm, {}, { has, read: async k => { if (k === 'relief42/38-9') throw new Error('Map 503'); return read(k); } });
  assert.ok(part.runways.relief); assert.match(routeWarning(part.runways, a320neo), /Arazi verisi/);
}
console.log('PASS heights are block maxima, read only where they are needed');

// ---- one summit: the right page, row and column; along a short way, along a long one only for `all`; packed cells; no clock
{
  const code = 147, high = 9000 * (code / 255) ** 2, empty = gzipSync(new Uint8Array(451 * 451));
  const summit = (lat, lon) => {
    const X = lon + 180, Y = 90 - lat, page = new Uint8Array(451 * 451);
    page[Math.round((Y % 5) * 90) * 451 + Math.round((X % 5) * 90)] = code;
    return { has: k => k.startsWith('relief42/'), read: async k => k === 'relief42/' + Math.floor(X / 5) + '-' + Math.floor(Y / 5) ? gzipSync(page) : empty };
  };
  const seen = async (m, lat, lon, all) => {
    const [x, n] = m.utm.fwd(lon, lat);
    return (await routeRelief(m.runways, m.utm, summit(lat, lon), undefined, undefined, all)).top(x, -n, 1500);
  };
  const near = worldAnchor(field('AAAA', 43.2, 6.3), field('BBBB', 46.1, 14.2)), far = worldAnchor(field('AAAA', 43.2, 6.3), field('BBBB', 47.2, 28.4));
  for (const [lat, lon] of [[43.93, 7.12], [44.71, 10.37], [46.87, 14.64]]) assert.ok(await seen(near, lat, lon) >= high, lat + ' ' + lon);
  assert.equal(await seen(far, 46.4, 17.1), -Infinity);
  assert.ok(await seen(far, 46.4, 17.1, true) >= high, 'a fighter crosses the hills between the fields');
  const west = worldAnchor(field('AAAA', 45.3, 179.1), field('BBBB', 45.3, -178.9));
  assert.ok(await seen(west, 45.6, -179.4) >= high, 'over the date line');

  // an h52 cell: half metres, differences across and down, low bytes before high bytes
  const count = 1200 * 1200, packed = Buffer.alloc(count * 2), half = new Int16Array(count);
  half[300 * 1200 + 900] = 2 * 1111;
  for (let j = 0, i = 0; j < 1200; j++) for (let x = 0, last = 0; x < 1200; x++, i++) {
    const down = half[i] - (j ? half[i - 1200] : 0), d = down - last, z = d << 1 ^ d >> 31;
    last = down; packed[i] = z & 255; packed[i + count] = z >> 8 & 255;
  }
  const hills = gzipSync(new Uint8Array(451 * 451).fill(104)), m = pair(), survey = gzipSync(packed);
  const source = { has: k => /^(relief42|h52)\//.test(k), read: async k => k[0] === 'r' ? hills : survey };
  const [x, n] = m.utm.fwd(10 + 900.5 / 1200, 45 - 300.5 / 1200), { top } = await routeRelief(m.runways, m.utm, source);
  assert.equal(top(x, -n, 100), 1111);

  // the time is up while the cells still load: what is there serves, and the rest is no longer waited for
  const clock = globalThis.setTimeout, slow = pair();
  let limit, signal;
  globalThis.setTimeout = f => { limit = f; };
  try { await prepareRoute(slow.runways, slow.utm, {}, { ...source, read: (k, s) => { if (k[0] === 'r') return source.read(k); signal = s; limit(); return new Promise(() => {}); } }); }
  finally { globalThis.setTimeout = clock; }
  assert.ok(slow.runways.relief.top(120000, 0, 1000) >= 1490 && signal.aborted);
  console.log('PASS relief pages and survey cells land where they belong');
}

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
  const far = { airports: [{ center: { x: c.x - 900000, z: c.z } }, pit.runways.airports[1]], relief: pit.runways.relief };
  const at = d => ({ position: { x: c.x - d, z: c.z } }), again = arrivalReminder(far);
  assert.equal(again(at(500000)), ''); assert.match(again(at(170000)), /dağlık/); assert.equal(again(at(160000)), '');
  assert.equal(arrivalReminder(pit.runways)(at(1000)), '', 'a short flight has just been told');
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

// ---- the search itself: what the plain way lacks, the other way has
{
  const lack = (m, route, top) => clearance(route.waypoints, { ...start(m), alt: 100 }, top, { skip: 4500, up: climbOut(100),
    near: (s, x, z) => Math.min(s, Math.hypot(x - route.approach.rw.x, z - route.approach.rw.z)) }).over;
  // hills behind both landing ends: neither end is open the plain way
  const m = pair(), c = m.runways.airports[1].center.x, plainWay = plan(m);
  const top = highest(ridge(c - 36000, c - 27000, 1900), ridge(c + 27000, c + 36000, 1900));
  assert.ok(lack(m, plainWay, top) > 150);
  useRelief(m.runways, { top });
  const over = plan(m);
  assert.ok(lack(m, over, top) < 90 && over.approach.ground < 90, [lack(m, over, top), over.approach.over, over.approach.ground].join());
  assert.equal(routeWarning(m.runways, a320neo), '');

  // a high plateau all the way to a ring of summits: height goes in circles
  const pit = pair(), ring = (x, z, r = 0) => { const d = Math.hypot(x - c, z); return d > 60000 - r && d < 110000 ? 3200 : 0; };
  useRelief(pit.runways, { top: ring });
  const round = plan(pit);
  assert.ok(round.user.some(p => p.via === 'BEKLE') && round.user.length <= 250, 'circles inside the ring');

  // a short flight cruises above what lies between the fields
  const high = pair();
  useRelief(high.runways, { top: ridge(100000, 130000, 6000) });
  assert.ok(Math.max(...plan(high).user.map(p => p.alt)) >= 6600);
  const near = pair(), wall = ridge(70000, 85000, 5000);
  useRelief(near.runways, { top: wall });
  assert.ok(lack(near, plan(near), wall) < 90);

  // a closed valley at the departure: told; a few metres are no reason for an early turn low over the ground
  const shut = pair();
  useRelief(shut.runways, { top: (x, z, r = 0) => { const d = Math.hypot(x, z); return d > 9000 - r && d < 30000 ? 4500 : 0; } });
  plan(shut);
  assert.match(routeWarning(shut.runways, a320neo), /Kalkış yolunda dağ/);
  const from = { x: 0, z: 0, heading: Math.PI / 2 }, climb = { x: 80000, z: 0, alt: 6000 }, usual = departureVectors(from, climb, 100);
  let kept = 0;
  for (let h = 300; h < 2600; h += 50) for (const reach of [4000, 12000, 1e9]) {
    const hill = ridge(9000, 12000, h, reach), out = clearDeparture(from, climb, 100, hill);
    const least = clearDeparture(from, climb, 100, hill).over;
    if (out.length === usual.length && out.every((p, i) => p.x === usual[i].x && p.z === usual[i].z)) { if (out.over > 0) kept++; continue; }
    const s = 80000, bare = clearance([...usual, climb], { x: 0, z: 0, alt: 100, low: true }, hill, { near: d => d, skip: 4500,
      up: climbOut(100, [14500, 14500 + 11000]) }).over;
    assert.ok(least <= 0 || least < bare - 25 + 1e-6, 'an early turn gains ' + (bare - least) + ' of ' + s);
  }
  console.log('PASS arrival, cruise and departure searches,', kept, 'plain ways kept');
}

// ---- the map while a point is dragged; the steps of a fighter and a helicopter
{
  let asked = 0;
  const m = pair(), c = m.runways.airports[1].center.x, hills = highest(ridge(c - 36000, c - 27000, 1900), ridge(c + 27000, c + 36000, 1900));
  useRelief(m.runways, { top: (...a) => { asked++; return hills(...a); } });
  const route = plan(m), p = route.user.find(w => !w.via && !w.departure);
  asked = 0;
  assert.ok(route.move(p.id, p.x + 2000, p.z + 2000, true) && asked === 0, 'no search under the finger');
  const { x, z } = p;
  assert.ok(route.move(p.id, x, z) && asked > 0 && route.approach.ground < 90);

  for (const spec of [f16, uh60]) {
    const n = pair(), b = n.runways.airports[1], first = plan(pair(), spec).approach.rw.ident;
    const shut = first === '09' ? ridge(b.center.x - 11000, b.center.x - 7000, 1500) : ridge(b.center.x + 7000, b.center.x + 11000, 1500);
    useRelief(n.runways, { top: highest(ridge(80000, 150000, 2500), shut) });
    const r = plan(n, spec), steps = r.user.filter(w => w.via).length;
    if (spec === f16) assert.notEqual(r.approach.rw.ident, first);
    assert.ok(steps > 0);
    const over = clearance(r.waypoints, { ...start(n), alt: 100 }, ridge(80000, 150000, 2500), { dive: true, skip: 4500,
      up: () => spec === uh60 ? .075 : .11, near: (s, X, Z) => Math.min(s, Math.hypot(X - r.approach.rw.x, Z - r.approach.rw.z)) }).over;
    assert.ok(over <= 0, spec.id + ' lacks ' + over);
    // a point put into the cruise stays before the steps; another landing end takes the old steps away
    const added = r.add(60000, 9000, { alt: 5000 });
    assert.ok(r.user.indexOf(added) < r.user.findIndex(w => w.via));
    const [i, j] = [r.user.findIndex(w => w.via), r.user.findLastIndex(w => w.via)];
    assert.equal(j - i + 1, steps);
    // picked on the chart: the way down to the other end is planned anew, the warning goes by it
    const old = r.approach.rw, other = runwayEnds(n.runways).find(e => e.airport === old.airport && e.name !== old.name);
    const ids = new Set(r.user.filter(w => w.via).map(w => w.id));
    r.setApproach(other, spec.category);
    assert.ok(r.user.includes(added) && r.user.filter(w => w.via).length > 0 && !r.user.some(w => ids.has(w.id)));
    assert.equal(r.approach.rw, other);
    assert.ok(Math.abs(r.user.at(-1).x - other.x) < 60000 && r.approach.least > 60 === !n.runways.relief.warn(r.approach), spec.id + ' ' + r.approach.least);
    r.setApproach(old, spec.category);
    assert.equal(n.runways.relief.warn(r.approach), '');
    r.setApproach({ ...other, airport: 'XXXX' }, spec.category);
    assert.ok(!r.user.some(w => w.via) && r.user.includes(added), 'another airport: no steps of this one');
  }
  console.log('PASS dragging stays cheap, fighter and helicopter steps belong to the approach');
}

// ---- records without or with an impossible field elevation
assert.equal(worldAnchor(field('ZSTX', 29.733, 118.256, null), field('BBBB', 30, 120)).runways.airports[0].runways[0].ends[0].elevation, 134);

// ---- no runway to land on: high all the way to the field; the ceiling; a start in the air; a heavy airliner's climb
{
  const small = field('BBBB', 45, 13), over = ridge(60000, 175000, 3600);
  small.runways[0].lengthM = 1500; small.runways[0].a.lon = 12.991; small.runways[0].b.lon = 13.009;
  for (const spec of [f16, uh60]) {
    const m = worldAnchor(field('AAAA', 45, 10), small);
    useRelief(m.runways, { top: over });
    const route = plan(m, spec), c = m.runways.airports[1].center;
    if (spec === f16) assert.ok(!route.approach, 'no landing end');
    const way = clearance(route.waypoints.map(p => ({ x: p.x, z: p.z, alt: route.altFor(p) })), { ...start(m), alt: 100 }, over,
      { near: s => s, skip: 20000, dive: true, up: () => spec === f16 ? .11 : .075 });
    assert.ok(way.least > 100, spec.id + ' ' + way.least + ' m over the ridge');
    assert.doesNotMatch(routeWarning(m.runways, spec), /dağ/);
    const last = route.waypoints.at(-1);
    assert.ok(Math.hypot(last.x - c.x, last.z - c.z) < 20000);

    const tall = worldAnchor(field('AAAA', 45, 10), small);
    useRelief(tall.runways, { top: ridge(60000, 175000, 15000) });
    const most = Math.max(...plan(tall, spec).waypoints.map(p => p.alt || 0));
    assert.ok(most <= spec.serviceCeiling, spec.id + ' is sent to ' + most + ' m');
    assert.match(routeWarning(tall.runways, spec), /dağlık/);
  }

  const strip = field('AAAA', 45, 10);
  strip.runways[0].lengthM = 1500; strip.runways[0].a.lon = 9.991; strip.runways[0].b.lon = 10.009;
  const world = () => worldAnchor(strip, field('BBBB', 45, 13)), m = world(), air = m.spawns.find(s => s.id === 'WORLD-AIR-AAAA'), east = Math.sin(air.heading);
  assert.ok(Math.abs(Math.abs(east) - 1) < .001, 'it flies along the runway');
  useRelief(m.runways, { top: ridge(14000, 20000, 3000) });
  const route = createRoute();
  startWorldRoute(route, m.runways, air, 'BBBB', 'airliner', {}, 'a320neo');
  const out = route.waypoints.filter(p => p.departure === 'ÇIKIŞ');
  assert.ok(out.length > 6, 'it climbs in a circle first');
  assert.equal(routeWarning(m.runways, a320neo, air, true), '');
  const free = world(), direct = createRoute();
  useRelief(free.runways, { top: () => 60 });
  startWorldRoute(direct, free.runways, free.spawns.find(s => s.id === air.id), 'BBBB', 'airliner', {}, 'a320neo');
  assert.ok(!direct.waypoints.some(p => p.departure), 'and flies straight on over level land');

  const height = (e, load, to) => { const up = climbOut(e, null, load); let h = 0; for (let s = 0; s < to; s += 100) h += up(s) * 100; return h; };
  for (const [e, load, at, flown] of [[0, { big: true, heavy: 1 }, 9000, 438], [2600, { big: true, heavy: 1 }, 10000, 178],
    [3300, { big: true, heavy: 1 }, 12000, 180], [3300, { heavy: 1 }, 10000, 213], [0, { heavy: 0 }, 8000, 533]])
    assert.ok(height(e, load, at) < flown + 25 && height(e, load, at) > flown * .55, [e, at, height(e, load, at), flown].join(' '));
  console.log('PASS no landing end, ceilings, starts in the air, heavy climbs');
}

// ---- ground that no height of the points cures (under the leg into the fixed first fix) does not lift the way again and again
{
  const rw = { x: 0, z: 0 }, fix = { x: 17000, z: 0, alt: 800 }, begin = { x: 200000, z: 0, alt: 6000 };
  const line = () => [120000, 80000, 50000, 23000].map(x => ({ x, z: 0, alt: 600 + (x - 17000) * .04 }));
  const wall = ridge(17500, 18500, 3000);
  for (const dive of [false, .3, true]) {
    const points = line(), state = raise(points, begin, fix, wall, rw, { dive });
    assert.ok(state.ground > 1000, 'it is reported');
    assert.ok(points.at(-1).alt < 1500 && points[0].alt < 5500, 'and the way stays low: ' + points.map(p => Math.round(p.alt)));
  }
  console.log('PASS what cannot be cleared does not lift the way');
}

// ---- the limits of the two warnings
{
  const text = plan => routeWarning({ airports: pair().runways.airports, relief: { plan } }, a320neo, undefined, true);
  for (const [plan, out, down] of [[{}, 0, 0], [{ departure: 91 }, 1, 0], [{ departure: 89 }, 0, 0], [{ departure: 20, out: 70 }, 1, 0],
    [{ departure: 0, out: 40 }, 0, 0], [{ departure: 20, out: 90 }, 0, 0], [{ arrival: 91 }, 0, 1], [{ arrival: 89, high: 1400 }, 0, 0],
    [{ down: 50 }, 0, 1], [{ down: 70 }, 0, 0], [{ high: 1600 }, 0, 0]]) {
    const said = text(plan), name = JSON.stringify(plan);
    assert.equal(/Kalkış yolunda dağ/.test(said), !!out, name); assert.equal(/çevresi dağlık/.test(said), !!down, name);
  }
  assert.match(text({ high: 1600 }), /Alçalmak için yer/); assert.doesNotMatch(text({ high: 1400 }), /Alçalmak için yer/);
  // (only the fixed-wing autopilot circles away from the hills)
  assert.match(text({ arrival: 91, category: 'airliner' }), /daire çizerek bekler/); assert.match(text({ high: 1600, category: 'fighter' }), /daire çizerek alçalıp/);
  assert.match(text({ arrival: 91, category: 'helicopter' }), /alçalmayı elle uç/); assert.match(text({ high: 1600, category: 'helicopter' }), /alçalmayı elle uç/);
  // (where no runway takes the aircraft the route ends over the field: nothing about a landing)
  const short = pair().runways.airports; for (const r of short[1].runways) r.length = r.width = 20;
  const hand = routeWarning({ airports: short, relief: { plan: { arrival: 91 } } }, a320neo, undefined, true);
  assert.match(hand, /uygun iniş pisti doğrulanamadı/); assert.match(hand, /daire çizerek bekler: o zaman elle uç/); assert.doesNotMatch(hand, /elle in/);
  const over = routeWarning({ airports: short, relief: { plan: { high: 1600 } } }, a320neo, undefined, true);
  assert.match(over, /daire çizerek bekler/); assert.doesNotMatch(over, /alçalıp iner|elle in/);
  console.log('PASS the limits of the warnings');
}

// ---- fighters and the helicopter are told of a trip beyond their fuel; another end picked on the chart is judged by its own way
{
  const spawn = { x: 0, z: 0 }, trip = km => ({ airports: [{ center: spawn }, { ...pair().runways.airports[1], center: { x: km * 1000, z: 0 } }] });
  for (const [id, category, near, far] of [['f16', 'fighter', 1500, 2200], ['uh60', 'helicopter', 400, 600]]) {
    assert.doesNotMatch(routeWarning(trip(near), { id, category }, spawn), /Yakıt/, id);
    assert.match(routeWarning(trip(far), { id, category }, spawn), /Yakıt/, id);
    assert.doesNotMatch(routeWarning(trip(far), { id, category }, spawn, true), /Yakıt/, id);
  }
  const end = { name: 'A' }, other = { name: 'B' }, runways = plan => ({ airports: [{ center: { x: 0, z: 0 } }, { center: { x: 9e5, z: 0 } }], relief: { plan } });
  const said = (plan, approach) => arrivalReminder(runways(plan))({ position: { x: 8e5, z: 0 } }, approach);
  assert.match(said({ arrival: 200 }, { rw: end, ground: 200, over: 200, least: 9 }), /dağlık/);
  assert.equal(said({ arrival: 200 }, { rw: other, ground: 0, over: 0, least: 304 }), '');
  assert.match(said({ arrival: 0 }, { rw: other, ground: 200, over: 200, least: 100 }), /dağlık/);
  // (no terrain came at all)
  assert.equal(arrivalReminder({ ...runways({}), relief: undefined })({ position: { x: 8e5, z: 0 } }, { rw: end, ground: 0, over: 0, least: Infinity }), '');
  console.log('PASS range of fighters and the helicopter, reminder of the end flown to');
}

// ---- a start in the air first gains speed, level: a ridge a steady climb would just clear asks for a turn
{
  const start = { x: 0, z: 0, heading: 0 }, climb = { x: 0, z: -200000, alt: 9000 };
  const wall = h => (x, z, r) => z - r < -8000 && z + r > -9500 && Math.abs(x) - r < 6000 ? h : 0;
  assert.equal(clearDeparture(start, climb, 3000, wall(2200), undefined, true).length, 0);
  const way = clearDeparture(start, climb, 3000, wall(2990), undefined, true);
  assert.ok(way.length > 0 && way.over <= 0, 'over ' + way.over);
  console.log('PASS a start in the air stays level until it has its speed');
}

// ---- a hill that leaves a few metres less than the 300 m asked for does not make the arrival longer
{
  const long = r => r.waypoints.reduce((sum, w, i, all) => i ? sum + Math.hypot(w.x - all[i - 1].x, w.z - all[i - 1].z) : 0, 0);
  const usual = long(plan(pair())), x = pair().runways.airports[1].center.x;
  let small = 0, much = 0;
  for (let h = 300; h < 3000; h += 25) {
    const m = pair(); useRelief(m.runways, { top: ridge(x - 34000, x - 30000, h) });
    const r = plan(m), { arrival } = m.runways.relief.plan;
    if (arrival > 0 && arrival <= 90) { small++; assert.ok(Math.abs(long(r) - usual) < 3000, h + ' m: ' + (long(r) - usual)); }
    if (long(r) > usual + 10000) much++;
  }
  assert.ok(small > 0 && much > 0, small + ' ' + much);
  console.log('PASS a few metres less make no detour');
}

// ---- another end or the same one picked in flight, near the field: straight in, not back to the start of the long final;
// picked before the start: the way down begins where it has room
for (const spec of [f16, uh60]) {
  const m = pair(); useRelief(m.runways, { top: ridge(80000, 150000, 1500) });
  const r = plan(m, spec), rw = r.approach.rw, sweep = d => ({ x: rw.x - rw.dx * d, z: rw.z - rw.dz * d });
  const cruise = r.user.find(w => w.descent);
  assert.ok(cruise);
  const other = runwayEnds(m.runways).find(e => e.airport === rw.airport && e.name !== rw.name);
  r.setApproach(other, spec.category, { ...r.env, flight: { onGround: true, altitude: 100 } });
  assert.ok(!r.user.includes(cruise) && r.user.some(w => w.via) && r.approach.over <= 0);
  while (r.hasActive && r.active < r.user.length) r.sequence();
  const at = sweep(15000); r.setPosition(at.x, at.z, rw.course);
  r.setApproach(rw, spec.category, { ...r.env, flight: { onGround: false, altitude: 900 } });
  assert.ok(!r.user.some(w => w.via) && r.approach.least > 200, spec.id);
  assert.ok(r.remaining() < 25000, spec.id + ' ' + r.remaining());
  // too high there for the short way: the long one, or the player is told
  r.setApproach(rw, spec.category, { ...r.env, flight: { onGround: false, altitude: 5500 } });
  assert.ok(r.approach.over <= 1500 || /Alçalma(ya|k için) yer/.test(m.runways.relief.warn(r.approach)), spec.id);
  assert.ok(r.user.some(w => w.via) || r.approach.over > 1500, spec.id);
  // the flight starts again from the runway: with the way down over the ridge, not the short one of the pick
  r.setApproach(rw, spec.category, { ...r.env, flight: { onGround: false, altitude: 900 } });
  assert.ok(!r.user.some(w => w.via));
  const s = start(m); r.restart(s.x, s.z, s.heading);
  assert.ok(r.active === 0 && r.user.some(w => w.via) && r.approach.rw === rw, spec.id);
  const again = clearance(r.waypoints, { ...s, alt: 100 }, ridge(80000, 150000, 1500), { dive: true, skip: 4500,
    up: () => spec === uh60 ? .075 : .11, near: (d, X, Z) => Math.min(d, Math.hypot(X - rw.x, Z - rw.z)) });
  assert.ok(again.over <= 0, spec.id + ' lacks ' + again.over + ' after a reset');
  // the tower's other runway plans the same route once more: one listener, not two
  startWorldRoute(r, m.runways, s, 'BBBB', spec.category, {}, spec.id);
  assert.equal(r._listeners.length, 1);
}
console.log('PASS an end picked near the field is flown from there, a reset flies the whole way again');

// ---- another end picked in the cruise: the leg to it begins at the aircraft, as its way down was checked
{
  const m = worldAnchor(field('AAAA', 45, 10), field('BBBB', 45, 17.6)); useRelief(m.runways, { top: () => 60 });
  const r = plan(m, f16), rw = r.approach.rw, other = runwayEnds(m.runways).find(e => e.airport === rw.airport && e.name !== rw.name);
  while (!r.activeWaypoint.descent) r.sequence();
  const at = { x: rw.x - 200000, z: rw.z + 9000 };
  r.setPosition(at.x, at.z, Math.PI / 2);
  r.setApproach(other, 'fighter', { ...r.env, flight: { onGround: false, altitude: 8000 } });
  const from = r.legFrom();
  assert.ok(r.user.some(w => w.via) && Math.hypot(from.x - at.x, from.z - at.z) < 1, 'from ' + from.x + ' ' + from.z);
  console.log('PASS an end picked in the cruise is flown from the aircraft');
}

// ---- an airliner on its final picks that end again: what the way there lacked no longer counts
{
  const m = pair(), c = m.runways.airports[1].center;
  useRelief(m.runways, { top: (x, z, r = 0) => { const d = Math.hypot(x - c.x, z - c.z); return d > 24000 - r && d < 60000 ? 6000 : 0; } });
  const r = plan(m), rw = r.approach.rw, d = 12000;
  assert.notEqual(routeWarning(m.runways, a320neo), '');
  r.setPosition(rw.x - rw.dx * d, rw.z - rw.dz * d, rw.course);
  r.setApproach(rw, 'airliner', { ...r.env, flight: { onGround: false, altitude: 100 + (d + 300) * rw.gsTan, agl: 600, ias: 80, groundSpeed: 80, airspeed: 80 } });
  assert.equal(m.runways.relief.warn(r.approach), '');
  console.log('PASS no warning on the final');
}

// ---- fields too near each other for steps down: no way around the ground, but the player is told
for (const [spec, lon, hill, low] of [[f16, 11, [25000, 55000, 3000], 300], [uh60, 10.33, [10000, 16000, 1500], 120]]) {
  const told = top => { const m = worldAnchor(field('AAAA', 45, 10), field('BBBB', 45, lon)); useRelief(m.runways, { top }); plan(m, spec); return routeWarning(m.runways, spec); };
  assert.match(told(ridge(...hill)), /dağlık/, spec.id);
  assert.equal(told(() => 60), '', spec.id);
  assert.equal(told(ridge(hill[0], hill[1], low)), '', spec.id + ': a hill well under the way is none');
}
console.log('PASS a short flight over a mountain is told');

// ---- no relief under the ice of Greenland, so none for Iceland either: the player is told
{
  // (the installed map has the 90 m cell of the field itself there: that alone is not enough)
  const page = gzipSync(new Uint8Array(451 * 451).fill(20)), cell = gzipSync(new Uint8Array(1200 * 1200 * 2)), has = k => k.startsWith('relief42/') || k === 'v1/dem/161/24.gz';
  const told = async m => { await prepareRoute(m.runways, m.utm, {}, { has, read: async k => k[0] === 'r' ? page : cell }); return /Arazi verisi/.test(routeWarning(m.runways, a320neo)); };
  assert.equal(await told(pair()), false);
  const north = field('BIAR', 65.66, -18.07); north.runways[0].a.lon -= .02; north.runways[0].b.lon += .02;
  assert.equal(await told(worldAnchor(field('EGLL', 51.47, -.45), north)), true);
  console.log('PASS a field without terrain data is told');
}

// ---- the HUD shows one message at a time: src/app/main.js tells of the mountains and of the fuel in one, after the start message
{
  const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8'), body = main.match(/  warnRoute = \(\) => \{[\s\S]*?\n  \};\n/)[0];
  assert.match(main.slice(main.lastIndexOf('onboarding.begin(')), /^[^\n]*\n  warnRoute\(\);/);
  const run = (said, state, resumed) => {
    const shown = [];
    new Function('map', 'runways', 'state', 'hud', '$t', 'resumed', `let warnRoute, routeWarned = '';\n${body}warnRoute(); warnRoute();`)(
      { module: { routeWarning: () => said } }, {}, { choice: { destination: 'BBBB' }, ...state }, { showMessage: text => shown.push(text) }, text => text, resumed);
    return shown;
  };
  const short = { dispatch: { rangeWarning: true } };
  const both = run('Dağ var.', short);
  assert.ok(both.length === 1 && /^Dağ var\. Yakıt/.test(both[0]), both.join());
  assert.match(run('', short)[0], /^Yakıt/);
  assert.deepEqual(run('Dağ var.', { ...short, fuelUnlimited: true }), ['Dağ var.']);
  assert.deepEqual([run('', {}), run('Dağ var.', short, {})], [[], []]);
  console.log('PASS mountains and fuel in one message');
}

// The displays say what the aircraft does: after a restart, with a failed engine, on the glide slope, on every map (src/avionics with
// the real flight models and the real map data).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDisplay, draw } from './small-canvas.mjs';
import { makeWorld } from './sim-worker-world.mjs';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { createRoute, findRunwayEnd } from '../src/nav/route.js';

const FLAT = { runways: { airports: [] }, getGroundHeight: () => 0, isWater: () => false, isOnRunway: () => true, getObstacleHeight: () => -Infinity, hitTest: () => null };
const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const PAGE = [1000, 1000];
async function aircraft(id, start, world = FLAT, options = { failureSeed: 1 }) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, m = createFixedWingModel(spec, options);
  m.reset({ x: 0, z: 0, heading: 0, altitude: 3000, speed: spec.spawnSpeed, ...start }, world);
  const input = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, brake: 0 };
  return { m, spec, input, fly: (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) m.step(1 / 60, input, world); } };
}

{ // ---- a restart: the highest g belongs to the flight before
  const state = (over) => ({ resets: 0, onGround: false, agl: 1500, altitude: 1500, position: { x: 0, y: 1500, z: 0 }, velocity: { x: 0, y: 0, z: -100 }, heading: 0, pitch: 2, roll: 0, gForce: 1, airspeed: 120, ias: 115,
    gear: 1, gearHandleDown: true, engines: [{ n1: 0.8, fuelFlow: 0.33, ff: 1200 }, { n1: 0.8, fuelFlow: 0.33, ff: 1200 }], fuel: 5000, ...over });
  const g = state({ gForce: 7.4 }), hud = createDisplay('f16.hud');
  assert.ok(draw(hud, g, FLAT, 2).words.includes('7.4'), 'the F-16 HUD shows the highest g');
  Object.assign(g, { gForce: 1, resets: 1 });
  assert.ok(!draw(hud, g, FLAT, 2).words.includes('7.4'), 'not after a restart');
}
{ // ---- fuel used while the display was not looked at (drawn every two seconds then); a restart starts it over
  const { m, fly } = await aircraft('a320neo', {}), sd = createDisplay('a320.sd'), from = m.fuel;
  sd.watched = true; sd.lastSeen = -1e9; draw(sd, m, FLAT, 120, fly); sd.watched = false;
  const used = () => draw(sd, m, FLAT, 1, null, PAGE).texts.filter((e) => Math.abs(e.y - 185) < 3).map((e) => +e.s).filter(Number.isFinite).reduce((x, y) => x + y, 0);
  const sum = used(), burnt = from - m.fuel;
  assert.ok(Math.abs(sum - burnt) < burnt * 0.12 + 20, `F.USED ${sum} kg of ${burnt.toFixed(0)} burnt`);
  const gw = +draw(sd, m, FLAT, 1, null, PAGE).near(930, 936)[0];
  assert.equal(gw, Math.round(m.mass / 100) * 100, 'GW is what the aircraft weighs');
  m.resets = (m.resets || 0) + 1; assert.ok(used() < 20, `F.USED after a restart: ${used()} kg`);
}
{ // ---- a stopped engine burns nothing and cools down; the other one is as before
  const { m, fly } = await aircraft('b737', {}), eicas = createDisplay('b737.eicas'); fly(5);
  const page = () => { const p = draw(eicas, m, FLAT, 12, fly, PAGE).texts.filter((e) => Math.abs(e.y - 790) < 5 && /^\d\.\d\d$/.test(e.s)); return p.sort((a, b) => a.x - b.x).map((e) => +e.s); };
  const sound = page(); assert.equal(sound.length, 2); assert.ok(Math.min(...sound) > 0.5, `${sound}`);
  m.failures.inject('engine', { index: 1, restartable: false }); fly(30); assert.ok(m.engines[1].out && m.engines[1].n1 > 0.05, 'the wind turns it');
  const one = page(); assert.ok(one[0] > 0.5 && one[1] < 0.02, `fuel flow with engine 2 out: ${one}`);
}
{ // ---- F-22: failures are on the ICAWS
  for (const [name, line, inject] of [
    ['nothing', 'NO ALERTS', () => {}],
    ['fire', 'L ENG FIRE', (m) => m.failures.inject('fire', { index: 0, delay: 60 })],
    ['engine out', 'R ENG FAIL', (m) => m.failures.inject('engine', { index: 1, restartable: false })],
    ['hydraulics', 'HYD A', (m) => m.failures.inject('hydraulic', { systems: ['A', 'B'] })],
  ]) {
    const { m, fly } = await aircraft('f22', { altitude: 5000 }); fly(2); inject(m); fly(15);
    const words = draw(createDisplay('f22.ufd.icaws'), m, FLAT, 3, fly).words;
    assert.ok(words.includes(line), `${name}: ${words.join(' | ')}`); if (name !== 'nothing') assert.ok(!words.includes('NO ALERTS'), name);
  }
}
{ // ---- the flight director while the autopilot flies the glide slope: in the middle, up when it is below the slope
  const world = makeWorld('sf', 4), rw = findRunwayEnd(world.runways, 'KSFO 28R');
  for (const [id, type, length] of [['a320neo', 'a320.pfd', [220, 240]], ['b737', 'b737.pfd', [220, 240]]]) {
    const { m, input, fly } = await aircraft(id, { x: rw.x - 14000 * rw.dx, z: rw.z - 14000 * rw.dz, altitude: rw.elevation + 760, speed: 85, heading: rw.course }, world, {});
    input.throttle = 0.5; fly(1); m.command('autopilot'); m.command('flapsDown'); m.command('flapsDown'); fly(5); m.command('gear');
    const pfd = createDisplay(type), bar = (flight = m, step = fly) => {
      const h = draw(pfd, flight, world, 1, step, PAGE).lines.filter((l) => l.length === 2 && Math.abs(l[0][1] - l[1][1]) < 0.01 && length.some((w) => Math.abs(Math.abs(l[0][0] - l[1][0]) - w) < 1));
      return h.length ? h[0][0][1] : null;
    };
    const seen = [];
    for (let t = 0; t < 70; t++) { const y = bar(); if (t >= 30 && /G\/S|LAND/.test(m.autopilot.mode || '') && y !== null) seen.push(y); }
    assert.ok(seen.length > 20, `${id}: ${seen.length} s on the glide slope, ${m.autopilot.mode}`);
    const mid = seen.slice().sort((a, b) => a - b)[seen.length >> 1];
    assert.ok(Math.max(...seen) - Math.min(...seen) < 25 && Math.abs(mid - 480) < 70, `${id}: the pitch bar at ${Math.min(...seen).toFixed(0)} to ${Math.max(...seen).toFixed(0)}`);
    const low = new Proxy(m, { get: (o, k) => (k === 'altitude' ? o.altitude - 25 : k === 'position' ? { x: o.position.x, y: o.position.y - 25, z: o.position.z } : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
    const y = bar(low, null);
    assert.ok(y < mid - 5, `${id}: 25 m below the slope the bar asks for up (at ${y?.toFixed(0)}, middle ${mid.toFixed(0)})`);
    // the altitude the pilot selected stays selected on the way down to the runway (it read 0)
    const sel = Math.round(m.autopilot.altitude / 0.3048), shown = draw(pfd, m, world, 1, fly, PAGE).words;
    assert.ok(Math.abs(sel - 2500) < 60, `${id}: ${sel} ft selected on the glide slope`);
    assert.ok(shown.includes(String(Math.round(sel / 100) * 100)) || shown.join('').includes(String(Math.round(sel / 100) * 100)), `${id}: the PFD shows ${sel} ft`);
    if (id === 'a320neo') { const fcu = draw(createDisplay('a320.fcu'), m, world, 1, fly, [1000, 140]).words; assert.ok(fcu.includes('02500'), `the FCU shows ${fcu.join(' ')}`); }
    console.log(`${id}: pitch bar on the glide slope at ${Math.min(...seen).toFixed(0)}…${Math.max(...seen).toFixed(0)} of 1000`);
  }
}
{ // ---- the terrain picture covers the map that is flown
  for (const map of ['sf', 'ist']) {
    const region = read(`data/${map}/region.json`), runways = read(`data/${map}/runways.json`), box = region.local;
    for (const type of ['a320.nd', 'b737.nd']) {
      const at = runways.airports[0].center, f = { onGround: false, agl: 1000, altitude: 1000, position: { x: at.x, y: 1000, z: at.z }, velocity: { x: 0, y: 0, z: -100 }, heading: 0, pitch: 2, roll: 0, airspeed: 100, ias: 95, gear: 1, gearHandleDown: true, engines: [{ n1: 0.5 }, { n1: 0.5 }], fuel: 5000 };
      const page = draw(createDisplay(type), f, { region, runways, isWater: () => false, getGroundHeight: () => 700 }, 40), terrain = page.images.find((i) => i.box.length === 4 && i.box[2] > 1000);
      assert.ok(terrain, `${map} ${type} draws terrain`);
      const [x, z, w, h] = terrain.box;
      assert.ok(x <= box.minX && z <= box.minZ && x + w >= box.maxX && z + h >= box.maxZ, `${map} ${type}: terrain x ${x} to ${x + w}, z ${z} to ${z + h}, map ${JSON.stringify(box)}`);
    }
  }
}
{ // ---- the 737's PROGRESS page follows the route that is drawn on the map
  const world = makeWorld('sf', 4), rw = findRunwayEnd(world.runways, 'KSFO 28R'), { m, spec, fly } = await aircraft('b737', { x: 5000, z: 4000, heading: 337, altitude: 1800, speed: 130 }, world, {});
  const route = createRoute(), cdu = createDisplay('b737.cdu');
  m.setRoute(route); route.setPosition(5000, 4000, 337); route.setApproach(rw, spec.category, { groundAt: () => 4 }); fly(2);
  let words = draw(cdu, m, world, 3).words.join(' ');
  assert.ok(/KSFO/.test(words), `DEST with an approach to KSFO: ${words}`);
  route.clear(); fly(1); words = draw(cdu, m, world, 3).words.join(' ');
  assert.ok(/K[A-Z]{3}/.test(words), `without a route the nearest airport, as before: ${words}`);
}
{ // ---- the F-16's position: east in İstanbul
  const { setGeoRegion } = await import('../src/geo.js'), { createUtm } = await import('../src/maps/utm.js'), { STEERPOINTS } = await import('../src/avionics/nav.js');
  const f = { onGround: false, agl: 1500, altitude: 1500, position: { x: STEERPOINTS[1].x, y: 1500, z: STEERPOINTS[1].z }, velocity: { x: 0, y: 0, z: -200 }, heading: 0, pitch: 2, roll: 0, airspeed: 200, ias: 190, gear: 0, engines: [{ n1: 0.9 }], fuel: 3000 };
  const lines = () => {      // (the page comes up for a few seconds when the next steerpoint is taken)
    const ded = createDisplay('f16.ded'), seen = [];
    for (const p of [...STEERPOINTS, ...STEERPOINTS]) { Object.assign(f.position, { x: p.x, z: p.z }); seen.push(...draw(ded, f, FLAT, 1).words.filter((s) => /LAT|LNG/.test(s))); }
    return seen.slice(0, 2);
  };
  const west = lines(), region = read('data/ist/region.json'); setGeoRegion(region, createUtm(region.crs));
  const east = lines();
  assert.ok(west.some((s) => /LNG {2}W/.test(s)) && west.some((s) => /LAT {2}N/.test(s)), west.join(' | '));
  assert.ok(east.some((s) => /LNG {2}E/.test(s)) && east.some((s) => /LAT {2}N/.test(s)), east.join(' | '));
  assert.deepEqual(west.map((s) => s.length), east.map((s) => s.length), 'the layout stays');
}
console.log('PASS displays after a restart, with failures, on the glide slope, on both maps and on a route');
process.exit(0);

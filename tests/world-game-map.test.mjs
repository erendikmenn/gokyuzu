// node tests/world-game-map.test.mjs [--snapshot | --all]
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { findApproach, runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { landingEnds, runwayUnder } from '../src/flight/assist.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import a350 from '../src/aircraft/a350/spec.js';
import { createWorldAirports, distanceM, runwaySuitability } from '../src/maps/world-airports/index.js';
import { startOptions } from '../src/maps/world/plan-gate.js';
import { isPavedSurface } from '../src/maps/world-airports/runways.js';
import { regionalWidths } from '../src/maps/world/widths.js';

const close = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, a + ' != ' + b);
const strip = { a: { lat: 41.015, lon: 29 }, b: { lat: 40.985, lon: 29 }, aIdent: '18', bIdent: '36',
  geometry: 'precise', lengthSource: 'reported', lengthM: 3300, widthM: 45, surface: 'CON', elevationM: 80 };
const hub = { id: 'LTFM', icao: 'LTFM', iata: 'IST', name: 'İstanbul', lat: 41, lon: 29, elevationM: 99,
  runways: [{ ...strip, aIdent: '18R', bIdent: '36L', surface: 'GRASS', widthM: 20 },
    { ...strip, geometry: 'estimated' }, { ...strip, widthM: null }, strip] };
const alias = { id: 'XY-1', icao: 'XXXX', name: 'Date line', lat: -10, lon: 179.999, elevationM: 1234,
  runways: [{ ...strip, aIdent: '09', bIdent: '27', a: { lat: -10, lon: 179.984 }, b: { lat: -10, lon: -179.986 },
    elevationM: null }] };
const empty = { id: 'ZZ-2', name: 'Empty', lat: 50, lon: -1, elevationM: -25, runways: [hub.runways[1]] };
const fields = [hub, alias, empty];
const codes = fields.flatMap(f => [...new Set([f.id, f.icao].filter(Boolean))].map(c => [c, f.id, 'XX', '1']));
let prepared = 0, nameReads = 0;
const catalog = async path => {
  assert.ok(prepared, 'prepareWorldData must finish before the first catalog read');
  if (path.endsWith('/manifest.json')) return { schema: 1, revision: 'a'.repeat(64), tileDegrees: 4,
    countries: {}, codes: ['L', 'X', 'Z'], tiles: { 1: fields.length } };
  if (path.includes('/codes/')) return codes;
  if (path.endsWith('/tiles/1.json')) return fields;
  if (path.endsWith('/names.json')) nameReads++;
  assert.fail('unexpected catalog read ' + path);
};
globalThis.fetch = () => assert.fail('unexpected fetch');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null }, configurable: true });
globalThis.irtifaStageGame = 'true';
assert.equal((await import('../src/maps/index.js?disabled')).isMapId('world'), false);
globalThis.irtifaStageGame = true;
globalThis.location = { hostname: 'localhost', pathname: '/', search: '?map=world&experimental=1&from=xxxx&telemetry=0',
  replace() { assert.fail('game should not redirect to the preview'); } };
const { hudHeading, hudRouteLeg } = await import('../src/ui/hud.js');
globalThis.window = globalThis;
const maps = await import('../src/maps/index.js');
const { worldAnchor } = await import('../src/maps/world/game-map.js');
const { REGION, localToLonLat, lonLatToLocal } = await import('../src/geo.js');
const nav = await import('../src/avionics/nav.js');
const { shared } = await import('../src/ui/shared.js');
assert.ok(maps.isMapId('world'));
assert.equal(maps.pickMap(new URLSearchParams(location.search)), 'world');
assert.equal(maps.pickMap(new URLSearchParams('map=tr&from=xxxx')), 'tr');
assert.equal(maps.pickMap(new URLSearchParams('from=XY-1')), 'world');
assert.equal(maps.pickMap(new URLSearchParams()), 'sf'); // keep the established first visit
assert.equal(maps.pickMap(new URLSearchParams('aircraft=f16')), 'sf');

// Distant local north is not the route grid's north. Confirm a projected
// true-north vector at the destination, independently of the aircraft model.
const across = worldAnchor(hub, { ...hub, id: 'KSFO', icao: 'KSFO', lat: 37.61, lon: -122.37,
  runways: [{ ...strip, a: { lat: 37.595, lon: -122.37 }, b: { lat: 37.625, lon: -122.37 } }] });
const [sx, sy] = across.utm.fwd(-122.37, 37.61);
const [nx, ny] = across.utm.fwd(-122.37, 37.61001);
const off = across.runways.headingOffset(sx, -sy);
assert.ok(Math.abs(off) > 90);
close(Math.atan2(nx-sx,ny-sy) * 180/Math.PI + off, 0, .001);
close(off + across.runways.variationAt(sx, -sy), 0);
const north = Math.atan2(nx-sx,ny-sy) * 180/Math.PI;
assert.equal(hudHeading(north, off), '000');
assert.equal(hudHeading(north - .2, off), '000');
assert.equal(hudHeading(north + 90, off), '090');
assert.equal(hudHeading(north - 90, off), '270');
assert.equal(hudHeading(44.9), '045');

// Consecutive LNAV samples are a single chart leg. A stationary handoff
// restores that same leg without requiring takeoff or a new flight plan.
const curve = { valid:true, index:0, count:4, kind:'wpt', dist:926, brg:150, trackCmd:Math.PI/2,
  route:{ waypoints:[{via:'DÖNÜŞ', hiddenFix:true, x:0, z:0}, {via:'DÖNÜŞ', hiddenFix:true, x:1852, z:0},
    {via:'DÖNÜŞ', x:1852, z:3704}, {kind:'if', x:100, z:100}] } };
assert.equal(hudRouteLeg(curve, true, 9), '');
assert.equal(hudRouteLeg(curve, false, 9), 'DÖNÜŞ 1/2 · 3,5 NM · 099°');
assert.equal(hudRouteLeg({...curve, index:1}, false, 9, true), '1/2 · 2,5 NM · 099°');
assert.equal(hudRouteLeg({...curve, index:3, kind:'if', name:'IF'}, false, 9), 'IF 2/2 · 0,5 NM · 159°');
assert.equal(hudRouteLeg({...curve, route:null}, false, 9), '1/4 · 0,5 NM · 159°');
assert.deepEqual(structuredClone(across.runways), across.runways);
const anchor = worldAnchor(hub);
assert.deepEqual(anchor.field.runways, [strip, hub.runways[0]]);
assert.equal(hub.runways.length, 4);
assert.deepEqual(anchor.region.origin, { lat: 41, lon: 29 });
assert.deepEqual(anchor.region.originUTM, [0, 0]);
const [apt] = anchor.runways.airports, [rw] = apt.runways, [a, b] = rw.ends;
assert.equal(apt.elevation, 99);
assert.equal(rw.id, '18/36');
assert.equal(rw.elevation, 80);
assert.equal(rw.surface, 'CON');
assert.equal(rw.width, 45);
assert.ok(a.z < 0 && b.z > 0);
close(a.headingTrue, 180);
close(Math.cos(b.headingTrue * Math.PI / 180), 1);
close(rw.length, Math.hypot(a.x - b.x, a.z - b.z));
assert.notEqual(rw.length, strip.lengthM);
assert.deepEqual(structuredClone(anchor.runways), anchor.runways);
const [start] = anchor.spawns, final = anchor.spawns.at(-1);
assert.equal(start.airport, 'LTFM');
close(start.z - a.z, 55);
assert.ok(final.airborne && final.final);
const end = findApproach(anchor.runways, final.x, final.z, final.heading);
assert.equal(end.name, 'LTFM 18');
close(final.altitude, end.elevation + 9300 * end.gsTan);
assert.equal(anchor.defaultSpawns.a350, start.id);
assert.ok(anchor.spawns.every(s => maps.mapOfId(s.id) === 'world'));
assert.equal(runwayEnds(anchor.runways).length, 4);
checkFlight(anchor);
// When no 45 m strip exists, prefer one usable by a standard airliner over a longer narrow one.
const narrow = { ...strip, aIdent: '18R', bIdent: '36L', widthM: 30 };
const normal = { ...strip, lengthM: 3100, widthM: 40 };
assert.equal(worldAnchor({ ...hub, runways: [narrow, normal] }).field.runways[0], normal);
const backup = { ...strip, aIdent: '17R', bIdent: '35L' };
const approach = worldAnchor({ ...hub, runways: [backup, normal] });
assert.match(approach.spawns.at(-1).name, / 18 son yaklaşma/);

// Only replace the parent build's bootstrap. Exercise the real catalog, registry and nav hooks.
globalThis.prepareTestData = async () => {
  await new Promise(resolve => setImmediate(resolve));
  prepared++;
  globalThis.irtifaStage = { catalog };
};
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier === './game-data.js' && context.parentURL.endsWith('/world/game-map.js'))
    return { shortCircuit: true, url: 'data:text/javascript,export const prepareWorldData = globalThis.prepareTestData' };
  return next(specifier, context);
} });
Object.assign(maps.mapHooks, { AIRPORTS: { KSFO: {} }, AIRPORT_ORDER: ['KSFO'], BRIDGES: [{}],
  TOWERS: { KSFO: {} }, TIPS: ['Golden Gate', 'test'], TOUCH_TIPS: [], setNavData: nav.setNavData });
const [first, same] = await Promise.all([maps.loadMap('world'), maps.loadMap('world')]);
assert.equal(prepared, 1);
assert.equal(first.runways, same.runways);
const { map } = first;
assert.equal(map.field.id, alias.id);
for (const credits of [map.creditsLine, map.credits.flat().join(' ')]) {
  assert.equal(credits.split('SWISSIMAGE © swisstopo').length, 2);
  for (const text of ['USGS 3DEP', 'USDA NAIP', 'OpenStreetMap', 'Microsoft Global ML Building Footprints', 'CDLA-Permissive-2.0'])
    assert.ok(credits.includes(text), text);
}
assert.equal(map.utm, map.module.utm);
assert.equal(maps.useMap('world'), map);
assert.equal(maps.activeMap(), map);
assert.equal(nav.navOrigin.icao, 'XXXX');
assert.deepEqual(nav.LANDMARKS, []);
assert.deepEqual(nav.traffic(0), []);
assert.equal(nav.STEERPOINTS[0].name, 'XXXX');
assert.deepEqual(maps.mapHooks.AIRPORT_ORDER, ['XXXX']);
assert.deepEqual(maps.mapHooks.BRIDGES, []);
assert.deepEqual(maps.mapHooks.TOWERS, {});
assert.deepEqual(maps.mapHooks.TIPS, ['test']);
const east = lonLatToLocal(-179.986, -10);
assert.ok(east.x > 1600 && east.x < 1700);
assert.ok(distanceM(localToLonLat(east.x, east.z), alias.runways[0].b) < .001);
assert.equal(first.runways.airports[0].runways[0].elevation, alias.elevationM);

const second = await map.selectAirport(empty.id);
assert.equal(second.map, map);
assert.equal(map.field.id, empty.id);
assert.equal(second.spawns.length, 1);
assert.ok(second.spawns[0].airborne && second.spawns[0].altitude > 0);
assert.equal(second.runways.airports[0].runways.length, 0);
checkFlight(second);
assert.equal(REGION.origin.lon, -1);
assert.equal(nav.navOrigin.icao, empty.id);
assert.equal(shared.runways, second.runways);
assert.deepEqual(nav.navData(second).airports.map(a => a.icao), [empty.id]);
await assert.rejects(map.selectAirport('../bad'));
const cached = await maps.loadMap('world');
assert.equal(cached.runways, second.runways);
assert.equal(cached.spawns, second.spawns);
assert.equal(prepared, 1);
await Promise.all([map.selectAirport('LTFM'), map.selectAirport('XY-1')]);
// A timed-out resume may finish its lookup after the loading screen.
const abortSelection = new AbortController();
const lateChoice = map.selectAirport('LTFM', null, abortSelection.signal);
abortSelection.abort();
await lateChoice;
assert.equal(map.field.id, 'XY-1', 'an abandoned selection cannot overwrite the active airport');

assert.equal(map.field.id, 'XY-1');
assert.deepEqual(Object.keys(maps.mapHooks.AIRPORTS), ['XXXX']);

// A flight between two fields reads the ground around both before it is planned, and all the way for a fighter or a helicopter.
{
  await map.selectAirport('XY-1', 'LTFM');
  const read = async id => {
    const pages = new Set();
    globalThis.irtifaHasAsset = key => key.startsWith('relief42/');
    globalThis.irtifaSurface = async key => { pages.add(key); return null; };
    try { await map.module.prepareRoute(id); } finally { delete globalThis.irtifaHasAsset; delete globalThis.irtifaSurface; }
    return pages.size;
  };
  const ends = await read('a320neo'), whole = await read('f16');
  assert.ok(ends > 1 && ends < 9 && whole > ends + 20 && await read('uh60') === whole, ends + ' ' + whole);
  assert.ok(map.runways.reliefLate, 'none of the pages came');
  await map.selectAirport('XY-1');
  assert.ok(!map.module.prepareRoute, 'free flight plans no route');
}

for (const search of ['', '?from=../bad', '?from=XY-1&from=ZZ-2', '?from=ZZ-404', '?from=ZZZZ', '?from=xy-1']) {
  location.search = search;
  const fresh = await import('../src/maps/index.js?case=' + encodeURIComponent(search));
  const loaded = await fresh.loadMap('world');
  assert.equal(loaded.map.field.id, search === '?from=xy-1' ? 'XY-1' : 'LTFM');
}
assert.equal(nameReads, 0, 'an unknown code must not trigger a global name search');
hook.deregister();
console.log('PASS  stage gate, catalog selection, WGS84, native runway starts, approach, HUD and cache');

const all = process.argv.includes('--all');
if (all || process.argv.includes('--snapshot')) {
  const loadJSON = async path => JSON.parse(await readFile(path, 'utf8'));
  const baseURL = '.cache/world-airports';
  const db = createWorldAirports({ baseURL, loadJSON });
  const widths = regionalWidths((await loadJSON('data/tr/airfields.json')).airfields);
  for (const id of ['LTFM', 'KJFK', 'RJTT', 'YSSY', 'LFPG']) {
    const data = worldAnchor(widths(await db.get(id)));
    const final = data.spawns.find(s => s.final);
    const end = findApproach(data.runways, final.x, final.z, final.heading);
    assert.ok(landingEnds(data.runways).includes(end), id + ' final should be available to assist');
    if (id === 'LTFM') assert.equal(data.runways.airports[0].runways[0].width, 60);
    checkAnchor(data);
    if (id === 'LFPG') {
      const list = startOptions(data.spawns, data.runways.airports[0], a350);
      assert.ok(list.some(s => s.runwayEnd === '08L') && list.every(s => !/^(08H|26H)$/.test(s.runwayEnd)));
    }
    checkFlight(data);
    console.log('PASS  snapshot', id, data.spawns.length, 'starts');
  }
  if (all) {
    const { tiles, revision, stats } = await db.manifest();
    let count = 0, strips = 0;
    for (const key of Object.keys(tiles)) {
      for (const row of await loadJSON(baseURL + '/' + revision + '/tiles/' + key + '.json')) {
        const data = worldAnchor(widths(row));
        checkAnchor(data);
        count++;
        strips += data.runways.airports[0].runways.length;
      }
    }
    assert.equal(count, stats.airports.kept);
    console.log('PASS  full snapshot', count, 'fields,', strips, 'runways');
  }
}

// Feed the game's actual reset and first physics tick with a level surface at the recorded MSL height.
function checkFlight({ runways, spawns }) {
  const flight = createFixedWingModel(a350);
  for (const s of spawns) {
    const end = runwayUnder(runways, s.x, s.z, s.heading);
    if (s.gate) assert.equal(end, null, 'stand is off the runway ' + s.id);
    else if (!s.airborne) assert.equal(end?.airport, s.airport, s.id);
    const world = { runways, getGroundHeight: () => end?.elevation ?? runways.airports[0].elevation,
      isOnRunway: (x, z) => !!runwayUnder(runways, x, z, s.heading),
      isWater: () => false, hitTest: () => null, getObstacleHeight: () => -Infinity };
    flight.reset({ ...s, speed: s.airborne ? a350.spawnSpeed : undefined }, world);
    assert.equal(flight.onGround, !s.airborne, s.id);
    if (s.airborne) close(flight.position.y, s.altitude, .05);
    close(Math.cos(s.heading - flight.heading * Math.PI / 180), 1);
    flight.step(1 / 60, { throttle: 0, brake: s.airborne ? 0 : 1, roll: 0, pitch: 0, yaw: 0 }, world);
    assert.ok(!flight.crashed, s.id);
  }
}

function checkAnchor({ field, utm, spawns, runways, defaultSpawns }) {
  const [airport] = runways.airports;
  const offered = startOptions(spawns, airport, a350);
  assert.ok(offered.some(s => s.id === defaultSpawns.a350), field.id + ' missing A350 start');
  for (const s of offered) {
    if (s.airborne && !s.final) continue;
    assert.ok(airport.runways.some(r => r.length >= 2300 && r.width >= 45 && isPavedSurface(r.surface) &&
      (s.gate || r.ends.some(e => e.ident === s.runwayEnd))), field.id + ' unsuitable A350 start ' + s.id);
  }
  assert.equal(new Set(spawns.map(s => s.id)).size, spawns.length, field.id);
  assert.equal(!!spawns[0].airborne, !field.runways.length, field.id);
  for (const s of spawns) assert.ok(Number.isFinite(s.x + s.z + s.heading + (s.airborne ? s.altitude : 0)), field.id);
  if (runwaySuitability(field, 'airliner').status === 'ok') {
    const first = { ...field, runways: [field.runways[0]] };
    assert.equal(runwaySuitability(first, 'airliner').status, 'ok', field.id);
  }
  for (const r of runways.airports[0].runways) for (const e of r.ends) {
    assert.ok(distanceM(utm.inv(e.x, -e.z), e) < .001, field.id);
  }
}

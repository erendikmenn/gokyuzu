import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isMapId, loadMap, mapHooks, mapOfId, pickMap, useMap } from '../src/maps/index.js';
import { createRoute } from '../src/nav/route.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const read = path => JSON.parse(readFileSync(new URL('../'+path, import.meta.url)));
assert.ok(isMapId('tr'));
const choose = query => pickMap(new URLSearchParams(query));
assert.equal(choose('aircraft=f16&spawn=TR-AIR-ANK'), 'tr');
assert.equal(choose('aircraft=b737&spawn=TR-LTFM-35L'), 'tr');
assert.equal(choose('aircraft=b737&spawn=LTFM-35L'), 'ist');
assert.equal(choose('map=ist&spawn=TR-AIR-ANK'), 'ist');
let avionics;
Object.assign(mapHooks, {
  AIRPORTS: {}, AIRPORT_ORDER: [], BRIDGES: [], TIPS: [], TOUCH_TIPS: [], TOWERS: {},
  setNavData: nav => { avionics = nav; }
});
const { map, spawns, runways } = await loadMap('tr', { loadJSON: async path => read(path) });
assert.equal(useMap('tr'), map);
const chart = read('src/ui/assets/'+map.mapImage+'.json');
assert.equal(new Set(spawns.map(s => s.id)).size, spawns.length);
for (const [aircraft, id] of Object.entries(map.defaultSpawns)) {
  assert.ok(spawns.some(s => s.id === id), 'no regional start for '+aircraft);
}
assert.ok(map.defaultSpawns.kaan);
for (const city of map.cities) {
  const starts = spawns.filter(s => s.city === city.id);
  assert.ok(starts.some(s => s.id === 'TR-AIR-'+city.id && s.airborne));
  assert.ok(starts.some(s => s.final));
  assert.ok(starts.some(s => s.id === 'TR-'+city.airport+'-'+city.runway));
  for (const s of starts) {
    assert.equal(mapOfId(s.id), 'tr');
    assert.ok(s.x >= chart.minX && s.x <= chart.maxX && s.z >= chart.minZ && s.z <= chart.maxZ);
    assert.ok(Number.isFinite(s.heading));
    if (s.airborne) assert.ok(s.altitude > 300);
    else {
      const field = runways.airports.find(a => a.icao === s.airport);
      const end = field.runways.flatMap(r => r.ends).find(e => s.id.endsWith('-'+e.ident));
      assert.ok(Math.abs(Math.hypot(s.x-end.x, s.z-end.z)-55) < .1);
      assert.ok(Math.abs(s.heading*180/Math.PI - end.headingTrue) < .01);
    }
  }
}
assert.deepEqual(mapHooks.AIRPORT_ORDER, ['LTFM', 'LTFJ', 'LTBA', 'LTAC', 'LTBJ', 'LTBL']);
assert.deepEqual(spawns.filter(s => s.airport === 'LTBL' && s.city === 'IZM').map(s => s.id),
  ['TR-LTBL-09','TR-LTBL-27']);
assert.equal(mapHooks.AIRPORTS.LTBL.short, 'Çiğli');
assert.equal(avionics.landmarks.find(l => l.id === 'ANIT').name, 'ANITKABIR');
assert.equal(map.regionName(-157000, 290000, true), 'İzmir Körfezi üzeri');
assert.ok(map.credits.some(([, s]) => s.includes('WorldDEM-90')));
console.log('PASS Türkiye covers three cities, six airfields and', spawns.length, 'distinct starts');

const { tree, fly } = loadRegionalTerrain();
const world = { terrain: { tree }, region: map.region, getGroundHeight: (x, z) => fly(x, z), getObstacleHeight: () => 0 };
for (const source of map.cities) {
  for (const destination of map.cities) {
    const spawn = spawns.find(s => s.id === 'TR-'+source.airport+'-'+source.runway);
    const final = spawns.find(s => s.id === 'TR-FINAL-'+source.id);
    for (const category of ['airliner', 'fighter', 'helicopter']) {
      const route = createRoute();
      assert.equal(map.module.startRoute(route, runways, final, destination.id, category, world), null);
      assert.equal(route.hasActive, false, 'a direct link must preserve the selected local final');
      const target = map.module.startRoute(route, runways, spawn, destination.id, category, world);
      if (source === destination) {
        assert.equal(target, null);
        assert.equal(route.hasActive, false);
        continue;
      }
      assert.deepEqual(target, { id: destination.id, airport: destination.airport, name: destination.name });
      assert.equal(route.approach.rw.airport, destination.airport);
      assert.equal(route.waypoints.at(-1).kind, category === 'helicopter' ? 'hov' : 'thr');
      assert.ok(route.remaining() > 350000);
      for (const waypoint of route.waypoints) {
        assert.ok(waypoint.x >= chart.minX && waypoint.x <= chart.maxX);
        assert.ok(waypoint.z >= chart.minZ && waypoint.z <= chart.maxZ);
        assert.ok(Number.isFinite(waypoint.alt));
      }
    }
  }
}
console.log('PASS editable outbound and return routes for all aircraft categories');

// any field of the table is a destination, by its code
{
  const route = createRoute(), spawn = spawns.find(s => s.id === 'TR-LTBJ-34R');
  for (const field of runways.airports.filter(a => a.icao !== 'LTBJ' && a.center)) {
    const target = map.module.startRoute(route, runways, spawn, field.icao, 'airliner', world);
    assert.equal(target?.airport, field.icao);
    assert.equal(route.approach.rw.airport, field.icao);
  }
  assert.equal(map.module.startRoute(route, runways, spawn, 'XXXX', 'airliner', world), null);
}
console.log('PASS every field is a destination');

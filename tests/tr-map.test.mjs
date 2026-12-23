import assert from 'node:assert/strict';
import { utm } from '../src/maps/tr.js';
import { existsSync, readFileSync } from 'node:fs';
import { activeMap, isMapId, loadMap, mapHooks, mapOfId, pickMap, useMap } from '../src/maps/index.js';
import { createRoute } from '../src/nav/route.js';
import { loadRegionalTerrain } from './tr-data.mjs';

const read = path => JSON.parse(readFileSync(path === 'data/tr/runways.json' && process.env.TR_RUNWAYS || new URL('../'+path, import.meta.url)));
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
  if (!city.minor) assert.ok(starts.some(s => s.final));
  assert.ok(starts.some(s => s.id === 'TR-'+city.airport+'-'+city.runway));
  for (const s of starts) {
    assert.equal(mapOfId(s.id), 'tr', s.id);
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
assert.deepEqual(map.cities.slice(0, 3).map(c => c.id + ' ' + c.name), ['IST İstanbul', 'ANK Ankara', 'IZM İzmir']);
assert.equal(map.cities.length, runways.airports.length, 'every field can be chosen');
assert.equal(new Set(map.cities.map(c => c.name)).size, map.cities.length, 'no two fields of one name');
assert.deepEqual(map.cities.slice(3).map(c => c.name), map.cities.slice(3).map(c => c.name).sort((a, b) => a.localeCompare(b, 'tr')));
assert.deepEqual(new Set(mapHooks.AIRPORT_ORDER), new Set(runways.airports.map(a => a.icao)));
for (const { icao } of runways.airports) for (const k of ['code', 'name', 'short']) assert.ok(mapHooks.AIRPORTS[icao][k], icao + ' ' + k);
assert.equal(mapHooks.AIRPORTS.LTBL.short, 'Çiğli');
assert.equal(avionics.landmarks.find(l => l.id === 'ANIT').name, 'ANITKABIR');
assert.equal(map.regionName(-157000, 290000, true), 'İzmir Körfezi üzeri');
const [east, north] = utm.fwd(28.974167, 41.025556), named = (lon, lat, water = false) => { const [e, n] = utm.fwd(lon, lat); return map.regionName(e - east, north - n, water); };
for (const [lon, lat, water, want] of [[26.36, 40.09, true, /^Çanakkale Boğazı üzeri$/], [43.74, 37.57, false, /Hakkâri/], [43.0, 38.62, true, /^Van Gölü üzeri$/], [33.36, 35.18, false, /Lefkoşa/],
  [33.0, 35.6, true, /^Akdeniz üzeri$/], [44.04, 39.92, false, /Iğdır/], [37.0, 42.5, true, /^Karadeniz üzeri$/], [34.2, 35.45, false, /Karpaz|Kıbrıs/]]) assert.match(named(lon, lat, water), want);
// one name, several places: the label stands on the one that is meant (degrees, within 6 km); neighbours by their own names
for (const [name, lon, lat] of [['Gölbaşı', 37.64, 37.78], ['Babadağ 1.969 m', 29.18, 36.53], ['Karacadağ 1.957 m', 39.83, 37.67], ['Bozdağ 2.154 m', 28.10, 38.33], ['Karadağ 2.288 m', 33.147, 37.399],
  ['Nemrut Dağı 2.150 m', 38.741, 37.981], ['Nemrut Dağı 2.948 m', 42.23, 38.65], ['Karaburun', 26.51, 38.64], ['Edremit', 27.02, 39.59], ['Kemer', 30.56, 36.60], ['Pazar', 40.89, 41.18]]) {
  const [e, n] = utm.fwd(lon, lat), d = Math.min(...map.labels.filter(l => l.t === name).map(l => Math.hypot(l.x - (e - east), l.z - (north - n))));
  assert.ok(d < 6000, `${name}: ${Math.round(d / 1000)} km away`);
}
// a summit stands where the ground is high, and capes and islands off the drawn coasts have a country
for (const [name, lon, lat, near] of [['Demirkazık 3.756 m', 35.148, 37.806, 1500], ['Palandöken Dağları 3.176 m', 41.229, 39.784, 1500]]) {
  const [e, n] = utm.fwd(lon, lat), l = map.labels.find(l => l.t === name);
  assert.ok(Math.hypot(l.x - (e - east), l.z - (north - n)) < near, name);
}
assert.match(named(29.59, 36.145), /Yunanistan/); assert.match(named(35.5, 33.89), /Lübnan/); assert.match(named(32.97, 34.59), /Güney Kıbrıs/);
assert.match(named(45.41, 39.21), /Nahçıvan/); assert.match(named(45.35, 41.05), /Azerbaycan/);
for (const w of ['WorldDEM-30 © DLR', 'WorldDEM-90 © DLR', 'SRTM', 'Natural Earth', 'World Magnetic Model', 'KKTC']) assert.ok(map.credits.some(([, s]) => s.includes(w)), w);
assert.equal(activeMap().distance, map.distance);   // (the menu's list of destinations asks the active map)
console.log('PASS Türkiye covers', map.cities.length, 'airfields and', spawns.length, 'distinct starts');

if (!existsSync(new URL('../assets/tr/terrain/index.bin', import.meta.url))) { console.log('SKIP starts over the ground: no terrain'); process.exit(0); }
const { tree, fly } = loadRegionalTerrain();
const world = { terrain: { tree }, region: map.region, getGroundHeight: (x, z) => fly(x, z), getObstacleHeight: () => 0 };

// nothing starts in or into a mountain: the ground under every start, and ahead of those in the air
for (const s of spawns) {
  const ground = fly(s.x, s.z);
  if (!s.airborne) { assert.ok(ground > -8 && ground < 2600, s.id); continue; }
  const ident = s.final && s.name.match(/(\d\d[LRC]?) son yaklaşma$/)[1], slope = s.final && runways.airports.find(a => a.icao === map.cities.find(c => c.id === s.city).airport).runways.flatMap(r => r.ends).find(e => e.ident === ident).glideslope || 3;
  const ahead = [];
  for (let d = 0; d <= (s.final ? 8900 : 6000); d += 100) ahead.push((s.final ? s.altitude - d * Math.tan(slope * Math.PI / 180) : s.altitude) - fly(s.x + Math.sin(s.heading) * d, s.z - Math.cos(s.heading) * d));
  assert.ok(Math.min(...ahead) > (s.final ? 8 : 200), `${s.id} ${s.name}: ${Math.min(...ahead).toFixed(0)} m above the ground`);
  assert.ok(ahead[0] > 200, s.id + ' starts ' + ahead[0].toFixed(0) + ' m up');
}
console.log('PASS clear air ahead of', spawns.filter(s => s.airborne).length, 'starts in the air');

const hubs = map.cities.filter(c => !c.minor);
for (const source of hubs) {
  for (const destination of hubs) {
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

// the menu's lists: every field in a group, its longest runway known, the length behind every runway
{
  const { cities, regions, runwayNeed } = map;
  assert.deepEqual([...new Set(cities.map(c => c.region))].sort(), [...regions].sort());
  assert.ok(cities.every(c => c.longest >= 500 && c.longest <= 4500));
  assert.ok(cities.find(c => c.id === 'LTBW').longest < runwayNeed.fighter && cities.find(c => c.id === 'LTAI').longest > runwayNeed.airliner);
  for (const f of runways.airports) for (const e of f.runways.flatMap(r => r.ends)) assert.ok(spawns.some(s => s.id === `TR-${f.icao}-${e.ident}`), `a start at ${f.icao} ${e.ident}`);
  for (const s of spawns.filter(s => s.airport)) assert.match(s.name, / · Pist \d\d[LCR]? \((\d\.)?\d{3} m\)$/);
}
console.log('PASS the menu groups the fields by region and names their runway lengths');

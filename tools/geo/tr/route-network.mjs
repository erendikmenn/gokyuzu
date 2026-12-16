// The bake follows the game's departure turns, cruise legs and arrivals for every
// destination. The browser never reads this snapshot and never downloads a GIS dataset.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildSpawns, cities, startRoute } from '../../../src/maps/tr.js';
import { createRoute } from '../../../src/nav/route.js';

const xy = p => [Math.round(p.x), Math.round(p.z)];

export function network(runways) {
  const spawns = buildSpawns(runways).filter(spawn => !spawn.final);
  const routes = [];
  for (const spawn of spawns) {
    for (const to of cities) {
      if (spawn.city === to.id) continue;
      // Both fixed-wing categories have the same horizontal profile.
      for (const kind of ['airliner', 'helicopter']) {
        const route = createRoute();
        if (!startRoute(route, runways, spawn, to.id, kind)) {
          throw new Error(`Missing arrival for ${to.id}`);
        }
        routes.push({ from: spawn.id, to: to.id, kind, points: [xy(spawn), ...route.waypoints.map(xy)] });
      }
    }
  }
  const hubs = cities.map(c => {
    const airport = runways.airports.find(f => f.icao === c.airport);
    if (!airport) throw new Error(`Missing airport ${c.airport}`);
    return { id: c.id, centre: xy(c), field: xy(airport.center) };
  });
  return { routes, hubs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runways = JSON.parse(readFileSync(new URL('../../../data/tr/runways.json', import.meta.url)));
  process.stdout.write(JSON.stringify(network(runways)) + '\n');
}

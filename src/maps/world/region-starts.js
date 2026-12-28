// A scenic flight should open on the same photograph, skyline and bearing
// as its home map, including on a long route whose grid north is rotated.
import { loadCode } from '../../core/load-code.js';
import { buildSpawns as baySpawns } from '../../app/spawns.js';

const views = {
  sf: [['AIR-CITY', 'CITY', 'San Francisco · Körfez'], ['AIR-GGB', 'BRIDGE', 'Golden Gate']],
  ist: [['IST-AIR-HALIC', 'CITY', 'İstanbul · Haliç ve Galata'],
    ['IST-AIR-BOGAZ', 'BRIDGE', 'Boğaz Köprüsü'], ['IST-AIR-KIZKULESI', 'KIZKULESI', 'Kız Kulesi ve Tarihi Yarımada']],
};

export async function regionalViews(regions, field) {
  const id = field?.regional;
  if (!regions || !Object.hasOwn(views, id)) return;
  const { grid, runways } = await regions.read(id);
  const build = id === 'sf' ? baySpawns : (await loadCode(() => import('../ist.js'))).buildSpawns;
  const original = build(runways);
  return utm => views[id].map(([source, key, label]) => {
    const start = original.find(s => s.id === source);
    const { lon, lat } = grid.point(start.x, start.z);
    const [x, n] = utm.fwd(lon, lat);
    // Invert the same local transform used for the cockpit and terrain.
    const { a, b, c, d } = grid.transform(utm, x, -n);
    const dx = Math.sin(start.heading), dz = -Math.cos(start.heading);
    const heading = Math.atan2(d*dx - b*dz, c*dx - a*dz);
    return { ...start, id: 'WORLD-' + key + '-' + field.id,
      name: 'Havada · ' + label + ' (' + start.altitude + ' m)', x, z: -n, heading };
  });
}

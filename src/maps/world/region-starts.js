// A runway or scenic flight opens on the same markings, skyline and bearing
// as its home map, including on a long route whose grid north is rotated.
import { loadCode } from '../../core/load-code.js';
import { buildSpawns as baySpawns } from '../../app/spawns.js';
import { $t } from '../../i18n/index.js';

const views = {
  sf: [['AIR-CITY', 'CITY', $t('San Francisco · Körfez')], ['AIR-GGB', 'BRIDGE', 'Golden Gate']],
  ist: [['IST-AIR-HALIC', 'CITY', $t('İstanbul · Haliç ve Galata')],
    ['IST-AIR-BOGAZ', 'BRIDGE', $t('Boğaz Köprüsü')], ['IST-AIR-KIZKULESI', 'KIZKULESI', $t('Kız Kulesi ve Tarihi Yarımada')]],
};

export async function regionalViews(regions, field) {
  const id = field?.regional;
  if (!regions || !Object.hasOwn(views, id)) return;
  const { grid, runways } = await regions.read(id);
  const build = id === 'sf' ? baySpawns : (await loadCode(() => import('../ist.js'))).buildSpawns;
  const original = build(runways);
  const departures = original.filter(s => !s.airborne && s.airport === (field.icao || field.id));
  const scenic = views[id].map(([source, key, label]) => {
    const start = original.find(s => s.id === source);
    return { ...start, id: 'WORLD-' + key + '-' + field.id,
      name: $t('Havada · ') + label + ' (' + start.altitude + ' m)' };
  });
  // The local helicopter and approach choices belong to free flight.
  // Keep planned departures independent of this extra set.
  const starts = [...departures, ...scenic], free = [...starts];
  const hover = original.find(s => s.id === 'IST-HOVER-GALATA');
  if (hover) free.push({ ...hover, id: 'WORLD-HOVER-GALATA-' + field.id });
  const home = field.icao || field.id;
  const finalId = home === 'KSFO' ? 'AIR-SFO-FINAL' : 'IST-AIR-' + home + '-FINAL';
  const final = original.find(s => s.id === finalId);
  if (final) free.push({ ...final, final: true });
  return (utm, freeFlight = false) => (freeFlight ? free : starts).map(start => {
    const { lon, lat } = grid.point(start.x, start.z);
    const [x, n] = utm.fwd(lon, lat);
    // Invert the same local transform used for the cockpit and terrain.
    const { a, b, c, d } = grid.transform(utm, x, -n);
    const dx = Math.sin(start.heading), dz = -Math.cos(start.heading);
    const heading = Math.atan2(d*dx - b*dz, c*dx - a*dz);
    return { ...start, x, z: -n, heading };
  });
}

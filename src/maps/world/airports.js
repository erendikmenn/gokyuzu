// Only the experimental page asks for these. KSFO and LTFM use the local reference points. The
// other three are approximate route fixes with no runway data. Elevation is never a terrain sample.
import { createUtm } from '../utm.js';
import { cellAt, cellPoint } from './cells.js';

const FIXES = [
  { id: 'KSFO', lat: 37.618972, lon: -122.374889, elevationM: 4, runways: [] },
  { id: 'KLAX', lat: 33.9425, lon: -118.4081, elevationM: 38, runways: [] },
  { id: 'LTFM', lat: 41.280044, lon: 28.725083, elevationM: 99.06, runways: [] },
  { id: 'LGAV', lat: 37.9364, lon: 23.9445, elevationM: 94, runways: [] },
  { id: 'KJFK', lat: 40.6413, lon: -73.7781, elevationM: 4, runways: [] },
];

const coords = ({ lat, lon }) => ({ lat, lon });
function adapt(field, point, centre) {
  const runways = field.runways.map(r => ({
    a: point(r.ends[0]), b: point(r.ends[1]), lengthM: r.length, widthM: r.width,
  }));
  return { id: field.icao, ...centre, elevationM: field.elevation, runways };
}

async function bay(read) {
  const [region, data] = await Promise.all([read('sf/region.json'), read('sf/runways.json')]);
  const utm = createUtm(region.crs), [e, n] = region.originUTM;
  const point = p => utm.inv(e + p.x, n - p.z);
  return data.airports.map(f => adapt(f, point, f.icao === 'KSFO' ? coords(region.origin) : point(f.center)));
}

async function turkey(read) {
  const data = await read('tr/airfields.json');
  return data.airfields.map(f => adapt(f, coords, coords(f)));
}

const validPoint = p => p && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
const validAirport = a => validPoint(a) && Number.isFinite(a.elevationM) && Array.isArray(a.runways) &&
  a.runways.every(r => r && validPoint(r.a) && validPoint(r.b) && Number.isFinite(r.lengthM) && r.lengthM > 0 &&
    Number.isFinite(r.widthM) && r.widthM > 0);

/** Integrate ../world-airports/index.js via an optional lazy lookup(id) once available. No speculative
 * module requests. Cache only the five route fixes and two small, existing regional datasets. */
export async function createAirportSource(read, lookup) {
  const fixes = new Map(FIXES.map(f => [f.id, f])), supplied = new Set();
  if (lookup) await Promise.all(FIXES.map(async ({ id }) => {
    try {
      const field = await lookup(id);
      if (field?.id === id && validAirport(field)) { fixes.set(id, field); supplied.add(id); }
    } catch { /* the local example remains available */ }
  }));
  let sf, tr;
  async function inCell(id) {
    const { lat, lon } = cellPoint(id, .5, .5);
    let local = [];
    // Loose extents include the half-cell around each region. An unavailable file can be retried.
    if (lat > 36 && lat < 40 && lon > -125 && lon < -120)
      local = await (sf ??= bay(read).catch(e => { sf = null; throw e; }));
    if (lat > 34 && lat < 43 && lon > 24.8 && lon < 46)
      local = await (tr ??= turkey(read).catch(e => { tr = null; throw e; }));
    const fields = new Map();
    for (const a of fixes.values()) if (cellAt(a) === id) fields.set(a.id, a);
    for (const a of local) if (!supplied.has(a.id) && cellAt(a) === id) fields.set(a.id, a);
    return [...fields.values()];
  }
  return { get: id => fixes.get(id), inCell };
}

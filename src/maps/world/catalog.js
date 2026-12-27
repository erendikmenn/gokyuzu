// Keep the selected pair separate from both the reader's cache and the bundled fixes.
import { createWorldAirports, distanceM } from '../world-airports/index.js';
import { validPoint } from '../world-airports/geo.js';
import { cellAt } from './cells.js';

const local = createWorldAirports();
let enrich = field=>field;
export function configureWidths(resolve) { enrich=resolve; }
export async function nearbyFields(point,radiusKm=125) {
  return (await local.nearby({lat:point.lat,lon:point.lon,radiusKm,limit:750})).map(enrich);
}
export const airportById = async id => enrich(await local.get(id));
const coords = ({ lat, lon }) => ({ lat, lon });
const code = (s, n) => s == null || (typeof s === 'string' && s.length === n && /^[A-Z]+$/.test(s));

export function precise(field, r) {
  if (r?.geometry !== 'precise' || r.estimatedEnd || !validPoint(r.a) || !validPoint(r.b) ||
      !Number.isFinite(r.widthM) || r.widthM <= 0 || r.widthM > 304.8 ||
      !Number.isFinite(r.lengthM) || r.lengthM <= 0) return false;
  // Same endpoint and reported-length checks as tools/geo/world/runways.py.
  const span = distanceM(r.a, r.b);
  return span >= 10 && span <= 8000 && Math.abs(span - r.lengthM) <= Math.max(75, r.lengthM * .2) &&
    distanceM(field, r.a) <= 10000 && distanceM(field, r.b) <= 10000;
}

export async function searchAirports(query, directory = local) {
  const fields = await directory.search(query, { limit: 6 });
  const results = [];
  for (const row of fields) {
    const f = enrich(row);
    if (!validPoint(f) || typeof f.id !== 'string' || !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(f.id) ||
        !code(f.icao, 4) || !code(f.iata, 3) || !code(f.country, 2) ||
        !Array.isArray(f.runways) || (f.name != null && typeof f.name !== 'string') ||
        (f.elevationM != null && !Number.isFinite(f.elevationM))) continue;
    const runways = f.runways.filter(r => precise(f, r)).map(r => ({
      a: coords(r.a), b: coords(r.b), widthM: r.widthM, lengthM: r.lengthM,
      geometry: r.geometry, lengthSource: r.lengthSource, surface: r.surface, elevationM: r.elevationM,
      aIdent: r.aIdent, bIdent: r.bIdent,
    }));
    const codes = [...new Set([f.id, f.icao, f.iata].filter(Boolean))].join(' / ');
    results.push({ id: f.id, codes, name: f.name, country: f.country, ...coords(f), runways,
      type: f.type, elevationM: f.elevationM, source: f.provenance?.source });
  }
  return results;
}

// Use the selected records directly. Idents can contain hyphens and nearby fields can share a cell.
export function catalogRoute(from, to) {
  if (!from || !to || from.id === to.id || distanceM(from, to) < 1) return null;
  const fields = [from, to];
  return { fields, inCell: id => fields.filter(f => cellAt(f) === id) };
}

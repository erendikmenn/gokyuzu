// Keep the selected pair separate from both the reader's cache and the bundled fixes.
import { createWorldAirports, distanceM } from '../world-airports/index.js';
import { validPoint } from '../world-airports/geo.js';
import { cellAt } from './cells.js';
import { $t } from '../../i18n/index.js';

const local = createWorldAirports();
let enrich = field=>field;
export function configureWidths(resolve) { enrich=resolve; }
export async function nearestField(point, accept, signal, minLength = 0) {
  const hit = await local.nearestMatching(point, f => accept(f) &&
    enrich(f).runways.some(r => precise(f, r) && r.aIdent && r.bIdent && distanceM(r.a,r.b) >= minLength), signal);
  return hit && enrich(hit);
}
export async function nearbyFields(point,radiusKm=125) {
  return (await local.nearby({lat:point.lat,lon:point.lon,radiusKm,limit:750})).map(enrich);
}
// Saved fields carry stable idents. Only a link may need a separate ICAO
// alias. Reuse the pinned reader and the tile already resolved by search.
export async function airportById(id, { signal, alias = false } = {}) {
  const field = await local.get(id, { signal });
  if (field?.id === id) return enrich(field);
  if (!alias || !/^[A-Z]{4}$/.test(id)) return null;
  const hits = await local.search(id, { by: 'code', limit: 2, signal });
  return hits.length === 1 && hits[0].icao === id ? enrich(hits[0]) : null;
}
const coords = ({ lat, lon }) => ({ lat, lon });
const code = (s, n) => s == null || (typeof s === 'string' && s.length === n && /^[A-Z]+$/.test(s));
const ident = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const inputIdent = new RegExp(ident, 'i');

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
  return catalogFields(await directory.search(query, { limit: 6 }));
}

function catalogFields(fields) {
  const results = [];
  for (const row of fields) {
    const f = enrich(row);
    if (!validPoint(f) || typeof f.id !== 'string' || !ident.test(f.id) ||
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

// A local ident can also be another field's IATA code. Prefer the ident so
// every picker selection round-trips. Never fall back to a name search.
async function exactField(value, directory) {
  const field = await directory.get(value);
  if (field?.id === value) return field;
  if (!/^[A-Z]{3,4}$/.test(value)) return null;
  const hits = await directory.search(value, { by: 'code', limit: 2 });
  if (hits.length !== 1) return null;
  const [hit] = hits;
  return hit.icao === value || hit.iata === value ? hit : null;
}

export async function routeEntry(params, directory = local) {
  const values = ['from', 'to'].map(key => {
    const list = params.getAll(key);
    return list.length === 1 ? list[0].trim() : '';
  });
  if (!values.every(v => v.length <= 16 && inputIdent.test(v)))
    return { error: $t('Kalkış (from) ve varış (to) için birer geçerli meydan kodu girin.') };
  try {
    const rows = await Promise.all(values.map(v => exactField(v.toUpperCase(), directory)));
    const fields = catalogFields(rows.filter(Boolean));
    if (fields.length !== 2)
      return { error: $t('Meydan bulunamadı veya kod birden fazla meydanla eşleşti. Meydan seç menüsünü kullanın.') };
    const route = catalogRoute(...fields);
    return route ? { route } : { error: $t('Kalkış ve varış için iki farklı meydan seçin.') };
  } catch {
    return { error: $t('Yerel meydan kataloğu okunamadı. Rotayı yeniden deneyin.') };
  }
}

// Loaded on demand for tiles shared with Türkiye. Never claim an airport
// on the strength of a matching ICAO or a nearby position alone.
import aip from '../../../data/world/airfield-aip.json' with { type: 'json' };
import { distanceM } from './geo.js';

const { airfields, revision } = aip;
const land = new Set(['small_airport', 'medium_airport', 'large_airport']);
const copyEnd = e => e.threshold ? { ...e, threshold: { ...e.threshold } } : { ...e };

export function localAirport(id, version) {
  return version === revision && Object.prototype.hasOwnProperty.call(airfields, id) ? airfields[id] : null;
}

export function localIdent(icao, version) {
  if (version === revision) return Object.keys(airfields).find(id => id !== icao && airfields[id].icao === icao);
}

export function applyAip(field, version) {
  if (field.country !== 'TR' || !land.has(field.type)) return field;
  const local = localAirport(field.id, version);
  if (!local || field.sourceId !== local.sourceId || (field.icao && field.icao !== local.icao) ||
      distanceM(field, local) > 1000) return field;

  // Keep the indexed reference point, stable ident and all code links.
  // Replace the strip set as a unit: old names and taxi-only strips must
  // not reappear as extra runways or unresolved ends.
  const { unlocated, ...airport } = field;
  const { icao, elevationM, source } = local;
  const runways = local.runways.map(r => ({
    ...r, a: copyEnd(r.a), b: copyEnd(r.b), geometry: 'precise', lengthSource: 'reported', source, widthSource: source,
  }));
  const aipOwner = { id: field.id, sourceId: field.sourceId, icao };
  return { ...airport, icao, elevationM, runways, provenance: { source, catalog: field.provenance, aipOwner } };
}

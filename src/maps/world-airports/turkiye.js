// Loaded on demand for tiles shared with Türkiye. Never claim an airport
// on the strength of a matching ICAO or a nearby position alone.
import { airfields, revision } from '../../../data/world/airfield-aip.js';
import { distanceM } from './geo.js';

const land = new Set(['small_airport', 'medium_airport', 'large_airport']);

export function applyAip(field, version) {
  if (version !== revision || field.country !== 'TR' || !land.has(field.type) ||
      !Object.hasOwn(airfields, field.id)) return field;
  const local = airfields[field.id];
  if (field.sourceId !== local.sourceId || (field.icao && field.icao !== local.icao) ||
      distanceM(field, local) > 1000) return field;

  // Keep the indexed reference point, stable ident and all code links.
  // Replace the strip set as a unit: old names and taxi-only strips must
  // not reappear as extra runways or unresolved ends.
  const { unlocated, ...airport } = field;
  const { icao, elevationM, source } = local;
  const runways = local.runways.map(r => ({
    ...r, geometry: 'precise', lengthSource: 'reported', source, widthSource: source,
  }));
  return { ...airport, icao, elevationM, runways, provenance: { source, catalog: field.provenance } };
}

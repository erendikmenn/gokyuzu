// Advisory game checks and an optional geographic start. No rendering or terrain dependencies.
import { RAD, advance, bearing, distanceM, validPoint } from './geo.js';
import { freeGrid } from '../world/free-grid.js';
import { $t } from '../../i18n/index.js';

// Match tr-fields.js without loading the Türkiye start and sight tables.
const NEED = { airliner: 2300, fighter: 1800 };
// A category-only picker has no spec yet. Use the largest span in its fleet (A320neo and F-22).
const MAX_SPAN = { airliner: 35.80, fighter: 13.56 };
// FAA Chart Supplement, "Runway Surface and Surface Treatment": PEM
// indicates a mix of asphalt and concrete. KSEA uses it on all three strips.
export const isPavedSurface = surface => /^(ASP|ASPH|ASPHALT|CON|CONC|CONCRETE|PEM)(?:$|[ /-])/i.test(surface);
const positive = n => Number.isFinite(n) && n > 0;
const categoryOf = spec => typeof spec === 'string' ? spec : spec?.category;
const shortWarning = need => $t`Pist kısa. Bu uçak için en az ${need} m gerekiyor.`;

function assess(r, category, span, pavement) {
  if (!validPoint(r?.a) || !validPoint(r.b) || !['precise', 'estimated'].includes(r.geometry)) return null;
  const warnings = [];
  // Strip-specific MSL survives the compact picker record. Surveyed strips
  // use the same WGS84 metre axes as the local chart. The mean sphere makes
  // LTCN look shorter than 2,300 m even though the ends are 2,302.83 m apart.
  const surveyed = r.geometry === 'precise' && r.lengthSource === 'reported' && Number.isFinite(r.elevationM);
  const space = surveyed ? Math.hypot(...freeGrid(r.a).fwd(r.b.lon, r.b.lat)) : distanceM(r.a, r.b);
  const length = Math.min(space, r.lengthM);
  if (!positive(r.lengthM) || !positive(length)) return null;
  // Check the actual space between the ends too. A rounded published length can exceed the mapped strip.
  const short = length < NEED[category];
  if (short) warnings.push(shortWarning(NEED[category]));
  if (!positive(r.widthM)) warnings.push($t('Pist genişliği bilinmiyor.'));
  else if (positive(pavement) && r.widthM < pavement) warnings.push($t`Bu deneme için pist genişliği en az ${pavement} m olmalı.`);
  else if (!positive(pavement) && r.widthM < (positive(span) ? span : MAX_SPAN[category])) {
    warnings.push(positive(span) ? $t('Pist, uçağın kanat açıklığından dar.') : $t('Pist bu sınıftaki bazı uçaklar için dar olabilir.'));
  }
  if (!isPavedSurface(r.surface)) warnings.push($t('Pistin asfalt veya beton olduğu doğrulanamadı.'));
  if (r.geometry === 'estimated') warnings.push($t('Pist uçlarından biri tahmini.'));
  if (r.lengthSource === 'endpoints') warnings.push($t('Pist uzunluğu uçlardan hesaplandı.'));
  return { runway: r, length, warnings, status: short ? 'short' : warnings.length ? 'warning' : 'ok' };
}

/** Accept a category, aircraft spec or registry entry. Check each strip independently before selecting one. */
export function runwaySuitability(airport, airframe, pavement) {
  const spec = airframe?.spec || airframe;
  const category = categoryOf(spec);
  const warnings = [], result = { status: 'unknown', runway: null, warnings };
  if (!Number.isFinite(airport?.elevationM)) warnings.push($t('Meydan yüksekliği bilinmiyor.'));
  if (category === 'helicopter') return { ...result, status: 'not-required' };
  if (!Object.prototype.hasOwnProperty.call(NEED, category)) {
    warnings.push($t('Bu uçak için gereken pist uzunluğu bilinmiyor.'));
    return result;
  }
  const rank = { ok: 0, warning: 1, short: 2 };
  const options = (airport?.runways || []).map(r => assess(r, category, spec.span, pavement)).filter(Boolean);
  options.sort((a, b) => rank[a.status] - rank[b.status] || a.warnings.length - b.warnings.length || b.length - a.length);
  const best = options[0];
  if (!best) {
    const unknown = airport?.unlocated || [];
    warnings.push(unknown.length ? $t('Pist uçlarının konumu belirsiz.') : $t('Kayıtlı kara pisti yok.'));
    if (unknown.length && unknown.every(r => positive(r?.lengthM) && r.lengthM < NEED[category])) {
      warnings.push(shortWarning(NEED[category]));
    }
    return result;
  }
  warnings.push(...best.warnings);
  const status = best.status === 'ok' && warnings.length ? 'warning' : best.status;
  return { status, runway: best.runway, warnings };
}

/** Start 55 m in, as at the Türkiye fields. Leave ground height and local axes to the caller. */
export function runwayStart(airport, airframe, end = 'a') {
  if (end !== 'a' && end !== 'b') throw new RangeError('Invalid runway end');
  const { runway, status } = runwaySuitability(airport, airframe);
  if (status !== 'ok') return null;
  if (runway.departureIdent && runway.departureIdent !== runway[end + 'Ident']) return null;
  const from = runway[end], to = runway[end === 'a' ? 'b' : 'a'];
  if (from.toraM != null && from.toraM < NEED[categoryOf(airframe?.spec || airframe)]) return null;
  const measured = Number.isFinite(from.headingDeg);
  const course = measured ? from.headingDeg * RAD : bearing(from, to);
  const pos = measured
    ? freeGrid(from).inv(55 * Math.sin(course), 55 * Math.cos(course))
    : advance(from, course, 55);
  return { ...pos, airportId: airport.id, runwayId: runway.id, endIdent: runway[end + 'Ident'],
    elevationM: airport.elevationM, headingDeg: measured ? from.headingDeg : (bearing(pos, to) / RAD + 360) % 360 };
}

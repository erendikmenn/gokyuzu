// One level strip. Chart and pavement use the same recorded points. WGS84 supplies only
// the horizontal axes here: the FDM takes MSL y, not an ellipsoidal height.
import { localFrame } from './geo.js';
import { precise } from './catalog.js';
import { runwaySuitability } from '../world-airports/index.js';
import { validPoint } from '../world-airports/geo.js';
import { $t } from '../../i18n/index.js';

const land = new Set(['large_airport', 'medium_airport', 'small_airport']);
const ident = s => typeof s === 'string' && /^(0?[1-9]|[12]\d|3[0-6])[LCR]?$/.test(s);
const validHeight = h => Number.isFinite(h) && h >= -609.6 && h <= 9144;
const degrees = radians => (radians * 180 / Math.PI + 360) % 360;
const EPS = 1e-7;   // include the exact corners after along/across round trips in metres

export function chooseStrip(field, spec) {
  if (!land.has(field?.type) || !validPoint(field)) return { reason: $t('Yalnızca kara meydanları destekleniyor.') };
  const runways = Array.isArray(field.runways) ? field.runways.filter(r => precise(field, r)) : [];
  if (!runways.length) return { reason: $t('İki kayıtlı ucu ve doğrulanmış ölçüleri olan pist yok.') };
  const known = runways.filter(r => ident(r.aIdent) && ident(r.bIdent) &&
    r.lengthSource === 'reported' && typeof r.surface === 'string');
  if (!known.length) return { reason: $t('Pist kodu, kaplama veya bildirilen uzunluk eksik.') };
  const options = known.filter(r => validHeight(r.elevationM ?? field.elevationM));
  if (!options.length) return { reason: $t('Geçerli pist veya meydan kotu yok.') };
  // Only the wheels must stay over this obstacle-free pavement. The 45 m
  // minimum for the A350 is a gameplay constraint on isolated flat strips.
  // Preserve actual span for flight, shadows and other maps.
  const pavement = spec?.id === 'a350' ? 45 : undefined;
  // All remaining candidates have a height, possibly a strip-specific one.
  const check = runwaySuitability({ elevationM: options[0].elevationM ?? field.elevationM, runways: options }, spec, pavement);
  if (check.status !== 'ok') return { reason: check.warnings.join(' ') };

  const r = check.runway, end = localFrame(r.a).toLocal(r.b);
  const length = Math.hypot(end.x, end.z), width = r.widthM, elevation = r.elevationM ?? field.elevationM;
  // Preserve the directory ranking, but check that projection hasn't shortened
  // a marginal strip below the aircraft minimum.
  if (length < r.lengthM) {
    const local = runwaySuitability({ elevationM: elevation, runways: [{ ...r, lengthM: length }] }, spec, pavement);
    if (local.status !== 'ok') return { reason: local.warnings.join(' ') };
  }
  const dx = end.x / length, dz = end.z / length, heading = Math.atan2(dx, -dz);
  const at = (along, right = 0) => ({ x: dx * along - dz * right, z: dz * along + dx * right });
  const station = (x, z) => dx * x + dz * z;
  const offset = (x, z) => dx * z - dz * x;
  const margin = 100, extension = 300;
  function contains(x, z, side, extra) {
    const s = station(x, z);
    return s >= -extra - EPS && s <= length + extra + EPS && Math.abs(offset(x, z)) <= width / 2 + side + EPS;
  }
  const ends = [
    { ...at(0), ident: r.aIdent, headingTrue: degrees(heading) },
    { ...at(length), ident: r.bIdent, headingTrue: degrees(heading + Math.PI) },
  ];
  const inside = (x, z) => contains(x, z, margin, extension);
  const world = {
    runways: { airports: [{ icao: field.id, elevation, runways: [{ width, elevation, ends }] }] },
    isOnRunway: (x, z) => contains(x, z, 0, 0),
    // The models require finite samples. End the exercise at field level outside
    // the patch, long before a contact can reach this lower sentinel.
    getGroundHeight: (x, z) => inside(x, z) ? elevation : elevation - 1000,
    getObstacleHeight: () => -Infinity, isWater: () => false, hitTest: () => null,
  };
  return { strip: { field, origin: r.a, ends, heading, length, width, elevation, runwayHeight: r.elevationM != null,
    margin, extension, at, station, offset, inside, world } };
}

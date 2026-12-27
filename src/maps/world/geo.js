// WORLD only. WGS84 geodetic degrees, ellipsoidal altitude in metres. Keep the Earth-sized numbers
// in doubles on the CPU. Only differences in a nearby east / up / south frame go to the renderer.
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const RAD = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
export const ROUTE_RADIUS_M = 6371008.8;   // mean radius for spherical great-circle routes

export function longitude(lon) {
  const d = lon % 360;
  return d < -180 ? d + 360 : d >= 180 ? d - 360 : d;
}

function check({ lat, lon, altitudeM = 0 }) {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || !Number.isFinite(altitudeM))
    throw new RangeError('Invalid geodetic position');
}

/** Earth-centred, Earth-fixed metres (X through Greenwich, Z through the north pole). */
export function toEcef(point, out = new Vector3()) {
  check(point);
  const lat = point.lat * RAD, lon = longitude(point.lon) * RAD, h = point.altitudeM ?? 0;
  const s = Math.sin(lat), n = A / Math.sqrt(1 - E2 * s * s), p = (n + h) * Math.cos(lat);
  return out.set(p * Math.cos(lon), p * Math.sin(lon), (n * (1 - E2) + h) * s);
}

/** Inverse near and above the surface. Project onto the normal for height, even at a pole. */
export function fromEcef({ x, y, z }, out = {}) {
  const p = Math.hypot(x, y);
  if (!Number.isFinite(p + z) || (!p && !z)) throw new RangeError('Invalid ECEF position');
  let lat = Math.atan2(z, p * (1 - E2));
  for (let i = 0; i < 5; i++) {
    const s = Math.sin(lat);
    lat = Math.atan2(z + E2 * A * s / Math.sqrt(1 - E2 * s * s), p);
  }
  const s = Math.sin(lat);
  out.lat = lat / RAD;
  out.lon = p ? longitude(Math.atan2(y, x) / RAD) : 0;
  out.altitudeM = p * Math.cos(lat) + z * s - A * Math.sqrt(1 - E2 * s * s);
  return out;
}

/** Rotate game directions into ECEF. Longitude sets east at a pole. */
export function surfaceAxes(point, out = new Matrix3()) {
  const lat = point.lat * RAD, lon = longitude(point.lon) * RAD;
  const s = Math.sin(lat), c = Math.cos(lat), u = Math.sin(lon), v = Math.cos(lon);
  return out.set(-u, c * v, s * v, v, c * u, s * u, 0, s, -c);
}

/** x east, y up, -z north, relative to the full origin including height. */
export function localFrame(point) {
  const origin = toEcef(point), axes = surfaceAxes(point);
  const inverse = axes.clone().transpose(), scratch = new Vector3();
  return {
    origin, axes, inverse,
    toLocal(p, out = new Vector3()) { return toEcef(p, out).sub(origin).applyMatrix3(inverse); },
    toGlobal(v, out = {}) { return fromEcef(scratch.copy(v).applyMatrix3(axes).add(origin), out); },
  };
}

/** Geodetic normal and tangent (ECEF) to degrees. */
export function readCourse(here, forward, out) {
  const lat = Math.atan2(here.z, Math.hypot(here.x, here.y)), lon = Math.atan2(here.y, here.x);
  out.lat = lat / RAD;
  out.lon = longitude(lon / RAD);
  const east = forward.y * Math.cos(lon) - forward.x * Math.sin(lon);
  const north = forward.z * Math.cos(lat) - (forward.x * Math.cos(lon) + forward.y * Math.sin(lon)) * Math.sin(lat);
  out.headingDeg = (Math.atan2(east, north) / RAD + 360) % 360;
  return out;
}

/** Move a local pose (Vector3 fields) in place. Translate only the position. Preserve both attitude
 * representations when rebasing the copy made by createFlightPoseReader. */
export function rebasePose(pose, from, to) {
  pose.position.applyMatrix3(from.axes).add(from.origin).sub(to.origin).applyMatrix3(to.inverse);
  const rotation = new Matrix3().multiplyMatrices(to.inverse, from.axes);
  pose.velocity.applyMatrix3(rotation);
  pose.forward.applyMatrix3(rotation);
  pose.up?.applyMatrix3(rotation);
  if (pose.quaternion) pose.quaternion.premultiply(new Quaternion().setFromRotationMatrix(new Matrix4().setFromMatrix3(rotation)));
  return pose;
}

/** Short arc of the geodetic unit sphere. at(metres) includes the instantaneous true course, clockwise
 * from north, even at the arrival end. Coincident and exactly antipodal points use a northbound start. */
export function greatCircle(a, b) {
  const start = localFrame(a), end = localFrame(b);
  const p = new Vector3().setFromMatrix3Column(start.axes, 1), q = new Vector3().setFromMatrix3Column(end.axes, 1);
  const normal = new Vector3().crossVectors(p, q), sin = normal.length(), cos = p.dot(q);
  const angle = Math.atan2(sin < 1e-15 ? 0 : sin, cos), distanceM = angle * ROUTE_RADIUS_M;
  if (sin < 1e-15) normal.setFromMatrix3Column(start.axes, 0).negate();
  else normal.divideScalar(sin);
  const tangent = new Vector3().crossVectors(normal, p), here = new Vector3(), forward = new Vector3();
  const ha = a.altitudeM ?? 0, hb = b.altitudeM ?? 0;
  function at(metres, out = {}) {
    const t = distanceM ? Math.max(0, Math.min(1, metres / distanceM)) : 0;
    here.copy(p).multiplyScalar(Math.cos(t * angle)).addScaledVector(tangent, Math.sin(t * angle));
    forward.crossVectors(normal, here);
    out.altitudeM = ha + t * (hb - ha);
    return readCourse(here, forward, out);
  }
  return { distanceM, at };
}

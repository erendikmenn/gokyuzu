// Geographic degrees, true headings and metres on the same mean sphere as tools/geo/world/runways.py.
export const RAD = Math.PI / 180, R = 6371008.8;
export const validPoint = p => Number.isFinite(p?.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
export const deltaLon = (a, b) => (a - b + 540) % 360 - 180;

export function distanceM(a, b) {
  if (Math.abs(a.lat) === 90 || Math.abs(b.lat) === 90) return Math.abs(a.lat - b.lat) * RAD * R;
  const dy = (b.lat - a.lat) * RAD, dx = deltaLon(b.lon, a.lon) * RAD;
  const h = Math.sin(dy / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dx / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function bearing(a, b) {
  const y = a.lat * RAD, z = b.lat * RAD, x = deltaLon(b.lon, a.lon) * RAD;
  return Math.atan2(Math.sin(x) * Math.cos(z), Math.cos(y) * Math.sin(z) - Math.sin(y) * Math.cos(z) * Math.cos(x));
}

export function advance(p, course, metres) {
  const lat = p.lat * RAD, arc = metres / R;
  const sin = Math.sin(lat) * Math.cos(arc) + Math.cos(lat) * Math.sin(arc) * Math.cos(course);
  const end = Math.asin(Math.max(-1, Math.min(1, sin)));
  const turn = Math.atan2(Math.sin(course) * Math.sin(arc) * Math.cos(lat), Math.cos(arc) - Math.sin(lat) * Math.sin(end));
  return { lat: end / RAD, lon: deltaLon(p.lon + turn / RAD, 0) };
}

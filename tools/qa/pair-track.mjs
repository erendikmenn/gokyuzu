// Project the coordinates actually used by this run. The selected airport
// centres may come from a native map instead of the public airport index.
import { routeProjection } from '../../src/maps/world/game-route.js';

export function tagPair(report) {
  const [a,b] = report.anchors || [];
  if (![a,b].every(p => Number.isFinite(p?.lon) && Number.isFinite(p?.lat))) {
    throw Error('Expected two measured route anchors');
  }
  const route = routeProjection(a,b);
  const tag = p => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const {lon,lat} = route.inv(p.x,-p.z);
    p.lon = +lon.toFixed(7);
    p.lat = +lat.toFixed(7);
  };
  for (const p of report.metrics.samples) tag(p);
  // A 16× aircraft can travel hundreds of metres during a screenshot.
  // Preserve both bounds instead of assigning the nearest 1 Hz sample.
  for (const image of report.screenshots) {
    tag(image.before);
    tag(image.after);
  }
}

// Optional route stills spread over the whole flight. A shortcut may cross
// several thresholds at once. Capture the current view just once in that case.
export function airborneShots(count) {
  if (!Number.isInteger(count) || count < 0 || count > 200) throw Error('QA_AIRFRAMES must be an integer from 0 to 200');
  let initial = 0, highest = 0;
  return remaining => {
    if (!count || !Number.isFinite(remaining) || remaining <= 0) return;
    initial ||= remaining;
    const slot = Math.min(count, Math.floor((initial - remaining) * (count + 1) / initial));
    if (slot <= highest) return;
    highest = slot;
    return 'air' + String(slot).padStart(3,'0');
  };
}

// Pure selection. The menu, touchdown flow and renderer must agree on a bay
// even if none of the airport's streamed map tiles have loaded yet.
import { taxiNetwork } from '../../ground/tow-path.js';
import { attachTaxiChart } from './taxi-chart.js';
import { airfieldPlans } from '../../../data/world/airfield-plans.js';
import { gatePositions } from '../../../data/world/airfield-gates.js';

const nose = 25.91; // A350 reference point to nose wheel, metres
const off = (p, dx, dz, d) => ({ x: p.x + d * dx, z: p.z + d * dz });

function axis({ width, ends: [a, b] }) {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
  return { a, dx, dz, length, width, clear(p) {
    const u = p.x - a.x, v = p.z - a.z;
    const d = Math.max(0, Math.min(length, u * dx + v * dz));
    return Math.hypot(u - d * dx, v - d * dz) - width / 2;
  } };
}

export function worldGate(airport, utm) {
  if (!airport?.runways?.length) return null;
  const { icao, center } = airport;
  const strips = airport.runways.map(axis).filter(r => r.length > 0 && r.width > 0);
  if (!strips.length) return null;
  const elevation = airport.elevation ?? airport.runways[0].elevation ?? 0;
  function make(id, label, p, dx, dz, mapped, link = null) {
    const heading = (Math.atan2(dx, -dz) + 2 * Math.PI) % (2 * Math.PI);
    const gate = { icao, id, label, ...p, elevation, heading, headingDeg: heading * 180 / Math.PI,
      radius: 18, mapped, entry: off(p, dx, dz, -65), stop: off(p, dx, dz, nose), link };
    // The three bundled airport plans already carry complete taxi lines
    // and can include a checked connection over the apron (e.g. B47).
    if (!Object.hasOwn(airfieldPlans, icao)) attachTaxiChart(gate, utm);
    return gate;
  }
  if (Object.hasOwn(gatePositions, icao) && utm?.fwd) {
    const [id, bridge, lon, lat, backLon, backLat] = gatePositions[icao];
    const [x, north] = utm.fwd(lon, lat), [bx, bn] = utm.fwd(backLon, backLat);
    const length = Math.hypot(x - bx, bn - north);
    const dx = (x - bx) / length, dz = (bn - north) / length;
    const p = off({ x, z: -north }, dx, dz, -nose);
    if (length > 1 && strips.some(r => r.clear(p) < 5000) &&
        strips.every(r => r.clear(p) > 65 && r.clear(off(p, dx, dz, -65)) > 22)) {
      const gate = make(id, (bridge ? 'Kapı ' : 'Park ') + id, p, dx, dz, true);
      // The regional mesh owns the paint. Keep its original chart axes for
      // guidance even if the camera has just crossed into the local scene.
      if (['LTFM','KSFO'].includes(icao)) {
        let paths;
        Object.defineProperty(gate, 'regionalTaxi', { value: () => paths ??= taxiNetwork(icao, (lon,lat)=>utm.fwd(lon,lat), p) });
      }
      return gate;
    }
  }
  // A clearly synthetic off-strip pad, aligned with its own short exit.
  // Prefer the airfield side and reject crossings with any other strip.
  for (const r of strips) {
    const p = off(r.a, r.dx, r.dz, r.length / 2);
    const side = center && (center.x - p.x) * -r.dz + (center.z - p.z) * r.dx < 0 ? -1 : 1;
    for (const sign of [side, -side]) {
      const dx = -r.dz * sign, dz = r.dx * sign;
      for (const fraction of [.5, .68, .32, .81, .19, .93, .07]) {
        const exit = off(r.a, r.dx, r.dz, r.length * fraction);
        const link = off(exit, dx, dz, r.width / 2);
        const target = off(link, dx, dz, 132);
        if (strips.some(s => s !== r && (s.clear(target) < 93 || s.clear(link) < 74 ||
          s.clear(off(link, dx, dz, 66)) < 74))) continue;
        return make('01', 'Park 01', target, dx, dz, false, link);
      }
    }
  }
  // Extremely close or coincident centrelines can block all short exits.
  // Beyond the outermost runway envelope there is always a free spot.
  const east = Math.max(...airport.runways.flatMap(r => r.ends.map(e => e.x + r.width / 2)));
  return make('01', 'Park 01', { x: east + 135, z: strips[0].a.z }, 1, 0, false);
}

// Derivative database. © OpenStreetMap contributors, OpenMapTiles,
// OpenFreeMap, ODbL 1.0. See NOTICE.
// Production and offline gate screening must agree on clipping, traversal
// order and quantization. planAt receives z14 indices and returns the
// decoded airportGeometry result or null for an absent tile.
import { worldAirfieldPlan } from '../../../src/maps/world/world-airfield-plans.js';
import { projectTaxiChart } from '../../../src/maps/world/taxi-chart.js';
import { freeGrid } from '../../../src/maps/world/free-grid.js';

const N = 16384, D = Math.PI/180;

export function taxiChart(id, lon, lat, planAt) {
  const grid = freeGrid({ lon, lat });
  const tx = Math.floor((lon + 180) / 360 * N), ty = Math.floor((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) * N / 2);
  const lines = [], aprons = [];
  // Regional ground and resident airport plans have their own pavement.
  const stream = !worldAirfieldPlan(id) && !['KOAK','LTBA','LTFJ'].includes(id);
  // Include all thresholds even if the terminal sits towards one runway end.
  // Never join disconnected components or interpolate an absent tile here.
  for (let u = tx - 4; u <= tx + 4; u++) for (let y = ty - 4; y <= ty + 4; y++) {
    const x = (u + N) % N;
    const plan = planAt(x, y);
    function project(line, near = false) {
      const path = [];
      let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
      for (let i = 0; i < line.length; i += 2) {
        const lng = (x + line[i] / 4096) * 360 / N - 180;
        const phi = Math.atan(Math.sinh(Math.PI * (1 - (y + line[i+1] / 4096) * 2 / N))) / D;
        const [u,v] = grid.fwd(lng, phi);
        if (Math.hypot(u,v) > 8000) return null;
        if (near) {
          left=Math.min(left,u); right=Math.max(right,u);
          top=Math.min(top,v); bottom=Math.max(bottom,v);
        }
        path.push(Math.round(lng * 1e7), Math.round(phi * 1e7));
      }
      if (near && (left>520 || right< -520 || top>520 || bottom< -520)) return null;
      return path;
    }
    for (const line of plan?.taxi || []) {
      const path=project(line);
      if (path?.length >= 4) lines.push(path);
    }
    // Retain the original rings, including their holes. Just the apron
    // neighbourhood belongs in this airport's immutable taxi page.
    if (stream) for (const polygon of plan?.apron || []) {
      const rings=polygon.map((ring,i)=>project(ring,i===0));
      if (rings.length && rings.every(r=>r?.length>=6)) aprons.push(rings);
    }
  }
  if (!lines.length) return;
  const data = { v: 1, id, lines };
  if (aprons.length) data.aprons=aprons;
  projectTaxiChart(data, { icao: id, x: 0, z: 0 }, grid);
  return data;
}

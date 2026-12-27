// Same decoded OSM source as cover-worker. Keep the buffers out of the airfield
// scene: send the clipped centre lines and apron rings in z14 tile-local units.
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

// Trim the vector tile margin. Without this, adjacent tiles double the lamps
// and fragments from the adjoining apron can flicker at the joins.
function clipLine(line, limit) {
  const paths = [];
  let current;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y;
    if (!(dx || dy)) continue;
    let lo = 0, hi = 1;
    for (const [v, d] of [[a.x, dx], [a.y, dy]]) {
      if (!d) { if (v < 0 || v >= limit) hi = -1; continue; }
      const u = -v / d, w = (limit - v) / d;
      lo = Math.max(lo, Math.min(u, w));
      hi = Math.min(hi, Math.max(u, w));
    }
    if (hi <= lo) { current = null; continue; }
    if (!current || lo > 0) {
      current = [a.x + lo * dx, a.y + lo * dy];
      paths.push(current);
    }
    current.push(a.x + hi * dx, a.y + hi * dy);
    if (hi < 1) current = null;
  }
  return paths;
}

function clipRing(points, limit) {
  for (const [key, value] of [['x', 0], ['y', 0], ['x', limit], ['y', limit]]) {
    if (!points.length) break;
    const out = [];
    let a = points.at(-1);
    const inside = p => value ? p[key] <= value : p[key] >= value;
    for (const b of points) {
      if (inside(a) !== inside(b)) {
        const t = (value - a[key]) / (b[key] - a[key]);
        out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
      if (inside(b)) out.push(b);
      a = b;
    }
    points = out;
  }
  return points.flatMap(p => [p.x, p.y]);
}

export function airportGeometry(bytes, { x, y, size }) {
  const layer = new VectorTile(new PbfReader(bytes)).layers.aeroway;
  if (!layer) return null;
  let budget = size <= 512 ? 1450 : 3600;
  const taxi = [], apron = [];
  let mapped = false;
  for (let i = 0; i < Math.min(layer.length, 1200) && budget > 0; i++) {
    const feature = layer.feature(i), kind = feature.properties.class;
    if (kind === 'aerodrome' || kind === 'gate') mapped = true;
    if (kind !== 'taxiway' && kind !== 'apron' && kind !== 'taxilane') continue;
    const extent = feature.extent;
    if (!extent) continue;
    const pack = path => Float32Array.from(path, v => v * 4096 / extent);
    if (feature.type === 2 && kind !== 'apron') {
      for (const line of feature.loadGeometry()) {
        if (line.length > 4096) continue;
        for (const path of clipLine(line, extent)) {
          if (path.length / 2 > budget) break;
          taxi.push(pack(path));
          budget -= path.length / 2;
        }
      }
    } else if (feature.type === 3) {
      for (const rings of classifyRings(feature.loadGeometry(), 32)) {
        const total = rings.reduce((n, r) => n + r.length, 0);
        if (total > budget || total > 1400) continue;
        const clipped = rings.map(r => clipRing(r, extent));
        if (clipped[0]?.length < 6) continue;
        apron.push(clipped.filter(p => p.length >= 6).map(pack));
        budget -= total;
      }
    }
  }
  return mapped || taxi.length || apron.length ? { tile: [x, y], taxi, apron } : null;
}

// Same decoded OSM source as cover-worker. Keep the buffers out of the airfield
// scene: send clipped centre lines, apron rings and gate-side footprints in
// z14 tile-local units. No Three.js, DOM, texture or extra request here.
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
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], prev = points[i ? i-1 : points.length-1];
    if (p.x !== prev.x || p.y !== prev.y) result.push(p.x,p.y);
  }
  return result;
}

// A missing legend stays blank. Gate points locate the building, never
// the nose-wheel stop, and do not enter the game's stand allocator.
function reference(value) {
  const ref = String(value ?? '').trim();
  return /^[A-Z0-9][A-Z0-9 -]{0,8}$/i.test(ref) ? ref : '';
}

function touchesGate(ring, x, y, radius) {
  for (let j = 1; j < ring.length; j++) {
    const a = ring[j-1], b = ring[j], u = b.x-a.x, v = b.y-a.y;
    const t = Math.max(0, Math.min(1, ((x-a.x)*u+(y-a.y)*v)/(u*u+v*v || 1)));
    if ((x-a.x-u*t)**2+(y-a.y-v*t)**2 <= radius*radius) return true;
  }
  return false;
}

// In OpenMapTiles a single "building" feature can contain an entire
// district of equal-height footprints. Keep only real ground-level shells
// close to a mapped gate. Retain the original bounding-box centre in city
// metres so gameCity can suppress exactly the shell we take ownership of.
function gateHalls(layer, gates, lat, compact) {
  const candidates = new Map(), extent = layer.extent;
  const scale = 40030228.88 * Math.cos(lat*Math.PI/180) / 16384 / extent;
  const k = extent/4096, near = 42/scale;
  let remaining = compact ? 16000 : 36000;
  for (let i = 0; i < layer.length && remaining > 0; i++) {
    const f = layer.feature(i), props = f.properties;
    if (f.type !== 3 || props.hide_3d === true || +props.render_min_height > 0) continue;
    for (const rings of classifyRings(f.loadGeometry(),16)) {
      const ring = rings[0];
      remaining -= ring.length;
      if (remaining < 0) break;
      if (ring.length > 900) continue;
      let w=Infinity, e=-Infinity, n=Infinity, s=-Infinity, twice=0;
      let prev = ring.at(-1);
      for (const p of ring) {
        w=Math.min(w,p.x); e=Math.max(e,p.x); n=Math.min(n,p.y); s=Math.max(s,p.y);
        twice += prev.x*p.y - prev.y*p.x;
        prev=p;
      }
      const area = Math.abs(twice)*.5*scale*scale;
      if (area < 280 || e <= 0 || s <= 0 || w >= extent || n >= extent) continue;
      if (!gates.some(([x,y]) => x*k >= w-near && x*k <= e+near && y*k >= n-near && y*k <= s+near &&
        touchesGate(ring,x*k,y*k,near))) continue;
      // The provider's one-storey default is common on long concourses.
      // Follow the footprint estimate used by tools/geo/world/airfield-plans.py.
      const measured = +(props.render_height || props.height) || 0;
      const h = measured > 5 ? Math.min(measured,105) : area > 18000 ? 20 : area > 2000 ? 13 : 7;
      const key = [w,n,e,s,twice].join(',');
      if ((candidates.get(key)?.measured ?? -1) >= measured) continue;
      const clipped = rings.map(r=>clipRing(r,extent));
      if (clipped[0].length < 6) continue;
      const shell = clipped.filter(r=>r.length>=6).map(r=>Float32Array.from(r,v=>v/k));
      candidates.set(key,{h,measured,area,shell,cx:((w+e)/2-extent/2)*scale,cz:((n+s)/2-extent/2)*scale});
    }
  }
  const buildings = [], anchors = [];
  let budget = compact ? 650 : 1500;
  for (const b of [...candidates.values()].sort((a,b)=>b.area-a.area)) {
    const n = b.shell.reduce((sum,r)=>sum+r.length/2,0);
    if (n > budget) continue;
    budget -= n;
    buildings.push([b.h,...b.shell]);
    anchors.push(b.cx,b.cz);
  }
  return {buildings, anchors:new Float32Array(anchors)};
}

export function airportGeometry(bytes, { x, y, size, lat }) {
  const {layers} = new VectorTile(new PbfReader(bytes));
  const layer = layers.aeroway;
  if (!layer) return null;
  let budget = size <= 512 ? 1450 : 3600;
  const taxi = [], taxiRefs = [], apron = [], gates = [];
  let mapped = false;
  for (let i = 0; i < Math.min(layer.length, 1200); i++) {
    const feature = layer.feature(i), kind = feature.properties.class;
    if (kind === 'aerodrome' || kind === 'gate') mapped = true;
    const extent = feature.extent;
    if (!extent) continue;
    if (kind === 'gate' && feature.type === 1 && gates.length < 256) {
      for (const [p] of feature.loadGeometry()) {
        if (p && p.x>=0 && p.y>=0 && p.x<extent && p.y<extent && gates.length < 256) {
          gates.push([p.x*4096/extent, p.y*4096/extent, reference(feature.properties.ref)]);
        }
      }
    }
    if (budget <= 0 || (kind !== 'taxiway' && kind !== 'apron' && kind !== 'taxilane')) continue;
    const pack = path => Float32Array.from(path, v => v * 4096 / extent);
    if (feature.type === 2 && kind !== 'apron') {
      for (const line of feature.loadGeometry()) {
        if (line.length > 4096) continue;
        for (const path of clipLine(line, extent)) {
          if (path.length / 2 > budget) break;
          taxi.push(pack(path));
          taxiRefs.push(reference(feature.properties.ref));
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
  if (!mapped && !taxi.length && !apron.length) return null;
  const plan = {tile:[x,y], taxi, taxiRefs, apron, gates};
  if (gates.length && layers.building?.extent) {
    const latitude = lat ?? Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
    Object.assign(plan,gateHalls(layers.building,gates,latitude,size<=512));
  }
  return plan;
}

// Ground coverage, not a second painted aerial photograph. Keep land colour
// and roof pixels in the imagery. A single mask carries road beds, green
// space, water and coverage. Bridges and quays take precedence over water.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const widths = new Map(Object.entries({
  motorway:13, trunk:11, primary:10, secondary:8.5, tertiary:7, minor:5.6,
  service:3.8, track:3, busway:6, rail:4, transit:3.4, pier:5, bridge:8,
}));
const trees = new Set(['park','forest','wood','garden','cemetery','grass','grassland','meadow']);

function trace(ctx, feature, size, color, width = 0) {
  const k = size / feature.extent;
  ctx.beginPath();
  for (const ring of feature.loadGeometry()) {
    if (ring.length < 2) continue;
    ctx.moveTo(ring[0].x*k, ring[0].y*k);
    for (let j = 1; j < ring.length; j++) ctx.lineTo(ring[j].x*k, ring[j].y*k);
    if (feature.type === 3) ctx.closePath();
  }
  if (feature.type === 3) {
    ctx.fillStyle = color;
    ctx.fill('evenodd');
  } else if (width > .2) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
}

export function surveyCover(ctx, bytes, { lat, z, size }) {
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(bytes)));
  const ppm = size * 2**z / (40075016.686 * Math.cos(lat * Math.PI / 180));
  const counts = { buildings:layers.building?.length || 0, roads:0, bridges:0, rail:0,
    aeroways:layers.aeroway?.length || 0, water:0, land:0 };
  ctx.save();
  try {
    ctx.clearRect(0,0,size,size);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const layer of [layers.landuse,layers.landcover]) {
      for (let i = 0; i < layer?.length; i++) {
        const f = layer.feature(i);
        if (f.type !== 3 || !trees.has(f.properties.class)) continue;
        trace(ctx, f, size, '#00ff00');
        counts.land++;
      }
    }
    for (const layer of [layers.waterway,layers.water]) {
      for (let i = 0; i < layer?.length; i++) {
        const f = layer.feature(i), p = f.properties;
        if (f.type < 2 || p.brunnel === 'tunnel' || p.intermittent === 1) continue;
        trace(ctx, f, size, '#0000ff', (p.class === 'river' ? 11 : p.class === 'canal' ? 6 : 2)*ppm);
        counts.water++;
      }
    }
    const roads = layers.transportation;
    for (let i = 0; i < roads?.length; i++) {
      const f = roads.feature(i), p = f.properties;
      const width = widths.get(p.class);
      if (!width || f.type < 2 || p.brunnel === 'tunnel' || p.indoor === 1 || +p.layer < 0) continue;
      const bridge = p.brunnel === 'bridge' || p.class === 'pier' || p.class === 'bridge';
      if (bridge) counts.bridges++;
      const rail = p.class === 'rail' || p.class === 'transit';
      if (rail) counts.rail++;
      else counts.roads++;
      trace(ctx, f, size, bridge ? '#ff0000' : rail || p.surface === 'unpaved' ? '#b00000' : '#e10000',
        (p.ramp === 1 ? 5 : width) * ppm);
    }
    return counts;
  } finally {
    ctx.restore();
  }
}

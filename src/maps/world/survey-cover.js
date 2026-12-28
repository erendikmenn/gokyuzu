// Ground coverage, not a second painted aerial photograph. Keep land colour
// and roof pixels in the imagery. A single mask carries road beds, green
// space, water and road class. A raised deck retains the water below it.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { streetField, streetWidth } from './street-field.js';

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

export function surveyCover(ctx, bytes, { lat, z, size }, decksReady=false) {
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(bytes)));
  const inner=size-2;
  const ppm = inner * 2**z / (40030228.88 * Math.cos(lat * Math.PI / 180));
  const counts = { buildings:layers.building?.length || 0, roads:0, bridges:0, rail:0,
    aeroways:layers.aeroway?.length || 0, water:0, land:0 };
  ctx.save();
  try {
    // Opaque black leaves all three masks off. Keep grass/water edge
    // coverage in their own channels, freeing alpha for the road class.
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,size,size);
    ctx.translate(1,1);
    ctx.lineCap = ctx.lineJoin = 'round';
    const clearings=[];
    for (const layer of [layers.landuse,layers.landcover]) {
      for (let i = 0; i < layer?.length; i++) {
        const f = layer.feature(i);
        if (f.type !== 3) continue;
        const kind=f.properties.class;
        if(layer===layers.landcover&&/^(rock|sand|ice|wetland)$/.test(kind))clearings.push(f);
        if (!trees.has(kind)) continue;
        // The green channel also carries road paint inside the carriageway.
        // Outside it, half strength is open grass and full strength wood.
        trace(ctx, f, inner, kind==='wood'||kind==='forest'?'#00ff00':'#008000');
        counts.land++;
      }
    }
    for(const f of clearings)trace(ctx,f,inner,'#000000');
    for (const layer of [layers.waterway,layers.water]) {
      for (let i = 0; i < layer?.length; i++) {
        const f = layer.feature(i), p = f.properties;
        if (f.type < 2 || p.brunnel === 'tunnel' || p.intermittent === 1) continue;
        trace(ctx, f, inner, '#0000ff', (p.class === 'river' ? 11 : p.class === 'canal' ? 6 : 2)*ppm);
        counts.water++;
      }
    }
    const roads=layers.transportation,lines=[];
    for(let i=0;i<roads?.length;i++) {
      const f=roads.feature(i),p=f.properties,width=streetWidth(p);
      if(!width||f.type<2)continue;
      if(p.brunnel==='bridge'||p.class==='pier'||p.class==='bridge')counts.bridges++;
      if(p.class==='rail'||p.class==='transit')counts.rail++;
      else counts.roads++;
      if(f.type===3) {
        // A man_made=bridge area is the raised platform, not an island.
        // Retain the underlying water and the roads beneath overpasses.
        if(p.brunnel!=='bridge' && p.class!=='bridge')trace(ctx,f,inner,'#eb0000');
      } else if(!decksReady || p.brunnel!=='bridge' || p.class==='pier') {
        // A bridge casts no second asphalt roadway onto the lower
        // street. If a profile omitted decks, retain the flat fallback.
        lines.push([f,width]);
      }
    }
    const pixels=ctx.getImageData(0,0,size,size).data;
    streetField(pixels,size,ppm,lines,1);
    return {counts,rgba:pixels.buffer};
  } finally {
    ctx.restore();
  }
}

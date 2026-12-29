// Ground coverage, not a second painted aerial photograph. Keep land colour
// and roof pixels in the imagery. A single mask carries road beds, green
// space, water and road class. A raised deck retains the water below it.
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { streetField, streetWidth } from './street-field.js';
import { waterWidth } from './city-water.js';
import { featureSeed } from './city-styles.js';
import { polygons } from './city-zones.js';

const trees = new Set(['park','forest','wood','garden','cemetery','grass','grassland','meadow']);

// Reuse the painter's MVT directory for the vegetation pass, day and night.
export function coverTile(source) {
  return source instanceof VectorTile ? source : new VectorTile(new PbfReader(new Uint8Array(source)));
}

// Only a buffered closing segment of a wood can expose a cut stand.
// Mark the affected rows/columns of the worker's 256-cell planting grid.
function clippedWood(layer,open) {
  if(!layer)return;
  const scale=256/layer.extent;
  const cuts=[],clearings=[];
  let edges,cut;
  function mark(side,a,b) {
    const lo=Math.max(0,Math.floor(Math.min(a,b)*scale)),hi=Math.min(256,Math.ceil(Math.max(a,b)*scale));
    if(lo>=hi)return;
    edges??=new Uint8Array(4*256);
    edges.fill(1,side+lo,side+hi);
    cut=true;
  }
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i);
    if(f.type!==3)continue;
    if(f.properties.class!=='wood') {
      if(f.properties.class==='grass' && /^(park|garden|orchard|scrub)$/.test(f.properties.subclass))clearings.push(f);
      continue;
    }
    for(const rings of classifyRings(f.loadGeometry())) {
      cut=false;
      const ring=rings[0];
      for(let j=1;j<ring?.length;j++) {
        const a=ring[j-1],b=ring[j];
        if(a.x===b.x) {
          if(open.west && a.x<=0)mark(0,a.y,b.y);
          if(open.east && a.x>=layer.extent)mark(256,a.y,b.y);
        }
        if(a.y===b.y) {
          if(open.north && a.y<=0)mark(512,a.x,b.x);
          if(open.south && a.y>=layer.extent)mark(768,a.x,b.x);
        }
      }
      if(cut)cuts.push({type:3,properties:f.properties,loadGeometry:()=>rings});
    }
  }
  if(!edges)return;
  // A projected edge alone would thin unrelated trees further inland.
  // Reuse the planting rasterizer and the rings already decoded above.
  // Parks and scrub take precedence regardless of their MVT order.
  const wood=new Uint8Array(256*256),features=cuts.concat(clearings);
  polygons({extent:layer.extent,length:features.length,feature:i=>features[i]},
    p=>p.class==='wood'?1:2,(a,b,kind)=>wood.fill(kind===1?1:0,a,b));
  return {edges,wood};
}

// Ground paint already fades at an absent neighbour. TRE1 instances do
// not use that shader. Thin the outermost crowns once, before transfer,
// without moving roots, resampling terrain or changing the surviving order.
export function featherTrees(records,{lat,openEdges},layer) {
  const clipped=clippedWood(layer,openEdges);
  if(!clipped)return records;
  const {edges,wood}=clipped;
  const half=20015114.44*Math.cos(lat*Math.PI/180)/16384;
  // At most a tenth of a tile, even in high latitudes. Leave the wider
  // ground fade to the shader so a tree line never ends on a sharp stripe.
  const width=Math.min(180,half*.2),scale=128/half;
  const view=new DataView(records.buffer);
  let next=16;
  for(let i=16;i<records.length;i+=12) {
    const x=view.getFloat32(i,true),z=view.getFloat32(i+4,true);
    if(Math.max(Math.abs(x),Math.abs(z))>half-width) {
      const u=Math.floor(x*scale+128),v=Math.floor(z*scale+128);
      const d=half+Math.min(edges[v]?x:half,edges[256+v]?-x:half,edges[512+u]?z:half,edges[768+u]?-z:half);
      const t=d/width;
      if(t<1 && wood[v*256+u] && featureSeed(x*16,z*16)/4294967296>=t*t*(3-2*t))continue;
    }
    if(next<i) {
      view.setUint32(next,view.getUint32(i));
      view.setUint32(next+4,view.getUint32(i+4));
      view.setUint32(next+8,view.getUint32(i+8));
    }
    next+=12;
  }
  if(next===records.length)return records;
  if(next===16)return;
  view.setUint32(12,(next-16)/12,true);
  return records.slice(0,next);
}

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
  const { layers } = coverTile(bytes);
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
        const f = layer.feature(i), width = waterWidth(f.properties);
        if (f.type < 2 || !width) continue;
        trace(ctx, f, inner, '#0000ff', width*ppm);
        counts.water++;
        if(f.type===3&&f.properties.class==='ocean')counts.shore=1;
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

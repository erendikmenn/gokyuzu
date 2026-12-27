import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

// All coordinates below are north-up canvas pixels. Only mapped surfaces
// contribute alpha, leaving the satellite image in charge of local colour.
function pathFor(lines, scale, closed) {
  const path = new Path2D();
  for (const line of lines) {
    if (!line.length) continue;
    path.moveTo(line[0].x * scale, line[0].y * scale);
    for (let i = 1; i < line.length; i++) path.lineTo(line[i].x * scale, line[i].y * scale);
    if (closed) path.closePath();
  }
  return path;
}

function fill(ctx, path, colour) {
  ctx.fillStyle = colour;
  ctx.fill(path);
}

function stroke(ctx, path, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke(path);
}

function hash(x, y) {
  let n = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  n = Math.imul(n ^ n >>> 16, 0x45d9f3b);
  return (n ^ n >>> 16) >>> 0;
}

const cover = new Map(Object.entries({
  grass:'#76834c30', wetland:'#465f4430', sand:'#d5be9358', rock:'#82776930',
  pitch:'#46723f50', park:'#536e3830', cemetery:'#46563b29', railway:'#534e423c',
  industrial:'#847b7542', quarry:'#bdad9050', farmyard:'#ab936a32',
  commercial:'#80767031', residential:'#736c6029',
}));
const fields = ['#af95573c','#73793a38','#c7b17a34','#5b713936','#9e824137'];

// Lazy worker-local, seamless materials. The bitmap is small enough to keep
// the canopy lighting calculation off the per-tile path.
function pattern(ctx, side, sample) {
  const canvas = new OffscreenCanvas(side, side);
  const brush = canvas.getContext('2d', { willReadFrequently:true });
  const image = brush.createImageData(side, side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) sample(image.data, (y * side + x) * 4, x, y);
  }
  brush.putImageData(image, 0, 0);
  return ctx.createPattern(canvas, 'repeat');
}

let canopy, furrows, grain;
function woodland(ctx) {
  if (canopy) return canopy;
  const heights = new Float32Array(256 * 256);
  const at = (x, y) => (y & 255) * 256 + (x & 255);
  // Overlapping crown profiles. Take the upper envelope and light the
  // slope from WSW so the shade agrees with buildings across clearings.
  for (let i = 0; i < 5000; i++) {
    const n = hash(i, 373), x = n & 255, y = n >>> 8 & 255;
    const h = 1.5 + (n >>> 16) / 24576;
    for (let v = -3; v <= 3; v++) {
      for (let u = -3; u <= 3; u++) {
        const j = at(x + u, y + v);
        heights[j] = Math.max(heights[j], h - .42 * (u*u + v*v));
      }
    }
  }
  canopy = pattern(ctx, 256, (data, i, x, y) => {
    const light = heights[at(x, y)] - heights[at(x - 2, y + 1)];
    const tone = 46 + light * 15 + (hash(x, y) & 15);
    data[i] = tone;
    data[i+1] = tone + 18;
    data[i+2] = tone * .67 + 6;
    data[i+3] = 115;
  });
  return canopy;
}

function crops(ctx, path, outer, kind, scale, tile) {
  if (!outer) return;
  // Align rows with a field boundary, excluding artificial tile cut lines.
  let dx = 0, dy = 0;
  for (let i = 1; i < outer.length; i++) {
    const a = outer[i-1], b = outer[i];
    if (a.x === b.x && (a.x * scale <= 0 || a.x * scale >= tile.size)) continue;
    if (a.y === b.y && (a.y * scale <= 0 || a.y * scale >= tile.size)) continue;
    const u = b.x - a.x, v = b.y - a.y;
    if (u*u + v*v > dx*dx + dy*dy) { dx = u; dy = v; }
  }
  if (Math.hypot(dx, dy) * scale < 8) return;
  furrows ??= pattern(ctx, 96, (data, i, x, y) => {
    const lit = y % 4 < 2;
    data[i] = lit ? 192 : 47;
    data[i+1] = lit ? 169 : 56;
    data[i+2] = lit ? 113 : 28;
    data[i+3] = 10 + (hash(x, y) & 15);
  });
  const rows = kind === 'vineyard' || kind === 'orchard';
  const matrix = new DOMMatrix().translate(-tile.x * tile.size, -tile.y * tile.size);
  furrows.setTransform(matrix.rotate(Math.atan2(dy, dx) * 180 / Math.PI));
  ctx.globalAlpha = rows ? 1 : .52;
  fill(ctx, path, furrows);
  ctx.globalAlpha = 1;
}

// Modelled fields, not property boundaries. The base image still controls
// colour. Soft headlands and furrows follow the inferred field outline.
// Draw this before mapped land, water, runways, streets and roofs.
function fieldOutlines(ctx, layer, tile, ppm, counts) {
  if(!layer)return;
  for(let i=0;i<layer.length;i++){
    const f=layer.feature(i);
    const confidence=Number(f.properties.confidence_mean);
    if(f.type!==3||!(confidence>=.16))continue;
    const k=tile.size/f.extent;
    for(const polygon of classifyRings(f.loadGeometry())){
      if(!polygon[0]?.length)continue;
      const path=pathFor(polygon,k,true);
      const seed=hash(Math.round(confidence*1e6),23);
      const ink=['#99713f','#83763a','#625a32','#63682e','#bea062','#96a04e','#a18651','#675d36'][seed&7];
      const mix=Math.min(.45,.106+.5*confidence);
      ctx.globalAlpha=mix;
      fill(ctx,path,ink);
      ctx.globalAlpha=1;
      crops(ctx,path,polygon[0],null,k,tile);
      stroke(ctx,path,'#342e2480',Math.max(.83,2.8*ppm));
      stroke(ctx,path,'#e4ca9078',Math.max(.41,1.12*ppm));
      counts.land++;
      counts.fields=(counts.fields||0)+1;
    }
  }
}
function ground(ctx, layers, tile, ppm, counts) {
  fieldOutlines(ctx,layers.fields,tile,ppm,counts);
  const { size } = tile;
  // Combine adjacent woods before applying the canopy. Nonzero winding
  // keeps clearings open and avoids dark overlaps at polygon boundaries.
  let woods;
  for (const layer of [layers.landuse, layers.landcover]) {
    for (let i = 0; i < layer?.length; i++) {
      const f = layer.feature(i), kind = f.properties.class;
      if (f.type !== 3) continue;
      if (kind === 'wood') {
        woods ??= new Path2D();
        woods.addPath(pathFor(f.loadGeometry(), size / f.extent, true));
        counts.land++;
        continue;
      }
      const colour = kind === 'farmland' ? fields[hash(f.id, 7) % fields.length] : cover.get(kind);
      if (!colour) continue;
      const lines = f.loadGeometry(), scale = size / f.extent;
      const path = pathFor(lines, scale, true);
      fill(ctx, path, colour);
      if (kind === 'farmland') crops(ctx, path, lines[0], f.properties.subclass, scale, tile);
      counts.land++;
    }
  }
  if (woods) fill(ctx, woods, woodland(ctx));
  for (const layer of [layers.waterway, layers.water]) {
    for (let i = 0; i < layer?.length; i++) {
      const f = layer.feature(i), p = f.properties;
      if (p.brunnel === 'tunnel' || f.type < 2) continue;
      const path = pathFor(f.loadGeometry(), size / f.extent, f.type === 3);
      if (f.type === 2) {
        const metres = p.class === 'river' ? 11 : p.class === 'canal' ? 6 : 2;
        stroke(ctx, path, p.intermittent ? '#36443542' : '#253f40ad', metres * ppm);
      } else {
        // Remove centre lines and overlapping land tints inside actual banks.
        ctx.globalCompositeOperation = 'destination-out';
        fill(ctx, path, '#000');
        ctx.globalCompositeOperation = 'source-over';
        const sea = p.class === 'ocean';
        fill(ctx, path, sea ? '#123b516c' : '#24465399');
        if (sea) {
          // Suppress blurry land pixels bleeding out to sea. Fade entirely
          // inside the bank, within the 64/4096 OpenFreeMap tile buffer.
          ctx.save();
          ctx.clip(path);
          const width = Math.min(48 * ppm, size / 34);
          stroke(ctx, path, '#17445743', width);
          stroke(ctx, path, '#23566854', width * .46);
          ctx.restore();
        }
        stroke(ctx, path, '#56736550', Math.min(ppm * 3, size / 100));
      }
      counts.water++;
    }
  }
}

// Use only mapped pavement. An aerodrome boundary can include large areas
// of grass or water. The simulator supplies detailed runway markings.
function pavement(ctx, layer, size, ppm, counts) {
  const strips = [];
  for (let i = 0; i < layer?.length; i++) {
    const f = layer.feature(i), kind = f.properties.class;
    const strip = kind === 'runway' || kind === 'taxiway';
    if (f.type === 3 && (strip || kind === 'apron' || kind === 'helipad')) {
      fill(ctx, pathFor(f.loadGeometry(), size / f.extent, true), '#97948eb4');
    } else if (f.type === 2 && strip) {
      strips.push({ path:pathFor(f.loadGeometry(), size / f.extent, false), runway:kind === 'runway' });
    } else continue;
    counts.aeroways++;
  }
  strips.sort((a, b) => a.runway - b.runway);
  for (const { path, runway } of strips) {
    stroke(ctx, path, runway ? '#696867c9' : '#898680ba', ppm * (runway ? 42 : 18));
    if (!runway) stroke(ctx, path, '#e3b6538a', .6 * ppm);
  }
}

// Nominal carriageway widths in metres, for a single centreline.
const widths = new Map(Object.entries({
  motorway:13, trunk:11, primary:10, secondary:8.5, tertiary:7, minor:5.6,
  service:3.8, track:3, path:1.7, busway:6, rail:4, transit:3.4, pier:5, bridge:8,
}));

function transport(ctx, layer, size, ppm, counts) {
  const roads = [];
  for (let i = 0; i < layer?.length; i++) {
    const f = layer.feature(i), p = f.properties, kind = p.class;
    if (!widths.has(kind) || p.brunnel === 'tunnel' || p.indoor === 1 || f.type < 2) continue;
    const rail = kind === 'rail' || kind === 'transit';
    const bridge = p.brunnel === 'bridge' || kind === 'bridge';
    const width = (p.ramp === 1 ? 5 : widths.get(kind)) * ppm;
    const dirt = kind === 'track' || p.surface === 'unpaved';
    const colour = rail ? '#665f56d9' : dirt ? '#ad957497' : kind === 'path' ? '#b6aa947e'
      : width >= 8 * ppm ? '#797870bf' : '#96928ab3';
    roads.push({ path:pathFor(f.loadGeometry(), size / f.extent, f.type === 3),
      area:f.type === 3, colour, rail, bridge, width, level:+p.layer || +bridge });
    if (rail) counts.rail++;
    else counts.roads++;
    if (bridge) counts.bridges++;
  }
  roads.sort((a, b) => a.level - b.level || b.area - a.area || a.width - b.width);
  // Lay down shadows and verges for the whole level before its asphalt.
  // Otherwise adjacent bridge segments can cast shadows onto their own deck.
  for (let start = 0; start < roads.length;) {
    let end = start;
    while (end < roads.length && roads[end].level === roads[start].level) {
      const { path, area, bridge, width } = roads[end++];
      if (!bridge) continue;
      ctx.translate(5 * ppm, -2.07 * ppm);
      if (area) fill(ctx, path, '#10192378');
      else stroke(ctx, path, '#10192378', width + 2 * ppm);
      ctx.resetTransform();
    }
    for (let i = start; i < end; i++) {
      const { path, area, colour, bridge, width } = roads[i];
      if (area) fill(ctx, path, colour);
      else if (width > 3 * ppm) {
        stroke(ctx, path, bridge ? '#c4bba7d6' : '#37393234', width + 1.75 * ppm);
        if (width >= 10 * ppm) stroke(ctx, path, '#c5beafaa', width + 1.1 * ppm);
      }
    }
    for (let i = start; i < end; i++) {
      const { path, area, colour, width, rail } = roads[i];
      if (area) continue;
      stroke(ctx, path, colour, width);
      if (rail || width >= 8 * ppm) {
        ctx.lineCap = 'butt';
        ctx.setLineDash(rail ? [ppm, 2 * ppm] : [3 * ppm, 7 * ppm]);
        stroke(ctx, path, rail ? '#28232094' : '#eee9d09c', rail ? width * .86 : .65 * ppm);
        ctx.setLineDash([]);
        ctx.lineCap = 'round';
        if (rail) {
          stroke(ctx, path, '#b1aca4c0', 2 * ppm);
          stroke(ctx, path, '#3d3934c0', 1.1 * ppm);
        }
      }
    }
    start = end;
  }
}

// Weathered tile, slate and zinc. Keep the skylight in the shaded plane
// cooler than the sunlit slope. Build the swatches once per worker.
const pitched = [
  '#965f4d','#a96950','#b97c5f','#985e4c','#a96f5b','#896054',
  '#746862','#655f59','#65676b','#7a7772','#878686','#938474',
  '#9c9283','#afa392','#898684','#a6a7a2',
].map(base => {
  const [r,g,b] = [1,3,5].map(i => parseInt(base.slice(i,i+2),16));
  const tint = d => `rgb(${r+d} ${g+Math.round(d*.91)} ${b+Math.round(d*.7)})`;
  return { base, sun:tint(39), shade:tint(-42), ridge:tint(68), light:tint(18), dark:tint(-21) };
});

// A single repeating fill for a flat roof, including membrane joints,
// weathering and small groups of skylights and plant with their own shadows.
// The repeat divides a 768px tile. No clips, image readbacks or per-unit paths.
const slabs = [
  '#85847e','#aeaaa1','#bab4a8','#cfc8b8','#a79684','#9e9d97',
  '#d4d2ca','#b5b6b3','#8b9193','#a8afb0','#c1b7a2','#797b79',
].map((base, index) => ({ base, index, patterns:[] }));

function roofSheet(material) {
  const side = 96;
  const canvas = new OffscreenCanvas(side, side);
  const brush = canvas.getContext('2d', { willReadFrequently:true });
  function rect(colour, x, y, w, h) {
    brush.fillStyle = colour;
    brush.fillRect(x, y, w, h);
  }
  rect(material.base, 0, 0, side, side);
  for (let y = 0; y < side; y += 12) {
    for (let x = 0; x < side; x += 16) {
      const n = hash(x + 1, y + material.index);
      rect(n & 1 ? '#fffaed14' : '#30282015', x, y, 16, 12);
      rect('#3335322b', x, y, 16, 1);
      rect('#fff8de32', x, y+1, 16, 1);
      if ((n & 192) === 0) continue;
      const u = x + 1 + (n >> 2 & 3), v = y + 3 + (n >> 5 & 3);
      if (n & 256) {
        const w = 2 + (n >> 9 & 3), h = 2 + (n >> 11 & 1);
        rect('#242c36aa', u+1, v-1, w+1, h+1);
        rect('#555854aa', u, v, w, h+1);
        rect('#ebe8da', u, v, w, h);
        rect('#777b7c', u+1, v, 1, 1);
      } else {
        for (let j = 0; j < 3; j++) {
          rect('#444e59c4', u+j*3, v, 2, 3);
          rect('#fff9e7c7', u+j*3, v+3, 2, 1);
        }
      }
      if (n & 16384) continue;
      rect('#303843bb', x+13, y+8, 2, 1);
      rect('#f7f3e2e0', x+12, y+9, 2, 1);
    }
  }
  return canvas;
}

// Quantize the rectangular grid to 16 orientations over a quarter turn.
// Use the nearest axis so the small shadows stay on the eastern side.
function flatRoof(ctx, material, nx = 0, ny = 0) {
  const step = Math.PI / 32;
  const key = nx && ny ? Math.round(Math.atan2(ny, nx) / step) & 15 : 0;
  let paint = material.patterns[key];
  if (!paint) {
    material.sheet ??= roofSheet(material);
    paint = ctx.createPattern(material.sheet, 'repeat');
    if (key) {
      const angle = (key > 8 ? key - 16 : key) * step;
      const c = Math.cos(angle), s = Math.sin(angle);
      paint.setTransform({ a:c, b:s, c:-s, d:c });
    }
    material.patterns[key] = paint;
  }
  return paint;
}

// Project onto the normal of the longest eave. A ridge follows the actual
// orientation of each house, with the brighter plane always facing the sun.
function roofPaint(ctx, outer, scale, seed, ppm, tower, crosses) {
  const slab = slabs[seed % slabs.length];
  const colour = pitched[seed % pitched.length];
  const gable = !tower && (seed & 48) !== 0 && outer.length <= 12;
  let nx = 0, ny = 0, longest = 0;
  for (let i = 1; i < outer.length; i++) {
    const dx = outer[i].x - outer[i-1].x, dy = outer[i].y - outer[i-1].y;
    if (dx*dx + dy*dy > longest) {
      longest = dx*dx + dy*dy;
      nx = -dy;
      ny = dx;
    }
  }
  const lengthSquared = longest * scale * scale;
  if (lengthSquared < 10) return gable ? colour.base : slab.base;
  // A rotated pattern has a tile-local origin. At joins use only the
  // axis-aligned repeat, even if the whole footprint fits in the buffer.
  const align = !crosses && lengthSquared >= 100;
  if (!gable) return align ? flatRoof(ctx, slab, nx, ny) : flatRoof(ctx, slab);
  const k = (nx - .4142 * ny < 0 ? -1 : 1) / Math.sqrt(longest);
  nx *= k;
  ny *= k;
  let lo = Infinity, hi = -Infinity;
  for (const pt of outer) {
    const d = (pt.x * nx + pt.y * ny) * scale;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  if (hi - lo < 2) return colour.base;
  if (hi - lo >= 23 * ppm) return align ? flatRoof(ctx, slab, nx, ny) : flatRoof(ctx, slab);
  const gradient = ctx.createLinearGradient(lo*nx, lo*ny, hi*nx, hi*ny);
  const across = nx - .4142 * ny > .5;
  const ridge = .43 + (seed >>> 24) * .00055;
  gradient.addColorStop(0, colour.base);
  gradient.addColorStop(.14, across ? colour.sun : colour.light);
  gradient.addColorStop(ridge - .05, across ? colour.sun : colour.light);
  gradient.addColorStop(ridge, colour.ridge);
  gradient.addColorStop(ridge + .04, across ? colour.shade : colour.dark);
  gradient.addColorStop(1, colour.dark);
  return gradient;
}

// The shadow is the footprint swept east-northeast, away from the WSW
// sun. Add only sun-facing edges to the translated footprint (MVT winding).
function cast(rings, scale, dx) {
  const dy = -.4142 * dx;
  const shade = new Path2D();
  for (const ring of rings) {
    let x = ring[0].x * scale, y = ring[0].y * scale;
    shade.moveTo(x + dx, y + dy);
    for (let i = 1; i < ring.length; i++) {
      const u = ring[i].x * scale, v = ring[i].y * scale;
      if ((u - x) * dy > (v - y) * dx) {
        shade.lineTo(x, y);
        shade.lineTo(u, v);
      }
      shade.lineTo(u + dx, v + dy);
      x = u;
      y = v;
    }
    shade.closePath();
  }
  return shade;
}

function buildings(ctx, layer, { x, y, size }, ppm, counts) {
  // Sort the merged features, not thousands of individual polygons.
  const features = [], footprints = [];
  for (let i = 0; i < layer?.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 3) continue;
    const height = Math.max(1, +f.properties.render_height || 5);
    features.push({ f, height });
  }
  features.sort((a, b) => a.height - b.height);
  function finishRoofs() {
    for (const { path, paint } of footprints) fill(ctx, path, paint);
    footprints.length = 0;
  }
  let towers = false;
  for (const { f, height } of features) {
    // Only towers shade neighbouring roofs. Near-equal heights should
    // not cast their entire ground shadow across the next house.
    if (!towers && height >= 22) {
      finishRoofs();
      towers = true;
    }
    const extent = f.extent, scale = size / extent, buffer = extent / 64;
    // Never project a shadow farther than the provider's geometry buffer.
    const dx = Math.min(height * .88 * ppm, size / 64);
    const contact = Math.min(dx * .55, 2.6 * ppm);
    // OpenFreeMap merges thousands of buildings of equal height into a
    // single feature. Split exterior rings, retaining their courtyard holes.
    for (const rings of classifyRings(f.loadGeometry())) {
      if (!rings.length) continue;
      const outer = rings[0];
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const pt of outer) {
        left = Math.min(left, pt.x);
        top = Math.min(top, pt.y);
        right = Math.max(right, pt.x);
        bottom = Math.max(bottom, pt.y);
      }
      counts.buildings++;
      // Count buffered geometry but skip paint when even the cast misses.
      if (left >= extent || bottom <= 0 || right * scale + dx <= 0 || top * scale - .4142 * dx >= size) continue;
      const crosses = left < 0 || top < 0 || right > extent || bottom > extent;
      const clipped = (left < 0 && (left <= -buffer || right >= buffer))
        || (top < 0 && (top <= -buffer || bottom >= buffer))
        || (right > extent && (right >= extent+buffer || left <= extent-buffer))
        || (bottom > extent && (bottom >= extent+buffer || top <= extent-buffer));
      const path = pathFor(rings, scale, true);
      const shade = cast(rings, scale, dx);
      // Subpixel contact bands merge with the penumbra on small roofs.
      if (dx < 2.5 && Math.max(right - left, bottom - top) * scale < 9) {
        fill(ctx, shade, '#111c29af');
      } else {
        fill(ctx, shade, '#1723338e');
        ctx.translate(contact, -.4142 * contact);
        fill(ctx, path, '#0c151f70');
        ctx.resetTransform();
      }
      // Clipping can change both the longest edge and the bounding box.
      // Use the same world-aligned sheet on both halves of a cut roof.
      if (clipped) {
        footprints.push({ path, paint:flatRoof(ctx, slabs[hash(height, 0) % slabs.length]) });
        continue;
      }
      const gx = x * extent + left, gy = y * extent + top;
      let seed = hash(gx, gy);
      // Neighbours often share a family of materials. Keep individual
      // variation in the low bits and use global coordinates at tile joins.
      if (seed & 128) seed = (seed & ~12) | (hash(gx >> 8, gy >> 8) & 12);
      const paint = roofPaint(ctx, outer, scale, seed >>> 0, ppm, towers, crosses);
      footprints.push({ path, paint });
    }
  }
  finishRoofs();
}

// A repeat divides the 768px tile exactly. Source-atop keeps holes and
// unmapped ground transparent and avoids reading the whole tile back.
function texture(ctx, size) {
  grain ??= pattern(ctx, 192, (data, i, x, y) => {
    const n = hash(x, y);
    data[i] = data[i+1] = data[i+2] = n & 1 ? 246 : 17;
    data[i+3] = (n >>> 8) % 22;
  });
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, size, size);
}

export function paintSurface(ctx, bytes, { x, y, z, lat, size }) {
  const { layers } = new VectorTile(new PbfReader(bytes));
  const ppm = size * 2 ** z / (40075016.686 * Math.cos(lat * Math.PI / 180));
  const counts = { buildings:0, roads:0, bridges:0, rail:0, aeroways:0, water:0, land:0 };
  ctx.save();
  try {
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.clearRect(0, 0, size, size);
    ground(ctx, layers, { x, y, size }, ppm, counts);
    pavement(ctx, layers.aeroway, size, ppm, counts);
    transport(ctx, layers.transportation, size, ppm, counts);
    buildings(ctx, layers.building, { x, y, size }, ppm, counts);
    if (Object.values(counts).some(Boolean)) texture(ctx, size);
    return counts;
  } finally {
    ctx.restore();
  }
}

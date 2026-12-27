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
  grass:'#76834c30', wood:'#253e2a58', wetland:'#465f4430', sand:'#d5be9345',
  rock:'#82776920', pitch:'#46723f50', park:'#536e3830', cemetery:'#46563b29',
  industrial:'#847b751a', quarry:'#bdad9050', farmyard:'#ab936a32',
}));
const fields = ['#af95573c','#73793a38','#c7b17a34','#5b713936','#9e824137'];

function ground(ctx, layers, size, ppm, counts) {
  for (const layer of [layers.landuse, layers.landcover]) {
    for (let i = 0; i < layer?.length; i++) {
      const f = layer.feature(i), kind = f.properties.class;
      const colour = kind === 'farmland' ? fields[hash(f.id, 7) % fields.length] : cover.get(kind);
      if (f.type !== 3 || !colour) continue;
      fill(ctx, pathFor(f.loadGeometry(), size / f.extent, true), colour);
      counts.land++;
    }
  }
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
        fill(ctx, path, p.class === 'ocean' ? '#143a504f' : '#20465388');
        stroke(ctx, path, '#48706948', ppm * 3);
      }
      counts.water++;
    }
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
    const width = (p.ramp ? 5 : widths.get(kind)) * ppm;
    const dirt = kind === 'track' || p.surface === 'unpaved';
    const colour = rail ? '#665f56d9' : dirt ? '#ad957497' : kind === 'path' ? '#b6aa947e'
      : width >= 8 * ppm ? '#706e6bdc' : '#95918ac7';
    roads.push({ path:pathFor(f.loadGeometry(), size / f.extent, f.type === 3),
      area:f.type === 3, colour, rail, bridge, width, level:+p.layer || +bridge });
    if (rail) counts.rail++;
    else counts.roads++;
    if (bridge) counts.bridges++;
  }
  roads.sort((a, b) => a.level - b.level || b.area - a.area || a.width - b.width);
  for (const { path, area, colour, width, bridge, rail } of roads) {
    if (bridge) {
      ctx.translate(5 * ppm, -2 * ppm);
      if (area) fill(ctx, path, '#10192380');
      else stroke(ctx, path, '#10192380', width + 2 * ppm);
      ctx.resetTransform();
    }
    if (area) {
      fill(ctx, path, colour);
      continue;
    }
    if (width > 3 * ppm) stroke(ctx, path, bridge ? '#cec4abd6' : '#39383264', width + 1.9 * ppm);
    stroke(ctx, path, colour, width);
    if (rail || width >= 8 * ppm) {
      ctx.setLineDash(rail ? [ppm, 2 * ppm] : [3 * ppm, 7 * ppm]);
      stroke(ctx, path, rail ? '#28232094' : '#eee9d087', rail ? width * .86 : .65 * ppm);
      ctx.setLineDash([]);
      if (rail) stroke(ctx, path, '#b1aca497', 1.3 * ppm);
    }
  }
}

const roofs = [
  '#8c8882','#aca59a','#beb7aa','#807e79','#948f85','#a69f92','#b2aaa0','#797a78',
  '#968a7c','#9fa09e','#8a8180','#b1a18f','#a06e59','#966353','#a77c65','#7f8587',
].map(base => {
  const rgb = [1, 3, 5].map(i => parseInt(base.slice(i, i + 2), 16));
  const tint = d => `rgba(${rgb[0]+d},${rgb[1]+d},${rgb[2]+Math.round(d*.8)},.94)`;
  return { base:base+'eb', sun:tint(32), shade:tint(-34), ridge:tint(52) };
});

// Project onto the normal of the longest eave. A ridge follows the actual
// orientation of each house, with the brighter plane always facing the sun.
function roofPaint(ctx, outer, scale, seed, ppm) {
  const colour = roofs[seed % roofs.length];
  let nx = 0, ny = 0, longest = 0;
  for (let i = 1; i < outer.length; i++) {
    const dx = outer[i].x - outer[i-1].x, dy = outer[i].y - outer[i-1].y;
    if (dx*dx + dy*dy > longest) {
      longest = dx*dx + dy*dy;
      nx = -dy;
      ny = dx;
    }
  }
  if (longest * scale * scale < 10) return colour.base;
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
  const gradient = ctx.createLinearGradient(lo*nx, lo*ny, hi*nx, hi*ny);
  if (hi - lo < 23 * ppm && (seed & 48) !== 0 && outer.length <= 12) {
    gradient.addColorStop(0, colour.base);
    gradient.addColorStop(.42, colour.sun);
    gradient.addColorStop(.48, colour.ridge);
    gradient.addColorStop(.53, colour.shade);
    gradient.addColorStop(1, colour.base);
  } else {
    // Flat slabs retain a narrow parapet and a less pronounced falloff.
    const rim = Math.min(.2, .9 * ppm / (hi - lo));
    gradient.addColorStop(0, colour.sun);
    gradient.addColorStop(rim, colour.shade);
    gradient.addColorStop(rim*2, colour.base);
    gradient.addColorStop(1 - rim, colour.base);
    gradient.addColorStop(1, colour.sun);
  }
  return gradient;
}

// The shadow is the footprint swept east-northeast, away from the WSW
// sun. Add only sun-facing edges to the translated footprint (MVT winding).
function cast(ctx, rings, scale, dx) {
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
  fill(ctx, shade, '#0e1723a0');
}

function buildings(ctx, layer, { x, y, size }, ppm, counts) {
  const footprints = [];
  for (let i = 0; i < layer?.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 3) continue;
    const scale = size / f.extent;
    const height = Math.max(1, +f.properties.render_height || 5);
    // OpenFreeMap merges thousands of buildings of equal height into a
    // single feature. Split exterior rings, retaining their courtyard holes.
    for (const rings of classifyRings(f.loadGeometry())) {
      if (!rings.length) continue;
      const outer = rings[0];
      let left = Infinity, top = Infinity;
      for (const pt of outer) {
        left = Math.min(left, pt.x);
        top = Math.min(top, pt.y);
      }
      const seed = hash(x * f.extent + left, y * f.extent + top);
      const path = pathFor(rings, scale, true);
      cast(ctx, rings, scale, Math.min(height * .72 * ppm, size / 24));
      footprints.push({ path, height, paint:roofPaint(ctx, outer, scale, seed, ppm) });
    }
  }
  footprints.sort((a, b) => a.height - b.height);
  for (const { path, paint } of footprints) {
    ctx.translate(-.65 * ppm, .27 * ppm);
    stroke(ctx, path, '#f9e9cd88', 1.35 * ppm);
    ctx.resetTransform();
    fill(ctx, path, paint);
  }
  counts.buildings = footprints.length;
}

// A repeat divides the 768px tile exactly. Source-atop keeps holes and
// unmapped ground transparent and avoids reading the whole tile back.
let grain;
function texture(ctx, size) {
  if (!grain) {
    const canvas = new OffscreenCanvas(192, 192);
    const brush = canvas.getContext('2d');
    const image = brush.createImageData(192, 192);
    for (let i = 0; i < image.data.length; i += 4) {
      const n = hash(i, 127);
      const tone = n & 1 ? 246 : 17;
      image.data[i] = image.data[i+1] = image.data[i+2] = tone;
      image.data[i+3] = (n >>> 8) % 22;
    }
    brush.putImageData(image, 0, 0);
    grain = ctx.createPattern(canvas, 'repeat');
  }
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, size, size);
}

export function paintSurface(ctx, bytes, { x, y, z, lat, size }) {
  const { layers } = new VectorTile(new PbfReader(bytes));
  const ppm = size * 2 ** z / (40075016.686 * Math.cos(lat * Math.PI / 180));
  const counts = { buildings:0, roads:0, bridges:0, rail:0, water:0, land:0 };
  ctx.save();
  try {
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.clearRect(0, 0, size, size);
    ground(ctx, layers, size, ppm, counts);
    transport(ctx, layers.transportation, size, ppm, counts);
    buildings(ctx, layers.building, { x, y, size }, ppm, counts);
    if (counts.buildings || counts.roads || counts.land || counts.rail || counts.water) texture(ctx, size);
    return counts;
  } finally {
    ctx.restore();
  }
}

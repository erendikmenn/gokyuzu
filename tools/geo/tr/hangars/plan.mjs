// Metres in the existing airport frame. Convert the footprint into a local
// right-handed frame per wall: +X along the wall, +Y up and +Z out to the apron.
// The GLB root already follows the terrain at the original building anchor.
export const AIRPORTS = ['ltac', 'ltbj', 'ltba', 'ltfm', 'ltfj'];

const dot = ([x, z], [a, b]) => x * a + z * b;
const sub = ([x, z], [a, b]) => [x - a, z - b];
export const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

function winding(ring) {
  const v = ring.reduce((sum, [x, z], i) => {
    const [a, b] = ring[(i + 1) % ring.length];
    return sum + x * b - z * a;
  }, 0);
  if (Math.abs(v) < .01) throw new Error('Degenerate airport footprint');
  return Math.sign(v);
}

export function walls(building) {
  const { poly, anchor } = building, reverse = winding(poly) > 0;
  return poly.map((p, index) => {
    const q = poly[(index + 1) % poly.length];
    const a = reverse ? q : p, b = reverse ? p : q;
    const delta = sub(b, a), width = Math.hypot(...delta);
    if (width < .001) throw new Error('Zero wall span in ' + building.id);
    const tangent = delta.map(t => t / width), normal = [-tangent[1], tangent[0]];
    return {
      index, width, tangent, normal,
      point(x, y, z) {
        return [a[0] - anchor[0] + x * tangent[0] + z * normal[0], y,
          a[1] - anchor[1] + x * tangent[1] + z * normal[1]];
      },
      project(p) {
        const v = sub(p, a);
        return [dot(v, tangent), -dot(v, normal)];
      },
    };
  });
}

// Inside spans of one section, including gaps in concave roofs and courtyards.
function sections(rings, x) {
  const cuts = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      if ((ax <= x) !== (bx <= x)) cuts.push(az + (x - ax) * (bz - az) / (bx - ax));
    }
  }
  cuts.sort((a, b) => a - b);
  const spans = [];
  for (let i = 0; i + 1 < cuts.length; i += 2) spans.push([cuts[i], cuts[i + 1]]);
  return spans;
}

function inside(p, b) {
  return sections([b.poly, ...(b.holes || [])], p[0]).some(([a, z]) => p[1] >= a && p[1] <= z);
}

function clearance(b, face, buildings, distance = 1) {
  // Avoid putting a projecting return on a party wall in a general-aviation row.
  for (const u of [.12, .5, .88]) {
    const [x, , z] = face.point(u * face.width, 0, distance);
    const p = [x + b.anchor[0], z + b.anchor[1]];
    if (buildings.some(other => inside(p, other))) return false;
  }
  return true;
}

function clipStrip(rings, lo, hi) {
  // Intersect the interior intervals at both sides and on either side of
  // every corner in between. Linear edges can't turn within the open spans.
  const probes = [hi];
  for (const ring of rings) for (const [x] of ring) {
    if (x > lo && x < hi) probes.push(x - .0001, x + .0001);
  }
  let spans = sections(rings, lo);
  for (const x of probes) {
    const next = sections(rings, x);
    spans = spans.flatMap(([a, b]) => next.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]))
      .filter(([a, b]) => b > a);
  }
  return spans;
}

export function roofBays(b, face) {
  const rings = b.inset ? [b.inset, ...(b.inset_holes || [])] : [b.poly, ...(b.holes || [])];
  const local = rings.map(r => r.map(face.project));
  const xs = local[0].map(v => v[0]), xmin = Math.min(...xs), width = Math.max(...xs) - xmin;
  const count = clamp(Math.round(width / (width > 80 ? 13 : 10)), 2, 23);
  const pitch = width / (count + .25);
  const half = clamp(pitch * .14, .74, 1.95);
  const slots = [];
  for (let i = 0; i < count; ++i) {
    const x = xmin + pitch * (i + .625);
    const spans = clipStrip(local, x - half - .32, x + half + .32);
    const longest = spans.sort(([a, b], [c, d]) => (d - c) - (b - a))[0];
    if (!longest || longest[1] - longest[0] < 8) continue;
    const margin = clamp((longest[1] - longest[0]) * .12, 1.65, 10);
    slots.push({ x, half, start: longest[0] + margin, end: longest[1] - margin });
  }
  return slots;
}

export function planHangars(meta, any = false) {
  const icao = meta.icao.toLowerCase();
  if (!any && !AIRPORTS.includes(icao) && !(icao === 'ltbl' && meta.fictional === true))
    throw new Error('Unsupported airport ' + meta.icao);
  const buildings = meta.buildings.filter(b => b.kind === 'hangar' || b.kind === 'cargo');
  let bay = 0;
  return buildings.map(b => {
    const faces = walls(b);
    for (const face of faces) face.clear = clearance(b, face, buildings);
    const widest = faces.slice().sort((a, b) => b.width - a.width);
    const explicit = b.kind === 'hangar' && b.door_edge >= 0;
    const apron = f => f.clear && [4, 9, 15].every(d => clearance(b, f, buildings, d));
    const front = explicit ? faces[b.door_edge] : widest.find(apron) || widest.find(f => f.clear) || widest[0];
    if (!front) throw new Error('Missing hangar front ' + b.id);
    // A very short door on a stepped front is a poor guide to roof orientation.
    const roof = front.width < .4 * widest[0].width ? widest[0] : front;
    const sequence = [...b.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
    const label = b.kind === 'hangar' ? ++bay : 0;
    return { icao, anchor: b.kind + '_' + b.id, origin: b.anchor, height: b.h, cargo: b.kind === 'cargo', sequence, explicit, label,
      faces, front, roof, slots: roofBays(b, roof) };
  });
}

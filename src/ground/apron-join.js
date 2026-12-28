import { atStand } from './stands.js';

// A terminal alley can be missing from the vector chart even though the
// regional survey shows continuous concrete up to a perpendicular taxiway.
// Join to the side of that lane only inside the existing apron. This is a
// game lead-in, never a new taxiway, paved area, or runway crossing.
export function sideApronLink(gate, paths, runways) {
  if (!gate?.mapped || !gate.paved || !paths?.length || !runways?.length) return null;
  const sin = Math.sin(gate.heading), cos = Math.cos(gate.heading);
  const origin = { ...gate.stop, h: gate.headingDeg };
  const back = p => (p.z - origin.z) * cos - (p.x - origin.x) * sin;
  const side = p => (p.z - origin.z) * sin + (p.x - origin.x) * cos;
  const options = [];
  const strips = runways.map(({ ends: [a, b], width }) => {
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    return p => {
      const d = Math.max(0, Math.min(1, ((p.x-a.x)*dx + (p.z-a.z)*dz)/(length*length)));
      return Math.hypot(p.x-a.x-d*dx, p.z-a.z-d*dz) > width/2 + 46;
    };
  });
  for (const line of paths) for (let i = 1; i < line.length; i++) {
    const a = line[i-1], b = line[i];
    const u = side(a), v = side(b), x = back(a), y = back(b);
    // Preserve any surveyed exit already crossing the stand's push area.
    if (u*v <= 0 && Math.abs(v-u) > 1) {
      const depth = x - u*(y-x)/(v-u);
      if (depth >= 60 && depth <= 163) return null;
    }
    // At most one degree off square. The graph permits neither a pivot
    // nor a turn through an obtuse angle at this new branch.
    if (Math.abs(y-x) < 48 || Math.abs((v-u)/(y-x)) > .0175) continue;
    for (const depth of [97, 91, 104]) {
      const t = (depth-x)/(y-x), edge = u + t*(v-u);
      if (t <= 0 || t >= 1 || Math.min(Math.abs(depth-x), Math.abs(depth-y)) < 22 ||
          Math.abs(edge) < 88 || Math.abs(edge) > 158) continue;
      options.push({ depth, edge });
    }
  }
  options.sort((a,b) => Math.abs(a.edge) - Math.abs(b.edge) + 2*(Math.abs(a.depth-97) - Math.abs(b.depth-97)));
  for (const { depth, edge } of options.slice(0,6)) {
    const sign = Math.sign(edge);
    let clear = true;
    const reach = Math.abs(edge) + 69, steps = Math.ceil(reach / 2);
    for (let i = 0; i <= steps && clear; i++) {
      const x = edge - sign * reach * i / steps;
      const p = atStand(origin, -depth, x);
      clear = strips.every(safe => safe(p)) && gate.paved(p);
      for (const d of [-13,-9,-4,4,9,13]) if (clear) clear = gate.paved(atStand(origin, d-depth, x));
    }
    if (clear) {
      const link = [atStand(origin, -depth, edge), atStand(origin, -depth, -sign*69)];
      link.apronExit = true;
      return link;
    }
  }
  return null;
}

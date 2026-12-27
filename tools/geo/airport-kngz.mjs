// Upgrade the old two-fence Alameda build without the Python GIS dependencies.
// Same runway frame, overrun lengths, shoulder and paint as airports_kngz.py.
// Feed airport_refine.mjs an untouched copy of kngz.{json,bin} in .cache/sf:
// node tools/geo/airport_refine.mjs --map sf --src .cache/sf --icao kngz --legacy-kngz --apply
import { readFileSync } from 'node:fs';

// Clip a convex polygon to one half-plane, retaining winding.
function clip(poly, axis, limit, sign) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i+1)%poly.length];
    const da = sign*(a[axis]-limit), db = sign*(b[axis]-limit);
    if (da >= 0) out.push(a);
    if (da*db < 0) out.push(a.map((v, j) => v+(b[j]-v)*da/(da-db)));
  }
  return out;
}

export function repairAlameda(meta, arrays) {
  const fields = JSON.parse(readFileSync(new URL('../../data/sf/runways.json', import.meta.url)));
  const { ends: [a, b], width } = fields.airports.find(f => f.icao === 'KNGZ').runways[0];
  const [ox, oz] = meta.origin, x0 = a.x-ox, z0 = a.z-oz;
  const length = Math.hypot(b.x-a.x, b.z-a.z), ux = (b.x-a.x)/length, uz = (b.z-a.z)/length;
  const local = ([x, z]) => [(x-x0)*ux+(z-z0)*uz, (z-z0)*ux-(x-x0)*uz];
  const point = ([s, t]) => [x0+s*ux-t*uz, z0+s*uz+t*ux];
  const west = 75, east = 60, half = width/2, shoulder = 7.5;
  if (meta.icao !== 'KNGZ' || meta.fence.length !== 2 || !arrays['marks.e16'])
    throw new Error('Expected the original two-fence KNGZ layout');

  // Open each ring at the long internal cross-field segment and follow its
  // outside from there. Keep the east gate and the inset at the historic hangars.
  function outside(seam) {
    for (const ring of meta.fence) {
      const i = ring.findIndex((p, j) => {
        if (!j) return false;
        const [s, t] = local(p), [u, v] = local(ring[j-1]);
        return Math.abs(s-seam) < .02 && Math.abs(u-seam) < .02 && t*v < 0;
      });
      if (i > 0) return [...ring.slice(i, -1), ...ring.slice(0, i)];
    }
    throw new Error('Missing original fence seam');
  }
  const left = outside(1850-15), right = outside(1850+15);
  const bend = Array.from({ length: 17 }, (_, i) => {
    const angle = i*Math.PI/32;
    return point([1850-15*Math.cos(angle), 545-15*Math.sin(angle)]).map(x => +x.toFixed(2));
  });
  const fence = [[...left, ...bend, ...right, left[0]]];

  // Keep original indices shared when clipping. Drop unused vertices too,
  // otherwise the old tips would still affect bounds and terrain sampling.
  for (const layer of ['surf.blast', 'surf.shoulder', 'marks']) {
    const pos = arrays[layer+'.p'], idx = arrays[layer+'.i'], paint = layer === 'marks';
    const coords = Array.from({ length: pos.length/2 }, (_, i) => local([pos[2*i], pos[2*i+1]]));
    const p = [], indices = [], colors = [], attrs = [], ids = new Map();
    const source = new Map(coords.map((v, i) => [v, i]));
    function vertex(v) {
      if (ids.has(v)) return ids.get(v);
      const i = source.get(v), id = p.length/2;
      ids.set(v, id);
      if (i === undefined) p.push(...point(v));
      else p.push(pos[2*i], pos[2*i+1]);
      if (paint) {
        if (i === undefined) {
          colors.push(1); // yellow, no runway rubber
          attrs.push(...[0, -1, -5000, -5000].map((x, k) => Math.round(x/meta.e16Scale[k])));
        } else {
          colors.push(arrays['marks.c'][i]);
          attrs.push(...arrays['marks.e16'].subarray(4*i, 4*i+4));
        }
      }
      return id;
    }
    function polygon(poly) {
      for (let j = 2; j < poly.length; j++) indices.push(vertex(poly[0]), vertex(poly[j-1]), vertex(poly[j]));
    }
    for (let k = 0; k < idx.length; k += 3) {
      const tri = [coords[idx[k]], coords[idx[k+1]], coords[idx[k+2]]];
      if (paint) {
        if (arrays['marks.c'][idx[k]] === 1) {
          // Replace the long-pad chevrons and remove the three taxi leads
          // that run along the threshold bars (lead_end in airports_build.py).
          if (tri.every(([s,t]) => (s < -1 || s > length+1) && Math.abs(t) < half)) continue;
          if (tri.every(([s,t]) => Math.min(Math.abs(s), Math.abs(s-length)) < .2 &&
              Math.abs(t) > 2.9 && Math.abs(t) < half)) continue;
        }
        polygon(tri);
      } else polygon(clip(clip(tri, 0, -west, 1), 0, length+east, -1));
    }
    for (const [s, direction, depth] of [[0, -1, west], [length, 1, east]]) {
      // Orient both ends the same way in the (outward, lateral) frame.
      const end = poly => polygon(poly.map(([d,t]) => [s+direction*d, direction*t]));
      if (layer === 'surf.shoulder') {
        const w = half+shoulder;
        end([[depth,-w], [depth,w], [depth+shoulder,w], [depth+shoulder,-w]]);
      }
      if (paint) {
        const r = .45/Math.SQRT2, w = half*.9;
        for (let d = 7.6; d < depth-4; d += 15.2) {
          // Two 90 cm strokes meeting at the centre, cut off at the new pad end.
          const arm = clip([[d-2*r,0], [d+w-r,w+r], [d+w+r,w-r], [d+2*r,0]], 0, depth, -1);
          end(arm);
          end(arm.map(([x,y]) => [x,-y]).reverse());
        }
      }
    }
    arrays[layer+'.p'] = Float32Array.from(p);
    arrays[layer+'.i'] = (p.length/2 > 65535 ? Uint32Array : Uint16Array).from(indices);
    if (paint) {
      arrays['marks.c'] = Uint8Array.from(colors);
      arrays['marks.e16'] = Int16Array.from(attrs);
    }
  }
  return fence;
}

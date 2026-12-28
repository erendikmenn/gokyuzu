import { ShapeUtils, Vector2 } from 'three';

// A thin concourse may span a whole lane without putting a single vertex
// on it. Test the edges and the enclosed centre as well as the corners.
function rectangle(x,z,dx,dz,half,depth) {
  function contains(u,v,margin=0) {
    return Math.abs((u-x)*dx+(v-z)*dz) < half+margin &&
      Math.abs((v-z)*dx-(u-x)*dz) < depth+margin;
  }
  function overlaps(ring,margin=0) {
    const w = half+margin, h = depth+margin;
    let a = ring.at(-1), inside = false;
    let u = (a.x-x)*dx+(a.y-z)*dz, v = (a.y-z)*dx-(a.x-x)*dz;
    for (const point of ring) {
      const r = (point.x-x)*dx+(point.y-z)*dz, s = (point.y-z)*dx-(point.x-x)*dz;
      if ((v>0)!==(s>0) && u + v*(r-u)/(v-s) > 0) inside = !inside;
      // Separating axes of the box and the line segment.
      if (Math.min(u,r) < w && Math.max(u,r) > -w &&
          Math.min(v,s) < h && Math.max(v,s) > -h &&
          Math.abs(u*s-v*r) <= w*Math.abs(s-v)+h*Math.abs(r-u)) return true;
      u = r;
      v = s;
    }
    return inside;
  }
  function outline(margin) {
    const a=half+margin, b=depth+margin;
    const at=(u,v)=>new Vector2(x+dx*u-dz*v,z+dz*u+dx*v);
    return [at(-a,-b),at(-a,b),at(a,b),at(a,-b)];
  }
  return {contains,overlaps,outline};
}

// Metres from the field origin. The widest fleet member spans 65 m.
// Include the tug in front of the nose, the sign, parked vehicles and the
// full straight sweep behind the tail (see ground/stands.js).
export function protectedAreas(x,z,frames,gate) {
  const zones = frames.map(f => {
    const p = f.at(0,(f.start+f.finish)/2);
    return rectangle(p.x-x,p.z-z,-f.dz,f.dx,f.width/2+35,(f.finish-f.start)/2+35);
  });
  const c = Math.cos(gate.heading), s = Math.sin(gate.heading);
  const service = rectangle(gate.x-x-s*28,gate.z-z+c*28,c,s,38,72);
  // Fixed head (-17,-31) and maximum 58 m reach in ground/gate-bridge.
  const tunnel = rectangle(gate.x-x-17*c+60*s,gate.z-z-17*s-60*c,c,s,2.5,31);
  return { service, tunnel, onRunway: ring => zones.some(zone=>zone.overlaps(ring)) };
}

export function inside(x, z, polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > z) !== (b.y > z) && x < a.x + (z - a.y) * (b.x - a.x) / (b.y - a.y)) hit = !hit;
  }
  return hit;
}

// A service stand can intersect a finger of a very large concourse (YSSY).
// Split only conflicting footprints. Keep directed wall fragments outside
// the rectangle and the reverse rectangle fragments inside the building.
// Trace separate closed outlines, retaining genuine courtyard holes.
export function clearStand(rings,service) {
  const margin=.65;
  const edges=ring=>ring.map((a,i)=>{
    const b=ring[(i+1)%ring.length];
    return {a,u:b.x-a.x,v:b.y-a.y,points:[{t:0,p:a},{t:1,p:b}]};
  });
  const border=edges(service.outline(margin)), next=new Map();
  const key=p=>Math.round(p.x*1e4)+','+Math.round(p.y*1e4);
  function retain(edge,keep) {
    const parts=edge.points.sort((a,b)=>a.t-b.t);
    for (let i=1; i<parts.length; i++) {
      const a=parts[i-1].p,b=parts[i].p;
      if (!keep((a.x+b.x)/2,(a.y+b.y)/2)) continue;
      const k=key(a), end=key(b);
      if (k===end) continue;
      // A non-manifold boundary is safer to omit than to fill arbitrarily.
      if (next.has(k)) return false;
      next.set(k,{p:a,end});
    }
    return true;
  }
  const outside=(x,z)=>!service.contains(x,z,margin);
  for (const [i,ring] of rings.entries()) {
    if (ShapeUtils.isClockWise(ring)!==(i!==0)) ring.reverse();
    for (const e of edges(ring)) {
      for (const b of border) {
        const denom=e.u*b.v-e.v*b.u;
        if (Math.abs(denom)<1e-9) continue;
        const x=b.a.x-e.a.x, z=b.a.y-e.a.y;
        const t=(x*b.v-z*b.u)/denom, r=(x*e.v-z*e.u)/denom;
        if (t<0 || t>1 || r<0 || r>1) continue;
        const p=new Vector2(e.a.x+t*e.u,e.a.y+t*e.v);
        e.points.push({t,p});
        b.points.push({t:r,p});
      }
      if (!retain(e,outside)) return [];
    }
  }
  const [outer,...holes]=rings;
  const solid=(x,z)=>inside(x,z,outer)&&!holes.some(h=>inside(x,z,h));
  for (const b of border) if (!retain(b,solid)) return [];
  const result=[], courts=[];
  while (next.size) {
    const start=next.keys().next().value, ring=[];
    let k=start;
    do {
      const edge=next.get(k);
      if (!edge) return [];
      next.delete(k);
      ring.push(edge.p);
      k=edge.end;
    } while (k!==start);
    if (ring.length<3) continue;
    const area=ShapeUtils.area(ring);
    if (area<0) courts.push(ring);
    else if (area>20) result.push([ring]);
  }
  for (const hole of courts) {
    result.find(([ring])=>inside(hole[0].x,hole[0].y,ring))?.push(hole);
  }
  return result;
}

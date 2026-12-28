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
  return {contains,overlaps};
}

// Metres from the field origin. The widest fleet member spans 65 m.
// Include the tug in front of the nose, the sign, parked vehicles and the
// full straight sweep behind the tail (see ground/stands.js).
export function protectedAreas(x,z,frames,gate) {
  const zones = frames.map(f => {
    const p = f.at(0,f.length/2);
    return rectangle(p.x-x,p.z-z,-f.dz,f.dx,f.width/2+35,f.length/2+35);
  });
  const c = Math.cos(gate.heading), s = Math.sin(gate.heading);
  const service = rectangle(gate.x-x-s*28,gate.z-z+c*28,c,s,38,72);
  // Fixed head (-17,-31) and maximum 58 m reach in ground/gate-bridge.
  const tunnel = rectangle(gate.x-x-17*c+60*s,gate.z-z-17*s-60*c,c,s,2.5,31);
  return { service, tunnel, blocks: ring => service.overlaps(ring) || zones.some(zone=>zone.overlaps(ring)) };
}

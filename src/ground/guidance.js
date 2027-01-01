import { atStand } from './stands.js';

export const PUSH = 52;   // straight tow, in metres
// Lever travel per second while the jet is taxiing normally. Only a safety stop,
// Dur, the pedals and a stop that the brakes alone would miss (stopAssist) snap
// the lever shut.
export const EASE = 0.18;
// Breakaway thrust for a stationary aircraft. Never command it automatically.
export function taxiKey(f) {
  return f.spec?.id === 'a350' && f.groundSpeed < 0.25 ? 3 : 2;
}

const wrap = (h) => h - 360 * Math.round(h / 360);

/** The nose wheel, not the camera or the CG, belongs on the stop bar. */
export function guidance(f, stop) {
  const h = f.heading, p = atStand({ ...f.position, h }, stop.nose);
  const dx = stop.x - p.x, dz = stop.z - p.z, a = stop.h * Math.PI / 180;
  const left = dx * Math.sin(a) - dz * Math.cos(a), right = dx * Math.cos(a) + dz * Math.sin(a);
  const turn = wrap(stop.h - h), distance = Math.hypot(dx, dz);
  const lined = Math.abs(turn) < 6 && Math.abs(right) < 1.8;
  const near = lined && Math.abs(left) <= 2.5;
  const ready = near && f.onGround && !f.crashed && f.groundSpeed < 0.25 && f.throttle < 0.05 && !f.reverserCmd;
  const bearing = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
  return { p: { ...p, h, nose: stop.nose }, left, right, turn, distance, bearing, lined, near, ready };
}

// Only retard the lever and brake, never steer or accelerate. The pilot taxis on marked
// pavement. Outside the final aligned metres there is no assumption of a route to the gate.
// `last` is the lever this returned a step ago, while it is at work. Its first step takes
// the lever as it is.
export function stopAssist(f, g, input, dt = 1 / 60, last = input.throttle + EASE * dt) {
  if (!g.lined || g.left < -3 || g.left > 20 || !f.onGround || f.reverserCmd) return input;
  const v = f.groundSpeed;
  const limit = Math.sqrt(Math.max(0, 2 * 0.8 * (g.left - 0.7)));
  if (v < limit && g.left > 1.4) return input;
  // Ease a taxiing lever back. Cut one that the pilot is pushing towards the
  // terminal, that is above breakaway thrust or that has the jet far too fast:
  // the brakes alone would not hold it.
  const push = input.throttle > last + 1e-6 || input.throttle > 0.31 || v > limit + 0.8;
  const throttle = push ? 0 : Math.max(0, Math.min(input.throttle, last - EASE * dt));
  return { ...input, throttle, brake: Math.max(input.brake, g.left <= 1.4 ? 1 : Math.min(1, 0.28 + (v - limit) * 0.4)) };
}

// Only inspect triangles near the selected strip, from the draped meshes already in the
// airport. No extra download of the airport binary. Height changes do not change x/z.
export function pavement(apt, centre, radius, { indexed=false, includeRunway=false, meshes=apt.ground.children }={}) {
  const [ox, oz] = apt.meta.origin, x0 = centre.x - ox, z0 = centre.z - oz;
  const tris = [];
  for (const mesh of meshes) {
    if (!['apt-apron', 'apt-taxiway', 'apt-pad'].includes(mesh.name) &&
        !(includeRunway && (mesh.name==='apt-runway' || mesh.name==='apt-runway2'))) continue;
    const pos = mesh.geometry.attributes.position.array, ix = mesh.geometry.index.array;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
      const ax = pos[a], az = pos[a + 2], bx = pos[b], bz = pos[b + 2], cx = pos[c], cz = pos[c + 2];
      if (Math.min(ax, bx, cx) > x0 + radius || Math.max(ax, bx, cx) < x0 - radius ||
          Math.min(az, bz, cz) > z0 + radius || Math.max(az, bz, cz) < z0 - radius) continue;
      if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) > 1e-5) tris.push([ax, az, bx, bz, cx, cz]);
    }
  }
  // A larger regional apron can have thousands of triangles. Use
  // conservative bounding cells only for the broad phase: the original
  // triangle predicate remains the sole point-in-pavement test.
  let bins;
  const cell=x=>Math.floor(x/48);
  if (indexed && tris.length>32) {
    bins=new Map();
    for (const tri of tris) {
      const [ax,az,bx,bz,cx,cz]=tri;
      const left=Math.min(ax,bx,cx),right=Math.max(ax,bx,cx);
      const top=Math.min(az,bz,cz),bottom=Math.max(az,bz,cz);
      // Two barycentric weights can be just outside the edge tolerance.
      const eps=2e-4/Math.abs((bx-ax)*(cz-az)-(bz-az)*(cx-ax));
      const pad=Math.max(right-left,bottom-top)*eps+.001;
      const minX=cell(left-pad),maxX=cell(right+pad);
      const minZ=cell(top-pad),maxZ=cell(bottom+pad);
      if ((maxX-minX+1)*(maxZ-minZ+1)>1024) { bins=null; break; }
      for(let i=minX;i<=maxX;i++) for(let k=minZ;k<=maxZ;k++) {
        const key=i*65536+k;
        if(!bins.has(key))bins.set(key,[]);
        bins.get(key).push(tri);
      }
    }
  }
  return (p) => {
    const x = p.x - ox, z = p.z - oz;
    const near=bins ? bins.get(cell(x)*65536+cell(z)) : tris;
    if (!near) return false;
    for (const [ax, az, bx, bz, cx, cz] of near) {
      const a = (bx - ax) * (z - az) - (bz - az) * (x - ax);
      const b = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
      const c = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
      if (Math.min(a, b, c) >= -1e-4 || Math.max(a, b, c) <= 1e-4) return true;
    }
    return false;
  };
}

// Regional surfaces use native coordinates. Project both tests through
// the same transform, building the narrower probe only for a reversal.
// Replacing the ground replaces both probes together.
export function regionalPavement(apt,centre,radius,{indexed=false,position=p=>p}={}) {
  const test=pavement(apt,centre,radius,{indexed});
  const paved=p=>test(position(p));
  let apron;
  paved.apron=p=>{
    apron??=pavement(apt,centre,radius,{indexed,meshes:apt.ground.children.filter(measuredApron)});
    return apron(position(p));
  };
  return paved;
}

function measuredApron(mesh) {
  return mesh.name==='apt-apron' && !mesh.leadIn;
}

/** Check the entire straight strip, including actual wheel tracks, wings and tail.
 * Repeat at the pilot's actual stopping pose before towing. */
export function clearStrip(apt, world, spec, stop, back = PUSH) {
  const [ox, oz] = apt.meta.origin, half = spec.span / 2, aft = spec.length / 2 + stop.nose;
  const h = stop.h * Math.PI / 180, sin = Math.sin(h), cos = Math.cos(h);
  for (const p of apt.meta.props || []) {
    if (p.t !== 'floodlight' && p.t !== 'windsock') continue;
    const dx = ox + p.x - stop.x, dz = oz + p.z - stop.z;
    const d = dz * cos - dx * sin;
    if (d > -9 && d < back + aft + 2 && Math.abs(dx * cos + dz * sin) < half + 2) return false;
  }
  // A gate diagram has a rectangular pad even if the mounted regional
  // pavement ends earlier. Trust the actual wheel surface when available.
  const paved = apt.gate?.paved ?? pavement(apt, atStand(stop, -(back + aft) / 2), (back + aft) / 2 + 8);
  for (const c of spec.contacts) {
    if (c.kind !== 'nose' && c.kind !== 'main') continue;
    for (let d = 0; d <= Math.ceil(back); d += 1) {
      const p = atStand(stop, -d - stop.nose - c.position.z, c.position.x);
      if (!paved(p) || world.isWater(p.x, p.z)) return false;
    }
  }
  // Overlapping spheres along the body and each wing path. The parked bridge
  // beside the forward door must remain clear of the nose on the way in and out.
  const hit = (d, side, r, height = 3.5) => {
    const p = atStand(stop, -d, side);
    return world.hitTest(p.x, world.getGroundHeight(p.x, p.z) + height, p.z, r);
  };
  for (let d = stop.nose - spec.length / 2 + 1; d <= back + aft; d += 2) {
    if (hit(d, 0, spec.fuselageRadius + 0.9)) return false;
  }
  for (let d = stop.nose - 4; d <= back + stop.nose + 7; d += 3) {
    for (let r = -half + 1; r < half; r += 3) if (hit(d, r, 2.8)) return false;
  }
  // Horizontal stabilisers (~12 m span on both airliners) and the fin pass
  // higher than the wing and go beyond it at the far end of the tow.
  for (let d = aft - 6; d <= back + aft + 1; d += 2) {
    for (const side of [-5, -2, 2, 5]) if (hit(d, side, 2.5, 5)) return false;
    if (hit(d, 0, 3.5, spec.height - 3)) return false;
  }
  return true;
}

// Follow the real wheel tracks, swept wing and tail instead of checking only
// the straight lead-in. A clear stand can have a blocked exit on just one side.
function towClearance(apt,world,spec,path,free,meshes) {
  // Do not let a provisional stand pad take over a retired survey.
  if(path.survey && !apt.surveyedLanes?.(path.survey))return ()=>false;
  const start=path.points[0];
  // Only measured apron triangles support a reversal. A neighbouring
  // strip of taxiway or a provisional stand pad cannot fill a hole.
  const native=apt.gate?.paved;
  const turn=path.kind==='apronTurn';
  if(turn && native!==undefined && !native?.apron)return ()=>false;
  if(turn && !native)meshes=(meshes||apt.ground.children).filter(measuredApron);
  const paved=native || pavement(apt,start,path.length+spec.length,{meshes});
  const contacts=spec.contacts.filter(c=>c.kind==='main'||c.kind==='nose');
  const nose=start.nose, half=spec.span/2, tail=nose+spec.length*.5;
  const hits=(p,r,h=3.5)=>world.hitTest(p.x,world.getGroundHeight(p.x,p.z)+h,p.z,r);
  const supported=w=>!world.isWater(w.x,w.z) && paved(w) && (!turn || !native || native.apron(w));
  return p=>{
    if(free && !free(p)) return false;
    for(const {position:v} of contacts) {
      const w=atStand(p,-nose-v.z,v.x);
      if(!supported(w))return false;
    }
    if(p.tugHeadingDeg!==undefined){
      // The tractor trails the nose on the inside of the turn. Its
      // 5.4 m hitch offset and 4 m axle spacing match the ramp vehicle.
      const tug={...p,h:p.tugHeadingDeg};
      for(const d of [3.4,7.4]){
        if(!supported(atStand(tug,d,-1.45)) || !supported(atStand(tug,d,1.45)))return false;
        if(hits(atStand(tug,d),2,1.4))return false;
      }
    }
    for(let d=nose-spec.length*.5+1;d<tail;d+=3) if(hits(atStand(p,-d),spec.fuselageRadius+.7))return false;
    for(let side=-half+1;side<=half;side+=2.7){
      const sweep=Math.abs(side)*.43;
      if(hits(atStand(p,-nose-sweep,side),2.7,4.2))return false;
    }
    for(let r=-spec.span*.14;r<spec.span*.15;r+=2.5)if(hits(atStand(p,4-tail,r),2.5,6))return false;
    if(hits(atStand(p,4-tail),3.5,spec.height-3))return false;
    return true;
  };
}

export function clearTowPath(apt,world,spec,path,free) {
  return path.points.every(towClearance(apt,world,spec,path,free));
}

// The preview is a full sweep. While moving, recheck just the next few
// poses against live wheels and scenery, without rescanning the whole trip.
export function monitorTow(apt,world,spec,path,free,aircraft) {
  let meshes=apt.ground.children,native=apt.gate?.paved;
  let clear=towClearance(apt,world,spec,path,free,meshes);
  let next=0,checked=-1,open=true;
  return s=>{
    // The World adapter publishes a new immutable mesh list on a tile or
    // chart change. Old wheel support is invalid even before the next step.
    const current=apt.ground.children,probe=apt.gate?.paved;
    if(native && !probe)return false;
    const replaced=meshes!==current || native!==probe;
    if(replaced){
      meshes=current;
      native=probe;
      clear=towClearance(apt,world,spec,path,free,meshes);
    }else if(s<checked+.5)return open;
    checked=s;
    while(next<path.points.length-1 && path.points[next].s<s)next++;
    // A new opening can end before the next sampled pose. Check where
    // the wheels actually are, including the turn integrated by the FDM.
    if(replaced && aircraft){
      const h=aircraft.heading,nose=path.points[0].nose;
      const p=atStand({x:aircraft.position.x,z:aircraft.position.z,h},nose);
      if(!clear({...p,h,nose})){open=false;return false;}
    }
    for(let i=next;i<path.points.length && path.points[i].s<=s+4;i++){
      if(!clear(path.points[i])){open=false;return false;}
    }
    open=true;
    return true;
  };
}

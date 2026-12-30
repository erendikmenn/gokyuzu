import { atStand } from './stands.js';
import { dist, clearance, otherStrips } from './taxi-graph.js';

// Chart exits are guidance over surveyed surfaces. Never add their lines
// to the triangles used to prove the route or draw new pavement from them.
function clearLane(line, paved, runways) {
  for (let i=line.length-1; i>0; i--) {
    const a=line[i], b=line[i-1], length=dist(a,b);
    if (!(length>0)) return false;
    const u=(b.x-a.x)/length, v=(b.z-a.z)/length;
    const count=Math.ceil(length/2);
    // Test every eighth station first to reject gaps early. All stations
    // still have to pass, including the exact end point.
    for (let k=0; k<8; k++) for (let j=k; j<=count; j+=8) {
      const x=a.x+u*length*j/count, z=a.z+v*length*j/count;
      for (const r of runways) if (clearance(r,{x,z})<r.width/2+46) return false;
      for (const side of [0,13,-13,9,-9,4,-4]) {
        if (!paved({x:x+side*v,z:z-side*u})) return false;
      }
    }
  }
  return true;
}

// Some airports publish only the centre line up to the edge of the open
// apron. Join its real direction with an arc, keeping a long straight
// section behind the stop for the tug to finish the turn.
function elbow(point, depth, side, slope, radius) {
  const vertex=side.x-slope*(side.z-depth);
  if (Math.abs(vertex)<radius+60 || side.z-depth<radius) return;
  const a=point(vertex+slope*radius,depth+radius), b=point(vertex,depth);
  const c=point(vertex-Math.sign(side.x)*radius,depth);
  const curve=[];
  for (let i=0; i<=10; i++) {
    const t=i/10;
    const lerp=f=>a[f]*(1-t)**2+b[f]*2*t*(1-t)+c[f]*t*t;
    curve.push({x:lerp('x'),z:lerp('z')});
  }
  return curve;
}

export function chartExit(gate, paths, paved, strips, open) {
  if (!gate?.mapped || !paths?.length || !paved || !strips?.length) return null;
  const runways=otherStrips(strips);
  const c=Math.cos(gate.heading), s=Math.sin(gate.heading);
  const centre={x:gate.x,z:gate.z,h:gate.headingDeg};
  const point=(side,back)=>atStand(centre,-back,side);
  const local=p=>[(p.x-gate.x)*c+(p.z-gate.z)*s,(p.z-gate.z)*c-(p.x-gate.x)*s];
  const options=[];
  for (const path of paths) for (let i=1; i<path.length; i++) {
    if (path.apronExit) continue;
    const a=path[i-1], b=path[i], length=dist(a,b);
    if (length<2) continue;
    const [x,z]=local(a), [u,v]=local(b), dx=u-x, dz=v-z;
    if (x*u<=0 && Math.min(Math.abs(x),Math.abs(u))>=50) {
      const d=z-x*dz/dx;
      if (d>=60 && d<=163) return null;
    }
    const cuts=[0,1];
    if (Math.abs(dz)>50) for (const d of [68,80,92,104,116,128,140]) {
      const t=(d-z)/dz;
      if (Math.min(t,1-t)*length>27) cuts.push(t);
    }
    for (const t of cuts) {
      const side=x+dx*t, back=z+dz*t;
      if (Math.abs(side)<84 || Math.abs(side)>438 || back<35 || back>195) continue;
      const direction=t===0?1:t===1?-1:0;
      // Decline highly ambiguous charts, including repeated geometry.
      if (options.length>2048) return null;
      for (const depth of [72,78,66,86,60,98,54,108,117,128,140]) {
        const slope=(back-depth)/side;
        const cost=Math.abs(side)+Math.abs(depth-72)+Math.abs(slope)*80+(direction?0:23);
        // Never turn back onto a branch pointing the wrong way. A genuine
        // interior join can proceed in either direction along the line.
        const dot=direction*(dx*side+dz*(back-depth))/(length*Math.hypot(side,back-depth));
        if (dot>=-.025 && Math.abs(slope)<=.52) options.push({side,back,depth,slope,cost});
        if (direction*dz<.9*length || back-depth<37) continue;
        for (const radius of [52,37]) {
          if (back-depth>=radius) options.push({side,back,depth,slope:dx/dz,cost:cost+5,radius});
        }
      }
    }
  }
  options.sort((a,b)=>a.cost-b.cost);
  const tested=new Set();
  for (const {side,back,depth,slope,radius} of options) {
    const key=[Math.round(side),Math.round(back),depth,radius].join(',');
    if (tested.has(key)) continue;
    tested.add(key);
    if (tested.size>64) break;
    const tail=-Math.sign(side)*56;
    const arc=radius?elbow(point,depth,{x:side,z:back},slope,radius):[];
    if (!arc) continue;
    const line=[point(side,back),...arc,point(tail,depth+(radius?0:tail*slope))];
    line.apronExit=true;
    if (open && !open(line)) continue;
    if (!clearLane(line,paved,runways)) continue;
    return line;
  }
  return null;
}

// An oblique terminal lane may end exactly behind the stop. Facing its
// closed end leaves no taxi route; facing along it can require towing
// through more than 122 degrees. Leave the tug on an apron lead-in and
// make the remaining shallow turn going forward on existing pavement.
export function spurExit(gate,paths,paved,strips,open) {
  if (!gate?.mapped || !paved || !paths?.length || !strips?.length) return null;
  const c=Math.cos(gate.heading), s=Math.sin(gate.heading);
  const centre={x:gate.x,z:gate.z,h:gate.headingDeg};
  const local=p=>[(p.x-gate.x)*c+(p.z-gate.z)*s,(p.z-gate.z)*c-(p.x-gate.x)*s];
  let spur;
  for (const path of paths) for (let i=1; i<path.length; i++) {
    if (path.apronExit) return null;
    const first=path[i-1],last=path[i];
    const [x,z]=local(first), [u,v]=local(last);
    const start=i===1 && Math.abs(x)<10;
    const end=i===path.length-1 && Math.abs(u)<10;
    // A surveyed dead end can fall just short of the centreline. Its
    // extrapolation only locates the turn; the join must lie on the lane.
    if (Math.abs(x-u)<1) continue;
    const crosses=x*u<=0;
    if (!crosses && !start && !end) continue;
    const depth=z-x*(v-z)/(u-x);
    if (depth<60 || depth>170) continue;
    const side=start ? u : x, back=start ? v : z;
    const slope=(back-depth)/Math.abs(side);
    // A line that misses the axis can only be a competing exit when
    // its real tip and direction qualify. Never let a distant line's
    // infinite extension veto an exit. Actual crossings still block it.
    if (!(Math.abs(side)>60 && slope>.64 && slope<1.4)) {
      if (crosses) return null;
      continue;
    }
    if (spur || (!start && !end)) return null;
    spur={side,slope,depth,tip:start ? first : last,offset:start ? x : u,path,i};
  }
  if (!spur) return null;
  // The graph also joins a short branch to the interior of a long segment.
  // Only extend a genuine dead end, never an existing taxi junction.
  for (const path of paths) for (let i=1; i<path.length; i++) {
    if (path===spur.path && i===spur.i) continue;
    const a=path[i-1], b=path[i], dx=b.x-a.x, dz=b.z-a.z;
    const u=spur.tip.x-a.x, v=spur.tip.z-a.z;
    const t=Math.max(0,Math.min(1,(u*dx+v*dz)/(dx*dx+dz*dz || 1)));
    if (Math.hypot(u-dx*t,v-dz*t)<=1.4) return null;
  }
  const sign=Math.sign(spur.side), runways=otherStrips(strips);
  for (const reach of [24,32,16]) {
    if ((reach-sign*spur.offset)*Math.hypot(1,spur.slope)<=20) continue;
    const back=spur.depth+spur.slope*reach;
    const depth=back-.48*reach;
    if (depth>165) continue;
    const line=[atStand(centre,-back,sign*reach),atStand(centre,-depth+56*.48,-sign*56)];
    line.apronExit=true;
    if (open && !open(line)) continue;
    if (clearLane(line,paved,runways)) return line;
  }
  return null;
}

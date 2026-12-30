// Same stand concrete for the renderer and the streamed wheel surface.
// The centre line can extend past the last concrete triangle. Paint carries
// neither the tug nor the wheels.
import { clearance } from './taxi-graph.js';

// Common dimensions of the concrete spine already mounted below
// streamed stands. These are not the limits of the painted lead-in.
export const standSpine = Object.freeze({half:13, seam:65});

export function standLead(gate, paths, start=standSpine.seam) {
  const c=Math.cos(gate.heading),s=Math.sin(gate.heading);
  const lateral=p=>(p.x-gate.x)*c+(p.z-gate.z)*s;
  const aft=p=>(p.z-gate.z)*c-(p.x-gate.x)*s;
  const limit=94,half=standSpine.half;
  let crossing=Infinity, lane;
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],u=lateral(a),v=lateral(b);
    if(u*v>0 || Math.abs(u-v)<.01)continue;
    const k=u/(u-v), d=(1-k)*aft(a)+k*aft(b);
    if(d<=38 || d>=crossing || d>limit+half)continue;
    if(d>limit){
      // The near edge of a lane can reach the concrete even when its
      // centre does not. Check the actual segment, including its ends.
      const dx=v-u,dz=aft(b)-aft(a);
      const t=((limit-aft(a))*dz-u*dx)/(dx*dx+dz*dz);
      if(path.apronExit || t<0 || t>1 || Math.hypot(u+t*dx,aft(a)+t*dz-limit)>half)continue;
    }
    crossing=d;
    lane=path;
  }
  if(lane && crossing>start)return {start,end:Math.min(limit,crossing),half,crossing,lane};
}

// An exposed apron edge has to cross the entire concrete spine, without
// a hole, a notch or a turn back. Two distinct aprons can only share
// that crossing if even the centre of the lane is on the mounted spine.
export function outerLead(gate, paths, lead) {
  const {start,end,half}=lead;
  const c=Math.cos(gate.heading),s=Math.sin(gate.heading);
  const side=p=>(p.x-gate.x)*c+(p.z-gate.z)*s;
  const back=p=>(p.z-gate.z)*c-(p.x-gate.x)*s;
  const within=start===0 && end<=standSpine.seam;
  let exit=-Infinity,entry=Infinity;
  for(const poly of paths.aprons)for(const ring of poly){
    let a=ring.at(-1),inside=false,axis=0,width=0,slope=0;
    for(const b of ring){
      const u=side(a),v=side(b),p=back(a),q=back(b);
      a=b;
      if((u>0)!==(v>0) && p-u*(q-p)/(v-u)>start)inside=!inside;
      if(Math.min(u,v)>half || Math.max(u,v)<-half ||
          Math.max(p,q)<start || Math.min(p,q)>end)continue;
      if(u===v)return false;
      const from=Math.max(-half,Math.min(u,v)),to=Math.min(half,Math.max(u,v));
      const z1=p+(q-p)*(from-u)/(v-u),z2=p+(q-p)*(to-u)/(v-u);
      if(Math.max(z1,z2)<start || Math.min(z1,z2)>end)continue;
      if(ring!==poly[0] || Math.min(z1,z2)<=start || Math.max(z1,z2)>=end)return false;
      // Follow the actual clipped segments, including intermediate survey
      // vertices. A partial edge, a fold or an inward kink cannot pass.
      const span=Math.sign(v-u)*(to-from);
      if(start!==0 && (width || Math.abs(span)<2*half))return false;
      const rise=z2-z1;
      if(start===0 && (width || Math.abs(span)<2*half) &&
        (Math.max(z1,z2)>standSpine.seam || Math.abs(rise)>to-from ||
         width*span<0 || slope*rise < -1e-7))return false;
      if(from<=0 && to>=0)axis=p-u*(q-p)/(v-u);
      width+=span;
      slope+=rise;
    }
    if(inside && ring!==poly[0])return false;
    if(!width)continue;
    if(Math.abs(Math.abs(width)-2*half)>1e-6 || (!within && (!inside || exit>start)))return false;
    if(inside)exit=Math.max(exit,axis);
    else entry=Math.min(entry,axis);
  }
  // Already touching or overlapping aprons need no new bearing strip.
  // Sub-millimetre differences occur when the same boundary is
  // independently projected by adjacent airport survey cells.
  return exit>start && entry-exit>.001;
}

// Derive both the visible connector and its bearing surface from one
// immutable, airport-wide chart. An individual z14 tile can contain the
// crossing lane without the neighbouring tile's hole or apron edge.
export function streamedLead(gate,paths,strips,underlay) {
  if(!gate.mapped || !paths?.aprons?.length || !strips.length)return;
  // The permanent stand has a concrete spine through the first 65 m.
  // Use it only at measured crossings of exposed apron boundaries.
  let link=standLead(gate,paths);
  if(!link || !outerLead(gate,paths,link)) {
    if(!underlay?.getAttribute('position')?.count)return;
    link=standLead(gate,paths,0);
    if(!link || !outerLead(gate,paths,link))return;
  }
  if(link.lane.apronExit)return;
  const {start,end,half}=link;
  const back=(start+end)/2,radius=Math.hypot(half,(end-start)/2);
  const mid={x:gate.x-back*Math.sin(gate.heading),z:gate.z+back*Math.cos(gate.heading)};
  if(strips.every(r=>clearance(r,mid)>r.width/2+46+radius))return link;
}

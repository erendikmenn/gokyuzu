// Recover the actual stop paint facing a jet waiting to cross. A neighbouring
// parallel runway can put *its* reverse-facing bars under the tail. The sign
// supplies a search direction and a runway pair, never a substitute for paint.
import {Vector3} from 'three';
import {holdPosition} from '../src/ground/hold-position.js';

const normalize=id=>id.replace(/^0(?=\d)/,'');

// The same body axis as the physics host, measured at the radome and
// projected back to the airport grid for long-haul arrivals.
export function paintedNoseClearance(paint,ident,view) {
  const {spec}=view;
  const point=d=>paint.position(new Vector3(0,0,-spec.length/2-d).applyQuaternion(view.quaternion).add(view.position));
  return paintedClearance(paint,ident,point(0),point(1),spec);
}

export function paintedClearance({geometry,origin,signs},ident,nose,front,spec) {
  const {x,z}=nose, len=Math.hypot(front.x-x,front.z-z);
  if(!(len>0) || !geometry || !origin || !signs)return;
  let best;
  for(const sign of signs) {
    if(sign.s!=='mand' || typeof sign.t!=='string' || !sign.t.split('-').map(normalize).includes(normalize(ident)))continue;
    // airports_build.py places mandatory signs 1 m on the hold side.
    const a=sign.h*Math.PI/180, dx=-Math.sin(a), dz=Math.cos(a);
    const cos=((front.x-x)*dx+(front.z-z)*dz)/len;
    if(cos<.5)continue;
    const tx=sign.x+origin[0]-x,tz=sign.z+origin[1]-z;
    const side=tx*dz-tz*dx,axis=1+tx*dx+tz*dz;
    if(!(side>0 && side<50 && Math.abs(axis)<80))continue;
    // Read across the full centre line with the production triangle test,
    // in regional metres. Leave room to detect an overrun (negative result).
    const at=d=>({x:x+d*dx,z:z+d*dz,s:100+d});
    const lane={points:[at(axis-3),at(axis+2)],hold:100+axis};
    const regionalPaint={geometry,origin,position:p=>p};
    const {mark}=holdPosition(lane,{gate:{regionalPaint}},spec);
    const distance=mark-100;
    // The first solid stripe begins 2.1 m before the painted axis.
    if(!Number.isFinite(distance) || Math.abs(distance-(axis-2.1))>.6)continue;
    if(!best || Math.abs(distance)<Math.abs(best.distance))best={sign:sign.t,distance};
  }
  return best;
}

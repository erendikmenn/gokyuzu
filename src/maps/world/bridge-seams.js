// Adjacent OpenMapTiles buffers can be rounded differently, even on the
// same bridge. Keep both raw surveys so evicting, replacing or rotating a
// tile never repeatedly averages a previously welded position.
import { layerLift, RAMP, SPAN, STATION } from './bridge-format.js';

export function endpoints(e,metres) {
  const {seams,stations:s,spans,position:p}=e.plan;
  let ends;
  for(let k=0;k<seams.length;k++) {
    if(!seams[k])continue;
    const i=(k>>1)*SPAN,first=spans[i+8]*STATION,last=(spans[i+9]-1)*STATION;
    const j=k%2?last:first,other=k%2?first:last;
    const start=j?s[j-1]*3:0;
    const dx=p[start+3]-p[start],dz=p[start+5]-p[start+2];
    let length=0;
    for(let a=first;a<last;a+=STATION)length+=Math.hypot(s[a+STATION]-s[a],s[a+STATION+1]-s[a+1]);
    // Share the shallower of two ramps when a shore is close to the cut.
    const extra=layerLift(Math.floor(seams[k]/3),length);
    const grade=length*RAMP+extra,cap=Math.min(s[j+3],s[other+3]+grade);
    ends??=new Array(seams.length);
    ends[k]={owner:e,tag:seams[k],i,j,start,grade,cap,sign:k%2?-1:1,dx,dz,width:Math.hypot(dx,dz),
      tx:e.x+.5+s[j]/metres,ty:e.y+.5+s[j+1]/metres,metres,
      x:e.anchors[j],z:e.anchors[j+1],axes:e.axes,depth:p[start+7],peer:null,best:null};
  }
  return ends;
}

function nearest(a,e,slots) {
  let best=null,score=Infinity;
  for(const f of slots) {
    if(!f?.ends||f===e||Math.abs(e.y-f.y)>1)continue;
    const dx=Math.abs(e.x-f.x);
    if(dx>1&&dx!==16383||!dx&&e.y===f.y)continue;
    for(const b of f.ends) {
      if(!b||a.tag!==b.tag||Math.max(a.width,b.width)>1.85*Math.min(a.width,b.width))continue;
      const x=Math.abs(a.tx-b.tx);
      const d=Math.hypot(Math.min(x,16384-x),a.ty-b.ty)*a.metres;
      if(d>Math.min(2,Math.min(a.width,b.width)*.4))continue;
      const dot=(a.dx*b.dx+a.dz*b.dz)*a.sign*b.sign/(a.width*b.width);
      if(dot>-.87||d+1+dot>=score)continue;
      best=b;score=d+1+dot;
    }
  }
  return best;
}

function align(e,a,mesh) {
  const b=a.peer,{j,start}=a,{position,stations}=e.plan;
  const [u,v,w,t]=a.axes;
  const x=e.anchors[j]=b?(a.x+b.x)*.5:a.x;
  const z=e.anchors[j+1]=b?(a.z+b.z)*.5:a.z;
  const px=u*a.dx+w*a.dz,pz=v*a.dx+t*a.dz;
  const sign=b?-a.sign*b.sign:1;
  const sx=b?((b.axes[0]*b.dx+b.axes[2]*b.dz)*sign-px)*.5:0;
  const sz=b?((b.axes[1]*b.dx+b.axes[3]*b.dz)*sign-pz)*.5:0;
  const p=mesh.geometry.attributes.position.array;
  // Move the whole section (fascia, kerb and railing included).
  for(let k=start;k<stations[j+4]*3;k+=3) {
    const dx=position[k]-stations[j],dz=position[k+2]-stations[j+1];
    const f=(dx*a.dx+dz*a.dz)/(a.width*a.width);
    p[e.base+k]=x-mesh.position.x+u*dx+w*dz+sx*f;
    p[e.base+k+2]=z-mesh.position.z+v*dx+t*dz+sz*f;
  }
}

// Resolve once per slot change, never as part of the camera loop. Require
// mutual nearest neighbours to avoid folding parallel ramps into one deck.
export function joinSeams(slots,mesh,fit) {
  for(const e of slots)if(e?.ends)for(const a of e.ends)if(a)a.best=nearest(a,e,slots);
  for(const e of slots)if(e?.ends)for(const a of e.ends) {
    if(!a)continue;
    const b=a.best?.best===a?a.best:null;
    if(a.peer===b)continue;
    a.peer=b;
    align(e,a,mesh);
    if(e.ready>a.i)fit(e,a.i,true);
  }
}

// Landmark models use a rigid local frame instead of the tile's varying
// Mercator scale. Use its convergence and terrain anchor at the cut only.
export function modelEnds(docks,utm) {
  if(!docks)return;
  const ends=[];
  for(let i=0;i<docks.length;i+=5) {
    const lon=docks[i+1],lat=docks[i+2],u=docks[i+3],v=docks[i+4];
    const [x,n]=utm.fwd(lon,lat);
    const [x0,n0]=utm.fwd(lon-.00001,lat),[x1,n1]=utm.fwd(lon+.00001,lat);
    const angle=Math.atan2(n1-n0,x1-x0),c=Math.cos(angle),s=Math.sin(angle);
    ends[docks[i]*STATION]={x,z:-n,anchor:[x+c*u+s*v,n+s*u-c*v],axes:[c,-s,s,c]};
  }
  return ends;
}

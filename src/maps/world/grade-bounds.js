import { DataUtils } from 'three';
import { smallPlan,steepShare } from './city-foundation.js';

// A finer patch lies over the DEM: only the ordinary height queries blend it.
function overPatch({lon,lat,half},uniforms) {
  const peak=uniforms.uPeakArea.value,whole=uniforms.uGeoWhole?.value;
  if(!peak.w)return false;
  if(!whole)return true;
  const reach=.5/peak.z,pad=half*1.5/111195;
  return Math.abs(lon+180-whole.x-peak.x)<reach+pad/Math.cos(lat*Math.PI/180)
    && Math.abs(90-lat-whole.y-peak.y)<reach+pad;
}

// A z14 cell covers ~26 DEM pixels. Copy only its padded neighbourhood,
// once per settled survey. The crop is a quick clearance test. It never
// assigns a height, moves a building or changes the flight surface.
export function gradeBounds(entry,utm,uniforms,survey) {
  const {lon,lat,half}=entry;
  if(!survey?.tiles||!utm?.inv||overPatch(entry,uniforms)||Math.abs(lat)>77||!half)return null;
  const {x,z}=entry.mesh.position;
  // Airport flattening is not part of the DEM. Its full 1800 m blend
  // must be evaluated using the normal game queries.
  for(const f of survey.fields||[])if(Math.hypot(x-f.x,z-f.z)<f.radius+1800+3*half)return null;
  const i=Math.floor(lon+180),j=Math.floor(90-lat),slot=i%3+3*(j%3);
  const cell=uniforms.uRelief.value[slot],raw=survey.tiles[slot];
  if(!raw||cell.x!==i||cell.y!==j||cell.z!==1)return null;
  const medium=uniforms.uRegional.value[slot],steps=medium?90:1200,n=medium?91:1200;
  const cx=(lon+180-i)*steps,cy=(90-lat-j)*steps;
  const sy=steps/111195,sx=sy/Math.cos(lat*Math.PI/180),radius=half*1.3;
  // Check the projected corners and edge midpoints. Reserve twice the
  // accepted error on every side. Reject the projection cut outright.
  const [a,b,k,d]=entry.axes,pad=.08;
  for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++) {
    const dx=radius*u,dz=radius*v;
    const m=utm.inv(x+a*dx+k*dz,-z-b*dx-d*dz);
    const err=Math.max(Math.abs((m.lon-lon)*steps-dx*sx),Math.abs((lat-m.lat)*steps-dz*sy));
    if(!(err<pad/2))return null;
  }
  const left=Math.floor(cx-radius*sx-pad),top=Math.floor(cy-radius*sy-pad);
  const width=Math.floor(cx+radius*sx+pad)+2-left,height=Math.floor(cy+radius*sy+pad)+2-top;
  if(width>48||height>48)return null;
  const field=new Float32Array(width*height);
  const endX=Math.min(n-left,width),endZ=Math.min(n-top,height);
  for(let q=Math.max(0,-top);q<endZ;q++)for(let p=Math.max(0,-left);p<endX;p++) {
    field[q*width+p]=DataUtils.fromHalfFloat(raw[(q+top)*n+p+left]);
  }
  // reliefSampler fades the outer .004 degrees into neighbouring tiles.
  const edge=steps*.004;
  return {field,width,x:cx-left,y:cy-top,sx,sy,pad,radius,
    minX:edge-left,minY:edge-top,maxX:steps-edge-left,maxY:steps-edge-top};
}

// On any part of one bilinear DEM cell the extrema occur at the corners.
// Split the padded footprint bounds at grid lines and check those corners.
// Only buildings that might intersect the ground need full projections.
export function clearOfSlope(p,pos,first,wall,previous,height,skirt) {
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity,clear=Infinity;
  for(let i=first;i<wall;i+=3) {
    const x=pos[i],z=pos[i+2];
    l=Math.min(x,l);r=Math.max(x,r);t=Math.min(z,t);b=Math.max(z,b);
    clear=Math.min(clear,pos[i+1]);
  }
  if(Math.max(-l,r,-t,b)>p.radius)return false;
  const x0=p.x+l*p.sx-p.pad,x1=p.x+r*p.sx+p.pad;
  const z0=p.y+t*p.sy-p.pad,z1=p.y+b*p.sy+p.pad;
  if(!(x0>=p.minX&&x1<=p.maxX&&z0>=p.minY&&z1<=p.maxY))return false;
  const {width:w,field:grid}=p,roof=clear-previous;
  // A large plan can be steep before the ground leaves its foundation.
  const plan=Math.hypot(r-l,b-t),drop=plan>smallPlan?Math.max(skirt,-steepShare*plan):skirt;
  const lo=height+drop+.25,hi=height+roof-Math.min(1.65,roof*.65);
  for(let v=z0;;) {
    const j=v|0,dy=v-j,row=j*w;
    for(let u=x0;;) {
      const i=u|0,dx=u-i,k=row+i;
      const a=grid[k]+(grid[k+1]-grid[k])*dx;
      const c=grid[k+w]+(grid[k+w+1]-grid[k+w])*dx;
      const h=a+(c-a)*dy;
      if(!(h>=lo&&h<=hi))return false;
      if(u===x1)break;
      u=Math.min(i+1,x1);
    }
    if(v===z1)break;
    v=Math.min(j+1,z1);
  }
  return true;
}

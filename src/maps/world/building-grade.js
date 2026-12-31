import { DataUtils } from 'three';
import { clearOfSlope } from './grade-bounds.js';

// A native hillside can rise past a one-storey roof within a single
// footprint. Keep the roof level, expose the uphill eave and extend only
// the existing foundation skirt on the downhill side. Elevated decks keep
// their authored clearance. No change to the flight or runway surface.
export function fitToGrade(out,entry,start,end,previous,height,getHeight,checkLot=false) {
  out.height=height;
  out.extend=0;
  const {pos,normal}=entry.source,axes=entry.axes,origin=entry.mesh.position;
  // A vertical triangle can belong to a gable. The first wall quad
  // starts at the foundation below the anchor. Raised decks have none.
  const first=start*3,stop=end*3;
  let wall=first;
  while(wall<stop&&pos[wall+1]>=previous-.1)wall+=3;
  // Every wall is a whole four-vertex quad. A low vertex embedded
  // inside a raised band is not a foundation.
  if(wall===stop||wall===first||(stop-wall)%12)return;
  const skirt=pos[wall+1]-previous;
  if(!checkLot&&entry.bounds&&clearOfSlope(entry.bounds,pos,first,wall,previous,height,skirt))return;
  // Pitched roofs repeat the same corner for each face. Sample each
  // geometric point once. Never use a quadratic search on a long outline.
  const pitched=wall-first<=54&&normal[first+1]!==127;
  let lowest=height,highest=height,level=height;
  vertex: for(let k=first;k<wall;k+=3) {
    const u=pos[k],v=pos[k+2];
    if(pitched)for(let p=first;p<k;p+=3) {
      if(pos[p]===u&&pos[p+2]===v&&pos[p+1]===pos[k+1])continue vertex;
    }
    const ground=getHeight(origin.x+axes[0]*u+axes[2]*v,origin.z+axes[1]*u+axes[3]*v);
    if(!Number.isFinite(ground))continue;
    const roof=pos[k+1]-previous;
    lowest=Math.min(lowest,ground);
    if(checkLot)highest=Math.max(highest,ground);
    level=Math.max(level,ground+Math.min(1.65,roof*.65)-roof);
  }
  out.height=level;
  out.extend=Math.max(0,level+skirt-lowest+.25);
  return highest-lowest;
}

// Corner elevations remain valid between height uploads, airport changes
// and projection changes. A fading height layer moves under a stationary
// camera too. The independently streamed Turkish survey has its own
// height source and opts out by passing no revision.
export function settledSurface(uniforms,revision) {
  if(!revision)return 0;
  const fade=uniforms.uGlobalFade.value,peak=uniforms.uPeakArea.value.w;
  if((fade!==0&&fade!==1)||(peak!==0&&peak!==1))return 0;
  for(const c of uniforms.uRelief.value)if(c.x>=0&&c.z!==1)return 0;
  return revision*4+fade*2+peak;
}

// Lower the foundation of a building without pulling its windows long.
// The picture on each wall keeps its scale and runs on down the slope. Where
// that is steep for the size of the house the wall is marked as plain masonry.
// The relief holds large buildings as low hills, and those keep their windows.
// Returns whether a mark changed.
export function extendWalls({pos,uv,tint},start,end,previous,extend) {
  let foot=previous,left=Infinity,right=-Infinity,back=Infinity,front=-Infinity,changed=false;
  function walls(visit) {
    for(let i=start;i+3<end;i++) {
      if(pos[i*3+1]>=previous-.1)continue;
      visit(i);
      i+=3;
    }
  }
  walls(i=>{
    const x=pos[i*3],z=pos[i*3+2],y=pos[i*3+1];
    foot=Math.min(foot,y);
    left=Math.min(left,x);right=Math.max(right,x);
    back=Math.min(back,z);front=Math.max(front,z);
    // Two vertices at the foot of a wall, then the two above them.
    const v=DataUtils.fromHalfFloat(uv[i*2+1]);
    const rate=(DataUtils.fromHalfFloat(uv[i*2+5])-v)/(pos[i*3+7]-y);
    uv[i*2+1]=uv[i*2+3]=DataUtils.toHalfFloat(v-extend*rate);
  });
  const steep=previous-foot+extend>.15*Math.hypot(right-left,front-back);
  walls(i=>{
    const old=tint[i*4+3],mark=steep?old&127:old|128;
    if(old===255||mark===old)return;
    for(let k=0;k<4;k++)tint[(i+k)*4+3]=mark;
    changed=true;
  });
  return changed;
}

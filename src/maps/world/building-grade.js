import { DataUtils } from 'three';
import { clearOfSlope } from './grade-bounds.js';
import { plinth,smallPlan,steepShare } from './city-foundation.js';

// A native hillside can rise past a one-storey roof within a single
// footprint. Keep the roof level, expose the uphill eave and extend only
// the existing foundation skirt on the downhill side. Elevated decks keep
// their authored clearance. No change to the flight or runway surface.
export function fitToGrade(out,entry,start,end,previous,height,getHeight,checkLot=false) {
  out.height=height;
  out.extend=0;
  out.steep=false;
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
  let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
  vertex: for(let k=first;k<wall;k+=3) {
    const u=pos[k],v=pos[k+2];
    if(pitched)for(let p=first;p<k;p+=3) {
      if(pos[p]===u&&pos[p+2]===v&&pos[p+1]===pos[k+1])continue vertex;
    }
    left=Math.min(left,u);right=Math.max(right,u);
    back=Math.min(back,v);front=Math.max(front,v);
    const ground=getHeight(origin.x+axes[0]*u+axes[2]*v,origin.z+axes[1]*u+axes[3]*v);
    if(!Number.isFinite(ground))continue;
    const roof=pos[k+1]-previous;
    lowest=Math.min(lowest,ground);
    if(checkLot)highest=Math.max(highest,ground);
    level=Math.max(level,ground+Math.min(1.65,roof*.65)-roof);
  }
  out.height=level;
  out.extend=Math.max(0,level+skirt-lowest+.25);
  const plan=Math.hypot(right-left,front-back);
  out.steep=plan>smallPlan&&level-lowest>steepShare*plan;
  return highest-lowest;
}

// A town wall runs over hill and valley. Each corner takes the ground below it,
// so the walk on top follows the slope. A level top would stand as high as the
// hill at the far end. `ground` keeps the height under each vertex, zero at
// first. Returns true if a vertex moved.
export function followGrade(entry,start,end,ground,getHeight) {
  const {pos}=entry.source,{axes,mesh:{position:{x,z}}}=entry;
  let moved=false;
  for(let i=start,k=start*3;i<end;i++,k+=3) {
    const u=pos[k],v=pos[k+2];
    const h=getHeight(x+axes[0]*u+axes[2]*v,z+axes[1]*u+axes[3]*v),j=i-start;
    if(!Number.isFinite(h)||Math.abs(h-ground[j])<=.12)continue;
    pos[k+1]+=h-ground[j];
    ground[j]=h;
    moved=true;
  }
  return moved;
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

function walls(pos,start,end,previous,visit) {
  for(let i=start;i+3<end;i++) {
    if(pos[i*3+1]>=previous-.1)continue;
    visit(i);
    i+=3;
  }
}

// Lower the foundation of a building without pulling its windows long.
// The picture on each wall keeps its scale and runs on down the slope, whole
// floors of it above the plinth. Returns true if a wall got more of them.
export function extendWalls(pos,uv,tint,start,end,previous,extend) {
  let more=false;
  walls(pos,start,end,previous,i=>{
    // Two vertices at the foot of a wall, then the two above them.
    const v=DataUtils.fromHalfFloat(uv[i*2+1]);
    const rate=(DataUtils.fromHalfFloat(uv[i*2+5])-v)/(pos[i*3+7]-pos[i*3+1]);
    const foot=v-extend*rate;
    uv[i*2+1]=uv[i*2+3]=DataUtils.toHalfFloat(foot);
    const mark=tint[i*4+3],rows=mark&63,floor=mark&64?2:1;
    if(mark===255||!rows)return;
    const kept=Math.min(64-floor,Math.floor(-2*(foot+plinth*rate)/floor)*floor);
    if(kept<=rows)return;
    for(let k=0;k<4;k++)tint[(i+k)*4+3]=mark-rows+kept;
    more=true;
  });
  return more;
}

// Plain masonry below a large building, or windows again. See city-foundation.js.
export function markWalls(pos,tint,start,end,previous,steep) {
  walls(pos,start,end,previous,i=>{
    const old=tint[i*4+3];
    if(old===255)return;
    for(let k=0;k<4;k++)tint[(i+k)*4+3]=steep?old&127:old|128;
  });
}

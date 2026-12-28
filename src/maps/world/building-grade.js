// A native hillside can rise past a one-storey roof within a single
// footprint. Keep the roof level, expose the uphill eave and extend only
// the existing foundation skirt on the downhill side. Elevated decks keep
// their authored clearance. No change to the flight or runway surface.
export function fitToGrade(out,entry,start,end,previous,height,getHeight) {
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
  // Pitched roofs repeat the same corner for each face. Sample each
  // geometric point once. Never use a quadratic search on a long outline.
  const pitched=wall-first<=54&&normal[first+1]!==127;
  let lowest=height,level=height;
  vertex: for(let k=first;k<wall;k+=3) {
    const u=pos[k],v=pos[k+2];
    if(pitched)for(let p=first;p<k;p+=3) {
      if(pos[p]===u&&pos[p+2]===v&&pos[p+1]===pos[k+1])continue vertex;
    }
    const ground=getHeight(origin.x+axes[0]*u+axes[2]*v,origin.z+axes[1]*u+axes[3]*v);
    if(!Number.isFinite(ground))continue;
    const roof=pos[k+1]-previous;
    lowest=Math.min(lowest,ground);
    level=Math.max(level,ground+Math.min(1.65,roof*.65)-roof);
  }
  out.height=level;
  out.extend=Math.max(0,level+skirt-lowest+.25);
}

// A native hillside can rise past a one-storey roof within a single
// footprint. Keep the roof level, expose the uphill eave and extend only
// the existing foundation skirt on the downhill side. Elevated decks keep
// their authored clearance. No change to the flight or runway surface.
export function fitToGrade(out,entry,start,end,previous,height,getHeight) {
  out.height=height;
  out.extend=0;
  const {pos,normal}=entry.source,axes=entry.axes,origin=entry.mesh.position;
  // Extrusion writes all roof planes before the wall quads. The first
  // vertical vertex is the underside of the lowest wall band.
  const stop=end*3;
  let wall=start*3;
  while(wall<stop&&normal[wall+1]>0)wall+=3;
  if(wall===stop||wall===start*3)return;
  const skirt=pos[wall+1]-previous;
  if(skirt>=-.1)return;
  let lowest=height,level=height;
  for(let k=start*3;k<wall;k+=3) {
    const u=pos[k],v=pos[k+2];
    const ground=getHeight(origin.x+axes[0]*u+axes[2]*v,origin.z+axes[1]*u+axes[3]*v);
    if(!Number.isFinite(ground))continue;
    const roof=pos[k+1]-previous;
    lowest=Math.min(lowest,ground);
    level=Math.max(level,ground+Math.min(1.65,roof*.65)-roof);
  }
  out.height=level;
  out.extend=Math.max(0,level+skirt-lowest+.25);
}

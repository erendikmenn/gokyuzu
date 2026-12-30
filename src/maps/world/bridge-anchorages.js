// Resolve bridge masonry from the same OpenMapTiles building outlines as
// the city worker. The DEM under a shoreline road is not a good base for a
// flat city roof. Extrude only verified polygons to the underside of the
// associated girder, keeping the projected footprint and the road opening.
export function anchorage(ring,scale,half,axis,x,z,height) {
  let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity;
  const wall=[];
  for(let i=0;i<ring.length-1;i++) {
    const u=ring[i].x*scale-half,v=ring[i].y*scale-half;
    const s=axis.along(u,v),d=axis.cross(u,v);
    lo=Math.min(lo,s);hi=Math.max(hi,s);left=Math.min(left,d);right=Math.max(right,d);
    wall.push({s,d});
  }
  return {x,z,height,lo,hi,left,right,wall};
}

export function anchorages(blocks,site,axis,a,b) {
  const parts=[],half=(b.s-a.s)*.5;
  for(const west of [true,false]) {
    const end=site.stone?(west?0:axis.length):(west?a.s-half:b.s+half);
    const found=blocks.filter(p=>{
      const wide=p.right-p.left,depth=p.hi-p.lo;
      if(Math.abs((west?p.hi:p.lo)-end)>4||Math.abs(p.left+p.right)>3)return false;
      if(site.stone)return Math.abs(wide-34)<3 && depth>50 && depth<100;
      return Math.abs(wide-50)<3 && Math.abs(depth-58)<4;
    });
    if(found.length!==1)continue;
    const main=found[0];
    main.west=west;
    parts.push(main);
    if(site.stone)continue;
    const wings=blocks.filter(p=>p.lo>=main.lo-2 && p.hi<=main.hi+2 &&
      Math.abs(p.hi-p.lo-36)<3 && Math.abs(p.right-p.left-6)<2 &&
      Math.abs(Math.abs(p.right+p.left)*.5-20)<2);
    if(wings.length!==2||wings[0].left*wings[1].left>=0||wings[0].height!==wings[1].height)continue;
    for(const w of wings) {
      w.wing=true;w.west=west;
      parts.push(w);
    }
  }
  return parts;
}

export function masonryBlock(block,bridge,g,at,deck,detail) {
  const {west,east,axis,stone}=bridge;
  const {vertex,quad,triangle}=g;
  const {lo,hi,wall,wing}=block;
  const face=stone?0xb7a891:0xb2ad9c;
  function roof(s) {
    if(wing)return deck(s)+10;
    if(!stone)return deck(s)-3.7;
    return (block.west?west:east)-1.55-.048*(block.west?Math.min(35,-s):s-axis.length);
  }
  const center=(lo+hi)*.5;
  const top=vertex(at(center),(block.left+block.right)/2,roof(center),face);
  let prev;
  for(let i=0;i<wall.length;i++) {
    const {s,d}=wall[i],p=at(s),y=roof(s);
    const j=vertex(p,d,-6,0x645d55);
    vertex(p,d,y,face);
    if(detail) {
      const edge=d+Math.sign(d)*.09;
      vertex(p,edge,y-.92,0x948a79);
      vertex(p,edge,y-.16,0xd2c4ac);
    }
    if(i)join(prev,j);
    prev=j;
  }
  join(prev,top+1);
  function join(a,b) {
    quad(0,a,b,b+1,a+1);
    triangle(0,a+1,b+1,top);
    if(detail)quad(1,a+2,b+2,b+3,a+3);
  }
}

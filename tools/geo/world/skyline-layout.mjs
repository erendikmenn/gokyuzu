// Native city_prep L2/L3 extended to OMT source polygons. Keep towers
// independent. Merge only adjoining, compact low-rise footprints of the
// same height band. Never fill a courtyard or a gap spanning a street.
import { styleFor } from '../../../src/maps/world/city-styles.js';
import { footprints } from '../../../src/maps/world/city-footprints.js';
import { cityZones } from '../../../src/maps/world/city-zones.js';

const resolution=1024;
const maxCorners=18, maxBlocks=256;
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
function touching(a,b,c,d) {
  if(Math.max(a.x,b.x)<Math.min(c.x,d.x)||Math.max(c.x,d.x)<Math.min(a.x,b.x)||
     Math.max(a.y,b.y)<Math.min(c.y,d.y)||Math.max(c.y,d.y)<Math.min(a.y,b.y))return false;
  return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
}
function area(p) {
  let a=0;
  for(let i=0,j=p.length-1;i<p.length;j=i++)a+=p[j].x*p[i].y-p[j].y*p[i].x;
  return a*.5;
}
function hull(p) {
  p.sort((a,b)=>a.x-b.x||a.y-b.y);
  const q=[];
  function add(point,start) {
    while(q.length>start+1&&cross(q.at(-2),q.at(-1),point)<=0)q.pop();
    q.push(point);
  }
  for(const v of p)add(v,0);
  const start=q.length-1;
  for(let i=p.length-2;i>=0;i--)add(p[i],start);
  q.pop();
  return q;
}

function simplify(ring,factor,tolerance) {
  // Preserve actual perimeter points. Remove corners of low perpendicular
  // error first. Quantisation is at most 1.2 m on either axis at the equator.
  const p=[];
  for(const v of ring) {
    const x=Math.round(v.x*factor),y=Math.round(v.y*factor);
    if(p.at(-1)?.x!==x||p.at(-1)?.y!==y)p.push({x,y});
  }
  if(p.length&&p[0].x===p.at(-1).x&&p[0].y===p.at(-1).y)p.pop();
  if(p.length<3)return null;
  // A long port or stadium perimeter can contain thousands of points.
  // Bound work before applying the small-ring reduction.
  if(p.length>96) {
    const step=p.length/96;
    for(let i=0;i<96;i++)p[i]=p[Math.floor(i*step)];
    p.length=96;
  }
  while(p.length>3) {
    let index=0,min=Infinity;
    for(let i=0;i<p.length;i++) {
      const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];
      const d=cross(a,b,c),dx=a.x-c.x,dy=a.y-c.y;
      const error=d*d/Math.max(1,dx*dx+dy*dy);
      if(error<min){min=error;index=i;}
    }
    if(p.length<=maxCorners&&min>tolerance*tolerance)break;
    p.splice(index,1);
  }
  // Reject collapsed and self-crossing rings after simplification. Two edges
  // on one line only touch when their extents do: both sides of a recess in
  // a straight facade are on such a line.
  if(area(p)<3)return null;
  for(let i=0;i<p.length;i++) {
    const a=p[i],b=p[(i+1)%p.length];
    for(let j=i+2;j<p.length;j++) {
      if(!i&&j===p.length-1)continue;
      const c=p[j],d=p[(j+1)%p.length];
      if(touching(a,b,c,d))return null;
    }
  }
  return p;
}

// The outline of a tower with fine recesses can cross itself on the coarse
// grid. Its hull is close enough if it adds little open ground.
function convex({rings,area:size},factor,tolerance,step) {
  const points=hull(rings[0].map(v=>({x:Math.round(v.x*factor),y:Math.round(v.y*factor)})));
  return points.length>2&&area(points)*step*step*.6<=size?simplify(points,1,tolerance):null;
}

function envelope(block) {
  let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
  for(const p of block.points) {
    x=Math.min(x,p.x);X=Math.max(X,p.x);y=Math.min(y,p.y);Y=Math.max(Y,p.y);
  }
  block.bounds={x,y,X,Y};
}
function merge(a,b,step) {
  if(a.band!==b.band||a.members>=4)return false;
  const u=a.bounds,v=b.bounds;
  const gap=3.5/step;
  if(Math.max(u.x-v.X,v.x-u.X,u.y-v.Y,v.y-u.Y)>gap)return false;
  const points=hull(a.points.concat(b.points));
  if(points.length<3||points.length>maxCorners)return false;
  const A=a.weight+b.weight;
  // A hull must represent contiguous roofs. Do not bridge streets,
  // concave perimeter blocks, overlapping building parts or open space.
  const occupied=A/(area(points)*step*step);
  if(occupied<.81||occupied>1.09)return false;
  a.height=(a.height*a.weight+b.height*b.weight)/A;
  if(b.weight>a.dominant) {a.style=b.style;a.dominant=b.weight;}
  a.weight=A;a.points=points;a.members++;
  envelope(a);
  return true;
}

/** Buildings of one tile in the order of their ranks, and their silhouettes. */
export function tileSilhouettes(layers,x,y) {
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
  const lon=(x+.5)*360/16384-180,span=40030228.88*Math.cos(lat*Math.PI/180)/16384;
  const read=sets=>footprints(layers.building,span,x,y,cityZones(layers,span),sets),plans=read(false);
  let hidden;
  return {plans,blocks:skylineBlocks(plans,layers.building.extent,span,lat,lon,
    ()=>hidden??=read(true).filter(p=>p.tags.hide_3d).map(p=>({...p,base:0})))};
}

/** `outlines` gives the buildings that the map hides behind their parts. */
export function skylineBlocks(plans,extent,span,lat,lon,outlines=()=>[]) {
  const step=span/resolution;
  // The next buildings take the places of parts that are left out. One of
  // them can carry such a part, and thin shafts come on top, so the cell can
  // get too full. Go back to the last limit that fits, or to none, and close
  // in on the first that does not.
  let best=[],limit=maxBlocks,more=maxBlocks,over=Infinity;
  for(;;) {
    const {blocks,full}=silhouettes(plans,extent,step,lat,lon,limit),
      kept=grounded(blocks,plans,3/step,outlines,(rank,{x,y,X,Y})=>{
        // Most of the tile is far from the part.
        const v=plans[rank].rings[0][0],u=v.x*resolution/extent,w=v.y*resolution/extent,far=10/step;
        return u>x-far&&u<X+far&&w>y-far&&w<Y+far?silhouette(plans[rank],rank,extent,step,lat,lon):null;
      });
    if(kept.length>maxBlocks) {
      over=limit;limit-=more;
    } else {
      best=kept;
      if(!full||kept.length===maxBlocks)return best;
      more=maxBlocks-kept.length;
    }
    more=Math.min(more,Math.floor((over-limit)/2));
    if(!more)return best;
    limit+=more;
  }
}
function silhouette(p,rank,extent,step,lat,lon) {
  const h=p.height,tolerance=(h>=35?1.5:3)/step;
  const points=simplify(p.rings[0],resolution/extent,tolerance)??(h>=35?convex(p,resolution/extent,tolerance,step):null);
  return points&&{points,height:h,base:p.base,rank,seed:p.key>>>24,style:styleFor(p,lat,lon,false),
    band:h<12?0:h<22?1:2,weight:p.area,dominant:p.area,members:1};
}
function silhouettes(plans,extent,step,lat,lon,limit) {
  const blocks=[],bins=new Map();
  let full=false;
  for(let rank=0;rank<plans.length&&rank<4096;rank++) {
    const p=plans[rank],h=p.height;
    if(h<7||h<12&&p.area<350||h<35&&p.area<135||h>=35&&p.area<38)continue;
    if(blocks.length>=limit){full=true;break;}
    const block=silhouette(p,rank,extent,step,lat,lon);
    if(!block)continue;
    if(h<35&&!p.base&&p.rings.length===1&&p.area<3000) {
      envelope(block);
      const x=Math.floor(p.cx/64),y=Math.floor(p.cz/64);
      let merged=false;
      for(let i=x-1;!merged&&i<=x+1;i++)for(let j=y-1;!merged&&j<=y+1;j++) {
        const nearby=bins.get(256*i+j);
        if(nearby)merged=nearby.some(b=>merge(b,block,step));
      }
      if(merged)continue;
      const id=256*x+y;
      if(!bins.has(id))bins.set(id,[]);
      bins.get(id).push(block);
    }
    blocks.push(block);
  }
  return {blocks,full};
}

// Does a point lie in a ring, or at most `gap` from its edge?
function near({x,y},ring,gap) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[i],b=ring[j],dx=b.x-a.x,dy=b.y-a.y;
    if((a.y>y)!==(b.y>y)&&x<a.x+(y-a.y)*dx/dy)inside=!inside;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
    if(Math.hypot(a.x+t*dx-x,a.y+t*dy-y)<=gap)return true;
  }
  return inside;
}
const adjoin=(a,b,gap)=>a.some(p=>near(p,b,gap))||b.some(p=>near(p,a,gap))||
  a.some((p,i)=>b.some((q,j)=>touching(p,a[(i+1)%a.length],q,b[(j+1)%b.length])));

// The podium below a tower can be too low for the silhouette, come after the
// last block, or be missing from the source. The tower would hang in the air.
// Extend a raised part down through the parts that carry it in the source,
// else to the ground where it, with the parts it carries, is taller than the
// gap below it. A hidden outline of a landmark carries its parts as well.
// The slab above a high open terrace stays: the game draws its columns. A
// control tower or a monument can stand on shafts that are too thin for a
// silhouette of their own: add those. What is left is a canopy, a bridge or a
// crown without its tower: leave it out.
const terrace=25,columns=35,shaft=12,shafts=8;
function grounded(blocks,plans,gap,outlines,draw) {
  const kept=new Set(blocks.filter(b=>!(b.base>4)));
  for(const b of blocks)if(!b.bounds)envelope(b);
  const held=(b,open=4)=>{
    const u=b.bounds;
    for(const {base,height,bounds:v,points} of kept)if(base<b.base&&height>=b.base-open&&
      Math.max(u.x-v.X,v.x-u.X,u.y-v.Y,v.y-u.Y)<=gap&&adjoin(points,b.points,gap))return true;
  };
  const raised=blocks.filter(b=>b.base>4).sort((a,b)=>a.base-b.base||b.weight-a.weight);
  // Top of the stack of raised parts that stands on this one.
  const top=b=>{
    const stack=new Set([b]);
    for(const a of stack)for(const c of raised)
      if(!stack.has(c)&&c.height>a.height&&c.base>=b.base&&c.base<=a.height+4&&adjoin(a.points,c.points,gap))stack.add(c);
    return Math.max(...[...stack].map(c=>c.height));
  };
  const ranks=new Set(blocks.map(b=>b.rank));
  const legsOf=b=>{
    const legs=[];
    for(let rank=0;rank<plans.length&&rank<4096&&legs.length<shafts;rank++) {
      const p=plans[rank];
      if(ranks.has(rank)||p.base>4||p.height<b.base-4||p.area<shaft)continue;
      const leg=draw(rank,b.bounds);
      if(leg&&leg.points.every(q=>near(q,b.points,gap))){envelope(leg);legs.push(leg);}
    }
    for(const {rank} of legs)ranks.add(rank);
    return legs;
  };
  for(const b of raised) {
    const {cx,cz,area}=plans[b.rank];
    const lower=(list,open)=>{
      let below;
      for(const p of list)if(p.base<b.base&&p.height>=b.base-open&&p.area>=area*.4&&p.base<(below?.base??Infinity)&&
        Math.hypot(p.cx-cx,p.cz-cz)<.6*Math.sqrt(Math.max(p.area,area)))below=p;
      if(below)b.base=below.base;
      return below;
    };
    while(b.base>4&&!held(b)&&lower(plans,4));
    if(b.base>4&&!held(b))lower(outlines(),4);
    // The podium below a high terrace can be past the last block.
    if(b.base>=columns&&!held(b,terrace))lower(plans,terrace);
    if(b.base>4&&!held(b)&&!(b.base>=columns&&held(b,terrace))) {
      if(top(b)+4>=2*b.base)b.base=0;
      else {
        const legs=b.base<terrace?[]:legsOf(b);
        if(!legs.length)continue;
        for(const leg of legs)kept.add(leg);
      }
    }
    kept.add(b);
  }
  return [...kept].sort((a,b)=>a.rank-b.rank);
}

function rgb565([r,g,b]) {
  return Math.round(r*31/255)<<11|Math.round(g*63/255)<<5|Math.round(b*31/255);
}
export function packCell(x,y,blocks) {
  if(!blocks.length)return null;
  const out=Buffer.allocUnsafe(5+blocks.length*(14+5*maxCorners));
  out.writeUInt8(x%8+(y%8)*8,0);out.writeUInt16LE(blocks.length,1);
  let i=5;
  for(const {points,height,base,rank,seed,style} of blocks) {
    out.writeUInt8(points.length,i++);out.writeUInt16LE(rank,i);i+=2;
    out.writeUInt16LE(Math.round(10*height),i);i+=2;
    out.writeUInt16LE(Math.round(10*base),i);i+=2;
    out.writeUInt8(style.wall.index,i++);out.writeUInt8(style.roof.index,i++);out.writeUInt8(seed,i++);
    out.writeUInt16LE(rgb565(style.tint),i);i+=2;
    out.writeUInt16LE(rgb565(style.roofTint),i);i+=2;
    let prev;
    for(const p of points) {
      const dx=p.x-prev?.x,dy=p.y-prev?.y;
      if(prev&&dx>=-127&&dx<=127&&dy>=-128&&dy<=127) {
        out.writeInt8(dx,i++);out.writeInt8(dy,i++);
      } else {
        if(prev)out.writeInt8(-128,i++);
        out.writeInt16LE(p.x,i);i+=2;out.writeInt16LE(p.y,i);i+=2;
      }
      prev=p;
    }
  }
  out.writeUInt16LE(i-5,3);
  // Return an exact-sized buffer. Thousands of sparsely surveyed tiles
  // may share the same packing process.
  return Buffer.from(out.subarray(0,i));
}

export function packPage(x,y,cells) {
  const header=Buffer.alloc(9);
  header.write('SKY1');header.writeUInt16LE(x,4);header.writeUInt16LE(y,6);header.writeUInt8(cells.length,8);
  return Buffer.concat([header,...cells.toSorted((a,b)=>a[0]-b[0])]);
}

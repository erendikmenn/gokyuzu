import { styleFor } from './city-styles.js';

// Keep the measured plans independent. Share a finish and floor datum
// only for a supported setback or the wings of the same compact tower.
// A feature, a centre, a colour or a shared party wall alone is ambiguous.
function contains(rings,x,y) {
  let inside=false;
  for(const r of rings)for(let i=1;i<r.length;i++) {
    const a=r[i-1],b=r[i];
    const d=(x-a.x)*(b.y-a.y)-(y-a.y)*(b.x-a.x);
    if(d===0&&(x-a.x)*(x-b.x)<=0&&(y-a.y)*(y-b.y)<=0)return true;
    if((a.y>y)!==(b.y>y)&&(d>0)===(b.y<a.y))inside=!inside;
  }
  return inside;
}

function nested(outer,inner,distance2,scale,half) {
  if(distance2>outer.area*.42||inner.base>outer.height+.5||outer.base>inner.height+.5)return false;
  // A small independent tower on a shared podium can have its own finish.
  if(inner.area<outer.area*.2&&distance2>8*8)return false;
  if(!contains(outer.rings,inner.cx/scale+half,inner.cz/scale+half))return false;
  const r=inner.rings[0],n=Math.min(8,r.length-1),required=Math.ceil(.75*n);
  let hits=0;
  for(let i=0;i<n;i++) {
    const j=Math.floor(i*(r.length-1)/n),a=r[j],b=r[j+1];
    if(contains(outer.rings,(a.x+b.x)*.5,(a.y+b.y)*.5))hits++;
    if(hits>=required)return true;
    if(hits+n-i-1<required)return false;
  }
  return false;
}

function root(group) {
  while(group.parent)group=group.parent;
  return group;
}
// A colour recorded on one glass wing may inform another glass wing.
// Never replace a recorded colour or a different specified material.
const accepts=(a,b)=>!a.painted&&(!a.material||a.material===b.material);
function join(a,b) {
  let g=root(a.group),h=root(b.group);
  if(g===h)return;
  if(g.area<h.area||g.area===h.area&&g.key>h.key)[g,h]=[h,g];
  h.parent=g;
  g.sides+=h.sides;
  g.base=Math.min(g.base,h.base);
  if(h.height>g.height){g.height=h.height;g.tags=h.tags;}
  const own=g.finish.tower,cited=h.finish.tower;
  if((cited.painted||!own.material&&cited.material)&&accepts(own,cited))g.finish=h.finish;
}

function relate(fronts,scale,half) {
  // Footprint centres belong to this z14 cell. One empty bin around
  // the edge covers the 3x3 search, even at the antimeridian.
  const radius=Math.ceil(half*scale/32)+1,stride=2*radius+1;
  const bins=new Array(stride*stride);
  // Largest plan first, with deterministic ties even in a reordered MVT.
  const ordered=[...fronts.values()].sort(({plan:a},{plan:b})=>
    b.area-a.area||b.height-a.height||a.key-b.key);
  for(const front of ordered) {
    const b=front.plan;
    if(b.corners>64)continue;
    const x=Math.floor(b.cx/32)+radius,z=Math.floor(b.cz/32)+radius;
    let parent,nearest=32*32;
    for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++) {
      const bin=bins[i*stride+j];
      if(!bin)continue;
      for(const q of bin) {
        const p=q.plan;
        const d=(b.cx-p.cx)**2+(b.cz-p.cz)**2;
        if(d<nearest&&nested(p,b,d,scale,half)){parent=q;nearest=d;}
      }
    }
    if(parent)join(parent,front);
    const id=x*stride+z,bin=bins[id];
    if(!bin)bins[id]=[front];
    else if(bin.length<16)bin.push(front);
  }
  // A survey sometimes cuts a tower into a core and wings all the
  // way to the ground. Look for long returns wrapping the same core.
  // A straight partition is only corroboration on a *third* piece.
  const straight=[];
  for(const f of ordered)if(f.contacts) {
    const r=f.plan.rings[0];
    let perimeter=0;
    for(let i=1;i<r.length;i++)perimeter+=Math.hypot(r[i].x-r[i-1].x,r[i].y-r[i-1].y);
    for(const [p,run] of f.contacts) {
      const other=fronts.get(p);
      if(!other||run.length<perimeter*.28)continue;
      if(run.bent&&run.count>=3) {
        join(f,other);
        f.wrapped=other.wrapped=true;
      } else if(run.length>perimeter*.36&&run.length*scale>=24&&run.d2<f.plan.area*.32) {
        straight.push([f,other]);
      }
    }
  }
  for(const [a,b] of straight)if(a.wrapped||b.wrapped)join(a,b);
  for(const f of ordered) {
    const group=f.group=root(f.group),style=f.style;
    if(style===group.finish||!accepts(style.tower,group.finish.tower))continue;
    const {wall,tower,tint,side}=group.finish;
    Object.assign(style,{wall,tower,tint,side});
  }
}

function contact(front,other,a,b) {
  const p=front.plan;
  if(p.area>other.area||p.area===other.area&&p.key<other.key||p.base!==other.base||
    p.corners>64||other.corners>64||Math.min(p.height,other.height)<.7*Math.max(p.height,other.height))return;
  const d2=(p.cx-other.cx)**2+(p.cz-other.cz)**2;
  if(d2>28*28||p.tags.colour&&other.tags.colour&&p.tags.colour!==other.tags.colour)return;
  const dx=b.x-a.x,dz=b.y-a.y,length=Math.hypot(dx,dz);
  const contacts=front.contacts??=new Map();
  let run=contacts.get(other);
  if(!run)contacts.set(other,run={dx,dz,first:length,length:0,count:0,bent:false,d2});
  if(Math.abs(dx*run.dz-dz*run.dx)>.25*length*run.first)run.bent=true;
  run.count++;
  run.length+=length;
}

// A straight party wall may have different survey vertices on each
// side. From a shared endpoint, follow only exact collinear edges and
// stop as soon as the neighbour turns away, falls short or doubles back.
function covers(a,end,ring,j,step) {
  const dx=end.x-a.x,dz=end.y-a.y,want=dx*dx+dz*dz;
  let last=0;
  for(let k=0;k<16;k++) {
    j+=step;
    if(j<0)j=ring.length-2;
    if(j>=ring.length)j=1;
    const x=ring[j].x-a.x,z=ring[j].y-a.y,along=x*dx+z*dz;
    if(x*dz!==z*dx||along<=last)return false;
    if(along>=want)return true;
    last=along;
  }
  return false;
}

// Match opposite edges in the integer tile, including a low neighbour's
// courtyard. Keep the wall itself for ground fitting and independent LOD.
function partyWalls(fronts,buildings,corners) {
  // Low buildings outnumber towers by orders of magnitude. One array
  // lookup rejects an unrelated edge without allocating a string key.
  // Store collision chains as indices, with zero marking the end.
  // Each ring has at most 4096 corners in the decoded building layer.
  // Even a tile with just a few towers can have 10,000 low neighbours.
  const Link=corners>65535?Uint32Array:Uint16Array;
  const edges=new Link(1<<Math.min(17,Math.max(12,Math.ceil(Math.log2(corners*4)))));
  const nextEdge=new Link(corners+1),side=new Uint16Array(corners+1);
  const owners=new Array(corners+1);
  let k=0;
  const mask=edges.length-1;
  const slot=a=>(Math.imul(a.x,73856093)^Math.imul(a.y,19349663))&mask;
  for(const front of fronts.values()) {
    const ring=front.plan.rings[0];
    for(let i=0;i<ring.length-1;i++) {
      const id=slot(ring[i]);
      nextEdge[++k]=edges[id];side[k]=i;owners[k]=front;edges[id]=k;
    }
  }
  for(const other of buildings) {
    if(other.inferred)continue;
    for(const ring of other.rings)for(let j=1;j<ring.length;j++) {
      const a=ring[j],b=ring[j-1];
      for(let e=edges[slot(a)];e;e=nextEdge[e]) {
        const front=owners[e],i=side[e],p=front.plan;
        if(p===other||other.base>p.base||other.height<=p.base)continue;
        const r=p.rings[0];
        if(r[i].x!==a.x||r[i].y!==a.y)continue;
        const exact=r[i+1].x===b.x&&r[i+1].y===b.y;
        if(exact||covers(a,r[i+1],ring,j,-1)) {
          const party=front.party??=[];
          party[i]=Math.max(party[i]||0,other.height);
          if(exact&&p.height>=80&&other.height>=80&&ring===other.rings[0])contact(front,other,a,b);
        }
        const prev=i?i-1:r.length-2,next=ring[j+1]||ring[1];
        if((r[prev].x!==next.x||r[prev].y!==next.y)&&covers(a,r[prev],ring,j,1)) {
          const party=front.party??=[];
          party[prev]=Math.max(party[prev]||0,other.height);
        }
      }
    }
  }
}

export function towerFronts(buildings,lat,lon,scale,half) {
  const fronts=new Map();
  let corners=0;
  for(const plan of buildings) {
    if(plan.height<38||plan.inferred||plan.style)continue;
    const style=styleFor(plan,lat,lon);
    if(!style.tower)continue;
    fronts.set(plan,{plan,style,group:{area:plan.area,sides:plan.rings[0].length-1,base:plan.base,height:plan.height,
      key:plan.key,tags:plan.tags,finish:style}});
    corners+=plan.rings[0].length-1;
  }
  if(fronts.size&&buildings.length>1)partyWalls(fronts,buildings,corners);
  if(fronts.size>1)relate(fronts,scale,half);
  return fronts;
}

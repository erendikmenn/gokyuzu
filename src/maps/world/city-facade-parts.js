import { styleFor } from './city-styles.js';

// Keep the measured plans independent. Only share the finish and floor
// datum where a smaller footprint really sits on or inside another one.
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
  const r=inner.rings[0],n=Math.min(8,r.length-1);
  let hits=0;
  for(let i=0;i<n;i++) {
    const j=Math.floor(i*(r.length-1)/n),a=r[j],b=r[j+1];
    if(contains(outer.rings,(a.x+b.x)*.5,(a.y+b.y)*.5))hits++;
  }
  return hits*4>=n*3;
}

function relate(fronts,scale,half) {
  const bins=new Map();
  // Largest plan first, with deterministic ties even in a reordered MVT.
  const ordered=[...fronts.values()].sort(({plan:a},{plan:b})=>
    b.area-a.area||b.height-a.height||a.key-b.key);
  for(const front of ordered) {
    const b=front.plan;
    if(b.corners>64)continue;
    const x=Math.floor(b.cx/32),z=Math.floor(b.cz/32);
    let parent,nearest=32*32;
    for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++) {
      const bin=bins.get(i*1024+j);
      if(!bin)continue;
      for(const q of bin) {
        const p=q.plan;
        const d=(b.cx-p.cx)**2+(b.cz-p.cz)**2;
        if(d<nearest&&nested(p,b,d,scale,half)){parent=q;nearest=d;}
      }
    }
    if(parent) {
      const group=front.group=parent.group;
      group.base=Math.min(group.base,b.base);
      if(b.height>group.height){group.height=b.height;group.tags=b.tags;}
      if(!group.finish.tower.sourced&&front.style.tower.sourced)group.finish=front.style;
    }
    const id=x*1024+z,bin=bins.get(id);
    if(!bin)bins.set(id,[front]);
    else if(bin.length<16)bin.push(front);
  }
  for(const {style,group} of fronts.values()) {
    if(style===group.finish||style.tower.sourced)continue;
    const {wall,tower,tint,side}=group.finish;
    Object.assign(style,{wall,tower,tint,side});
  }
}

// Match opposite edges in the integer tile, including a low neighbour's
// courtyard. Keep the wall itself for ground fitting and independent LOD.
function partyWalls(fronts,buildings,corners) {
  // Low buildings outnumber towers by orders of magnitude. One array
  // lookup rejects an unrelated edge without allocating a string key.
  const edges=new Array(1<<Math.min(17,Math.ceil(Math.log2(corners*2))));
  const mask=edges.length-1;
  const slot=a=>(Math.imul(a.x,73856093)^Math.imul(a.y,19349663))&mask;
  for(const front of fronts.values()) {
    const ring=front.plan.rings[0];
    for(let i=0;i<ring.length-1;i++) {
      const id=slot(ring[i]);
      edges[id]={front,i,next:edges[id]};
    }
  }
  for(const other of buildings) {
    if(other.inferred)continue;
    for(const ring of other.rings)for(let j=1;j<ring.length;j++) {
      const a=ring[j],b=ring[j-1];
      for(let e=edges[slot(a)];e;e=e.next) {
        const {front,i}=e,p=front.plan;
        if(p===other||other.base>p.base||other.height<=p.base)continue;
        const r=p.rings[0];
        if(r[i].x!==a.x||r[i].y!==a.y||r[i+1].x!==b.x||r[i+1].y!==b.y)continue;
        const party=front.party??=[];
        party[i]=Math.max(party[i]||0,other.height);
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
    fronts.set(plan,{plan,style,group:{base:plan.base,height:plan.height,
      key:plan.key,tags:plan.tags,finish:style}});
    corners+=plan.rings[0].length-1;
  }
  if(fronts.size>1)relate(fronts,scale,half);
  if(fronts.size&&buildings.length>1)partyWalls(fronts,buildings,corners);
  return fronts;
}

import { cells,named } from './city-styles.js';
import { mineral } from './city-facade-palette.js';
import { regionalSkyline } from './city-regions.js';
import { DataUtils,ShapeUtils,Vector2 } from 'three';
import { extrudeCity } from './city-extrusion.js';

// The flight page already has Three's public ShapeUtils and DataUtils.
// A far block carries one simplified exterior, without interior rings.
const algorithms={
  toHalfFloat:DataUtils.toHalfFloat,
  cut(flat) {
    const ring=[];
    for(let i=0;i<flat.length;i+=2)ring.push(new Vector2(flat[i],flat[i+1]));
    return ShapeUtils.triangulateShape(ring,[]).flat();
  }
};

const limit=64*26700;
export const pageSpan=lat=>40030228.88*Math.cos(lat*Math.PI/180)/2048;

export function skylinePlan(point,radius,has) {
  const {lon,lat}=point;
  if(!Number.isFinite(lon+lat)||Math.abs(lat)>84.95||!has||radius<=0)return [];
  const u=(lon+180)*2048/360,v=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*1024;
  const centre=Math.floor(u),row=Math.floor(v),span=pageSpan(lat);
  const plan=[];
  // The view radius never exceeds the width of one page, even near the
  // poles. Use a four-wide modulo so slots still agree across the date line.
  for(let i=centre-1;i<=centre+1;i++)for(let y=row-1;y<=row+1;y++) {
    if(y<0||y>2047)continue;
    const x=((i%2048)+2048)%2048,key='skyline52/'+x+'-'+y;
    const dx=Math.abs(i+.5-u),dy=Math.abs(y+.5-v);
    if(Math.hypot(Math.max(0,dx-.5),Math.max(0,dy-.5))*span>radius||!has(key))continue;
    plan.push({key,x,y,n:11,slot:x%4+4*(y%4),score:Math.hypot(dx,dy)});
  }
  return plan.sort((a,b)=>a.score-b.score);
}

// SKY1 is a small index of z14 cells, then a run of height-ordered
// polygons in each cell. Do not expand the entire page into geometry.
export function skylinePage(buffer,t) {
  const data=new DataView(buffer);
  const count=data.getUint8(8);
  if(data.byteLength>limit||data.getUint32(0)!==0x534b5931||!count||count>64||
    data.getUint16(4,true)!==t.x||data.getUint16(6,true)!==t.y)throw Error('Bad skyline page');
  const result=[];
  let i=9,last=-1;
  for(let j=0;j<count;j++) {
    const index=data.getUint8(i),n=data.getUint16(i+1,true),bytes=data.getUint16(i+3,true);
    i+=5;
    if(index<=last||index>=64||!n||n>256||bytes<n*22||bytes>104*n||i+bytes>data.byteLength)
      throw Error('Bad skyline cell');
    const x=t.x*8+index%8,y=t.y*8+(index>>3),key=x+'-'+y;
    result.push({x,y,key,slot:'skyline-'+key,count:n,data:new DataView(buffer,i,bytes)});
    i+=bytes;
    last=index;
  }
  if(i!==data.byteLength)throw Error('Trailing skyline data');
  return result;
}

export async function readSkyline(t,signal) {
  const raw=await globalThis.irtifaSurface?.(t.key,signal);
  if(!raw||signal.aborted||raw.byteLength>limit)return null;
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks=[];
  let size=0;
  for(;;) {
    const {value,done}=await stream.read();
    if(done)break;
    size+=value.byteLength;
    if(signal.aborted||size>limit){await stream.cancel();return null;}
    chunks.push(value);
  }
  const buffer=await new Blob(chunks).arrayBuffer();
  return {cells:skylinePage(buffer,t),byteLength:size,close(){}};
}

const tint=c=>[Math.round((c>>11)*255/31),Math.round(((c>>5)&63)*255/63),Math.round((c&31)*255/31)];
// Do two outlines meet, or is a corner of one at most `gap` from the other?
function adjoin(p,q,gap) {
  const close=(rings,{x,y})=>{
    let inside=false;
    for(let i=1;i<rings.length;i++) {
      const a=rings[i-1],b=rings[i],dx=b.x-a.x,dy=b.y-a.y;
      if((a.y>y)!==(b.y>y)&&x<a.x+(y-a.y)*dx/dy)inside=!inside;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
      if(Math.hypot(a.x+t*dx-x,a.y+t*dy-y)<=gap)return true;
    }
    return inside;
  };
  const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const cross=(a,b,c,d)=>side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
  return p.some(v=>close(q,v))||q.some(v=>close(p,v))||
    p.some((v,i)=>i&&q.some((w,j)=>j&&cross(p[i-1],v,q[j-1],w)));
}
// Move every wall of a ring inwards by d, a sharp corner up to 2.6 times as far.
// All rings of the packer turn the same way.
function inset(ring,d) {
  const n=ring.length-1,normal=ring.slice(1).map((b,i)=>{
    const a=ring[i],l=Math.hypot(b.x-a.x,b.y-a.y)||1;
    return [(a.y-b.y)/l,(b.x-a.x)/l];
  });
  return ring.map(({x,y},i)=>{
    const [a,b]=normal[(i+n-1)%n],[u,v]=normal[i%n],k=d/Math.max(.3,1+a*u+b*v);
    return {x:x+(a+u)*k,y:y+(b+v)*k};
  });
}
// A tower is often several blocks: a shaft, and a crown that starts high
// above the ground. The crown can come first in the order. Give the blocks
// after n that carry block n, so that it does not hang in the air. Leave out
// those that an earlier crown already brought: where the near layer draws that
// crown, a later one on the same shaft waits for the shaft's own turn.
const raised=20,gap=4,slim=(a,b)=>a.box<.25*b.box;
function carriers(blocks,n,brought,near) {
  const found=[],open=[n];
  const take=j=>{if(j>n&&!brought.has(j)){brought.add(j);found.push(j);open.push(j);}};
  for(const i of open) {
    const b=blocks[i];
    if(b.base<raised)continue;
    const legs=[];
    let best=-1,fit=0,most=0;
    for(let j=0;j<blocks.length;j++) {
      const a=blocks[j];
      if(a.base>=b.base||a.height<b.base-gap)continue;
      const w=Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0),h=Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0);
      const thin=slim(a,b),over=w>0&&h>0?w*h:0;
      // The packer keeps a thin shaft up to 3 m outside the part it carries.
      const beside=thin&&a.x0>=b.x0-near&&a.x1<=b.x1+near&&a.y0>=b.y0-near&&a.y1<=b.y1+near;
      if(!beside&&(!over||over<.25*Math.min(a.box,b.box)))continue;
      if(thin||a.height<=b.height+gap)legs.push(j);
      // Not the one that covers most: a wide neighbour can cover a crown that
      // stands on something else. The outlines are rounded, so one that stays
      // just beside the crown will do where nothing meets it.
      let match=over/(a.box+b.box-over);
      if(match<=fit)continue;
      const meets=adjoin(a.ring,b.ring,thin?near:0);
      if(!meets)match*=.01;
      if(match>fit&&(meets||adjoin(a.ring,b.ring,near))){fit=match;most=over;best=j;}
    }
    take(best);
    // An arch stands on several legs. They can run up through it. The box of a
    // diagonal bridge covers a whole quarter: take only what meets its outline.
    if(most<.75*b.box)for(const j of legs){
      const a=blocks[j];
      if(j>n&&!brought.has(j)&&adjoin(a.ring,b.ring,slim(a,b)?near:0))take(j);
    }
  }
  return found;
}

export function skylineMesh({x,y,data,count},length=count) {
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
  const lon=(x+.5)*360/16384-180,span=pageSpan(lat)/8;
  const blocks=[],plans=[];
  let i=0,last=-1;
  for(let n=0;n<count;n++) {
    const corners=data.getUint8(i++),rank=data.getUint16(i,true);
    const height=data.getUint16(i+2,true)*.1,base=data.getUint16(i+4,true)*.1;
    i+=6;
    const wall=cells[data.getUint8(i++)],roof=cells[data.getUint8(i++)],seed=data.getUint8(i++);
    const col=tint(data.getUint16(i,true)),roofTint=tint(data.getUint16(i+2,true));
    i+=4;
    if(corners<3||corners>18||!wall||!roof||rank<=last||rank>=4096||height>1000||height<=base)
      throw Error('Bad skyline polygon');
    last=rank;
    const ring=[];
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,u=0,v=0;
    for(let j=0;j<corners;j++) {
      const dx=j?data.getInt8(i++):-128;
      if(dx===-128) {
        u=data.getInt16(i,true);v=data.getInt16(i+2,true);i+=4;
      } else {u+=dx;v+=data.getInt8(i++);}
      if(u< -1024||u>2048||v< -1024||v>2048)throw Error('Skyline vertex out of bounds');
      x0=Math.min(u,x0);y0=Math.min(v,y0);x1=Math.max(u,x1);y1=Math.max(v,y1);
      ring.push({x:u,y:v});
    }
    ring.push(ring[0]);
    blocks.push({rank,height,base,wall,roof,seed,col,roofTint,corners,ring,x0,y0,x1,y1,box:(x1-x0)*(y1-y0)});
  }
  if(i!==data.byteLength)throw Error('Trailing skyline polygon data');
  // A carrier takes the rank of its crown, and both are drawn as one. Its own
  // block can follow later, so keep the copy just inside to avoid flicker.
  const add=({height,base,wall,roof,seed,col,roofTint,corners,ring,x0,y0,x1,y1,box},rank,copy)=>{
    const cx=((x0+x1)/2048-.5)*span,cz=((y0+y1)/2048-.5)*span;
    const area=box*(span/1024)**2;
    const style=regionalSkyline({wall,side:wall,roof,tint:col,roofTint},lat,lon,{area,height,seed,cx,cz},named,mineral);
    if(copy) {
      ring=inset(ring,Math.min(.8*1024/span,.1*(x1-x0),.1*(y1-y0)));
      height-=Math.min(.3,(height-base)/2);
    }
    plans.push({rank,height,base,style,key:seed<<24,corners,cx,cz,area,rings:[ring],copy});
  };
  const brought=new Set();
  for(let n=0;n<length;n++) {
    add(blocks[n],blocks[n].rank,false);
    for(const j of carriers(blocks,n,brought,3*1024/span))add(blocks[j],blocks[n].rank,true);
  }
  const ranks=new Uint16Array(plans.length);
  const city=extrudeCity(algorithms,plans,null,{lat,x,y,size:512},span,1024,ranks);
  if(!city)return null;
  let n=0;
  for(let j=0;j<city.ends.length;j++) {
    const first=!n||ranks[n-1]!==ranks[j];
    if(first){city.anchors.copyWithin(3*n,3*j,3*j+2);ranks[n++]=ranks[j];}
    city.anchors[3*n-1]=city.anchors[3*j+2];
    city.ends[n-1]=city.ends[j];
  }
  city.ends=city.ends.slice(0,n);city.anchors=city.anchors.slice(0,3*n);
  city.ranks=ranks.slice(0,n);
  return city;
}

// A radial near layer may leave gaps in the rank prefix. Keep the exact
// skyline members in that prefix so a tower is never missing from both
// representations. Visit each compressed cell once without expanding its
// polygons or moving any additional bytes through the worker.
export function skylineRanks(cell) {
  if(cell.protectedRanks)return cell.protectedRanks;
  const {data,count}=cell,mask=new Uint8Array(4096/8);
  let offset=0,last=-1;
  for(let j=0;j<count;j++) {
    const n=data.getUint8(offset),rank=data.getUint16(offset+1,true);
    if(n<3||n>18||rank<=last||rank>=4096)throw Error('Bad skyline rank');
    mask[rank>>>3]|=1<<(rank&7);last=rank;
    offset+=18; // header and first absolute vertex
    for(let k=1;k<n;k++)offset+=data.getInt8(offset)===-128?5:2;
  }
  if(offset!==data.byteLength)throw Error('Trailing skyline cell data');
  return cell.protectedRanks=mask;
}

// Both meshes use the same source priority. Start this draw immediately
// after the last whole building already rendered in the detailed layer.
export function skylineStart(ranks,covered) {
  let a=0,b=ranks.length;
  while(a<b) {
    const mid=(a+b)>>1;
    if(ranks[mid]<covered)a=mid+1;else b=mid;
  }
  return a;
}

// Fill only surveyed residential streets for which the vector source has
// almost no house outlines. This runs inside the cover worker. Generated
// homes are scenery only and never enter the map, labels or flight model.
import { polygons } from './city-zones.js';
import { featureSeed } from './city-styles.js';
import { streetWidth } from './street-field.js';
import { waterWidth } from './city-water.js';

const N=768;
const house={building:'house'},flat={building:'house','roof:shape':'flat'};
const terrace={...flat,'roof:material':'gravel'};
const pale={...flat,'roof:material':'membrane'};
const residential=p=>p.class==='residential';
const other=p=>!residential(p)&&!['suburb','neighbourhood','quarter'].includes(p.class);
const all=()=>true;
const front=p=>p.class==='minor' && !p.brunnel && +p.layer!==1 && !+p.ramp &&
  p.access!=='private' && p.access!=='no' && p.subclass!=='pedestrian' && streetWidth(p)>0;

function streets(layer,span) {
  const result=[],ratio=span/layer.extent;
  let metres=0;
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i);
    if(f.type!==2 || !front(f.properties))continue;
    for(const line of f.loadGeometry())for(let j=1;j<line.length;j++) {
      const a=line[j-1],b=line[j];
      const dx=(b.x-a.x)*ratio,dz=(b.y-a.y)*ratio,length=Math.hypot(dx,dz);
      if(length<19)continue;
      result.push({x:a.x*ratio,z:a.y*ratio,dx:dx/length,dz:dz/length,length});
      metres+=length;
      if(result.length>12000)return null;
    }
  }
  return {result,metres};
}

// Every occupied mask cell represents its full area. Cover the line between
// samples, including both round ends, and protect polygon holes and banks.
// The accepted axis-aligned box encloses all four rotated roof corners.
function lots(layers,span,clearance=21) {
  const mask=new Uint8Array(N*N),grid=N/span;
  function block(a,b,c,d) {
    const l=Math.max(0,Math.floor(a)),r=Math.min(N,Math.floor(c)+1);
    if(l>=r)return;
    const t=Math.max(0,Math.floor(b)),end=Math.min(N,Math.floor(d)+1);
    for(let y=t;y<end;y++)mask.fill(0,y*N+l,y*N+r);
  }
  function stroke(line,k,r) {
    for(let j=1;j<line.length;j++) {
      const a=line[j-1],b=line[j],x=a.x*k,z=a.y*k;
      const ux=b.x*k-x,uz=b.y*k-z;
      const n=Math.min(3*N,Math.ceil(Math.max(Math.abs(ux),Math.abs(uz))))||1;
      for(let i=0;i<=n;i++) {
        const u=x+ux*i/n,v=z+uz*i/n;
        block(u-r,v-r,u+r,v+r);
      }
    }
  }
  const clear=(a,b)=>mask.fill(0,a,b);
  polygons(layers.landuse,residential,(a,b)=>mask.fill(1,a,b),null,N);
  polygons(layers.landuse,other,clear,null,N);
  // Protect even the thin parts that contain no mask cell centre.
  for(const layer of [layers.landuse,layers.landcover,layers.water,layers.waterway,layers.transportation]) {
    if(!layer)continue;
    if(layer!==layers.landuse)polygons(layer,all,clear,null,N);
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),p=f.properties;
      if(f.type<2||p.brunnel==='tunnel')continue;
      const width=layer===layers.transportation?streetWidth(p)||2:
        layer===layers.waterway?waterWidth(p):0;
      const radius=.51+grid*(1.2+width/2);
      for(const line of f.loadGeometry())stroke(line,N/layer.extent,radius);
    }
  }
  const outlines=layers.building,gap=clearance*grid;
  // Keep a wider buffer around real footprints, including ones owned by
  // the adjacent cell. Do not fill their courtyards or suburban gardens.
  for(let i=0;i<(outlines?.length||0);i++) {
    const f=outlines.feature(i),ratio=N/outlines.extent;
    if(f.type!==3)continue;
    for(const ring of f.loadGeometry()) {
      let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
      for(const p of ring) {
        a=Math.min(a,p.x);b=Math.min(b,p.y);c=Math.max(c,p.x);d=Math.max(d,p.y);
      }
      block(a*ratio-gap,b*ratio-gap,c*ratio+gap,d*ratio+gap);
    }
  }
  return (x,z,w,d)=>{
    const a=(x-w)*grid,b=(z-d)*grid,c=(x+w)*grid,e=(z+d)*grid;
    if(Math.min(a,b,N-c,N-e)<grid*5)return false;
    const x0=Math.floor(a),x1=Math.floor(c),z1=Math.floor(e);
    for(let y=Math.floor(b);y<=z1;y++)for(let u=x0;u<=x1;u++)if(!mask[y*N+u])return false;
    const pad=1.6*grid;
    block(a-pad,b-pad,c+pad,e+pad);
    return true;
  };
}

function dryRegion(job) {
  const lon=((job.x||0)+.5)*360/16384-180;
  return job.lat>=16 && job.lat<=34 && lon>-17 && lon<60;
}

// Surveyed suburbs also have vacant yards. Sample a short distance from
// actual exterior walls, using a different clearance from house infill.
// The occupancy mask includes roofs clipped into the tile from next door.
// It also keeps the whole crown away from roads, paths and water.
export function measuredGardens(plans,layers,span,job,extent,gardens) {
  if(!layers.landuse || !layers.transportation || !layers.building ||
     layers.aeroway?.length || !(span>300) || !(extent>0))return;
  const dry=dryRegion(job);
  const limit=job.cityProfile==='software'?120:job.size<=512||job.cityProfile==='low'?420:
    job.cityProfile==='medium'?960:2100;
  const half=span/2,k=span/extent;
  let vacant;
  for(const h of plans) {
    if(h.zone!=='residential'||h.base>0||h.height>18||h.area<42||h.area>520||h.inferred)continue;
    const hash=featureSeed(h.key,43497);
    if((hash&255)>(dry?87:234))continue;
    const ring=h.rings[0];
    let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
    for(const p of ring) {
      l=Math.min(l,p.x);r=Math.max(r,p.x);
      t=Math.min(t,p.y);b=Math.max(b,p.y);
    }
    const w=(r-l)*k*.5,d=(b-t)*k*.5;
    if(w>23||d>23)continue;
    vacant??=lots(layers,span,1.2);
    let remaining=dry||hash&256?1:2;
    for(let i=0;i<6;i++) {
      const seed=featureSeed(hash,i+137),side=((hash>>>12)+i)&3;
      const edge=4.4+((seed>>>10)&63)*.108;
      const u=(seed&511)/255.5-1;
      const x=h.cx+(side&1?(side===1?1:-1)*(w+edge):u*(w+3));
      const z=h.cz+(side&1?u*(d+3):(side===0?1:-1)*(d+edge));
      if(!vacant(x+half,z+half,2.4,2.4))continue;
      gardens.push({x,z,seed,dry});
      if(gardens.length>=limit)return;
      if(!--remaining)break;
    }
  }
}

// Reserve garden crowns last. Calling vacant during house placement would
// displace later footprints and give different street plans on low detail.
function plant(fill,count,scale,span,dry,vacant,gardens) {
  const half=span/2;
  for(let i=0;i<count;i++) {
    const {cx,cz,key,rings}=fill[i];
    const h=featureSeed(key,17291);
    if((h&255)>(dry?132:224))continue;
    const edge=rings[0],a=edge[0],b=edge[1],c=edge[edge.length-2];
    const dx=(b.x-a.x)*scale/2,dz=(b.y-a.y)*scale/2;
    const nx=(c.x-a.x)*scale/2,nz=(c.y-a.y)*scale/2;
    const w=Math.hypot(dx,dz),d=Math.hypot(nx,nz);
    let remaining=dry || (h&1536)!==0 ? 1 : 2;
    for(let j=0;j<4;j++) {
      const seed=featureSeed(h,109+j);
      const s=(h&256?1:-1)*(j%2?-1:1);
      const margin=s*(1+(5.9+((seed>>>8)&31)*.13)/d);
      const along=(((seed&255)/127.5)-1)*(1+(j<2?2:5)/w);
      const x=cx+nx*margin+dx*along,z=cz+nz*margin+dz*along;
      if(!vacant(x+half,z+half,2.5,2.5))continue;
      gardens.push({x,z,seed,dry});
      if(!--remaining)break;
    }
  }
}

export function addHouses(plans,layers,span,job,extent,gardens) {
  if(plans.length>180 || layers.aeroway?.length || !layers.transportation ||
     !layers.landuse || !(span>300) || !(extent>0))return 0;
  let homes=false;
  for(let i=0;i<layers.landuse.length && !homes;i++) {
    const f=layers.landuse.feature(i);
    homes=f.type===3 && residential(f.properties);
  }
  if(!homes)return 0;
  const roads=streets(layers.transportation,span);
  if(!roads||roads.metres<Math.max(170,plans.length*64))return 0;
  const vacant=lots(layers,span);
  const seed=featureSeed(job.x||0,job.y||0);
  const ratio=extent/span,fill=[];
  const warm=Math.abs(job.lat)<32;
  // Only a fallback for streets with missing outlines. Keep the texture
  // atlas shared with the original cities and vary the mix by region.
  const lon=((job.x||0)+.5)*360/16384-180;
  const dry=dryRegion(job);
  const clay=job.lat>=32 && job.lat<=45 && lon>-10 && lon<43;
  // Each block shares a setback and storey range. Local variations use
  // only world coordinates, independent of load order, weather and time.
  for(const {x,z,dx,dz,length} of roads.result) {
    const block=featureSeed(seed^Math.round(x+length*dx*.5),Math.round(z+length*dz*.5));
    const pitch=(dry?18:17)+((block>>>8)&7);
    const n=Math.max(1,Math.floor(length/pitch));
    const compact=(block>>>17)%5<(dry?3:1);
    const depth=(dry?5.7:4.2)+((block>>>22)&3)*.61;
    const setback=8.8+(compact?0:2)+.93*(block&3);
    for(let j=0;j<n;j++)for(const side of [-1,1]) {
      const u=x+dx*length*(j+.5)/n,v=z+dz*length*(j+.5)/n;
      const key=featureSeed(seed^Math.round(4*u),Math.round(4*v)^side);
      const variation=featureSeed(block,key);
      const w=Math.min(.42*pitch,(dry?5:3.9)+((key>>>4)&31)/10);
      const d=depth+((key>>>11)&31)/13;
      const offset=side*(setback+(key&7)*.42+d);
      const shift=((variation>>>12)&31)/10-1.55;
      const cx=u-dz*offset+dx*shift,cz=v+dx*offset+dz*shift;
      if(!vacant(cx,cz,Math.abs(dx)*w+Math.abs(dz)*d,Math.abs(dz)*w+Math.abs(dx)*d))continue;
      const at=(a,b)=>({x:(cx+a*dx-b*dz)*ratio,y:(cz+a*dz+b*dx)*ratio});
      const level=(variation>>>24)<(dry?243:clay?67:warm?145:25);
      const tags=level?(dry?(key%3?terrace:pale):flat):house;
      // Recess a corner on larger, level roof plans. Keep the entire
      // shape inside the tested box and preserve the winding of a quad.
      const wing=level && w*d>30 && (variation&3)<2;
      const ring=wing ? [at(-w,-d),at(w,-d),at(w,.1*d),at(.28*w,.1*d),at(.28*w,d),at(-w,d)] :
        [at(-w,-d),at(w,-d),at(w,d),at(-w,d)];
      ring.push(ring[0]);
      const floors=1+((block>>>4)%3===0||compact?1:0)+((key>>>18)%5===0?1:0);
      const height=floors*2.95+((key>>>16)&7)*.09+(tags===house?1.7:.5);
      fill.push({rings:[ring],tags,area:(wing?4-.72*.9:4)*w*d,corners:ring.length-1,cx:cx-span/2,cz:cz-span/2,
        key,zone:'residential',height,base:0,score:0,inferred:true});
    }
  }
  // Thin across the whole tile, with the same prefixes on slower devices.
  // All measured structures keep their original rank and vertex budget.
  const limit=job.cityProfile==='software'?240:job.size<=512||job.cityProfile==='low'?480:
    job.cityProfile==='medium'?960:1500;
  fill.sort((a,b)=>a.key-b.key);
  const count=Math.min(limit,fill.length);
  for(let i=0;i<count;i++)plans.push(fill[i]);
  if(gardens)plant(fill,count,1/ratio,span,dry,vacant,gardens);
  return count;
}

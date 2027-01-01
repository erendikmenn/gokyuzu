// A small CPU grid over this vector tile, used only by the worker. Scan
// even/odd spans so courtyards, islands and adjacent polygons keep their
// identities. No GPU readback or second network request for tree locations.
import { ramp, widths } from './bridge-widths.js';
import { waterRows, waterWidth } from './city-water.js';

const N=256;
const dry=()=>false;
const zones=['','residential','commercial','industrial','school','hospital','university','college','library','parking','railway','retail'];
const zoneId=new Map(zones.map((name,i)=>[name,i]));
export function polygons(layer,select,draw,banks,N=256) {
  if (!layer) return;
  const ratio=N/layer.extent;
  const rows=Array.from({length:N},()=>[]);
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i);
    if(f.type!==3&&(!banks||f.type!==2))continue;
    const value=select(f.properties);
    if(!value)continue;
    if(f.type===2){banks.stroke(f,ratio,value);continue;}
    banks?.polygon();
    let first=N,last=0;
    for(const ring of f.loadGeometry()) {
      for(let j=1;j<ring.length;j++) {
        let a=ring[j-1],b=ring[j];
        if(a.y===b.y)continue;
        if(a.y>b.y)[a,b]=[b,a];
        const start=Math.max(0,Math.ceil(a.y*ratio-.5)), end=Math.min(N,Math.ceil(b.y*ratio-.5));
        first=Math.min(first,start); last=Math.max(last,end);
        const slope=(b.x-a.x)/(b.y-a.y);
        banks?.edge(a.x*ratio,a.y*ratio,b.y*ratio,slope);
        for(let y=start;y<end;y++)rows[y].push(a.x*ratio+(y+.5-a.y*ratio)*slope);
      }
    }
    for(let y=first;y<last;y++) {
      const row=rows[y];
      if(!row.length)continue;
      row.sort((a,b)=>a-b);
      for(let j=1;j<row.length;j+=2) {
        const start=Math.max(0,Math.ceil(row[j-1]-.5)), end=Math.min(N,Math.ceil(row[j]-.5));
        if(end>start)draw(y*N+start,y*N+end,value);
      }
      row.length=0;
    }
  }
}

export function cityZones(layers,span) {
  const land=new Uint8Array(N*N), vegetation=new Uint8Array(N*N), roads=new Uint8Array(N*N);
  polygons(layers.landuse,t=>zoneId.get(t.class),(a,b,type)=>land.fill(type,a,b));
  polygons(layers.landcover,t=>t.class==='wood'?2:
    t.class==='grass'&&/^(park|garden|orchard)$/.test(t.subclass)?1:0,(a,b,type)=>vegetation.fill(type,a,b));
  // A large tree polygon often contains mapped scrub, scree and beach
  // patches. Honour those even if the wood feature is last in the tile.
  polygons(layers.landcover,t=>t.class==='grass'&&t.subclass==='scrub',(a,b)=>vegetation.fill(3,a,b));
  // Never infer forests from open lawns, airport grass or recreation pitches.
  const clear=(a,b)=>vegetation.fill(0,a,b);
  polygons(layers.landcover,t=>/^(rock|sand|ice|wetland|water)$/.test(t.class),clear);
  polygons(layers.landuse,t=>/^(pitch|railway|parking|airport)$/.test(t.class),clear);
  polygons(layers.aeroway,()=>1,clear);
  const banks=(layers.water?.length||layers.waterway?.length)?waterRows(N,span):null;
  polygons(layers.water,waterWidth,clear,banks);
  polygons(layers.waterway,waterWidth,clear,banks);
  const lines=layers.transportation,spans=[];
  if(lines) {
    const ratio=N/lines.extent;
    for(let i=0;i<lines.length;i++) {
      const f=lines.feature(i), p=f.properties;
      if(f.type!==2 || p.brunnel==='tunnel')continue;
      // A foot bridge often ends in a house, and its deck is light.
      const raised=p.brunnel==='bridge'&&p.class!=='path',width=+p.ramp===1?ramp:widths.get(p.class)||0,side=Math.max(5,width/2+1.5);
      const rank=/^(primary|secondary|tertiary|trunk|motorway)$/.test(p.class)?2:1;
      for(const line of f.loadGeometry())for(let j=1;j<line.length;j++) {
        const x=line[j-1].x*ratio,y=line[j-1].y*ratio;
        const dx=line[j].x*ratio-x,dy=line[j].y*ratio-y;
        if(raised)spans.push([line[j-1],line[j],lines.extent,side]);
        const count=Math.max(1,Math.min(3*N,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)))));
        for(let t=0;t<=count;t++) {
          const u=Math.floor(x+dx*t/count),v=Math.floor(y+dy*t/count);
          if(u<0||u>=N||v<0||v>=N)continue;
          const k=v*N+u;
          roads[k]=Math.max(roads[k],rank);
          vegetation[k]=0;
          if(rank===2) {
            if(u>0)vegetation[k-1]=0;
            if(u+1<N)vegetation[k+1]=0;
            if(v>0)vegetation[k-N]=0;
            if(v+1<N)vegetation[k+N]=0;
          }
        }
      }
    }
  }
  let platforms=null;
  const stop=(a,b)=>(platforms??=new Uint8Array(N*N)).fill(1,a,b);
  const platform=t=>t.subclass==='platform'&&t.brunnel!=='tunnel'&&!(t.layer<0);
  polygons(lines,t=>platform(t)?1:0,stop);
  // Many platforms are mapped as a line only.
  for(let i=0;i<(lines?.length||0);i++) {
    const f=lines.feature(i);
    if(f.type!==2||!platform(f.properties))continue;
    const ratio=N/lines.extent;
    for(const line of f.loadGeometry())for(let j=1;j<line.length;j++) {
      const a=line[j-1],dx=line[j].x-a.x,dy=line[j].y-a.y,count=Math.ceil(Math.hypot(dx,dy)*ratio*2)||1;
      for(let t=0;t<=count;t++) {
        const u=Math.floor((a.x+dx*t/count)*ratio),v=Math.floor((a.y+dy*t/count)*ratio);
        if(u>=0&&u<N&&v>=0&&v<N)stop(v*N+u,v*N+u+1);
      }
    }
  }
  const step=span/N;
  const index=(x,z)=>Math.floor(z/step+N/2)*N+Math.floor(x/step+N/2);
  return {
    clearBuilding(x0,z0,x1,z1,extent) {
      const start=Math.max(0,Math.floor(x0*N/extent)),end=Math.min(N,Math.ceil(x1*N/extent));
      if(end<=start)return;
      const first=Math.max(0,Math.floor(z0*N/extent)),last=Math.min(N,Math.ceil(z1*N/extent));
      for(let i=first;i<last;i++)vegetation.fill(0,i*N+start,i*N+end);
    },
    // Bridges and elevated roads: [from, to, extent of the layer, metres from
    // the middle to where a house may stand].
    spans,
    submerged:banks?.submerged??dry,
    platform(x,z) { return !!platforms?.[index(x,z)]; },
    landUse(x,z) { return zones[land[index(x,z)]]||''; },
    // The middle of a boulevard is farther from its fronts than that of a
    // lane, and its mapped pavement lies in between. wide: the reach for main
    // roads, which win over anything nearer.
    road(x,z,nx,nz,wide=0) {
      const near=Math.max(15,step*2);
      let lane=0;
      for(let d=step*.45;d<=Math.max(near,wide);d+=step*.65) {
        const u=x+nx*d,v=z+nz*d;
        if(Math.abs(u)>=span/2||Math.abs(v)>=span/2)break;
        const rank=roads[index(u,v)];
        if(rank===2||rank&&!wide)return rank;
        if(d<=near)lane=lane||rank;
      }
      return lane;
    },
    step,width:N,vegetation,
  };
}

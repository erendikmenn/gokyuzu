// A small CPU grid over this vector tile, used only by the worker. Scan
// even/odd spans so courtyards, islands and adjacent polygons keep their
// identities. No GPU readback or second network request for tree locations.
const N=256;
const zones=['','residential','commercial','industrial','school','hospital','university','college','library','parking','railway','retail'];
const zoneId=new Map(zones.map((name,i)=>[name,i]));
function polygons(layer,select,draw,banks) {
  if (!layer) return;
  const ratio=N/layer.extent;
  const rows=Array.from({length:N},()=>[]);
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i);
    if(f.type!==3)continue;
    const value=select(f.properties);
    if(!value)continue;
    let first=N,last=0;
    for(const ring of f.loadGeometry()) {
      for(let j=1;j<ring.length;j++) {
        let a=ring[j-1],b=ring[j];
        if(a.y===b.y)continue;
        if(a.y>b.y)[a,b]=[b,a];
        const start=Math.max(0,Math.ceil(a.y*ratio-.5)), end=Math.min(N,Math.ceil(b.y*ratio-.5));
        first=Math.min(first,start); last=Math.max(last,end);
        const slope=(b.x-a.x)/(b.y-a.y);
        if(banks) {
          // Only jittered tree roots need the actual contour. Keep row
          // references to each non-horizontal edge in this worker pass.
          const edge={feature:i,x:a.x*ratio,y:a.y*ratio,end:b.y*ratio,slope};
          const stop=Math.min(N,Math.ceil(edge.end));
          for(let y=Math.max(0,Math.floor(edge.y));y<stop;y++)(banks[y]??=[]).push(edge);
        }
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
  const banks=layers.water?.length&&layers.landcover?.length?[]:null;
  polygons(layers.water,()=>1,clear,banks);
  const lines=layers.transportation;
  if(lines) {
    const ratio=N/lines.extent;
    for(let i=0;i<lines.length;i++) {
      const f=lines.feature(i), p=f.properties;
      if(f.type!==2 || p.brunnel==='tunnel')continue;
      const rank=/^(primary|secondary|tertiary|trunk|motorway)$/.test(p.class)?2:1;
      for(const line of f.loadGeometry())for(let j=1;j<line.length;j++) {
        const x=line[j-1].x*ratio,y=line[j-1].y*ratio;
        const dx=line[j].x*ratio-x,dy=line[j].y*ratio-y;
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
  const step=span/N;
  const index=(x,z)=>Math.floor(z/step+N/2)*N+Math.floor(x/step+N/2);
  return {
    clearBuilding(x0,z0,x1,z1,extent) {
      const start=Math.max(0,Math.floor(x0*N/extent)),end=Math.min(N,Math.ceil(x1*N/extent));
      if(end<=start)return;
      const first=Math.max(0,Math.floor(z0*N/extent)),last=Math.min(N,Math.ceil(z1*N/extent));
      for(let i=first;i<last;i++)vegetation.fill(0,i*N+start,i*N+end);
    },
    // The grid already rejects full water cells. A shoreline can pass
    // between the dry centre and the actual root. Check that final point
    // per feature, preserving islands and unions of overlapping polygons.
    submerged(u,v) {
      const row=banks?.[Math.floor(v)];
      if(!row)return false;
      let inside=false,feature=-1;
      for(let k=0;k<row.length;k++) {
        const e=row[k];
        if(feature!==e.feature) {
          if(inside)return true;
          feature=e.feature;
        }
        if(v>=e.y&&v<e.end&&u<e.x+(v-e.y)*e.slope)inside=!inside;
      }
      return inside;
    },
    landUse(x,z) { return zones[land[index(x,z)]]||''; },
    road(x,z,nx,nz) {
      for(let d=step*.45;d<=Math.max(15,step*2);d+=step*.65) {
        const u=x+nx*d,v=z+nz*d;
        if(Math.abs(u)>=span/2||Math.abs(v)>=span/2)break;
        const rank=roads[index(u,v)];
        if(rank)return rank;
      }
      return 0;
    },
    step,width:N,vegetation,
  };
}

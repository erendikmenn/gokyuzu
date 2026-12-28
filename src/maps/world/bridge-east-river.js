// Identify the East River suspension spans from the z14 survey itself.
// OpenFreeMap / © OpenMapTiles / © OpenStreetMap contributors, ODbL 1.0.
// The building layer groups BOTH towers into a single feature per bridge.
// Treat each outline independently and reject incomplete or ambiguous pairs.
const sites=[
  {name:'Brooklyn Bridge',level:3,span:486,tower:83,stone:true,west:31,east:30},
  {name:'Manhattan Bridge',level:2,span:446,tower:102,stone:false,west:34,east:21},
];
function hasName(layer,name) {
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i);
    if(f.type===2 && f.properties.name===name)return true;
  }
  return false;
}

function towers(layer,span,axis,site) {
  const points=[];
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i),height=+f.properties.render_height;
    if(f.type!==3 || !(Math.abs(height-site.tower)<2))continue;
    for(const ring of f.loadGeometry()) {
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const p of ring) {
        left=Math.min(left,p.x);right=Math.max(right,p.x);
        top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
      }
      const x=((left+right)/layer.extent-1)*span/2,z=((top+bottom)/layer.extent-1)*span/2;
      const s=axis.along(x,z);
      if(s>0 && s<axis.length && Math.abs(axis.cross(x,z))<4)points.push({s,x,z,height});
    }
  }
  if(points.length!==2)return null;
  points.sort((a,b)=>a.s-b.s);
  const [a,b]=points;
  return Math.abs(b.s-a.s-site.span)<4?{a,b}:null;
}

function axisOf(r) {
  const p=r.points[0],q=r.points.at(-1);
  const [a,b]=p.x<q.x?[p,q]:[q,p];
  const length=Math.hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
  return {x:a.x,z:a.z,dx,dz,length,
    along:(x,z)=>(x-a.x)*dx+(z-a.z)*dz,
    cross:(x,z)=>(z-a.z)*dx-(x-a.x)*dz};
}

export function eastRiver(routes,job,span,layers) {
  // The two upper roads and the lower road continue into the adjacent
  // northern tile. Their z14 centre lines meet its southern boundary.
  if(job.x===4824&&job.y===6159&&hasName(layers.transportation_name,sites[1].name)) {
    for(const r of routes) {
      if(r.kind!=='road'||r.level<2)continue;
      for(const [edge,p] of [[r.start,r.points[0]],[r.end,r.points.at(-1)]]) {
        const lon=(job.x+.5+p.x/span)*360/16384-180;
        if(edge.seam&&p.z>0&&Math.abs(lon+73.99436)<.0002)edge.height=sites[1].west+(r.level===3?7.6:0);
      }
    }
  }
  if(job.x!==4824||job.y!==6160)return routes;
  for(const site of sites) {
    if(!hasName(layers.transportation_name,site.name))continue;
    for(const r of routes) {
      if(!r.wet||r.kind!=='road'||r.level!==site.level||r.length<1000||r.width<24||!r.outline)continue;
      const axis=axisOf(r),pair=towers(layers.building,span,axis,site);
      if(!pair)continue;
      r.suspension={...site,...pair,axis};
      // Both mapped road levels of Manhattan and the Brooklyn promenade
      // belong to the same structure. Keep the transverse FDR viaduct.
      routes=routes.filter(s=>{
        if(r===s||s.level<2||s.length<100)return true;
        return !s.points.every(p=>{
          const t=axis.along(p.x,p.z);
          return t>=-15 && t<=axis.length+55 && Math.abs(axis.cross(p.x,p.z))<r.width/2+5;
        });
      });
      for(const s of routes) {
        if(s===r||s.kind!=='road'||s.width<8)continue;
        for(const [edge,p] of [[s.start,s.points[0]],[s.end,s.points.at(-1)]]) {
          const d=axis.along(p.x,p.z);
          if(Math.abs(axis.cross(p.x,p.z))>r.width/2)continue;
          if(Math.abs(d)<2)edge.height=site.west;
          if(Math.abs(d-axis.length)<2)edge.height=site.east+(site.stone?0:7.6);
        }
      }
      break;
    }
  }
  return routes;
}

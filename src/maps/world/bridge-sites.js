// Ownership of crossings that already have a separate World model. Use the
// full Sydney approach length (its building exclusion covers only the arch).
// Pont d'Iéna is the IGN BD ORTHO / Licence Ouverte 2.0 layout in paris-park.
import { landmarkSites } from './game-landmark-sites.js';
import { offset } from './bridge-bend.js';

const rad=Math.PI/180;
const owned=[
  {lon:2.2920663,lat:48.8598642,bearing:134,ends:[-87,87],halfWidth:23},
  // The tram on the arches of Lapa and the ramp of the museum of Niterói.
  {lon:-43.179955,lat:-22.913027,bearing:15,ends:[-156,156],halfWidth:3},
  {lon:-43.125829,lat:-22.907547,bearing:0,ends:[-22,22],halfWidth:14},
  // The walkway between the Supertrees, which turns round two of them.
  {lon:103.8638,lat:1.28195,bearing:0,ends:[-60,60],halfWidth:50},
  ...landmarkSites.filter(s=>s.span && s.ends && s.halfWidth),
];

// Mate the surviving road to the actual end faces of harbour() without
// rebuilding any of the arch or its approaches. The older model turns
// less than the survey on the north shore. Blend back onto the unmodified
// way over its first 100 m only. Offset tracks by the same amount only
// if their measured centres lie on that slab.
function harbour({r,edge,start,limit,end},centre,site,x,z) {
  const cos=Math.cos(site.bearing*rad),sin=Math.sin(site.bearing*rad);
  const run=r.points,w=r.kind==='road'?site.halfWidth:r.width/2;
  const offset=(end.x-centre.x)*cos+(end.z-centre.z)*sin;
  if(Math.abs(offset)+w>site.halfWidth)return;
  const side=Math.sign(limit);
  const cross=offset+(limit< -314?-.00091*(limit+314)**2:0);
  const east=cross*cos-limit*sin,south=cross*sin+limit*cos;
  const dx=x+east-end.x,dz=z+south-end.z;
  if(Math.hypot(dx,dz)>50)return;
  // A tight first bend can fold the inside edge over the end face.
  while(run.length>2) {
    const i=start?1:run.length-2,p=run[i];
    if(Math.abs((p.z-z)*cos-(p.x-x)*sin-limit)>w)break;
    run.splice(i,1);
  }
  r.length=0;
  for(let j=0;j<run.length;j++) {
    const p=run[j];
    const t=Math.abs((p.z-z)*cos-(p.x-x)*sin-limit)/100;
    if(t<1) {
      const k=(1-t)**2*(1+2*t);
      run[j]={x:p.x+k*dx,z:p.z+k*dz};
    }
    if(j)r.length+=Math.hypot(run[j].x-run[j-1].x,run[j].z-run[j-1].z);
  }
  const sign=start?-side:side;
  edge.dock={lon:site.lon,lat:site.lat,east,south,nx:sign*cos,nz:sign*sin,w};
  edge.height=58.7-3.8*(limit/292)**2;
}

function remove(r,site,x,z,result,cuts) {
  const cos=Math.cos(site.bearing*rad),sin=Math.sin(site.bearing*rad);
  const [lo,hi]=site.ends;
  const along=p=>(p.z-z)*cos-(p.x-x)*sin;
  const near=p=>{
    const d=along(p),w=site.halfWidth+6;
    const cross=(p.x-x)*cos+(p.z-z)*sin;
    // The northern Harbour approach bends west. Include the OSM tracks
    // at its outer edge but never cut unrelated streets below the ends.
    const bend=site.bend?offset(site.bend,d):site.id==='sydney-harbour'&&d< -314?-.00148*(d+314)**2:0;
    return d>=lo&&d<=hi&&Math.abs(cross-bend)<w;
  };
  const points=r.points;
  // Transverse maintenance links can lie entirely on the existing bridge.
  if(points.every(near))return;
  if(!points.some((p,i)=>{
    if(!i)return false;
    const a=points[i-1],v=along(a),d=along(p)-v;
    if(Math.abs(d)<.53*Math.hypot(p.x-a.x,p.z-a.z))return false;
    const t=-v/d;
    return near(p)||near(a)||t>0 && t<1 && near({x:a.x+(p.x-a.x)*t,z:a.z+(p.z-a.z)*t});
  })) {
    result.push(r);return;
  }
  // Retain the surveyed approach outside either end, including a way
  // which crosses the entire landmark without an intermediate vertex.
  for(const side of [-1,1]) {
    const limit=side<0?lo:hi;
    let run=[];
    function finish() {
      if(!run.length)return;
      const start=run[0]===points[0]?r.start:{joint:r.level};
      const end=run.at(-1)===points.at(-1)?r.end:{joint:r.level};
      let length=0;
      for(let i=1;i<run.length;i++)length+=Math.hypot(run[i].x-run[i-1].x,run[i].z-run[i-1].z);
      if(length>5) {
        const link={...r,points:run,length,start,end};
        result.push(link);
        if(site.id==='sydney-harbour' && (r.kind==='rail'||r.kind==='road' && r.outline && r.width>35)) {
          if(start!==r.start)cuts.push({r:link,edge:start,start:true,limit,end:run[0]});
          if(end!==r.end)cuts.push({r:link,edge:end,start:false,limit,end:run.at(-1)});
        }
      }
      run=[];
    }
    for(let i=0;i<points.length;i++) {
      const p=points[i],d=along(p)-limit;
      if(i) {
        const a=points[i-1],prev=along(a)-limit;
        if((d*side>0)!==(prev*side>0)) {
          const t=prev/(prev-d);
          run.push({x:a.x+(p.x-a.x)*t,z:a.z+(p.z-a.z)*t});
          if(d*side<=0)finish();
        }
      }
      if(d*side>0)run.push(p);
    }
    finish();
  }
}

export function unclaimed(routes,job,span) {
  for(const site of owned) {
    const u=(180+site.lon)*16384/360-job.x-.5;
    if(Math.abs(u)>2)continue;
    const v=8192*(1-Math.asinh(Math.tan(site.lat*rad))/Math.PI)-job.y-.5;
    if(Math.abs(v)>2)continue;
    const result=[],cuts=[];
    for(const r of routes)remove(r,site,u*span,v*span,result,cuts);
    for(const cut of cuts) {
      const road=cuts.find(c=>c.r.kind==='road' && c.limit===cut.limit && c.r.level===cut.r.level);
      if(road)harbour(cut,road.end,site,u*span,v*span);
    }
    routes=result;
  }
  return routes;
}

// Ownership of crossings that already have a separate World model. Use the
// full Sydney approach length (its building exclusion covers only the arch).
// Pont d'Iéna is the IGN BD ORTHO / Licence Ouverte 2.0 layout in paris-park.
import { landmarkSites } from './game-landmark-sites.js';

const rad=Math.PI/180;
const owned=[
  {lon:2.2920663,lat:48.8598642,bearing:134,ends:[-87,87],halfWidth:23},
  ...landmarkSites.filter(s=>s.span && s.ends && s.halfWidth),
];

function remove(r,site,x,z,result) {
  const cos=Math.cos(site.bearing*rad),sin=Math.sin(site.bearing*rad);
  const [lo,hi]=site.ends;
  const along=p=>(p.z-z)*cos-(p.x-x)*sin;
  const near=p=>{
    const d=along(p),w=site.halfWidth+6;
    const cross=(p.x-x)*cos+(p.z-z)*sin;
    // The northern Harbour approach bends west. Include the OSM tracks
    // at its outer edge but never cut unrelated streets below the ends.
    const bend=site.id==='sydney-harbour'&&d< -314?-.00148*(d+314)**2:0;
    return d>=lo&&d<=hi&&Math.abs(cross-bend)<w;
  };
  const points=r.points;
  if(!points.some(near) && !points.some((p,i)=>{
    if(!i)return false;
    const a=points[i-1],v=along(a),d=along(p)-v;
    const t=-v/d;
    return t>0 && t<1 && near({x:a.x+(p.x-a.x)*t,z:a.z+(p.z-a.z)*t});
  })) {
    result.push(r);return;
  }
  // Retain the surveyed approach outside either end, including a way
  // which crosses the entire landmark without an intermediate vertex.
  for(const side of [-1,1]) {
    const limit=side<0?lo:hi;
    let run=[];
    function finish() {
      let length=0;
      for(let i=1;i<run.length;i++)length+=Math.hypot(run[i].x-run[i-1].x,run[i].z-run[i-1].z);
      if(length>5)result.push({...r,points:run,length,
        start:run[0]===points[0]?r.start:{joint:r.level},
        end:run.at(-1)===points.at(-1)?r.end:{joint:r.level}});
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
    const result=[];
    for(const r of routes)remove(r,site,u*span,v*span,result);
    routes=result;
  }
  return routes;
}

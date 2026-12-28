// Identify the East River suspension spans from the z14 survey itself.
// OpenFreeMap / © OpenMapTiles / © OpenStreetMap contributors, ODbL 1.0.
// The building layer groups BOTH towers into a single feature per bridge.
// Treat each outline independently and reject incomplete or ambiguous pairs.
import { classifyRings } from '@mapbox/vector-tile';
import { anchorage, anchorages } from './bridge-anchorages.js';

// East/west grades are visual estimates. The western lower road must
// clear the two retained warehouse roofs at the northern Manhattan cut.
const sites=[
  {name:'Brooklyn Bridge',level:3,span:486,tower:83,stone:true,west:31,east:30},
  {name:'Manhattan Bridge',level:2,span:446,tower:102,stone:false,west:31,east:21.3},
];
function hasName(layer,name,axis,span) {
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i);
    if(f.type!==2||f.properties.name!==name)continue;
    if(!axis)return true;
    for(const line of f.loadGeometry()) {
      let s,u;
      for(const p of line) {
        const x=(p.x/f.extent-.5)*span,z=(p.y/f.extent-.5)*span;
        const a=axis.along(x,z),b=axis.cross(x,z);
        if(s!==undefined && (a-axis.length/2)*(s-axis.length/2)<=0 && Math.max(Math.abs(u),Math.abs(b))<20)return true;
        s=a;u=b;
      }
    }
  }
  return false;
}

// The two upper ways meet the northern tile at different longitudinal
// positions. One also runs beyond the eastern end of the lower slab.
function upperRoads(routes,axis) {
  const lanes=[];
  for(const r of routes) {
    if(r.level!==3||r.kind!=='road'||r.width<8||r.width>14||r.points.length!==2)continue;
    const [p,q]=r.points;
    const [a,b]=p.x<q.x?[p,q]:[q,p];
    const s0=axis.along(a.x,a.z),s1=axis.along(b.x,b.z);
    const u0=axis.cross(a.x,a.z),u1=axis.cross(b.x,b.z);
    if(Math.abs(s0)>10||Math.abs(s1-axis.length)>55||u0*u1<50||Math.max(Math.abs(u0),Math.abs(u1))>16)continue;
    const lane={s0,s1,u0,u1,width:r.width};
    if(s1>axis.length+4) {
      const d=s1-axis.length,t=d/(s1-s0);
      const cut={x:b.x+(a.x-b.x)*t,z:b.z+(a.z-b.z)*t};
      lane.s1=axis.length;
      lane.u1=axis.cross(cut.x,cut.z);
      lane.tail={kind:'road',level:3,width:r.width,points:[cut,b],length:Math.hypot(b.x-cut.x,b.z-cut.z),
        start:{},end:b===p?r.start:r.end};
    }
    lanes.push(lane);
  }
  return lanes.length===2&&lanes[0].u0*lanes[1].u0<0?lanes:null;
}

function structures(layer,span) {
  const buildings=[];
  for(let i=0;i<layer?.length;i++) {
    const f=layer.feature(i),height=+f.properties.render_height;
    const tower=sites.some(s=>Math.abs(height-s.tower)<2);
    // All measured anchorages carry explicit masonry colours. Most of the
    // block's mid-rise buildings can be skipped before decoding any rings.
    if(f.type!==3 || !(tower||f.properties.colour && height>=10 && height<=34))continue;
    for(const rings of classifyRings(f.loadGeometry())) {
      const ring=rings[0];
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const p of ring) {
        left=Math.min(left,p.x);right=Math.max(right,p.x);
        top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
      }
      const x=((left+right)/layer.extent-1)*span/2,z=((top+bottom)/layer.extent-1)*span/2;
      if(tower||rings.length===1 && ring.length<=40)buildings.push({x,z,height,ring,scale:span/layer.extent});
    }
  }
  return buildings;
}

function towers(buildings,span,axis,site) {
  const points=[],blocks=[];
  for(const {x,z,height,ring,scale} of buildings) {
    const s=axis.along(x,z),d=Math.abs(axis.cross(x,z));
    if(Math.abs(height-site.tower)<2 && s>0 && s<axis.length && d<4)points.push({s,x,z,height});
    else if(height<=34 && d<25 && s>-100 && s<axis.length+100) {
      blocks.push(anchorage(ring,scale,span/2,axis,x,z,height));
    }
  }
  if(points.length!==2)return null;
  points.sort((a,b)=>a.s-b.s);
  const [a,b]=points;
  if(Math.abs(b.s-a.s-site.span)>=4)return null;
  return {a,b,blocks:anchorages(blocks,site,axis,a,b)};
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
  let buildings;
  for(const site of sites) {
    for(const r of routes) {
      if(!r.wet||r.kind!=='road'||r.level!==site.level||r.length<1000||r.width<24||!r.outline)continue;
      const axis=axisOf(r);
      if(!hasName(layers.transportation_name,site.name,axis,span))continue;
      buildings??=structures(layers.building,span);
      const pair=towers(buildings,span,axis,site);
      if(!pair)continue;
      const upper=site.stone?null:upperRoads(routes,axis);
      if(!site.stone&&!upper)continue;
      r.suspension={...site,...pair,axis,upper};
      // Both mapped road levels of Manhattan and the Brooklyn promenade
      // belong to the same structure. Keep the transverse FDR viaduct.
      routes=routes.filter(s=>{
        if(r===s||s.level<2||s.length<100)return true;
        return !s.points.every(p=>{
          const t=axis.along(p.x,p.z);
          return t>=-15 && t<=axis.length+55 && Math.abs(axis.cross(p.x,p.z))<r.width/2+5;
        });
      });
      if(upper)for(const lane of upper)if(lane.tail)routes.push(lane.tail);
      for(const s of routes) {
        if(s===r||s.kind!=='road'||s.width<8)continue;
        for(const [edge,p] of [[s.start,s.points[0]],[s.end,s.points.at(-1)]]) {
          const d=axis.along(p.x,p.z);
          if(Math.abs(axis.cross(p.x,p.z))>r.width/2)continue;
          if(Math.abs(d)<2)edge.height=site.west;
          else if(Math.abs(d-axis.length)<2)edge.height=site.east+(site.stone?0:7.6);
          else continue;
          if(!site.stone||s.length>100)continue;
          // The short Brooklyn connectors change layer over the shore
          // roads. Carry the grade through their next surveyed junction.
          const q=edge===s.start?s.points.at(-1):s.points[0];
          const y=edge.height-s.length*.048;
          for(const road of routes)if(road.kind==='road' && road.width>=8) {
            const line=road.points;
            if(Math.hypot(line[0].x-q.x,line[0].z-q.z)<.5)road.start.height=y;
            if(Math.hypot(line.at(-1).x-q.x,line.at(-1).z-q.z)<.5)road.end.height=y;
          }
        }
      }
      break;
    }
  }
  return routes;
}

// OSM transportation in the z14 cover worker. Geometry is in metres east
// and south of the tile centre, like city-geometry and the terrain shader.
// OpenFreeMap / © OpenMapTiles / © OpenStreetMap contributors, ODbL 1.0.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { bounds, corridors } from './bridge-corridors.js';
import { unclaimed } from './bridge-sites.js';
import { eastRiver } from './bridge-east-river.js';
import { quayLanding, seine } from './bridge-seine.js';
import { joinMouths } from './bridge-mouths.js';
import { supports } from './bridge-supports.js';
import { polygons } from './city-zones.js';

// A restricted upper-floor footway on an airport apron represents the
// boarding bridge. Its path must not grow a second concrete viaduct
// through the articulated sleeve, parked aircraft or servicing crew.
function onApron(air,extent) {
  const size=256,mask=new Uint8Array(size*size);
  polygons(air,p=>p.class==='apron',(a,b)=>mask.fill(1,a,b),null,size);
  return line=>line.some(p=>{
    const x=Math.floor(p.x*size/extent),z=Math.floor(p.y*size/extent);
    return x>=0&&x<size&&z>=0&&z<size&&mask[z*size+x];
  });
}

// Fallback widths include the edges of the slab. The transport class
// alone never indicates a crossing.
const widths=new Map(Object.entries({
  motorway:14, trunk:12, primary:11, secondary:9.5, tertiary:8, minor:7,
  busway:7, bus_guideway:5, raceway:9, service:4.8, track:3.8,
  rail:4.8, transit:4, path:2.7, bridge:8,
}));

function lengthOf(points) {
  let length=0;
  for(let i=1;i<points.length;i++)length+=Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z);
  return length;
}

// A grouped footway can walk out to a dead end and retrace the same
// deck. Split at the base of the overlap, retaining the spur only once.
// Require opposite directions and less than one metre of lateral error.
function addWay(ways,line,kind,width,level) {
  function emit(points) {
    const length=lengthOf(points);
    if(length>=2)ways.push({points,length,width,level,kind});
  }
  let run=[];
  for(const c of line) {
    if(run.length>1) {
      const a=run.at(-2),b=run.at(-1);
      const x=a.x-b.x,z=a.z-b.z,u=c.x-b.x,v=c.z-b.z,dot=x*u+z*v;
      if(dot>0 && Math.abs(x*v-z*u)<dot*.08) {
        const d=x*x+z*z,e=u*u+v*v;
        if((x*v-z*u)**2<Math.max(d,e)*Math.min(.81,(width*.24)**2)) {
          const base=d<=e?a:c;
          run.pop();
          if(base===c)run.push(c);
          emit(run);emit([base,b]);
          run=[base];
          if(base.x===c.x && base.z===c.z)continue;
        }
      }
    }
    run.push(c);
  }
  emit(run);
}

const kindOf=p=>p.class==='path'?'walk':p.class==='rail'||p.class==='transit'?'rail':'road';
const carriesTraffic=p=>widths.has(p.class) && p.subclass!=='platform' &&
  p.subclass!=='corridor' && p.subclass!=='stop_area';

// Bridge ways often stop at the quay or at the edge of an underpass.
// Carry a ramp along a confirmed continuation of the same mode only.
function traffic(routes,surface,step,half) {
  const candidates=new Map(),piers=supports(routes);
  let girder;
  const cell=(x,z)=>Math.floor(x/4)*2048+Math.floor(z/4);
  for(const r of routes) {
    if(r.seine?.steel)girder=r;
    const fixed=r.start.height!=null||r.end.height!=null;
    if((r.level!==1&&!fixed)||r.length<9||r.kind==='walk'&&(!r.wet||r.length<24))continue;
    const p=r.points;
    for(const [edge,a,b] of [[r.start,p[0],p[1]],[r.end,p.at(-1),p.at(-2)]]) {
      if(edge.seam||edge.joint||edge.height!=null)continue;
      const d=Math.hypot(b.x-a.x,b.z-a.z);
      const q={a,edge,dx:(a.x-b.x)/d,dz:(a.z-b.z)/d,kind:r.kind,limit:r.wet?14:24,fixed};
      for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++) {
        const key=cell(a.x,a.z)+2048*x+z;
        if(!candidates.has(key))candidates.set(key,[]);
        candidates.get(key).push(q);
      }
    }
  }
  if(!candidates.size&&!piers)return;
  function match(p,q,kind,width) {
    const x=p.x*step-half,z=p.y*step-half;
    const targets=candidates.get(cell(x,z));
    if(!targets)return;
    const dx=(q.x-p.x)*step,dz=(q.y-p.y)*step,d=Math.hypot(dx,dz);
    if(d<3)return;
    for(const target of targets) {
      const {a,edge}=target;
      if(target.kind!==kind || Math.hypot(a.x-x,a.z-z)>1.6)continue;
      const alignment=(dx*target.dx+dz*target.dz)/d;
      if(alignment<=(edge.alignment||.95))continue;
      const shared=d<48 && candidates.get(cell(x+dx,z+dz))?.some(t=>
        t!==target && t.kind===kind && Math.hypot(t.a.x-x-dx,t.a.z-z-dz)<1.6);
      const f=Math.min(shared?.5:1,target.limit/d);
      const u=x+dx*f,v=z+dz*f;
      if(Math.max(Math.abs(u),Math.abs(v))>=half)continue;
      edge.approach={x:u,z:v};edge.alignment=alignment;
      // Only the known split-level approaches narrow to the mapped
      // arterial. A single footway often represents a much wider quay.
      if(target.fixed)edge.approach.half=width/2;
    }
  }
  for(const f of surface) {
    const p=f.properties,kind=kindOf(p),width=widths.get(p.class);
    for(const line of f.loadGeometry())if(line.length>1) {
      if(candidates.size) {
        match(line[0],line[1],kind,width);
        match(line.at(-1),line.at(-2),kind,width);
      }
      if(piers)for(let i=1;i<line.length;i++) {
        const a=line[i-1],b=line[i];
        piers.segment(a.x*step-half,a.y*step-half,b.x*step-half,b.y*step-half,width,0);
      }
    }
  }
  piers?.resolve();
  if(girder)quayLanding(girder,surface,step,half,widths.get('minor'));
}

function local(line,step,half) {
  const points=[];
  for(const p of line) {
    const x=p.x*step-half,z=p.y*step-half;
    if(points.length && points.at(-1).x===x && points.at(-1).z===z)continue;
    points.push({x,z});
  }
  return points;
}

function waters(layers,span) {
  const shapes=[];
  for(const layer of [layers.water,layers.waterway]) {
    for(let i=0;i<layer?.length;i++) {
      const f=layer.feature(i),p=f.properties;
      if(f.type<2||p.brunnel==='tunnel'||+p.intermittent===1)continue;
      const rings=f.loadGeometry().map(r=>local(r,span/f.extent,span/2));
      shapes.push({rings,area:f.type===3,...bounds(rings.flat())});
    }
  }
  return shapes;
}

// Intersection catches even a single narrow waterway between samples.
// When a way is wholly inside an area, count all rings (islands too).
function crossesWater(points,shapes) {
  const box=bounds(points),{x,z}=points[0];
  for(const shape of shapes) {
    if(box.left>shape.right||box.right<shape.left||box.top>shape.bottom||box.bottom<shape.top)continue;
    let inside=false;
    for(const ring of shape.rings)for(let i=1;i<ring.length;i++) {
      const a=ring[i-1],b=ring[i],u=b.x-a.x,v=b.z-a.z;
      if(shape.area && (a.z>z)!==(b.z>z) && x<a.x+u*(z-a.z)/v)inside=!inside;
      if(Math.min(a.x,b.x)>box.right||Math.max(a.x,b.x)<box.left||
        Math.min(a.z,b.z)>box.bottom||Math.max(a.z,b.z)<box.top)continue;
      for(let j=1;j<points.length;j++) {
        const p=points[j-1],q=points[j],dx=q.x-p.x,dz=q.z-p.z;
        const det=dx*v-dz*u;
        if(!det)continue;
        const s=((a.x-p.x)*v-(a.z-p.z)*u)/det,t=((a.x-p.x)*dz-(a.z-p.z)*dx)/det;
        if(s>=0&&s<=1&&t>=0&&t<=1)return true;
      }
    }
    if(inside)return true;
  }
  return false;
}

// Only exactly two distinct, surveyed intersections can prove a fork.
// Width alone cannot distinguish a dual carriageway from a wider road.
function boundary(route,p,half) {
  const edge={seam:true};
  if(!route.sources)return edge;
  const vertical=Math.abs(p.x)>=half-1e-5;
  const u=vertical?'x':'z',v=vertical?'z':'x';
  let first,second;
  for(const line of route.sources)for(let i=1;i<line.length;i++) {
    const a=line[i-1],b=line[i],d=b[u]-a[u];
    if(!d)continue;
    const t=(p[u]-a[u])/d;
    if(t<0||t>1)continue;
    const q=a[v]+t*(b[v]-a[v]);
    if(Math.abs(q-p[v])>2*route.width||Math.abs(q)>half)continue;
    if(first==null)first=q;
    else if(Math.abs(q-first)>.75) {
      if(second==null)second=q;
      else if(Math.abs(q-second)>.75)return edge;
    }
  }
  if(second!=null)edge.fork=vertical?[p.x,first,p.x,second]:[first,p.z,second,p.z];
  return edge;
}

// MVT has a buffer on all four sides. Keep the intersections but assign
// lines *on* a boundary to the tile to its east / south. A winding line
// may enter several times. Never bridge the space between visits.
function clip(route,half,result) {
  const edge=p=>Math.max(Math.abs(p.x),Math.abs(p.z))>=half-1e-5;
  let run=[];
  function finish() {
    const length=lengthOf(run);
    if(length>.01) {
      const start=edge(run[0])?boundary(route,run[0],half):route.start;
      const end=edge(run.at(-1))?boundary(route,run.at(-1),half):route.end;
      result.push({...route,points:run,length,start,end});
    }
    run=[];
  }
  for(let i=1;i<route.points.length;i++) {
    const a=route.points[i-1], b=route.points[i];
    const dx=b.x-a.x,dz=b.z-a.z;
    let lo=0,hi=1;
    if(dx) {
      const u=(-half-a.x)/dx,v=(half-a.x)/dx;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    } else if(a.x< -half||a.x>=half)hi=0;
    if(dz) {
      const u=(-half-a.z)/dz,v=(half-a.z)/dz;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
    } else if(a.z< -half||a.z>=half)hi=0;
    if(lo>=hi) {
      if(run.length)finish();
      continue;
    }
    if(!run.length)run.push(lo?{x:a.x+dx*lo,z:a.z+dz*lo}:a);
    run.push(hi<1?{x:a.x+dx*hi,z:a.z+dz*hi}:b);
    if(hi<1)finish();
  }
  if(run.length)finish();
}

export function bridgePaths(bytes,job) {
  if(job.z!==14||!Number.isInteger(job.x)||!Number.isInteger(job.y)||
     job.x<0||job.x>=16384||job.y<0||job.y>=16384)return [];
  const {layers}=new VectorTile(new PbfReader(bytes));
  const layer=layers.transportation;
  if(!layer?.extent)return [];
  const span=40030228.88/16384/Math.cosh(Math.PI*(1-(job.y+.5)/8192));
  const half=span/2, step=span/layer.extent, routes=[],ways=[],outlines=[],surface=[],tunnels=[];
  let apron;
  for(let i=0;i<layer.length;i++) {
    const f=layer.feature(i),p=f.properties;
    // Keep the lazy feature, not a second set of decoded road coordinates.
    if(f.type===2&&!p.brunnel&&!+p.layer&&!p.indoor&&carriesTraffic(p))surface.push(f);
    if(f.type===2&&p.brunnel==='tunnel'&&!(+p.layer>0)&&!p.indoor&&kindOf(p)==='road'&&carriesTraffic(p))
      tunnels.push([f,+p.ramp===1?5.8:widths.get(p.class)]);
    if(p.brunnel!=='bridge'||+p.layer<0||+p.indoor===1||p.indoor==='yes')continue;
    const level=Math.min(8,Math.max(1,Math.round(+p.layer||1)));
    if(f.type===3 && p.class==='bridge') {
      for(const line of f.loadGeometry()) {
        const ring=local(line,step,half);
        outlines.push({level,ring,...bounds(ring)});
      }
    }
    if(f.type!==2||!carriesTraffic(p))continue;
    const kind=kindOf(p);
    const width=+p.ramp===1?5.8:p.subclass==='pedestrian'?5:widths.get(p.class);
    const boarding=layers.aeroway&&kind==='walk'&&p.subclass==='footway'&&
      (p.access==='no'||p.access==='private')&&+p.level>0;
    for(const line of f.loadGeometry()) {
      if(boarding&&(apron??=onApron(layers.aeroway,layer.extent))(line))continue;
      addWay(ways,local(line,step,half),kind,width,level);
    }
  }
  for(const r of corridors(ways,outlines))clip(r,half,routes);
  const open=unclaimed(routes,job,span);
  if(open.length) {
    const shapes=waters(layers,span);
    for(const r of open)r.wet=crossesWater(r.points,shapes);
  }
  seine(open,job,span,layers);
  const visible=eastRiver(open,job,span,layers);
  if(visible.length)traffic(visible,surface,step,half);
  if(visible.length)joinMouths(visible,tunnels,step,half);
  return visible;
}

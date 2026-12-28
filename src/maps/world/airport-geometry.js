// Same decoded OSM source as cover-worker. Keep the buffers out of the airfield
// scene: send clipped centre lines, apron rings and gate-side footprints in
// z14 tile-local units. No Three.js, DOM, texture or extra request here.
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

// Trim the vector tile margin. Without this, adjacent tiles double the lamps
// and fragments from the adjoining apron can flicker at the joins.
function clipLine(line, limit) {
  const paths = [];
  let current;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y;
    if (!(dx || dy)) continue;
    let lo = 0, hi = 1;
    for (const [v, d] of [[a.x, dx], [a.y, dy]]) {
      if (!d) { if (v < 0 || v >= limit) hi = -1; continue; }
      const u = -v / d, w = (limit - v) / d;
      lo = Math.max(lo, Math.min(u, w));
      hi = Math.min(hi, Math.max(u, w));
    }
    if (hi <= lo) { current = null; continue; }
    if (!current || lo > 0) {
      current = [a.x + lo * dx, a.y + lo * dy];
      paths.push(current);
    }
    current.push(a.x + hi * dx, a.y + hi * dy);
    if (hi < 1) current = null;
  }
  return paths;
}

function clipRing(points, limit) {
  for (const [key, value] of [['x', 0], ['y', 0], ['x', limit], ['y', limit]]) {
    if (!points.length) break;
    const out = [];
    let a = points.at(-1);
    const inside = p => value ? p[key] <= value : p[key] >= value;
    for (const b of points) {
      if (inside(a) !== inside(b)) {
        const t = (value - a[key]) / (b[key] - a[key]);
        out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
      if (inside(b)) out.push(b);
      a = b;
    }
    points = out;
  }
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], prev = points[i ? i-1 : points.length-1];
    if (p.x !== prev.x || p.y !== prev.y) result.push(p.x,p.y);
  }
  return result;
}

// A missing legend stays blank. Gate points locate the building, never
// the nose-wheel stop, and do not enter the game's stand allocator.
function reference(value) {
  const ref = String(value ?? '').trim();
  return /^[A-Z0-9][A-Z0-9 -]{0,8}$/i.test(ref) ? ref : '';
}

// An unnamed line can retrace a named taxiway backwards. Keep both
// records for the ground graph. Match every vertex before suppressing
// a copy in the paint and light passes; the same endpoints may branch.
function repeatedTaxi(lines,refs) {
  function same(a,b) {
    if (a.length!==b.length) return false;
    let direct=true, reverse=true;
    for (let i=0,j=b.length-2;i<a.length;i+=2,j-=2) {
      if (a[i]!==b[i] || a[i+1]!==b[i+1]) direct=false;
      if (a[i]!==b[j] || a[i+1]!==b[j+1]) reverse=false;
      if (!direct && !reverse) return false;
    }
    return true;
  }
  const midpoints=new Map(), omitted=[];
  for (const [i,p] of lines.entries()) {
    const key=(p[0]+p[p.length-2])*16384+p[1]+p[p.length-1];
    const group=midpoints.get(key);
    if (!group) { midpoints.set(key,[i]); continue; }
    const k=group.findIndex(j=>same(lines[j],p));
    if (k<0) group.push(i);
    else if (!refs[group[k]] && refs[i]) {
      omitted.push(group[k]);
      group[k]=i;
    } else omitted.push(i);
  }
  return omitted;
}

function touchesGate(ring, x, y, radius) {
  for (let j = 1; j < ring.length; j++) {
    const a = ring[j-1], b = ring[j], u = b.x-a.x, v = b.y-a.y;
    const t = Math.max(0, Math.min(1, ((x-a.x)*u+(y-a.y)*v)/(u*u+v*v || 1)));
    if ((x-a.x-u*t)**2+(y-a.y-v*t)**2 <= radius*radius) return true;
  }
  return false;
}

function inside(ring,x,y) {
  let hit = false;
  for (let i=1; i<ring.length; i++) {
    const a=ring[i-1], b=ring[i];
    if ((a.y>y)!==(b.y>y) && x<a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y)) hit=!hit;
  }
  return hit;
}

function inPolygon(rings,x,y) {
  if (!inside(rings[0],x,y)) return false;
  for (let i=1;i<rings.length;i++) if (inside(rings[i],x,y)) return false;
  return true;
}

// Some terminals are a parent outline (hidden in the generic 3D layer)
// plus the individual supports and floors. In this layer only take over a
// part when a selected concourse actually surrounds it, including recesses.
function encloses(parent,part) {
  if (parent.w>part.w+1 || parent.e<part.e-1 || parent.n>part.n+1 || parent.s<part.s-1) return false;
  const [outer] = parent.rings;
  return part.rings[0].every(({x,y})=>inPolygon(parent.rings,x,y) || touchesGate(outer,x,y,1));
}

const round=n=>Math.round(n*100)/100 || 0;

function hallFrame(rings,scale,extent,height) {
  if (rings.length!==1 || rings[0].length<5 || rings[0].length>21) return;
  const points=rings[0];
  let u=0,v=0,length=0,area=0;
  for(let i=1;i<points.length;i++) {
    const p=points[i-1],q=points[i], dx=q.x-p.x,dy=q.y-p.y;
    area+=p.x*q.y-p.y*q.x;
    if(dx*dx+dy*dy>length) {u=dx;v=dy;length=u*u+v*v;}
  }
  if(length<1)return;
  length=Math.sqrt(length);u/=length;v/=length;
  let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
  for(const {x,y} of points) {
    const ns=x*u+y*v,ew=y*u-x*v;
    a=Math.min(a,ns); b=Math.max(b,ns); c=Math.min(c,ew); d=Math.max(d,ew);
  }
  const width=(b-a)*scale,depth=(d-c)*scale;
  // Leave courtyards, irregular blocks and narrow slivers on their real footprint.
  if(width<4||depth<3||height<3||Math.abs(area)<1.84*(b-a)*(d-c))return;
  const x=((a+b)*u-(c+d)*v-extent)/2*scale, z=((a+b)*v+(c+d)*u-extent)/2*scale;
  return [round(x),round(z),round(Math.atan2(v,u)*180/Math.PI),round(width),round(depth)];
}

// No gate record is required for a plain, rectangular apron building.
// Keep the actual outline. Require it entirely inside airport land with
// one long face opening onto the same mapped apron at two depths.
function facesApron([x,z,yaw,w,d],ring,extent,scale,boundaries,pads,taxi) {
  if (w*d<750 || Math.min(w,d)<16 || Math.max(w,d)>6*Math.min(w,d)) return false;
  if (!boundaries.some(b=>ring.every(p=>inPolygon(b.rings,p.x*b.extent/extent,p.y*b.extent/extent)))) return false;
  const a=yaw*Math.PI/180, u=Math.cos(a), v=Math.sin(a);
  // A mapped line sometimes ends inside a hangar. Keep those shells in
  // the city layer. Check whole segments against the rotated footprint
  // plus the 13 m half-strip and a small margin for rounded corner coordinates.
  const unit=scale*extent/4096, right=w/2+13.2, back=d/2+13.2;
  for (const line of taxi) {
    let r,s;
    for (let j=0;j<line.length;j+=2) {
      const dx=(line[j]-2048)*unit-x, dz=(line[j+1]-2048)*unit-z;
      const p=dx*u+dz*v, q=dz*u-dx*v;
      if (j && Math.min(r,p)<right && Math.max(r,p)>-right &&
          Math.min(s,q)<back && Math.max(s,q)>-back &&
          Math.abs(r*q-s*p)<=right*Math.abs(s-q)+back*Math.abs(r-p)) return false;
      r=p;
      s=q;
    }
  }
  for (const [m,n] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    if ((m?d:w)<22) continue;
    for (const pad of pads) {
      const onPad=(f,s)=>{
        const dx=m?m*(w/2+s):f*w, dz=n?n*(d/2+s):f*d;
        const k=pad.extent/(scale*extent);
        return inPolygon(pad.rings,pad.extent/2+(x+dx*u-dz*v)*k,pad.extent/2+(z+dz*u+dx*v)*k);
      };
      if ([-.32,0,.32].every(f=>onPad(f,5) && onPad(f,13))) return true;
    }
  }
  return false;
}

// A concourse footprint can be an elevated walkway (VHHH B7). Never
// infer a tunnel from a lane ending in a hangar. Require a mapped high
// pedestrian bridge crossing a through lane *inside* the same shell.
function elevatedCrossing(hall,roads,taxi,unit,k) {
  if (!roads || !taxi.length || hall.measured<25 || hall.area>15000 ||
      Math.max(hall.e-hall.w,hall.s-hall.n)*unit<130) return;
  let budget=64000;
  for (let i=0;i<Math.min(roads.length,2048);i++) {
    const f=roads.feature(i), p=f.properties;
    if (f.type!==2 || p.class!=='path' || p.brunnel!=='bridge' || !(p.layer>0 && p.level>=4)) continue;
    const scale=4096/f.extent;
    for (const path of f.loadGeometry()) for (let j=1;j<path.length;j++) {
      const a=path[j-1], b=path[j], x=a.x*scale, y=a.y*scale;
      const dx=b.x*scale-x, dy=b.y*scale-y;
      if (Math.max(x,x+dx)*k<hall.w || Math.min(x,x+dx)*k>hall.e ||
          Math.max(y,y+dy)*k<hall.n || Math.min(y,y+dy)*k>hall.s) continue;
      for (const line of taxi) for (let n=2;n<line.length;n+=2) {
        if (--budget<0) return;
        const u=line[n-2], v=line[n-1], du=line[n]-u, dv=line[n+1]-v;
        const cross=dx*dv-dy*du;
        if (cross*cross<=.75*(dx*dx+dy*dy)*(du*du+dv*dv)) continue;
        const s=((u-x)*dv-(v-y)*du)/cross, t=((u-x)*dy-(v-y)*dx)/cross;
        if (s<0 || s>1 || Math.min(t,1-t)*Math.hypot(du,dv)*k*unit<14) continue;
        const cx=x+s*dx, cy=y+s*dy;
        if (inPolygon(hall.rings,cx*k,cy*k)) return [cx,cy,line[n],line[n+1]];
      }
    }
  }
}

// In OpenMapTiles a single "building" feature can contain an entire
// district of equal-height footprints. Evaluate the shells individually.
function airportHalls(layer, gates, boundaries, pads, taxi, lat, compact, roads) {
  const candidates = new Map(), extent = layer.extent;
  const scale = 40030228.88 * Math.cos(lat*Math.PI/180) / 16384 / extent;
  const k = extent/4096, near = 42/scale, core = 150/scale;
  let remaining = gates.length ? (compact ? 16000 : 36000) : (compact ? 6000 : 12000);
  for (let i = 0; i < layer.length && remaining > 0; i++) {
    const f = layer.feature(i), props = f.properties;
    if (f.type !== 3 || +props.render_min_height > 0) continue;
    for (const rings of classifyRings(f.loadGeometry(),16)) {
      const ring = rings[0];
      remaining -= ring.length;
      if (remaining < 0) break;
      if (ring.length > 900) continue;
      let w=Infinity, e=-Infinity, n=Infinity, s=-Infinity, twice=0;
      let prev = ring.at(-1);
      for (const p of ring) {
        w=Math.min(w,p.x); e=Math.max(e,p.x); n=Math.min(n,p.y); s=Math.max(s,p.y);
        twice += prev.x*p.y - prev.y*p.x;
        prev=p;
      }
      const area = Math.abs(twice)*.5*scale*scale;
      if (area < 280 || e <= 0 || s <= 0 || w >= extent || n >= extent) continue;
      const hidden = props.hide_3d === true;
      const cx = (w+e)/2, cy = (n+s)/2;
      const beside = (x,y,d) => x>=w-d && x<=e+d && y>=n-d && y<=s+d && touchesGate(ring,x,y,d);
      // A satellite terminal can have a central check-in hall set well
      // back from the gate ring (e.g. CDG T1). Require airport land, a
      // large outline and several gates before extending the search.
      let terminal=!hidden && gates.some(([x,y])=>beside(x*k,y*k,near));
      if (!terminal && area>=8000 && gates.length>=3 && boundaries.some(({rings,extent:lim})=>
          inPolygon(rings,cx*lim/extent,cy*lim/extent))) {
        let count=0;
        for (const [x,y] of gates) if (beside(x*k,y*k,hidden ? near : core) && ++count===3) break;
        terminal=count>=3;
      }
      if (!terminal && (hidden || !pads.length || !boundaries.length || area<750 ||
          Math.min(w,n,extent-e,extent-s)*scale<13.2)) continue;
      // The provider's one-storey default is common on long concourses.
      // Follow the footprint estimate used by tools/geo/world/airfield-plans.py.
      const measured = +(props.render_height || props.height) || 0;
      const h = measured > 0 && measured !== 5 ? Math.min(measured,105) : area > 18000 ? 20 : area > 2000 ? 13 : 7;
      const row = !hidden && hallFrame(rings,scale,extent,measured || h);
      if (!terminal && (!row || h<4 || h>30 || !facesApron(row,ring,extent,scale,boundaries,pads,taxi))) continue;
      const key = [w,n,e,s,twice].join(','), previous=candidates.get(key);
      if (previous && previous.measured >= measured) continue;
      const clipped = rings.map(r=>clipRing(r,extent));
      if (clipped[0].length < 6) continue;
      const shell = clipped.filter(r=>r.length>=6).map(r=>Float32Array.from(r,v=>v/k));
      candidates.set(key,{h,measured,terminal,area,rings,shell,w,e,n,s,cx:(cx-extent/2)*scale,cz:(cy-extent/2)*scale});
    }
  }
  const buildings = [], anchors = [], selected = [], covered = [], estimated = [], ribbed = [];
  let budget = compact ? 650 : 1500;
  const ordered=[...candidates.values()].sort((a,b)=>b.terminal-a.terminal || b.area-a.area);
  for (const b of ordered) {
    if (!b.terminal && ribbed.length>=(compact?8:16)) break;
    if (selected.some(p=>p.h>=b.h && encloses(p,b))) {
      covered.push(b.cx,b.cz);
      continue;
    }
    const n = b.shell.reduce((sum,r)=>sum+r.length/2,0);
    if (n > budget) continue;
    budget -= n;
    selected.push(b);
    if (!b.terminal) ribbed.push(buildings.length);
    buildings.push([b.h,...b.shell]);
    estimated.push(b.measured<=0 || b.measured===5);
    anchors.push(b.cx,b.cz);
  }
  const result={buildings, estimated, ribbed, anchors:new Float32Array(anchors), covered:new Float32Array(covered)};
  for (const [i,b] of selected.entries()) {
    if (!b.terminal) continue;
    const span=elevatedCrossing(b,roads,taxi,scale,k);
    if (span) (result.spans ??= {})[i]=span;
  }
  return result;
}

export function airportGeometry(bytes, { x, y, size, lat }) {
  const {layers} = new VectorTile(new PbfReader(bytes));
  const layer = layers.aeroway;
  if (!layer) return null;
  let budget = size <= 512 ? 1450 : 3600;
  const taxi = [], taxiRefs = [], apron = [], gates = [], areas = [], pads = [], surfaces = new Set();
  let mapped = false;
  for (let i = 0; i < Math.min(layer.length, 1200); i++) {
    const feature = layer.feature(i), kind = feature.properties.class;
    if (kind === 'aerodrome' || kind === 'gate') mapped = true;
    const extent = feature.extent;
    if (!extent) continue;
    if (kind === 'aerodrome' && feature.type === 3 && areas.length<8) areas.push(feature);
    if (kind === 'gate' && feature.type === 1 && gates.length < 256) {
      for (const [p] of feature.loadGeometry()) {
        if (p && p.x>=0 && p.y>=0 && p.x<extent && p.y<extent && gates.length < 256) {
          gates.push([p.x*4096/extent, p.y*4096/extent, reference(feature.properties.ref)]);
        }
      }
    }
    if (budget <= 0 || (kind !== 'taxiway' && kind !== 'apron' && kind !== 'taxilane')) continue;
    const pack = path => Float32Array.from(path, v => v * 4096 / extent);
    if (feature.type === 2 && kind !== 'apron') {
      for (const line of feature.loadGeometry()) {
        if (line.length > 4096) continue;
        for (const path of clipLine(line, extent)) {
          if (path.length / 2 > budget) break;
          taxi.push(pack(path));
          taxiRefs.push(reference(feature.properties.ref));
          budget -= path.length / 2;
        }
      }
    } else if (feature.type === 3) {
      for (const rings of classifyRings(feature.loadGeometry(), 32)) {
        const total = rings.reduce((n, r) => n + r.length, 0);
        if (total > budget || total > 1400) continue;
        const clipped = rings.map(r => clipRing(r, extent));
        if (clipped[0]?.length < 6) continue;
        // Some tiles contain both named and unnamed copies of an apron.
        // Compare every ring, including holes. Charge both to the original
        // budget so downstream taxi paths stay identical on small devices.
        const polygon = clipped.filter(p => p.length >= 6).map(pack);
        const key = polygon.join('|');
        if (!surfaces.has(key)) {
          surfaces.add(key);
          apron.push(polygon);
          if (kind==='apron') pads.push({rings,extent});
        }
        budget -= total;
      }
    }
  }
  if (!mapped && !taxi.length && !apron.length) return null;
  const plan = {tile:[x,y], taxi, taxiRefs, apron, gates};
  const omitTaxi=repeatedTaxi(taxi,taxiRefs);
  if (omitTaxi.length) plan.omitTaxi=omitTaxi;
  if ((gates.length || (areas.length && pads.length)) && layers.building?.extent) {
    const latitude = lat ?? Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
    const boundaries = [];
    if (gates.length>=3 || pads.length) for (const feature of areas) {
      for (const rings of classifyRings(feature.loadGeometry(),16)) {
        boundaries.push({rings,extent:feature.extent});
      }
    }
    Object.assign(plan,airportHalls(layers.building,gates,boundaries,pads,taxi,latitude,size<=512,layers.transportation));
  }
  return plan;
}

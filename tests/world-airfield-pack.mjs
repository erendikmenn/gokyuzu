// Rebuild with the staged OSM archive, without network access:
// node tests/world-airfield-pack.mjs > src/maps/world/world-airfield-plans.js
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { airfieldPlans } from '../data/world/airfield-plans.js';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { available, directory, tileOf, tiles } from './world-airfield-archive.mjs';

const round = v => Math.round(v*100)/100;

// A longer reported distance alone does not locate either end. Accept
// pavement outside the game thresholds only when the named, collinear
// ways split at BOTH of them, span the full axis without gaps and agree
// with the independently reported physical length.
function physicalEnds(r,grid,ways) {
  if (r.lengthSource!=='reported') return [];
  const [x,y]=grid.fwd(r.a.lon,r.a.lat), [u,v]=grid.fwd(r.b.lon,r.b.lat);
  const length=Math.hypot(u-x,v-y), dx=(u-x)/length,dy=(v-y)/length;
  if (r.lengthM-length<40) return [];
  const pieces=[];
  for (const {ref,points} of ways) {
    if (ref!==r.aIdent+'/'+r.bIdent && ref!==r.bIdent+'/'+r.aIdent) continue;
    const stations=points.map(([a,b])=>(a-x)*dx+(b-y)*dy);
    if (points.some(([a,b])=>Math.abs((a-x)*dy-(b-y)*dx)>5)) return [];
    pieces.push([Math.min(...stations),Math.max(...stations)]);
  }
  pieces.sort((a,b)=>a[0]-b[0]);
  if (!pieces.length) return [];
  const start=pieces[0][0];
  let end=start;
  for (const [a,b] of pieces) {
    if (a>end+1) return [];
    end=Math.max(end,b);
  }
  const split=s=>pieces.some(([a])=>Math.abs(a-s)<4) && pieces.some(([,b])=>Math.abs(b-s)<4);
  if (start>-25 || end<length+25 || Math.abs(end-start-r.lengthM)>10 ||
      !split(0) || !split(length)) return [];
  return [round(-start),round(end-length)];
}

function matchingReference(line, paths, legends) {
  // KJFK retains its original, simplified and sometimes reversed polylines.
  // Both ends must match a unique labelled source line to within one tile unit.
  const same = (a,i,b,j) => Math.abs(a.at(i)-b.at(j))<=1 && Math.abs(a.at(i+1)-b.at(j+1))<=1;
  const found = new Set();
  for (const [i,p] of paths.entries()) {
    if ((same(line,0,p,0) && same(line,-2,p,-2)) || (same(line,0,p,-2) && same(line,-2,p,0))) {
      found.add(legends[i]);
    }
  }
  return found.size===1 ? [...found][0] : '';
}

// The legacy extract dissolved and simplified each height separately.
// A pier cut by a tile edge can lose one collinear vertex in the process.
// Require *all* original points at both the default height and the same
// recorded height, including the point absent from the shorter ring.
function legacyRoofs(original) {
  const heights=new Map();
  const vertices=ring=>Array.from({length:ring.length/2},(_,i)=>ring[2*i]+','+ring[2*i+1]);
  const rings=original.map(([h,ring,...holes])=>{
    if (holes.length) return null;
    const points=vertices(ring);
    for (const p of points) heights.set(p,new Set());
    return {h,points};
  });
  const edges=a=>a.map((v,i)=>[v,a[(i+1)%a.length]].sort().join('/')).sort().join('|');
  return {
    inspect(layer,x,y) {
      for (let i=0;i<layer?.length;i++) {
        const f=layer.feature(i), {render_height:h,render_min_height:base}=f.properties;
        if (f.type!==3 || base>0 || !(h>0)) continue;
        const k=4096/f.extent;
        for (const ring of f.loadGeometry()) for (const p of ring) {
          heights.get((x+p.x*k)+','+(y+p.y*k))?.add(h);
        }
      }
    },
    duplicates() {
      const omit=[];
      for (const [i,r] of rings.entries()) {
        if (!r || ![7,13,20].includes(r.h) || !r.points.every(v=>heights.get(v).has(5)) ||
            r.points.every(v=>heights.get(v).has(r.h))) continue;
        const matches=rings.filter(q=>{
          if (!q || q.h===r.h || q.h===5 || q.points.length>r.points.length ||
              q.points.length<r.points.length-1 || !r.points.every(v=>heights.get(v).has(q.h))) return false;
          const vertices=new Set(q.points);
          return edges(r.points.filter(v=>vertices.has(v)))===edges(q.points);
        });
        if (matches.length===1) omit.push(i);
      }
      return omit;
    },
    apronWalls(plain,omit) {
      // The original airfield-plans.py simplified at 2.5 source units.
      // Check all retained corners in order and bound the skipped ones.
      function same(points,ring) {
        const source=vertices(ring), keep=new Set(points);
        if (points.length<3 || edges(source.filter(v=>keep.has(v)))!==edges(points)) return false;
        for (const [i,p] of source.entries()) {
          if (keep.has(p)) continue;
          let a=i,b=i;
          while (!keep.has(source[a])) a=(a+source.length-1)%source.length;
          while (!keep.has(source[b])) b=(b+1)%source.length;
          const u=ring[2*i]-ring[2*a],v=ring[2*i+1]-ring[2*a+1];
          const x=ring[2*b]-ring[2*a],y=ring[2*b+1]-ring[2*a+1];
          const t=Math.max(0,Math.min(1,(u*x+v*y)/(x*x+y*y || 1)));
          if (Math.hypot(u-t*x,v-t*y)>2.5) return false;
        }
        return true;
      }
      const retained=rings.filter((_,i)=>!omit.includes(i));
      return retained.flatMap((r,i)=>r && plain.some(([h,ring,...holes])=>
        !holes.length && h===r.h && same(r.points,ring)) ? [i] : []);
    },
  };
}

// A roof split by the z14 grid shares its larger outline's height
// estimate. Require a complete reversed edge and both adjoining walls
// to line up to within one source unit. No steps between measured floors
// are removed. City ownership stays with the individual source tiles.
function stitchRoofs(buildings, estimated) {
  function* seams(ring) {
    for (let i=0;i<ring.length;i+=2) {
      const [x,y,u,v]=ring.slice(i,i+4).concat(ring.slice(0,2));
      if (!(x===u && x%4096===0 || y===v && y%4096===0) || Math.hypot(u-x,v-y)<8) continue;
      const rest=ring.slice(i+2).concat(ring.slice(0,i)).slice(2);
      yield {x,y,u,v,rest};
    }
  }
  function aligned(a,b) {
    if (Math.hypot(a.x-b.u,a.y-b.v)>1) return false;
    const x=a.rest.at(-2), y=a.rest.at(-1), dx=b.rest[0]-x, dy=b.rest[1]-y;
    const length=Math.hypot(dx,dy);
    const fits=(u,v)=>Math.abs((u-x)*dy-(v-y)*dx)<=length &&
      (u-x)*dx+(v-y)*dy>0 && (u-b.rest[0])*dx+(v-b.rest[1])*dy<0;
    return fits(a.x,a.y) && fits(b.u,b.v);
  }
  // Recheck a joined polygon: a single concourse can have two wings
  // across the same seam, or extend into a third tile.
  outer: for (;;) {
    const edges=[];
    for (const [i,[h,ring,...holes]] of buildings.entries()) {
      for (const a of seams(ring)) {
        for (const {j,b} of edges) {
          if (i===j || estimated[i]!==estimated[j] || !estimated[i] && h!==buildings[j][0]) continue;
          if (!aligned(a,b) || !aligned(b,a)) continue;
          buildings[j]=[Math.max(h,buildings[j][0]),b.rest.concat(a.rest),...buildings[j].slice(2),...holes];
          buildings.splice(i,1);
          estimated.splice(i,1);
          continue outer;
        }
        edges.push({j:i,b:a});
      }
    }
    return;
  }
}

export async function extract(id) {
  const field = await directory.get(id), tile = tileOf(field).map(Math.floor);
  const taxi=[], taxiRefs=[], omitTaxi=[], apron=[], buildings=[], plain=[], estimated=[], gates=[], centers=[];
  const grid=freeGrid(field), ways=[];
  const legacy=id==='KJFK' ? legacyRoofs(airfieldPlans.KJFK.buildings) : null;
  for (const t of tiles(field)) {
    const bytes=gunzipSync(t.bytes);
    const {aeroway:layer,building}=new VectorTile(new PbfReader(bytes)).layers;
    for (let i=0;i<layer?.length;i++) {
      const f=layer.feature(i), {ref}=f.properties;
      if (f.type!==2 || f.properties.class!=='runway' || !ref) continue;
      for (const line of f.loadGeometry()) {
        const points=line.map(p=>grid.fwd((t.x+p.x/f.extent)*360/16384-180,
          Math.atan(Math.sinh(Math.PI*(1-(t.y+p.y/f.extent)/8192)))*180/Math.PI));
        ways.push({ref,points});
      }
    }
    const plan = airportGeometry(bytes,{...t,size:768});
    if (!plan) continue;
    const x=(t.x-tile[0])*4096, y=(t.y-tile[1])*4096;
    legacy?.inspect(building,x,y);
    const pack = r => Array.from(r,(v,i)=>round(v+(i%2?y:x)));
    for (const i of plan.omitTaxi || []) omitTaxi.push(taxi.length+i);
    // Keep the exact Float32 seam points consumed by ground routes.
    // Translation by whole tiles is lossless in a JS number.
    for (const p of plan.taxi) taxi.push(Array.from(p,(v,i)=>v+(i%2?y:x)));
    taxiRefs.push(...plan.taxiRefs);
    apron.push(...plan.apron.map(rings=>rings.map(pack)));
    gates.push(...plan.gates.map(([u,v,ref])=>[x+u,y+v,ref]));
    const unit=40030228.88*Math.cos(t.lat*Math.PI/180)/16384/4096;
    for (const [i,[h,...rings]] of (plan.buildings||[]).entries()) {
      const shell=[h,...rings.map(pack)];
      if (plan.ribbed.includes(i)) plain.push(shell);
      else {
        buildings.push(shell);
        estimated.push(plan.estimated[i]);
      }
    }
    for (const coords of [plan.anchors,plan.covered]) {
      for (let i=0; i<coords?.length; i+=2) {
        const u = Math.round(coords[i]/unit*2)/2+2048;
        const v = Math.round(coords[i+1]/unit*2)/2+2048;
        if (u>=0 && v>=0 && u<4096 && v<4096) centers.push([x+u,y+v]);
      }
    }
  }
  if (id === 'KJFK') {
    const original = airfieldPlans.KJFK;
    if (String(original.tile)!==String(tile)) throw Error('KJFK chart origin changed');
    const omitRoofs=legacy.duplicates();
    return {taxiRefs:original.taxi.map(line=>matchingReference(line,taxi,taxiRefs)), gates,
      omitRoofs, ribbed:legacy.apronWalls(plain,omitRoofs)};
  }
  if (!buildings.length || !apron.length || !taxi.length) throw Error('Missing airport '+id);
  stitchRoofs(buildings,estimated);
  const threshold = p => tileOf(p).map((v,i)=>round((v-tile[i])*4096));
  const axes = field.runways.filter(r=>r.geometry==='precise' && r.lengthM>=1800)
    .map(r=>[...threshold(r.a),...threshold(r.b),...physicalEnds(r,grid,ways)]);
  const plan={tile,axes,taxi,taxiRefs,apron,buildings,centers,gates};
  if (plain.length) {
    plan.ribbed=plain.map((_,i)=>buildings.length+i);
    buildings.push(...plain);
  }
  if (omitTaxi.length) plan.omitTaxi=omitTaxi;
  return plan;
}

// Store the first coordinate pair and then relative x/y pairs. Taxi
// intersections retain the worker's binary fractions. All other rings
// have already been rounded to hundredths of a tile unit.
function encode(plan) {
  if (!plan.taxi) return;
  function path(line,exact=false) {
    for (let i=line.length-1;i>=2;i--) {
      const delta=line[i]-line[i-2];
      line[i]=exact ? delta : round(delta);
    }
  }
  for (const line of plan.taxi) path(line,true);
  for (const rings of plan.apron) for (const line of rings) path(line);
  for (const [, ...rings] of plan.buildings) for (const line of rings) path(line);
}

// Emitted into the game module. JSON.parse creates just the requested
// field and the reconstruction happens in place before projection.
function unpack(data) {
  const plan=JSON.parse(data);
  if (!plan.taxi) return plan;
  function path(line,exact=false) {
    for (let i=2;i<line.length;i++) {
      const n=line[i]+line[i-2];
      line[i]=exact ? n : Math.round(n*100)/100;
    }
  }
  for (const line of plan.taxi) path(line,true);
  for (const rings of plan.apron) for (const line of rings) path(line);
  for (const b of plan.buildings) for (let i=1;i<b.length;i++) path(b[i]);
  return plan;
}

export async function source() {
  if (!available) throw Error('The local z14 archive is required');
  // Recorded World stops outside the SF/TR packages, plus Guarulhos.
  const fields = ['SBGR','EGLL','LFPG','KJFK','LFPO','OMDB','RJTT','YSSY'];
  const lines = [
    '// OpenFreeMap · OpenMapTiles · © OpenStreetMap contributors · ODbL 1.0. See NOTICE.',
    '// Generated by tests/world-airfield-pack.mjs from the staged z14 cover tiles.',
    '// Units are 1/4096 tile, Y south. Only allocate a requested field. KJFK adds',
    '// signs, matches apron walls and omits duplicate roofs. Gate points are never aircraft positions.',
    '// Axes optionally append verified pre-threshold pavement lengths in metres.',
    '// Each taxi path and polygon ring starts at x,y followed by successive dx,dy pairs.',
    'export function worldAirfieldPlan(code) {',
    '  switch (code) {',
    ...fields.map(code=>"    case '"+code+"': return "+code+"();"),
    '    default: return null;',
    '  }',
    '}',
    '',
    unpack.toString(),
  ];
  for (const code of fields) {
    const plan = await extract(code);
    const absolute=JSON.stringify(plan), rows=[];
    encode(plan);
    for (const [k,v] of Object.entries(plan)) {
      if (k==='tile') rows.push('    "tile": '+JSON.stringify(v));
      else {
        const items=[];
        const n = k==='taxiRefs' ? 20 : k==='centers' || k==='gates' ? 6 : 1;
        for (let i=0;i<v.length;i+=n) items.push('      '+v.slice(i,i+n).map(a=>JSON.stringify(a)).join(','));
        rows.push('    "'+k+'": [\n'+items.join(',\n')+'\n    ]');
      }
    }
    const data='{\n'+rows.join(',\n')+'\n  }';
    if (/[`$\\]/.test(data) || JSON.stringify(unpack(data))!==absolute) throw Error('Invalid survey encoding '+code);
    lines.push('',"function "+code+"() {",'  return unpack(`'+data+'`);','}');
  }
  lines.push('');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) process.stdout.write(await source());

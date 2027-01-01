// Static in the flight model's x/z frame. Mesh positions use doubles and
// vertex buffers stay local even at the far end of an intercontinental leg.
import * as THREE from 'three';
import { drain } from '../../core/slices.js';
import { airfieldPlans } from '../../../data/world/airfield-plans.js';
import { worldAirfieldPlan } from './world-airfield-plans.js';
import { apronSpill, fieldFixtures, papiProgram, runwayLights, standLighting, standPrograms, taxiLights } from './world-airfield-lights.js';
import { airportSignMaterial } from '../../world-sf/airports_signs.js';
import { faceUp, taxiMarkingSteps, taxiPaintMaterial, taxiSpace } from './world-airfield-taxi.js';
import { stockPaving } from './world-airfield-stock.js';
import { fieldNight, fieldReceiver } from '../../world-sf/airfield-night.js';
import { rampReceiver } from '../../world-sf/airfield-ramp.js';
import { clipTaxi, taxiJoins } from './taxi-joins.js';
import { cutTaxiEdge, taxiRibbons, taxiFillets } from './taxi-ribbons.js';
import { taxiSigns } from './world-airfield-signs.js';
import { roofFrame, terminalMaterial } from './world-airfield-terminal.js';
import { frameProgram, terminalFronts } from './world-airfield-fronts.js';
import { regionalApproach } from './regional-approach.js';
import { ownStrips, surveyOwner } from './world-airfield-ownership.js';
import { cityConflicts, clearStand, inside, protectedAreas, rectangle } from './world-airfield-clearance.js';
import { surfaceFrame } from './surface-frame.js';
import { pierSix, pierSixMesh, pierSixKey } from './gatwick-pier.js';
import { coverPlan } from './cover.js';
import { stripFrame, uniqueStrips, worldRunway, runwayPrograms, taxiShoulder, taxiBorder } from './world-airfield-runway.js';
import { standLead, standSpine, streamedLead } from '../../ground/stand-lead.js';
import { taxiStrips } from '../../ground/runways.js';
import { apronLink } from '../../ground/tow-path.js';
import { worldGate } from './game-gate.js';
import { gateSignSteps, installGateSign } from './game-gate-sign.js';
import { rampPrograms } from '../../ground/ramp-programs.js';
import { gateBridge } from '../../ground/gate-bridge.js';
import { grainMap } from './airfield-material.js';

// The 128² RG aggregate contains noise only. Keep a deterministic CPU
// source across nearby mounts. Each field owns a separate texture handle
// so leaving one chart never disposes another chart's roughness map.
let aggregate;
function runwayGrain() {
  aggregate ??= grainMap({field:{id:'world',streamed:true},ends:[{}],length:128});
  return aggregate.clone();
}

// Unassigned stops with the standard 132 m link use identical pad and
// lead-in canvases. WebGLTextures counts references per Source. Give each
// field its own disposable handles, without retaining a departed canvas.
// Never share the ICAO board or any numbered, mapped stand's markings.
let parking;
function shareParkingPaint(strip,gate) {
  if (gate.mapped || !gate.link || typeof WeakRef!=='function') return;
  const pad=strip.getObjectByName('gate-underlay')?.material.map;
  const ink=strip.getObjectByName('gate-lead-in')?.material.map;
  if (!pad || !ink) return;
  const base=parking?.pad.deref(), guide=parking?.ink.deref();
  if (base && guide && parking.label===gate.label) {
    pad.source=base;
    ink.source=guide;
  } else {
    parking={label:gate.label,pad:new WeakRef(pad.source),ink:new WeakRef(ink.source)};
  }
}

function projectTile(utm, tx, ty) {
  const lon = tx*360/16384-180;
  const lat = Math.atan(Math.sinh(Math.PI*(1-ty/8192)))*180/Math.PI;
  return utm.fwd(lon,lat);
}

function residentPlan(icao, utm, frames) {
  if (!utm?.fwd) return null;
  const extra = worldAirfieldPlan(icao);
  if (Object.hasOwn(airfieldPlans,icao)) {
    const original=airfieldPlans[icao];
    if (!extra) return original;
    const buildings=original.buildings.filter((_,i)=>!extra.omitRoofs.includes(i));
    return {...original,...extra,buildings};
  }
  if (!extra) return null;
  // A reused ident or another survey must not flatten a distant city.
  // Check both ends of a measured strip, independently of runway order.
  const [tx,ty] = extra.tile;
  let found=false;
  for (const [u,v,r,s,before,after] of extra.axes) {
    const [x,n] = projectTile(utm,tx+u/4096,ty+v/4096);
    const [y,m] = projectTile(utm,tx+r/4096,ty+s/4096);
    const gap = (a,b) => Math.max(Math.hypot(a.x-x,a.z+n),Math.hypot(b.x-y,b.z+m));
    for (const frame of frames) {
      const [a,b]=frame.ends, fwd=gap(a,b), rev=gap(b,a);
      if (Math.min(fwd,rev)<80) found=true;
      // Use a tighter match for displaced thresholds. Neither the
      // directed landing axis nor the planner's strip test changes.
      if (before && after && !frame.soft && Math.min(fwd,rev)<4) {
        frame.start=-(fwd<rev?before:after);
        frame.finish=frame.length+(fwd<rev?after:before);
      }
    }
  }
  return found ? extra : null;
}

// Match gameCity's tangent plane and Float32 local anchors. Merely testing
// a projected polygon centre is metres off on a long route, and excludes
// the wrong city shell when a concourse straddles a z14 seam.
const anchorKey = (x,z) => Math.round(x)*67108864 + Math.round(z);
function cityKeys(utm,tx,ty) {
  const lat = Math.atan(Math.sinh(Math.PI*(1-(ty+.5)/8192)))*180/Math.PI;
  const lon = (tx+.5)*360/16384-180, [x,n] = utm.fwd(lon,lat);
  const [a,b,k,d] = surfaceFrame(utm,lon,lat);
  const unit = 40030228.88*Math.cos(lat*Math.PI/180)/16384/4096;
  return {unit,x,z:-n,a,b,k,d,key:(u,v)=>anchorKey(x+a*u+k*v,-n+b*u+d*v)};
}

function residentOwners(plan,utm) {
  const owners = new Set(), tiles = new Map();
  for (const center of plan.centers || []) {
    if (!center) continue;
    const [x,y] = center, i = Math.floor(x/4096), j = Math.floor(y/4096);
    const key = i+','+j;
    if (!tiles.has(key)) tiles.set(key,cityKeys(utm,plan.tile[0]+i,plan.tile[1]+j));
    const grid = tiles.get(key);
    owners.add(grid.key(Math.fround((x-i*4096-2048)*grid.unit),Math.fround((y-j*4096-2048)*grid.unit)));
  }
  return owners;
}

// The 57 m verge is opaque to 26.79 m. Even 11.5 m of Douglas–Peucker
// error covers the 13 m half-lane plus a 2.29 m margin. Every point
// stays in the driving, contact, pavement and marking geometry.
function marginPath(points) {
  if (points.length<3) return points;
  const path=[points[0]];
  let end=points.length-1;
  const stack=[];
  for (let start=0;start<points.length-1;) {
    const a=points[start],b=points[end],dx=b.x-a.x,dy=b.y-a.y;
    const d2=dx*dx+dy*dy || 1;
    let error=11.5*11.5, cut=0;
    for(let i=start+1;i<end;i++) {
      const x=points[i].x-a.x, y=points[i].y-a.y;
      const t=Math.max(0,Math.min(1,(dx*x+dy*y)/d2));
      const e=(x-t*dx)**2+(y-t*dy)**2;
      if(e>error) {error=e;cut=i;}
    }
    if(cut) {stack.push(end);end=cut;}
    else {path.push(b);start=end;end=stack.pop();}
  }
  return path;
}

// One batch for roofs and walls, one each for paving, apron and margins.
// Metre coordinates keep panels, concrete and lane markings at the same
// scale even on a 400 m concourse.
function batch(capacity=0) {
  const faces=[],walls=[];
  let count=0, vertices=new Float32Array(capacity*3), layers=new Float32Array(capacity*3), uv;
  // A hub can have thousands of wall and taxi vertices. Fill its final
  // attributes directly. Only split stands and small ancillary patches
  // need to grow. Never keep an oversized buffer for a clipped tile.
  function reserve(n,wall=false) {
    if (count+n>capacity) {
      capacity=Math.max(count+n,24,Math.ceil(capacity*1.5));
      const grow=(a,d)=>{
        const result=new Float32Array(capacity*d);
        result.set(a);
        return result;
      };
      vertices=grow(vertices,3);
      layers=grow(layers,3);
      if (uv) uv=grow(uv,2);
    }
    if (wall && !uv) uv=new Float32Array(capacity*2);
  }
  function vertex(p, h, u, v, kind) {
    const i=count*3;
    vertices[i]=p.x; vertices[i+1]=h; vertices[i+2]=p.y;
    layers[i]=u; layers[i+1]=v; layers[i+2]=kind;
    if (uv && kind>=3) {
      uv[count*2]=u/18;
      uv[count*2+1]=h===v ? 1 : (h+.4)/(v+.4);
    }
    return count++;
  }
  function polygon(rings, height, wallKind=3, base=-.4) {
    const [outer, ...holes] = rings;
    if (height>0) {
      if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
      for (const hole of holes) if (!THREE.ShapeUtils.isClockWise(hole)) hole.reverse();
    }
    const triangles = THREE.ShapeUtils.triangulateShape(outer, holes);
    const start = count;
    reserve(rings.reduce((sum,r)=>sum+r.length,0)*(base>0 ? 6 : height>0 ? 5 : 1),height>0);
    const roof = height > 0 && roofFrame(outer);
    for (const ring of rings) for (const p of ring) {
      if (!roof) vertex(p,height,p.x,p.y,0);
      else {
        const x=p.x-roof.x,z=p.y-roof.z;
        vertex(p,height,roof.c*x+roof.s*z,roof.c*z-roof.s*x,roof.kind);
      }
    }
    for (const [a, b, c] of triangles) faces.push(start + a, start + c, start + b);
    if (height <= 0) return;
    if (base>0) {
      // The underside of a glazed span has a plain metal soffit. The
      // double-sided material flips the normal as seen from below.
      const floor=count;
      for (const ring of rings) for (const p of ring) vertex(p,base,p.x,p.y,2);
      for (const [a,b,c] of triangles) faces.push(floor+a,floor+c,floor+b);
    }
    sides(rings,height,wallKind,base);
  }
  function sides(rings,height,wallKind=3,base=-.4) {
    for (const ring of rings) {
      reserve(ring.length*4,true);
      let u = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        // Height is constant over the wall. The shader can tile the upper
        // floors without repeating apron doors or adding any triangles.
        const k = vertex(a, base, u, height, wallKind);
        walls.push(k);
        vertex(a, height, u, height, wallKind);
        u += a.distanceTo(b);
        vertex(b, base, u, height, wallKind);
        vertex(b, height, u, height, wallKind);
        faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  function path(points, width, kind = 1, level = -.035, stations, cut, caps, extraHalfWidths) {
    // Miter shared bends; clamping protects tight switchbacks and reversals.
    const margin=kind<0;
    if (stations) stations.startVertex=count;
    reserve(points.length*2+(caps?.start?2:0)+(caps?.end?2:0));
    const edge=new THREE.Vector2();
    const previous = new THREE.Vector2(), next = new THREE.Vector2(), offset = new THREE.Vector2();
    let distance = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (i) distance += p.distanceTo(points[i - 1]);
      if (i + 1 < points.length) next.subVectors(points[i + 1], p).normalize();
      if (!i) previous.copy(next);
      offset.addVectors(previous, next).normalize();
      offset.multiplyScalar(width / Math.max(.66, offset.dot(next)));
      offset.set(-offset.y, offset.x);
      if (extraHalfWidths?.[i]) offset.multiplyScalar(1+extraHalfWidths[i]/width);
      if (stations) stations.push({x:p.x,z:p.y,nx:offset.x/width,nz:offset.y/width,distance});
      const lip=cut && (!i || i===points.length-1) && cut(i,offset,width);
      const center=lip ? p.clone().addScaledVector(next,i ? lip : -lip) : p;
      // Add short, fading caps at route and tile ends. No hard join
      // at runway crossings, and no change to the paving index.
      if (caps?.start && !i) {
        vertex(edge.addVectors(p,offset).addScaledVector(next,-taxiBorder.cap),level,1,0,kind);
        vertex(edge.subVectors(p,offset).addScaledVector(next,-taxiBorder.cap),level,0,0,kind);
      }
      // Surveyed taxiways have a separate paint pass. Keep their second
      // coordinate for edge exposure, not the longitudinal paint pattern.
      const v = margin ? .5 : stations ? 1 : distance;
      const k = vertex(edge.addVectors(center,offset), level, margin ? 1 : width, v, kind);
      vertex(edge.subVectors(center,offset), level, margin ? 0 : -width, v, kind);
      if (i || caps?.start) faces.push(k - 2, k, k - 1, k, k + 1, k - 1);
      if (caps?.end && i===points.length-1) {
        vertex(edge.addVectors(p,offset).addScaledVector(previous,taxiBorder.cap),level,1,1,kind);
        vertex(edge.subVectors(p,offset).addScaledVector(previous,taxiBorder.cap),level,0,1,kind);
        faces.push(k,k+2,k+1,k+2,k+3,k+1);
      }
      previous.copy(next);
    }
  }
  // Use the same material, wear coordinates and draw as the adjoining
  // 26 m strips. This outer arc does not extend the centre line or lights.
  function sector(p,start,bend,n) {
    reserve(n+2);
    const center=vertex(p,-.035,0,1,1.4), q=new THREE.Vector2();
    for (let i=0; i<=n; i++) {
      const angle=start+bend*i/n;
      q.set(p.x+13*Math.cos(angle),p.y+13*Math.sin(angle));
      const k=vertex(q,-.035,-13*Math.sign(bend),1,1.4);
      if (i) {
        if (bend>0) faces.push(center,k,k-1);
        else faces.push(center,k-1,k);
      }
    }
  }
  function fillet(cx,cy,dx,dy,start,bend) {
    const n=Math.ceil(Math.abs(bend)/(Math.PI/10));
    const q=new THREE.Vector2(cx+12*dx,cy+12*dy);
    reserve(n+2);
    const center=vertex(q,-.036,11,0,1.4);
    for(let i=0;i<=n;i++){
      const a=start+bend*i/n;
      q.set(cx+17*dx+4*Math.cos(a),cy+17*dy+4*Math.sin(a));
      const k=vertex(q,-.036,13,1,1.4);
      if(i) {
        if(bend>0) faces.push(center,k-1,k);
        else faces.push(center,k,k-1);
      }
    }
  }
  // The two vertices of each mitre are +width then -width. A crossing
  // is not an asphalt edge. Fade the worn border out on that side of
  // both sections, keeping the opposite edge and lane geometry intact.
  function junction(line,i,side) {
    const index=(line.startVertex+2*(i-1)+(side ? 0 : 1))*3+1;
    layers[index]=layers[index+6]=0;
  }
  function guide([a, b]) {
    reserve(7*4);
    const depth = a.distanceTo(b);
    const side = new THREE.Vector2(a.y - b.y, b.x - a.x).normalize();
    function bar(left, right, near, far, kind) {
      const start = a.clone().lerp(b, near / depth);
      const end = a.clone().lerp(b, far / depth);
      const k = vertex(start.clone().addScaledVector(side, left), -.045, left, near, kind);
      vertex(start.clone().addScaledVector(side, right), -.045, right, near, kind);
      vertex(end.clone().addScaledVector(side, left), -.045, left, far, kind);
      vertex(end.clone().addScaledVector(side, right), -.045, right, far, kind);
      faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    bar(-5.6, 5.6, 0, .45, 5);
    for (const side of [-1, 1]) bar(5.15 * side, 5.6 * side, .45, 7, 5);
    bar(-.23, .23, 3, depth, 4);
    for (const stop of [3, 5, 7]) bar(-1.6, 1.6, stop, stop + .36, 4);
  }
  function mesh(name, order, night, field) {
    const geometry = new THREE.BufferGeometry();
    function attribute(array,d) {
      const end=count*d;
      const data=capacity===count ? array : capacity>count*1.25 ? array.slice(0,end) : array.subarray(0,end);
      return new THREE.BufferAttribute(data,d);
    }
    const position=attribute(vertices,3);
    geometry.setAttribute('position',position);
    geometry.setAttribute('detail',attribute(layers,3));
    if (uv) {
      // The stock material uses the plain metal band of the SF panel
      // for roofs and service halls, never the illuminated window mask.
      if (field.stock) for (let i=0;i<count;i++) {
        if (layers[i*3+2]!==3) uv[i*2+1]=.94;
      }
      geometry.setAttribute('uv',attribute(uv,2));
    }
    const p=position.array;
    faceUp(p,faces);
    // Planar roofs and paving share an exact up vector. The four
    // vertices of each wall are independent of the roof and next face.
    const normals=new Int16Array(p.length);
    for (let i=1;i<p.length;i+=3) normals[i]=32767;
    for (const k of walls) {
      const i=k*3, dx=p[i+6]-p[i],dz=p[i+8]-p[i+2];
      const scale=32767/(Math.hypot(dx,dz)||1);
      const nx=Math.round(dz*scale),nz=Math.round(-dx*scale);
      for (let j=i;j<i+12;j+=3) {
        normals[j]=nx;
        normals[j+1]=0;
        normals[j+2]=nz;
      }
    }
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3,true));
    geometry.setIndex(faces);
    const material = name==='taxi-verge' ? taxiShoulder(geometry,field.grain,field.stock) :
      name==='terminals' ? field.facade ??= terminalMaterial(night,field.stock) :
      field.stock ? stockPaving(geometry,night) : pavementMaterial(night,field.grain,field.compact,field.renderer);
    const m = new THREE.Mesh(geometry, material);
    m.renderOrder = order;
    m.name = name;
    m.receiveShadow = true;
    m.castShadow = name === 'terminals';
    return m;
  }
  return { polygon, sides, path, sector, fillet, guide, mesh, junction, count: () => faces.length };
}

// Keep a shader reference across empty airport windows. The same programs
// draw the regional apron and facade on every incoming field. The hidden
// meshes need only their attribute layout and an empty sampler, never an
// actual building, parking plan or set of terminal panel pixels.
export function airfieldPrograms(night=0,renderer) {
  const root=runwayPrograms(night,renderer);
  const geometry=new THREE.PlaneGeometry(1,1);
  geometry.setAttribute('detail',geometry.getAttribute('position'));
  const map=new THREE.Texture();
  map.colorSpace=THREE.SRGBColorSpace;
  const materials=[pavementMaterial(night,map,false,renderer),terminalMaterial(0,false,map)];
  // Streamed stations use a different fragment program even on a high
  // preset. Reuse the same empty texture and geometry for that variant.
  if (renderer?.isWebGLRenderer) materials.push(pavementMaterial(night,map,true,renderer));
  for (const material of materials) {
    const mesh=new THREE.Mesh(geometry,material);
    mesh.receiveShadow=true;
    mesh.castShadow=material.map===map;
    root.add(mesh);
  }
  if (renderer?.isWebGLRenderer) {
    // Empty instance lists link the station billboard and the original
    // runway candela program. No actual lamp or extra sampler is resident.
    for (const stock of [false,true]) {
      root.add(fieldFixtures([],[],{stock,renderer,icao:'',elevation:0,radius:1},night));
    }
    // A streamed arrival can be the first time any stand equipment
    // becomes visible. Warm both the parked and close-up fleet here.
    root.add(...rampPrograms(geometry));
    // Both shaders first appear on short final when the ground detail
    // threshold is crossed. Reuse the existing empty plane and sampler,
    // keeping the same shadow variants as the actual meshes.
    geometry.setAttribute('stripe',geometry.getAttribute('uv'));
    const paint=new THREE.Mesh(geometry,taxiPaintMaterial(night,map));
    paint.receiveShadow=true;
    const signs=new THREE.Mesh(geometry,airportSignMaterial(map,renderer));
    signs.castShadow=true;
    root.add(paint,signs,frameProgram(geometry),papiProgram(geometry),
      ...standPrograms(geometry,map,night,renderer));
    // After dark the lamps of a terminal front also light the pavement and
    // its paint, with programs of their own (apronSpill). A touch device only
    // ever draws the compact pavement.
    if (night>.04 && fieldNight({nightK:night,renderer})) {
      const touch=globalThis.matchMedia?.('(pointer:coarse)').matches;
      for (const material of [pavementMaterial(night,map,true,renderer),taxiPaintMaterial(night,map),
        ...touch ? [] : [pavementMaterial(night,map,false,renderer)]]) {
        const mesh=new THREE.Mesh(geometry,rampReceiver(material));
        mesh.receiveShadow=true;
        root.add(mesh);
      }
    }
  }
  return root;
}

function pavementMaterial(night,grain,compact,renderer) {
  const receive=fieldNight({nightK:night,renderer});
  const material = new THREE.MeshStandardMaterial({ roughness: .84, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => 'world-airport-v4';
  if (compact) material.defines.WORLD_COMPACT=1;
  material.onBeforeCompile = shader => {
    shader.uniforms.airportNight = { value: receive ? 0 : night };
    shader.uniforms.pavingGrain = { value: grain };
    shader.vertexShader = 'attribute vec3 detail; varying vec3 vDetail; varying vec2 vPaving;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetail = detail; vPaving = position.xz;');
    shader.fragmentShader = 'varying vec3 vDetail; varying vec2 vPaving; uniform sampler2D pavingGrain; uniform float airportNight;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', surfaceShader)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + .15*(stone.r+stone.g),.62,.98);');
  };
  return receive ? fieldReceiver(material) : material;
}

// SF's 512 m colour variation, 20 ft slabs and fine aggregate, sampled
// in metres across the whole field so the grid survives slot changes.
const surfaceShader = `
  vec2 metres = vDetail.xy;
  vec2 sizeM = max(fwidth(metres), vec2(.001));
  vec2 stone = texture2D(pavingGrain,vPaving/8.2).rg-.5;
  float tone = 1.+.19*stone.r+.11*stone.g;
  #ifndef WORLD_COMPACT
    float broad = texture2D(pavingGrain,vPaving/512.).g-.5;
    float fine = texture2D(pavingGrain,vPaving/70.+.37).g-.5;
    tone += .60*broad+.24*fine;
  #endif
  float kind = vDetail.z;
  if (kind < .5) {
    vec2 grid = metres / 6.096;
    vec2 edge = abs(fract(grid + .5) - .5) * 6.096;
    float seam = 1. - smoothstep(.01,.13,min(edge.x,edge.y));
    vec2 cell = fract(floor(grid)*vec2(.367,.783));
    cell += dot(cell,cell.yx+13.7);
    float slab = fract(cell.x*cell.y);
    diffuseColor.rgb = vec3(.318,.308,.284) * tone * (1. + (.2*slab-.1-.35*seam)
                       * (1.-smoothstep(.4,5.,max(sizeM.x,sizeM.y))));
  } else if (kind < 1.5) {
    float lateral = abs(metres.x);
    float line = min(lateral, abs(lateral-11.5));
    float stripe = 1.-smoothstep(.12,.26+sizeM.x*.38,line);
    float tire = 1.-smoothstep(1.,4.,abs(lateral-3.8));
    float exposed = kind>1.25 ? smoothstep(.08,.92,metres.y) : 1.;
    float wear = (.19+.1*stone.g)*tire+.32*smoothstep(11.6,12.,lateral);
    vec3 tar = vec3(.144,.149,.15)*tone*(1.-exposed*wear);
    diffuseColor.rgb = kind>1.25 ? tar : mix(tar,vec3(.82,.48,.038),stripe*(1.-smoothstep(.4,3.2,sizeM.x)));
  } else {
    diffuseColor.rgb = kind < 4.5 ? vec3(.91,.58,.05) : vec3(.62,.065,.045);
    totalEmissiveRadiance += diffuseColor.rgb*(.065*airportNight);
  }
`;

// Fill only the reserved service box and the existing lead-in. Airport
// polygons sometimes stop short of the bag train or of the taxi centre.
// A resident stand shares its concrete triangles with the tug. Paint
// beyond the edge and provisional underlays never extend the tow lane.
function standApron(parent,field,link,stand,night,underlay=false) {
  const {gate,x,z} = field;
  if (!gate?.mapped) return;
  const c = Math.cos(gate.heading), s = Math.sin(gate.heading);
  const at = (back,side=0) => new THREE.Vector2(
    gate.x-x-s*back+c*side, gate.z-z+c*back+s*side);
  if (!stand && !link) return;
  const pad = batch();
  if (stand) {
    // A350 tug bay: 25.91 m to the nose wheel + 11.6 m to the bay
    // centre + 1.85 m half-width and paint. The edge reaches 39.44 m.
    const noseEdge=-40,side=underlay?40:39,rear=underlay?41:39;
    const level=underlay?0:-.086;
    pad.polygon([[at(noseEdge,-side),at(noseEdge,side),at(rear,side),at(rear,-side)]],level);
    if(underlay) {
      const {half,seam}=standSpine;
      pad.polygon([[at(rear,-half),at(rear,half),at(seam,half),at(seam,-half)]],level);
    }
    // A surveyed apron can stop under the bridge (CDG A38) or short
    // of the two sign posts. Follow only the actual installed feet,
    // leaving the rest of the terminal frontage and tow graph alone.
    const part=new THREE.Box3(), matrix=new THREE.Matrix4();
    for (const name of ['gate-sign-support','gate-fixed-bridge']) {
      const mesh=stand.getObjectByName(name);
      if (!mesh?.isInstancedMesh || mesh.parent!==stand) continue;
      mesh.updateMatrix();
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const feet=new THREE.Box3();
      for (let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix);
        part.copy(mesh.geometry.boundingBox).applyMatrix4(matrix.premultiply(mesh.matrix));
        if (part.min.y<.02 && part.min.z<noseEdge) feet.union(part);
      }
      if (feet.isEmpty()) continue;
      const front=feet.min.z-.6, left=feet.min.x-.6, right=feet.max.x+.6;
      pad.polygon([[at(front,left),at(front,right),at(noseEdge,right),at(noseEdge,left)]],level);
    }
  }
  if (link) {
    const {start,end,half,crossing}=link;
    pad.polygon([[at(start,-half),at(start,half),at(end,half),at(end,-half)]],-.086);
    pad.path([at(start),at(crossing)],.19,4,-.023);
  }
  if(underlay) {
    // Keep the stand's lifetime and height, but use exactly the apron
    // vertices' local metre frame for both grain and concrete joints.
    // The parent is rotated into the aircraft frame, undo that here.
    const ground=pad.mesh('gate-underlay',3.5,night,field);
    const dx=x-gate.x,dz=z-gate.z;
    ground.rotation.y=gate.heading;
    ground.position.set(c*dx+s*dz,-.095,c*dz-s*dx);
    parent.add(ground);
    return ground;
  }
  const slab=pad.mesh('gate-apron',5,night,field);
  parent.add(slab);
  return slab;
}

// One shoulder draw for the visible survey, including every streamed
// slot in the field-local frame. Build the open ends around the interior
// strips so closed junctions never require a separate draw or an end cap.
function taxiMargins(groups,night,field) {
  const bands=[[],[],[]];
  let size=0;
  for (const group of groups) for (const strip of group) {
    const {path,start,end}=strip;
    bands[start===end ? 1 : start ? 0 : 2].push(strip);
    size+=2*(path.length+Number(start)+Number(end));
  }
  if (!size) return null;
  const shoulders=batch(size);
  for (const band of bands) for (const strip of band) {
    shoulders.path(strip.path,taxiBorder.radius,-1,-.18,null,null,strip);
  }
  return shoulders.mesh('taxi-verge',-5,night,field);
}

// Every `yield` is a place where a nearby mount may leave the rest to the
// next frame. Nothing of it is in the scene before the last one.
function* surfaceSteps(plan, utm, field, night, prior) {
  const { x, z, elevation, inStrip } = field;
  const [tx, ty] = plan.tile;
  const resident = !!(plan.boundary || plan.axes);
  const shared = (points,margin=0) => prior?.length && prior.some(area=>{
    const dx=x-area.x, dz=z-area.z, r=area.radius-margin;
    return points.every(p=>(p.x+dx)**2+(p.y+dz)**2<=r*r);
  });
  const owners = residentOwners(plan,utm);
  let reach = 0;
  function project(coords) {
    const points = [];
    for (let i = 0; i < coords.length; i += 2) {
      const [east, north] = projectTile(utm,tx+coords[i]/4096,ty+coords[i+1]/4096);
      const p = new THREE.Vector2(east - x, -north - z);
      points.push(p);
      reach = Math.max(reach, p.length());
    }
    return points;
  }
  const boundary = project(plan.boundary || []), bounds = new THREE.Box2().setFromPoints(boundary);
  reach = 0; // Ignore the perimeter; only real surfaces need a level platform.
  const root = new THREE.Group();
  root.name = 'airfield-' + field.icao;
  root.position.set(x, elevation, z);
  let facadeSize=0;
  for (const b of plan.buildings || []) for (let i=1;i<b.length;i++) facadeSize+=5*b[i].length/2;
  const apron=batch(), taxi=batch(plan.taxi.reduce((n,p)=>n+p.length,0)), halls=batch(facadeSize);
  const lamps = [], types = [], taxiPaths = [], pads = [], coveredPads=[], coveredLanes=[];
  // A mapped parking line can cross a narrow unclassified strip between
  // the taxiway and the apron. Pave beneath the assigned lead-in only.
  if (resident && field.gate?.mapped) {
    const gate = field.gate, c = Math.cos(gate.heading), s = Math.sin(gate.heading);
    const at = (along, right) => new THREE.Vector2(gate.x - x + s * along + c * right,
      gate.z - z - c * along + s * right);
    apron.polygon([[at(-66, -15), at(-66, 15), at(26, 15), at(26, -15)]], -.075);
  }
  for (const [i,p] of plan.apron.entries()) {
    if (i%40===39) yield;
    const rings = p.map(project);
    if (!resident && rings[0].some(v => v.length() > field.radius)) continue;
    pads.push(rings);
    if (shared(rings[0])) coveredPads.push(rings);
    else apron.polygon(rings, -.065);
  }
  yield;
  for (const p of plan.stands || []) {
    const line = project(p);
    // Suppress the estimated stand under the assigned, surveyed stop.
    if (field.clearance.service.overlaps(line,5.6)) continue;
    apron.guide(line);
  }
  const lanes = [];
  const routes=plan.taxi.map(project);
  yield;
  const surveyed=[];
  const join=!resident && plan.taxiRefs && taxiJoins(routes,pads,field.gate?.mapped);
  yield;
  for (const [i,p] of plan.taxi.entries()) {
    const path = routes[i];
    if (path.length<2) continue;
    // A long OSM way can extend just past the platform while the rest
    // carries a live route. Keep only the surveyed interior fragments.
    if (!resident && path.some(v=>v.lengthSq()>(field.taxiRadius-20)**2)) {
      for (const run of clipTaxi(path,field.taxiRadius-20)) addTaxi(i,p,run);
    } else addTaxi(i,p,path);
  }
  function addTaxi(i,p,path) {
    taxiPaths.push(path.map(p => ({ x: p.x + x, z: p.y + z })));
    if (plan.omitTaxi?.includes(i)) return;
    if (!prior?.length) return drawTaxi(i,p,path);
    let pieces=[path];
    for (const owner of prior) {
      pieces=pieces.flatMap(line=>clipTaxi(line,owner.taxiRadius-20,owner.x-x,owner.z-z,true));
      if (!pieces.length) {
        coveredLanes.push(path.map(p=>({x:p.x,z:p.y})));
        return;
      }
    }
    for (const piece of pieces) drawTaxi(i,p,piece);
  }
  function drawTaxi(i,p,path) {
    if (plan.taxiRefs && !resident && field.gate?.mapped) {
      taxiRibbons(path,({points,extraHalfWidths})=>drawRibbon(i,p,points,extraHalfWidths),taxi.sector,join.tightFork);
      return;
    }
    drawRibbon(i,p,path);
  }
  function drawRibbon(i,p,path,extraHalfWidths) {
    if (plan.taxiRefs) {
      surveyed.push(path);
      const lane = [];
      lane.ref = plan.taxiRefs[i] || '';
      // The two clipped ends of a straight line can differ by a fraction
      // of a z14 grid unit. Perpendicular end caps then leave a crack.
      // Cut only these endpoint cross-sections along the common tile edge.
      // Keep 13 m measured normal to the lane, with the same miter limit.
      function seam(index,offset,width) {
        const endpoint=index ? p.length-2 : 0;
        if (path[index]!==routes[i][endpoint/2]) return;
        const u=p[endpoint],v=p[endpoint+1];
        // Clipping can leave a ~1e-14 tile-unit residue instead of zero.
        const boundary=v=>Math.min(Math.abs(v),Math.abs(v-4096))<1e-8;
        const alongX=boundary(v), alongY=boundary(u);
        if (!alongX && !alongY) return join(path[index],offset,width,!index);
        if (alongX && alongY) return;
        const [x,n]=projectTile(utm,tx+(u+(alongX ? 1:0))/4096,ty+(v+(alongY ? 1:0))/4096);
        const edge=new THREE.Vector2(x-field.x-path[index].x,-n-field.z-path[index].y).normalize();
        return cutTaxiEdge(offset,edge,width,field.gate?.mapped);
      }
      taxi.path(path,13,1.4,-.035,lane,resident ? null:seam,null,extraHalfWidths);
      lanes.push(lane);
    } else taxi.path(path,13);
    if (plan.taxiRefs) return;
    let next = 24;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], n = a.distanceTo(b);
      for (; next < n && lamps.length < 3 * (resident ? 3200 : 330); next += 45) {
        const u = THREE.MathUtils.lerp(a.x, b.x, next / n);
        const v = THREE.MathUtils.lerp(a.y, b.y, next / n);
        if (inStrip(x + u, z + v, 5)) continue;
        lamps.push(u, .055, v);
        types.push(5, 0);
      }
      next -= n;
    }
  }
  if(!resident && field.gate?.mapped && surveyed.length>1) taxiFillets(surveyed,taxi.fillet);
  const link = apronLink(field.gate, taxiPaths, p => !inStrip(p.x,p.z,45,false) &&
    pads.some(([outer,...holes])=>inside(p.x-x,p.z-z,outer) && !holes.some(h=>inside(p.x-x,p.z-z,h))));
  if(link) {
    apron.path(link.map(p=>new THREE.Vector2(p.x-x,p.z-z)),.225,4);
    taxiPaths.push(link);
  }
  yield;
  const anchors = Array.from(plan.covered || []), walls=[];
  const pier=pierSix(plan,utm,field,routes,project,(ring,i)=>
    (resident || ring.every(p=>p.length()<=field.radius)) &&
    !field.clearance.onRunway(ring) && !shared(ring) && !plan.spans?.[i]);
  let blockedContact=false, contactRange;
  for (const [i, [h, ...footprint]] of (plan.buildings || []).entries()) {
    if (i%60===59) yield;
    const poly = footprint.map(project);
    if (!resident && poly[0].some(p => p.length() > field.radius)) continue;
    // Suppress the duplicate city shell even when the mapped wall would
    // obstruct the stand and cannot safely be installed.
    if (plan.anchors) anchors.push(plan.anchors[2*i],plan.anchors[2*i+1]);
    const {service,tunnel,onRunway}=field.clearance;
    if (onRunway(poly[0]) || shared(poly[0])) continue;
    const cut=service.overlaps(poly[0]), ribbed=plan.ribbed?.includes(i);
    if (!cut && plan.spans?.[i] && h>=25) {
      // An elevated pedestrian route crosses the lane inside this
      // outline. Keep the surveyed roof and model one 4.5 m storey.
      // Only open it when both ends can stay connected to the ground.
      const [a,b]=project(plan.spans[i]), dir=b.sub(a).normalize();
      const gap=rectangle(a.x,a.y,dir.x,dir.y,2*field.radius,50);
      const ends=clearStand(poly,gap);
      if (ends.length===2) {
        const base=h-4.5;
        halls.polygon(poly,h,3,base);
        for (const rings of ends) {
          walls.push({rings,ring:rings[0],h:base,cut:true});
          halls.sides(rings,base);
        }
        if (tunnel.overlaps(poly[0])) blockedContact=true;
        continue;
      }
    }
    const candidate=(cut || ribbed || (resident && field.gate?.mapped)) && tunnel.overlaps(poly[0]);
    // Never attach to a service shed or a wall created by clearStand.
    // On streamed halls an unrelated cut elsewhere on the building need
    // not disqualify the original facade hit by all four attachment rays.
    if (candidate && (ribbed || (cut && (resident || field.clearance.joint.overlaps(poly[0]))))) {
      blockedContact=true;
    }
    const start=halls.count();
    const bridgeEnds=pier?.sections.get(i);
    const sections=bridgeEnds || [poly];
    for (const rings of cut ? sections.flatMap(s=>clearStand(s,service)) : sections) {
      walls.push({rings,ring:rings[0],h,cut,ribbed});
      halls.polygon(rings,h,ribbed ? 4 : 3);
    }
    if (candidate && !cut && !ribbed) {
      contactRange ??= {start};
      contactRange.count=halls.count()-contactRange.start;
    }
  }
  const gates=(plan.gates||[]).map(([u,v,ref])=>{
    const [e,n]=projectTile(utm,tx+u/4096,ty+v/4096);
    return {x:e-x,z:-n-z,ref};
  });
  yield;
  const {trim,boards,fronts}=terminalFronts(walls,gates,field,resident);
  let ink,signs,pools,offLane,centerline = lamps.length ? fieldFixtures(lamps,types,field,night) : null;
  // worldApron consumes the complete index, including pavement already
  // drawn by an adjacent field. Limit only the renderer's draw range.
  yield;
  const visible=apron.count();
  for (const rings of coveredPads) apron.polygon(rings,-.065);
  const ramp=apron.count() && apron.mesh('aprons',4,night,field);
  if (ramp && coveredPads.length) {
    ramp.geometry.setDrawRange(0,visible);
    ramp.visible=visible>0;
  }
  if (ramp) root.add(ramp);
  yield;
  const spill=visible && pads.length>coveredPads.length && fronts?.length && night>.04;
  const space=lanes.length || spill ?
    taxiSpace(coveredLanes.length ? lanes.concat(coveredLanes) : lanes,pads,field,walls) : null;
  let pavement,verge,margins;
  yield;
  if (taxi.count()) {
    if (lanes.length) ink=yield* taxiMarkingSteps(lanes,space,night,field,taxi.junction);
    pavement = taxi.mesh('taxiways',4,night,field);
    root.add(pavement);
    yield;
    if (lanes.length) {
      // Reuse the paint clearance grid. Most surveyed polylines stop at
      // another lane: a rounded end there would run beneath continuous
      // grass. Only open tips and actual tile cuts need feathered caps.
      margins=surveyed.map((path,i)=>{
        const exposed=p=>space.offLane(p.x,p.y,1,lanes[i]);
        return {path:marginPath(path),start:exposed(path[0]),end:exposed(path.at(-1))};
      });
      if (resident) {
        offLane=space.offLane;
        verge=taxiMargins([margins],night,field);
        pavement.add(verge);
        margins=null;
      }
      pavement.add(ink);
      yield;
      centerline = taxiLights(lanes,space,field,resident,night);
      yield;
      // At most one atlas in the streaming grid. Its owning slot follows
      // the assigned gate, not whichever tile reached the client first.
      const g = field.gate;
      if (resident || inside(g.x-x,g.z-z,project([0,0,4096,0,4096,4096,0,4096]))) {
        signs = taxiSigns(lanes,space,field,night,boards);
        if (signs) pavement.add(signs);
      }
    }
  }
  if (spill || (pier && night>.5)) {
    const surfaces=[visible && ramp,pavement,ink].filter(Boolean);
    pools=apronSpill(spill ? fronts : null,space,field,resident,night,surfaces,pier?.spill);
    if (pools) ramp.add(pools);
  }
  yield;
  if (halls.count()) {
    const terminal=halls.mesh('terminals',6,night,field);
    root.add(terminal);
    if (trim) terminal.add(trim);
    if (pier) terminal.add(pierSixMesh(pier,night));
  }
  if (centerline) {
    centerline.name = 'taxi-centerline';
    root.add(centerline);
  }
  return {
    root, pier, centerline, ink, signs, trim, pools, verge, margins, reach, taxiPaths, anchors, blockedContact, contactRange, offLane,
    contains(u, v) {
      if (owners.size && owners.has(anchorKey(u+x,v+z))) return true;
      return u >= bounds.min.x && u <= bounds.max.x && v >= bounds.min.y && v <= bounds.max.y && inside(u, v, boundary);
    },
  };
}

// A survey tile may leave the streaming window before the runway itself.
// Hold the last colour on the field and fade in with the actual page.
const grass=new THREE.Color(0x797c55), drySoil=new THREE.Color(0xad8b61);
const sand=new THREE.Color(0xd8c5a6), snow=new THREE.Color(0xdde7ef);
function infieldPalette(sample,point,strips,frames) {
  const paved=strips.filter((_,i)=>!frames[i].soft).map(strip=>strip.children[0].material);
  const color=grass.clone(),target=grass.clone();
  let mix=0;
  return {color,opacity:1,update(){
    if(!point||mix===1)return;
    const tone=sample(point);
    if(!tone||tone.mix<=mix)return;
    mix=tone.mix;
    target.copy(grass).lerp(drySoil,tone.dry).lerp(sand,tone.pale).lerp(snow,tone.snow);
    color.copy(grass).lerp(target,mix);
    this.opacity=1-mix*Math.max(.45*tone.pale,.74*tone.snow);
    for(const material of paved) {
      // The stock runway embeds its gravel and grass colours in vertices.
      // Let the actual land through there, without tinting the aggregate.
      if(material.vertexColors)material.opacity=1-mix*Math.max(.7*tone.dry,.96*tone.pale);
      else material.color.copy(color);
    }
  }};
}

// Distance from the field's outside edge, never from its centre. At
// 4.5 km a 65 cm paint ribbon covers less than .1 px at 600 px/radian.
function showDetails(detail,d,compact,palette) {
  if (detail.verge) {
    const limit = compact ? 12000 : 18000;
    detail.verge.visible = d < limit;
    detail.verge.material.color.copy(palette.color);
    detail.verge.material.opacity = palette.opacity * (1 - THREE.MathUtils.smoothstep(d, limit * .75, limit));
  }
  if (detail.ink) detail.ink.visible = d < (compact ? 4500 : 6500);
  if (detail.centerline) detail.centerline.visible = d < 4500;
  if (detail.pools) detail.pools.visible = d < 4500;
  if (detail.signs) detail.signs.visible = d < 3500;
  if (detail.trim) detail.trim.visible = d < 2800;
}

// The stand frame points down -Z. Keep the terminal, hangar, roof lights and
// short parallel taxiway together so a loaded aeroway tile can replace them
// without leaving props on a surveyed taxiway.
function stationFallback(strip, field, night) {
  const {gate,inStrip,runways}=field;
  const sign = strip.getObjectByName('world-gate-' + gate.icao);
  const root = new THREE.Group();
  root.name = 'regional-station';
  root.position.copy(sign.position);
  root.rotation.copy(sign.rotation);
  strip.add(root);
  const c = Math.cos(gate.heading), s = Math.sin(gate.heading);
  const clear = (x, z, buffer) => !inStrip(gate.x + c * x - s * z, gate.z + s * x + c * z, buffer);
  const size = strip.children[1].geometry.parameters.height;
  const major = size > 2500, small = size < 1300;
  const span = small ? 34 : major ? 92 : 67;
  const buildings = batch(), ground = batch(), lights = [], types = [], taxiPaths = [];
  function taxiway(path) {
    ground.path(path, 13);
    taxiPaths.push(path.map(({ x, y: z }) => ({
      x: gate.x + c * x - s * z, z: gate.z + s * x + c * z,
    })));
  }
  const v = (x, z) => new THREE.Vector2(x, z);
  const box = (x, z, w, d) => [v(x-w, z-d), v(x+w, z-d), v(x+w, z+d), v(x-w, z+d)];
  function lamp(x, z, kind = 3, h = .18) {
    lights.push(x, h, z);
    types.push(kind, 0);
  }
  function block(x, z, w, d, height) {
    if (!clear(x, z, Math.hypot(w, d) + 12)) return;
    buildings.polygon([box(x, z, w, d)], height);
    for (const side of [-1, 1]) lamp(x + side * (w - 2), z + d, 0, height + .5);
  }
  block(0, -69, span, 17, small ? 8 : major ? 19 : 13);
  if (!small) {
    block(-span * .36, -86, 21, 16, major ? 24 : 17);
    block(span - 13, -62, 5, 5, major ? 38 : 27);
    block(span - 13, -62, 7, 7, 7);
  }
  const direction = gate.icao.charCodeAt(0) % 2 ? -1 : 1;
  const shed = (span + 41) * direction;
  block(shed, -55, 27, 21, small ? 10 : 15);
  const reach = Math.min(span + 67, size * .32);
  if (reach > 28 && clear(0, -12, 36)) {
    const apronWidth = Math.min(reach, 116);
    ground.polygon([box(0, -1, apronWidth, 52)], -.078);
    for (const side of [-1, 1]) {
      const x = side * reach;
      if (!clear(x, 73, 22) || !clear(x, 0, 37)) continue;
      const path = [v(0, 73), v(x - side * 23, 73), v(x - side * 7, 80), v(x, 95)];
      if (gate.link) path.push(v(x, 132));
      taxiway(path);
      for (let a = 26; a < reach - 22; a += 35) {
        lamp(side * a, 59); lamp(side * a, 87);
      }
      for (let a = 48; a < apronWidth - 8; a += 49) ground.guide([v(side * a, -32), v(side * a, 43)]);
    }
    // An indexed regional stand can be far from the centreline and face any
    // heading. Link to the nearest strip only when it lies behind the stand.
    if (!gate.link) {
      let best, distance = 1200;
      for (const { ends: [a, b], width } of runways) {
        const x = b.x - a.x, z = b.z - a.z;
        const t = THREE.MathUtils.clamp(((gate.x - a.x) * x + (gate.z - a.z) * z) / (x*x + z*z), .12, .88);
        const u = a.x + t * x - gate.x, w = a.z + t * z - gate.z;
        const p = v(c * u + s * w, -s * u + c * w);
        if (p.y < 95 || p.length() > distance) continue;
        distance = p.length();
        best = p.multiplyScalar(1 - width / (2 * distance));
      }
      const path = [v(0, 43), v(0, 73)];
      if (best) path.push(best);
      taxiway(path);
    }
  }
  if (ground.count()) root.add(ground.mesh('regional-apron', 4, night,field));
  if (buildings.count()) root.add(buildings.mesh('terminals', 6, night, field));
  if (lights.length) root.add(fieldFixtures(lights,types,field,night));
  return { root, taxiPaths };
}

function removeTile(detail,field) {
  detail.root.removeFromParent();
  const textures = new Set();
  detail.root.traverse(o => {
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    if (o.material===field.facade) return;
    if (o.material?.map && o.material.map!==field.poolMap) textures.add(o.material.map);
    if (o.material?.emissiveMap) textures.add(o.material.emissiveMap);
    o.material?.dispose();
  });
  for (const texture of textures) texture.dispose();
}

// Resident geometry follows the same modulo slots as the cover and city
// streams. No extra requests, redraw loops, per-frame triangulation or
// permanent growth while flying away from a distant destination.
function airportStream(object, utm, field, strip, night, bridge, surveys, focus) {
  const { gate, x, z, taxiRadius, inStrip } = field;
  const { root: fallback, taxiPaths } = stationFallback(strip,field,night);
  const slots = new Map(), owners = new Map();
  let surveyed = 0, stopped = false, paths = null, surveyChanged = false;
  let marginsChanged=false, verge=null;
  // A link belongs to the stand, not a tile. Use the same complete
  // survey as ground guidance, including holes beyond the tile edge.
  let chart,lead;
  function refreshLead(visible) {
    const current=gate.chartPaths?.();
    if(current!==chart) {
      if(lead)removeTile({root:lead},field);
      chart=current;
      // Deduplication applies to runway meshes only. The tug must
      // respect both recorded limits, even on a renumbered strip.
      const link=current && streamedLead(gate,current,taxiStrips(field.airport),pad?.geometry);
      // The stable underlay already occupies the near 65 m. Draw only
      // the part beyond it, without overlapping the same pavement.
      lead=link?.end>standSpine.seam ?
        standApron(object,field,{...link,start:standSpine.seam},null,night) : null;
      if(lead)lead.position.set(x,field.elevation,z);
    }
    if(lead)lead.visible=visible;
  }
  // Commit all arrivals/evictions for the tick together, including a
  // handoff between overlapping airports. No work on an unchanged frame.
  function updateMargins() {
    if (verge) removeTile({root:verge},field);
    const sections=[];
    for (const {detail} of slots.values()) if (detail?.margins) sections.push(detail.margins);
    verge=taxiMargins(sections,night,field);
    if (verge) {
      verge.position.set(x,field.elevation,z);
      object.add(verge);
    }
    marginsChanged=false;
  }
  // Warm start can poll this after each terrain tick. A staged concourse
  // across the airport should be present on the first frame. Only remote
  // data right by the stand is worth waiting for. No extra requests.
  const delivered=[];
  let required,passage;
  function tileBounds(t) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - (t.y + .5) / 8192))) * 180 / Math.PI;
    const [east, north] = utm.fwd((t.x + .5) * 360 / 16384 - 180, lat);
    const reach = 1.43 * 1224 * Math.cos(lat * Math.PI / 180);
    return {local:Math.hypot(east - x, -north - z) <= taxiRadius + reach,
      near:Math.hypot(east - gate.x, -north - gate.z) < reach + 290};
  }
  function standTiles() {
    if (!utm?.inv || !utm?.fwd) return [];
    const origin=focus && Math.hypot(focus.x-gate.x,focus.z-gate.z)<200 ? focus : gate;
    const point=utm.inv(origin.x,-origin.z);
    if (!Number.isFinite(point?.lat) || !Number.isFinite(point.lon)) return [];
    const local=globalThis.irtifaHasAsset;
    const live=globalThis.irtifaWorldLive && globalThis.navigator?.onLine!==false;
    // Match coverLayer, whose actual window may differ from our LOD.
    const wide=local && field.renderer?.capabilities?.maxTextureSize>=8192 &&
      !globalThis.matchMedia?.('(pointer:coarse)').matches;
    return coverPlan(point,wide?5:3).filter(t=>{
      const bounds=tileBounds(t);
      if (local?.('osm/'+t.key)) return bounds.local;
      return bounds.near && (!local || live);
    }).map(t=>t.key);
  }
  // A new terminal can move the bridge feet past the stand boundary.
  // Follow the actual arm only on replacement, never on a camera tick.
  const stand=gate.mapped && strip.getObjectByName('world-gate-'+field.icao);
  let arm, pad;
  function refreshPad() {
    if (!stand) return;
    const current=stand.getObjectByName('gate-fixed-bridge');
    if (pad && arm===current) return;
    arm=current;
    if (pad) {
      pad.removeFromParent();
      pad.geometry.dispose();
      if (field.stock) pad.material.map.dispose();
      pad.material.dispose();
    }
    pad=standApron(stand,field,null,stand,night,true);
  }
  // The provisional station is replaced atomically with its taxiways. City
  // walls are installed after this slot, so bind them on the next update.
  function connect() {
    const walls = [];
    if (fallback.visible) walls.push(fallback.getObjectByName('terminals'));
    else for (const entry of slots.values()) {
      if (entry.near) {
        if (entry.detail?.blockedContact) { walls.length=0; break; }
        const hall = entry.detail?.root.getObjectByName('terminals');
        if (hall) walls.push(hall);
        else if (!entry.detail?.anchors.length) walls.push(object.getObjectByName('world-city-' + entry.key));
      }
    }
    bridge.connect(walls.filter(Boolean));
    refreshPad();
    standLighting(strip,night,field.renderer);
    surveyChanged = false;
  }
  if (bridge) connect();
  else refreshPad();
  function clear(slot) {
    const entry = slots.get(slot);
    if (!entry) return;
    if (passage===entry) passage=null;
    if (entry.near) { surveyed--; surveyChanged = true; }
    for (const key of entry.owned) {
      const n = owners.get(key);
      if (n > 1) owners.set(key,n-1);
      else owners.delete(key);
    }
    entry.drop?.();
    if (entry.detail?.margins) marginsChanged=true;
    if (entry.detail) removeTile(entry.detail,field);
    slots.delete(slot);
    paths = null;
    fallback.visible = surveyed === 0;
  }
  function install(t, plan) {
    // null is the worker's explicit negative result. undefined can also
    // mean the tile was requested without airport extraction.
    delivered[t.slot]=plan===undefined ? null : t.x+'-'+t.y;
    const previous = slots.get(t.slot);
    if (previous && previous.plan === plan && previous.key === t.key) {
      // The city mesh may have changed even if the survey is unchanged.
      if (previous.near) surveyChanged = true;
      return previous.detail?.pier;
    }
    clear(t.slot);
    if (!plan || !utm?.fwd) return;
    const {near,local}=tileBounds(t);
    if (!local) return;
    const owned = [];
    const entry={near, key:t.key, plan, owned};
    if (plan.taxi.length || plan.apron.length || plan.buildings?.length) {
      entry.drop=surveys.claim(plan,prior=>{
        const detail=drain(surfaceSteps(plan,utm,field,night,prior));
        detail.root.name='aeroways-'+entry.key;
        if (entry.detail?.margins || detail.margins) marginsChanged=true;
        if (entry.detail) {
          detail.taxiPaths=entry.detail.taxiPaths;
          if (near) surveyChanged=true;
          removeTile(entry.detail,field);
        }
        object.add(detail.root);
        entry.detail=detail;
        if (detail.pier || passage===entry) passage=detail.pier ? entry : null;
      });
      const {detail}=entry;
      if (detail.anchors.length) {
        const grid = cityKeys(utm,t.x,t.y);
        for (let j=0; j<detail.anchors.length; j+=2) {
          const u=detail.anchors[j], v=detail.anchors[j+1];
          const key=grid.key(u,v);
          owners.set(key,(owners.get(key)||0)+1);
          owned.push(key);
        }
      }
    }
    if (near) { surveyed++; surveyChanged = true; }
    slots.set(t.slot,entry);
    paths = null;
    fallback.visible = surveyed === 0;
    return entry.detail?.pier;
  }
  return {
    install,
    get pier() { return passage?.detail?.pier; },
    get surveyReady() {
      if (stopped || surveys.pending || (bridge && surveyChanged)) return false;
      required ??= standTiles();
      return required.every(key=>delivered.includes(key));
    },
    // The renderer and tug consume exactly the same resident centre lines.
    taxiPaths() {
      if (!paths) {
        paths = fallback.visible && !stopped ? taxiPaths.slice() : [];
        for (const { detail } of slots.values()) if (detail) paths.push(...detail.taxiPaths);
      }
      return paths;
    },
    apronMeshes() {
      const result=[];
      for(const {detail,near} of slots.values()) {
        if (!near || !detail) continue;
        const geometry=detail.root.getObjectByName('aprons')?.geometry;
        if(geometry?.index)result.push(geometry);
      }
      return result;
    },
    excludes(u,v) {
      return (owners.size && owners.has(anchorKey(u,v))) ||
        (!surveyed && (u-gate.x)**2 + (v-gate.z)**2 < 100**2) ||
        field.clearance.service.contains(u-x,v-z);
    },
    update(d) {
      if (surveys.pending) surveys.restore();
      if (bridge && surveyChanged && !stopped) connect();
      if (marginsChanged) updateMargins();
      const visible=d<8000;
      refreshLead(visible);
      if (verge) {
        // Streamed slots disappear before the 12/18 km resident fade.
        verge.visible=visible;
        verge.material.color.copy(field.palette.color);
        verge.material.opacity=field.palette.opacity;
      }
      for (const { detail } of slots.values()) if (detail) {
        detail.root.visible=visible;
        showDetails(detail,d,field.compact,field.palette);
      }
    },
    dispose() {
      if (stopped) return;
      stopped = true;
      paths = null;
      for (const slot of slots.keys()) clear(slot);
      if (verge) removeTile({root:verge},field);
      if (lead) removeTile({root:lead},field);
      verge=lead=null;
      field.poolMap?.dispose();
      // Usually the fallback still owns the field-wide material and is
      // released by game-terrain. A runway can preclude every fallback wall.
      if (field.facade && !fallback.getObjectByName('terminals')) {
        field.facade.map.dispose();
        field.facade.emissiveMap?.dispose();
        field.facade.dispose();
      }
    },
  };
}

/** The whole airport at once: behind a loading screen, where an old one leaves in the same frame, and for the
 *  departure of a free flight that comes back to it. */
export function gameAirfield(...args) { return drain(airfieldSteps(...args)); }

/** The same as a generator, for a mount in flight (vicinity.js). `object` must stay out of the scene until it returns. */
export function* airfieldSteps(object, field, airports, utm, nightK = 0, ctx) {
  const code = field?.icao || field?.id;
  const airport = code ? airports.find(a => a.icao === code) : airports[0];
  if (!airport?.runways?.length) return null;
  const { icao } = airport;
  const usable = airport.runways.filter(r => r?.ends?.length === 2 && r.width > 0 &&
    Number.isFinite(r.width) && r.ends.every(e => Number.isFinite(e?.x) && Number.isFinite(e?.z)) &&
    Math.hypot(r.ends[1].x - r.ends[0].x, r.ends[1].z - r.ends[0].z) > 0);
  if (!usable.length) return null;
  const runways = field?.regional ? usable : uniqueStrips(usable);
  const elevation = airport.elevation ?? field?.elevationM ?? runways[0].elevation ?? 0;
  const ends = runways.flatMap(r => r.ends);
  const x = (Math.min(...ends.map(e => e.x)) + Math.max(...ends.map(e => e.x))) / 2;
  const z = (Math.min(...ends.map(e => e.z)) + Math.max(...ends.map(e => e.z))) / 2;
  let radius = 0;
  if (field?.regional) {
    // Keep gameplay guidance. No strip geometry is allocated while the
    // original field is in view, even on the first frame at the gate.
    const gate=worldGate(airport,utm);
    for (const e of ends) radius=Math.max(radius,Math.hypot(e.x-x,e.z-z)+500);
    const marker=new THREE.Group();
    marker.name='regional-guidance-'+icao;
    marker.position.set(gate?.x??x,elevation,gate?.z??z);
    object.add(marker);
    const show=gate&&installGateSign(marker,gate,true,true);
    return { x,z,elevation,radius,gate,regional:field.regional,needsTiles:false,surveyReady:true,
      ...regionalApproach(object,field,runways,{icao,x,z,elevation,radius,utm,air:ctx?.air,
        renderer:ctx?.renderer??ctx?.nightRenderer},runwayGrain,nightK),
      excludes:()=>false, install(){},
      update(p,height){
        if(!gate)return;
        if(height && Math.hypot(p.x-gate.x,p.z-gate.z)<4000){
          gate.elevation=height(gate.x,gate.z);
          marker.position.y=gate.elevation+.16;
        }
        show(p,height);
      },
    };
  }
  const renderer=ctx?.renderer ?? ctx?.nightRenderer, air=ctx?.air;
  const strips = [], frames = runways.map(stripFrame), grain=runwayGrain();
  const stock=!!renderer?.isWebGPURenderer;
  const plan = residentPlan(icao,utm,frames);
  yield;
  const inStrip = (u, v, margin, paved) => frames.some(f => f.contains(u, v, margin, paved));
  for (const [i, frame] of frames.entries()) {
    const { ends: [a, b], width } = frame;
    frame.elevation = elevation;
    const dominant = frames.filter((f, j) => f.soft === frame.soft ? j < i : !f.soft);
    const surface = worldRunway(frame, dominant, grain, nightK,renderer);
    surface.name = icao + ' ' + a.ident + '/' + b.ident;
    object.add(surface);
    strips.push(surface);
    yield;
    for (const station of [frame.start,frame.finish]) {
      const e=frame.at(0,station);
      radius = Math.max(radius, Math.hypot(e.x - x, e.z - z) + width / 2 + 450);
    }
  }
  const gate = worldGate({ ...airport, runways: usable }, utm);
  if (gate) radius = Math.max(radius, Math.hypot(gate.x - x, gate.z - z) + 165);
  // A surveyed exit can round a runway end outside the default disk.
  // Allow the taxi line to continue to the adjacent tile. Do not enlarge
  // the terrain platform or admit distant aprons and terminal buildings.
  const taxiRadius = gate?.mapped && !plan ? radius + 180 : radius;
  yield;
  const showGate = gate && (yield* gateSignSteps(strips[0], gate, gate.mapped));
  if (gate) shareParkingPaint(strips[0],gate);
  // The approach arrow starts at the aircraft origin until the first
  // camera update. Initialise the parked state before exposing the group.
  showGate?.(gate);
  yield;
  const clearance = protectedAreas(x,z,frames,gate);
  const compact = field?.streamed || renderer?.capabilities?.maxTextureSize<8192 ||
    ['phone','tablet'].includes(ctx?.quality?.deviceClass) || globalThis.matchMedia?.('(pointer:coarse)').matches;
  const markings=strips.map(s=>s.getObjectByName('runway-markings')).filter(Boolean);
  const point=ctx?.infield && utm?.inv?.(gate?.x??x,-(gate?.z??z));
  const palette=infieldPalette(ctx?.infield,point,strips,frames);
  const site = { x, z, elevation, icao, shore:ctx?.shore, inStrip, gate, radius, taxiRadius, runways, airport, clearance, compact, renderer, air, stock, grain, palette };
  const mapped = plan && (yield* surfaceSteps(plan, utm, site, nightK));
  if (mapped) {
    site.radius = radius = Math.max(radius, mapped.reach + 80);
    object.add(mapped.root);
  }
  yield;
  const lighting = () => runwayLights(strips[0], frames, site, nightK, mapped);
  let lights = lighting();
  yield;
  // The spatial index is only needed during construction. An unusual
  // runway ownership change can still check the retained ground paths.
  if (mapped) mapped.offLane=null;
  const surveys=!mapped && gate ? surveyOwner(site,field?.streamed) : null;
  const release = ownStrips(object,field,runways,hidden=>{
    for (const [i,hide] of hidden.entries()) {
      frames[i].hidden=hide;
      const [verge,course]=strips[i].children;
      verge.visible=course.visible=!hide;
    }
    if (field?.streamed) object.visible=!hidden.every(Boolean);
    lights?.dispose();
    lights=lighting();
  },surveys);
  yield;
  const bridge = gateBridge(strips[0], gate);
  const hall = mapped && mapped.root.getObjectByName('terminals');
  if (bridge && hall && !mapped.blockedContact && mapped.contactRange) {
    // The four synchronous contact rays only need footprints within
    // reach. Keep the actual mesh as the bridge's visibility owner.
    const {start,count}=mapped.contactRange;
    hall.geometry.setDrawRange(start,count);
    try { bridge.connect([hall]); }
    finally { hall.geometry.setDrawRange(0,Infinity); }
  }
  if (mapped && gate?.mapped) {
    const stand=strips[0].getObjectByName('world-gate-'+icao);
    standApron(mapped.root.getObjectByName('taxiways') || mapped.root,site,standLead(gate,mapped.taxiPaths),stand,nightK);
  }
  yield;
  const stream = surveys ? airportStream(object, utm, site, strips[0], nightK, bridge, surveys, ctx?.focus) : null;
  if (gate && (!stream || !bridge)) standLighting(strips[0],nightK,renderer);
  const masks=new Map(), blocked=new Set();
  let disposed=false;
  return {
    x, z, elevation, radius, gate, needsTiles: !!stream,
    // The service camera shares the exact cut made for this apron. World
    // terminal panels are drawn even where no regional collider is present.
    inServiceArea(px,pz,pad=0){return clearance.service.contains(px-x,pz-z,-pad);},
    get surveyReady() { return !stream || stream.surveyReady; },
    get chaseCeiling() { return !disposed && (mapped?.pier || stream?.pier)?.chaseCeiling; },
    get cab() { return bridge?.cab || null; },
    apronMeshes() {return stream?.apronMeshes() || [];},
    taxiPaths() { return mapped?.taxiPaths || stream?.taxiPaths() || []; },
    install(t,data,city) {
      if (disposed || !Number.isInteger(t?.slot) || t.slot<0 || t.slot>=25 ||
          (data && (data.tile?.[0]!==t.x || data.tile?.[1]!==t.y))) return;
      const pier=stream?.install(t,data);
      if (!utm?.fwd || (!city && !masks.size)) return;
      // Optional third argument from uploads.onCity, before city.install.
      // Reuse only the slot's centre keys after settling the building mesh.
      const removed=masks.delete(t.slot);
      const grid=city && cityKeys(utm,t.x,t.y);
      let keys=city && cityConflicts(site,grid,city);
      if(city && pier){
        const key=pierSixKey(pier,site,grid,city);
        if(key!==undefined)(keys??=[]).push(key);
      }
      if (keys) masks.set(t.slot,keys);
      if (keys || removed) {
        blocked.clear();
        for (const list of masks.values()) for (const key of list) blocked.add(key);
      }
    },
    excludes(u, v) {
      if (disposed) return false;
      if (blocked.size && blocked.has(anchorKey(u,v))) return true;
      if (stream?.excludes(u,v)) return true;
      return inStrip(u, v, 55) || !!(mapped && (clearance.service.contains(u-x,v-z) ||
        mapped.contains(u - x, v - z)));
    },
    update(position) {
      if (disposed) return;
      showGate?.(position);
      const d = Math.hypot(x - position.x, z - position.z) - radius;
      if(d<12000)palette.update();
      stream?.update(d);
      bridge?.update();
      lights?.(d);
      for (const strip of strips) strip.visible = d < 40000;
      for (const paint of markings) paint.visible = d < (compact ? 16000 : 22000);
      if (mapped) {
        mapped.root.visible = d < 30000;
        showDetails(mapped,d,compact,palette);
      }
    },
    // All GPU resources belong to game-terrain's single disposal traversal.
    dispose() {
      if (disposed) return;
      disposed=true;
      release();
      bridge?.dispose();
      stream?.dispose();
      masks.clear();
      blocked.clear();
      strips.length = markings.length = 0;
    },
  };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildLights, updateLights } from '../../world-sf/airports_lights.js';
import { buildStructures } from '../../world-sf/airports_ground.js';
import { buildFloodPools } from '../../world-sf/airports_extras.js';
import { fieldNight, fieldReceiver } from '../../world-sf/airfield-night.js';
import { lightRamp } from '../../world-sf/airfield-ramp.js';
import { nightCoat } from '../../aircraft/night-skin.js';
import { endGlideslopeDeg } from '../../flight/fixedwing-autopilot.js';
import { isPavedSurface } from '../world-airports/runways.js';
import { fixtureMesh } from './airfield-lights.js';

// Type numbers and photometry come from airports_lights.js. Positions are
// relative to the field, headings in the projected chart (also at arrival).
const EDGE = 0, AMBER = 1, WHITE = 2, RED = 3, TOUCH = 4, THRESHOLD = 5;
const END = 6, APPROACH = 7, PAPI = 10, DIRECTIONAL = 21;
const BLUE = 11, GREEN = 12;

// The fixed head is one instanced mesh. Its tunnel and cab share a glass
// paint in ground/gate-bridge. Keep the steel posts and moving equipment
// dark, and light the existing windows without another mesh or texture.
function bridgeWindows(m,night) {
  m.defines={...m.defines,USE_UV:1};
  nightCoat(m,{edge:.2},{
    key:'world-bridge-night',
    head:'uniform vec3 bridgeGlass; uniform float bridgeNight;\n',
    uniforms:{bridgeGlass:{value:new THREE.Color(0x334e60)},bridgeNight:{value:night}},
    text:`
      vec3 tintDelta = diffuseColor.rgb - bridgeGlass;
      if (dot(tintDelta,tintDelta)<1e-6) {
        float pane = smoothstep(.01,.055,min(vUv.y,1.-vUv.y));
        float wash = .16 + .22*vUv.y + .14*smoothstep(.78,.9,vUv.y);
        totalEmissiveRadiance += bridgeNight * vec3(.88,.67,.48) * pane * wash;
      }
    `,
  });
}

// Match the fill used on grounded SF props. Preserve the stand allocator's
// original paint and alpha cutout, including all three nose-wheel bars.
export function standLighting(strip,night,renderer) {
  if (!(night>0)) return;
  for (const name of ['gate-lead-in','gate-underlay']) {
    const m=strip.getObjectByName(name)?.material;
    if (!m?.map || !m.isMeshStandardMaterial) continue;
    if (renderer?.isWebGLRenderer && fieldNight({nightK:night,renderer})) {
      if (m.emissiveMap!==m.map) fieldReceiver(m, name==='gate-lead-in');
      m.emissiveMap=m.map;
      m.emissive.setScalar(0);
      continue;
    }
    m.emissiveMap=m.map;
    m.emissive.setScalar(night*(name==='gate-lead-in' ? .15 : .035));
  }
  for (const name of ['gate-sign-support','gate-fixed-bridge']) {
    const m=strip.getObjectByName(name)?.material;
    if (m?.isMeshStandardMaterial && m.onBeforeCompile===THREE.Material.prototype.onBeforeCompile) {
      // The node library ignores onBeforeCompile on built-in materials.
      if (renderer?.isWebGPURenderer) m.emissive.setRGB(.025,.024,.023).multiplyScalar(night);
      else if (name==='gate-fixed-bridge') bridgeWindows(m,night);
      else nightCoat(m,{edge:.2});
    }
  }
}

// The programs of a stand: its painted lead-in and pad, sign, posts and fixed bridge
// (game-gate-sign.js, ground/gate-bridge.js). A flight over a city can meet
// its first stand long after the loading screen.
export function standPrograms(geometry,map,night,renderer) {
  const root=new THREE.Group();
  const add=(name,mesh)=>{mesh.name=name;root.add(mesh);return mesh;};
  for (const name of ['gate-lead-in','gate-underlay']) add(name,new THREE.Mesh(geometry,
    new THREE.MeshStandardMaterial({map,alphaTest:.42,roughness:.87}))).receiveShadow=true;
  for (const name of ['gate-sign-support','gate-fixed-bridge']) {
    const mesh=add(name,new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial(),0));
    mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(0),3);
    mesh.castShadow=true;
  }
  add('gate-sign',new THREE.Mesh(geometry,
    new THREE.MeshBasicMaterial({map,toneMapped:false,fog:false})));
  // The approach arrow has no normals, and three keys its programs by that.
  add('gate-arrow',new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position',geometry.getAttribute('position')),
    new THREE.MeshBasicMaterial({toneMapped:false,fog:false})));
  standLighting(root,night,renderer);
  return root.children.slice();
}

// Borrow the SF falloff for light escaping from a terminal onto the ramp.
// z14 does not provide surveyed mast locations. Do not install any mast or
// point source. Keep apron estimates on measured pads. Only a verified
// elevated passage supplies overhead samples for a lane.
export function apronSpill(fronts,space,field,resident,night,surfaces,overhead) {
  if (!(night>.04) || !(fronts?.length || overhead?.length)) return;
  const {compact,gate,x,z}=field;
  const limit=resident ? (compact?12:36) : (compact?3:7);
  const floods=[];
  function add(u,v) {
    if (!space.apron(u,v) || !space.offLane(u,v,14) || field.inStrip(x+u,z+v,50)) return false;
    if (floods.some(([a,b])=>(u-a)**2+(v-b)**2<70**2)) return false;
    if (!space.apron(u+5,v) || !space.apron(u-5,v) || !space.apron(u,v-5) || !space.apron(u,v+5)) return false;
    floods.push([u,v]);
    return true;
  }
  if (fronts?.length && resident && gate.mapped) add(gate.stop.x-x,gate.stop.z-z);
  for (const hit of fronts || []) {
    if (floods.length>=limit) break;
    const {u,v}=hit.edge;
    for (const d of [31,43,20]) if (add(hit.x+d*v,hit.z-d*u)) break;
  }
  if (surfaces && field.renderer?.isWebGLRenderer && fieldNight({nightK:night,renderer:field.renderer})) {
    // A fitted elevated passage can spill light over the taxiway below.
    // Use the same receiver for the ground and the moving aircraft.
    if (overhead && night>.5) floods.push(...overhead);
    lightRamp(floods,surfaces,()=>0,.62);
    return;
  }
  if (!floods.length) return;
  if (!globalThis.CanvasRenderingContext2D?.prototype?.createRadialGradient &&
      !globalThis.document?.createElement('canvas')?.getContext?.('2d')?.createRadialGradient) return;
  const mesh=buildFloodPools({origin:[0,0],floods},{terrain:{getHeight:()=>-.07}});
  // The SF module caches its texture globally. Keep that handle outside
  // the World's disposal traversal, sharing just the underlying image.
  mesh.material.map=field.poolMap ??= mesh.material.map.clone();
  mesh.name='apron-light-spill';
  mesh.userData.setNight(night*.62);
  return mesh;
}

function photometry(lights,{elevation,air},night,range) {
  const meshes = [lights], state = {day:1-night, air:Number.isFinite(air?.haze) ? air : null};
  lights.userData.elevation = elevation;
  // The five-argument host can build the WebGL candela variant before
  // the renderer is known. Retain its WebGL program key and explicitly
  // resolve the SF node port on gpu.html and its WebGL2 backend.
  lights.material.userData.nodeKey='apt-lights';
  lights.material.uniforms.uFarFade.value = range;
  // Obtain the actual viewport and projection only on a visible draw.
  // No renderer dependency at construction, including worker-side tests.
  lights.onBeforeRender = (renderer,scene,camera) => {
    if (!(camera?.fov>0) || !renderer?.getDrawingBufferSize) return;
    state.time = performance.now()*.001;
    state.renderer = renderer;
    state.camera = camera;
    updateLights(meshes,state);
    state.renderer = state.camera = null;
  };
}

function omniLights(pos,types,field,night) {
  const flags=new Uint8Array(types.length);
  const lights=buildLights({icao:field.icao,radius:field.radius,origin:[0,0]},{
    'lights.pos':pos,'lights.type':types,'lights.mode':flags,'lights.hdg':flags,'lights.param':flags,
  },{terrain:{getHeight:()=>0},nightK:night,renderer:field.renderer});
  lights.count=types.length;
  photometry(lights,field,night,4500);
  return lights;
}

// Old worker replies and the existing provisional pad use x, height, z
// and a pair of fixture codes. The original billboard has no TSL port.
export function fieldFixtures(positions,fixtures,field,night) {
  if (!field.stock) return fixtureMesh(positions,fixtures);
  const pos=[], types=[];
  for (let i=0;i<positions.length;i+=3) {
    const kind=fixtures[types.length*2];
    pos.push(positions[i],positions[i+2],positions[i+1]);
    types.push(kind===3 ? BLUE : kind===5 ? GREEN : EDGE);
  }
  const lights=omniLights(pos,types,field,night);
  lights.name='station-lights';
  return lights;
}

export function taxiLights(lanes,space,field,resident,night) {
  const {x,z,compact} = field;
  const budget = resident ? (compact ? 1400 : 2950) : (compact ? 72 : 160);
  const length = lanes.reduce((n,l)=>n+l.at(-1).distance,0);
  const pos=[], types=[];
  // Carry spacing through small segments. Allocate a share to each
  // kilometre, including the far end of the last taxiway in a large hub.
  function trace(edge,step) {
    let next=step/2;
    for (const line of lanes) {
      for (let i=1;i<line.length;i++) {
        const a=line[i-1], b=line[i];
        if (next>=b.distance) continue;
        const d=b.distance-a.distance;
        if (d<=0) continue;
        const u=(b.x-a.x)/d, v=(b.z-a.z)/d;
        for (; next<b.distance; next+=step) {
          const px=a.x+u*(next-a.distance), pz=a.z+v*(next-a.distance);
          if (field.inStrip(x+px,z+pz,edge?20:5)) continue;
          if (edge) {
            for (const offset of [-14,14]) {
              const ex=px-v*offset, ez=pz+u*offset;
              if (!space.clear(ex,ez,13.1,3)) continue;
              pos.push(ex,ez,.21);
              types.push(BLUE);
            }
          } else if (!field.clearance.service.contains(px,pz,1)) {
            pos.push(px,pz,.055);
            types.push(GREEN);
          }
        }
      }
      next-=line.at(-1).distance;
    }
  }
  trace(false,Math.max(compact?45:30,length/Math.floor(budget*.56)));
  trace(true,Math.max(compact?79:55,length/Math.floor((budget-types.length)/2)));
  if (!types.length) return;
  const lights=omniLights(pos,types,field,night);
  lights.name='taxi-centerline';
  return lights;
}

function nearTaxi({x,z}, paths) {
  for (const path of paths) for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i], u = b.x-a.x, v = b.z-a.z;
    const t = THREE.MathUtils.clamp(((x-a.x)*u+(z-a.z)*v)/(u*u+v*v || 1),0,1);
    if ((x-a.x-u*t)**2 + (z-a.z-v*t)**2 < 17**2) return true;
  }
  return false;
}

// The program of the PAPI housings below: vertex colours, no instance tint.
export function papiProgram(geometry) {
  const shape=new THREE.BufferGeometry();
  for (const name of ['position','normal','uv']) shape.setAttribute(name,geometry.getAttribute(name));
  shape.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(0),3,true));
  const mesh=new THREE.InstancedMesh(shape,new THREE.MeshStandardMaterial({vertexColors:true}),0);
  mesh.castShadow=true;
  return mesh;
}

function papiStructures(meta,ctx) {
  // Keep the SF housing, instance matrices and one draw. Its lower
  // surface is at +.4 m. The outer two lamps can sit beyond the verge
  // over the -.35 m flat terrain, so both feet must reach that far.
  const group=buildStructures(meta,{},ctx);
  const mesh=group.children[0];
  const parts=[mesh.geometry];
  for (const x of [-.48,.48]) parts.push(new THREE.BoxGeometry(.1,.82,.2).translate(x,0,0));
  const geometry=mergeGeometries(parts);
  // Darken only the optical face, facing the same way as the SF beam.
  const normals=geometry.attributes.normal;
  const color=new Uint8Array(normals.count*3).fill(255);
  for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
    if (normals.getZ(i)<-.99) color.fill(39,i*3,i*3+3);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(color,3,true));
  mesh.material.vertexColors=true;
  mesh.geometry=geometry;
  mesh.computeBoundingSphere();
  for (const part of parts) part.dispose();
  return group;
}

export function runwayLights(strip, frames, field, night, survey, plan) {
  if(plan)return plan.types.length?placeRunwayLights(strip,frames,field,night,plan):null;
  const {x,z,gate,compact} = field;
  // Only the stand link is absent from the indexed taxi lanes.
  const offLane=survey?.offLane, paths=survey?.taxiPaths, last=paths?.at(-1);
  const check=offLane ? (last?.apronExit ? [last] : null) : paths;
  const pos = [], types = [], headings = [], params = [], papi = [];
  const bars=[];
  let used=0;
  function emit(p,h,kind,dir,param) {
    pos.push(p.x-x, p.z-z, h);
    types.push(kind);
    headings.push(dir);
    params.push(param);
  }
  const budget = compact ? 2400 : 5200;
  const paved = frames.filter(f => !f.hidden && !f.soft && f.lit !== false);
  if (!paved.length) return;
  const sparse = compact || paved.reduce((n,f) => n+f.length,0) > 18000;
  const share = Math.floor(budget/paved.length);
  for (const [index,frame] of paved.entries()) {
    const limit = (index+1)*share;
    const {width,length,ends,start,finish} = frame, half = width/2, span=finish-start;
    const precision = length >= 1800 && width >= 29 && isPavedSurface(frame.surface);
    const heading = frame.heading*180/Math.PI+360;
    const forward = heading%360, back = (heading+180)%360;
    const dominant = paved.slice(0,index);
    const blocked = p => dominant.some(f => f.contains(p.x,p.z,1));
    function lamp(p, h, kind, dir = -1, param = 0, bar) {
      if (blocked(p) || used >= limit) return;
      used++;
      if (bar) bar.points.push(p);
      else emit(p,h,kind,dir,param);
    }
    // Preserve threshold and slope guidance before spending the remaining
    // per-runway budget on dense inset lights.
    for (const [end,e] of ends.entries()) {
      const dir = end ? forward : back, reverse = end ? back : forward;
      const at = (u,s) => end ? frame.at(-u,length-s) : frame.at(u,s);
      const offset=end?finish-length:-start;
      const n = THREE.MathUtils.clamp(Math.floor(width/3),4,share < 180 ? 8 : 22);
      for (let i=0; i<=n; i++) {
        const u=(i/n-.5)*(width-2);
        lamp(at(u,.3),.10,THRESHOLD,dir);
        lamp(at(u,.3-offset),.10,END,reverse);
      }
      let first=true;
      for (let s=30; s<=270; s+=30) {
        if (Math.abs(s-offset)<2) continue; // Keep clear of the red end bar.
        const count = share < 400 ? (s === 150 ? 2 : 0) : (s === 150 ? 5 : 1);
        // A displaced threshold leaves real pavement behind it. Only the
        // generic outer bars depend on the current shore survey.
        const bar=field.shore && s>offset ? {first,dir,points:[],hidden:false} : null;
        for (let j=-count; j<=count; j++) {
          const p = at(2.1*j,-s);
          if (!frames.some(f=>f!==frame && f.contains(p.x,p.z,3))) lamp(p,s<=offset ? .05 : .32,APPROACH,dir,0,bar);
        }
        if(bar?.points.length){bars.push(bar);first=false;}
      }
      if (!precision) continue;
      // Simulator aid, not an AIP facility record. Put the optical origin
      // on the flight model's slope to the 300 m aim point, 0.9 m AGL.
      const slope = endGlideslopeDeg(e) ?? 3;
      const station = 300 - .9/Math.tan(slope*Math.PI/180);
      const angles = [.5,.17,-.17,-.5];
      for (const side of [-1,1]) {
        const row = angles.map((_,j)=>at(side*(half+15+9*j),station));
        if (row.some(p=>frames.some(f=>f!==frame && f.contains(p.x,p.z,5)) ||
          (gate && (p.x-gate.x)**2+(p.z-gate.z)**2 < 140**2) ||
          (offLane && !offLane(p.x-x,p.z-z,17)) || (check && nearTaxi(p,check)))) continue;
        for (const [j,p] of row.entries()) {
          lamp(p,.9,PAPI,dir,slope+angles[j]);
          // A streaming tile can still reveal a taxi lane. Do not put
          // physical housings on unsurveyed ground.
          if (paths) papi.push([p.x-x,p.z-z,dir]);
        }
        break;
      }
    }
    const n = Math.max(2, Math.min(Math.ceil(span/(share < 400 ? 90 : 60)),
      1 + Math.floor((limit-used)/3)));
    const amber = Math.min(span/3,610);
    for (let i=1; i<n; i++) for (const side of [-1,1]) {
      const s = span*i/n, p = frame.at(side*(half+1),start+s);
      if (Math.min(s,span-s) >= amber) lamp(p,.34,EDGE);
      else {
        lamp(p,.34,s<amber ? AMBER : DIRECTIONAL,forward);
        lamp(p,.34,s<amber ? DIRECTIONAL : AMBER,back);
      }
    }
    if (!precision || width < 44) continue;
    const ideal = sparse ? 30.48 : 15.24;
    const count = Math.min(Math.floor(span/ideal), 1 + Math.floor((limit-used)/2));
    if (count < span/61) continue;
    const step = span/count;
    for (let i=1; i<count; i++) {
      const s = i*step, p = frame.at(.6,start+s);
      const color = rem => rem < 305 || (rem < 914 && i%2) ? RED : WHITE;
      lamp(p,.05,color(span-s),back);
      lamp(p,.05,color(s),forward);
    }
    if (sparse) continue;
    for (let k=1; k<=30 && k*30.48 < length/2 && used+12 <= limit; k++) {
      for (const side of [-1,1]) for (let j=0; j<3; j++) {
        const u = side*(10.97+j*1.52);
        lamp(frame.at(u,k*30.48),.05,TOUCH,back);
        lamp(frame.at(u,length-k*30.48),.05,TOUCH,forward);
      }
    }
  }
  // Reserve the exact same budget, but keep the movable part contiguous.
  const fixed=types.length;
  for(const bar of bars)for(const p of bar.points)emit(p,.32,APPROACH,bar.dir,0);
  return placeRunwayLights(strip,frames,field,night,{pos,types,headings,params,papi},bars,fixed);
}

export function approachShore(floor,utm) {
  // The airport pad deliberately overrides isWater for the flight model.
  // A generated off-pavement light needs support from the visible shore.
  return {time:0,water(x,z,elevation){
    // A mapped channel is authoritative even while the photo ring is empty.
    const point=utm.inv(x,-z),wet=floor.water(point);
    return wet && Math.abs(elevation)<=8 && floor.beach(point) ? false : wet;
  }};
}

// Only the generated bar suffix can change as detailed water pages arrive.
// Keep real threshold/edge/PAPI lights and surveyed regional plans untouched.
// A wet lamp interrupts the whole row and all further rows on that end.
function approachSupport(geometry,{shore,elevation},bars,fixed) {
  let next=0,backup;
  return () => {
    if(shore.time<next)return;
    next=shore.time+.35;
    let changed=false,hidden=false;
    for(const bar of bars){
      if(bar.first)hidden=false;
      if(!hidden){
        let known=true;
        for(const p of bar.points){
          const wet=shore.water(p.x,p.z,elevation);
          if(wet){hidden=true;break;}
          if(wet==null)known=false;
        }
        if(!known && bar.hidden)hidden=true;
      }
      if(hidden!==bar.hidden){bar.hidden=hidden;changed=true;}
    }
    if(!changed)return;
    // Lazily retain only the original suffix on affected coastal strips.
    // Reuse the single SF light draw and the same GPU allocations.
    backup??=Object.values(geometry.attributes).filter(a=>a.isInstancedBufferAttribute)
      .map(a=>[a,a.array.slice(fixed*a.itemSize)]);
    for(const [a,source] of backup){
      const start=fixed*a.itemSize;
      let read=0,write=start;
      for(const bar of bars){
        const end=read+bar.points.length*a.itemSize;
        if(!bar.hidden){a.array.set(source.subarray(read,end),write);write+=end-read;}
        read=end;
      }
      geometry.instanceCount=write/a.itemSize;
      a.clearUpdateRanges();
      if(write>start){a.addUpdateRange(start,write-start);a.needsUpdate=true;}
    }
  };
}

function placeRunwayLights(strip,frames,field,night,{pos,types,headings,params,papi},bars,fixed){
  const {x,z,icao,radius}=field;
  const arrays = { 'lights.pos':pos, 'lights.type':types, 'lights.hdg':headings,
    'lights.param':params, 'lights.mode':new Uint8Array(types.length) };
  const meta = {icao,origin:[0,0],radius,papi};
  const ground=field.grade ? (u,v)=>field.grade.height(x+u,z+v)-field.elevation : ()=>0;
  const ctx = {terrain:{getHeight:ground}, nightK:night, renderer:field.renderer};
  const lights = buildLights(meta,arrays,ctx);
  // The chart-aligned parent cancels the first strip rotation. All of
  // the airport's directional lenses share one draw and the SF shader.
  const root = new THREE.Group();
  root.position.set(frames[0].across(x,z),0,-frames[0].along(x,z));
  root.rotation.y = frames[0].heading;
  strip.add(root);
  root.add(lights);
  const units = papi.length && papiStructures(meta,ctx);
  if (units) root.add(units);
  photometry(lights,field,night,16000);
  const support = bars?.length ? approachSupport(lights.geometry,field,bars,fixed) : null;
  function update(d) {
    lights.visible = d < 16000;
    if (lights.visible) support?.();
    if (units) units.visible = d < 2400;
  }
  // Only needed when an overlapping neighbour mounts or leaves. The
  // ordinary lifetime belongs to game-terrain's final scene traversal.
  update.dispose = () => {
    root.removeFromParent();
    root.traverse(m=>{
      m.geometry?.dispose();
      m.material?.dispose();
      if (m.isInstancedMesh) m.dispose();
    });
  };
  return update;
}

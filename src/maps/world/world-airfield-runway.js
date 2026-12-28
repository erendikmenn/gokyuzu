import * as THREE from 'three';
import { depthBias } from '../../world-sf/airports_ground.js';
import { fieldNight, fieldReceiver } from '../../world-sf/airfield-night.js';
import { isPavedSurface } from '../world-airports/runways.js';
import { runwayPaint } from './world-airfield-paint.js';
import { stockVerge } from './world-airfield-stock.js';

// The catalogue mixes three-letter surface codes with full names and
// condition suffixes. Match the leading material only. Asphalt with a
// grass extension is still paved, and missing data keeps the old fallback.
function soilColor(surface) {
  if (/^(?:ICE|SNOW|BLUE ICE)(?:$|[ /-])/i.test(surface)) return 0xcbd8de;
  if (/^(?:GRAVEL|GRVL|GRV|GVL|GRE|CRUSHED ROCK|CORAL|COR)(?:$|[ /-])/i.test(surface)) return 0x8a8378;
  if (/^(?:GRASS|GRAS|GRS|TURF|SOD|ERBA|TORF)(?:$|[. /-])/i.test(surface)) return 0x767a4f;
  if (/^(?:SAND|SAN|HARD SAND|SALT|CALICHE)(?:$|[ /-])/i.test(surface)) return 0xb3a181;
  if (/^(?:GROUND|UNPAVED|DIRT|EARTH|SOIL|CLAY|CLA|LATERITE|LAT|GRADED EARTH|TRTD-DIRT|OILED DIRT|TREATED DIRT)(?:$|[? /-])/i.test(surface)) return 0x998365;
  return null;
}

export function stripFrame({ ends, width, surface, lit }) {
  const [a,b] = ends, length = Math.hypot(b.x-a.x, b.z-a.z);
  const dx = (b.x-a.x)/length, dz = (b.z-a.z)/length;
  const along = (x,z) => (x-a.x)*dx + (z-a.z)*dz;
  const across = (x,z) => (z-a.z)*dx - (x-a.x)*dz;
  const frame = {
    ends, width, length, start:0, finish:length, surface, lit, soft: soilColor(surface)!==null, heading: Math.atan2(dx,-dz),
    dx, dz, along, across,
    at: (u,s) => ({x:a.x - dz*u + dx*s, z:a.z + dx*u + dz*s}),
    contains(x,z,margin,paved=true) {
      const s = along(x,z);
      return s > (paved?frame.start:0)-margin && s < (paved?frame.finish:length)+margin &&
        Math.abs(across(x,z)) < width/2+margin;
    },
  };
  return frame;
}

const hard = surface => isPavedSurface(surface) || /^PAVED$/i.test(surface);

// A reported extension or magnetic renumbering need not have the original
// pair of endpoints (LFPK, MYIG). Require the centre of the other strip
// to remain within this strip right through both thresholds. Preserve
// distinct parallel suffixes, adjacent grass lanes and shallow crossings.
function repeats(frame,runway) {
  let [a,b]=runway.ends;
  if (frame.along(a.x,a.z)>frame.along(b.x,b.z)) [a,b]=[b,a];
  const shift=Math.max(Math.abs(frame.along(a.x,a.z)),Math.abs(frame.along(b.x,b.z)-frame.length));
  const u=frame.across(a.x,a.z), v=frame.across(b.x,b.z);
  const offset=Math.max(Math.abs(u),Math.abs(v));
  const width=Math.min(frame.width,runway.width);
  if (shift<1 && offset<1) return true;
  const old=/^(\d\d?)([LCR]?)$/i.exec(frame.ends[0].ident);
  const current=/^(\d\d?)([LCR]?)$/i.exec(a.ident);
  if (old && current && old[2] && current[2] && old[2]!==current[2]) return false;
  if (shift<Math.min(40,frame.length*.05) && offset<width*.2) return true;
  if (!old || !current || !hard(frame.surface) || !hard(runway.surface)) return false;
  const delta=Math.abs(Number(old[1])-Number(current[1]));
  return (delta<=1 || delta===35) && width>.75*Math.max(frame.width,runway.width) &&
    shift<frame.length*.15 && offset<width*.44 && Math.abs(u-v)<frame.length*.017;
}

export function uniqueStrips(runways) {
  const result=[], frames=[];
  for (const r of runways) {
    // NZHN's obsolete parallel record is 55 m from the retained grass
    // axis. The source explicitly marks it as deleted in the surface
    // column. Do not widen the geometric match to catch that one entry.
    if (r.surface==='DELETE DUPLICATE' && runways.some(p=>p.surface!==r.surface)) continue;
    if (frames.some(f=>repeats(f,r))) continue;
    result.push(r);
    frames.push(stripFrame(r));
  }
  return result;
}

// A secondary runway loses only its intersection with a dominant strip.
// Express the four half-planes in the secondary strip's local coordinates
// before making Float32 buffers, even for remote arrival fields.
function crossing(frame, other) {
  const [a] = frame.ends, c = frame.dx*other.dx + frame.dz*other.dz;
  const s = frame.dx*other.dz - frame.dz*other.dx;
  const x = other.across(a.x,a.z), y = other.along(a.x,a.z);
  const planes = [
    [c,-s, x + other.width/2], [-c,s, other.width/2 - x],
    [s,c, y-other.start], [-s,-c,other.finish - y],
  ];
  if (planes.some(([u,v,k]) => k + Math.abs(u)*frame.width/2 + v*(v>0?frame.finish:frame.start) <= 0)) return null;
  return planes;
}

function subtract(points, planes, out) {
  for (const [u,v,k] of planes) {
    const inside = [], outside = [];
    let a = points.at(-1), da = u*a[0]+v*a[1]+k;
    for (const b of points) {
      const db = u*b[0]+v*b[1]+k;
      if ((da < 0) !== (db < 0)) {
        const t = da/(da-db), p = [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
        inside.push(p);
        outside.push(p);
      }
      (db < 0 ? outside : inside).push(b);
      a = b;
      da = db;
    }
    if (outside.length >= 3) out.push(outside);
    if (inside.length < 3) return;
    points = inside;
  }
  return points;
}

// A few local strips bend through an intersection. Cut their pavement
// and paint on the same stations. Otherwise a long edge stripe could
// run straight through a hump in the concrete.
const section=5;
function sections(pieces){
  const out=[];
  for(let p of pieces){
    const stations=p.map(q=>q[1]);
    const lo=section*(1+Math.floor(Math.min(...stations)/section)), hi=Math.max(...stations);
    for(let s=lo;p && s<hi;s+=section)p=subtract(p,[[0,1,-s]],out);
    if(p)out.push(p);
  }
  return out;
}

function stripGeometry(frame, crossings, paint) {
  const {width,length,start,finish} = frame;
  const pos = [], uv = [], normals = [], faces = [];
  function quad(points) {
    let pieces = [points];
    for (const planes of crossings) {
      const out = [];
      for (const p of pieces) subtract(p, planes, out);
      pieces = out;
    }
    if(frame.offset)pieces=sections(pieces);
    for (const p of pieces) {
      const i = pos.length/3;
      for (const [x,s] of p) {
        pos.push(x, frame.offset?.(s)??0, length/2-s);
        uv.push(x/width+.5, s/length);
        normals.push(0,1,0);
      }
      for (let k = 2; k < p.length; k++) faces.push(i,i+k-1,i+k);
    }
  }
  if (paint && frame.aids?.some(end=>end.offset)) {
    // Only the landing threshold and its stencil move. The physical
    // pavement, runway-end lights and reported runway length stay put.
    const [a,b]=frame.aids;
    runwayPaint({...frame,start:-a.offset,finish:finish-a.offset,length:length-a.offset-b.offset},
      p=>quad(p.map(([x,s])=>[x,s+a.offset])));
  } else if (paint) runwayPaint(frame, quad);
  else quad([[-width/2,start],[width/2,start],[width/2,finish],[-width/2,finish]]);
  const geometry = new THREE.BufferGeometry();
  geometry.parameters = {width,height:length};
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);
  return geometry;
}

// One shared two-channel aggregate tile instead of a 4096 px baking target
// per runway. Macro wear, longitudinal pours, touchdown rubber and paint
// retain their metre scale on a long runway and through mip transitions.
const wear = /* glsl */`
  vec2 metres = (vRoughnessMapUv - vec2(.5,0.)) * stripSize;
  vec2 pixel = max(fwidth(metres),vec2(.001));
  float grit = texture2D(roughnessMap,metres/8.2).r - .5;
  float cloud = texture2D(roughnessMap,metres/137.).g - .5;
  float roughnessFactor = clamp(roughness + .18*grit + .17*cloud,.54,1.);
  diffuseColor.rgb *= 1. + .39*grit + .43*cloud;
  #ifdef WORLD_SOFT
    float row = smoothstep(.03,.07,fract(metres.x/5.));
    diffuseColor.rgb *= .93 + .07 * row;
  #else
    float lateral = abs(metres.x);
    float along = min(metres.y,stripSize.y-metres.y);
    float streak = texture2D(roughnessMap,metres/vec2(6.2,119.)).g;
    float bogies = 1. - smoothstep(.65,3.7,abs(lateral - min(4.,stripSize.x*.127)));
    float rub = smoothstep(82.,315.,along)*(1.-smoothstep(385.,1240.,along));
    rub *= (.18 + .82*bogies) * (1.-smoothstep(7.,15.,lateral)) * (.18 + .82*streak);
    #ifdef WORLD_PAINT
      diffuseColor.rgb *= 1. - .72*rub;
    #else
      vec2 span = vec2(7.62,worldJoint);
      vec2 seam = abs(fract(metres/span+.5)-.5)*span;
      vec2 joint = (1.-smoothstep(vec2(.015),vec2(.075)+pixel*.36,seam))*(1.-smoothstep(vec2(.1),vec2(.7),pixel));
      float lane = fract(dot(floor(metres/span),vec2(.351,.719)));
      float cut = (1.-smoothstep(.055,.22,abs(fract(metres.y*5.)-.5)))*(1.-smoothstep(.03,.16,pixel.y));
      diffuseColor.rgb *= .958 + .084*lane - .14*max(joint.x,joint.y) - .15*cut;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.018,.018,.02),rub*.93);
      roughnessFactor = mix(roughnessFactor,.63,rub);
    #endif
  #endif
`;

function courseMaterial(frame, grain, night, paint, renderer) {
  const stock=!!renderer?.isWebGPURenderer;
  const receive = fieldNight({nightK:night,renderer});
  const concrete = /^CON/i.test(frame.surface);
  const color = paint ? 0xe6e5db : frame.soft ? soilColor(frame.surface) : concrete ? 0x928e86 : 0x595b5d;
  const mat = new THREE.MeshStandardMaterial({color, roughness:paint ? .68 : .91, roughnessMap:grain});
  if (paint && !receive) mat.emissive.setHex(0xfff4da).multiplyScalar(.034*night);
  mat.name = paint ? 'world-strip-paint' : frame.soft ? 'world-strip-soft' : 'world-strip-course';
  if (stock) return mat;
  mat.defines = {...mat.defines, ...(paint ? { WORLD_PAINT:1 } : frame.soft ? { WORLD_SOFT:1 } : {})};
  mat.onBeforeCompile = shader => {
    shader.uniforms.stripSize = {value:new THREE.Vector2(frame.width,frame.length)};
    shader.uniforms.worldJoint = {value:concrete ? 7.5 : 167};
    shader.fragmentShader = 'uniform vec2 stripSize; uniform float worldJoint;\n' +
      shader.fragmentShader.replace('#include <roughnessmap_fragment>',wear);
  };
  if (paint) depthBias(mat,5);
  return receive ? fieldReceiver(mat, paint) : mat;
}

// A regional departure can have no World runway in view. Keep all strip
// programs linked even when the last nearby airport has left the window.
// No tarmac canvas, mesh data or airport records are needed to compile.
export function runwayPrograms(night=0,renderer) {
  const root=new THREE.Group();
  root.visible=false;
  root.name='world-runway-programs';
  const grain=new THREE.Texture(), geometry=new THREE.PlaneGeometry(1,1);
  for (const [soft,paint] of [[false,false],[false,true],[true,false]]) {
    const frame={width:45,length:3000,surface:soft?'GRS':'ASP',soft};
    const mesh=new THREE.Mesh(geometry,courseMaterial(frame,grain,night,paint,renderer));
    mesh.receiveShadow=true;
    root.add(mesh);
  }
  root.add(vergeMesh({width:45,start:0,finish:3000,soft:false},grain,false,geometry));
  return root;
}

// Feather the physical strip into the imagery without extending pavement.
function vergeMaterial({width,span,w,h,soft,surface,taxi},grain,stock) {
  const color=soft ? soilColor(surface) : 0x797c55;
  const material=new THREE.MeshStandardMaterial({color,roughnessMap:grain,roughness:.95});
  material.name='world-strip-verge';
  // The horizon fade puts the survey terrain in the transparent queue
  // at order -2000. An opaque blend gets covered by it. Test strictly in
  // front so a distant runway or paint at equal depth always wins.
  material.transparent=true;
  material.depthFunc=THREE.LessDepth;
  material.depthWrite=false;
  material.blending=THREE.CustomBlending;
  material.blendSrc=THREE.SrcAlphaFactor;
  material.blendDst=THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha=THREE.OneFactor;
  if (!stock) material.onBeforeCompile=shader=>{
    shader.uniforms.vergeSize={value:new THREE.Vector4(w,h,width,span)};
    // A negative radius selects the taxi lane on the shared program.
    shader.uniforms.shoulderWidth={value:taxi ? -width/2 : soft ? 0 : Math.min(5.8,width*.14)};
    shader.vertexShader='varying vec2 localVerge;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nlocalVerge=position.xz;');
    shader.fragmentShader='varying vec2 localVerge; uniform vec4 vergeSize; uniform float shoulderWidth;\n'+
      shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        vec2 metres=(vRoughnessMapUv-.5)*vergeSize.xy;
        vec2 edge=vergeSize.xy*.5-abs(metres);
        vec2 outside=abs(metres)-vergeSize.zw*.5;
        if (shoulderWidth<0.) metres=localVerge;
        // Rotate the infield grain off the chart grid and keep it in a
        // single local metre frame across intersections and tile seams.
        metres=mat2(.93,.37,-.37,.93)*metres;
        vec2 gravel=texture2D(roughnessMap,metres/13.).rg-.5;
        float cloud=texture2D(roughnessMap,metres/193.).g-.5;
        float row=texture2D(roughnessMap,metres/vec2(41.,751.)).g-.5;
        float shade=.4*gravel.r+.25*gravel.g+.66*cloud+.22*row;
        float rim=min(edge.x/24.,edge.y/34.);
        if (shoulderWidth<0.) {
          float d=length(2.*vRoughnessMapUv-1.);
          rim=clamp((1.-d)/.53,0.,1.);
          float worn=1.-smoothstep(13.,18.,-shoulderWidth*d+.7*gravel.r);
          diffuseColor.rgb*=mix(vec3(.76,.86,.8),vec3(.77,.71,.57),worn);
        }
        diffuseColor.a*=smoothstep(0.,1.,rim+clamp(shade,-.4,.4)*min(rim,1.-rim));
        diffuseColor.rgb*=1.+clamp(shade,-.49,.52);
        if (shoulderWidth>0.) {
          float band=1.-smoothstep(-.42,.5,max(outside.y,outside.x-shoulderWidth)+.42*gravel.g);
          vec3 aggregate=vec3(.088,.086,.083)*(1.+.42*gravel.r+.32*row+.24*cloud);
          diffuseColor.rgb=mix(diffuseColor.rgb,aggregate,band);
        }
        float roughnessFactor=roughness;
      `);
  };
  return material;
}

// Keep the opaque inner margin just outside the mapped 26 m lane.
// The last 30 m blend away, including across the short rounded ends.
export const taxiBorder=Object.freeze({radius:57,cap:34});
let stockMask;

// The existing aggregate, lighting and prewarmed verge shader cover
// all lanes in a chart in a single draw. No extra surveyed pavement.
export function taxiShoulder(geometry,grain,stock) {
  const detail=geometry.getAttribute('detail');
  const uv=new Uint8Array(detail.count*2);
  for(let i=0;i<detail.count;i++) {
    uv[i*2]=Math.round(detail.getX(i)*255);
    uv[i*2+1]=Math.round(detail.getY(i)*255);
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2,true));
  geometry.deleteAttribute('detail');
  const width=taxiBorder.radius*2,span=taxiBorder.cap*2;
  const material=vergeMaterial({width,span,w:width,h:span,taxi:true},grain,stock);
  material.name='world-taxi-verge';
  if (stock) {
    // The stock WebGPU node library ignores custom GLSL.
    const s=32;
    if (!stockMask) {
      stockMask=new Uint8Array(s*s*4);
      for(let y=0;y<s;y++) for(let x=0;x<s;x++) {
        const d=Math.hypot(2*x/(s-1)-1,2*y/(s-1)-1);
        const a=1-THREE.MathUtils.smoothstep(d,.47,1);
        stockMask.set([192,220,204,Math.round(255*a)],4*(y*s+x));
      }
    }
    const map=new THREE.DataTexture(stockMask,s,s,THREE.RGBAFormat);
    map.magFilter=map.minFilter=THREE.LinearFilter;
    map.needsUpdate=true;
    material.map=map;
  }
  return material;
}

function vergeMesh({width,finish,start,soft,surface,offset},grain,stock=false,warm) {
  const span=finish-start;
  const w=Math.max(54,width+14)+48,h=span+50+68;
  const material=vergeMaterial({width,span,w,h,soft,surface},grain,stock);
  const rows=offset?Math.ceil(h/section):1;
  const geometry=warm ?? (stock ? stockVerge(w,h,width,span,soft,material,rows) :
    new THREE.PlaneGeometry(w,h,1,rows).rotateX(-Math.PI/2));
  if(offset){
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++)p.setY(i,offset((finish+start)/2-p.getZ(i)));
  }
  const verge=new THREE.Mesh(geometry,material);

  // Below the short exit of an open stand (-.095), above terrain (-.35).
  verge.position.set(0,-.14,-(finish+start)/2);
  verge.receiveShadow=true;
  verge.renderOrder=-4;
  return verge;
}

export function worldRunway(frame, dominant, grain, night, renderer) {
  const stock=!!renderer?.isWebGPURenderer;
  const {length,ends,heading,soft} = frame;
  const root = new THREE.Group();
  root.rotation.y = -heading;
  root.position.set(ends[0].x, frame.elevation, ends[0].z);
  const verge=vergeMesh(frame,grain,stock);
  const crossings = dominant.map(other => crossing(frame,other)).filter(Boolean);
  const course = new THREE.Mesh(stripGeometry(frame,crossings,false), courseMaterial(frame,grain,night,false,renderer));
  course.position.z = -length/2;
  course.renderOrder = 5;
  course.receiveShadow = true;
  root.add(verge,course);
  if (!soft) {
    const paint = new THREE.Mesh(stripGeometry(frame,crossings,true), courseMaterial(frame,grain,night,true,renderer));
    paint.name = 'runway-markings';
    paint.position.y = .014;
    paint.receiveShadow = true;
    paint.renderOrder = 6;
    course.add(paint);
  }
  return root;
}

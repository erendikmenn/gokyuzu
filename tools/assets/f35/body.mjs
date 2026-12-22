// Original Gökyüzü airshow sculpture. The sections are painted by eye in scene
// units. The long raised shoulder, warm glazing and single tailpipe carry the
// silhouette all the way down to the stand-in.
import * as THREE from 'three';
import { mix } from '../lib/airframe.mjs';
import { coords } from './livery.mjs';

const PI = Math.PI;
const blend = (a, b, t) => a + (b - a) * t;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
const pal = (str, mult) => new THREE.Color(str).multiplyScalar(mult).toArray();
const dark = '#232732', seam = '#414550', rim = '#9d9d98';
export const eye = [0, 1.28, -3.72];

// Fore-aft, half width at the crease, crease height, crown and belly.
// The section below the crease is fuller than the upper one at the nose.
const body = [
  [-8.14,.008, .357, .363, .351],
  [-7.84,.224, .356, .451, .134],
  [-7.25,.466, .349, .558,-.139],
  [-6.71,.620, .341, .642,-.339],
  [-5.87,.816, .336, .771,-.543],
  [-4.92,.917, .329, .883,-.723],
  [-3.92,1.04, .327, .960,-.816],
  [-3.05,1.11, .306,1.013,-.916],
  [-2.06,1.22, .260,1.092,-.973],
  [-1.10,1.25, .229,1.052,-.984],
  [ 0.30,1.29, .195, .952,-.929],
  [ 1.80,1.26, .165, .866,-.872],
  [ 3.10,1.16, .153, .804,-.754],
  [ 4.50,.957, .130, .753,-.649],
  [ 5.32,.835, .106, .720,-.643],
  [ 6.20,.697, .062, .689,-.632],
  [ 6.51,.660, .028, .680,-.633],
];

function section(rows, z) {
  let i = 1;
  while (i < rows.length - 1 && z > rows[i][0]) ++i;
  const l = rows[i-1], r = rows[i], u = (z - l[0]) / (r[0] - l[0]);
  return l.map((a, j) => blend(a, r[j], u));
}

const railWidth = z => {
  const t = Math.max(0, Math.min(1, (z+5.87)/3.81));
  return .613 * Math.sin(PI*t) ** .58 * (1.04-.16*t);
};

export function back(z, s, t) {
  const [, w, y, h] = section(body,z);
  const a = blend(1.48,2.4,smooth((z+1)/5.5));
  const x = blend(railWidth(z),w,t);
  const f = Math.max(0,1-(x/w)**a);
  return [s*x,y+(h-y)*f**blend(1,.5,smooth((z-2)/4.32)),z];
}

function under(z, s, t) {
  const [,w,y,,base] = section(body,z);
  const a = t * PI / 2;
  const x = w * Math.cos(a) ** .82;
  return [s*x,blend(y,base,Math.sin(a)**blend(1.62,1,smooth((z-1)/5.1))),z];
}

// Texture position of a point on the flat belly: the fuselage in front of the
// intakes, the cheek panels beside the wells behind them.
export function bellyUV(x, z) {
  if (z < -2.9) {
    const t = Math.acos(Math.min(1,x/section(body,z)[1])**(1/.82))*2/PI;
    return coords('side',(z+8.14)/14.65,blend(.48,1,t));
  }
  const outer = section(cheeks,z)[1]-.26;
  return coords('pod',(z+2.93)/9.82,blend(cheekLines[4],cheekLines[5],(outer-x)/(outer-.646)));
}

function spine(a, s) {
  const vmap = (lo,hi) => (u,v) => coords('side',u,blend(lo,hi,v));
  const uZ = i => {
    const n = (body.length-1)*5;
    const x = i/n*(body.length-1), j = Math.min(body.length-2,Math.floor(x));
    return blend(body[j][0],body[j+1][0],x-j);
  };
  const nx = (body.length-1)*5;
  const uv = (lo,hi) => (_,v,i) => vmap(lo,hi)((uZ(i)+8.14)/14.65,v);
  a.grid(null,'skin',pal('#ffffff',1),nx,20,(_,v,i)=>back(uZ(i),s,v),
    { reverse:s<0, uv:uv(0,.48) });
  a.grid(null,'skin',pal('#ffffff',.894),nx,21,(_,v,i)=>under(uZ(i),s,v),
    { reverse:s<0, uv:uv(.48,1) });
  a.grid(null,'skin','#f1f3f9',16,5,(u,v)=>{
    const p=under(-4.075-s*(u-.5)*1.326,s,.074+.107*v);
    p[0]+=s*.005;
    return p;
  },{uv:(u,v)=>coords('serial',u,v),reverse:true});
  // Painted linework follows the three-dimensional crease, including the nose.
  const p = Array.from({length:27},(_,i)=>back(blend(-8.13,-1.25,i/26),s,1));
  a.cable(null,'solid','#888c91',p,.008,{sides:5,steps:56});
  const p2 = Array.from({length:25},(_,i)=>i<12 ? back(-6.71,s,i/12) : under(-6.71,s,(i-12)/12));
  a.cable(null,'solid',seam,p2,.007,{sides:5,steps:32});
}

// A continuous bulged arch between the two sills. Edge facets tie it to the
// spine behind the seat. The canopy can hinge without leaving the pilot aboard it.
function glazing(a) {
  const part = a.node('canopy',[0,.73,-5.66]);
  const point = (u,v) => {
    // Both tips tuck inside the opaque gasket. Stop one millimetre
    // before the poles to keep all glass normals well-defined.
    const z = blend(-5.869,-2.061,u);
    const [x,y] = back(z,1,0);
    const arch = Math.sin((.00025+.9995*u) * PI)**.76;
    const height = (.903 - .18*u)*arch;
    const theta = (v-.5)*PI;
    return [x*Math.sin(theta), y+height*Math.max(0,Math.cos(theta))**.95,z];
  };
  const tint = ([x,y,z]) => {
    const edge = smooth(Math.abs(x)*1.8);
    const core = Math.max(0, Math.min(1, (y-.74)*1.45));
    return new THREE.Color('#747988').lerp(new THREE.Color('#d4ac81'),core*.76)
      .lerp(new THREE.Color('#845444'),(.17 + .14*Math.cos(z*4))*edge).toArray();
  };
  a.grid(part,a.paint('canopy_glass',{rough:.116,metal:.44,opacity:.40,double:true}),tint,47,34,point);
  for (const v of [0,1]) {
    const points = Array.from({length:42},(_,i)=>point(i/41,v));
    a.cable(part,'solid',seam,points,.042,{sides:7,steps:48});
    a.cable(part,'solid',rim,points.map(([x,y,z])=>[x,y+.026,z]),.017,{sides:6,steps:48});
    a.grid(null,'solid','#262731',40,1,(u,t)=>{
      const p = point(u,v);
      return mix(p,[p[0]*.91,.22,p[2]],t);
    },{reverse: !!v});
    for (let j=1;j<23;j++) {
      const [x,y,z] = point(.07+.86*j/24,v);
      a.ellipsoid(part,'solid','#c9c2ac',[x*1.058,y+.016,z],[.007,.006,.007],{sides:5,rings:3});
    }
  }
  for (const u of [.39,.83]) {
    const points = Array.from({length:30},(_,i)=>point(u,i/29));
    a.cable(part,'solid',dark,points,u<.5?.027:.037,{sides:12,steps:48});
    a.cable(part,'solid','#7b7d81',points.map(([x,y,z])=>[x*1.019,y+.017,z-.018]),.01,{sides:8,steps:42});
    if(u<.5) {
      a.cable(part,'solid','#383d44',points.map(([x,y,z])=>[x*.989,y-.008,z+.019]),.011,{sides:7,steps:48});
      for(let i=1;i<16;i++) {
        const [x,y,z]=point(u,i/16);
        a.rod(part,'solid','#82888e',[x*.987,y-.01,z+.024],[x*.987,y-.01,z+.032],.005,{sides:8});
      }
    }
  }
  a.node('eye_pilot',eye);
}

// Fore-aft, half width, crease height, belly and crown.
const cheeks = [
  [-2.93,1.797,.348,-.576,.702],
  [-2.57,1.828,.360,-.658,.713],
  [-1.63,1.845,.360,-.793,.731],
  [-.17,1.907,.324,-.873,.706],
  [1.54,1.900,.288,-.801,.680],
  [3.08,1.866,.245,-.675,.602],
  [4.42,1.828,.185,-.419,.502],
  [5.35,1.813,.139,-.241,.337],
  [6.29,1.779,.080,-.136,.180],
  [6.89,1.649,.041,-.036,.075],
];
const cheekLines=[0,.21,.43,.657,.83,.98,1];

// Sculpted cheeks widen out from the cockpit, then narrow back into the
// shoulders beside the circular exhaust. A dark recessed face sits inside each lip.
function cheek(a,s) {
  function surface(u, v, band) {
    const [z,w,y,b,h] = section(cheeks,blend(-2.93,6.89,u));
    const stretch = 1-smooth(u*5);
    const [x0,y0] = back(Math.min(z,6.5),1,.39);
    const fade = smooth((z-4.65)/1.9);
    const x = blend(x0,.62,fade);
    const corners = [
      [x,blend(y0-.02,.012,fade),z+.6*stretch],
      [1.22,h*.82+y*.23,z+.27*stretch],
      [w,y,z],
      [w-.093,blend(y,b,.64),z+.28*stretch],
      [w-.26,b,z+.422*stretch],
      [.646,blend(b,b-.091,.4),z+.55*stretch],
      [x,blend(y0-.02,.012,fade),z+.6*stretch],
    ];
    const p = mix(corners[band],corners[band+1],v);
    // Trim the very back on a diagonal.
    p[2] -= Math.max(0,1.5-p[0])*fade*.64;
    if (band===1 || band===2) p[band===1?1:0] += .04*Math.sin(v*PI);
    p[0] *= s;
    return p;
  }
  for (let j=0;j<6;j++) {
    const patch = (u,v)=>surface(u,v,j);
    a.grid(null,'skin',pal('#ffffff',[.91,.99,.87,.817,.846,.76][j]),46,5,patch,
      {reverse:s<0,uv:(u,v)=>coords('pod',u,blend(cheekLines[j],cheekLines[j+1],v))});
    for (const aft of [false,true]) {
      const u = +aft;
      const inner = [s*(aft?1.29:1.385),aft?.04:-.063,aft?6.37:-2.4];
      const edge = v => mix(patch(u,v),inner,aft?.36:.132);
      const n = 5;
      a.grid(null,'solid',aft?seam:'#939393',n,1,(v,t)=>mix(patch(u,v),edge(v),t),
        {reverse:(s<0)!==aft});
      for (let k=0;k<n;k++) {
        a.face(null,'solid',aft?seam:'#171c26',[edge(k/n),edge((k+1)/n),inner],
          {reverse:(s<0)!==aft});
      }
    }
  }
}

export function bodywork(a) {
  for (const s of [-1,1]) {
    spine(a,s);
    cheek(a,s);
  }
  glazing(a);
  // The small cap closes the nose without a stretched UV pole.
  a.ellipsoid(null,'solid','#787e86',[0,.357,-8.136],[.011,.009,.011],{sides:6,rings:4});
}

// Original Gökyüzü airshow sculpture. The sections are painted by eye in scene
// units against published photos: a drooped, chined nose, a short canopy that runs
// into the spine, side intakes without a splitter plate and one broad flat belly.
import * as THREE from 'three';
import { mix } from '../lib/airframe.mjs';
import { coords } from './livery.mjs';

const PI = Math.PI;
const blend = (a, b, t) => a + (b - a) * t;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
const ramp = (a, b, z) => smooth((z-a)/(b-a));
const pal = (str, mult) => new THREE.Color(str).multiplyScalar(mult).toArray();
const dark = '#232732', seam = '#414550', rim = '#9d9d98';
export const eye = [0, 1.28, -3.72];

// Fore-aft, half width at the crease, crease height, crown and belly.
// Refuelling hangs its slipway on the spine at z -.92 (src/refuel/receivers.js):
// keep the crown between -1.5 and -.6 as it is.
const body = [
  [-8.01,.008, .120, .126, .114],
  [-7.737,.180,.128, .250,-.062],
  [-7.20,.385, .150, .425,-.290],
  [-6.71,.520, .170, .570,-.455],
  [-6.00,.655, .192, .720,-.575],
  [-5.20,.775, .213, .905,-.650],
  [-4.30,.885, .240,1.045,-.710],
  [-3.40,.985, .265,1.120,-.775],
  [-2.60,1.10, .268,1.160,-.845],
  [-2.06,1.21, .255,1.112,-.880],
  [-1.50,1.237,.242,1.0687,-.905],
  [-1.10,1.25, .229,1.052,-.920],
  [ 0.30,1.29, .195, .952,-.930],
  [ 1.80,1.26, .165, .880,-.945],
  [ 2.80,1.13, .150, .830,-.950],
  [ 3.60,1.00, .125, .785,-.905],
  [ 4.40,.855, .085, .725,-.780],
  [ 5.00,.710, .045, .660,-.655],
  [ 5.36,.622, .026, .628,-.576],
];
const nose = body[0][0], tail = body.at(-1)[0];

function section(rows, z) {
  let i = 1;
  while (i < rows.length - 1 && z > rows[i][0]) ++i;
  const l = rows[i-1], r = rows[i], u = (z - l[0]) / (r[0] - l[0]);
  return l.map((a, j) => blend(a, r[j], u));
}

// The canopy opening, between its pointed front and rear.
const glass = [-6, -2.58];
const railWidth = z => {
  const t = Math.max(0, Math.min(1, (z-glass[0])/(glass[1]-glass[0])));
  return .6 * Math.sin(PI*t) ** .58 * (1.04-.12*t);
};

// The swelling ahead of each intake that takes the place of a splitter plate.
const swell = (z, y) => .115*ramp(-4.7,-3.2,z)*(1-ramp(-2.9,-1.7,z))*smooth(1-Math.abs(y+.02)/.62);

export function back(z, s, t) {
  const [, w, y, h] = section(body,z);
  const a = blend(blend(1.8,1.48,ramp(-3,-1.5,z)),2.4,smooth((z+1)/5.5));
  const x = blend(railWidth(z),w,t);
  const f = Math.max(0,1-(x/w)**a);
  const top = y+(h-y)*f**blend(1,.5,smooth((z-2)/3.3));
  return [s*(x+swell(z,top)*smooth((x/w-.6)/.4)),top,z];
}

// Below the crease: a V at the nose, a flat bottom amidships, round at the tailpipe.
const curl = z => blend(blend(.86,.5,ramp(-7.6,-4.2,z)),1,ramp(2.4,5.2,z));
const drop = z => blend(blend(1.15,.8,ramp(-7.6,-4.2,z)),1,ramp(2.4,5.2,z));
function under(z, s, t) {
  const [,w,y,,base] = section(body,z);
  const a = t * PI / 2;
  const x = w*Math.max(0,Math.cos(a)) ** curl(z), low = blend(y,base,Math.sin(a)**drop(z));
  return [s*(x+swell(z,low)*smooth((x/w-.4)/.5)),low,z];
}
/** Height of the fuselage underside. */
export function belly(x, z) {
  const [,w,y,,base] = section(body,z);
  const a = Math.acos(Math.min(1,Math.abs(x)/w)**(1/curl(z)));
  return blend(y,base,Math.sin(a)**drop(z));
}
const side = z => (z+8.14)/14.65;                 // (fixed, so that the paint stays put when the nose changes)

// Texture position of a point on the flat belly: the fuselage in front of the
// intakes, the lower cheek panels beside the wells behind them.
export function bellyUV(x, z) {
  if (z < -3.9) {
    const t = Math.acos(Math.min(1,x/section(body,z)[1])**(1/curl(z)))*2/PI;
    return coords('side',side(z),blend(.48,1,t));
  }
  let lo = 3.5, hi = 5;
  for (let i=0;i<24;i++) {
    const mid = (lo+hi)/2;
    if (cheekPoint(z,mid)[0]>x) lo = mid; else hi = mid;
  }
  return coords('pod',podU(z),cheekV(lo));
}

function spine(a, s) {
  const vmap = (lo,hi) => (u,v) => coords('side',u,blend(lo,hi,v));
  const n = (body.length-1)*5;
  const uZ = i => {
    const x = i/n*(body.length-1), j = Math.min(body.length-2,Math.floor(x));
    return blend(body[j][0],body[j+1][0],x-j);
  };
  const uv = (lo,hi) => (_,v,i) => vmap(lo,hi)(side(uZ(i)),v);
  a.grid(null,'skin',pal('#ffffff',1),n,20,(_,v,i)=>back(uZ(i),s,v),
    { reverse:s<0, uv:uv(0,.48) });
  a.grid(null,'skin',pal('#ffffff',.894),n,20,(_,v,i)=>under(uZ(i),s,v),
    { reverse:s<0, uv:uv(.48,1) });
  // Name strip, a fixed way below the crease.
  a.grid(null,'skin','#f1f3f9',16,3,(u,v)=>{
    const z=-4.83-s*(u-.5)*1.326, [,,y,,base]=section(body,z);
    const p=under(z,s,Math.asin(((.13+.085*v)/(y-base))**(1/drop(z)))*2/PI);
    p[0]+=s*.005;
    return p;
  },{uv:(u,v)=>coords('serial',u,v),reverse:true});
  // Painted linework follows the three-dimensional crease, including the nose.
  const p = Array.from({length:23},(_,i)=>back(blend(nose+.01,-3.72,i/22),s,1));
  a.cable(null,'solid','#888c91',p,.008,{sides:5,steps:48});
  const p2 = Array.from({length:25},(_,i)=>i<12 ? back(-6.71,s,i/12) : under(-6.71,s,(i-12)/12));
  a.cable(null,'solid',seam,p2,.007,{sides:5,steps:32});
}

// Height of the glass along the middle.
const dome = [[-6,.72],[-5.62,.99],[-5.15,1.23],[-4.6,1.41],[-4.05,1.495],[-3.5,1.495],[-3.1,1.42],[-2.8,1.29],[-2.58,1.158]];
const domeAt = z => {
  let i=0;
  while (i<dome.length-2 && z>dome[i+1][0]) ++i;
  const [l,p,q,r]=[-1,0,1,2].map(k=>dome[Math.max(0,Math.min(dome.length-1,i+k))]);
  const h=q[0]-p[0], t=(z-p[0])/h, m0=(q[1]-l[1])/(q[0]-l[0])*h, m1=(r[1]-p[1])/(r[0]-p[0])*h;
  return (1+2*t)*(1-t)**2*p[1]+t*(1-t)**2*m0+t*t*(3-2*t)*q[1]+t*t*(t-1)*m1;
};

// A continuous bulged arch between the two sills. Edge facets tie it to the
// spine behind the seat. The canopy can hinge without leaving the pilot aboard it.
function glazing(a) {
  const part = a.node('canopy',[0,.66,-5.8]);
  const point = (u,v) => {
    // Both tips tuck inside the opaque gasket. Stop one millimetre
    // before the poles to keep all glass normals well-defined.
    const z = blend(glass[0]+.001,glass[1]-.001,u);
    const [x,y] = back(z,1,0);
    const theta = (v-.5)*PI;
    return [x*Math.sin(theta), y+Math.max(.001,domeAt(z)-y)*Math.max(0,Math.cos(theta))**.9,z];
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
    a.cable(part,'solid',seam,points,.036,{sides:7,steps:48});
    a.cable(part,'solid',rim,points.map(([x,y,z])=>[x,y+.022,z]),.015,{sides:6,steps:48});
    a.grid(null,'solid','#262731',40,1,(u,t)=>{
      const p = point(u,v);
      return mix(p,[p[0]*.91,.22,p[2]],t);
    },{reverse: !!v});
    for (let j=1;j<23;j++) {
      const [x,y,z] = point(.07+.86*j/24,v);
      a.ellipsoid(part,'solid','#c9c2ac',[x*1.052,y+.014,z],[.007,.006,.007],{sides:5,rings:3});
    }
  }
  // The front bow frames the pilot's view; the flight deck counts on its place.
  for (const u of [.474,.86]) {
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

// Intake cheeks that run back into the tail booms. Fore-aft, shoulder (x, y),
// crease (x, y), belly height and half width of the flat belly.
const cheeks = [
  [-3.80,1.25,.420,1.49,.285,-.580,1.12],
  [-3.30,1.28,.480,1.65,.285,-.690,1.20],
  [-2.57,1.30,.545,1.73,.290,-.800,1.32],
  [-1.63,1.31,.580,1.78,.290,-.880,1.45],
  [ -.30,1.33,.570,1.87,.265,-.925,1.66],
  [ 1.54,1.33,.520,1.91,.240,-.925,1.68],
  [ 2.60,1.32,.470,1.88,.225,-.870,1.62],
  [ 3.50,1.31,.420,1.83,.205,-.720,1.55],
  [ 4.40,1.29,.370,1.74,.180,-.450,1.47],
  [ 5.30,1.24,.310,1.58,.155,-.195,1.36],
  [ 6.10,1.13,.235,1.36,.130,-.020,1.22],
  [ 6.75,1.00,.165,1.14,.110, .055,1.05],
];
const cheekLines = [0,.21,.43,.62,.74,.985,1];
const cheekEnds = [cheeks[0][0],cheeks.at(-1)[0]];
const keel = .5;                                   // where the cheeks meet under the belly
const cheekV = t => {
  const j = Math.min(5,Math.floor(t));
  return blend(cheekLines[j],cheekLines[j+1],t-j);
};
const podU = z => (z-cheekEnds[0])/(cheekEnds[1]-cheekEnds[0]);

// One closed section: shoulder root, shoulder, crease, bottom corner, keel, inner wall.
// t counts the corners. Each is rounded by a quadratic arc of its own size.
const bend = [0,.42,.12,.2,.34,0,0];
function cheekPoint(z, t) {
  const [,xs,ys,w,y,b,wb] = section(cheeks,z);
  const free = ramp(3.7,4.7,z);                    // the booms stand clear of the tailpipe
  const [x0,y0] = back(Math.min(z,tail-.1),1,blend(.93,.4,ramp(-3.6,.6,z)));
  const gap = .71+.27*ramp(5.2,cheekEnds[1],z);
  const root = [blend(x0,gap,free),blend(y0-.02,ys-.07,free)];
  const low = [blend(keel,gap,free),b+.012];
  const side = [blend(w,wb,.62)+.05,blend(y,b,.6)];
  const corners = [root,[xs,ys],[w,y],side,[wb,b],low,root];
  const at = k => corners[Math.max(0,Math.min(6,k))];
  const k = Math.round(t), r = bend[k] ?? 0, d = t-k;
  if (r && Math.abs(d)<r) {
    const A = mix(at(k),at(k-1),r), B = mix(at(k),at(k+1),r), q = (d/r+1)/2;
    return mix(mix(A,at(k),q),mix(at(k),B,q),q);
  }
  const j = Math.min(5,Math.floor(t));
  return mix(at(j),at(j+1),t-j);
}
// The mouth is swept: the crease leads, the belly and the inner end follow.
const sweep = t => t<=2 ? .48*(2-t)/2 : t<=4 ? .92*(t-2)/2 : .92+.18*Math.min(1,t-4);

function cheek(a,s) {
  const steps = [];
  for (let k=0;k<5;k++) {
    const r=bend[k], q=bend[k+1];
    if (!k) steps.push(0);
    for (const t of [k+(1-q+r)/2,k+1-q,k+1-q*.5,k+1,...(q?[k+1+q*.5,k+1+q]:[])]) if (t>steps.at(-1)+1e-6) steps.push(t);
  }
  const lines = steps.filter(t=>t<=5+1e-6), n = lines.length-1;
  const place = (z,t,fade) => {
    const [x,y] = cheekPoint(z,t);
    return [s*x,y,z+sweep(t)*fade];
  };
  const at = (u,t) => place(blend(...cheekEnds,u),t,(1-smooth(u*4.2)));
  const shade = [.95,.99,.93,.845,.84,.846];
  a.grid(null,'skin',(_,i)=>{
    const t=lines[Math.floor(i/51)], j=Math.min(4,Math.floor(t));
    return pal('#ffffff',blend(shade[j],shade[j+1],t-j));
  },50,n,(u,_,i,j)=>at(u,lines[j]),
    {reverse:s<0,uv:(u,_,i,j)=>coords('pod',podU(at(u,lines[j])[2]),cheekV(lines[j]))});
  // Wall towards the tailpipe.
  a.grid(null,'skin',pal('#ffffff',.76),12,1,(u,v)=>at(.68+.32*u,5+v),
    {reverse:s<0,uv:(u,v)=>coords('pod',.68+.32*u,blend(.98,1,v))});
  a.face(null,'solid',seam,lines.map(t=>at(1,t)),{reverse:s>0});

  // The mouth: a thin pale lip, then a duct that darkens towards the engine.
  const middle = [s*1.19,-.13];
  const duct = (t,z,k) => {
    const p = at(0,t);
    return [blend(p[0],middle[0],k),blend(p[1],middle[1],k),p[2]+z];
  };
  const rings = [[0,0,'#9ea2a4'],[.025,.065,'#8b9095'],[.09,.07,'#4a4f56'],[.62,.09,'#23262c'],[1.35,.14,'#0c0d10']];
  a.grid(null,'solid',(_,i)=>new THREE.Color(rings[Math.floor(i/(n+1))][2]).toArray(),n,rings.length-1,
    (_,v,i,j)=>duct(lines[i],rings[j][0],rings[j][1]),{reverse:s<0});
  a.face(null,'solid','#050608',lines.map(t=>duct(t,...rings.at(-1))),{reverse:s<0});
}

export function bodywork(a) {
  for (const s of [-1,1]) {
    spine(a,s);
    cheek(a,s);
  }
  glazing(a);
  // The small cap closes the nose without a stretched UV pole.
  a.ellipsoid(null,'solid','#787e86',[0,.12,nose+.004],[.011,.009,.011],{sides:6,rings:4});
}

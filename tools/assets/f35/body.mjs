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
// The spine runs on from the canopy at almost its height and falls slowly to the tail. Refuelling hangs its slipway on it
// at z -.92 (src/refuel/receivers.js has the height and the slope there).
const body = [
  [-8.01,.008, .120, .126, .114],
  [-7.93,.093, .122, .188, .030],
  [-7.737,.215,.129, .275,-.092],
  [-7.20,.415, .150, .455,-.318],
  [-6.71,.540, .170, .592,-.472],
  [-6.00,.660, .192, .720,-.578],
  [-5.20,.775, .213, .905,-.650],
  [-4.30,.885, .240,1.045,-.710],
  [-3.40,.985, .265,1.160,-.775],
  [-2.60,1.10, .268,1.440,-.845],
  [-2.06,1.21, .255,1.390,-.880],
  [-1.50,1.237,.242,1.335,-.905],
  [-1.10,1.25, .229,1.285,-.920],
  [ 0.30,1.29, .195,1.120,-.930],
  [ 1.80,1.26, .165, .990,-.945],
  [ 2.80,1.13, .150, .885,-.950],
  [ 3.60,1.00, .125, .810,-.905],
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

// The bump ahead of each intake that takes the place of a splitter plate: it starts well before the
// mouth, is highest in it and is gone where the duct turns in.
const swell = (z, y) => .17*ramp(-4.55,-3.0,z)*(1-ramp(-2.75,-1.6,z))*smooth(1-Math.abs(y+.05)/.6);

export function back(z, s, t) {
  const [, w, y, h] = section(body,z);
  const a = blend(blend(1.8,1.48,ramp(-3,-1.5,z)),2.4,smooth((z+1)/5.5));
  const x = blend(railWidth(z),w,t);
  const f = Math.max(0,1-(x/w)**a);
  // Full, rounded top of the nose; ahead of the windscreen only, the rails keep their height.
  const top = y+(h-y)*f**(z<-6 ? blend(.64,1,ramp(-7.0,-6.02,z)) : blend(1,.5,smooth((z-2)/3.3)));
  return [s*(x+swell(z,top)*smooth((x/w-.6)/.4)),top,z];
}

// Below the crease: a V at the nose, a flat bottom amidships, round at the tailpipe.
const curl = z => blend(blend(.86,.5,ramp(-7.6,-4.2,z)),1,ramp(2.4,5.2,z));
const drop = z => blend(blend(1.15,.8,ramp(-7.6,-4.2,z)),1,ramp(2.4,5.2,z));
export function under(z, s, t) {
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
  let lo = 2.2, hi = 5;
  for (let i=0;i<24;i++) {
    const mid = (lo+hi)/2;
    if (cheekPoint(z,mid)[0]>x) lo = mid; else hi = mid;
  }
  return coords('pod',podU(z),cheekV(lo));
}

// Markings cut out along their own outline (in the tile), so that no rectangle of paint shows around them.
const triangle=[[.03,.05],[.97,.05],[.5,.95]], bar=[[0,0],[1,0],[1,1],[0,1]];
const arrow=[[.03,.4],[.63,.4],[.63,.19],[.975,.5],[.63,.83],[.63,.61],[.03,.61]];
const disc=Array.from({length:28},(_,i)=>[.5+.455*Math.cos(i*PI/14),.5+.455*Math.sin(i*PI/14)]);
function stencil(a, name, outline, at) {
  // Every edge in short steps, joined to a middle line, so that it follows the curve of the skin.
  const rim=outline.flatMap((p,i)=>{ const q=outline[(i+1)%outline.length], n=outline.length>20?1:6; return Array.from({length:n},(_,k)=>[blend(p[0],q[0],k/n),blend(p[1],q[1],k/n)]); });
  const mid=[outline.reduce((m,p)=>m+p[0],0)/outline.length,.5], far=name==='rescue'||name==='strip';
  a.grid(null,'skin',pal('#ffffff',1),rim.length,3,(u,v,i,j)=>{ const p=rim[i%rim.length], m=far?[blend(.12,.78,p[0]),.5]:mid; return at(blend(m[0],p[0],j/3),blend(m[1],p[1],j/3)); },
    {uv:(u,v,i,j)=>{ const p=rim[i%rim.length], m=far?[blend(.12,.78,p[0]),.5]:mid; return coords(name,blend(m[0],p[0],j/3),blend(m[1],p[1],j/3)); }});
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
  // Stencils read from the front on the port side and from the back on the other.
  const on=(z,wide,t,tall)=>(u,v)=>{ const p=back(z-s*(u-.5)*wide,s,t+tall*v); return [p[0]+s*.003,p[1]+.004,p[2]]; };
  stencil(a,'seat',triangle,on(-3.95,.17,.52,.3)); stencil(a,'rescue',arrow,on(-3.55,.34,.55,.28)); stencil(a,'strip',bar,on(-5.55,.5,.86,.045));
  for (const [name,...at] of [['warn',-4.55,.62,.5,.12],['step',-2.95,.3,.34,.09],['serial',-4.72,1.02,.75,.085]]) {
    a.grid(null,'skin',pal('#ffffff',1),6,2,on(...at),{uv:(u,v)=>coords(name,u,v),reverse:true});
  }
  // Painted linework follows the three-dimensional crease, including the nose.
  const p = Array.from({length:23},(_,i)=>back(blend(nose+.01,-3.72,i/22),s,1));
  a.cable(null,'solid','#7b8087',p,.006,{sides:5,steps:48});
  const p2 = Array.from({length:25},(_,i)=>i<12 ? back(-6.71,s,i/12) : under(-6.71,s,(i-12)/12));
  a.cable(null,'solid',seam,p2,.007,{sides:5,steps:32});
}

// Height of the glass along the middle.
const dome = [[-6,.72],[-5.62,.99],[-5.15,1.23],[-4.6,1.41],[-4.05,1.5],[-3.5,1.535],[-3.1,1.52],[-2.8,1.485],[-2.58,1.438]];
const domeAt = z => {
  let i=0;
  while (i<dome.length-2 && z>dome[i+1][0]) ++i;
  const [l,p,q,r]=[-1,0,1,2].map(k=>dome[Math.max(0,Math.min(dome.length-1,i+k))]);
  const h=q[0]-p[0], t=(z-p[0])/h, m0=(q[1]-l[1])/(q[0]-l[0])*h, m1=(r[1]-p[1])/(r[0]-p[0])*h;
  return (1+2*t)*(1-t)**2*p[1]+t*(1-t)**2*m0+t*t*(3-2*t)*q[1]+t*t*(t-1)*m1;
};

// The glass: u runs aft, v across from the left sill to the right one.
const pane = (u,v) => {
  // Both tips tuck inside the opaque gasket. Stop one millimetre
  // before the poles to keep all glass normals well-defined.
  const z = blend(glass[0]+.001,glass[1]-.001,u);
  const [x,y] = back(z,1,0);
  const theta = (v-.5)*PI;
  return [x*Math.sin(theta), y+Math.max(.001,domeAt(z)-y)*Math.max(0,Math.cos(theta))**.9,z];
};
// The same surface drawn in to the part k of its size, for what stands inside the glass.
const inner = (u,v,k) => { const [x,y,z]=pane(u,v), y0=pane(u,0)[1]; return [x*k,y0+(y-y0)*k-.004,z]; };
const du = m => m/(glass[1]-glass[0]);
export const hinge = [0,.66,-5.8];
/** A point on the bow of the canopy: d metres aft of its middle, v across, k of the size of the glass (arch.mjs lines it). */
export const bow = (d,v,k) => inner(.474+du(d),v,k);
// The glass ends here, behind the seat. From there to the spine the canopy is closed.
const shut = .766;
/** A point inside the closed end of the canopy: t runs from the end of the glass to the spine (arch.mjs lines it). */
export const canopyEnd = (t,v,k) => inner(blend(shut,.985,t),v,k);

// A continuous bulged arch between the two sills. Edge facets tie it to the
// spine behind the seat. The canopy can hinge without leaving the pilot aboard it.
function glazing(a) {
  const part = a.node('canopy',hinge);
  const point = pane;
  const tint = ([x,y]) => {
    const edge = smooth(Math.abs(x)*1.8), crown = Math.max(0,Math.min(1,(y-.74)*1.45));
    return new THREE.Color('#6f7685').lerp(new THREE.Color('#b79a74'),crown*.6).lerp(new THREE.Color('#6d5145'),.2*edge).toArray();
  };
  a.grid(part,a.paint('canopy_glass',{rough:.09,metal:.44,opacity:.33,double:true}),tint,40,34,(u,v)=>point(u*shut,v));
  // Behind the pilot's head the canopy is closed and runs into the spine at the same height.
  a.grid(part,'solid','#636b78',9,34,(u,v)=>point(blend(shut,1,u),v));
  a.cable(part,'solid',seam,Array.from({length:35},(_,i)=>point(shut,i/34)),.009,{sides:5,steps:60});
  for (const v of [0,1]) {
    const s = v ? 1 : -1;
    // The frame is a broad flush band under the glass, deepest at the bow, where its lower edge makes a V.
    const wide = u => .055+.03*smooth(u*6)*smooth((1-u)*6)+.085*Math.max(0,1-Math.abs(u-.5)/.2);
    const band = (u,t,lift) => {
      const z = blend(glass[0]+.03,glass[1]-.02,u), [x0] = back(z,1,0), [x1] = back(z,1,1);
      const p = back(z,s,Math.min(.9,wide(u)*t/Math.max(.08,x1-x0)));
      return [p[0]+s*lift*.5,p[1]+lift,p[2]];
    };
    a.grid(part,'solid',(p,i)=>new THREE.Color(i>=65*2?'#555b63':'#6d737b').toArray(),64,2,(u,t)=>band(u,t,.011),{reverse:!v});
    a.grid(part,'solid','#33373d',64,1,(u,t)=>band(u,1,.011*(1-t)-.004*t),{reverse:!v});
    const points = Array.from({length:42},(_,i)=>point(i/41,v));
    a.cable(part,'solid',seam,points,.021,{sides:6,steps:48});
    a.grid(null,'solid','#1b1d22',40,1,(u,t)=>{
      const p = point(u,v);
      return mix(p,[p[0]*.91,.22,p[2]],t);
    },{reverse: !!v});
    for (let j=1;j<30;j++) {
      const u = .04+.92*j/30, [x,y,z] = band(u,.55,.012);
      a.ellipsoid(part,'solid','#4b5057',[x,y,z],[.0065,.003,.0065],{sides:6,rings:3});
    }
  }
  // One piece of glass. The bow stands inside it, a broad flat black band that frames the pilot's view (the
  // flight deck counts on its place), and the end behind the seat is blacked out.
  const section = [[-.034,.988],[.034,.988],[.03,.935],[-.03,.935]];
  a.grid(part,'solid',(p,i)=>new THREE.Color(['#17191d','#22252a','#14161a','#2a2d32','#17191d'][Math.floor(i/41)]).toArray(),40,4,
    (v,_,i,j)=>{ const [d,k]=section[j%4]; return inner(.474+du(d),.004+.992*v,k); },{reverse:true});
  // What the pilot sees of it: rubber along both edges, a raised strip in the middle and two rows of bolts.
  const along = (d,k,n=46) => Array.from({length:n+1},(_,i)=>inner(.474+du(d),.012+.976*i/n,k));
  for (const d of [-.0315,.0315]) a.cable(part,'solid','#3a3f46',along(d,.936),.0034,{sides:5,steps:60});
  a.grid(part,'solid',(p,i)=>new THREE.Color(i%2?'#2b2f35':'#33383f').toArray(),46,3,
    (v,_,i,j)=>inner(.474+du([-.009,-.0075,.0075,.009][j]),.03+.94*v,j%3?.930:.9355),{reverse:true});
  for (let j=0;j<25;j++) for (const d of [-.0195,.0195]) {
    const v=.04+.92*j/24, p=inner(.474+du(d),v,.9352), q=inner(.474+du(d),v,.9315);
    a.rod(part,'solid','#5b626a',p,q,.0042,{sides:6});
  }
  a.grid(part,'solid','#141619',8,24,(u,v)=>inner(blend(shut,.985,u),v,.94));
  a.grid(part,'solid','#1b1e22',24,1,(v,t)=>inner(shut,v,blend(.985,.87,t)),{reverse:true});
  a.node('eye_pilot',eye);
}

// Intake cheeks that run back into the tail booms. Fore-aft, shoulder (x, y),
// crease (x, y), belly height and half width of the flat belly.
const cheeks = [
  [-3.80,1.25,.420,1.55,.285,-.580,1.16],
  [-3.30,1.28,.480,1.71,.285,-.690,1.25],
  [-2.57,1.30,.545,1.78,.290,-.800,1.36],
  [-1.63,1.31,.580,1.78,.290,-.880,1.40],
  [ -.30,1.33,.570,1.87,.265,-.925,1.36],
  [ 1.54,1.33,.520,1.91,.240,-.925,1.26],
  [ 2.60,1.32,.470,1.88,.225,-.870,1.24],
  [ 3.50,1.31,.420,1.83,.205,-.720,1.30],
  [ 4.40,1.29,.370,1.74,.180,-.450,1.36],
  [ 5.30,1.24,.310,1.58,.155,-.195,1.36],
  [ 6.10,1.13,.235,1.36,.130,-.020,1.22],
  [ 6.75,1.00,.165,1.14,.110, .055,1.05],
];
const cheekLines = [0,.15,.32,.57,.72,.985,1];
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
  const on=(z,wide,t,tall)=>(u,v)=>{ const Z=z-s*(u-.5)*wide, [x,y]=cheekPoint(Z,t+tall*v); return [s*(x+.005),y,Z]; };
  stencil(a,'intake',triangle,on(-2.62,.19,2.5,.3)); stencil(a,'emblem',disc,on(-1.42,.44,2.18,.62));
  // Wall towards the tailpipe.
  a.grid(null,'skin',pal('#ffffff',.76),12,1,(u,v)=>at(.68+.32*u,5+v),
    {reverse:s<0,uv:(u,v)=>coords('pod',.68+.32*u,blend(.98,1,v))});
  a.face(null,'solid',seam,lines.map(t=>at(1,t)),{reverse:s>0});

  // The mouth: a thick lip with a sharp outer edge, then a duct that darkens towards the engine.
  const middle = [s*1.19,-.13];
  const duct = (t,z,k) => {
    const p = at(0,t);
    return [blend(p[0],middle[0],k),blend(p[1],middle[1],k),p[2]+z];
  };
  const rings = [[0,0,'#8a9096'],[.012,.05,'#9ba0a5'],[.05,.085,'#6d737b'],[.2,.1,'#3a3e45'],[.62,.11,'#1f2227'],[1.35,.15,'#0a0b0d']];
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

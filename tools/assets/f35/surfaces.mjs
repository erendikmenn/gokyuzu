// Spanwise lofts divided on the animated seams. Connected sections use the same
// edge profile and texture coordinates so a level wing reads as a single surface.
import { coords } from './livery.mjs';
import { mix } from '../lib/airframe.mjs';

const white = '#ffffff', edge = '#424853', floor = '#c9ced7', dusk = '#656d7a';
const lead = .143, trail = .745, finSplit = .718;
function foil(a, s, kind, sample) {
  const side = s < 0 ? 'L' : 'R';
  const fin = kind === 'fin';
  const build = (u0, u1, v0, v1, name, hingeV) => {
    const part = name ? a.node('ctl_' + name + '_' + side, sample(u0,hingeV,0)) : null;
    const nw = Math.ceil(10*(u1-u0));
    const nv = Math.max(3,Math.ceil(20*(v1-v0)));
    const at = (u,v,h) => sample(u0+(u1-u0)*u, v0+(v1-v0)*v, h);
    const uv = (u,v) => {
      const i=u0+(u1-u0)*u, j=v0+(v1-v0)*v;
      return fin ? coords(kind,j,1-i) : coords(kind,i,j);
    };
    for (const h of [1,-1]) {
      a.grid(part,'skin',h>0?white:floor,nw,nv,
        (u,v)=>at(u,v,h),{uv,reverse:(s*h>0)!==fin});
    }
    // Thin edge caps also appear when looking up at the deflected surfaces.
    for (const t of [0,1]) {
      a.grid(part,'solid',t===0 && u0===0?edge:dusk,nv,1,(v,h)=>at(t,v,2*h-1),
        {reverse:(s<0)!==!!t!==fin});
      a.grid(part,'solid',t===0 && v0===0?'#96999d':edge,nw,1,(u,h)=>at(u,t,2*h-1),
        {reverse:(s>0)!==!!t!==fin});
    }
  };
  if (fin) {
    build(0,1,0,finSplit);
    build(0,1,finSplit,1,'rudder',finSplit);
    // The tiny original tail badge has its own UV orientation on each side.
    a.grid(null,'skin',white,14,8,(u,v)=>{
      const y=.56-.236*v;
      const le=sample(y,0,0)[2], te=sample(y,1,0)[2];
      const z=5.07+.23*(.5-v)-s*(u-.5)*1.1;
      const p=sample(y,(z-le)/(te-le),1);
      p[0]+=.007*s;
      return p;
    },{uv:(u,v)=>coords('badge',u,v),reverse:true});
  } else if (kind === 'wing') {
    build(0,1,0,lead,'lef',lead);
    build(0,.549,lead,trail);
    build(.549,1,lead,trail);
    build(0,.549,trail,1,'flaperon',trail);
    build(.549,1,trail,1,'aileron',trail);
  } else build(0,1,0,1,'stabilator',.41);
}

// The wing root sweeps forward along the intake as a sharp shelf.
function strake(a, s, wing) {
  const tip=[1.74,.28,-1.62], join=wing(.25,0,0), inner=[1.5,.2,wing(.05,0,0)[2]];
  const out=(t)=>mix(tip,[Math.abs(join[0]),join[1],join[2]],t);
  for (const h of [1,-1]) a.grid(null,'skin',h>0?white:floor,8,3,(u,v)=>{
    const p=mix(out(u),[blend(1.6,inner[0],u),blend(.28,inner[1],u),blend(tip[2]+.25,inner[2]+.5,u)],v);
    return [s*p[0],p[1]+h*(.004+.085*u*v),p[2]];
  },{reverse:s*h>0,uv:(u,v)=>coords('wing',.03+.1*v,.012+.02*u)});
}

const blend = (a,b,t) => a+(b-a)*t;
const rise = (v,h) => (.1+.9*Math.sin(Math.PI*v)**.72) * h;

export function surfaces(a) {
  for (const s of [-1,1]) {
    const wing = (u,v,h) => {
      const le = -.73 + 2.66*u, te=4.5-u;
      return [s*(1.367+3.979*u), .205-.121*u+(.147-.098*u)*rise(v,h), le+(te-le)*v];
    };
    const fin = (u,v,h) => {
      const y=.147+2.323*u, le=3.38+2.13*u, te=5.74+1.16*u;
      return [s*(1.40+.88*u+(.086-.057*u)*rise(v,h)), y, le+(te-le)*v];
    };
    const stab = (u,v,h) => {
      const le = 4.396+1.795*u, te=7.655-.744*u;
      const x = 1.053+2.23*u+.219*v;
      return [s*x, .12-.1*u+(.09-.051*u)*rise(v,h), le+(te-le)*v];
    };
    foil(a,s,'wing',wing);
    strake(a,s,wing);
    foil(a,s,'stab',stab);
    foil(a,s,'fin',fin);
    const side = s < 0 ? 'L' : 'R';
    // Tip lights and small inserts, anchored just outside the solid surfaces.
    const nav=wing(1,.272,0), flash=wing(1,.644,0);
    for (const [p,code,color] of [[nav,'nav',s<0?'#e3403c':'#53da98'],[flash,'strobe','#c7cdd2']]) {
      a.node('light_'+code+'_'+side,p);
      a.ellipsoid(null,'solid',edge,p,[.038,.034,.124],{sides:12,rings:6});
      a.ellipsoid(null,'solid',color,[p[0]+s*.018,p[1]+.015,p[2]],[.032,.029,.079],{sides:10,rings:6});
    }
    const cap=fin(.94,.43,0);
    a.rod(null,'solid',dusk,mix(fin(.94,.01,0),cap,.05),fin(.94,.66,0),.037,{sides:8});
    a.rod(null,'solid','#d1d4c5',fin(.94,.33,1.31),fin(.94,.58,1.31),.015,{sides:6});
  }
}

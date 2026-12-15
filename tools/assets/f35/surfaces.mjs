// Spanwise lofts divided on the animated seams. Connected sections use the same
// edge profile and texture coordinates so a level wing reads as a single surface.
import { coords } from './livery.mjs';
import { mix } from '../lib/airframe.mjs';

const white = '#ffffff', edge = '#424853', floor = '#c9ced7', dusk = '#656d7a';
const lead = .143, trail = .745, finSplit = .718;
function foil(a, low, s, kind, sample) {
  const side = s < 0 ? 'L' : 'R';
  const fin = kind === 'fin';
  const build = (u0, u1, v0, v1, name, hingeV) => {
    const part = !low && name ? a.node('ctl_' + name + '_' + side, sample(u0,hingeV,0)) : null;
    const nw = low ? 2 : Math.ceil(10*(u1-u0));
    const nv = low ? 4 : Math.max(3,Math.ceil(20*(v1-v0)));
    const at = (u,v,h) => sample(u0+(u1-u0)*u, v0+(v1-v0)*v, h);
    const uv = (u,v) => {
      const i=u0+(u1-u0)*u, j=v0+(v1-v0)*v;
      return fin ? coords(kind,j,1-i) : coords(kind,i,j);
    };
    for (const h of [1,-1]) {
      a.grid(part,low?'solid':'skin',low?dusk:h>0?white:floor,nw,nv,
        (u,v)=>at(u,v,h),{uv,reverse:(s*h>0)!==fin});
    }
    // Thin edge caps also appear when looking up at the deflected surfaces.
    for (const t of [0,1]) {
      a.grid(part,'solid',t===0 && u0===0?edge:dusk,nv,1,(v,h)=>at(t,v,2*h-1),
        {reverse:(s>0)!==!!t!==fin});
      a.grid(part,'solid',t===0 && v0===0?'#96999d':edge,nw,1,(u,h)=>at(u,t,2*h-1),
        {reverse:(s<0)!==!!t!==fin});
    }
  };
  if (low) build(0,1,0,1);
  else if (fin) {
    build(0,1,0,finSplit);
    build(0,1,finSplit,1,'rudder',finSplit);
    // The tiny original tail badge has its own UV orientation on each side.
    a.grid(null,'skin',white,14,8,(u,v)=>{
      const y=.665-.273*v;
      const le=sample(y,0,0)[2], te=sample(y,1,0)[2];
      const z=5.348+.27*(.5-v)-s*(u-.5)*1.31;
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

const rise = (v,h) => (.1+.9*Math.sin(Math.PI*v)**.72) * h;

export function surfaces(a,low) {
  for (const s of [-1,1]) {
    const wing = (u,v,h) => {
      const le = -1.16 + 3.44*u, te=4.04-.36*u;
      return [s*(1.367+3.979*u), .205-.121*u+(.147-.098*u)*rise(v,h), le+(te-le)*v];
    };
    const fin = (u,v,h) => {
      const y=.147+2.403*u, le=3.266+2.237*u, te=6.29+.952*u;
      return [s*(1.558+1.105*u+(.086-.057*u)*rise(v,h)), y, le+(te-le)*v];
    };
    const stab = (u,v,h) => {
      const le = 4.396+1.795*u, te=7.655-.744*u;
      const x = 1.053+2.23*u+.219*v;
      return [s*x, .004-.147*u+(.09-.051*u)*rise(v,h), le+(te-le)*v];
    };
    foil(a,low,s,'wing',wing);
    foil(a,low,s,'stab',stab);
    foil(a,low,s,'fin',fin);
    if (low) continue;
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

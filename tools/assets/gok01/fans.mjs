import { lerp, loft, oval, signs, TAU, W } from './shell.mjs';

const Y = -3.504;
const nacelle = [
  [-7.563,1.893], [-7.163,1.938], [-6.553,1.974], [-5.51,1.976],
  [-4.548,1.933], [-3.602,1.843], [-2.812,1.737], [-2.301,1.629],
];
const rings = list => list.map(([z,r])=>[z,Y,r,r]);
const panelUV = (u,[z])=>[(7+563*(z+7.563)/5.262)/1024,(510+508*u)/1024];

function hub(x, angle, r, z) {
  return [x+r*Math.cos(angle),Y+r*Math.sin(angle),z];
}

function fan(a,x) {
  const rear = rings([[-6.269,1.52]])[0];
  a.face(null,'solid','#121f2c',Array.from({length:40},(_,i)=>oval(rear,i/40,x)));
  // Two differently tinted strips give each swept vane a polished leading bevel.
  const pitch = TAU/23;
  for (let k=0; k<23; k++) {
    const strip = (u,v) => {
      const angle = k*pitch + .46*u**1.3 + pitch*v*lerp(.84,.99,u);
      return hub(x,angle,lerp(.321,1.478,u),-6.453+v*.156-.097*Math.sin(u*2.07));
    };
    a.grid(null,'metal',(_,i)=>['#dae7ed','#98adbb','#4c6172'][Math.floor(i/6)],5,2,
      (u,v)=>strip(u,.14*v),{reverse:true});
    a.grid(null,'metal',(_,i)=>['#849aae','#4c6073','#2b3e4d'][Math.floor(i/6)],5,2,
      (u,v)=>strip(u,.14+.86*v),{reverse:true});
  }
  const tipZ = r => -7.207+.851*(r/.414)**1.765;
  const spinner = [.024,.072,.132,.207,.273,.346,.414].map(r=>[tipZ(r),r]);
  loft(a,'solid','#223141',rings(spinner),24,{x,caps:true});
  a.grid(null,'solid','#f7f6e9',31,1,(u,v)=>{
    const r = .043+.302*u, angle = TAU*(u*1.35-.12);
    return hub(x,angle,r+.042*v,tipZ(r+.042*v)-.02);
  });
  a.ellipsoid(null,'solid','#ff841c',[x,Y,-7.196],[.079,.079,.06],{sides:10,rings:5});
}

function pod(a,side) {
  const x = side*8.67;
  const steel = (rows,tint,sides=40)=>loft(a,'metal',tint,rings(rows),sides,{x});
  steel([[-6.36,1.462],[-6.826,1.477],[-7.224,1.511],[-7.48,1.548],[-7.694,1.578]],
    ([,,z])=>z< -7.477?'#576b77':z< -7.19?'#455461':'#24323c');
  steel([[-7.694,1.578],[-7.82,1.613],[-7.892,1.691],[-7.896,1.743],
    [-7.826,1.819],[-7.704,1.869],nacelle[0]],'#dde6ed');
  loft(a,'aero',W,rings(nacelle),40,{x,uv:panelUV});
  fan(a,x);
  // The rear silhouette has stepped metallic rims, a deep annulus and a short
  // centre cone. Its warm and cool bands are painted into the vertex colours.
  steel([nacelle.at(-1),[-2.255,1.615],[-2.243,1.537],[-2.341,1.497]],'#bccad1');
  steel([[-2.341,1.497],[-2.629,1.398],[-2.921,1.305],[-3.12,1.01]],'#202f3c');
  steel([[-3.12,1.01],[-2.713,1.043],[-2.504,1.052],[-2.025,1.09],[-1.736,1.103]],
    ([,,z])=>z< -2.4?'#424f59':'#94a1a9');
  steel([[-1.736,1.103],[-1.636,1.09],[-1.245,1.003],[-.925,.906],[-.786,.862]],
    (_,i)=>i%2?'#6e7579':'#878681');
  steel([[-.786,.862],[-.711,.83],[-.711,.766],[-.782,.735]],'#c5c3bd');
  steel([[-.782,.735],[-1.216,.694],[-1.296,.41]],'#121e25');
  loft(a,'metal',([,,z])=>z<-.56?'#414b51':'#a59b8b',rings([
    [-1.296,.41],[-.972,.465],[-.652,.423],[-.37,.366],[-.128,.281],[.141,.098],
  ]),24,{x,caps:true});
  for (let k=0; k<20; k++) {
    const t = k*TAU/20;
    a.face(null,'metal','#36454e',[hub(x,t,1.053,-2.513),hub(x,t+.043,1.053,-2.513),
      hub(x,t+.031,1.099,-2.023),hub(x,t,1.099,-2.023)]);
  }
}

function distant(a,x) {
  const plain = (list,col,caps=false) => loft(a,'solid',col,rings(list),14,{x,caps});
  plain([[-6.392,1.519],[-7.69,1.586]],'#2e4151');
  plain([[-7.69,1.586],[-7.897,1.725],nacelle[0]],'#b7c6d3');
  loft(a,'aero',W,rings([nacelle[0],nacelle[3],nacelle.at(-1)]),14,{x,uv:panelUV});
  plain([nacelle.at(-1),[-2.628,1.421],[-2.95,1.053]],'#304256');
  plain([[-2.95,1.053],[-1.711,1.086],[-.714,.836]],'#7d8992');
  plain([[-.714,.836],[-1.096,.412]],'#15232b');
  plain([[-1.096,.412],[.108,.134]],'#8a9194',true);
  plain([[-7.134,.067],[-6.36,.37]],'#667080');
  const ring = rings([[-6.364,1.524]])[0];
  a.face(null,'solid','#1a2a39',Array.from({length:14},(_,i)=>oval(ring,i/14,x)));
}

export function fans(a,far) {
  for (const side of signs) {
    if (far) distant(a,side*8.67);
    else pod(a,side);
  }
}

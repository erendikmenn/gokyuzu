// St Paul's in London. +Z is the western flight of steps. The lantern axis
// is the survey origin. Heights follow the City of London / Poley sections.
import { gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';

const stone=0xe1d9c8, ash=0xbeb7a8, ivory=0xfdf5df, dark=0x484943;
const lead=0x9da9b0, ribs=0xc3ced0, gold=0xe4b34c, black=0x22252b;
const pane=m=>m.night?glow(0xe9af66):0x444348;

function shaft(m,x,y,z,r,h) {
  // Shafts disappear into the entablature. Keep flared capitals up close.
  const ring=m.detail?[[y,r],[y+h-.88,r*.87,ivory],[y+h,r*1.41,stone]]:
    [[y,r],[y+h,r,ivory]];
  lathe(m,x,z,ring,m.detail?6:3,false);
}

function dome(m) {
  const {night,detail,beam,tower,face}=m;
  const n=detail?32:16;
  const top=night?glow(0xffc356):gold;
  lathe(m,0,0,detail?[[31,20.51],[41.3,20.51,stone],[41.9,20.75,ivory],[42,20.75,ivory],
    [42,16.53,stone],[52,16.5,night?glow(0xa67d4b):ash],[52.28,20.63,dark],
    [54.4,20.63,stone],[54.9,21.1,ivory],[55.7,21.1,stone],[56,16.91,ash],
    [63.5,16.83,stone],[64.6,17.34,ivory],[65.5,17.31,dark]]:
    [[31,20.51],[42,20.51,stone],[42,16.5,stone],[52,16.5,ash],[52,21.08,dark],
    [55.7,21.08,ivory],[56,16.91,ash],[65.5,17.31,stone]],n,false);
  // The peristyle's 32 columns stand clear of the recessed drum. Every
  // fourth intercolumniation is filled with a shallow buttress.
  for(let i=0;i<32;i++) {
    const a=i*tau/32, x=Math.sin(a),z=Math.cos(a);
    shaft(m,x*19.12,42,z*19.12,.71,10.22);
    const angle=a+tau/64, s=Math.sin(angle),c=Math.cos(angle);
    const p=wall(16.8*s,16.8*c,s,c);
    if(!detail) {
      if(i%2)panel(m,p,0,58.57,2.32,3.24,.41,dark);
      continue;
    }
    if(i%4===0)panel(m,p,0,42,3.15,10.4,2.13,stone);
    else panel(m,p,0,43.35,1.67,6.61,.045,pane(m));
    panel(m,p,0,59.41,1.68,2.11,.04,pane(m));
    panel(m,p,0,61.52,1.97,.41,.14,ivory);
    beam(p(-1.45,56,.13),p(-1.45,63.51,.13),.22,ivory);
    for(let k=0;k<2;k++)panel(m,p,k*1.69-.82,54.64,.62,.84,4.38,ash);
    panel(m,p,0,38.41,4,.44,3.78,ivory);
  }

  // Lead skin between the 65.5 and 84.8 m springing and crown. The ribs
  // follow the curved section all the way to the Golden Gallery.
  const rows=detail?8:4;
  function cap(i,j,r=0) {
    const a=i*tau/n, t=1.346*j/rows, radius=17.31*Math.cos(t)+r;
    return [Math.sin(a)*radius,65.5+19.3*Math.sin(t)/Math.sin(1.346),Math.cos(a)*radius];
  }
  for(let i=0;i<n;i++)for(let j=0;j<rows;j++) {
    face(i%4===1?0x91a0aa:lead,cap(i,j),cap(i+1,j),cap(i+1,j+1),cap(i,j+1));
    if(detail&&!(i%2))beam(cap(i,j,.06),cap(i,j+1,.06),.149,ribs);
  }
  lathe(m,0,0,[[84.7,4.18],[85.22,4.45,ivory],[86.3,4.45,ash],[86.67,3.11,stone],
    [94.76,3.09,stone],[95.45,3.68,ivory],[96,2.36,ash],[99.4,2.18,stone],
    [100.4,2.3,lead],[102.2,1.38,ribs],[103.34,.58,lead],[104,.53,top]],detail?12:8);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,x=Math.sin(a),z=Math.cos(a),p=wall(3.13*x,3.13*z,x,z);
    panel(m,p,0,87.31,1.26,6.12,.04,pane(m));
    beam(p(-1.05,86.27,.18),p(-1.05,94.97,.18),.31,ivory);
  }
  lathe(m,0,0,[[103.81,.43],[104.5,1.13,top],[105.7,1.13,top],[106.53,.41,top]],8);
  tower(0,106.4,0,.25,5.2,.21,top,6);
  beam([-1.68,109.86,0],[1.68,109.86,0],.22,top);
}

function belfry(m,s) {
  const {box,detail,beam,tower,night}=m;
  const x=s*20.28,z=77.22;
  const shine=night?glow(0xf8c355):gold;
  box(x,-13,z,13.72,44.52,13.94,stone);
  box(x,31.52,z,12.51,9.86,12.6,stone);
  for(const [a,b] of detail?[[0,1],[s,0],[0,-1]]:[[0,1]]) {
    const p=wall(x+a*6.31,z+b*6.32,a,b);
    dial(m,p,36.48,2.7,black,ivory,s>0?shine:undefined);
    if(detail) {
      for(const u of [-4.46,4.46])panel(m,p,u,31.5,1.12,9.9,.17,ivory);
      panel(m,p,0,40.62,12.54,.67,.33,ivory);
      for(let j=0;j<12;j++) {
        const arch=(k,r)=>p(r*Math.cos(k*tau/24),36.48+r*Math.sin(k*tau/24),.38);
        m.face(stone,arch(j,3.15),arch(j,3.58),arch(j+1,3.58),arch(j+1,3.15));
      }
    }
  }
  lathe(m,x,z,detail?[[41.35,5.72],[42.23,5.83,ivory],[42.57,4.46,ash],
    [50.54,4.43,dark],[51.21,5.39,stone],[52.02,5.11,ivory],[53.11,3.68,ash],
    [58.17,3.35,stone],[58.73,3.58,ivory],[59.33,2.73,lead],[61.67,2.24,lead],
    [64.03,1.04,lead],[64.63,.72,ash],[65.12,.72,shine],[65.96,.25,shine]]:
    [[41.35,5.72],[42.57,4.46,stone],[50.54,4.43,dark],[52,5.16,ivory],
    [53.11,3.68,stone],[58.73,3.58,stone],[64.4,.78,lead],[65.96,.25,shine]],8);
  if(!detail) {
    for(const a of sides)for(const b of sides)shaft(m,x+a*3.47,42.1,z+b*3.47,.59,8.7);
    return;
  }
  for(const y of [15.25,30.38]) {
    box(x,y,z,14.43,1.16,14.72,ivory);
    box(x,y-.53,z,14.16,.45,14.5,ash);
  }
  for(let i=0;i<8;i++) {
    const a=tau*i/8, u=Math.sin(a),v=Math.cos(a);
    const p=wall(x+4.86*u,z+4.86*v,u,v);
    for(const k of sides) {
      const [cx,,cz]=p(k*.85,42);
      shaft(m,cx,42.21,cz,.34,8.39);
    }
    const q=wall(x+3.51*u,z+3.51*v,u,v);
    m.arch(...q(0,53.76,.05),a,1.17,3.5,pane(m),ivory);
    beam(p(-1.14,51.43,.23),p(0,52.88,.23),.19,ivory);
    beam(p(1.14,51.43,.23),p(0,52.88,.23),.19,ivory);
    if(i%2)tower(...p(0,51.92,.3),.34,2.47,.08,stone,5);
  }
}

function bay(m,p,w) {
  const {detail,beam,face}=m;
  const u=w*.5-.56;
  if(!detail) {
    panel(m,p,0,4.7,w*.39,8.22,.14,pane(m));
    panel(m,p,0,19.3,w*.31,6.77,.14,pane(m));
    return;
  }
  const a=p(0,0),b=p(0,0,1);
  m.arch(...p(0,4.17,.19),Math.atan2(b[0]-a[0],b[2]-a[2]),2.86,8.91,pane(m),ivory);
  panel(m,p,0,19.33,2.16,6.41,.16,pane(m));
  for(const s of sides) {
    beam(p(u*s,2.44,.24),p(u*s,29.12,.24),.42,stone);
    beam(p(s*1.42,18.94,.29),p(s*1.42,26.17,.29),.18,ivory);
    beam(p(s*2.24,26.09,.31),p(0,27.66,.31),.17,ivory);
  }
  face(ash,p(-2.25,26,.2),p(2.25,26,.2),p(0,27.68,.2));
  panel(m,p,0,18.4,3.61,.54,.29,ivory);
  panel(m,p,0,3.82,3.75,.38,.31,ivory);
  panel(m,p,0,15.16,w,1.14,.35,ivory);
  panel(m,p,0,15.02,w,.15,.35,ash);
  panel(m,p,0,30.37,w,1.15,.36,ivory);
  for(let j=1;j<4;j++)panel(m,p,0,4.2+j*1.91,2.83,.14,.24,ash);
}

function portico(m) {
  const {box,face,beam,detail}=m;
  const p=wall(0,85.54);
  box(0,-14,80,34.4,17,11.91,ash);
  const n=detail?21:3;
  for(let i=0;i<n;i++)box(0,-13,98-(i+.5)*12.13/n,38.74,13+3*(i+1)/n,12.13/n,stone);
  // Paired lower columns and a narrower second order beneath the pediment.
  for(const s of sides) {
    for(const i of [2.63,7.86,13.1])for(const k of sides)shaft(m,s*i+.96*k,3,84.64,.78,12.16);
    for(const i of [2.8,8.32])for(const k of sides)shaft(m,s*i+.95*k,18.1,84.65,.7,11.14);
    bay(m,wall(20.28*s,84.19),9.68);
    bay(m,wall(27.14*s,77.22,s,0),11.82);
    panel(m,p,s*7.31,3.18,3.12,8.31,-7.96,dark);
    panel(m,p,s*11.41,18.27,1.65,9.32,-7.95,pane(m));
  }
  box(0,15.13,81.3,33.8,2.97,9.09,stone);
  box(0,29.22,81.3,24.8,2.3,9.3,stone);
  face(ash,p(-12.4,31.52),p(12.4,31.52),p(0,37.94));
  gable(m,p,24.8,9.7,31.52,6.42,lead);
  panel(m,p,0,3.12,4.81,11.77,-7.95,dark);
  panel(m,p,0,18.17,3.12,10.33,-7.95,pane(m));
  if(!detail)return;
  panel(m,p,0,3.04,21.85,12.08,-8.003,ash);
  panel(m,p,0,18.12,21.85,11.12,-8.003,ash);
  for(const s of sides)for(const u of [1.82,4.94,9.7])
    beam(p(s*u,3.1,-7.77),p(s*u,14.98,-7.77),.29,stone);
  for(const y of [15.09,17.76,29.2,31.26])beam(p(-12.42,y,.37),p(12.42,y,.37),.32,ivory);
  for(const s of sides) {
    beam(p(s*12.53,31.65,.34),p(0,38.08,.34),.38,ivory);
    for(let j=1;j<7;j++)m.tower(...p(s*j*1.53,31.66,.05),.64,(7-j)*.68,.19,stone,5);
    for(const u of [11.66,16.34,24.41]) {
      m.tower(...p(s*u,31.5,-1.67),.68,2.63,.39,ivory,6);
      m.tower(...p(s*u,34.12,-1.67),.42,.74,.26,stone,6);
    }
  }
}

function transept(m,s) {
  const {box,detail,beam,face}=m;
  const x=35.83*s,p=wall(37.5*s,0,s,0);
  box(29.66*s,-15,0,15.68,46.54,34.33,stone);
  const n=detail?16:8;
  for(const y of [-13,15.21])m.tower(x,y,0,7.16,y<0?15.97:2.22,7.16,stone,n);
  for(let j=0;j<6;j++) {
    const a=(j-2.5)*Math.PI/6;
    shaft(m,x+s*6.32*Math.cos(a),2.9,6.32*Math.sin(a),.61,12.4);
  }
  face(stone,p(-10.4,31.5,.43),p(10.4,31.5,.43),p(0,36.85,.43));
  for(const k of sides) {
    beam(p(k*10.55,31.33,.55),p(0,37.05,.55),.31,ivory);
    bay(m,wall(s*37.5,k*12.2,s,0),7.82);
    if(detail) {
      bay(m,wall(s*30.54,k*17.17,0,k),12.84);
      bay(m,wall(s*20.39,1+k*23.83,0,k),5.52);
    }
  }
  panel(m,p,0,17.41,3.27,9.67,.19,pane(m));
  if(detail)for(const u of [-8.12,-5.93,-3.2,3.2,5.93,8.12])
    beam(p(u,17.37,.44),p(u,30.45,.44),.43,ivory);
}

export function stPauls(m) {
  const {box,detail}=m;
  box(0,-17,7.7,34.5,48.53,139.6,stone);
  box(0,-14,1,47.3,45.55,47.66,ash);
  box(0,-14,63,50.4,45.56,16.31,stone);
  // East end, choir, nave and transept roofs.
  const n=detail?20:10;
  m.tower(0,-16,-61.51,9.69,47.31,9.69,stone,n);
  m.tower(0,31.31,-61.51,9.83,4.69,1.37,lead,n);
  if(detail)for(let i=-4;i<=4;i++) {
    const a=Math.PI+i*tau/20,s=Math.sin(a),c=Math.cos(a),p=wall(s*9.69,-61.51+c*9.69,s,c);
    panel(m,p,0,15.16,3.12,1.15,.1,ivory);
    panel(m,p,0,30.37,3.12,.94,.09,ivory);
    if(i%2===0) {
      m.arch(...p(0,4.41,.17),a,2.19,8.96,pane(m),ivory);
      panel(m,p,0,19.09,1.82,6.41,.14,pane(m));
    } else m.beam(p(0,2.61,.21),p(0,29.37,.21),.34,ivory);
  }
  gable(m,wall(0,77.66),16.25,140.26,31.52,4.48,ribs,stone);
  gable(m,wall(37.54,0,1,0),16.2,75.08,31.52,4.48,ribs,stone);
  for(const s of sides) {
    if(detail)for(const a of [-62.2,23.9])for(let j=0;j<13;j++) {
      const z=a+j*3.21;
      m.beam([0,36.05,z],[s*8.07,31.58,z],.079,lead);
    }
    for(const [a,b,count] of [[-62,-22.65,4],[23.9,54.86,3]]) {
      const span=b-a,step=span/count;
      for(let j=0;j<count;j++)bay(m,wall(s*17.25,a+(j+.5)*step,s,0),step);
      if(detail) {
        box(s*17.05,31.5,(a+b)/2,.63,2.4,span,stone);
        for(let j=0;j<count*4;j++)panel(m,wall(s*17.4,a+(j+.5)*step/4,s,0),0,31.98,1.36,1.48,.09,ash);
      }
    }
    if(detail) {
      bay(m,wall(s*13.25,-62.1,0,-1),7.6);
      bay(m,wall(s*21.24,54.84,0,-1),7.6);
    }
    bay(m,wall(s*25.2,62.55,s,0),12.85);
    transept(m,s);
    belfry(m,s);
  }
  portico(m);
  dome(m);
}

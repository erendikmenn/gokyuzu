// Towers of Dubai and Doha whose outline a city block cannot carry.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const alloy=0xc3c9cb, pale=0xe2e5e3, shade=0x8d979b, copper=0x857b74, silver=[0x7d929c,0x8a9fa8,0x71868f], dark=0x3f4d55;

// Two triangular towers. The roof rises to one corner, which ends in a needle
// of 43.7 metres. The needles of the two towers look at each other across the
// gardens.
export function emiratesTower(m,site) {
  const {detail,face,night,beam}=m, hotel=site.id.endsWith('hotel');
  const top=(hotel?309:354.6)-43.7, eaves=top-(hotel?42:46), R=31;
  const plan=[0,1,2].map(i=>[R*Math.sin(tau*i/3),R*Math.cos(tau*i/3)]);
  const high=[top,eaves,eaves];
  for(let k=0;k<3;k++) {
    const A=plan[k],B=plan[(k+1)%3],L=Math.hypot(B[0]-A[0],B[1]-A[1]);
    const nx=(A[1]-B[1])/L*-1,nz=(B[0]-A[0])/L*-1;
    // Outward normal: away from the middle of the plan.
    const s=Math.sign(nx*(A[0]+B[0])+nz*(A[1]+B[1])),p=wall((A[0]+B[0])/2,(A[1]+B[1])/2,s*nx,s*nz);
    const left=p(-L/2,0),onA=Math.hypot(left[0]-A[0],left[2]-A[1])<1;
    const hl=high[onA?k:(k+1)%3],hr=high[onA?(k+1)%3:k];
    face(alloy,p(-L/2,-8),p(L/2,-8),p(L/2,hr),p(-L/2,hl));
    const step=detail?8.2:27,n=Math.floor((eaves-30)/step);
    for(let j=0;j<n;j++) {
      const y=24+j*step,h=step*.62,code=(j*7+k*5)%9;
      const pane=i=>night&&(code+i*4)%9<3?glow(i%2?0xd7e2ea:0xe7bd80):undefined;
      // Copper glass in the middle bays, silver at the sides.
      panel(m,p,0,y,L*.34,h,.2,pane(0)??copper);
      for(const u of sides)panel(m,p,u*L*.31,y,L*.24,h,.2,pane(u+2)??silver[(j+k)%3]);
      if(detail)panel(m,p,0,y+h,L*.92,.7,.32,pale);
    }
    // A tall recess opens the foot of every face between the legs.
    panel(m,p,0,0,L*.62,20,.25,night?glow(0xd9c39a):dark);
    if(hl!==hr) {
      const u=hl>hr?-1:1;
      const [a,b,c]=[p(-u*L*.36,eaves-3,.2),p(u*L*.44,eaves-3,.2),p(u*L*.44,top-9,.2)];
      if(u>0)face(shade,a,b,c);else face(shade,b,a,c);
    }
    const [x,z]=plan[k];
    lathe(m,x*.93,z*.93,[[-8,3.9],[high[k]-1,3.9,pale],[high[k]+(k?1:3),k?3.2:1.2,pale]],detail?12:6);
  }
  const roof=plan.map(([x,z],i)=>[x,high[i],z]);
  face(pale,roof[0],roof[1],roof[2]);
  const [x,z]=plan[0].map(v=>v*.93);
  beam([x,top,z],[x,top+14,z],1,alloy);
  m.tower(x,top+13.9,z,.9,29.8,.12,night?glow(0xff5040):pale,detail?6:4);
}

// A round tower with a dome, behind an oriental lattice, drawn as one layer of
// lozenges where the real one has four.
export function dohaTower(m) {
  const {detail,face,night,beam}=m, r=22.5,n=detail?32:12,rows=detail?38:9,H=202;
  const steel=[0xaeb4b1,0xa2a9a7,0xb8bdb9],deep=0x66757a;
  const at=(i,y,q)=>[q*Math.sin(tau*i/n),y,q*Math.cos(tau*i/n)];
  for(let i=0;i<n;i++)for(let j=0;j<rows;j++) {
    const y=-6+(H+6)*j/rows,Y=-6+(H+6)*(j+1)/rows,code=(i*11+j*7+i*j)%13;
    if(!detail) { face(night&&code<4?glow(0xb98f52):steel[(i+j)%3],at(i,y,r),at(i+1,y,r),at(i+1,Y,r),at(i,Y,r)); continue; }
    // Lattice eyes: a diamond in each field, open to the lit floors behind.
    face(steel[(i+j)%3],at(i,y,r),at(i+1,y,r),at(i+1,Y,r),at(i,Y,r));
    const c=(y+Y)/2,h=(Y-y)*.42;
    face(night&&code<7?glow(code%3?0xf0b45e:0xdfcfa2):deep,at(i+.5,c-h,r+.12),at(i+.86,c,r+.12),at(i+.5,c+h,r+.12),at(i+.14,c,r+.12));
  }
  const k=detail?7:3;
  lathe(m,0,0,Array.from({length:k+1},(_,j)=>{ const a=j/k*Math.PI/2*.97; return [H+27*Math.sin(a),r*Math.cos(a),steel[j%3]]; }),n);
  beam([0,H+26,0],[0,238.1,0],.5,pale);
}

// Waisted like a whirlwind and held by a net of diagonal steel.
export function tornadoTower(m) {
  const {detail,face,night,beam}=m,H=195,n=detail?24:12,rows=detail?26:8;
  const r=y=>20+7.6*((Math.max(0,y)/H-.42)/.58)**2;
  const at=(i,y,d=0)=>[(r(y)+d)*Math.sin(tau*i/n),y,(r(y)+d)*Math.cos(tau*i/n)];
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    const y=-6+(H+6)*j/rows,Y=-6+(H+6)*(j+1)/rows,code=(i*5+j*7+i*j)%11;
    face(night&&code<4?glow(code%2?0xd4e2ee:0xe6bd80):[0x5d7f93,0x6b8da0,0x527286][(i+2*j)%3],at(i,y),at(i+1,y),at(i+1,Y),at(i,Y));
    if(detail)face(0xb9c4c8,at(i,Y-.9,.08),at(i+1,Y-.9,.08),at(i+1,Y,.08),at(i,Y,.08));
  }
  const top=Array.from({length:n},(_,i)=>at(i,H));
  for(let i=2;i<n;i++)face(alloy,top[0],top[i-1],top[i]);
  const steps=detail?10:4,legs=detail?12:6;
  for(let i=0;i<legs;i++)for(const s of sides)for(let j=0;j<steps;j++) {
    const q=t=>at((i+s*t*2.5)*n/legs,H*t,.4);
    beam(q(j/steps),q((j+1)/steps),.55,night?glow(0xa9c8ea):pale);
  }
}

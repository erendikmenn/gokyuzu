// Ashlar courses for Kaleiçi. The mortar bed is the wall of the parent
// mesh. Stagger the joints and vary block lengths without changing the span.
import { panel, sides, tau, glow } from './landmark-architecture.js';

export const lime=[0xe1caa4,0xd2ba97,0xd7c8b0,0xdbbd99,0xcfb18c,0xe2cdad];
export const travertine=[0xbfa889,0xa88a6b,0xb89c79,0xc5b19a,0xd2bfa0,0xaf9b81,0x988671];
export function ashlar(m,p,width,y,top,rows,cols,d,palette=lime,seed=0) {
  if(!m.detail)return;
  const h=(top-y)/rows;
  for(let i=0;i<rows;i++) {
    const n=cols+(i%2),v=y+h*i,f=seed+i*41;
    let start=-width*.5;
    for(let j=1;j<=n;j++) {
      const r=(j*j*21+f*(j+2)*19+17*(i+j))%97;
      const end=j===n?width*.5:width*((j+(i%2?.24:-.13)+r*.003-.16)/n-.5);
      panel(m,p,(start+end)*.5,v+.008,end-start-.013,h-.019,d+.00017*r,palette[r%palette.length]);
      start=end;
    }
  }
}

// Only the loose end of the flag billows. The emblem stays planar and
// legible on both faces without transparency or another material.
export function ensign(m,x,y,z,h,size) {
  const {detail,tower,face,night}=m;
  tower(x,y,z,.047,h,.032,0x807869,detail?7:4);
  const cloth=night?glow(0xb82832):0xe30a17,mark=night?glow(0xfff9ed):0xfff9ed;
  const p=(u,v,w=0)=>[x+u*size,y+h+size*(v-.66),z+w*size];
  const edge=(u,v)=>p(u,v-.088*u,u>1?.105*Math.sin(12*(u-1)):0);
  for(const [a,b] of [[0,1],[1,1.125],[1.125,1.25],[1.25,1.375],[1.375,1.5]])
    face(cloth,edge(a,-.5),edge(b,-.5),edge(b,.5),edge(a,.5));
  const n=detail?17:7;
  for(const s of sides) {
    const pt=(u,v)=>p(u,v-.088*u,s*.016);
    const arc=(i,r,cx,start)=>{
      const a=start+i*(tau-2*start)/n;
      return pt(cx+r*Math.cos(a),r*Math.sin(a));
    };
    const out=i=>arc(i,.25,.5,Math.acos(.61));
    const cut=i=>arc(i,.2,.625,Math.acos(.1375));
    for(let i=0;i<n;i++) {
      if(i===0)face(mark,out(0),out(1),cut(1));
      else if(i===n-1)face(mark,out(i),out(n),cut(i));
      else face(mark,out(i),out(i+1),cut(i+1),cut(i));
    }
    const star=i=>{
      const r=i%2?.048:.125;
      return pt(.869-r*Math.cos(i*tau/10),r*Math.sin(i*tau/10));
    };
    for(let i=0;i<10;i++)face(mark,star(i),star(i+1),pt(.869,0));
  }
}

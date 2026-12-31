// The two towers that mark Riyadh's Olaya district.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const alloy=0xc9ced1, pale=0xe4e6e4, shade=0x8b9499, gold=0xd9a441;
const blue=[0x8b9fae,0x90a4b2,0x8699a9,0x93a7b5,0x899dac];
const smoke=[0x5e6a70,0x6d7a80,0x536067,0x76838a];

// A pointed oval, 76.8 by 37.8 metres. Above 205 metres it is cut open by an
// inverted arch, and a steel bridge spans the gap at the top. +X is the long
// axis of the oval.
export function kingdomCentre(m) {
  const {detail,face,night}=m, half=38.4, top=302, floor=205, gap=28, n=detail?26:12;
  // The same corners for the front and, the other way round, for the back.
  const turned=(s,col,...q)=>face(col,...(s>0?q:q.reverse()));
  const depth=x=>18.9*Math.max(0,1-(x/half)**2)**.72;
  const crest=x=>Math.min(top,floor+(top-3-floor)*(Math.abs(x)/gap)**2.1);
  const xs=Array.from({length:n+1},(_,i)=>-half*Math.cos(Math.PI*i/n));
  const step=detail?7:23;
  for(let i=0;i<n;i++) {
    const a=xs[i],b=xs[i+1],A=crest(a),B=crest(b),low=Math.min(A,B);
    for(const s of sides) {
      const p=(x,y,d=0)=>[x,y,s*(depth(x)+d)];
      const quad=(col,y0,y1,d=0)=>turned(s,col,p(a,y0,d),p(b,y0,d),p(b,y1,d),p(a,y1,d));
      let y=-8,j=0;
      while(y<low-.01) {
        const Y=y+step*1.5>low?low:y+step;
        const code=(Math.imul(i*31+j*17+(s>0?5:0),0x9e3779b1)>>>8)%11;
        quad(night&&code<4?glow(detail?code%2?0x8996a2:0x9c8560:code%2?0x5f6a74:0x6a5c44):blue[code%5],y,Y);
        if(detail)quad(shade,Y-.6,Y,.12);
        y=Y;j++;
      }
      // One end of the slope always starts at the straight wall.
      if(Math.max(A,B)-low>.01) {
        const tip=A>B?p(a,A):p(b,B);
        turned(s,blue[i%5],p(a,low),p(b,low),tip);
      }
    }
    // Bright metal lines the inside of the arch.
    const q=(x,s)=>[x,crest(x)+.05,s*(depth(x)+.5)];
    face(night?glow(0x4d80b4):pale,q(a,1),q(b,1),q(b,-1),q(a,-1));
  }
  // The rim of the arch on both faces, and the bridge between the horns.
  if(detail)for(const s of sides)for(let i=0;i<20;i++) {
    const X=j=>gap*(j/10-1),q=(j,d)=>[X(j),Math.min(top,crest(X(j)))+d,s*(depth(X(j))+.6)];
    turned(s,alloy,q(i,-3),q(i+1,-3),q(i+1,0),q(i,0));
  }
  const k=detail?8:2;
  for(let i=0;i<k;i++) {
    const X=j=>-gap+2*gap*j/k,Y=j=>top-7.7+1.6*(2*j/k-1)**2,w=4;
    const at=(j,y,z)=>[X(j),Y(j)+y,z];
    face(shade,at(i,0,-w),at(i+1,0,-w),at(i+1,0,w),at(i,0,w));
    face(pale,at(i,4,w),at(i+1,4,w),at(i+1,4,-w),at(i,4,-w));
    for(const s of sides)turned(s,night?glow(0xdfeaf5):blue[i%5],at(i,0,s*w),at(i+1,0,s*w),at(i+1,4,s*w),at(i,4,s*w));
  }
}

// Four curved corner beams meet above a globe of golden glass.
export function alFaisaliah(m) {
  const {detail,face,night,beam,box}=m, base=20.6;
  const w=y=>base*(1-(Math.max(0,y)/252)**2.35);
  const levels=[], decks=[62,118,172];
  for(let y=-8;y<184;y+=detail?8:32)levels.push(y);
  levels.push(186);
  for(let k=0;k<4;k++) {
    const a=tau*k/4,u=Math.sin(a),v=Math.cos(a);
    const p=(x,y,d)=>wall(0,0,u,v)(x,y,d);
    for(let j=1;j<levels.length;j++) {
      const y=levels[j-1],Y=levels[j],r=w(y)-1.1,R=w(Y)-1.1,n=detail?5:1;
      for(let i=0;i<n;i++) {
        const s=t=>2*t/n-1,code=(i*5+j*3+k*7+i*j)%9;
        face(night&&code<3?glow(code?0xe8c083:0xd4dde2):smoke[(i+j+k)%4],p(s(i)*r,y,r),p(s(i+1)*r,y,r),p(s(i+1)*R,Y,R),p(s(i)*R,Y,R));
      }
      if(detail)face(alloy,p(-R,Y-1.1,R+.25),p(R,Y-1.1,R+.25),p(R,Y,R+.12),p(-R,Y,R+.12));
    }
    // Large K braces close each of the three parts of the tower.
    for(const y of decks) {
      const W=w(y),h=12;
      panel(m,p,0,y-1.2,2*W,2.4,W+.35,pale);
      if(detail)for(const s of sides)beam(p(s*w(y-h*1.4)*.96,y-h*1.4,w(y-h*1.4)+.2),p(0,y-1,W+.2),.75,pale);
    }
    // The corner beam, all the way up to the lantern.
    const n=detail?18:7;
    for(let j=0;j<n;j++) {
      const y=-8+252*j/n,Y=-8+252*(j+1)/n,c=[tau*(k+.5)/4];
      const q=h=>{ const R=w(h)*Math.SQRT2; return [R*Math.sin(c[0]),h,R*Math.cos(c[0])]; };
      beam(q(y),q(Y),detail?1.7-.9*j/n:2,alloy);
    }
  }
  box(0,185,0,2*w(186),1.6,2*w(186),pale);
  // The globe: panes set at an angle to each other, 24 metres across.
  const rows=detail?8:4,n=detail?16:8,R=12,c=199;
  const at=(i,j)=>{ const e=Math.PI*(j/rows-.5),a=tau*(i+(j%2)/2)/n; return [R*Math.cos(e)*Math.sin(a),c+R*Math.sin(e),R*Math.cos(e)*Math.cos(a)]; };
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    const s=j%2,g=q=>night?glow([0xffd27a,0xf2b954,0xe5a840][q%3]):[gold,0xe7ba5e,0xc48f33][q%3];
    if(s) { face(g(i+j),at(i,j),at(i+1,j),at(i+1,j+1)); if(j<rows-1)face(g(i+j+1),at(i+1,j),at(i+2,j+1),at(i+1,j+1)); }
    else { if(j)face(g(i+j),at(i,j),at(i+1,j),at(i,j+1)); face(g(i+j+1),at(i+1,j),at(i+1,j+1),at(i,j+1)); }
  }
  lathe(m,0,0,[[236,1.6],[243,2.3,pale],[247,2.3,night?glow(0xf4e6bd):alloy],[250,1.1,alloy],[267,.08,pale]],detail?8:5,false);
}

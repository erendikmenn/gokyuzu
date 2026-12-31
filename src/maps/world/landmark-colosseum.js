// The Colosseum in Rome. +X is the eastern end of the long axis, -Z the
// northern entrance. 188 x 156 m, 48.5 m, 80 bays, 31 of them complete. The
// outer ring survives on the north side only, between two 19th-century spurs.
// Sources of the sizes: docs/map/world-landmarks.md
import { glow, panel, tau, wall } from './landmark-architecture.js';

const travertine=0xd6c4a4, pale=0xe6d8bd, worn=0xb9a384, brick=0xa87f5e, tuff=0x94806a;
const recess=0x3b3128, boards=0xb99a70, marble=0xe9e2d2, earth=0x8d7a62;
const major=94, minor=78, bays=80, standing=15;
const floors=[0,10.5,22.3,33.9,48.5];

// Every bay is equally wide along the outer wall. Clockwise from the north.
const turns=(()=>{
  const steps=7200, along=[0];
  for(let i=0;i<steps;i++) {
    const a=(i+.5)*tau/steps;
    along.push(along[i]+Math.hypot(major*Math.cos(a),minor*Math.sin(a)));
  }
  const table=[];
  for(let k=0,i=0;k<bays*2;k++) {
    const goal=along[steps]*k/(bays*2);
    while(along[i+1]<goal)i++;
    table.push((i+(goal-along[i])/(along[i+1]-along[i]))*tau/steps);
  }
  return table;
})();

// Position in half bays at a depth behind the outer wall.
function at(k,depth,y) {
  const a=turns[(k%(bays*2)+bays*2)%(bays*2)];
  return [(major-depth)*Math.sin(a),y,-(minor-depth)*Math.cos(a)];
}
function bayWall(i,depth) {
  const a=at(2*i-1,depth,0),b=at(2*i+1,depth,0);
  const dx=b[0]-a[0],dz=b[2]-a[2],w=Math.hypot(dx,dz);
  // Seen from outside, the bays run right to left.
  const nx=dz/w,nz=-dx/w;
  return {p:wall((a[0]+b[0])/2,(a[2]+b[2])/2,nx,nz),w,angle:Math.atan2(nx,nz)};
}
const rough=i=>((i*37+11)%17)/16;
const distance=i=>Math.min((i+bays)%bays,bays-(i+bays)%bays);

// Faces the arena or the sky when b lies above or outside a.
function strip(m,from,to,step,a,b,col) {
  for(let k=from;k<to;k+=step)
    m.face(col,at(k,...a),at(k+step,...a),at(k+step,...b),at(k,...b));
}

function outer(m) {
  const {detail,beam,night}=m, lit=night?glow(0xf3a14e):recess;
  const a=-2*standing-1,b=2*standing+1;
  for(let i=-standing;i<=standing;i++) {
    const {p,w,angle}=bayWall(i,0), inner=bayWall(i,2.6);
    panel(m,p,0,-7,w,55.5,0,i%4?travertine:pale);
    for(let j=0;j<3;j++) {
      const y=floors[j]+(j?1.5:0),h=j?6.6:7.1;
      if(detail) {
        m.arch(...p(0,y,.07),angle,4.2,h,lit,pale);
        m.arch(...inner.p(0,y,-.07),angle+Math.PI,4,h,recess);
        beam(p(-w/2,floors[j],.12),p(-w/2,floors[j+1]-1.6,.12),.44,pale);
      } else panel(m,p,0,y,3.8,h-.7,.1,lit);
    }
    if(!detail)continue;
    if(i%2)panel(m,p,0,41.2,1.7,2.3,.08,recess);
    panel(m,p,-w/2,floors[3]+1,.9,12.2,.16,pale);
    // Corbels carried the masts of the awning above the attic windows.
    for(let k=-1;k<=1;k++)panel(m,p,k*w/3,44.4,.5,.9,.5,worn);
  }
  strip(m,a,b,2,[2.6,-7],[2.6,48.5],worn);
  strip(m,a,b,2,[2.6,48.5],[0,48.5],pale);
  strip(m,a,b,2,[13,floors[3]],[2.6,floors[3]],earth);
  for(const y of floors.slice(detail?1:3)) {
    strip(m,a,b,2,[-.75,y],[-.75,y-.6],pale);
    if(!detail)continue;
    strip(m,a,b,2,[-.75,y-.6],[0,y-1.5],worn);
    strip(m,a,b,2,[0,y<48?y+.05:y],[-.75,y],pale);
  }
  // Stern's brick spur in the east and Valadier's stepped arches in the west.
  for(const s of [-1,1]) {
    const k=s*(2*standing+1), end=s>0?3:4;
    for(let j=0;j<end;j++) {
      const top=s>0?48.5-j*11.5:48.5-j*10.4-2, q=k+s*j, r=q+s;
      const low=s>0?top-11.5:top;
      const [c,e,C,E]=s>0?[r,q,low,top]:[q,r,top,low];
      m.face(brick,at(c,0,-7),at(e,0,-7),at(e,0,E),at(c,0,C));
      m.face(brick,at(e,2.6,-7),at(c,2.6,-7),at(c,2.6,C),at(e,2.6,E));
      m.face(pale,at(c,0,C),at(e,0,E),at(e,2.6,E),at(c,2.6,C));
      const [near,back]=s>0?[2.6,0]:[0,2.6];
      m.face(brick,at(r,near,-7),at(r,back,-7),at(r,back,low),at(r,near,low));
      if(s<0&&detail)for(let f=0;f<3-j;f++) {
        const u=at(q,-.1,0),v=at(r,-.1,0),dx=u[0]-v[0],dz=u[2]-v[2],w=Math.hypot(dx,dz);
        m.arch((u[0]+v[0])/2,floors[f]+1,(u[2]+v[2])/2,Math.atan2(dz/w,-dx/w),2.1,6.4,lit,pale);
      }
    }
  }
}

// Second ring, exposed all along the south. Its third storey is a broken wall.
function second(m) {
  const {detail,night}=m, lit=night?glow(0xd98a43):recess;
  for(let i=0;i<bays;i++) {
    const hidden=distance(i)<=standing, k=2*i-1;
    const top=hidden?36:29+6.6*rough(i);
    const {p,w,angle}=bayWall(i,13);
    if(!hidden) {
      panel(m,p,0,-7,w,top+7,0,i%5?travertine:worn);
      for(let j=0;j<2;j++) {
        const y=floors[j]+(j?1.5:0);
        if(detail)m.arch(...p(0,y,.06),angle,3.7,6.9,lit,pale);
        else panel(m,p,0,y,3.3,6.3,.1,lit);
      }
      if(detail) {
        if(i%2)panel(m,p,0,26,1.5,2.1,.07,recess);
        for(let j=0;j<2;j++)panel(m,p,-w/2,floors[j],.8,floors[j+1]-floors[j]-1,.2,pale);
      }
    } else panel(m,p,0,floors[3],w,2.1,0,brick);
    // Ragged crest, dropping to the terrace over the second corridor.
    m.face(worn,at(k,15.4,top),at(k+2,15.4,top),at(k+2,13,top),at(k,13,top));
    m.face(brick,at(k,15.4,24),at(k+2,15.4,24),at(k+2,15.4,top),at(k,15.4,top));
    if(detail&&!hidden) {
      const next=distance(i+1)<=standing?36:29+6.6*rough((i+1)%bays);
      m.face(tuff,at(k+2,13,top),at(k+2,15.4,top),at(k+2,15.4,next),at(k+2,13,next));
    }
  }
  if(detail)for(const y of [10.5,22.3]) {
    strip(m,31,129,2,[12.4,y],[12.4,y-.6],pale);
    strip(m,31,129,2,[13,y],[12.4,y],pale);
  }
}

function seating(m) {
  const {detail}=m, step=detail?2:4, around=2*bays;
  // Depth and height from the corridor terrace down to the podium.
  const profile=detail?[[15.4,24,earth],[26,23.6,earth],[27,17.5,brick],[36,12.6,tuff],
    [37,9.5,brick],[46,6.8,tuff],[51.5,6.5,earth],[52,1.2,brick]]:
    [[15.4,24,earth],[26,23.6,earth],[27,17.5,brick],[46,6.8,tuff],[52,1.2,brick]];
  for(let j=1;j<profile.length;j++)
    strip(m,-1,around-1,step,profile[j].slice(0,2),profile[j-1].slice(0,2),profile[j][2]);
  // Bare radial walls stand where the marble seats were quarried away.
  for(let i=0;i<bays;i++) {
    if(!detail&&i%4)continue;
    const k=2*i, high=1.4+1.9*rough(i+5);
    for(const [d,y,D,Y] of [[26,23.6,35.5,12.9+high],[36,12.6,45,7.1+high*.6]]) {
      if(D<40?false:i%2)continue;
      const a=at(k,d,y),b=at(k,D,Y),w=.55;
      const n=[Math.cos(turns[k])*w,0,Math.sin(turns[k])*w];
      const side=(q,s,dy=0)=>[q[0]+s*n[0],q[1]+dy,q[2]+s*n[2]];
      m.face(tuff,side(a,-1,-6.4),side(b,-1,-high-.6),side(b,-1),side(a,-1));
      m.face(brick,side(b,1,-high-.6),side(a,1,-6.4),side(a,1),side(b,1));
      m.face(worn,side(a,-1),side(b,-1),side(b,1),side(a,1));
      m.face(brick,side(b,-1,-high-.6),side(b,1,-high-.6),side(b,1),side(b,-1));
    }
  }
  // The one block of seats rebuilt in the 1930s, beside the eastern gate.
  if(detail)for(let j=0;j<7;j++) {
    const d=45.4-j*1.35,y=7.5+j*.95;
    strip(m,44,50,2,[d,y],[d-1.35,y],marble);
    strip(m,44,50,2,[d,y-.95],[d,y],marble);
  }
}

// The cellars under the lost arena floor, with the partial deck of the east.
function arena(m) {
  const {detail,face,box}=m, a=42,b=26,n=detail?32:16;
  const oval=(i,r,y)=>[(a-r)*Math.sin(i*tau/n),y,(b-r)*Math.cos(i*tau/n)];
  for(let i=0;i<n;i++)face(recess,[0,1.2,0],oval(i,0,1.2),oval(i+1,0,1.2));
  for(const z of detail?[-13,-9.4,-6,-2.4,2.4,6,9.4,13]:[-9,-2.4,2.4,9]) {
    const x=(a-7)*Math.sqrt(1-(z/(b-6))**2), east=Math.min(x,17);
    box((east-x)/2,1.2,z,x+east,3,1,Math.abs(z)<3?worn:brick);
  }
  for(const r of detail?[2.6,5.2]:[4])for(let i=0;i<n;i++) {
    if(oval(i+.5,r,0)[0]>18)continue;
    face(worn,oval(i,r,4.2),oval(i+1,r,4.2),oval(i+1,r+.9,4.2),oval(i,r+.9,4.2));
    face(brick,oval(i,r,1.2),oval(i+1,r,1.2),oval(i+1,r,4.2),oval(i,r,4.2));
    if(detail)face(tuff,oval(i+1,r+.9,1.2),oval(i,r+.9,1.2),oval(i,r+.9,4.2),oval(i+1,r+.9,4.2));
  }
  const edge=[];
  for(let j=-8;j<=8;j++) {
    const z=j/8*b*Math.sqrt(1-(17/a)**2);
    edge.push([a*Math.sqrt(1-(z/b)**2),4.4,z]);
  }
  for(let j=1;j<edge.length;j++) {
    const p=edge[j-1],q=edge[j];
    // The deck comes to a point where its straight edge meets the oval.
    const deck=[q[0]>17.01&&[17,4.4,q[2]],q,p,p[0]>17.01&&[17,4.4,p[2]]].filter(Boolean);
    face(boards,...deck);
    face(worn,[17,1.2,p[2]],[17,1.2,q[2]],[17,4.4,q[2]],[17,4.4,p[2]]);
  }
}

export function colosseum(m) {
  m.floodlight(0xffb469,(code,x,y)=>code===recess?.05:.42-.22*Math.min(1,Math.max(0,y)/48.5));
  outer(m);
  second(m);
  seating(m);
  arena(m);
}

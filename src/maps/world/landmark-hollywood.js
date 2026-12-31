// Los Angeles before its glass towers: City Hall, the drum of Capitol
// Records, Griffith Observatory and the Hollywood Sign.
import { gable, glow, panel, pipe, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, edges, outwards, rect } from './landmark-tower-kit.js';

// Parkinson, Austin and Martin, 1928. +Z runs along Spring Street.
export function losAngelesCityHall(m) {
  const {detail,night,box}=m,stone=0xd3cbbc,trim=0xdcd5c7,granite=0xb0a99d,pane=0x5a5f61,tile=0x7c4e3f;
  m.floodlight(0xfff0d4,(code,x,y)=>code===pane?.04:y>47?.84:.34);
  const s={wall:stone,roof:0x9f9892,glass:[pane,0x555b5e],floor:4,sill:.34,band:0xcdc6b9,bay:3.4,open:.42,pier:stone,deep:.4,lit:.22,foot:5,cope:1.8,far:3};
  const plan=[[38.4,65.2],[-38.7,64.8],[-37.5,17],[-41.4,16.9],[-41.4,-18],[-38.4,-18],[-38.4,-65.8],[38.6,-65.5],[37.9,-13],[38.5,-13],[38.5,12.7],[37.9,12.7]];
  block(m,plan,-8,20,s,1);
  edges(outwards(plan),(p,w)=>{if(detail||w>8)panel(m,p,0,-1,w,4.6,.45,granite);});
  // Light courts of the low block.
  for(const [x0,x1,z0,z1] of [[-35.2,-16.6,-12.3,11],[-21.5,-9.9,-49.5,-22.8],[-19.9,-9.9,22.3,48.6],[10.5,21.2,11.4,26],[10.5,21.7,-26.1,-12]])
    box((x0+x1)/2,20,(z0+z1)/2,x1-x0,.12,z1-z0,0x5b5955);
  const mid={...s,foot:20.5,cope:1.4};
  block(m,rect(-9.8,10.2,-50.3,49.5),20,42.5,mid,3);
  block(m,rect(10.2,27.3,-10.4,10.2),20,42.5,mid,5);
  gable(m,wall(.2,49.5,0,1),20.6,99.8,42.5,4,tile,stone);
  gable(m,wall(27.3,-.1,1,0),20.8,17.2,42.5,4,tile,stone);
  // The tower: tall piers between narrow windows, cut back at two heights.
  const t={...s,floor:3.9,bay:2.6,open:.4,pier:trim,deep:.6,sill:.42,foot:43,cope:2.4,far:4};
  block(m,rect(-10.1,10.1,-15.8,15.6),42,98.5,t,2);
  block(m,rect(-15.6,15.8,-10.4,10.1),42,110,t,4);
  for(const x of sides)for(const z of sides){box(x*12.4,98,z*9.5,2.2,14,2.6,trim);box(x*8.8,96,z*14.4,1.6,5.5,2,trim);}
  // The temple of the crown and its stepped pyramid.
  box(0,110,0,19.6,1.6,19.6,trim);
  box(0,111.6,0,15,8.2,15,night?glow(0xdcb67a):0x7f7a70);
  for(const [nx,nz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    const p=wall(0,0,nx,nz);
    for(let i=0;i<(detail?8:4);i++) {
      const n=detail?8:4,u=((i+.5)/n-.5)*18.2,[x,,z]=p(u,0,9.1);
      box(x,111.6,z,detail?1:1.5,8.2,detail?1:1.5,trim);
    }
  }
  box(0,119.8,0,20.2,1.8,20.2,trim);
  box(0,121.6,0,14.6,5.8,15.1,stone);
  const n=detail?9:4;
  for(let i=0;i<n;i++){const w=14.2*(1-i/n);box(0,127.4+i*9.2/n,0,w,9.2/n,w*1.03,trim);}
  lathe(m,0,0,[[136.4,.9],[138.4,.7,night?glow(0xfff0c0):0xb9b3a4]],6,true);
}

// The first round office tower, 1956. Local origin: the axis of the drum.
export function capitolRecords(m) {
  const {detail,night,box}=m,white=0xeceae3,shade=0xc9c7c0,pane=0x4c6068,n=detail?40:16;
  const base=[[-15.3,-1],[-13.3,-7.6],[-13,-22.8],[20.8,-23],[20.8,-17.9],[11.4,-17.8],[11.5,-13.6],[14.6,-9.5],[19.1,-6.5],[20.3,.3],[19,6.4],[15,6.4],[15.1,10.9],[11.7,12.4],[12,32.1],[-15.1,32.2]];
  prism(m,base,-4,7.6,white,0x9d9b95);
  edges(outwards(base),(p,w)=>{if(w>6)panel(m,p,0,1,w-1.4,3.2,.1,night?glow(0xd8b98a):0x59656a);});
  lathe(m,0,0,[[-4,13.6],[46,13.6,0x7d898d]],n,false);
  // Thirteen records on a spindle: awnings over a ribbon of glass.
  for(let j=0;j<13;j++) {
    const y=7.7+j*2.97;
    lathe(m,0,0,[[y,14],[y+1.05,14.1,white],[y+1.1,13.7,shade],[y+2.05,13.7,pane],[y+2.1,15.3,shade],[y+2.75,14.6,white]],n,false);
    if(detail)for(let i=0;i<20;i++)if((i*7+j*5)%9<3) {
      const a=(2*i+.5)*tau/n;
      panel(m,wall(0,0,Math.sin(a),Math.cos(a)),0,y+1.15,1.9,.85,13.78,night?glow(i%2?0xf2d19a:0xd9e2e0):0x6e838b);
    }
  }
  lathe(m,0,0,[[45.7,14.6],[46.6,14.7,white],[46.7,13.6,shade],[47.2,13.6,0xa5a39d]],n,true);
  lathe(m,0,0,[[47,7],[50.4,7,white]],detail?20:8,true);
  if(!detail)for(let i=0;i<4;i++)panel(m,wall(0,0,i%2?i-2:0,i%2?0:i-1),0,23.7,7,.95,13.9,night?glow(0xf2d19a):pane);
  // The spire of three legs, 90 feet with its beacon.
  for(let i=0;i<3;i++) {
    const a=i*tau/3;
    pipe(m,[4.6*Math.sin(a),47,4.6*Math.cos(a)],[.25*Math.sin(a),73.6,.25*Math.cos(a)],.5,white,detail?6:3,.14);
    if(detail)for(let k=0;k<5;k++) {
      const b=a+tau/3,y=52+k*4,r=4.6-4.35*(y-47)/26.6;
      m.beam([r*Math.sin(a),y,r*Math.cos(a)],[r*Math.sin(b),y,r*Math.cos(b)],.14,shade);
    }
  }
  box(0,73.4,0,.8,1,.8,night?glow(0xff3a28):0xa53a30);
}

// Austin and Ashley, 1935. The entrance looks north, the planetarium stands
// over the slope to the south. Local origin: the middle of the outline.
export function griffithObservatory(m) {
  const {detail,night,box}=m,wallc=0xe9e5da,trim=0xf4f1e8,terrace=0xbfb8a9,pane=0x45494a,copper=0x75644d,green=0x7c9f8b,n=detail?40:16;
  m.floodlight(0xffeccb,(code,x,y)=>code===pane?.04:y>10?.72:.62);
  const s={wall:wallc,roof:0xa9a59a,glass:[pane],floor:7.2,sill:.24,band:wallc,bay:5.2,open:.3,pier:wallc,deep:.35,lit:.6,foot:1,cope:1.3,far:1};
  // The ground falls away: terraces carry the walks around the dome.
  prism(m,[[17.8,-11.4],[17.8,8],[14.5,22],[7,29.6],[-7,29.6],[-14.5,22],[-19,8],[-19,-11.4]],-15,.8,wallc,terrace);
  if(detail)for(const x of sides)for(let i=0;i<4;i++)box(x*18.4,-14,-7+i*4.6,1.4,14.4,1.8,trim);
  block(m,rect(-31,31,-23.8,-11.2),-9,8.6,s,1);
  block(m,rect(-16.6,17.8,-11.4,4),-12,9.6,s,3);
  block(m,rect(17.8,29.9,-11.2,3.3),-12,4.4,{...s,floor:3.2},5);
  block(m,rect(-10.4,10.4,-26.9,-20),-4,10.8,{...s,floor:9,bay:6.9,open:.42},7);
  for(const x of [-1,0,1])panel(m,wall(x*3.1,-26.9,0,-1),0,.4,2,x?6:7,.45,night?glow(0xf3cf92):0x6b5a3d);
  // Octagonal copper roof over the pendulum hall.
  lathe(m,0,-17.4,[[8.5,6.6],[13.4,6.6,green],[13.6,7,green],[16.2,.6,green],[17,.2,green]],8,true);
  // Two round pavilions with their telescopes.
  for(const x of sides) {
    lathe(m,x*29.4,-17.3,[[-9,6.5],[8.6,6.5,wallc],[9.4,6.7,trim],[9.5,5.2,terrace],[11.6,5.1,trim]],detail?28:12,false);
    const shell=[[11.6,5]];
    for(let i=1;i<=(detail?7:4);i++){const a=i/(detail?7:4)*1.5;shell.push([11.6+5.2*Math.sin(a),5*Math.cos(a),copper]);}
    lathe(m,x*29.4,-17.3,shell,detail?28:12,true);
    if(detail)for(let i=0;i<9;i++){const a=(i-4)*.42+(x>0?Math.PI/2:-Math.PI/2);panel(m,wall(x*29.4,-17.3,Math.sin(a),Math.cos(a)),0,2,1,4.6,6.55,night?glow(0xe8c58c):pane);}
    const slit=y=>[x*29.4,11.6+5.35*Math.sin(y),-17.3+5.15*Math.cos(y)];
    for(let i=0;i<(detail?6:3);i++){const k=detail?6:3;m.beam(slit(.1+i/k*1.3),slit(.1+(i+1)/k*1.3),.42,0x55493a);}
  }
  // Planetarium: drum, walk behind a parapet, copper dome of 84 feet.
  lathe(m,0,11.8,[[-15,15.4],[-6.2,15.4,wallc],[-6,15.2,trim],[8.4,15.2,wallc],[8.6,15.5,trim],[9.9,15.5,trim],[10,14.9,trim],[10.05,13.2,terrace],[11.2,13,trim]],n,false);
  const shell=[[11.2,12.8]],k=detail?10:5;
  for(let i=1;i<=k;i++){const a=i/k*1.51;shell.push([11.2+12.3*Math.sin(a),12.8*Math.cos(a),copper]);}
  lathe(m,0,11.8,shell,n,true);
  if(detail)for(let i=0;i<20;i++)for(let j=0;j<k-1;j++) {
    const a=i*tau/20,[y,r]=shell[j],[Y,R]=shell[j+1];
    m.beam([(r+.05)*Math.sin(a),y,11.8+(r+.05)*Math.cos(a)],[(R+.05)*Math.sin(a),Y,11.8+(R+.05)*Math.cos(a)],.1,0x65563f);
  }
  for(let i=0;i<(detail?15:7);i++) {
    const a=(i/(detail?14:6)-.5)*3.3,p=wall(0,11.8,Math.sin(a),Math.cos(a));
    panel(m,p,0,1.4,1.5,5.6,15.3,night?glow(0xf0cd94):pane);
    if(detail)panel(m,p,0,-4.6,1.8,3.2,15.35,pane);
  }
  // Stairs climb both sides of the drum to the roof.
  for(const x of sides)for(let i=0;i<(detail?10:3);i++) {
    const q=detail?10:3,a=x*(.5+(i+.5)/q*1.1),r=16.9;
    box(r*Math.sin(a),-14,11.8+r*Math.cos(a),2.6,14+9.4*(i+1)/q,2.6,trim);
  }
}

// Nine letters 45 feet high, each on posts of its own on the slope. The line
// of every letter is that of OpenStreetMap.
const letters=[['H',-47.6,7.9,-38,7.8],['O',-33.7,10.8,-26.1,11.3],['L',-22,9.3,-13,8.2],['L',-11.9,7.7,-4.6,6.5],['Y',-3.4,6.5,5.6,5.1],['W',7.9,1.8,18.7,.1],['O',21.1,-.4,30.7,-.8],['O',34.1,-2.2,42.9,-3.1],['D',49,1.6,57.5,1.9]];
// Strokes in a unit square, each from point to point.
const ring=[[.3,1],[.7,1],[1,.74],[1,.26],[.7,0],[.3,0],[0,.26],[0,.74]];
const glyphs={
  H:[[0,0,0,1],[1,0,1,1],[0,.5,1,.5]],
  L:[[0,0,0,1],[0,0,1,0]],
  Y:[[0,1,.5,.48],[1,1,.5,.48],[.5,0,.5,.5]],
  W:[[0,1,.25,0],[.5,.86,.25,0],[.5,.86,.75,0],[1,1,.75,0]],
  O:ring.map(([x,y],i)=>[x,y,...ring[(i+1)%8]]),
  D:[[0,0,0,1],[0,1,.55,1],[.55,1,1,.7],[1,.7,1,.3],[1,.3,.55,0],[.55,0,0,0]],
};
export function hollywoodSign(m) {
  const {detail,face}=m,white=0xf4f3ee,side=0xcfcdc6,steel=0x8b8d8c,h=13.7,t=1.15;
  // Not lit after dark; the glow of the city reaches the hill.
  m.floodlight(0xc9c4b8,()=>.12);
  for(const [id,x,z,X,Z] of letters) {
    const w=Math.hypot(X-x,Z-z),cx=(x+X)/2-5,cz=(z+Z)/2-4,p=wall(cx,cz,-(Z-z)/w,(X-x)/w),y0=1.6;
    m.footing(()=>{
      const at=([u,v])=>[(u-.5)*(w-2*t),y0+t+v*(h-2*t)];
      for(const [a,b,c,d] of glyphs[id]) {
        const A=at([a,b]),B=at([c,d]),l=Math.hypot(B[0]-A[0],B[1]-A[1]),u=(B[0]-A[0])/l*t,v=(B[1]-A[1])/l*t;
        // Slightly long strokes close the corners of the ring.
        const e=id==='O'||id==='D'?.42:.98,q=[[A[0]-u*e+v,A[1]-v*e-u],[B[0]+u*e+v,B[1]+v*e-u],[B[0]+u*e-v,B[1]+v*e+u],[A[0]-u*e-v,A[1]-v*e+u]];
        face(white,...q.map(g=>p(...g,.25)));
        face(side,...q.slice().reverse().map(g=>p(...g,-.25)));
        for(let i=0;i<4;i++){const g=q[i],k=q[(i+1)%4];face(side,p(...g,.25),p(...g,-.25),p(...k,-.25),p(...k,.25));}
      }
      // Posts, rakers and rails of the frame of 1978.
      const n=detail?4:2;
      for(let i=0;i<n;i++) {
        const u=(i/(n-1)-.5)*(w-2.4);
        m.beam(p(u,-7,-.9),p(u,y0+h*.96,-.9),.16,steel);
        if(detail){m.beam(p(u,-7,-5.5),p(u,y0+h*.7,-.9),.13,steel);m.beam(p(u,-3,-3.6),p(u,y0+2,-.9),.1,steel);}
      }
      if(detail)for(let j=0;j<5;j++)m.beam(p(-w/2+1,y0+1+j*2.9,-.75),p(w/2-1,y0+1+j*2.9,-.75),.12,steel);
    },cx,cz);
  }
}

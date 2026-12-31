// Towers of Victoria Harbour which a straight city block cannot show.
import { glow, panel, sides, wall } from './landmark-architecture.js';
import { block, curtain, edges, outwards, rect, slant, taper } from './landmark-tower-kit.js';

const steel=0xc9d0d4, white=0xe8ebea, silver=[0x93a9b8,0xa3b7c3,0x859cad], blue=[0x4f7089,0x5b7d96,0x46657d];
// A mast of two lengths with a red lamp.
function mast(m,x,z,y,top,r,col=white) {
  m.tower(x,y,z,r,top-y-.6,r*.35,col,m.detail?6:4);
  m.tower(x,top-.6,z,r*.5,.6,r*.5,m.night?glow(0xff4030):col,4);
}

// Four glass faces with their edges standing free of the notched corners. The
// faces lean in a little on the way up and end above the roof. At the foot two
// of them flare out, one lifts as a canopy, and the northern one runs down over
// a long low hall like a tail.
export function icc(m) {
  const {detail,face,night}=m, H=484, roof=472, R=30.5, W=22.4, notch=5.6;
  const glass={glass:silver,floor:4.2,sill:.16,band:0xb9c6cd,bay:3.1,open:1,lit:.24,far:4};
  // Core with its corners set back between the faces.
  const plan=(half,cut)=>outwards([[-cut,half],[cut,half],[cut,cut],[half,cut],[half,-cut],[cut,-cut],[cut,-half],[-cut,-half],[-cut,-cut],[-half,-cut],[-half,cut],[-cut,cut]]);
  m.skin(plan(R-1.2,R-notch).map(([x,z])=>[x,-8,z]),plan(R-3.4,R-notch-2).map(([x,z])=>[x,roof,z]),0x6d8290,false);
  const top=plan(R-3.4,R-notch-2).map(([x,z])=>[x,roof,z]);
  // The cross-shaped roof in three rectangles.
  const q=R-3.4,c=R-notch-2;
  for(const [a,b,e,f] of [[-c,c,-q,q],[-q,-c,-c,c],[c,q,-c,c]])face(0x7f8a90,[a,roof,f],[b,roof,f],[b,roof,e],[a,roof,e]);
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2,at=wall(0,0,Math.sin(a),Math.cos(a));
    const ring=(w,d,y)=>[at(-w,y,d),at(w,y,d)];
    const lean=(w,d,W2,D,y,Y,s,seed)=>{
      const [A,B]=ring(w,d,y),[C,E]=ring(W2,D,Y),flat=p=>[p[0],p[2]];
      face(s.wall??silver[0],A,B,E,C);
      curtain(m,slant(flat(A),flat(B),flat(C),flat(E),y,Y),2*Math.min(w,W2),y,Y,s,seed);
    };
    // Foot, then the shaft in three zones with mechanical floors between.
    lean(W,R,W,R,-2,46,{...glass,lit:.02},k);
    // Sheets hung in front of the face: [half width, distance, height].
    const sheet=[[[21.3,33.8,47],[20.2,39,45]],[[20,R+4.4,-2],[21.4,R+3.6,40],[22,R+2,80],[W,R+.1,110]],
      [[21.7,33.3,60],[19.5,41.3,47.5],[17.5,50,40],[15.5,58.3,35.5],[13.3,66.7,33],[5,100,-2]]][k===3?1:k];
    // To the west a ring road passes close by: a flatter sheet there.
    if(k===3)sheet.forEach((s,i)=>s[1]=R+[1.6,1.3,.8,.1][i]);
    sheet.slice(1).forEach(([w,d,y],i)=>{
      const [w0,d0,y0]=sheet[i],[A,B]=ring(w0,d0,y0),[C,E]=ring(w,d,y),col=night?glow(0x6f8796):silver[i%3];
      if(k%2) { lean(w0,d0,w,d,y0,y,{...glass,lit:.02},k+i);for(const [p,q,r,s] of [[B,at(w0,y0,R-.5),at(w,y,R-.5),E],[at(-w0,y0,R-.5),A,C,at(-w,y,R-.5)]])face(steel,p,q,r,s); }
      else {
        face(col,C,E,B,A);
        // The canopy has an underside and edges, the tail walls down to the podium.
        if(k===0) {
          const under=p=>[p[0],p[1]-.6,p[2]];
          face(0x7b8a92,under(A),under(B),under(E),under(C));
          for(const [p,q] of [[C,E],[E,B],[A,C]])face(steel,under(p),under(q),q,p);
        }
        else for(const [p,q] of [[E,B],[A,C]])face(silver[1],[p[0],-3,p[2]],[q[0],-3,q[2]],q,p);
      }
    });
    if(k===2)face(silver[1],...ring(21.7,33.3,60).map(p=>[p[0],60,p[2]]),at(W,66,R),at(-W,66,R));
    const inset=y=>R-1.9*Math.max(0,(y-46)/(H-46))**1.6;
    const zones=[46,171,178,297,304,402,409,H];
    for(let i=0;i<7;i++) {
      const plant=i%2===1,y=zones[i],Y=zones[i+1];
      if(plant)lean(W-.8,inset(y)-.5,W-.8,inset(Y)-.5,y,Y,{wall:0x4d5d68,glass:[0x56666f],lit:0},k);
      else lean(W,inset(y),W,inset(Y),y,Y,i===6?{...glass,lit:.2}:glass,k*7+i);
    }
    // Back and edges of the face, seen across the notch and above the roof.
    const far=(w,d,y)=>at(w,y,d);
    face(0x9fadb5,far(W,inset(roof)-.9,roof),far(-W,inset(roof)-.9,roof),far(-W,inset(H)-.9,H),far(W,inset(H)-.9,H));
    face(steel,far(-W,inset(H),H),far(W,inset(H),H),far(W,inset(H)-.9,H),far(-W,inset(H)-.9,H));
    for(const s of sides) {
      const e=[far(s*W,inset(46),46),far(s*W,inset(46)-1.6,46),far(s*W,inset(H)-1.6,H),far(s*W,inset(H),H)];
      if(s>0)face(steel,...e);else face(steel,e[1],e[0],e[3],e[2]);
    }
    if(detail)panel(m,at,0,H-9,2*W-3,1.2,inset(H)+.4,night?glow(0xcfe4ff):0x9fb2bd);
  }
  if(detail)block(m,rect(-13,13,-13,13),roof,roof+6,{wall:0x7c878d,glass:[0x5f6d75],lit:0,blank:99});
}

// Four triangular shafts in one square, which stop one after another under
// sloping glass. White bracing of 52 by 52 metres runs over the edges.
export function bankOfChina(m) {
  const {detail,face,night,beam}=m, h=26.6, unit=52.4;
  const corner=[[-h,-h],[h,-h],[h,h],[-h,h]], O=[0,0], base=20;
  // Eaves of the shafts: the low north, the east, the high south, the west.
  const eaves=[1,3,5,2].map(n=>base+unit*n), rise=33;
  const glass={glass:[0x7f9db3,0x8eacc0,0x6f8ea6],floor:4,sill:.12,band:0x9db4c2,bay:3.2,open:1,lit:.12,far:4};
  const line=(a,b,r=.95)=>beam(a,b,detail?r:r*1.5,night?glow(0xdfeaf5):white);
  // Granite foot of the whole square.
  block(m,rect(-h-.6,h+.6,-h-.6,h+.6),-8,base,{wall:0xa9aaa6,glass:[0x53626c],floor:5,bay:5.2,open:.55,pier:0xb3b4b0,sill:.3,band:0xb3b4b0,foot:0,lit:.1,far:2});
  const last=Math.max(...eaves);
  for(let k=0;k<4;k++) {
    const A=corner[k],B=corner[(k+1)%4],E=eaves[k],peak=E+rise,mid=[(A[0]+B[0])/2,(A[1]+B[1])/2];
    const nx=mid[0]/h,nz=mid[1]/h,p=wall(mid[0],mid[1],nx,nz);
    panel(m,p,0,base,2*h,E-base,0,0x86a2b5);
    curtain(m,p,2*h,base,E,glass,k*5);
    // The sloping roof, with its glazing bars.
    const a=p(-h,E),b=p(h,E),o=[0,peak,0];
    face(0x9db7c8,a,b,o);
    if(detail)for(let i=1;i<6;i++) {
      const t=i/6,mix=(u,v)=>u.map((x,j)=>x+(v[j]-x)*t+(j===1?.14:0));
      line(mix(a,o),mix(b,o),.16);
    }
    line(a,b,.7);line(a,o,.7);line(b,o,.7);
    // Bracing: crosses of one unit, and the verticals at the corners.
    for(let y=base;y<E-1;y+=unit) {
      const Y=Math.min(E,y+unit),t=(Y-y)/unit,q=.35;
      line(p(-h,y,q),p(-h+2*h*t,Y,q));line(p(h,y,q),p(h-2*h*t,Y,q));
    }
    // Inner walls which a lower neighbour leaves open: two half-widths.
    for(const s of sides) {
      const C=s<0?A:B,other=eaves[(k+s+4)%4];
      if(other>=E)continue;
      const lo=other,L=Math.hypot(...C),nx2=s<0?C[1]/L:-C[1]/L,nz2=s<0?-C[0]/L:C[0]/L;
      // The neighbour's roof falls outwards from its ridge, ours likewise.
      const g=wall(C[0]/2,C[1]/2,nx2,nz2),out=g(L/2,0),end=Math.hypot(out[0]-C[0],out[2]-C[1])<1?1:-1;
      const q=[g(end*L/2,lo),g(-end*L/2,lo+rise),g(-end*L/2,peak),g(end*L/2,E)];
      if(end<0)face(0x86a2b5,...q);else face(0x86a2b5,q[1],q[0],q[3],q[2]);
      if(E-lo-rise>8)curtain(m,g,L,lo+rise,E,glass,k*3+s);
      const start=lo+rise;
      for(let y=lo;y<E-1;y+=unit) {
        const Y=Math.min(E,y+unit),t=(Y-y)/unit;
        line(g(end*L/2,y,.35),g(end*(L/2-L*t),Y,.35),.8);
        if(detail&&start<Y)line(g(-end*L/2,Math.max(start,y),.35),g(-end*(L/2-L*t),Y,.35),.8);
      }
    }
    line([A[0],base,A[1]],[A[0],Math.max(E,eaves[(k+3)%4]),A[1]],1.15);
  }
  line([0,Math.min(...eaves)+rise,0],[0,last+rise,0],1);
  // Two masts on the top.
  for(const s of sides)mast(m,s*5.4,10,last+12,367.4,1.1);
}

// A square with bevelled corners, narrower in four steps, under a crown of
// fins which bend inwards.
export function ifcTwo(m) {
  const {detail,face,night}=m;
  const plan=(r,b)=>[[-b,r],[b,r],[r-(r-b)*.38,r-(r-b)*.38],[r,b],[r,-b],[r-(r-b)*.38,-r+(r-b)*.38],[b,-r],[-b,-r],[-r+(r-b)*.38,-r+(r-b)*.38],[-r,-b],[-r,b],[-r+(r-b)*.38,r-(r-b)*.38]];
  const s={wall:0x9db0bb,glass:[0x8aa3b3,0x98b0be,0x7b94a6],floor:4.2,sill:.2,band:0xb7c4cb,bay:3,open:.72,pier:0xced5d8,deep:.45,lit:.24,far:4};
  const steps=[[-8,212,28.4,17.5],[212,290,27.3,16.6],[290,348,25.9,15.6],[348,386,24.2,14.4]];
  steps.forEach(([y,Y,r,b],i)=>block(m,plan(r,b),y,Y,{...s,foot:Math.max(y,8),cope:2.2},i*13));
  // Doors and mall level.
  block(m,plan(29.4,18.4),-8,9,{wall:0xc6cccd,glass:[0x54646f],floor:8,bay:6,open:.8,pier:0xd4d8d8,lit:.4,far:1,foot:0});
  // Crown: one ring of fins over each long side, short ones on the bevels.
  const top=386,H=412,r=24.2;
  block(m,plan(18,10.5),top,398,{wall:0x7f8d95,glass:[0x9bb0bc],floor:4,bay:4,open:1,lit:.35,far:2});
  for(let k=0;k<4;k++) {
    const a=k*Math.PI/2,p=wall(0,0,Math.sin(a),Math.cos(a)),n=detail?13:7;
    for(let i=0;i<n;i++) {
      const u=(i/(n-1)*2-1)*14.2,wide=detail?.95:1.9,high=H-Math.abs(u)*.55;
      const curve=t=>r-.4-6.4*t**2.2,parts=detail?4:2;
      for(let j=0;j<parts;j++) {
        const t=j/parts,T=(j+1)/parts,y=top-6+(high-top+6)*t,Y=top-6+(high-top+6)*T,c=night?glow(0xe6eef6):white;
        const f=[p(u-wide/2,y,curve(t)),p(u+wide/2,y,curve(t)),p(u+wide/2,Y,curve(T)),p(u-wide/2,Y,curve(T))];
        const b=[p(u+wide/2,y,curve(t)-1.5),p(u-wide/2,y,curve(t)-1.5),p(u-wide/2,Y,curve(T)-1.5),p(u+wide/2,Y,curve(T)-1.5)];
        face(c,...f);face(c,...b);
        face(steel,f[1],b[0],b[3],f[2]);face(steel,b[1],f[0],f[3],b[2]);
        if(j===parts-1)face(steel,f[3],f[2],b[3],b[2]);
      }
    }
    // Corner fins.
    for(const e of [-1,1]) {
      const q=wall(0,0,Math.sin(a+e*.62),Math.cos(a+e*.62)),c=night?glow(0xe6eef6):white;
      if(e<0||detail) {
        const f=[q(-.8,top-4,26),q(.8,top-4,26),q(.8,H-12,21.5),q(-.8,H-12,21.5)];
        face(c,...f);face(c,q(.8,top-4,25),q(-.8,top-4,25),q(-.8,H-12,20.5),q(.8,H-12,20.5));
      }
    }
  }
}

// A triangle with cut corners: silver glass, a golden field with white lines in
// the middle of each side, a grey pyramid with golden edges and a mast.
export function centralPlaza(m) {
  const {detail,face,night,beam}=m;
  const ring=[[-40.7,17.4],[-20.3,-26.2],[-15.9,-24],[-8.7,-24.6],[-4.8,-27.4],[22.2,12.4],[18.4,15.2],[15.6,20.7],[15.6,25.6],[-32.4,29.5],[-33,24.5],[-36.3,19.6]];
  const c=[-9.2,1.1],scale=k=>ring.map(([x,z])=>[(x-c[0])*k,(z-c[1])*k]);
  const s={wall:0xa9b3ae,glass:[0x7f948f,0x8b9f99,0x748883],floor:3.9,sill:.42,band:0xb9c1bc,bay:3,open:.7,pier:0xb3bbb6,deep:.35,lit:.14,far:4,cope:1.6};
  block(m,scale(1),30,264,s,3);
  for(const [a,b] of [[0,1],[4,5],[8,9]]) {
    const [p,q]=[scale(1)[a],scale(1)[b]],w=Math.hypot(q[0]-p[0],q[1]-p[1]),mid=[(p[0]+q[0])/2,(p[1]+q[1])/2],s=mid[0]*(q[1]-p[1])-mid[1]*(q[0]-p[0])>0?1:-1;
    const n=[s*(q[1]-p[1])/w,-s*(q[0]-p[0])/w],at=wall(mid[0]+n[0]*.35,mid[1]+n[1]*.35,...n);
    face(0x6d5b38,at(-12,30,0),at(12,30,0),at(12,262,0),at(-12,262,0));
    curtain(m,at,24,30,262,{glass:[0x8a7142,0x967c4a,0x7c653b],floor:3.9,sill:.3,band:0x6d5b38,bay:4,open:1,lit:.14,far:4},a);
    for(let i=0;i<(detail?7:3);i++)panel(m,at,detail?i*4-12:i*12-12,30,detail?.45:.8,232,.5,white);
  }
  // Tall lobby base on granite piers.
  block(m,scale(1.03),-8,30,{wall:0xa79d8c,glass:[0x5d5847],floor:9,bay:6.4,open:.62,pier:0xb4a995,sill:.1,band:0xb4a995,lit:.25,far:1,foot:0});
  block(m,scale(.86),264,273,{...s,cope:.4},8);
  // Three stepped rings of light under the pyramid.
  const tri=(k,y)=>outwards([[22,14.1],[-21.6,18.4],[-2.8,-20.7]].map(([x,z])=>[x*k,z*k])).map(([x,z])=>[x,y,z]);
  m.skin(tri(.98,273),tri(.98,279),night?glow(0xe9c56a):0xc8b479);
  const low=tri(.86,279),peak=[0,309,0];
  for(let i=0;i<3;i++) {
    const a=low[i],b=low[(i+1)%3];
    face(0x8f979a,a,b,peak);
    if(detail)for(let j=1;j<5;j++) {
      const mix=(u,t)=>u.map((v,q)=>v+(peak[q]-v)*t+(q===1?.2:0));
      beam(mix(a,j/5),mix(b,j/5),.22,night?glow(0xf0cf7c):0xd9cfae);
    }
    beam(a,peak,.5,night?glow(0xf0cf7c):0xd9cfae);
  }
  m.tower(0,303,0,2,10,1.6,white,detail?8:4);
  mast(m,0,0,312,374,1.5);
  // Blue and gold neon up the cut corners after dark, metal by day.
  if(detail)for(const [x,z] of [[-34.95,22.35],[-12.3,-24.65],[17.35,18.1]])
    beam([x-c[0],34,z-c[1]],[x-c[0],262,z-c[1]],.35,night?glow(0x8fb6ff):0xd2d2cc);
}

// Three slabs of different height between eight steel masts, hung from
// suspension trusses two storeys high.
export function hsbc(m) {
  const {detail,face,night,beam}=m;
  const grey=0xa9b0b2, dark=0x3f4b52, masts=[-16.7,21.7];
  const s={wall:0x7e8b91,glass:[0x6b777b,0x788488,0x5f6b70],floor:3.9,sill:.18,band:0x98a2a6,bay:2.4,open:1,lit:.28,far:4};
  // [z of the bay, half depth, roof]
  const bays=[[-19.2,8.2,135],[0,10.6,179],[19.6,8.6,108]];
  const levels=[[10,40],[48,75],[84,108],[116,135],[143,160]];
  bays.forEach(([z,d,top],k)=>{
    const [x0,x1]=k===1?[-23,28]:[-27.5,27.5];
    for(const [y,Y] of levels) {
      if(Y>top+1)continue;
      block(m,rect(x0,x1,z-d,z+d),y,Y,{...s,roof:0x8b9496},k*9+y);
      // Double-height truss floor above, set back in shadow.
      if(Y<Math.min(top,160))block(m,rect(x0+3,x1-3,z-d+2.2,z+d-2.2),Y,Y+8,{wall:dark,glass:[0x4b5b64],lit:.1,floor:8,bay:4,open:1,far:2});
    }
    // Masts: ladders of four tubes, one at each end of the bay.
    const height=k===1?172:top;
    for(const x of masts)for(const q of sides) {
      const Z=z+q*(d+.9);
      for(const u of detail?sides:[0])beam([x+u*2.1,-8,Z],[x+u*2.1,height,Z],detail?.75:1,grey);
      if(detail)for(let y=8;y<height;y+=7.8)beam([x-2.1,y,Z],[x+2.1,y,Z],.4,grey);
      // Coat-hanger trusses.
      for(const [,Y] of levels) {
        if(Y>top+1||Y+8>height+3)continue;
        for(const u of sides) {
          const tip=x+u*(x*u>0?6:19.2);
          beam([x+u*2,Y+8,Z],[tip,Y+.4,Z],.62,night?glow(0xe8f0f6):0xc3cacc);
          if(detail)beam([x+u*2,Y+.4,Z],[tip,Y+.4,Z],.5,grey);
        }
      }
    }
  });
  // Middle bay above the last truss, with the cranes on its roof.
  block(m,rect(-20,15,-6.2,6.2),160,173.4,{...s,wall:0x8a959a,band:0xa7b0b3},4);
  for(const x of [-15,9]) {
    beam([x,173,0],[x,177.4,0],.7,grey);
    beam([x-5,176.8,0],[x+8,178.4,0],.45,grey);
  }
  // Stair towers and service modules at the ends of the slabs.
  for(const [x,X,top] of [[28.6,34.4,172],[-29.4,-23.6,160]])for(const [z,low] of [[-9,0],[8,0],[-22,135],[22,108]])
    block(m,rect(x,X,z-3.3,z+3.3),-8,low||top,{wall:0x8d989d,glass:[0x7e929d],floor:7.8,sill:.1,band:grey,bay:2.9,open:1,lit:.2,far:2,foot:4});
  // The open plaza under the first floor, with its lit glass belly.
  face(night?glow(0xe9dcb2):0x7f8d92,[-26,9.8,-26],[26,9.8,-26],[26,9.8,26],[-26,9.8,26]);
  if(detail)for(const x of [-12,12])for(const z of [-14,14])block(m,rect(x-1.4,x+1.4,z-1.4,z+1.4),-8,9.7,{wall:grey,glass:[grey],lit:0,blank:99});
}

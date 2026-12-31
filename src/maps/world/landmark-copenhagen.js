// Copenhagen: Christiansborg, the Marble Church, Church of Our Saviour and
// Rosenborg. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, gilt, glow, hip, lathe, pane, panel, ridged, shell, sides, spire, tau, wall, walls, wash } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';

const dark=0x2d3035, copper=0x7aa892, trim=0xa3c8b8;

// The palace square is at -Z, the riding ground at +Z.
export function christiansborg(m) {
  const {box,detail,night}=m, gold=gilt(m), stone=0xa7a093, edge=0xbcb5a6, base=0x7d776d;
  wash(m,[dark,copper],.62,0xffe0b4,.002);
  const o={rows:detail?[[2,3.4],[8,5.6],[15.6,4],[21,2]]:[[2,3.4],[8,11]],bay:4.4,size:.38,trim:edge,lip:.3,cornice:edge,out:.7};
  const wing=(x,z,w,d,only,axis,a,b)=>{
    block(m,x,z,w,d,-4,25,stone,{...o,only,base:6});
    const len=axis==='x'?w:d,wide=axis==='x'?d:w;
    // Steep copper roof with a flat upper part.
    const L=(k)=>axis==='x'?[len+1-2*k,wide+1-2*k]:[wide+1-2*k,len+1-2*k],[tw,td]=L(4.4);
    box(x,25.2,z,axis==='x'?len+1:wide+1,8,axis==='x'?wide+1:len+1,copper,tw,td);
    ridged(m,x,z,len+1-8.8,wide+1-8.8,33.2,5,axis,copper,{a:a?(wide-8)/2:0,b:b?(wide-8)/2:0,end:copper});
    if(detail)for(const i of only) {
      const [p,l]=walls(x,z,w,d)[i],n=Math.round((l-8)/8.8);
      for(let j=0;j<n;j++) {
        const u=(j+.5)*(l-8)/n-(l-8)/2,q=p(u,0,-1.6);
        box(q[0],25.4,q[2],i%2?3:2.2,4.4,i%2?2.2:3,trim);
        panel(m,p,u,26.4,1.4,2.4,-.06,dark);
      }
    }
  };
  wing(0,-47,114,29.2,[1,2,3,0],'x',1,1);
  for(const s of sides) {
    wing(s*46.5,14.6,20.9,94.4,[1,3,0],'z',0,1);
    // Corner projections of the front and the stair towers of the court.
    block(m,s*47,-61.4,20,4,-4,27,stone,{...o,only:[2]});
    ridged(m,s*47,-59,8.6,20.8,27,6,'z',copper,{end:edge});
    block(m,s*27.9,36.2,16.8,19,-4,22,stone,{...o,only:[0,1,2,3]});
    hip(m,s*27.9,36.2,17.6,19.8,22,4,copper,4);
  }
  // Middle of the front below the tower.
  block(m,0,-61.2,30,4.6,-4,29,stone,{...o,only:[2]});
  box(0,29,-60.4,30.8,1.2,6,edge);
  const p=wall(0,-63.5,0,-1);
  if(detail) {
    for(const u of [-6,0,6])m.arch(...p(u,0,.15),angle(p),3.8,6.6,dark,edge);
    for(const s of sides)for(const u of [9.4,12.8]){const q=p(s*u,0,.3);column(m,q[0],8,q[2],.7,17,edge,edge,8);}
    for(let i=-3;i<=3;i++)figure(m,i*4.4,30.2,-62.6,3,trim);
    // Granite faces of the ground floor are darker.
    for(const s of sides)panel(m,wall(s*26,-61.62,0,-1),0,-3,18,4.4,.06,base);
  } else panel(m,p,0,0,14,6,.15,dark);
  // Tower with its open crown lantern.
  const z=-34;
  box(0,20,z,18.6,31,18.6,stone);
  box(0,51,z,20,1.4,20,edge);
  for(const [q] of walls(0,z,18.6,18.6)) {
    if(detail) {
      for(const u of [-4.4,0,4.4])m.arch(...q(u,41,.15),angle(q),2.4,7,pane(m,q,u,41,dark),edge);
      for(const s of sides)panel(m,q,s*8.2,26,1.8,25,.3,edge);
    } else panel(m,q,0,41,10,6,.15,dark);
  }
  box(0,52.4,z,15.4,13,15.4,stone,14.4,14.4);
  for(const [q] of walls(0,z,15,15)) {
    dial(m,q,59,3.1,night?glow(0xf2ecd2):0xdedac8,gold,dark);
    if(detail)for(const s of sides)panel(m,q,s*6,53,1.6,11,.1,edge);
  }
  box(0,65.4,z,16,1.2,16,edge);
  if(detail)for(const a of sides)for(const b of sides){box(a*7,66.6,z+b*7,2,2.6,2,edge);figure(m,a*7,69.2,z+b*7,3,trim);}
  box(0,66.6,z,13.4,6,13.4,copper,8.6,8.6);
  lathe(m,0,z,[[72.6,4.9],[73.4,4.7,trim],[73.6,3.9,trim],[82,3.7,stone],[82.8,4.5,trim],[83.6,4.3,trim],[87.4,2.6,copper],[88,1.9,trim],[92,1.7,trim],[92.6,2.3,trim],[95.4,.8,copper],[98,.4,gold]],detail?16:8);
  for(let i=0;i<8;i++) {
    const a=i*tau/8,q=wall(3.62*Math.sin(a),z+3.62*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail)m.arch(...q(0,74.4,.16),angle(q),1.5,6,dark,trim);else if(i%2)panel(m,q,0,74.4,1.6,5.6,.2,dark);
  }
  // Three crowns as a weather vane.
  m.beam([0,97.6,z],[0,106,z],.16,gold);
  for(const y of [99.4,103.6])lathe(m,0,z,[[y,.7],[y+1,1.1,gold],[y+1.5,.2,gold]],8);
  for(const s of sides)m.beam([0,101.8,z],[s*1.9,101.8,z],.16,gold);
}

// The portico is at -Z, opposite Amalienborg.
export function marbleChurch(m) {
  const {box,beam,detail}=m, gold=gilt(m), stone=0xcfc9ba, edge=0xe0dbcd;
  wash(m,[dark,copper],.75,0xffe6c0,.0018);
  const n=detail?48:20, at=(r,a)=>[r*Math.sin(a),r*Math.cos(a)];
  // Round body with a lower storey and an attic.
  lathe(m,0,0,[[-4,22],[1.6,22,edge],[2,21.4,stone],[21,21.4,stone],[21.6,22.2,edge],[22.8,22,edge],[23,21,stone],[28,21,stone],[28.6,21.6,edge],[29.4,21.4,edge],[30.4,18.4,copper]],n);
  for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,p=wall(...at(21.3,a),Math.sin(a),Math.cos(a));
    if(Math.abs(Math.cos(a))>.83)continue;
    if(detail){m.arch(...p(0,3,.25),angle(p),2.8,6.6,pane(m,p,0,3),edge);panel(m,p,0,13,2.6,4.6,.25,pane(m,p,0,13));const b=i*tau/16,[x,z]=at(21.9,b);column(m,x,2,z,.8,18.8,edge,edge,8);panel(m,p,0,24,2.2,2.6,-.1,pane(m,p,0,24));}
    else if(i%2)panel(m,p,0,3,3,14,.25,pane(m,p,0,3));
  }
  // Rectangular front and rear parts.
  for(const s of sides) {
    block(m,0,s*18,27,12.4,-4,22,stone,{rows:[[3,6],[13,4.4]],bay:6,size:.34,trim:edge,cornice:edge,out:.6,only:[1,3]});
    box(0,22,s*18,26,6.4,11,stone);box(0,28.2,s*18,27,1.2,12,edge);
    // Two small belfries beside each front.
    for(const k of sides) {
      const x=k*10.4,z=s*20;
      box(x,29.4,z,4.4,4.6,4.4,stone);box(x,34,z,5,.7,5,edge);
      if(detail)for(const [p] of walls(x,z,4.4,4.4))m.arch(...p(0,29.8,.1),angle(p),1.8,3.6,dark,edge);
      lathe(m,x,z,[[34.7,2.2],[36.4,1.9,copper],[37.8,1,copper],[38.6,.3,gold],[40,.05,gold]],8);
    }
  }
  const f=wall(0,-24.3,0,-1);
  box(0,-4,-27,19,5.4,6,edge);
  if(detail) {
    for(let i=0;i<6;i++)column(m,(i-2.5)*3.3,1.4,-28.6,.85,17.4,edge,edge,12);
    for(const u of [-6,0,6])m.arch(...f(u,1.4,.1),angle(f),2.6,8,dark,edge);
    for(let i=0;i<3;i++)box(0,-4,-30.6-i*1.1,20,4.4-i*1.3,1.1,edge);
  } else {for(const u of [-7.4,-2.5,2.5,7.4])box(u,1.4,-28.6,1.6,17.4,1.6,edge);panel(m,f,0,1.4,15,12,.1,dark);}
  box(0,18.8,-27,19.4,3,5.4,edge);
  ridged(m,0,-27,5.6,19.8,21.8,4.6,'z',copper,{end:edge});
  const b=wall(0,24.2,0,1);
  if(detail)for(const u of [-7,0,7])m.arch(...b(u,3,.12),angle(b),3,8,pane(m,b,u,3),edge);
  // Drum with paired columns between twelve windows.
  lathe(m,0,0,[[29.4,17.6],[31,17.4,edge],[31.4,16.4,stone],[42,16.4,stone],[42.8,18,edge],[44,17.8,edge],[44.2,16.9,stone],[46,16.8,stone],[46.6,17.2,edge]],n);
  for(let i=0;i<12;i++) {
    const a=(i+.5)*tau/12,p=wall(...at(16.3,a),Math.sin(a),Math.cos(a));
    if(detail) {
      m.arch(...p(0,33,.2),angle(p),2.8,7.6,pane(m,p,i,33),edge);
      for(const k of sides){const [x,z]=at(17.2,i*tau/12+k*.05);column(m,x,31,z,.6,11.8,edge,edge,8);}
    } else if(i%2)panel(m,p,0,33,3,7,.3,pane(m,p,i,33));
  }
  // Ribbed copper dome with round windows, gilded rays, lantern and spire.
  shell(m,0,0,46.6,16.6,14.6,copper,{n:detail?48:20,rows:detail?8:4,rib:detail?0:trim,ribs:99,top:.8});
  if(detail)for(let i=0;i<12;i++) {
    const a=i*tau/12,q=t=>{const w=t*Math.PI/2*.8,r=16.6*Math.cos(w)+.12,[x,z]=at(r,a);return [x,46.6+14.6*Math.sin(w)/Math.sin(.8*Math.PI/2)+.05,z];};
    for(let j=0;j<6;j++)beam(q(j/6),q((j+1)/6),.42,trim);
    const c=(i+.5)*tau/12,[x,z]=at(15.4,c),p=wall(x,z,Math.sin(c),Math.cos(c));
    box(x,50,z,2,2.4,2,trim,1.4,1.4);panel(m,p,0,50.4,1.2,1.5,1.05,dark);
  }
  lathe(m,0,0,[[60,5.3],[61.4,5,trim],[61.8,3.6,trim],[62,3.3,stone],[68.6,3.2,stone],[69.2,4,trim],[70,3.8,trim],[71.4,2,copper],[72,.9,copper],[75.4,.25,copper],[75.7,.7,gold],[76.5,.5,gold]],detail?12:8);
  if(detail)for(let i=0;i<8;i++){const a=(i+.5)*tau/8,p=wall(...at(3.1,a),Math.sin(a),Math.cos(a));m.arch(...p(0,62.6,.16),angle(p),1.1,5,dark,trim);}
  beam([0,76.3,0],[0,79,0],.14,gold);beam([-.8,78,0],[.8,78,0],.14,gold);
}

// The tower with its winding stair is at +Z.
export function ourSaviour(m) {
  const {box,face,detail,night}=m, gold=gilt(m), brick=0x8d5b48, edge=0xbfb29c, roof=0x3d3f42, black=0x34393a, rail=0xe2b03c;
  wash(m,[dark,roof,black],.6,0xffdcb0,.003);
  const parts=[[17.8,49],[48,17.6],[32.8,32.4]];
  for(const [w,d] of parts) {
    box(0,-4,0,w,23,d,brick);
    box(0,18.2,0,w+1.2,1.1,d+1.2,edge);
    if(w!==d&&Math.abs(w-d)>5)ridged(m,0,0,Math.max(w,d)+1.4,Math.min(w,d)+1.4,19.3,14.6,w>d?'x':'z',roof,{a:7,b:7});
    else hip(m,0,0,w+1.4,d+1.4,19.3,14.4,roof,15);
  }
  // Tall round-headed windows between sandstone pilasters.
  const tall=(p,u)=>{
    if(detail)m.arch(...p(u,3.4,.15),angle(p),3.4,12.6,pane(m,p,u,3),edge);else panel(m,p,u,3.4,3.4,11.6,.15,pane(m,p,u,3));
  };
  for(const s of sides) {
    const ends=[[wall(0,s*24.5,0,s),17.8,s>0?0:1],[wall(s*24,0,s,0),17.6,1]];
    for(const [p,w,k] of ends){if(k){tall(p,-4);tall(p,4);}if(detail)for(const u of [-1,1])panel(m,p,u*(w/2-.8),-3,1.4,21.4,.3,edge);if(detail)panel(m,p,0,-3,1.4,21.4,.3,edge);}
    for(const k of sides) {
      const a=wall(s*16.4,k*12.6,s,0),b=wall(s*12.7,k*16.2,0,k);
      tall(a,0);tall(b,0);
      const c=wall(s*8.9,k*20.4,s,0);if(detail)panel(m,c,0,4,2.4,10,.12,pane(m,c,0,4));
    }
  }
  // Tower: brick shaft, belfry stage, balustrade and octagon.
  const z=18.8;
  box(0,-4,z,11.8,46,11.8,brick);
  const front=wall(0,24.7,0,1);
  if(detail) {
    m.arch(...front(0,0,.2),angle(front),3.4,7,dark,edge);panel(m,front,0,7.6,5,1,.5,edge);
    for(let i=0;i<3;i++)box(0,-4,25.4+i*1.1,8,4.6-i*1.2,1.1,edge);
  } else panel(m,front,0,0,3.4,6,.2,dark);
  for(const [p] of walls(0,z,11.8,11.8)) {
    dial(m,p,31,1.9,night?glow(0xefe8cc):0x2b3436,gold,gold);
    if(detail){for(const s of sides){m.arch(...p(s*2.3,34.6,.15),angle(p),2.2,5.6,dark,edge);panel(m,p,s*5.3,20,1.1,22,.25,edge);}panel(m,p,0,23,2,3.6,.15,dark);}
    else panel(m,p,0,34.6,5.6,5,.15,dark);
  }
  box(0,42,z,13.2,1.3,13.2,edge);
  if(detail)for(const a of sides)for(const b of sides){box(a*5.7,43.3,z+b*5.7,1.2,2.4,1.2,edge);spire(m,a*5.7,z+b*5.7,45.7,.7,2.4,edge,6,gold);}
  lathe(m,0,z,[[43.3,5.1],[45,5,edge],[45.2,4.6,black],[54,4.5,black],[54.6,5.5,edge],[55.6,5.4,edge]],8);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,p=wall(4.2*Math.sin(a),z+4.2*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail){m.arch(...p(0,46,.12),angle(p),1.9,6.6,dark,gold);const b=i*tau/8;column(m,4.9*Math.sin(b),45,z+4.9*Math.cos(b),.4,9.4,edge,gold,6);}
    else if(i%2)panel(m,p,0,46,2,6,.2,dark);
  }
  // Spire. The stair winds four times round it, to the left on the way up.
  const y0=55.6,y1=85.4,core=t=>3.7*(1-t)+.45*t,out=t=>5*(1-t)+1.05*t;
  lathe(m,0,z,Array.from({length:detail?9:4},(_,i,k=detail?8:3)=>i?[y0+(y1-y0)*i/k,core(i/k),black]:[y0,core(0)]),detail?16:8);
  const N=detail?96:36,pt=(t,r,dy)=>{const a=t*4*tau;return [r*Math.sin(a),y0+(y1-y0)*t+dy,z+r*Math.cos(a)];};
  for(let i=0;i<N;i++) {
    const a=i/N,b=(i+1)/N,ca=core(a)-.1,cb=core(b)-.1,oa=out(a),ob=out(b);
    face(edge,pt(a,ca,.5),pt(a,oa,.5),pt(b,ob,.5),pt(b,cb,.5));
    face(black,pt(b,cb,-.1),pt(b,ob,-.1),pt(a,oa,-.1),pt(a,ca,-.1));
    face(rail,pt(a,oa,-.1),pt(b,ob,-.1),pt(b,ob,1.45),pt(a,oa,1.45));
    face(rail,pt(b,ob-.06,.5),pt(a,oa-.06,.5),pt(a,oa-.06,1.45),pt(b,ob-.06,1.45));
  }
  lathe(m,0,z,[[85.4,1],[86,1.1,gold],[87.2,.9,gold],[87.8,.2,gold]],8);
  figure(m,0,87.4,z,2.6,gold);
}

// The moat bridge and the high tower are at +Z, the twin towers at -Z.
export function rosenborg(m) {
  const {box,detail}=m, gold=gilt(m), brick=0x9c4f3e, edge=0xd8c8a8, roof=0x5d6664;
  wash(m,[dark,roof,copper],.75,0xffdfb4,.004);
  const o={rows:[[1.6,2.6],[6,2.8],[10.6,2.8]],bay:3.7,size:.42,trim:edge,lip:.25,cornice:edge,out:.35};
  box(0,-6,0,49,6.4,17,0x8a857a);
  block(m,0,0,45.4,10.6,0,14.4,brick,o);
  ridged(m,0,0,45,11.2,14.4,7,'x',copper,{end:brick});
  // Curved gables: stepped sandstone edges and obelisks.
  const gable=(p,w,y,h)=>{
    m.face(brick,p(-w/2,y,.15),p(w/2,y,.15),p(w*.3,y+h*.5,.15),p(-w*.3,y+h*.5,.15));
    m.face(brick,p(-w*.3,y+h*.5,.15),p(w*.3,y+h*.5,.15),p(0,y+h,.15));
    m.face(brick,p(w/2,y,-.1),p(-w/2,y,-.1),p(-w*.3,y+h*.5,-.1),p(w*.3,y+h*.5,-.1));
    m.face(brick,p(w*.3,y+h*.5,-.1),p(-w*.3,y+h*.5,-.1),p(0,y+h,-.1));
    if(!detail)return;
    panel(m,p,0,y+h*.12,w*.2,h*.26,.25,pane(m,p,0,y,dark));
    panel(m,p,0,y,w,.35,.35,edge);panel(m,p,0,y+h*.48,w*.66,.3,.35,edge);
    for(const [u,v] of [[-.5,0],[.5,0],[-.3,.5],[.3,.5],[0,1]]){const q=p(u*w,0,.1);m.tower(q[0],y+v*h,q[2],.3,1.8,.05,edge,4);}
  };
  for(const s of sides){gable(wall(s*22.7,0,s,0),10.6,14.4,8);for(const z of sides){const p=wall(s*13.4,5.35,0,1);if(z>0)gable(p,5.6,14.4,6);}}
  // Twin towers to the garden.
  const tower=(x,z,w,d,top,spireH,rows)=>{
    block(m,x,z,w,d,-4,top,brick,{...o,rows,bay:3.4});
    if(detail)for(const a of sides)for(const b of sides)for(let i=0;i<Math.floor(top/2.6);i++)box(x+a*(w/2-.25),1+i*2.6,z+b*(d/2-.25),.8,.9,.8,edge);
    box(x,top,z,w+.8,.5,d+.8,edge);
    lathe(m,x,z,[[top+.5,w*.5],[top+2,w*.42,copper],[top+3.2,w*.26,copper],[top+3.6,w*.22,trim],[top+5.6,w*.2,trim],[top+6,w*.28,copper],[top+7,w*.2,copper],[top+spireH-1.4,.12,copper],[top+spireH-1.2,.4,gold],[top+spireH-.6,.3,gold],[top+spireH,.04,gold]],8);
  };
  const high=[[1.6,2.6],[6,2.8],[10.6,2.8],[15.4,2.4],[20,2.4]];
  tower(-12.4,-7.6,6.8,5.6,25,14,high);
  tower(11.8,-7.6,6.8,5.6,25,14,high);
  tower(.3,8.5,7,6.6,29,18,[...high,[24.4,2.6]]);
  lathe(m,.3,-8.8,[[-4,2.7],[13.6,2.7,brick],[14.2,3.1,edge],[14.8,3,edge],[17,1.8,copper],[19,.9,copper],[22.2,.14,copper],[23,.06,gold]],8);
  if(detail) {
    for(let i=0;i<3;i++){const p=wall(.3,-11.4,0,-1);panel(m,p,0,2+i*4,1,2,.1,dark);}
    const p=wall(.3,11.8,0,1);m.arch(...p(0,0,.12),angle(p),1.9,3.2,dark,edge);
    for(const x of [-18,-5.4,6,18])box(x,18.6,0,1.1,4.6,1.1,brick);
  }
}

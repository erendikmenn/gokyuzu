// Stockholm: City Hall, Royal Palace, Riddarholmen Church, the Globe.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, lancet, lathe, pane, panel, prism, range, ridged, sides, spire, tau, wall, walls, wash } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';

const dark=0x2d3035, copper=0x7fae99, trim=0xa6cbbb;

// Lake Mälaren is at +Z, the great tower stands at its corner towards +X.
export function stockholmCityHall(m) {
  const {box,beam,detail}=m, gold=gilt(m), brick=0x8c4a3a, edge=0xb98d72, roof=0x5f7d70, stone=0x9a948a;
  wash(m,[dark,roof],.62,0xffd9ac,.0018);
  const rows=detail?[[2,3],[7,6.4],[16,3],[21.4,2.2]]:[[2,3],[7,6.4],[17,5]],o={rows,bay:4.6,size:.3};
  const wing=(x,z,w,d,h,rise,axis,only,e={})=>{
    block(m,x,z,w,d,-4,h,brick,{...o,cornice:edge,out:.35,only});
    ridged(m,x,z,(axis==='x'?w:d)+.6,(axis==='x'?d:w)+.6,h,rise,axis,roof,{end:brick,...e});
  };
  // The hall of the citizens' court with its band of high windows.
  box(-40,-4,-1.6,28,28,65,brick);
  wing(-61,-2.4,11.6,67.4,22,5,'z',[3,0,2],{a:5,b:5});
  wing(-46,-30.8,42,11.4,22,5,'x',[2]);
  wing(-46,27.8,42,11.4,22,5,'x',[0]);
  box(-39.8,24,-.9,31,6.4,49.6,brick);
  for(const [p,w] of walls(-39.8,-.9,31,49.6)){const n=detail?Math.round(w/2.6):4;for(let i=0;i<n;i++)panel(m,p,(i+.5)*(w-2)/n-(w-2)/2,26.4,(w-2)/n*.62,2.8,.1,pane(m,p,i,26));}
  ridged(m,-39.8,-.9,50.4,32,30.4,4,'z',roof,{a:12,b:12});
  // Four wings around the inner court.
  wing(18.3,-30.8,86.6,13.4,25,6.6,'x',[0,2]);
  wing(52.8,-7.6,18,59.6,25,6.6,'z',[1,3]);
  wing(-14.4,-1,19.4,50,26,6.4,'z',[1]);
  wing(11,25.6,83,17.6,25,6.8,'x',[2]);
  // South front: arcade on the water and the tall windows of the gallery.
  const front=wall(8,34.4,0,1);
  for(let i=0;i<(detail?15:7);i++) {
    const n=detail?15:7,u=(i+.5)*76/n-38;
    if(detail) {
      m.arch(...front(u,0,.15),angle(front),3.4,6,dark,edge);
      panel(m,front,u,9,2.1,7.6,.12,pane(m,front,u,9));
      if(i%2)panel(m,front,u,19.6,1.4,2.2,.12,pane(m,front,u,19));
    } else panel(m,front,u,0,6,5.6,.15,dark);
  }
  if(detail)for(let i=0;i<18;i++)box(-29+i*4.4,25,34.2,1.6,1.4,.9,brick);
  box(6,-5,46,120,4.2,22,stone);
  // Gate towards the court and the maidens' tower with Saint George.
  block(m,24,-30.8,8,15,-4,33,brick,{rows:[],cornice:edge,out:.3});
  hip(m,24,-30.8,8.6,15.6,33,6,roof,3.8);
  const turret=(x,z,r,h,top)=>{
    lathe(m,x,z,[[-4,r],[h,r*.94,brick],[h+.5,r*1.15,edge],[h+1,r*1.1,edge],[h+3,r*.9,copper],[h+4.4,r*.4,copper],[h+4.8,r*.36,trim],[h+7,r*.34,trim],[h+7.4,r*.5,copper],[top-1.4,.15,copper],[top-1.1,.5,gold],[top-.4,.4,gold],[top,.05,gold]],detail?12:8);
    if(detail)for(let i=0;i<4;i++){const a=i*tau/4+.4,p=wall(x+r*.96*Math.sin(a),z+r*.96*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,h-5,1.1,3.4,.15,dark);}
  };
  turret(64.1,-31.9,3.2,38,50);
  turret(-26.7,-37.2,3.1,36,48);
  turret(-1,-18,2.8,29,39);
  turret(-1.6,13.2,2.9,34,46);
  box(-28.9,-4,33.5,5.4,43,5.4,brick);box(-28.9,39,33.5,6.2,.6,6.2,edge);
  box(-28.9,39.6,33.5,5.6,3,5.6,copper,2,2);lathe(m,-28.9,33.5,[[42.6,1],[46,.9,trim],[46.4,1.4,copper],[49.6,.1,gold]],8);
  // The tower tapers a little and carries an open copper lantern.
  const x=59.5,z=32.2;
  box(x,-5,z,16.6,87,16.6,brick,15.2,15.2);
  for(const [p] of walls(x,z,16,16)) {
    if(detail) {
      for(let i=0;i<8;i++)for(const u of [-3.6,0,3.6])if(i%2||u===0)panel(m,p,u,12+i*7.4,1,2.6,.3-i*.045+.05,dark);
      for(const u of [-4.8,-1.6,1.6,4.8])panel(m,p,u,72.6,1.8,6,-.18,dark);
    } else panel(m,p,0,72.6,11,5.6,-.1,dark);
  }
  box(x,80,z,16.6,1.2,16.6,edge);
  box(x,82,z,15.8,1.6,15.8,brick);
  if(detail)for(const a of sides)for(const b of sides){lathe(m,x+a*6.4,z+b*6.4,[[83.6,1.5],[87,1.4,copper],[88.6,.9,copper],[90.4,.06,gold]],8);}
  hip(m,x,z,13,13,83.6,3,roof,2.4);
  for(let i=0;i<8;i++){const a=(i+.5)*tau/8;if(detail)column(m,x+3.6*Math.sin(a),86.4,z+3.6*Math.cos(a),.42,8.4,copper,trim,6);else if(i%2)box(x+3.4*Math.sin(a),86.4,z+3.4*Math.cos(a),.9,8.4,.9,copper);}
  lathe(m,x,z,[[86.4,1.6],[94.6,1.6,0x4d5f57],[94.8,4.5,trim],[95.6,4.3,trim],[98,2.4,copper],[98.4,1.5,trim],[100.4,1.4,trim],[100.8,1.9,copper],[102,.6,copper],[102.6,.3,gold]],8);
  beam([x,102.4,z],[x,106,z],.18,gold);
  for(const [u,y] of [[-1.5,103.2],[1.5,103.2],[0,104.6]]){lathe(m,x+u,z,[[y,.5],[y+.7,.85,gold],[y+1,.2,gold]],6);}
  beam([x-1.5,103.4,z],[x+1.5,103.4,z],.14,gold);
}

// The terrace above the water is at -Z, the round outer court at -X.
export function stockholmPalace(m) {
  const {box,detail,night}=m, gold=gilt(m), wallc=0xb59a78, edge=0xcfc0a4, granite=0x8d8780, roof=0x54605c;
  wash(m,[dark,roof],.62,0xffdfb4,.003);
  const rows=[[2,3],[7.4,3],[12,5],[19,4.4]],o={rows,bay:4.9,size:.36,trim:edge,lip:.35,cornice:edge,out:.9};
  const L=[[0,-51.6,115.2,16.8,[0,2],'x'],[0,51.8,115.2,18.8,[0,2],'x'],[-48.4,0,18.8,86.6,[1,3],'z'],[48,0,18.8,86.6,[1,3],'z']];
  for(const [x,z,w,d,only,axis] of L) {
    block(m,x,z,w,d,-15,26,wallc,{...o,only});
    // Low roof behind a balustrade.
    ridged(m,x,z,(axis==='x'?w-2:d+18),(axis==='x'?d:w)-2,26.2,2.6,axis,roof,{a:8,b:8});
    for(const i of only) {
      const [p,l]=walls(x,z,w,d)[i],q=p(0,0,.1);
      box(q[0],26,q[2],i%2?.8:l,1.4,i%2?l:.8,edge);
    }
  }
  // Giant order in the middle of each front.
  for(const [x,z,u,v,w] of [[0,-60,0,-1,26],[0,61.2,0,1,34],[-57.8,0,-1,0,22],[57.4,0,1,0,40]]) {
    const p=wall(x,z,u,v);
    box(x-u*1,-15,z-v*1,u?3.6:w,41,v?3.6:w,wallc);
    box(x-u*1,25.6,z-v*1,u?5:w+1.6,1.4,v?5:w+1.6,edge);
    const n=Math.round(w/5.4),g=wall(x+u*.8,z+v*.8,u,v);
    for(let i=0;i<n;i++) {
      const c=(i-(n-1)/2)*w/n;
      if(detail){for(const [y,h] of rows)panel(m,g,c,y,1.9,h,.1,pane(m,g,c,y));}
      else if(i%2)panel(m,g,c,7.4,3.4,14,.1,pane(m,g,c,7));
    }
    for(let i=0;i<=n;i++){const q=g((i-n/2)*w/n*.96,0,.3);if(detail)column(m,q[0],6.6,q[2],.62,18.6,edge,edge,8);}
    if(detail){m.arch(...g(0,-1,.3),angle(g),3.8,7,dark,edge);for(let i=-2;i<=2;i++){const q=g(i*w/6,0,-.6);figure(m,q[0],27,q[2],2.6,edge);}}
  }
  // Low wings to the east and west.
  const low={rows:[[2,3],[7.4,3],[12,4.4]],bay:4.9,size:.36,trim:edge,lip:.3,cornice:edge,out:.7};
  for(const [x,z,w,d,only] of [[-81.4,-51.4,47.4,15.6,[0,2,3]],[81.6,-51.4,48,16.8,[0,1,2]],[81.6,52.8,48,17,[0,1,2]],[-63.5,49.3,11.8,23.4,[0,2,3]]]) {
    block(m,x,z,w,d,-15,19,wallc,{...low,only});
    box(x,19,z,w,1.2,d,edge);
    hip(m,x,z,w-2,d-2,20.2,1.6,roof,5);
  }
  // Two quarter circles close the outer court.
  const k=detail?9:4;
  for(const s of sides)for(let i=0;i<k;i++) {
    const at=t=>{const a=t*1.28;return [-76.4-44.6*Math.sin(a),s*(38.4-32*(1-Math.cos(a)))];},a=at(i/k),b=at((i+1)/k);
    range(m,s>0?a:b,s>0?b:a,8.4,-8,10.6,1.6,wallc,roof,{hips:[0,0],ends:i===0||i===k-1,cornice:edge,out:.3,rows:[[1.6,4],[7,2]],bay:4.6,size:.4});
  }
  // Ramps and terrace of the lions.
  box(0,-16,-68.4,96,16,16.4,granite);
  box(0,-.2,-76.3,96.6,1.2,.8,edge);
  for(const s of sides){box(s*77,-16,-66.4,38,11.6,13.6,granite);box(s*51,-16,-68.8,14,20,18,granite,13,17);if(detail)figure(m,s*43,.9,-75,3,0x6d7a70);}
  // Clock on the court side and the flag mast on the north wing.
  const c=wall(0,-43.1,0,1);
  dial(m,c,22.6,1.6,night?glow(0xefe6c8):0xe5dfca,gold,dark);
  m.beam([0,28.4,-51.6],[0,46.4,-51.6],.16,edge);
  flag(m,0,43,-51.6,[0x2a5fa0,0xe6c22e,0x2a5fa0],4.8,3);
}

// The tower with its cast-iron spire is at -X, the choir at +X.
export function riddarholmenChurch(m) {
  const {box,beam,face,detail}=m, gold=gilt(m), brick=0x9b5a47, edge=0xc9b79c, roof=0x5a6765, iron=0x2c3032, pale=0xc6b7a2;
  wash(m,[dark,roof],.62,0xffd9b0,.002);
  // Nave with a steep copper roof and five-sided choir.
  box(1,-4,-.1,49,19,10.8,brick);
  ridged(m,1,-.1,49,11.4,15,9.4,'x',roof,{end:brick});
  const c=[[25.4,5.3],[29.6,2.2],[29.6,-2.4],[25.4,-5.5]];
  prism(m,c,-4,15,brick);
  for(let i=0;i<3;i++)face(roof,[c[i][0],15,c[i][1]],[c[i+1][0],15,c[i+1][1]],[25.4,24.4,-.1]);
  // Aisles. Triangles close the ends of their lean-to roofs.
  const end=(x,s,low,high)=>{const a=[x,9,low],b=[x,14,high],c=[x,9,high];face(brick,a,...((high-low)*s>0?[b,c]:[c,b]));};
  for(const [x,s] of [[-23.2,-1],[6.4,1]])end(x,s,-10.9,-5.5);
  for(const [x,s] of [[-33.2,-1],[12.8,1]])end(x,s,10.4,5.3);
  box(-8.4,-4,-8.2,29.6,13,5.4,brick);
  m.face(roof,[-23.2,9,-10.9],[-23.2,14,-5.5],[6.4,14,-5.5],[6.4,9,-10.9]);
  box(-10.2,-4,7.8,46,13,5.2,brick);
  m.face(roof,[-33.2,14,5.3],[-33.2,9,10.4],[12.8,9,10.4],[12.8,14,5.3]);
  for(const s of sides)for(let i=0;i<4;i++) {
    const p=wall(-19+i*8,s>0?10.4:-10.9,0,s);
    if(detail){lancet(m,p,0,1.6,2.2,5.8,pane(m,p,0,1),edge,.25,2);if(i<3)box(-15+i*8,-4,(s>0?10.8:-11.3),1,11.4,1,brick,.7,.6);}
    else panel(m,p,0,1.6,2.4,5.4,.1,pane(m,p,0,1));
    const q=wall(-19+i*8,s>0?5.3:-5.5,0,s);if(detail)panel(m,q,0,14.1,1.2,.8,.1,dark);
  }
  // Burial chapels: square or eight-sided with copper domes.
  const chapel=(x,z,r,h,top,col,n=8)=>{
    lathe(m,x,z,[[-4,r],[h,r,col],[h+.5,r*1.08,edge],[h+1,r*1.05,edge],[h+r*.55,r*.72,roof],[h+r*.85,r*.36,roof],[h+r*.9,r*.26,edge],[h+r*1.4,r*.24,edge],[h+r*1.45,r*.32,roof],[top-1,.12,col===pale?gold:iron],[top,.04,gold]],n);
    if(detail)for(let i=0;i<8;i+=1){const a=(i+.5)*tau/8,k=r*.92,p=wall(x+k*Math.sin(a),z+k*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...p(0,2.4,.14),angle(p),r*.3,h*.52,pane(m,p,0,2),edge);panel(m,p,0,h-1.6,r*.7,.4,.12,edge);}
  };
  chapel(18.9,-12.2,6.6,13,30,pale);
  chapel(8.3,12.8,4.9,12.4,24,brick);
  chapel(21.2,13.2,4.6,12.4,24.6,brick);
  chapel(-3.2,13.2,3.5,10.6,20,brick);
  box(18.8,-4,-7,12,13,5,pale);box(21.2,-4,8,8,13,6,brick);
  ridged(m,-13.4,-13.8,9,6.2,9,4,'x',roof,{end:brick});box(-13.4,-4,-13.8,9,13,6,brick);
  ridged(m,.6,-13.8,11,6.2,9,4,'x',roof,{end:brick});box(.6,-4,-13.8,11,13,6,brick);
  // Brick tower with stepped gables, then the open iron spire.
  const x=-28.3,z=-.1;
  box(x,-4,z,10,48,10,brick);
  for(const [p] of walls(x,z,10,10)) {
    if(detail) {
      for(const s of sides){panel(m,p,s*4.6,-4,1,47,.35,brick);lancet(m,p,s*1.7,30,1.8,8,dark,edge,.25,2);lancet(m,p,s*1.7,17,1.6,7,dark,edge,.25,2);}
      for(const y of [13,27,40])panel(m,p,0,y,10,.5,.3,edge);
      dial(m,p,42.2,1.3,0x25292b,gold,gold);
    } else panel(m,p,0,29,4,9,.12,dark);
    face(brick,p(-3.8,44,.05),p(3.8,44,.05),p(0,49.6,.05));face(brick,p(3.8,44,-.3),p(-3.8,44,-.3),p(0,49.6,-.3));
  }
  for(const a of sides)for(const b of sides)spire(m,x+a*4.4,z+b*4.4,44,.9,8.6,iron,6,gold);
  const n=8,at=(i,y)=>{const r=4.3*(1-(y-45)/41.4)+.12,a=(i+.5)*tau/n;return [x+r*Math.sin(a),y,z+r*Math.cos(a)];};
  const levels=detail?[45,49.5,54,58.5,63,67.5,72,76.5,81,85]:[45,58,71,85];
  for(let j=0;j<levels.length-1;j++)for(let i=0;i<n;i++) {
    const y=levels[j],v=levels[j+1];
    if(detail||i%2)beam(at(i,y),at(i,v),.2,iron);
    if(detail){beam(at(i,y),at(i+1,y),.14,iron);if(j<7){beam(at(i,y),at(i+1,v),.1,iron);beam(at(i+1,y),at(i,v),.1,iron);}}
  }
  // The core keeps the lattice readable against the sky.
  lathe(m,x,z,[[44,3.2],[84,.12,iron]],6);
  lathe(m,x,z,[[84.6,.2],[85.2,.6,gold],[85.8,.5,gold],[86.6,.05,gold]],6);
}

// The largest spherical building: 110 m across, 85 m high.
export function stockholmGlobe(m) {
  const {beam,face,detail,night}=m, R=55, cy=30, white=night?glow(0xb9cfe4):0xe9ecee, seam=night?glow(0x7f98b4):0xc3cad0, glass=night?glow(0xf3d9a0):0x54666f, base=0xa9adb0;
  wash(m,[dark],.5,0xd8e4ff,.004);
  const n=detail?64:24,rows=detail?24:9,lo=-Math.asin((cy+4)/R);
  const at=(i,j)=>{const b=lo+(Math.PI/2-lo)*j/rows,a=i*tau/n;return [R*Math.cos(b)*Math.sin(a),cy+R*Math.sin(b),R*Math.cos(b)*Math.cos(a)];};
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    face(white,...(j===rows-1?[at(i,j),at(i+1,j),at(i,rows)]:[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)]));
  }
  if(detail) {
    // Fine joints between the panels and rows of small round windows.
    const on=(i,j,du,dv)=>{const [x,y,z]=at(i,j),l=Math.hypot(x,z)||1,k=1+.12/R,b=lo+(Math.PI/2-lo)*j/rows,t=Math.sin(b)*dv;return [x*k+z/l*du-x/l*t,cy+(y-cy)*k+Math.cos(b)*dv,z*k-x/l*du-z/l*t];};
    for(let i=0;i<n;i+=4)for(let j=0;j<rows-2;j++)face(seam,on(i,j,-.2,0),on(i,j,.2,0),on(i,j+1,.2,0),on(i,j+1,-.2,0));
    for(let j=4;j<rows-2;j+=4)for(let i=0;i<n;i++)face(seam,on(i,j,0,-.2),on(i+1,j,0,-.2),on(i+1,j,0,.2),on(i,j,0,.2));
    for(const j of [8.6,9.25,9.9])for(let i=0;i<n;i++) {
      const q=k=>on(i+.5,j,.75*Math.cos(k*tau/6),.75*Math.sin(k*tau/6));
      face(glass,q(0),q(1),q(2),q(3));face(glass,q(3),q(4),q(5),q(0));
    }
  }
  // Entrance storeys round the foot.
  const k=22,ring=(r,y)=>Array.from({length:k},(_,i)=>{const a=(i+.5)*tau/k;return [r*Math.sin(a)*.95,y,r*Math.cos(a)*1.02];});
  m.skin(ring(66,-4),ring(66,9),base,false);
  m.skin(ring(66,9),ring(66,13),glass,false);
  m.skin(ring(66,13),ring(66.6,14),seam,false);
  m.skin(ring(66.6,14),ring(50,16),0x8f9599,false);
  if(detail)for(let i=0;i<k;i++){const a=i*tau/k,p=wall(65.4*.95*Math.sin(a),65.4*1.02*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,0,8,4,.15,i%3?glass:dark);}
  // Track and cabins of the outside lift on the west-south-west side.
  const g=256*Math.PI/180,to=(u,y,r)=>[r*Math.sin(g)-u*Math.cos(g),y,-r*Math.cos(g)-u*Math.sin(g)];
  for(const s of sides)for(let j=0;j<(detail?16:5);j++) {
    const q=t=>{const b=-.2+(Math.PI/2+.2)*t,r=R+1;return to(s*2.2,cy+r*Math.sin(b),r*Math.cos(b));},c=detail?16:5;
    beam(q(j/c),q((j+1)/c),.35,seam);
  }
  for(const b of [.5,1.2])lathe(m,s0(b)[0],s0(b)[2],[[s0(b)[1]-2,.6],[s0(b)[1]-1.4,1.7,seam],[s0(b)[1]+1.2,1.8,glass],[s0(b)[1]+2,.6,white]],detail?12:6);
  function s0(b){return to(0,cy+(R+3)*Math.sin(b)-(b>1?1:0),(R+3)*Math.cos(b));}
  lathe(m,0,0,[[84.6,3],[85.2,2.6,seam]],detail?12:6);
}

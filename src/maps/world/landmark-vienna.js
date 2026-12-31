// Vienna: Saint Stephen's, Schönbrunn, Karlskirche, City Hall, Riesenrad.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, lancet, lathe, oval, pane, panel, prism, ridged, sides, spire, tau, wall, walls, wash, windows, zigzag } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';
import { rose } from './landmark-gothic.js';

const sand=0xa69a84, pale=0xc6bba4, soot=0x827867, dark=0x2d3035, slate=0x535c66, copper=0x7fae99, trim=0xa6cbbb;
const ivory=0xe9e2d0, white=0xece8dc;

// A Gothic tower that steps in at every stage. stages: [height, half width].
function stepped(m,x,z,stages,col,edge) {
  const {box,detail}=m;
  for(let i=0;i<stages.length;i++) {
    const [y1,r]=stages[i],y0=i?stages[i-1][0]:-5,h=y1-y0;
    box(x,y0,z,2*r*.8,h,2*r*.8,col);
    for(const a of sides)for(const b of sides) {
      box(x+a*r*.72,y0,z+b*r*.72,r*.5,h,r*.5,col,r*.36,r*.36);
      if(detail)spire(m,x+a*r*.72,z+b*r*.72,y1-.5,r*.16,r*.95,edge,4,edge);
    }
    for(const [p] of walls(x,z,1.6*r,1.6*r)) {
      if(detail) {
        for(const s of i<2?sides:[0])lancet(m,p,s*r*.27,Math.max(1,y0+h*.12),r*(i<2?.34:.52),h*.72-(i?0:2),dark,edge,.25,2);
        m.face(edge,p(-r*.55,y1-h*.1,.15),p(r*.55,y1-h*.1,.15),p(0,y1+r*.5,.15));
      } else panel(m,p,0,Math.max(1,y0+h*.14),r*.62,h*.66,.12,dark);
      panel(m,p,0,y1-.7,1.6*r,.7,.3,edge);
    }
  }
}

// The west front is at +Z, the choir at -Z. The great tower stands at +X,
// to the south, its unfinished twin at -X.
export function stephansdom(m) {
  const {box,beam,face,detail}=m, gold=gilt(m);
  wash(m,[dark,0x4a5148,0x33403a],.6,0xffe2b6,.002);
  const tile=0x8f8a63, green=0x3f6a4e, cream=0xd9cfa6, black=0x34362f, ochre=0xc39a3f;
  box(0,-5,-2.5,37,28.5,67,sand);
  const nave=ridged(m,0,-2.5,67,37.4,23.4,37.4,'z',tile,{b:12,end:sand});
  if(detail)zigzag(m,nave,-31,19,26,[[.05,.045,black],[.14,.05,cream],[.23,.05,green],[.32,.045,ochre],[.41,.05,black],[.5,.05,cream],[.59,.05,green],[.68,.045,ochre],[.77,.05,black]],.055);
  else zigzag(m,nave,-31,19,6,[[.1,.09,black],[.34,.1,cream],[.6,.1,black]],.05);
  if(detail)for(const s of sides)box(s*18.7,22.6,-2.5,.7,1.7,67,pale);
  // Four gables above the windows of each aisle.
  for(const s of sides) {
    const p=wall(s*18.5,0,s,0);
    for(let i=0;i<4;i++) {
      const u=(s>0?-1:1)*(15-i*10),z=p(u,0)[2];
      if(detail) {
        for(const k of sides)lancet(m,p,u+k*2,5,2.9,14.6,pane(m,p,u+k*2,5),pale,.3,2);
        panel(m,p,u,22,8.6,3,.3,pale);
        m.face(sand,p(u-4.3,25,.3),p(u+4.3,25,.3),p(u,36,.3));
        for(const k of sides)beam(p(u+k*4.3,25,.4),p(u,36,.4),.3,pale);
        panel(m,p,u,26,1.6,4.6,.4,dark);
        spire(m,p(u,0,.2)[0],z,35.6,.4,3,pale,4,pale);
        const b=p(u+5,0,1)[2];
        box(s*19.6,-5,b,2.4,27,1.7,sand,1.4,1.2);
        spire(m,s*19.6,b,22,.8,7.4,pale,4,pale);
      } else {
        panel(m,p,u,5,6,13.6,.12,pane(m,p,u,5));
        m.face(sand,p(u-4.3,23,.3),p(u+4.3,23,.3),p(u,36,.3));
      }
      // Saddle of the gable into the great roof.
      const x=s*(18.8-37.4/2*(36-23.4)/37.4);
      for(const k of sides) {
        const q=[[s*18.8,23.3,z+k*4.9],[s*18.8,36,z],[x,36,z]];
        face(tile,...(k*s>0?q:q.reverse()));
      }
    }
  }
  // Choir: three aisles of equal height under one lower roof.
  box(0,-5,-47.8,36.6,28.5,23.6,sand);
  const choir=ridged(m,0,-47.8,23.6,37,23.4,24.8,'z',tile,{a:5,end:sand});
  zigzag(m,choir,-6.6,11,detail?10:3,detail?[[.1,.05,green],[.24,.05,cream],[.62,.05,black],[.76,.05,cream]]:[[.12,.08,black],[.6,.1,cream]],.05);
  // Double eagle on the south slope, arms on the north one.
  if(detail)for(const s of sides)for(const [t,v,w,h,c] of [[-.4,.36,2.2,.2,black],[4.2,.36,2.2,.2,black],[1.9,.34,1.3,.25,s>0?black:0xa03a30],[1.9,.56,2.8,.05,ochre]]) {
    const q=[choir(s,t+w/2,v,.14),choir(s,t-w/2,v,.14),choir(s,t-w/2,v+h,.14),choir(s,t+w/2,v+h,.14)];
    face(c,...(s>0?q:q.reverse()));
  }
  for(const s of sides) {
    const p=wall(s*18.3,-47.8,s,0);
    for(let i=-1;i<=1;i++)if(detail)lancet(m,p,i*7,5,3.6,15,pane(m,p,i*7,5),pale,.3,2);
      else panel(m,p,i*7,5,3.6,14,.12,pane(m,p,i*7,5));
  }
  for(const [x,r,d] of [[0,5.6,9.6],[-12.4,5.2,5],[12.4,5.2,5]]) {
    const z=-59.6,pts=[[x-r,z],[x-r,z-d*.5],[x-r*.5,z-d],[x+r*.5,z-d],[x+r,z-d*.5],[x+r,z]];
    prism(m,pts,-5,23.4,sand);
    const top=[x,x?36:43,z+(x?1.6:2.4)],e=pts.map(([a,b])=>[a,23.4,b]);
    for(let i=0;i<5;i++)face(tile,e[i+1],e[i],top);
    if(x)face(tile,e[0],e[5],top);
    for(let i=0;i<5;i++) {
      const [a,b]=pts[i],[c,f]=pts[i+1],w=Math.hypot(c-a,f-b),p=wall((a+c)/2,(b+f)/2,(f-b)/w,(a-c)/w);
      if(i>0&&i<4)if(detail)lancet(m,p,0,5,Math.min(2.6,w-1.6),14.6,pane(m,p,i,5),pale,.25,2);
        else panel(m,p,0,5,2.4,13.6,.12,pane(m,p,i,5));
    }
  }
  // West front with the Giants' Door and the two Romanesque towers.
  box(0,-5,26,43,36,13.4,soot);
  hip(m,0,26,43,13.4,31,1.4,slate,2);
  const front=wall(0,32.7,0,1);
  if(detail) {
    lancet(m,front,0,14,6.4,14.6,pane(m,front,0,14),pale,.6,3);
    for(const s of sides){rose(m,wall(s*16,32.7,0,1),20,3.2,pale,14);lancet(m,front,s*16,5,3,9,dark,pale,.4,2);}
  } else for(const u of [-16,0,16])panel(m,front,u,14,u?5:6,u?9:13,.12,dark);
  box(0,-5,33.4,10.6,15.6,2.4,sand);
  const door=wall(0,34.6,0,1);
  m.arch(...door(0,.1,.1),angle(door),5.4,8.6,dark,pale);
  for(const s of sides) {
    const x=s*9.7,z=28.4;
    box(x,-5,z,8.6,45,8.6,soot);
    lathe(m,x,z,[[40,4.3],[53.5,4.1,soot],[54,4.6,pale],[54.7,4.6,pale]],8);
    if(detail)for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,p=wall(x+3.9*Math.sin(a),z+3.9*Math.cos(a),Math.sin(a),Math.cos(a));
      for(const y of [42,48])m.arch(...p(0,y,.05),angle(p),1.7,4.4,dark,pale);
      m.face(sand,p(-1.6,54.7,.3),p(1.6,54.7,.3),p(0,58,.1));
    }
    lathe(m,x,z,[[54.7,4],[64.4,.4,sand],[64.7,.7,gold],[65.6,.1,gold]],8);
  }
  stepped(m,24.4,-24.8,[[15.4,11.6],[31,9.6],[46,8.2],[61,6.6],[76,5]],soot,sand);
  // The spire above its crown of pinnacles.
  lathe(m,24.4,-24.8,[[76,4],[84,3.5,soot],[84.6,4,sand],[85.4,3.4,sand],[129,.55,soot],[129.6,1.3,sand],[130.6,1.3,sand],[133.2,.3,soot],[133.6,.8,gold],[134.8,.2,gold],[136.4,.05,gold]],8);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,s=Math.sin(a),c=Math.cos(a);
    spire(m,24.4+4.3*s,-24.8+4.3*c,78,.7,13,sand,4,sand);
    for(let j=0;j<12;j++) {
      const r=3.3-j*.235;
      m.tower(24.4+r*s,87+j*3.4,-24.8+r*c,.36,1.1,.05,sand,4);
    }
  }
  // North tower with its Renaissance cap over the Pummerin.
  stepped(m,-25,-25,[[15.4,11.6],[36,9.4],[53,7.6]],soot,sand);
  lathe(m,-25,-25,[[53,4.8],[60,4.7,pale],[60.6,5.3,sand],[61.4,5.2,sand],[63.4,4.6,copper],[65.4,2.6,copper],[66,1.4,trim],[66.8,1.4,trim],[67.8,.3,copper],[68.3,.1,gold]],8);
  if(detail)for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,p=wall(-25+4.42*Math.sin(a),-25+4.42*Math.cos(a),Math.sin(a),Math.cos(a));
    m.arch(...p(0,54.4,.08),angle(p),1.9,4.8,dark,sand);
  }
  // Low porches and sacristies between the towers and the choir.
  for(const [x,z,w,d,h] of [[21,-4,5,27,6],[-24.6,-4,12,27,5],[24.6,-41,7,9,5],[-23,-41,7,9,5]])box(x,-5,z,w,5+h,d,sand);
}

// The court of honour is at -Z, the garden at +Z.
export function schonbrunn(m) {
  const {box,detail,night}=m, yellow=0xdcb765, stone=0xeae0c4, roof=0x6b6660, green=0x5c7a58;
  wash(m,[roof,dark],.75,0xffdf9e,.002);
  const rows=[[1.6,3.4],[7.4,2.8],[12.6,4.8],[19.6,2]];
  const part=(x,z,w,d,h,only,r=rows)=>{
    block(m,x,z,w,d,-4,h,yellow,{rows:r,bay:4.1,size:.36,only,cornice:stone,out:.55,trim:stone,lip:.22});
    if(detail)for(const i of only) {
      const [p,len]=walls(x,z,w,d)[i],n=Math.max(1,Math.round((len-1)/4.1)),q=(len-1)/n;
      for(let k=0;k<=n;k++)panel(m,p,(k-n/2)*q,11.6,.62,h-12.6,.28,stone);
      panel(m,p,0,6.2,len,.6,.3,stone);
    }
  };
  part(0,-1.1,69.8,19.2,24.4,[0,2]);
  hip(m,0,-1.1,69,18.4,24.6,1.6,roof,4);
  part(0,6.2,37,11.8,24.4,[0,1,3]);
  part(0,-9.8,22.4,2.6,24.4,[2],[[1.6,3.4],[7.4,2.8],[12.6,4.8]]);
  // Attic and balustrade with its vases and trophies.
  block(m,0,.9,18.6,18.4,24.6,29,yellow,{rows:[[25.4,2.2]],bay:3.4,size:.4,cornice:stone,out:.4,trim:stone,lip:.2});
  hip(m,0,.9,17.8,17.6,29.2,1.2,roof,5);
  for(const s of sides) {
    part(s*43.2,-8.7,16.6,31.6,24.4,[0,2,s>0?3:1]);
    part(s*69,-16.5,35.2,59,24.4,[0,1,2,3]);
    part(s*88.2,-17,3.2,48,24.4,[s>0?1:3],[[1.6,3.4],[7.4,2.8],[12.6,4.8]]);
    hip(m,s*43.2,-8.7,15.8,30.8,24.6,1.4,roof,4);
    hip(m,s*69,-16.5,34.4,58.2,24.6,1.8,roof,5);
    for(const z of [-26,-10])block(m,s*69,z,14,7,26,28.6,stone,{rows:[]});
    // Low wings of the forecourt.
    block(m,s*85.5,-61.2,8.2,30.4,-4,6.4,yellow,{rows:[[1.4,3.2]],bay:3.8,size:.5,trim:stone,cornice:stone,out:.3,shape:'round'});
    hip(m,s*85.5,-61.2,8.8,30.6,6.6,2.6,roof,3.6);
  }
  if(detail) {
    for(const [x,z,w,ax] of [[0,12.1,36,'x'],[0,-10.9,22,'x'],[60,12.9,17,'x'],[-60,12.9,17,'x'],[60,-46,17,'x'],[-60,-46,17,'x'],[0,8.6,68,'x'],[0,-10.6,68,'x']]) {
      if(w===68)for(const s of sides)box(s*26.6,24.8,z,16,1,.4,stone);
      else box(x,24.8,z,w,1,.4,stone);
      for(let i=-3;i<=3;i++)figure(m,x+i*w/6.4,25.8,z,w===68?1.8:2.4,stone);
    }
    // Double stairs in the court and on the garden side.
    for(const z of [-13.2,14.6]) {
      box(0,-3,z,23,8.2,4.6,stone);
      for(let i=-3;i<=3;i++)m.arch(...wall(0,z+Math.sign(z)*2.31,0,Math.sign(z))(i*3.2,0,.05),z>0?0:Math.PI,2.1,4,dark,stone);
      for(const s of sides)for(let k=0;k<5;k++)box(s*(12.6+k*1.9),-3,z,1.9,7.4-k*1.1,3.4,stone);
    }
    windows(m,wall(0,12.1,0,1),{w:22,n:7,rows:[[12.6,5]],shape:'round',trim:stone,size:.5,d:.34});
    dial(m,wall(0,-8.3,0,-1),27,1.1,night?glow(0xefe2bb):0xf0ead8,stone,dark);
  } else for(const z of [-13.2,14.6])box(0,-3,z,34,7,4.6,stone);
  for(const s of sides)box(s*60,24.6,-46.2,1.6,3.2,1.6,green);
}

// The portico is at -Z. The dome is an oval, longer from front to choir.
export function karlskirche(m) {
  const {box,face,detail}=m, gold=gilt(m), roof=0x7d6f62;
  wash(m,[dark,roof],.7,0xffe6c0,.002);
  // Nave below the drum with its lower arms.
  oval(m,0,0,15.4,16.6,[[-4,1],[25,1,ivory],[25.6,1.05,white],[26.6,1.05,white],[29.4,.93,roof]],detail?32:16);
  box(0,-4,-1,39,25,15,ivory);
  hip(m,0,-1,39.6,15.6,21,2.8,roof,5);
  for(const s of sides)for(const k of [0])if(detail)windows(m,wall(s*19.5,-1,s,0),{w:9,n:1,rows:[[8,8]],shape:'round',trim:white,size:.4});
  // Drum with pairs of columns and tall windows.
  const drum=[13.6,14.7],n=detail?32:16;
  oval(m,0,0,...drum,[[28,1],[41,1,ivory],[41.6,1.08,white],[42.8,1.08,white]],n);
  for(let i=0;i<8;i++) {
    const a=i*tau/8,nx=Math.sin(a)*drum[1],nz=Math.cos(a)*drum[0],l=Math.hypot(nx,nz),p=wall(drum[0]*Math.sin(a),drum[1]*Math.cos(a),nx/l,nz/l);
    if(detail) {
      m.arch(...p(0,31,.18),angle(p),2.8,7.6,pane(m,p,0,31),white);
      m.face(white,p(-2.4,39.2,.5),p(2.4,39.2,.5),p(0,41,.5));
      for(const s of sides){const [x,,z]=p(s*2.6,0,.7);column(m,x,30,z,.55,10.8,ivory,gold,8);}
    } else panel(m,p,0,31,2.8,7,.2,pane(m,p,0,31));
  }
  const dome=[[42.8,1.02],[45,1,copper],[48.4,.93,copper],[51.8,.8,copper],[54.8,.6,copper],[57,.36,copper],[58,.2,copper]];
  oval(m,0,0,...drum,dome,n);
  if(detail)for(let i=0;i<16;i++)for(let j=1;j<dome.length;j++) {
    const a=(i+.5)*tau/16,at=([y,k])=>[drum[0]*k*Math.sin(a)*1.004,y+.05,drum[1]*k*Math.cos(a)*1.004];
    m.beam(at(dome[j-1]),at(dome[j]),.22,trim);
    if(j===2&&i%2)m.beam([at(dome[2])[0],48,at(dome[2])[2]],[at(dome[2])[0]*1.02,50,at(dome[2])[2]*1.02],.7,trim);
  }
  lathe(m,0,0,[[57.6,2.6],[58.4,2.7,white],[64,2.2,ivory],[64.6,2.9,white],[65.2,2.8,white],[67,1.9,copper],[68.4,.6,copper],[68.8,.9,gold],[70,.3,gold],[72,.08,gold]],detail?12:8);
  if(detail)for(let i=0;i<6;i++){const a=i*tau/6,p=wall(2.3*Math.sin(a),2.3*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...p(0,59.4,.1),angle(p),1.1,3.8,dark,white);}
  // Portico with six Corinthian columns and stairs.
  box(0,-4,-20,42,20.4,7,ivory);
  hip(m,0,-20,42.4,7.4,16.4,1.4,roof,3);
  for(let i=0;i<5;i++)box(0,-4,-33-.6*i,22,5.4-i*.8,1.2+1.2*i,white);
  box(0,-4,-28.7,20.6,5.6,9,white);
  for(let i=0;i<6;i++)column(m,(i-2.5)*3.7,1.6,-31.8,.85,11,ivory,white,detail?12:4);
  const p=wall(0,-23.5,0,-1);
  panel(m,p,0,1.7,2.8,6.4,.2,dark);
  if(detail)for(const s of sides)panel(m,p,s*5.4,1.7,2,5,.2,dark);
  box(0,12.6,-28.6,21.4,2,8.8,white);
  ridged(m,0,-28.6,9.4,21.8,14.6,4.6,'z',roof,{end:ivory});
  if(detail){for(const s of sides)m.beam([s*10.8,14.8,-33.4],[0,19.4,-33.4],.4,white);figure(m,0,19.2,-33,3,white);}
  // The two pillars with their winding reliefs.
  for(const s of sides) {
    const x=s*17.8,z=-25.6;
    box(x,-4,z,6.6,12,5.4,white);
    box(x,8,z,5.4,1.4,5.2,ivory);
    lathe(m,x,z,[[9.4,2.5],[10.2,2.2,white],[37.4,2,ivory],[38.2,2.7,white],[39.4,2.9,white]],detail?16:8);
    if(detail)for(let i=0;i<84;i++) {
      const at=(k,o)=>{const a=k*tau/12;return [x+(2.2-.006*k+.1)*Math.sin(a),11.4+k*.29+o,z+(2.2-.006*k+.1)*Math.cos(a)];};
      face(i%3?0xd6ccb4:0xc3b89e,at(i,0),at(i+1,0),at(i+1,1.7),at(i,1.7));
    }
    box(x,39.4,z,4,1.4,4,white);
    lathe(m,x,z,[[40.8,1.6],[43.6,1.4,ivory],[44,1.9,white],[45.4,1,copper],[46.2,.5,gold],[47,.1,gold]],8);
    if(detail)for(const a of sides)for(const b of sides)figure(m,x+a*1.7,40.8,z+b*1.7,2,gold);
    // Bell pavilions with the passages below them.
    const u=s*27.3,v=-20.4;
    block(m,u,v,12.6,8.6,-4,18,ivory,{rows:[],cornice:white,out:.5});
    for(const k of [0,2]){const q=walls(u,v,12.6,8.6)[k][0];m.arch(...q(0,0,.1),angle(q),5,9.4,dark,white);if(detail)for(const t of sides)panel(m,q,t*4.6,1,1.1,15.6,.25,white);}
    block(m,u,v,10.6,7,18,26,ivory,{rows:[[19.4,4.4]],bay:9,size:.34,shape:'round',trim:white,day:dark,cornice:white,out:.4});
    box(u,26,v,11.2,3.4,7.6,roof,7.4,4.6);
    box(u,29.4,v,7.4,3,4.6,roof,3.4,2.4);
    lathe(m,u,v,[[32.4,.9],[33.8,.8,white],[34.6,.3,gold],[35.6,.05,gold]],6);
  }
  // Choir and sacristies.
  block(m,-.5,26,10.2,10.4,-4,25,ivory,{rows:[[9,8]],bay:9,size:.3,only:[0,1,3],shape:'round',trim:white,cornice:white});
  hip(m,-.5,26,10.8,11,25,3.4,roof,4.6);
  for(const s of sides) {
    block(m,s*11.7,26.2,9,9.4,-4,22,ivory,{rows:[[3,3],[9,4],[16,2.6]],bay:4,only:[0,1,3],trim:white,cornice:white});
    hip(m,s*11.7,26.2,9.6,10,22,3.2,roof,4);
  }
  box(0,-4,18,14,22,10,ivory);
}

// The tower and the arcades look at the Ring from -Z.
export function viennaCityHall(m) {
  const {box,beam,detail,night}=m, gold=gilt(m), stone=0xb3a78d, edge=0xcfc5ad, roof=0x6c6e6b;
  wash(m,[roof,dark],.7,0xffe2b0,.0018);
  const gothic={rows:[[2,4],[9,6.6],[19,4.4],[26,3]],bay:5.4,size:.42,trim:edge,lip:.25,cornice:edge,out:.6};
  const wing=(x,z,w,d,h,only,a,opts={})=>{
    block(m,x,z,w,d,-4,h,stone,{...gothic,...opts,only});
    ridged(m,x,z,a==='x'?w+.6:d+.6,(a==='x'?d:w)+.6,h,37.4-h,a,roof,{end:stone});
  };
  const low={rows:[[2,4],[9,5],[17,3.6],[23,3]],bay:6,trim:undefined};
  wing(0,54.6,154,14.6,29,[0],'x',low);
  for(const s of sides) {
    wing(s*70.2,0,14.2,96,29,[s>0?1:3],'z',low);
    wing(s*26,8,10,78,28,[],'z',low);
  }
  wing(0,-51,154,18,29,[2],'x');
  // Festival hall behind the great windows of the first floor.
  block(m,0,-51.4,74,21,-4,33,stone,{rows:[[2,6],[11,12.4]],bay:6.2,size:.5,shape:'pointed',trim:edge,lip:.3,only:[],cornice:edge,out:.7});
  ridged(m,0,-51.4,74.6,21.8,33,12.6,'x',roof,{end:stone});
  // Corner pavilions and the middles of the side fronts.
  for(const s of sides) {
    for(const z of [-56,56]) {
      block(m,s*71.2,z,13,12.6,-4,33,stone,{...gothic,rows:[[2,4],[9,6.6],[19,4.4],[26,4]],bay:4.2});
      hip(m,s*71.2,z,13.6,13.2,33,11,roof,4.6);
      if(detail)for(const a of sides)for(const b of sides)spire(m,s*71.2+a*6.4,z+b*6.2,33,.7,6,edge,4,edge);
    }
    block(m,s*71.6,-.8,13.4,30,-4,33,stone,{...gothic,only:[s>0?1:3],bay:4.4});
    ridged(m,s*71.6,-.8,30.6,14,33,9,'z',roof,{end:stone});
    for(const z of [-13,11.4]){block(m,s*72.1,z,14,7,-4,38,stone,{rows:[[9,6.6],[19,4.4],[27,6]],bay:3.4,shape:'pointed',trim:edge,only:[s>0?1:3]});hip(m,s*72.1,z,14.4,7.4,38,10,roof,3.5);}
    block(m,s*18.4,61,9,8.6,-4,37,stone,{rows:[[9,6.6],[19,4.4],[27,6]],bay:4,shape:'pointed',trim:edge,only:[0,1,3]});
    hip(m,s*18.4,61,9.4,9,37,10,roof,3.4);
  }
  // Arcades before the front, and the four lesser towers.
  const front=wall(0,-67.4,0,-1);
  box(0,-4,-64.4,86,15.4,6,stone);
  if(detail) {
    for(let i=-6;i<=6;i++)if(i)lancet(m,front,i*6.1+(i>0?1:-1),.2,4.2,9.4,dark,edge,.5,2);
    box(0,11.4,-67.2,86,1.5,.5,edge);
    windows(m,wall(0,-61.9,0,-1),{w:70,n:12,rows:[[13,12]],shape:'pointed',trim:edge,lip:.35,size:.56,d:.2});
  } else {
    windows(m,front,{w:80,n:26,rows:[[.4,8.6]],size:.5,day:dark});
    windows(m,wall(0,-61.9,0,-1),{w:70,n:12,rows:[[13,11]],size:.5,d:.2});
  }
  for(const x of [-38.4,-20.5,20.5,38.4]) {
    box(x,-4,-64.2,7,42,7,stone);
    for(const [p] of walls(x,-64.2,7,7))for(const [y,h] of [[14,9],[26,9]])if(detail)lancet(m,p,0,y,2.4,h,pane(m,p,0,y,dark),edge,.35,2);
      else panel(m,p,0,y,2.4,h-1,.12,dark);
    box(x,37.4,-64.2,7.8,.9,7.8,edge);
    lathe(m,x,-64.2,[[38,2.7],[46,2.6,stone],[46.6,3.1,edge],[47.3,3,edge],[59.4,.2,edge],[59.7,.5,gold],[61,.05,gold]],8);
    if(detail) {
      for(const a of sides)for(const b of sides)spire(m,x+a*3.3,-64.2+b*3.3,38.2,.6,8,edge,4,edge);
      for(let i=0;i<4;i++){const a=i*tau/4+tau/8,p=wall(x+2.45*Math.sin(a),-64.2+2.45*Math.cos(a),Math.sin(a),Math.cos(a));lancet(m,p,0,39.4,1.4,5.6,dark,edge,.2,2);}
    }
  }
  // Main tower with the Rathausmann.
  const z=-70.4;
  box(0,-4,z,9.4,68,9.4,stone);
  for(const a of sides)for(const b of sides) {
    box(a*4.6,-4,z+b*4.6,2.2,62,2.2,stone,1.6,1.6);
    spire(m,a*4.6,z+b*4.6,58,1,13,edge,4,edge);
  }
  walls(0,z,9.4,9.4).forEach(([p],i)=>{
    for(const [y,h] of [[14,12],[30,10],[52,9]])if(detail)lancet(m,p,0,y,3.6,h,pane(m,p,0,y,dark),edge,.5,3);
      else panel(m,p,0,y,3.4,h-1,.12,dark);
    if(i===2){m.arch(...p(0,.1,.2),angle(p),4.6,9.4,dark,edge);}
    dial(m,p,45.6,2.4,night?glow(0xefe6c4):0xe8e1cc,edge,dark);
    for(const y of [27.6,41.6,63])panel(m,p,0,y,9.4,.9,.35,edge);
  });
  box(0,64,z,10.6,1.4,10.6,edge);
  lathe(m,0,z,[[65,4],[76,3.8,stone],[76.8,4.4,edge],[77.6,4.3,edge],[94.6,.5,edge],[95.2,1.1,edge],[96.2,.9,edge],[97.9,.3,gold]],8);
  if(detail)for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,s=Math.sin(a),c=Math.cos(a),p=wall(3.55*s,z+3.55*c,s,c);
    lancet(m,p,0,66.4,1.7,8.4,dark,edge,.25,2);
    spire(m,4.2*Math.sin(i*tau/8),z+4.2*Math.cos(i*tau/8),77.4,.5,6,edge,4,edge);
    for(let j=0;j<5;j++)m.tower((3.9-j*.72)*Math.sin(i*tau/8),79.6+j*3,z+(3.9-j*.72)*Math.cos(i*tau/8),.3,.9,.05,edge,4);
  }
  figure(m,0,97.6,z,3.5,0x4c5a52);
  beam([.7,97.6,z-.4],[.7,103,z-.4],.08,0x4c5a52);
  if(detail)for(const s of sides)flag(m,s*30,48,-51.4,[0xc8362e,0xf0efe9],4,2.6);
}

// The wheel turns in the YZ plane, its axle lies along X.
export function riesenrad(m) {
  const {box,beam,detail,night}=m, steel=0x5b5f60, light=night?glow(0xffd98f):0x6b6f70, red=0xa8372c, roof=0x8a8d8a;
  if(night)m.floodlight(0xffd9a0,()=>.45);
  const y=34.2,r=30.4,n=detail?30:15,x=2.9;
  const at=(i,k,s,o=0)=>{const a=(i+o)*tau/n;return [s*x,y+k*Math.cos(a),k*Math.sin(a)];};
  for(let i=0;i<n;i++) {
    for(const s of sides) {
      beam(at(i,r,s),at(i+1,r,s),.3,light);
      beam(at(i,r-3.2,s),at(i+1,r-3.2,s),.2,steel);
      if(detail) {
        beam(at(i,r,s),at(i+1,r-3.2,s),.12,steel);
        beam(at(i,r-3.2,s),[s*1.4,y,0],.07,steel);
      } else beam(at(i,r-3.2,s),[s*1.4,y,0],.09,steel);
    }
    if(detail){beam(at(i,r,-1),at(i,r,1),.16,steel);beam(at(i,r-3.2,-1),at(i,r-3.2,1),.12,steel);}
  }
  // Fifteen cabins hang inside the rim.
  for(let k=0;k<15;k++) {
    const a=(k+.5)*tau/15,cy=y+(r-.6)*Math.cos(a),cz=(r-.6)*Math.sin(a);
    box(0,cy-3.3,cz,4.2,2.6,2.7,red);
    box(0,cy-.7,cz,4.5,.6,3,roof,3,1.6);
    if(detail)for(const [p,w] of walls(0,cz,4.2,2.7))for(let i=0;i<(w>3?3:2);i++)panel(m,p,(i-(w>3?1:.5))*1.25,cy-2.2,.95,1.1,.04,night?glow(0xffe2a6):0x39434b);
    else for(const s of sides)panel(m,wall(s*2.1,cz,s,0),0,cy-2.2,2,1.1,.05,night?glow(0xffe2a6):0x39434b);
  }
  lathe(m,0,0,[[y-1.1,.6],[y,1.2,steel],[y+1.1,.6,steel]],8);
  m.beam([-6,y,0],[6,y,0],.55,steel);
  // Two pairs of raking lattice supports.
  for(const s of sides)for(const k of sides) {
    const foot=[s*6.6,-3,k*13],top=[s*4.4,y+.8,k*.6];
    const leg=(o,q)=>[foot[0]+(top[0]-foot[0])*q+o,foot[1]+(top[1]-foot[1])*q,foot[2]+(top[2]-foot[2])*q];
    for(const o of [-.8,.8])beam(leg(o,0),leg(o*.6,1),.3,steel);
    const c=detail?12:4;
    for(let i=0;i<c;i++)beam(leg(i%2?-.8:.8,i/c),leg(i%2?.7:-.7,(i+1)/c),.12,steel);
    box(s*6.6,-3,k*13,3.4,4.2,3.4,0xb0a894);
  }
  for(const s of sides)beam([s*5.6,14,-7.6],[s*5.6,14,7.6],.2,steel);
  // Loading hall below the wheel.
  block(m,0,0,17,12,-3,4.6,0xd8cfb8,{rows:[[.6,2.8]],bay:3,size:.6,trim:0x8d3a30});
  ridged(m,0,0,17.6,12.6,4.6,1.2,'x',roof,{a:3,b:3});
}

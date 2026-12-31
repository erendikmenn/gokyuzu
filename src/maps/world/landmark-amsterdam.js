// Amsterdam: Rijksmuseum, Royal Palace, Westerkerk, Centraal station.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, figure, gilt, glow, hip, lathe, lot, pane, panel, saddle, shell, sides, spire, tau, wall, walls, wash, windows } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';

const brick=0xa4644c, deep=0x8c5340, stone=0xddd0b4, slate=0x5d666f, dark=0x33373c, plinth=0x9c968a;

/** Steep roof with a flat ridge, dormers on the long sides. */
function mansard(m,x,z,w,d,y,h,col,trim) {
  hip(m,x,z,w,d,y,h,col,Math.min(w,d)*.36);
  if(!m.detail)return;
  const inset=Math.min(w,d)*.36,long=w>d;
  const list=walls(x,z,w,d);
  for(const i of long?[0,2]:[1,3]) {
    const [p,len]=list[i],n=Math.floor((len-inset*2)/6);
    for(let k=0;k<n;k++) {
      const u=(k-(n-1)/2)*6,back=-inset*.5;
      const q=(a,b,c=0)=>p(u+a,b,c-.9);
      m.face(trim,q(-.9,y+.6),q(.9,y+.6),q(.9,y+2.8),q(-.9,y+2.8));
      m.face(trim,q(-.9,y+2.8),q(.9,y+2.8),q(0,y+4));
      panel(m,q,0,y+1,1,1.7,.06,pane(m,p,u,y,dark));
      for(const s of sides) {
        const a=[q(s*.9,y+.6),q(s*.9,y+.6,back),q(s*.9,y+2.8,back),q(s*.9,y+2.8)],b=[q(s*.9,y+2.8),q(s*.9,y+2.8,back),q(0,y+4,back),q(0,y+4)];
        m.face(trim,...(s>0?a:a.reverse()));
        m.face(col,...(s>0?b:b.reverse()));
      }
    }
  }
}

// -Z is the front on the Stadhouderskade, +Z the Museumplein.
export function rijksmuseum(m) {
  const {box,beam,detail,night}=m, gold=gilt(m);
  wash(m,[dark,slate],.55,0xffd9a8);
  const rows=[[2.6,4],[9.4,6],[17.6,2.6]],style={rows,trim:stone,lip:.35,size:.44,bay:4.2,cornice:stone,out:.5,shape:'round'};
  // Ranges around the two covered courts and the passage between them.
  for(const s of sides) {
    block(m,s*31.7,-44.8,40,15.6,-4,21,brick,{...style,only:[2]});
    mansard(m,s*31.7,-44.8,40,15.6,21,8.4,slate,stone);
    block(m,s*31.7,.5,48,11,-4,20,brick,{...style,only:[0]});
    mansard(m,s*31.7,.5,48,11,20,7.4,slate,stone);
    block(m,s*55.8,-15,12.4,42,-4,21,brick,{...style,only:[s>0?1:3]});
    mansard(m,s*55.8,-15,12.4,42,21,7.4,slate,stone);
    // Glass roofs over the courts.
    box(s*30,-4,-20,39.6,22.4,34,deep);
    saddle(m,s*30,-20,39.6,17,18.4,5,'x',night?glow(0xcfc09a):0x9fb6bf,0x8b999f);
    for(const t of sides)saddle(m,s*30,-20+t*12.75,39.6,8.4,18.4,3,'x',night?glow(0xbdb08c):0x8fa8b2,0x8b999f);
    if(detail)for(let i=-6;i<=6;i++)for(const t of sides)beam([s*30+i*3.1,18.5,-20+t*8.4],[s*30+i*3.1,23.5,-20],.13,0xdfe5e6);
    // Corner pavilions with pyramid roofs.
    const x=s*58.5;
    block(m,x,-44.6,17.8,19.8,-4,26,brick,{...style,rows:[[2.6,4],[9.4,6],[18.4,4.6]],bay:4.6});
    hip(m,x,-44.6,17.8,19.8,26.6,11,slate,7.6);
    box(x,37.4,-44.6,3,.6,5,gold);
    for(const a of sides)for(const b of sides) {
      box(x+a*8.7,-4,-44.6+b*9.7,1.7,32,1.7,stone);
      if(detail)spire(m,x+a*8.7,-44.6+b*9.7,28,1.1,3.6,slate,4);
    }
    // South wings.
    block(m,s*55.8,17.2,12.4,24,-4,s<0?20:12,brick,{...style,rows:rows.slice(0,s<0?3:1),only:[0,s>0?1:3]});
    hip(m,s*55.8,17.2,12.4,24,s<0?20.4:12.4,6,slate,5);
  }
  // Library and Gallery of Honour above the passage.
  block(m,0,-22,20.8,46,-4,25,brick,{...style,only:[]});
  saddle(m,0,-22,20.8,46,25,6.4,'z',slate,brick);
  block(m,0,1.6,41,11,-4,25.4,brick,{...style,rows:[[9.4,6],[18,5]],only:[0]});
  mansard(m,0,1.6,41,11,25.8,6.4,slate,stone);
  block(m,0,-50.6,20,12,-4,25,brick,{...style,rows:[],only:[]});
  saddle(m,0,-50.6,20,12,25,8.6,'z',slate,stone);
  const front=wall(0,-56.6,0,-1),back=wall(0,7.1,0,1);
  for(const p of [front,back])for(let i=-1;i<=1;i++) {
    const w=i?4.2:5.2;
    if(detail)m.arch(...p(i*5.6,.1,.12),angle(p),w,i?6.8:8,dark,stone);
    else panel(m,p,i*5.6,.1,w,6.6,.15,dark);
  }
  // Tall windows of the great hall between two towers, a tiled gable on top.
  windows(m,front,{w:16.4,n:3,rows:[[11,9]],size:.62,trim:stone,shape:'round'});
  panel(m,front,0,22,18,2.2,.2,0xc99b57);
  if(detail) {
    panel(m,front,0,26,5,4,.1,0xc99b57);
    for(let i=-4;i<=4;i++)figure(m,...front(i*1.95,22.1,.35),2,stone);
    for(const s of sides)beam(front(s*10,25,.1),front(0,33.7,.1),.35,stone);
    figure(m,0,33.6,-56.2,2.8,gold);
  }
  for(const s of sides) {
    const x=s*15.5,z=-52.1;
    block(m,x,z,10.8,14.4,-4,32,brick,{...style,rows:[[2.6,4.4],[9.4,6],[18.4,5],[26,4]],bay:4.6});
    hip(m,x,z,10.8,14.4,32.6,3.4,slate,1.7);
    block(m,x,z,7.4,11,35.4,39.4,stone,{rows:[[36,2.6]],size:.6,bay:2.2,day:dark});
    hip(m,x,z,8.2,11.8,39.4,13,slate,3.7);
    box(x,52.2,z,1.2,.5,4.8,gold);
    for(const t of sides)spire(m,x,z+t*2,52.4,.35,3,gold,5);
    if(detail)for(const a of sides)for(const b of sides)spire(m,x+a*5,z+b*6.8,32.6,.8,4,slate,4);
    hip(m,x,-39.7,10.8,10,25,9,slate,4.6);
  }
}

// +X is the front on the Dam.
export function royalPalace(m) {
  const {box,beam,face,detail}=m, ashlar=0xc3b9a4, light=0xdad1be, roof=0x66707a, gold=gilt(m), marble=0xe6e0d2;
  wash(m,[dark,roof],.62,0xffe3b8);
  const rows=[[1.6,2],[5.6,4.4],[11.4,2.2],[15.8,4.4],[21.2,2.2]],style={rows,trim:light,lip:.22,size:.42,bay:3.5};
  const top=25;
  box(0,-4,0,60,6,81,plinth);
  for(const s of sides) {
    block(m,s*22,0,12,79.6,-4,top,ashlar,{...style,only:[s>0?1:3]});
    block(m,0,s*33.8,56,12.2,-4,top,ashlar,{...style,only:[s>0?0:2]});
    hip(m,s*22,0,11.6,79.6,top+1.4,5.4,roof,5.4);
    hip(m,0,s*33.8,55.6,11.8,top+1.4,5.4,roof,5.4);
    // Pavilions at the corners stand forward by a metre.
    for(const t of sides) {
      block(m,s*22.7,t*34.2,12.6,12.7,-4,top,ashlar,{...style,only:[s>0?1:3,t>0?0:2]});
      box(s*22.7,top,t*34.2,13.8,1.4,13.9,light);
      hip(m,s*22.7,t*34.2,12.6,12.7,top+1.4,6,roof,5.6);
      if(detail)figure(m,s*22.7,top+7.2,t*34.2,2.4,gold);
    }
    box(s*22,top,0,13.2,1.4,81,light);
    box(0,top,s*33.8,57.2,1.4,13.4,light);
  }
  // Galleries round the two courts.
  for(const s of sides) {
    const z=s*18.55;
    for(const t of sides) {
      box(t*13.1,-4,z,5.8,27,18.3,ashlar);
      hip(m,t*13.1,z,5.8,18.3,23,1.2,roof,2);
      box(0,-4,z+t*7.6,20.4,27,3.1,ashlar);
      hip(m,0,z+t*7.6,20.4,3.1,23,.8,roof,1);
      if(detail) {
        windows(m,wall(t*10.2,z,-t,0),{w:12,n:3,rows:rows.slice(0,4),size:.42});
        windows(m,wall(0,z+t*6.05,0,-t),{w:20,n:5,rows:rows.slice(0,4),size:.42});
      }
    }
  }
  // Citizens' Hall between the two courts, higher than the ranges.
  block(m,0,0,56,18.8,-4,28,ashlar,{rows:[[19,4.4]],size:.42,bay:4.4,trim:light,only:[0,2]});
  box(0,28,0,56.8,1,19.6,light);
  saddle(m,0,0,56,18.8,29,5,'x',roof,ashlar);
  // Centre of both long fronts with a carved pediment.
  for(const s of sides) {
    const x=s*30.4,p=wall(s*32.9,0,s,0);
    block(m,x,0,5,26.4,-4,top,ashlar,{...style,only:[s>0?1:3]});
    box(x,top,0,6.4,1.4,27.4,light);
    saddle(m,s*24,0,17.8,27.4,top+1.4,6,'x',roof,ashlar);
    if(detail) {
      for(let i=-4;i<=4;i++)figure(m,...p(i*2.3,top+1.6,.2),4.4-Math.abs(i)*.85,marble);
      for(const k of sides)beam(p(k*13.7,top+1.5,.3),p(0,top+7.5,.3),.35,light);
      for(let i=-3;i<=3;i++)for(const y of [5,15])panel(m,p,i*3.62+1.81,y,.75,9.2,.24,light);
      for(let i=-3;i<=3;i++)panel(m,p,i*3.4,-1,1.7,2.4,.2,dark);
    }
    figure(m,s*32,top+7.2,0,4,0x6f9583);
    for(const t of sides)figure(m,s*32,top+1.6,t*12.6,3.6,0x6f9583);
  }
  // Atlas with the globe on the back.
  lathe(m,-32,0,[[top+10.6,.3],[top+11.4,1.2,0x6f9583],[top+12.6,1.2,0x6f9583],[top+13.4,.2,0x6f9583]],8);
  // Cupola with its columns, dome and the cog as a vane.
  const x=21.9;
  lathe(m,x,0,[[26,6.4],[32.4,6.4,ashlar],[33,6.9,light],[33.6,6.9,light],[33.6,4.4,ashlar],[41.4,4.4,ashlar],[42,5.9,light],[42.8,5.9,light]],detail?16:8);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,s=Math.sin(a),c=Math.cos(a),q=wall(x+4.45*s,4.45*c,s,c);
    if(detail)m.arch(...q(0,34.6,.05),a,2,5.8,pane(m,q,0,35,dark),light);
    else if(i%2)panel(m,q,0,34.4,2.4,6,.1,dark);
    const b=i*tau/8;
    if(detail||i%2)column(m,x+5.3*Math.sin(b),33.6,5.3*Math.cos(b),.4,8,light,light,6);
  }
  const r=shell(m,x,0,42.8,5.3,5.4,roof,{n:detail?16:8,rows:detail?5:3,rib:0x8b959d,top:.8});
  lathe(m,x,0,[[48.2,r],[48.8,1.5,light],[51.4,1.3,ashlar],[51.8,1.8,light],[53,.5,roof],[54.4,.12,gold]],8);
  beam([x,54,0],[x,57,0],.1,gold);
  m.face(gold,[x-1.2,55.6,.03],[x+1.2,55.6,.03],[x+.6,57,.03],[x-.6,57,.03]);
  m.face(gold,[x-.6,57,-.03],[x+.6,57,-.03],[x+1.2,55.6,-.03],[x-1.2,55.6,-.03]);
}

// The tower is at the west end, -X. The Prinsengracht flows past it.
export function westerkerk(m) {
  const {box,beam,detail,night}=m, red=0x9e6350, lead=0x7d8f93, gold=gilt(m), blue=0x2f5f9e, sand=0xd4c8ae;
  wash(m,[dark,slate],.55,0xffe0b2);
  const style={trim:sand,lip:.3,size:.56,shape:'round',rows:[[4.4,8]]};
  for(const s of sides) {
    block(m,0,s*10.7,48.6,8.2,-4,13.6,red,{...style,bay:6.6,cornice:sand,only:[s>0?0:2,1,3]});
    // Lean-to roofs of the aisles against the nave.
    const y=[14.2,18.6];
    const q=[[-24.3,y[0],s*14.8],[24.3,y[0],s*14.8],[24.3,y[1],s*6.9],[-24.3,y[1],s*6.9]];
    m.face(slate,...(s>0?q:q.reverse()));
    windows(m,wall(0,s*6.9,0,s),{w:46,n:7,rows:[[19.4,4.6]],size:.42,trim:sand,shape:'round'});
  }
  block(m,0,0,50,13.8,-4,25,red,{rows:[[7,13]],size:.5,trim:sand,bay:6.4,only:[1],shape:'round',cornice:sand});
  saddle(m,0,0,50,13.8,25.4,8.6,'x',slate,red);
  for(const x of [-12.6,11.5]) {
    block(m,x,0,10.2,28.8,-4,24.6,red,{...style,rows:[[6,13]],size:.62,bay:8,cornice:sand,only:[0,2]});
    saddle(m,x,0,10.2,28.8,25,7.8,'z',slate,red);
    if(detail)for(const s of sides) {
      const p=wall(x,s*14.4,0,s);
      for(const k of sides) {
        beam(p(k*5.2,25,.1),p(0,33,.1),.3,sand);
        lathe(m,...(([a,,b])=>[a,b])(p(k*4.6,0,-.5)),[[25,.5],[27.4,.3,sand],[28,.5,sand],[28.4,.1,sand]],6);
      }
      panel(m,p,0,26.2,2.2,3,.1,sand);
    }
  }
  // Low houses at both sides of the tower.
  const low={rows:[[1,2.4]],size:.4,bay:3.4,trim:sand};
  lot(m,[[-28.9,-17],[-30.7,-26.7],[6.3,-16.5],[6.4,-15],[-25.2,-15],[-25.2,-6.3],[-28.9,-6.3]],-4,5,red,slate,low);
  lot(m,[[-35.7,-16.6],[-28.9,-17],[-28.9,-6.3],[-35.5,-6.3]],-4,4.8,red,slate,low);
  lot(m,[[-35.6,6.3],[-26.5,6.3],[-26.3,16.5],[-35.4,16.6]],-4,11,red,slate,{...low,rows:[[1,2.6],[5.6,2.6]]});
  // Tower: brick shaft, three receding stages and the imperial crown.
  const x=-30.5;
  block(m,x,0,11.4,11.4,-4,39.4,red,{rows:[[2,7],[14,6],[24,5],[31.4,6]],size:.3,bay:9,trim:sand,shape:'round'});
  for(const a of sides)for(const b of sides)box(x+a*5.4,-4,b*5.4,1.2,43,1.2,sand);
  for(const y of [12,22.4,30])box(x,y,0,12,.6,12,sand);
  box(x,39,0,13.4,1.3,13.4,sand);
  if(detail)for(const a of sides)for(const b of sides)spire(m,x+a*6,b*6,40.3,.6,3,sand,6,gold);
  block(m,x,0,9.2,9.2,40.3,51.4,sand,{rows:[[42,7]],size:.42,bay:8,shape:'round',trim:stone,day:dark});
  for(const [p] of walls(x,0,9.2,9.2))dial(m,p,49.2,1.5,night?glow(0xe9dcb8):0x24364e,gold,detail?gold:undefined);
  box(x,51.4,0,10.6,1.1,10.6,stone);
  block(m,x,0,7,7,52.5,62.6,0xb9c1bf,{rows:[[54,6.4]],size:.5,bay:6,shape:'round',trim:stone,day:dark});
  for(const a of sides)for(const b of sides)column(m,x+a*4.1,52.5,b*4.1,.42,9.6,stone,stone,8);
  box(x,62.4,0,9.8,1.1,9.8,stone);
  lathe(m,x,0,[[63.5,3.5],[64.4,3.2,lead],[65.4,2.7,lead],[70.8,2.5,0xb9c1bf],[71.4,3.5,stone],[72,3.5,stone]],8);
  if(detail)for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,q=wall(x+2.5*Math.sin(a),2.5*Math.cos(a),Math.sin(a),Math.cos(a));
    m.arch(...q(0,65.9,.02),a,1.1,4,dark,stone);
  }
  lathe(m,x,0,[[72,2.4],[72.9,2.3,gold],[73.4,2.9,gold],[74,2.6,gold],[75.6,3,blue],[77.4,2.7,blue],[78.9,1.6,blue],[79.6,.7,gold],[80.6,1,gold],[81.4,.9,gold],[82,.25,gold]],detail?16:8);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,s=Math.sin(a),c=Math.cos(a),k=[[74,2.75],[75.6,3.12],[77.4,2.82],[78.9,1.72]];
    for(let j=1;j<4;j++)beam([x+k[j-1][1]*s,k[j-1][0],k[j-1][1]*c],[x+k[j][1]*s,k[j][0],k[j][1]*c],.16,gold);
  }
  beam([x,81.8,0],[x,87,0],.13,gold);
  beam([x-.9,84,0],[x+.9,84,0],.12,gold);
}

// The front faces the city, -Z. The halls over the tracks lie behind it.
export function amsterdamCentraal(m) {
  const {box,beam,face,detail,night}=m, gold=gilt(m), steel=0xd9dedf;
  wash(m,[dark,slate,0x8a8f91,0x9ea3a4],.55,0xffd9aa);
  const rows=[[1.4,4.6],[8,4.6],[14.6,3.2]],style={rows,trim:stone,lip:.32,size:.46,bay:4.4,cornice:stone,out:.5,shape:'round'};
  for(const s of sides) {
    block(m,s*48,0,48,23,-3,19,brick,{...style,only:[2]});
    mansard(m,s*48,0,48,23,19.4,5.4,slate,stone);
    // End pavilions with stepped gables.
    block(m,s*81.6,-1.6,19,27,-3,21,brick,{...style,rows:[[1.4,4.8],[8.4,5.2],[15.6,3.6]],only:[1,2,3]});
    saddle(m,s*81.6,-1.6,19,27,21.4,8,'z',slate,brick);
    const p=wall(s*81.6,-15.2,0,-1);
    for(let i=0;i<4;i++)panel(m,p,0,21+i*2.2,14.5-i*3.6,2.2,.2,i%2?stone:brick);
    if(detail)m.arch(...p(0,22,.35),angle(p),3.2,4.6,pane(m,p,0,22),stone);
    for(const k of sides)spire(m,s*81.6+k*9,-14.6,21.4,1.2,8,slate,6,gold);
  }
  // Long low wings beside the tracks.
  block(m,-150,7,109,15.6,-3,15,brick,{...style,rows:rows.slice(0,2),only:[2,3],shape:undefined});
  mansard(m,-150,7,109,15.6,15.4,5,slate,stone);
  block(m,124.5,8.6,57,12.4,-3,8.6,brick,{...style,rows:rows.slice(0,1),only:[1,2]});
  hip(m,124.5,8.6,57,12.4,9,3.6,slate,5.6);
  // Royal gateway between two towers.
  block(m,0,-2.4,32,25,-3,25,brick,{...style,rows:[],only:[]});
  saddle(m,0,-2.4,30,25,25.4,7.6,'z',slate,brick);
  const p=wall(0,-14.9,0,-1);
  for(let i=-1;i<=1;i++) {
    if(detail) {
      m.arch(...p(i*9.4,.1,.1),angle(p),6.4,8.4,dark,stone);
      m.arch(...p(i*9.4,11.4,.1),angle(p),6,9.6,pane(m,p,i*9.4,12),stone);
      for(const k of [-1,1])panel(m,p,i*9.4+k,11.4,.22,8.6,.2,stone);
    } else {panel(m,p,i*9.4,.1,6.4,7.4,.15,dark);panel(m,p,i*9.4,11.4,5,8.6,.15,pane(m,p,i*9.4,12));}
  }
  panel(m,p,0,22.4,28,2.4,.25,0xd0b98c);
  if(detail) {
    for(let i=-4;i<=4;i++)figure(m,...p(i*3,22.5,.4),2.2,stone);
    panel(m,p,0,26.4,7,4.4,.15,stone);
    panel(m,p,0,27,3.2,3.2,.3,0xb5413a);
    for(const s of sides)beam(p(s*15,25.3,.2),p(0,33.1,.2),.4,stone);
  }
  figure(m,0,32.8,-14,3,gold);
  for(const s of sides) {
    const x=s*19,z=-12;
    block(m,x,z,8.2,8.2,-3,30.6,brick,{...style,rows:[[1.4,5],[9,5.4],[17,4]],size:.34,bay:7});
    // Clock on the east tower, wind rose on the west tower.
    for(const [q] of walls(x,z,8.2,8.2)) {
      dial(m,q,25.8,2.5,night?glow(0xf2e6c4):0xefe6d2,gold,s<0?0x23272c:undefined);
      const at=(a,k,d)=>q(k*Math.sin(a),25.8+k*Math.cos(a),d),n=detail?16:8;
      for(let i=0;i<n;i++)m.face(0xa8463a,q(0,25.8,.27),at((i+1)*tau/n,1.2,.27),at(i*tau/n,1.2,.27));
      // Eight directions and one pointer instead of the hours.
      if(detail&&s>0)for(let i=0;i<8;i++){const a=i*tau/8;m.face(i===3?0x23272c:0xa8463a,at(a+tau/4,.24,.3),at(a-tau/4,.24,.3),at(a,i===3?2.3:i%2?1.7:2.1,.3));}
    }
    box(x,30.4,z,9.4,.9,9.4,stone);
    hip(m,x,z,8.6,8.6,31.3,11,slate,3.6);
    box(x,42.3,z,2.2,1.6,2.2,stone);
    spire(m,x,z,43.9,1.4,5,slate,4,gold);
    if(detail)for(const a of sides)for(const b of sides)spire(m,x+a*4.2,z+b*4.2,31.3,.7,4,slate,4,gold);
    if(detail)for(const [q] of walls(x,z,7.2,7.2))spire(m,...(([a,,b])=>[a,b])(q(0,0,-.4)),31.3,1.1,5,slate,4,gold);
  }
  // Two arched halls over the platforms and the glass bus station beyond.
  const glass=night?[glow(0xd9c89c),glow(0xb9ac8a)]:[0x91a7b0,0xa9bcc4],roof=[0x8a8f91,0x9ea3a4];
  function hall(x0,x1,z,r,foot,rise,clear) {
    const n=detail?10:6,k=detail?Math.round((x1-x0)/20):2;
    const at=(i,x)=>{const a=Math.PI*(i/n-.5);return [x,foot+rise*Math.cos(a),z+r*Math.sin(a)];};
    for(let j=0;j<k;j++)for(let i=0;i<n;i++) {
      const a=x0+(x1-x0)*j/k,b=x0+(x1-x0)*(j+1)/k,mid=Math.abs(i+.5-n/2)<n*(clear?.6:.2);
      face((mid?glass:roof)[j%2],at(i,b),at(i,a),at(i+1,a),at(i+1,b));
      if(detail&&j%2)beam(at(i,a),at(i+1,a),.2,steel);
    }
    for(const s of sides) {
      const x=s<0?x0:x1;
      for(let i=0;i<n;i++) {
        const a=at(i,x),b=at(i+1,x),c=[x,foot,z];
        face(clear?glass[0]:0x6d7f88,...(s>0?[c,a,b]:[c,b,a]));
        beam(a,b,.35,steel);
      }
      const q=wall((x0+x1)/2,z+s*r,0,s);
      panel(m,q,0,-3,x1-x0,foot+3,0,clear?0xb6bcbc:0x9a8a7c);
      if(detail)windows(m,q,{w:x1-x0-4,n:Math.round((x1-x0)/9),rows:[[1,foot-2.4]],size:.7,day:0x7f949d});
    }
  }
  hall(-153,154,37.3,22.2,8,15,false);
  hall(-141,215,97,18.9,8,13,false);
  hall(-148,214,142.7,24.2,8,13.4,true);
  box(0,-3,68.6,300,10,19.4,0x8f9496);
  if(detail) {
    // Red letters on the roof towards the IJ.
    for(let i=0;i<9;i++)for(let k=1;k<4;k++) {
      const at=(s,j)=>[33+(i-4)*13+s*4.3,8.2+13.4*Math.cos(j*Math.PI/10),142.8+24.2*Math.sin(j*Math.PI/10)];
      face(night?glow(0xe04a3c):0xc8372d,at(-1,k+1),at(1,k+1),at(1,k),at(-1,k));
    }
  }
}

// Gyeongbokgung in Seoul: the throne hall with its yard, the two inner gates,
// Gwanghwamun in front of them and the banquet hall in the pond. Sizes of the
// Cultural Heritage Administration, places from OpenStreetMap.
import { glow, panel, sides, wall } from './landmark-architecture.js';
import { brackets, doorway, doubleRoof, flight, storey, terrace, tiled, turned } from './landmark-eaves.js';
import { outwards } from './landmark-tower-kit.js';

const grey={tile:0x5b6062,seam:0x73797a,ridge:0xc6c4bc,trim:0x47806e,gable:0x9a4a38,under:0x3f7564,glowing:0xd9a060,lamp:0xf0c480};
const rooms={wall:0x86402f,post:0x93402f,doors:[0x4b7f6c,0x43735f],frieze:[0x3c7a68,0x9b4b3a,0x4a6f9a]};
const stone={stone:0xb7b2a6,floor:0xa49e92,rail:0xc6c1b5};
// The halls have gables. The three gates have hipped roofs, without any.
const box=(w,z0,z1)=>[[-w,z1],[w,z1],[w,z0],[-w,z0]];

// Roofed corridor along x: an open row of posts towards the yard.
function corridor(m,x,z,w,yard,deep=8) {
  const {detail,face,night}=m,h=3.6,n=Math.max(2,Math.round(w/(detail?6.5:26)));
  m.box(x,-4,z,w,4.8,deep+1,stone.stone);
  m.box(x,.8,z-yard*deep*.22,w,h,deep*.5,0xa2533f);
  for(const s of sides) {
    const p=wall(x,z,0,s),front=s===yard;
    if(front)for(let i=0;i<=n;i++)panel(m,p,(i/n-.5)*(w-.8),.8,.5,h,deep/2-.4,rooms.post);
    else for(let i=0;i<n;i++)panel(m,p,((i+.5)/n-.5)*w,1.8,w/n*.7,1.6,deep*.47+.1,night?glow(0xe2a867):0xb9ab94);
    panel(m,p,0,.8+h-.7,w,.8,deep/2-.3,rooms.frieze[0]);
    face(grey.tile,p(-w/2,h+.9,deep/2+1.3),p(w/2,h+.9,deep/2+1.3),p(w/2,h+3.6,0),p(-w/2,h+3.6,0));
    face(grey.under,p(w/2,h+.85,deep/2+1.3),p(-w/2,h+.85,deep/2+1.3),p(-w/2,h+.9,deep/4),p(w/2,h+.9,deep/4));
    const e=wall(x+s*w/2,z,s,0),t=deep/2+1.3;
    face(0x9a5a46,e(-t,h+.9),e(t,h+.9),e(0,h+3.6));
  }
  m.box(x,h+3.4,z,w,.6,.7,grey.ridge);
}
const range=(m,x,z,w,yard)=>turned(m,x,z,p=>corridor(p,0,0,w,yard));

export function gyeongbokgung(m) {
  const {detail}=m;
  // Throne hall, 30 by 21 metres and 22.5 high, on a terrace of two tiers.
  for(const [k,w,s] of [[0,27,29],[1,22,22]]) {
    const gates=[[0,s,4.2],[0,-s+5,3.2]];
    terrace(m,outwards(box(w,-s+5,s)),k?1.1:-5,(k+1)*1.36,stone,gates);
  }
  flight(m,0,8.4,32.4,.1,29,1.36,0xc9c4b8,0xb2ada1);flight(m,0,8.4,25.4,1.36,21.6,2.72,0xc9c4b8,0xb2ada1);
  doubleRoof(m,0,0,2.72,30,21,5,5,{h:6.68,low:3.7,neck:2,rise:9.6,over:3.9,knee:.52,ridge:.62,n:10,lift:1.7,ribs:24,colours:grey,rooms});
  // Corridors round the yard, and the gate in the south.
  for(const s of sides) {
    range(m,s*54,26,136,-s);
    corridor(m,s*33,90,48,-1);
    corridor(m,s*33,-37.5,48,1);
  }
  // The corridor closes the yard in the north, where Sajeongmun stands.
  corridor(m,0,-37.5,19,1);
  m.footing(()=>{
    terrace(m,outwards(box(12,83,97)),-5,1.5,stone,[[0,97,4],[0,83,4]]);
    flight(m,0,8,100,.1,96.6,1.5,0xc9c4b8,0xb2ada1);
    doubleRoof(m,0,90,1.5,19,10.5,3,2,{h:5.4,low:2.4,neck:1.5,rise:5.4,over:2.6,knee:1,ridge:.42,n:8,lift:1.3,ribs:14,colours:grey,rooms});
  },0,90);
  // Outer yard and its gate.
  m.footing(()=>{
    for(const s of sides) { range(m,s*54.5,136,72,-s);corridor(m,s*35,177,46,-1); }
    terrace(m,outwards(box(11.5,170,184)),-5,1.3,stone,[[0,184,4],[0,170,4]]);
    doubleRoof(m,0,177,1.3,18,10,3,2,{h:5,low:2.2,neck:1.4,rise:5,over:2.5,knee:1,ridge:.42,n:8,lift:1.2,ribs:14,colours:grey,rooms});
  },0,177);
  // Council hall behind the throne hall.
  m.footing(()=>{
    terrace(m,outwards([[-13.5,-50],[11.5,-50],[11.5,-66],[-13.5,-66]]),-5,1.4,stone,[[-1,-50,3]]);
    storey(m,-1,-58,19,11.5,1.4,5,5,3,{...rooms,deep:0});
    brackets(m,-1,-58,19,11.5,6.2,detail?1.5:1.7,rooms.frieze[0]);
    tiled(m,-1,-58,6.2,25,17.5,16,0,6.6,{...grey,n:detail?8:0,lift:1.4,ribs:16,knee:.5});
  },-1,-58);
  // Gyeonghoeru: 34.4 by 28.5 metres, on 48 granite posts in the pond.
  m.footing(()=>{
    const x=-95.8,z=-130;
    terrace(m,outwards([[x-19,z+19],[x+19,z+19],[x+19,z-19],[x-19,z-19]]),-6,1.2,stone,[[x+19,z,3]]);
    const [a,b]=detail?[7,5]:[3,2];
    for(let i=0;i<=a;i++)for(let j=0;j<=b;j++)m.box(x+(i/a-.5)*31.4,1.2,z+(j/b-.5)*25.5,detail?1:1.5,5,detail?1:1.5,0xb9b3a8,detail?.8:1.5,detail?.8:1.5);
    m.box(x,6,z,34.4,1,28.5,rooms.frieze[0]);
    m.face(0x5d5347,[x-17.2,6,z-14.25],[x+17.2,6,z-14.25],[x+17.2,6,z+14.25],[x-17.2,6,z+14.25]);
    storey(m,x,z,34,28,7,5.4,7,5,{...rooms,deep:3});
    brackets(m,x,z,34,28,12.2,detail?1.4:1.8,rooms.frieze[0]);
    tiled(m,x,z,12.2,42.4,36.5,26,0,10.2,{...grey,n:detail?10:0,lift:1.9,ribs:26,knee:.55});
  },-95.8,-130);
  // Gwanghwamun: a granite base with three arches under a gatehouse.
  m.footing(()=>{
    const x=-3,z=291,y=7.4;
    m.skin(outwards([[x-16.8,z+6.4],[x+16.8,z+6.4],[x+16.8,z-6.4],[x-16.8,z-6.4]]).map(([u,v])=>[u,-6,v]),outwards([[x-16.4,z+5.9],[x+16.4,z+5.9],[x+16.4,z-5.9],[x-16.4,z-5.9]]).map(([u,v])=>[u,y,v]),0xbcb7ac);
    for(const s of sides) {
      for(const u of [-9.5,0,9.5])doorway(m,wall(x+u,z,0,s),6.55,u?3.8:4.8,u?2.7:3.2,m.night?glow(0xc48a4e):0x3a332e,0xd2cdc2);
      panel(m,wall(x,z,0,s),0,y-.2,33,1.5,5.7,0xa79f94);
      panel(m,wall(x+s*16.2,z,s,0),0,y-.2,11.8,1.5,.1,0xa79f94);
    }
    doubleRoof(m,x,z,y+.2,23,9.5,3,2,{h:4,low:2,neck:1.7,rise:4.9,over:2.5,knee:1,ridge:.56,n:8,lift:1.3,ribs:16,colours:grey,rooms});
  },-3,291);
}

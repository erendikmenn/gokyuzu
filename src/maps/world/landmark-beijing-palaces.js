// The Forbidden City, Tiananmen and the Temple of Heaven in Beijing. Places
// and plans from OpenStreetMap, sizes as listed in docs/map/world-landmarks.md.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { doorway, doubleRoof, flight, moved, storey, terrace, tiled, turned } from './landmark-eaves.js';
import { edges, outwards } from './landmark-tower-kit.js';

const yellow={tile:0xc08a35,seam:0xd6a44a,ridge:0xc9963d,trim:0x4f6f5c,gable:0x9c3b2c,under:0x3f5f58,glowing:0xe0a45a,lamp:0xf2c07a};
const red={wall:0x8e3529,post:0x9f3a2b,doors:[0x7c3325,0x8a3b2a],frieze:[0x355f73,0x4d7f68,0x2f5a86]};
const marble={stone:0xc9c5b9,floor:0xa9a59b,rail:0xdedace}, wallRed=0x9b4234;

const box=(x0,x1,z0,z1)=>[[x0,z1],[x1,z1],[x1,z0],[x0,z0]];
const double=(m,x,z,y,w,d,nx,nz,o)=>doubleRoof(m,x,z,y,w,d,nx,nz,{colours:yellow,rooms:red,...o});

export function forbiddenCity(m) {
  const {detail}=m;
  // Three tiers of white marble carry the three great halls, 8.13 metres.
  const tiers=[[0,68,42,157,38],[1,62,37,150,30],[2,55,30,143,23]];
  for(const [k,w,s,n,t] of tiers) {
    const front=[76,67,59.7][k],narrow=34-k*.6;
    // Narrow between the first and the last hall, with a wide forecourt.
    terrace(m,outwards([[-w,s],[-narrow-9+k*4,s],[-narrow-9+k*4,front],[narrow+9-k*4,front],[narrow+9-k*4,s],[w,s],[w,-45+k*6],[t,-45+k*6],[t,-72-k*5],[w,-72-k*5],[w,-n],[-w,-n],[-w,-72-k*5],[-t,-72-k*5],[-t,-45+k*6],[-w,-45+k*6]]),k?k*2.71-1:-6,(k+1)*2.71,{...marble,high:1.2},[-front,n].flatMap(z=>[[-13,-z,3],[-2,-z,5],[9,-z,3]]));
  }
  for(const x of [-13,-2,9]) {
    const w=x===-2?9.6:5.6;
    flight(m,x,w,90,.2,57.6,8.13,0xd8d4c8,0xc2beb2);flight(m,x,w,-171,.2,-142.6,8.13,0xd8d4c8,0xc2beb2);
  }
  const top=8.13;
  // Hall of Supreme Harmony: 11 bays by 5, a hipped roof of the first rank.
  m.box(0,top-.5,0,66,1.4,40,marble.rail);
  double(m,0,0,top+.9,60,33.3,11,5,{h:7.6,low:3.9,neck:1.7,rise:10.9,knee:1,ridge:.56,n:12,lift:1.5,ribs:26});
  for(const s of sides)m.box(s*16.6,34.05,0,1.6,1,1.5,yellow.ridge,.7,.7);
  // Hall of Central Harmony: square, under a pyramid with a gilt ball.
  const c=-64.5;
  storey(m,0,c,24.2,24.2,top,7,5,5,{...red,deep:detail?2.4:0});
  tiled(m,0,c,top+6.8,29.4,29.4,1.6,1.6,9.6,{...yellow,n:detail?8:0,lift:1.2,ribs:14,crest:false});
  lathe(m,0,c,[[top+16,1.1],[top+17,1.3,0xd2a541],[top+17.8,.7,0xd2a541],[top+18.6,1.1,0xe0b550],[top+19.6,.1,0xe0b550]],detail?10:5);
  // Hall of Preserving Harmony: nine bays, hip and gable.
  m.box(0,top-.3,-123.5,50,.7,28,marble.rail);
  double(m,0,-123.5,top+.4,46.5,24.5,9,5,{h:6.4,low:3.1,neck:1.4,rise:8.6,n:10,ribs:20});
  // Side halls of the great court and the gate opposite.
  for(const s of sides) {
    const x=s*109;
    m.footing(()=>{
      m.box(x,-5,113,27,7.5,51,marble.stone);
      turned(m,x,113,p=>double(p,0,0,2.5,46,17,9,3,{h:5.4,low:2.6,neck:4.2,rise:7,knee:1,ridge:.6,n:6,ribs:0}));
    },x,113);
  }
  m.footing(()=>{
    terrace(m,outwards(box(-28,24,200,231)),-5,3.4,marble,[[-10,231,2],[-2,231,3],[6,231,2],[-2,200,3]]);
    for(const x of [-10,-2,6])flight(m,x,x===-2?6:4,241,0,230.6,3.4,0xd8d4c8,0xc2beb2);
    flight(m,-2,6,190,0,200.4,3.4,0xd8d4c8,0xc2beb2);
    m.box(-2,3.1,215.5,45,.5,22,marble.rail);
    double(m,-2,215.5,3.6,42,19,9,4,{h:6.2,low:3,neck:1.4,rise:8.4,n:8,ribs:18});
  },-2,215);
}
// Southern gate of the palace: a red wall in a U, 12 metres high, and five
// pavilions. Its origin is the main hall, which the height data has in its
// ground: sinkM brings the doors down to the squares in front and behind.
export function meridianGate(m) {
  const {detail,night}=m, y=12;
  const plan=outwards([[-63,-14],[63,-14],[63,94],[39,94],[39,14],[-39,14],[-39,94],[-63,94]]);
  prism(m,plan,-6,y,wallRed,0xa39d90);
  edges(plan,(p,w)=>{
    panel(m,p,0,0,w,1.6,.35,marble.rail);
    m.face(0xb4aea0,p(-w/2,y,.35),p(w/2,y,.35),p(w/2,y+1.5,.35),p(-w/2,y+1.5,.35));
    m.face(0xb4aea0,p(w/2,y,-.6),p(-w/2,y,-.6),p(-w/2,y+1.5,-.6),p(w/2,y+1.5,-.6));
    m.face(yellow.tile,p(-w/2,y+1.5,.5),p(w/2,y+1.5,.5),p(w/2,y+1.9,-.1),p(-w/2,y+1.9,-.1));
  });
  // Three square passages in the middle, on both sides of the wall.
  for(const s of sides)for(const x of [-13,0,13]) {
    const p=wall(x,s*14,0,s);
    panel(m,p,0,0,x?5:6.2,x?6.4:7.4,.45,night?glow(0xc98b4a):0x3a2420);
    panel(m,p,0,x?6.4:7.4,x?6.4:7.8,.7,.5,marble.rail);
  }
  m.box(0,y-.3,0,64,.9,25.6,marble.rail);
  double(m,0,0,y+.6,60,22,9,5,{h:6,low:3.2,neck:1.8,rise:12.1,knee:1,ridge:.56,n:10,lift:1.4,ribs:20});
  // Square pavilions at the elbows and at the ends of the arms, and the
  // galleries between them.
  for(const s of sides) {
    for(const z of [0,83])square(m,s*51,z,y,15.4,detail?6:0);
    m.box(s*51,y,41.5,9,5.4,66,0x8e3529);
    const p=wall(s*46.5,41.5,-s,0),q=wall(s*55.5,41.5,s,0);
    for(const f of [p,q]) { panel(m,f,0,y+4.2,66,1.2,.1,red.frieze[0]);if(detail)for(let i=0;i<13;i++)panel(m,f,(i-6)*5,y+.2,3.6,3.8,.1,night?glow(0xe2a050):red.doors[i%2]); }
    for(const k of sides)m.face(yellow.tile,...(k>0?[[s*51+6.4,y+5.2,74.5],[s*51+6.4,y+5.2,8.5],[s*51,y+9,8.5],[s*51,y+9,74.5]]:[[s*51-6.4,y+5.2,8.5],[s*51-6.4,y+5.2,74.5],[s*51,y+9,74.5],[s*51,y+9,8.5]]));
    m.box(s*51,y+8.7,41.5,.8,.8,66,yellow.seam);
  }
}
function square(m,x,z,y,w,n) {
  storey(m,x,z,w,w,y,5.2,5,5,{...red,deep:0});
  tiled(m,x,z,y+5,w+5,w+5,w-3,w-3,2.5,{...yellow,n,lift:.9,crest:false});
  m.box(x,y+6.8,z,w-3.4,2.6,w-3.4,red.frieze[0]);
  tiled(m,x,z,y+9.2,w+2.6,w+2.6,1.2,1.2,7,{...yellow,n,lift:1,crest:false});
  lathe(m,x,z,[[y+16,.7],[y+17,1,0xd8ad48],[y+18.4,.1,0xd8ad48]],m.detail?8:4);
}

// Gate of Heavenly Peace, 34.7 metres: a red wall with five passages under a
// hall of nine bays.
export function tiananmen(m) {
  const {detail,face,night}=m, y=14.6;
  // The wall leans in as it rises.
  const ring=(w,d,h)=>[[-w,h,d],[w,h,d],[w,h,-d],[-w,h,-d]];
  m.skin(ring(60,20.8,-6),ring(60,20.8,1.6),marble.stone,false);
  m.skin(ring(59.6,20.4,1.6),ring(58.4,19.2,y-1.6),wallRed);
  m.skin(ring(58.7,19.5,y-1.7),ring(58.7,19.5,y),0xc79a45,false);
  m.skin(ring(58.7,19.5,y),ring(57.9,18.7,y),0xb9b3a5);
  edges([[-58.4,19.2],[58.4,19.2],[58.4,-19.2],[-58.4,-19.2]],(p,w)=>{
    panel(m,p,0,y,w,1.4,0,marble.rail);face(marble.rail,p(w/2,y,-.4),p(-w/2,y,-.4),p(-w/2,y+1.4,-.4),p(w/2,y+1.4,-.4));
    face(marble.rail,p(-w/2,y+1.4),p(w/2,y+1.4),p(w/2,y+1.4,-.4),p(-w/2,y+1.4,-.4));
  });
  for(const s of sides)for(const x of [-24,-12,0,12,24]) {
    const w=x?4.4:5.3,h=x?5:6.2,p=wall(x,0,0,s),d=(v)=>20.45-1.2*(v-1.6)/11.4;
    doorway(m,p,20.95,w,h,night?glow(0xcf9350):0x33211d,0xc9a35e);
    if(s>0&&x===0) {
      // Framed picture over the middle passage, red boards on both sides.
      panel(m,p,0,9.4,2.7,3.5,d(9.4)+.45,0xb99a58);panel(m,p,0,9.6,2.3,3.1,d(9.4)+.55,0x8f9a99);
      for(const k of sides) {
        panel(m,p,k*24.5,9.6,32,2.8,d(9.6)+.45,0xa3281f);
        for(let i=0;i<9;i++)if(detail||i%2===0)panel(m,p,k*24.5+(i-4)*3.4,10,detail?2.2:3,2,d(9.6)+.6,night?glow(0xf2e3c4):0xe4dccb);
      }
    }
  }
  double(m,0,0,y+.3,57,24,9,5,{h:6.4,low:2.9,neck:1.3,rise:7,n:12,lift:1.3,ribs:24});
  if(detail)for(const i of [-4,-3,-2,-1,1,2,3,4])lathe(m,i*6.33,12.8,[[y+3,.5],[y+3.4,1.15,0xb5301f],[y+4.6,1.15,night?glow(0xf0502c):0xc43a26],[y+5,.5,0xc79a45]],8);
}

// Draw higher up.
const raised=(m,up)=>{
  const q=([x,y,z])=>[x,y+up,z];
  return {...m,face:(c,...p)=>m.face(c,...p.map(q)),skin:(a,b,c,cap)=>m.skin(a.map(q),b.map(q),c,cap),beam:(a,b,r,c)=>m.beam(q(a),q(b),r,c),
    box:(x,y,...r)=>m.box(x,y+up,...r),tower:(x,y,...r)=>m.tower(x,y+up,...r)};
};

// Hall of Prayer for Good Harvests: three round roofs of blue tiles on three
// round terraces, 38.2 metres. The height data has a part of the hall in its
// ground. sinkM takes that off the hall, but not off the lower buildings round
// the court, which stand on the ground at their own place.
export function templeOfHeaven(m,{sinkM=0}) {
  const {detail,face,night}=m, n=detail?48:18;
  const blue=0x2f4f7d,ribs=0x44689a,stone=marble;
  // Stairs lead up on the four sides, wider ones in the south and the north.
  const S=detail?48:16,W=detail?1:0;
  [[45.15,0,1.75],[39.65,1.75,3.5],[34.1,3.5,5.2]].forEach(([r,a,b],i)=>{
    const on=(j,q,y)=>{ const t=tau*(j-.5)/S;return [q*Math.sin(t),y,q*Math.cos(t)]; };
    const strip=(j,q,y,Q,Y,c)=>face(c,on(j,q,y),on(j+1,q,y),on(j+1,Q,Y),on(j,Q,Y));
    for(let j=0;j<S;j++) {
      const k=j%(S/2),stair=Math.min(k,S/2-k)<=W||detail&&k===S/4;
      strip(j,r,i?a-.3:-6,r,b,stone.stone);
      if(i<2)strip(j,r,b,r-5.8,b,stone.floor);else face(stone.floor,on(j,r,b),on(j+1,r,b),[0,b,0]);
      if(stair) {
        // Steps in front of the wall, with a cheek where the flight ends.
        const u=r+3.6,foot=a+.05,steps=detail?4:1;
        for(let s=0;s<steps;s++) {
          const q=u-3.6*s/steps,Q=u-3.6*(s+1)/steps,y=foot+(b-foot)*s/steps,Y=foot+(b-foot)*(s+1)/steps;
          if(!i&&!s)strip(j,q,-5.2,q,y,0xb9b5a9);
          if(steps===1) { strip(j,q,y,Q,Y,0xd4d0c4);continue; }
          strip(j,q,y-.1,q,Y,0xb9b5a9);strip(j,q,Y,Q,Y,0xd8d4c8);
        }
        for(const [e,s] of [[j,-1],[j+1,1]]) {
          const deep=i?foot-1:-5.2,c=[on(e,u,deep),on(e,r,deep),on(e,r,b),on(e,u,foot+(detail?.4:0))];
          if(s>0)face(0xb9b5a9,...c);else face(0xb9b5a9,c[1],c[0],c[3],c[2]);
        }
      } else {
        strip(j,r,b,r,b+1.1,stone.rail);strip(j,r,b+1.1,r-.35,b+1.1,stone.rail);strip(j,r-.35,b+1.1,r-.35,b,stone.rail);
        if(detail)m.beam(on(j+.5,r+.05,b),on(j+.5,r+.05,b+1.5),.16,stone.rail);
      }
    }
  });
  // Red drum with lattice doors behind twelve posts.
  const at=(r,y,j,k=n)=>[r*Math.sin(tau*j/k),y,r*Math.cos(tau*j/k)];
  const N=detail?24:12;
  lathe(m,0,0,[[5.2,11.4],[11.4,11.4,0x8e3529]],n,false);
  for(let j=0;j<N;j++) {
    const f=j+.12,g=j+.88;
    face(night?glow(0xf0b060):j%2?0x7c3325:0x8a4030,at(11.6,5.5,f,N),at(11.6,5.5,g,N),at(11.6,10,g,N),at(11.6,10,f,N));
  }
  for(let j=0;j<12;j++) { const p=at(12.1,5.2,j+.5,12);m.tower(...p,.55,6.2,.55,0x9f3a2b,detail?8:4); }
  const band=(y,Y,r)=>{
    lathe(m,0,0,[[y,r],[Y,r+.5,0x355f73]],n,false);
    if(detail)for(let j=0;j<24;j++)face(j%2?0x4d7f68:0xb58a45,at(r+.3,y+.35,j+.2,24),at(r+.3,y+.35,j+.8,24),at(r+.55,Y-.35,j+.8,24),at(r+.55,Y-.35,j+.2,24));
  };
  const roof=(y,Y,r,q,sag)=>{
    // Hollow slope with raised ribs, a dark soffit and a gilt edge.
    const steps=detail?4:2,R=t=>r+(q-r)*t,H=t=>y+(Y-y)*((1-sag)*t+sag*t*t);
    lathe(m,0,0,[[y+.4,r-3.6],[y-.5,r-.1,night?glow(0xd98a4c):0x3f5f58],[y,r,night?glow(0xf2c07a):0xb58a45],...Array.from({length:steps},(_,i)=>[H((i+1)/steps),R((i+1)/steps),blue])],n,false);
    if(detail)for(let j=0;j<n;j++)for(let i=0;i<steps;i++) {
      const a=i/steps,b=(i+1)/steps,e=.13;
      const o=(t,k)=>{ const p=at(R(t),H(t)+.09,j+.5);const g=tau*(j+.5)/n;return [p[0]*.996+k*e*Math.cos(g),p[1],p[2]*.996-k*e*Math.sin(g)]; };
      face(ribs,o(a,-1),o(a,1),o(b,1),o(b,-1));
    }
  };
  band(10.2,11.9,11.9);roof(12.1,15.6,15.4,10.4,.35);
  band(15.3,18.3,10.2);roof(18.4,21.9,13.2,8.3,.35);
  band(21.6,24.6,8.1);roof(24.7,34.4,11.2,1.1,.55);
  lathe(m,0,0,[[34.2,1.2],[34.8,1.4,0xd2a541],[35.4,.8,0xd2a541],[36,1.3,0xe0b550],[37,1.35,0xe0b550],[37.7,.7,0xe0b550],[38.2,.05,0xe0b550]],detail?14:6);
  // Side halls and the gate of the court, under the same blue tiles.
  const tiles={...yellow,tile:blue,seam:ribs,ridge:ribs};
  for(const [x,z,w,d,quarter] of [[-49.8,70.9,42,13.6,1],[55.8,70.2,42,13.6,1],[2.6,103.6,36,14,0],[-39.8,104.7,40,8,2],[39.1,102.2,29,5.6,2]])m.footing(()=>{
    const up=raised(m,sinkM);
    up.box(x,-5,z,quarter===1?d+3:w+3,quarter===2?5.4:6.4,quarter===1?w+3:d+3,stone.stone);
    // The gate of five bays has a hipped roof, the side halls of nine gables.
    // Low rooms stand on both sides of the gate.
    const hall=p=>{
      if(quarter===2) { storey(p,0,0,w,d,.4,3,9,2,{...red});tiled(p,0,0,3.2,w+3,d+3,w*.9,0,2.6,{...tiles,n:0,lift:0,ribs:0,knee:.5});return; }
      storey(p,0,0,w,d,1.4,4.6,quarter?9:5,3,{...red});tiled(p,0,0,5.8,w+5,d+5,(w+5)*(quarter?.72:.6),0,6.2,{...tiles,n:detail?8:0,lift:.9,ribs:18,knee:quarter?.5:1});
    };
    if(quarter===1)turned(up,x,z,hall);else moved(up,x,z,hall);
  },x,z);
}

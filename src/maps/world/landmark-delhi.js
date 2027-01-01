// Delhi: the Qutub Minar, the India Gate, the Lotus Temple, the Lahori Gate
// of the Red Fort and the President's house.
import { ShapeUtils, Vector2 } from 'three';
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { ledge } from './landmark-stonework.js';
import { edges, outwards } from './landmark-tower-kit.js';
import { ogive } from './landmark-ottoman.js';
import { chhatri, cream, marble, onion, portal, redstone, rust } from './landmark-mughal.js';

/** A wall from y to top with an arched opening of width w and height h. */
function spandrel(m,p,y,top,wide,w,h,d,col) {
  const r=w/2,n=m.detail?14:4,at=i=>{const a=Math.PI*(1-i/n);return [r*Math.cos(a),y+h-r+r*Math.sin(a)];};
  for(const s of sides)panel(m,p,s*(wide+w)/4,y,(wide-w)/2,top-y,d,col);
  for(let i=0;i<n;i++) {
    const [a,b]=at(i),[c,e]=at(i+1);
    m.face(col,p(a,b,d),p(c,e,d),p(c,top,d),p(a,top,d));
  }
}
/** Barrel vault between two wall planes, depth apart. */
function vault(m,p,y,w,h,depth,col) {
  const r=w/2,n=m.detail?14:4;
  let a=[-r,y];
  for(let i=0;i<=n;i++) {
    const t=Math.PI*(1-i/n),b=[r*Math.cos(t),y+h-r+r*Math.sin(t)];
    m.face(col,p(a[0],a[1],-depth),p(b[0],b[1],-depth),p(b[0],b[1]),p(a[0],a[1]));
    a=b;
  }
  m.face(col,p(r,y+h-r,-depth),p(r,y,-depth),p(r,y),p(r,y+h-r));
}

export function qutubMinar(m) {
  const {detail,face}=m;
  m.floodlight(0xffc98c,(code,x,y)=>.6-.002*y);
  const n=detail?24:12,red=[0xb5623f,0xa65537],pale=0xe2d3bb;
  // Flutes: turn about round and angular below, round above, then angular.
  const ring=(y,r,k)=>Array.from({length:n*2},(_,i)=>{
    const a=i*tau/(2*n),q=r*(i%2?1:k);
    return [q*Math.sin(a),y,q*Math.cos(a)];
  });
  const storeys=[[0,29,7.1,5.25,.925,red],[30.2,44.4,4.85,3.95,.93,red],[45.5,56.6,3.6,2.95,.93,red]];
  for(const [y,Y,r,R,k,tones] of storeys) {
    const rows=detail?6:2;
    for(let j=0;j<rows;j++) {
      const a=y+(Y-y)*j/rows,b=y+(Y-y)*(j+1)/rows,at=h=>r+(R-r)*(h-y)/(Y-y);
      m.skin(ring(a-(j||y?0:4),at(a),k),ring(b,at(b),k),tones[j%2],false);
      // Bands of Kufic lettering.
      if(detail&&j)lathe(m,0,0,[[a-.55,at(a)+.14],[a+.55,at(a)+.1,0xbf7650]],24,false);
    }
    // Balcony on stalactite brackets.
    lathe(m,0,0,[[Y-1.4,R],[Y,R+1.35,0x8f4a33],[Y,R+1.5,red[0]],[Y+1.2,R+1.5,red[0]],[Y+1.2,R-.5,red[1]]],detail?24:12);
  }
  // Firuz Shah rebuilt the top in marble with bands of sandstone.
  lathe(m,0,0,[[57.6,2.75],[59.4,2.62,pale],[59.4,2.66,red[0]],[60.3,2.6,red[0]],[62.6,2.45,pale],[63,3.5,pale],[63.9,3.5,pale],[63.9,2.2,pale],
    [66,2.05,pale],[67,2,red[0]],[69.2,1.8,pale],[70,1.76,red[0]],[70.7,1.62,pale],[71.6,1.62,red[1]]],detail?20:8);
  if(!detail)return;
  const p=wall(0,7,0,1);
  ogive(m,p,0,0,2.1,4.3,.25,0xd9c3a2);ogive(m,p,0,0,1.4,3.4,.3,0x2f2621);
  for(let i=0;i<12;i++) {
    const a=i*tau/12;
    m.beam([1.5*Math.sin(a),71.6,1.5*Math.cos(a)],[1.5*Math.sin(a),72.5,1.5*Math.cos(a)],.05,0x6e6a62);
  }
}

// Lutyens's memorial arch. The great opening looks east and west (X).
export function indiaGate(m) {
  const {detail,box,night}=m,stone=0xd8bd8f,pale=0xe0c9a0,shade=0xb8976b;
  m.floodlight(0xffd08a,(code,x,y)=>.66-.004*y);
  box(0,-6,0,22,6.8,31,0xb7604a,20,29.4);
  box(0,.8,0,18.6,2.6,28,pale);
  const w=9.1,h=22.9,top=26,q=wall(0,14,0,1);
  for(const s of sides) {
    const p=wall(s*9,0,s,0);
    spandrel(m,p,3.4,top,27.4,w,h-3.4,0,stone);
    if(detail) {
      for(const t of sides) {
        // Sunk panels with the wreaths and the names of the fallen.
        panel(m,p,t*9.3,5,5.4,13,.06,pale);panel(m,p,t*9.3,5.6,4.6,11.8,.1,stone);
      }
      panel(m,p,0,24.2,26,.5,.35,pale);
    }
  }
  vault(m,wall(9,0,1,0),3.4,w,h-3.4,18,shade);
  for(const s of sides) {
    // Lesser arches through the narrow sides.
    const p=wall(0,s*13.75,0,s);
    spandrel(m,p,3.4,top,18,5.8,13.4,0,stone);
    vault(m,p,3.4,5.8,13.4,4,shade);
    ogive(m,wall(0,s*9.75,0,s),0,3.4,5.8,14.4,0,0x6d553c);
    if(detail) {
      panel(m,p,0,17.6,6.4,.5,.3,pale);panel(m,p,0,18.8,4.4,4.6,.1,pale);
      panel(m,p,0,24.2,17.6,.5,.35,pale);
    }
  }
  box(0,top,0,19.6,1.4,29,pale,20.4,30);
  box(0,top+1.4,0,20.4,.6,30,pale);
  // Steps of the attic under a low dome with a sunken eye, for the flame that
  // was never lit. Half-round niches are cut into both ends of the third step.
  for(const [y,Y,x,z] of [[2,4.4,17.5,26.6],[4.4,7.6,16.4,24.4],[13.4,13.9,10,11.5]])box(0,top+y,0,x,Y-y,z,stone);
  const k=detail?10:4,niche=s=>Array.from({length:k+1},(_,i)=>{const a=(i/k-.5)*Math.PI;return [-s*4.4*Math.sin(a),s*(10.95-4.4*Math.cos(a))];});
  prism(m,outwards([[-7.3,-10.95],...niche(-1),[7.3,-10.95],[7.3,10.95],...niche(1),[-7.3,10.95]]),top+7.6,top+13.4,stone);
  if(detail)for(const s of sides) {
    const p=wall(s*7.3,0,s,0);
    panel(m,p,0,top+9.4,9,2,.06,shade);
    for(const t of sides)panel(m,p,t*6.6,top+9.4,2.2,2.4,.1,pale);
  }
  lathe(m,0,0,[[top+13.8,4.5],[top+14.7,4.5,stone],[top+15.4,3.6,pale],[top+15.9,2,pale],[top+16,1.3,pale],[top+15.7,1,night?glow(0xffb65a):shade]].filter((q,i)=>detail||i<5),detail?20:8);
}

// Fariborz Sahba's Bahá'í temple: twenty-seven petals in ranks of nine. An
// entrance leaf lies over each door. The outer and inner petals stand between
// the doors, and the tips of all three ranks are published heights.
export function lotusTemple(m) {
  const {detail,night,face}=m,white=0xf1f0ea,shade=0xd9dad6,floor=7.2;
  m.floodlight(0xeaf0ff,(code,x,y)=>.62-.004*Math.max(0,y));
  const phase=73.9*Math.PI/180,step=tau/9;
  /** A sheet of rows x cols faces with its lining a hand's breadth behind. */
  const sheet=(at,cols,rows,col,tip)=>{
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++) {
      const q=[at(i/cols,j/rows),at((i+1)/cols,j/rows),at((i+1)/cols,(j+1)/rows),at(i/cols,(j+1)/rows)];
      if(tip&&j===rows-1)q.splice(2,2,at(.5,1));
      face(col,...q);
      const [e,f]=[1,2].map(k=>q[k].map((c,n)=>c-q[0][n])),n=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]],l=.12/(Math.hypot(...n)||1);
      face(shade,...[q[0],...q.slice(1).toReversed()].map(p=>p.map((c,k)=>c-n[k]*l)));
    }
  };
  // A petal is a pointed shell. r: radius of its spine, h: height of its tip,
  // w: half its width, c: how far its edges fold back to the middle.
  const petal=(a,{r,h,w,c},cols,rows)=>{
    const u=Math.sin(a),v=Math.cos(a),at=(i,t)=>{
      const s=2*i-1,W=w(t),R=r(t)-c(t)*Math.abs(s)**1.5;
      return [R*u+W*s*v,floor+h*t,R*v-W*s*u];
    };
    sheet(at,cols,rows,white,true);
    // Edges thick enough to catch the light.
    if(detail)for(const i of [0,1])for(let j=0;j<rows-1;j++)m.beam(at(i,j/rows),at(i,(j+1)/rows),.16,shade);
  };
  const cols=detail?6:4,rows=detail?10:5,tan=Math.tan(step/2);
  // The podium: a white parapet over walls in its shade. Its corners reach out
  // between the pools, which the map draws.
  const ring=Array.from({length:18},(_,i)=>{const a=phase+i*step/2,r=i%2?32:36;return [r*Math.sin(a),r*Math.cos(a)];});
  prism(m,ring.map(([x,z])=>[x*.95,z*.95]),-5,floor-2.8,0x6b4a3e);
  prism(m,ring,floor-3,floor,0xe2dfd6,0xb98a74);
  outwards(ring).forEach(([x,z],i,r)=>{const [u,v]=r[(i+1)%18],y=floor-3,k=.94;face(0x8a8276,[x*k,y,z*k],[u*k,y,v*k],[u,y,v],[x,y,z]);});
  // Half the width of an outer petal: narrow at the foot, where two leaves
  // meet, and widest where it touches its neighbours over the doors.
  const outer=t=>t<.4?1.6+6.8*Math.sin(Math.PI*t/.8):8.4*(1-((t-.4)/.6)**1.7);
  const spine=t=>20.6+1.6*Math.sin(Math.PI*t)-17.8*t**2.5,fold=t=>1.9*(1-t);
  for(let i=0;i<9;i++) {
    const a=phase+i*step,b=a+step/2,u=Math.sin(a),v=Math.cos(a);
    // Entrance leaf: an arch from foot to foot whose crown leans out over the
    // door, folded back along its middle to the joint of two outer petals.
    sheet((k,t)=>{
      const s=2*k-1,q=Math.abs(s),W=(9.4+(8.2-9.4)*t)*s;
      const R=(29.4+5.2*(1-q**1.5))*(1-t)+(22.4+6.4*q)*t,y=7.8*(1-q**1.9)*(1-t)+9.2*(1-q**1.5)*t;
      return [R*u+W*v,floor+y,R*v-W*u];
    },detail?8:4,detail?3:1,white);
    petal(b,{r:t=>29.6+1.2*Math.sin(Math.PI*t)-12.6*t*t,h:22.5,w:outer,c:t=>5.2*(outer(t)/8.4)**1.5},cols,rows);
    // Inner petals close over the hall like a bud. Slits open near the top.
    petal(b,{r:spine,h:33.6,w:t=>.99*tan*(spine(t)-fold(t))*(t<.84?1:1-((t-.84)/.16)**1.4),c:fold},cols,rows);
    ogive(m,wall(24.5*u,24.5*v,u,v),0,floor,13,7,0,night?glow(0xffd596):0x3f4f55);
  }
  // Dark hall behind the doors and its glass roof, hidden between the tips.
  lathe(m,0,0,[[floor-.2,23.4],[floor+5.6,23.4,0x4a4d4c],[floor+5.6,18,0x4a4d4c],[22,12.5,night?glow(0xf5cf94):0x6d8088],[34.6,2.2,night?glow(0xf5cf94):0x6d8088]],detail?18:9);
}

// The Lahori Gate looks west (-X) down Chandni Chowk from behind the
// barbican that Aurangzeb added.
export function lahoriGate(m) {
  const {detail,box,night}=m;
  m.floodlight(0xffc48c,(code,x,y)=>.6-.005*Math.max(0,y));
  const crenel=(p,w,y)=>{
    if(!detail)return;
    const n=Math.round(w/2.1),s=w/n;
    for(let i=0;i<n;i++){const u=(i+.5)*s-w/2;panel(m,p,u,y,s*.6,1.7,-.3,redstone);panel(m,(k,h,d)=>p(-k,h,d),-u,y,s*.6,1.7,-.4,redstone);}
  };
  const range=(x,z,w,d,h)=>{
    box(x,-7,z,w,7+h,d,redstone);
    for(const [p,l] of [[wall(x,z+d/2,0,1),w],[wall(x,z-d/2,0,-1),w],[wall(x+w/2,z,1,0),d],[wall(x-w/2,z,-1,0),d]]) {
      crenel(p,l,h);
      if(detail)panel(m,p,0,h-2.2,l,.45,.12,cream);
    }
  };
  // Gatehouse between two octagonal towers.
  range(25.4,0,15,40,20.6);
  const front=wall(17.8,0,-1,0);
  portal(m,front,0,0,14.4,18.4,.12,redstone,{door:rust});
  for(const s of sides) {
    const z=s*16.3;
    lathe(m,18.6,z,[[-7,5.3],[22.4,5,redstone],[22.4,5.3,cream],[23.2,5.3,cream],[24.4,5.3,redstone]],8);
    if(detail)for(let i=3;i<8;i++) {
      const a=(i+.5)*tau/8,p=wall(18.6,z,Math.sin(a),Math.cos(a));
      for(const y of [1.4,9,15.6])ogive(m,p,0,y,2.2,5,4.9,y>9?(night?glow(0xe0a25a):0x4e342b):rust);
    }
    chhatri(m,18.6,24.4,z,3.5,3.4,redstone,redstone,{rise:3.2,tip:1.4});
    for(const y of [2,11])if(detail)portal(m,front,s*9.4,y,3.6,7.2,.1,redstone,{door:rust});
    const k=wall(32.9,0,1,0);
    if(detail)for(let j=0;j<3;j++)ogive(m,k,s*(6+j*5),2,3,7,.08,rust);
  }
  // Seven small marble domes in a row over the portal.
  box(19.2,20.6,0,3.6,1.2,16,redstone);
  for(let i=0;i<(detail?7:3);i++) {
    const z=(i-(detail?3:1))*(detail?2.15:4.6);
    if(detail)chhatri(m,19.2,21.8,z,.92,2.3,redstone,marble,{n:4,rise:1.25,tip:.6});
    else {box(19.2,21.8,z,2.4,2,2.4,redstone);onion(m,19.2,23.6,z,1.7,2,marble,{n:6,tip:.6});}
  }
  // Two slender minarets rise above the pavilions.
  for(const s of sides) {
    lathe(m,19.2,s*9.2,[[18,1.35],[32.6,1,redstone],[33,1.6,redstone],[33.8,1.6,redstone],[33.8,.7,redstone]],detail?8:5);
    chhatri(m,19.2,33.8,s*9.2,.85,1.5,redstone,marble,{rise:1.5,tip:1});
  }
  // The flag of the Republic on the rampart.
  m.beam([12.5,.6,0],[12.5,38,0],.17,0xe6e6e2);
  for(const [i,c] of [0xe08436,0xf2f0ea,0x2f7d43].entries())
    m.face(c,[12.5,36.4-i*1.4,0],[12.5,35-i*1.4,0],[12.9,34.8-i*1.4,6],[12.9,36.2-i*1.4,6]);
  box(-.6,-7,0,38,7.6,62,0x9c6a50);
  // Mouth of the Chhatta Chowk, the covered bazaar behind the gate.
  box(38,-7,0,11,17,48,redstone);
  // The barbican: a walled forecourt entered from the north.
  range(-21,0,3,66,10.5);
  range(-.6,32.4,37.8,3.2,10.5);
  range(-10.9,-32.4,17.4,3.2,10.5);range(14.6,-32.4,7.6,3.2,10.5);
  for(const s of sides)lathe(m,-21,s*32.8,[[-7,5.2],[11.3,4.9,redstone],[12.9,5.1,cream]],8);
  box(4.2,-7,-34,13.4,21.6,8,redstone);
  portal(m,wall(4.2,-38,0,-1),0,0,10.6,14.2,.1,redstone,{door:rust});
  if(detail)for(const s of sides)chhatri(m,4.2+s*5.4,14.6,-36,1.1,1.8,redstone,marble,{rise:1.4,tip:.7});
}

// Lutyens's palace. The forecourt and its colonnade lie to the east (+X).
export function rashtrapati(m) {
  const {detail,box,night}=m,sand=0xdcc49a,dark=0x9c4c38,pale=0xe8d8b8,copper=0x7c8078;
  const pane=night?glow(0xf3c47e):0x4a423c;
  m.floodlight(0xffdba8,(code,x,y)=>.5-.002*Math.max(0,y));
  const plan=[[-76.2,-96.5],[-14.6,-96.5],[-14.6,-101.5],[25.8,-101.5],[25.8,-96.8],[89.7,-96.8],[89.7,-73.6],[41.4,-73.6],[41.4,73.6],[81.2,73.6],[81.2,96.2],
    [22.6,96.2],[22.6,63.6],[29.4,63.6],[29.4,36.4],[-30.4,36.4],[-30.4,66.4],[-24,66.4],[-24,97.8],[-80.6,97.8],[-80.6,64.4],[-49,64.4],[-49,-60],[-76.2,-60]].map(([x,z])=>[x-2.5,z]);
  // Courts inside the walls: the northern one with its round end, and a
  // narrow one behind the dome. The southern court opens to the garden.
  const courts=[[[33.4,-37.6],[33.4,-67.2],[-22.5,-67.7],[-26,-63],[-29.2,-54],[-28.3,-47.5],[-25.4,-43.4],[-21.5,-38.4]],[[-23.5,16.3],[-23.5,-11.5],[-32.7,-11.5],[-32.7,16.3]]];
  // Walls are read anticlockwise around the palace and clockwise in a court.
  const rings=[outwards(plan),...courts.map(c=>outwards(c).toReversed())];
  for(const r of rings)for(const [y,top,col] of [[-6,5.2,dark],[5.2,18.4,sand]])edges(r,(p,w)=>panel(m,p,0,y,w,top-y,0,col));
  const corners=rings.flat(),[shape,...holes]=rings.map(r=>r.map(([x,z])=>new Vector2(x,z)));
  for(const t of ShapeUtils.triangulateShape(shape,holes)) {
    const [a,b,c]=t.map(i=>[corners[i][0],18.4,corners[i][1]]);
    if((b[0]-a[0])*(c[2]-a[2])>(b[2]-a[2])*(c[0]-a[0]))m.face(0xc9b48e,a,c,b);else m.face(0xc9b48e,a,b,c);
  }
  for(const c of courts)prism(m,c,-6,.9,0xa9a294);
  m.box(4,.9,-53,18,.6,5.4,pale);
  for(const r of rings)edges(r,(p,w)=>{
    if(w<9)return;
    const n=Math.round(w/(detail?5:15));
    // The chajja, a thin blade of stone, throws a line of shade all round.
    ledge(m,p,w,14.2,.5,.5,pale);
    if(detail)m.face(pale,p(-w/2,14.1,1.4),p(w/2,14.1,1.4),p(w/2,14.3,.02),p(-w/2,14.3,.02));
    for(let j=0;j<n;j++) {
      const s=(j+.5)*w/n-w/2,k=w/n;
      panel(m,p,s,6.6,k*.42,5.2,.08,pane);
      if(detail){panel(m,p,s,1,k*.36,2.6,.08,0x54332a);panel(m,p,s,15.4,k*.4,1.6,.08,pane);}
    }
  });
  // Portico of twelve columns before the Durbar Hall.
  const X=12.5,Z=8.2,n=detail?36:14;
  box(41.9,-6,Z,8,11.2,62,dark);
  box(41.9,14.6,Z,8.6,4.4,62,sand);
  for(let i=0;i<(detail?12:6);i++) {
    const z=Z+(i-(detail?5.5:2.5))*(detail?5.1:11.2);
    m.tower(44.7,5.2,z,.95,9.4,.82,pale,detail?10:5);
  }
  if(detail)panel(m,wall(39,Z,1,0),0,5.4,58,9,.1,0x6c5744);
  // Rooftop kiosks and the great dome, whose railing recalls Sanchi.
  for(const [x,z] of [[30,87.7],[69.8,87.7],[79.1,-85.8],[-32.4,88.3],[-76.6,89.1],[-73.4,-84.6],[32.2,Z+20.8],[32.2,Z-20.8]])
    chhatri(m,x,18.4,z,2.4,3,sand,sand,{rise:1.9,tip:1});
  box(X,18.4,Z,33,7,33,sand);
  if(detail)box(X,24.6,Z,34,.6,34,pale);
  for(const s of sides)for(const t of sides)lathe(m,X+s*9.6,Z+t*9.6,[[25.4,2.7],[33.4,2.5,sand],[33.8,2.9,pale],[36.6,2.2,sand],[39,.6,sand]],8);
  // A band of red stone behind columns, a chajja, the pale drum and the
  // shallow copper cap.
  lathe(m,X,Z,[[25.4,12.4],[30.6,12.4,sand],[30.6,12.8,pale],[31.3,12.8,pale],[31.3,12,dark],[38,12,dark],[38,13.6,pale],[38.6,13.6,pale],[38.6,11.8,sand],[45,11.7,sand],[45,10.2,pale],[46.8,10,pale],
    [46.8,9.5,copper],[49.4,9,copper],[51.8,7.3,copper],[53.5,4.8,copper],[54.3,2.6,copper],[54.3,2.2,pale],[55,2.2,pale]],n);
  if(detail)for(let i=0;i<36;i++) {
    const a=(i+.5)*tau/36,p=wall(X,Z,Math.sin(a),Math.cos(a));
    panel(m,p,0,42.3,1.1,1.5,11.76,i%2?pale:0xb39c74);
    if(i%3)panel(m,p,0,32.4,1.2,4.6,12,pane);
  }
  m.beam([X,54.8,Z],[X,64,Z],.13,0xe6e6e2);
  for(const [i,c] of [0xe08436,0xf2f0ea,0x2f7d43].entries())
    m.face(c,[X,63.4-i,Z],[X,62.4-i,Z],[X+4.4,62.2-i,Z+.4],[X+4.4,63.2-i,Z+.4]);
}

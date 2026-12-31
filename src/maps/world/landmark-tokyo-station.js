// Marunouchi side of Tokyo Station, 1914: red brick, white stone bands and
// slate. Outline from OpenStreetMap, heights from the railway and the builder.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';
import { edges, outwards } from './landmark-tower-kit.js';

const brick=0x8a5142, stone=0xd6cfc2, slate=0x3f464c, copper=0x7b5b45, granite=0xb0aba1, pane=0x3e4a52;
// From afar brick, window frames and bands run together.
const faded=0x9a7065, brickOf=m=>m.detail?brick:faded;
const at=(ring,y)=>ring.map(([x,z])=>[x,y,z]);
const octagon=(x,z,r)=>outwards(Array.from({length:8},(_,i)=>[x+r*Math.sin(tau*(i+.5)/8),z+r*Math.cos(tau*(i+.5)/8)]));

// Three storeys of windows between stone bands.
function brickwork(m,p,w,top,seed) {
  const {detail,night}=m,floor=(top-1.6)/3;
  if(w<(detail?2.5:8))return;
  panel(m,p,0,-1,w,2.4,.18,granite);
  for(const j of detail?[1,2,3]:[2,3])panel(m,p,0,1.6+j*floor-.6,w,j===3?.9:.45,.24,stone);
  if(detail)for(const y of [3.6,8.6,13.6])panel(m,p,0,y,w,.24,.1,stone);
  const n=Math.max(1,Math.round(w/(detail?3.5:14)));
  for(let j=0;j<3;j++)for(let i=0;i<n;i++) {
    const u=w*((i+.5)/n-.5),y=1.6+j*floor+.9,h=floor-2,b=detail?1.35:w/n*.5;
    if(detail)panel(m,p,u,y-.25,b+.75,h+.6,.2,stone);
    panel(m,p,u,y,b,h,.28,night&&(i*3+j*5+seed)%7<5?glow((i+j)%3?0xf2cb86:0xf7deae):pane);
  }
}
const hip=(m,ring,y,rise,inset)=>{
  const c=ring.reduce((s,p)=>[s[0]+p[0]/ring.length,s[1]+p[1]/ring.length],[0,0]);
  m.skin(at(ring,y),at(ring.map(p=>{ const d=Math.hypot(p[0]-c[0],p[1]-c[1]); return [p[0]+(c[0]-p[0])*inset/d,p[1]+(c[1]-p[1])*inset/d]; }),y+rise),slate);
};
// Arched gable with a clock or a round window, closed behind by a barrel of slate.
function gable(m,p,y,r,clock=true) {
  const {detail,face,night}=m,n=detail?10:4;
  const arc=(k,R,d)=>p(R*Math.cos(Math.PI*k/n),y+1.6+R*Math.sin(Math.PI*k/n),d);
  panel(m,p,0,y-1.6,r*2,3.2,1.3,brickOf(m));
  for(const k of sides)face(brickOf(m),...(k>0?[p(r,y-1.6,1.3),p(r,y-1.6,-6),p(r,y+1.6,-6),p(r,y+1.6,1.3)]:[p(-r,y-1.6,-6),p(-r,y-1.6,1.3),p(-r,y+1.6,1.3),p(-r,y+1.6,-6)]));
  for(let k=0;k<n;k++) {
    face(brickOf(m),p(0,y+1.6,1.3),arc(k,r-1,1.3),arc(k+1,r-1,1.3));
    face(stone,arc(k,r-1,1.4),arc(k,r,1.4),arc(k+1,r,1.4),arc(k+1,r-1,1.4));
    face(slate,arc(k,r,1.4),arc(k,r,-6),arc(k+1,r,-6),arc(k+1,r,1.4));
  }
  if(!clock) {
    const o=(k,R,d)=>p(R*Math.cos(tau*k/8),y+2.6+R*Math.sin(tau*k/8),d);
    for(let k=0;k<8;k++) { face(stone,p(0,y+2.6,1.4),o(k,1.7,1.4),o(k+1,1.7,1.4));face(pane,p(0,y+2.6,1.5),o(k,1.2,1.5),o(k+1,1.2,1.5)); }
  } else if(detail)dial(m,(u,v,d=0)=>p(u,v,d+1.3),y+2.9,1.35,night?glow(0xf6e6c2):0xf1ede2,stone,0x2b2b2b);
  else panel(m,p,0,y+1.6,2.4,2.4,1.5,night?glow(0xf6e6c2):0xf1ede2);
  if(detail)panel(m,p,0,y-1.2,6.5,1.7,1.45,stone);
}
// Octagonal hall: a slate dome, an arched gable with a clock on the main
// sides, and a turret at each corner between.
function rotunda(m,x,z) {
  const {detail,face,night}=m,E=18.6;
  const ring=octagon(x,z,20.1);
  prism(m,ring,-5,E,brickOf(m),slate);
  edges(ring,(p,w,i)=>brickwork(m,p,w,E,i));
  m.skin(at(ring,E),at(octagon(x,z,12),E+4.2),slate,false);
  const drum=octagon(x,z,11.4);
  m.skin(at(drum,E+3.4),at(drum,26.4),brickOf(m),false);
  edges(drum,(p,w)=>{
    panel(m,p,0,25.6,w,.8,.3,stone);
    for(const k of detail?[-.3,0,.3]:[0])panel(m,p,k*w,22.9,detail?1.5:w*.7,2.4,.15,night?glow(0xf2cb86):pane);
  });
  // Dome up to 37.6 metres and a finial up to 46.1.
  const curve=[[26.4,12],[28.6,11.5],[31.4,10],[33.8,7.5],[35.4,4]];
  for(let i=1;i<curve.length;i++)if(detail||i%2===0)
    m.skin(at(octagon(x,z,curve[i-(detail?1:2)][1]),curve[i-(detail?1:2)][0]),at(octagon(x,z,curve[i][1]),curve[i][0]),slate,i===curve.length-1);
  lathe(m,x,z,[[35.2,2.6],[36.3,2.6,copper],[37.6,1.2,copper],[39.5,.55,copper],[46.1,.08,copper]],detail?8:5);
  for(let i=0;i<8;i++) {
    const a=tau*i/8,s=Math.sin(a),c=Math.cos(a);
    if(i%2===0) {
      gable(m,wall(x+s*17.6,z+c*17.6,s,c),E,5.6);
      if(detail) {
        const q=wall(x+s*10.6,z+c*10.6,s,c);
        lathe(m,...q(0,0).filter((_,v)=>v!==1),[[28.2,1.3],[30,1.3,stone],[31,.2,copper]],8);panel(m,q,0,28.7,1.1,1.1,1.35,night?glow(0xf2cb86):pane);
      }
    }
    // Pale turrets at the corners of the gables to the square and the tracks.
    if(i%4===2)for(const k of sides)lathe(m,x+s*18.9,z+k*7,[[6.2,.3],[7.6,1.6,stone],[E+2,1.6,0xc9c0b1],[E+2.4,2.1,stone],[E+3,2,stone],[E+4.6,1.5,copper],[E+5.6,.4,copper],[E+8.4,.05,copper]],detail?8:4);
  }
  // Glass canopy above the entrance on the square.
  m.box(x-19.6,5,z,4.4,.4,17,night?glow(0xf0cf95):0x7d948f);
}
function turret(m,x,z,w,E,h) {
  m.box(x,-5,z,w,E+5,w,brickOf(m));
  for(const s of sides) {
    brickwork(m,wall(x+s*w/2,z,s,0),w,E,3);
    if(m.detail)brickwork(m,wall(x,z+s*w/2,0,s),w,E,4);
  }
  m.box(x,E,z,w+.8,.7,w+.8,stone);
  m.box(x,E+.7,z,w+.4,h,w+.4,slate,1.2,1.2);
  m.beam([x,E+h+.5,z],[x,E+h+3.4,z],.16,copper);
}
// Eight-sided tower under a slate cap where the long front ends.
function cap(m,x,z) {
  const ring=octagon(x,z,5.2),E=18.4;
  prism(m,ring,-5,E,brickOf(m),slate);
  edges(ring,(p,w,i)=>brickwork(m,p,w,E,i));
  m.skin(at(octagon(x,z,5.7),E),at(octagon(x,z,5.7),E+.7),stone);
  lathe(m,x,z,[[E+.7,5.3],[E+3.2,4.8,slate],[E+5.2,3.2,slate],[E+6.2,1.2,slate],[E+7,.5,copper],[E+9.4,.05,copper]],8);
}
export function tokyoStation(m) {
  const {detail,box}=m,E=16.7;
  const body=[[-20,118.3],[-19.4,123.8],[-13.9,130.2],[13.1,156.8],[27.1,142.9],[11.6,125.8],[1.5,115.2],[1.2,-147.9],[-20.1,-147.9]];
  prism(m,body,-5,E,brickOf(m),slate);
  edges(outwards(body),(p,w,i)=>brickwork(m,p,w,E,i));
  // Steep slate roofs with a flat top, broken by the two halls.
  for(const [a,b] of [[-147.9,-128],[-96,70],[101,118]])
    box(-9.45,E,(a+b)/2,21.9,5.2,b-a,slate,13,b-a-(b<0||a>100?5:0));
  hip(m,outwards([[-19.6,118.3],[-13.9,130.2],[13.1,156.8],[27.1,142.9],[11.6,125.8],[1.5,117]]),E,5,6);
  // Dormers and chimneys along both slopes.
  if(detail)for(let z=-88;z<66;z+=11) {
    if(z===-33)continue;
    for(const s of sides) {
      const x=-9.45+s*9.1;
      box(x,E+.3,z,2.6,2.5,2.2,stone);box(x,E+2.8,z,3,1,2.6,copper,3,.2);
      panel(m,wall(x+s*1.3,z,s,0),0,E+.8,1.2,1.6,.06,m.night?glow(0xf2cb86):pane);
    }
    if(Math.round(z)%2===0)box(-9.45,E+5,z+5.5,1.6,2.8,1,brickOf(m));
  }
  rotunda(m,-9.3,86);rotunda(m,-9.6,-112.3);
  // Middle of the front: the emperor's entrance between two pavilions.
  for(const z of [32,-58.5])turret(m,-17.4,z,10.2,19,8.6);
  for(const z of [1.2,-27.8]) {
    // Side bays with a flat pale top and a small dome.
    box(-17.6,-5,z,7.4,24.4,7.4,brickOf(m));box(-17.6,19.4,z,8.2,1.6,8.2,stone);
    brickwork(m,wall(-21.3,z,-1,0),7.4,19.4,3);
    for(const k of sides)if(detail)brickwork(m,wall(-17.6,z+k*3.7,0,k),7.4,19.4,4);
    lathe(m,-17.6,z,[[21,1.9],[22.3,1.6,copper],[23.3,.8,copper],[25,.05,copper]],detail?8:5);
  }
  box(-18,-5,-13.3,8.6,24,21.6,brickOf(m));box(-18,19,-13.3,9.2,.7,21.6,stone);box(-12,19.7,-13.3,20,9.6,22,slate,5,12);
  gable(m,wall(-21.1,-13.3,-1,0),20.6,4.7,false);
  brickwork(m,wall(-22.3,-13.3,-1,0),21.6,19,1);
  // Porch of the emperor's entrance: a stone front with three doors.
  box(-24.4,-3,-13.3,5,8.2,10,stone);box(-24.4,5.2,-13.3,5.8,.6,10.8,0xbdb5a7);
  for(const u of [-3.1,0,3.1])panel(m,wall(-26.9,-13.3,-1,0),u,0,2.1,4.2,.08,m.night?glow(0xf2cb86):0x51402f);
  cap(m,-17.4,-145.2);cap(m,-15.5,123);
  // Block towards the platforms.
  box(14.4,-5,-13.3,22.1,27,27,brickOf(m));box(14.4,22,-13.3,22.6,.7,27.5,stone);
  brickwork(m,wall(25.45,-13.3,1,0),27,21,2);
  for(const s of sides)brickwork(m,wall(14.4,-13.3+s*13.5,0,s),22,21,2);
}

// The Prophet's Mosque in Medina: its ten minarets, the Green Dome, the sliding
// domes over the prayer hall and the rows of umbrellas next to the walls. The
// origin is the middle of the survey of the hall, -Z is geographic north.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { deck, mosqueHall, nabawiHall } from './landmark-mosque-halls.js';

const stone=0xddd3c3, pale=0xeee8dc, shade=0xb5aa99, dark=0x5d564d, gold=0xc9a14a, green=0x4a9068, silver=0xb4bbbf, fabric=0xf0ebdf;
const roof=14;
// Six of the great extension, two at the north of the old hall, two at its
// south: next to the Gate of Salam in the west and next to the Green Dome.
const tall=[[-187.4,35.5],[-186.3,-159.1],[-26.7,-171.3],[38.1,-170.3],[199.1,-160.5],[199.1,37.4]];
// The last number is the height up to the crescent.
const low=[[-40.3,-68.7,72],[48.7,-68.7,72],[-34.6,98.5,47.5],[45.2,97.4,60]];

function crescent(m,x,y,z,r) {
  for(let i=0;i<5;i++) {
    const at=(j,q)=>[x+q*Math.cos(2.2+j*.95),y+q*Math.sin(2.2+j*.95),z];
    m.face(gold,at(i,r*.62),at(i+1,r*.62),at(i+1,r),at(i,r));
  }
}

// A square base, an octagon and a round shaft, each under its own balcony.
function great(m,x,z) {
  const {detail,box}=m, lamp=m.night?glow(0xf0dba8):pale;
  box(x,-14,z,7.4,41,7.4,stone);
  box(x,27,z,7.4,3,7.4,shade,11,11);
  box(x,30,z,11,1.6,11,pale);
  const s=[[31.6,3.5],[36,3.5,lamp],[52,3.5,stone],[55.4,5.4,shade],[57,5.4,pale],[57.1,2.7],[61,2.7,lamp],[76,2.7,stone],[79,4.4,shade],[80.4,4.4,pale],
    [80.5,2],[86,2,lamp],[88,2.7,shade],[89,2.7,pale],[89.1,1.6],[92,2,pale],[97.6,.12,pale]];
  lathe(m,x,z,detail?s:[0,2,4,5,7,8,10,14,16].map(i=>s[i]),detail?8:4,false);
  m.tower(x,97,z,.34,6.8,.06,gold,detail?6:3);
  if(!detail)return;
  crescent(m,x,103.1,z,.85);
  for(let i=0;i<4;i++) {
    const a=tau*i/4,p=wall(x,z,Math.sin(a),Math.cos(a));
    for(const y of [15,20.5])panel(m,p,0,y,1.5,3.6,3.75,dark);
    for(const y of [41,47])panel(m,p,0,y,.9,3,3.55,dark);
    // Two-coloured courses of the wall below the first balcony.
    panel(m,p,0,24.6,7.4,1,3.76,shade);
  }
}

function lesser(m,x,z,height) {
  const k=height/70, north=height>70, lamp=m.night?glow(0xf0dba8):pale;
  if(north)m.box(x,-14,z,5.4,14+24*k,5.4,stone);
  const s=[[north?24:-14,2.6],[29,2.6,stone],[31.4,3.9,shade],[32.8,3.9,pale],[32.9,2.2],[46,2.2,stone],[48.2,3.4,shade],[49.4,3.4,pale],[49.5,1.6],[56,1.6,lamp],[58,2.1,pale],[65.6,.1,north?pale:silver]].map(([y,...q])=>[y>0?y*k:y,...q]);
  lathe(m,x,z,m.detail?s:[0,1,3,5,7,9,11].map(i=>s[i]),m.detail?8:5,false);
  m.tower(x,65.6*k-.6,z,.28,height-65.6*k+.6-(m.detail?.49:0),.05,gold,m.detail?6:3);
  if(m.detail)crescent(m,x,height-.49,z,.6);
}

function dome(m,x,z,sections,n) {
  lathe(m,x,z,sections,n,false);
  const y=sections.at(-1)[0];
  m.tower(x,y-.2,z,.24,3,.05,gold,m.detail?5:3);
}

// Umbrellas 25.5 metres square with their corners raised.
function umbrella(m,x,z,cloth) {
  const h=12.6,r=11.6,c=[[-r,r],[r,r],[r,-r],[-r,-r]].map(([a,b])=>[x+a,h+2.1,z+b]);
  if(!m.detail)return m.face(cloth,...c);
  for(let i=0;i<4;i++)m.face(i%2?cloth:pale,c[i],c[(i+1)%4],[x,h-.9,z]);
  for(let i=0;i<3;i++) {
    const a=tau*i/3,b=a+tau/3,q=(t,y)=>[x+.55*Math.sin(t),y,z+.55*Math.cos(t)];
    // The square falls by up to two metres within one group.
    m.face(stone,q(a,-3),q(b,-3),q(b,h),q(a,h));
  }
}

export function masjidAnNabawi(m) {
  const {detail,box}=m;
  m.floodlight(0xffedcc,(code,x,y)=>code===green?.3:code===fabric?.34:code===deck?.26:.62*Math.max(.35,1-Math.max(0,y)/160));
  // The walls, the roof and what stands on it share the ground of the hall.
  mosqueHall(m,nabawiHall[0]);
  m.footing(()=>{
    // The sliding domes in their three fields.
    for(const [cx,cz,nz] of [[-122,-62,4],[131,-62,4],[4.5,-143,1]])for(let i=0;i<3;i++)for(let j=0;j<nz;j++) {
      const x=cx+(i-1)*36,z=cz+(j-(nz-1)/2)*40;
      if(detail)box(x,roof-2,z,20,2.6,20,pale,19,19);
      dome(m,x,z,detail?[[roof-1,8.4],[roof+1.6,8.4,pale],[roof+4.2,7.7,stone],[roof+6.6,5.5,pale],[roof+8,2.6,stone],[roof+8.5,.05,pale]]:
        [[roof-1,8.4],[roof+5,7,pale],[roof+8.5,.05,stone]],detail?12:5);
    }
    // Grey cupolas over the old hall.
    if(detail)for(let i=0;i<7;i++)for(let j=0;j<3;j++) {
      const x=-34+i*9,z=66+j*11;
      if(x>18&&z>68)continue;
      lathe(m,x,z,[[roof-2,3.4],[roof+1.4,3.3,stone],[roof+3,2.4,silver],[roof+3.9,.05,silver]],8,false);
    }
    // The silver dome of the old hall, and the Green Dome over the
    // chamber in the south-eastern corner.
    const n=detail?18:10;
    dome(m,12.9,92.5,[[4,4.9],[16.4,4.9,stone],[17,5.1,pale],[19.2,4.7,silver],[21.6,3.2,silver],[23.1,.05,silver]],n);
    box(34.9,-6,81.6,18,17,18,stone);
    dome(m,34.9,81.6,[[11,7.4],[18.4,7.4,m.night?0x5fa57c:green],[19,7.9,green],[21.4,7.7,green],[24.2,6.4,green],[26.5,3.9,green],[27.9,.05,green]],n);
    if(detail)for(let i=0;i<8;i++) {
      const a=tau*(i+.5)/8;
      panel(m,wall(34.9,81.6,Math.sin(a),Math.cos(a)),0,13.2,1.3,3,7.42,m.night?glow(0xf0d596):dark);
    }
  },...nabawiHall[0].at);
  for(const [x,z] of tall)great(m,x,z);
  for(const [x,z,h] of low)lesser(m,x,z,h);
  // Every group of umbrellas stands on the level of its own part of the square.
  for(const s of sides)for(let j=0;j<5;j++)m.footing(()=>{
    for(let i=0;i<3;i++)for(let k=0;k<2;k++)umbrella(m,7.5+s*(232+i*25.5),-160+(j*2+k)*25.5,fabric);
  },7.5+s*257,-147+j*51);
  for(let j=0;j<8;j++)m.footing(()=>{
    for(let i=0;i<3;i++)for(let k=0;k<2;k++)umbrella(m,-184+(j*2+k)*25.5,-209-i*25.5,fabric);
  },-171+j*51,-234);
  for(const x of [-150,-99,112,163])m.footing(()=>{
    for(let i=0;i<3;i++)for(let k=0;k<2;k++)umbrella(m,x+(k-.5)*25.5,83+i*25.5,fabric);
  },x,108);
}

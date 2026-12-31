// The Pantheon in Rome. -Z is the portico on Piazza della Rotonda, and the
// oculus is the survey origin. 43.3 m inside both ways, 16 granite columns.
import { gable, glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const brick=0xb58d6b, deep=0x8f6b50, stone=0xd8cbb4, pale=0xe8dfcc, granite=0x9c928a;
const lead=0xa7a8a2, steps=0xb3a68f, recess=0x352d27, bronze=0x4c5b4c, tile=0xa98567;
const radius=27.7;

function rotunda(m) {
  const {detail}=m, n=detail?48:24;
  // Three brick zones, seven stepped rings and the shallow leaded crown. The
  // open eye is a real shaft down into the unlit hall.
  const rings=[[-8,radius],[0,radius,brick],[0,28.3,stone],[1.2,28.3,stone],[1.2,radius,stone],
    [11.9,radius,brick],[12.3,28.5,pale],[13,28.5,pale],[13.1,radius,stone],
    [21.2,radius,brick],[21.6,28.5,pale],[22.3,28.5,pale],[22.4,radius,stone],
    [28.6,radius,brick],[29,29.1,pale],[29.8,29.1,pale],[29.9,24.7,lead]];
  const far=[[-8,radius],[21.6,radius,brick],[22.3,28.4,pale],[22.4,radius,stone],
    [28.6,radius,brick],[29.8,29.1,pale],[29.9,24.7,lead]];
  const crown=[];
  for(let j=0;j<7;j++) {
    const r=24.7-j*1.12,y=29.9+j*.92;
    crown.push([y+.92,r,steps],[y+.92,r-1.12,j%2?lead:steps]);
  }
  const rows=detail?5:2, shell=r=>36.34+7.1*(1-Math.max(0,(r-4.9)/11.96)**1.7);
  for(let j=1;j<=rows;j++) {
    const r=16.86-(16.86-4.9)*j/rows;
    crown.push([shell(r),r,lead]);
  }
  crown.push([43.9,4.9,pale],[43.9,4.4,pale],[31,4.4,recess],[30.9,4.3,m.night?glow(0x7a5429):recess]);
  lathe(m,0,0,(detail?rings:far).concat(crown),n);
  if(!detail)return;
  // Relieving arches show in the brickwork of both upper zones.
  for(let i=0;i<24;i++) {
    const a=(i+.5)*tau/24, x=Math.sin(a),z=Math.cos(a);
    if(z<-.62)continue;
    const r=radius*Math.cos(Math.PI/48)+.12,p=wall(x*r,z*r,x,z);
    for(const [y,w,h] of [[14.2,4.6,5.9],[23,4.2,5]]) {
      m.arch(...p(0,y),a,w,h,i%2?deep:brick,deep);
      if(i%2)panel(m,p,0,y+.7,1,2,.12,recess);
    }
    if(i%3===0)panel(m,p,0,4.4,1.1,2.6,.12,recess);
  }
  // Eight leaded stairs climb the dome from the cornice to the eye.
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,s=Math.sin(a),c=Math.cos(a);
    for(let j=0;j<rows;j++) {
      const [r,R]=[j,j+1].map(k=>16.86-11.96*k/rows);
      m.beam([r*s,shell(r)+.1,r*c],[R*s,shell(R)+.1,R*c],.2,stone);
    }
  }
}

function column(m,x,z) {
  lathe(m,x,z,m.detail?[[-.1,1.05],[.5,1.05,pale],[.6,.76,pale],[12.3,.65,granite],
    [13.9,1.12,pale]]:[[0,.76],[13.9,.72,granite]],m.detail?10:4,false);
}

function portico(m) {
  const {box,detail,face,night}=m, front=wall(0,-49.4,0,-1);
  // Above the slope of the square, which would flicker through the floor.
  box(0,-8,-40.4,36.6,8.3,18.4,stone);
  for(let i=0;i<4;i++)for(const s of sides)column(m,s*(2.27+4.54*i),-48.2);
  for(const z of [-43.6,-39])for(const x of [6.81,15.89])for(const s of sides)column(m,s*x,z);
  box(0,13.9,-40.4,34.6,3.1,18,stone);
  for(const y of detail?[13.9,16.6]:[16.6])box(0,y,-40.5,35.6,.5,18.8,pale);
  gable(m,front,35.6,18,17.1,7.7,tile);
  face(stone,front(-17.3,17.1,-.5),front(17.3,17.1,-.5),front(0,24.5,-.5));
  if(detail) {
    for(const s of sides)m.beam(front(s*17.8,17.2,.05),front(0,24.9,.05),.32,pale);
    // M·AGRIPPA·L·F·COS·TERTIVM·FECIT as bronze strokes on the frieze.
    for(let i=0;i<24;i++)if(![1,9,11,13,17].includes(i))
      panel(m,front,(i-11.5)*1.12,14.75,.62,1.35,-.36,bronze);
    for(let i=0;i<5;i++)panel(m,front,(i-2)*3.6,18.3,.35,.35+(2-Math.abs(i-2))*1.2,-.45,deep);
  }
  // Bronze doors in the high block that ties the porch to the drum.
  const inner=wall(0,-31.4,0,-1);
  panel(m,inner,0,0,8.4,12.6,.06,pale);
  panel(m,inner,0,.3,6,11.3,.12,night?glow(0xb97b3a):bronze);
  for(const s of sides)panel(m,inner,s*11.2,.6,4.6,10.4,.08,recess);
}

export function pantheon(m) {
  const {box,detail}=m;
  m.floodlight(0xffc385,(code,x,y,z)=>code===recess?.03:z<-30?.5:.3*(1-Math.max(0,y)/70));
  rotunda(m);
  box(0,-8,-25.2,36.6,37.4,12.4,brick);
  box(0,29.4,-25.2,37.8,1,13.2,steps);
  const upper=wall(0,-31.4,0,-1);
  if(detail) {
    // An earlier, higher gable remains drawn on the block above the porch.
    for(const s of sides)m.beam(upper(s*17.6,21.6,.1),upper(0,28.7,.1),.24,pale);
    for(const y of [12.3,21.6])for(const s of sides)
      panel(m,wall(s*18.3,-25.2,s,0),0,y,12.4,.7,.35,pale);
  }
  portico(m);
  // Ruined hall of the Basilica of Neptune against the southern wall.
  prism(m,[[-22.6,21],[-14,24],[14,24],[24.6,16],[26,32.2],[-22.6,34.4]],-8,18,brick,tile);
  if(detail) {
    const back=wall(1.7,33.4,.045,.999);
    for(let i=-3;i<=3;i++) {
      panel(m,back,i*6.4,2,2,4.4,.12,recess);
      m.beam(back(i*6.4+3.2,0,.1),back(i*6.4+3.2,16.4,.1),.3,stone);
    }
  }
}

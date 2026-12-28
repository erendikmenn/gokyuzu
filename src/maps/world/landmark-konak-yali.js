// Yalı Camii, Konak. The survey gives a 3.95–4.00 m outer wall length
// and a 61 m² interior. The entrance and the mihrab interrupt the tile cycle.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { domeCap, ivory, lead, ogive } from './landmark-ottoman.js';

const ashlar=0xd3b899, mortar=0xefe2c9, brick=0x9e6245, shade=0x765744;
const cream=0xfff8e4, cobalt=0x203f76, teal=0x238b8d, pine=0x54866d, iron=0x302b27;
const palette=[0xc2ab93,0xe5ceb0,0xcbae91,0xd6b799,0xd8c2aa];
const half=3.99/(2*Math.tan(tau/16));

function course(m,r,y,Y,col) {
  const ring=v=>Array.from({length:8},(_,i)=>{
    const a=(i+.5)*tau/8;
    return [r*Math.sin(a),v,r*Math.cos(a)];
  });
  m.skin(ring(y),ring(Y),col);
}

function flower(m,p,x,y,size,d=.142) {
  const pt=(i,r)=>p(x+r*size*Math.sin(i*tau/8),y+r*size*Math.cos(i*tau/8),d);
  for(let i=0;i<8;i++)m.face(i%2?cobalt:pine,pt(i,1),pt(i+.5,.36),pt(i+1,1));
  for(let i=0;i<4;i++)m.face(0xa45138,pt(i*2,.27),pt(i*2+2,.27),pt(0,0));
}

function tiling(m,p) {
  const {detail,night,face}=m;
  const glass=night?glow(0xffcd81):0x393b39;
  panel(m,p,0,.99,3.03,4.52,.074,teal);
  if(detail) {
    panel(m,p,0,1.05,2.94,4.41,.091,ivory);
    for(const s of sides)for(let i=0;i<11;i++) {
      const y=1.25+i*.39,x=s*1.254;
      flower(m,p,x,y,.201);
      face(teal,p(x-.24,y,.136),p(x-.18,y-.18,.136),p(x-.06,y+.13,.136));
    }
    for(const y of [1.25,5.15])for(let i=-2;i<=2;i++)flower(m,p,i*.405,y,.197);
    for(const s of sides)for(let i=0;i<2;i++)flower(m,p,s*(.83-.177*i),4.55+i*.29,.139);
  }
  ogive(m,p,0,1.25,2.09,3.85,.167,cream);
  ogive(m,p,0,1.51,1.67,3.28,.184,teal);
  panel(m,p,0,1.49,1.54,2.35,.222,glass);
  if(!detail)return;
  panel(m,p,0,3.71,1.59,.14,.245,ivory);
  for(const s of sides) {
    panel(m,p,s*.81,1.4,.109,2.45,.243,brick);
    const x=.42*s;
    flower(m,p,x,4.13,.201,.221);
  }
  panel(m,p,0,1.32,1.99,.14,.25,ivory);
  for(let j=-3;j<=3;j++)panel(m,p,j*.211,1.51,.042,2.23,.27,iron);
  for(let j=0;j<9;j++)panel(m,p,0,1.58+j*.252,1.52,.036,.28,iron);
  for(let j=0;j<2;j++)flower(m,p,0,4.035+j*.358,.174,.221);
}

function doorway(m,p) {
  const {face,beam,detail}=m;
  panel(m,p,0,.78,3.13,4.48,.059,teal);
  panel(m,p,0,.29,2.51,3.74,.094,ivory);
  panel(m,p,0,.29,1.78,3.05,.13,iron);
  if(!detail)return;
  for(let i=-5;i<=5;i++)panel(m,p,i*.269,1,.009,4.21,.079,0x82a99f);
  for(let j=0;j<=15;j++)panel(m,p,0,1+j*.265,3.08,.013,.087,0x82a99f);
  const crown=(j,a)=>p(j*.235,4.06+a*(.31+.73*Math.exp(-Math.abs(j)*.71)+.05*(j%2)),.181);
  for(let j=-5;j<5;j++) {
    face(ivory,crown(j,0),crown(j+1,0),crown(j+1,1),crown(j,1));
    beam(crown(j,1),crown(j+1,1),.067,cream);
  }
  for(const s of sides) {
    panel(m,p,s*.653,.33,.39,2.84,.157,0x614935);
    beam(p(s*1.014,.28,.231),p(s*1.014,3.91,.231),.11,ivory);
    beam(p(s*1.084,.37,.242),p(s*1.084,3.99,.242),.067,cream);
  }
  const head=i=>p(.91*Math.cos(i*tau/20),3.15+.47*Math.sin(i*tau/20),.182);
  for(let j=0;j<10;j++) {
    face(iron,p(0,3.14,.182),head(j),head(j+1));
    beam(head(j),head(j+1),.093,mortar);
  }
  panel(m,p,0,3.78,1.56,.113,.217,shade);
  m.box(0,-6,half+.65,2.62,6.16,1.3,mortar);
  m.box(0,.16,half+.31,2.62,.146,.64,cream);
}

function minaret(m) {
  const {detail,night,beam,tower}=m;
  const x=-4.14,z=3.99,n=detail?16:8;
  const light=night?glow(0xffd07b):mortar;
  const shaft=[[-4,1.169],[3,1.169,ashlar],[4.61,.815,mortar]];
  if(detail)for(let i=1;i<23;i++) {
    const y=4.61+i*.342;
    shaft.push([y-.035,.807,palette[i%5]],[y,.811,mortar]);
  }
  shaft.push([12.19,.803,ashlar],[12.24,.886,brick],[12.51,.931,light],[12.89,1.099,ashlar],
    [13.37,1.282,mortar],[13.58,1.34,light],[13.75,1.32,brick],[13.84,.73,mortar],
    [16.39,.73,ashlar],[16.61,.759,teal],[16.89,.75,ashlar],[17.06,.84,brick],
    [17.16,.84,mortar],[20.44,.08,lead]);
  lathe(m,x,z,shaft,n);
  tower(x,20.44,z,.079,.75,.024,night?glow(0xffc059):bronze,6);
  if(!detail)return;
  const at=(i,y,r)=>[x+r*Math.sin(tau*i/n),y,z+r*Math.cos(tau*i/n)];
  for(let i=0;i<n;i++) {
    beam(at(i,17.14,.826),at(i,20.46,.076),.028,iron);
    beam(at(i,13.7,1.25),at(i,14.47,1.25),.072,ashlar);
    for(const y of [13.85,14.44])beam(at(i,y,1.26),at(i+1,y,1.26),.057,mortar);
    for(const s of [0,1])beam(at(i+s,13.85,1.27),at(i+1-s,14.41,1.27),.042,ashlar);
    for(let j=0;j<3;j++) {
      const a=12.32+j*.369,r=.94+.136*j,u=i+.5*(j%2);
      m.face(j%2?shade:brick,at(u,a+.36,r+.185),at(u+.5,a-.04,r),at(u+1,a+.36,r+.185));
      m.face(mortar,at(u,a+.36,r+.185),at(u+.5,a-.04,r),at(u+.46,a+.36,r+.281));
    }
  }
}

const bronze=0xab853a;
export function konakYali(m) {
  const {detail,face,beam,tower,night}=m;
  const r=half/Math.cos(tau/16);
  course(m,r+.32,-6,.29,shade);
  course(m,r+.15,.29,.73,ashlar);
  course(m,r,.73,5.74,mortar);
  for(let i=0;i<8;i++) {
    const a=tau*i/8,p=wall(half*Math.sin(a),half*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail)for(let j=0;j<17;j++) {
      const y=.756+.292*j;
      for(let k=0;k<6;k++) {
        const u=(k-2.5)*.653;
        panel(m,p,u,y,.639,.242,.021,palette[(i+5+k*7+j*3)%5]);
      }
      panel(m,p,0,y+.247,3.98,.033,.031,brick);
    }
    if(i===0)doorway(m,p);
    else if(i!==4&&i!==7)tiling(m,p);
    else if(i===7) {
      for(const s of sides) {
        panel(m,p,s*1.39,1.07,.57,4.18,.074,teal);
        if(detail)for(let j=0;j<10;j++)flower(m,p,s*1.39,1.31+j*.411,.179);
      }
    }
    else if(i===4) {
      panel(m,p,0,1.28,1.65,2.56,.048,shade);
      ogive(m,p,0,1.24,1.84,3.48,.086,brick);
      panel(m,p,0,1.43,1.34,2.08,.113,night?glow(0xe7bc7c):iron);
    }
    if(detail) {
      for(const y of [5.75,5.89])for(let j=-8;j<=8;j++) {
        const u=j*.218;
        face(brick,p(u-.105,y,.02),p(u+.105,y,.02),p(u,y+.13,.191));
      }
    }
  }
  course(m,r+.061,5.74,5.86,brick);
  course(m,r+.126,5.86,5.99,shade);
  course(m,r+.163,5.99,6.12,brick);
  course(m,r+.197,6.12,6.29,lead);
  domeCap(m,0,6.29,0,4.92,2.63,detail?32:12,detail?6:3,0x887f75,null,detail?1:0);
  tower(0,8.87,0,.142,1.29,.026,bronze,7);
  if(detail) {
    for(const y of [9.02,9.31,9.57])tower(0,y,0,.149,.114,.094,iron,7);
    for(let i=0;i<8;i++) {
      const a=i*tau/8;
      beam([4.92*Math.sin(a),6.22,4.92*Math.cos(a)],[0,8.85,0],.043,lead);
    }
  }
  minaret(m);
}

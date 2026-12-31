// The heart of the Great Mosque of Mecca: the Kaaba, the mataf around it, the
// Ottoman arcade, the halls with their domes and the thirteen minarets. The
// origin is the centre of the Kaaba on the marble of the mataf, -Z is north.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { deck, haramHalls, haramStairs, mosqueHall, mosqueStairs } from './landmark-mosque-halls.js';

const marble=0xf0ece2, line=0xc4beb2, pale=0xe4ded1, shade=0xbcb4a6, dark=0x5b564e;
const silk=0x202024, gold=0xc9a14a, silver=0xb9bdc0;

// The door looks north east, the Black Stone is in the eastern corner.
const turn=55*Math.PI/180, long=12, short=10.7, height=14;
const nx=Math.sin(turn), nz=-Math.cos(turn);
const front=wall(nx*short/2,nz*short/2,nx,nz);
const north=wall(nz*long/2,-nx*long/2,nz,-nx);
const others=[wall(-nx*short/2,-nz*short/2,-nx,-nz),wall(-nz*long/2,nx*long/2,-nz,nx)];

function kaaba(m) {
  const corner=(u,v,y)=>[u*nz+v*nx,y,-u*nx+v*nz];
  const plan=(y,out=0)=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b])=>corner(a*(long/2+out),b*(short/2+out),y));
  // The sloping marble of the foot, the black cloth, the parapet.
  m.skin(plan(0,.55),plan(.3,.02),marble,false);
  m.skin(plan(.3),plan(height),silk,false);
  m.skin(plan(height),plan(height,-.45),line,false);
  m.skin(plan(height,-.45),plan(height-.7,-.45),line,false);
  m.face(marble,...plan(height-.7,-.45));
  // The embroidered band two thirds up. It is a plain ribbon of gold.
  for(const [p,w] of [[front,long],[others[0],long],[north,short],[others[1],short]]) {
    panel(m,p,0,9.35,w,.95,.05,gold);
    if(m.detail)for(let i=0;i<4;i++)panel(m,p,(i-1.5)*w/4,8.35,.75,.55,.05,gold);
  }
  // Door and curtain, two metres from the corner of the Black Stone.
  const u=-3.15;
  panel(m,front,u,2,3.3,6.35,.09,m.detail?0x35301f:gold);
  if(m.detail) {
    for(const s of sides)panel(m,front,u+s*1.42,2,.3,6.35,.12,gold);
    for(const y of [2,4.95,6.4,8.05])panel(m,front,u,y,2.6,.28,.12,gold);
    panel(m,front,u,2.1,1.71,3.18,.14,0xd9b65c);
    m.tower(...corner(-long/2,short/2,1.15),.42,.8,.42,silver,8);
    // The golden spout above the Hijr.
    const [x,y,z]=north(0,height-.75,.7);
    m.box(x,y,z,.5,.35,.5,gold);
  }
  // The Hijr: a marble wall in a half circle, open at both ends.
  const n=m.detail?14:6, at=(i,r,y)=>north(r*Math.cos(Math.PI*i/n),y,2.4+r*Math.sin(Math.PI*i/n));
  for(let i=0;i<n;i++) {
    m.face(marble,at(i,6.8,0),at(i,6.8,1.31),at(i+1,6.8,1.31),at(i+1,6.8,0));
    m.face(marble,at(i,5.3,0),at(i+1,5.3,0),at(i+1,5.3,1.31),at(i,5.3,1.31));
    m.face(line,at(i+1,5.3,1.31),at(i+1,6.8,1.31),at(i,6.8,1.31),at(i,5.3,1.31));
  }
  for(const i of [0,n])m.face(marble,at(i,5.3,0),at(i,6.8,0),at(i,6.8,1.31),at(i,5.3,1.31));
  // The Station of Abraham, under glass.
  if(m.detail) {
    const [x,,z]=front(-1.2,0,11.5);
    lathe(m,x,z,[[0,.95],[.75,.95,marble],[.8,.68],[2.2,.68,0xb9c4bd],[2.6,.72,gold],[3.1,.12,gold]],8);
  }
}

// The court side of the arcade, from the northern to the southern end. The
// gallery of the sa'y closes the east.
const riwaq=[[37.5,-71.1],[-8.1,-81.1],[-70.3,-39.5],[-78.6,5],[-38.1,68.3],[5.8,77.7],[44.1,51.6]];
const mid=[-14,-1], outward=([x,z],k)=>[mid[0]+(x-mid[0])*k,mid[1]+(z-mid[1])*k];

function mataf(m) {
  // Level around the Kaaba. Behind the arcade the floor rises to the halls,
  // most in the southern half, where the hill of Safa is higher than the court.
  // It touches the foot of the arcade at its southern corner.
  const {detail}=m, level=[...riwaq,[58,30],[56,-40]].map(([x,z])=>[x,z>75?.15:0,z]);
  const edge=[...riwaq.map(p=>outward(p,1.4)),[74,40],[70,-40]].map(([x,z])=>[x,z>0?5:.6,z]);
  for(let i=0;i<level.length;i++) {
    const k=(i+1)%level.length;
    m.face(marble,[0,0,0],level[i],level[k]);
    m.face(marble,level[i],edge[i],edge[k]);
    m.face(marble,level[i],edge[k],level[k]);
  }
  if(detail)for(const r of [16,24,32,40,48]) {
    const at=(i,q)=>[q*Math.sin(tau*i/30),.12,q*Math.cos(tau*i/30)];
    for(let i=0;i<30;i++)m.face(line,at(i,r+.5),at(i+1,r+.5),at(i+1,r),at(i,r));
  }
  for(let k=1;k<riwaq.length;k++) {
    const a=riwaq[k-1],b=riwaq[k],A=outward(a,1.22),B=outward(b,1.22);
    const w=Math.hypot(b[0]-a[0],b[1]-a[1]),n=detail?Math.round(w/5.4):Math.round(w/16),d=w/n;
    // Seen from the court, which lies on the inner side.
    const u=[(a[0]-b[0])/w,(a[1]-b[1])/w],p=wall((a[0]+b[0])/2,(a[1]+b[1])/2,-u[1],u[0]);
    const lit=m.night?glow(0xd8b277):dark;
    m.face(pale,[A[0],7.6,A[1]],[B[0],7.6,B[1]],[b[0],7.6,b[1]],[a[0],7.6,a[1]]);
    m.face(pale,[A[0],0,A[1]],[B[0],0,B[1]],[B[0],7.6,B[1]],[A[0],7.6,A[1]]);
    if(k===1)m.face(pale,[a[0],0,a[1]],[A[0],0,A[1]],[A[0],7.6,A[1]],[a[0],7.6,a[1]]);
    if(k===riwaq.length-1)m.face(pale,[B[0],0,B[1]],[b[0],0,b[1]],[b[0],7.6,b[1]],[B[0],7.6,B[1]]);
    panel(m,p,0,0,w,7.6,0,pale);
    if(detail)panel(m,p,0,7.6,w,.7,.02,marble);
    for(let i=0;i<n;i++) {
      const x=-w/2+d*(i+.5);
      if(!detail) { panel(m,p,x,.2,d*.72,5.6,.1,lit); continue; }
      panel(m,p,x,.1,3.7,3.7,.1,lit);
      m.face(lit,p(x-1.85,3.8,.1),p(x+1.85,3.8,.1),p(x+1.2,5.1,.1),p(x,5.8,.1));
      m.face(lit,p(x-1.85,3.8,.1),p(x,5.8,.1),p(x-1.2,5.1,.1));
      const [cx,,cz]=p(x,0,-4.4);
      lathe(m,cx,cz,[[7.6,2.35],[8.5,2.3,pale],[10,1.7,marble],[10.9,.1,marble]],6,false);
    }
  }
}

// Thirteen minarets, each with its height above the mataf up to the tip of the
// crescent: the pairs of the Fath, Umrah and King Abdulaziz gates, the lower
// ones of the King Fahd gate and Safa, and four of the northern extension. The
// shafts go down to the streets, which lie lower and higher on the hill.
const minarets=[[14.7,-163.3,137],[48.8,-156.1,137],[-155.5,-50.8,137],[-163,-16.1,137],[-51.4,152.7,137],[-15.6,159.9,137],
  [-225.5,125.5,98],[-206.9,153.8,98],[110.5,100.5,98],
  [-353.5,-120.3,135],[-226.6,-295.7,135],[-183.8,-324.1,135],[27.5,-373.7,135]];

function minaret(m,x,z,height) {
  const {detail}=m, lamp=m.night?glow(0xe9d9a8):marble, tall=height>100, k=tall?1.45:1;
  const shaft=tall?[[-30,5],[46,5,pale],[49,7.2,shade],[52,7.2,pale],[52.1,3.8],[60,3.8,lamp],[61,4.6,pale],[63,4.6,pale],[63.1,3.8],
      [92,3.8,pale],[95,5.2,shade],[98,5.2,pale],[98.1,2.7],[109,2.7,lamp],[111,3.1,pale],[113,2.2,pale],[118,2.2,lamp],[126,.15,pale]]:
    [[-30,3.7],[29,3.7,pale],[32,5.3,shade],[34.5,5.3,pale],[34.6,2.8],[39,2.8,lamp],[41,5.1,shade],[43.4,5.1,pale],[43.5,2.7],
      [62,2.7,pale],[64,3.7,shade],[66,3.7,pale],[66.1,2],[71,2,lamp],[78,.15,pale]];
  // The drawing keeps its balconies and stretches the first shaft.
  const lift=height-6.4-.81*k-shaft.at(-1)[0], c=shaft.map(([y,...s])=>[y>0?y+lift:y,...s]);
  const far=tall?[0,1,3,7,9,11,13,17]:[0,1,3,8,9,11,14];
  lathe(m,x,z,detail?c:far.map(i=>c[i]),detail?8:5,false);
  const top=c.at(-1)[0];
  m.tower(x,top-.6,z,.3*k,detail?6.2:7+.81*k,.06,gold,detail?6:3);
  if(!detail)return;
  // The crescent, and slim windows in the shaft.
  for(let i=0;i<5;i++) {
    const at=(j,r)=>[x+r*Math.cos(2.2+j*.95),top+6.4+r*Math.sin(2.2+j*.95),z];
    m.face(gold,at(i,.62*k),at(i+1,.62*k),at(i+1,1*k),at(i,1*k));
  }
  for(let i=0;i<4;i++)for(const y of tall?[68,76,84]:[46,51,56]) {
    const a=tau*(i+.25)/4,p=wall(x,z,Math.sin(a),Math.cos(a));
    panel(m,p,0,y+lift,.8,2.8,(tall?3.8:2.7)+.05,dark);
  }
}

function dome(m,x,z,y,r,h,n) {
  const rows=m.detail?[.26,.5,.71,.87,.97]:[.5,.87];
  lathe(m,x,z,[[y-6,r],[y,r,pale],...rows.map(s=>[y+h*s,r*Math.sqrt(1-s*s),marble]),[y+h,.05,marble]],n,false);
  if(m.detail||r>12)m.tower(x,y+h-.2,z,r*.03,h*.3,.04,gold,4);
}

export function masjidAlHaram(m) {
  // The mosque is lit bright white all night.
  m.floodlight(0xfff2d8,(code,x,y)=>code===silk?.03:code===deck?.3:.8*Math.max(.3,1-Math.max(0,y)/190));
  mataf(m);
  kaaba(m);
  // From afar the low steps on the roofs are left out.
  for(const hall of haramHalls)mosqueHall(m,hall,9);
  if(m.detail)for(const stairs of haramStairs)mosqueStairs(m,stairs,9);
  for(const [x,z,h] of minarets)minaret(m,x,z,h);
  // Domes stand on the ground of their hall, as the roof does: the northern
  // extension, the King Fahd extension, and the one over Safa.
  for(const [hall,y,domes] of [[haramHalls[0],35,[[-169.4,-255.7,16.5,14],[-268.2,-140.3,7.6,6.4],[-245.5,-176.1,7.6,6.4],[-65.5,-295.7,7.6,6.4],[-22.5,-302.4,7.6,6.4]]],
    [haramHalls[1],13,[[-154.9,75.8,7.4,11],[-143.6,92.7,7.4,11],[-132.7,109.4,7.4,11]]],[haramHalls[2],22,[[136.9,75.5,14,9]]]])
    m.footing(()=>{for(const [x,z,r,h] of domes)dome(m,x,z,y,r,h,m.detail?r>12?16:10:r>12?8:5);},...hall.at);
}

// Toronto. The CN Tower stands on three legs, one of which points down the
// street grid (+Z), as do the end walls of the stadium beside it.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, curtain, edges, outwards } from './landmark-tower-kit.js';

const concrete=0xc6c3ba, shade=0x9d9b94, white=0xe9eae7, steel=0x9aa3a8, glass=0x46565f, roof=0x7d7c77;

export function cnTower(m) {
  const {detail,face,night}=m;
  const n=detail?22:8,led=c=>night?glow(c):white;
  // Outer edge of a leg: steep above, spread at the foot.
  const reach=y=>8.4+19.8*Math.pow(1-y/330,1.75),half=y=>2.3+1.35*(1-y/330);
  const turn=(k,x,y,z)=>{const a=k*tau/3,c=Math.cos(a),s=Math.sin(a);return [x*c+z*s,y,z*c-x*s];};
  for(let k=0;k<3;k++)for(let j=0;j<n;j++) {
    const y=j?330*j/n:-8,Y=330*(j+1)/n,at=(x,h,z)=>turn(k,x,h,z);
    const r=reach(Math.max(0,y)),R=reach(Y),w=half(Math.max(0,y)),W=half(Y);
    face(concrete,at(-w,y,r),at(w,y,r),at(W,Y,R),at(-W,Y,R));
    face(concrete,at(w,y,r),at(w,y,3),at(W,Y,3),at(W,Y,R));
    face(concrete,at(-w,y,3),at(-w,y,r),at(-W,Y,R),at(-W,Y,3));
    // The hexagon between the legs, with a glazed lift in each corner.
    const b=k*tau/3+tau/6,p=wall(0,0,Math.sin(b),Math.cos(b)),q=5.6+1.6*(1-j/n),Q=5.6+1.6*(1-(j+1)/n);
    face(shade,p(-6.6,y,q),p(6.6,y,q),p(6,Y,Q),p(-6,Y,Q));
    face(night&&j%2?glow(0x5f7dff):glass,p(-1.5,y,q+.5),p(1.5,y,q+.5),p(1.5,Y,Q+.5),p(-1.5,Y,Q+.5));
    if(detail)for(const s of sides)face(steel,p(s*1.5,y,q+.5),p(s*1.5,y,q),p(s*1.5,Y,Q),p(s*1.5,Y,Q+.5));
  }
  // Radome, two decks of outward leaning windows, plant, then the upper shaft.
  const k=detail?36:14,pane=night?glow(0xf1d59a):0x3c4a54;
  lathe(m,0,0,[[328,7.5],[331,15,shade],[332.6,19.8,white],[335.2,21,white],[338,20.4,white],[338.6,21.4,steel],[341.4,22.6,pane],[342.4,23,white],[345.6,23.2,pane],[346.8,23.2,white],
    [350,22.9,pane],[351.4,22.9,white],[354.6,22.4,glass],[360,21.6,steel],[360.2,19.4,roof],[365,19,shade],[370,18.6,steel],[370.3,7.6,roof]],k,true);
  if(detail) {
    for(const y of [341.6,346])for(let i=0;i<k;i++) {
      const a=(i+.5)*tau/k,p=wall(23*Math.sin(a),23*Math.cos(a),Math.sin(a),Math.cos(a));
      panel(m,p,0,y,.35,3.6,.06,white);
    }
    for(let i=0;i<24;i++) {
      const a=i*tau/24;
      m.beam([23.1*Math.sin(a),342.4,23.1*Math.cos(a)],[24.6*Math.sin(a),345.4,24.6*Math.cos(a)],.09,steel);
    }
  }
  lathe(m,0,0,[[370,7.6],[405,6.9,concrete],[440,6.2,concrete]],6,true);
  if(detail)for(let i=0;i<6;i++){const a=(i+.5)*tau/6,q=6.05;panel(m,wall(q*Math.sin(a),q*Math.cos(a),Math.sin(a),Math.cos(a)),0,372,1.1,66,.75,glass);}
  // SkyPod and the antenna in steps.
  lathe(m,0,0,[[437,6.6],[441.5,10.8,shade],[444.8,11.6,white],[448,11.6,pane],[450.6,11.2,white],[455,8.6,steel],[457.2,4.4,roof],[480,3.6,white],[480.1,2.9,steel],[505,2.4,led(0xe8f0ff)],[505.1,1.7,steel],
    [530,1.3,white],[530.1,.8,steel],[552,.35,led(0xe8f0ff)],[553.3,.1,night?glow(0xff3b28):0xc8372c]],detail?14:6,true);
}

const walks=[[[-23.4,105.8],[-37.6,101.9],[-51.3,96.4],[-63.9,88.9],[-75.2,80],[-83.1,72.2],[-88,76.1],[-100,60.7],[-101.7,57.5],[-113.4,57.5],[-112.5,1.4],[-107,1.7],
  [-107,50.8],[-98.3,53.4],[-96.3,57.8],[-86.4,71.2],[-80.8,66.1],[-71.5,75.3],[-60,83.8],[-48.3,91],[-35.4,96.3],[-22.2,100.3]],
  [[20.1,106.5],[18.9,100.2],[32.5,97.1],[45.3,92],[57.3,85.3],[68.5,76.6],[77.6,67.6],[84.4,73.3],[93.7,60.8],[95.8,56.9],[107.4,57.3],[108.8,6.8],[112,6.8],[111,60.2],[99,59.7],[85.2,78.1],[80.2,73.8],[72.5,81.4],[60.8,90],[48.3,97],[34.4,102.7]]];
// Rogers Centre with its roof closed: a fixed quarter dome in the north, two
// arched panels and a turning quarter dome, each running over the next.
export function rogersCentre(m) {
  const {detail,face}=m,seg=detail?20:9,top=86.4,eaves=34;
  const plan=[[-107.5,51.1],[-107.7,-5.3],[-101.2,-5.2],[-99.9,-91.9],[-66,-107.3],[-46.9,-100.1],[-39.1,-103.6],[-9.7,-110.9],[13.1,-110.2],[36.3,-104.9],[51.2,-103.5],[69.2,-98.4],[97.8,-106.9],[107.5,-91.3],
    [107.5,-2.8],[109.7,7.8],[108.3,59.7],[86.7,59.5],[69.4,79],[46.2,94.5],[19.8,102.6],[-7.8,104.2],[-34.5,98.7],[-59.1,86.2],[-79.9,68.6],[-91.4,56]];
  block(m,plan,-8,33,{wall:concrete,roof:0x9b9a94,glass:[0x4b5a62,0x55656d],floor:7.6,sill:.5,band:concrete,bay:6.4,open:.72,pier:0xb5b2a9,deep:.7,lit:.35,far:2,foot:1},1);
  // The ramp along the west side, its counterpart in the north-east, and the
  // stairs at the southern corners. All of them reach into the walls.
  const annex={wall:concrete,roof:0x9b9a94,glass:[0x4b5a62],floor:7.6,sill:.5,band:concrete,bay:6.4,open:.5,pier:0xb5b2a9,lit:.3,far:2,foot:1};
  block(m,[[-106.6,-107.6],[-85.4,-107.8],[-85.5,-94.6],[-99.3,-91.5],[-100.6,-5.2],[-107.6,-5.2]],-8,32,{...annex,open:.25,lit:.08},5);
  block(m,[[97.3,-108.4],[109,-108.2],[108,-70],[97.3,-70]],-8,32,{...annex,open:.25,lit:.08},7);
  block(m,[[-98.3,54],[-89.7,53.9],[-80.8,66.2],[-86.4,71.2],[-96.3,57.8]],-8,20,annex,6);
  block(m,[[96.1,57],[94,60.9],[84.8,73.4],[77.9,67.7],[86.1,57.1]],-8,20,annex,8);
  block(m,[[-22.1,100.3],[-8.6,101.7],[5.3,101.9],[19,100.2],[20.1,106.5],[-.8,108.6],[-23.4,105.8]],-8,20,annex,9);
  // Low walks around the southern half.
  for(const walk of walks)prism(m,walk,-8,4,concrete,0xa3a29b);
  // The hotel over the northern stands.
  block(m,[[-46.9,-100.1],[-39.1,-103.6],[-9.7,-110.9],[13.1,-110.2],[36.3,-104.9],[49,-103.6],[49,-91],[-47,-91]],33,53,
    {wall:concrete,roof:0x9b9a94,glass:[0x4b5a62,0x55656d],floor:3.3,sill:.45,band:concrete,bay:4.4,open:.7,pier:0xb5b2a9,lit:.4,far:3},3);
  if(detail)edges(outwards(plan),(p,w)=>{if(w>9)panel(m,p,0,30.6,w,2.6,.9,0x3f6ea5);});
  const R=97,Z=[-93,-38,-3,33,92];
  // Radius along the arch for a place on the long axis, and the panel's rise.
  const lift=[0,1.6,3.2,1.6];
  const ring=(z,part)=>{
    const e=part===0?(z-Z[1])/(Z[1]-Z[0]):part===3?(z-Z[3])/(Z[4]-Z[3]):0;
    const f=Math.max(.02,Math.sqrt(Math.max(0,1-e*e))),r=f*(R+lift[part]);
    return Array.from({length:seg+1},(_,i)=>{
      const a=Math.PI*(1-i/seg);
      return [r*Math.cos(a)+.4,eaves+(top-eaves-3.2+lift[part])*f*Math.pow(Math.sin(a),.82),z];
    });
  };
  for(let part=0;part<4;part++) {
    const curved=part===0||part===3,rows=curved?detail?9:4:detail?3:1;
    let a;
    for(let j=0;j<=rows;j++) {
      const t=j/rows,u=part===0?1-Math.cos(t*Math.PI/2):part===3?Math.sin(t*Math.PI/2):t;
      const z=part===0?Z[1]-(Z[1]-Z[0])*Math.cos(t*Math.PI/2):Z[part]+(Z[part+1]-Z[part])*u;
      const b=ring(z,part);
      if(a)for(let i=0;i<seg;i++)face((i+j)%2&&detail?0xe3e5e3:white,a[i],b[i],b[i+1],a[i+1]);
      if(a&&detail&&j<rows)for(let i=0;i<seg;i++)m.beam([b[i][0],b[i][1]+.15,z],[b[i+1][0],b[i+1][1]+.15,z],.14,0xb9bfc1);
      a=b;
    }
  }
  // The faces between the panels, dark with the tracks behind them.
  for(const [z,low,high,s] of [[Z[1],0,1,-1],[Z[2],1,2,-1],[Z[3],3,2,1]]) {
    const a=ring(z,low),b=ring(z,high);
    for(let i=0;i<seg;i++)face(0x6f787c,...(s>0?[a[i],a[i+1],b[i+1],b[i]]:[a[i+1],a[i],b[i],b[i+1]]).map(p=>[p[0],p[1],z+s*.05]));
  }
  for(const s of sides)m.box(s*100.5,33,9,5,4,84,steel);
}

// City Hall, Viljo Revell 1965: two curved slabs, blank and ribbed outside,
// glass towards the council chamber between them.
const west=[[-23.6,20.3],[-25.1,20.7],[-28.4,12.5],[-31.5,2],[-32.1,-8],[-31.3,-15],[-26.5,-24.8],[-22.5,-29],[-11.9,-37.1],[-3.8,-41.4],[-1.2,-41],[0,-36.2],[-.8,-32.3],[-11.3,-24.2],[-13.7,-20.9],[-17.8,-14.9],[-19.7,-10.1],[-20.4,-.4],[-19.7,6.1],[-17.7,14.4],[-20,17.3]];
const east=[[12.7,-45.3],[27.9,-38.9],[39.9,-30.7],[46.6,-23.3],[49.8,-16],[50.4,-12.2],[50.4,-3.1],[48.4,6.2],[43.7,17.4],[37.4,29],[36.2,28.6],[32.8,24.9],[30.7,21.5],[34.5,13.7],[37.4,-.3],[37.2,-7.1],[36.2,-11.1],[33.3,-17.8],[28.7,-23.7],[21,-29.7],[10.7,-36],[10,-39.4],[10.7,-44.6]];
export function torontoCityHall(m) {
  const {detail}=m,cast=0xcfcbc0;
  m.floodlight(0xf4ead2,(code,x,y)=>code===cast||code===concrete?.4-.0015*y:.05);
  block(m,[[66.1,-60.6],[65,30.2],[63,72],[53,59],[39.1,49.8],[28.4,47.9],[-9.3,47.2],[-49.1,37.3],[-48,-60.8]],-9,8,{wall:0xb7b4aa,roof:0xa7a59b,glass:[0x4d5c64],floor:3.8,sill:.2,band:steel,bay:3.2,open:.86,pier:steel,lit:.4,foot:.4},1);
  // Index of the first and last corner of the glazed side. At both ends a
  // strip of glass lies beside the ribbed edge of the shell.
  for(const [ring,top,from,to,mid] of [[west,79.4,11,20,[2,-5]],[east,99.5,11,21,[8,-3]]]) {
    prism(m,ring,8,top,cast,roof);
    ring.forEach(([x,z],i)=>{
      const [u,v]=ring[(i+1)%ring.length],w=Math.hypot(u-x,v-z);
      let nx=(z-v)/w,nz=(u-x)/w;
      const cx=(x+u)/2,cz=(z+v)/2,inner=i>=from&&i<to;
      // Both rings run the same way round; face the glass to the chamber.
      if((nx*(mid[0]-cx)+nz*(mid[1]-cz)>0)!==inner){nx=-nx;nz=-nz;}
      const p=wall(cx,cz,nx,nz);
      if(inner)curtain(m,p,w,9.5,top-3.6,{glass:[0x4a5d68,0x546874],floor:3.42,sill:.3,band:0xaab2b4,bay:1.9,open:.9,pier:0xc2c8c9,deep:.35,lit:.3,far:3},i);
      else if(w>3)for(let k=0,n=detail?Math.round(w/1.4):2;k<n;k++)panel(m,p,((k+.5)/n-.5)*w,8,w/n*.34,top-8,.22,0xe0dcd0);
    });
    prism(m,ring.map(([x,z])=>[mid[0]+(x-mid[0])*.985,mid[1]+(z-mid[1])*.985]),top,top+1.6,shade,roof);
  }
  // The saucer on its stem.
  const n=detail?32:12;
  lathe(m,8.1,-2.3,[[8,9],[11,10.5,shade],[14,20.5,concrete],[17.4,23.6,concrete],[19.4,23.4,m.night?glow(0xf2dca6):glass],[20.2,24,concrete],[23.2,15,0xd8d5ca],[25,6,0xd8d5ca],[25.3,.5,0xd8d5ca]],n,true);
  if(detail)for(let i=0;i<n;i++){const a=i*tau/n;m.beam([8.1+20.6*Math.sin(a),14.1,-2.3+20.6*Math.cos(a)],[8.1+23.8*Math.sin(a),17.5,-2.3+23.8*Math.cos(a)],.18,shade);}
}

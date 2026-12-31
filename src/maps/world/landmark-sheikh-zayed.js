// The Sheikh Zayed Grand Mosque. White marble throughout, gilded finials. The
// domes stand where the survey has them. The drawing follows the walls: the
// prayer hall is at -X, towards the qibla, the court at +X.
import { glow, panel, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const white=0xf3f1ea, pale=0xe5e2d9, shade=0xbfbcb4, gold=0xd2a548, dark=0x6a6f72, water=0x3a6c80, vine=0x8c9a7c, bloom=0xa9736c;
// The court lies above the hill which the survey still has under it.
const base=4.6, deck=17, hallTop=25;
const small=[[-43.2,-8.4],[73.5,121.9],[-74.6,120.5],[42.9,121.2],[-43.6,84.4],[-58.7,120.1],[74.5,-38.1],[89.9,7.1],[-112.9,-36.5],[-8.7,120.7],[-43.3,70],
  [60.7,-38.4],[59,121.2],[26.2,121],[44.1,-38.3],[90.4,68],[90.4,-7.9],[-113.5,120.2],[8.1,121.2],[-43.8,100.5],[90.4,-22.6],[-58.9,-37.9],[-25.3,-38],[90.1,98.6],
  [9.8,-38.4],[-7.8,-38.1],[-76,-37.8],[26.4,-38.1],[-24.4,121.2],[-43.1,7.5],[-42.8,-23],[90.1,84.6]];
const middle=[[-50.5,38.8,7.7],[-93.4,-41.6,6.9],[-125.9,40.2,6.9],[-92.6,119,6.9],[92.5,38.5,6.6]];
const minarets=[[90.6,-38.3],[90.6,121.2],[-43.2,-37.8],[-43.6,120.9]];

// Drum with a ring of windows, onion dome and finial up to the given height.
function onion(m,x,z,r,foot,drum,crown,top,n) {
  const h=crown-drum, k=r<5?m.detail?[[0,.94],[.2,1.03],[.45,.95],[.66,.72],[.85,.32],[1,.04]]:[[.2,1],[.66,.72],[1,.04]]:m.detail?[[0,.94],[.1,1],[.26,1.03],[.45,.95],[.62,.77],[.78,.51],[.9,.24],[1,.04]]:[[0,.94],[.26,1.03],[.62,.77],[.9,.24],[1,.04]];
  const ledge=r>5?[[drum-h*.07,r*.97,white],[drum-h*.05,r*1.06,shade],[drum,r*1.06,pale]]:m.detail?[[drum,r*.97,shade]]:[];
  lathe(m,x,z,[[foot,r*.97],...ledge,...k.map(([a,b],i)=>[drum+h*a,r*b,i%2?white:pale])],n,false);
  if(m.detail||r>8)lathe(m,x,z,[[crown-.2,r*.05],[crown+(top-crown)*.3,r*.1,gold],[crown+(top-crown)*.5,r*.03,gold],[top,.03,gold]],m.detail&&r>6?6:3,false);
  if(m.detail&&r>5)for(let i=0;i<n;i+=2) {
    const a=tau*(i+.5)/n,d=r*.97*Math.cos(tau/2/n);
    panel(m,wall(x,z,Math.sin(a),Math.cos(a)),0,foot+(drum-foot)*.2,r*.17,(drum-foot)*.55,d+.06,m.night?glow(0xcfe0f2):dark);
  }
}

function minaret(m,x,z) {
  const {detail,box}=m, lamp=m.night?glow(0xe4e9ee):white;
  box(x,-12,z,11,43,11,white);
  box(x,31,z,11,3,11,shade,13.6,13.6);
  box(x,34,z,13.6,1.4,13.6,pale);
  const s=[[35.4,4.7],[60,4.5,white],[63,6.2,shade],[64.4,6.2,pale],[64.5,3.4],[84,3.2,white],[86.6,4.7,shade],[88,4.7,pale],[88.1,2.2],[95,2.2,lamp],[96.4,3.1,pale],[97,2.4,gold],[100,2.5,gold],[103,.4,gold],[107,.05,gold]];
  lathe(m,x,z,detail?s:[0,1,3,5,7,9,10,12,14].map(i=>s[i]),detail?8:4,false);
  if(!detail)return;
  for(let i=0;i<4;i++) {
    const a=tau*i/4,p=wall(x,z,Math.sin(a),Math.cos(a));
    for(const y of [20,25.4])panel(m,p,0,y,2.2,3.8,5.56,dark);
    for(const y of [40,47,54])panel(m,p,0,y,1.3,4,4.75,dark);
  }
}

// Marble arcade with pointed horseshoe arches, on both sides of a range.
function arcade(m,x,z,u,v,w,step,y,h) {
  const p=wall(x,z,u,v),n=Math.round(w/step),d=w/n,void_=m.night?glow(0x9fc3e6):dark;
  if(!m.detail) { panel(m,p,0,y,w*.94,h*.8,.12,m.night?0x9fc3e6:shade); return; }
  for(let i=0;i<n;i++) {
    const c=(i+.5-n/2)*d,r=d*.31;
    m.face(void_,p(c-r,y,.14),p(c+r,y,.14),p(c+r*1.1,y+h*.66,.14),p(c-r*1.1,y+h*.66,.14));
    m.face(void_,p(c-r*1.1,y+h*.66,.14),p(c+r*1.1,y+h*.66,.14),p(c+r*.66,y+h*.86,.14),p(c,y+h,.14));
    m.face(void_,p(c-r*1.1,y+h*.66,.14),p(c,y+h,.14),p(c-r*.66,y+h*.86,.14));
    panel(m,p,c-d/2,y+h*.58,d*.2,h*.1,.2,gold);
  }
}

function block(m,x0,x1,z0,z1,top) {
  m.box((x0+x1)/2,-12,(z0+z1)/2,x1-x0,top+12,z1-z0,white);
  if(m.detail)for(const [x,z,u,v,w] of [[(x0+x1)/2,z1,0,1,x1-x0],[(x0+x1)/2,z0,0,-1,x1-x0],[x1,(z0+z1)/2,1,0,z1-z0],[x0,(z0+z1)/2,-1,0,z1-z0]])
    panel(m,wall(x,z,u,v),0,top-1.3,w,2.1,.3,pale);
}

export function sheikhZayed(m) {
  const {detail,face}=m;
  // Cool white light that follows the moon, here without a phase.
  m.floodlight(0xdfe9ff,(code,x,y)=>code===water?.1:.72*Math.max(.55,1-Math.max(0,y)/260));
  block(m,-123,-52,-44,129.7,hallTop);
  block(m,-52,-35.5,-44,129.7,deck+2);
  block(m,84,96.6,-44,129.7,deck);
  block(m,-35.5,84,-44.2,-32,deck);
  block(m,-35.5,84,114.6,129.7,deck);
  block(m,-137,-123,29.5,53,hallTop-2);
  for(const z of [-52,120])block(m,-105.4,-82.6,z,z+12,hallTop+2);
  for(const z of [-52.4,107.5])block(m,78.4,102.4,z,z+23,deck+3);
  block(m,96.6,102.2,16.5,63.6,deck+4);
  // Floor of the court with the flowers of its mosaic along the edges.
  face(pale,[-35.5,base,114.6],[84,base,114.6],[84,base,-32],[-35.5,base,-32]);
  if(detail) {
    const petal=(x,z,a,l,w,col)=>{
      const c=Math.cos(a),s=Math.sin(a),q=(u,v)=>[x+u*c-v*s,base+.12,z+u*s+v*c];
      face(col,q(0,0),q(l*.5,w),q(l,0),q(l*.5,-w));
    };
    for(const [x,z,k] of [[24,41,1.5],[-22,-19,1.2],[70,-19,1.2],[-22,101,1.2],[70,101,1.2],[24,-20,1],[24,102,1],[-24,41,1],[72,41,1]])
      for(let i=0;i<8;i++) {
        const a=i*tau/8;
        petal(x+3*k*Math.cos(a),z+3*k*Math.sin(a),a,7*k,1.7*k,bloom);
        petal(x+10*k*Math.cos(a+.39),z+10*k*Math.sin(a+.39),a+1.1,9*k,1.1*k,vine);
      }
  }
  for(const [x,z,u,v,w] of [[-35.5,41,1,0,136],[84,41,-1,0,136],[24,-32,0,1,112],[24,114.6,0,-1,112]])arcade(m,x,z,u,v,w,7,base,10.6);
  for(const [x,z,u,v,w] of [[96.6,-3,1,0,38],[96.6,85.5,1,0,43],[-2,-44.2,0,-1,158],[-2,129.7,0,1,158],[-123,-7,-1,0,70],[-123,90,-1,0,74]])arcade(m,x,z,u,v,w,7,-3,16);
  // The three gates: a tall arch in a block of its own.
  arcade(m,102.2,40,1,0,46,15.4,-3,20);
  for(const [z,v] of [[-52.4,-1],[130.5,1]])arcade(m,90.4,z,0,v,24,12,-3,17);
  onion(m,-94.8,40.4,16.2,hallTop-1,45,75,85,detail?28:12);
  for(const z of [84.9,-7.7])onion(m,-91.6,z,12.2,hallTop-1,38.5,58,65,detail?24:10);
  for(const [x,z,r] of middle)onion(m,x,z,r,x<-60||x===-50.5?hallTop-1:deck,31,43.5,50,detail?14:6);
  for(const [x,z] of small)onion(m,x,z,4.7,x<-50?hallTop-1:deck-1,x<-50?28:24,x<-50?36.6:33,x<-50?43:39,detail?8:4);
  for(const [x,z] of minarets)minaret(m,x,z);
  // Still pools beside the outer arcades.
  m.drape(()=>{
    for(const [x0,x1,z0,z1] of [[-78,76,-72,-52],[-78,76,138,158],[108,128,-26,14],[108,128,67,106]]) {
      const nx=Math.ceil((x1-x0)/26),nz=Math.ceil((z1-z0)/26);
      for(let i=0;i<nx;i++)for(let j=0;j<nz;j++) {
        const a=x0+(x1-x0)*i/nx,b=x0+(x1-x0)*(i+1)/nx,c=z0+(z1-z0)*j/nz,d=z0+(z1-z0)*(j+1)/nz;
        face(water,[a,.7,d],[b,.7,d],[b,.7,c],[a,.7,c]);
      }
    }
  });
}

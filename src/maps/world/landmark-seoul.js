// Three towers of Seoul: N Seoul Tower on Namsan, Lotte World Tower and the
// golden 63 Building. Outlines from OpenStreetMap, heights from the owners.
import { glow, panel, prism, sides, tau } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, chance, edges, haze, outwards, rect } from './landmark-tower-kit.js';

// Concrete shaft with a stack of decks, 135.7 metres, and a lattice mast of
// 101 metres on top. It stands on a summit, so its foot goes deep.
export function nSeoulTower(m) {
  const {detail,night,beam,face}=m, n=detail?24:10, white=0xdcdcd6, concrete=0xc3c0b8, glass=0x54707e;
  const lit=(day,tone=0xffe2ae)=>night?glow(tone):day;
  // Terraces of the lower building follow the ridge.
  prism(m,outwards([[-35.9,.2],[-22.7,-20.1],[-26.9,-34.3],[11.8,-44.7],[23.2,-18.2],[32.2,-11.2],[36,8.7],[31.7,14.9],[-26.9,30.9]]),-12,3.6,0xb3aea2,0xa39e90);
  prism(m,outwards([[-22,-3],[-20,-29],[10,-37],[19,-16],[24,2],[20,12],[-20,21]]),3.6,7.4,0x8b7a66,0x9b978a);
  if(detail)edges(outwards([[-22,-3],[-20,-29],[10,-37],[19,-16],[24,2],[20,12],[-20,21]]),(p,w)=>{
    for(let i=0;i<Math.floor(w/3);i++)panel(m,p,(i+.5)*3-w/2,4.2,2.2,2.4,.1,(i%3)?glass:lit(glass));
  });
  lathe(m,0,0,[[3,12.8],[10.5,12.8,lit(0x6f868f)],[11.2,13.4,white],[12,5.2,0xa8a59b]],n);
  // Vertical ribs run up the shaft.
  lathe(m,0,0,[[0,4.7],[45,4.7,concrete],[45,6,white],[49.5,6,white],[49.5,4.7,white],[88,4.7,concrete]],detail?16:8,false);
  if(detail)for(let i=0;i<8;i++) { const a=tau*i/8,x=4.75*Math.sin(a),z=4.75*Math.cos(a);beam([x,12,z],[x,88,z],.3,0xa9a69e); }
  const blue=night?glow(0x4f8fe0):0x8c9ba2;
  lathe(m,0,0,[[84,4.7],[88,8.2,white],[89.4,11.8,white],[92.4,12,lit(glass)],[93.2,12.4,white],[96.2,12.2,lit(glass)],[97,12.4,white],[99.6,11.6,lit(glass,0xdfe8ee)],[100.4,8.6,white],[103.6,8.6,lit(glass)],[104.4,9,white],[108,8.4,blue],[109.2,8.7,white],[112,6,white],[113,4.9,white],[131,4.6,concrete],[132,6,white],[135.7,6,blue],[136.2,2.6,white]],n);
  if(detail)for(let i=0;i<24;i++) {
    const a=tau*i/24,p=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
    beam(p(11.9,89.4),p(12.2,99.6),.16,white);
  }
  // Mast in red and white, with rows of aerials.
  const mast=[[136,2.4],[158,2.1],[180,1.7],[202,1.2],[222,.7],[236.7,.15]], bands=[0xc2452f,0xe8e6e0];
  mast.slice(1).forEach(([Y,r],i)=>{
    const [y,q]=mast[i],parts=detail?2:1;
    for(let k=0;k<parts;k++) {
      const a=y+(Y-y)*k/parts,b=y+(Y-y)*(k+1)/parts,ra=q+(r-q)*k/parts,rb=q+(r-q)*(k+1)/parts;
      if(!detail) { lathe(m,0,0,[[a,ra],[b,rb,bands[i%2]]],4);continue; }
      for(let j=0;j<4;j++) {
        const p=(h,s,o)=>[s*Math.sin(tau*(j+o)/4),h,s*Math.cos(tau*(j+o)/4)];
        beam(p(a,ra,0),p(b,rb,0),.22,bands[(i*2+k)%2]);beam(p(a,ra,0),p(b,rb,1),.12,bands[(i*2+k)%2]);beam(p(a,ra,1),p(b,rb,0),.12,bands[(i*2+k)%2]);
      }
      lathe(m,0,0,[[a,ra*.55],[b,rb*.55,bands[(i*2+k)%2]]],5);
      face(0xd8d6cf,...[0,1,2,3].map(j=>[(ra+.9)*Math.sin(tau*j/4),a,(ra+.9)*Math.cos(tau*j/4)]));
    }
  });
  lathe(m,0,0,[[236,.1],[236.4,.5,lit(0xc2452f,0xff4030)],[236.7,.1,lit(0xc2452f,0xff4030)]],4);
  // The older lattice mast next to it has splayed legs and ends 110 metres up,
  // as high as the lower decks of the tower.
  const leg=[[-12,10.6],[9,7.6],[27,4.2],[40,2.8],[58,2.2],[77,1.8],[93,1.3],[110,.2]];
  const q=(i,j)=>[-68+leg[i][1]*[-1,1,1,-1][j%4],leg[i][0],5+leg[i][1]*[1,1,-1,-1][j%4]];
  for(let i=1;i<leg.length;i++) {
    const c=bands[(i+1)%2], open=i<(detail?6:3);
    if(!open) { lathe(m,-68,5,[[leg[i-1][0],leg[i-1][1]*.7],[leg[i][0],leg[i][1]*.7,c]],4,false);continue; }
    for(let j=0;j<4;j++) {
      beam(q(i-1,j),q(i,j),detail?.34:.6,c);beam(q(i-1,j),q(i,j+1),.2,c);
      if(detail) { beam(q(i-1,j+1),q(i,j),.2,c);beam(q(i,j),q(i,j+1),.3,c); }
    }
    // Two landings carry dishes and aerials.
    if(i<3)m.box(-68,leg[i][0],5,2*leg[i][1]+1.6,.7,2*leg[i][1]+1.6,0xd8d6cf);
  }
  lathe(m,-68,5,[[109.4,.2],[110,.5,lit(0xc2452f,0xff4030)],[110.4,.2,lit(0xc2452f,0xff4030)]],4);
}

// A square with two round and two sharp corners tapers in one long curve. A
// seam at each sharp corner opens near the top into two shells.
export function lotteWorldTower(m) {
  const {detail,face,night,beam}=m, H=554.2, body=497;
  const share=y=>1-.845*(Math.max(0,y)/H)**1.55;
  const half=detail?11:5;
  // One shell from seam to seam, as shares of the half width: s along the
  // line between the seams, t across it.
  const side=Array.from({length:half},(_,i)=>{
    const a=Math.PI*(i/(half-1)-.5), s=Math.sin(a), k=1/(Math.abs(s)**1.32+Math.cos(a)**1.32)**(1/1.32);
    return [s*k*46,Math.cos(a)*k*41.6];
  });
  const e=[.926,.378], f=[-.378,.926];
  const gap=y=>y<body?1.3:1.3+4.4*((y-body)/(H-body))**1.3;
  const shell=(y,k)=>side.map(([s,t])=>{ const q=share(y),u=s*q,v=k*Math.max(gap(y),t*q+gap(y)); return [u*e[0]+v*f[0],y,u*e[1]+v*f[1]]; });
  const glass=[0xa9bcc6,0x9fb4bf,0xb4c5cd,0x97adb9], frame=0xdfe5e7, rows=detail?56:14;
  const Y=j=>j===0?-6:body*j/rows;
  for(const k of sides) {
    let low=shell(Y(0),k);
    for(let j=0;j<rows;j++) {
      const high=shell(Y(j+1),k), belt=detail?[17,31,43].includes(j):[4,8,11].includes(j);
      for(let i=0;i<half-1;i++) {
        const q=[low[i],low[i+1],high[i+1],high[i]], lit=night&&(!detail||chance(i,j,k)<.24);
        const col=lit?glow(!detail?haze(i,j,k,[0x67655a,0x62655f,0x616c70,0x6d6857]):(i+j)%3?0xf0dcae:0xd6e4ea):belt?0x7f949f:glass[(i*3+j*2+(k>0?1:0))%4];
        if(k>0)face(col,...q);else face(col,q[1],q[0],q[3],q[2]);
      }
      low=high;
    }
    // White fins follow the curve between the storeys.
    for(let i=0;i<half;i++)if(detail||i===0||i===half-1) {
      const parts=detail?14:5;
      for(let j=0;j<parts;j++) {
        const o=q=>{ const p=q[i],r=Math.hypot(p[0],p[2]);return [p[0]*(1+.25/r),p[1],p[2]*(1+.25/r)]; };
        beam(o(shell(j?body*j/parts:-6,k)),o(shell(body*(j+1)/parts,k)),i===0||i===half-1?.5:.22,night&&(i===0||i===half-1)?glow(0xdbe8f2):frame);
      }
    }
    // The shells run on past the roof as an open lattice crown.
    const crown=detail?5:2;
    for(let j=0;j<crown;j++) {
      const a=shell(body+(H-body)*j/crown,k),b=shell(body+(H-body)*(j+1)/crown,k);
      for(let i=0;i<half-1;i++) {
        const q=[a[i],a[i+1],b[i+1],b[i]], col=night?glow((i+j)%2?0xcfe3f2:0xeef4f6):glass[(i+j)%4];
        const r=night?glow(0x9fb9cc):0x8497a1;
        if(k>0) { face(col,...q);face(r,...q.map(p=>[p[0]-f[0]*.5,p[1],p[2]-f[1]*.5]).reverse()); }
        else { face(col,q[1],q[0],q[3],q[2]);face(r,...q.map(p=>[p[0]+f[0]*.5,p[1],p[2]+f[1]*.5])); }
        if(detail) { beam(a[i],b[i+1],.2,frame);beam(a[i+1],b[i],.2,frame); }
      }
    }
    const rim=shell(H,k);
    for(let i=0;i<half-1;i++)beam(rim[i],rim[i+1],.35,night?glow(0xeef4f6):frame);
  }
  // Dark glass in the two seams, and the roof between the shells.
  const steps=detail?14:5;
  for(const s of sides)for(let j=0;j<steps;j++) {
    const a=body*j/steps-(j?0:6),b=body*(j+1)/steps,i=s>0?half-1:0,q=(y,k)=>{ const p=shell(y,k)[i];return [p[0]-s*e[0]*.8,y,p[2]-s*e[1]*.8]; };
    const c=night?glow(0xe9dcb8):0x5b707c;
    if(s>0)face(c,q(a,1),q(a,-1),q(b,-1),q(b,1));else face(c,q(a,-1),q(a,1),q(b,1),q(b,-1));
  }
  const roof=[...shell(body,1),...shell(body,-1).reverse()];
  for(let i=1;i<roof.length-1;i++)face(0x8f9ba0,roof[0],roof[i],roof[i+1]);
  // Core of the observation storeys, up to the lantern.
  lathe(m,0,0,[[body,7],[524,5.4,night?glow(0xf4e6c4):0x7e929c],[525,2,0xaab4b8]],detail?12:6);
}

// Gold glass from top to bottom. The long walls sweep out towards the foot.
export function building63(m) {
  const {detail,face,night}=m, H=249, w=60.4;
  const depth=y=>13.3+8.6*Math.max(0,1-Math.max(0,y)/125)**2.1;
  // The glass is one smooth sheet: it only grows lighter towards the sky.
  // Panes of different shades between the storey lines would look like bricks.
  const rows=detail?63:16, cols=detail?16:5, dark=0x3f4143;
  const shade=(t,k=1)=>[[0xb4,0xda],[0x86,0xb2],[0x48,0x6c]].reduce((c,[a,b])=>c*256+Math.round((a+(b-a)*t)*k),0);
  for(let j=0;j<rows;j++) {
    const y=j?H*j/rows:-12, Y=H*(j+1)/rows, a=depth(y), b=depth(Y);
    for(const s of sides) {
      for(let i=0;i<cols;i++) {
        const u=w*(i/cols-.5),v=w*((i+1)/cols-.5),lit=night&&(!detail||chance(i,j,s)<.2);
        const c=lit?glow(!detail?haze(i,j,s,[0x71603b,0x695836,0x77623a,0x645638]):(i+j)%3?0xf6cf83:0xf3e2b8):shade(j/rows);
        if(s>0)face(c,[u,y,a],[v,y,a],[v,Y,b],[u,Y,b]);else face(c,[v,y,-a],[u,y,-a],[u,Y,-b],[v,Y,-b]);
      }
      const x=s*w/2,q=[[x,y,a],[x,y,-a],[x,Y,-b],[x,Y,b]];
      if(s>0)face(shade(j/rows),...q);else face(shade(j/rows),q[1],q[0],q[3],q[2]);
    }
  }
  // Strips which lie on the long walls, from u to v, and on the narrow ones.
  const long=(y,h,u,v,c,o=.25)=>{ const d=depth(y)+o,D=depth(y+h)+o;for(const s of sides)face(c,[s*u,y,s*d],[s*v,y,s*d],[s*v,y+h,s*D],[s*u,y+h,s*D]); };
  const narrow=(y,h,c)=>{ const d=depth(y),D=depth(y+h),x=w/2+.12;for(const s of sides)face(c,[s*x,y,s*d],[s*x,y,-s*d],[s*x,y+h,-s*D],[s*x,y+h,s*D]); };
  // Every storey shows as a thin line.
  if(detail)for(let j=1;j<rows;j++)long(H*j/rows,.35,-w/2,w/2,shade(j/rows,.93),.12);
  // Two pairs of dark belts cross the narrow sides, 81 and 151 metres up. A
  // band of windows runs round below the top, with a slot over it.
  for(const y of [78.6,82.4,148.6,152.4])narrow(y,1.8,dark);
  long(235.7,2.2,-w/2,w/2,0x53616c);narrow(235.7,2.2,0x53616c);long(240.2,1.8,-22,24,dark);
  face(0x8d8576,[-w/2,H,13.3],[w/2,H,13.3],[w/2,H,-13.3],[-w/2,H,-13.3]);
  // Up the middle of each narrow side goes a core of grey glass between two
  // dark grooves.
  for(const s of sides) {
    m.box(s*w/2,-12,0,.5,H+12.6,10.6,dark);
    m.box(s*(w/2-1),-12,0,2.9,H+14.6,7,0x7c8285);
  }
  m.box(0,H,0,40,3.6,13,0x9b8a68);
  if(detail)for(const x of [-14,0,14])m.box(x,H+3.6,0,5,2,6,0x857a66);
  const low={wall:0xb49a70,roof:0x9f9a8e,glass:[0x7f7156,0x8a7a5c],floor:5,sill:.4,band:0xbfa67c,bay:5,open:.7,pier:0xbfa67c,lit:.3,far:4};
  block(m,rect(-67.6,-38,-79,68),-12,15,low,2);
  block(m,rect(-38,-30.4,-14,9),-12,14,low,5);
}

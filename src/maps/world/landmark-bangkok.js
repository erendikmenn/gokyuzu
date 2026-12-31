// Bangkok: Wat Arun, the temple of the Emerald Buddha, the Chakri hall of the
// Grand Palace and King Power MahaNakhon. Plans from OpenStreetMap.
import { glow, panel, sides, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { flight, moved, terrace, turned } from './landmark-eaves.js';
import { chance, outwards } from './landmark-tower-kit.js';

const gold=0xc99a3f, bright=0xdcb45c;

// Square with stepped corners, the plan of every Thai tower. r is half the width.
const steps=[[-.58,1],[.58,1],[.58,.8],[.8,.8],[.8,.58]], plain=[[-.62,1],[.62,1],[.82,.82]];
const redent=(r,y,x,z,fine)=>[0,1,2,3].flatMap(k=>(fine?steps:plain).map(([u,v])=>{
  const [a,b]=[[u,v],[v,-u],[-u,-v],[-v,u]][k];return [x+a*r,y,z+b*r];
}));
// Rings from the bottom up as [height, half width, colour of the wall below].
function stack(m,x,z,rows,fine=m.detail) {
  // Lesser towers are square from a distance.
  const plan=(r,y)=>m.detail||rows[0][1]>6?redent(r,y,x,z,fine):[[1,1],[1,-1],[-1,-1],[-1,1]].map(([u,v])=>[x+u*r*.88,y,z+v*r*.88]);
  let low=plan(rows[0][1],rows[0][0]);
  for(const [i,[y,r,col]] of rows.slice(1).entries()) {
    if(Math.abs(y-rows[i][0])+Math.abs(r-rows[i][1])<1e-6)continue;
    const high=plan(r,y);
    m.skin(low,high,col,false);low=high;
  }
  const [y,r,col]=rows.at(-1);
  if(r>.4)low.forEach((q,i)=>m.face(col,[x,y,z],q,low[(i+1)%low.length]));
}
// A sloping wall in bands that step out and in, in the colours of the tiles.
function bands(m,y,Y,r,R,n,colours) {
  const rows=[], count=m.detail?n:Math.max(1,Math.round(n/4)), out=Math.min(.45,r*.05);
  for(let i=0;i<count;i++) {
    const a=y+(Y-y)*i/count,b=y+(Y-y)*(i+1)/count,q=r+(R-r)*(i+.5)/count,c=colours[i%colours.length];
    const o=i%2?out:0;
    rows.push([a,q+o,c],[b,q+o,c]);
  }
  return rows;
}
const porcelain=[0xcfc8b5,0xb3ad97,0xd8d2c1,0xa48a76,0xc5c0ae,0x8f9b8c];

export function watArun(m) {
  const {detail,face}=m, base=5.2;
  // Floodlights turn the porcelain golden after dark.
  const china=m.night?[0xa98a55,0x937747,0xb1925c,0x866a41,0xa08350,0x7f6a45].map(glow):porcelain;
  // Terrace over the river bank.
  terrace(m,outwards([[-29,29],[29,29],[29,-29],[-29,-29]]),-12,base,{stone:0xc3bcaa,floor:0xaaa494,rail:0xd6d0bf},sides.flatMap(s=>[[0,s*29,3],[s*29,0,3]]));
  // Central tower, 81.85 metres.
  stack(m,0,0,[...bands(m,base-.5,16,17.4,16.4,9,china),[16,13.6,china[1]],...bands(m,16,25.5,13.4,12.5,8,china),[25.5,10.2,china[1]],
    ...bands(m,25.5,33,10,9.2,6,china),[33,7.6,china[1]],...bands(m,33,45,7.3,6.9,8,china),
    ...bands(m,45,53,6.9,7.2,6,china),...bands(m,53,61,7.1,6.1,6,china),...bands(m,61,67,6,4.6,5,china),...bands(m,67,71,4.3,2.6,3,china),[71.6,1.2,gold]]);
  lathe(m,0,0,[[71.4,1.1],[74,.7,gold],[74.6,1.1,bright],[75.2,.6,bright],[81.85,.06,bright]],detail?10:5);
  if(detail)for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]])m.beam([0,75,0],[x*1.7,77.5,z*1.7],.2,bright);
  // Steep stairs on the four sides, and a niche with its own small tower.
  for(const [i,s] of [[0,1],[0,-1],[1,1],[1,-1]]) {
    const at=(u,y,r)=>i?[s*r,y,-s*u]:[s*u,y,s*r];
    for(const [r,y,R,Y] of [[20,base,16.2,16.05],[16,16,12.3,25.55]]) {
      const w=2.1,n=detail?9:1;
      for(let k=0;k<n;k++) {
        const a=k/n,b=(k+1)/n,q=t=>r+(R-r)*t,h=t=>y+(Y-y)*t;
        if(n===1)face(0xd3cdbd,at(-w,y,r),at(w,y,r),at(w,Y,R),at(-w,Y,R));
        else { face(0xb8b19f,at(-w,h(a),q(a)),at(w,h(a),q(a)),at(w,h(b),q(a)),at(-w,h(b),q(a)));face(0xddd7c8,at(-w,h(b),q(a)),at(w,h(b),q(a)),at(w,h(b),q(b)),at(-w,h(b),q(b))); }
      }
      // Cheeks close the sides down to the terrace below.
      for(const e of sides) { const u=e*(w+.05),c=[at(u,y-.3,r+.1),at(u,y-.3,R-1),at(u,Y,R-1),at(u,Y,R),at(u,y+.9,r+.1)];if(e<0)c.reverse();for(let k=1;k<4;k++)face(0xc8c1af,c[0],c[k],c[k+1]); }
    }
    const [x,,z]=at(0,0,7.6);
    m.box(x,33,z,i?2.6:4.6,8,i?4.6:2.6,china[0],i?2:3.6,i?3.6:2);
    const p=wall(x,z,i?s:0,i?0:s);
    panel(m,p,0,34,2,4.6,1.35,m.night?glow(0xd9a860):0x6d5a48);
    stack(m,x,z,[[41,1.7],[43,1.5,china[3]],[46,1.3,china[0]],[49.5,.9,china[1]],[52,.1,gold]],false);
  }
  // Four lesser towers at the corners, four pavilions between them.
  for(const s of sides)for(const t of sides) {
    const x=s*21,z=t*21;
    stack(m,x,z,[...bands(m,base-.3,9.4,4.6,4.2,3,china),...bands(m,9.4,14,3.5,3.1,4,china),...bands(m,14,19,2.7,2.4,4,china),
      ...bands(m,19,25,2.4,2.2,4,china),...bands(m,25,29,2,1.1,3,china),[30,.5,gold]],false);
    lathe(m,x,z,[[29.8,.45],[31,.5,bright],[34.5,.05,bright]],detail?6:4);
  }
  for(const [x,z] of [[0,23.4],[0,-23.4],[23.4,0],[-23.4,0]]) {
    stack(m,x,z,[...bands(m,base-.3,8.4,3.3,2.9,3,china)],false);
    m.box(x,8.4,z,3.6,5.4,3.6,china[0]);
    for(const s of sides) { panel(m,wall(x,z,0,s),0,8.7,1.7,3.8,1.9,m.night?glow(0xd9a860):0x6d5a48);panel(m,wall(x,z,s,0),0,8.7,1.7,3.8,1.9,m.night?glow(0xd9a860):0x6d5a48); }
    stack(m,x,z,[[13.6,2.6],[14.2,2.6,china[5]],[15.4,1.8,china[3]],[15.8,2,china[0]],[17.2,1.3,china[3]],[17.6,1.4,china[0]],[19.6,.6,china[1]],[24,.06,gold]],false);
  }
}

// Steep Thai roof with its ridge along x. Three slopes on each side, repeated
// at the ends lower and longer. field is framed by border.
const slopes=[[1,0,.7,.24],[.75,.29,.42,.57],[.47,.62,0,1]];
function thai(m,x,z,y,L,W,h,{field,border,gable=gold,levels=[[1,0],[.84,.1],[.66,.2]]}) {
  const {detail,face,night,beam}=m;
  for(const [len,up] of levels) {
    const l=L*len/2,Y=v=>y+h*up+h*v,edge=Math.min(1.3,W*.07);
    for(const s of sides) {
      const p=wall(x,z,0,s),e=wall(x+s*l,z,s,0);
      slopes.forEach(([a,b,c,d],i)=>{
        const A=a*W/2,C=c*W/2,at=t=>[Y(b+(d-b)*t),A+(C-A)*t];
        const quad=(u,t,T,off,col)=>{ const [f,g]=at(t),[q,r]=at(T);face(col,p(-u,f+off,g+off),p(u,f+off,g+off),p(u,q+off,r+off),p(-u,q+off,r+off)); };
        quad(l,0,1,0,border);
        const t=edge/Math.hypot(A-C,h*(d-b));
        quad(l-edge,t,i===2?1:1-t*.6,.07,field);
        // Underside of the eaves, and the gable.
        const in0=i?slopes[i-1][2]*W/2:A-1.6,y0=i?Y(slopes[i-1][3]):Y(0)+.3;
        face(night?glow(0xc98f45):0x7d3a2b,p(l,Y(b),A),p(-l,Y(b),A),p(-l,y0,in0),p(l,y0,in0));
        const c2=night?glow(0xd6a64e):i===1?bright:gable;
        if(C>0)face(c2,e(-A,Y(b)),e(A,Y(b)),e(C,Y(d)),e(-C,Y(d)));else face(c2,e(-A,Y(b)),e(A,Y(b)),e(0,Y(d)));
        if(detail)for(const k of sides)beam(e(k*A,Y(b)),e(k*C,Y(d)),.22,bright);
      });
      // Horn at the end of the ridge.
      const tip=e(0,Y(1)+2.4,.9);if(detail)beam(e(0,Y(1)-.1),tip,.18,bright);
    }
  }
}
// White hall with gilt columns and tall windows.
function hall(m,x,z,y,L,W,h,nx,nz,col=0xd8cfae) {
  const {detail,night}=m;
  m.box(x,y,z,L,h,W,col);
  for(const s of sides)for(const [p,l,n] of [[wall(x,z+s*W/2,0,s),L,nx],[wall(x+s*L/2,z,s,0),W,nz]]) {
    const c=detail?n:Math.max(1,Math.round(n/3));
    for(let i=0;i<c;i++) {
      const u=(i+.5)*l/c-l/2;
      panel(m,p,u,y+h*.12,l/c*.4,h*.58,.1,night?glow(0xf0bd68):0x3e3a4e);
      if(detail)panel(m,p,u,y+h*.7,l/c*.5,h*.1,.2,gold);
    }
    for(let i=0;i<=c;i++)panel(m,p,(i/c-.5)*(l-1),y,detail?.9:1.4,h,.6,[gold,0xbfb8a0][i%2]);
    panel(m,p,0,y-.05,l,h*.08,.7,0xb9a67c);
  }
}
// Spire of tapering tiers on a square plan.
function spire(m,x,z,y,r,h,col=gold) {
  const rows=[[y,r]], n=m.detail?7:3;
  for(let i=0;i<n;i++) {
    const a=i/n,b=(i+1)/n,q=t=>r*(1-t)**1.25+.5*t;
    rows.push([y+h*.55*(a+.45/n),q(a)*.9,i%2?bright:col],[y+h*.55*(a+.55/n),q(b)*.95+.1,col],[y+h*.55*b,q(b),bright]);
  }
  stack(m,x,z,[...rows,[y+h*.72,.42,col],[y+h,.05,bright]],false);
}

export function watPhraKaew(m) {
  const {detail}=m, marble={stone:0xc9c4b6,floor:0xb3aea1,rail:0xd9d4c7};
  const blue={field:0x3b5d92,border:0xc77a2f}, orange={field:0xc46f2c,border:0x3e7350}, green={field:0x47775a,border:0xc77a2f};
  // Chapel of the Emerald Buddha.
  m.footing(()=>{
    terrace(m,outwards([[-43.5,53],[31,53],[31,18],[-43.5,18]]),-6,1.8,marble,[[-43.5,35.4,4],[31,35.4,4]]);
    hall(m,-6.2,35.4,1.8,56,19,11,11,3,0xc9a75c);
    // The open gallery round the chapel.
    for(let i=0;i<=(detail?13:5);i++)for(const s of sides)m.box(-6.2+(i/(detail?13:5)-.5)*60,1.8,35.4+s*12.2,detail?.8:1.2,8.4,detail?.8:1.2,0xd9d2be);
    thai(m,-6.2,35.4,10,66,27.5,19,{...blue,levels:detail?[[1,0],[.86,.09],[.7,.18]]:[[1,0],[.8,.14]]});
  },-6.2,35.4);
  // Upper terrace with the golden chedi, the library and the royal pantheon.
  m.footing(()=>{
    terrace(m,outwards([[-48,6],[47,6],[47,-33],[-48,-33]]),-6,2.6,marble,[[14.8,6,4],[47,-13.5,4]]);
    flight(m,14.8,8,10.5,.1,5.6,2.6,0xd8d3c6,0xc0bbad);
    const c=-32.4,z=-14.5;
    lathe(m,c,z,[[2.4,9.8],[4,9.8,gold],[4,8.9,gold],[5.6,8.8,bright],[5.6,7.9,gold],[7.4,7.8,gold],[8.2,8.3,bright],[9,7.5,gold],[11,6.9,gold],[14,6.2,bright],[17,5,gold],[19,3.4,gold],[19.4,2.2,bright],[21,2.2,gold],[21.4,2.7,bright],
      ...Array.from({length:detail?9:3},(_,i,)=>{ const t=(i+1)/(detail?9:3);return [21.4+11*t,2.4-1.75*t,i%2?bright:gold]; }),[40,.05,bright]],detail?24:10);
    m.box(-11.8,2.6,z,17,1.6,17,marble.stone);
    hall(m,-11.8,z,4.2,11.5,11.5,10,3,3,0x6f7f6a);
    for(const s of sides)for(const t of sides)for(const k of detail?[-1,0,1]:[0]) { m.box(-11.8+s*7,4.2,z+t*(2.4+k*2.2),.7,9.6,.7,bright);m.box(-11.8+t*(2.4+k*2.2),4.2,z+s*7,.7,9.6,.7,bright); }
    spire(m,-11.8,z,13.6,8.6,25);
    // Cross-shaped pantheon with a tower over the middle.
    const x=14.8;
    hall(m,x,z,2.6,40,11,9.5,8,2,0x8f8a68);hall(m,x,z,2.6,12,26,9.5,2,5,0x8f8a68);
    thai(m,x,z,11.3,46,15,11.5,{...green,levels:detail?undefined:[[1,0],[.74,.16]]});
    turned(m,x,z,p=>thai(p,0,0,11.3,31,15,11.5,{...green,levels:detail?undefined:[[1,0],[.74,.16]]}));
    stack(m,x,z,[[20,3.4],[25,3.1,0x7d8f72],[25,2.6,gold],...bands(m,25,34,2.6,1.5,5,[0x8f9c7c,gold]),[36,.5,gold],[41,.05,bright]],false);
    // Two gilt chedis at the head of the terrace.
    for(const s of sides)lathe(m,35.6,-13+s*16.6,[[2.4,3.6],[4.4,3.6,0xc9bfa2],[4.4,3,gold],[7,2.6,gold],[8,2.8,bright],[11,1.6,gold],[12,1,bright],[18.5,.05,bright]],detail?12:6);
  },1,-13.5);
  // Second hall in the north and the row of eight coloured towers.
  m.footing(()=>{
    m.box(26.4,-6,-54.5,25.4,3.2,12.4,0xb9a67c);
    hall(m,26.4,-54.5,-3,24,11,12,5,2);
    thai(m,26.4,-54.5,8.2,30,15.5,11,{...orange,levels:detail?undefined:[[1,0],[.74,.16]]});
  },26.4,-54.5);
  const tints=[0xb9b4a6,0x8294a0,0xb58a86,0x8c9a72,0x9c8a9e,0x7f93a5,0xb0885e,0xa7a294];
  [67.8,48.8,34.5,16,-1.2,-20.9,-38.6,-58.5].forEach((z,i)=>m.footing(()=>{
    const c=[tints[i],porcelain[0]];
    stack(m,57.5,z,[...bands(m,-5,3.5,3.8,3.4,2,c),...bands(m,3.5,8,3,2.6,3,c),...bands(m,8,15,2.2,2.1,4,c),...bands(m,15,20,2,1.1,3,c),[21,.5,gold],[24,.05,gold]],false);
  },57.5,z));
}

// Audience hall of 1882: a European palace under three Thai spires.
export function chakriMahaPrasat(m) {
  const {detail,night}=m, cream=0xdad0b3, trim=0xeee7d3;
  const wing=(x,z,w,d,h,nx,nz)=>{
    m.box(x,-6,z,w,h+6,d,cream);
    for(const s of sides)for(const [p,l,n] of [[wall(x,z+s*d/2,0,s),w,nx],[wall(x+s*w/2,z,s,0),d,nz]]) {
      const c=detail?n:Math.max(1,Math.round(n/3));
      for(let j=0;j<3;j++) {
        const y=[.6,6,11.6][j];
        for(let i=0;i<c;i++) {
          const u=(i+.5)*l/c-l/2;
          panel(m,p,u,y+.6,l/c*.45,3.5,.1,night&&chance(i,j,Math.round(x+60))<.6?glow(0xf0cd8c):[0x5d6a62,0x64706a][(i+j)%2]);
          if(detail)panel(m,p,u,y+4.1,l/c*.55,.5,.25,trim);
        }
        panel(m,p,0,y+4.9,l,.5,.45,trim);
      }
      if(detail)for(let i=0;i<=c;i++)panel(m,p,(i/c-.5)*(l-.8),0,.7,h,.3,trim);
      panel(m,p,0,h,l,1,.3,trim);
    }
  };
  const roof={field:0x4d7a55,border:0xc7762d};
  wing(0,0,86,12.6,17,20,3);
  for(const [x,d,z,r,h] of [[0,21,-1,1.15,1.2],[-37,18,0,1,1],[37,18,0,1,1]]) {
    const w=13*r;
    wing(x,z,w,d,18,3,5);
    // Crossing roofs, a stepped base over them and the spire.
    thai(m,x,z,18.6,w+7,w*.86,10*h,{...roof,levels:detail?undefined:[[1,0],[.74,.16]]});
    turned(m,x,z,p=>thai(p,0,0,18.6,d+7,w*.86,10*h,{...roof,levels:detail?undefined:[[1,0],[.74,.16]]}));
    spire(m,x,z,25.5,4.6*r,24*h);
  }
  // Lean roofs over the wings between the pavilions.
  for(const s of sides)moved(m,s*18.8,0,p=>thai(p,0,0,18,24,14.4,8,{...roof,levels:detail?[[1,0],[.8,.12]]:[[1,0]]}));
  // Double stair and porch in front, facing the lawn in the north.
  m.box(0,-6,-14,15,12,7,cream);
  for(const s of sides) {
    const n=detail?8:2;
    for(let i=0;i<n;i++)m.box(s*(7.5+(i+.5)*9/n),-6,-14.6,9/n,6+5.6*(1-i/n),4.6,i%2?trim:cream);
  }
  for(let i=0;i<4;i++)m.box((i-1.5)*4.3,6,-16.4,.9,6,.9,trim);
  m.box(0,12,-14,15.4,1.2,7.4,trim);
}

// A plain glass tower, 39.4 metres square and 314.2 high. A spiral of missing
// pixels winds round it from the street to the roof.
export function mahaNakhon(m) {
  const {detail,face,night}=m, H=314.2, half=19.7, n=detail?11:6, rows=detail?62:26;
  const s=2*half/n, y=j=>j<0?-6:H*j/rows, wrap=v=>v-4*Math.round(v/4);
  const depth=(i,k,j)=>{
    const u=(i+.5)/n-.5,v=(k+.5)/n-.5,h=y(j)+H/rows/2;
    if(h<28||h>46&&h<76)return 0;
    // Quarters round the plan, from the south over the east.
    const q=Math.atan2(u,v)/(Math.PI/2),d=Math.abs(wrap(q-(h-90)/40));
    const top=Math.max(0,(h-235)/79),wide=.62+.75*top,most=(.1+.2*top)*n;
    if(d>wide)return 0;
    return Math.round(most*(1.25-d/wide)*(.45+.9*chance(Math.round(q*(detail?7:3)),j,3)));
  };
  const grid=Array.from({length:rows},(_,j)=>Array.from({length:n*n},(_,c)=>{
    const i=c%n,k=c/n|0;return Math.min(i,n-1-i,k,n-1-k)>=depth(i,k,j);
  }));
  // Only what hangs together with the core stays.
  const mid=n>>1,kept=new Set(),queue=[[mid,mid,0]],key=(i,k,j)=>(j*n+k)*n+i;
  const solid=(i,k,j)=>i>=0&&k>=0&&j>=0&&i<n&&k<n&&j<rows&&grid[j][k*n+i];
  while(queue.length) {
    const [i,k,j]=queue.pop();
    if(!solid(i,k,j)||kept.has(key(i,k,j)))continue;
    kept.add(key(i,k,j));
    queue.push([i+1,k,j],[i-1,k,j],[i,k+1,j],[i,k-1,j],[i,k,j+1],[i,k,j-1]);
  }
  const has=(i,k,j)=>i>=0&&k>=0&&j>=0&&i<n&&k<n&&j<rows&&kept.has(key(i,k,j));
  const glass=[0x7f929d,0x879aa4,0x788b97], edge=0xb9c3c6;
  for(let j=0;j<rows;j++)for(let k=0;k<n;k++)for(let i=0;i<n;i++) {
    if(!has(i,k,j))continue;
    const x=-half+i*s,z=-half+k*s,X=x+s,Z=z+s,a=j?y(j):-6,b=y(j+1);
    // Pixels cut into the block show balconies and light behind them.
    const deep=Math.min(i,k,n-1-i,n-1-k)>0;
    const c=e=>{ const lit=night&&chance(i*3+e,j,k)<(deep?.55:.24);return lit?glow(chance(k,i+e,j)<.7?0xf3d9a2:0xd5e1e8):deep?[0x9fadb3,0xa8b4b8][(i+j)%2]:glass[(i+k+j*2+e)%3]; };
    if(!has(i,k+1,j))face(c(0),[x,a,Z],[X,a,Z],[X,b,Z],[x,b,Z]);
    if(!has(i+1,k,j))face(c(1),[X,a,Z],[X,a,z],[X,b,z],[X,b,Z]);
    if(!has(i,k-1,j))face(c(2),[X,a,z],[x,a,z],[x,b,z],[X,b,z]);
    if(!has(i-1,k,j))face(c(3),[x,a,z],[x,a,Z],[x,b,Z],[x,b,z]);
    if(!has(i,k,j+1))face(j===rows-1?0x8f989a:edge,[x,b,Z],[X,b,Z],[X,b,z],[x,b,z]);
    if(j&&!has(i,k,j-1))face(night?glow(0xb99a68):0x8d989d,[x,a,z],[X,a,z],[X,a,Z],[x,a,Z]);
  }
}

// Two London glass buildings, using actual changes of section and separate
// facet colours so they work without textures, transparency or environment maps.
import { glow, prism, tau } from './landmark-architecture.js';

const alloy=0xbed0d5, edge=0x314b60, shadow=0x243749, ice=0xd1e9f3;
const light=0xffdd95, steelBlue=0x47748d;
const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];

// The footprint corners and top levels of the eight curtain walls are read
// clockwise around the core, starting at the short south-west sheet.
const base=[
  [-34.07,9.49,235],[-16.05,22.53,309.6],[3.74,35.68,254],[20.93,24.98,290],
  [31.68,-8.76,309.6],[16.86,-26.28,252],[-2.15,-36.49,309.6],[-25.17,-15.78,260],
];
// The station's 14 m roof fits into the return between the two northeast
// sheets. A chord across the corner would cut through the station canopy.
const stationReturn=[15.77,-23.29];
const shardGlass=[0x678ba4,0x81acc2,0x62879c,0x38637f,0x86aec0,0x5d849b,0x91b7c6,0x6c96b3];
const sheen=[0x88a8bc,0x95becd,0x7799af,0x557e98,0xbed6d8,0x80a2b3,0xb7d0dc,0x90adbc];

// A flat taper, with an exposed lip beyond each joint and a recessed winter
// garden behind it. The crown breaks into open steel above the viewing decks.
function shardWall(m,i) {
  const {face,beam,detail,night}=m;
  const [x,z,top]=base[i],[X,Z]=i===4?stationReturn:base[(i+1)%8];
  const w=Math.hypot(X-x,Z-z), nx=(z-Z)/w,nz=(X-x)/w;
  const p=(u,y,d=0)=>{
    const scale=1-y*.002946;
    return [(x+(X-x)*u)*scale+nx*d,y,(z+(Z-z)*u)*scale+nz*d];
  };
  const sheet=(l,r,y,Y,d,col)=>face(col,p(l,y,d),p(r,y,d),p(r,Y,d),p(l,Y,d));
  const full=top>280, cut=Math.min(top,244.6);
  const n=detail?Math.max(4,Math.round(w/5.45)):1;
  const cap=night?glow(light):ice;
  sheet(0,1,0,cut,0,shadow);
  // Lobby glazing below the first offices, set behind a slender canopy.
  for(let k=0;k<n;k++) {
    sheet(k/n,(k+1)/n,0,10,.14,night?glow(0xf1ce92):edge);
    if(detail) {
      // Start above the 1.14 m plinth. At grade the two eastern sheets
      // share their boundaries with the station and the 70 m block.
      beam(p(k/n,1.14,.16),p(k/n,10,.16),.086,alloy);
      sheet(k/n,(k+.88)/n,6.7,9.7,.19,shardGlass[i]);
    }
  }
  sheet(0,1,10,11,.21,alloy);
  const rows=detail?69:10;
  for(let j=0;j<rows;j++) {
    const y=11+(cut-11)*j/rows,h=(cut-11)/rows;
    const mech=detail&&(j===27||j===49||j===64);
    for(let k=0;k<n;k++) {
      const a=.032+.959*k/n, b=.032+.959*(k+1)/n;
      const v=(j*29+13*k+i*53+j*k*3)%31;
      const lit=night&&(v<(y<103?11:3)||j===rows-2);
      let col=lit?glow(v%2?0xdeae65:0xbcdbdf):v<8?sheen[i]:shardGlass[i];
      if(mech)col=edge;
      sheet(a,b,y,y+h-.135,.16,col);
    }
    if(detail)sheet(.032,.991,y+h-.13,y+h,.19,mech?alloy:steelBlue);
  }
  if(detail) {
    const count=Math.ceil(w/1.6);
    for(let j=0;j<=count;j++) {
      const u=.032+.959*j/count;
      beam(p(u,11,.205),p(u,cut,.205),j%3?.05:.073,steelBlue);
    }
    for(const y of [11.15,102.8,111.4,173.4,231.7]) {
      sheet(.032,.991,y,y+.51,.24,y===111.4?ice:edge);
      if(y<103)beam(p(0,y,.25),p(1,y,.25),.25,alloy);
    }
    for(const y of [104,206]) {
      const a=p(.42,y,.53);
      m.tower(...a,.41,.66,.34,night?glow(0xff4932):0xb55742,5);
    }
  }
  const finish=full?top-5.9:top;
  if(full) {
    // Two unequal tips keep the individual glass fins legible against sky.
    const last=night?glow(0xffdc88):sheen[i];
    face(last,p(.031,finish,.21),p(.986,finish,.21),p(.98,top,.21));
    face(edge,p(.031,finish,.21),p(.98,top,.21),p(.031,finish+.48,.21));
  }
  const steps=Math.max(1,Math.round((finish-cut)/(detail?3.2:6)));
  if(finish>cut)for(let k=0;k<steps;k++) {
    const a=cut+(finish-cut)*k/steps,b=cut+(finish-cut)*(k+1)/steps;
    // Glazed louvres with a visible open strip and light steel transoms.
    sheet(.03,.99,a,a+(b-a)*.72,.174,k%2?shardGlass[i]:sheen[i]);
    sheet(.02,1,a,a+.45,.23,cap);
    if(detail) {
      beam(p(.02,a,.04),p(.98,b,.04),.114,cap);
      beam(p(.53,a,.24),p(.53,b,.24),.123,alloy);
    }
  }
  for(const u of [.028,.99]) {
    const h=u<.5?finish:top;
    beam(p(u,11,.24),p(u,cut,.24),.18,alloy);
    if(h>cut)beam(p(u,cut,.24),p(u,h,.24),.185,cap);
  }
}

export function theShard(m) {
  const {detail,tower,night,beam}=m;
  const lobby=[...base.slice(0,5),stationReturn,...base.slice(5)];
  prism(m,lobby.map(([x,z])=>[x*.996,z*.996]),-14,1.14,edge);
  const link=([x,z],y)=>[x*(1-y*.002946),y,z*(1-y*.002946)];
  const a=y=>link(stationReturn,y),b=y=>link(base[5],y);
  m.face(shadow,a(0),b(0),b(252),a(252));
  if(detail)for(let j=1;j<23;j++)beam(a(11*j),b(11*j),.092,alloy);
  for(let i=0;i<8;i++)shardWall(m,i);
  // A real hollow crown with a smaller, visible lift core and access decks.
  tower(0,226,0,7.65,17.92,6.75,shadow,8);
  tower(0,243.92,0,4.72,11.08,4.31,edge,8);
  for(let j=0;j<7;j++) {
    const y=255+j*5.6, r=4.72-j*.39;
    tower(0,y,0,r,.32,r,night?glow(0xd19e58):alloy,8);
    if(detail&&j<6)for(let k=0;k<6;k++) {
      const a=k*tau/6, c=Math.cos(a),s=Math.sin(a);
      beam([c*(r-.36),y,s*(r-.36)],[c*(r-.72),y+5.61,s*(r-.72)],.145,edge);
    }
  }
}

// The Gherkin. Index pairs are height and radius. The z14 base, 8, 20,
// 37, 53 and 70 m sections constrain the lower half. Above the widest
// storeys the skin folds into a shallow glazed cap over the restaurant.
const profile=[
  [0,24.72],[8.3,25.51],[16.6,26.04],[24.9,26.73],[33.2,27.09],
  [41.5,27.73],[49.8,27.98],[58.1,28.13],[66.4,28.2],[74.7,28.08],
  [83,27.84],[91.3,27.31],[99.6,26.65],[107.9,25.77],[116.2,24.69],
  [124.5,23.36],[132.8,21.91],[141.1,20.27],[149.4,18.36],[157.7,16.14],
  [166,13.36],[172.1,10.38],[176.52,7.01],[179,3.65],
];
const glass=[0x6086a0,0x6088a1,0x7498ae,0x8db4c5,0xabc9d7,0x54819d,0x759db4,0x6794a8];
const wells=[0x28384c,0x22374d,0x365267,0x2a4255,0x3d596e,0x364858];
function facets(m,a,b,c,band,k,steps) {
  const colours=band?wells:glass;
  const col=i=>m.night&&!band&&(7*k+11*i)%23<4?glow(i%2?0xb1cdd8:0xc59351):colours[(7*k+i*3)%colours.length];
  if(!m.detail)return m.face(col(0),a,b,c);
  // Subdivide each triangular glazing panel in its own plane. The edges
  // shared by successive storeys remain coincident despite the twist.
  const q=(i,j)=>a.map((v,k)=>v+(b[k]-v)*i/steps+(c[k]-v)*j/steps);
  let n=0;
  for(let i=0;i<steps;i++)for(let j=0;j<steps-i;j++) {
    m.face(col(n++),q(i,j),q(i+1,j),q(i,j+1));
    if(i+j<steps-1)m.face(col(n++),q(i+1,j),q(i+1,j+1),q(i,j+1));
  }
}

export function gherkin(m) {
  const {face,detail,beam,night,tower}=m;
  // 18 nodes, half a bay of rotation every two storeys. Six bands follow
  // the inclined steel inward from the plaza and on past the broad waist.
  const node=(i,j,d=0)=>{
    const [y,r]=profile[j],a=tau*(i+j*.5)/18;
    return [Math.sin(a)*(r+d),y,Math.cos(a)*(r+d)];
  };
  tower(0,-12,0,23.6,20.36,23.6,night?glow(0xb48244):shadow,18);
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<18;i++) {
    const a=node(i,j),b=node(i+1,j),c=node(i,j+1),d=node(i+1,j+1);
    const band=i%3===0&&j<19;
    if(!j) {
      for(const p of [a,b])beam(p,c,.52,alloy);
      if(detail) {
        const h=mix(a,b,.5);
        face(steelBlue,mix(h,a,.86),mix(h,b,.86),mix(h,c,.82));
      }
      continue;
    }
    const k=19*i+31*j+i*j, steps=band||j>=20?2:3;
    facets(m,a,b,c,band,k,steps);
    facets(m,b,d,c,band,k+2,steps);
    if(detail) {
      beam(a,c,.179,band?alloy:ice);
      beam(b,c,.179,ice);
      const p=node(i,j,.052),q=node(i+1,j,.052);
      face(edge,p,q,[q[0],q[1]+.118,q[2]],[p[0],p[1]+.118,p[2]]);
    }
    if(j===19||j===20)beam(a,b,.24,night?glow(light):alloy);
  }
  const last=profile.length-1;
  for(let i=0;i<18;i++)face(ice,node(i,last),node(i+1,last),[0,180,0]);
}

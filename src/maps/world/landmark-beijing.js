// Modern Beijing: the CCTV loop, the CITIC Tower, the National Stadium and the
// opera house. Sizes published by the engineers, places from OpenStreetMap.
import { glow, sides, tau } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, chance, rect } from './landmark-tower-kit.js';

// Two towers lean 6 degrees towards each other in both directions. An L on
// the ground joins them round one corner, an L in the air round the other.
export function cctvHeadquarters(m) {
  const {detail,face,night}=m, W=80, D=83, a=46, b=50, c=58, d=46;
  const lean=Math.tan(6*Math.PI/180), base=45, deck=161;
  const glass=[0x8d99a0,0x86939b,0x949fa5], dark=0x4f5b63, brace=0x5c676e;
  // The four outer planes lean in, the inner ones run parallel to them.
  const X=[y=>-W+lean*y,y=>-W+lean*y+a,y=>W-lean*y-b,y=>W-lean*y];
  const Z=[y=>-D+lean*y,y=>-D+lean*y+c,y=>D-lean*y-d,y=>D-lean*y];
  const p=(i,j,y)=>[X[i](y),y,Z[j](y)];
  // The roof falls from 234 metres over the northern tower to 210.
  const roof=(i,j)=>{ let y=222;for(let k=0;k<4;k++)y=234-24*(X[i](y)-X[0](234)+Z[j](y)-Z[0](234))/(X[3](210)-X[0](234)+Z[3](210)-Z[0](234));return y; };
  const lerp=(u,v,t)=>u.map((q,k)=>q+(v[k]-q)*t);
  function side(A,B,C,E,seed,height) {
    const w=Math.hypot(B[0]-A[0],B[2]-A[2]);
    const n=[(A[2]-B[2])/w,0,(B[0]-A[0])/w];
    const q=(u,v,o=0)=>{ const s=lerp(lerp(A,B,u),lerp(E,C,u),v);return [s[0]+n[0]*o,s[1],s[2]+n[2]*o]; };
    const cols=Math.max(1,Math.round(w/(detail?14.5:29))), rows=Math.max(1,Math.round(height/(detail?17:34)));
    const storeys=detail?4:1, bays=detail?2:1;
    for(let j=0;j<rows*storeys;j++)for(let i=0;i<cols*bays;i++) {
      const u=i/cols/bays,U=(i+1)/cols/bays,v=j/rows/storeys,V=(j+1)/rows/storeys;
      const lit=night&&chance(i,j,seed)<.24;
      face(lit?glow(chance(j,i,seed)<.6?0xf2dba8:0xd3e0e8):glass[(i+j*2+seed)%3],q(u,v),q(U,v),q(U,V),q(u,V));
    }
    // The braces of the outer tube lie in the skin; more of them where the load is.
    const strip=(u,v,U,V,t)=>{
      const e=(U-u)*w,f=(V-v)*height,L=Math.hypot(e,f),x=f/L*t/w,y=-e/L*t/height;
      face(brace,q(u-x,v-y,.25),q(u+x,v+y,.25),q(U+x,V+y,.25),q(U-x,V-y,.25));
    };
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++) {
      const u=i/cols,U=(i+1)/cols,v=j/rows,V=(j+1)/rows,k=chance(i,j,seed+40);
      if((i+j)%2||detail&&k<.45)strip(u,v,U,V,.5);
      if(!((i+j)%2)||detail&&k>.6)strip(U,v,u,V,.5);
    }
  }
  const ring=(points,low,high,seed)=>points.forEach(([i,j],k)=>{
    const [I,J]=points[(k+1)%points.length],h=(s,t)=>typeof high==='function'?high(s,t):high;
    side(p(i,j,low),p(I,J,low),p(I,J,h(I,J)),p(i,j,h(i,j)),seed+k,(h(i,j)+h(I,J))/2-low);
  });
  // Anticlockwise from above, as every outward wall.
  const south=[[0,1],[2,1],[2,3],[3,3],[3,0],[0,0]], north=[[0,3],[3,3],[3,2],[1,2],[1,0],[0,0]];
  ring(south,-6,base,1);
  ring([[0,1],[1,1],[1,0],[0,0]],base,deck,11);
  ring([[2,3],[3,3],[3,2],[2,2]],base,deck,21);
  ring(north,deck,roof,31);
  const lid=(quads,y,col,down)=>{ for(const q of quads) { const r=q.map(([i,j])=>p(i,j,y(i,j)));face(col,...(down?r.reverse():r)); } };
  lid([[[1,1],[2,1],[2,0],[1,0]],[[2,1],[3,1],[3,0],[2,0]],[[2,2],[3,2],[3,1],[2,1]]],()=>base,0x9a9d9a);
  lid([[[0,2],[1,2],[1,1],[0,1]],[[0,3],[1,3],[1,2],[0,2]],[[1,3],[2,3],[2,2],[1,2]]],()=>deck,night?glow(0xb9a988):dark,true);
  lid([[[0,1],[1,1],[1,0],[0,0]],[[0,2],[1,2],[1,1],[0,1]],[[0,3],[1,3],[1,2],[0,2]],[[1,3],[2,3],[2,2],[1,2]],[[2,3],[3,3],[3,2],[2,2]]],roof,0x8f9391);
}

// A ritual vessel: 78 metres wide at the foot, 54 at the waist, 69 at the top.
export function citicTower(m) {
  const {detail,face,night,beam}=m, H=528, crown=512;
  const half=y=>{ const v=Math.max(0,y); return v<385?27+12*(1-v/385)**1.9:27+7.5*((v-385)/143)**1.7; };
  // A square with round corners, as shares of the half width.
  const flat=detail?5:2, bend=detail?3:2, shape=[];
  for(let k=0;k<4;k++) {
    const turn=([x,z])=>[[x,z],[z,-x],[-x,-z],[-z,x]][k];
    for(let i=0;i<=flat;i++)shape.push(turn([-.62+1.24*i/flat,1]));
    for(let i=1;i<bend;i++) { const t=Math.PI/2*i/bend;shape.push(turn([.62+.38*Math.sin(t),.62+.38*Math.cos(t)])); }
  }
  const n=shape.length, at=(y,o=0)=>shape.map(([x,z])=>[x*(half(y)+o),y,z*(half(y)+o)]);
  const glass=[0x7f98a6,0x768f9d,0x89a1ad], fin=0xc4cfd4, rows=detail?56:18;
  let low=at(-6);
  for(let j=0;j<rows;j++) {
    const Y=crown*(j+1)/rows,high=at(Y),belt=(j+1)%Math.round(rows/7)===0;
    for(let i=0;i<n;i++) {
      const k=(i+1)%n,lit=night&&chance(i,j)<.22;
      face(lit?glow(chance(j,i)<.6?0xf2dcab:0xd5e2ea):belt?0x5f7682:glass[(i+j*2)%3],low[i],low[k],high[k],high[i]);
    }
    low=high;
  }
  // Upright fins draw the profile; they light up at night.
  const parts=detail?16:6;
  for(let i=0;i<n;i+=detail?1:2)for(let j=0;j<parts;j++) {
    const a=at(j?H*j/parts:-6,.25)[i],b=at(H*(j+1)/parts,.25)[i];
    beam(a,b,detail?.28:.45,night?glow(j/parts>.72?0xf3e3bb:0x9db4c4):fin);
  }
  // Glass rim round the roof garden.
  const top=at(H),inner=q=>q.map(([x,y,z])=>[x*.97,y,z*.97]),a=inner(low),b=inner(top);
  for(let i=0;i<n;i++) {
    const k=(i+1)%n;
    face(night?glow(0xf0dfb6):glass[i%3],low[i],low[k],top[k],top[i]);
    face(0x6d838e,a[k],a[i],b[i],b[k]);face(fin,top[i],top[k],b[k],b[i]);
  }
  for(let i=0;i<n;i++)face(0x8f9a9c,[0,crown,0],low[i],low[(i+1)%n]);
  m.box(0,crown,0,30,9,30,0x9aa5a8);
  // The skin lifts over the entrances like a curtain.
  for(const [x,z,w,d] of [[0,40,34,5],[0,-40,34,5],[40,0,5,34],[-40,0,5,34]])m.box(x,-4,z,w,12.5,d,night?glow(0xe9cf97):0x9fb0b8,w*.9,d*.6);
}

// Saddle-shaped steel nest, 332 by 296 metres, round a red bowl.
export function birdsNest(m) {
  const {detail,face,night,beam}=m, ax=148.2, az=166.1, ix=63.7, iz=92.6;
  const steel=night?0xc9c4b6:0xb9bab6, n=detail?48:24;
  // Highest over the long sides in the east and west.
  const rim=f=>54.3+14.2*Math.cos(2*f), eye=f=>rim(f)*.45+26;
  const hole=f=>1/Math.hypot(ax*Math.cos(f)/ix,az*Math.sin(f)/iz);
  const P=(f,r,y)=>[ax*r*Math.cos(f),y,az*r*Math.sin(f)];
  // v from 0 on the ground over 1 at the shoulder to 2 at the opening.
  const on=(f,v,o=0)=>{
    const H=rim(f);
    if(v<=1) { const r=.915+.085*Math.sin(Math.min(1,v/.82)*Math.PI/2)-.05*Math.max(0,(v-.82)/.18)**2;return P(f,r+o/150,H*v); }
    const t=v-1;return P(f,.95+(hole(f)-.95)*t,H+(eye(f)-H)*t**1.4+o);
  };
  // The roof, moved straight down.
  const skin=(f,v,down)=>{ const [x,y,z]=on(f,v);return [x,y-down,z]; };
  const quad=(a,b,c,d,col)=>face(col,a,b,c,d);
  // Angles run clockwise seen from above, so walls take the next angle first.
  for(let i=0;i<n;i++) {
    const f=tau*i/n,g=tau*(i+1)/n;
    // Red outer wall of the stands behind the steel, and the concourse decks.
    const red=night?glow(i%3?0xd8412c:0xb93424):i%2?0xa33a2e:0x96342a;
    quad(P(g,.83,-6),P(f,.83,-6),P(f,.87,rim(f)*.8),P(g,.87,rim(g)*.8),red);
    if(!detail)for(const s of [.25,.55])quad(P(g,.86,rim(g)*s),P(f,.86,rim(f)*s),P(f,.88,rim(f)*(s+.09)),P(g,.88,rim(g)*(s+.09)),0xa9a498);
    if(detail)for(const s of [.22,.44,.66]) {
      quad(P(g,.9,rim(g)*s),P(f,.9,rim(f)*s),P(f,.9,rim(f)*s+1.3),P(g,.9,rim(g)*s+1.3),0xb7b2a6);
      quad(P(g,.9,rim(g)*s+1.3),P(f,.9,rim(f)*s+1.3),P(f,.84,rim(f)*s+1.3),P(g,.84,rim(g)*s+1.3),0x8f8a80);
    }
    // Membrane between the members of the roof.
    const steps=detail?4:2;
    for(let j=0;j<steps;j++) {
      const v=1+j/steps,V=1+(j+1)/steps;
      quad(skin(g,v,1),skin(f,v,1),skin(f,V,1),skin(g,V,1),night?glow(j%2?0xb98f5a:0xa88250):[0xd9dad6,0xcfd1ce][(i+j)%2]);
    }
    // Its underside, the stands and the pitch.
    quad(skin(f,1,8),skin(g,1,8),skin(g,2,5),skin(f,2,5),0x8d8f8c);
    quad(skin(g,1,8),skin(f,1,8),skin(f,1,1),skin(g,1,1),0xa5a7a3);
    quad(skin(f,2,5),skin(g,2,5),skin(g,2,1),skin(f,2,1),steel);
    const seat=[[0xc0a096,0xb88e82],[0xb2695c,0xab5b4d],[0xa63f33,0xa0382c]];
    const tiers=[[.84,.78],[.68,.5],[.5,.24],[.36,.04]];
    for(let j=0;j<3;j++) {
      const [r,h]=tiers[j],[R,k]=tiers[j+1],y=(q,s)=>s*(48+9*Math.cos(2*q));
      quad(P(g,r,y(g,h)),P(f,r,y(f,h)),P(f,R,y(f,k)),P(g,R,y(g,k)),night?glow([0xa88a66,0x9a5a40,0x8f4230][j]):seat[j][i%2]);
    }
    face(night?glow(0x8a5b4c):0xa2543f,[0,1.6,0],P(g,.37,1.7),P(f,.37,1.7));
    face(night?glow(0x4f8f3c):0x5b8a45,[0,2,0],P(g,.27,2),P(f,.27,2));
  }
  const line=(points,r,col=steel)=>points.slice(1).forEach((q,i)=>beam(points[i],q,r,col));
  // Height of the roof over any point of the plan.
  const over=(x,z)=>{ const f=Math.atan2(z/az,x/ax),r=Math.hypot(x/ax,z/az),t=Math.min(1,Math.max(0,(.95-r)/(.95-hole(f)))),H=rim(f);return [x,H+(eye(f)-H)*t**1.4+.6,z]; };
  // Twenty-four columns. From each, two trusses run across the roof and touch
  // the opening, and two members lean along the wall.
  for(let i=0;i<24;i++) {
    const f=tau*(i+.5)/24;
    for(const s of sides) {
      const g=f+s*tau/24*1.15;
      line(detail?[P(f,.915,-6),on(f+(g-f)*.35,.35,.5),on(f+(g-f)*.75,.75,.5),on(g,1,.5)]:[P(f,.915,-6),on(g,.8,.5),on(g,1,.5)],1.15);
      const [x,,z]=on(g,1),u=x/ix,v=z/iz,R=Math.hypot(u,v),q=Math.atan2(v,u)+s*Math.acos(1/R),T=[ix*Math.cos(q),iz*Math.sin(q)];
      const cuts=detail?4:1;
      line(Array.from({length:cuts+1},(_,k)=>over(x+(T[0]-x)*k/cuts,z+(T[1]-z)*k/cuts)),1.05);
      if(detail) { const e=.55;line([over(...T),over(T[0]+(T[0]-x)*e*.5,T[1]+(T[1]-z)*e*.5),over(T[0]+(T[0]-x)*e,T[1]+(T[1]-z)*e)],.9); }
    }
  }
  // Lesser members at all angles fill the gaps.
  const count=detail?150:26;
  for(let i=0;i<count;i++) {
    const f=tau*(i+chance(i,1)*.9)/count,s=chance(i,2)<.5?-1:1,w=s*(.1+.34*chance(i,3)),v=.02+.35*chance(i,4),V=1.25+.6*chance(i,5);
    const parts=detail?5:2;
    line(Array.from({length:parts+1},(_,k)=>on(f+w*k/parts,v+(V-v)*k/parts,.4)),.72);
  }
  const ends=detail?48:24;
  line(Array.from({length:ends+1},(_,i)=>on(tau*i/ends,1,.3)),1);
  line(Array.from({length:ends+1},(_,i)=>on(tau*i/ends,2,.3)),1.1);
  // Terrace round the foot.
  for(let i=0;i<n;i++) {
    const f=tau*i/n,g=tau*(i+1)/n;
    quad(P(g,1.02,1.4),P(f,1.02,1.4),P(f,.82,1.6),P(g,.82,1.6),0xa7a39a);
    quad(P(g,1.03,-6),P(f,1.03,-6),P(f,1.02,1.4),P(g,1.02,1.4),0x9a968d);
  }
}

// Titanium egg of 212 by 144 metres in a lake. A glass curtain parts in the
// middle and widens to the ground.
export function grandTheatre(m) {
  const {detail,face,night,beam}=m, a=106.1, b=71.8, H=46.3, e=2/2.2;
  const pow=v=>Math.sign(v)*Math.abs(v)**e;
  const at=(x,t,o=0)=>{ const k=Math.max(0,1-(Math.abs(x)/a)**2.2)**(1/2.2);return [x,(H+o)*k*pow(Math.sin(t)),(b+o)*k*pow(Math.cos(t))]; };
  const rows=detail?28:12, panes=detail?10:4, plates=detail?14:6;
  const edge=t=>5+47*(1-Math.sin(t))**1.25;
  const metal=[0xaaaba9,0xafb0ad,0xa5a7a5], glass=[0x6f8a97,0x7b95a1,0x66818e];
  // t runs from the ground in the south over the top to the north.
  for(let j=0;j<rows;j++) {
    const t=Math.PI*j/rows,T=Math.PI*(j+1)/rows,g=edge(t),G=edge(T);
    for(let i=0;i<panes;i++) {
      const u=2*i/panes-1,v=2*(i+1)/panes-1;
      face(night?glow(chance(i,j)<.75?0xf3cf8c:0xd9a45f):glass[(i+j)%3],at(g*u,t),at(g*v,t),at(G*v,T),at(G*u,T));
    }
    for(const s of sides)for(let i=0;i<plates;i++) {
      const x=(w,k)=>s*(w+(a-w)*Math.sin(k/plates*Math.PI/2)),q=[at(x(g,i),t),at(x(g,i+1),t),at(x(G,i+1),T),at(x(G,i),T)];
      const c=metal[(i*2+j)%3];
      if(i===plates-1) { if(s>0)face(c,q[0],q[1],q[3]);else face(c,q[1],q[0],q[3]); }
      else if(s>0)face(c,...q);else face(c,q[1],q[0],q[3],q[2]);
    }
    for(const s of sides)beam(at(s*g,t,.2),at(s*G,T,.2),detail?.35:.6,0xd3d5d3);
  }
  // Ribs of the curtain.
  if(detail)for(let i=1;i<panes;i++)for(let j=0;j<rows;j++) { const u=2*i/panes-1,t=Math.PI*j/rows,T=Math.PI*(j+1)/rows;beam(at(edge(t)*u,t,.15),at(edge(T)*u,T,.15),.16,0xc3c8c8); }
  // Lake with a stone rim, and the shell's foot below the water.
  const n=detail?48:20, R=k=>Array.from({length:n},(_,i)=>{ const f=tau*i/n,c=Math.sin(f),s=Math.cos(f);return [k*118*Math.sign(c)*Math.abs(c)**.55,k*111*Math.sign(s)*Math.abs(s)**.55]; });
  const ring=(r,y)=>r.map(([x,z])=>[x,y,z]),[o,r]=[R(1),R(.97)];
  m.skin(ring(o,-6),ring(o,.9),0xa8a59c,false);m.skin(ring(o,.9),ring(r,.9),0xb5b2a9,false);m.skin(ring(r,.9),ring(r,.5),0x8d8a82,false);
  for(let i=0;i<n;i++)face(night?0x4a6b7a:[0x4f7382,0x557a88][i%2],[0,.5,0],[r[i][0],.5,r[i][1]],[r[(i+1)%n][0],.5,r[(i+1)%n][1]]);
  // Glass passage under the lake comes up in the north.
  const hall={wall:0xb1b0aa,roof:0x9b9d9b,glass:[0x74868f,0x6a7c86],floor:7,sill:.2,bay:5,open:.75,pier:0xc2c1bb,lit:.6,far:3};
  block(m,rect(-28,28,-136,-112),-5,9,hall,3);
  lathe(m,0,-124,[[9,9],[10.4,8,0xb4b6b3]],detail?16:8);
}

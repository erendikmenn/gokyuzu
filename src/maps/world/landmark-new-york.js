// New York. Plans follow the street grid: +X runs towards the East River
// and -Z uptown. The setbacks are those of the OpenStreetMap building parts.
import { glow, panel, pipe, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { block, curtain, edges, outwards, rect, slant, taper } from './landmark-tower-kit.js';

const limestone=0xd8cfbc, pale=0xe4dccb, shade=0xb3aa99, roof=0x77746d;

// 30 Rockefeller Plaza. Thin slab of Indiana limestone; the ends step back
// where the banks of lifts stop.
export function rockefeller(m) {
  const grey=0xbcae95;
  // Little between pier and glass: the bays are narrower than a pixel from
  // two kilometres away.
  const stone={wall:grey,roof,glass:m.detail?[0x59605f,0x626967]:[0x787a72,0x7e7f76],floor:3.95,sill:.42,band:0x8b8475,bay:2.75,open:.46,pier:grey,deep:.35,lit:.16,far:4};
  m.floodlight(0xffe2b4,(code,x,y)=>y<60?.08:.32-.0007*(y-60));
  // The studios and the western annex on Sixth Avenue. They keep half a metre
  // from the two corner houses, which stay on the map.
  block(m,[[-94.3,19.7],[-94.7,14.9],[-114.8,14.9],[-114.5,-30],[-93.3,-30],[-93.2,-37.6],[46,-36.6],[46,-23.7],[48,-23.8],[47.7,8.4],[45.7,8.5],[45.8,20.8]],-9,10,{...stone,foot:1.2,open:.66,floor:4.4},1);
  const annex=[[-89.5,15.2],[-89.1,-32.5]];
  // Sixteen floors stand over the western end, 1250 Sixth Avenue.
  block(m,[[-114.7,-30],[-93.4,-30],[-93.4,-32.3],[-89.2,-32.3],[-89.7,14.9],[-115,14.9]],10,70,stone,9);
  block(m,[...annex,[32.8,-32.4],[32.8,16.3]],10,20,stone,3);
  block(m,[...annex,[8.6,-32.4],[8.6,16.1]],20,40,stone,7);
  block(m,[...annex,[-17.1,-32.1],[-16.9,15.8]],40,43.5,stone,11);
  // [top, east end of the wide part, east end of the narrow one]
  const back=[[-35.2,7.9],[-34.9,2],[-52.5,1.9],[-52.3,-17.3],[-35.1,-17],[-34.9,-23.3]];
  let y=10;
  for(const [top,wide,narrow] of [[125,38.4,47.9],[133,32.6,47.9],[175,32.6,45.3],[190,25.6,45.3],[220,25.6,43],[235,17.4,43],[245,17.4,38.5]]) {
    block(m,[...back,[wide,-23.2],[wide,-17.4],[narrow,-17.4],[narrow,2],[wide,2],[wide,8]],y,top,{...stone,foot:Math.max(y,12)},Math.round(y));
    y=top;
  }
  block(m,rect(-31.9,38.5,-17.3,2),245,257,{...stone,lit:0,floor:6},5);
  m.box(3.3,257,-7.7,66,3,15,shade);
  // Top of the Rock: glass screens on the terraces and a white radar ball.
  if(m.detail) {
    for(const s of sides)panel(m,wall(3.3,-7.7+s*9.4,0,s),0,257,68,2,.02,0x8fa3ab);
    lathe(m,-24,-7.7,[[259.9,2.2],[261.4,3.2,pale],[263.2,3,pale],[264.8,1.8,pale],[265.5,.2,pale]],10,true);
  }
  m.box(31,260,-7.7,7,3,8,roof);
  // The entrance on the plaza: Wisdom above a screen of cast glass.
  const front=wall(48.2,-7.7,1,0);
  panel(m,front,0,0,17,11.5,.3,pale);
  for(const x of [-5.4,0,5.4])panel(m,front,x,0,3.6,x?6.6:8.6,.42,m.night?glow(0xffd58a):0x54524a);
  panel(m,front,0,8.8,4.4,2.4,.5,0xc9a24e);
}

// The curved walls of the Assembly in rows of the same number of points.
function assembly(m) {
  const {detail,face,night}=m,n=detail?14:6;
  const west=t=>-77.7+9.8*Math.sin(Math.min(1,t*1.35)*Math.PI/2),east=t=>-8.7-10.4*Math.sin(Math.min(1,t*1.35)*Math.PI/2);
  const height=t=>21.5+5.5*(2*t-1)**2;
  const at=(t,s,y,d=0)=>[(s<0?west(t):east(t))+s*d,y,-183+116.4*t];
  for(let i=0;i<n;i++) {
    const a=i/n,b=(i+1)/n;
    for(const s of sides) {
      const [p,q]=s>0?[b,a]:[a,b];
      face(pale,at(p,s,-7),at(q,s,-7),at(q,s,height(q)),at(p,s,height(p)));
      if(detail)face(0x9aa3a4,at(p,s,1,.12),at(q,s,1,.12),at(q,s,4.6,.12),at(p,s,4.6,.12));
    }
    face(0xa9aaa4,at(a,-1,height(a)-1),at(b,-1,height(b)-1),at(b,1,height(b)-1),at(a,1,height(a)-1));
  }
  // The north front: translucent panes between marble fins. The south one is glass.
  for(const [z,w,x,s] of [[-183,69,-43.2,-1],[-66.6,49.6,-43.3,1]]) {
    const p=wall(x,z,0,s);
    panel(m,p,0,-7,w,34,0,s<0?pale:0x5d7a80);
    panel(m,p,0,1.5,w-3,23,.1,night?glow(0xe9d9b0):s<0?0xb9c2b8:0x54757c);
    const k=detail?20:7;
    for(let i=0;i<=k;i++)panel(m,p,(i/k-.5)*(w-3),0,s<0?1.5:.5,25,.6,pale);
  }
  lathe(m,-42.2,-126.1,[[19,17.1],[25.5,16.8,0xb7b9b2],[29.6,12.6,0x9fa49f],[31.9,6.4,0x9fa49f],[32.4,1,0x9fa49f]],detail?24:10,true);
}

// The Headquarters of the United Nations: 39 storeys of green glass between
// two blank walls of Vermont marble.
export function unitedNations(m) {
  const marble=0xe6e4dc;
  const plan=rect(-19.2,1.7,-43.1,45.9);
  prism(m,plan,-9,155.3,marble,roof);
  for(const s of sides) {
    const p=wall(s>0?1.7:-19.2,1.4,s,0),plant=[[0,6],[24,27.5],[60.5,64],[108,111.5],[145,155.3]];
    let y=6;
    const s1={glass:[0x4c6a6c,0x436064],floor:3.66,sill:.34,band:0x68827f,bay:1.22*3,open:.94,pier:0xb8c4c2,deep:.28,lit:.2,far:3};
    for(const [a,b] of plant) {
      if(a>y)curtain(m,p,86,y,a,s1,s+2+Math.round(a));
      panel(m,p,0,a,86.4,b-a,.1,a?0x7c8f8c:0x3d5358);
      y=b;
    }
    if(m.detail)for(const [a,b] of plant.slice(1))for(let k=0;k<5;k++)panel(m,p,0,a+(k+.2)*(b-a)/5,86.4,(b-a)*.07,.2,0xa9b6b2);
  }
  if(m.detail)for(const s of sides)for(let i=1;i<22;i++)panel(m,wall(-8.5,s>0?45.9:-43.1,0,s),0,i*7,21.2,.12,.03,0xcfcdc4);
  // The Conference Building over the drive, with glass to the river.
  const hall={wall:marble,roof:0x9b9a92,glass:[0x55747a],floor:5.2,sill:.24,band:0xc9ccc5,bay:4,open:.9,pier:0xb9c0bd,lit:.3};
  block(m,[[2.2,-.6],[2.2,-43.5],[-.9,-43.9],[1,-98.6],[5,-98.7],[5.3,-106.6],[40,-107.3],[39.3,-.5]],-9,23,{...hall,foot:4},2);
  block(m,[[39.4,5.6],[39.9,-113.8],[54.5,-113.8],[48.9,5.6]],-9,19.5,{...hall,foot:3},5);
  // Its lower storeys reach further at both ends.
  block(m,[[2.6,6.5],[2.6,-1],[40,-1],[40,6.3]],-9,19.3,{...hall,foot:3},11);
  block(m,[[-.6,-98],[-.6,-113.2],[9.9,-113.4],[10.2,-116.7],[45.5,-116.9],[45.4,-106],[6,-106],[6,-98]],-9,19.3,{...hall,foot:3},14);
  block(m,[[-19,-103],[-1,-102.5],[-1,-76.8],[-18.9,-76.7]],-9,18,{...hall,foot:1},8);
  assembly(m);
  // First Avenue lies seven metres above the river side. What stands
  // there on its own keeps the level of its own ground.
  m.footing(()=>m.box(-80.8,-3,-88.4,25.2,7,15,marble),-80.8,-88.4); // visitors' pavilion
  m.footing(()=>m.box(-43.5,-3,-184.4,24.6,7,2.2,marble),-43.5,-184.4); // the low strip north of the Assembly
  // The flags of the members.
  if(m.detail)for(let i=0;i<30;i++) {
    const z=-172+i*6.6,x=-94,c=[0xb8323a,0x2f5fa8,0x2f8a4e,0xe8c23a,0xe9e6dc,0x1f2a44][(i*5)%6];
    m.footing(()=>{
      m.beam([x,-2,z],[x,13,z],.1,0xd6d8d6);
      for(const s of sides)m.face(c,[x,10.6,z],[x+s*.01,10.6,z+2.6],[x+s*.01,12.6,z+2.6],[x,12.6,z]);
    },x,z);
  }
}

// The part of a wall between two heights, for walls that end in a slope.
function course(wall,y,Y) {
  for(const [h,s] of [[y,1],[Y,-1]]) {
    const cut=[];
    wall.forEach((p,i)=>{
      const q=wall[(i+1)%wall.length],a=s*(p[1]-h),b=s*(q[1]-h);
      if(a>=0)cut.push(p);
      if(a*b<0)cut.push(p.map((v,k)=>v+(q[k]-v)*a/(a-b)));
    });
    wall=cut.filter((p,i)=>{const q=cut[(i+1)%cut.length];return Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])>.02;});
  }
  return wall;
}
// 30 Hudson Yards with the Edge, and the Vessel. A lower mass in the south
// and east, and behind it the shaft whose crown is cut from its south-east
// corner down. The heights of the cut are read off photographs.
export function hudsonYards(m) {
  const {detail,night,face}=m;
  const s={wall:0x6d7f8a,roof:0x6d7f8a,glass:[0x4b6373,0x587384,0x415765,0x64808f],floor:4.1,sill:.2,band:0x7f939e,bay:4.6,open:.95,pier:0x9fb0b8,deep:.22,lit:.17,far:4};
  // Lobby and the eastern wing, whose far wall leans back.
  block(m,[[-45.2,13.8],[-45.2,17.2],[-38.2,16.9],[-38.2,29.2],[60.4,28.8],[60.5,12.5],[65.9,12.4],[65.8,-11.7],[64.3,-13.8],[63.4,-26.7],[-41.8,-27.3],[-44.3,-24.4]],-9,24,{...s,wall:0x808b90,foot:1.5,floor:5.5},1);
  const mass=(x,X,z,Z)=>[[x,Z],[X,Z],[X,z],[x,z]];
  taper(m,mass(28,60.4,-26,28.8),mass(28,51,-26,28.8),24,130,s,3);
  taper(m,mass(-38.2,28.5,-19.4,29.1),mass(-38.2,28.5,-19.4,29.1),24,130,s,8);
  taper(m,mass(-38.2,28.5,-19.4,29.1),mass(-38.2,10.6,-19.4,29.1),130,310,{...s,cope:0},9);
  // The shaft. Its east wall leans, the others stand upright.
  const X=y=>y<140?21.5:21.5-.119*(y-140),low=345,tops=[low,387,352,357];
  const ring=y=>mass(-44,X(y),-26.5,14.2),at=(i,y)=>{const [x,z]=ring(y)[i];return [x,y,z];};
  m.skin(ring(24).map(([x,z])=>[x,24,z]),ring(140).map(([x,z])=>[x,140,z]),s.wall,false);
  m.skin(ring(140).map(([x,z])=>[x,140,z]),ring(low).map(([x,z])=>[x,low,z]),s.wall,false);
  // Beside the lower mass a strip of both shows down to the lobby.
  block(m,rect(21.4,33.8,-26.2,-19.2),24,140,s,14);
  curtain(m,wall(-41.1,14.2,0,1),5.8,24,311,s,15);
  curtain(m,slant([X(140),-19.4],[X(140),-26.5],[X(311),-19.4],[X(311),-26.5],140,311),7.1,140,311,s,16);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4,wide=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    // The two walls behind the lower mass come out above its roof.
    for(const [y,Y] of i<2?[[311,low]]:[[24,140],[140,low]]) {
      const a=ring(y),b=ring(Y);
      curtain(m,slant(a[i],a[j],b[i],b[j],y,Y),wide(a[i],a[j]),y,Y,s,20+i);
    }
    const crown=[at(i,low),at(j,low),at(j,tops[j]),at(i,tops[i])],[a,b]=crown,w=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const out=([x,y,z])=>[x+(a[2]-b[2])/w*.12,y,z+(b[0]-a[0])/w*.12];
    const fan=(c,p)=>{for(let k=2;k<p.length;k++)face(c,p[0],p[k-1],p[k]);};
    fan(0x46535c,course(crown,low,400));
    // Glass between open louvres, level all the way up to the cut.
    const step=detail?6:14;
    for(let y=low,k=0;y<Math.max(tops[i],tops[j])-2;y+=step,k++)fan(s.glass[1+k%3],course(crown,y+step*.12,y+step*.82).map(out));
    m.beam(at(i,tops[i]),at(j,tops[j]),.55,0xdfe3e4);
  }
  // Two slopes meet over the line between the high corner and the far one.
  const [sw,se,ne,nw]=tops.map((y,i)=>at(i,y));
  face(0x5d6d77,sw,se,nw);
  face(0x5d6d77,se,ne,nw);
  // The Edge, 335 m up: a triangle around the south-east corner, whose point
  // reaches 80 feet out. The soffit runs back to the corner below.
  const deck=[[-33,335,14],[16,335,32],[X(335)-.2,335,-17]],foot=[X(312),312,14.2];
  face(0x9aa5aa,...deck);
  face(0x74838b,deck[0],foot,deck[1]);
  face(0x74838b,deck[1],foot,deck[2]);
  for(const [a,b,x,z] of [[deck[0],deck[1],-.3,.7],[deck[1],deck[2],.7,-.3]]) {
    face(0x9fb9c4,a,b,[b[0]+x,338,b[2]+z],[a[0]+x,338,a[2]+z]);
    pipe(m,a,b,.35,night?glow(0xdfe9f2):0xc3ccd0,4);
  }
  // The Vessel: sixteen sides, eight storeys of crossing stairs in copper.
  const x=-97,z=78.4,n=detail?16:8,rows=detail?8:4,copper=0xb4714a,shine=0xd69468;
  const knot=(i,j,d=0)=>{const a=tau*i/n,r=8.5+14.2*Math.pow(j/rows,.85)-d;return [x+r*Math.sin(a),j*46/rows,z+r*Math.cos(a)];};
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    const up=(i+j)%2,a=knot(i,j+(up?0:1)),b=knot(i+1,j+(up?1:0));
    pipe(m,a,b,detail?.95:1.3,i%2?copper:shine,4);
    const c=knot(i,j+1),d=knot(i+1,j+1),e=knot(i+1,j+1,2.6),f=knot(i,j+1,2.6);
    face(shine,c,d,e,f);
    face(copper,[c[0],c[1]-1.3,c[2]],[d[0],d[1]-1.3,d[2]],d,c);
  }
  lathe(m,x,z,[[-6,9.2],[.4,9,0x8a8278]],n,true);
}

// The Flatiron Building, 1902: limestone below, glazed terracotta above.
export function flatiron(m) {
  const {detail}=m,ring=outwards([[23.3,25.5],[-1,25.5],[-3.7,23.4],[-3.6,-26.8],[-1.5,-29.5],[1.3,-30],[3.4,-28.1],[24.8,22.6],[24.4,23.8]]);
  const terra=0xcdbd9f,base=0xc2b59b,s={wall:terra,roof,glass:[0x3f4649,0x4a5254],floor:3.75,sill:.44,band:terra,bay:2.9,open:.48,pier:terra,deep:.32,lit:.2,far:2,blank:2.2};
  const grow=(r,d)=>r.map(([x,z],i)=>{
    const a=r[(i+r.length-1)%r.length],b=r[(i+1)%r.length],n=(p,q)=>{const w=Math.hypot(q[0]-p[0],q[1]-p[1]);return [(p[1]-q[1])/w,(q[0]-p[0])/w];};
    const u=n(a,[x,z]),v=n([x,z],b),k=d/(1+u[0]*v[0]+u[1]*v[1]);
    return [x+k*(u[0]+v[0]),z+k*(u[1]+v[1])];
  });
  m.floodlight(0xffdfb0,(code,x,y)=>code===roof?0:.3);
  block(m,ring,-8,14.5,{...s,wall:base,pier:base,band:base,floor:4.6,open:.66,foot:.8},1);
  prism(m,grow(ring,.6),14.5,15.6,base);
  block(m,ring,15.6,66,s,2);
  if(detail)for(const y of [30.5,48,65])prism(m,grow(ring,.4),y,y+.6,terra);
  prism(m,grow(ring,.6),66,67.1,base);
  // Tall arches under the great cornice.
  block(m,ring,67.1,80.5,{...s,floor:6.7,sill:.2,open:.58},3);
  if(detail)edges(ring,(p,w,i)=>{
    if(w<5)return;
    const k=Math.round(w/2.9),a=p(0,0),b=p(0,0,1),angle=Math.atan2(b[0]-a[0],b[2]-a[2]);
    for(let j=0;j<k;j++){const q=p((j+.5)*w/k-w/2,68.4,.4);m.arch(q[0],q[1],q[2],angle,1.7,9.6,0x3f4649,0xdccfb4);}
  });
  prism(m,grow(ring,.9),80.5,81.6,terra);
  prism(m,grow(ring,2.1),81.6,83.2,0xdccfb4,roof);
  prism(m,grow(ring,.5),83.2,86.9,terra,roof);
  // The penthouse of 1905 brought it from 285 to 307 feet.
  block(m,[[1.7,-22],[19.4,20.4],[-.6,20.6],[-.5,-21.3]],86.9,93.6,{...s,open:.5,lit:0},4);
}

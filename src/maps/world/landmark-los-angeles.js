// Downtown Los Angeles. Local plans run from left to right as seen from
// outside, so the same edges give outward normals and upward-facing roofs.
import { glow, prism, sides, tau } from './landmark-architecture.js';

const stone=0xd3cec2, trim=0xadb2b4, granite=0x7f7e7c, steel=0x515b62;
const glass=[0x354550,0x435461,0x536572,0x627682,0x758791,0x8d9ca3];
const offices=[0xc7ad88,0x9f917d,0xb0b9bd,0xd7b890,0xe6c18d,0x8b99a7,0x967e63,0xf2d9b3];
const point=([x,z],y,s=1)=>[x*s,y,z*s];
const length=(x,z)=>Math.sqrt(x*x+z*z);
function circle(n) {
  const ring=[];
  for(let i=0;i<n;i++) {
    const a=tau*i/n;
    ring.push([Math.sin(a),Math.cos(a)]);
  }
  return ring;
}

// The site baker copies each face immediately. Keep one set of working
// corners for the thousands of repeated strips of glass and stone.
function facade(face) {
  const a=[0,0,0],b=[0,0,0],c=[0,0,0],d=[0,0,0];
  return (col,x,z,X,Z,y,Y,lo=1,hi=lo)=>{
    a[0]=x*lo; a[1]=b[1]=y; a[2]=z*lo;
    b[0]=X*lo; b[2]=Z*lo;
    c[0]=X*hi; c[1]=d[1]=Y; c[2]=Z*hi;
    d[0]=x*hi; d[2]=z*hi;
    face(col,a,b,c,d);
  };
}

// Stable suites and blinds. Share the pattern between the two lighting
// passes without repeating diagonal stripes across consecutive storeys.
function suite(bay,floor) {
  const key=Math.imul(bay+97*floor+1,0x9e3779b1);
  return Math.imul(key^(key>>>16),0x27d4eb2d)>>>16;
}

// Each of these roof plans has a corner that sees the entire perimeter.
// Check that all opposite edges still face it before using a triangle fan.
// A changed outline with a hidden recess needs the full triangulator.
function terrace(m,plan,corner,y,Y,wall,roof=wall) {
  const [x,z]=plan[corner],low=[],high=[];
  for(let i=0;i<plan.length;i++) {
    const [u,v]=plan[(i+corner)%plan.length];
    if(i>1) {
      const prev=high[i-1];
      if((prev[2]-z)*(u-x)<=(prev[0]-x)*(v-z))return prism(m,plan,y,Y,wall,roof);
    }
    low.push([u,y,v]);
    high.push([u,Y,v]);
  }
  m.skin(low,high,wall,false);
  for(let i=2;i<high.length;i++)m.face(roof,high[0],high[i-1],high[i]);
}

// The first and last segments of each street frontage run into the adjoining
// volume. Trim at their intersection, leaving one exterior curb per site.
function footing(m,...fronts) {
  const plan=[];
  for(let i=0;i<fronts.length;i++) {
    const prev=fronts.at(i-1);
    const front=fronts[i],[a,b]=front,p=prev.at(-2),q=prev.at(-1);
    const dx=b[0]-a[0],dz=b[1]-a[1],u=q[0]-p[0],v=q[1]-p[1];
    const t=((p[0]-a[0])*v-(p[1]-a[1])*u)/(dx*v-dz*u);
    plan.push([a[0]+t*dx,a[1]+t*dz]);
    for(let j=1;j<front.length-1;j++)plan.push(front[j]);
  }
  const normals=[];
  for(let i=0;i<plan.length;i++) {
    const [x,z]=plan[i],[u,v]=plan[(i+1)%plan.length],w=length(u-x,v-z);
    normals.push([(z-v)/w,(u-x)/w,w]);
  }
  const low=[],high=[];
  function toe(x,z,nx,nz) {
    low.push([x+.32*nx,-1.8,z+.32*nz]);
    high.push([x-.04*nx,1.18,z-.04*nz]);
  }
  // Offset along the edge normals even in a re-entrant service drive.
  // Subdivide the long retaining walls, never the rigid floors above.
  for(let i=0;i<plan.length;i++) {
    const [x,z]=plan[i],[nx,nz,w]=normals[i],[u,v]=normals[i?i-1:normals.length-1];
    const scale=1/Math.max(.8,1+nx*u+nz*v);
    toe(x,z,(nx+u)*scale,(nz+v)*scale);
    const count=Math.ceil(w/23);
    for(let j=1;j<count;j++)toe(x+nz*w*j/count,z-nx*w*j/count,nx,nz);
  }
  m.drape(()=>m.skin(low,high,granite,false));
}

// Each step removes an opposing pair of curved flanks or the four square
// corners. The 24 m radius cuts the sides of the office square at ±12 m.
const side=12*Math.sqrt(3), drum=12*Math.SQRT2;
const bankArc=detail=>detail?5:4;
function bankPlan(level,detail) {
  const small=[[-12,side],[0,24],[12,side]],half=[];
  if(level===0||level===3) {
    const r=level===0?side*Math.SQRT2:drum,n=level===0?bankArc(detail):detail?6:4;
    for(let i=0;i<=n;i++) {
      const a=Math.PI/4*(2*i/n-1);
      half.push([r*Math.sin(a),r*Math.cos(a)]);
    }
  } else half.push(...small);
  if(level===1)half.push([side,side]);
  if(level===2)half.push([12,12]);
  for(const [x,z] of small)half.push([z,-x]);
  if(level===1)half.push([side,-side]);
  if(level===2)half.push([12,-12]);
  return half.concat(half.map(([x,z])=>[-x,-z]));
}

const limestone=[0xaaa8a1,0xb7b4ad,0xbcb9b1,0xb0afa9];
function bankOffices(m,level,y,top,rows,plan=bankPlan(level,m.detail)) {
  const {detail,night,face}=m;
  const panel=facade(face);
  const count=detail?rows:[6,1,1,1][level], pitch=(top-y)/count;
  for(let i=0;i<plan.length;i++) {
    const a=plan[i],b=plan[(i+1)%plan.length],w=length(b[0]-a[0],b[1]-a[1]);
    const [x,z]=a,dx=b[0]-x,dz=b[1]-z;
    const sheet=(l,r,h,H,s,col,S=s)=>panel(col,x+dx*l,z+dz*l,x+dx*r,z+dz*r,h,H,s,S);
    const bays=Math.round(w/(level?2.28:1.73));
    // The curved fronts pick up the sky as they turn past the returns.
    const shade=Math.round(2*Math.abs(b[0]-a[0])/w);
    const split=detail&&!level?y+pitch*25:top;
    sheet(0,1,y,split,1,glass[shade+(split<top?1:2)]);
    if(split<top)sheet(0,1,split,top,1,glass[shade+2]);
    // Extend the slab to the outer coping in a single face.
    face(granite,[0,top,0],point(a,top,1.011),point(b,top,1.011));
    for(let j=0;j<count;j++) {
      const h=y+pitch*(j+1),edge=j===count-1;
      const key=suite(i+level*20,j),plant=(j+1)%12===0;
      const width=detail?(edge?1.52:plant?1.13:.91):3.2;
      // Slightly splayed limestone, with a deeper lintel just below each
      // terrace. Keep individual office lights behind the metal mullions.
      const stonework=edge||plant?0xc5c1b8:limestone[key&3];
      const band=night?(edge&&level===3?glow(0x59636b):edge?trim:0x888987):stonework;
      sheet(0,1,h-width,h,1.014,band,edge?1.011:1.01);
      if((key>>2)%100<(detail?25:21)) {
        const rooms=detail?Math.min(bays,2+(key>>10)%3):bays-1;
        const start=(key>>7)%(bays-rooms+1);
        const light=offices[(key>>9)&7];
        sheet((start+.05)/bays,(start+rooms-.05)/bays,h-width-(detail?2.02:4),h-width-.16,1.003,
          night?glow(light):glass[shade+(key>>8)%4]);
      }
    }
    if(!detail)continue;
    for(let k=1;k<bays;k++)sheet(k/bays-.07/w,k/bays+.07/w,y,top,1.006,0x35424c);
  }
}

function bankCrown(m) {
  const {face,tower,night,detail,rect}=m, n=detail?24:12;
  const unit=circle(n),strip=facade(face);
  const panel=(i,r,y)=>[unit[i][0]*r,y,unit[i][1]*r];
  // Approximate backlighting through three tiers of frosted glass. The
  // dimmer service floor beneath picks up light from the lantern above.
  const lantern=[0x8099ab,0x98b4c8,0xadc8dc,0xbad2df,0xa6becc,0x92aabb];
  for(let i=0;i<n;i++) {
    const [x,z]=unit[i],[X,Z]=unit[(i+1)%n];
    const belt=(y,Y,r,col)=>strip(col,x,z,X,Z,y,Y,r);
    belt(280,287.6,drum,night?glow(i%3?0x435665:0x566c7c):glass[1]);
    const pane=(y,Y,k)=>belt(y,Y,drum,night?glow(lantern[k]):glass[2+(k>>1)]);
    if(detail) {
      pane(287.6,294.1,1+i%3);
      pane(294.1,300.6,(i+3)%6);
      pane(300.6,307.8,2+(i>>1)%3);
    } else pane(287.6,307.8,i%6);
    belt(305.9,307.8,17.15,night?glow(0xcbd6dc):stone);
    if(detail) {
      strip(night?glow(0x354657):trim,17.1*x-.154*z,17.1*z+.154*x,17.1*x+.154*z,17.1*z-.154*x,280,306);
      belt(286.65,287.9,17.23,night?glow(0x889eac):stone);
      for(const y of [283.4,294.1,300.6])belt(y,y+.35,17.14,night?glow(0x657580):trim);
    }
  }
  if(detail) {
    tower(0,307.8,0,17.15,1.16,16.72,steel,n);
    tower(0,308.96,0,14.46,.82,14.46,granite,n);
  } else tower(0,307.8,0,17.15,1.98,16.72,steel,n);
  // Painted landing circle and H on the elevated deck. The obstruction
  // lights, outside the pad, set the surveyed high point.
  if(detail)for(let i=0;i<n;i++) {
    const a=i,b=(i+1)%n;
    face(stone,panel(a,10.3,309.82),panel(b,10.3,309.82),panel(b,9.84,309.82),panel(a,9.84,309.82));
  }
  for(const s of sides)face(stone,...rect(2.22*s,309.82,0,1.04,7.2));
  face(stone,...rect(0,309.82,0,3.4,1.06));
  for(const s of sides)for(const t of sides) {
    const col=night?glow(0xff3622):0xb43f31;
    tower(s*11.1,308.96,t*11.1,.43,310.2864-308.96,.3,col,detail?4:3);
  }
}

export function usBankTower(m) {
  const {detail,night,face,box}=m, base=bankPlan(0,detail);
  m.skin(base.map(p=>point(p,-14)),base.map(p=>point(p,8)),glass[0],false);
  // The low, L-shaped terrace wraps the east and uphill sides. Its inside
  // edge runs under the tower, not over the adjacent Bunker Hill steps.
  const deck=[[-17,-38],[-15.5,-30],[-18,-22],[18,-15],[20,21],[30.6,29.4],[30.6,-38]];
  terrace(m,deck,6,-14,8,granite,trim);
  const arc=bankArc(detail);
  footing(m,[...base.slice(base.length/2+arc-1),...base.slice(0,arc+1)],
    [...deck.slice(4),...deck.slice(0,3)]);
  if(detail) {
    for(let i=0;i<base.length;i++) {
      const a=base[i],b=base[(i+1)%base.length];
      if(a[1]<=0&&a[0]>=-17)continue;
      m.beam(point(a,-11),point(a,8),.42,stone);
      const col=night?glow(i%3?0x92734e:0xceab79):glass[2];
      face(col,point(a,1.1,1.004),point(b,1.1,1.004),point(b,5.7,1.004),point(a,5.7,1.004));
    }
    box(0,5.7,29.6,12.5,.7,4.45,trim);
    for(const x of [-5.4,5.4])box(x,-10,30.6,.68,15.7,.68,stone);
    for(const x of [-9,2,13,24])box(x,8,-33.7,7,1.08,3.14,steel);
    // Mechanical screens on the four setback levels.
    for(const s of sides) {
      box(0,195,s*26.25,10.8,1.12,1.8,trim);
      box(0,250,s*20.1,7.5,.76,2.1,steel);
      box(s*20.1,280,0,2.7,1.19,7.6,trim);
      for(const t of sides) {
        face(steel,...m.rect(s*16.29,225.08,t*16.29,3.8,4.9));
        face(steel,...m.rect(s*20.1,281.24,t*1.88,1.88,2.8));
      }
    }
  }
  bankOffices(m,0,8,195,48,base);
  bankOffices(m,1,195,225,8);
  bankOffices(m,2,225,250,6);
  bankOffices(m,3,250,280,8);
  bankCrown(m);
}

// Wilshire Grand. A bowed hotel wing and a straight curtain wall flank the
// lower central service volume. Its two projecting ends stay visible to 245 m.
const aluminium=0xaeb9be, ink=0x202c37;
const sky=[0x293842,0x3a4b59,0x495e6e,0x5e7383,0x758996,0x8ea1ac];
const violet=0x9175dd, blue=0x5a83d6;
const bow=x=>16.04-.0043*(x-2.2)**2;

// Wall strip as a fraction of the bay width, offset along its normal.
function bay(panel,a,b) {
  const dx=b[0]-a[0],dz=b[1]-a[1],w=length(dx,dz),nx=-dz/w,nz=dx/w;
  const strip=(l,r,y,Y,d,col)=>{
    const x=a[0]+nx*d,z=a[1]+nz*d;
    panel(col,x+l*dx,z+l*dz,x+r*dx,z+r*dz,y,Y);
  };
  return {strip,w};
}

function curtain({night,detail},{strip,w},i,shade) {
  strip(0,1,-14,268,0,ink);
  strip(0,1,1,5,.11,night?glow(i%3?0x8a7359:0xc7a87a):sky[1]);
  // One lobby level followed by the remaining 72 storeys. Shift
  // the reflection up the glass, with darker spandrels at the plant floors.
  const rows=detail?72:9,rooms=Math.max(2,Math.round(w/3.5));
  for(let j=0;j<rows;j++) {
    const y=5+263*j/rows,Y=5+263*(j+1)/rows;
    const code=suite(i+31,j),blinds=code%13;
    const level=Math.floor(2.5*j/rows+.18*(i%3))+shade;
    const plant=detail&&(j===29||j===50||j===65);
    const tint=Math.min(5,Math.max(0,level+(blinds===0?-1:blinds<4?1:0)));
    strip(0,1,y,Y-(plant?1.34:detail?.48:1.65),.095,plant?steel:sky[tint]);
    if(w>40&&!plant) {
      // The straight wing catches a second reflection beyond the lift core.
      const offset=Math.floor(j*9/rows)/rooms,reflection=Math.min(5,level+1);
      if(tint!==reflection)strip(.06+offset,.38+offset,y,Y-(detail?.48:1.65),.13,sky[reflection]);
      const t=(code%6+.08)/rooms;
      if(code%4)strip(t,t+1.84/rooms,y+.3,y+(detail?2.56:4.15),.17,
        night?glow(offices[(code>>4)&7]):sky[tint]);
    }
    if(!plant&&(code>>5)%100<(detail?25:30)) {
      const start=w>40?7:0,span=code%3?1:2;
      const k=start+(code>>9)%(rooms-start-span+1);
      strip((k+.07)/rooms,(k+span-.07)/rooms,y+.34,y+(detail?2.53:4.7),.16,
        night?glow(offices[code&7]):sky[Math.min(5,level+1)]);
    }
  }
  if(i===1||i===(detail?6:4)||w>40) {
    const u=i===1?.09:w>40?.84:.83;
    strip(u,u+.49/w,5,268,.28,night?glow(i===1?blue:violet):aluminium);
  }
  if(!detail)return;
  const n=Math.round(w/1.8);
  for(let k=0;k<n;k++)strip(k/n,k/n+.108/w,1,268,.21,0x344655);
  for(const y of [114.54,191.25,246.05])strip(0,1,y,y+.42,.23,aluminium);
}

function wilshirePodium(m,frontage,panel) {
  const {detail,night,face,box}=m;
  // An inset at the end of the service drive keeps its turning head clear.
  const plan=[[-84.5,-16.1],[-85,50.2],[-82.1,50.2],[-82.1,77.7],[-47.7,68.1],
    [-46.4,64.9],[-39.2,64.2],[9.6,52.9],[5.35,44.9],[-1.08,37.18],[-8.15,33.8],
    [-6.9,15.2],[-26.45,12.45],[-24.1,3.2],[-28.3,.55],[-27.6,-16.1]];
  terrace(m,plan,2,-17,26,ink,granite);
  footing(m,frontage,[plan.at(-1),...plan.slice(0,12)]);
  for(let i=0;i<plan.length;i++) {
    if(i>=11&&i<plan.length-1)continue;
    const {strip,w}=bay(panel,plan[i],plan[(i+1)%plan.length]);
    strip(0,1,1.1,24.8,.08,night?glow(i%3?0x26333e:0x403e39):sky[(i+1)%4]);
    if(!detail)continue;
    for(const y of [6.3,11.67,17.04,22.41])strip(0,1,y,y+.48,.21,aluminium);
    const n=Math.max(1,Math.round(w/4.4));
    for(let k=0;k<n;k++) {
      const t=k/n,u=t+.28/w;
      strip(t,u,1,24.9,.26,steel);
      if(k%3===0) {
        const end=Math.min(1,(k+2)/n),code=suite(i,k);
        const y=code%4?1.1:12.1,Y=y+4.7;
        strip(u,end,y,Y,.15,night?glow(offices[code&7]):sky[3]);
      }
    }
  }
  box(-55,26,20,32,2.4,27,steel);
  if(detail)for(let j=0;j<6;j++) {
    const x=-68+j*5.2;
    box(x,28.4,20,3.7,.93,23.3,trim);
    for(const z of [12.7,20,27.3])face(steel,...m.rect(x,29.38,z,2.9,5.9));
  }
}

const diffuser=[0x4074c4,0x4a73ce,0x606bc7,0x7664c1,0x685cb1];
const mix=(p,q,t)=>[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])];

// A pair of curved screens, with a real return at the rim and an open
// service terrace between them. The higher leading edge meets the mast.
const stations=[[-26.2,13],[-25.6,19],[-24.3,24.1],[-22.1,27.9],[-19,29.5656],
  [-15.6,29.4],[-11.5,28.4],[-7,26.3],[-2.4,23.5],[2.4,20],[7.3,15.9],
  [12,11.64],[16.6,7.94],[21.1,5.18],[24.8,3.56]];
function sail(m,front) {
  const {detail,night,face}=m;
  const side=front?1:-1,step=detail?1:2,last=stations.length-1;
  // Reverse the back screen so its baked sun faces away from the hotel.
  const quad=(col,a,b,c,d)=>front?face(col,a,b,c,d):face(col,b,a,d,c);
  const cap=[];
  let a;
  for(let i=0;i<=last;i+=step) {
    // Compute each section once. Adjacent courses, folded rim and mast
    // enclosure all end on the same vertices, including at the rear.
    const [x,h]=stations[i],X=front?x:x*.95-2.9,z=front?bow(X):-16.85;
    const at=(t,d=0)=>[X-t*.045*(x+2),268+t*h*(front?1:.79),z+side*(d-t*h*.185)];
    // Taper the rolled edge into the flat closure at either end.
    const end=i===0||i===last;
    const b={base:at(0),rim:at(1,end?0:.12),crest:at(1,-1.22),sill:at(0,-1.22)};
    if(detail) {
      b.joint=at(.52);
      b.fold=at(.54,end?0:.07);
      b.lip=at(.964);
    }
    if(x<=-11.5)cap.push(b);
    if(i===0)quad(steel,b.base,b.rim,b.crest,b.sill);
    if(i===last)quad(steel,b.sill,b.crest,b.rim,b.base);
    if(a) {
      const k=Math.floor(5*(i-step)/last);
      const edge=night?glow(k<2?0x85b8ed:0xac94ee):aluminium;
      const tint=k===1?1:0;
      if(detail) {
        quad(night?diffuser[k]:sky[3+tint],a.base,b.base,b.joint,a.joint);
        quad(night?0x607ec3:trim,a.joint,b.joint,b.fold,a.fold);
        quad(night?diffuser[k]:sky[4+tint],a.fold,b.fold,b.lip,a.lip);
        quad(edge,a.lip,b.lip,b.rim,a.rim);
        if(stations[i-1][0]>=-11.5)quad(night?0x384a7d:steel,a.crest,b.crest,b.sill,a.sill);
        if(i%2) {
          const t=.14/(x-stations[i-1][0]);
          const post=(p,q,f)=>[p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1]),p[2]+f*(q[2]-p[2])+.09*side];
          quad(night?0x455c88:trim,post(a.base,b.base,0),post(a.base,b.base,t),
            post(a.lip,b.lip,t),post(a.lip,b.lip,0));
        }
      } else quad(night?diffuser[k]:sky[3+tint],a.base,b.base,b.rim,a.rim);
      quad(edge,a.rim,b.rim,b.crest,a.crest);
    }
    a=b;
  }
  return cap;
}

function wilshireRoof(m) {
  const {box,night,detail}=m;
  // The lift and the terrace slab carry the mast house across the slot.
  // Keep both ends of the lower 245 m deck open to the outside.
  box(-19.4,245,.3,7.2,21.2,7.8,sky[1]);
  terrace(m,[[-27.2,-4.4],[-26.5,6.75],[-4.5,7.2],[-4.5,-4.4]],0,266.2,268,steel);
  if(detail)for(const x of [-23.1,-15.7])for(let i=0;i<5;i++) {
    const y=247.2+i*4.1;
    m.face(night&&i===3?glow(0xffd596):ink,[x,y,3.7],[x,y,-3.1],[x,y+1.8,-3.1],[x,y+1.8,3.7]);
  }
  box(-7,268,-9,20,4.48,7,steel);
  box(13,268,8.4,13,1.4,4.6,night?glow(0xd3ab73):sky[2]);
  if(detail) {
    for(let i=0;i<4;i++)box(-14.6+5*i,272.48,-9,3.8,.97,5.8,trim);
    for(let i=0;i<6;i++)box(7.2+2.3*i,268,-10,1.15,1.05,5.3,aluminium);
  }
  // Share the two mast joints. Only the exposed beacon and collars need
  // caps. The mast stands outside the diffuser lighting pass below.
  const unit=circle(detail?8:5);
  const ring=(y,r)=>unit.map(([x,z])=>[-18.2+x*r,y,7.15+z*r]);
  const foot=ring(289,1.56),tip=ring(298.3,1.13);
  m.skin(ring(268,2.05),foot,steel,false);
  m.skin(foot,tip,night?glow(violet):trim,false);
  m.skin(tip,ring(334.27,.21),night?glow(0xb5c9ed):aluminium,false);
  m.skin(ring(334.27,.34),ring(335.28,.22),night?glow(0xff4425):0xb6493b);
  if(detail)for(const y of [297,307,317,327]) {
    const r=1.43-(y-297)*.025;
    m.skin(ring(y,r),ring(y+.53,r),night?glow(0x7d9bce):steel);
  }
  // Fold the two leading edges over the mast house. The other end of
  // the sail stays open above the bar so the terrace is visible from above.
  // Approximate the LED falloff on the diffuser itself. The vertex bake
  // follows the falling crest, leaving the open terrace comparatively dim.
  m.floodlight(0xe4eaff,(code,x,y)=>{
    if(y<268||y>298||code===steel)return 0;
    const rise=Math.max(6,26-.65*Math.max(0,x+11));
    return .13+1.06*Math.min(1,(y-268)/rise);
  });
  const a=sail(m,true),b=sail(m,false);
  for(let i=1;i<a.length;i++) {
    const left=a[i-1].crest,right=a[i].crest,end=b[i].crest,start=b[i-1].crest;
    const top=night?(i%2?0x405b97:0x465f9b):i%2?steel:0x5d6973;
    m.face(top,left,right,end,start);
  }
  // Join the actual sloping returns. Projecting the crest straight down
  // would leave wedge-shaped gaps at terrace level.
  const panes=detail?6:2;
  let lo=b[0].sill,hi=b[0].crest;
  for(let j=1;j<=panes;j++) {
    const right=mix(b[0].sill,a[0].sill,j/panes),top=mix(b[0].crest,a[0].crest,j/panes);
    m.face(night?diffuser[j%2]:sky[2+j%2],lo,right,top,hi);
    lo=right;hi=top;
  }
  const u=a.at(-1),v=b.at(-1);
  m.face(night?0x405697:sky[2],u.sill,v.sill,v.crest,u.crest);
}

export function wilshireGrand(m) {
  const {detail,night,face}=m,n=detail?6:4,panel=facade(face);
  const front=[],inner=[];
  for(let i=0;i<=n;i++) {
    const x=-26.45+51.25*i/n,u=-24.1+46.95*i/n;
    front.push([x,bow(x)]);
    inner.push([u,i===n?2.53:7.13-.00682*u*u]);
  }
  const east=[inner[n],[29.22,1.97],[29.21,-4.05],[22.55,-3.23]];
  const west=[[-28.32,-4.04],[-28.3,.55],inner[0]];
  const back=[[22.66,-16.85],[-27.8,-16.85]];
  const lower=[...inner,...east.slice(1),...west.slice(0,2)];
  terrace(m,lower,n+3,-14,245,ink,steel);
  const side=[inner[0],...front,inner[n]], rear=[east[3],...back,west[0]];
  for(const wall of [side,rear])for(let j=0;j<wall.length-1;j++)
    curtain(m,bay(panel,wall[j],wall[j+1]),wall===side?j:j+12,wall===side?(j===2||j===3?2:1):0);
  // Close each occupied wing above the open slot, preserving its inset ends.
  const wing=(a,b,c,d)=>{
    face(steel,point(a,268),point(b,268),point(c,268),point(d,268));
    face(ink,point(c,245),point(d,245),point(d,268),point(c,268));
  };
  for(let j=0;j<n;j++)wing(front[j],front[j+1],inner[j+1],inner[j]);
  wing(back[0],back[1],west[0],east[3]);
  for(const end of [east,west])for(let j=1;j<end.length;j++) {
    const {strip,w}=bay(panel,end[j-1],end[j]);
    const line=night?glow(j===1?violet:blue):aluminium;
    strip(.07,.93,0,245,.12,sky[1]);
    strip(.05,.05+.47/w,0,245,.26,line);
    const slots=j===2&&end===east?34:9;
    if(detail)for(let k=1;k<slots;k++) {
      const y=k*245/slots;
      strip(.1,.9,y,y+.53,.19,ink);
    }
  }
  for(const wall of [front,back])for(const p of [wall[0],wall.at(-1)]) {
    const col=night?glow(wall===front?blue:violet):aluminium;
    m.beam(point(p,1),point(p,268),.34,col);
  }
  wilshirePodium(m,[...front.slice(n/2-1),...east,...back,west[0]],panel);
  wilshireRoof(m);
}

// Crypto.com Arena. The round OSM footprint is the base of the bowl.
// The office nose follows the wedge between the two oblique pavements.
const span=153.01, eaves=33.2, halfLength=77.35, baseRadius=67.2;
const white=0xd9d7d0, concrete=0x989591, smoke=0x354652, cherry=0xb22531;
// The panel layout and standing seam widths are approximate. Keep the
// surveyed 153.01 m truss, 45.72 m ridge and both maintenance walks.
const membrane=[0xcac9c4,0xd1d0cb,0xcdccc5,0xd6d4cd,0xc7c8c4,0xceccc7];
const moonlit=[0x8997a3,0x96a1ac,0x8b99a6,0x9aa5ae,0x84929e,0x919eaa];
function arenaRoof({face,detail,night},unit) {
  const intervals=unit.length/2,bays=detail?8:6,rail=detail?2:1;
  const walkStart=Math.floor(intervals/6);
  const rows=[];
  for(let j=0;j<=intervals;j++) {
    const s=unit[j][0],r=s*span/2,z=halfLength*unit[j][1];
    const stop=Math.min(30.5,.9*r);
    const shoulder=detail?Math.min(51.25,stop+.75*(r-stop)):(stop+r)/2;
    const row=[];
    for(let i=0;i<=bays;i++) {
      const k=i-bays/2,u=Math.abs(k);
      const x=Math.sign(k)*(u<=rail?stop*u/rail:u===rail+1?shoulder:r);
      row.push([x,eaves+(45.28-eaves)*(s*s-(2*x/span)**2),z]);
    }
    rows.push(row);
  }
  // Split the skin at the flashing and walkways. No second sheet behind
  // the joints. Every piece terminates on the folded truss at either end.
  const panels=(a,b,j)=>{
    const end=Math.min(j,intervals-1-j);
    for(let i=0;i<bays;i++) {
      const col=(night?moonlit:membrane)[suite(i,j)%6];
      if(j===0) {face(col,a[0],b[i+1],b[i]);continue;}
      if(j===intervals-1) {face(col,a[i],a[i+1],b[0]);continue;}
      const left=i<bays/2,outer=left?i:i+1,inner=left?i+1:i;
      const station=Math.abs(outer-bays/2);
      const walk=station===rail&&end>=walkStart;
      const seam=detail&&(station===1&&end>=4||station===3&&end>=6);
      if(!walk&&!seam) {
        face(col,a[i],a[i+1],b[i+1],b[i]);
        continue;
      }
      const invA=1/Math.abs(a[inner][0]-a[outer][0]),invB=1/Math.abs(b[inner][0]-b[outer][0]);
      let p=a[outer],q=b[outer];
      const cuts=detail?2:1;
      for(let k=0;k<cuts;k++) {
        const w=walk?(k?2.08:1.47):(k?1.08:.66);
        const u=mix(a[outer],a[inner],w*invA),v=mix(b[outer],b[inner],w*invB);
        // Drain channels taper to zero depth at the truss bearings.
        if(seam&&k===0)(j%2?u:v)[1]-=.13;
        const tint=walk?(k?trim:steel):k?white:night?0x606f7e:0x909390;
        if(left)face(tint,p,u,v,q);
        else face(tint,u,p,q,v);
        p=u;q=v;
      }
      if(left)face(col,p,a[inner],b[inner],q);
      else face(col,a[inner],p,q,b[inner]);
    }
  };
  let previous=rows[0];
  for(let j=1;j<=intervals;j++) {
    const row=rows[j];
    if(j%2||j===intervals) {
      panels(previous,row,j-1);
      previous=row;
      continue;
    }
    const mid=j===intervals/2;
    const above=rows[j-1],below=rows[j+1];
    const left=(mid?1.36:.83)/(above[0][2]-row[0][2]);
    const right=(mid?1.36:1.25)/(row[0][2]-below[0][2]);
    const front=[],back=[],crest=[];
    for(let i=0;i<=bays;i++) {
      const p=row[i];
      crest.push([p[0],p[1]+(mid?.44:.36),p[2]]);
      front.push(mix(p,above[i],left));
      back.push(mix(p,below[i],right));
    }
    panels(previous,front,j-1);
    for(let i=0;i<bays;i++) {
      face(night?0xafb8bd:white,front[i],front[i+1],crest[i+1],crest[i]);
      face(night?0x606c79:0x858987,crest[i],crest[i+1],back[i+1],back[i]);
    }
    // Close the raised bearings against the exact rim, including the two
    // tips of the centre truss. The long chord stays level with the eaves.
    face(steel,front[0],crest[0],row[0]);
    face(steel,row[0],crest[0],back[0]);
    face(steel,row[bays],crest[bays],front[bays]);
    face(steel,back[bays],crest[bays],row[bays]);
    previous=back;
  }
}

// Entry aprons and the light under the two canopies are approximate. Keep
// the paving on the local grade and inside the mapped pedestrian routes.
const paving=0x928979, soffit=0x897c70, fascia=0x888481;
function arenaEntry(m,at,start,end,r) {
  const {detail,night,face}=m;
  const edge=night?glow(0xe9bb80):cherry;
  for(let i=start;i<end;i++) {
    const a=at(i,8.8,r),b=at(i+1,8.8,r);
    const u=at(i,7.94,r-.2),v=at(i+1,7.94,r-.2);
    face(white,a,b,at(i+1,9.6,67.9),at(i,9.6,67.9));
    face(edge,u,v,b,a);
    if(!detail)continue;
    face(soffit,v,u,at(i,8.35,67.5),at(i+1,8.35,67.5));
    m.beam(at(i,2,66.95),a,.35,trim);
    if(i%2===0)m.beam(a,at(i,15.65,69.87),.15,steel);
  }
  if(detail) {
    face(steel,at(start,7.94,r-.2),at(start,8.8,r),at(start,9.6,67.9),at(start,8.35,67.5));
    face(steel,at(end,8.35,67.5),at(end,9.6,67.9),at(end,8.8,r),at(end,7.94,r-.2));
  }
  if(!detail&&r<75)return;
  m.drape(()=>{
    for(let i=start;i<end;i++) {
      const a=at(i,.21,r-.35),b=at(i+1,.21,r-.35);
      face(paving,a,b,at(i+1,.27,66.9),at(i,.27,66.9));
      face(granite,at(i,-.65,r-.35),at(i+1,-.65,r-.35),b,a);
    }
    face(granite,at(start,-.65,66.9),at(start,-.65,r-.35),at(start,.21,r-.35),at(start,.27,66.9));
    face(granite,at(end,-.65,r-.35),at(end,-.65,66.9),at(end,.27,66.9),at(end,.21,r-.35));
  });
}

const foyers=[0x293948,0x354855,0x34404c,0x47596a,0x574939,0x705a40];
const hallLights=[0xb89461,0xd7a96e,0x8a979e,0xb78553,0xe7bf84];
function concourse(m,unit) {
  const {night,detail,face}=m,n=unit.length;
  const panel=facade(face);
  const at=(i,y,r,d=r)=>[r*unit[i%n][0],y,d*unit[i%n][1]];
  const ring=(y,r,d=r)=>unit.map(([x,z])=>[r*x,y,d*z]);
  const base=ring(6.4,baseRadius),lintel=ring(24.35,72.6),rim=ring(27.2,73.9);
  const lip=ring(eaves,span/2,halfLength);
  const live=Math.ceil(.6*n),last=Math.floor(.76*n)+1,side=Math.round(.175*n);
  m.skin(lintel,rim,night?glow(0xe52733):cherry,false);
  for(let i=0;i<n;i++) {
    const j=(i+1)%n,key=suite(i,81);
    const door=i>=live&&i<last||i>=side&&i<n/4;
    // Both ends of these bays lie inside an annex up through the first
    // transom. Keep the flanking bays where the two walls actually cross.
    const az=(i+.5)/n,behind=az<.09||az>.92||az>.4&&az<.515;
    if(!behind)face(granite,at(i,-18,baseRadius),at(j,-18,baseRadius),base[j],base[i]);
    const [x,z]=unit[i],[X,Z]=unit[j],dx=X-x,dz=Z-z;
    const shade=Math.round(2*Math.abs(z));
    const pane=(l,t,lo,hi,r,R,col)=>panel(col,x+dx*l,z+dz*l,x+dx*t,z+dz*t,lo,hi,r,R);
    const stripe=(lo,hi,r,R,col)=>panel(col,x,z,X,Z,lo,hi,r,R);
    if(detail) {
      const a=at(i,14.3,69.58),b=at(j,14.3,69.58);
      const lower=night?glow(foyers[door?5:key%3]):sky[1+shade];
      const upper=night?glow(foyers[1+(key>>5)%4]):sky[2+shade];
      if(!behind)face(lower,base[i],base[j],b,a);
      face(upper,a,b,lintel[j],lintel[i]);
      // Light a group of panes behind the transoms, leaving dark bays
      // and the frame visible through both storeys of the concourse.
      const row=door?1:key%4,lo=[6.65,11.12,15.68,20.12][row],hi=[10.5,14.12,19.41,24.15][row];
      const l=(key>>4)%2/3+.01,t=door?.98:l+((key>>2)%3?.63:.30);
      const r=67.32+.301*(lo-6.4),R=67.32+.301*(hi-6.4);
      if(!behind||row>=2)pane(l,t,lo,hi,r,R,night?glow(hallLights[(key>>8)%5]):sky[shade+1+(row%3)]);
      stripe(27.38,28.2,74.17,74.53,smoke);
      if(!behind)stripe(10.62,10.95,68.72,68.82,steel);
      stripe(19.58,19.97,71.45,71.59,steel);
      for(const t of [.32,.65])pane(t,t+.022,6.4,24.35,67.42,72.82,steel);
      if(i%2===0) {
        // Fluted pier. Both flanks return into the sloping wall, leaving
        // no hidden rear face under the glazing.
        const bottom=at(i,5.85,67.73),top=at(i,27.35,74.81);
        const edge=(d,y,r)=>[x*r+d*z,y,z*r-d*x];
        face(white,edge(-.6,5.85,67.05),bottom,top,edge(-.6,27.35,73.8));
        face(white,bottom,edge(.6,5.85,67.05),edge(.6,27.35,73.8),top);
      }
      if(door) {
        // One local sample per doorway group. Carry the low end below
        // the paving so the outer jambs still meet it on a cross-slope.
        const sill=-1.12;
        m.footing(()=>{
          for(let k=0;k<3;k++) {
            const l=(k+.05)/3,r=(k+.95)/3;
            const tint=night?glow(hallLights[(key+k)%5]):sky[k===1?1:2];
            pane(l,r,sill,5.38,67.31,67.31,tint);
          }
        },(x+X)*.5*67.31,(z+Z)*.5*67.31,sill,7.4);
      } else if(i%2&&!behind)stripe(1.15,5.46,67.31,67.31,night?glow(0x71604b):smoke);
    } else {
      const tint=night?glow(foyers[key%foyers.length]):sky[shade+1];
      face(tint,base[i],base[j],lintel[j],lintel[i]);
      if(door||key%5===0)pane(.08,.86,15.66,22.52,70.13,72.20,night?glow(0xc89a66):sky[shade+2]);
      pane(0,.068,5,26,67.6,73.8,trim);
    }
    stripe(14.3,15.5,69.84,70.21,aluminium);
  }
  // Only the last courses need the warm wash. Keep the vertex falloff
  // out of the roof, glazing and office wings altogether.
  m.floodlight(0xffbd80,(code,x,y,z)=>{
    if(code===paving||code===soffit) {
      const reach=x<0?76.05:73.4;
      return .07+.92*Math.max(0,(reach-Math.sqrt(x*x+z*z))/(reach-66.9));
    }
    if(code===fascia)return y<28?.32:.05;
    return code===granite&&y>0?.16:0;
  });
  if(detail) {
    const shoulder=ring(32.12,75.83,76.48);
    m.skin(rim,shoulder,fascia,false);
    m.skin(shoulder,lip,white,false);
  } else m.skin(rim,lip,fascia,false);
  arenaEntry(m,at,live,last,76.05);
  arenaEntry(m,at,side,n/4,73.4);
}

function arenaAnnex(m,plan,height,end,cx,cz) {
  const {detail,night}=m,panel=facade(m.face);
  // The office tip is 145 m from the central height sample.
  m.skin(plan.map(p=>point(p,-26)),plan.map(p=>point(p,height)),concrete,false);
  const cap=plan.map(([x,z])=>[cx+(x-cx)*1.014,Math.abs(z-end)<1?end:cz+(z-cz)*1.013]);
  terrace(m,cap,end<0?5:0,height,height+.61,trim,0xa6a5a0);
  for(let i=0;i<plan.length;i++) {
    const a=plan[i],b=plan[(i+1)%plan.length];
    if(Math.max(length(a[0],a[1]),length(b[0],b[1]))<baseRadius-1)continue;
    const {strip,w}=bay(panel,a,b);
    const rows=detail?3:1,bays=Math.max(1,Math.round(w/3.6));
    for(let k=0;k<rows;k++) {
      const y=3+(height-4)*k/rows;
      const key=suite(i+rows,k),Y=y+(height-4)/rows-.8;
      const tint=night?glow(foyers[key%foyers.length]):sky[1+(key>>6)%3];
      strip(0,1,y,Y,.08,tint);
      if(detail&&bays>=3&&key%3) {
        const span=Math.min(bays-1,1+(key>>8)%3);
        const l=((key>>3)%(bays-span+1))/bays,t=l+span/bays;
        strip(l,t,y,Y,.12,night?glow(hallLights[key%5]):sky[3]);
      }
    }
    if(detail) {
      strip(0,1,height-1.1,height-.47,.16,night?glow(0xd32c35):cherry);
      for(let k=1;k<bays;k++) {
        const l=k/bays-.11/w,r=k/bays+.11/w;
        strip(l,r,3,height-1.2,.17,steel);
      }
    }
  }
}

function arenaPlant(m) {
  // Clerestory glazing at the office tip and screened plant on both wings.
  m.box(.4,21.01,-125,13.4,1.22,13.7,trim);
  for(let i=0;i<5;i++)m.face(m.night?glow(0xb98c57):sky[1],...m.rect(.4,22.29,-130+2.5*i,11.9,1.73));
  for(const [x,z] of [[3,-110],[8,-87],[25,-85],[9,81]]) {
    const y=z>0?14.91:21.01;
    m.box(x,y,z,10,1.21,5.7,steel);
    for(const s of sides) {
      m.face(trim,...m.rect(x+s*2.37,y+1.27,z,3.84,4.62));
      for(let j=-1;j<=1;j++)m.face(steel,...m.rect(x+s*2.37,y+1.33,z+j*1.21,3.1,.67));
    }
  }
}

export function cryptoArena(m) {
  const n=m.detail?40:24,unit=circle(n);
  const nose=[[-4,-145.25],[-11,-133],[-13,-112],[-5.6,-87],[-15,-57],
    [50,-39],[44,-73],[26,-106],[12,-134],[4,-145.25]];
  const rear=[[-47,41],[-34,73],[-6,83.2],[2,86.1],[23,86.1],[32,79],[45,65],[48,41]];
  arenaRoof(m,unit);
  arenaAnnex(m,nose,20.4,-146,10,-97);
  arenaAnnex(m,rear,14.3,232.8672-146,0,62);
  if(m.detail)arenaPlant(m);
  // Only the two exposed arcs between the office and the loading dock.
  const bowl=unit.map(([x,z])=>[x*baseRadius,z*baseRadius]),q=n/8;
  footing(m,bowl.slice(q-1,3*q+1),[...nose.slice(5),...nose.slice(0,5)],
    bowl.slice(n/2+(m.detail?1:0),7*q+2),rear);
  concourse(m,unit);
}

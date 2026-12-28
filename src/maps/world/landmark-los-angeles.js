// Downtown Los Angeles. Local plans run from left to right as seen from
// outside, so the same edges give outward normals and upward-facing roofs.
import { glow, prism, sides, tau } from './landmark-architecture.js';

const stone=0xe9e5da, trim=0xbcc4ca, granite=0x858688, steel=0x55616b;
const glass=[0x597286,0x7290a4,0x87a3b6,0x496377,0x9cafb8,0x678598];
const point=([x,z],y,s=1)=>[x*s,y,z*s];

// A low projecting concrete toe follows the DEM at both ends of each bay.
// The wall behind continues below ground. Only the toe moves with the street,
// leaving the long floor lines and the skyline level on sloping terrain.
function footing(m,plan,cx=0,cz=0) {
  const course=(y,d)=>plan.map(([x,z])=>{
    const r=Math.hypot(x-cx,z-cz);
    return [x+d*(x-cx)/r,y,z+d*(z-cz)/r];
  });
  m.drape(()=>m.skin(course(-1.8,.48),course(1.3,-.08),granite,false));
}

// Each step removes an opposing pair of curved flanks or the four square
// corners. The 24 m radius cuts the sides of the office square at ±12 m.
const side=12*Math.sqrt(3), drum=12*Math.SQRT2;
function bankPlan(level,detail) {
  const arc=(r,angle,n)=>Array.from({length:n+1},(_,i)=>{
    const a=angle*(2*i/n-1);
    return [r*Math.sin(a),r*Math.cos(a)];
  });
  const small=arc(24,Math.PI/6,detail?3:2);
  const front=level===0?arc(side*Math.SQRT2,Math.PI/4,detail?6:4):
    level===3?arc(drum,Math.PI/4,detail?6:4):small;
  const half=[...front];
  if(level===1)half.push([side,side]);
  if(level===2)half.push([12,12]);
  for(const [x,z] of small)half.push([z,-x]);
  if(level===1)half.push([side,-side]);
  if(level===2)half.push([12,-12]);
  return half.concat(half.map(([x,z])=>[-x,-z]));
}

function bankOffices(m,level,y,top,rows) {
  const {detail,night,face}=m, plan=bankPlan(level,detail);
  const count=detail?rows:[6,1,1,1][level], pitch=(top-y)/count;
  for(let i=0;i<plan.length;i++) {
    const a=plan[i],b=plan[(i+1)%plan.length],w=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const p=(t,h,s=1)=>[(a[0]+(b[0]-a[0])*t)*s,h,(a[1]+(b[1]-a[1])*t)*s];
    const sheet=(l,r,h,H,s,col)=>face(col,p(l,h,s),p(r,h,s),p(r,H,s),p(l,H,s));
    const tint=glass[(i*5+level+3)%glass.length];
    sheet(0,1,y,top,1,detail?tint:i%3?0x94a5b0:0x8295a6);
    face(granite,[0,top,0],point(a,top),point(b,top));
    for(let j=0;j<count;j++) {
      const h=y+pitch*(j+1),edge=j===count-1;
      const width=detail?(edge?1.93:1.29):3.2;
      const key=(17*i+31*j+7*i*j+11*level+j*j)%47;
      // Recessed glass, projecting limestone ribbons and occupied suites.
      sheet(0,1,h-width,h,1.011,edge?stone:j%4?0xe0dfd9:0xf5f0e7);
      if(key<(detail?6:13)) {
        const left=key%2?.03:.43, light=key%3?0xecbb79:0xbcd8e2;
        sheet(left,left+.53,h-width-(detail?1.76:3.7),h-width-.16,1.003,
          night?glow(light):glass[(key+2)%glass.length]);
      }
    }
    if(!detail)continue;
    const bays=Math.round(w/(level?2.28:1.73));
    for(let k=1;k<bays;k++)sheet(k/bays-.055/w,k/bays+.055/w,y,top,1.006,steel);
    face(trim,point(a,top,1.011),point(b,top,1.011),point(b,top),point(a,top));
  }
}

function bankCrown(m) {
  const {face,tower,night,detail,rect}=m, n=detail?24:16;
  const panel=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
  const light=night?glow(0xffead0):stone;
  for(let i=0;i<n;i++) {
    const a=tau*i/n,b=tau*(i+1)/n;
    const belt=(y,Y,r,col)=>face(col,panel(a,r,y),panel(b,r,y),panel(b,r,Y),panel(a,r,Y));
    belt(280,307.8,drum,night?glow(i%4?0xb6d5ea:0xe4f4ff):glass[(i+2)%6]);
    belt(280,287.4,17.09,0x394e60);
    if(detail)belt(286.6,288.1,17.23,light);
    belt(305.9,307.8,17.15,light);
    if(detail) {
      const u=.009;
      face(trim,panel(a-u,17.1,280),panel(a+u,17.1,280),panel(a+u,17.1,306),panel(a-u,17.1,306));
      for(const y of [281.8,284.7,294.1,300.6])belt(y,y+.33,17.14,y<286?trim:stone);
    }
  }
  if(detail) {
    tower(0,307.8,0,17.15,1.16,16.72,steel,n);
    tower(0,308.96,0,14.46,.82,14.46,granite,n);
  } else tower(0,307.8,0,17.15,1.98,16.72,steel,n);
  // Painted landing circle and H on the elevated deck. The obstruction
  // lights, outside the pad, set the surveyed high point.
  if(detail)for(let i=0;i<n;i++) {
    const a=tau*i/n,b=tau*(i+1)/n;
    face(stone,panel(a,10.3,309.82),panel(b,10.3,309.82),panel(b,9.84,309.82),panel(a,9.84,309.82));
  }
  for(const s of sides)face(stone,...rect(2.22*s,309.82,0,1.04,7.2));
  face(stone,...rect(0,309.82,0,3.4,1.06));
  for(const s of sides)for(const t of sides) {
    const col=night?glow(0xff3622):0xb43f31;
    tower(s*11.1,308.96,t*11.1,.43,310.2864-308.96,.3,col,4);
  }
}

export function usBankTower(m) {
  const {detail,night,face,box}=m, base=bankPlan(0,detail);
  const lobby=night?glow(0xd6a972):0x344b5d;
  m.skin(base.map(p=>point(p,-14)),base.map(p=>point(p,8)),lobby,false);
  footing(m,base);
  // The low, L-shaped terrace wraps the east and uphill sides. Its inside
  // edge runs under the tower, not over the adjacent Bunker Hill steps.
  const deck=[[-17,-38],[-15.5,-30],[-18,-22],[18,-15],[20,21],[30.6,29.4],[30.6,-38]];
  prism(m,deck,-14,8,granite,trim);
  footing(m,deck,24,-27);
  if(detail) {
    for(const [x,z] of base)if(z>0||x< -17)
      m.beam([x,-11,z],[x,8,z],.42,stone);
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
  bankOffices(m,0,8,195,48);
  bankOffices(m,1,195,225,8);
  bankOffices(m,2,225,250,6);
  bankOffices(m,3,250,280,8);
  bankCrown(m);
}

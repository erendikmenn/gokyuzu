// São Paulo modernism. The MASP porticoes and the Copan brises are structural
// surfaces. Their silhouettes and the open street level survive the far LOD.
import { glow, panel, prism, sides, wall } from './landmark-architecture.js';

const concrete=0xb3a99a, black=0x212e37, silver=0xa3afb5, ash=0x958b7a;
const panes=[0x5c7481,0x405363,0x788c92,0x526778,0x394a56,0x718797];

export function masp(m) {
  const {box,face,detail,beam,night}=m;
  const red=night?glow(0xba261b):0xe53525;
  const r=35.7,d=15;
  // A 74 m centre spacing between the two pairs of supports. No solid
  // podium in the vão livre. Include a soffit for views from below the slab.
  for(const z of [-8.3,9.3]) {
    for(const s of sides)box(37*s,-10,z,3.28,35,2.84,red);
    box(0,22,z,70.72,3,2.84,red);
    if(detail) {
      for(const s of sides) {
        const p=wall(38.64*s,z,s,0);
        for(let i=1;i<10;i++)panel(m,p,0,2.47*i,2.82,.039,.033,0xba3325);
      }
      for(let i=-4;i<=4;i++)face(0xb23525,...m.rect(i*7.5,25.018,z,.15,2.77));
    }
  }
  box(0,8,0,2*r,.68,2*d,concrete);
  face(0x514c47,...m.rect(0,8,0,2*r,2*d).reverse());
  box(0,19.97,0,2*r,2.03,2*d,concrete);
  box(0,21.77,0,2*r-1,.29,2*d-1,0x767470);
  for(const sign of sides)for(const end of [false,true]) {
    const p=end?wall(sign*r,0,sign,0):wall(0,sign*d,0,sign);
    const half=end?d:r, n=detail?(end?21:50):(end?6:13);
    const dx=2*half/n;
    for(let j=0;j<n;j++) {
      const u=(j+.5)*dx-half;
      for(let k=0;k<2;k++) {
        const colour=night && (k===0||(Math.floor(j/6)*7+sign)%5!==1)?glow(k?0xd6be92:0xa9733c):
          panes[((detail?Math.floor(j/4):j)+k+(end?3:0))%panes.length];
        panel(m,p,u,8.68+5.65*k,dx,5.65,-.08,colour);
      }
      if(detail) {
        const x=u-dx*.5;
        beam(p(x,8.68),p(x,20),.095,black);
        if(j%4===0) {
          panel(m,p,x,20,.055,1.99,.015,0x716b61);
          panel(m,p,u,20.41,.14,.09,.03,0x736b62);
        }
      } else panel(m,p,u-dx*.5,8.68,.156,11.32,.013,black);
    }
    for(const y of [8.69,14.31,19.9])panel(m,p,0,y,2*half,.19,.043,black);
  }
  box(20.2,-5,-3.6,3.45,13,4.92,black);
  if(!detail) {
    face(concrete,[8.5,.1,.8],[19,8.1,.8],[19,8.1,-1.9],[8.5,.1,-1.9]);
    return;
  }
  // The offset stair at the east end leaves a view through the free span.
  for(let i=0;i<19;i++) {
    const x=8.8+i*.54, y=.41*(i+1);
    box(x,y-.46,-.55,.56,.46,2.85,concrete);
  }
  for(const z of [-1.9,.8]) {
    beam([8.5,.1,z],[19,8.1,z],.43,concrete);
    beam([8.5,1.32,z],[19,9.32,z],.091,silver);
    for(let j=0;j<6;j++)beam([8.6+2*j,.2+1.52*j,z],[8.6+2*j,1.4+1.52*j,z],.067,silver);
  }
  // Recessed underside girders and reflected ceiling lamps.
  for(let j=-7;j<=7;j++) {
    box(j*4.56,7.74,0,.22,.32,29.98,0x494744);
    for(const z of [-9,-3,3,9])box(j*4.56,7.62,z,.39,.14,1.45,night?glow(0xffdb9f):silver);
  }
  for(const x of [-24,-8,8,24]) {
    box(x,22,1,7,.33,5.3,silver);
    for(let j=-3;j<=3;j++)box(x+j*.88,22.31,1,.5,.16,5.2,0x54626b);
  }
}

// Stations measured on the north facade of the S. The opposite side is
// offset along the normal, not translated in Z. This preserves the narrow
// west return and the long tangent on the east end. Third column = yaw.
const ribbon=[
  [-59.36,31.88,-69],[-53.6,17,-69],[-47.6,1.4,-61],[-44.8,-2.8,-51],
  [-41,-6.3,-40],[-33.4,-11.8,-26],[-25.2,-14.5,-11],[-17.5,-15.6,0],
  [-9,-14.4,8.5],[0,-13.1,8.5],[8.2,-11.8,0],[13.9,-12.1,-9],
  [18.6,-13.4,-19],[23.2,-15.6,-30],[27.3,-18.3,-40],[36.8,-28.6,-47.4],[46.5,-39.1,-47.4],
];
const ivory=0xfff6d9, ceramic=0xe3ddce;
function station([x,z,angle]) {
  const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
  return (y,d)=>[x-s*d,y,z+c*d];
}

export function copan(m) {
  const {detail,box,face,night,beam}=m;
  const stations=(detail?ribbon:ribbon.filter((_,i)=>i%2===0)).map(station);
  // The 20 m gallery follows the lot edge behind the tower. Preserve the
  // recessed south-west corner occupied by the adjoining cinema.
  const plinth=[[-57.48,40.04],[-44,42.31],[-29.55,46.56],[-28.41,39.44],[-22.68,10.9],
    [-12,13.3],[55,31.39],[59,30.7],
    [70.7,-3],[64,-29.8],[60.5,-38],[54,-41.7],[49.5,-40.5],[46.8,-38],[58.8,-27],
    [39,-5.7],[20,5],[8.9,6],[-16,2],[-23,2.6],[-31.8,9.3],[-42.8,38.5],[-55.33,33.92]];
  prism(m,plinth,-16,20,ceramic,0x9f9486);
  for(let i=0;i<14;i++) {
    const [x,z]=plinth[i],[X,Z]=plinth[i+1],length=Math.hypot(X-x,Z-z);
    const p=wall((x+X)/2,(z+Z)/2,(z-Z)/length,(X-x)/length);
    if(!detail) {
      for(const y of [1,11.5])panel(m,p,0,y,length-.16,7.65,.085,black);
      continue;
    }
    for(const y of [1,6,11.5,16.6]) {
      const fill=night&&y===1?glow(0xb68a50):y===11.5?0x56564e:black;
      panel(m,p,0,y,length-.16,y<12?3.37:2.44,.085,fill);
    }
    const n=Math.ceil(length/4.8);
    for(let j=0;j<n;j++)panel(m,p,length*(j/n-.5),1,.36,18.4,.17,concrete);
  }
  for(let i=1;i<stations.length;i++) {
    const a=stations[i-1],b=stations[i];
    // Arcaded shops, gallery soffit and roof parapet.
    face(black,b(-16,1.6),a(-16,1.6),a(11.8,1.6),b(11.8,1.6));
    face(ceramic,b(11.8,-.24),a(11.8,-.24),a(13.2,-.24),b(13.2,-.24));
    face(ash,b(11.8,17.85),a(11.8,17.85),a(11.8,-.24),b(11.8,-.24));
    face(0x857d73,a(110,.26),a(110,17.84),b(110,17.84),b(110,.26));
    face(ivory,b(109.03,.22),a(109.03,.22),a(110.2,.22),b(110.2,.22));
    face(ceramic,a(-16,17.84),b(-16,17.84),b(110,17.84),a(110,17.84));
    if(!detail) {
      face(night?glow(0x876444):0x617076,b(13.2,.26),a(13.2,.26),a(109.05,.26),b(109.05,.26));
      for(let j=0;j<32;j++) {
        const y=13.2+j*3;
        if(j!==20&&j!==26)face(ivory,b(y,0),a(y,0),a(y+1.43,0),b(y+1.43,0));
        if(j%2===0)face(night&&(i+j)%3?glow(0xddad69):panes[i%6],
          a(y,17.94),b(y,17.94),b(y+2.73,17.94),a(y+2.73,17.94));
      }
      continue;
    }
    beam(a(-16,1.48),a(11.9,1.48),.65,concrete);
    for(const y of [4.95,9.1])face(ceramic,b(y,.88),a(y,.88),a(y+.56,.88),b(y+.56,.88));
    // Projecting white blades have both a top and a lip. Interrupt them
    // at the two unshaded strips seen below the roof in the survey photos.
    for(let j=0;j<32;j++) {
      const y=13.2+3*j, k=(j*37+i*17+i*j)%13;
      const colour=night&&k<4?glow(k===2?0xc6d5ce:0xe1a765):panes[(k+i)%6];
      face(colour,b(y,.69),a(y,.69),a(y+3,.69),b(y+3,.69));
      face(colour,a(y+.66,17.94),b(y+.66,17.94),b(y+2.45,17.94),a(y+2.45,17.94));
      for(let k=0;k<3;k++) {
        if((j===20||j===26)&&k>0&&i>4)continue;
        const h=y+k;
        face(ceramic,b(h,-.13),a(h,-.13),a(h+.16,-.13),b(h+.16,-.13));
        face(ivory,a(h+.16,-.13),a(h+.16,.7),b(h+.16,.7),b(h+.16,-.13));
      }
    }
    beam(a(13.2,.04),a(109,.04),.075,concrete);
    beam(a(19.9,18),a(110,18),.28,ceramic);
    beam(a(110.15,.16),b(110.15,.16),.18,black);
    for(const d of [4.2,13.6]) {
      const h=i>6&&i<12?113.7:111.35;
      face(ash,b(110,d),a(110,d),a(h,d),b(h,d));
      face(ceramic,a(h,d),a(h,d+1.28),b(h,d+1.28),b(h,d));
      face(concrete,a(110,d+1.28),b(110,d+1.28),b(h,d+1.28),a(h,d+1.28));
    }
  }
  for(const end of [0,stations.length-1]) {
    const p=stations[end], d=end?17.84:0, D=17.84-d;
    face(ceramic,p(-16,d),p(-16,D),p(110,D),p(110,d));
    if(!detail)continue;
    const [x,,z]=p(0,8.92), a=ribbon[end][2]*Math.PI/180, s=end?1:-1;
    const flank=wall(x,z,s*Math.cos(a),s*Math.sin(a));
    for(let j=0;j<32;j++)for(const edge of sides)panel(m,flank,edge*2.27,14.45+j*3,2.9,.61,.085,0x555852);
  }
  // External escape cores step out of the unshaded rear elevation.
  for(const [x,z,w,d] of [[-38,33,3,4],[-30,11,4,4],[6.5,8.2,5,5],[55.6,-21,3.6,4.4]]) {
    box(x,18,z,w,94,d,concrete);
    if(detail)for(let j=0;j<32;j++)box(x,19.9+j*2.87,z+d*.5,w+.1,.4,.46,ash);
  }
  for(const i of detail?[1,5,9,13,15]:[1,3,5,7]) {
    const p=stations[i](110,9.4);
    const size=i===1?5.4:i>11?7.7:6;
    box(...p,size,5,5.7,ceramic);
    if(detail) {
      box(p[0],113,p[2],size+.25,.42,6,ash);
      for(let j=-2;j<=2;j++)box(p[0]+j,113.48,p[2]-2.85,.68,1,.18,black);
    }
  }
}

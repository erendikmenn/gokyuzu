// Bayraklı. Section stations through the projecting sea-facing offices.
// The white end ribbons run continuously from the car park to the roof fin.
import { sides, glow, wall, panel } from './landmark-architecture.js';

const pale=0xeae4d6, concrete=0xccc7bd, silver=0xa6aab1, charcoal=0x344451;
const g1=0x55748b, g2=0x638399, g3=0x4b677e, dark=0x28313e;
// y, west curtain, west edge of side ribbon, return at the back
const stations=[
  [25,-12.9,-17.2,1.8],[30,-12.9,-13.7,.2],[36,-12.9,-12.8,-1.4],
  [42,-12.9,-13.6,-3.3],[48,-12.9,-15.5,-5.5],[57,-13.4,-18.6,-8.7],
  [65,-16.5,-21.2,-11.4],[72,-18.6,-22.5,-13.8],[78,-19.1,-22.7,-15.4],
  [84,-18.9,-22.1,-14.5],[91,-17.6,-20.2,-12.9],[99,-15.3,-17.6,-10.4],
  [107,-13.6,-15,-7.9],[116,-13.6,-12.1,-5.1],[127,-13.6,-8.6,-1.7],
  [139,-13.6,-4.8,2.2],[148,-13.6,-2.2,5.3],[154,-13.6,-1.5,7.3],
  [160,-13.6,-1.5,9.1],[169,-13.6,-1.5,11.7],[177,-13.6,-1.5,12.8],
  [186,-13.6,-1.5,12.8],
];
function section(y,i) {
  const j=stations.findIndex(p=>p[0]>=y);
  if(j<=0)return stations[j===0?0:stations.length-1][i];
  const a=stations[j-1],b=stations[j];
  return a[i]+(b[i]-a[i])*(y-a[0])/(b[0]-a[0]);
}

function podium(m,x,z,east,r) {
  const {detail,box,face,night}=m;
  const w=east+70.4, cx=x+east-w*.5;
  box(cx,-10,z,w,35,r*2,pale);
  box(cx,25,z,w-3.4,.35,r*2-2.86,silver);
  for(const side of sides) {
    const p=wall(x,z+side*r,0,side);
    const pt=(a,y,d)=>p(a*side,y,d);
    const strip=(a,b,c,d,y,Y,depth,col)=>face(col,pt(a,y,depth),pt(b,y,depth),pt(c,Y,depth),pt(d,Y,depth));
    strip(-70.4,east,east,-70.4,1.2,8.8,.05,charcoal);
    for(let j=0;j<4;j++) {
      const y=10.2+j*3.69,b=-12.5-4.25*j;
      strip(-70.4,b,b-1.79,-70.4,y,y+1.39,.07,dark);
      if(detail)for(let a=-69;a<b-2;a+=5.6)
        panel(m,p,a*side,y,.46,1.4,.11,night&&a%3< -2?glow(0xfcd397):concrete);
    }
    // Curving fillet of the podium. The two outer splines meet the shafts
    // at floor level rather than continuing underground as detached beams.
    const curves=[[-65,8.3,east-.51,4],[-36,18,19,16],[-24,22.2,8,23],[-17.2,25,1.8,25]];
    for(let j=1;j<curves.length;j++)for(const i of [0,2]) {
      const [a,b]=curves[j-1].slice(i),[c,d]=curves[j].slice(i);
      const q=pt(a,b,.25),t=pt(c,d,.25);
      face(concrete,q,t,pt(c,d-1.3,.25),pt(a,b-1.3,.25));
      if(detail)m.beam(q,t,.17,pale);
    }
    strip(4,east-4,east-12,3.5,13.03,19.46,.3,g3);
    if(detail)for(let a=-67;a<east-.5;a+=5.8)
      panel(m,p,a*side,1.2,.37,7.61,.12,silver);
  }
  const west=wall(x-70.4,z,-1,0),back=wall(x+east,z,1,0);
  for(const p of [west,back]) {
    panel(m,p,0,1.2,2*r,7.6,.054,g3);
    for(let j=0;j<4;j++) panel(m,p,0,10.2+3.69*j,r*2,1.39,.069,dark);
    if(detail)for(let j=-5;j<=5;j++)panel(m,p,4.91*j,1.2,.48,23.8,.101,concrete);
  }
}

function offices(m,x,z,r,phase) {
  const {box,face,detail,night,beam}=m;
  const d=r-1.77;
  const n=detail?40:16;
  const point=(side,y,u,offset=0)=>[x+(side>0?13.34:section(y,1))+side*offset,y,z-side*u];
  for(let i=0;i<n;i++) {
    const y=25.35+152*i/n,Y=25.35+152*(i+1)/n;
    for(const side of sides) {
      const a=(u,h,o)=>point(side,h,u,o);
      const band=side>0?y<81?1.67:1.12:y<56?1.02:.24;
      const mid=y+band;
      const cols=detail?12:1;
      face(band>.7?pale:charcoal,a(-d,y),a(d,y),a(d,mid),a(-d,mid));
      for(let j=0;j<cols;j++) {
        const u=d*(2*j/cols-1),v=u+2*d/cols;
        const lit=night&&(j*j*7+i*13+j*i*5+i*i*11+side*17+phase+53)%31<(detail?5:3);
        const colour=lit?glow((i+j)%2?0xecc194:0xb9d7ef):side>0?g3:y<56?charcoal:(i+3*j)%5?g2:g1;
        face(colour,a(u,mid),a(v,mid),a(v,Y),a(u,Y));
      }
      if(!detail)continue;
      if(side>0||y<56) {
        const o=side>0?.54:1.08;
        face(concrete,a(-d,y,o),a(d,y,o),a(d,mid,o),a(-d,mid,o));
        face(silver,a(-d,mid,o),a(d,mid,o),a(d,mid),a(-d,mid));
      }
      if(side<0&&y>=55&&y<109)
        for(let j=-2;j<=2;j++)beam(a(j*d/3,y,.27),a(j*d/3,Y,.27),.29,pale);
    }
    for(const side of sides) {
      const p=wall(x,z+d*side,0,side);
      const w=section(y,1),W=section(Y,1);
      const q=(a,h)=>p(a*side,h);
      face(g3,q(w,y),q(13.34,y),q(13.34,Y),q(W,Y));
      if(detail) {
        panel(m,p,0,y+.21,26.6,.121,.09,charcoal);
        if(y<142)panel(m,p,9.46*side,y,7.92,1.21,.147,concrete);
        if(y>=110)for(let j=-3;j<0;j++)panel(m,p,(j*3.36-1.7)*side,y,.093,3.8,.134,charcoal);
      }
    }
  }
  for(const y of [105.45,109.24,176.84])
    box(x-13.74,y,z,1.21,.69,2*d+.71,night?glow(0xffd5a0):pale);
  box(x-.13,177.35,z,26.94,2.69,2*d,dark);
  box(x-.13,180.04,z,27.21,.46,2*d+.61,pale);
  box(x+6,180.5,z,13.77,7.67,2*d-.92,concrete);
  if(detail) {
    for(let j=-3;j<=3;j++)
      box(x-13.6,25.35,z+j*d/3,.95,30.5,.89,pale);
    for(let j=-11;j<=11;j++)
      box(x-13.72,109.93,z+j*d/12,.19,66.9,.074,charcoal);
    for(let j=-2;j<=2;j++)
      box(x+13.85,25.35,z+j*d/2,.51,54.9,.58,concrete);
    for(let i=0;i<8;i++)box(x-7.27,180.5,z-21+6*i,7.3,1.6,4.1,silver);
  }
}

function ribbon(m,x,z,r,side) {
  const {detail,face,beam,box,night}=m;
  const pt=(a,y,d=0)=>[x+a,y,z+side*(r+d)];
  const strip=(a,b,A,B,y,Y,d,col)=>{
    const l=pt(a,y,d),r=pt(b,y,d),L=pt(A,Y,d),R=pt(B,Y,d);
    if(side>0)face(col,l,r,R,L);
    else face(col,r,l,L,R);
  };
  const line=night?glow(0xffd5a2):pale;
  for(let i=1;i<stations.length;i++) {
    const [y,,a,b]=stations[i-1],[Y,,A,B]=stations[i];
    const path=(u,v,w,col)=>strip(u,u+w,v,v+w,y,Y,.17,col);
    strip(a,b,A,B,y,Y,.04,y>176?concrete:g1);
    path(a,A,1.29,line);
    path(b-.79,B-.79,.79,pale);
    for(const [u,v] of [[a,A],[b,B]]) {
      face(silver,pt(u,y,-2.29),pt(u,y,.15),pt(v,Y,.15),pt(v,Y,-2.29));
      if(detail)beam(pt(u,y,.12),pt(v,Y,.12),.18,pale);
    }
    if(!detail)continue;
    path(a+1.38,A+1.38,.34,charcoal);
    path(a+1.85,A+1.85,.27,concrete);
    if(y<177) {
      for(let k=1;k<4;k++) {
        const u=a+2+(b-a-2.71)*k/4,v=A+2+(B-A-2.71)*k/4;
        path(u,v,.073,charcoal);
      }
      const offset=(a-b< -6?2.34:1.67);
      strip(a+offset,b-.8,a+offset+.36*(A-a)/(Y-y),b-.8+.36*(B-b)/(Y-y),y,y+.36,.24,charcoal);
    }
  }
  // The diagonal forks across the end wall below the mechanical penthouse.
  for(const [a,b,A,B,y,Y] of [[-12.5,-10.6,-3.5,-1.9,91,121],
    [-3.5,-1.9,11.34,12.8,121,170]])strip(a,b,A,B,y,Y,.282,concrete);
  const crest=t=>pt(-13.2+12.02*t,180.5+19.39*t,.07);
  face(charcoal,pt(-13.2,180.5),pt(-1.18,180.5),pt(-1.18,200));
  beam(crest(0),crest(1),.249,pale);
  box(x-.72,180.5,z+side*(r-.41),1.16,19.5,1.33,line);
  if(detail)for(let j=1;j<4;j++)beam(pt(-13.2+j*3.005,180.5,.07),crest(j/4),.17,pale);
}

export function folkart(m) {
  function building(x,z,east,r,phase) {
    podium(m,x,z,east,r);
    offices(m,x,z,r,phase);
    for(const side of sides)ribbon(m,x,z,r,side);
  }
  building(0,0,31.6,28.39,0);
  m.footing(()=>building(-3.5,110.9,28.1,28.24,9),-3.5,110.9);
}

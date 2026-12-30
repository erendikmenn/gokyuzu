// The Daiden and Sangedatsumon stand on different levels. Only their
// individual footprints are rebuilt. The 120 m of public court stays open.
import { glow, panel, sides, wall } from './landmark-architecture.js';

const timber=0x683635, beamEnd=0xf2e7cf, post=0x8a403b, shade=0x3c2924;
const red=0xbd4c35, lacquer=0x982d21, plaster=0xede6da, gold=0xd6aa47;
const tile=0x5f6d77, ridge=0x82909a, dark=0x364752, stone=0xb6ad9f;
const gateX=-1.1, gateZ=155.3;

// Irimoya. Four sloping planes up to the hip, two above it. Each corner
// curls up as the purlins approach the end. The ridge itself has a gentler bow.
function roof(m,x,z,y,w,d,topW,topD,h,lift,temple) {
  const {detail,face,beam,box}=m;
  const gabled=topD===0, knee=gabled?.44:1;
  const levels=detail?[0,knee*.47,knee]:[0,knee];
  if(gabled)levels.push(1);
  const rise=t=>h*(t*.34+.66*t*t);
  const tint=temple?timber:lacquer;
  const edge=m.night?glow(0xeaaa63):ridge;
  for(const s of sides)for(const end of [false,true]) {
    const p=end?wall(x,z,s,0):wall(x,z,0,s);
    const n=detail?12:4;
    const at=(u,t,offset=0)=>{
      const a=(w+(topW-w)*Math.min(1,t/knee))*.5;
      const b=(d+(topD-d)*t)*.5;
      const v=Math.abs(u)*n/2,i=Math.floor(v);
      const up=lift*(1-t)**2*((1-v+i)*(2*i/n)**6+(v-i)*(2*(i+1)/n)**6);
      return p(u*(end?b:a),y+rise(t)+up+offset,end?a:b);
    };
    for(let i=0;i<n;i++) {
      const u=2*i/n-1,v=2*(i+1)/n-1;
      for(let j=1;j<levels.length;j++) {
        const t=levels[j-1],r=levels[j];
        if(end&&r>knee)break;
        face(tile,at(u,t),at(v,t),at(v,r),at(u,r));
        if(r<=knee)face(tint,at(u,t,-.36),at(u,r,-.36),at(v,r,-.36),at(v,t,-.36));
      }
      face(!detail&&m.night?edge:dark,at(u,0,-.36),at(v,0,-.36),at(v,0),at(u,0));
      if(detail)beam(at(u,0,.012),at(v,0,.012),.085,edge);
    }
    if(end&&gabled) {
      const a=at(-1,knee),b=at(1,knee),c=at(0,1);
      face(plaster,a,b,c);
      beam(a,c,.25,tint);
      beam(b,c,.25,tint);
      beam(a,b,.26,tint);
      if(detail) {
        for(let j=-3;j<=3;j++) {
          const u=j/4;
          beam(at(u,knee),p(u*d*.5*(1-knee),y+h-(h-rise(knee)-lift*.1)*Math.abs(u),topW/2+.05),.12,tint);
        }
        panel(m,p,0,y+rise(knee)+.38,2.08,1.17,topW/2+.23,shade);
      }
    }
    if(!end)for(const sign of sides) {
      for(let j=1;j<levels.length;j++)
        beam(at(sign,levels[j-1],.052),at(sign,levels[j],.052),.19,ridge);
      if(detail)m.tower(...at(sign,0),.165,.57,.08,temple?gold:tile,5);
    }
    if(!detail)continue;
    // Narrow standing seams in the tile field, projecting white rafter ends
    // and the paired timber brackets visible from the court.
    const ribs=temple?(end?24:36):(end?12:24);
    for(let j=1;j<ribs;j++) {
      const u=2*j/ribs-1;
      const du=.12/(end?d:w);
      for(let k=1;k<levels.length;k++) {
        if(end&&levels[k]>knee)break;
        const a=levels[k-1],b=levels[k];
        face(ridge,at(u-du,a,.047),at(u+du,a,.047),at(u+du,b,.047),at(u-du,b,.047));
      }
      face(beamEnd,at(u-du*1.7,0,-.52),at(u+du*1.7,0,-.52),
        at(u+du*1.7,0,-.37),at(u-du*1.7,0,-.37));
      if(j%3===0)beam(at(u,0,-.43),at(u,knee*.46,-.69),.103,tint);
    }
  }
  if(!gabled)return;
  box(x,y+h-.21,z,topW+.87,.42,.67,ridge);
  for(const s of sides) {
    const a=[x+s*(topW/2-.61),y+h+.02,z];
    const b=[x+s*(topW/2+.24),y+h+(temple?.94:.35),z];
    beam(a,b,temple?.31:.21,temple?gold:tile);
    if(detail&&temple) {
      m.tower(b[0],y+h+.27,z,.4,.88,.1,gold,6);
      beam(b,[b[0]-.47*s,y+h+.79,z],.13,gold);
    }
  }
}

function railing(m,x,y,z,w,n,col) {
  for(const h of [.4,.89])m.box(x,y+h,z,w+.11,.13,.17,col);
  for(let i=0;i<=n;i++) {
    const u=x+w*(i/n-.5);
    m.box(u,y,z,.22,1.11,.23,col);
    if(i%2===0)m.tower(u,y+1.11,z,.15,.23,.06,0x41756a,5);
  }
}

function screen(m,p,x,y,w,h,redGate) {
  const wood=redGate?red:timber;
  panel(m,p,x,y,w,h,.039,wood);
  const pane=m.night?glow(0xf4b873):redGate?0x794032:0x484038;
  for(let i=-1;i<=1;i++)panel(m,p,x+w*.309*i,y+.15,w*.26,h-.25,.061,pane);
  for(let j=1;j<4;j++)panel(m,p,x,y+h*j/4,w,.105,.082,wood);
}

function mainHall(m) {
  const {detail,night,box,beam,tower}=m;
  box(0,-9,-4.63,48.82,12.61,43.87,stone);
  box(0,3.61,-4.63,49.02,.38,44.17,plaster);
  const steps=detail?17:4;
  for(let i=1;i<=steps;i++) {
    const run=9.78/steps;
    box(0,-6,27.21-(i-.5)*run,29.8,6+3.99*i/steps,run,stone);
  }
  for(const s of sides) {
    beam([s*14.65,.64,27.13],[s*14.65,4.63,17.46],.52,stone);
    if(detail) {
      for(const u of [9.13,14.55]) {
        const col=u<10?0xb4bac1:post;
        beam([s*u,1.08,27.12],[s*u,5.06,17.42],.116,col);
        for(let i=0;i<=4;i++)tower(s*u,.12+.98*i,27.12-i*2.425,.1,1.02,.1,col,4);
      }
      railing(m,s*19.5,3.99,17.23,9.1,4,post);
    }
  }
  box(0,3.99,-4.44,40.55,6.6,31.52,plaster);
  box(0,9.71,-4.17,42.85,.56,34.31,shade);
  box(0,10.53,-4.03,31.4,5.91,24.19,plaster);
  for(const s of sides) {
    const p=wall(0,-4.44+15.76*s,0,s);
    const q=wall(0,-4.03+12.095*s,0,s);
    for(let i=-4;i<=4;i++) {
      const x=4.86*i;
      tower(x,3.99,-4.44+18.94*s,.39,5.8,.33,post,detail?8:4);
      if(detail) {
        box(x,9.06,-4.44+18.94*s,1.31,.6,1.05,timber,2.54,2.23);
        if(Math.abs(i)<=2)screen(m,p,x,4,4.4,3.98,false);
        else panel(m,p,x*.94,4.02,.34,5.9,.07,timber);
      }
    }
    for(const y of [8.2,9.36])box(0,y,-4.44+18.94*s,41.9,.26,.57,timber);
    for(const y of [13.49,15.31])panel(m,q,0,y,31.49,.28,.048,timber);
    if(!detail) {
      panel(m,p,0,4,23,4,.06,night?glow(0xf4b873):shade);
      continue;
    }
    for(let i=-3;i<=3;i++) {
      box(i*4.97,12.06,-4.03+s*12.27,.42,4.12,.51,timber);
      box(i*4.97,15.49,-4.03+s*12.27,1.21,.48,.95,timber,2.43,2.13);
      box(s*20.38,3.99,-4.44+i*4.63,.47,5.97,.51,timber);
    }
    for(const y of [5.37,8.37,9.68])box(s*20.38,y,-4.44,.42,.24,31.69,timber);
    for(const y of [13.49,15.31])box(s*15.76,y,-4.03,.34,.28,24.25,timber);
    for(let i=-2;i<=2;i++)box(s*15.76,12.17,-4.03+i*5.7,.49,4.11,.43,timber);
    for(const t of sides) {
      const x=12.19*t,z=-4.44+17.8*s;
      tower(x,7.1,z,.47,1.48,.49,night?glow(0xffca60):0xffd897,8);
      tower(x,8.58,z,.55,.62,.12,shade,8);
    }
  }
  box(0,7.35,15.03,1.94,2.11,.21,gold);
  box(0,7.46,15.14,1.71,1.88,.12,shade);
  roof(m,0,-4.07,10.53,51.56,45.24,28.9,21.76,2.28,1.39,true);
  roof(m,0,-4.03,16.39,42.48,35.05,21.81,0,5.46,1.47,true);
}

function sanmon(m,x,z) {
  const {detail,box,tower}=m;
  const lit=m.night?glow(0xf69b60):red;
  box(x,-9,z,21.74,9.41,10.34,stone);
  for(const s of sides) {
    // Closed bays at the ends only. All three central passages are hollow.
    box(x+s*7.8,.41,z,3.91,5.93,8.79,lacquer);
    for(let i=-2.5;i<=2.5;i++) {
      const u=x+i*3.9,v=z+4.5*s;
      tower(u,.41,v,.31,6.52,.29,red,detail?8:4);
      if(!detail)continue;
      tower(u,.41,v,.42,.27,.38,stone,8);
      box(u,5.87,v,.74,.58,.78,red,1.9,1.96);
      box(u,6.45,v,1.51,.37,1.63,shade,2.43,2.49);
    }
    box(x,5.14,z+4.5*s,20.1,.52,.51,red);
    box(x,6.45,z+4.5*s,21.5,.43,.73,lit);
    if(detail) {
      const p=wall(x,z+4.4*s,0,s);
      for(const t of sides)panel(m,p,t*7.8,1.86,3.19,2.29,.061,shade);
    }
  }
  box(x,5.66,z,19.67,1.92,8.98,shade);
  box(x,7.56,z,18.46,7.47,7.52,red);
  box(x,9.99,z,22.89,.41,10.14,lacquer);
  box(x,14.21,z,20.43,.56,9.09,shade);
  if(detail)for(const s of sides) {
    railing(m,x,10.4,z+s*4.99,22.85,12,lit);
    const p=wall(x,z+3.76*s,0,s);
    for(let j=-2;j<=2;j++)screen(m,p,j*3.67,10.49,3.16,2.39,true);
    for(let j=-2.5;j<=2.5;j++) {
      const u=x+j*3.67,v=z+3.78*s;
      box(u,10.39,v,.29,3.73,.35,lacquer);
      box(u,13.84,v,.78,.41,.67,red,1.49,1.69);
    }
    panel(m,p,0,12.97,1.68,1.46,.27,shade);
  }
  roof(m,x,z,7.37,28.4,17.1,16.98,6.71,2.72,.79,false);
  roof(m,x,z,14.91,27.22,15.85,16.2,0,5.61,.94,false);
}

export function zojoji(m) {
  mainHall(m);
  m.footing(()=>sanmon(m,gateX,gateZ),gateX,gateZ);
}

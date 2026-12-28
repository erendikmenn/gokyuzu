// Centro Histórico. Coordinates follow each building's own street frontage.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';

const white=0xf2ebdc, cream=0xe2d7bd, shadow=0x8d8175, marble=0xfffaee;
const glass=[0x404b56,0x6f8087,0x5a696f,0x303c49,0x536170,0x344551,0x787d7d];
function pane(m,i,j) {
  const k=i*39+j*17+(j+i*3)**2;
  return m.night && k%11<3?glow(k%3?0xe1af69:0xb9cdcc):glass[k%7];
}

// Traverse a street plan clockwise in the east/south grid. The facade plane
// faces out, including on the returns inside Martinelli's deep light wells.
function streets(plan,visit) {
  for(let i=0;i<plan.length;i++) {
    const [x,z]=plan[i],[X,Z]=plan[(i+1)%plan.length];
    const w=Math.hypot(X-x,Z-z);
    visit(wall((x+X)/2,(z+Z)/2,(Z-z)/w,(x-X)/w),w,i,Math.atan2(Z-z,x-X));
  }
}

function bevel(w,d,b) {
  return [[-w+b,-d],[w-b,-d],[w,-d+b],[w,d-b],[w-b,d],[-w+b,d],[-w,d-b],[-w,-d+b]];
}

function lighthouse(m) {
  const {box,beam,face,detail,tower,night}=m;
  box(0,131,0,9.7,4,13.6,white);
  box(0,135,0,8.3,5.52,11,cream);
  if(detail)for(const s of sides) {
    for(const p of [wall(s*4.15,0,s,0),wall(0,s*5.5,0,s)]) {
      for(let j=-2;j<=2;j++)panel(m,p,j*1.25,136,.63,2.74,.045,glass[1]);
      panel(m,p,0,139.75,7.3,.16,.21,marble);
    }
    for(let j=-4;j<=4;j++)box(s*4.93,131.1,j*1.4,.36,3.16,.31,marble);
  }
  const light=night?glow(0xffd38d):0x495862;
  tower(0,140.52,0,3.74,11.7,3.74,light,16);
  for(let i=0;i<8;i++) {
    const a=i*tau/8,x=Math.sin(a),z=Math.cos(a);
    beam([3.78*x,140.52,3.78*z],[3.78*x,151.9,3.78*z],.32,marble);
    if(detail)for(let j=1;j<4;j++) {
      const angle=(i+j*.25)*tau/8;
      beam([3.8*Math.sin(angle),141,3.8*Math.cos(angle)],
        [3.8*Math.sin(angle),151,3.8*Math.cos(angle)],.072,cream);
    }
  }
  for(let j=0;j<=4;j++) {
    tower(0,140.52+2.77*j,0,4.08,.62,4.07,white,16);
    if(detail&&j<4)for(let k=1;k<=2;k++)tower(0,141.14+2.77*j+.69*k,0,3.81,.1,3.81,cream,16);
  }
  tower(0,152.22,0,.29,9,.17,night?glow(0xf8dfad):shadow,6);
  // São Paulo state flag, with a red canton, striped field and white disc.
  const flag=(i,j)=>[.13+7.2*i,160.6-4.69*j-.47*Math.sin(i*4),.75*Math.sin(i*8+j)];
  const rows=detail?13:3, sections=detail?7:2;
  for(let i=0;i<sections;i++)for(let j=0;j<rows;j++) {
    const a=i/sections,b=(i+1)/sections,u=j/rows,v=(j+1)/rows;
    const col=a<.4&&u<.45?0xc72e21:j%2?white:0x272b34;
    face(col,flag(a,v),flag(b,v),flag(b,u),flag(a,u));
  }
  if(detail) {
    const disc=i=>[1.65+.68*Math.sin(i*tau/10),159.26+.68*Math.cos(i*tau/10),.86];
    for(let i=0;i<10;i++)face(marble,[1.65,159.26,.86],disc(i+1),disc(i));
  }
}

export function altinoArantes(m) {
  const {box,detail,beam}=m;
  // The hidden parent footprint includes the 48 m skewed corner. Keep it
  // inside the diagonal party wall, clear of the 35 m block on the next lot.
  const base=[[-8.1,-21.1],[8.2,-15.56],[6.7,-13],[6.5,11.9],[3.6,14.1],[1.5,14.5],
    [1.3,16.8],[-2.7,17],[-2.8,18.9],[-1.1,20.7],[-4.8,24.1],[-8.55,20.6]];
  function tier(plan,y,h,n,col) {
    prism(m,plan,y,h,col,shadow);
    streets(plan,(p,w,i)=>{
      const bottom=Math.max(2,y), step=(h-bottom)/n;
      if(!detail) {
        const columns=Math.max(1,Math.round(w/3.29));
        const rows=Math.ceil(n/3);
        for(let k=0;k<columns;k++)for(let j=0;j<rows;j++) {
          const u=w*((k+.5)/columns-.5),h0=(h-bottom)/rows;
          panel(m,p,u,bottom+h0*(j+.17),w*.49/columns,h0*.66,.1,pane(m,k+i,j));
        }
        return;
      }
      const count=Math.max(1,Math.floor(w/2.52)),dx=w/count;
      for(let k=0;k<count;k++) {
        const u=(k+.5)*dx-w/2;
        if(w>12)beam(p(u-dx*.4,bottom,.14),p(u-dx*.4,h-.7,.14),.145,marble);
        for(let j=0;j<n;j++) {
          const v=bottom+j*step+.46;
          panel(m,p,u,v,dx*.57,step*.57,.069,pane(m,i*3+k,j));
          if(w>10) {
            panel(m,p,u,v+step*.41,dx*.59,.096,.102,cream);
            panel(m,p,u,v,.075,step*.57,.119,cream);
            if((k*13+j*7+i)%6===0)panel(m,p,u+.24,v+.1,.69,.47,.18,white);
          }
        }
      }
      panel(m,p,0,h-1.37,w,.45,.11,marble);
    });
  }
  tier(base,-15,48,12,white);
  tier(bevel(7.72,14.1,3),48,94.4,12,white);
  tier(bevel(6.76,12.45,2.55),94.4,108,3,cream);
  tier(bevel(5.09,10.73,1.9),108,131,6,white);
  // Long fluted pilasters frame the recessed centre and terminate beneath
  // the beacon. Strong projecting ribs at the main setback face São João.
  for(const s of sides) {
    box(s*7.66,84.2,0,1.17,1,19.6,cream);
    box(s*7.35,94.36,0,2.5,1.38,20.8,marble);
    if(!detail)continue;
    for(let j=-4;j<=4;j++)box(s*7.97,85.2,j*2.12,.74,9.16,.49,marble);
    for(let j=-3;j<=3;j++) {
      const z=j*2.16;
      box(s*5.36,121,z,.85,11,.51,white);
      box(s*5.46,120.4,z,1.01,.72,1.5,cream,.59,.27);
      for(const end of sides)beam([s*5.89,120.9,z],[s*5.89,120.32,z+end*.86],.16,marble);
    }
    for(const end of sides) {
      box(s*5.46,94.42,end*10.4,2,13.44,2.94,white);
      box(s*4.89,108,end*8.22,.67,23,1.24,cream);
    }
  }
  lighthouse(m);
}

function oval(detail) {
  // Rounded ends and near-straight flanks taper from the wide waist.
  // The north and south extremities are offset in the z14 survey.
  const n=detail?8:4, ring=[];
  for(const s of sides) {
    for(let i=0;i<=n;i++) {
      const a=i*Math.PI/n;
      ring.push([-1.55+s*5.57*Math.cos(a),s*(21.1+5.57*Math.sin(a))+.25]);
    }
    for(const z of [11,3,-3,-11])ring.push([-1.55-s*(Math.abs(z)>5?8.27:10.44),z*s+.25]);
  }
  return ring;
}

export function edificioItalia(m) {
  const {detail,night,beam,tower}=m;
  const podium=[[-27.4,3.96],[-8.44,-27.4],[-4.63,-30.68],[.11,-30.87],[3.6,-29.6],
    [5.98,-27.35],[26.02,13.67],[11.31,20.91],[4.9,19.82],[-.2,20.4],[-6.71,24.1],[-10.81,9.22],[-16.24,10.8]];
  prism(m,podium,-17,14.8,cream,0xb0aaa0);
  streets(podium,(p,w)=>{
    for(const y of [1.1,6.72])panel(m,p,0,y,w-.16,4.47,.075,night?glow(0xad844e):glass[2]);
    if(!detail)return;
    const count=Math.ceil(w/3.6);
    for(let j=0;j<count;j++)panel(m,p,w*((j+.5)/count-.5),1,.24,10.4,.17,marble);
  });
  const ring=oval(detail);
  prism(m,ring,-16,17.36,glass[3],cream);
  prism(m,ring,17.36,158,cream);
  // A continuous cage of pale aluminium brises around the full elevation.
  streets(ring,(p,w,i)=>{
    const count=Math.max(1,Math.round(w/1.59));
    if(!detail) {
      for(let j=0;j<13;j++)
        panel(m,p,0,19+10.5*j,w,9.58,.06,night&&(i+2*j)%5<2?glow(0xaa8659):glass[(i+j)%7]);
      beam(p(-w/2,19,.1),p(-w/2,157,.1),.32,cream);
      return;
    }
    for(let j=0;j<39;j++) {
      const y=19.53+j*3.5;
      panel(m,p,0,y,w-.03,2.88,.088,pane(m,i,j));
      panel(m,p,0,y+2.81,w,.32,.16,0x998a75);
      if(j%6===0||j===1||j===38)for(let k=0;k<6;k++)
        panel(m,p,0,y+.18+.42*k,w,.18,.19,cream);
    }
    for(let j=0;j<count;j++) {
      const u=w*(j/count-.5);
      beam(p(u,17.33,.23),p(u,157.98,.23),.157,white);
    }
    // The adjoining 40 m block wraps around the south curve. Its shared
    // cornice needs a narrower return than the exposed upper terrace.
    const inset=Math.max(p(-w/2,0)[2],p(w/2,0)[2])>9, edge=inset?.08:.34;
    beam(p(-w/2,18,edge),p(w/2,18,edge),inset?.19:.52,white);
    beam(p(-w/2,157.42,.27),p(w/2,157.42,.27),.45,marble);
    if(i%2===0)beam(p(-w/2,0,.12),p(-w/2,17.85,.12),inset?.28:.43,cream);
  });
  tower(9.7,13,.6,3.16,144.4,3.16,0xb0a58d,detail?14:8);
  const deck=[[-4.3,-22.6],[1.83,-22.6],[6.46,-3],[6.46,3.1],[1.69,23.17],[-4.39,23.17],[-9.12,3.6],[-9.12,-3.2]];
  prism(m,deck,158,164.52,night?glow(0xe6b878):glass[1]);
  prism(m,deck,164.52,164.96,cream);
  if(detail) {
    streets(deck,(p,w)=>{
      const count=Math.ceil(w/2.47);
      for(let j=0;j<count;j++)panel(m,p,w*(j/count-.5),158,.22,6.5,.11,white);
      panel(m,p,0,161.2,w,.31,.12,white);
    });
    for(const z of [-12,-6,0,6,12])m.face(0x899397,...m.rect(-1.37,165,z,4,2.16));
  }
}

const salmon=0xe69980, clay=0xba6b51, cornice=0xffc5a1;
export function martinelli(m) {
  const {detail,box,beam,tower,face}=m;
  const plan=[[-35.38,-14.65],[-24.9,-14.65],[-24.91,-8.71],[-16.54,-8.71],[-16.54,-14.64],
    [-6.57,-14.64],[-6.57,-8.55],[1.81,-8.55],[1.81,-14.44],[11.88,-14.44],[11.88,-8.22],
    [20.29,-8.22],[20.29,-14.44],[30.85,-14.44],[32.97,-12.02],[34.28,14.72],[20.51,15.34],
    [20.21,7.42],[12,7.42],[12,15.64],[1.82,15.97],[1.82,7.32],[-6.46,7.32],[-6.46,16.12],
    [-16.36,16.07],[-16.36,3.93],[-37.28,3.93],[-38.18,-12.36]];
  prism(m,plan,-17,14.55,clay);
  prism(m,plan,14.55,74.9,salmon);
  prism(m,plan,74.9,87.9,white,0xac8b76);
  streets(plan,(p,w,i,angle)=>{
    for(const [y,h,col] of [[13.94,1.16,cornice],[57.8,.77,clay],[73.67,1.38,clay],[86.86,1.13,clay]])
      panel(m,p,0,y,w,h,.16,col);
    const main=i%4===0&&i<=12||i===15||i===18||i===22||i===26;
    if(!detail) {
      if(main)for(let j=0;j<4;j++)panel(m,p,w*(j-1.5)/4,76.2,w*.14,8.2,.084,pane(m,i,j));
      const columns=Math.max(1,Math.round(w/4.25));
      for(let j=0;j<columns;j++)for(let k=0;k<8;k++) {
        const u=w*((j+.5)/columns-.5);
        panel(m,p,u,2.14+k*8.86,w*.48/columns,5.45,.084,pane(m,i+j,k));
      }
      return;
    }
    const n=Math.max(1,Math.floor(w/2.64)),step=w/n;
    for(let j=0;j<n;j++) {
      const u=step*(j+.5)-w/2;
      for(let k=0;k<20;k++) {
        const y=1.88+3.53*k;
        const h=k<3?2.71:k>=16?2.53:1.94;
        panel(m,p,u,y,step*.53,h,.066,pane(m,i*5+j,k));
        if(main || k%4===1)panel(m,p,u,y-.21,step*.61,.23,.13,cornice);
      }
      // Pale upper loggias under small pediments and a terracotta cornice.
      m.arch(...p(u,76,.074),angle,Math.min(1.86,step*.66),5.34,pane(m,i,j),cornice);
      panel(m,p,u,82.32,step*.45,2.77,.08,glass[3]);
      face(clay,p(u-step*.45,85.27,.18),p(u+step*.45,85.27,.18),p(u,86.57,.18));
      if(main) {
        beam(p(u-step*.42,59.12,.22),p(u-step*.42,73.91,.22),.25,cornice);
        beam(p(u,71.5,.13),p(u,74.48,.67),.38,clay);
        face(cornice,p(u-.91,66.9,.22),p(u+.91,66.9,.22),p(u,67.79,.22));
      }
    }
    for(const y of [14.96,55.8,75.18,81.82,88.02])beam(p(-w*.5,y,.19),p(w*.5,y,.19),.27,y===88.02?clay:cornice);
    if(main)for(const s of sides) {
      tower(...p(s*w*.47,87.83,.09),.37,2.64,.06,white,5);
      for(let j=0;j<38;j++)panel(m,p,s*(w*.5-.35),1.15+j*1.46,.69,1.17,.21,0xf0a787);
      for(let j=1;j<=3;j++)beam(p(s*j*1.32,73.11,.26),p(s*j*1.32,74.66,.89),.28,cornice);
    }
  });
  // The rooftop house steps back from the parapets of the four pink bays.
  box(-1,87.8,-.4,47,4.4,12.5,cream);
  box(-1,92.2,-.4,47.5,.71,13,clay);
  box(-5,92.91,-.4,19,5.39,10.5,white);
  box(-5,98.3,-.4,19.6,.67,11,clay);
  box(-8,98.97,-.4,7.4,5.34,7.8,white);
  box(-8,104.31,-.4,8,.69,8.44,clay);
  if(detail)for(const s of sides) {
    for(let j=-7;j<=7;j++)box(-1+j*2.91,88.65,-.4+s*6.24,1.54,2.7,.21,pane(m,j+7,3));
    for(let j=-2;j<=2;j++)box(-5+j*3.46,94,-.4+s*5.23,1.78,2.74,.21,glass[1]);
    box(-8,100,-.4+s*3.91,2.15,2.84,.24,glass[1]);
  }
}

// The buildings around Marina Bay in Singapore. Outlines from OpenStreetMap,
// in metres east and south of the site.
import { ShapeUtils, Vector2 } from 'three';
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { outwards } from './landmark-tower-kit.js';

const white=0xe9eae7, pale=0xd3d7d6, steel=0xb4bdc1, glassy=[0x7c9aa8,0x8aa8b5,0x6d8c9b], green=[0x4d6b3a,0x5b7a43,0x415d33];
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
// A flat face over a ring of any shape, seen from above or from below.
function lid(m,ring,y,col,below=false,hole=[]) {
  const all=[...ring,...hole],flat=r=>r.map(p=>new Vector2(...p));
  for(const [a,b,c] of ShapeUtils.triangulateShape(flat(ring),hole.length?[flat(hole)]:[])) {
    const p=[a,b,c].map(i=>[all[i][0],y,all[i][1]]);
    const up=(p[1][2]-p[0][2])*(p[2][0]-p[0][0])-(p[1][0]-p[0][0])*(p[2][2]-p[0][2])>0;
    m.face(col,p[0],...(up!==below?[p[1],p[2]]:[p[2],p[1]]));
  }
}
// A ring from outwards(), moved in by d.
function inset(ring,d) {
  return ring.map((p,i)=>{
    const a=ring[(i+ring.length-1)%ring.length],b=ring[(i+1)%ring.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]);
    return [p[0]+(b[1]-a[1])/L*d,p[1]-(b[0]-a[0])/L*d];
  });
}
const thin=(ring,keep)=>ring.filter((_,i)=>i%keep===0);
const at=(ring,y)=>ring.map(([x,z])=>[x,y,z]);

const deck=[[16.7,-155.8],[20.9,-170.7],[23.9,-176.7],[28,-182],[34,-184.4],[40.6,-180.8],[44.7,-171.9],[47.7,-150.4],[44.7,-129.6],[40.6,-106.3],[35.2,-84.8],[28.6,-61.6],[19.1,-33.5],[4.8,-1.3],[-10.1,29.7],[-47.1,90.5],[-82.3,134.6],[-96.6,130.5],[-106.1,122.1],[-112.1,110.8],[-95.4,90.5],[-67.4,50.5],[-55.5,31.5],[-37,-3.1],[-23.2,-34.1],[-9.5,-69.3],[1.8,-104.5],[9.5,-133.7]];
// Three towers of two slabs each. The western slab stands almost upright, the
// eastern one curves out to its foot, with a glass hall between them. One deck
// of 340 metres lies over all three and runs almost 60 metres beyond the last.
export function marinaBaySands(m) {
  const {detail,face,night,beam}=m, H=193, leg=11;
  // North-western and south-western ends of the bay side, depth at the foot, top of the slope.
  const towers=[[[-76.3,53.5],[-109.7,101.2],52,12,118],[[-25.6,-47.9],[-51.3,7],50.4,13,104],[[6,-132.5],[-6.6,-88.4],39,9,84]];
  towers.forEach(([A,B,D,lean,bend],k)=>{
    const L=Math.hypot(B[0]-A[0],B[1]-A[1]),e=[(B[0]-A[0])/L,(B[1]-A[1])/L],n=[-e[1],e[0]];
    // u along the tower to the south, x across it from the bay to the gardens.
    const s=n[0]>0?1:-1,q=(u,x,y)=>[A[0]+e[0]*u+s*n[0]*x,y,A[1]+e[1]*u+s*n[1]*x];
    const west=y=>lean*Math.max(0,y)/H,crown=lean+24;
    const east=y=>{ const v=Math.max(0,y); return crown-lean*(1-v/H)*.45+(D-crown+lean*.45)*Math.max(0,1-v/bend)**2; };
    const rows=detail?28:8,cols=detail?9:3,Y=j=>j===0?-8:H*j/rows;
    const split=y=>east(y)-leg-west(y)-leg>.6;
    for(let j=0;j<rows;j++) {
      const y=Y(j),Z=Y(j+1),used=c=>(c*7+j*5+c*j+k)%11<3;
      // Bay side: glass behind upright fins, one pane to two storeys.
      face([0x67808e,0x718b98,0x5d7684][(j+k)%3],q(0,west(y),y),q(L,west(y),y),q(L,west(Z),Z),q(0,west(Z),Z));
      // Garden side: terraces with planting.
      face(0x93a297,q(L,east(y),y),q(0,east(y),y),q(0,east(Z),Z),q(L,east(Z),Z));
      if(detail)for(const f of j?[.02,.5]:[.5]) {
        const a=Math.max(1,y+(Z-y)*f),b=a+1.05;
        face(white,q(L,east(a)+.35,a),q(0,east(a)+.35,a),q(0,east(b)+.35,b),q(L,east(b)+.35,b));
      }
      for(let c=0;c<cols;c++) {
        const u=(c+.12)*L/cols,U=(c+.88)*L/cols,a=Math.max(1,y+(Z-y)*.2),b=y+(Z-y)*.46;
        if(b<=a)continue;
        if(used(c)||detail&&(c+j)%3===0)face(night&&used(c)?glow(c%2?0xf0cd90:0xdfe5e2):0x8aa0aa,q(u,west(a)-.12,a),q(U,west(a)-.12,a),q(U,west(b)-.12,b),q(u,west(b)-.12,b));
        if(used(c+3)||detail&&(c*3+j)%4===0)face(night&&used(c+3)?glow(0xefc98b):green[(c+j)%3],q(U,east(a)+.2,a),q(u,east(a)+.2,a),q(u,east(b)+.2,b),q(U,east(b)+.2,b));
      }
      // The two ends, and the hall between the slabs lower down.
      const parts=split(Z)?[[west,y=>west(y)+leg],[y=>east(y)-leg,east]]:[[west,east]];
      for(const [a,b] of parts)for(const [u,front] of [[0,1],[L,0]]) {
        const w=[q(u,b(y),y),q(u,a(y),y),q(u,a(Z),Z),q(u,b(Z),Z)];
        if(front)face(pale,...w);else face(pale,w[1],w[0],w[3],w[2]);
        if(detail) {
          const v=u+(front?-.12:.12),f=t=>y=>a(y)+(b(y)-a(y))*t,c=f(.42),d=f(.58),g=[q(v,d(y),y),q(v,c(y),y),q(v,c(Z),Z),q(v,d(Z),Z)],h=night&&used(front+4)?glow(0xe9d7ae):0x5c7480;
          if(front)face(h,...g);else face(h,g[1],g[0],g[3],g[2]);
        }
      }
      if(split(Z)) {
        const i=y=>west(y)+leg,o=y=>east(y)-leg;
        face(0x8c999c,q(L,i(y),y),q(0,i(y),y),q(0,i(Z),Z),q(L,i(Z),Z));
        face(0x8c999c,q(0,o(y),y),q(L,o(y),y),q(L,o(Z),Z),q(0,o(Z),Z));
        if(Z<30)for(const [u,front] of [[1.5,1],[L-1.5,0]]) {
          const w=[q(u,o(y),y),q(u,i(y),y),q(u,i(Z),Z),q(u,o(Z),Z)],c=night?glow(0xdcc48e):glassy[j%3];
          if(front)face(c,...w);else face(c,w[1],w[0],w[3],w[2]);
        }
      } else if(split(y)&&j) {
        // Soffit where the slabs meet, seen from the hall.
        face(0x8c999c,q(0,east(y)-leg,y),q(L,east(y)-leg,y),q(L,west(y)+leg,y),q(0,west(y)+leg,y));
      }
    }
    // Glass roof of the hall.
    const r=Math.floor(30/H*rows)*H/rows;
    face(night?glow(0xc9b98d):0x9fb6bf,q(L,west(r)+leg,r),q(L,east(r)-leg,r),q(0,east(r)-leg,r),q(0,west(r)+leg,r));
    if(detail)for(let c=0;c<=cols*2;c++)
      beam(q(c*L/cols/2,west(1)-.3,1),q(c*L/cols/2,west(H-1)-.3,H-1),.16,white);
  });
  // The hull: a keel, a full side and a parapet around the gardens.
  const hull=outwards(detail?deck:deck.filter((_,i)=>![1,2,4,6,8,10,12,14,17,18,21,23,25,27].includes(i)));
  const keel=inset(hull,9),bilge=inset(hull,2.6),floor=inset(hull,1.1);
  lid(m,keel,190.6,0xb5bbbb,true);
  m.skin(at(keel,190.6),at(bilge,194.2),0xc3c9c9,false);
  m.skin(at(bilge,194.2),at(hull,199.4),white,false);
  m.skin(at(hull,199.4),at(floor,199.4),white,false);
  m.skin(at(floor,199.4),at(floor,198.2),pale,false);
  lid(m,floor,198.2,0xa79f8c);
  if(night)for(const [i,p] of hull.entries()) {
    const n=hull[(i+1)%hull.length],a=[p[0],199.7,p[1]],b=[n[0],199.7,n[1]];
    beam(a,b,.25,glow(0x9fd0ff));
  } else for(const [i,p] of hull.entries()) {
    const n=hull[(i+1)%hull.length];
    beam([p[0],199.7,p[1]],[n[0],199.7,n[1]],.25,white);
  }
  // Pool along the bay, planting, stair heads and the round deck in the north.
  const bay=[[-90,93],[-62,52.5],[-49.5,32],[-31.6,-1.6],[-18,-32.6]];
  for(let i=0;i<bay.length-1;i++) {
    const [a,b]=[bay[i],bay[i+1]],L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=[-(b[1]-a[1])/L*7,(b[0]-a[0])/L*7];
    face(night?glow(0x4fa9c9):0x5fb0c4,[a[0],198.5,a[1]],[a[0]+n[0],198.5,a[1]+n[1]],[b[0]+n[0],198.5,b[1]+n[1]],[b[0],198.5,b[1]]);
  }
  const spine=[[-86,112],[-60,76],[-37,40],[-17,2],[-1,-36],[12,-74],[21,-110],[28,-142]];
  spine.forEach(([x,z],i)=>{
    if(i%2===0)m.box(x,198.2,z,11,6,13,pale);
    const n=detail?5:1;
    for(let j=0;j<n;j++) {
      const a=j*2.4+i,r=n===1?0:9.5;
      lathe(m,x+r*Math.sin(a)*.8,z+r*Math.cos(a),[[198.2,.7],[200.2,2.6,green[j%3]],[202.6,2.2,green[(j+1)%3]],[204,.5,green[j%3]]],detail?6:4);
    }
  });
  lathe(m,32,-158,[[198.2,9.5],[202,9.5,glassy[1]],[202.6,11.4,white],[203.2,11.4,white]],detail?18:8);
}

// Ten fingers of white polymer which open from one bowl. The tallest rises 60
// metres in the north, the shortest look to the west.
export function artScience(m) {
  const {detail,face,night,beam}=m, C=[-9,20];
  const tips=[[1.6,-11,60],[26.5,1.5,56],[38.5,25.5,52],[30.5,53,46],[3.4,67.5,41],[-19,50.5,35],[-34,39.5,32],[-40,21,31],[-35.5,3,33],[-20.5,-10.5,36]];
  const steps=detail?9:3,shell=[0xe4e5e2,0xdadcd9,0xeeeeeb];
  tips.forEach(([x,z,H],k)=>{
    const R=Math.hypot(x-C[0],z-C[1]),a=Math.atan2(x-C[0],z-C[1]),s=Math.sin(a),c=Math.cos(a);
    const p=(u,r,y)=>[C[0]+s*r+c*u,y,C[1]+c*r-s*u];
    // Outside of the finger: a quarter of an ellipse. Inside: the same, moved in.
    const curve=t=>[6+(R-6)*Math.sin(t*Math.PI/2),7+(H-7)*(1-Math.cos(t*Math.PI/2))];
    const half=t=>Math.min(curve(t)[0]*.325,3+R*.2*Math.sin(Math.min(1,t*1.25)*Math.PI*.62));
    const ring=t=>{
      const [r,y]=curve(t),w=half(t),d=3.4+4.2*Math.sin(t*Math.PI*.8),v=Math.sin(t*Math.PI/2);
      const R2=Math.max(1.5,r-d*v),Y=y+d*(1-v)+1.5*(1-t);
      return [p(-w*.92,r,y),p(w*.92,r,y),p(w,(r+R2)/2,(y+Y)/2),p(w*.6,R2,Y),p(-w*.6,R2,Y),p(-w,(r+R2)/2,(y+Y)/2)];
    };
    let low=ring(0);
    for(let j=1;j<=steps;j++) {
      const high=ring(j/steps);
      for(let i=0;i<6;i++)face(shell[(i+k)%3],low[i],low[(i+1)%6],high[(i+1)%6],high[i]);
      low=high;
    }
    // Skylight in the cut end.
    face(night?glow(0xd9e6f4):0x6f8792,low[0],low[1],low[2],low[3]);face(night?glow(0xd9e6f4):0x6f8792,low[0],low[3],low[4],low[5]);
    // Steel legs from the pond to the bowl.
    beam(p(0,11.5,-2),p(0,8.2,9.5),.5,steel);
    if(detail)beam(p(3,11,-2),p(-1.5,9.5,11),.32,steel);
  });
  lathe(m,...C,[[4.6,2],[6.4,7,shell[1]],[9.6,9.4,shell[0]]],detail?20:8,false);
  lathe(m,...C,[[-3,4.5],[5,4.5,night?glow(0xcfd8e6):0x71858e]],detail?10:6);
  lathe(m,...C,[[-5,27],[2.6,27,0x9c9d97],[2.6,25.5,0x9c9d97],[2,25.5,0x9c9d97],[2,12,0x3f6a68],[2.2,.5,0x8f918c]],detail?28:12);
}

const grove=[[3.7,1,50,14],[29.1,-41.9,42,12.2],[-18.8,40.7,42,12.2],[64.2,-27,40,11.8],[-34.7,-38.4,40,11.8],[47.1,-5.7,38,11.2],[57.2,22.1,37,10.6],[-48.4,-5.5,37,10.8],[-6.7,-53.7,36,10.6],[25.5,32.6,35,10.2],[55.5,-60.5,33,9.6],[-26.7,71.8,32,9.4]];
// Concrete stem, planted skin and a crown of steel branches.
function supertree(m,x,z,H,R) {
  const {detail,face,night,beam}=m,n=detail?10:5,k=H/50;
  const waist=.62*H,stem=y=>(y<waist?2.4+2.8*(1-y/waist)**1.6:2.4)*Math.max(.8,k);
  const skins=[0x6b5a55,0x5f7048,0x7a5f62,0x53683f],levels=detail?5:2;
  lathe(m,x,z,[[-3,stem(0)],...Array.from({length:levels},(_,i)=>{ const y=waist*(i+1)/levels; return [y,stem(y),skins[i%4]]; }),[H-1,1.8*Math.max(.8,k),0x8d8078]],n);
  const red=night?glow(0xb36ad8):0x8f5f6c,rim=night?glow(0xd48ae6):0xa56e78;
  const branches=detail?18:7,p=(i,r,y)=>[x+r*Math.sin(tau*i/branches),y,z+r*Math.cos(tau*i/branches)];
  const bow=t=>[stem(waist)+(R-stem(waist))*t**1.7,waist-2+(H-waist+2)*Math.sin(t*Math.PI/2)**.9];
  for(let i=0;i<branches;i++) {
    const parts=detail?3:1;
    for(let j=0;j<parts;j++) {
      const [r,y]=bow(j/parts),[r2,y2]=bow((j+1)/parts);
      beam(p(i,r,y),p(i,r2,y2),detail?.2:.34,red);
      if(detail&&j)beam(p(i,r,y),p(i+(j===1?.5:-.5),r2,y2),.13,red);
    }
    const [r,y]=bow(1),[q,h]=bow(.66);
    beam(p(i,r,y),p(i+1,r,y),detail?.2:.34,rim);
    if(detail)beam(p(i,q,h),p(i+1,q,h),.13,rim);
    // Shallow funnel of membrane under the solar panels.
    face(night?glow(0x7d4a9c):0x9b8488,p(i,2,H-4.5),p(i,r*.86,H-.6),p(i+1,r*.86,H-.6),p(i+1,2,H-4.5));
    face(0x7b6a70,p(i+1,2,H-4.7),p(i+1,r*.86,H-.8),p(i,r*.86,H-.8),p(i,2,H-4.7));
  }
}
export function supertreeGrove(m) {
  const {detail,beam,night,face}=m;
  for(const [x,z,H,R] of grove)supertree(m,x,z,H,R);
  // The two storeys of the bar on the highest tree.
  lathe(m,3.7,1,[[45.5,5],[50,6.4,night?glow(0xf0d49a):0x7b949d],[50.5,8,white],[51,8,white]],detail?16:7);
  // Walkway 22 metres up, round the west of the middle tree.
  const way=[[-24,38],[-31,26],[-36,15],[-37.4,4],[-37,-4],[-34,-13],[-29,-24],[-20,-35],[-14,-41],[-8,-45],[6,-48],[23,-45]],w=1.3;
  const rail=night?glow(0xf0cf7a):0xd0b44e;
  // It ends in a ring round the stem of the tree at either end.
  for(const [x,z] of [[29.1,-41.9],[-18.8,40.7]])lathe(m,x,z,[[21.4,2.4],[21.4,7.2,0x8b887c],[23.2,7.2,rail],[23.2,6.9,rail],[22,6.9,rail],[22,2.4,0xa9a596]],detail?12:7,false);
  way.slice(1).forEach((b,i)=>{
    const a=way[i],p=way[Math.max(0,i-1)],q=way[Math.min(way.length-1,i+2)];
    const side=(o,c,d)=>{ const L=Math.hypot(d[0]-c[0],d[1]-c[1]); return [(d[1]-c[1])/L*w,-(d[0]-c[0])/L*w]; };
    const s=side(a,p,b),t=side(b,a,q),v=(o,n,k,y)=>[o[0]+n[0]*k,y,o[1]+n[1]*k];
    face(0xa9a596,v(a,s,-1,22),v(b,t,-1,22),v(b,t,1,22),v(a,s,1,22));
    face(0x8b887c,v(a,s,1,21.4),v(b,t,1,21.4),v(b,t,-1,21.4),v(a,s,-1,21.4));
    for(const k of sides) {
      const f=[v(a,s,k,21.4),v(b,t,k,21.4),v(b,t,k,23.2),v(a,s,k,23.2)];
      const g=[v(a,s,k*.94,21.4),v(b,t,k*.94,21.4),v(b,t,k*.94,23.2),v(a,s,k*.94,23.2)],[o,n]=k<0?[f,g]:[g,f];
      face(rail,...o);face(rail,n[1],n[0],n[3],n[2]);
    }
  });
}

const flower=[[70.8,-1.9],[67.8,7.7],[60,13.6],[49.3,19.6],[33.2,27.3],[7.6,34.5],[-19.3,35.7],[-38.4,30.9],[-58.6,14.8],[-88.5,-38.3],[-90.8,-50.2],[-89.6,-59.1],[-74.7,-64.5],[-51.5,-68.1],[-29.4,-66.9],[-6.2,-62.1],[25.5,-48.4],[41,-37.1],[54.1,-23.9]];
const cloud=[[111.3,93.5],[101.2,82.8],[92.8,65.5],[89.3,46.4],[88.7,34.5],[92.8,20.2],[103,12.4],[110.1,10.6],[133.4,12.4],[150.1,17.8],[165.6,26.1],[174.5,34.5],[182.3,44],[188.9,59.5],[191.2,79.2],[191.2,87.6],[188.3,94.7],[180.5,98.9],[150.1,101.3],[140.5,101.3],[119.1,97.7]];
// A glass shell over an outline. Arches cross it side by side, highest near
// one end. White ribs stand clear of the glass, close together on the south side
// and spread like a fan to the north.
function conservatory(m,ring,A,B,H,peak,lean,ribs) {
  const {detail,face,night,beam}=m,L=Math.hypot(B[0]-A[0],B[1]-A[1]),e=[(B[0]-A[0])/L,(B[1]-A[1])/L],n=[-e[1],e[0]];
  const local=ring.map(([x,z])=>[(x-A[0])*e[0]+(z-A[1])*e[1],(x-A[0])*n[0]+(z-A[1])*n[1]]);
  const lo=Math.min(...local.map(p=>p[0]))+.8,hi=Math.max(...local.map(p=>p[0]))-.8;
  const span=u=>{
    const v=[];
    local.forEach((p,i)=>{ const q=local[(i+1)%local.length]; if((p[0]-u)*(q[0]-u)<0)v.push(p[1]+(q[1]-p[1])*(u-p[0])/(q[0]-p[0])); });
    return [Math.min(...v),Math.max(...v)];
  };
  const rise=t=>t<peak?Math.sin(t/peak*Math.PI/2)**.62:Math.cos((t-peak)/(1-peak)*Math.PI/2)**.72;
  const cols=detail?ribs*2:ribs,rows=detail?12:5;
  const P=(i,j,out=0)=>{
    const t=i/cols,u=lo+(hi-lo)*t,[a,b]=span(u),h=Math.max(1.4,H*rise(t)),k=j/rows*Math.PI;
    const v=(a+b)/2-(b-a)/2*Math.cos(k)*(1+out/40)+lean*h*Math.sin(k)**2,y=-1+(h+1+out)*Math.sin(k)**.86;
    return [A[0]+e[0]*u+n[0]*v,j===0||j===rows?-2:y,A[1]+e[1]*u+n[1]*v];
  };
  const pane=(i,j)=>night?((i*5+j*3)%7<4?glow(0x4c6152):glow(0x34474a)):[0x86a3ab,0x7796a0,0x94b0b6][(i+j*2)%3];
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++) {
    const a=P(i,j),b=P(i+1,j),c=P(i+1,j+1),d=P(i,j+1);
    face(pane(i,j),a,d,c,b);
  }
  // Stone footing down the slope to the bay.
  const base=outwards(ring);
  m.skin(at(base,-12),at(base,-1),0xa9a493,false);
  // Both ends are cut upright.
  for(const [i,front] of [[0,1],[cols,0]])for(let j=1;j<rows-1;j++) {
    const t=[P(i,0),P(i,j),P(i,j+1)];
    if(front)face(pane(i,j),t[0],t[2],t[1]);else face(pane(i,j),...t);
  }
  for(let i=0;i<=ribs;i++) {
    const N=detail?rows:4,out=detail?2.2:1.5;
    const rib=j=>{ const south=(1-Math.cos(j/N*Math.PI))/2; return P(cols*(.5+(i/ribs-.5)*(.95-.45*south)),j*rows/N,out); };
    for(let j=0;j<N;j++)beam(rib(j),rib(j+1),detail?.62:1.05,night?glow(0xdfe6e2):white);
  }
}
export function cooledConservatories(m) {
  // Flower Dome, 38 metres; Cloud Forest, 58 metres.
  conservatory(m,flower,[-90,-55],[68,2],38,.68,-.12,13);
  conservatory(m,cloud,[92,18],[188,92],58,.42,-.14,11);
  if(m.detail)lathe(m,132,56,[[-2,19],[14,16,green[0]],[30,10,green[1]],[38,4,green[2]]],9);
  for(const [x,z,H,R] of [[-133.8,21.1,40,11],[-137.6,-1.6,32,9],[-161.2,2.3,32,9]])supertree(m,x,z,H,R);
}

const concert=[[-32.2,70.2],[-53.7,79.7],[-68.6,82.1],[-79.3,79.2],[-87.1,71.4],[-94.2,53.5],[-93.7,42.8],[-90.1,34.4],[-84.1,25.5],[-73.4,20.1],[-25.1,8.8],[-17.3,8.8],[-12,11.2],[-6.6,18.9],[-2.4,26.7],[1.8,39.8],[1.8,46.9],[-1.2,54.7],[-5.4,60.1]];
const theatre=[[-39.4,-48.5],[-45.9,-62.8],[-45.9,-72.3],[-42.4,-81.3],[-31.6,-96.2],[-23.3,-99.2],[-13.1,-100.9],[-3.6,-99.8],[5.9,-94.4],[12.5,-87.8],[16.7,-77.7],[23.8,-54.4],[32.2,-20.4],[32.2,-13.9],[27.4,-6.7],[18.5,-.2],[8.9,4],[-2.4,6.4],[-11.4,5.2],[-17.3,1],[-20.3,-3.7]];
const foyer=[[85.8,61.9],[59.6,59.5],[52.5,48.1],[59,38],[57.8,32.6],[52.5,27.3],[45.9,26.1],[39.3,28.5],[35.8,34.4],[37.5,45.2],[41.1,47.5],[32.8,57.1],[21.4,55.9],[17.9,70.2],[10.7,78.6],[1.2,83.3],[-13.1,84.5],[-29.2,80.9],[-35.2,75.6],[-20,56],[-20,25],[-73.4,20.1],[-72.2,4],[-68.6,-8.5],[-54.9,-33],[-37,-47],[-10,-16],[15,-18],[26,-50],[37.5,-58.6],[42.3,-43.7],[58.4,-40.1],[69.7,-39.5],[83.5,-27],[91.2,-9.7],[91.8,-2]];
// Two glass shells under pointed aluminium shades, on a low sandstone foyer.
export function esplanade(m) {
  const {detail,face,night}=m;
  prism(m,foyer,-12,13,0xb9a184,0x9f978a);
  const plan=outwards(foyer);
  plan.forEach(([x,z],i)=>{
    const [u,v]=plan[(i+1)%plan.length],w=Math.hypot(u-x,v-z);
    if(w<9)return;
    const p=wall((x+u)/2,(z+v)/2,(z-v)/w,(u-x)/w);
    for(const y of [1,7])panel(m,p,0,y,w-3,3.8,.2,night?glow(0xe6bd7c):0x6d7c80);
  });
  for(const [shape,H,twist] of [[concert,35,0],[theatre,35,1]]) {
    const ring=outwards(shape),c=ring.reduce((s,p)=>[s[0]+p[0]/ring.length,s[1]+p[1]/ring.length],[0,0]);
    // Even points around the outline, then courses of an oval profile.
    const lengths=ring.map((p,i)=>Math.hypot(ring[(i+1)%ring.length][0]-p[0],ring[(i+1)%ring.length][1]-p[1])),total=lengths.reduce((a,b)=>a+b);
    const N=detail?44:16,rows=detail?14:6;
    const round=Array.from({length:N},(_,i)=>{ let d=total*i/N,j=0; while(d>lengths[j]) { d-=lengths[j]; j++; } return mix(ring[j],ring[(j+1)%ring.length],d/lengths[j]); });
    const P=(i,j)=>{
      const p=round[(i%N+N)%N],k=j/rows*Math.PI/2,r=Math.cos(k)**.78,bulge=1+.045*Math.sin(2*k);
      return [c[0]+(p[0]-c[0])*r*bulge,j===0?-12:3+(H-3)*Math.sin(k)**.9,c[1]+(p[1]-c[1])*r*bulge];
    };
    for(let j=0;j<rows;j++)for(let i=0;i<N;i++) {
      const a=P(i,j),b=P(i+1,j),d=P(i,j+1),e=P(i+1,j+1),lit=night&&(i*3+j*5+twist)%7<4;
      if(j===rows-1)face(steel,a,b,d);else face(lit?glow(0xe3b873):[0x8f979a,0x9ba2a4,0x848c90][(i+j)%3],a,b,e,d);
      if(!detail||j===0||j===rows-1)continue;
      // Each shade is a folded triangle; its point stands off the glass.
      const top=mix(d,e,.5),mid=mix(mix(a,b,.5),top,.35),out=[mid[0]-c[0],10,mid[2]-c[1]],L=Math.hypot(...out),tip=mid.map((v,q)=>v+out[q]/L*1.7);
      face(0xc3c6c3,a,tip,top);face(0xaeb2b0,tip,b,top);face(0x8b9091,b,tip,a);
    }
  }
}

// A wheel of 150 metres with 28 cabins, on two columns in the court of a
// ring-shaped terminal of three storeys.
export function singaporeFlyer(m) {
  const {detail,face,night,beam}=m, hub=90, R=69, n=28;
  const p=(a,r,z)=>[r*Math.sin(a),hub+r*Math.cos(a),z],light=night?glow(0x7fb4ff):white;
  // A flat rim: two rails and rungs, no deeper triangle.
  const seg=detail?56:28;
  for(let i=0;i<seg;i++) {
    const a=tau*i/seg,b=tau*(i+1)/seg;
    for(const z of sides)beam(p(a,R,z*2.4),p(b,R,z*2.4),detail?.55:.95,light);
    if(detail) { beam(p(a,R,-2.4),p(a,R,2.4),.3,white);beam(p(a,R,-2.4),p(b,R,2.4),.22,white); }
  }
  for(let i=0;i<n;i++) {
    const a=tau*(i+.5)/n,[x,y]=p(a,R+3.9,0),k=detail?8:5;
    // Cabins lie across the rim, outside it.
    const ring=z=>Array.from({length:k},(_,j)=>[x+2.1*Math.cos(tau*j/k),y+2.1*Math.sin(tau*j/k),z]);
    const [A,B]=[ring(3.6),ring(-3.6)];
    m.skin(B,A,night?glow(i%2?0xb8cfee:0x9db8e6):0x4e6470);
    for(let j=2;j<k;j++)face(pale,B[0],B[j],B[j-1]);
    if(detail)beam(p(a,R,0),p(a,R+2.2,0),.45,white);
  }
  // Cable spokes run to both ends of the spindle.
  const spokes=detail?56:10;
  for(let i=0;i<spokes;i++)beam(p(tau*i/spokes,R,i%2?2:-2),[0,hub,i%2?7:-7],detail?.09:.16,0xc6cccd);
  // Spindle.
  const drum=(z,r)=>Array.from({length:10},(_,i)=>[r*Math.cos(tau*i/10),hub+r*Math.sin(tau*i/10),z]);
  m.skin(drum(-15,1.7),drum(15,1.7),white);
  const back=drum(-15,1.7);for(let i=2;i<10;i++)face(white,back[0],back[i],back[i-1]);
  for(const z of sides) {
    for(const x of sides) {
      // Upright column, and stays to the ground.
      const b=[0,hub-.5,z*13.5];
      if(x<0)m.tower(0,-3,z*13.5,1.43,hub+3,1.43,white,detail?10:6);
      beam([x*42,-2,z*31],b,.4,steel);
      if(detail)beam([x*21.6,-2,z*32.3],b,.3,steel);
    }
  }
  // Terminal: three storeys, each a little smaller, round one open court.
  const storeys=[[-3,7,[[59.1,21.4],[57.5,36],[53.6,42.8],[43,54.2],[34.8,59.9],[25.9,63.5],[10.5,62.7],[-.1,58.9],[-28.5,41.8],[-43.4,30],[-54.4,19.8],[-60.9,11.7],[-63.5,3.5],[-63.6,-4.1],[-61.2,-9.1],[-47.7,-20.4],[-37.1,-24.2],[-23.4,-27.1],[7.3,-40.1],[19.1,-41.4],[28.6,-40],[38.7,-36.5],[44.3,-32.9],[49.1,-27.6],[53,-20],[54.7,-12.5],[54.4,2.4]]],
    [7,14,[[9,-36.4],[19.5,-38.1],[28.1,-36.6],[37,-33.4],[41.6,-30.5],[45.5,-25.9],[48.8,-19.5],[50.4,-12.9],[50.1,2],[55.2,20.5],[53.7,33],[50.2,39.4],[40.4,49.9],[33.4,54.9],[25.2,57.6],[11.6,57.5],[1.8,53.6],[-25.6,37.3],[-51.1,15.6],[-57,8.7],[-59.1,1.7],[-58.9,-4.3],[-57.7,-7.8],[-45.6,-17.3],[-35.9,-21],[-22.2,-23.9],[-9.9,-27.9]]],
    [14,21,[[10.6,-33.7],[19.8,-34.7],[26.7,-33.9],[34.3,-30.9],[38,-28.8],[41,-24.9],[43.2,-20.1],[44.7,-15.2],[44.7,-.7],[49.2,16.6],[47.8,26.1],[45.4,31],[36.7,40.1],[30.9,44.6],[24.3,46.3],[12.8,46.3],[4.8,43],[-19.9,28.1],[-43.4,8.8],[-47.9,2.9],[-49.3,-2],[-49.4,-5.8],[-48.3,-8.1],[-38.7,-16.4],[-30.5,-19.1],[-18.1,-21.4],[-3.9,-26.9]]]];
  const court=outwards([[13.6,-23],[.3,-16.7],[-15.1,-10.7],[-27.6,-8.4],[-33.7,-6.4],[-37.9,-2.1],[-37.2,0],[-35,4],[-27.1,10.3],[-.4,27.5],[15.4,35.4],[22.2,35.5],[29.8,31.6],[37.2,22.2],[37.6,15],[33.4,1],[33.3,-14.2],[32,-18.3],[29.5,-21],[19.5,-23.7]]);
  const lit=night?glow(0xe5c58c):0x6f8289;
  storeys.forEach(([y,Y,outline],k)=>{
    const ring=outwards(outline);
    // Glass under a white parapet, outside and to the court.
    m.skin(at(ring,y),at(ring,Y-1.6),lit,false);m.skin(at(ring,Y-1.6),at(ring,Y),white,false);
    lid(m,ring,Y,0xa7a797,false,court);
    if(k<2)return;
    const back=[...court].reverse();
    m.skin(at(back,-3),at(back,Y-1.6),lit,false);m.skin(at(back,Y-1.6),at(back,Y),white,false);
  });
}

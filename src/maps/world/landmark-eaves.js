// Tiled roofs of East Asian halls, with eaves that rise to the corners.
import { glow, panel, prism, sides, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { edges } from './landmark-tower-kit.js';

/** A tiled roof with rising corners. w and d at the eaves, tw and td at the
 * top. With a knee below 1 the ends stop there and carry on as gables.
 * sag   how hollow the slope is, 0 for a flat one
 * tile, seam, ridge    colours of the field, its ribs and the ridge
 * trim, gable, under   colours of the eaves board, the gable wall and the soffit
 * lamp, glowing        light on the eaves board and the soffit after dark */
export function tiled(m,x,z,y,w,d,tw,td,h,{lift=1,knee=1,ribs=0,soffit=.3,sag=.5,n=0,tile,seam,trim,gable,ridge,under,lamp=0xe9a763,glowing=0xd98a4c,crest=knee<1}) {
  const {detail,face,beam}=m, cuts=n||(detail?10:2);
  const levels=knee<1?(detail?[0,knee/2,knee,(1+knee)/2,1]:[0,knee,1]):detail?[0,.5,1]:[0,1];
  const rise=t=>h*((1-sag)*t+sag*t*t);
  for(const s of sides)for(const end of [false,true]) {
    const p=end?wall(x,z,s,0):wall(x,z,0,s);
    const at=(u,t,off=0)=>{
      const a=(w+(tw-w)*Math.min(1,t/knee))/2,b=(d+(td-d)*t)/2;
      return p(u*(end?b:a),y+rise(t)+lift*(1-t)**2*Math.abs(u)**5+off,end?a:b);
    };
    const last=end?levels.filter(t=>t<=knee):levels;
    // The end of a hipped roof runs out to a point at the ridge.
    const point=end&&knee===1&&!td;
    const strip=(col,u,v,j,off=0)=>face(col,at(u,last[j-1],off),at(v,last[j-1],off),at(v,last[j],off),...(point&&j===last.length-1?[]:[at(u,last[j],off)]));
    for(let i=0;i<cuts;i++) {
      const u=2*i/cuts-1,v=2*(i+1)/cuts-1;
      for(let j=1;j<last.length;j++)strip(tile,u,v,j);
      face(m.night?glow(glowing):under,at(v,0,-.5),at(u,0,-.5),at(u,soffit,-.9),at(v,soffit,-.9));
      face(m.night?glow(lamp):trim,at(u,0,-.5),at(v,0,-.5),at(v,0),at(u,0));
    }
    if(!end&&detail)for(const k of sides)for(let j=1;j<last.length;j++)beam(at(k,last[j-1],.1),at(k,last[j],.1),.3,seam);
    if(end&&knee<1) {
      const a=at(-1,knee),b=at(1,knee),c=at(0,1);
      face(gable,a,b,c);
      for(const [e,f] of detail?[[a,c],[b,c],[a,b]]:[[a,c],[b,c]])beam(e,f,.42,trim);
      if(detail)for(const k of [-.5,0,.5]) {
        const foot=at(k,knee);beam(foot,[c[0]+(foot[0]-c[0])*Math.abs(k*2)*.5,foot[1]+(c[1]-foot[1])*(1-Math.abs(k)),c[2]+(foot[2]-c[2])*Math.abs(k*2)*.5],.26,trim);
      }
    }
    if(detail)for(let i=1;i<ribs;i++) {
      const u=2*i/ribs-1,e=.16/(end?d:w);
      for(let j=1;j<last.length;j++)strip(seam,u-e,u+e,j,.07);
    }
  }
  if(crest) {
    m.box(x,y+h-.3,z,tw+.8,1.1,1.1,seam);
    for(const s of sides)m.box(x+s*(tw/2+.1),y+h+.5,z,.9,1.7,1.2,ridge,.3,.5);
  }
}

/** One storey of a timber hall: round posts in front of a wall, doors between
 * them and painted beams above.
 * nx, nz   bays along x and z; deep is the depth of the gallery
 * wall, post, doors, frieze    colours; lamp lights the doors after dark */
export function storey(m,x,z,w,d,y,h,nx,nz,{wall:back,post,doors,frieze,lamp=0xf0b060,deep=0}) {
  const {detail,night}=m, r=Math.min(.55,h*.07);
  m.box(x,y,z,w-2*deep,h,d-2*deep,back);
  for(const s of sides)for(const end of [false,true]) {
    const n=end?nz:nx,l=end?d:w,L=l-2*deep,bay=L/n;
    const face=o=>end?wall(x+s*(w/2-o),z,s,0):wall(x,z+s*(d/2-o),0,s), inner=face(deep),outer=face(0);
    if(!detail)panel(m,inner,0,y+.1,L*.94,h*.7,.12,night?glow(lamp):doors[0]);
    else for(let i=0;i<n;i++) {
      const c=(i+.5)*bay-L/2;
      panel(m,inner,c,y+.1,bay*.82,h*.7,.12,night?glow(lamp):doors[(i+n)%doors.length]);
      panel(m,inner,c,y+h*.3,bay*.82,h*.05,.2,post);
    }
    // Painted beams run round the outside of the gallery.
    panel(m,outer,0,y+h*.76,l,h*.24,.05,frieze[0]);
    if(detail)for(let i=0;i<n;i++)panel(m,outer,(i+.5)*l/n-l/2,y+h*.8,l/n*.62,h*.13,.12,frieze[1+i%(frieze.length-1)]);
    // Free columns at the corners stand once, for both sides.
    for(let i=0;i<=n;i++)if((detail||i%4===0||i===n)&&!(deep&&end&&(i===0||i===n))) {
      const u=i*l/n-l/2+(i===0?r:i===n?-r:0);
      if(deep) { const q=outer(u,y,-r);lathe(m,q[0],q[2],[[y,r],[y+h*.78,r,post]],5,false); }
      else panel(m,outer,u,y,r*2,h*.78,.25,post);
    }
  }
}

/** A stone terrace over a ring from outwards(), with a balustrade.
 * gates   [x,z,half width] of openings in it, on the edge */
export function terrace(m,ring,bottom,top,{stone,floor,rail,high=1.1},gates=[]) {
  prism(m,ring,bottom,top,stone,floor);
  edges(ring,(p,w)=>{
    const [o,,q]=p(0,0),[a,,b]=p(1,0),[c,,d]=p(0,0,1);
    const cuts=gates.map(([x,z,r])=>[(x-o)*(a-o)+(z-q)*(b-q),(x-o)*(c-o)+(z-q)*(d-q),r]).filter(([u,off])=>Math.abs(off)<1&&Math.abs(u)<w/2).sort((e,f)=>e[0]-f[0]);
    let from=-w/2;
    for(const [u,,r] of [...cuts,[w/2,0,0]]) {
      const to=u-r,l=to-from,at=(from+to)/2;
      m.face(rail,p(from,top),p(to,top),p(to,top+high),p(from,top+high));
      m.face(rail,p(to,top,-.3),p(from,top,-.3),p(from,top+high,-.3),p(to,top+high,-.3));
      if(m.detail) {
        m.face(rail,p(from,top+high),p(to,top+high),p(to,top+high,-.3),p(from,top+high,-.3));
        // Posts of the balustrade.
        const n=Math.min(12,Math.round(l/6));
        for(let i=0;i<n;i++)panel(m,p,at+(i+.5)*l/n-l/2,top,.35,high+.35,.12,rail);
      }
      from=u+r;
    }
    // Shadow line of the plinth.
    if(m.detail)panel(m,p,0,top-.55,w,.4,.25,rail);
  });
}

/** A flight of steps along z from z0 at y0 to z1 at y1. */
export function flight(m,x,w,z0,y0,z1,y1,col,side=col) {
  // Climb from the low end. dir is the way up.
  const [a,low,b,high]=y0<y1?[z0,y0,z1,y1]:[z1,y1,z0,y0],dir=Math.sign(b-a);
  const p=wall(x,a,0,-dir),run=Math.abs(b-a),n=m.detail?Math.max(4,Math.min(12,Math.round((high-low)/.6))):1;
  for(let i=0;i<n;i++) {
    const c=-run*i/n,d=-run*(i+1)/n,y=low+(high-low)*i/n,Y=low+(high-low)*(i+1)/n;
    if(n===1) { m.face(col,p(-w/2,y,c),p(w/2,y,c),p(w/2,Y,d),p(-w/2,Y,d));m.face(side,p(-w/2,low-5.2,c),p(w/2,low-5.2,c),p(w/2,y,c),p(-w/2,y,c));continue; }
    const foot=i?y-.1:low-5.2;
    m.face(side,p(-w/2,foot,c),p(w/2,foot,c),p(w/2,Y,c),p(-w/2,Y,c));
    m.face(col,p(-w/2,Y,c),p(w/2,Y,c),p(w/2,Y,d),p(-w/2,Y,d));
  }
  // Cheeks down into the ground.
  const lip=m.detail?.5:0;
  for(const s of sides) {
    const e=wall(x+s*w/2,a,s,0),k=v=>dir*v*(e(1,0)[2]>a?1:-1);
    const q=[e(k(0),low-5.2),e(k(run),low-5.2),e(k(run),high),e(k(0),low+lip)];
    if(k(1)<0)q.reverse();
    m.face(side,...q);
  }
}

/** The timber between the head of the walls and a roof whose eaves lie at y
 * and which is h higher over the walls. */
export function brackets(m,x,z,w,d,y,h,col) {
  m.box(x,y-.1,z,w-.2,h,d-.2,col);
}

/** A hall under two roofs. The lower one leans on the body of the upper. */
export function doubleRoof(m,x,z,y,w,d,nx,nz,{h,low,neck,rise,over=3.4,knee=.5,ridge=.52,n,lift=1.1,ribs,colours,rooms}) {
  storey(m,x,z,w,d,y,h,nx,nz,{...rooms,deep:m.detail?Math.min(3,w*.06):0});
  const u=w-7,v=d-7,look={...colours,n:m.detail?n:0,lift};
  // Brackets fill the space between the walls and the lower roof.
  const b=over/(over+3.5);
  brackets(m,x,z,w,d,y+h-.2,low*(m.detail?(b+b*b)/2:b),rooms.frieze[0]);
  tiled(m,x,z,y+h-.2,w+2*over,d+2*over,u,v,low,{...look,soffit:.3,ribs,crest:false});
  // The walls between the roofs go up to the underside of the upper one.
  const t=Math.min(over/(v/2+over),knee*over/((u/2+over)*(1-ridge))),top=Math.max(.6,rise*t*(1+(m.detail?t:knee))/2-.1);
  m.box(x,y+h+low-1.6,z,u-.6,neck+1.6+top,v-.6,rooms.wall);
  for(const s of sides)for(const [p,l] of [[wall(x,z+s*(v/2-.3),0,s),u],[wall(x+s*(u/2-.3),z,s,0),v]])panel(m,p,0,y+h+low+neck*.25,l*.98,neck*.7,.08,rooms.frieze[0]);
  tiled(m,x,z,y+h+low+neck,u+2*over,v+2*over,(u+2*over)*ridge,0,rise,{...look,soffit:.32,ribs,knee,crest:true});
}

/** A round-headed opening, w wide and h high to the spring of the arch, at
 * the distance d in front of the wall. */
export function doorway(m,p,d,w,h,col,trim) {
  const n=m.detail?8:3,arch=Array.from({length:n+1},(_,i)=>{ const a=Math.PI*i/n;return [-w/2*Math.cos(a),h+w/2*Math.sin(a)]; });
  m.face(col,p(-w/2,0,d),p(w/2,0,d),p(w/2,h,d),p(-w/2,h,d));
  for(let i=0;i<n;i++) {
    const [a,b]=arch[i],[e,f]=arch[i+1];
    m.face(col,p(0,h,d),p(e,f,d),p(a,b,d));
    m.face(trim,p(a,b,d+.02),p(e,f,d+.02),p(e*1.18,h+(f-h)*1.18,d+.02),p(a*1.18,h+(b-h)*1.18,d+.02));
  }
}

const through=(m,q,box,tower)=>({...m,face:(c,...p)=>m.face(c,...p.map(q)),skin:(a,b,c,cap)=>m.skin(a.map(q),b.map(q),c,cap),
  beam:(a,b,r,c)=>m.beam(q(a),q(b),r,c),box,tower});
/** A model that draws higher up. */
export const raised=(m,up)=>through(m,([x,y,z])=>[x,y+up,z],(x,y,...r)=>m.box(x,y+up,...r),(x,y,...r)=>m.tower(x,y+up,...r));
/** Draw somewhere else. */
export function moved(m,x,z,draw) {
  draw(through(m,([u,y,v])=>[u+x,y,v+z],(u,y,v,...r)=>m.box(u+x,y,v+z,...r),(u,y,v,...r)=>m.tower(u+x,y,v+z,...r)));
}
/** Draw somewhere else with the plan turned by a quarter: what lay along x
 * lies along z, and the front in the south looks east. */
export function turned(m,x,z,draw) {
  draw(through(m,([u,y,v])=>[x+v,y,z-u],(u,y,v,w,h,d,c,tw=w,td=d)=>m.box(x+v,y,z-u,d,h,w,c,td,tw),(u,y,v,...r)=>m.tower(x+v,y,z-u,...r)));
}

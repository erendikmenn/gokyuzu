// Parts shared by the monuments of Berlin, Vienna, Moscow and other cities:
// rows of windows, roofs, spires and figures. Metres, y up.
import { angle, gable, glow, panel, pipe, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { lancet } from './landmark-gothic.js';

export const gilt=m=>m.night?glow(0xf2bd58):0xe2b03c;

// Some panes of a building are dark at night. The choice depends on the
// place alone, so that both levels of detail and every visit agree.
export function pane(m,p,u,y,day=0x3b424a,warm=0xf4c680) {
  if(!m.night)return day;
  const [x,,z]=p(u,y);
  return Math.abs(Math.sin(x*12.99+z*78.23+y*37.7)*43758.55)%1<.6?glow(warm):0x2a2b30;
}

/** Rows of n openings over a width w of the wall frame p. rows: [sill,
 * height]. shape 'round' and 'pointed' need the near model. Far away three
 * openings merge into one. */
export function windows(m,p,{x=0,w,n,rows,size=.46,d=.1,trim,lip=.3,shape,day,warm}) {
  const far=!m.detail, k=far?Math.max(1,Math.round(n/3)):n, pitch=w/k;
  const width=far?w/n*size*Math.min(n/k,2.4):pitch*size;
  for(let i=0;i<k;i++) {
    const u=x-w/2+(i+.5)*pitch;
    for(const [y,h] of rows) {
      const col=pane(m,p,u,y,day,warm);
      if(!far&&shape==='round')m.arch(...p(u,y,d),angle(p),width,h,col,trim);
      else if(!far&&shape==='pointed')lancet(m,p,u,y,width,h,col,trim,lip,2);
      else {
        if(trim&&!far)panel(m,p,u,y-lip,width+2*lip,h+2*lip,d*.5,trim);
        panel(m,p,u,y,width,h,d,col);
      }
    }
  }
}

// The four walls of a rectangular block, in the order +z, +x, -z, -x.
export const walls=(x,z,w,d)=>[[wall(x,z+d/2,0,1),w],[wall(x+w/2,z,1,0),d],[wall(x,z-d/2,0,-1),w],[wall(x-w/2,z,-1,0),d]];

/** A block from y to top with windows every `bay` metres. only: indices of
 * the walls with windows. */
export function block(m,x,z,w,d,y,top,col,{bay=4.4,rows=[],only=[0,1,2,3],cornice,out=.5,base,...style}={}) {
  m.box(x,y,z,w,top-y,d,col);
  if(cornice) {
    m.box(x,top-.7,z,w+2*out,.9,d+2*out,cornice);
    if(m.detail)for(const [sill] of rows.slice(1))m.box(x,sill-1.1,z,w+.36,.34,d+.36,cornice);
  }
  if(base&&m.detail)m.box(x,y,z,w+.5,base,d+.5,style.trim||col);
  const list=walls(x,z,w,d);
  for(const i of only) {
    const [p,len]=list[i],n=Math.max(1,Math.round((len-1)/bay));
    if(rows.length)windows(m,p,{w:len-1,n,rows,...style});
  }
}

/** Hipped roof. inset: how far the flat top stands in from the eaves. */
export function hip(m,x,z,w,d,y,h,col,inset=Math.min(w,d)/2-.15) {
  m.box(x,y,z,w,h,d,col,w-2*inset,d-2*inset);
}

/** Saddle roof with its ridge along 'x' or 'z', and the end gables. */
export function saddle(m,x,z,w,d,y,rise,axis,roof,end) {
  if(axis==='x')gable(m,wall(x+w/2,z,1,0),d,w,y,rise,roof,end);
  else gable(m,wall(x,z+d/2,0,1),w,d,y,rise,roof,end);
}

/** Roof with its ridge along `axis`, hipped by a and b metres at the ends of
 * the lower and the higher coordinate. end: the colour of a gable. Returns the
 * slopes: at(side, metres along the axis, share of the height, lift). */
export function ridged(m,x,z,len,w,y,rise,axis,roof,{a=0,b=0,end}={}) {
  const h=w/2,L=len/2,at=(s,t,v)=>axis==='z'?[x+s,v,z+t]:[x+t,v,z-s],top=y+rise;
  m.face(roof,at(h,L,y),at(h,-L,y),at(0,a-L,top),at(0,L-b,top));
  m.face(roof,at(-h,-L,y),at(-h,L,y),at(0,L-b,top),at(0,a-L,top));
  if(b||end!==undefined)m.face(b?roof:end,at(-h,L,y),at(h,L,y),at(0,L-b,top));
  if(a||end!==undefined)m.face(a?roof:end,at(h,-L,y),at(-h,-L,y),at(0,a-L,top));
  const n=Math.hypot(h,rise);
  return (s,t,v,lift=.08)=>at(s*(h*(1-v)+lift*rise/n),t,y+rise*v+lift*h/n);
}

/** A wing from point a to point b, each [x,z], w wide, with a saddle roof. The
 * roof is hipped by hips[0] and hips[1] metres at its ends. only: the sides
 * with windows, -1 on the left of the way from a to b, 1 on the right. */
export function range(m,a,b,w,y,top,rise,col,roof,{hips=[0,0],only=sides,ends=true,cornice,out=.5,bay=4.4,rows=[],...style}={}) {
  const l=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/l,dz=(b[1]-a[1])/l,h=w/2;
  const at=(t,o,v)=>[a[0]+dx*t-dz*o,v,a[1]+dz*t+dx*o],ring=(o,v)=>[at(-o,h+o,v),at(l+o,h+o,v),at(l+o,-h-o,v),at(-o,-h-o,v)];
  m.skin(ring(0,y),ring(0,top+.1),col,false);
  if(cornice)m.skin(ring(out,top-.8),ring(out,top+.1),cornice,false);
  const e=cornice?out:.2,v=top+.1,A=at(hips[0]-(hips[0]?e:0),0,v+rise),B=at(l-hips[1]+(hips[1]?e:0),0,v+rise),[p,q,r,s]=ring(e,v);
  if(rise) {
    m.face(roof,p,q,B,A);m.face(roof,r,s,A,B);
    m.face(hips[1]?roof:col,q,r,B);m.face(hips[0]?roof:col,s,p,A);
  } else m.face(roof,p,q,r,s);
  const list=only.map(o=>[at(l/2,o*h,0),-dz*o,dx*o,l]);
  if(ends)list.push([at(l,0,0),dx,dz,w],[at(0,0,0),-dx,-dz,w]);
  for(const [c,nx,nz,len] of list)if(rows.length)windows(m,wall(c[0],c[2],nx,nz),{w:len-1,n:Math.max(1,Math.round((len-1)/bay)),rows,...style});
  return at;
}

/** Zigzag courses of glazed tiles on a slope of ridged(). bands: [share of
 * the height, thickness, colour], amp: how far a course swings. */
export function zigzag(m,at,t0,t1,n,bands,amp=.06) {
  const d=(t1-t0)/n;
  for(const s of sides)for(const [v,h,col] of bands)for(let i=0;i<n;i++) {
    const p=(k,o)=>at(s,t0+k*d,v+(k%2?amp:0)+o),q=[p(i+1,0),p(i,0),p(i,h),p(i+1,h)];
    m.face(col,...(s>0?q:q.reverse()));
  }
}

/** lathe() on an oval plan. sections: [height, share of the radii, colour]. */
export function oval(m,x,z,rx,rz,sections,n) {
  const ring=([y,k])=>Array.from({length:n},(_,i)=>[x+rx*k*Math.sin(i*tau/n),y,z+rz*k*Math.cos(i*tau/n)]);
  for(let j=1;j<sections.length;j++)m.skin(ring(sections[j-1]),ring(sections[j]),sections[j][2],j===sections.length-1);
}

/** Pointed roof with ball and rod. */
export function spire(m,x,z,y,r,h,col,n=8,top=gilt(m)) {
  lathe(m,x,z,m.detail?[[y,r],[y+h*.94,r*.07,col],[y+h*.95,r*.17,top],[y+h*.965,r*.17,top],[y+h,.04,top]]:
    [[y,r],[y+h*.94,r*.07,col],[y+h,.05,top]],n);
}

export function figure(m,x,y,z,h,col) {
  if(!m.detail){m.box(x,y,z,h*.34,h,h*.28,col,h*.16,h*.16);return;}
  m.tower(x,y,z,h*.19,h*.52,h*.12,col,6);
  m.tower(x,y+h*.5,z,h*.15,h*.32,h*.07,col,6);
  m.tower(x,y+h*.82,z,h*.075,h*.18,h*.05,col,5);
}

/** A string course of height h that stands d out from the wall, with its top. */
export function ledge(m,p,w,y,h,d,col) {
  panel(m,p,0,y,w,h,d,col);
  if(m.detail)m.face(col,p(-w/2,y+h,d),p(w/2,y+h,d),p(w/2,y+h),p(-w/2,y+h));
}

/** A flag seen from both sides, stripes from top to bottom or, with
 * `upright`, bands from the pole outwards. */
export function flag(m,x,y,z,colours,w=4.2,h=2.6,upright=false) {
  m.beam([x,y-8,z],[x,y+h,z],.09,0xd8dadb);
  if(!m.detail)return;
  const n=colours.length,at=(u,v)=>[x+w*u,y+h*v-.35*u,z+.05+.45*u];
  colours.forEach((c,i)=>{
    const [a,b,low,top]=upright?[i/n,(i+1)/n,0,1]:[0,1,1-(i+1)/n,1-i/n];
    const q=[at(a,low),at(b,low),at(b,top),at(a,top)];
    m.face(c,...q);
    m.face(c,...q.toReversed().map(([u,v,k])=>[u,v,k-.04]));
  });
}

/** Column with base and capital. */
export function column(m,x,y,z,r,h,col,cap=col,n=10) {
  lathe(m,x,z,m.detail?[[y,r*1.25],[y+r*.6,r*1.2,cap],[y+r*.6,r,cap],[y+h-r*1.2,r*.86,col],[y+h,r*1.35,cap]]:
    [[y,r],[y+h,r,col]],m.detail?n:4,false);
}

/** Round shell from its springing: rows of a quarter ellipse. top: where
 * the shell stops, as a share of the quarter. */
export function shell(m,x,z,y,r,h,col,{n=m.detail?32:14,rows=m.detail?8:4,rib,ribs=2,top=.93}={}) {
  const at=(i,j,o=0)=>{
    const a=i*tau/n,t=j/rows*top*Math.PI/2;
    return [x+(r*Math.cos(t)+o)*Math.sin(a),y+h*Math.sin(t)/Math.sin(top*Math.PI/2),z+(r*Math.cos(t)+o)*Math.cos(a)];
  };
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++) {
    m.face(col,at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1));
    if(rib&&m.detail&&i%ribs===0)m.beam(at(i,j,.05),at(i,j+1,.05),.16,rib);
  }
  return r*Math.cos(top*Math.PI/2);
}

/** Warm light on stone at night. dark: colours that stay in the shade. */
export function wash(m,dark,level=.6,tint=0xffe2b8,fall=.004) {
  m.floodlight(tint,(code,x,y)=>dark.includes(code)?.07:Math.max(.2,level-fall*Math.max(0,y)));
}
/** A building on a surveyed outline, with windows on every wall that is
 * long enough. Corners in order, either way round. */
export function lot(m,outline,y,top,col,roof=col,{bay=4.4,rows=[],shortest=5,...style}={}) {
  const area=outline.reduce((a,[x,z],i)=>{const [u,v]=outline[(i+1)%outline.length];return a+x*v-u*z;},0);
  const plan=area>0?outline.toReversed():outline;
  prism(m,plan,y,top,col,roof);
  if(!rows.length)return;
  plan.forEach(([x,z],i)=>{
    const [u,v]=plan[(i+1)%plan.length],w=Math.hypot(u-x,v-z);
    if(w<shortest)return;
    const p=wall((x+u)/2,(z+v)/2,(z-v)/w,(u-x)/w);
    windows(m,p,{w:w-1,n:Math.max(1,Math.round((w-1)/bay)),rows,...style});
    if(m.detail&&style.trim)panel(m,p,0,top-.9,w-.6,.9,.25,style.trim);
  });
}

/** Outline moved d metres inwards, corners in either order. */
export function inset(outline,d) {
  const area=outline.reduce((a,[x,z],i)=>{const [u,v]=outline[(i+1)%outline.length];return a+x*v-u*z;},0);
  const plan=area>0?outline.toReversed():outline;
  const n=plan.length,normal=(a,b)=>{const l=Math.hypot(b[0]-a[0],b[1]-a[1]);return [(b[1]-a[1])/l,-(b[0]-a[0])/l];};
  return plan.map((p,i)=>{
    const [a,b]=normal(plan[(i+n-1)%n],p),[c,e]=normal(p,plan[(i+1)%n]),k=d/Math.max(.35,1+a*c+b*e);
    return [p[0]+(a+c)*k,p[1]+(b+e)*k];
  });
}

/** Four horses abreast, a chariot and its driver, a standard in the
 * right hand. a: the
 * heading they face, s: metres per unit, about six units high. */
export function quadriga(m,[x,y,z],a,s,col) {
  const f=[Math.sin(a),Math.cos(a)],r=[f[1],-f[0]];
  const at=(u,v,w)=>[x+s*(u*r[0]+w*f[0]),y+s*v,z+s*(u*r[1]+w*f[1])];
  for(let i=0;i<4;i++) {
    const u=(i-1.5)*1.3,w=1.9+(i===1||i===2?.4:0),o=i%2?.25:-.25;
    pipe(m,at(u,1.75,w-1.5),at(u,1.95,w+.9),.52*s,col,m.detail?6:4);
    m.beam(at(u,2,w+.6),at(u,3.4,w+1.5),.34*s,col);
    if(!m.detail)continue;
    m.beam(at(u,3.4,w+1.35),at(u,2.95,w+2.2),.23*s,col);
    for(const k of sides) {
      m.beam(at(u+k*.24,0,w-1.4),at(u+k*.24,1.6,w-1.2),.15*s,col);
      m.beam(at(u+k*.24,k*o>0?.8:0,w+(k*o>0?1.5:.8)),at(u+k*.24,1.6,w+.6),.15*s,col);
    }
    m.beam(at(u,1.95,w-1.5),at(u,.8,w-2),.13*s,col);
  }
  const car=(v,k)=>[[-k,-1],[k,-1],[k,-2.7],[-k,-2.7]].map(([u,w])=>at(u,v,w));
  m.skin(car(.35,1),car(1.7,1.2),col);
  figure(m,...at(0,1,-1.8),3.3*s,col);
  m.beam(at(-.9,1.2,-1.2),at(-.9,5.4,-1.2),.1*s,col);
  if(!m.detail)return;
  for(const k of sides) {
    const h=at(k*1.1,.7,-1.9),q=at(k*1.35,.7,-1.9);
    pipe(m,h,q,.7*s,col,8);
    const wing=[[k*.25,3.2,-2.1],[k*1.7,4.2,-2.8],[k*.4,1.8,-2.4]];
    if(k>0)wing.reverse();
    m.face(col,...wing.map(p=>at(...p)));
    m.face(col,...wing.toReversed().map(([u,v,w])=>at(u,v,w-.06)));
  }
  m.beam(at(-.3,3.3,-1.7),at(-.9,3.2,-1.2),.12*s,col);
}

export { sides, tau, wall, panel, pipe, prism, glow, lathe, lancet, angle };

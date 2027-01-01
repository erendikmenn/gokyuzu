// Curtain walls for towers of any plan. A wall frame p(u,y,d) comes from
// wall() or, where the wall leans, from slant().
import { glow, panel, prism, wall } from './landmark-architecture.js';

// Turn a ring so that its walls face outwards.
export function outwards(ring) {
  let a=0;
  ring.forEach(([x,z],i)=>{const [u,v]=ring[(i+1)%ring.length];a+=x*v-z*u;});
  return a>0?ring.slice().reverse():ring;
}
/** draw(p, width, index) for every wall of a ring from outwards(). */
export function edges(ring,draw) {
  ring.forEach(([x,z],i)=>{
    const [u,v]=ring[(i+1)%ring.length],w=Math.hypot(u-x,v-z);
    draw(wall((x+u)/2,(z+v)/2,(z-v)/w,(u-x)/w),w,i);
  });
}
/** The wall from a-b at height y to A-B at height Y. */
export function slant(a,b,A,B,y,Y) {
  const w=Math.hypot(b[0]-a[0],b[1]-a[1]),nx=(a[1]-b[1])/w,nz=(b[0]-a[0])/w;
  return (u,h,d=0)=>{
    const t=(h-y)/(Y-y),k=u/w+.5;
    const at=i=>(a[i]+(A[i]-a[i])*t)*(1-k)+(b[i]+(B[i]-b[i])*t)*k;
    return [at(0)+nx*d,h,at(1)+nz*d];
  };
}
/** An even scatter between 0 and 1, to pick lit rooms without a pattern. */
export const chance=(i,j,k=0)=>{ let h=(i+1)*374761393+(j+1)*668265263+(k+1)*974711;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296; };
/** A far wall has few large panes. All of them glow weakly in place of
 * a few slabs of light, in tones which add up to the wall nearby. */
export const haze=(i,j,k=0,tones=[0x504e46,0x4b4d48,0x4c5557,0x565044])=>tones[chance(i,j,k)*4|0];
const tones=[0xefc38d,0xf6dca8,0xc4d0d2,0xe0b27c,0xf0e2c4,0xaebfc6];
/** Glass between piers and spandrels.
 * glass   colours of the panes, by wall
 * floor, sill, band    storey height, share and colour of its spandrel
 * bay, open, pier      window pitch, share of glass and colour of the pier
 * deep    how far the piers stand out
 * lit     share of rooms with light after dark; blind is their colour by day
 * far     bays and storeys drawn as one from a distance */
export function curtain(m,p,w,y,top,s,seed=0) {
  const {glass,floor=3.9,sill=.35,band,bay=3,open=.6,pier,deep=.3,lit=.12,far=3,blank=1.6,blind=0x8b98a0}=s;
  const h=top-y;
  if(w<blank||h<floor*.8)return;
  const k=m.detail?1:far,rows=Math.max(1,Math.round(h/floor/k)),cols=Math.max(1,Math.round(w/bay/k));
  const pitch=w/cols,rise=h/rows;
  panel(m,p,0,y,w,h,.05,glass[seed%glass.length]);
  if(band!==undefined)for(let j=0;j<rows;j++)panel(m,p,0,y+j*rise,w,rise*sill,.12,band);
  // Rooms: a pane or two each, lit after dark and a paler blind by day.
  // Of large blocks fewer, so that a tower is no brighter from a distance.
  const real=Math.max(1,Math.round(w/bay)),storeys=Math.max(1,Math.round(h/floor));
  const count=Math.round(real*storeys*lit/(m.detail?2:k>3?2*k*k:9));
  const used=new Set();
  let key=(seed+3)*7919+Math.round(y);
  for(let i=0;i<count;i++) {
    key=key*48271%2147483647;
    const c=key%cols,r=(key>>8)%rows,tone=tones[(key>>5)%tones.length];
    if(used.has(c+cols*r))continue;
    used.add(c+cols*r);
    const wide=pitch*(pier===undefined?.94:open),foot=band===undefined?.12:sill;
    panel(m,p,(c+.5)*pitch-w/2,y+(r+foot)*rise,wide,rise*(1-foot)*.96,.09,
      m.night?glow(tone):key&64?blind:glass[(seed+1)%glass.length]);
  }
  if(pier!==undefined)for(let i=0;i<=cols;i++) {
    const end=i===0||i===cols,wide=pitch*(1-open)*(end?.5:1);
    panel(m,p,i*pitch-w/2+(i===0?wide/2:i===cols?-wide/2:0),y,wide,h,deep,pier);
  }
}
/** A storey block with straight walls. */
export function block(m,ring,y,top,s,seed=0) {
  const plan=outwards(ring);
  prism(m,plan,y,top,s.wall,s.roof??s.wall);
  edges(plan,(p,w,i)=>curtain(m,p,w,Math.max(y,s.foot??y),top-(s.cope??0),s,seed+i));
}
/** Leaning walls between two rings of the same length; the top is flat. */
export function taper(m,low,high,y,top,s,seed=0) {
  const at=(r,h)=>r.map(([x,z])=>[x,h,z]);
  m.skin(at(low,y),at(high,top),s.wall);
  low.forEach((a,i)=>{
    const j=(i+1)%low.length,b=low[j];
    curtain(m,slant(a,b,high[i],high[j],y,top),Math.hypot(b[0]-a[0],b[1]-a[1]),y,top,s,seed+i);
  });
}
export const rect=(x0,x1,z0,z1)=>[[x0,z1],[x1,z1],[x1,z0],[x0,z0]];

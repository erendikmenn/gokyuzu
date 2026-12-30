// A wide extent in J can reach well past the fixed-size aircraft inset.
// Page in the visible part of the flight's own imagery pyramid on demand.
import { chartTile } from './map-tiles.js';
import { chartWater } from './chart-water.js';

// The flight can still be over a native airport while J is looking
// hundreds of kilometres down the route. Use the viewport's survey there,
// and never spend a tile request on a view contained by the local sheet.
// bounds are already in that sheet's grid (including route rotation).
export function surveyFrame(local,wide,meta,bounds,scale) {
  const around=scale>=.0015 && wide?.geo ? wide : null;
  if(local?.geo)return around || local;
  if(!local?.axes || !around || !meta)return null;
  const [x0,z0,x1,z1]=bounds;
  return x0<meta.minX || z0<meta.minZ || x1>meta.maxX || z1>meta.maxZ ? around : null;
}

const MAX_PAGES=28;
export function visiblePages(geo,bounds,mpp,has,parents) {
  if (!geo || !has || !Number.isFinite(mpp) || mpp>320) return [];
  const {lon,lat}=geo, mx=111320*Math.max(.08,Math.cos(lat*Math.PI/180)), my=111132;
  const [x0,z0,x1,z1]=bounds;
  const u=180+lon, v=90-lat;
  const next=[];
  // Draw coarse pages first, including beneath holes in a denser survey.
  // Avoid wide-area scans and do not issue new requests to the live gateway.
  for(const n of [1,4,20,50]){
    if(mpp>376/n)break;
    const x=Math.floor((u+x0/mx)*n),end=Math.floor((u+x1/mx)*n);
    const y=Math.max(0,Math.floor((v+z0/my)*n)),bottom=Math.min(180*n-1,Math.floor((v+z1/my)*n));
    if((end-x+1)*(bottom-y+1)>72)break;
    for(let j=y;j<=bottom;j++)for(let i=x;i<=end;i++){
      const key=n+'/'+((i%(360*n)+360*n)%(360*n))+'/'+j+'.webp';
      const native=has('s2/'+key);
      if(!native && !has('v1/'+key))continue;
      const l=mx*(i/n-u),t=my*(j/n-v),r=mx*((i+1)/n-u),b=my*((j+1)/n-v);
      const rank=Math.hypot((l+r-x0-x1)/(x1-x0),(t+b-z0-z1)/(z1-z0));
      next.push({name:(native?'s2/':'v1/')+key,n,i,j,l,t,r,b,rank});
    }
  }
  const wanted=next.sort((p,q)=>p.n-q.n||p.rank-q.rank);
  // At the date line or a tile corner no single child covers the view.
  // Drop a coarser request only when a complete visible mosaic replaces
  // it. A child may cross a parent edge (50 vs 20 tiles per degree).
  const area=(p,x0,z0,x1,z1)=>Math.max(0,Math.min(x1,p.r)-Math.max(x0,p.l))*
                                Math.max(0,Math.min(z1,p.b)-Math.max(z0,p.t));
  const unique=wanted.filter(p=>{
    const l=Math.max(x0,p.l),t=Math.max(z0,p.t),r=Math.min(x1,p.r),b=Math.min(z1,p.b);
    const total=(r-l)*(b-t);
    if(!(total>0))return false;
    let n=0,sum=0;
    for(const q of wanted){
      if(q.n<=p.n)continue;
      if(q.n!==n){n=q.n;sum=0;}
      sum+=area(q,l,t,r,b);
      if(sum>=total*(1-1e-8)){
        parents?.push(p);
        return false;
      }
    }
    return true;
  });
  // At very wide zoom guarantee a low-resolution backdrop under pages
  // dropped to stay inside the chart's memory and request budget.
  if(unique.length<=MAX_PAGES)return unique;
  if(parents)parents.length=0;
  return wanted.slice(0,MAX_PAGES);
}

// A manifest says a sharper tile exists, not when it will be on screen.
// Carry the pages we already have or are loading under unpainted children.
// Never request a parent for this pass. A quick zoom can span four levels.
function paintStack(want,parents,cache,active) {
  const pending=want.filter(t=>!cache.has(t.name));
  if(!pending.length || !parents.length)return want;
  const under=parents.filter(t=>
    (cache.has(t.name)||active.has(t.name)) &&
    pending.some(q=>q.n>t.n && q.l<t.r && q.r>t.l && q.t<t.b && q.b>t.t));
  return under.length ? under.concat(want).sort((a,b)=>a.n-b.n||a.rank-b.rank) : want;
}

// Do not reveal a rectangular tile at the limit of a partial survey.
// Use the same unwrapped column as visiblePages: +180 and -180 share
// one continuous chart. A neighbour still loading does not own the edge.
export function pageEdges(pages,ready){
  const key=(n,i,j)=>n+'/'+i+'/'+j;
  const painted=new Set();
  for(const p of pages)if(ready.has(p.name))painted.add(key(p.n,p.i,p.j));
  return ({n,i,j})=>!painted.size?0:
    (painted.has(key(n,i-1,j))?0:1)|(painted.has(key(n,i+1,j))?0:2)|
    (painted.has(key(n,i,j-1))?0:4)|(painted.has(key(n,i,j+1))?0:8);
}

// pageEdges works on the rectangular range of geographic pages. The
// screen can be rotated inside that range. Avoid rasterising gradients
// whose entire strip lies outside the backing canvas (including its pan
// border). Project the strip centre and half extents conservatively.
export function screenEdges(matrix,width,height) {
  const {a,b,c,d,e,f}=matrix;
  const touches=(x,y,w,h)=>{
    const u=a*x+c*y+e,v=b*x+d*y+f;
    const rx=Math.abs(a)*w+Math.abs(c)*h+2,ry=Math.abs(b)*w+Math.abs(d)*h+2;
    return u+rx>=0 && u-rx<=width && v+ry>=0 && v-ry<=height;
  };
  return (mask,x,y,w,h,fade)=>{
    const u=x+w/2,v=y+h/2;
    if(!touches(u,v,w/2,h/2))return -1;
    // Include neighbouring source pixels sampled by the smoothing filter.
    const dx=(fade+4*w/512)/2,dy=(fade+4*h/512)/2;
    if((mask&1) && !touches(x+dx,v,dx,h/2))mask&=~1;
    if((mask&2) && !touches(x+w-dx,v,dx,h/2))mask&=~2;
    if((mask&4) && !touches(u,y+dy,w/2,dy))mask&=~4;
    if((mask&8) && !touches(u,y+h-dy,w/2,dy))mask&=~8;
    return mask;
  };
}

// Reuse one scratch surface for the exposed edges only. No image-data
// reads and no cached second copy of each 512 px page.
function feather(g,image,mask,dx,dy) {
  const w=image.width,h=image.height;
  g.globalCompositeOperation='copy';
  g.drawImage(image,0,0);
  g.globalCompositeOperation='destination-in';
  const cut=(x,y,u,v)=>{
    const grad=g.createLinearGradient(x,y,u,v);
    grad.addColorStop(0,'rgba(0,0,0,0)');
    grad.addColorStop(.25,'rgba(0,0,0,.14)');
    grad.addColorStop(.75,'rgba(0,0,0,.86)');
    grad.addColorStop(1,'#000');
    g.fillStyle=grad;
    g.fillRect(0,0,w,h);
  };
  if(mask&1)cut(0,0,dx,0);
  if(mask&2)cut(w,0,w-dx,0);
  if(mask&4)cut(0,0,0,dy);
  if(mask&8)cut(0,h,0,h-dy);
  return g.canvas;
}

export function createChartPages(changed){
  const cache=new Map(),active=new Map(),failed=new Map();
  let want=[],scratch,release;
  async function load(tile,job){
    const {name}=tile;
    try{
      const bytes=await globalThis.irtifaSurface(name,job.signal);
      if(!bytes || job.signal.aborted)return;
      const bmp=await createImageBitmap(new Blob([bytes],{type:'image/webp'}));
      try{
        if(job.signal.aborted || bmp.width!==512 || bmp.height!==512)return;
        const source=await chartWater(bmp,name,job.signal);
        if(job.signal.aborted)return;
        const page=chartTile(source);
        // Transparent pixels in graded S2 pages are the terrain water mask.
        if(source!==bmp || name.startsWith('s2/')){
          const c=page.getContext('2d');
          c.globalCompositeOperation='destination-over';
          c.fillStyle='#0a182a';
          c.fillRect(0,0,page.width,page.height);
          c.globalCompositeOperation='source-over';
        }
        cache.set(name,page);
        while(cache.size>MAX_PAGES){
          const oldest=cache.keys().next().value, img=cache.get(oldest);
          img.width=img.height=0;
          cache.delete(oldest);
        }
        changed();
      }finally{bmp.close();}
    }catch{/* Keep the lower imagery level on a failed range. */}
    finally{
      if(!job.signal.aborted && !cache.has(name)){
        failed.set(name,performance.now()+30000);
        if(failed.size>MAX_PAGES)failed.delete(failed.keys().next().value);
        changed();  // redraw with the coarser parent while its child is unavailable
      }
      if(active.get(name)===job)active.delete(name);
      pump();
    }
  }
  function pump(){
    for(const tile of want){
      if(active.size>=2)break;
      const {name}=tile;
      if(active.has(name)||cache.has(name)||failed.get(name)>performance.now())continue;
      const job=new AbortController();
      active.set(name,job);
      load(tile,job);
    }
  }
  function draw(c,geo,bounds,s,mpp){
    if(release){clearTimeout(release);release=null;}
    const now=performance.now();
    for(const [name,until] of failed)if(until<=now)failed.delete(name);
    const has=globalThis.irtifaHasAsset;
    const parents=[];
    want=visiblePages(geo,bounds,mpp,has && (key=>!failed.has(key)&&has(key)),parents);
    const stack=paintStack(want,parents,cache,active);
    const current=new Set(stack.map(p=>p.name));
    for(const [name,job] of active)if(!current.has(name)){
      active.delete(name);
      job.abort();
    }
    // Subpixel overlap keeps adjoining pages watertight under rotation and at
    // fractional device scales. Shared edges retain the same geographic basis.
    const pad=.55*mpp*s;
    const edges=pageEdges(stack,cache);
    const visible=c.getTransform && screenEdges(c.getTransform(),c.canvas.width,c.canvas.height);
    for(const page of stack){
      const {name,l,t,r,b,n}=page;
      const img=cache.get(name);
      if(!img)continue;
      cache.delete(name);
      cache.set(name,img);
      const w=(r-l)*s,h=(b-t)*s;
      const d=n===1?43:24;
      const mask=visible?visible(edges(page),l*s-pad,t*s-pad,w+2*pad,h+2*pad,d+2*pad):edges(page);
      if(mask<0)continue;
      let source=img;
      if(mask){
        if(!scratch){
          const canvas=document.createElement('canvas');
          canvas.width=img.width;canvas.height=img.height;
          scratch=canvas.getContext('2d');
        }
        source=feather(scratch,img,mask,img.width*Math.min(.21,d/w),img.height*Math.min(.21,d/h));
      }
      const opacity=c.globalAlpha;
      if(n===1&&mpp>175){
        const u=Math.max(0,Math.min(1,(320-mpp)/145));
        c.globalAlpha=opacity*u*u*(3-2*u);
      }
      c.drawImage(source,l*s-pad,t*s-pad,w+2*pad,h+2*pad);
      c.globalAlpha=opacity;
    }
    pump();
  }
  function pause(){
    if(!want.length && !active.size)return;
    want=[];
    for(const job of active.values())job.abort();
    active.clear();
  }
  function stop(){
    pause();
    clearTimeout(release);release=null;
    if(scratch){scratch.canvas.width=scratch.canvas.height=0;scratch=null;}
    failed.clear();
  }
  // J is often toggled off briefly to check the aircraft. Cancel network
  // work immediately and keep at most four recent 512² overview tiles.
  function suspend(){
    const interrupted=active.size>0;
    stop();
    let left=4;
    for(const [name,page] of [...cache].reverse()){
      if(/^(?:s2|v1)\/(?:1|4)\//.test(name) && left>0){left--;continue;}
      cache.delete(name);
      page.width=page.height=0;
    }
    if(cache.size)release=setTimeout(close,3000);
    return interrupted;
  }
  function close(){
    stop();
    for(const img of cache.values())img.width=img.height=0;
    cache.clear();
  }
  return {draw,pause,close,suspend};
}

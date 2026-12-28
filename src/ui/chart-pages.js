// A wide extent in J can reach well past the fixed-size aircraft inset.
// Page in the visible part of the flight's own imagery pyramid on demand.
import { chartTile } from './map-tiles.js';
import { chartWater } from './chart-water.js';

const MAX_PAGES=28;
export function visiblePages(geo,bounds,mpp,has) {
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
      next.push({name:(native?'s2/':'v1/')+key,n,l,t,r,b,rank});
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
      if(sum>=total*(1-1e-8))return false;
    }
    return true;
  });
  // At very wide zoom guarantee a low-resolution backdrop under pages
  // dropped to stay inside the chart's memory and request budget.
  return unique.length<=MAX_PAGES ? unique : wanted.slice(0,MAX_PAGES);
}

export function createChartPages(changed){
  const cache=new Map(),active=new Map(),failed=new Map();
  let want=[];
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
    const now=performance.now();
    for(const [name,until] of failed)if(until<=now)failed.delete(name);
    const has=globalThis.irtifaHasAsset;
    want=visiblePages(geo,bounds,mpp,has && (key=>!failed.has(key)&&has(key)));
    const current=new Set(want.map(p=>p.name));
    for(const [name,job] of active)if(!current.has(name))job.abort();
    // Subpixel overlap keeps adjoining pages watertight under rotation and at
    // fractional device scales. Shared edges retain the same geographic basis.
    const pad=.55*mpp*s;
    for(const {name,l,t,r,b} of want){
      const img=cache.get(name);
      if(!img)continue;
      cache.delete(name);
      cache.set(name,img);
      c.drawImage(img,l*s-pad,t*s-pad,(r-l)*s+2*pad,(b-t)*s+2*pad);
    }
    pump();
  }
  function close(){
    want=[];
    for(const job of active.values())job.abort();
    active.clear();
    failed.clear();
    for(const img of cache.values())img.width=img.height=0;
    cache.clear();
  }
  return {draw,close};
}

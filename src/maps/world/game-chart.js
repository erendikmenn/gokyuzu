import { landmarkSites } from './game-landmark-sites.js';
import { loadBayMap, BAY_BRIDGES } from '../../ui/baymap.js';
import { chartEarth } from './earth-source.js';
import { routeBlocks, paintRoute, routeDetail } from './route-raster.js';
import { chartTile } from '../../ui/map-tiles.js';
import { chartWater } from '../../ui/chart-water.js';

// Preserve the old menu artwork, including its full extent. Both the clickable
// spawn buttons and runway strokes are in the flight's grid, not the pack's.
export function regionalAxes(grid,utm,x=0,z=0){
  const t=grid.transform(utm,x,z);
  const det=t.a*t.d-t.b*t.c;
  const a=t.d/det,b=-t.c/det,c=-t.b/det,d=t.a/det;
  return [a,b,c,d,x-a*t.u-c*t.v,z-b*t.u-d*t.v];
}
export function legendFor(id,map,axes){
  const [a,b,c,d,u,v]=axes;
  const project=([x,z])=>[a*x+c*z+u,b*x+d*z+v];
  const bridges=id==='sf'?BAY_BRIDGES:map.bridges||[];
  const labels=id==='sf'?[
    {t:'Golden Gate',x:-6400,z:-23100,k:'water',menu:true},
    {t:'San Francisco',x:-5600,z:-17200,k:'city',menu:true},
    {t:'Oakland',x:12500,z:-16500,k:'city',menu:true},
  ]:map.labels || [];
  return {
    bridges:bridges.map(br=>({...br,a:project(br.a),b:project(br.b)})),
    labels:labels.map(l=>{const [x,z]=project([l.x,l.z]);return {...l,x,z};}),
  };
}
function nativeCard({img,meta:m},axes,legend) {
  const [a,b,c,d,x,z]=axes;
  const points=[m.minX,m.maxX].flatMap(u=>[m.minZ,m.maxZ].map(v=>[a*u+c*v+x,b*u+d*v+z]));
  const range=(i)=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))];
  const [minX,maxX]=range(0), [minZ,maxZ]=range(1);
  const scale=1/m.metersPerPixel;
  const canvas=document.createElement('canvas');
  const width=canvas.width=Math.round((maxX-minX)*scale), height=canvas.height=Math.round((maxZ-minZ)*scale);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(a*scale,b*scale,c*scale,d*scale,(x-minX)*scale,(z-minZ)*scale);
  ctx.drawImage(img,m.minX,m.minZ,m.maxX-m.minX,m.maxZ-m.minZ);
  return {img:canvas,meta:{minX,maxX,minZ,maxZ,width,height},legend};
}
export function airportChart(field,regions,utm,spawns) {
  let ready;
  const {regional:id,lon,lat}=field;
  async function load(){
    if(regions && (id==='sf'||id==='ist')) {
      const [card,pack,info]=await Promise.all([
        loadBayMap(id==='sf'?'bay-map':'ist-map'),regions.read(id),id==='ist'?import('../ist.js'):null
      ]);
      if(card){
        const axes=regionalAxes(pack.grid,utm);
        return nativeCard(card,axes,legendFor(id,info?.MAP,axes));
      }
    }
    const span=Math.max(40000,...spawns.map(p=>2.22*Math.max(Math.abs(p.x),Math.abs(p.z))));
    return draw(lon,lat,Math.min(120000,span));
  }
  return () => ready ||= load().catch(()=>{ready=null;return null;});
}

const names={
  'sydney-opera':'Sydney Opera Binası',
  'liberty':'Özgürlük Heykeli','one-wtc':'One World Trade Center',
  'empire-state':'Empire State Building',chrysler:'Chrysler Building',
  'us-bank-tower':'U.S. Bank Tower','wilshire-grand':'Wilshire Grand Center','crypto-arena':'Crypto.com Arena',
  eiffel:'Eyfel Kulesi','arc-de-triomphe':'Zafer Takı','elizabeth-tower':'Big Ben',
  'notre-dame':'Notre-Dame de Paris','louvre-pyramid':'Louvre Piramidi',
  'catedral-da-se':'Catedral da Sé',masp:'MASP',copan:'Edifício Copan',
  'altino-arantes':'Altino Arantes','edificio-italia':'Edifício Itália',martinelli:'Edifício Martinelli',
  'london-eye':'London Eye','the-shard':'The Shard',gherkin:'The Gherkin','st-pauls':'St Paul’s Katedrali',
  'burj-khalifa':'Burj Khalifa','burj-al-arab':'Burj Al Arab','dubai-frame':'Dubai Frame',
  'tokyo-tower':'Tokyo Kulesi','tokyo-skytree':'Tokyo Skytree','zojo-ji':'Zōjō-ji',
  anitkabir:'Anıtkabir',atakule:'Atakule',kocatepe:'Kocatepe Camii',
  'izmir-clock':'İzmir Saat Kulesi','konak-yali':'Yalı Camii','konak-pier':'Konak Pier',
  'izmir-hilton':'Eski Hilton','folkart':'Folkart Towers',
  'yivli-minare':'Yivli Minare','antalya-clock':'Antalya Saat Kulesi',
  'hadrian-gate':'Hadrian Kapısı','hidirlik':'Hıdırlık Kulesi',
  khufu:'Keops Piramidi',khafre:'Kefren Piramidi',menkaure:'Mikerinos Piramidi','sydney-harbour':'Sydney Liman Köprüsü'
};
const places=[
  // An incomplete site must not turn into a literal “undefined” label
  // on the canvas. All published sites have names checked by the chart test.
  ...landmarkSites.flatMap(({id,lat,lon})=>{
    const t=names[id];
    return typeof t==='string' && t.trim() ? [{t,lat,lon,k:'lm'}] : [];
  }),
  {t:'Paris',lon:2.3522,lat:48.8566,k:'city'},{t:'Seine',lon:2.309,lat:48.864,k:'water'},
  {t:'Manhattan',lon:-73.986,lat:40.749,k:'city'},{t:'Hudson',lon:-74.0195,lat:40.742,k:'water'},
];
function labelsAt(lon,lat){
  return places.filter(l=>Math.abs(l.lon-lon)<.8 && Math.abs(l.lat-lat)<.6).map(l=>({...l,
    min:l.k==='lm'?.008:0,x:(l.lon-lon)*111320*Math.cos(lat*Math.PI/180),z:(lat-l.lat)*111132
  }));
}

// Lateral basis in route metres. The grid can be rotated by more than
// 90 degrees at the far end of a leg. Keep the previous chart pinned to
// its old centre while the next one arrives.
export function movingChart(utm,span=56000) {
  let current,revision;
  const pages=span>150000?null:rollingPages();
  const at=({x,z}) => {
    // Restoring the free-flight frame can change location and axes at
    // identical simulator coordinates. Check it before the distance threshold.
    if (current && revision===utm.revision &&
        Math.hypot(x-current.x,z-current.z) < (span>150000?50000:9000)) return current;
    revision=utm.revision;
    const {lon,lat}=utm.inv(x,-z);
    const mx=111320*Math.max(.08,Math.cos(lat*Math.PI/180));
    const [e,n]=utm.fwd(lon+100/mx,lat);
    const [u,v]=utm.fwd(lon,lat-100/111132);
    const axes=[(e-x)/100,(-n-z)/100,(u-x)/100,(-v-z)/100,x,z];
    let ready;
    // A route can turn considerably between the flight's position and
    // the panned city. Project remote labels from their actual coordinates
    // once per wide sheet, not through the departure sheet's axes.
    const labels=labelsAt(lon,lat);
    if(span>150000)for(const l of labels) {
      const [e,n]=utm.fwd(l.lon,l.lat);
      l.routeX=e;l.routeZ=-n;
    }
    // At the exact transport point the terrain is unchanged. Keep the
    // raster (and its pending decoder), but refresh its local metric basis.
    if (current && current.x===x && current.z===z &&
        Math.abs(lon-current.geo.lon)<1e-8 && Math.abs(lat-current.geo.lat)<1e-8) {
      current.axes=axes;
      current.labels=labels;
      return current;
    }
    current?.cancel?.();
    const image=()=>ready ||= draw(lon,lat,span,pages).catch(()=>null);
    current={x,z,axes,geo:{lon,lat},labels,...(pages ? {image} : regionalSheet(lon,lat,span))};
    return current;
  };
  at.dispose=()=>{current?.cancel?.();pages?.dispose();current=null;};
  return at;
}

// A pan can supersede a remote sheet before its colours or coastline
// arrive. Cancel only that reader. An already complete sheet stays hot
// for reopening J, and a late cancellation cannot clear a newer request.
function regionalSheet(lon,lat,span){
  let loading,ready;
  return {
    image(){
      if(ready)return ready;
      const job=loading=new AbortController();
      return ready=draw(lon,lat,span,null,job.signal).catch(()=>null).finally(()=>{
        if(loading===job)loading=null;
      });
    },
    cancel(){
      if(!loading)return false;
      loading.abort();
      ready=loading=null;
      return true;
    }
  };
}

// The 56 km HUD sheet advances every 9 km. Reuse its completed masked
// photographs, never the placement, tint or interpolation of the old sheet.
// Only this flight owns these canvases. Each page is 1 MiB at most.
function rollingPages() {
  const images=new Map(), controller=new AbortController();
  const signal=controller.signal;
  function drop(key) {
    const image=images.get(key);
    images.delete(key);
    image.width=image.height=0;
  }
  return {
    signal,
    get(name){
      const image=images.get(name);
      if(image){images.delete(name);images.set(name,image);}
      return image;
    },
    keep(name,image){
      if(signal.aborted || image.width!==512 || image.height!==512 || images.has(name)){
        image.width=image.height=0;
        return;
      }
      if(images.size>=16)drop(images.keys().next().value);
      images.set(name,image);
    },
    dispose(){
      controller.abort();
      for(const name of images.keys())drop(name);
    }
  };
}

async function draw(lon, lat, span = 30000, pages, signal=pages?.signal) {
  const regional = span>150000;
  const width = regional?1024:768, height = width;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const drawPage=regional && globalThis.irtifaAtlas?.drawChartPage;
  const gaps=drawPage ? [] : null;
  const ctx = canvas.getContext('2d', {alpha: !!drawPage});
  ctx.fillStyle = '#193650';
  if(!drawPage)ctx.fillRect(0, 0, width, height);
  let painted = 0;
  const missing=[];
  const mx = 111320 * Math.max(.08, Math.cos(lat*Math.PI/180)), my = 111132;
  const px = width * mx / span, py = height * my / span;
  const u = lon + 180, v = 90 - lat;
  async function layer(n) {
    const jobs = [];
    for (let j = Math.max(0, Math.floor((v-span/(2*my))*n)); j <= Math.min(180*n-1, Math.floor((v+span/(2*my))*n)); j++)
      for (let i = Math.floor((u-span/(2*mx))*n); i <= Math.floor((u+span/(2*mx))*n); i++) {
        const x = (i+360*n)%(360*n), key = n+'/'+x+'/'+j+'.webp';
        const native = n>=1 && globalThis.irtifaHasAsset?.('s2/'+key);
        const name = (native?'s2/':'v1/')+key;
        if(n<1 && (j<0 || j>=36)) continue;
        if (n > 1 && !native && !globalThis.irtifaHasAsset(name)) {
          if(globalThis.irtifaWorldLive)missing.push({name,
            l:Math.round(width/2+(i/n-u)*px),t:Math.round(height/2+(j/n-v)*py),
            r:Math.round(width/2+((i+1)/n-u)*px),b:Math.round(height/2+((j+1)/n-v)*py)});
          continue;
        }
        jobs.push(async () => {
          if(signal?.aborted)return;
          const left = Math.round(width/2 + (i/n-u)*px);
          const top = Math.round(height/2 + (j/n-v)*py);
          const right = Math.round(width/2 + ((i+1)/n-u)*px);
          const bottom = Math.round(height/2 + ((j+1)/n-v)*py);
          const tileAt=n<1 ? {x:Math.round(x*5),y:j*5,n:1,wholePage:true} : {x,y:j,n};
          if(drawPage){
            if(await drawPage(ctx,tileAt,[left,top,right-left,bottom-top],signal)){
              painted++;
              return;
            }
            if(signal?.aborted)return;
            gaps.push([left,top,right,bottom]);
          }
          const cached=pages?.get(name);
          if(cached){
            ctx.fillRect(left,top,right-left,bottom-top);
            ctx.drawImage(cached,left,top,right-left,bottom-top);
            painted++;
            return;
          }
          let bytes;
          if(n===1||n===4)try{bytes=await globalThis.irtifaSurface(name,signal);}catch{/* atlas below */}
          if(signal?.aborted)return;
          const tile = bytes ? await createImageBitmap(new Blob([bytes])) : await globalThis.irtifaAtlas(tileAt,signal);
          if (!tile) return;
          try {
            const source=bytes ? await chartWater(tile,name,signal) : tile;
            if((native && bytes)||source!==tile)ctx.fillRect(left,top,right-left,bottom-top);
            ctx.drawImage(source, left, top, right-left, bottom-top);
            if(source!==tile)pages?.keep(name,source);
            painted++;
          } finally { tile.close(); }
        });
      }
    // A high-latitude crop can span dozens of pages. Bound the number
    // of decoded photographs and masks waiting for the coastline pass.
    const paint=async job=>{
      try { await job(); } catch { /* retain the chart underneath */ }
    };
    // Both atlas caches hold four pages. Keep a colour/mask pair alive
    // until the slower half is painted before loading the next batch.
    if(drawPage){
      for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(paint));
    }else{
      const pending=jobs.values();
      await Promise.all(Array.from({length:Math.min(4,jobs.length)},async()=>{
        for(const job of pending)await paint(job);
      }));
    }
  }
  if(regional)await layer(.2);
  else {await layer(1);await layer(4);}
  if(signal?.aborted)return null;
  if(!painted)throw new Error('Empty local chart');
  const result={img:tone(canvas,regional,gaps),legend:{labels:labelsAt(lon,lat).map(l=>({...l,menu:l.k==="city"}))},
    // The alpha:false source remains fully opaque after tinting. The
    // navigation chart can skip underpainting it within these bounds.
    meta:{width,height,minX:-span/2,minZ:-span/2,maxX:span/2,maxZ:span/2,opaque:true}};
  if(missing.length)chartDetails(result,missing,span);
  return result;
}

// The compact flight HUD never initiates downloads. Only refine areas of
// an open J chart that the user can actually see. Keep the atlas beneath
// failures and cancel queued work on close or when the sheet changes.
export function chartDetails(result,missing,span) {
  let control, wanted=[], refresh;
  const active=new Set();
  const {width,height}=result.meta;
  result.cancel=()=>{
    const interrupted=active.size>0;
    control?.abort();control=null;wanted=[];active.clear();
    return interrupted;
  };
  async function run(tile,signal){
    active.add(tile);
    try{
      const bytes=await globalThis.irtifaSurface(tile.name,signal);
      if(!bytes || signal.aborted)return;
      const bitmap=await createImageBitmap(new Blob([bytes]));
      try{
        if(signal.aborted)return;
        const patch=document.createElement('canvas');
        patch.width=tile.r-tile.l;patch.height=tile.b-tile.t;
        const source=await chartWater(bitmap,tile.name,signal);
        if(signal.aborted)return;
        const g=patch.getContext('2d');
        g.fillStyle='#193650';g.fillRect(0,0,patch.width,patch.height);
        g.drawImage(source,0,0,patch.width,patch.height);
        result.img.getContext('2d').drawImage(tone(patch,false),tile.l,tile.t);
        tile.done=true;
        refresh();
      }finally{bitmap.close();}
    }catch{/* A missing network tile leaves its atlas fallback intact. */}
    finally{
      // An aborted request can settle after J reopens on this tile.
      // Only the current controller owns the new pair of request slots.
      if(control?.signal===signal){
        active.delete(tile);
        tile.retry=performance.now()+30000;
        pump();
      }
    }
  }
  function pump(){
    while(control && active.size<2 && wanted.length) {
      const tile=wanted.shift();
      if(!active.has(tile)&&!tile.done&&!(tile.retry>performance.now()))run(tile,control.signal);
    }
  }
  result.refine=(x0,z0,x1,z1,changed)=>{
    if(!globalThis.irtifaWorldLive)return;
    control??=new AbortController();
    refresh=changed;
    const left=width*(.5+x0/span),right=width*(.5+x1/span);
    const top=height*(.5+z0/span),bottom=height*(.5+z1/span);
    const score=q=>(q.l+q.r-left-right)**2+(q.t+q.b-top-bottom)**2;
    wanted=missing.filter(q=>!q.done && !(q.retry>performance.now()) &&
      q.r>left && q.l<right && q.b>top && q.t<bottom).sort((a,b)=>score(a)-score(b));
    pump();
  };
}
function marine(p,i){
  const r=p[i],g=p[i+1],b=p[i+2];
  return (b>r*1.46 && b>g*1.05) || (b>r*1.26 && g>r*1.34) || r+g+b<43;
}

function tone(canvas,regional,gaps){
  const {width,height}=canvas;
  const toned=chartTile(canvas);
  const c=toned.getContext('2d'),rgba=c.getImageData(0,0,width,height);
  const p=rgba.data;
  // A dark forest is still land. Apply the old photograph-only guess
  // solely to pages where no coastline mask could be read.
  if(gaps)for(const [l,t,r,b] of gaps){
    const end=Math.min(r,width);
    for(let y=Math.max(0,t);y<Math.min(b,height);y++)
      for(let x=Math.max(0,l);x<end;x++){
        const i=(y*width+x)*4;
        if(marine(p,i))p[i+3]=0;
      }
  }
  for(let i=0;i<p.length;i+=4){
    // Suppress the faint outer eighth of a filtered mask on both sides,
    // preserving a smooth, half-covered shoreline through the middle.
    const a=gaps ? Math.max(0,Math.min(1,(p[i+3]-32)/191)) : marine(p,i)?0:1;
    if(!a){
      p[i]=10; p[i+1]=24; p[i+2]=42;
    }else if(regional){
      const r=p[i],g=p[i+1],b=p[i+2], grey=.24*r+.68*g+.08*b;
      p[i]=10+a*(r*.45+grey*.34+14);
      p[i+1]=24+a*(g*.47+grey*.37+2);
      p[i+2]=42+a*(b*.49+grey*.4-13);
    }
    if(gaps)p[i+3]=255;
  }
  c.putImageData(rgba,0,0);
  return toned;
}

// A route can be thousands of kilometres longer than either airport chart.
// Sample the existing equirectangular world once in the route's own frame.
// Interpolate small blocks across the date line instead of drawing a seam.
export function routeChart({utm,region:{local:r},arrival}){
  let ready;
  return ()=>ready ||= background().catch(()=>{ready=null;return null;});
  async function background(){
    if(!globalThis.irtifaEarth || !arrival)return null;
    const planet=await chartEarth(globalThis.irtifaEarth);
    const pad=.84*Math.max(r.maxX-r.minX,r.maxZ-r.minZ);
    const minX=r.minX-pad,maxX=r.maxX+pad,minZ=r.minZ-pad,maxZ=r.maxZ+pad;
    const img=document.createElement('canvas');
    const limit=arrival?1024:288;
    const scale=limit/Math.max(maxX-minX,maxZ-minZ);
    const width=img.width=Math.ceil((maxX-minX)*scale),height=img.height=Math.ceil((maxZ-minZ)*scale);
    // Detail pages are merged into a fresh copy of this overview on each
    // zoom or pan. Keep its readbacks on the CPU, without changing either
    // the actual flight canvas or the wide, single-pass ocean chart.
    const refine=Math.max(maxX-minX,maxZ-minZ)<3400000;
    const ctx=img.getContext('2d',refine?{willReadFrequently:true}:undefined);
    const out=ctx.createImageData(width,height);
    const meta={minX,maxX,minZ,maxZ,width,height};
    const blocks=routeBlocks(utm,meta);
    await paintRoute(blocks,planet,{data:out.data,width,height});
    ctx.putImageData(out,0,0);
    const result={img,meta};
    if(refine)routeDetail(result,blocks);
    return result;
  }
}

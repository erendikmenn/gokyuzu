import { landmarkSites } from './game-landmark-sites.js';
import { loadBayMap, BAY_BRIDGES } from '../../ui/baymap.js';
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
  let current;
  return ({x,z}) => {
    if (current && Math.hypot(x-current.x,z-current.z) < (span>150000?50000:9000)) return current;
    const {lon,lat}=utm.inv(x,-z);
    const mx=111320*Math.max(.08,Math.cos(lat*Math.PI/180));
    const [e,n]=utm.fwd(lon+100/mx,lat);
    const [u,v]=utm.fwd(lon,lat-100/111132);
    const axes=[(e-x)/100,(-n-z)/100,(u-x)/100,(-v-z)/100,x,z];
    let ready;
    current={x,z,axes,geo:{lon,lat},labels:labelsAt(lon,lat),image:()=>ready ||= draw(lon,lat,span).catch(()=>null)};
    return current;
  };
}

async function draw(lon, lat, span = 30000) {
  const regional = span>150000;
  const width = regional?1024:768, height = width;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha: false});
  ctx.fillStyle = '#193650';
  ctx.fillRect(0, 0, width, height);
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
        jobs.push((async () => {
          let bytes;
          if(n===1||n===4)try{bytes=await globalThis.irtifaSurface(name);}catch{/* atlas below */}
          const tile = bytes ? await createImageBitmap(new Blob([bytes])) : await globalThis.irtifaAtlas(n<1?{x:Math.round(x*5),y:j*5,n:1,wholePage:true}:{x,y:j,n});
          if (!tile) return;
          const left = Math.round(width/2 + (i/n-u)*px);
          const top = Math.round(height/2 + (j/n-v)*py);
          const right = Math.round(width/2 + ((i+1)/n-u)*px);
          const bottom = Math.round(height/2 + ((j+1)/n-v)*py);
          try {
            const source=bytes ? await chartWater(tile,name) : tile;
            if((native && bytes)||source!==tile)ctx.fillRect(left,top,right-left,bottom-top);
            ctx.drawImage(source, left, top, right-left, bottom-top);
            painted++;
          } finally { tile.close(); }
        })());
      }
    await Promise.allSettled(jobs);
  }
  if(regional)await layer(.2);
  else {await layer(1);await layer(4);}
  if(!painted)throw new Error('Empty local chart');
  const result={img:tone(canvas,regional),legend:{labels:labelsAt(lon,lat).map(l=>({...l,menu:l.k==="city"}))},
    meta:{width,height,minX:-span/2,minZ:-span/2,maxX:span/2,maxZ:span/2}};
  if(missing.length)chartDetails(result,missing,span);
  return result;
}

// The compact flight HUD never initiates downloads. Only refine areas of
// an open J chart that the user can actually see. Keep the atlas beneath
// failures and cancel queued work on close or when the sheet changes.
export function chartDetails(result,missing,span) {
  let control, wanted=[], pending=0, refresh;
  const {width,height}=result.meta;
  result.cancel=()=>{control?.abort();control=null;wanted=[];};
  async function run(tile,signal){
    tile.busy=true;
    pending++;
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
      tile.busy=false;pending--;
      if(!signal.aborted)tile.retry=performance.now()+30000;
      pump();
    }
  }
  function pump(){
    while(control && pending<2 && wanted.length) {
      const tile=wanted.shift();
      if(!tile.busy&&!tile.done&&!(tile.retry>performance.now()))run(tile,control.signal);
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
function tone(canvas,regional){
  const {width,height}=canvas;
  const toned=chartTile(canvas);
  // The atlas carries the same sea mask as the terrain. Match the original
  // chart's navy fill beyond the region, including at a zoomed-out coast.
  const c=toned.getContext('2d'),rgba=c.getImageData(0,0,width,height);
  const pixels=rgba.data;
  for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    if((b>r*1.46 && b>g*1.05) || (b>r*1.26 && g>r*1.34) || r+g+b<43){
      pixels[i]=10; pixels[i+1]=24; pixels[i+2]=42;
    }else if(regional){
      const grey=(.24*r+.68*g+.08*b);
      pixels[i]=r*.45+grey*.34+24; pixels[i+1]=g*.47+grey*.37+26; pixels[i+2]=b*.49+grey*.4+29;
    }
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
    const source=new Image();
    source.src=globalThis.irtifaEarth;
    await source.decode();
    const input=document.createElement('canvas');
    const w=input.width=Math.min(source.width,4096), h=input.height=Math.round(w*source.height/source.width);
    const src=input.getContext('2d');
    src.drawImage(source,0,0,w,h);
    const pixels=src.getImageData(0,0,w,h).data;
    input.width=0;
    const pad=.84*Math.max(r.maxX-r.minX,r.maxZ-r.minZ);
    const minX=r.minX-pad,maxX=r.maxX+pad,minZ=r.minZ-pad,maxZ=r.maxZ+pad;
    const img=document.createElement('canvas');
    const limit=arrival?1024:288;
    const scale=limit/Math.max(maxX-minX,maxZ-minZ);
    const width=img.width=Math.ceil((maxX-minX)*scale),height=img.height=Math.ceil((maxZ-minZ)*scale);
    const ctx=img.getContext('2d'), out=ctx.createImageData(width,height);
    const delta=(a,b)=>((a-b+540)%360)-180;
    const ll=(x,y)=>utm.inv(minX+x*(maxX-minX)/width,-minZ-y*(maxZ-minZ)/height);
    const step=12;
    for(let j=0;j<height;j+=step){
      if(j && j%192===0)await new Promise(go=>setTimeout(go,0));
      for(let i=0;i<width;i+=step){
        const a=ll(i,j),b=ll(i+step,j),c=ll(i,j+step),d=ll(i+step,j+step);
        for(let v=0;v<step && j+v<height;v++){
          const k=(v+.5)/step;
          const lon=a.lon+k*delta(c.lon,a.lon),lat=a.lat+k*(c.lat-a.lat);
          const dx=delta(b.lon+k*delta(d.lon,b.lon),lon)/step, dy=(b.lat+k*(d.lat-b.lat)-lat)/step;
          for(let u=0;u<step && i+u<width;u++){
            const x=Math.floor(((lon+dx*(u+.5)+540)%360)*w/360);
            const y=Math.min(h-1,Math.max(0,Math.floor((90-lat-dy*(u+.5))*h/180)));
            const p=4*(x+y*w), q=4*(i+u+(j+v)*width);
            const red=pixels[p],green=pixels[p+1],blue=pixels[p+2];
            const l=.58*(red*.299+green*.587+blue*.114);
            const sea=blue>red*1.45 && blue>green*1.12 || l<5;
            out.data[q]=sea?10:Math.max(26,(red*.42+l)*.48);
            out.data[q+1]=sea?24:Math.max(39,(green*.42+l)*.52);
            out.data[q+2]=sea?42:Math.max(46,(blue*.42+l)*.57);
            out.data[q+3]=255;
          }
        }
      }
    }
    ctx.putImageData(out,0,0);
    return {img,meta:{minX,maxX,minZ,maxZ,width,height}};
  }
}

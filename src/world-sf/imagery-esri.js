// Optional staging-only World Imagery preview for Istanbul. No anonymous service, proxy,
// background harvesting or persistent tile cache. The base terrain owns water and elevation.
import * as THREE from 'three';
import { localToLonLat } from '../geo.js';

const service='https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer';
const SIDE=6, SIZE=256, LEVELS=9;
const slot=(x,y)=>(x%SIDE)+SIDE*(y%SIDE);
export function tilePosition({lon,lat},zoom) {
  const n=2**zoom;
  return [n*(lon+180)/360, n*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2];
}

// Keep small local coordinates in GLSL. Linearise UTM -> Web Mercator around the
// moving camera, including grid convergence. Re-anchor after 50 m to bound drift.
export function tileFrame(x,z,zoom,project=localToLonLat) {
  const sample=(u,v)=>tilePosition(project(u,v),zoom);
  const [cx,cy]=sample(x,z);
  const dx=sample(x+50,z), dz=sample(x,z+50);
  const xx=(dx[0]-cx)/50, xy=(dx[1]-cy)/50, zx=(dz[0]-cx)/50, zy=(dz[1]-cy)/50;
  return {cx,cy,xx,xy,zx,zy};
}

export function zoomAt(height,last) {
  if (height > (last===14 ? 2100 : 2500)) return 14;
  if (height > (last===15 ? 660 : 850)) return 15;
  return 16;
}

// Only the two nearest rows around the eye and the view in front of it are relevant.
// A slot is reused modulo six, with the corresponding weight reset before it is visible.
export function viewTiles(f,zoom,forwardX,forwardZ) {
  const vx=f.xx*forwardX+f.zx*forwardZ, vy=f.xy*forwardX+f.zy*forwardZ;
  const scale=Math.hypot(vx,vy) || 1;
  const ox=Math.floor(f.cx+vx/scale-2.5), oy=Math.floor(f.cy+vy/scale-2.5);
  const wanted=[];
  for(let y=oy;y<oy+SIDE;y++) for(let x=ox;x<ox+SIDE;x++) {
    const u=x+.5-f.cx,v=y+.5-f.cy;
    const front=(u*vx+v*vy)/scale;
    if (front < -1.35 || Math.hypot(u,v)>4.4) continue;
    wanted.push({x,y,key:zoom+'/'+y+'/'+x,index:slot(x,y),score:Math.hypot(u,v)-.45*front});
  }
  wanted.sort((a,b)=>a.score-b.score);
  return {ox,oy,wanted};
}

function note(text) {
  const n=document.createElement('div');
  n.style.cssText='position:fixed;bottom:6px;left:8px;z-index:2147483200;max-width:58vw;color:white;background:#091625e8;padding:4px 7px;border-radius:4px;font:11px/1.4 system-ui;pointer-events:none';
  n.textContent=text;
  document.body.append(n);
  return n;
}

function enterKey() {
  return new Promise(resolve=>{
    const box=document.createElement('dialog');
    box.style.cssText='width:min(380px,85vw);padding:22px;border:1px solid #355672;border-radius:14px;color:#edf6ff;background:#102133;font:15px/1.5 system-ui';
    box.innerHTML=`<form method="dialog" autocomplete="off"><strong>İstanbul · Esri World Imagery</strong>
      <p>Bu uçuş için yalnızca staging alan adına kısıtlı bir ArcGIS tarayıcı anahtarı kullan. İstekler Esri hesabının kotasından düşebilir.</p>
      <label>ArcGIS API anahtarı<input type="password" autocomplete="off" maxlength="2048" style="display:block;box-sizing:border-box;width:100%;margin:6px 0 16px;padding:9px"></label>
      <div style="display:flex;gap:12px"><button value="use" style="padding:9px">Esri ile uç</button><button value="skip">Mevcut haritayla uç</button></div></form>`;
    document.body.append(box);
    const field=box.querySelector('input');
    box.addEventListener('close',()=>{
      const value=box.returnValue==='use'?field.value.trim():'';
      field.value=''; box.remove(); resolve(value);
    },{once:true});
    box.addEventListener('keydown',e=>e.stopPropagation());
    box.showModal(); field.focus();
  });
}

async function request(path,key,signal) {
  const r=await fetch(service+path,{signal,credentials:'omit',cache:'no-store',redirect:'error',
    referrerPolicy:'origin',headers:{'X-Esri-Authorization':'Bearer '+key}});
  if (!r.ok) throw new Error('World Imagery response '+r.status);
  return r;
}

export async function startImagery(shared,renderer) {
  // On the staging host, check the effective deployment before asking for any key.
  // No credential or provider request is needed for this same-origin check.
  if (location.hostname==='staging.fs.erenailab.com') {
    let policy='';
    try {
      const page=await fetch('/index.html',{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(3500)});
      policy=page.headers.get('content-security-policy') || '';
    } catch { /* use the built-in terrain */ }
    const connect=policy.split(';').find(s=>s.trim().startsWith('connect-src ')) || '';
    if (!connect.includes(service+'/tile/') || !connect.split(/\s+/).includes(service)) {
      const status=note('Esri önizlemesi henüz etkin değil. Mevcut İstanbul haritası kullanılıyor.');
      setTimeout(()=>status.remove(),9000);
      return null;
    }
  }
  let key=await enterKey();
  if (!key) return null;
  const label=note('Esri erişimi kontrol ediliyor. Mevcut zemin hazır.');
  let credit;
  try {
    const meta=await (await request('?f=json',key,AbortSignal.timeout(6500))).json();
    if (!meta.copyrightText?.trim() || meta.tileInfo?.rows!==SIZE || meta.tileInfo?.cols!==SIZE)
      throw new Error('Missing map attribution or unsupported tile layout');
    credit='Powered by Esri · '+meta.copyrightText.trim();
  } catch {
    label.textContent='Esri açılamadı. Mevcut harita kullanılıyor.';
    setTimeout(()=>label.remove(),6000);
    return null;
  }
  label.textContent=credit;
  const tiles=new THREE.DataArrayTexture(null,SIZE,SIZE,SIDE*SIDE);
  tiles.colorSpace=THREE.SRGBColorSpace;
  tiles.minFilter=THREE.LinearMipmapLinearFilter; tiles.magFilter=THREE.LinearFilter;
  tiles.anisotropy=4;
  tiles.generateMipmaps=false;
  tiles.mipmaps=Array.from({length:LEVELS},()=>({}));
  tiles.source.dataReady=false;
  tiles.needsUpdate=true;
  const basis=new THREE.Vector4(),origin=new THREE.Vector4(),grid=new THREE.Vector2();
  const fades=new Float32Array(SIDE*SIDE);
  Object.assign(shared,{
    uOrthoTiles:{value:tiles}, uOrthoBasis:{value:basis}, uOrthoOrigin:{value:origin},
    uOrthoGrid:{value:grid}, uOrthoFade:{value:fades}
  });

  const occupants=Array(SIDE*SIDE).fill(''), loading=new Map(), ready=[], target=new THREE.Vector3();
  let visible=new Map(), frame, zoom, lastCheck=-Infinity, lastUpload=0, retryAt=0, failures=0, enabled=true;
  function clear() {
    for(const abort of loading.values()) abort.abort();
    loading.clear();
    for (const t of ready) t.bitmap.close();
    ready.length=0;
    visible.clear(); occupants.fill(''); fades.fill(0);
  }
  function fallback() {
    enabled=false; clear(); key='';
    label.textContent='Esri bağlantısı kesildi. Uçuş mevcut haritayla devam ediyor.';
    setTimeout(()=>label.remove(),6000);
  }
  async function load(tile) {
    const controller=new AbortController();
    loading.set(tile.key,controller);
    const timer=setTimeout(()=>controller.abort(),9000);
    try {
      const r=await request('/tile/'+tile.key+'?blankTile=false',key,controller.signal);
      if (!r.headers.get('content-type')?.startsWith('image/')) throw new Error('No imagery');
      const bitmap=await createImageBitmap(await r.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
      if (bitmap.width!==SIZE || bitmap.height!==SIZE) {bitmap.close();throw new Error('Invalid tile size');}
      if (loading.get(tile.key)!==controller || !visible.has(tile.key)) {bitmap.close();return;}
      ready.push({...tile,bitmap}); failures=0;
    } catch {
      if (loading.get(tile.key)===controller) {
        retryAt=performance.now()+2000;
        if (++failures>=3) fallback();
      }
    } finally {
      clearTimeout(timer);
      if (loading.get(tile.key)===controller) loading.delete(tile.key);
    }
  }
  function upload(t) {
    const texture=new THREE.Texture(t.bitmap);
    texture.colorSpace=THREE.SRGBColorSpace;texture.flipY=false;texture.needsUpdate=true;
    try {
      renderer.initTexture(tiles);renderer.initTexture(texture);
      target.set(0,0,t.index);
      for(let level=0;level<LEVELS;level++) renderer.copyTextureToTexture(texture,tiles,null,target,level,level);
      occupants[t.index]=t.key; fades[t.index]=.001;
    } finally { texture.dispose();t.bitmap.close(); }
  }
  function select(camera) {
    const {x,y,z}=camera.position, nextZoom=zoomAt(y,zoom);
    if (!frame || nextZoom!==zoom || Math.hypot(origin.x-x,origin.y-z)>50) {
      zoom=nextZoom; frame=tileFrame(x,z,zoom);
      basis.set(frame.xx,frame.xy,frame.zx,frame.zy);
      origin.set(x,z,frame.cx%SIDE,frame.cy%SIDE);
    }
    const m=camera.matrixWorld.elements;
    const {wanted,ox,oy}=viewTiles(frame,zoom,-m[8],-m[10]);
    grid.set(ox-frame.cx,oy-frame.cy);
    visible=new Map(wanted.map(t=>[t.key,t]));
    for(const [id,c] of loading) if (!visible.has(id)) { loading.delete(id); c.abort(); }
    for(let i=0;i<occupants.length;i++) if (!visible.has(occupants[i])) fades[i]=0;
    for(const t of wanted) if(occupants[t.index]===t.key && !fades[t.index]) fades[t.index]=.001;
  }
  return (camera,active,dt)=>{
    if (!enabled || document.hidden) return;
    if (!active) {
      if (frame) { clear();frame=null;lastCheck=-Infinity; }
      return;
    }
    const now=performance.now();
    if (now-lastCheck>250) { select(camera); lastCheck=now; }
    for(let i=0;i<fades.length;i++) if(fades[i]) fades[i]=Math.min(1,fades[i]+dt*2.5);
    if (ready.length && now-lastUpload>80) {
      const t=ready.shift(); lastUpload=now;
      if (!visible.has(t.key)) t.bitmap.close();
      else try {upload(t);} catch {fallback();return;}
    }
    if (loading.size+ready.length>=2 || now<retryAt) return;
    for(const t of visible.values()) {
      if (occupants[t.index]===t.key || loading.has(t.key) || ready.some(r=>r.key===t.key)) continue;
      load(t);break;
    }
  };
}

// World imagery pages are sampled in the original SF material's physical
// colour space. Each slot has a geographic tag, age and coverage convention.
import * as T from 'three';
import { geoParts } from './precision.js';
import { isBlueMarble } from './world-atlas.js';
import { planDistant, planTiles, streamTiles } from './surface-stream.js';

const wrap = (x, m) => ((x % m) + m) % m;
const geoKey = key => 's2/' + key + '.webp';
const tileKey = key => 'v1/' + key + '.webp';
const side = 512;

export function photoPlan(point, height, dx, dy, has, high = true) {
  const list = planTiles(point,height,dx,dy);
  // 5-degree atlas pages provide a full horizon while passing tile borders.
  if (point.altitudeM > 1200 && has?.('atlas40/0-0')) list.push(...planDistant(point));
  if (high && height < 4100 && has) {
    const u=(point.lon+180)*50, v=(90-point.lat)*50;
    const left=Math.floor(u), top=Math.floor(v);
    for(let j=top-1;j<=top+1;j++)for(let i=left-1;i<=left+1;i++) {
      if(j<0||j>=9000)continue;
      const x=wrap(i,18000), key='50/'+x+'/'+j;
      if(!has(geoKey(key)))continue;
      const score=i===left&&j===top ? .55 : 3.5+Math.hypot(i+.5-u,j+.5-v);
      list.push({x,y:j,key,n:50,slot:31+x%3+3*(j%3),score});
    }
  }
  return list.sort((a,b)=>a.score-b.score);
}

// The coverage query uses a tiny CPU copy of the survey mask. No GPU
// readback, network retry or guess based on zero elevation at an airport.
function maskOf(image, canvas) {
  if (!canvas) return null;
  const {width:w,height:h}=canvas.canvas;
  canvas.clearRect(0,0,w,h);
  canvas.drawImage(image,0,0,w,h);
  const rgba=canvas.getImageData(0,0,w,h).data;
  const pixels=new Uint8Array(w*h);
  for (let i=0;i<pixels.length;i++)pixels[i]=rgba[4*i+3];
  return pixels;
}

export function createSurveyImagery(renderer, u, quality) {
  const high = quality?.deviceClass !== 'phone' && quality?.id !== 'low';
  const maps = new T.DataArrayTexture(null,side,side,high?40:31);
  maps.colorSpace = T.SRGBColorSpace;
  maps.magFilter = maps.minFilter = T.LinearFilter;
  maps.source.dataReady = false;
  maps.needsUpdate = true;
  renderer.initTexture(maps);
  const cells = Array.from({length:40},()=>new T.Vector4(-1,-1,0,0));
  const masks = Array(40).fill(null), offsets=new T.Vector3();
  const coverage = globalThis.OffscreenCanvas ? new OffscreenCanvas(128,128).getContext('2d',{willReadFrequently:true}) : null;
  const parts = ['uGeoWhole','uGeoLocal','uGeoBasis','uGeoPhase'].map(k=>(u[k]={value:new T.Vector2()}).value);
  u.uWorldImages = {value:maps};
  u.uPhotoPage = {value:cells};
  u.uLandscape = {value:1};
  const has = globalThis.irtifaHasAsset;
  const survey = tile => has?.(geoKey(tile.key));
  const source = async (tile,signal) => {
    if (tile.wide) return globalThis.irtifaAtlas({n:1,x:tile.x*5+2,y:tile.y*5+2,wholePage:true},signal);
    const native=survey(tile);
    const bytes=await globalThis.irtifaSurface?.(native?geoKey(tile.key):tileKey(tile.key),signal);
    if(!bytes)return tile.n===1 ? globalThis.irtifaAtlas?.(tile,signal) ?? null : null;
    const image=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    if(image.width===side && image.height===side)return image;
    image.close();
    throw new Error('Unexpected survey image size');
  };
  const stream=streamTiles(source, (tile,image)=>{
    const tex = new T.Texture(image);
    tex.colorSpace=T.SRGBColorSpace;
    try {renderer.copyTextureToTexture(tex,maps,null,offsets.set(0,0,tile.slot));}
    finally {tex.dispose();}
    const kind=survey(tile)?2:isBlueMarble(image)?1:0;
    masks[tile.slot]=kind===2&&tile.n>=20 ? maskOf(image,coverage) : null;
    cells[tile.slot].set(tile.x,tile.y,0,kind);
  },dt=>{
    for (const c of cells) if(c.x>=0 && c.z<1)c.z=Math.min(1,c.z+dt*1.65);
  },has?t=>t.wide||survey(t)||has(tileKey(t.key)):null);
  const stats=stream.stats;
  stats.imageryMiB=maps.image.depth;
  let age=1, lastLon, lastLat, live;
  function update(p,dt) {
    if (live!==globalThis.irtifaWorldLive) { live=globalThis.irtifaWorldLive;stream.plan([]);age=1; }
    geoParts(p,...parts);
    age+=dt;
    if(age>.17 || Math.abs(p.lon-lastLon)>.01 || Math.abs(p.lat-lastLat)>.01){
      const height=p.altitudeM-Math.max(0,(stats.meanHeight||0)-500);
      stream.plan(photoPlan(p,height,wrap(p.lon-lastLon+180,360)-180||0,lastLat-p.lat||0,has,high));
      lastLon=p.lon;lastLat=p.lat;age=0;
    }
    stream.tick(dt);
    stats.colourSource='overview';
    for(const [n,b] of [[50,31],[20,18],[4,9],[1,0]]){
      const x=wrap(Math.floor((p.lon+180)*n),360*n),y=Math.min(180*n-1,Math.floor((90-p.lat)*n));
      const c=cells[b+x%3+3*(y%3)];
      if(c.x!==x||c.y!==y||c.z<.5)continue;
      stats.colourSource=c.w===2?'istanbul-s2-'+n:c.w===1?'bmng':'s2-'+n;
      break;
    }
  }
  function water({lon,lat}) {
    for(const [n,b] of [[50,31],[20,18]]){
      const a=wrap((lon+180)*n,360*n),d=(90-lat)*n;
      const x=Math.floor(a),y=Math.floor(d),slot=b+x%3+3*(y%3);
      const mask=masks[slot],c=cells[slot];
      if(mask&&c.x===x&&c.y===y&&c.z>.8)
        return mask[Math.floor(128*(d-y))*128+Math.floor(128*(a-x))]<80;
    }
    return null;
  }
  return {stats,update,water,dispose(){stream.dispose();maps.dispose();masks.fill(null);}};
}

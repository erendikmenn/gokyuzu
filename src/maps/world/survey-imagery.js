// World imagery pages are sampled in the original SF material's physical
// colour space. Each slot has a geographic tag, age and coverage convention.
import * as T from 'three';
import { photoSlot, cruiseWindow } from './photo-window.js';
import { geoParts } from './precision.js';
import { atlasCrop, isBlueMarble } from './world-atlas.js';
import { planDistant, planTiles, streamTiles } from './surface-stream.js';

const wrap = (x, m) => ((x % m) + m) % m;
const geoKey = key => 's2/' + key + '.webp';
const tileKey = key => 'v1/' + key + '.webp';
const side = 512;
// Absorb only lon/lat round-off at an exact texel centre.
const edgeEpsilon = 1e-8;

// At 16× a 20/° page can pass beneath the aircraft before a live request
// returns. Walk the actual ground track, including corner crossings and the
// date line. Future pages have no right to overwrite an occupied modulo slot.
export function flightCorridor(point,height,vx,vy,latency) {
  const result=[];
  const lead=Math.min(8,Math.max(4,latency*2+1));
  for(const n of [4,20]) {
    if(height>(n===20?7200:16000))continue;
    const u=(point.lon+180)*n,v=(90-point.lat)*n;
    const dx=vx*n,dy=vy*n;
    let i=Math.floor(u),j=Math.min(180*n-1,Math.floor(v)),eta=0;
    const sx=Math.sign(dx),sy=Math.sign(dy);
    for(let step=0;step<10 && eta<lead && j>=0 && j<180*n;step++) {
      const ex=dx?(i+(sx>0?1:0)-u)/dx:Infinity;
      const ey=dy?(j+(sy>0?1:0)-v)/dy:Infinity;
      const exit=Math.min(ex,ey),x=wrap(i,360*n);
      if(exit-eta>.015) {
        // Keep the medium page underneath an entire group of fine ones.
        // Prefer a fine page with time to fade in over one about to expire.
        const slack=eta-latency-.6;
        const short=Math.max(0,.8-(exit-eta));
        const priority=n===4 ? eta-10 : Math.max(.55*slack,-1.2*slack)+1.5*short;
        result.push({x,y:j,n,eta,exit,slot:photoSlot(x,j,n===20?18:9),key:n+'/'+x+'/'+j,priority});
      }
      if(ex<=ey)i+=sx;
      if(ey<=ex)j+=sy;
      eta=exit;
    }
  }
  return result.sort((a,b)=>a.priority-b.priority);
}

export function photoPlan(point, height, dx, dy, has, high = true) {
  const list = planTiles(point,height,dx,dy);
  for(const t of list)if(t.n===4)t.slot=photoSlot(t.x,t.y,9);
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

// The 20/degree sample covers several kilometres around the stand.
// Reuse the existing water-mask readback. 1/64 of the pixels is
// enough for a field-wide palette. Ignore open water and tiny islands.
function groundTone(rgba) {
  let land=0,red=0,green=0,ice=0;
  for(let y=4;y<side;y+=8) for(let x=4;x<side;x+=8) {
    const i=(y*side+x)*4;
    if(rgba[i+3]<80)continue;
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    land++;red+=r;green+=g;
    if(Math.min(r,g,b)>191 && b>=r-9)ice++;
  }
  if(land<256)return null;
  return {
    dry:T.MathUtils.smoothstep((red-green)/land,4,13),
    pale:T.MathUtils.smoothstep((red+green)/(2*land),163,197),
    snow:T.MathUtils.smoothstep(ice/land,.36,.78),
    mix:0,
  };
}

// Two common cases need no full alpha image. Uniform pages store a single
// byte, two-colour pages keep a one-bit index. Antialiased coastlines use
// 16×16 blocks. Constant blocks only occupy one word in the lookup table.
function blockStart(block) {
  return ((block>>5)*side+(block&31))*64+3;
}

function packedAlpha(rgba,previous) {
  const first=rgba[3];
  let i=7;
  while(i<rgba.length && rgba[i]===first)i+=4;
  if(i>=rgba.length)return first;
  const second=rgba[i];
  while(i<rgba.length && (rgba[i]===first||rgba[i]===second))i+=4;
  if(i>=rgba.length) {
    const bits=previous?.bits??new Uint8Array(side*side/8);
    for(let j=0,k=3;j<bits.length;j++,k+=32) {
      bits[j]=(rgba[k]===first) | ((rgba[k+4]===first)<<1) | ((rgba[k+8]===first)<<2) | ((rgba[k+12]===first)<<3)
             | ((rgba[k+16]===first)<<4) | ((rgba[k+20]===first)<<5) | ((rgba[k+24]===first)<<6) | ((rgba[k+28]===first)<<7);
    }
    return {bits,first,second,byteLength:bits.byteLength};
  }
  const index=previous?.index??new Uint16Array(32*32);
  let dirty=0;
  for(let block=0;block<index.length;block++){
    const start=blockStart(block),value=rgba[start];
    index[block]=value;
    search:for(let y=0;y<16;y++){
      const line=start+y*side*4;
      for(let x=line;x<line+64;x+=4)if(rgba[x]!==value){
        index[block]=256+dirty++;
        break search;
      }
    }
  }
  const data=new Uint8Array(256*dirty);
  for(let block=0;block<index.length;block++)if(index[block]>=256){
    let dest=(index[block]-256)*256;
    const start=blockStart(block);
    for(let y=0;y<16;y++) {
      const line=start+y*side*4;
      for(let x=line;x<line+64;x+=4)data[dest++]=rgba[x];
    }
  }
  return {index,data,byteLength:index.byteLength+data.byteLength};
}

function alphaAt(mask,x,y) {
  if(mask.bits) {
    const i=y*side+x;
    return mask.bits[i>>3]&(1<<(i&7))?mask.first:mask.second;
  }
  const entry=mask.index[(y>>4)*32+(x>>4)];
  return entry<256?entry:mask.data[(entry-256)*256+(y&15)*16+(x&15)];
}
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
function pixel(value) {
  const p=Math.max(0,Math.min(side-1,value-.5)),i=Math.round(p);
  return Math.abs(p-i)<edgeEpsilon?i:p;
}
function pageAlpha(mask,u,v) {
  if(typeof mask==='number')return mask;
  const x=pixel(u),y=pixel(v);
  const left=Math.floor(x),top=Math.floor(y);
  const right=Math.min(side-1,left+1),bottom=Math.min(side-1,top+1);
  return mix(mix(alphaAt(mask,left,top),alphaAt(mask,right,top),x-left),
             mix(alphaAt(mask,left,bottom),alphaAt(mask,right,bottom),x-left),y-top);
}

function maskOf(image,canvas,previous,tones,tile) {
  if(!canvas)return null;
  canvas.clearRect(0,0,side,side);
  canvas.drawImage(image,0,0);
  const rgba=canvas.getImageData(0,0,side,side).data;
  if(tile.n===20)tones[tile.slot]=groundTone(rgba);
  return packedAlpha(rgba,previous);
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
  const masks = Array(40).fill(null), tones=Array(27).fill(null), offsets=new T.Vector3();
  const coverage = globalThis.OffscreenCanvas ? new OffscreenCanvas(side,side).getContext('2d',{willReadFrequently:true}) : null;
  const parts = ['uGeoWhole','uGeoLocal','uGeoBasis','uGeoPhase'].map(k=>(u[k]={value:new T.Vector2()}).value);
  u.uWorldImages = {value:maps};
  u.uPhotoPage = {value:cells};
  u.uLandscape = {value:1};
  const has = globalThis.irtifaHasAsset;
  const survey = tile => has?.(geoKey(tile.key));
  // The catalogue can advertise a survey page whose payload failed.
  // Track the delivered image so the fallback keeps its true colour and mask.
  const sources = new WeakMap();
  const installed = Array(cells.length);
  const source = async (tile,signal) => {
    if (tile.wide) return globalThis.irtifaAtlas({n:1,x:tile.x*5+2,y:tile.y*5+2,wholePage:true},signal);
    const native=survey(tile);
    const key=native?geoKey(tile.key):tileKey(tile.key);
    const bytes=await globalThis.irtifaSurface?.(key,signal);
    if(!bytes)return tile.n===1 ? globalThis.irtifaAtlas?.(tile,signal) ?? null : null;
    const image=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    if(image.width===side && image.height===side){
      // A buffered image can be promoted by another tile object. Keep its
      // exact coordinates and archive name on the decoded image until then.
      sources.set(image,{kind:native?2:0,page:key,label:(native?'survey-':'s2-')+tile.n});
      return image;
    }
    image.close();
    throw new Error('Unexpected survey image size');
  };
  const stream=streamTiles(source, (tile,image)=>{
    const tex = new T.Texture(image);
    tex.colorSpace=T.SRGBColorSpace;
    try {renderer.copyTextureToTexture(tex,maps,null,offsets.set(0,0,tile.slot));}
    finally {tex.dispose();}
    let source=sources.get(image);
    if (!source && !tile.wide) {
      const packed=isBlueMarble(image);
      source=packed ? {kind:1,page:'atlas40/'+atlasCrop(tile).key,label:'bmng'}
        : {kind:0,page:'atlas/'+atlasCrop(tile,15).key+'.webp',label:'legacy-atlas'};
    }
    installed[tile.slot]=source;
    const kind=source?.kind ?? (isBlueMarble(image)?1:0);
    const previous=masks[tile.slot];
    if(tile.n===20)tones[tile.slot]=null;
    const next=kind===2?maskOf(image,coverage,previous,tones,tile):null;
    stats.contactPages+=(next!==null)-(previous!==null);
    stats.waterMaskKiB+=((next?.byteLength||0)-(previous?.byteLength||0))/1024;
    masks[tile.slot]=next;
    cells[tile.slot].set(tile.x,tile.y,0,kind);
  },dt=>{
    for (const c of cells) if(c.x>=0 && c.z<1)c.z=Math.min(1,c.z+dt*1.65);
  },has?t=>t.wide||t.n===1||survey(t)||has(tileKey(t.key)):null);
  const stats=stream.stats;
  stats.imageryMiB=maps.image.depth;
  // Rim texels are now read from the same packed alpha as the interior.
  stats.contactPages=stats.waterRimKiB=stats.waterMaskKiB=0;
  let age=1, lastLon, lastLat, live;
  function update(p,dt) {
    if (live!==globalThis.irtifaWorldLive) { live=globalThis.irtifaWorldLive;stream.plan([]);age=1; }
    geoParts(p,...parts);
    age+=dt;
    // Longitude alone can move by degrees per frame near the poles.
    // Cap cruise planning at 12 Hz, keeping immediate updates for cuts.
    const polar=p.altitudeM>7200 && Math.abs(p.lat)>75;
    const moved=Math.abs(p.lon-lastLon)>.01 || Math.abs(p.lat-lastLat)>.01;
    const jump=polar && moved && (Math.abs(p.lat-lastLat)>.05 ||
      Math.abs(wrap(p.lon-lastLon+180,360)-180)*Math.cos(p.lat*Math.PI/180)>.05);
    if(age>.17 || moved && (!polar || age>=1/12 || jump)){
      const height=p.altitudeM-Math.max(0,(stats.meanHeight||0)-500);
      const east=wrap(p.lon-lastLon+180,360)-180||0,south=lastLat-p.lat||0;
      const list=photoPlan(p,height,east,south,has,high);
      // Measure actual travel per wall second, including accelerated flight.
      // A teleport or a camera cut carries no useful ground velocity.
      const speed=111195*Math.hypot(east*Math.cos(p.lat*Math.PI/180),south)/age;
      const fast=live && has && speed>500 && speed<6500 && age>.004;
      const vx=fast?east/age:0,vy=fast?south/age:0;
      const latency=stats.liveSeconds??1;
      const corridor=fast ? flightCorridor(p,height,vx,vy,latency) : null;
      stream.plan(list,cruiseWindow(p,height,vx,vy,latency,list,corridor));
      stats.corridor=!!corridor;
      lastLon=p.lon;lastLat=p.lat;age=0;
    }
    stream.tick(dt);
    stats.colourSource='overview';
    stats.colourPage=null;
    for(const [n,b] of [[50,31],[20,18],[4,9],[1,0]]){
      const x=wrap(Math.floor((p.lon+180)*n),360*n),y=Math.min(180*n-1,Math.floor((90-p.lat)*n));
      const slot=photoSlot(x,y,b),c=cells[slot];
      if(c.x!==x||c.y!==y||c.z<.5)continue;
      stats.colourSource=installed[slot].label;
      stats.colourPage=installed[slot].page;
      break;
    }
  }
  // Reproduce photoLayer at wheel range. Age, missing neighbours and the
  // preceding level control the full 10.5–21% feather. The outer half
  // texel is a separate, much narrower, linear filtering footprint.
  function neighbour(x,y,n,b,kind) {
    if(y<0||y>=180*n)return -1;
    x=wrap(x,360*n);
    const slot=photoSlot(x,y,b),c=cells[slot];
    return c.x===x&&c.y===y&&c.w===kind&&c.z>0?slot:-1;
  }
  const opacity=slot=>slot<0?0:smooth(cells[slot].z);
  // Bound unknown coverage by both possible inputs instead of calling a
  // legacy RGB estimate, a missing ancestor or a stale modulo slot dry.
  let lower,upper,detail;
  function contact(lon,lat,n,b,parent) {
    const a=wrap((lon+180)*n,360*n),d=(90-lat)*n;
    const x=Math.floor(a),y=Math.floor(d),slot=photoSlot(x,y,b);
    const c=cells[slot];
    if(y<0||y>=180*n||c.x!==x||c.y!==y||c.z<=0)return 0;
    const mask=c.w===2?masks[slot]:null;
    const u=side*(a-x),v=side*(d-y);
    const ex=Math.min(u,side-u),ey=Math.min(v,side-v);
    const width=.105*side*2/(1+parent);
    let support=smooth(c.z);
    let land=mask===null?0:pageAlpha(mask,u,v);
    if(Math.min(ex,ey)<width) {
      const dx=u<side/2?-1:1,dy=v<side/2?-1:1;
      const ew=ex<width?neighbour(x+dx,y,n,b,c.w):-1;
      const ns=ey<width?neighbour(x,y+dy,n,b,c.w):-1;
      const corner=ew>=0&&ns>=0?neighbour(x+dx,y+dy,n,b,c.w):-1;
      const horizontal=ex<width?Math.min(support,opacity(ew)):support;
      const vertical=ey<width?Math.min(support,opacity(ns)):support;
      const diagonal=Math.min(horizontal,vertical,ex<width&&ey<width?opacity(corner):1);
      const tx=smooth(Math.min(1,ex/width)),ty=smooth(Math.min(1,ey/width));
      support=mix(mix(diagonal,vertical,tx),mix(horizontal,support,tx),ty);
      if(mask!==null && support>0) {
        const fx=.5-ex,fy=.5-ey,h=dx<0?side:0,k=dy<0?side:0;
        if(fx>edgeEpsilon&&ew>=0)land=mix(land,pageAlpha(masks[ew],h,v),fx);
        if(fy>edgeEpsilon&&ns>=0) {
          let row=pageAlpha(masks[ns],u,k);
          if(fx>edgeEpsilon&&corner>=0)row=mix(row,pageAlpha(masks[corner],h,k),fx);
          land=mix(land,row,fy);
        }
      }
    }
    if(n>=20&&mask!==null)detail=true;
    lower=mix(lower,land,support);
    upper=mix(upper,mask===null?255:land,support);
    return support;
  }
  function water(point,coastConfidence) {
    const {lon,lat}=point;
    // A real 1/degree survey remains visible through a gap at 4/degree.
    // Like worldPhoto, start both background fades with full support.
    lower=0;upper=255;detail=false;
    contact(lon,lat,1,0,1);
    const base=contact(lon,lat,4,9,1);
    const near=contact(lon,lat,20,18,base);
    if(high)contact(lon,lat,50,31,near);
    // Both day and night draw a vector water polygon after the photos.
    // Overrule dry imagery only when the four wet texels can submerge
    // even the driest possible parent. Unmapped and partial shorelines
    // keep the previous survey or measured sea-level fallback.
    if(detail && upper<80)return true;
    // A wet 4/degree page cannot establish water alone. It must also
    // never suppress stronger evidence from the resident vector tile.
    const ceiling=detail?upper:255;
    if(coastConfidence && ceiling*(1-coastConfidence(point))<80)return true;
    return lower>=80?false:null;
  }
  function infield({lon,lat}) {
    const x=wrap(Math.floor((lon+180)*20),7200),y=Math.floor((90-lat)*20);
    const slot=18+x%3+3*(y%3),c=cells[slot],tone=tones[slot];
    if(!tone||c.x!==x||c.y!==y)return null;
    tone.mix=c.z;
    return tone;
  }
  return {stats,update,water,infield,dispose(){
    stream.dispose();maps.dispose();masks.fill(null);tones.fill(null);
    stats.contactPages=stats.waterRimKiB=stats.waterMaskKiB=0;
  }};
}

// World imagery pages are sampled in the original SF material's physical
// colour space. Each slot has a geographic tag, age and coverage convention.
import * as T from 'three';
import { geoParts } from './precision.js';
import { atlasCrop, isBlueMarble } from './world-atlas.js';
import { planDistant, planTiles, streamTiles } from './surface-stream.js';

const wrap = (x, m) => ((x % m) + m) % m;
const geoKey = key => 's2/' + key + '.webp';
const tileKey = key => 'v1/' + key + '.webp';
const side = 512;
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
        result.push({x,y:j,n,slot:(n===20?18:9)+x%3+3*(j%3),key:n+'/'+x+'/'+j,priority});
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

// The shader's linear footprint crosses pages in the outer half texel.
// Keep the four alpha strips, not four full-resolution 8-bit masks. The
// fine and detail rings together require at most 18 * 2 KiB extra.
function captureRim(rgba,rims,slot) {
  const rim=rims[slot]??=new Uint8Array(4*side);
  for(let i=0;i<side;i++) {
    rim[i]=rgba[4*i*side+3];
    rim[side+i]=rgba[4*(i+1)*side-1];
    rim[2*side+i]=rgba[4*i+3];
    rim[3*side+i]=rgba[4*((side-1)*side+i)+3];
  }
}

function rimAlpha(rim,edge,t) {
  const p=Math.min(side-1,Math.max(0,t-.5));
  const i=Math.floor(p),start=edge*side;
  const a=rim[start+i];
  return a+(rim[start+Math.min(i+1,side-1)]-a)*(p-i);
}

// Match the exact source texel. Averaging a 4x4 block erased narrow
// banks and piers. Read each arriving page once on a CPU canvas and
// retain a boolean for uniform pages or one bit per pixel on coasts.
function maskOf(image,canvas,previous,tones,tile,rims) {
  if(!canvas)return null;
  canvas.clearRect(0,0,side,side);
  canvas.drawImage(image,0,0);
  const rgba=canvas.getImageData(0,0,side,side).data;
  captureRim(rgba,rims,tile.slot);
  if(tile.n===20)tones[tile.slot]=groundTone(rgba);
  const wet=rgba[3]<80;
  let i=7;
  while(i<rgba.length&&(rgba[i]<80)===wet)i+=4;
  if(i>=rgba.length)return wet;
  const bits=previous instanceof Uint8Array?previous:new Uint8Array(side*side/8);
  // Overwrite every byte, including any reused slot's old land pixels.
  for(let j=0,k=3;j<bits.length;j++,k+=32) {
    bits[j]=(rgba[k]<80) | ((rgba[k+4]<80)<<1) | ((rgba[k+8]<80)<<2) | ((rgba[k+12]<80)<<3)
           | ((rgba[k+16]<80)<<4) | ((rgba[k+20]<80)<<5) | ((rgba[k+24]<80)<<6) | ((rgba[k+28]<80)<<7);
  }
  return bits;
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
  const masks = Array(40).fill(null), rims=Array(40).fill(null), tones=Array(27).fill(null), offsets=new T.Vector3();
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
    const priorBytes=rims[tile.slot]?.byteLength||0;
    const next=kind===2&&tile.n>=20?maskOf(image,coverage,previous,tones,tile,rims):null;
    if(next===null)rims[tile.slot]=null;
    stats.waterRimKiB+=((rims[tile.slot]?.byteLength||0)-priorBytes)/1024;
    stats.waterMaskKiB+=((next?.byteLength||0)-(previous?.byteLength||0))/1024;
    masks[tile.slot]=next;
    cells[tile.slot].set(tile.x,tile.y,0,kind);
  },dt=>{
    for (const c of cells) if(c.x>=0 && c.z<1)c.z=Math.min(1,c.z+dt*1.65);
  },has?t=>t.wide||t.n===1||survey(t)||has(tileKey(t.key)):null);
  const stats=stream.stats;
  stats.imageryMiB=maps.image.depth;
  stats.waterRimKiB=stats.waterMaskKiB=0;
  let age=1, lastLon, lastLat, live;
  function update(p,dt) {
    if (live!==globalThis.irtifaWorldLive) { live=globalThis.irtifaWorldLive;stream.plan([]);age=1; }
    geoParts(p,...parts);
    age+=dt;
    if(age>.17 || Math.abs(p.lon-lastLon)>.01 || Math.abs(p.lat-lastLat)>.01){
      const height=p.altitudeM-Math.max(0,(stats.meanHeight||0)-500);
      const east=wrap(p.lon-lastLon+180,360)-180||0,south=lastLat-p.lat||0;
      const list=photoPlan(p,height,east,south,has,high);
      // Measure actual travel per wall second, including accelerated flight.
      // A teleport or a camera cut carries no useful ground velocity.
      const speed=111195*Math.hypot(east*Math.cos(p.lat*Math.PI/180),south)/age;
      const fast=live && has && speed>500 && speed<6500 && age>.004;
      const corridor=fast ? flightCorridor(p,height,east/age,south/age,stats.liveSeconds??1) : null;
      stream.plan(list,corridor);
      stats.corridor=!!corridor;
      lastLon=p.lon;lastLat=p.lat;age=0;
    }
    stream.tick(dt);
    stats.colourSource='overview';
    stats.colourPage=null;
    for(const [n,b] of [[50,31],[20,18],[4,9],[1,0]]){
      const x=wrap(Math.floor((p.lon+180)*n),360*n),y=Math.min(180*n-1,Math.floor((90-p.lat)*n));
      const slot=b+x%3+3*(y%3),c=cells[slot];
      if(c.x!==x||c.y!==y||c.z<.5)continue;
      stats.colourSource=installed[slot].label;
      stats.colourPage=installed[slot].page;
      break;
    }
  }
  // Match photoLayer's two horizontal blends followed by the vertical
  // blend. A stale modulo slot, legacy image or polar neighbour has no
  // authority. The ordinary interior query still reads just one bit.
  function adjacentRim(x,y,n,b) {
    if(y<0||y>=180*n)return null;
    x=wrap(x,360*n);
    const slot=b+x%3+3*(y%3),c=cells[slot];
    return c.x===x&&c.y===y&&c.w===2&&c.z>.8?rims[slot]:null;
  }
  function covered(lon,lat,n,b) {
    const a=wrap((lon+180)*n,360*n),d=(90-lat)*n;
    const x=Math.floor(a),y=Math.floor(d),slot=b+x%3+3*(y%3);
    const mask=masks[slot],c=cells[slot];
    if(mask===null||c.x!==x||c.y!==y||c.z<=.8)return null;
    const u=side*(a-x),v=side*(d-y);
    const tx=.5-Math.min(u,side-u),ty=.5-Math.min(v,side-v);
    // Avoid a false tap from the lon/lat round trip at a texel centre.
    if(tx>edgeEpsilon||ty>edgeEpsilon) {
      const dx=u<side/2?-1:1,dy=v<side/2?-1:1;
      // Left, right, top and bottom strips. XOR 1 selects the opposite side.
      const h=dx<0?0:1,k=dy<0?2:3;
      const eastWest=tx>edgeEpsilon&&adjacentRim(x+dx,y,n,b);
      const northSouth=ty>edgeEpsilon&&adjacentRim(x,y+dy,n,b);
      const corner=eastWest&&northSouth&&adjacentRim(x+dx,y+dy,n,b);
      // surveyJoin suppresses a whole fine sample at an incomplete
      // seam, including a missing diagonal with both sides present.
      // Let water() try its parent instead of inventing a partial row.
      if((tx>edgeEpsilon&&!eastWest)||(ty>edgeEpsilon&&!northSouth)||
         (eastWest&&northSouth&&!corner))return null;
      let land=eastWest?rimAlpha(rims[slot],h,v):rimAlpha(rims[slot],k,u);
      if(eastWest)land+=(rimAlpha(eastWest,h^1,v)-land)*tx;
      if(northSouth) {
        let row=rimAlpha(northSouth,k^1,u);
        if(corner)row+=(rimAlpha(corner,h^1,dy<0?side:0)-row)*tx;
        land+=(row-land)*ty;
      }
      return land<80;
    }
    if(typeof mask==='boolean')return mask;
    const i=Math.floor(v)*side+Math.floor(u);
    return (mask[i>>3]&(1<<(i&7)))!==0;
  }
  function water({lon,lat}) {
    // A uniform dry page is authoritative over a coarser wet page.
    return covered(lon,lat,50,31)??covered(lon,lat,20,18);
  }
  function infield({lon,lat}) {
    const x=wrap(Math.floor((lon+180)*20),7200),y=Math.floor((90-lat)*20);
    const slot=18+x%3+3*(y%3),c=cells[slot],tone=tones[slot];
    if(!tone||c.x!==x||c.y!==y)return null;
    tone.mix=c.z;
    return tone;
  }
  return {stats,update,water,infield,dispose(){stream.dispose();maps.dispose();masks.fill(null);rims.fill(null);tones.fill(null);stats.waterRimKiB=stats.waterMaskKiB=0;}};
}

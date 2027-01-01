// One fixed-width window of street, water and land-use coverage. Web Mercator
// indices live in doubles on the CPU. The shader sees only local offsets.
import * as T from 'three';
import {coastSide,lakeLevel} from './coast-field.js';
import {beachAt,wetAt,pierAt,pierSlot} from './coast-contact.js';
import {cityProfile} from './city-profile.js';
import {streamTiles} from './surface-stream.js';

const n=16384,maxLead=.94,trail=.25;
const mod=(a,b)=>((a%b)+b)%b;

// A slow or evicted neighbour is not a gap in the survey. Only a packaged
// district with no live source can tell the worker which sides end here.
function openSides({x,y,key}) {
  const has=globalThis.irtifaHasAsset;
  if(globalThis.irtifaWorldLive || !has?.('osm/'+key))return;
  const gap=(i,j)=>has('osm/'+mod(i,n)+'-'+j)===false;
  const west=gap(x-1,y),east=gap(x+1,y),north=gap(x,y-1),south=gap(x,y+1);
  if(west||east||north||south)return {west,east,north,south};
}

const gridX=p=>(180+p.lon)*n/360;
function gridY(p) {
  const a=Math.max(-85,Math.min(85,p.lat))*Math.PI/180;
  return (1-Math.asinh(Math.tan(a))/Math.PI)*n/2;
}
// Bias a 5x5 window by at most one tile in the direction of flight.
// Preserve the full 3x3 safety neighbourhood at the aircraft. The reduced
// 3x3 path and the polar fallback retain their symmetric coverage.
export function coverLead(heading,side) {
  if(side<5||!Number.isFinite(heading))return [0,0];
  const yaw=heading*Math.PI/180;
  return [maxLead*Math.sin(yaw),-maxLead*Math.cos(yaw)];
}
// Follow displacement, not the instantaneous direction of a taxi turn or
// the orbit camera. A point trailing by at most a quarter of a survey cell
// keeps the forward bias in metres and reaches full lead on a straight leg.
// The heading remains available to prioritise requests within this window.
export function coverTrack(side) {
  let x,y,east=0,south=0;
  return (u,v,active=true,out=[])=>{
    if(side<5||!active||!Number.isFinite(u+v)) {
      x=y=undefined;east=south=0;
      out[0]=out[1]=0;
      return out;
    }
    let distance=0;
    if(x!==undefined) {
      const dx=u-x-n*Math.round((u-x)/n),dy=v-y;
      if(dx*dx+dy*dy>4) {
        // A new start, not a velocity sample from the old chart.
        east=south=0;
      } else {
        east+=dx;south+=dy;
        distance=Math.hypot(east,south);
        if(distance>trail) { east*=trail/distance;south*=trail/distance; }
      }
    }
    x=u;y=v;
    // Keep the survey centre still during short turns, including directly
    // over a cell edge. Blend back to normal lead before reaching the
    // trailing distance. The actual geographic anchor never moves.
    const ahead=Math.max(0,Math.min(1,(distance-.04)/.11));
    const bias=(1+maxLead/trail)*ahead-1;
    out[0]=bias*east||0;
    out[1]=bias*south||0;
    return out;
  };
}
export function coverPlan(p,side,active=true,shift=0,lead=[0,0]) {
  if (!active || Math.abs(p.lat)>84.95) return [];
  const x=gridX(p),y=gridY(p),az=(p.headingDeg||0)*Math.PI/180;
  const r=(side-1)/2;
  const cx=Math.floor(x+lead[0]),cy=Math.max(r,Math.min(n-1-r,Math.floor(y+lead[1])));
  const list=[];
  for(let j=-r;j<=r;j++) for(let i=-r;i<=r;i++) {
    const a=cx+i,b=cy+j;
    const dx=a+.5-x,dy=b+.5-y;
    const along=dx*Math.sin(az)-dy*Math.cos(az);
    const center=a===Math.floor(x)&&b===Math.floor(y);
    const score=center ? 0 : 4+Math.hypot(dx,dy)-along*.48;
    const tx=mod(a,n);
    list.push({x:tx,y:b,key:tx+'-'+b,n:14,score,slot:mod(a+shift,side)+side*mod(b,side)});
  }
  return list.sort((a,b)=>a.score-b.score);
}

export function coverLayer(renderer,shared,game=null,ctx=null) {
  const compact=renderer.capabilities.maxTextureSize<8192 || matchMedia('(pointer:coarse)').matches;
  const side=compact?3:5,size=compact?512:768;
  // Store marine polygon coverage in the unused fourth component of each slot.
  const cells=Array.from({length:25},()=>new T.Vector4(-1,-1,0,0));
  const ages=new Float32Array(side*side);
  const beaches=Array(side*side).fill(null),waters=Array(side*side).fill(null);
  const piers=Array(side*side).fill(null);
  // High above every lake until its own level is known.
  const lakes=Array(side*side).fill(null),levels=new Float32Array(25).fill(1e5);
  shared.uLakeLevel={value:levels};
  const maps=new T.DataArrayTexture(null,size,size,side**2);
  maps.colorSpace=T.SRGBColorSpace;
  maps.magFilter=maps.minFilter=T.LinearFilter;
  maps.source.dataReady=false;
  maps.needsUpdate=true;
  renderer.initTexture(maps);
  // Replace the open-water pixel only when the first coastal page arrives.
  // A single RG8 atlas reuses the existing SF depth sampler and its lifetime.
  const shelfOffset=new T.Vector3();
  function shelf(slot,field) {
    const dim=coastSide*side;
    if(!field || field.length!==2*coastSide*coastSide)return false;
    // Publish only initialized tiles. A failed secondary upload must
    // not discard the primary terrain, city or aeroway for this slot.
    const old=shared.uDepthTex.value;
    let atlas=old,src;
    try {
      if(old.image.width!==dim) {
        atlas=new T.DataTexture(null,dim,dim,T.RGFormat);
        atlas.magFilter=atlas.minFilter=T.LinearFilter;
        atlas.source.dataReady=false;
        atlas.needsUpdate=true;
        renderer.initTexture(atlas);
      }
      src=new T.DataTexture(field,coastSide,coastSide,T.RGFormat);
      shelfOffset.set((slot%side)*coastSide,Math.floor(slot/side)*coastSide,0);
      renderer.copyTextureToTexture(src,atlas,null,shelfOffset);
      if(old!==atlas) {
        shared.uDepthTex.value=atlas;
        old.dispose();
      }
      return true;
    } catch {
      if(old!==atlas)atlas.dispose();
      return false;
    } finally { src?.dispose(); }
  }
  const anchor=new T.Vector4();
  shared.uCoverMap={value:maps};
  shared.uCoverSlots={value:cells};
  shared.uCoverLead={value:new T.Vector2()};
  shared.uCoverAnchor={value:anchor};
  shared.uCoverSide={value:side};
  shared.uSlotShift={value:0};
  let worker,night=false,serial=0,broken=false;
  let profile=cityProfile(ctx?.quality);
  const waiting=new Map();
  async function request(t,signal) {
    const bytes=await globalThis.irtifaVector?.(t.key,signal);
    if (signal.aborted) return null;
    if (!bytes && (globalThis.irtifaStage || !globalThis.irtifaWorldLive || navigator.onLine===false)) return Promise.resolve(null);
    if (!globalThis.OffscreenCanvas) return null;
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*(t.y+.5)/n)))*180/Math.PI;
    return submit({bytes,night,size,cityProfile:profile,airport:!!game?.nearAirport,city:!!game?.onCity,bridges:!!game?.onBridges,
      x:t.x,y:t.y,z:14,lat,openEdges:game?.onCity && openSides(t)},signal);
  }
  function submit(job,signal) {
    if (signal.aborted || broken || !globalThis.Worker) return Promise.resolve(null);
    if (!worker) {
      const code=globalThis.irtifaCoverCode;
      const url=code ? URL.createObjectURL(new Blob([code],{type:'text/javascript'})) : globalThis.irtifaWorkerURL || '/.cache/vector/worker.js';
      worker=new Worker(url);
      if (code) URL.revokeObjectURL(url);
      worker.onmessage=({data:{id,rgba,counts,coast,beach,wet,pier,city,airport,bridges,height,failed}})=>{
        const done=waiting.get(id);
        if (!done) return;
        if (height) { done(height); return; }
        const pixels=rgba?.byteLength===size*size*4 ? new Uint8Array(rgba) : null;
        done(failed ? false : pixels ? {pixels,counts,coast,beach,wet,pier,city,airport,bridges,
          close(){this.pixels=this.coast=this.beach=this.wet=this.pier=null;}} : null);
      };
      worker.onerror=()=>{
        broken=true;
        for (const done of waiting.values()) done(null);
      };
    }
    return new Promise((resolve,reject)=>{
      const id=++serial;
      const cancel=()=>{worker?.postMessage({id,cancel:true});done(null);};
      function done(value) { signal.removeEventListener('abort',cancel);waiting.delete(id);if(value===false)reject(Error('Surface unavailable'));else resolve(value); }
      signal.addEventListener('abort',cancel,{once:true});
      waiting.set(id,done);
      try { worker.postMessage({id,...job},job.bytes?[job.bytes]:[]); }
      catch { done(false); }
    });
  }
  const offset=new T.Vector3(), features=new Map();
  const stream=streamTiles(async(t,signal)=>request(t,signal),(t,image)=>{
    const src=new T.DataTexture(image.pixels,size,size,T.RGBAFormat);
    src.flipY=false;
    renderer.copyTextureToTexture(src,maps,null,offset.set(0,0,t.slot));
    src.dispose();
    const relief=shelf(t.slot,image.coast);
    waters[t.slot]=image.wet;
    piers[t.slot]=image.pier;
    beaches[t.slot]=relief && image.beach ? {mask:image.beach,coast:image.coast} : null;
    if(image.coast && !relief && image.counts && !image.counts.lake)image.counts.coastFailed=true;
    // -1: inland with a lake. Every other rule sees no sea in the tile.
    const coast=relief ? image.counts?.lake ? -1 : 2 : image.counts?.shore||0;
    cells[t.slot].set(t.x,t.y,0,coast+(night&&image.pier?pierSlot:0));
    ages[t.slot]=0;
    lakes[t.slot]=coast===-1 ? image.coast : null;
    levels[t.slot]=1e5;
    if(coast===-1)fresh=t.slot;
    features.set(t.slot,image.counts);
    game?.onBridges?.(t,image.bridges);
    game?.onCity?.(t,image.city,image.airport);
  },dt=>{
    // Ease an arriving slot once per frame instead of once per fragment
    // for each of the up to four entries participating in the join.
    for(let i=0;i<ages.length;i++) {
      const cell=cells[i];
      if(cell.x<0 || cell.z>=1)continue;
      ages[i]=Math.min(1,ages[i]+dt*1.7);
      cell.z=T.MathUtils.smoothstep(ages[i],0,1);
    }
  }, globalThis.irtifaHasAsset ? t=>globalThis.irtifaHasAsset('osm/'+t.key) : null);
  const track=coverTrack(side),lead=[0,0];
  let age=1,lastX,lastY,online,previous,shift=0;
  // One tile in a tenth of a second, a new one at once. Its heights may
  // arrive after it, or improve.
  let turn=0,wait=0,fresh=-1;
  function levelLakes(dt) {
    wait-=dt;
    if(!game?.ground || (fresh<0 && wait>0))return;
    wait=.1;
    turn=fresh<0 ? (turn+1)%(side*side) : fresh;
    fresh=-1;
    const field=lakes[turn],cell=cells[turn];
    if(!field||cell.x<0)return;
    const level=lakeLevel(field,(u,v)=>game.ground({lon:(cell.x+u)*360/n-180,
      lat:Math.atan(Math.sinh(Math.PI*(1-2*(cell.y+v)/n)))*180/Math.PI}));
    levels[turn]=level??1e5;
  }
  function opacity(x,y) {
    const c=cells[mod(x+shift,side)+side*mod(y,side)];
    return c.x===mod(x,n) && c.y===y ? c.z : 0;
  }
  function contact(point,target){
    const marine=target==='water',pier=target==='pier';
    if(Math.abs(point.lat)>=84.95 || shared.uLandscape.value<=.5)return marine?0:false;
    const u=gridX(point),v=gridY(point),y=Math.floor(v);
    // Use the same side of the date line as the cover origin, including
    // the instant before a crossing when the contact is across the seam.
    const x=Math.floor(u)+n*Math.round((anchor.x-u)/n);
    const slot=mod(x+shift,side)+side*mod(y,side);
    const a=u-Math.floor(u),b=v-y,here=opacity(x,y);
    const strand=beaches[slot];
    if(pier) {
      if(here<.5 || !piers[slot])return false;
    } else if(marine) {
      if(here<=0 || !wetAt(waters[slot],size,a,b))return 0;
    } else if(here<.9 || !strand)return false;
    // Match the shader's surveyJoin fade at a missing neighbour. A
    // single resident page cannot cover a whole beach at a cold start.
    const i=a<.5 ? -1 : 1,j=b<.5 ? -1 : 1;
    const dx=T.MathUtils.smoothstep(Math.min(a,1-a),0,.43);
    const dy=T.MathUtils.smoothstep(Math.min(b,1-b),0,.43);
    const westEast=Math.min(here,opacity(x+i,y));
    const northSouth=Math.min(here,opacity(x,y+j));
    const corner=Math.min(westEast,northSouth,opacity(x+i,y+j));
    const mix=T.MathUtils.lerp;
    const coverage=mix(mix(corner,northSouth,dx),mix(westEast,here,dx),dy);
    if(marine||pier) {
      const du=x+a-anchor.x-anchor.z,dv=v-anchor.y-anchor.w;
      const lead=shared.uCoverLead.value,outer=.5*side-.29;
      const radius=Math.hypot(du-lead.x,dv-lead.y);
      const range=Math.hypot(du,dv)*(40030228.88/n)*Math.cos(point.lat*Math.PI/180);
      const support=coverage*(1-T.MathUtils.smoothstep(radius,outer-.73,outer+.26))
        *(1-T.MathUtils.smoothstep(range,3300,6600));
      return pier ? support*pierAt(piers[slot],size,a,b,night)>=.5 : support;
    }
    return beachAt(strand.mask,size,a,b,strand.coast,coverage,here,true);
  }
  const beach=point=>contact(point,'beach'),coastConfidence=point=>contact(point,'water');
  const pier=point=>contact(point,'pier');
  return {beach,coastConfidence,pier,update(point,dt,origin,stats){
    const u=gridX(origin),v=gridY(origin);
    if (previous!==undefined) shift=mod(shift+n*Math.round((previous-u)/n),side);
    previous=u;
    shared.uSlotShift.value=shift;
    anchor.set(Math.floor(u),Math.floor(v),u-Math.floor(u),v-Math.floor(v));
    const dark=!!shared.uNight?.value;
    const next=cityProfile(ctx?.quality);
    if(profile!==next||night!==dark){
      // Keep the current surface visible while replacement plans arrive.
      // A colour-space change also needs to hide the previous pixels.
      stream.reset();
      profile=next;
      age=1;
    }
    if(night!==dark){
      // Reuse the same bounded texture array. Day colours must never be
      // interpreted as light intensities, including during a fast toggle.
      for(const c of cells)c.set(-1,-1,0,0);
      beaches.fill(null);waters.fill(null);piers.fill(null);lakes.fill(null);
      features.clear();
      night=dark;
    }
    const live=!!globalThis.irtifaWorldLive;
    const agl=point.altitudeM-(stats.meanHeight||0);
    const allowed=shared.uLandscape.value>.5 && agl<4750 && Math.abs(point.lat)<84.95;
    if(origin===point)track(u,v,allowed,lead);
    else track(gridX(point),gridY(point),allowed,lead);
    const col=allowed ? anchor.x : -1,row=allowed ? anchor.y : -1;
    age+=dt;
    if (live!==online) { stream.plan([]);online=live;age=1; }
    if(lastX!==col || lastY!==row || age>=.3) {
      // Uniforms, bridge culling and the request queue see the same change.
      shared.uCoverLead.value.set(lead[0],lead[1]);
      stream.plan(coverPlan(point,side,allowed,shift,lead));
      lastX=col;lastY=row;age=0;
    }
    stream.tick(dt);
    levelLakes(dt);
    stats.cover=stream.stats.loaded===14;
    stats.coverTiles=stream.stats.neighbours;
    stats.coverRequests=stream.stats.pending;
    stats.features=stats.cover ? features.get(mod(anchor.x+shift,side)+side*mod(anchor.y,side)) : null;
  },decodeHeight:(bytes,signal)=>submit({bytes,height:true},signal),dispose(){
    broken=true;
    beaches.fill(null);waters.fill(null);piers.fill(null);lakes.fill(null);
    stream.dispose();
    for (const done of waiting.values()) done(null);
    worker?.terminate();maps.dispose();
  }};
}

export const coverShader = `
uniform highp sampler2DArray uCoverMap;
uniform vec4 uCoverSlots[25];
uniform vec4 uCoverAnchor;
uniform int uCoverSide;
uniform float uSlotShift;
uniform vec2 uCoverLead;
// Approach the lesser age along a shared side and the least of all
// four ages at a corner. The same weights must meet across the seam
// even when a diagonal is missing or one of the pages is still loading.
float surveyJoin(float here,float sideX,float sideY,float diagonal,vec2 inward) {
  float x=min(here,sideX),y=min(here,sideY);
  float corner=min(min(x,y),diagonal);
  return mix(mix(corner,y,inward.x),mix(x,here,inward.x),inward.y);
}
float coverOpacity(vec2 index) {
  float side=float(uCoverSide);
  vec4 info=uCoverSlots[int(mod(index.x+uSlotShift,side))+uCoverSide*int(mod(index.y,side))];
  return all(equal(info.xy,vec2(mod(index.x,16384.),index.y))) ? info.z : 0.;
}
vec4 vectorSample(vec2 uv,float dist,out float coverage,out vec3 tap) {
  tap=vec3(0.);
  coverage=0.;
  if (dist>=6800. || uGeoBasis.x<.087) return vec4(0.);
  vec2 d=uv-uGeoLocal;
  float rad=d.y*.01745329252;
  float t=uGeoBasis.y/uGeoBasis.x;
  // Third-order Mercator expansion about the local latitude. A single
  // precision log(tan()) at planetary coordinates moves several pixels.
  vec2 rel=uCoverAnchor.zw+vec2(d.x,d.y*(1.-.5*t*rad+(1.+2.*t*t)*rad*rad/6.)/uGeoBasis.x)*(16384./360.);
  vec2 idx=uCoverAnchor.xy+floor(rel);
  float s=float(uCoverSide);
  float opacity=coverOpacity(idx);
  if (opacity<.001) return vec4(0.);
  int k=int(mod(idx.x+uSlotShift,s))+uCoverSide*int(mod(idx.y,s));
  vec2 pos=fract(rel);
  vec2 inward=min(pos,1.-pos);
  if (min(inward.x,inward.y)<.43) {
    vec2 dir=sign(pos-.5);
    float x=inward.x<.43 ? coverOpacity(idx+vec2(dir.x,0.)) : 1.;
    float y=inward.y<.43 ? coverOpacity(idx+vec2(0.,dir.y)) : 1.;
    float diagonal=1.;
    if(max(inward.x,inward.y)<.43 && min(x,y)>0.)diagonal=coverOpacity(idx+dir);
    if(min(min(x,y),diagonal)<opacity)
      opacity=surveyJoin(opacity,x,y,diagonal,smoothstep(vec2(0.),vec2(.43),inward));
  }
  // A texel from the MVT buffer on all four sides continues roads and
  // waterways through a boundary without bleeding into another slot.
  vec2 size=vec2(textureSize(uCoverMap,0).xy);
  vec2 st=(1.+pos*(size-2.))/size;
  tap=vec3(st*size-.5,float(k));
  vec4 layer=textureLod(uCoverMap,vec3(st,float(k)),0.);
  // Keep the forward neighbourhood readable through the middle distance.
  // Incoming rows already have neighbour feathering. Only fade in the
  // outer part of the window, with no second distance cut in the land shader.
  vec2 edge=abs(rel-uCoverAnchor.zw-uCoverLead);
  float radius=length(edge);
  float outer=.5*s-.29;
  float fade=1.-smoothstep(outer-.73,outer+.26,radius);
  coverage=opacity*fade*(1.-smoothstep(3300.,6600.,dist));
  return layer;
}
vec4 vectorSample(vec2 uv,float dist,out float coverage) {
  vec3 unused;
  return vectorSample(uv,dist,coverage,unused);
}
vec4 vectorDetail(vec2 uv,float dist) {
  float coverage;
  vec4 layer=vectorSample(uv,dist,coverage);
  layer.a*=coverage;
  return layer;
}
`;

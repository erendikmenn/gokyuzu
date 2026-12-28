import { geoParts } from './precision.js';
import * as T from 'three';
import { assetImage } from '../../core/assets.js';
import { createTerrainShared } from '../../world-sf/terrain-material.js';
import { seaColours } from '../../world-sf/sea.js';
import { setAnchor } from '../../world-sf/terrain-far.js';
import { createLagoon } from '../../world-sf/lagoon.js';
import { coverLayer } from './cover.js';
import { relief } from './relief.js';
import { summitLayer } from './summit-layer.js';
import { surveyAt, cityBasis, paris } from './surveys.js';
import { createFlightGrid } from './terrain-grid.js';
import { createSurveyImagery } from './survey-imagery.js';
import { flightMaterial } from './survey-material.js';

const { smoothstep, lerp } = T.MathUtils;
function pixel(r,g,b) {
  const t = new T.DataTexture(new Uint8Array([r,g,b,255]),1,1,T.RGBAFormat);
  t.needsUpdate=true;
  return t;
}

// Latitude is a visual fallback for missionless flight. A weather or mission
// override wins. The climate value only changes gradually while travelling.
export function snowHeight(lat) {
  const a=Math.abs(lat);
  return 5060-2090*smoothstep(a,21,47)-2430*smoothstep(a,46,75);
}

export function createSurveyTerrain(ctx, parent, uploads) {
  const { renderer, quality } = ctx;
  const u=createTerrainShared({depthTex:pixel(159,255,0),waveTex:pixel(128,128,0),
    detailTex:pixel(128,128,128),rootMinX:0,rootMinZ:0});
  u.uNight={value:ctx.nightK>.5?1:0};
  u.uCityBasis={value:new T.Vector4()};
  u.uSnowLine={value:3000};
  u.uSurfaceFade={value:0};
  u.uWorldAnchor={value:new T.Vector4()};
  u.uSfAnchor={value:new T.Vector2()};
  u.uTile={value:new T.Vector4(27,10,0,0)};
  u.uSunVisOn.value=1;
  let closed=false, previousSea, pending;
  // The base globe can be invisible for the first hundred kilometres.
  // Decode and upload its overview while the native region loads so the
  // first visible frame never performs a synchronous full-image decode.
  const earth = new T.TextureLoader().load(globalThis.irtifaEarth || '/js/dunya-2712-v1/earth.webp',
    texture=>{
      const ready=async()=>{
        try {await texture.image?.decode?.();} catch { /* the loader already completed */ }
        if(closed)return;
        const t=performance.now();
        renderer.initTexture(texture);
        images.stats.overviewMs=Math.round(performance.now()-t);
      };
      ready().catch(()=>{if(!closed)images.stats.overviewRetry=true;});
    });
  earth.colorSpace=T.SRGBColorSpace;
  earth.wrapS=T.RepeatWrapping;
  u.uEarth={value:earth};
  const inset=createLagoon(u,globalThis.irtifaInset,renderer,surveyAt);
  const images=createSurveyImagery(renderer,u,quality);
  const cover=coverLayer(renderer,u,uploads,ctx);
  const heights=relief(uploads.heightRenderer,u,cover.decodeHeight);
  const peaks=summitLayer(uploads.heightRenderer,u);
  u.uPeakArea.value.w=0;
  const grid=createFlightGrid();
  const mat=flightMaterial(ctx,u);
  const mesh=new T.Mesh(grid.geometry,mat);
  mesh.name='survey-terrain';
  mesh.frustumCulled=false;
  mesh.receiveShadow=true;
  mesh.renderOrder=-2000;
  parent.add(mesh);
  const stats=images.stats;
  stats.terrainMaterial='sf-terrain';
  const abort=new AbortController();
  function texture(key,file) {
    if(!globalThis.Image)return;
    return assetImage('assets/sf/terrain/'+file,{signal:abort.signal}).then(img=>{
      if(closed)return;
      const next=new T.Texture(img);
      next.wrapS=next.wrapT=T.RepeatWrapping;
      next.colorSpace=T.NoColorSpace;
      next.minFilter=T.LinearMipmapLinearFilter;
      next.anisotropy=Math.min(quality?.anisotropy??4,renderer.capabilities.getMaxAnisotropy?.()??1);
      next.needsUpdate=true;
      renderer.initTexture(next);
      u[key].value.dispose();
      u[key].value=next;
    }).catch(()=>{if(!closed)stats.textureMisses=(stats.textureMisses||0)+1;});
  }
  function warm() {
    if(closed || pending)return;
    stats.warming=true;
    const started=performance.now();
    pending=Promise.all([texture('uDetailTex','detail.png'),texture('uWaveTex','waves.png'),
      ctx.precompile?.(mesh,true)]).then(()=>{
        if(closed)return;
        stats.warming=false;
        stats.warmMs=Math.round(performance.now()-started);
      }).catch(()=>{stats.warming=false;});
  }
  function updateHeights(p,dt) {
    heights.update(p,dt);
    u.uHeadroom.value=10000;
    stats.globalRelief=heights.stats.globalRelief;
    stats.meanHeight=heights.stats.meanHeight;
    stats.heightSource=heights.stats.heightSource;
    stats.dem=heights.stats.loaded ? heights.stats.center : null;
  }
  // Keep all native scenery and the sky frame intact while preparing only
  // the hidden survey arrays. Daytime regional cover already updates photos.
  function prepareOutside(p,dt,withCover) {
    if(!pending)warm();
    updateHeights(p,dt);
    if(!withCover||u.uNight.value)images.update(p,dt);
  }
  function update(p,dt,field) {
    if (!pending)warm();
    mesh.position.set(p.x,0,p.z);
    u.uWorldAnchor.value.set(p.x,p.z,p.lon,p.lat);
    setAnchor(u.uSfAnchor.value,p.x,p.z);
    const airfield=u.uAirfield.value;
    if(field)airfield.copy(field);
    else airfield.w=0;
    u.uTime.value+=dt;
    u.uSnowLine.value=ctx.air?.snowLine ?? snowHeight(p.lat);
    // Stay in the native Pacific palette round the Bay, and the regional
    // Turkish palette offshore. Interpolate away from both at long range.
    if(!previousSea||Math.abs(previousSea.lon-p.lon)+Math.abs(previousSea.lat-p.lat)>.014){
      const bay=seaColours('sf'), med=seaColours('tr',Math.max(0,41.02-p.lat)*111195,(p.lon-28.97)*84100);
      const mix=1-smoothstep(Math.hypot((p.lon-30)*.76,p.lat-39),9,17);
      for(const key of ['deep','ocean','shallow']){
        const values=bay[key].map((v,i)=>lerp(v,med[key][i],mix));
        u['uWater'+key[0].toUpperCase()+key.slice(1)].value.setRGB(...values);
      }
      previousSea={lat:p.lat,lon:p.lon};
    }
    updateHeights(p,dt);
    peaks.update(p,dt,stats);
    grid.update(p,p.altitudeM-(stats.meanHeight||0),ctx.quality);
    stats.gridTiles=grid.geometry.instanceCount;
    updatePhotos(p,dt);
    cover.update(p,dt,p,stats);
  }
  function updatePhotos(p,dt) {
    images.update(p,dt);
    inset.update(p,dt);
    const site=u.uLagoonOrigin.value;
    if(site.x===-5) {
      const k=111319.49/paris.span;
      u.uCityBasis.value.set(paris.lon+180-Math.floor(p.lon+180),90-paris.lat-Math.floor(90-p.lat),
        Math.cos(paris.lat*Math.PI/180)*k,k);
    }
    if(site.x===-4)cityBasis(site.y,p,u.uCityBasis.value);
    stats.survey=inset.loaded;
  }
  function updateCover(p,dt,height) {
    if(!pending)warm();
    stats.meanHeight=height;
    if(!u.uNight.value)updatePhotos(p,dt);
    else geoParts(p,u.uGeoWhole.value,u.uGeoLocal.value,u.uGeoBasis.value,u.uGeoPhase.value);
    cover.update(p,dt,p,stats);
  }
  return {mesh,stats,update,updateCover,prepareOutside,warm,water:images.water,dispose(){
    closed=true;
    abort.abort();
    peaks.dispose();heights.dispose();cover.dispose();inset.dispose();images.dispose();
    for(const k of ['uWaveTex','uDetailTex','uDepthTex','uEarth'])u[k].value.dispose();
    parent.remove(mesh);
    grid.geometry.dispose();
    mat.dispose();
  }};
}

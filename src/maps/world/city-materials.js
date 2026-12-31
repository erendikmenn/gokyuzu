import { cityPrograms } from './city-programs.js';
import { twilightSun, twilightSky } from './twilight.js';
import { cityPreview } from './city-preview.js';
import { applyCityDaylight } from './city-daylight.js';
import { fillRegion,spareLayers } from './city-regional.js';
import { regionAt } from './city-regions.js';
import { textureEncoder } from '../../core/gpu-bc.js';
import { isNetworkError,retryDelay } from '../../core/assets.js';
import { createCityMaterial, cityMaterialLayers } from '../../world-sf/city_material.js';

const full='assets/sf/city/atlas/', small='assets/sf/city/packs/atlas_256/', tiny='assets/sf/city/packs/atlas_128/';
function release(atlas) {
  if(!atlas)return;
  atlas.released=true;
  for(const t of atlas.textures)t.dispose();
  for(const m of [atlas.material,atlas.materialFar,atlas.materialFarBatch])m.dispose();
}

// The world and a native region can be resident at the same time. Do not
// mutate cityMaterialState or share ownership of the native scene's textures.
export function cityMaterials(ctx,night,stats,holder) {
  const {renderer,quality,loader}=ctx;
  // ctx.daylight selects the cinema grade. Classic day uses the same sky.
  const day=!night&&!ctx.nightK&&!ctx.night&&!renderer?.isWebGPURenderer;
  // The full atlas may finish decoding after the loading screen is gone.
  // Pace those uploads, including on first departure from a native region.
  const state={nightWin:night,litSpread:true,winGain:1.38,streetBounce:night,
    gentleUpload:()=>!!ctx.playable,spare:spareLayers};
  let atlas,preview,retired,pending,programs,layout,early,closed=false,packed=false;
  const unavailable=new Set();
  let retryAt=0,failures=0;
  // The country whose set belongs in the spare layers, and since when.
  // Someone circling over a border must not exchange it on every lap.
  let region,regionSince=-Infinity,regionBusy,regionRetry=0,regionFailures=0;
  let blockEncoder=null;
  const dusk=twilightSun(ctx);
  function lighting(next) {
    next.uniforms.uCityNight.value=night ? (dusk?.value.w??1) : 0;
    for(const m of [next.material,next.materialFar]) {
      if(ctx.daylight) {
        m.color.setRGB(.83,.9,1.02);
        m.envMapIntensity=.88;
      }
      if(day)applyCityDaylight(m);
      if(dusk)applyTwilightFill(m,dusk);
    }
    return next;
  }
  function select(near) {
    if(closed)return;
    // After an upgrade, the last rendered mesh can still refer to the
    // small atlas while paused. Retire it at the next scene update.
    if(retired){release(retired);retired=null;}
    const active=atlas||(preview??=lighting(cityPreview(state,packed)));
    return near?active.material:active.materialFar;
  }
  // On a departure the vector worker can finish before the camera sees
  // any globe. Compile the existing uncompressed preview then, but do
  // not start downloading an atlas for a region the pilot may never leave.
  function hidden(mesh) {
    if(early||programs||closed||!ctx.playable||ctx.closed||
       !renderer?.isWebGLRenderer||!ctx.precompile)return;
    early=true;
    try { Promise.resolve(ctx.precompile(mesh,false)).catch(()=>{}); }
    catch {} // The ordinary first draw still works.
  }
  function visit(lat,lon) {
    const next=regionAt(lat,lon)?.id;
    if(next&&next!==region&&performance.now()-regionSince>20000) {
      region=next;regionSince=performance.now();
      regionRetry=regionFailures=0;
    }
    if(atlas&&region&&atlas.region!==region&&!regionBusy&&performance.now()>=regionRetry&&
       globalThis.navigator?.onLine!==false)dress(atlas);
  }
  // The stand-ins from the shared atlas stay up until the whole set is
  // ready, and for good where it cannot be loaded.
  function dress(target) {
    if(!renderer.isWebGLRenderer)return;
    const id=region,live=()=>!closed&&!target.released&&region===id;
    return regionBusy=fillRegion(renderer,blockEncoder,target,id,{gentle:state.gentleUpload,live}).then(done=>{
      if(done){target.region=id;stats.cityRegion=id;regionFailures=0;}
    },error=>{
      regionRetry=isNetworkError(error)?performance.now()+retryDelay(++regionFailures):Infinity;
      if(regionRetry===Infinity)console.warn('[city] no building set for',id,error);
    }).finally(()=>{regionBusy=null;});
  }
  stats.cityAtlas='idle';
  function load() {
    if(closed||!renderer)return;
    programs?.update();
    // Only a visible district asks again. No retry timer remains active
    // over open water, inside a native region or after leaving the game.
    if(retryAt && performance.now()>=retryAt && globalThis.navigator?.onLine!==false) {
      pending=null;
      retryAt=0;
    }
    return pending??=prepare();
  }
  async function prepare() {
    const started=performance.now();
    if(!atlas)stats.cityAtlas='loading';
    const encoder=await textureEncoder(renderer,quality).catch(()=>null);
    if(closed)return;
    blockEncoder=encoder;
    packed=!!encoder;
    // The same small mip as the disconnected preview keeps the linked
    // variants alive across atlas upgrades. No full-resolution dependency.
    if(!programs&&renderer.isWebGLRenderer&&ctx.precompile){
      preview??=lighting(cityPreview(state,packed));
      // Tiles installed under a native survey may have already used
      // the plain layout before the encoder decision. Keep showing that
      // preview until the upgrade, but link the actual incoming layout.
      if(!!preview.material.defines?.CITY_PACKED!==packed)
        layout=lighting(cityMaterialLayers(preview.textures,state,packed));
      programs=cityPrograms(ctx,holder,layout||preview,night);
    }
    const cls=quality?.deviceClass;
    const base=cls==='phone'?tiny:cls==='tablet'||quality?.id==='low'||!encoder||ctx.slowLine?small:full;
    let reconnect=false;
    for(const url of new Set([base,tiny])) {
      if(unavailable.has(url)||atlas&&url===tiny)continue;
      try {
        const next=await createCityMaterial(renderer,url,quality?.anisotropy,loader?.ktx2,encoder,state);
        if(closed){release(next);return;}
        lighting(next);
        // Behind the loading screen wait for the country's set as well.
        // In flight the city comes first.
        if(region&&!ctx.playable){
          await regionBusy;
          await dress(next);
          if(closed){release(next);return;}
        }
        // Follow the native city's startup path. Submit each texture in
        // its own task while the loading screen is covering the scene.
        if(!ctx.playable&&renderer.initTexture)for(const texture of next.textures) {
          try {renderer.initTexture(texture);} catch { /* retried at first use */ }
          await new Promise(resolve=>setTimeout(resolve,0));
          if(closed){release(next);return;}
        }
        retired=atlas;
        atlas=next;
        stats.cityAtlasMs=Math.round(performance.now()-started);
        stats.cityAtlas='sf-'+next.meta.cell;
        break;
      } catch(error) {
        if(closed)return;
        if(isNetworkError(error))reconnect=true;
        else unavailable.add(url);
      }
    }
    if(!atlas)stats.cityAtlas='offline';
    // assetData already retried each download. Keep a working small
    // atlas or the local mip while the normal streaming backoff elapses.
    if(reconnect)retryAt=performance.now()+retryDelay(++failures);
  }
  return {
    load,
    visit,
    select,
    hidden,
    dispose(){
      closed=true;
      programs?.dispose();
      // The temporary layout borrows the preview textures.
      if(layout)for(const m of [layout.material,layout.materialFar,layout.materialFarBatch])m.dispose();
      release(preview);release(retired);release(atlas);
      programs=layout=preview=retired=atlas=null;
    },
  };
}

// The sun has gone below the horizon. Model the remaining sky on the
// real roof, glass and wall normals. Keep the foot of each wall darker
// and let lit windows take over as the sky fades.
const evening = /* glsl */`
{
${twilightSky}
  vec3 Nw=inverseTransformDirection(normal,viewMatrix);
  float upper=clamp(Nw.y,0.,1.);
  float street=smoothstep(0.,2.5,vFacade.y);
  float openness=mix(.53+.32*street,1.09,upper);
  vec3 albedo=sqrt(clamp(diffuseColor.rgb,0.,.72));
  albedo=mix(vec3(dot(albedo,vec3(.25,.63,.12))),albedo,.56);
  float warm=max(dot(Nw,lowSun),0.)*(.32+.68*street);
  vec3 scatter=(albedo+.11)*(openness*skyDome+sunset*warm);
  vec3 ray=reflect(normalize(vCityWorld-cameraPosition),Nw);
  float glass=smoothstep(.08,.75,cityMat.b)*(1.-upper);
  float rim=pow2(max(0.,dot(ray,lowSun)));
  vec3 glint=glass*(skyDome*.18+sunset*rim*.82);
  totalEmissiveRadiance+=(scatter+glint)*(1.-dusk)*carry;
}
`;

function applyTwilightFill(material,dusk) {
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-world-twilight';
  material.onBeforeCompile=function(shader,renderer) {
    compile.call(this,shader,renderer);
    shader.uniforms.uTwilightSun=dusk;
    shader.fragmentShader='uniform vec4 uTwilightSun;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>'+evening);
  };
}

import { cityPrograms } from './city-programs.js';
import { twilightSun, twilightSky } from './twilight.js';
import { cityPreview } from './city-preview.js';
import { applyCityDaylight } from './city-daylight.js';
import { applyCityFoundation } from './city-foundation.js';
import { fillRegion,spareFor } from './city-regional.js';
import { leftRegion,regionAt,regions } from './city-regions.js';
import { textureEncoder } from '../../core/gpu-bc.js';
import { isNetworkError,retryDelay,retryIn } from '../../core/assets.js';
import { createCityMaterial, cityMaterialLayers, tightMemory } from '../../world-sf/city_material.js';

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
    gentleUpload:()=>!!ctx.playable,get spare(){return spareFor(regions.find(r=>r.id===region));}};
  let atlas,preview,retired,pending,programs,layout,early,closed=false,packed=false;
  const unavailable=new Set();
  let retryAt=0,failures=0;
  // A slow line starts with the small atlas. The full one follows some
  // seconds into the flight, as in the native city (world-sf/city.js).
  let slow=!!ctx.slowLine,upgradeAt=0;
  const SETTLE=6000;
  // Both atlases are there for a moment, and the full one is 40 MB more for
  // good. The small one stays where that could be too much.
  const tight=tightMemory(quality);
  // The country whose set belongs in the spare layers, and the one below.
  let region,below,regionBusy,regionRetry=0,regionErrors={};
  let blockEncoder=null;
  const dusk=twilightSun(ctx);
  function lighting(next) {
    next.uniforms.uCityNight.value=night ? (dusk?.value.w??1) : 0;
    for(const m of [next.material,next.materialFar]) {
      if(ctx.daylight) {
        m.color.setRGB(.83,.9,1.02);
        m.envMapIntensity=.88;
      }
      if(!renderer?.isWebGPURenderer)applyCityFoundation(m);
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
    below=regionAt(lat,lon)?.id;
    // The strip along a border keeps the set it sees. One that never came
    // has nothing to keep.
    const unseen=atlas&&atlas.region!==region&&!regionBusy;
    if(below&&below!==region&&(!region||unseen||leftRegion(region,lat,lon))) {
      region=below;
      regionRetry=0;regionErrors={};
    }
    if(atlas&&below&&below===region&&atlas.region!==region&&!regionBusy&&performance.now()>=regionRetry&&
       globalThis.navigator?.onLine!==false)dress(atlas);
  }
  // What the spare layers show stays up until the whole set is ready, and
  // for good where it cannot be loaded: the stand-ins from the shared atlas
  // at first, later the country that was visited before.
  function dress(target) {
    if(!renderer.isWebGLRenderer)return;
    const id=region,open=()=>!closed&&!target.released,live=()=>open()&&region===id;
    return regionBusy=fillRegion(renderer,blockEncoder,target,id,{gentle:state.gentleUpload,live,open}).then(done=>{
      if(done){target.region=id;stats.cityRegion=id;regionErrors={};}
    },error=>{
      if(region!==id)return;
      regionRetry=performance.now()+(retryIn(regionErrors,error)??Infinity);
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
    if(upgradeAt && ctx.playable && ctx.quality?.id!=='low' && globalThis.navigator?.onLine!==false &&
       !globalThis.navigator?.connection?.saveData) {
      const now=performance.now();
      if(upgradeAt===Infinity)upgradeAt=now+SETTLE;
      else if(now>=upgradeAt) {
        pending=null;
        upgradeAt=retryAt=0;
        slow=false;
      }
    }
    return pending??=prepare();
  }
  // The stand-ins need the layout of the atlas, not its pictures. Begun with
  // the loading screen they do not depend on when the first block arrives.
  let warmed=false,answered=false;
  function warm() {
    if(warmed||closed||ctx.playable||programs)return;
    warmed=true;
    if(!renderer?.isWebGLRenderer||!ctx.precompile)return;
    // A block asks for itself. Its answer is the newer one, so it counts.
    ask().then(encoder=>{if(!closed&&!answered)standIns(encoder);}).catch(()=>{});
  }
  const ask=()=>textureEncoder(renderer,quality).catch(()=>null);
  function standIns(encoder) {
    answered=true;
    blockEncoder=encoder;
    // A phone's encoder can be given up and still be there for the atlas.
    if(programs&&packed!==!!encoder){programs.dispose();programs=null;}
    packed=!!encoder;
    // The same small mip as the disconnected preview keeps the linked
    // variants alive across atlas upgrades. No full-resolution dependency.
    if(!programs&&renderer.isWebGLRenderer&&ctx.precompile){
      preview??=lighting(cityPreview(state,packed));
      // Tiles installed under a native survey may have already used
      // the plain layout before the encoder decision. Keep showing that
      // preview until the upgrade, but link the actual incoming layout.
      const other=!!preview.material.defines?.CITY_PACKED!==packed;
      if(other)layout??=lighting(cityMaterialLayers(preview.textures,state,packed));
      programs=cityPrograms(ctx,holder,other?layout:preview,night,other&&preview);
    }
  }
  async function prepare() {
    const started=performance.now();
    upgradeAt=0;
    if(!atlas)stats.cityAtlas='loading';
    const encoder=await ask();
    if(closed)return;
    standIns(encoder);
    const cls=quality?.deviceClass;
    const best=cls==='phone'?tiny:cls==='tablet'||quality?.id==='low'||!encoder?small:full;
    const base=slow&&best===full?small:best;
    let reconnect=false;
    for(const url of new Set([base,tiny])) {
      if(unavailable.has(url)||atlas&&url===tiny)continue;
      try {
        const next=await createCityMaterial(renderer,url,quality?.anisotropy,loader?.ktx2,encoder,state);
        if(closed){release(next);return;}
        lighting(next);
        // Behind the loading screen wait for the country's set as well, and
        // before a better atlas replaces one which shows it already. In
        // flight the city comes first.
        // A set half written is on the walls already: let it be finished.
        if(atlas?.writing){await regionBusy;if(closed){release(next);return;}}
        const dressed=!!atlas?.region;
        if(below&&below===region&&(dressed||!ctx.playable)){
          let waiting=true;
          (async()=>{await regionBusy;await dress(next);})().finally(()=>{waiting=false;});
          // A stalled line must not hold the start back. In flight the walls
          // of the country are there already and stay for as long as it takes.
          const limit=performance.now()+8000;
          while(waiting&&!closed&&(ctx.playable?dressed:performance.now()<limit))await new Promise(resolve=>setTimeout(resolve,20));
          if(closed){release(next);return;}
          if(dressed&&ctx.playable&&atlas.region===region&&next.region!==region&&regionRetry!==Infinity) {
            release(next);
            reconnect=true;
            break;
          }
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
    // Counted from the first load() in flight.
    else if(base!==best&&!tight)upgradeAt=Infinity;
    // assetData already retried each download. Keep a working small
    // atlas or the local mip while the normal streaming backoff elapses.
    if(reconnect) {
      const at=performance.now()+retryDelay(++failures);
      // The step up from the small atlas keeps its own conditions.
      if(ctx.slowLine&&atlas&&base===full)upgradeAt=at;
      else retryAt=at;
    }
  }
  return {
    load,
    warm,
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

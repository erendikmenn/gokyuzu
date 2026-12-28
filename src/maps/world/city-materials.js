import * as T from 'three';
import { textureEncoder } from '../../core/gpu-bc.js';
import { createCityMaterial } from '../../world-sf/city_material.js';

const full='assets/sf/city/atlas/', small='assets/sf/city/packs/atlas_256/', tiny='assets/sf/city/packs/atlas_128/';
function release(atlas) {
  if(!atlas)return;
  for(const t of atlas.textures)t.dispose();
  for(const m of [atlas.material,atlas.materialFar,atlas.materialFarBatch])m.dispose();
}

// The world and a native region can be resident at the same time. Do not
// mutate cityMaterialState or share ownership of the native scene's textures.
export function cityMaterials(ctx,night,stats) {
  const {renderer,quality,loader}=ctx;
  // Keep the same measured footprints, roofs and colours in the scene
  // during a slow atlas transfer. The tint mask is close to white, so
  // use the brightness of concrete rather than a luminous white wall.
  const placeholder=new T.MeshStandardMaterial({color:0x93908d,vertexColors:true,roughness:.9});
  placeholder.name='world-city-survey';
  let atlas,pending,closed=false;
  stats.cityAtlas='idle';
  function load() {
    if(!closed&&renderer)return pending??=prepare();
  }
  async function prepare() {
    const started=performance.now();
    stats.cityAtlas='loading';
    const encoder=await textureEncoder(renderer,quality).catch(()=>null);
    if(closed)return;
    const cls=quality?.deviceClass;
    const base=cls==='phone'?tiny:cls==='tablet'||quality?.id==='low'||!encoder||ctx.slowLine?small:full;
    for(const url of new Set([base,tiny])) {
      try {
        const next=await createCityMaterial(renderer,url,quality?.anisotropy,loader?.ktx2,encoder,
          {nightWin:night,litSpread:true,winGain:1.02,streetBounce:night});
        if(closed){release(next);return;}
        next.uniforms.uCityNight.value=night?1:0;
        if(ctx.daylight)for(const m of [next.material,next.materialFar]) {
          m.color.setRGB(.83,.9,1.02);
          m.envMapIntensity=.88;
        }
        // Follow the native city's startup path. Submit each texture in
        // its own task while the loading screen is covering the scene.
        if(!ctx.playable&&renderer.initTexture)for(const texture of next.textures) {
          try {renderer.initTexture(texture);} catch { /* retried at first use */ }
          await new Promise(resolve=>setTimeout(resolve,0));
          if(closed){release(next);return;}
        }
        atlas=next;
        stats.cityAtlasMs=Math.round(performance.now()-started);
        stats.cityAtlas='sf-'+next.meta.cell;
        return;
      } catch {
        if(closed)return;
      }
    }
    stats.cityAtlas='offline';
  }
  return {
    load,
    select:near=>atlas?(near?atlas.material:atlas.materialFar):placeholder,
    dispose(){closed=true;placeholder.dispose();release(atlas);atlas=null;},
  };
}

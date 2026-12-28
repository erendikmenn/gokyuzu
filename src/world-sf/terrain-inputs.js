// Reuse the same asset loaders, URLs and version stamps as createTerrain.
// Open the two independent files while the regional manifests arrive.
// There is no persistent cache. Each input belongs to one attempted mount.
import {assetImage,loadDeflated,releaseArrayBuffer} from '../core/assets.js';

export function terrainInputs(assets,signal,load=loadDeflated,picture=assetImage) {
  if(signal.aborted)return Promise.reject(signal.reason);
  const base=new URL(`../../${assets}terrain/`,import.meta.url).href;
  function stage(request,discard) {
    // Delay errors until createTerrain consumes the slot. Its established
    // JSON/large-wave fallbacks and network retry policy remain in charge.
    const result=request.then(value=>({value}),error=>({error}));
    function close(){
      result.then(slot=>{
        if(slot.value)discard(slot.value);
        delete slot.value;
      });
    }
    signal.addEventListener('abort',close,{once:true});
    return result.then(slot=>async()=>{
      if(signal.aborted)throw signal.reason;
      if('error' in slot)throw slot.error;
      if(!('value' in slot))throw Error('Terrain input already consumed');
      signal.removeEventListener('abort',close);
      const value=slot.value;
      delete slot.value;
      return value;
    });
  }
  const index=stage(load(base+'index.bin',{signal}),releaseArrayBuffer);
  const waves=stage(picture(base+'waves_lo.png',{signal}),image=>image.close?.());
  return Promise.all([index,waves]).then(([index,waves])=>({index,waves}));
}

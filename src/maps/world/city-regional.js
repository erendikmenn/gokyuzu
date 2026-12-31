// Copy one country's eight cells over the spare layers of a loaded city
// atlas. Same arrays, same shader and draw calls: the set costs a download
// of about a megabyte and nothing per frame.
import * as T from 'three';
import { assetData } from '../../core/assets.js';
import { decodePicture } from '../../core/bitmap.js';
import { uploadPicture } from '../../core/gpu-bc.js';
import { regionalLayer,fallbacks } from './city-regions.js';
import { named } from './city-styles.js';

const maps=['albedo','mat','nrm'],columns=4,depth=fallbacks.length;
/** The atlas layers repeated behind the last one while no set is there. */
export const spareLayers=fallbacks.map(name=>named[name].index);
export const regionalFolder=(id,cell)=>'src/maps/world/regions/'+id+'/'+cell+'/';

/** The layers of a sheet of cells one behind the other, as DataArrayTexture wants them. */
export function sheetLayers(pixels,cell) {
  const row=cell*4,width=row*columns,out=new Uint8Array(row*cell*depth);
  for(let l=0;l<depth;l++)for(let y=0;y<cell;y++) {
    const from=((l/columns|0)*cell+y)*width+(l%columns)*row;
    out.set(pixels.subarray(from,from+row),(l*cell+y)*row);
  }
  return out;
}

/** Resolves true once all three maps are in place, false if the atlas went
 * away meanwhile. `live` is asked after every wait. */
export async function fillRegion(renderer,encoder,atlas,id,{gentle=()=>false,live}) {
  const {cell}=atlas.meta,folder=regionalFolder(id,cell);
  const blobs=await Promise.all(maps.map(k=>assetData(folder+k+'.webp','blob')));
  if(!live())return false;
  const bitmaps=await Promise.all(blobs.map(b=>decodePicture(b,{colorSpaceConversion:'none',premultiplyAlpha:'none'})));
  const whole=[],jobs=[];
  try {
    for(const b of bitmaps)if(b.width!==cell*columns||b.height!==cell*depth/columns)throw Error('Unexpected size of '+folder);
    if(!live())return false;
    if(atlas.textures[0].isCompressedArrayTexture) {
      for(const [i,b] of bitmaps.entries()) {
        whole.push(await uploadPicture(renderer,b,{colorSpace:i?T.NoColorSpace:T.SRGBColorSpace},gentle()));
        if(!live())return false;
      }
      const [albedo,mat,nrm]=whole;
      const at=fallbacks.map((_,l)=>[(l%columns)*cell,(l/columns|0)*cell]);
      for(const [kind,from] of [['bc7s',[albedo]],['bc7two',[mat,nrm]],['bc5',[nrm]]]) {
        const job=encoder.start(kind,from,{w:cell,h:cell,levels:Math.log2(cell)+1,at,gentle:gentle()});
        jobs.push(job);
        await job.done;
        if(!live())return false;
      }
      // All three in one task. A wall never has another wall's relief.
      jobs.forEach((job,i)=>job.copyTo(atlas.textures[i],regionalLayer));
    } else {
      const canvas=new OffscreenCanvas(cell*columns,cell*depth/columns);
      const g=canvas.getContext('2d',{willReadFrequently:true});
      for(const [i,b] of bitmaps.entries()) {
        g.drawImage(b,0,0);
        const data=sheetLayers(g.getImageData(0,0,canvas.width,canvas.height).data,cell);
        const from=new T.DataArrayTexture(data,cell,cell,depth);
        renderer.copyTextureToTexture(from,atlas.textures[i],null,new T.Vector3(0,0,regionalLayer));
        from.dispose();
      }
    }
    return true;
  } finally {
    for(const job of jobs)job.free();
    for(const t of whole)t.dispose();
    for(const b of bitmaps)b.close?.();
  }
}

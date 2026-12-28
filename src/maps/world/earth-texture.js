import * as T from 'three';
import { assetBitmap, retryIn } from '../../core/assets.js';
import { uploadPicture } from '../../core/gpu-bc.js';
import { palette, rows } from './earth-preview-data.js';

let pixels;
function preview() {
  const width=rows[0].length,height=rows.length;
  if(!pixels) {
    const colors=atob(palette),indices='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    pixels=new Uint8Array(width*height*4);
    let j=0;
    for(const row of rows)for(let x=0;x<width;x++) {
      const i=3*indices.indexOf(row[x]);
      pixels[j++]=colors.charCodeAt(i);
      pixels[j++]=colors.charCodeAt(i+1);
      pixels[j++]=colors.charCodeAt(i+2);
      pixels[j++]=255;
    }
  }
  const texture=new T.DataTexture(pixels,width,height,T.RGBAFormat);
  texture.name='earth-overview-preview';
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

// A TextureLoader result must not be visible to the renderer while its
// image is being decoded. On the next draw three would upload the entire
// 4096 x 2048 DOM image synchronously, ahead of the load callback. Share
// the native terrain uploader and publish only the finished mip chain.
export function earthCoverage(renderer,stats,signal) {
  const uniform={value:preview()},retry={};
  const url=globalThis.irtifaEarth || '/js/dunya-2712-v1/earth.webp';
  let pending,retryAt=0;
  stats.overview='preview';
  async function prepare() {
    try {
      const {image,flipY}=await assetBitmap(url,{
        maxSize:renderer.capabilities?.maxTextureSize||4096,
        init:{signal,credentials:'omit'},
      });
      if(signal.aborted){image.close?.();return;}
      const started=performance.now();
      const next=await uploadPicture(renderer,image,{colorSpace:T.SRGBColorSpace,flipY},
        !renderer.isWebGPURenderer,{wrapS:T.RepeatWrapping,signal});
      if(signal.aborted){next.dispose();return;}
      next.name='earth-overview';
      const old=uniform.value;
      uniform.value=next;
      old.dispose();
      stats.overview='ready';
      stats.overviewMs=Math.round(performance.now()-started);
      stats.overviewRetry=false;
    } catch(error) {
      if(signal.aborted)return;
      const delay=retryIn(retry,error);
      stats.overviewRetry=delay!==null;
      if(delay!==null)retryAt=performance.now()+delay;
    }
  }
  function load() {
    if((pending&&!retryAt)||signal.aborted)return pending;
    if(globalThis.navigator?.onLine===false||performance.now()<retryAt)return pending;
    retryAt=0;
    return pending=prepare();
  }
  load();
  return {uniform,load};
}

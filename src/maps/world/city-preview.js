// A local mip level keeps the same SF layers, UVs and window masks visible
// on slow connections. Only build it if geometry arrives before its atlas.
import * as T from 'three';
import { cityMaterialLayers } from '../../world-sf/city_material.js';
import { pixels, side } from './city-preview-data.js';
import { spareLayers as plain } from './city-regional.js';

export function cityPreview(state,packed=false) {
  const rgb=atob(pixels);
  const spareLayers=state.spare||plain;
  const own=rgb.length/9,cell=side*side,depth=own/cell+spareLayers.length,count=depth*cell;
  const channels=Array.from({length:3},()=>new Uint8Array(4*count));
  for(let i=0;i<count;i++)for(let c=0;c<3;c++) {
    // A regional layer shows its stand-in from the shared atlas.
    const from=i<own?i:spareLayers[(i-own)/cell|0]*cell+i%cell;
    const texels=channels[c],p=9*from+3*c,q=4*i;
    texels[q]=rgb.charCodeAt(p);
    texels[q+1]=rgb.charCodeAt(p+1);
    texels[q+2]=rgb.charCodeAt(p+2);
    // The compressed material stores the metalness in alpha. Keep both
    // layouts available so the preview can reuse the final GPU program.
    texels[q+3]=c===1?rgb.charCodeAt(9*from+8):255;
  }
  const textures=channels.map((texels,index)=>{
    const t=new T.DataArrayTexture(texels,side,side,depth);
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.minFilter=T.LinearMipmapLinearFilter;
    t.magFilter=T.LinearFilter;
    t.generateMipmaps=true;
    t.colorSpace=index===0?T.SRGBColorSpace:T.NoColorSpace;
    t.needsUpdate=true;
    return t;
  });
  return cityMaterialLayers(textures,state,packed);
}

// Optional high frequency measurements. Absence leaves the continuous global surface intact.
import * as THREE from 'three';
// Latitude, longitude and half the width in degrees. A fourth number marks a
// low coast from ground-patch.mjs: metres per step of its stored heights.
// Its centre lies between two posts of the survey, so no row is smoothed.
// Above 50 degrees the survey has fewer columns and those are interpolated.
export const patches = {
  everest:[27.986,86.94,.27], andes:[-32.651,-70.005,.25],
  erciyes:[38.531,35.447,.2], alps:[45.94,6.91,.226],
  ice:[46.534,8.139,.19], kackar:[40.848,41.157,.2], ararat:[39.702,44.298,.23],
  capri:[40.6+1/7200,14.4+1/7200,2044/7200,.5], ness:[57.285+1/7200,-4.5+1/7200,.26,.5],
};
// Heights in a texture that carries a fine patch: 1/16 m from -500 to 3595 m.
// Peaks keep whole metres.
const FINE=1/16;

/** Undo the prediction of `rows` rows from the row above and the post to the
 * left. `plane` holds the high bytes of all residuals, then the low bytes.
 * Returns red and green of each texel; `above` keeps the last row. */
export function unpackHeights(plane,size,row,rows,above,step) {
  const out=new Uint8Array(rows*size*4),n=size*size,scale=step/FINE;
  for(let j=0,i=row*size;j<rows;j++) {
    let left=0,corner=0;
    for(let x=0;x<size;x++,i++) {
      const code=plane[i]*256+plane[n+i],up=above[x];
      const value=left+up-corner+(code&1 ? -(code+1)/2 : code/2);
      corner=up;
      above[x]=left=value;
      const texel=value*scale,o=(j*size+x)*4;
      out[o]=texel>>8;
      out[o+1]=texel&255;
    }
  }
  return out;
}

export function summitLayer(renderer, uniforms) {
  const bounds=new THREE.Vector4();
  uniforms.uPeakArea={value:bounds};
  uniforms.uPeak={value:null};
  uniforms.uPeakStep={value:1};
  let patch,texture,plane,above,row=0,size,epoch=0;
  function leave() {
    epoch++;
    texture?.dispose();
    texture=plane=above=uniforms.uPeak.value=null;
    row=bounds.w=0;
  }
  async function load(key, id) {
    const src=await globalThis.irtifaSurface?.('peaks/'+key+'.gz');
    if (!src) return;
    const decoded=await new Response(new Blob([src]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (id!==epoch) return;
    const step=patches[key][3],width=Math.sqrt(decoded.byteLength/(step?2:4));
    if (!Number.isInteger(width) || width<64 || width>2048) return;
    size=width;
    plane=new Uint8Array(decoded);
    above=step ? new Int32Array(size) : null;
    uniforms.uPeakStep.value=step ? FINE : 1;
    texture=new THREE.DataTexture(null,size,size);
    texture.magFilter=texture.minFilter=THREE.LinearFilter;
    texture.source.dataReady=false;
    texture.needsUpdate=true;
    renderer.initTexture(texture);
  }
  function upload() {
    const rows=Math.min(72,size-row), count=rows*size;
    const dest=above ? unpackHeights(plane,size,row,rows,above,patches[patch][3]) : new Uint8Array(count*4);
    if (!above) for (let c=0;c<4;c++) {
      const start=c*size*size+row*size;
      for (let i=0;i<count;i++) dest[4*i+c]=plane[start+i];
    }
    const src=new THREE.DataTexture(dest,size,rows);
    renderer.copyTextureToTexture(src,texture,null,new THREE.Vector2(0,row));
    src.dispose();
    row+=rows;
    if (row===size) {
      uniforms.uPeak.value=texture;
      plane=above=null;
    }
  }
  return {update(p,dt,stats) {
    const key=Object.keys(patches).find(k=>{
      const [lat,lon,r]=patches[k];
      return Math.abs(lat-p.lat)<r+.17 && Math.abs(lon-p.lon)<r+.25;
    });
    if (key!==patch) {
      leave();
      patch=key;
      if (key) load(key,epoch).catch(()=>{});
    }
    if (plane) upload();
    if (key && uniforms.uPeak.value) {
      const [lat,lon,r]=patches[key];
      bounds.set(lon+180-Math.floor(p.lon+180),90-lat-Math.floor(90-p.lat),.5/r,Math.min(1,bounds.w+1.75*dt));
    }
    stats.summit=uniforms.uPeak.value ? key : null;
  }, dispose:leave };
}

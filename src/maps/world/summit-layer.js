// Optional high frequency measurements. Absence leaves the continuous global surface intact.
import * as THREE from 'three';
const patches = {
  everest:[27.986,86.94,.27], andes:[-32.651,-70.005,.25],
  erciyes:[38.531,35.447,.2], alps:[45.94,6.91,.226],
  ice:[46.534,8.139,.19], kackar:[40.848,41.157,.2], ararat:[39.702,44.298,.23],
};
export function summitLayer(renderer, uniforms) {
  const bounds=new THREE.Vector4();
  uniforms.uPeakArea={value:bounds};
  uniforms.uPeak={value:null};
  let patch,texture,plane,row=0,size,epoch=0;
  function leave() {
    epoch++;
    texture?.dispose();
    texture=plane=uniforms.uPeak.value=null;
    row=bounds.w=0;
  }
  async function load(key, id) {
    const src=await globalThis.irtifaSurface?.('peaks/'+key+'.gz');
    if (!src) return;
    const decoded=await new Response(new Blob([src]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (id!==epoch) return;
    const width=Math.sqrt(decoded.byteLength/4);
    if (!Number.isInteger(width) || width<64 || width>2048) return;
    size=width;
    plane=new Uint8Array(decoded);
    texture=new THREE.DataTexture(null,size,size);
    texture.magFilter=texture.minFilter=THREE.LinearFilter;
    texture.source.dataReady=false;
    texture.needsUpdate=true;
    renderer.initTexture(texture);
  }
  function upload() {
    const rows=Math.min(72,size-row), count=rows*size, dest=new Uint8Array(count*4);
    for (let c=0;c<4;c++) {
      const start=c*size*size+row*size;
      for (let i=0;i<count;i++) dest[4*i+c]=plane[start+i];
    }
    const src=new THREE.DataTexture(dest,size,rows);
    renderer.copyTextureToTexture(src,texture,null,new THREE.Vector2(0,row));
    src.dispose();
    row+=rows;
    if (row===size) {
      uniforms.uPeak.value=texture;
      plane=null;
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

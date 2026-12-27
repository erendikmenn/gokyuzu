// Mapzen zoom 6, resampled to shared nodes on a geographic grid. Keep
// outstanding reads separate from resident data; one abort must not cancel
// other 1-degree cells in the same 5-degree page.
import { DataUtils } from 'three';
const edge=451, count=90, side=count+1;
const metres=Uint16Array.from({length:256},(_,i)=>DataUtils.toHalfFloat(9000*(i/255)**2));

export function regionalHeights(fetchPage, life) {
  const pages=new Map();
  async function read(key) {
    const bytes=await fetchPage(key,life);
    if (!bytes || life.aborted) return null;
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=new Uint8Array(await new Response(stream).arrayBuffer());
    if (data.length!==edge*edge) throw Error('Regional elevation size');
    return data;
  }
  return async ({x,y},signal)=>{
    // Low zoom bare-earth data can be the bed beneath an ice sheet.
    // Keep our surface-height overview in Antarctica and around Greenland.
    // A higher-priority local Copernicus grid still wins in these regions.
    if (signal.aborted || life.aborted || y<5 || y>=150 ||
        (y<31 && x>=105 && x<170)) return null;
    const key='relief42/'+Math.floor(x/5)+'-'+Math.floor(y/5);
    let p=pages.get(key);
    if (p) pages.delete(key);
    else {
      if (pages.size>=4) pages.delete(pages.keys().next().value);
      p=read(key).catch(error=>{
        if (pages.get(key)===p) pages.delete(key);
        throw error;
      });
    }
    pages.set(key,p);
    const grid=await p;
    if (!grid || signal.aborted || life.aborted) return null;
    const data=new Uint16Array(side*side);
    let k=(x%5)*count+(y%5)*count*edge;
    for(let j=0;j<side;j++,k+=edge)
      for(let i=0;i<side;i++) data[j*side+i]=metres[grid[k+i]];
    return { block:data.buffer, regional:true, close(){} };
  };
}

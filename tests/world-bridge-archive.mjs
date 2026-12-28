// Optional, read-only local OpenFreeMap / OpenMapTiles archive. No downloads.
// © OpenStreetMap contributors, ODbL 1.0. The map pages stay out of git.
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DataUtils } from 'three';

const root='.cache/kopru51/';
const index=existsSync(root+'map.json') && JSON.parse(readFileSync(root+'map.json','utf8'));
export const available=!!index;
export function* addresses() {
  if(!index)return;
  for(const key in index) {
    const tile=/^osm\/(\d+)-(\d+)$/.exec(key);
    if(tile)yield [+tile[1],+tile[2]];
  }
}

function block(key) {
  if(!index || !Object.hasOwn(index,key))throw Error('Missing local block '+key);
  const [id,start,size]=index[key];
  if(!/^[a-f0-9]{24}$/.test(id)||!Number.isSafeInteger(start)||!Number.isSafeInteger(size)||
      start<0||size<1||start+size>24*1024*1024)throw Error('Invalid range '+key);
  const bytes=new Uint8Array(size),fd=openSync(root+'map/'+id+'.bin','r');
  try {
    if(readSync(fd,bytes,0,size,start)!==size)throw Error('Short read '+key);
    return bytes;
  } finally { closeSync(fd); }
}

export function archiveTile(x,y) {
  const key=x+'-'+y,bytes=block('osm/'+key);
  const lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  return {x,y,key,lat,z:14,slot:x%5+5*(y%5),bytes:bytes.buffer};
}

export function relief(lon,lat,utm) {
  const pages=new Map(),x0=Math.floor(lon+180),y0=Math.floor(90-lat);
  return (east,south)=>{
    const {lon,lat}=utm.inv(east,-south);
    const x=Math.floor(lon+180),y=Math.floor(90-lat);
    const dx=Math.abs(x-x0);
    if(Math.min(dx,360-dx)>1||Math.abs(y-y0)>1)throw Error('Outside the local relief window');
    const key='v1/dem/'+x+'/'+y+'.gz';
    if(!pages.has(key))pages.set(key,gunzipSync(block(key)));
    const dem=pages.get(key);
    const at=(i,j)=>DataUtils.fromHalfFloat(dem.readUInt16LE(2*(j*1200+i)));
    const u=Math.min((lon+180-x)*1200,1199),v=Math.min((90-lat-y)*1200,1199);
    const i=Math.min(1198,Math.floor(u)),j=Math.min(1198,Math.floor(v));
    const row=k=>(i+1-u)*at(i,k)+(u-i)*at(i+1,k);
    return row(j)*(j+1-v)+row(j+1)*(v-j);
  };
}

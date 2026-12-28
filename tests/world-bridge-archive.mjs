// Optional, read-only local OpenFreeMap / OpenMapTiles archive. No downloads.
// © OpenStreetMap contributors, ODbL 1.0. The map pages stay out of git.
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DataUtils } from 'three';

const root='.cache/kopru51/';
const index=existsSync(root+'map.json') && JSON.parse(readFileSync(root+'map.json','utf8'));
export const available=!!index;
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
  const x=Math.floor(lon+180),y=Math.floor(90-lat);
  const dem=gunzipSync(block('v1/dem/'+x+'/'+y+'.gz'));
  const at=(i,j)=>DataUtils.fromHalfFloat(dem.readUInt16LE(2*(j*1200+i)));
  return (east,south)=>{
    const {lon,lat}=utm.inv(east,-south);
    const u=(lon+180-x)*1200,v=(90-lat-y)*1200,i=Math.floor(u),j=Math.floor(v);
    if(i<0||i>=1199||j<0||j>=1199)return 0;
    const row=k=>(i+1-u)*at(i,k)+(u-i)*at(i+1,k);
    return row(j)*(j+1-v)+row(j+1)*(v-j);
  };
}

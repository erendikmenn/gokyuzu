// Optional local z14 build input. Never contact a tile server or change
// the archive. Ordinary unit tests also run without a staged World.
import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createWorldAirports } from '../src/maps/world-airports/index.js';

const root = '.cache/alan51/';
const index = existsSync(root+'map.json') && JSON.parse(readFileSync(root+'map.json','utf8'));
export const available = !!index;

function block(key) {
  if (!index || !Object.hasOwn(index,key)) return null;
  const [id,start,size] = index[key];
  if (!/^[0-9a-f]{24}$/.test(id) || !Number.isSafeInteger(start) || start<0 ||
      !Number.isSafeInteger(size) || size<1 || start+size>24*1024*1024) throw Error('Bad range '+key);
  const fd = openSync(root+'map/'+id+'.bin','r'), buf=Buffer.alloc(size);
  try {
    if (readSync(fd,buf,0,size,start)!==size) throw Error('Short block '+key);
    return buf;
  } finally { closeSync(fd); }
}

export const directory = createWorldAirports({loadJSON:path=>JSON.parse(gunzipSync(block(path)))});
export function tileOf({lon,lat}) {
  return [(lon+180)*16384/360,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192];
}
export function* tiles(field, radius = 2) {
  const [cx,cy] = tileOf(field).map(Math.floor);
  for (let y=cy-radius; y<=cy+radius; y++) for (let x=cx-radius; x<=cx+radius; x++) {
    const key=x+'-'+y, bytes=block('osm/'+key);
    if (!bytes) continue;
    const lat = Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
    yield {x,y,key,lat,bytes,z:14,slot:x%5+5*(y%5)};
  }
}

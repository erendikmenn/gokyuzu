// Export the same street-block placements as the runtime, grouped by z14 tile.
// Usage: node tools/geo/world/building-layout.mjs index.json map_directory out_directory
import fs from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {cityGeometry} from '../../../src/maps/world/city-geometry.js';
import {types,layoutCSV,parseLayout} from '../../../src/maps/world/building-layout.js';
const [idx,dir,out]=process.argv.slice(2);
const index=JSON.parse(fs.readFileSync(idx));
fs.mkdirSync(out,{recursive:true});
const counts=Object.fromEntries(types.map(id=>[id,0])), entries={};
let irregular=0,bytes=0,packed=0,tiles=0;
for(const [key,[hash,start,n]] of Object.entries(index)) {
  if(!/^osm\/[0-9]+-[0-9]+$/.test(key)) continue;
  if(!/^[0-9a-f]{24}$/.test(hash)||n>6e6)throw Error(key);
  const path=dir+'/'+hash+'.bin';
  const fd=fs.openSync(path,'r'), raw=Buffer.alloc(n);
  try{fs.readSync(fd,raw,0,n,start);}finally{fs.closeSync(fd);}
  const id=key.slice(4), [x,y]=id.split('-').map(Number);
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
  const city=cityGeometry(gunzipSync(raw),{lat,x,size:768});
  tiles++;
  if(!city)continue;
  irregular+=city.anchors.length/3;
  if(!city.houses.length)continue;
  const csv=layoutCSV(city.houses);
  if(!Buffer.from(parseLayout(csv).buffer).equals(Buffer.from(city.houses.buffer)))throw Error(key);
  const gzip=gzipSync(csv);
  fs.writeFileSync(out+'/'+id+'.csv.gz',gzip);
  entries[id]=city.houses.length/8;
  bytes+=csv.length;packed+=gzip.length;
  for(let i=0;i<city.houses.length;i+=8)counts[types[city.houses[i]]]++;
}
const summary={tiles,counts,placed:Object.values(counts).reduce((a,b)=>a+b,0),irregular,bytes,packed,blocks:Object.keys(entries).length};
fs.writeFileSync(out+'/index.json',JSON.stringify({attribution:'© OpenStreetMap contributors, ODbL 1.0, OpenFreeMap / OpenMapTiles',zoom:14,summary,entries},null,2));
console.log(summary);

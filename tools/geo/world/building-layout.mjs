// Export the same street-block placements as the runtime, grouped by z14 tile.
// Usage: node tools/geo/world/building-layout.mjs index.json map_directory out_directory
import fs from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {cityGeometry} from '../../../src/maps/world/city-geometry.js';
import {layoutCSV} from './city-layout.mjs';
const [idx,dir,out]=process.argv.slice(2);
const index=JSON.parse(fs.readFileSync(idx));
fs.mkdirSync(out,{recursive:true});
const counts={}, entries={};
let bytes=0,packed=0,tiles=0;
for(const [key,[hash,start,n]] of Object.entries(index)) {
  if(!/^osm\/[0-9]+-[0-9]+$/.test(key)) continue;
  if(!/^[0-9a-f]{24}$/.test(hash)||n>6e6)throw Error(key);
  const path=dir+'/'+hash+'.bin';
  const fd=fs.openSync(path,'r'), raw=Buffer.alloc(n);
  try{fs.readSync(fd,raw,0,n,start);}finally{fs.closeSync(fd);}
  const id=key.slice(4), [x,y]=id.split('-').map(Number);
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*(y+.5)/16384)))*180/Math.PI;
  const city=cityGeometry(gunzipSync(raw),{lat,x,y,size:768});
  tiles++;
  if(!city?.ends)continue;
  const csv=layoutCSV(city);
  for(const row of csv.trim().split('\n').slice(1)) {
    const name=row.split(',')[0];
    counts[name]=(counts[name]||0)+1;
  }
  const gzip=gzipSync(csv);
  fs.writeFileSync(out+'/'+id+'.csv.gz',gzip);
  entries[id]=city.ends.length;
  bytes+=csv.length;packed+=gzip.length;
}
const summary={tiles,counts,placed:Object.values(counts).reduce((a,b)=>a+b,0),bytes,packed,blocks:Object.keys(entries).length};
fs.writeFileSync(out+'/index.json',JSON.stringify({attribution:'© OpenStreetMap contributors, ODbL 1.0, OpenFreeMap / OpenMapTiles',zoom:14,summary,entries},null,2));
console.log(summary);

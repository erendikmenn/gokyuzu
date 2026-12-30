// Shared offline source for independent gate screening and flight trials.
// Read published data byte ranges. Never contact the game or use a live map.
import {readFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {surveyFiles} from './world-survey-files.mjs';
import {taxiChart} from '../geo/world/taxi-geometry.mjs';
export {standPosition} from '../geo/world/stand-position.mjs';
import {airportGeometry} from '../../src/maps/world/airport-geometry.js';
import {regionalWidths} from '../../src/maps/world/widths.js';
import {createWorldAirports} from '../../src/maps/world-airports/index.js';

const widths=regionalWidths(JSON.parse(readFileSync(new URL('../../data/tr/airfields.json',import.meta.url))).airfields);

export async function standSource(opt) {
  const files=opt.files || join(dirname(opt.map),'local-files.json');
  const {index,surveys,read}=await surveyFiles([opt.map,existsSync(files)?files:'-',...(opt.dir?[opt.dir]:[])]);
  function bytes(key) {
    const slot=index[key] ?? surveys?.range(key);
    return slot ? gunzipSync(read(slot),{maxOutputLength:6_000_000}) : null;
  }
  const db=createWorldAirports({loadJSON:path=>JSON.parse(bytes(path))});
  const tiles=new Map();
  function planAt(x,y) {
    const key=x+'-'+y;
    if(!tiles.has(key)) {
      const raw=bytes('osm/'+key);
      if(tiles.size>=128)tiles.delete(tiles.keys().next().value);
      tiles.set(key,raw && airportGeometry(raw,{x,y,size:1024}));
    }
    return tiles.get(key);
  }
  return {
    planAt,
    hasTile:key=>!!(index['osm/'+key]??surveys?.range('osm/'+key)),
    chart:(id,lon,lat)=>taxiChart(id,lon,lat,planAt),
    installedChart(id) {
      const slot=index['taxi/'+id];
      if(!slot)throw Error('Missing installed taxi chart for '+id);
      return read(slot);
    },
    async record(code) {
      const record=widths(await db.get(code));
      if(!record)throw Error('Airport not in this catalogue: '+code);
      return record;
    },
  };
}

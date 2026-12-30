// IGN BD ORTHO, France, Licence Ouverte 2.0. Keep metadata and
// attribution with the exported regional terrain, including acquisition date.
// node tools/geo/world/paris-ortho.mjs output_directory
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2];mkdirSync(dir,{recursive:true});
const site={lat:48.858,lon:2.305,span:10000};
const scale=site.span/2/111319.49, dx=scale/Math.cos(site.lat*Math.PI/180);
const bbox=[site.lat-scale,site.lon-dx,site.lat+scale,site.lon+dx];
const url='https://data.geopf.fr/wms-r?'+new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',
 LAYERS:'ORTHOIMAGERY.ORTHOPHOTOS',STYLES:'',CRS:'EPSG:4326',BBOX:bbox.join(','),WIDTH:'4096',HEIGHT:'4096',FORMAT:'image/jpeg'});
const raw=join(dir,'paris.jpg');
execFileSync('curl',['-fsS','--retry','2','--max-time','55',url,'-o',raw]);
if(readFileSync(raw).readUInt16BE(0)!==0xffd8) throw Error(readFileSync(raw,'utf8').slice(0,400));

writeFileSync(join(dir,'paris.json'),JSON.stringify({...site,url,credit:'© IGN, BD ORTHO®, Licence Ouverte 2.0',retrieved:new Date().toISOString()},null,2));

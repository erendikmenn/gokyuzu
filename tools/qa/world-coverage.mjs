import {readFileSync,readdirSync} from 'node:fs';
import {regionalWidths} from '../../src/maps/world/widths.js';
import {chooseStrip} from '../../src/maps/world/runway.js';
import spec from '../../src/aircraft/a350/spec.js';
import jet from '../../src/aircraft/a320neo/spec.js';
import {createContinuous} from '../../src/maps/world/continuous.js';
const root='.cache/world-airports/',read=path=>JSON.parse(readFileSync(path,'utf8')), folder=root+read(root+'manifest.json').revision+'/tiles/';
const airports=readdirSync(folder).filter(f=>f.endsWith('.json')).flatMap(f=>read(folder+f)).map(regionalWidths(read('data/tr/airfields.json').airfields));
const hub=airports.find(a=>a.id==='LTFM'),JFK=airports.find(a=>a.id==='KJFK');

const selected=airports.filter(a=>chooseStrip(a,spec).strip);
const count=a=>({total:a.length, countries:new Set(a.map(f=>f.country)).size, geometry:a.filter(f=>f.runways.length).length,
  a350:a.filter(f=>chooseStrip(f,spec).strip).length,a320:a.filter(f=>chooseStrip(f,jet).strip).length});
console.log(JSON.stringify({world:count(airports),turkey:count(airports.filter(a=>a.country==='TR'))}));
for(const field of selected){
 const other=field===hub?JFK:hub; const [from,to]=process.argv.includes("--reverse") ? [field,other] : [other,field];
 const state=createContinuous([from,to]);
 let why,phase,metres,sink,offset;
 try{if(!state.error){metres=state.step(86400);phase=state.phase;sink=state.touchdown?.verticalSpeed;offset=state.touchdown?.offsetM;}
 why=state.result||state.error;}catch(e){why=e.message;}
 console.log(JSON.stringify({from:from.id,to:to.id,country:to.country,phase,why,metres,sink,offset}));
}

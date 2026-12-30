// Offline approach coverage, separate from gameplay and rendered quality.
// Counts source availability at geographic positions, not the rendered
// LOD, runway eligibility for real aircraft, or the availability of live data.
// node tools/qa/world-approach-photos.mjs map.json [files.json|-] [map-dirs...]
// QA_GAPS=1 also lists missing page keys, ranked by approach sample count.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {surveyFiles} from './world-survey-files.mjs';
import {regionalWidths} from '../../src/maps/world/widths.js';
import {chooseStrip} from '../../src/maps/world/runway.js';
import {bayDistance} from '../../src/maps/world/sf-survey.js';
import {surveyDistance} from '../../src/maps/world/tr-survey.js';
import {localFrame} from '../../src/maps/world/geo.js';
import spec from '../../src/aircraft/a350/spec.js';

const {index,read,surveys}=await surveyFiles(process.argv.slice(2));
const has=id=>Object.hasOwn(index,id)||!!surveys?.has(id);
const data=new URL('../../data/tr/airfields.json',import.meta.url);
const normalize=regionalWidths(JSON.parse(readFileSync(data,'utf8')).airfields);
const pages=Object.keys(index).filter(id=>/^\/\.cache\/world-airports\/[^/]+\/tiles\/[^/]+\.json$/.test(id));
const countries=new Set(),ids=new Set(),gaps=new Map();
const report={pages:pages.length,fields:0,eligible:0,countries:0,approaches:0,
  samples:0,native:0,global:0,levels:{50:0,20:0,4:0,1:0,atlas:0,missing:0},osm:0,dem:0,
  uninterrupted:{fine:0,medium:0},byKm:{},absentExamples:[]};
const mod=(x,n)=>((x%n)+n)%n;
function location(p,n) {
  const x=mod(Math.floor((p.lon+180)*n),360*n);
  const y=Math.min(180*n-1,Math.floor((90-p.lat)*n));
  return x+'/'+y;
}
function sample(point,airport,km) {
  report.samples++;
  const summary=report.byKm[km]??={native:0,global:0,fine:0,medium:0,base:0,missing:0};
  if(Math.min(bayDistance(point),surveyDistance(point))<=-2500) {
    report.native++;
    summary.native++;
    return Infinity;
  }
  report.global++;
  summary.global++;
  const {lon,lat}=point;
  const a=mod(Math.floor((lon+180)*16384/360),16384);
  const b=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
  if(has('osm/'+a+'-'+b))report.osm++;
  const group=location(point,1);
  if(has('h52/'+group.replace('/','-'))||has('v1/dem/'+group+'.gz'))report.dem++;
  for(const n of [50,20,4,1]){
    const path=n+'/'+location(point,n)+'.webp';
    if(has('s2/'+path)||(n!==50&&has('v1/'+path))) {
      report.levels[n]++;
      if(n>=20)summary.fine++;
      else if(n>=4)summary.medium++;
      else summary.base++;
      return n;
    }
    if(process.env.QA_GAPS==='1' && (n===4||n===20)){
      const key='s2/'+path;
      if(!gaps.has(key))gaps.set(key,{key,count:0,airport});
      gaps.get(key).count++;
    }
  }
  const atlas='atlas40/'+location(point,.2).replace('/','-');
  if(has(atlas)) {
    report.levels.atlas++;
    summary.base++;
    return .2;
  }
  summary.missing++;
  report.levels.missing++;
  if(report.absentExamples.length<10)report.absentExamples.push({airport,lon,lat});
  return 0;
}
for(const page of pages) {
  const rows=JSON.parse(gunzipSync(read(index[page]),{maxOutputLength:16*1024*1024}));
  for(const row of rows) {
    if(ids.has(row.id))throw Error('Duplicate airport: '+row.id);
    ids.add(row.id);
    report.fields++;
    const field=normalize(row),strip=chooseStrip(field,spec).strip;
    if(!strip)continue;
    report.eligible++;
    countries.add(field.country);
    const grid=localFrame(strip.origin);
    for(const inbound of [true,false]) {
      let lowest=Infinity;
      report.approaches++;
      // The same selected strip in both directions. Eleven final points,
      // counting each threshold once. No extrapolation to the entire city.
      for(let km=0;km<=10;km++) {
        const p=strip.at(inbound?-km*1000:strip.length+km*1000,0);
        lowest=Math.min(lowest,sample(grid.toGlobal({...p,y:0}),field.id,km));
      }
      if(lowest>=20)report.uninterrupted.fine++;
      if(lowest>=4)report.uninterrupted.medium++;
    }
  }
}
report.countries=countries.size;
if(gaps.size)report.gaps=[...gaps.values()].sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key));
console.log(JSON.stringify(report));
if(!report.fields||!report.approaches||report.levels.missing)process.exitCode=1;

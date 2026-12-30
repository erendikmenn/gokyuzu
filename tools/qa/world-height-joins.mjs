// node tools/qa/world-height-joins.mjs path/to/map.json [files.json|-] [map-dirs...]
// Offline. files.json resolves the survey parts as recorded by survey_index.py.
// Additional directories hold base stage binaries, named <content-id>.bin.
import { surveyFiles } from './world-survey-files.mjs';
import { gunzipSync } from 'node:zlib';
import { reliefSampler } from '../../src/maps/world/game-terrain.js';
import { decodeHeights } from '../../src/maps/world/survey-heights.js';

const {index,read,surveys}=await surveyFiles(process.argv.slice(2));
const pages=new Map(),cache=new Map();
for(let x=0;x<360;x++)for(let y=0;y<180;y++){
  const key='h52/'+x+'-'+y;
  const fine=index[key]??surveys?.range(key),source=fine||index['v1/dem/'+x+'/'+y+'.gz'];
  if(source)pages.set(y*360+x,{x,y,source,fine});
}
async function upload(cell) {
  if(cache.has(cell))return cache.get(cell);
  const buf=read(cell.source);
  const raw=cell.fine?new Uint8Array(await decodeHeights(buf)):gunzipSync(buf,{maxOutputLength:1200*1200*2});
  if(raw.byteLength!==1200*1200*2)throw Error('Height grid size');
  const data=new Uint16Array(raw.buffer,raw.byteOffset,1200*1200);
  if(cache.size>=8)cache.delete(cache.keys().next().value);
  cache.set(cell,data);
  return data;
}
const report={pages:pages.size,columns:0,rows:0,pairs:0,errors:0,maxDeltaMetres:0};
for(const cell of pages.values())for(const east of [true,false]) {
  const other=pages.get(east?cell.y*360+(cell.x+1)%360:(cell.y+1)*360+cell.x);
  if(!other)continue;
  const cells=Array.from({length:9},()=>({x:-1,y:-1,z:0})),tiles=[];
  for(const page of [cell,other]) {
    const {x,y}=page,slot=x%3+3*(y%3);
    cells[slot]={x,y,z:1};
    tiles[slot]=await upload(page);
  }
  const sample=reliefSampler({
    uRelief:{value:cells},uRegional:{value:new Float32Array(9)},uGlobalFade:{value:0},
    uPeakArea:{value:{w:0}},uHeadroom:{value:9000},
  },{tiles});
  if(east)report.columns++;else report.rows++;
  // Exclude the .004-degree corner blend, which depends on a third or
  // fourth field. Its partial and missing-page cases have separate tests.
  for(let i=5;i<=1195;i++) {
    const lat=90-other.y-(east?i/1200:0),lon=other.x-180+(east?0:i/1200);
    const dx=east?1e-8:0,dy=east?0:1e-8;
    const a=sample({lon:lon-dx,lat:lat+dy}),b=sample({lon:lon+dx,lat:lat-dy});
    const delta=Math.abs(a-b);
    report.pairs++;
    if(!Number.isFinite(delta)||delta>.10)report.errors++;
    if(delta>report.maxDeltaMetres){report.maxDeltaMetres=delta;report.worst={lon,lat,a,b};}
  }
}
console.log(JSON.stringify(report));
if(!report.pairs||report.errors)process.exitCode=1;

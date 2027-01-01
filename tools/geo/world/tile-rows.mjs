// List where the archive keeps the building tiles inside boxes:
//   node tile-rows.mjs ARCHIVE OUT.json WEST,SOUTH,EAST,NORTH... [--with FOLDER]...
// OUT.json maps osm/x-y to [hash, offset, length], also for tiles behind
// survey52 and planet53. The archive is only read.
import { writeFileSync } from 'node:fs';
import { openArchive,archiveCells,cellId } from './skyline-source.mjs';

const N=16384,args=process.argv.slice(2),supplements=[];
for(let i;(i=args.indexOf('--with'))>=0;)supplements.push(args.splice(i,2)[1]);
const [stage,output,...boxes]=args;
if(!boxes.length||supplements.includes(undefined))throw Error('Usage: tile-rows.mjs ARCHIVE OUT.json WEST,SOUTH,EAST,NORTH... [--with FOLDER]...');
const row=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*N/2),column=lon=>Math.floor((lon+180)*N/360);
const wanted=new Set();
for(const box of boxes) {
  const [west,south,east,north]=box.split(',').map(Number);
  if(![west,south,east,north].every(Number.isFinite)||west>=east||south>=north)throw Error('Invalid box '+box);
  for(let x=column(west);x<=column(east);x++)for(let y=row(north);y<=row(south);y++)wanted.add(cellId(x,y));
}
const archive=openArchive(stage,supplements),{tiles}=archiveCells(archive.index,archive.read,Infinity,wanted),rows={};
for(const id of [...wanted].sort((a,b)=>a-b))if(tiles.has(id))rows[`osm/${Math.floor(id/N)}-${id%N}`]=tiles.get(id);
archive.close();
writeFileSync(output,JSON.stringify(rows));
console.log(Object.keys(rows).length+' of '+wanted.size+' tiles');

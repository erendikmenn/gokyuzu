// Read every z14 building tile and skyline cell of a staged World archive,
// including the rows behind its "survey52" and "planet53" records.
import { openSync,readSync,closeSync,readFileSync,existsSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { nativeCell } from '../../../src/maps/world/native-areas.js';

export const cellId=(x,y)=>x*16384+y;
export const pageId=(x,y)=>x+y*2048;

function words(data,offset,count) {
  if(offset+count*4>data.length)throw Error('Truncated archive index');
  return Uint32Array.from({length:count},(_,i)=>data.readUInt32LE(offset+i*4));
}
const name=(data,offset)=>data.toString('hex',offset,offset+12);

// Inverse of planetId() in src/maps/world/planet-index.js.
export function planetCell(distance) {
  let x=0,y=0,t=distance;
  for(let n=1;n<16384;n*=2) {
    const right=(t>>>1)&1,down=(t^right)&1;
    if(!down) {
      if(right){x=n-1-x;y=n-1-y;}
      [x,y]=[y,x];
    }
    x+=n*right;y+=n*down;
    t=Math.floor(t/4);
  }
  return [x,y];
}

// Later folders win. A supplement may keep its blocks beside pages.json.
export function blockReader(folders) {
  const files=new Map();
  function find(hash) {
    if(!/^[0-9a-f]{24}$/.test(hash))throw Error('Invalid archive digest');
    for(const dir of folders.toReversed())for(const path of [join(dir,'map',hash+'.bin'),join(dir,hash+'.bin')])
      if(existsSync(path))return path;
    throw Error('Missing archive block '+hash);
  }
  function read([hash,start,length]) {
    let fd=files.get(hash);
    if(fd===undefined) {
      if(files.size>=64)close();
      files.set(hash,fd=openSync(find(hash)));
    }
    const data=Buffer.alloc(length);
    if(readSync(fd,data,0,length,start)!==length)throw Error('Truncated archive block '+hash);
    return data;
  }
  function close() {
    for(const fd of files.values())closeSync(fd);
    files.clear();
  }
  return {read,close};
}

function surveys(data,tiles,pages) {
  const rows=data.readUInt32LE(4),count=data.readUInt32LE(8);
  if(data.toString('latin1',0,4)!=='IWS2'||data.length!==12+count*12+rows*16)throw Error('Invalid survey index');
  const c=words(data,12+count*12,rows*4);
  let code=0;
  for(let i=0;i<rows;i++) {
    code+=c[i];
    const type=Math.floor(code/2**29);
    if(type!==0&&type!==6)continue;
    const x=(code>>>14)&32767,y=code&16383;
    const row=[name(data,12+c[rows+i]*12),c[rows*2+i],c[rows*3+i]];
    if(type)pages.set(pageId(x,y),row);
    else tiles.set(cellId(x,y),row);
  }
}

// Small vegetation and ocean tiles make up almost all of the planet. Leave
// them out before the rows are expanded, except under a published cell.
function planet(data,read,tiles,minBytes,wanted) {
  const leaves=data.readUInt32LE(4);
  if(data.toString('latin1',0,4)!=='P53D'||data.length!==8+leaves*24)throw Error('Invalid planet index');
  for(let i=0;i<leaves;i++) {
    const p=8+i*24,first=data.readUInt32LE(p),last=data.readUInt32LE(p+4);
    const leaf=gunzipSync(read([name(data,p+12),0,data.readUInt32LE(p+8)]));
    const rows=leaf.readUInt32LE(4),files=leaf.readUInt32LE(8);
    if(leaf.toString('latin1',0,4)!=='P53L'||leaf.length!==12+files*12+rows*20)throw Error('Invalid planet leaf');
    const c=words(leaf,12+files*12,rows*5);
    if(c[0]!==first||last>2**28||i&&first<data.readUInt32LE(p-20))throw Error('Invalid planet leaf');
    let end=0;
    for(let j=0;j<rows;j++) {
      const start=end+c[j];
      end=start+c[rows+j];
      const large=c[rows*4+j]>=minBytes;
      if(!large&&!wanted?.size)continue;
      const row=[name(leaf,12+c[rows*2+j]*12),c[rows*3+j],c[rows*4+j]];
      for(let k=start;k<end;k++) {
        const [x,y]=planetCell(k),id=cellId(x,y);
        // The game draws its own city there and never asks for the tile.
        if((large||wanted.has(id))&&!tiles.has(id)&&!nativeCell(x,y))tiles.set(id,row);
      }
    }
    if(end!==last)throw Error('Invalid planet leaf');
  }
}

/** Tiles and skyline pages in the order of precedence of stage-reader.js:
 * a direct row wins over survey52, which wins over planet53. */
export function archiveCells(index,read,minBytes=0,wanted=null) {
  const tiles=new Map(),pages=new Map();
  if(index.survey52)surveys(gunzipSync(read(index.survey52)),tiles,pages);
  for(const [key,row] of Object.entries(index)) {
    const match=/^(osm|skyline52)\/(\d+)-(\d+)$/.exec(key);
    if(!match)continue;
    const [x,y]=match.slice(2).map(Number),osm=match[1]==='osm',size=osm?16384:2048;
    if(x>=size||y>=size)throw Error('Invalid archive key '+key);
    if(osm)tiles.set(cellId(x,y),row);
    else pages.set(pageId(x,y),row);
  }
  if(index.planet53)planet(gunzipSync(read(index.planet53)),read,tiles,minBytes,wanted);
  return {tiles,pages};
}

/** Packed cells of a skyline page, byte for byte. */
export function pageCells(raw,id) {
  if(raw.length<9||raw.toString('latin1',0,4)!=='SKY1'||
     id!==undefined&&pageId(raw.readUInt16LE(4),raw.readUInt16LE(6))!==id)throw Error('Invalid skyline page');
  const cells=[];
  let i=9;
  for(let n=raw[8];n;n--) {
    if(i+5>raw.length)throw Error('Invalid skyline page');
    const end=i+5+raw.readUInt16LE(i+3);
    if(end>raw.length)throw Error('Invalid skyline page');
    cells.push(raw.subarray(i,end));
    i=end;
  }
  if(i!==raw.length)throw Error('Invalid skyline page');
  return cells;
}

/** Index and block reader of a stage with unpublished supplements on top.
 * A supplement holds pages.json (new rows), planet.json (new planet53), or both. */
export function openArchive(stage,supplements=[]) {
  const staged=JSON.parse(readFileSync(join(stage,'map.json'))),index={...staged},own=new Set();
  for(const dir of supplements) {
    const files=['pages.json','planet.json'].filter(f=>existsSync(join(dir,f)));
    if(!files.length)throw Error('No pages.json or planet.json in '+dir);
    for(const file of files)for(const [key,row] of Object.entries(JSON.parse(readFileSync(join(dir,file))))) {
      index[key]=row;
      if(/^osm\/\d+-\d+$/.test(key))own.add(cellId(...key.slice(4).split('-').map(Number)));
    }
  }
  return {index,staged,own,...blockReader([stage,...supplements])};
}

// Compact negative space for the World stream, in the same Galata grid as
// the original survey. Airport safety zones reserve space even at airports
// that don't have their own obstacle tiles. Nothing is fetched per object.
import fs from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import path from 'node:path';

const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const key=(i,j)=>i+'_'+j;
const record=(i,j)=>{
  const out=Buffer.alloc(132);
  out.writeInt16LE(i,0);out.writeInt16LE(j,2);
  return out;
};
function cell(tile,i,j) {
  const index=32*Math.min(31,Math.max(0,j))+Math.min(31,Math.max(0,i));
  tile[4+(index>>3)]|=1<<(index&7);
}
function tiles(index,base,buildings) {
  if(buildings)return index.obstacles.tiles;
  return read(path.join(base,index.trees)).tiles.map(({i,j})=>key(i,j));
}

function extract(buildings) {
  const ist='assets/ist/city',tr='assets/tr/city';
  const owned=new Set(tiles(read(ist+'/index.json'),ist,buildings));
  const out=new Map();
  for(const id of tiles(read(tr+'/index.json'),tr,buildings)) {
    if(owned.has(id))continue; // Istanbul is protected in full by its inset.
    const [i,j]=id.split('_').map(Number), tile=record(i,j);
    out.set(id,tile);
    if(buildings) {
      const raw=gunzipSync(fs.readFileSync(tr+'/obst/'+id+'.bin.gz'));
      const at=24+12*raw.readUInt32LE(12),w=raw.readUInt16LE(20);
      if(w!==250||raw.length<at+2*w*w)throw Error('Unexpected obstacle tile '+id);
      for(let z=0;z<w;z++)for(let x=0;x<w;x++) {
        const k=at+2*(z*w+x);
        if(raw[k]||raw[k+1])cell(tile,Math.floor((x+.5)*32/w),Math.floor((z+.5)*32/w));
      }
    } else {
      const raw=fs.readFileSync(tr+'/trees/'+id+'.bin');
      if(raw.length!==16+raw.readUInt32LE(12)*12)throw Error('Unexpected tree tile '+id);
      for(let k=16;k<raw.length;k+=12)
        cell(tile,Math.floor((raw.readFloatLE(k)-i*2000)/62.5),Math.floor((raw.readFloatLE(k+4)-j*2000)/62.5));
    }
  }
  return out;
}

function reserve(map,i,j) {
  const x=Math.floor(i/32),z=Math.floor(j/32),id=key(x,z);
  let tile=map.get(id);
  if(!tile)map.set(id,tile=record(x,z));
  cell(tile,i-32*x,j-32*z);
}

// Scan convert the airport polygons. Mark the edges as well, so narrow
// service roads which fit between two scanlines are never filled with trees.
function airport(map,polygon) {
  const points=polygon.map(([x,z])=>[x/31.25,z/31.25]);
  let min=Infinity,max=-Infinity;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const [x,z]=points[i],[u,v]=points[j];
    min=Math.min(min,z);max=Math.max(max,z);
    const n=Math.ceil(Math.hypot(u-x,v-z)*2);
    for(let k=0;k<n;k++)reserve(map,Math.floor(x+(u-x)*k/n),Math.floor(z+(v-z)*k/n));
  }
  for(let row=Math.floor(min);row<=max;row++) {
    const h=row+.5,cuts=[];
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const [x,z]=points[i],[u,v]=points[j];
      if((z>h)!==(v>h))cuts.push(x+(u-x)*(h-z)/(v-z));
    }
    cuts.sort((a,b)=>a-b);
    for(let k=1;k<cuts.length;k+=2)
      for(let i=Math.floor(cuts[k-1]);i<=cuts[k];i++)reserve(map,i,row);
  }
}

export function worldOccupancy() {
  const blocks=extract(true),trees=extract(false);
  const airports=read('assets/tr/airports/exclusions.json').airports;
  for(const field of Object.values(airports))for(const polygon of field.zones)airport(blocks,polygon);
  const header=Buffer.alloc(8);
  header.writeUInt32LE(blocks.size);header.writeUInt32LE(trees.size,4);
  const data=gzipSync(Buffer.concat([header,...blocks.values(),...trees.values()]),{level:6});
  const bridges=Object.values(read('data/tr/bridges.json').bridges)
    .map(({x,z,s0,s1,heading,bend})=>({x,z,s0,s1,heading,bend}));
  return {encoded:data.toString('base64'),bridges};
}

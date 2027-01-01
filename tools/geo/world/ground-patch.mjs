#!/usr/bin/env node
// Copernicus GLO-30 heights for the low patches in summit-layer.js: steep
// coasts and lake shores, where the 90 m pages climb out of the water.
//   node tools/geo/world/ground-patch.mjs <World data URL> <out dir> [patch…]
// The World data gives the map's water outlines (osm/). Sea goes down to zero
// and a lake to its own level, so the shore in the heights follows the shore
// on the map. Writes <patch>.gz: the residuals of a left + up - corner
// prediction, high bytes first. stage.cjs takes them from .cache/peaks.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { readWorldIndex, stageReader } from '../../../src/maps/world/stage-reader.js';
import { patches } from '../../../src/maps/world/summit-layer.js';

const Z=16384,LAKE=200; // tiles round the equator, fewest posts of a lake

async function bytes(url,from,length) {
  const res=await fetch(url,{headers:{Range:`bytes=${from}-${from+length-1}`}});
  if(res.status!==206)throw Error('HTTP '+res.status+' '+url);
  return Buffer.from(await res.arrayBuffer());
}

/** One degree of the open Copernicus bucket, read by blocks. Post (0,0) lies
 * on the north-west corner. */
async function openDegree(south,west) {
  const name=`Copernicus_DSM_COG_10_${south<0?'S':'N'}${String(Math.abs(south)).padStart(2,'0')}_00_`
    +`${west<0?'W':'E'}${String(Math.abs(west)).padStart(3,'0')}_00_DEM`;
  const url=`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`;
  const head=await bytes(url,0,65536),tags={};
  if(head.toString('latin1',0,2)!=='II'||head.readUInt16LE(2)!==42)throw Error('TIFF header');
  const first=head.readUInt32LE(4);
  for(let i=0,at=first+2;i<head.readUInt16LE(first);i++,at+=12) {
    const type=head.readUInt16LE(at+2),count=head.readUInt32LE(at+4),size={3:2,4:4}[type];
    if(!size)continue;
    const from=count*size>4 ? head.readUInt32LE(at+8) : at+8;
    tags[head.readUInt16LE(at)]=Array.from({length:count},(_,k)=>
      size===2 ? head.readUInt16LE(from+2*k) : head.readUInt32LE(from+4*k));
  }
  const [width]=tags[256],[height]=tags[257],[tw]=tags[322],[th]=tags[323];
  const packed=tags[259][0];
  if(height!==3600||tags[258][0]!==32||tags[317]?.[0]!==3||(packed!==8&&packed!==32946))throw Error('TIFF layout');
  const across=Math.ceil(width/tw),blocks=new Map();
  async function block(c,r) {
    const k=r*across+c,raw=zlib.inflateSync(await bytes(url,tags[324][k],tags[325][k]));
    const out=new Float32Array(tw*th),view=new DataView(out.buffer);
    for(let y=0;y<th;y++) {
      const line=raw.subarray(y*tw*4,(y+1)*tw*4);
      for(let i=1;i<line.length;i++)line[i]=line[i]+line[i-1]&255;
      for(let x=0;x<tw;x++)for(let b=0;b<4;b++)view.setUint8((y*tw+x)*4+3-b,line[b*tw+x]);
    }
    return out;
  }
  return {width,height,async load(x0,y0,x1,y1) {
    for(let r=Math.floor(y0/th);r<=Math.floor(y1/th);r++)for(let c=Math.floor(x0/tw);c<=Math.floor(x1/tw);c++)
      blocks.set(r*across+c,await block(c,r));
  },post:(x,y)=>blocks.get(Math.floor(y/th)*across+Math.floor(x/tw))[y%th*tw+x%tw]};
}

async function survey([lat,lon,r],size) {
  const south=Math.floor(lat),west=Math.floor(lon);
  if(lat-r<south||lat+r>south+1||lon-r<west||lon+r>west+1)throw Error('A patch stays inside one degree');
  const dem=await openDegree(south,west),out=new Float32Array(size*size);
  const column=i=>(lon-r+2*r*(i+.5)/size-west)*dem.width,line=j=>(south+1-lat-r+2*r*(j+.5)/size)*dem.height;
  await dem.load(Math.floor(column(0)),Math.floor(line(0)),Math.ceil(column(size-1)),Math.ceil(line(size-1)));
  for(let j=0;j<size;j++)for(let i=0;i<size;i++) {
    // Whole posts stay whole: the centre of a patch is chosen for that.
    // Columns above 50 degrees are wider than a patch's and interpolate.
    const x=Math.round(column(i)*1e6)/1e6,y=Math.round(line(j)*1e6)/1e6,a=Math.floor(x),b=Math.floor(y),s=x-a,t=y-b;
    const row=k=>s ? dem.post(a,k)*(1-s)+dem.post(a+1,k)*s : dem.post(a,k);
    out[j*size+i]=t ? row(b)*(1-t)+row(b+1)*t : row(b);
  }
  return out;
}

/** 1 for sea and 2 for lakes at the posts of a patch, from the map's outlines. */
async function water([lat,lon,r],size,reader) {
  const out=new Uint8Array(size*size);
  const tileX=v=>(v+180)/360*Z,tileY=v=>(1-Math.asinh(Math.tan(v*Math.PI/180))/Math.PI)/2*Z;
  const column=x=>(x/Z*360-180-lon+r)/(2*r)*size-.5,at=j=>tileY(lat+r-2*r*(j+.5)/size);
  const jobs=[];
  for(let y=Math.floor(at(0));y<=Math.floor(at(size-1));y++)
    for(let x=Math.floor(tileX(lon-r));x<=Math.floor(tileX(lon+r));x++)jobs.push([x,y]);
  let missing=0;
  async function work() {
    for(let job;(job=jobs.pop());) {
      const [x,y]=job,raw=await reader.bytes(`osm/${x}-${y}`);
      // Not in the archive: no map features there. A failed read throws.
      if(!raw) { missing++;continue; }
      const data=Buffer.from(raw),{layers}=new VectorTile(new PbfReader(data[0]===31 ? zlib.gunzipSync(data) : data));
      for(let k=0;k<layers.water?.length;k++) {
        const f=layers.water.feature(k),kind={ocean:1,lake:2}[f.properties.class];
        if(kind)fill(f.loadGeometry(),f.extent,x,y,kind);
      }
    }
  }
  function fill(rings,extent,x,y,kind) {
    for(let j=0;j<size;j++) {
      const v=(at(j)-y)*extent;
      if(v<0||v>=extent)continue;
      const cuts=[];
      for(const ring of rings)for(let i=1;i<ring.length;i++) {
        const a=ring[i-1],b=ring[i];
        if((a.y>v)!==(b.y>v))cuts.push(a.x+(b.x-a.x)*(v-a.y)/(b.y-a.y));
      }
      cuts.sort((a,b)=>a-b);
      for(let i=0;i+1<cuts.length;i+=2) {
        const from=Math.max(0,cuts[i]),to=Math.min(extent,cuts[i+1]);
        const first=Math.max(0,Math.ceil(column(x+from/extent))),last=Math.min(size-1,Math.floor(column(x+to/extent)));
        for(let c=first;c<=last;c++)out[j*size+c]=kind;
      }
    }
  }
  await Promise.all(Array.from({length:8},work));
  return {mask:out,missing};
}

/** Lower the posts on the map's water. Nothing is raised. */
export function settle(heights,mask,size) {
  const seen=new Uint8Array(mask.length);
  let sea=0,lake=0;
  for(let start=0;start<mask.length;start++) {
    if(mask[start]===1) { if(heights[start]>0) { heights[start]=0;sea++; } continue; }
    if(mask[start]!==2||seen[start])continue;
    const body=[start];
    seen[start]=1;
    for(let k=0;k<body.length;k++) {
      const p=body[k],x=p%size;
      for(const q of [x&&p-1,x<size-1&&p+1,p-size,p+size])
        if(q>0&&q<mask.length&&mask[q]===2&&!seen[q]) { seen[q]=1;body.push(q); }
    }
    if(body.length<LAKE)continue;
    const level=Float32Array.from(body,p=>heights[p]).sort()[body.length>>1];
    for(const p of body)if(heights[p]>level) { heights[p]=level;lake++; }
  }
  return {sea,lake};
}

export function pack(heights,size,step) {
  const n=size*size,out=new Uint8Array(2*n),value=i=>Math.round((heights[i]+500)/step);
  for(let j=0,i=0;j<size;j++)for(let x=0;x<size;x++,i++) {
    const left=x ? value(i-1) : 0,up=j ? value(i-size) : 0,corner=x&&j ? value(i-size-1) : 0;
    const d=value(i)-left-up+corner,code=d<0 ? -2*d-1 : 2*d;
    if(code>65535||value(i)*step>4095.5||value(i)<0)throw Error('Height range');
    out[i]=code>>8;
    out[n+i]=code&255;
  }
  return out;
}

if(process.argv[1]===import.meta.filename) {
  const [base,dir,...names]=process.argv.slice(2),url=new URL(base);
  const {index}=await readWorldIndex(new URL('map.json',url).href),reader=stageReader(index,url);
  await reader.openSurveys();
  await reader.openPlanet();
  fs.mkdirSync(dir,{recursive:true});
  for(const [name,patch] of Object.entries(patches)) {
    if(!patch[3]||(names.length&&!names.includes(name)))continue;
    const size=Math.round(patch[2]*7200),heights=await survey(patch,size);
    const {mask,missing}=await water(patch,size,reader),moved=settle(heights,mask,size);
    const data=zlib.gzipSync(pack(heights,size,patch[3]),{level:9}),top=heights.reduce((a,b)=>Math.max(a,b));
    fs.writeFileSync(path.join(dir,name+'.gz'),data);
    console.log(name,size,'posts, top',Math.round(top),'m, lowered at sea',moved.sea,'in lakes',moved.lake,
      'tiles without map data',missing,'bytes',data.length);
  }
}

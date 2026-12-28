// node tools/qa/world-canopy-water.mjs path/to/map.json [files.json|-] [map-dirs...]
// By default inspect every staged z14 vector tile. SAMPLE=10000 selects
// evenly spaced members of the sorted inventory for a shorter repeat.
import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { inflateLimited } from '../../src/maps/world/deflate.js';
import { cityZones } from '../../src/maps/world/city-zones.js';
import { footprints } from '../../src/maps/world/city-footprints.js';
import { canopy } from '../../src/maps/world/city-canopy.js';
import { surveyFiles } from './world-survey-files.mjs';

const {index,surveys,read,raw}=await surveyFiles(process.argv.slice(2));
// readSurveys has already validated sizes, codes, ordering and offsets.
// Enumerate only the first layer, z14 OSM, in the survey52 delta table.
const keys=new Set(Object.keys(index).filter(key=>/^osm\/\d+-\d+$/.test(key)));
if(raw){
  const dv=new DataView(await inflateLimited(raw,24*1024**2));
  const start=12+12*dv.getUint32(8,true);
  let id=0;
  for(let i=0;i<surveys.count;i++){
    id+=dv.getUint32(start+4*i,true);
    if(id>>>29)break;
    keys.add('osm/'+(id>>>14)+'-'+(id&16383));
  }
}
const list=[...keys].sort(),limit=Number(process.env.SAMPLE??list.length);
if(!Number.isSafeInteger(limit)||limit<1||!list.length)throw Error('Expected a non-empty vector sample');
const count=Math.min(limit,list.length);
const result={available:list.length,tiles:0,withTrees:0,roots:0,removed:0,backfilled:0,wet:0,dryLost:0,errors:[]};

// Independent oracle: no row index, sorted spans, grid centre or GPU
// masks. Intersect rays with the original feature and test the nearest
// point of each line segment, including round caps, in physical metres.
function waterAt(layers,span) {
  const areas=[],strokes=[];
  for(const layer of [layers.water,layers.waterway]) {
    if(!layer)continue;
    const scale=span/layer.extent;
    for(let i=0;i<layer.length;i++) {
      const f=layer.feature(i),tags=f.properties;
      if(f.type<2||tags.brunnel==='tunnel'||tags.intermittent===1)continue;
      const rings=f.loadGeometry();
      if(f.type===3) {
        let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
        for(const ring of rings)for(const v of ring) {
          x0=Math.min(x0,v.x);x1=Math.max(x1,v.x);
          y0=Math.min(y0,v.y);y1=Math.max(y1,v.y);
        }
        areas.push({rings,x0,x1,y0,y1,scale});
      }else{
        const r=tags.class==='river'?5.5:tags.class==='canal'?3:1;
        for(const path of rings)for(let j=1;j<path.length;j++) {
          const x=path[j-1].x*scale,y=path[j-1].y*scale;
          const u=path[j].x*scale,v=path[j].y*scale;
          const dx=u-x,dy=v-y,sq=dx*dx+dy*dy;
          if(!sq)continue;
          strokes.push({x,y,dx,dy,sq,r,x0:Math.min(x,u)-r,x1:Math.max(x,u)+r,y0:Math.min(y,v)-r,y1:Math.max(y,v)+r});
        }
      }
    }
  }
  return (px,pz)=>{
    for(const area of areas){
      const x=px/area.scale,y=pz/area.scale;
      if(x<area.x0||x>area.x1||y<area.y0||y>area.y1)continue;
      let wet=false;
      for(const ring of area.rings)for(let i=ring.length-1,j=0;j<ring.length;i=j++) {
        const a=ring[i],b=ring[j];
        if((a.y>y)!==(b.y>y)&&x-a.x<(b.x-a.x)*(y-a.y)/(b.y-a.y))wet=!wet;
      }
      if(wet)return true;
    }
    for(const s of strokes) {
      if(px<s.x0||px>s.x1||pz<s.y0||pz>s.y1)continue;
      const u=px-s.x,v=pz-s.y;
      const t=Math.max(0,Math.min(1,(u*s.dx+v*s.dy)/s.sq));
      if(Math.hypot(u-t*s.dx,v-t*s.dy)<=s.r)return true;
    }
    return false;
  };
}

function inspect(key) {
  const raw=read(index[key]??surveys.range(key));
  const bytes=raw[0]===31?gunzipSync(raw,{maxOutputLength:32*1024**2}):raw;
  const {layers}=new VectorTile(new PbfReader(bytes));
  result.tiles++;
  if(!layers.landcover)return;
  const [x,y]=key.slice(4).split('-').map(Number);
  const lat=Math.atan(Math.sinh(Math.PI*(1-(y+.5)/8192)))*180/Math.PI;
  const span=40030228.88*Math.cos(lat*Math.PI/180)/16384,job={x,y,lat,size:768};
  const zones=cityZones(layers,span);
  if(!zones.vegetation.some(Boolean))return;
  footprints(layers.building,span,x,y,zones);
  const unfiltered=canopy({...zones,submerged:undefined},job);
  if(!unfiltered)return;
  const kept=canopy(zones,job),water=waterAt(layers,span);
  const a=new DataView(unfiltered.buffer),b=kept&&new DataView(kept.buffer);
  const old=a.getUint32(12,true),live=b?b.getUint32(12,true):0;
  result.withTrees++;result.roots+=live;
  // The stable worker order may fill a released quota from later dry
  // records. Confirm the roots that remained did not change species/tint.
  for(let i=0,j=0;i<old||j<live;i++){
    const appended=i>=old,ai=16+i*12,bi=16+j*12;
    const active=appended||j<live&&a.getUint32(ai)===b.getUint32(bi)&&a.getUint32(ai+4)===b.getUint32(bi+4);
    if(appended)result.backfilled++;
    if(active){
      if(!appended&&a.getUint32(ai+8)!==b.getUint32(bi+8))throw Error('Tree changed in '+key);
      j++;
    }else result.removed++;
    const view=appended?b:a,off=appended?bi:ai;
    const px=view.getFloat32(off,true)+span*.5,pz=view.getFloat32(off+4,true)+span*.5;
    if(water(px,pz)!==active)continue;
    if(active)result.wet++;else result.dryLost++;
    if(result.errors.length<12)result.errors.push({key,px,pz,active});
  }
}
for(let i=0;i<count;i++)inspect(list[Math.floor((i+.5)*list.length/count)]);
console.log(JSON.stringify(result));
if(!result.roots||result.wet||result.dryLost)process.exitCode=1;

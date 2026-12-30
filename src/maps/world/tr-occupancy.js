import { loadCode } from '../../core/load-code.js';
import { featureSeed } from './city-styles.js';
import { assetsAt } from '../tr-grid.js';

// Two 32x32 masks, on the obstacle grid (1 km) and the vegetation grid
// (2 km). Coordinates can be negative on both axes. The Galata extent
// fits in [-300,1445] by [-205,730] km, so row keys cannot collide.
export function decodeOccupancy(buffer,bridges=[]) {
  const data=new DataView(buffer),bytes=new Uint8Array(buffer);
  const walls=data.getUint32(0,true),woods=data.getUint32(4,true);
  if(8+(walls+woods)*132!==bytes.length)throw Error('Invalid district mask');
  let at=8;
  function layer(n,size) {
    const slots=new Map();
    for(let k=0;k<n;k++,at+=132)
      slots.set(data.getInt16(at,true)+4096*data.getInt16(at+2,true),at+4);
    return (x,z)=>{
      if(Math.abs(x)>1800000||Math.abs(z)>900000)return false;
      const i=Math.floor(x/size),j=Math.floor(z/size);
      const p=slots.get(i+4096*j);
      if(!p)return false;
      const cell=Math.floor((x-i*size)*32/size)+32*Math.floor((z-j*size)*32/size);
      return !!(bytes[p+(cell>>3)]&(1<<(cell&7)));
    };
  }
  return {building:layer(walls,1000),tree:layer(woods,2000),bridges};
}

let ready;
async function read() {
  const {default:bits}=await loadCode(() => import('./tr-occupancy-data.js'));
  if(!bits)return null;
  const {encoded,bridges}=bits;
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  if(typeof DecompressionStream==='function') {
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return decodeOccupancy(await new Response(stream).arrayBuffer(),bridges);
  }
  const {gunzipSync}=await loadCode(() => import('three/addons/libs/fflate.module.js'));
  return decodeOccupancy(gunzipSync(bytes).buffer,bridges);
}

// One small lazy request per flight. An unavailable mask must never hide
// the original pack or permit duplicate geometry over a surveyed town.
export function trOccupancy() {
  return ready??=read().catch(error=>{ready=null;throw error;});
}

export function outsideInset(x,z,margin=0) {
  return !assetsAt(x,z)||!assetsAt(x-margin,z-margin)||!assetsAt(x+margin,z+margin);
}

// The OSM woodland polygons can span both a wooded valley and its
// exposed rock faces. Thin the stand progressively on the native DEM,
// using the survey coordinates so a flight-grid rebase cannot reshuffle it.
export function steepTree(terrain,x,z) {
  const a=terrain.getHeight(x+12,z)-terrain.getHeight(x-12,z);
  const b=terrain.getHeight(x,z+12)-terrain.getHeight(x,z-12);
  const grade2=(a*a+b*b)/576;
  const start=.45*.45,end=.95*.95;
  if(grade2<=start)return false;
  if(grade2>=end)return true;
  return featureSeed(Math.floor(x),Math.floor(z))/4294967296<(grade2-start)/(end-start);
}

export function regionalDetails(pack,mask) {
  // view is re-written in place as the flight grid follows the aircraft.
  const e=pack.view.elements,terrain=pack.terrain;
  const sites=(pack.local.landmarks?.landmarks||[]).filter(p=>p.kind!=='bridge'&&!assetsAt(p.x,p.z));
  const spans=mask.bridges.map(b=>({...b,s:Math.sin(b.heading),c:Math.cos(b.heading),
    width:100+Math.max(0,...b.bend.map(pair=>Math.abs(pair[1])))}));
  function crossing(x,z) {
    for(const b of spans) {
      const u=x-b.x,v=z-b.z,d=u*b.s-v*b.c;
      if(d>b.s0-150&&d<b.s1+150&&Math.abs(u*b.c+v*b.s)<b.width)return true;
    }
    return false;
  }
  function excludes(x,z,tree) {
    const u=e[0]*x+e[8]*z+e[12],v=e[2]*x+e[10]*z+e[14];
    if(assetsAt(u,v)||mask.building(u,v)||(tree&&mask.tree(u,v))||crossing(u,v))return true;
    // Protect slivers along a survey cell edge as well as its centre.
    if(!tree&&(mask.building(u-7,v)||mask.building(u+7,v)||mask.building(u,v-7)||mask.building(u,v+7)))return true;
    for(const p of sites)if((p.x-u)**2+(p.z-v)**2<Math.max(100,p.excludeRadius||0)**2)return true;
    return terrain.isWater(u,v)||!!tree&&steepTree(terrain,u,v);
  }
  return {
    excludes,
    height(x,z) {return terrain.getHeight(e[0]*x+e[8]*z+e[12],e[2]*x+e[10]*z+e[14]);},
    bridge(x,z) {
      const u=e[0]*x+e[8]*z+e[12],v=e[2]*x+e[10]*z+e[14];
      return !!assetsAt(u,v)||crossing(u,v);
    },
  };
}

// Six places where the survey took a roof or a pit for the ground. The list
// must stay there: no runway near, every other sample bit for bit, and one
// height for the picture, the flight model and the houses.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { card, net, quality, seconds } from './small-world.mjs';
import { repairRelief, repairs } from '../src/maps/world/relief-repairs.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { createWorldAirports, distanceM } from '../src/maps/world-airports/index.js';
import { createSFWorld } from '../src/world-sf/index.js';

const {toHalfFloat,fromHalfFloat}=THREE.DataUtils,north=92.66;
const page=metres=>new Uint16Array(1200*1200).fill(toHalfFloat(metres));
const cell=([lat,lon])=>[Math.floor(lon+180),Math.floor(90-lat)];
const centre=([lat,lon],[x,y])=>[(lon+180-x)*1200,(90-lat-y)*1200,north*Math.cos(lat*Math.PI/180)];
assert.deepEqual(repairs.map(r=>r[4]),[46,48,39,26,10.5,10],'street level at the six places');
// Metres from a point to the plan of a landmark. Flinders Street Station is
// 300 m long and needs its repair 80 m from the middle.
const outside=({lat,lon,bearing,bounds},r)=>{
  const a=bearing*Math.PI/180,e=(r[1]-lon)*Math.cos(lat*Math.PI/180)*111195,s=(lat-r[0])*111195;
  return Math.hypot(Math.max(0,Math.abs(e*Math.cos(a)+s*Math.sin(a))-bounds[0]),Math.max(0,Math.abs(s*Math.cos(a)-e*Math.sin(a))-bounds[1]));
};
for(const r of repairs) {
  // A mistyped place would level a neighbourhood that needs no repair. The
  // second limit holds along the long side of a station or a stadium.
  assert.ok(landmarkSites.some(s=>outside(s,r)<20&&distanceM(s,{lat:r[0],lon:r[1]})<90),'a landmark stands at '+r.slice(0,2));
  const [,,flat,slope,level]=r,c=cell(r),[u,v,east]=centre(r,c),data=repairRelief(page(level+40),...c);
  const at=(e,s)=>fromHalfFloat(data[Math.round(v+s/north)*1200+Math.round(u+e/east)]);
  assert.ok(Math.abs(at(0,0)-level)<.1,'level in the middle');
  for(const [e,s] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    assert.ok(Math.abs(at(e*(flat-70),s*(flat-70))-level)<.1,'level under the building');
    assert.ok(Math.abs(at(e*(flat+slope+70),s*(flat+slope+70))-level-40)<.1,'own height beyond the slope');
  }
  // The towers of Sydney raise whole blocks: a shorter slope there is a ramp.
  assert.ok(slope>=92&&flat+slope<=520,'one place, no step between two samples');
}

// Every page of the world with a survey full of odd bits, signs, infinities
// and NaN. Only samples inside a listed circle may differ.
const odd=Uint16Array.from({length:1200*1200},(_,i)=>Math.imul(i,40503)>>>7),work=odd.slice();
const touched=new Set(repairs.map(r=>String(cell(r))));let changed=0;
for(let y=0;y<180;y++)for(let x=0;x<360;x++) {
  assert.equal(repairRelief(work,x,y),work);
  const own=touched.has(x+','+y);
  if(!own) {
    if(x%40===0||Math.abs(x-296)<3&&Math.abs(y-50)<3)assert.ok(Buffer.from(work.buffer).equals(Buffer.from(odd.buffer)),`page ${x}/${y} keeps its bytes`);
    continue;
  }
  const inside=repairs.filter(r=>String(cell(r))===x+','+y).map(r=>[...centre(r,[x,y]),r[2]+r[3]]);
  for(let i=0;i<work.length;i++)if(work[i]!==odd[i]) {
    changed++;
    assert.ok(inside.some(([u,v,east,reach])=>Math.hypot((i%1200-u)*east,((i/1200|0)-v)*north)<reach),'outside every listed circle');
  }
  work.set(odd);
}
assert.ok(Buffer.from(work.buffer).equals(Buffer.from(odd.buffer)),'no other page on earth changes');
assert.ok(changed>20&&changed<350,'few samples: '+changed);

// The nearest airfields, closed ones too (OurAirports). Runways end within
// 3 km of these points and the last 1.8 km round a field is graded anyway.
// A new repair needs its own line here.
const fields={ZBBB:[39.958592,116.256765],ZBAA:[40.077349,116.596702],'CN-0006':[40.1491661,116.3213882],'CN-0445':[39.782158,116.386299],YSSY:[-33.946111,151.177222],YMEN:[-37.7281,144.901993]};
const nearest=['ZBBB','ZBBB','CN-0445','YSSY','YMEN','YMEN'];
assert.equal(nearest.length,repairs.length,'name the nearest field of every repair');
// Sydney airport is the closest: its nearest runway ends 7.2 km from the
// Queen Victoria Building. Helipads have no runway and are not graded.
const point=([lat,lon])=>({lat,lon}),clear=6500;
repairs.forEach((r,i)=>{
  const far=Object.entries(fields).map(([id,p])=>[distanceM(point(r),point(p)),id]).sort((a,b)=>a[0]-b[0])[0];
  assert.equal(far[1],nearest[i]);assert.ok(far[0]-r[2]-r[3]>clear,far[1]+' is too near');
});
// With the airport data at hand ask for every runway on earth near a repair.
const root=process.env.WORLD_AIRPORTS||'.cache/world-airports/';
if(existsSync(root+'manifest.json')) {
  const db=createWorldAirports({baseURL:root,loadJSON:async path=>JSON.parse(readFileSync(path))});
  for(const r of repairs)for(const f of await db.nearby({...point(r),radiusKm:30,limit:750}))
    if(f.runways.length)for(const p of [f,...f.runways.flatMap(w=>[w.a,w.b]).filter(Boolean)])assert.ok(distanceM(point(r),p)-r[2]-r[3]>clear,f.id+' is too near');
  console.log('PASS no runway of the catalog within 6.5 km of a repair');
} else console.log('SKIP airport catalog');

// The whole game at the stadium: the array which goes to the graphics card is
// the one the flight model and the landmarks ask. The houses get the same
// terrain.getHeight (game-terrain.js).
globalThis.matchMedia=()=>({matches:false});
globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>{}})})};
THREE.TextureLoader.prototype.load=()=>new THREE.Texture();
globalThis.irtifaStage={};globalThis.irtifaEarth='earth.webp';globalThis.irtifaWorldLive=true;
for(const name of ['assets/sf/terrain/detail.png','assets/sf/terrain/waves.png','earth.webp'])net.files.set(name,new Uint8Array(8));
const stadium=repairs[0],[x,y]=cell(stadium),raw=page(46),[u,v,east]=centre(stadium,[x,y]);
for(let j=-3;j<=3;j++)for(let i=-4;i<=4;i++)raw[Math.round(v+j)*1200+Math.round(u+i)]=toHalfFloat(91);
const packed=gzipSync(raw),around=gzipSync(page(46)),id=`v1/dem/${x}/${y}.gz`,pages=[];
globalThis.irtifaSurface=async key=>key===id?packed:key.startsWith('v1/dem/')?around:null;
const renderer=card();
renderer.copyTextureToTexture=(src,dest,region,at)=>{ if(dest.isDataArrayTexture&&src.image.width===1200)pages[at.z]=src.image.data; };
const origin={lat:stadium[0],lon:stadium[1]},scale=[111195*Math.cos(origin.lat*Math.PI/180),111195];
const utm={inv:(e,n)=>({lon:origin.lon+e/scale[0],lat:origin.lat+n/scale[1]}),fwd:(lon,lat)=>[(lon-origin.lon)*scale[0],(lat-origin.lat)*scale[1]]};
const map={id:'world',region:{origin,originUTM:[0,0]},field:{id:'TEST',elevationM:46},utm};
const centerField={x:20000,z:0},strip={id:'09/27',elevation:46,width:45,length:3000,ends:[
  {x:18500,z:0,ident:'09',headingTrue:90},{x:21500,z:0,ident:'27',headingTrue:270}]};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(55,1,.5,1e5);
const world=await createSFWorld({renderer,scene,camera,map,slowLine:null,focus:{x:0,z:0},night:false,
  runways:{airports:[{icao:'TEST',elevation:46,center:centerField,runways:[strip]}]},quality:quality('low',14,{shadows:false})});
world.setPlayable();camera.position.set(0,300,0);
await seconds(1);world.update(2,camera);await seconds(1);world.update(2,camera);
const drawn=pages[x%3+3*(y%3)];assert.ok(drawn,'the page reached the graphics card');
const uploaded=(i,j)=>fromHalfFloat(drawn[j*1200+i]);
assert.equal(fromHalfFloat(raw[Math.round(v)*1200+Math.round(u)]),91,'the survey had the roof');
for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++) {
  const a=Math.round(u)+i,b=Math.round(v)+j,p={lon:x-180+a/1200,lat:90-y-b/1200};
  const [e,n]=utm.fwd(p.lon,p.lat);
  assert.ok(Math.abs(world.getGroundHeight(e,-n)-uploaded(a,b))<.05,`flight and picture agree at ${i}/${j}`);
  assert.ok(Math.abs(world.terrain.getHeight(e,-n)-uploaded(a,b))<.05,'terrain.getHeight');
}
assert.ok(Math.abs(world.getGroundHeight(0,0)-46)<.1,'level under the stadium');
const nest=scene.getObjectByName('world-landmark-birds-nest');assert.ok(nest&&Math.abs(nest.position.y-46)<.1,'the stadium stands on the level ground: '+nest?.position.y);
assert.equal(world.getGroundHeight(20000,0),46,'the runway keeps its elevation');
console.log('PASS repaired survey heights: level ground, all other samples, runways, one height for picture, flight and landmarks');
process.exit(0);

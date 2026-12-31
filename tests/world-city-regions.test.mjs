// Country building sets: who gets one, what a building looks like there,
// and that the set of only one country is copied, whole or not at all.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {cells,named,styleFor,layerName} from '../src/maps/world/city-styles.js';
import {regions,regionAt,leftRegion,regionalHeight,regionalLayer,fallbacks,regionalSkyline} from '../src/maps/world/city-regions.js';
import {spareLayers,sheetLayers,regionalFolder,fillRegion} from '../src/maps/world/city-regional.js';
import {cityMaterials} from '../src/maps/world/city-materials.js';
import {footprints} from '../src/maps/world/city-footprints.js';
import {cityZones} from '../src/maps/world/city-zones.js';

assert.equal(regionalLayer,cells.length,'regional cells follow the shared atlas');
assert.equal(spareLayers.length,8);
assert.ok(spareLayers.every((i,n)=>cells[i].name===fallbacks[n]));
assert.equal(new Set(regions.map(r=>r.id)).size,regions.length);

function webp(path) {
  const b=readFileSync(path);
  assert.equal(b.toString('latin1',0,4)+b.toString('latin1',8,16),'RIFFWEBPVP8 ',path);
  return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
}
for(const r of regions) {
  assert.equal(r.cells.length,8,r.id);
  for(const [i,c] of r.cells.entries()) {
    assert.equal(c.index,cells.length+i);
    assert.ok(named[c.side],c.name+' has a windowless side');
    // The stand-in shows for a moment with the same coordinates.
    const f=named[fallbacks[i]];
    assert.ok(Math.abs(c.width/f.width-1)<.3&&Math.abs(c.height/f.height-1)<.35,c.name+' repeats like '+f.name);
    assert.equal(c.floors,f.floors,c.name);
    // Pure white on layer 43 is the flag of a native map.
    for(const t of c.tints)assert.ok(t.length===3&&t.every(v=>Number.isInteger(v)&&v>=0&&v<=250),c.name);
  }
  for(const use of ['old','modern','houses','commerce','civic'])
    assert.ok(r[use].length&&r[use].every(c=>c&&c.index<cells.length+6),r.id+' '+use);
  assert.ok(r.age>=0&&r.age<=1&&r.rear?.index>=cells.length&&r.pitched.every(v=>v>0),r.id+' complete');
  let bytes=0;
  for(const cell of [512,256,128])for(const k of ['albedo','mat','nrm']) {
    const path=new URL('../'+regionalFolder(r.id,cell)+k+'.webp',import.meta.url);
    assert.ok(existsSync(path),path.pathname);
    assert.deepEqual(webp(path),[cell*4,cell*2]);
    if(cell===512)bytes+=statSync(path).size;
  }
  assert.ok(bytes<1.2e6,r.id+' is a small download: '+bytes);
}

// Where the sets apply. Rough outlines, but the neighbours' cities stay out.
const italy=regions.find(r=>r.id==='italy');
const at=(lat,lon)=>regionAt(lat,lon)?.id;
for(const [name,lat,lon] of [['Roma',41.9,12.48],['Milano',45.46,9.19],['Napoli',40.85,14.26],['Palermo',38.12,13.36],
  ['Cagliari',39.22,9.12],['Venezia',45.44,12.33],['Torino',45.07,7.69],['Bari',41.12,16.87],['Trieste',45.65,13.77],['Bolzano',46.5,11.35],['Reggio',38.11,15.65],['Catania',37.5,15.09],['Lecce',40.35,18.17],['Genova',44.41,8.93],
  ['Ventimiglia',43.79,7.61],['Sanremo',43.82,7.78],['Imperia',43.88,8.03],['Savona',44.31,8.48],['Cuneo',44.39,7.54],['Bardonecchia',45.08,6.7],['Aosta',45.74,7.32],['Como',45.805,9.085],
  ['La Maddalena',41.21,9.41],['Ponza',40.9,12.97],['Ustica',38.71,13.19],['Lipari',38.47,14.95],['Pantelleria',36.83,11.95],['Lampedusa',35.5,12.61]])
  assert.equal(at(lat,lon),'italy',name);
for(const [name,lat,lon] of [['Nice',43.7,7.26],['Ajaccio',41.93,8.74],['Zürich',47.37,8.54],['Ljubljana',46.05,14.5],['Innsbruck',47.27,11.4],
  ['Genève',46.2,6.14],['Tunis',36.8,10.18],['Valletta',35.9,14.51],['Split',43.51,16.44],['Tiranë',41.33,19.82],['Pula',44.87,13.85],
  ['Menton',43.775,7.5],['Monaco',43.74,7.42],['Briançon',44.9,6.64],['Bonifacio',41.39,9.16],['Chiasso',45.835,9.025],['Mendrisio',45.87,8.98],['Lugano',46.005,8.95],['St. Moritz',46.5,9.84],['Poschiavo',46.32,10.06],['İstanbul',41.01,28.97]])
  assert.notEqual(at(lat,lon),'italy',name);

assert.ok(!leftRegion('italy',43.775,7.5)&&!leftRegion('italy',45.835,9.025),'the border strip belongs to both');
assert.ok(leftRegion('italy',43.7,7.0)&&leftRegion('italy',48.86,2.35)&&leftRegion('nowhere',41.9,12.48));

const rnd=n=>{n=Math.imul(n^(n>>>15),0x2c1b3c6d);n=Math.imul(n^(n>>>12),0x297a2d39);return (n^(n>>>15))>>>0;};
function town(lat,lon,plan) {
  const styles=[];
  for(let i=1;i<=1200;i++)styles.push(styleFor({area:240,height:15,base:0,zone:'residential',tags:{},...plan,key:rnd(i)},lat,lon));
  return styles;
}
const part=(styles,test)=>styles.filter(test).length/styles.length;
const centre=town(41.8986,12.4768),edge=town(41.85,12.60);
for(const s of [...centre,...edge])assert.ok(s.wall.regional,'no San Francisco house in Rome');
assert.ok(part(centre,s=>italy.old.includes(s.wall))>.93);
assert.ok(part(edge,s=>!italy.old.includes(s.wall)||s.wall.name==='italy_umbertino')>.6);
assert.ok(part(centre,s=>s.roof===italy.roof)>.8&&part(edge,s=>s.roof===italy.roof)<.45);
assert.ok(part(centre,s=>s.pitched)>.8,'hips and gables on narrow blocks');
assert.ok(italy.old.every(w=>centre.some(s=>s.wall===w)),'every old front is in use');
const civic=styleFor({area:900,height:18,base:0,key:5,zone:'',tags:{building:'church'}},41.9,12.48);
assert.equal(civic.wall.name,'italy_travertine');
assert.equal(styleFor({area:900,height:18,base:0,key:5,zone:'',tags:{'roof:material':'roof_tiles'}},41.9,12.48).roof,italy.roof);
// Towers, sheds and factories keep the shared cells; so does the rest of the world.
const shared=s=>!s.wall.regional&&!s.roof.regional;
for(const plan of [{height:80},{zone:'industrial'},{area:12,height:3}])
  assert.ok(town(41.9,12.48,plan).every(s=>!s.wall.regional),JSON.stringify(plan));
for(const [lat,lon] of [[37.77,-122.42],[35.68,139.76],[-33.87,151.2]])assert.ok(town(lat,lon).every(shared));

// Archives and reports know the shared cells only.
for(let i=1;i<300;i++) {
  const s=styleFor({area:240,height:15,base:0,zone:'residential',tags:{},key:rnd(i)},41.9,12.48,false);
  assert.ok(shared(s),'no regional layer in an archive');
}
assert.deepEqual([0,41,42,48,49].map(layerName),['glass_blue','pier_shed','apartment_stucco','gf_storefront','roof_tile']);

// The far layer carries indices of the shared atlas only.
const far=(wall,roof,height,lat,lon,seed=77,area=240,at={})=>regionalSkyline({wall:named[wall],side:named[wall],roof:named[roof],tint:[1,2,3],roofTint:[4,5,6]},lat,lon,{height,seed,area,...at},named);
assert.ok(far('house_siding','roof_tile',12,41.9,12.48).wall.regional);
assert.equal(far('house_siding','roof_tile',12,41.9,12.48).roof,italy.roof);
assert.equal(far('glass_blue','roof_membrane',60,41.9,12.48).wall,named.glass_blue);
assert.equal(far('house_siding','roof_tile',12,37.8,-122.4).wall,named.house_siding);
// The building which replaces a far block has its wall, roof and colours.
for(const [lat,lon] of [[41.8986,12.4768],[41.85,12.6],[45.2,10.5]])for(let i=1;i<=600;i++) {
  const key=rnd(i),height=6+i%28,area=120+i%7*90,civic=i%9===0;
  const near=styleFor({area,height,base:0,zone:'residential',tags:civic?{building:'church'}:{},key},lat,lon);
  const b=far(civic?'civic_stone':'apartment_stucco','roof_gravel',height,lat,lon,key>>>24,area);
  assert.equal(b.wall,near.wall);assert.deepEqual(b.tint,near.tint);
  assert.equal(b.roof===italy.roof,near.roof===italy.roof);
  if(b.roof===italy.roof)assert.deepEqual(b.roofTint,near.roofTint);
}
// Unmeasured blocks (5 m in the tiles) of an old town get its usual height,
// near and far alike. Measured ones, villages and other countries stay.
{
  const tall=(lat,lon,o)=>Array.from({length:256},(_,seed)=>regionalHeight({area:300,height:5,base:0,seed,cx:0,cz:0,...o},lat,lon));
  const rome=tall(41.8986,12.4768),raised=rome.filter(h=>h>5);
  assert.ok(raised.length>230&&raised.every(h=>h>=12&&h<=21.2));
  assert.ok(new Set(raised.map(Math.round)).size>7,'no flat top over the town');
  assert.ok(tall(41.8986,12.4768,{area:90}).every(h=>h===5||h>=8&&h<=13));
  for(const [lat,lon,o] of [[41.8986,12.4768,{height:5.1}],[41.8986,12.4768,{base:2}],[41.8986,12.4768,{area:40}],[41.7,12.9],[48.86,2.35],[41.8922,12.4862]])
    assert.deepEqual(new Set(tall(lat,lon,o)).size,1,lat+' keeps its height');
  // The rank of a block comes from the height in the source, or the detailed
  // city would replace others than the ones the archive holds. The archive
  // itself (sets=false) keeps the source heights.
  const lat=41.8986,lon=12.4768,x=Math.floor((lon+180)/360*16384),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
  const box=(u,v,w)=>[{x:u,y:v},{x:u+w,y:v},{x:u+w,y:v+w},{x:u,y:v+w},{x:u,y:v}];
  const blocks=Array.from({length:150},(_,i)=>({type:3,properties:{render_height:i%3?5:9+i%7},loadGeometry:()=>[box(40+i%15*130,40+(i/15|0)*190,14+i%6*3)]}));
  const layer={extent:2048,length:blocks.length,feature:i=>blocks[i]},span=1820;
  const shown=footprints(layer,span,x,y,cityZones({},span)),packed=footprints(layer,span,x,y,cityZones({},span),false);
  assert.ok(packed.length>100&&packed.every(b=>b.height===5||b.height>=9&&b.height<=15));
  assert.ok(shown.filter((b,i)=>b.height>packed[i].height).length>60,'raised');
  assert.deepEqual(shown.map(b=>[b.key,b.score]),packed.map(b=>[b.key,b.score]));
  // A wide palace is no factory, a zoned one is, and one in the suburbs may be.
  const wide={area:2600,height:5};
  assert.ok(town(41.8986,12.4768,wide).every(s=>s.wall.regional));
  assert.ok(town(41.8986,12.4768,{...wide,zone:'industrial'}).every(s=>!s.wall.regional));
  assert.ok(town(41.7,12.9,wide).every(s=>!s.wall.regional));
  assert.ok(far('industrial_metal','roof_metal',5,41.8986,12.4768,3,2600).wall.regional);
  assert.equal(far('industrial_metal','roof_metal',5,41.7,12.9,3,2600).wall,named.industrial_metal);
}
// Monuments: stone without a tower's glass, ruins without windows.
for(const [lat,lon,height,wall] of [[41.8946,12.4831,60,'italy_travertine'],[41.9031,12.4663,45,'italy_travertine'],[41.8976,12.4985,75,'italy_travertine'],[41.893,12.4835,45,'italy_travertine'],[41.8912,12.489,41,'italy_travertine'],[41.8922,12.4862,6,'blank_brick'],
  [41.8898,12.4907,21,'italy_travertine'],[41.8906,12.4909,5,'blank_brick'],[41.8793,12.5007,5,'blank_brick'],[41.8825,12.4944,5,'blank_brick'],
  [41.89142,12.49513,5,'blank_brick'],[41.89117,12.49662,5,'blank_brick'],[41.89254,12.49394,5,'blank_brick'],[41.88768,12.49065,5,'blank_brick']]) {
  const near=styleFor({area:900,height,base:0,key:9,zone:'',tags:{},cx:3,cz:-3},lat,lon);
  assert.equal(near.wall.name,wall);assert.ok(!near.tower&&!near.ground&&!near.pitched&&near.roof.name!=='roof_tile');
  const b=far('glass_blue','roof_tile',height,lat,lon,0,900,{cx:3,cz:-3});
  assert.equal(b.wall,near.wall);assert.equal(b.roof,near.roof);
}
assert.notEqual(styleFor({area:900,height:25,base:0,key:9,zone:'',tags:{building:'church'}},41.8922,12.4862).wall.name,'blank_brick','a church in the Forum');
assert.notEqual(styleFor({area:900,height:60,base:0,key:9,zone:'',tags:{},cx:150,cz:0},41.8946,12.4831).wall.name,'italy_travertine');
// Eight bits are enough to use every wall in every colour.
for(const w of [...new Set([...italy.old,...italy.modern])])
  assert.ok(new Set([...centre,...edge].filter(s=>s.wall===w).map(s=>s.tint.join())).size>=w.tints.length-1,w.name);

// The sheet has four cells in a row, the array one after the other.
{
  const cell=2,px=new Uint8Array(4*cell*4*cell*2);
  for(let y=0;y<4;y++)for(let x=0;x<8;x++)px[4*(y*8+x)]=10*((y>>1)*4+(x>>1))+(y&1)*2+(x&1);
  const out=sheetLayers(px,cell);
  for(let l=0;l<8;l++)assert.deepEqual([0,4,8,12].map(i=>out[16*l+i]),[0,1,2,3].map(i=>10*l+i));
}

// Loading: nothing before the aircraft is over a country with a set, one
// download, all three maps in the same task, and none into a dead atlas.
const saved={};
const swap=(k,value)=>{saved[k]??=Object.getOwnPropertyDescriptor(globalThis,k)||null;Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});};
try {
  let now=0,fail=0;
  const asked=[],copies=[];
  swap('performance',{now:()=>now});swap('navigator',{onLine:true});
  swap('setTimeout',(f,ms)=>{now+=ms;queueMicrotask(f);return 0;});
  swap('createImageBitmap',async b=>b.size===8?{width:512,height:256,close(){}}:{width:128,height:128,close(){}});
  swap('OffscreenCanvas',class {
    constructor(w,h){this.width=w;this.height=h;}
    getContext(){return {drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(4*w*h)})};}
  });
  const layers=cells.map(()=>({}));
  swap('fetch',async url=>{
    const p=String(url);
    if(p.endsWith('build.json'))return Response.json({});
    if(p.endsWith('atlas.json'))return Response.json({size:128,grid:1,cell:128,layers,images:{albedo:'a',mat:'m',nrm:'n'}});
    if(!p.includes('/regions/'))return new Response(new Uint8Array(4));
    asked.push(p.split('/regions/')[1].split('?')[0]);
    return fail?new Response(null,{status:fail}):new Response(new Uint8Array(8));
  });
  const renderer={isWebGLRenderer:true,capabilities:{maxTextureSize:4096},getContext:()=>({}),initTexture(){},
    copyTextureToTexture(from,to,box,p){
      assert.ok(from.isDataTexture||from.isData3DTexture,'three uploads no other source');copies.push([from.image.width,from.image.depth,p.z,to]);}};
  const make=async playable=>{
    const stats={},m=cityMaterials({quality:{deviceClass:'software'},renderer,playable},false,stats);
    return {stats,m};
  };
  const settle=async()=>{for(let i=0;i<60;i++)await new Promise(setImmediate);};
  {
    const {m,stats}=await make(true);
    m.visit(48.86,2.35);await m.load();await settle();
    assert.equal(asked.length,0,'no set over Paris yet');
    m.visit(41.9,12.48);await settle();
    assert.deepEqual(asked.sort(),['italy/128/albedo.webp','italy/128/mat.webp','italy/128/nrm.webp']);
    assert.equal(stats.cityRegion,'italy');
    assert.equal(copies.length,3);
    assert.ok(copies.every(([w,d,z])=>w===128&&d===8&&z===cells.length));
    for(let i=0;i<50;i++)m.visit(41.9,12.48);
    m.visit(48.86,2.35);now+=1e6;m.visit(45.46,9.19);await settle();
    assert.equal(asked.length,3,'still resident after an excursion');
    m.dispose();
  }
  asked.length=copies.length=0;fail=503;
  {
    const {m,stats}=await make(true);
    m.visit(41.9,12.48);await m.load();m.visit(41.9,12.48);await settle();
    const tries=asked.length;
    assert.ok(tries>=3&&!copies.length&&!stats.cityRegion,'keeps the stand-ins');
    m.visit(41.9,12.48);await settle();
    assert.equal(asked.length,tries,'waits before it asks again');
    fail=0;now+=1e6;m.visit(41.9,12.48);await settle();
    assert.equal(stats.cityRegion,'italy');
    m.dispose();
  }
  // A line that never answers holds the start back for eight seconds only.
  {
    const answer=globalThis.fetch;
    swap('fetch',async url=>String(url).includes('/regions/')?new Promise(()=>{}):answer(url));
    const {m,stats}=await make(false);
    m.visit(41.9,12.48);
    const began=now;
    await m.load();
    assert.ok(now-began>=7900&&now-began<12000,'waited '+(now-began));
    assert.ok(!stats.cityRegion);
    m.dispose();
    swap('fetch',answer);
  }
  // A second country: exchanged only well past the border, never mixed.
  const other={...italy,id:'elsewhere',lands:[[[20,50],[24,50],[24,54],[20,54]]],boxes:[[[20,24],[50,54]]]};
  regions.push(other);
  asked.length=copies.length=0;
  try {
    const {m,stats}=await make(true);
    m.visit(41.9,12.48);await m.load();
    m.visit(41.9,12.48);m.visit(52,22);          // gone while the set is on its way
    await settle();
    assert.notEqual(stats.cityRegion,'italy','a late set is dropped');
    assert.equal(copies.length,0);
    m.visit(52,22);await settle();
    assert.equal(stats.cityRegion,'elsewhere');assert.equal(copies.length,3);
    asked.length=0;fail=404;now+=1e6;
    for(let i=0;i<12;i++){m.visit(41.9,12.48);await settle();now+=1e6;}
    assert.ok(asked.length>=3&&asked.length<=12,'gives up on a missing file: '+asked.length);
    assert.equal(stats.cityRegion,'elsewhere');
    m.dispose();
  } finally {regions.splice(regions.indexOf(other),1);fail=0;}
  asked.length=copies.length=0;
  {
    const {m,stats}=await make(false);
    m.visit(41.9,12.48);await m.load();
    assert.equal(stats.cityRegion,'italy','behind the loading screen the set comes with the atlas');
    m.dispose();
  }
  copies.length=0;
  assert.equal(await fillRegion(renderer,null,{meta:{cell:128},textures:[{},{},{}]},'italy',{live:()=>false}),false);
  assert.equal(copies.length,0);
} finally {
  for(const [k,d] of Object.entries(saved))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];
}
console.log('PASS regional building sets: outlines, styles, files, stand-ins, one resident set, retry and disposal');

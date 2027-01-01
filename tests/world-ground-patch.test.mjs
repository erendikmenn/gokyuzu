// A 30 m patch from the packer, through the same upload the card gets, to the
// height the aircraft and the buildings stand on.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { Vector3 } from 'three';
import { pack, settle } from '../tools/geo/world/ground-patch.mjs';
import { patches, summitLayer } from '../src/maps/world/summit-layer.js';
import { heightUploads, reliefSampler } from '../src/maps/world/game-terrain.js';
import { reliefVertex } from '../src/maps/world/relief.js';
import { gradeBounds } from '../src/maps/world/grade-bounds.js';

const size=Math.round(patches.ness[2]*7200),[lat,lon,half,step]=patches.ness;
// Rough ground with cliffs of hundreds of metres from one post to the next.
const ground=new Float32Array(size*size);
let seed=9;
for(let i=0;i<ground.length;i++) {
  seed=Math.imul(seed,1664525)+1013904223|0;
  ground[i]=i%size<size/3 ? 0 : (seed>>>0)/4294967296*1500-(i%7?0:60);
}
globalThis.irtifaSurface=async id=>({
  'peaks/ness.gz':gzipSync(pack(ground,size,step)),
  'peaks/ice.gz':gzipSync(new Uint8Array(96*96*4).fill(9)),
})[id]??null;

const uploads=heightUploads({initTexture(){},copyTextureToTexture(){}});
const uniforms={uRelief:{value:Array.from({length:9},()=>new Vector3(-1,-1,0))},
  uRegional:{value:new Float32Array(9)},uGlobalFade:{value:0},uHeadroom:{value:10000},
  uGeoWhole:{value:{}}};
const layer=summitLayer(uploads.heightRenderer,uniforms),stats={};
const sample=reliefSampler(uniforms,uploads);
async function fly(p,key) {
  uniforms.uGeoWhole.value={x:Math.floor(p.lon+180),y:Math.floor(90-p.lat)};
  // Until the patch is fully in, however slow the machine.
  for(let i=0;i<2000&&(stats.summit!==key||uniforms.uPeakArea.value.w<1);i++) {
    layer.update(p,.1,stats);
    await new Promise(r=>setTimeout(r,i<20?5:0));
  }
}
await fly({lat,lon},'ness');
assert.equal(stats.summit,'ness');
assert.equal(uniforms.uPeakArea.value.w,1);
assert.equal(uniforms.uPeakStep.value,1/16);
// The drawn ground scales the same code as the sampler.
assert.match(reliefVertex,/uniform float uPeakStep;/);
assert.match(reliefVertex,/dot\(code\.rg,vec2\(65280\.,255\.\)\)\*uPeakStep-500\./);
assert.throws(()=>pack(new Float32Array([3600]),1,step),/Height range/);
let checked=0;
for(let j=300;j<size-300;j+=23)for(let i=300;i<size-300;i+=29) {
  const h=sample({lon:lon-half+2*half*(i+.5)/size,lat:lat+half-2*half*(j+.5)/size});
  assert.ok(Math.abs(h-ground[j*size+i])<=step/2+.02,`${h} for ${ground[j*size+i]}`);
  checked++;
}
assert.ok(checked>2000);

// Towns outside the patch keep the quick test of their grade.
const near=(at,w=1)=>{
  uniforms.uPeakArea.value.w=w;
  const i=Math.floor(at.lon+180),j=Math.floor(90-at.lat),slot=i%3+3*(j%3);
  uniforms.uRelief.value[slot].set(i,j,1);
  uploads.tiles[slot]=new Uint16Array(1200*1200);
  const scale=111195,cos=Math.cos(at.lat*Math.PI/180);
  const utm={inv:(x,n)=>({lon:at.lon+x/scale/cos,lat:at.lat+n/scale})};
  return gradeBounds({...at,half:660,axes:[1,0,0,1],mesh:{position:{x:0,z:0}}},utm,uniforms,uploads);
};
assert.ok(near({lat:57.05,lon:-4.5},0));
assert.equal(near({lat:57.3,lon:-4.5}),null,'inside the patch');
assert.equal(near({lat:57.3,lon:lon-half-.005}),null,'across its edge');
assert.ok(near({lat:57.3,lon:lon-half-.05}),'outside it');

// Whole metres again over a peak, the old format.
await fly({lat:46.534,lon:8.139},'ice');
assert.equal(stats.summit,'ice');
assert.equal(uniforms.uPeakStep.value,1);
assert.equal(sample({lat:46.534,lon:8.139}),9*256+9-500);
layer.dispose();

// Sea to zero, a lake to its own level, a pond and dry land as surveyed.
const n=40,h=new Float32Array(n*n).fill(30),mask=new Uint8Array(n*n);
for(let i=0;i<n*n;i++) {
  if(i%n<5) { mask[i]=1;h[i]=i%3 ? 0 : 12; }
  if(i%n>=10&&i%n<30&&i>=n) { mask[i]=2;h[i]=i%9 ? 16 : 40; }
}
mask[35]=2;h[35]=33;
h[2]=-1;
const moved=settle(h,mask,n);
assert.ok(moved.sea>0&&moved.lake>0);
for(let i=0;i<n*n;i++) {
  if(i===2)assert.equal(h[i],-1,'nothing is raised');
  else assert.equal(h[i],i===35 ? 33 : mask[i]===1 ? 0 : mask[i]===2 ? 16 : 30);
}
console.log('PASS 30 m ground patches');

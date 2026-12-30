import assert from 'node:assert/strict';
import { DataUtils } from 'three';
import { reliefSampler } from '../src/maps/world/game-terrain.js';

const cells=Array.from({length:9},()=>({x:-1,y:-1,z:0}));
const tiles=[],regional=new Float32Array(9);
const uniforms={
  uRelief:{value:cells},uRegional:{value:regional},uGlobalFade:{value:1},
  uGlobalHeight:{value:{image:{data:new Uint8Array([17]),width:1,height:1}}},
  uPeakArea:{value:{w:0}},uHeadroom:{value:8000},
};
const sample=reliefSampler(uniforms,{tiles});
const slot=(x,y)=>x%3+3*(y%3);
const cached=new Map();
function page(x,y,height,coarse=false) {
  const k=slot(x,y),side=coarse?91:1200,key=height+'/'+side;
  if(!cached.has(key))cached.set(key,new Uint16Array(side*side).fill(DataUtils.toHalfFloat(height)));
  cells[k]={x,y,z:1};
  regional[k]=Number(coarse);
  tiles[k]=cached.get(key);
  return cells[k];
}
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
const overview=9000*(17/255)**2;
// Columns wrap at the date line. Rows increase southward across the equator.
const at=(x,y,level=false)=>sample({lon:180+x/1200,lat:-y/1200},level);
page(359,89,100);
page(0,89,200);
page(359,90,300);
page(0,90,500);
close(at(-1.5,-100),100);
close(at(-.5,-100),150);
close(at(-100,-.5),200);
close(at(-.5,-.5),275);
close(at(-.25,-.75),243.75);
close(at(0,0),500);
assert.equal(at(-.25,-.75,true),2);
close(sample({lon:-180,lat:0}),at(0,0));
const eps=1e-8;
function joins() {
  for(const d of [-10,-3,-.7,0,.15,1.1,5,10]) {
    close(at(-eps,d),at(eps,d),.0001);
    close(at(d,-eps),at(d,eps),.0001);
  }
}
joins();
for(const [k,z] of [[slot(359,89),.91],[slot(0,89),.34],[slot(359,90),.56],[slot(0,90),.08]]) {
  cells[k].z=z;
  joins();
}
// An evicted tile can leave its previous height bytes in a reused GPU slot.
// A partial row or a mismatched resolution must never leak that old value.
cells[slot(0,90)]={x:3,y:90,z:1};
close(at(0,0),overview);joins();
page(0,90,500,true);
close(at(0,0),overview);joins();
page(359,89,100);
page(0,89,200);
page(359,90,300);
cells[slot(0,90)]={x:-1,y:-1,z:0};
close(at(-100,0),300);
close(at(0,-100),200);
close(at(0,0),overview);
assert.equal(at(0,0,true),0);
joins();
// The padded regional page includes its last grid node. Never replace
// that endpoint with data from the next, higher resolution upload.
page(359,89,100,true);page(0,89,100,true);page(359,90,100,true);page(0,90,100,true);
close(at(-.5,-.5),100);
assert.equal(at(0,0,true),1);
// Check ordinary non-wrapping cells with non-zero slot offsets as well.
page(105,49,32);page(106,49,46);page(105,50,58);page(106,50,106);
close(sample({lon:-74-.5/1200,lat:40+.5/1200}),60.5);
close(sample({lon:-74-.5/1200,lat:40.5}),39);
close(sample({lon:-74.5,lat:40+.5/1200}),45);
close(sample({lon:-74,lat:40}),106);
console.log('PASS DEM edges, four-way joins, fading neighbours, date line, equator, reused and regional pages');

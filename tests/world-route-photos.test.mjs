// node tests/world-route-photos.test.mjs
import assert from 'node:assert/strict';
import { routeBlocks, routePages, paintRoute, coastShelf, routeDetail } from '../src/maps/world/route-raster.js';

const m={width:112,height:80,minX:-56,maxX:56,minZ:-40,maxZ:40};
const box=[m.minX,m.minZ,m.maxX,m.maxZ];
const blocks=routeBlocks({inv(x,y){return {lon:((x*.025+360)%360)-180,lat:y*.024};}},m);
const all=routePages(blocks,m,box);
assert.deepEqual(all.map(p=>p.key).sort((a,b)=>a-b),[72*17,72*17+71,72*18,72*18+71]);
const image=(w,h,r,g,b)=>{
  const data=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<data.length;i+=4)data.set([r,g,b,255],i);
  return {width:w,height:h,data};
};
const out=image(m.width,m.height,0,0,0);
for(const page of all){
  await paintRoute(page.blocks,image(8,8,page.x===71?168:76,page.y===18?128:70,46),out,page);
}
function at(x,y){return out.data[(y*m.width+x)*4];}
for(let y=0;y<m.height;y++){
  for(let x=0;x<m.width;x++){
    const same=at(x<56?0:111,y<40?0:79);
    assert.ok(same>0);
    assert.equal(at(x,y),same);
  }
}
assert.ok(at(55,5)>at(56,5));
assert.ok(at(31,39)<at(31,40));
const far=routeBlocks({inv(x,y){return {lon:x*.4,lat:y*.3};}},m);
assert.deepEqual(routePages(far,m,box),[]);
const small=routePages(blocks,m,[22,-30,47,-23]);
assert.equal(small.length,1);
assert.equal(small[0].key,72*17);

const shore=image(19,4,10,24,42);
for(let y=0;y<4;y++)shore.data.set([66,78,84],4*(y*19+9));
coastShelf(shore);
const blue=x=>shore.data[x*4+2];
assert.ok(blue(8)>blue(7)&&blue(7)>blue(6)&&blue(6)>blue(3));
assert.equal(blue(18),42);assert.equal(blue(9),84);assert.equal(blue(10),blue(8));
const saved=shore.data.slice();
coastShelf(shore);
assert.deepEqual(shore.data,saved);

let released=0,opened=0,writes=0,redraws=0;
const bmp={width:8,height:8,close(){released++;}};
const ctx={drawImage(){},getImageData(){return image(8,8,168,120,92);}};
globalThis.document={createElement:()=>({getContext:()=>ctx})};
globalThis.irtifaAtlas=async ({n,x,y,wholePage})=>{
  assert.equal(n,1);assert.ok(x%5===0&&y%5===0);assert.equal(wholePage,true);
  opened++;return bmp;
};
const target={meta:m,img:{width:m.width,height:m.height,getContext(){
  return {getImageData:()=>image(m.width,m.height,0,0,0),putImageData(){writes++;}};
}}};
routeDetail(target,blocks);
assert.equal(opened,0);
const first=target.refine(box,()=>redraws++);
assert.equal(target.cancel(),true);
await first;
assert.deepEqual([opened,released,writes,redraws],[1,1,0,0]);
await target.refine(box,()=>redraws++);
assert.deepEqual([opened,released,writes,redraws],[5,5,1,1]);
assert.equal(target.cancel(),false);
await target.refine(box,()=>redraws++);
assert.deepEqual([opened,released,writes,redraws],[5,5,1,1]);
console.log('PASS  J route atlas, date line and 4-page corner, bounded / lazy / aborted / reused');

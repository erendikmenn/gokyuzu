import assert from 'node:assert/strict';
import { Vector4 } from 'three';
import { createNightRings } from '../src/world-sf/night_rings.js';

function setup(w,load) {
  const metadata={rings:{path:'night/',tile:64,cells:[24,96],origin:[0,0],tiles:[[],[]]}};
  const side=w*2;
  const atlas={image:{width:side},mipmapsAutoUpdate:true};
  const data=new Uint8Array(side*side*2);
  let copies=0,levels=0,disposed=false;
  const renderer={copyTextureToTexture(src,dst,region,at){
    if(!copies)src.addEventListener('dispose',()=>{disposed=true;});
    copies++;if(dst.mipmapsAutoUpdate)levels++;
    const {width,height,data:pixels}=src.image;
    for(let row=0;row<height;row++)
      data.set(pixels.subarray(row*width*2,(row+1)*width*2),2*(at.x+(at.y+row)*side));
  }};
  const uniforms=Array.from({length:6},()=>new Vector4());
  const inset={near:(x,z)=>Math.abs(x)<46000&&Math.abs(z)<48000,load};
  const rings=createNightRings({base:'',meta:metadata,atlas,renderer,uniforms,inset,
    load:async()=>assert.fail('no regular tiles in this synthetic atlas')});
  const move=async(x,z,count=60)=>{
    for(let k=0;k<count;k++){
      const n=copies;
      rings.update(x,z);
      assert.ok(copies-n<=1,'at most one strip per frame');
      await new Promise(setImmediate);
    }
  };
  function pixel(x,z){
    const slot=uniforms[2].x;
    const i=Math.floor((x*uniforms[0].x+uniforms[0].z+(slot&1))*w);
    const j=Math.floor((z*uniforms[0].y+uniforms[0].w+(slot>>1))*w);
    const p=(i+j*side)*2;
    return [...data.subarray(p,p+2)];
  }
  return {rings,move,pixel,uniforms,stats:()=>({copies,levels,disposed})};
}
const box=[-29354,-37627,34747,26474];
for(const width of [256,128]){
  const data=Uint8Array.from({length:width*width*2},(_,i)=>(i*13+Math.floor(i/width))%255);
  const page={data,side:width,w:width,h:width,box};
  let requested=0;
  const s=setup(width,async()=>{requested++;return page;});
  await s.move(180000,0);
  assert.equal(requested,0,'a trip elsewhere in the country never downloads the city');
  assert.equal(s.rings.inset,null);
  await s.move(-20682,-27341);
  assert.equal(requested,1);
  assert.equal(s.rings.inset,page);
  const {x,y,z,w}=s.uniforms[0];
  assert.equal(x,1/64101);assert.equal(y,1/64101);
  assert.equal(z,29354/64101);assert.equal(w,37627/64101);
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
    const pos=2*(i+j*width);
    const p=s.pixel(box[0]+64101*(i+.5)/width,box[1]+64101*(j+.5)/width);
    assert.equal(p[0],data[pos]);assert.equal(p[1],data[pos+1]);
  }
  // Within the hysteresis band keep the original image and slot.
  const slot=s.uniforms[2].x;
  await s.move(box[0]+5500,0);
  assert.equal(s.uniforms[2].x,slot);
  // Reverse before the spare is ready. Never expose a partial ring.
  await s.move(box[0]+3400,0,9);
  assert.equal(s.rings.inset,page);
  await s.move(-7500,1200);
  assert.equal(s.rings.inset,page);
  assert.equal(s.uniforms[2].x,slot);
  await s.move(box[0]+3200,0);
  assert.equal(s.rings.inset,null);
  assert.notEqual(s.uniforms[2].x,slot);
  await s.move(7100,-6800);
  assert.equal(s.rings.inset,page);
  assert.equal(requested,1);
  assert.ok(s.stats().levels>=4);
  s.rings.dispose();assert.ok(s.stats().disposed);
  const copies=s.stats().copies;
  await s.move(0,0);assert.equal(s.stats().copies,copies);
}
for(const load of [async()=>null,async()=>{throw Error('offline');},async()=>({w:1,h:1})]){
  const s=setup(128,load);
  await s.move(0,0);
  assert.equal(s.rings.inset,null);assert.ok(s.uniforms[2].x&&s.uniforms[2].y);
  s.rings.dispose();
}
let release;
const late=setup(128,()=>new Promise(resolve=>{release=resolve;}));
await late.move(0,0,2);late.rings.dispose();
release({data:new Uint8Array(128*128*2),w:128,h:128,box});
await late.move(0,0);
assert.equal(late.rings.inset,null);
console.log('PASS all 81,920 city light texels, desktop/phone, 16-strip handoff and return, stale and missing sources');

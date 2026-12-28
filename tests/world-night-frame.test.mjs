import assert from 'node:assert/strict';
import {Matrix4,Vector3,Vector4} from 'three';
import {loadNightGround,groundLight} from '../src/world-sf/night_ground.js';

// One bright 1×1 cell surrounded by unlit ground. The loader checks
// the PNG header and the mock decoder provides the pixel channels.
const n=256,header=Buffer.alloc(26),pixels=new Uint8ClampedArray(n*n*4);
header.set([137,80,78,71,13,10,26,10]);
header.writeUInt32BE(13,8);header.write('IHDR',12);header.writeUInt32BE(n,16);header.writeUInt32BE(n,20);header[25]=2;
pixels[4*(55*n+217)]=255;
const geometry={size:n,box:[0,0,n,n]};
let visible=true,closed=false;
const matrix=new Matrix4(),io={
  region:{matrix,visible:()=>visible},closed:()=>closed,
  assetData:async url=>url.endsWith('.png')?new Blob([header]):geometry,
  createImageBitmap:async()=>({width:n,height:n,close(){}}),
  OffscreenCanvas:class {getContext(){return {drawImage(){},getImageData(){return {data:pixels};}};}},
};
const shared={uNightTex:{value:null},uNightXform:{value:new Vector4()}};
const load=()=>loadNightGround('assets/ist/terrain/',{initTexture(){}},shared,'desktop',io);
const old=await load();
assert.equal(groundLight(217.5,55.5),1);
const current=await load();
old.dispose();
for(const yaw of [0,1.1,-2.17,2.3]){
  matrix.makeRotationY(yaw).scale(new Vector3(.998,1,1.004)).setPosition(8100330,0,-6400203);
  const project=matrix.clone().invert();
  const lit=new Vector3(217.5,0,55.5).applyMatrix4(project);
  const dark=new Vector3(217.5,0,54.5).applyMatrix4(project);
  assert.equal(groundLight(lit.x,lit.z),1);
  assert.equal(groundLight(dark.x,dark.z),0);
  visible=false;assert.equal(groundLight(lit.x,lit.z),0);visible=true;
}
const late=load();closed=true;
assert.equal(await late,null,'a released pack cannot upload over its replacement');
matrix.identity();
assert.equal(groundLight(217.5,55.5),1);
current.dispose();
assert.equal(groundLight(217.5,55.5),0);
console.log('PASS aircraft light follows local ground after a rotated arrival or rebase, pack release blocks late writes');

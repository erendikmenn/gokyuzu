import assert from 'node:assert/strict';
import { Group } from 'three';
import { parisPark } from '../src/maps/world/paris-park.js';

const x=1012356,z=-2678440;
const utm={ fwd:(lon,lat)=>[x+(lon-2.2945)*73300,-z+(lat-48.85837)*111319] };
for(const night of [0,1]) {
  const scene=new Group();
  let h=0, samples=0;
  const park=parisPark(scene,utm,night,()=>{ samples++; return h; });
  park.update({x:x+90000,z});
  assert.equal(scene.children.length,0);
  park.update({x,z});
  const [trees,bridge]=scene.children;
  assert.equal(trees.count,4010);
  assert.ok(trees.boundingSphere.radius<1500);
  assert.ok(Math.abs(bridge.position.x-x+178)<2);
  assert.ok(Math.abs(bridge.position.z-z+166)<2);
  assert.ok(trees.instanceMatrix.array.every(Number.isFinite));
  assert.ok(bridge.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(bridge.geometry.index.count<1500);
  h=34;
  for(let i=0;i<24;i++) {
    samples=0;
    park.update({x,z});
    assert.ok(samples<180);
  }
  for(let i=0;i<trees.count;i++) assert.equal(trees.instanceMatrix.array[16*i+13],34);
  assert.equal(bridge.position.y,40);
  const near=trees.geometry.drawRange.count;
  park.update({x:x+4000,z,altitudeM:900});
  assert.ok(trees.geometry.drawRange.count<=near/4);
  assert.ok(trees.geometry.drawRange.start===near);
  park.update({x,z,altitudeM:4900});
  assert.ok(!trees.visible && !bridge.visible);
  park.update({x,z,altitudeM:600});
  assert.ok(trees.visible && bridge.visible);
  assert.equal(trees.geometry.drawRange.count,near);
  let releases=0;
  for(const asset of [trees,trees.geometry,trees.material,bridge.geometry]) {
    asset.addEventListener('dispose',()=>releases++);
  }
  park.update({x:x+9500,z});
  assert.equal(releases,4);
  assert.equal(scene.children.length,0);
  park.update({x,z});
  assert.equal(scene.children.length,2);
  park.dispose();
  park.update({x,z});
  assert.equal(scene.children.length,0);
}
{
  // In flight: built a part a frame, linked while hidden, shown at 7 km.
  const scene=new Group(),asked=[];
  let h=30,samples=0,most=0;
  const ctx={playable:true,renderer:{isWebGLRenderer:true},precompile:mesh=>new Promise(done=>asked.push({mesh,done}))};
  const park=parisPark(scene,utm,0,()=>{samples++;return h;},ctx);
  const turn=async(d,frames=1)=>{for(let i=0;i<frames;i++){samples=0;park.update({x:x+d,z});most=Math.max(most,samples);await new Promise(setImmediate);}};
  await turn(8900,3);
  assert.equal(scene.children.length,0);
  await turn(8700);
  assert.equal(scene.children.length,0,'not all in the first frame');
  await turn(8600,40);
  const [trees,bridge]=scene.children;
  assert.ok(most<=180,'heights asked for in one frame: '+most);
  assert.ok(!trees.visible&&!bridge.visible);
  assert.deepEqual(asked.map(a=>a.mesh.name),['world-pont-iena']);
  // What changes while nothing is drawn goes up whole.
  trees.instanceMatrix.onUploadCallback();
  h=41;
  await turn(7100,24);
  assert.ok(trees.instanceMatrix.array.filter((v,i)=>i%16===13).every(v=>v===41));
  assert.equal(trees.instanceMatrix.updateRanges.length,0);
  await turn(6900);
  assert.ok(!trees.visible,'not before its programs are there');
  asked[0].done();await turn(6900,2);
  assert.equal(asked[1].mesh,trees);
  asked[1].done();await turn(6900,2);
  assert.ok(trees.visible&&bridge.visible);
  h=42;await turn(6900);
  assert.equal(trees.instanceMatrix.updateRanges.length,0,'still waiting for the whole');
  trees.instanceMatrix.onUploadCallback();
  await turn(6900);
  assert.equal(trees.instanceMatrix.updateRanges.length,1);
  // The same as built at once.
  const plain=new Group(),other=parisPark(plain,utm,0,()=>42);
  await turn(6900,30);other.update({x:x+6900,z});
  assert.deepEqual(trees.instanceMatrix.array,plain.children[0].instanceMatrix.array);
  assert.deepEqual(trees.instanceColor.array,plain.children[0].instanceColor.array);
  other.dispose();
  // A new origin keeps what is in view and its material.
  const {material}=trees;
  let gone=0;
  material.addEventListener('dispose',()=>gone++);
  park.reproject();
  await turn(6900);
  assert.equal(scene.children.length,2);
  assert.notEqual(scene.children[0],trees);
  assert.ok(scene.children[0].visible&&scene.children[0].material===material&&!gone);
  await turn(9100);
  assert.equal(scene.children.length,0);
  assert.equal(gone,1);
  // Left while it is half built, and a driver that never answers.
  await turn(8700,3);park.dispose();
  const slow=parisPark(scene,utm,0,()=>30,{...ctx,precompile:()=>new Promise(()=>{})});
  for(let i=0;i<40;i++)slow.update({x:x+6900,z});
  assert.ok(!scene.children[0].visible);
  slow.update({x:x+4900,z});
  assert.ok(scene.children[0].visible);
  slow.dispose();
  assert.equal(scene.children.length,0);
}
console.log('Paris park placement, streaming and cleanup OK');

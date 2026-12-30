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
console.log('Paris park placement, streaming and cleanup OK');

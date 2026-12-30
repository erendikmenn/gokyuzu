import assert from 'node:assert/strict';
import { BoxGeometry, Group, InstancedMesh, InstancedBufferAttribute, MeshStandardMaterial, PerspectiveCamera } from 'three';
import { createLeafEdges } from '../src/maps/world/tree-edges.js';

const quality={cityShadows:true,treeDensity:1,treeDistance:1};
const group=new Group(),camera=new PerspectiveCamera(60,1.2,.5,5000);
group.position.set(-65536,0,131072);
camera.position.copy(group.position);
const add=(name,material)=>{
  const o=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),360);
  o.count=0;
  o.name=name;o.material.name=material;
  o.instanceColor=new InstancedBufferAttribute(new Float32Array(360*3),3);
  group.add(o);
  return o;
};
const source=add('tree_pine_lod1','leaves_pine_far');
const bark=add('tree_pine_lod1','bark_broadleaf');
bark.instanceMatrix=source.instanceMatrix;bark.instanceColor=source.instanceColor;
assert.equal(createLeafEdges(group),null,'the asynchronous pack has no cards yet');
const near=add('tree_pine_lod0','cards_pine');
const update=createLeafEdges(group),edge=group.getObjectByName('tree_pine_edge');
assert.equal(group.children.length,4);
assert.equal(edge.geometry,near.geometry);
assert.equal(edge.material,near.material);
assert.ok(!edge.castShadow&&!edge.visible);
function write(rows) {
  const m=source.instanceMatrix,c=source.instanceColor;
  source.count=bark.count=rows.length;
  rows.forEach(([x,y,z],i)=>{
    m.array.set([1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1],i*16);
    c.array.set([x,y,z],i*3);
  });
  m.needsUpdate=true;c.needsUpdate=true;
}
function positions() {
  assert.equal(edge.instanceMatrix,source.instanceMatrix);
  assert.equal(edge.instanceColor,source.instanceColor);
  const ordered=[];
  for(let i=0;i<source.count;i++){
    const p=Array.from(source.instanceMatrix.array.slice(i*16+12,i*16+15));
    assert.deepEqual(p,Array.from(source.instanceColor.array.slice(i*3,i*3+3)));
    ordered.push(p);
  }
  return ordered;
}
const rows=[[0,0,-2600],[32,0,-556],[2,0,360],[5,0,-387],[0,-1300,-420],[-560,2,-50]];
write(rows);
assert.equal(update(camera,quality),2,'behind, high, far and out-of-view cells stay on the distant shell');
assert.equal(source.count,rows.length);
assert.equal(bark.instanceMatrix,edge.instanceMatrix);
assert.ok(edge.visible);
assert.deepEqual(positions().slice(0,2),[rows[3],rows[1]]);
assert.deepEqual(positions().sort(),rows.slice().sort());
const before=source.instanceMatrix.version;
assert.equal(update(camera,quality),2);
assert.equal(source.instanceMatrix.version,before,'stable frame must not trigger a second upload');
assert.equal(update(camera,{...quality,treeDensity:.5}),0);
assert.ok(!edge.visible);
assert.equal(update(camera,quality),2);
source.count=0;
assert.equal(update(camera,quality),0);
assert.ok(!edge.visible);
source.instanceMatrix=source.instanceMatrix.clone();
source.instanceColor=source.instanceColor.clone();
const forest=Array.from({length:300},(_,i)=>[0,0,-480-i/8]);
forest.push([5,0,-364]);
write(forest);
assert.equal(update(camera,quality),240,'hard per-species cap');
assert.deepEqual(positions()[0],forest.at(-1),'closest band keeps the final streamed tree');
assert.deepEqual(positions().sort(),forest.slice().sort());
assert.equal(update(camera,{...quality,treeDistance:1.3}),301);
assert.equal(update(camera,{...quality,cityShadows:false}),0);
assert.equal(near.count,0,'the original near pass was not touched');
console.log('PASS bounded branch detail, frustum, rebased origin, shared matrix/tint, growth and device budget');

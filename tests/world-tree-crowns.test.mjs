import assert from 'node:assert/strict';
import { BufferAttribute, Color, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial } from 'three';
import { canopyShadows,shapeCrown } from '../src/maps/world/tree-crowns.js';

function tree(name='tree_pine_lod1',material='leaves_pine_far'){
  const geometry=new IcosahedronGeometry(5,0).translate(0,14,0);
  const n=geometry.attributes.position.count;
  geometry.setAttribute('color',new BufferAttribute(new Uint8Array(n*3).fill(145),3,true));
  geometry.setIndex(Array.from({length:n},(_,i)=>i));
  const mesh=new Mesh(geometry,new MeshStandardMaterial());
  mesh.name=name;mesh.material.name=material;
  return mesh;
}
const pack=new Group(),leaf=tree(),bark=tree('tree_pine_lod1','bark_brown'),near=tree('tree_pine_lod0');
pack.add(leaf,bark,near);
for(const item of pack.children)shapeCrown(item);
const g=leaf.geometry;
assert.equal(g.index.count,120);
assert.equal(g.attributes.position.count,g.attributes.normal.count);
assert.equal(g.attributes.uv.count,g.attributes.position.count);
assert.ok(g.attributes.color.normalized);
assert.equal(near.geometry.index.count,60);
assert.equal(bark.geometry.index.count,60);
assert.ok(near.material.color.equals(new Color(1,1,1)));
assert.ok(leaf.material.color.g>1);
assert.equal(leaf.material.emissive.getHex(),0);
for(let i=0;i<g.index.count;i++) {
  const id=g.index.getX(i),n=g.attributes.normal;
  assert.ok(id>=0&&id<n.count);
  assert.ok(Math.abs(Math.hypot(n.getX(id),n.getY(id),n.getZ(id))-1)<1e-6);
}
assert.ok(g.boundingBox.min.y>8&&g.boundingBox.max.y<20);
shapeCrown(leaf);
assert.equal(g.index.count,120,'once per stream');
canopyShadows(pack,{cityShadows:true});
assert.ok(leaf.castShadow&&!near.castShadow&&!bark.castShadow);
canopyShadows(pack,{cityShadows:false});
assert.ok(!leaf.castShadow);
console.log('PASS distant crown silhouettes, normalized colours, shadow quality and original LOD isolation');
leaf.onBeforeShadow();
assert.equal(g.drawRange.count,60);
leaf.onAfterShadow();
assert.equal(g.drawRange.count,Infinity);
const {leafDetail}=await import('../src/maps/world/tree-crowns.js');
near.material.name='leaves_pine';
near.material.normalMap={id:15};
leafDetail(pack);
assert.equal(leaf.material.normalMap,near.material.normalMap);
assert.ok(leaf.material.normalScale.x<near.material.normalScale.x);
const seen=near.material.color.g;
leafDetail(pack);
assert.equal(near.material.color.g,seen);
assert.equal(bark.material.normalMap,null);

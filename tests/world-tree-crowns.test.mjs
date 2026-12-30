import assert from 'node:assert/strict';
import { BufferAttribute, Color, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial } from 'three';
import { canopyShadows,shapeCrown,seatCrown } from '../src/maps/world/tree-crowns.js';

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

// The near pack is streamed separately. Only close the visible gap on a
// matching far trunk, keeping its root, thickness and bounds consistent.
const stem=tree('tree_pine_lod1','bark_broadleaf'),untouched=tree('tree_pine_lod0','bark_broadleaf');
for(const m of [stem,untouched]){
  m.geometry.translate(0,-14,0).scale(.08,.47,.08).translate(0,2,0);
  m.geometry.computeBoundingBox();
  pack.add(m);
}
const before=stem.geometry.boundingBox.clone();
assert.ok(before.max.y<g.boundingBox.min.y);
seatCrown(pack);
const joined=stem.geometry.boundingBox.clone();
assert.ok(joined.max.y>g.boundingBox.min.y&&joined.max.y<g.boundingBox.max.y);
assert.ok(Math.abs(joined.min.y-before.min.y)<1e-6);
assert.equal(joined.max.x,before.max.x);
assert.equal(joined.max.z,before.max.z);
assert.ok(untouched.geometry.boundingBox.equals(before));
seatCrown(pack);
assert.ok(stem.geometry.boundingBox.equals(joined));
console.log('PASS distant disconnected stems anchored once to the matching World crown');

const card=tree('tree_pine_lod0','cards_pine');
card.material.alphaTest=.45;
pack.add(card);
leafDetail(pack);
assert.ok(card.material.alphaTest>.45&&card.material.alphaTest<.65);
const gain=card.material.color.g;
assert.ok(gain>1&&card.material.emissive.getHex()===0);
leafDetail(pack);
assert.equal(card.material.color.g,gain,'edge cards share a single material adjustment');
assert.equal(bark.material.alphaTest,0);
const {tintFar}=await import('../src/maps/world/tree-crowns.js');
const original=new Float32Array(5*3).fill(.85),dst=new Float32Array(7*3).fill(-1);
const pts=new Float32Array([0,249,500,801,1250].flatMap(d=>[128000+d,150,62000,24]));
const paint=()=>tintFar(dst,3,original,pts,5,128000,150,62000,1000);
paint();
assert.deepEqual([...dst.slice(0,3),...dst.slice(-3)],Array(6).fill(-1));
assert.deepEqual(dst.slice(3,9),original.slice(0,6));
assert.ok(dst[7]>dst[10]&&dst[10]>dst[13]&&dst[13]===dst[16]);
assert.ok(dst[13]<dst[12]&&dst[12]<dst[14]);
const stable=dst.slice();
paint();
assert.deepEqual(dst,stable);
assert.deepEqual(original,new Float32Array(15).fill(.85));
console.log('PASS card fringe and smooth range tint have no cumulative change or source mutation');

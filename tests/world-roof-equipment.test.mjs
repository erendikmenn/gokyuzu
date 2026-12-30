import assert from 'node:assert/strict';
import * as T from 'three';
import { roofAxis,roofPlan } from '../src/maps/world/city-roof.js';
import { gameRoofs } from '../src/maps/world/game-roof.js';
import { styleFor } from '../src/maps/world/city-styles.js';

function units(key,zone,height,limit=640,width=60,depth=50) {
  const x=width/2,z=depth/2;
  const ring=[[-x,-z],[x,-z],[x,z],[-x,z]].flatMap(([a,b])=>[.8*a-.6*b,.6*a+.8*b]);
  const axis={};roofAxis(axis,ring);
  const b={key,zone,height,area:width*depth,cx:0,cz:0,tags:{}};
  const list=[];
  roofPlan(list,ring,b,styleFor(b,0,0),7,limit,axis);
  const rows=[];
  for(let i=0;i<list.length;i+=8) {
    const [index,x,z,y,a,w,d,h]=list.slice(i,i+8);
    assert.equal(index,7);
    assert.equal(y,height);
    assert.ok(w>0&&d>0&&h>0);
    const u=x*Math.cos(a)+z*Math.sin(a),v=-x*Math.sin(a)+z*Math.cos(a);
    assert.ok(Math.abs(u)+w/2<width/2-1.4&&Math.abs(v)+d/2<depth/2-1.4,'clear perimeter');
    for(const other of rows)
      assert.ok(Math.abs(u-other.u)>(w+other.w)*.5||Math.abs(v-other.v)>(d+other.d)*.5,'non-overlapping');
    rows.push({u,v,w,d,h});
  }
  assert.ok(rows.length<=limit);
  return rows;
}
for(const zone of ['industrial','residential','commercial'])for(const height of [8,8.5,15,29,30,90])
  for(let i=0;i<100;i++)units(Math.imul(i,0x9e3779b1)>>>0,zone,height,6,26+i,17+i*.5);
assert.equal(units(1,'industrial',10,2).length,2);
assert.equal(units(1,'industrial',10).length,4);
assert.equal(units(1,'industrial',8).length,0);
assert.equal(units(1,'parking',13).length,0);

const one=new Float32Array([0,0,0,14,0,16,2,.54]);
const entry={mesh:new T.Mesh(),source:{roofs:one},cameraX:0,cameraZ:0,
  hidden:new Set(),levels:[0],groundVersion:0,near:true};
const roofs=gameRoofs();
assert.equal(roofs.update(entry,1,null,190,1,1),1);
const g=entry.roof.geometry;
assert.equal(g.groups.length,0);
assert.equal(g.index.count/3,26);
const {normal,position}=g.attributes;
for(let i=0;i<position.count;i++) {
  const n=new T.Vector3().fromBufferAttribute(normal,i);
  const p=new T.Vector3().fromBufferAttribute(position,i);
  assert.ok(n.dot(p)>0&&n.y>=0);
  assert.ok(Math.max(...p.toArray().map(Math.abs))<=.5);
}
roofs.remove(entry);
roofs.dispose();
console.log('PASS 1,800 rooftop layouts, clearances, instance ceiling and outward-facing three-panel frames');

import assert from 'node:assert/strict';
import * as T from 'three';
import { column, PITCH, LANE, RACK, shelves, slots } from '../src/ground/baggage-transfer.js';
import { nearFleet } from '../src/ground/ramp-fleet.js';

const cart=nearFleet('baggage_cart',[1.6,.22,.16,[1.1,-1.1]]);
const body=cart.group.children[0];
const {index,attributes:{position,normal}}=body.geometry;
const triangle=new T.Triangle(),n=new T.Vector3(),v=new T.Vector3(),faces=[];
assert.ok(index.array instanceof Uint16Array);
assert.equal(new Set(index.array).size,position.count,'all cart vertices used');
for(let i=0;i<index.count;){
  for(const p of [triangle.a,triangle.b,triangle.c])p.fromBufferAttribute(position,index.getX(i++));
  assert.ok(triangle.getArea()>1e-10);
  triangle.getNormal(n);
  for(let j=i-3;j<i;j++)assert.ok(n.dot(v.fromBufferAttribute(normal,index.getX(j)))>0);
  if(Math.max(triangle.a.y,triangle.b.y,triangle.c.y)>.704)faces.push(triangle.clone());
}

// Sweep a full-size case between the paired runners. At the dividers
// even the stowed 216 mm side grip must pass with daylight on each side.
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,.016);
const clear=(x,z,y,X,Z,Y)=>{
  const volume=new T.Box3(new T.Vector3(x,y,z),new T.Vector3(X,Y,Z));
  assert.ok(!faces.some(f=>volume.intersectsTriangle(f)),'blocked at '+[x,y,z]);
};
for(let i=0;i<6;i++){
  const z=-column(i);
  for(const s of [-1,1]){
    const center=z+s*PITCH/6;
    clear(LANE-.305,center-.0205,.705,RACK+.329,center+.0205,1.91);
  }
  for(const y of shelves){
    const {high}=slots.find(s=>!s.rear && s.shelf===y && s.d===-z);
    // The lowest shelf sits below the rollers. Hoist vertically clear
    // of the deck before travelling horizontally at the slot's high stop.
    clear(RACK-.317,z-.217,y+.0001,RACK+.317,z+.217,high+.222);
    clear(LANE-.317,z-.217,high,RACK+.317,z+.217,high+.222);
    for(const s of [-1,1]){
      // From the inboard return through the full length of the V rail.
      for(const x of [.012,.034,.036,.14,.35,.61,.691]){
        ray.ray.origin.set(x,y+.01,z+s*.14);
        const hit=ray.intersectObject(body,false)[0];
        assert.ok(hit && Math.abs(hit.distance-.01)<.00001 && hit.face.normal.y>.999);
      }
    }
  }
}
cart.dispose();
console.log('PASS 12 fork slots, 30 guarded shelf openings and 60 continuous bearing faces');

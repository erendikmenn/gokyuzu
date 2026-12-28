import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { taxiJoins } from '../src/maps/world/taxi-joins.js';

const p=(x,y)=>new Vector2(x,y);
const corner=p(170,-150), left=p(50,-150), right=p(400,-132), spur=p(250,-258);
const normal=path=>{
  const d=path[1].clone().sub(path[0]).normalize();
  return p(-d.y,d.x);
};
for (const a of [[left,corner],[corner,left]]) for (const b of [[corner,right],[right,corner]]) {
  const join=taxiJoins([a,b,[corner,spur]],[]);
  const side=path=>{
    const n=normal(path), offset=n.clone().multiplyScalar(13);
    join(corner,offset,13,corner===path[0]);
    assert.ok(Math.abs(offset.dot(n)-13)<1e-9,'retain exactly 26 m normal to the centre line');
    return offset.y<0?offset.negate():offset;
  };
  assert.ok(side(a).distanceTo(side(b))<1e-9,'both strips must end on the same cross-section');
}

// An acute fork, reverse stub or a near miss must not change the through line.
for (const path of [[corner,spur],[corner,left.clone().add(p(0,15))],[p(170.01,-150),right]]) {
  const join=taxiJoins([[left,corner],path],[]);
  const offset=p(0,13);
  join(corner,offset,13,false);
  assert.deepEqual(offset,p(0,13));
}
const edge=[p(0,-100),p(20,100),p(-99,100),p(-99,-100)];
for (const x of [9.85,11]) {
  const start=p(x,0), offset=p(0,13);
  taxiJoins([[start,p(100,0)]],[[edge]])(start,offset,13,true);
  assert.equal(offset.y,13);
  assert.ok(Math.abs(offset.x-(x<10?1.3:0))<1e-9,'only an endpoint on a measured apron edge gets a parallel cap');
}
console.log('PASS streamed taxi joints retain centre, normal width and branch gaps');

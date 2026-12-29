import assert from 'node:assert/strict';
import { Vector2 } from 'three';
import { clipTaxi, taxiJoins } from '../src/maps/world/taxi-joins.js';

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

// Segment clipping must not draw a shortcut between two disjoint pieces.
// A tangent, a point, or a segment whose extension hits the field is empty.
for(const line of [[p(-30,10),p(20,10)],[p(-20,0),p(-14,0)],[p(14,0),p(20,0)],
  [p(-10,0),p(-14,0)],[p(7,1),p(7,1)]]) {
  assert.deepEqual(clipTaxi(line,10),[]);
  assert.deepEqual(clipTaxi(line.reverse(),10),[]);
}
const [across]=clipTaxi([p(-24,6),p(22,6)],10);
assert.ok(across[0].distanceTo(p(-8,6))<1e-9 && across[1].distanceTo(p(8,6))<1e-9);
const a=p(0,0), b=p(8,0), outside=p(18,0), c=p(0,6);
const runs=clipTaxi([a,b,outside,c],10);
assert.equal(runs.length,2);
assert.equal(runs[0][0],a);
assert.equal(runs[0][1],b);
assert.equal(runs[1].at(-1),c);
assert.ok(runs[0].at(-1).distanceTo(p(10,0))<1e-9);
assert.ok(Math.abs(runs[1][0].length()-10)<1e-9 && runs[1][0].y>1);
console.log('PASS disk clipping keeps disjoint taxiways, seam identity and both crossing directions');

// The earlier field renders the middle interval. A neighbouring airport
// owns the two tails. Preserve both cuts in a translated local frame.
const whole=[p(-4,9),p(42,9)];
const [owned]=clipTaxi(whole,10,16,3);
const others=clipTaxi(whole,10,16,3,true);
assert.equal(others.length,2);
assert.equal(others[0][0],whole[0]);
assert.equal(others[1].at(-1),whole.at(-1));
assert.deepEqual(others[0].at(-1),owned[0]);
assert.deepEqual(others[1][0],owned[1]);
assert.deepEqual(clipTaxi([p(24,2),p(10,3)],10,16,3,true),[]);
assert.deepEqual(clipTaxi([p(30,2),p(32,3)],10,16,3,true),[[p(30,2),p(32,3)]]);
console.log('PASS neighbouring taxi geometry partitions without duplicate lane sections');

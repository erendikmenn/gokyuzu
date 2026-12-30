import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { groundGame, distance } from './ground-game.mjs';
import { sampleLane } from '../src/ground/taxi-driver.js';

// Count actual scenery queries instead of comparing machine-dependent
// wall-clock timings. A clear apron needs one sweep, not every alternative.
function plan(obstacle) {
  const g=groundGame('KSFO',{spawn({ends}){
    const r=ends.find(r=>r.ident==='28R');
    return {x:r.px+1300*r.dx,z:r.pz+1300*r.dz,heading:r.course};
  }});
  assert.ok(g.request());
  let queries=0;
  const hit=g.world.hitTest;
  g.world.hitTest=(x,y,z,r)=>{
    queries++;
    if(obstacle && distance(obstacle,{x,z})<r+.4)return true;
    return hit(x,y,z,r);
  };
  g.press('planIn');
  for(let i=0;i<80 && g.ops.active.phase==='brakeIn';i++)g.step();
  const {lane}=g.ops.active;
  assert.ok(g.f.parkingBrake);
  g.dispose();
  return {queries,lane};
}
if (!hasAirportMesh('KSFO')) process.exit(0);
const {queries,lane}=plan();
assert.ok(lane && queries>0 && queries<15000,queries+' collision queries');
const point=sampleLane(lane.points,lane.apron+7);
const other=plan(point);
if(other.lane) {
  for(let s=other.lane.apron;s<=other.lane.length;s++)assert.ok(distance(point,sampleLane(other.lane.points,s))>3);
}
const closed=plan(lane.points.at(-1));
assert.ok(!closed.lane,'closed stand does not receive automatic taxi authority');
console.log('PASS A7',queries,'scenery queries, obstructed turn and closed stand');

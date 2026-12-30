import assert from 'node:assert/strict';
import {coverPlan} from '../src/maps/world/cover.js';
for (const lon of [-180,-179.999,0,179.999,180]) for(const lat of [-84.94,0,84.94]) for (const side of [3,5]) {
  const plan=coverPlan({lat,lon,headingDeg:90},side);
  assert.equal(plan.length,side**2);
  assert.equal(new Set(plan.map(t=>t.slot)).size,plan.length);
  assert.equal(plan[0].score,0);
  assert.ok(plan.every(t=>t.x>=0 && t.x<16384 && t.y>=0 && t.y<16384));
}
assert.deepEqual(coverPlan({lat:85,lon:33},3),[]);
assert.deepEqual(coverPlan({lat:34,lon:33},5,false),[]);
console.log('World cover slots, dateline and polar fallback ok');

import {streamTiles} from '../src/maps/world/surface-stream.js';
for(const side of [3,5]){
 const initial=coverPlan({lon:179.999,lat:10},side);
 const next=coverPlan({lon:-179.999,lat:10},side,true,16384%side);
 assert.equal(next.filter(t=>initial.some(a=>t.key===a.key && t.slot===a.slot)).length,side*(side-1));
}
const arrived=[];
const q=streamTiles(t=>t.slot>=3?Promise.resolve({close(){}}):new Promise(()=>{}),
  t=>arrived.push(t.slot),()=>{},t=>t.slot>=3);
const jobs=Array.from({length:9},(_,i)=>({slot:i,n:14,key:String(i),score:i}));
q.plan(jobs.slice(0,3));
q.plan(jobs);
for(let i=0;i<12;i++){await new Promise(r=>setImmediate(r));q.tick(.016);}
assert.deepEqual(arrived,[3,4,5,6,7,8]);
q.dispose();
console.log('PASS all six local tiles installed while remote jobs are stalled');

import {coverLead} from '../src/maps/world/cover.js';
for(const headingDeg of [0,30,42,90,137,180,230,270,340,359.9]){
 for(const lat of [-84.94,-42,0,41.045,84.94]){
  for(const lon of [-180,29.035,179.999]){
   const p={lat,lon,headingDeg}, lead=coverLead(headingDeg,5);
   const ahead=coverPlan(p,5,true,0,lead), center=coverPlan(p,3);
   assert.equal(ahead[0].key,center[0].key);
   assert.equal(new Set(ahead.map(t=>t.slot)).size,25);
   assert.ok(center.every(t=>ahead.some(s=>s.key===t.key)));
   assert.deepEqual(coverLead(headingDeg,3),[0,0]);
  }
 }
}
console.log('PASS forward coverage preserves centre and all eight neighbours');

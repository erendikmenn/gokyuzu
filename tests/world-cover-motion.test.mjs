// Small turns near the middle of a cell used to replace whole strips at
// the leading edge while the aircraft hardly moved. Repeat the Hong Kong
// harbour sweep with physical displacements, not an assigned course.
import assert from 'node:assert/strict';
import {coverLead,coverPlan,coverTrack} from '../src/maps/world/cover.js';

const n=16384;
function point(u,v) {
  return {lon:u*360/n-180,lat:Math.atan(Math.sinh(Math.PI*(1-v/8192)))*180/Math.PI};
}
function verify(u,v,lead) {
  const p=point(u,v),plan=coverPlan(p,5,true,0,lead);
  assert.equal(plan.length,25);
  assert.equal(new Set(plan.map(t=>t.slot)).size,25);
  assert.ok(Math.hypot(...lead)<=.940001);
  assert.ok(coverPlan(p,3).every(t=>plan.some(c=>c.key===t.key)));
}
const airport=coverTrack(5),compact=coverTrack(3);
const out=[NaN,NaN], moving=coverTrack(5);
for(const active of [true,false,true,false]){
  assert.equal(moving(3.3,6000,active,out),out);
  assert.deepEqual(out,[0,0]);
  assert.equal(moving(4.1,6000,active,out),out);
  assert.ok(active ? out[0]>.9 : out[0]===0);
}
for(let f=0;f<=240;f++) {
  const a=f*Math.PI/120;
  const u=13388.4426695+76*Math.sin(a)/2260;
  const v=7150.5415997-36*(1-Math.cos(a))/2260;
  const lead=airport(u,v);
  assert.equal(Math.floor(u+lead[0]),13388);
  assert.equal(Math.floor(v+lead[1]),7150);
  verify(u,v,lead);
  assert.deepEqual(compact(u,v),[0,0]);
}
assert.deepEqual(airport(1888,5100),[0,0]);
for(let i=0;i<=100;i++) {
  const u=1888+i*.01,v=5100;
  const lead=airport(u,v);
  if(i>25)assert.ok(Math.abs(lead[0]-coverLead(90,5)[0])<1e-6);
  verify(u,v,lead);
}
assert.deepEqual(airport(1889,5100,false),[0,0]);
for(const sign of [-1,1]) {
  const track=coverTrack(5);
  for(let j=-200;j<200;j++){
    const u=(n+sign*(j+.5)*.01)%n,v=6500.5,lead=track(u,v);
    verify(u,v,lead);
    if(j>-170)assert.ok(Math.abs(lead[0]-.94*sign)<1e-5);
  }
}
console.log('PASS stable taxi turns, sustained forward bias, teleports, compact grids and both date-line crossings');

// Oscillating over any exact edge must not move the survey centre. The
// Web Mercator date line represents the same physical location twice.
for(const x of [0,13388,13388.999,13388.5])for(const z of [7150,7150.001,7150.999]) {
  const track=coverTrack(5);
  for(let j=0;j<=240;j++){
    const angle=j*Math.PI/120;
    const u=(x+n+76*Math.sin(angle)/2260)%n;
    const v=z+36*(1-Math.cos(angle))/2260;
    const lead=track(u,v);
    assert.equal((Math.floor(u+lead[0])+n)%n,Math.floor(x));
    assert.equal(Math.floor(v+lead[1]),Math.floor(z));
    verify(u,v,lead);
  }
}
console.log('PASS no survey strip replacement during a short turn across a tile edge');

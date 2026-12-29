import assert from 'node:assert/strict';
import { atStand } from '../src/ground/stands.js';
import { alignedEntries } from '../src/ground/tow-path.js';
import { planArrival } from '../src/ground/arrival-path.js';
import { clearTowPath } from '../src/ground/guidance.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

// LTFG 08: the runway exit terminates on an open apron facing stand 6.
// Work in metres along/across the strip, including rotated mirrors and
// chart vertex order. The taxi graph stops at the real final vertex.
const deg=Math.PI/180;
for(const spec of [a350,a320neo,b737]) for(const side of [1,-1]) for(const headingDeg of [80.737,0,291]) for(const reverse of [false,true]){
  const start={x:-350872,z:1452,h:headingDeg};
  const point=(s,d)=>atStand(start,s,side*d);
  const stop={...point(1755.95,190.23),h:headingDeg+side*89.45,nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
  const line=[[1613.53,.29],[1745.81,55.71],[1751.71,58.51],[1757.74,63.78],[1762.2,69.78],
    [1765.03,76.99],[1766.49,83.52],[1766.15,102.43],[1765.45,107.19]].map(p=>point(...p));
  const tip=line.at(-1);
  if(reverse)line.reverse();
  const gate={mapped:true,paved:()=>true},apt={gate,meta:{origin:[0,0]},ground:{children:[]}};
  const world={getGroundHeight:()=>1,isWater:()=>false,hitTest:()=>false};
  const entries=(paths=[line],field=apt)=>alignedEntries(stop,spec,paths,field);
  const paths=entries();
  assert.equal(paths.length,1);
  const [lead]=paths;
  assert.ok(Math.hypot(tip.x-lead.exit.x,tip.z-lead.exit.z)<.01);
  assert.ok(lead.parts.every(p=>Math.abs(p.k)<=1/Math.max(19,lead.base*.96)));
  assert.ok(clearTowPath(apt,world,spec,lead));
  const middle=lead.points[Math.floor(lead.points.length/2)];
  const hole=p=>Math.hypot(p.x-middle.x,p.z-middle.z)>1;
  assert.equal(clearTowPath({ ...apt,gate:{...gate,paved:hole}},world,spec,lead),false);
  assert.equal(clearTowPath(apt,{...world,hitTest:()=>true},spec,lead),false);
  assert.equal(clearTowPath(apt,world,spec,lead,p=>p!==middle),false);
  assert.equal(entries([line],{...apt,provisional:true}).length,0);
  assert.equal(entries([line],{gate:{...gate,mapped:false}}).length,0);
  assert.equal(entries([line],{gate:{mapped:true}}).length,0);
  assert.equal(entries([line],{gate:{...gate,openTaxi:()=>[]}}).length,0);
  assert.equal(entries([line],{gate:{...gate,openTaxi:([p])=>[p.slice(0,2)]}}).length,0);
  assert.equal(entries([Object.assign(line.slice(),{apronExit:true})]).length,0);
  assert.equal(entries([line,[tip,point(1950,107)]]).length,0);
  assert.equal(entries([line,[point(1700,107),point(1888,107)]]).length,0);
  assert.equal(entries([[point(1625,106),tip]]).length,0);
  const r={px:start.x,pz:start.z,dx:Math.sin(headingDeg*deg),dz:-Math.cos(headingDeg*deg),
    width:45,length:2344.55,ident:'08',course:headingDeg*deg,surface:'asphalt'};
  const nose={...point(1536.67,0),h:headingDeg,nose:stop.nose};
  const route=planArrival([line],nose,[r],spec,paths);
  assert.ok(route);
  assert.ok(route.hold && route.apron>route.hold);
  assert.ok(route.alignedEnd>=route.hold+25 && route.alignedEnd<route.length-44);
  const entry=route.points.find(p=>p.s===route.apron);
  assert.ok(Math.hypot(tip.x-entry.x,tip.z-entry.z)<.01);
  assert.equal(planArrival([line],{...nose,...point(1913,0)},[r],spec,paths),null,'no backtrack after final exit');
  assert.equal(planArrival([line],nose,[r,{...r,ident:'09',px:r.px+4000}],spec,paths),null,'no unrelated strip');
}
console.log('PASS aligned stand arrivals with a measured open taxiway and a clear swept lead-in');

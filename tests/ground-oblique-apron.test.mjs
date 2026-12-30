import assert from 'node:assert/strict';
import { spurExit } from '../src/ground/chart-exit.js';
import { atStand } from '../src/ground/stands.js';
import { towOptions } from '../src/ground/tow-path.js';
import { worldApron } from '../src/ground/world-apron.js';
import { planTaxi } from '../src/ground/departure-path.js';
import { taxiStrips } from '../src/ground/runways.js';
import { along, across } from '../src/ground/taxi-graph.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

// Rotated and mirrored geometry of the oblique stub behind KOAK 25.
// The surveyed lane stops at the tail. The same forward route must work
// when its tip sits on either side of the push axis or exactly touches it.
for (const offset of [-3,0,3,9.8]) for (const h of [0,80.44,307]) for (const side of [-1,1]) for (const reverse of [false,true]) {
  const gate={x:458003.7,z:-450631.3,headingDeg:h,heading:h*Math.PI/180,mapped:true,id:'25',icao:'TEST',h};
  const point=(x,z)=>atStand(gate,-z,side*x);
  const lane=[point(offset,133),point(138,281)];
  const ends=lane.map(p=>({...p}));
  if (reverse) lane.reverse();
  const paths=[lane];
  const paved=p=>Math.hypot(p.x-gate.x,p.z-gate.z)<240;
  const strip=z=>({width:46,ends:[
    {...point(-1650,z),headingTrue:h+side*90,ident:'09'},
    {...point(1650,z),headingTrue:h-side*90,ident:'27'}]});
  const airport={icao:gate.icao,runways:[strip(760)]}, strips=taxiStrips(airport);
  const test=(lines=paths,testPaved=paved,runways=strips,open=null)=>spurExit(gate,lines,testPaved,runways,open);
  const link=test();
  assert.equal(link?.apronExit,true);
  // The infinite extension of a remote line can cross this push axis.
  // Its finite length is nowhere near the apron. Order must not matter.
  const remote=[point(8,500),point(10,600)];
  if (reverse) remote.reverse();
  assert.deepEqual(test([lane,remote]),link);
  assert.deepEqual(test([remote,lane]),link);
  const axis={px:ends[0].x,pz:ends[0].z,dx:ends[1].x-ends[0].x,dz:ends[1].z-ends[0].z};
  const length=Math.hypot(axis.dx,axis.dz);
  axis.dx/=length;axis.dz/=length;
  assert.ok(Math.abs(across(axis,link[0]))<.001);
  assert.ok(along(axis,link[0])>20 && along(axis,link[0])<length-20);
  assert.equal(test(paths,null),null);
  assert.equal(test(paths,paved,[]),null);
  assert.equal(test(paths,paved,taxiStrips({runways:[strip(157)]})),null);
  assert.equal(test(paths,paved,strips,()=>false),null);
  assert.equal(test(paths,p=>Math.abs((p.x-gate.x)*Math.cos(gate.heading)+(p.z-gate.z)*Math.sin(gate.heading))>4),null);
  assert.equal(test([...paths,[ends[0],point(-60,135)]]),null,'existing connected junction');
  assert.equal(test([...paths,[point(offset,49),point(offset,196)]]),null,'interior of a separate taxi lane');
  assert.equal(test([...paths,[point(offset+1.3,112),point(offset+1.3,183)]]),null,'within graph snapping tolerance');
  assert.equal(test([[point(10.1,133),point(138,281)]]),null,'outside the stand axis corridor');
  assert.equal(test([[point(12,114),point(3,133),point(138,281)]]),null,'not the end of the path');
  assert.equal(test([[point(-42,72),point(120,215)]]),null,'existing through lane');
  assert.equal(test([[point(-3,133),point(130,153)]]),null,'ordinary push geometry');
  assert.equal(test([[point(-3,133),point(65,323)]]),null,'excessive turn');
  for (const spec of [a350,a320neo,b737]) {
    const stop={...atStand(gate,-spec.contacts.find(c=>c.kind==='nose').position.z),h};
    const through=[point(offset,133),point(138,281),point(600,760)];
    const runway={width:46,surface:'concrete',ends:[
      {...point(450,760),headingTrue:h+side*90,ident:'09'},
      {...point(3450,760),headingTrue:h-side*90,ident:'27'}]};
    const ends09=taxiStrips({icao:gate.icao,runways:[runway]});
    const lanes=[reverse?through.reverse():through,remote];
    const lead=test(lanes,paved,ends09);
    assert.ok(lead?.apronExit);
    lanes.push(lead);
    const [tow]=towOptions(stop,spec,lanes);
    assert.equal(tow.kind,'link');
    assert.equal(planTaxi(lanes,tow.exit,ends09,spec,'09')?.end?.ident,'09');
    const turns=towOptions(stop,spec,[link]);
    assert.ok(turns.length>0);
    for(const {exit} of turns) {
      const turn=side*(exit.h-h);
      assert.ok(turn>90 && turn<=122,'keep tow steering and exit limits');
      const hdg=exit.h*Math.PI/180;
      assert.ok(axis.dx*Math.sin(hdg)-axis.dz*Math.cos(hdg)>.91);
    }
    const resident={...gate,stop,paved,chartPaths:()=>paths};
    const site=worldApron({gate:resident,x:gate.x,z:gate.z,regional:'sf',radius:1200},airport,null,spec);
    const connected=site.taxiPaths();
    assert.equal(connected.at(-1).apronExit,true);
    const choices=towOptions(stop,spec,connected);
    assert.equal(choices[0]?.kind,'link','prefer the connected route with the full chart present');
    assert.ok(side*(choices[0].exit.h-h)>90 && side*(choices[0].exit.h-h)<=122);
    assert.equal(connected,site.taxiPaths());
    assert.equal(paths.length,1);
    assert.equal(site.ground.children.filter(o=>o.name==='apt-taxiway').length,1,'guidance never proves its own pavement');
    resident.openTaxi=lines=>lines.filter(path=>!path.apronExit);
    assert.equal(site.taxiPaths().length,1,'new occupancy immediately closes the apron exit');
  }
}
console.log('PASS oblique apron exits require a clear surface, a real dead end and a forward taxi turn');

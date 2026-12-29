// Validate chart and resident apron connectivity against independent wheel paths.
import assert from 'node:assert/strict';
import { worldApron } from '../src/ground/world-apron.js';
import { atStand } from '../src/ground/stands.js';
import { clearStrip, monitorTow, pavement } from '../src/ground/guidance.js';
import spec from '../src/aircraft/a350/spec.js';

function station({heading=0, mapped=true, crossing=false, missing=false, measured=false,
  hole=false, wheelGap=false, gapStart=70, raised=false, oblique=false, isolated=false, reverse=false, occupied=false}={}) {
  const h=heading;
  const gate={x:4800,z:-3700,h,mapped,headingDeg:h,heading:h*Math.PI/180,id:'007',icao:'TST1'};
  const point=(x,z)=>atStand(gate,-z,x);
  const rect=(a,b,c,d)=>[point(a,b),point(c,b),point(c,d),point(a,d)];
  const apron=rect(-82,-35,205,200);
  const branch=oblique?[point(3,133),point(138,281)]:
    raised?[point(172,176),point(172,540)]:[point(165,72),point(710,72)];
  if (reverse) branch.reverse();
  const paths=[branch];
  if (measured) paths.push([point(-90,92),point(170,92)]);
  if (!isolated) {
    const island=wheelGap?rect(-10,gapStart,10,gapStart+14):oblique?rect(-19,78,-5,168):rect(45,-12,67,191);
    paths.aprons=[hole||wheelGap?[apron,island.reverse()]:[apron]];
  }
  gate.chartPaths=()=>paths;
  if (occupied) gate.openTaxi=(lines,span)=>{ assert.equal(span,spec.span);return lines.filter(l=>!l.apronExit); };
  const z=crossing?70:1200;
  const airport={icao:gate.icao,runways:missing?[]:[{width:55,ends:[
    {...point(-1300,z),headingTrue:h+90,ident:'09'},
    {...point(1300,z),headingTrue:h+270,ident:'27'}]}]};
  const field={gate,x:4900,z:-3800,needsTiles:true,radius:1500};
  const apt=worldApron(field,airport,null,spec);
  const result=apt.taxiPaths();
  assert.equal(apt.taxiPaths(),result);
  assert.ok(!paths.some(l=>l.apronExit),'a shared survey must not acquire synthetic lanes');
  return {gate, field, apt, point, paths, exit:result.find(l=>l.apronExit)};
}

for (const heading of [0,37,190,305]) for (const reverse of [false,true]) {
  const {field,apt,gate,point,paths,exit}=station({heading,reverse});
  assert.equal(exit?.length,2);
  assert.ok(Math.hypot(exit[0].x-point(165,72).x,exit[0].z-point(165,72).z)<.001);
  assert.equal(apt.ground.children.filter(o=>o.name==='apt-taxiway').length,1);
  assert.ok(pavement(apt,gate,300)(point(92,78)));
  field.taxiPaths=()=>[];
  assert.equal(apt.taxiPaths().at(-1),exit,'tile eviction cannot change a valid exit');
  assert.equal(paths.length,1);
}

for (const unsafe of [{mapped:false},{crossing:true},{missing:true},{measured:true},{isolated:true},{occupied:true}]) {
  assert.equal(station(unsafe).exit,undefined,JSON.stringify(unsafe));
}
const blocked=station({hole:true});
assert.equal(blocked.exit,undefined,'no crossing an unpaved island');
assert.ok(!pavement(blocked.apt,blocked.gate,300)(blocked.point(55,71)));
assert.ok(station({raised:true}).exit?.length>2,'turn onto an offset surveyed branch');
for (const heading of [0,37,190,305]) for (const reverse of [false,true]) {
  const {apt,gate,exit}=station({oblique:true,heading,reverse});
  assert.ok(exit,'a streamed apron can reach the same dead end as a regional apron');
  assert.equal(apt.ground.children.filter(o=>o.name==='apt-taxiway').length,1);
  gate.openTaxi=lines=>lines.filter(path=>!path.apronExit);
  assert.ok(!apt.taxiPaths().some(path=>path.apronExit),'retire the spur on an occupancy change');
}
for(const blocked of [{mapped:false},{missing:true},{hole:true},{occupied:true},{isolated:true},{measured:true}]){
  assert.equal(station({oblique:true,...blocked}).exit,undefined,JSON.stringify(blocked));
}
// A connected lane does not prove the preceding tow. The bay's visual
// lead-in crosses an island between 70 and 84 m behind the stand.
for(const heading of [0,37,190,305]){
  const {apt,gate,point,exit}=station({oblique:true,wheelGap:true,heading});
  assert.ok(exit);
  const supported=pavement(apt,gate,300);
  for(const x of [-5.3,0,5.3]){
    assert.ok(supported(point(x,69)) && supported(point(x,85)));
    assert.ok(!supported(point(x,77)),'a marked lead-in cannot cover a wheel gap');
  }
}
// The visible apron can arrive before its separate taxi chart. Check the
// entire push including removal, replacement and reacquisition of the tile.
for(const heading of [0,58,191,315]){
  const site=station({heading,wheelGap:true,gapStart:40});
  const {apt,field,gate,point}=site;
  const geometry=a=>a.ground.children.find(m=>m.name==='apt-apron').geometry;
  const island=geometry(apt), open=geometry(station({heading}).apt);
  const world={getGroundHeight:()=>0,isWater:()=>false,hitTest:()=>false};
  const nose=-spec.contacts.find(c=>c.kind==='nose').position.z;
  const stop={...atStand(gate,nose),h:heading,nose};
  const tow=()=>clearStrip(apt,world,spec,stop);
  let paths=[],tiles=[island];
  gate.chartPaths=()=>undefined;
  field.taxiPaths=()=>paths;
  field.apronMeshes=()=>tiles;
  assert.equal(tow(),false,'no chart yet, resident island under the rear wheels');
  assert.ok(!pavement(apt,gate,300)(point(5.3,45)));
  paths=[];tiles=[open];
  assert.ok(tow(),'actual uninterrupted apron enables the push');
  const path={length:56,points:Array.from({length:57},(_,s)=>({
    ...atStand(stop,-s),s,h:heading,nose
  }))};
  const moving=monitorTow(apt,world,spec,path);
  assert.ok(moving(0) && moving(34));
  // Stream in a new apron inside a normal half-metre probe interval.
  // The first unsupported rear wheel is less than four metres away.
  paths=[];tiles=[island];
  assert.equal(moving(34.1),false,'recheck the live apron under the moving tug');
  assert.equal(moving(34.1),false,'same position is still blocked');
  paths=[];tiles=[open];
  assert.ok(moving(34.1),'same position released on fresh continuous concrete');
  gate.chartPaths=()=>site.paths;
  assert.equal(moving(34.2),false,'the full chart arriving during a push also counts');
  gate.chartPaths=()=>undefined;
  // At 34.1 m the nose is 8.19 m aft of the gate reference. Its next
  // sampled pose is at 9.09 m, just beyond the far edge of this opening.
  const behind=geometry(station({heading,wheelGap:true,gapStart:-5}).apt);
  const live={position:point(0,34.1),heading};
  const onWheel=monitorTow(apt,world,spec,path,undefined,live);
  assert.ok(onWheel(34));
  paths=[];tiles=[behind];
  assert.equal(onWheel(34.1),false,'current wheel lost support between two samples');
  paths=[];tiles=[open];
  assert.ok(onWheel(34.1));
  paths=[];tiles=[];
  assert.ok(apt.provisional);
  paths=[];tiles=[island];
  assert.equal(tow(),false,'reacquired pavement is authoritative');
  gate.chartPaths=()=>site.paths;
  assert.equal(tow(),false,'the full chart also contains the hole');
  // Permanent stands can bridge an unclassified patch with a concrete
  // lead-in. The same triangles used only for yellow paint cannot carry gear.
  field.needsTiles=false;
  const group={getObjectByName:()=>mounted};
  const apron={geometry:island};
  let kind=4;
  const lead={geometry:{...open,attributes:{...open.attributes,detail:{getZ:()=>kind}}}};
  const mounted={getObjectByName:name=>name==='aprons'?apron:name==='gate-apron'?lead:null};
  const resident=()=>clearStrip(worldApron(field,apt.airport,group,spec),world,spec,stop);
  assert.equal(resident(),false,'painted area over the opening');
  kind=0;
  assert.ok(resident(),'physically mounted concrete over the opening');
}
console.log('PASS chart exits require a clear surveyed apron, a connecting lane and known runway limits');

// An existing regional apron has its own draped triangles and parked
// aircraft. Keep its surveyed lane and try an open approach to the same
// chart end if the shortest connection would sweep across a parked wing.
{
  const {field,gate,point,paths}=station();
  const airport={icao:gate.icao,runways:[{width:45,ends:[
    {...point(-1200,780),headingTrue:90,ident:'09'},
    {...point(1200,780),headingTrue:270,ident:'27'}]}]};
  field.regional='tr';
  field.needsTiles=false;
  gate.stop=point(0,-25.91);
  gate.paved=()=>true;
  gate.openTaxi=lines=>lines.filter(line=>!line.apronExit || line.at(-1).z>point(0,80).z);
  const apt=worldApron(field,airport,null,spec);
  const result=apt.taxiPaths();
  assert.equal(result,apt.taxiPaths());
  assert.equal(result[0],paths[0]);
  assert.ok(result.at(-1).apronExit);
  assert.ok(result.at(-1).at(-1).z>point(0,80).z);
  gate.paved=p=>Math.abs(p.x-point(42,0).x)>1.5;
  assert.deepEqual([...apt.taxiPaths()],[...paths],'no guide across a narrow gap in the draped surface');
  gate.paved=()=>true;
  gate.openTaxi=lines=>lines.filter(line=>!line.apronExit);
  assert.deepEqual([...apt.taxiPaths()],[...paths],'a parked plane can block every route');
  assert.equal(paths.length,1);
}
console.log('PASS regional taxi chart respects the mounted apron, parked aircraft and replacement geometry');

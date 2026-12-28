import assert from 'node:assert/strict';
import { worldApron } from '../src/ground/world-apron.js';
import { atStand } from '../src/ground/stands.js';
import { pavement } from '../src/ground/guidance.js';
import spec from '../src/aircraft/a350/spec.js';

function station({heading=0, mapped=true, crossing=false, missing=false, measured=false,
  hole=false, raised=false, isolated=false, reverse=false, occupied=false}={}) {
  const h=heading;
  const gate={x:4800,z:-3700,h,mapped,headingDeg:h,heading:h*Math.PI/180,id:'007',icao:'TST1'};
  const point=(x,z)=>atStand(gate,-z,x);
  const rect=(a,b,c,d)=>[point(a,b),point(c,b),point(c,d),point(a,d)];
  const apron=rect(-82,-20,205,200);
  const branch=raised?[point(172,176),point(172,540)]:[point(165,72),point(710,72)];
  if (reverse) branch.reverse();
  const paths=[branch];
  if (measured) paths.push([point(-90,92),point(170,92)]);
  if (!isolated) paths.aprons=[hole?[apron,rect(45,-12,67,191).reverse()]:[apron]];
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
console.log('PASS chart exits require a clear surveyed apron, a connecting lane and known runway limits');

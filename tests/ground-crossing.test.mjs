import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { groundField, groundPage } from './ground-game.mjs';
import { planArrival } from '../src/ground/arrival-path.js';
import { arrivalLegs } from '../src/ground/arrival-legs.js';
import { worldApron } from '../src/ground/world-apron.js';
import { createStandAllocator } from '../src/ground/stands.js';
import { clearTowPath, pavement } from '../src/ground/guidance.js';
import { towOptions } from '../src/ground/tow-path.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { enters } from '../src/ground/taxi-graph.js';
import jet from '../src/aircraft/a350/spec.js';

groundPage();
for(const [id,ident,s] of [['KSFO','28R',1330],['KSFO','28L',1330],['LTFM','34L',1150]]) {
  const {field,world,airport,ends,loaded}=groundField(id);
  const apt=worldApron(field,airport,world.terrain.object,jet),stop=createStandAllocator(apt.meta).reserve(jet);
  const paths=apt.taxiPaths(),safe=towOptions(stop,jet,paths).filter(p=>clearTowPath(apt,world,jet,p));
  const r=ends.find(e=>e.ident===ident);
  const nose={x:r.px+s*r.dx,z:r.pz+s*r.dz,h:r.course*180/Math.PI};
  const lane=planArrival(paths,nose,ends,jet,safe);
  assert.ok(lane,id+' '+ident);
  const {legs}=lane;
  assert.equal(legs[0].phase,'vacate');
  assert.equal(legs.at(-1).phase,'inbound');
  assert.equal(legs.at(-1).goal,lane.length);
  const via=legs[0].via.map(r=>r.ident),crossings=legs.filter(l=>l.phase==='cross');
  if(id==='KSFO'){
    assert.deepEqual(via,['01R','19R']);
    assert.deepEqual(crossings.map(l=>l.strip.ident),ident==='28R'?['28L']:[]);
  } else {
    assert.ok(crossings.some(l=>l.strip.ident==='34R'));
    // B9 / B10 join across the old northwest tile cut. Check wheel
    // corridors against the original regional surface, not the chart.
    if (hasAirportMesh(id)) {
      const paved=pavement(loaded.apt,{x:-22300,z:-29500},600);
      let covered=0;
      for(let d=0;d<lane.apron;d+=3){
        const p=sampleLane(lane.points,d);
        if(p.x < -22600 || p.x > -21950 || p.z > -29350)continue;
        for (const dz of [-7,0,7])assert.ok(paved({x:p.x,z:p.z+dz}),'unmapped wheel path across the northwest taxiway');
        covered+=3;
      }
      assert.ok(covered>600,'avoid the occupied 500 row along the surveyed northern taxiway');
    }
  }
  for(const [i,leg] of legs.entries()) {
    const start=legs[i-1]?.goal||0;
    assert.ok(leg.goal>start+5);
    const next=sampleLane(lane.points,leg.goal);
    assert.ok(!world.isOnRunway(next.x,next.z));
    if(leg.phase!=='cross')continue;
    const strip=leg.strip;
    const offset=p=>(p.x-strip.px)*strip.dz-(p.z-strip.pz)*strip.dx;
    const a=offset(sampleLane(lane.points,start)),b=offset(next);
    assert.ok(a*b<0 && Math.abs(a)>85 && Math.abs(b)>strip.width/2+jet.length);
    assert.equal(legs[i-1].short,strip);
  }
  console.log('PASS',id,ident,'via',via.join(','),'then',legs.map(l=>l.phase+(l.strip?.ident||'')).join(' → '));
  field.dispose();
}

// Crossing a mapped runway is not permission to use it as a taxiway.
const strip={px:0,pz:-1500,dx:0,dz:1,width:60,length:3000,ident:'18'};
function legs(xz,r=strip,arrival={},nose) {
  let length=0;
  const points=xz.map(([x,z],i)=>{
    if(i)length+=Math.hypot(x-xz[i-1][0],z-xz[i-1][1]);
    return {x,z,s:length};
  });
  return arrivalLegs({points,length,apron:length-50,...arrival},[r],jet,nose);
}
assert.deepEqual(legs([[-300,0],[300,0]]).map(l=>l.phase),['inbound','cross','inbound']);
assert.equal(legs([[-300,0],[0,0],[0,400],[300,400]]),null,'taxi along runway');
assert.equal(legs([[-300,0],[-10,30],[-300,60]]),null,'enter and return on same side');
assert.equal(legs([[-300,0],[45,0]]),null,'no space to clear and park');
assert.equal(legs([[-50,0],[300,0]]),null,'no space to stop before entry');
assert.equal(legs([[-300,0],[300,0]],{...strip,ident:''}),null,'unidentified active runway');
// Cross on the landing roll, turn off, then wait for a second
// clearance before crossing the same physical strip on a taxiway.
const end={px:-500,pz:0,dx:1,dz:0,width:45,length:1800,ident:'09'};
const loop=[[-300,0],[300,0],[300,400],[-300,400]];
const twice=legs(loop,strip,{end,hold:715});
assert.deepEqual(twice.map(l=>l.phase),['vacate','inbound','cross','inbound']);
assert.deepEqual(twice[0].via,[strip]);
assert.equal(twice[1].short,strip);
assert.equal(twice[2].strip,strip);
assert.ok(twice[1].goal>twice[0].goal+20);
const stop=[[-8,0],[300,0],[300,400],[-300,400]];
assert.deepEqual(legs(stop,strip,{end,hold:423})[0].via,[strip]);
assert.equal(legs(stop),null,'no automatic clearance on a taxiway in the protected area');
assert.equal(legs(stop,{...strip,ident:''},{end,hold:423}),null,'unidentified intersection');
assert.equal(legs([[8,0],...stop.slice(1)],strip,{end,hold:423}),null,'past the intersection');
// With the measured pose and a fuselage still across the pavement,
// Tower may explicitly clear the rest of the roll. The same geometry
// is insufficient when the player has turned or cleared the crossing.
const partlyOver=(x,nose,next=[])=>legs([[x,0],...next,...stop.slice(1)],strip,{end,hold:380},nose);
assert.deepEqual(partlyOver(8,{x:8,z:0,h:90})[0].via,[strip]);
assert.deepEqual(partlyOver(80,{x:80,z:0,h:90})[0].via,[strip]);
assert.equal(partlyOver(8,{x:8,z:0,h:85}),null,'unverified heading');
assert.equal(partlyOver(8,{x:5,z:0,h:90}),null,'stale pose');
assert.equal(partlyOver(8,{x:8,z:0,h:90},[[32,5]]),null,'premature turn');
assert.equal(partlyOver(8,{x:8,z:0,h:90},[[5,0]]),null,'backtracking');
assert.deepEqual(partlyOver(100,{x:100,z:0,h:90})[0].via,[],'fully beyond crossing');
assert.equal(legs([[-8,0],[0,5],...stop.slice(1)],strip,{end,hold:423}),null,'turn within the intersection');
assert.equal(legs([[-8,0],[-14,0],...stop.slice(1)],strip,{end,hold:423}),null,'backtrack inside crossing');
assert.equal(legs(loop),null,'no two arbitrary taxi crossings');
assert.equal(legs(loop,strip,{end,hold:1250}),null,'second hold before vacating');
assert.equal(legs([...loop,[-300,650],[300,650]],strip,{end,hold:715}),null,'third crossing');
assert.equal(legs([...loop.slice(0,3),[1,400],[300,450]],strip,{end,hold:715}),null,'second entry returns to same side');
console.log('PASS no implicit crossing at unsafe, partial or unidentified intersections');

// Both endpoints and the crossing of the infinite centreline can lie
// beyond the thresholds, yet the wing still overlaps the runway.
const entersStrip=(x,z,u,v)=>enters({x,z},{x:u,z:v},[strip],jet.span/2+4);
assert.ok(entersStrip(40,-1900,40,1900));
assert.ok(entersStrip(35,1800,50,-1800));
assert.ok(entersStrip(-200,-1535,200,-1535));
assert.ok(!entersStrip(-200,-1580,200,-1580));
assert.ok(!entersStrip(75,-1900,75,1900));
assert.ok(!entersStrip(150,-1450,-15,-1690));
assert.ok(entersStrip(0,0,0,0));
console.log('PASS swept protection of runway ends and parallel segments');

// An oblique threshold can miss the entire landing axis, yet the
// corner of its square end buffer still touches the planned roll.
const oblique={px:0,pz:-69,dx:Math.SQRT1_2,dz:-Math.SQRT1_2,width:45,length:3000,ident:'04'};
const roll=[[-300,0],[300,0],[300,400]];
const measured={x:-300,z:0,h:90};
const rollout={end,hold:715};
assert.ok(enters(measured,{x:300,z:0},[oblique],jet.span/2+4));
assert.deepEqual(legs(roll,oblique,rollout,measured)[0].via,[]);
const opposite={...oblique,px:3000*oblique.dx,pz:-69+3000*oblique.dz,dx:-oblique.dx,dz:-oblique.dz,ident:'22'};
assert.deepEqual(legs(roll,opposite,rollout,measured)[0].via,[]);
assert.equal(legs(roll,oblique),null,'never cut the corner in a taxi');
assert.equal(legs(roll,oblique,rollout),null,'require actual landing pose');
assert.equal(legs(roll,oblique,rollout,{...measured,h:84}),null,'require runway heading');
assert.equal(legs(roll,oblique,rollout,{...measured,x:-301}),null,'reject stale rollout');
assert.equal(legs(roll,{...oblique,pz:-58},rollout,measured),null,'protect the whole fuselage as well as the wings');
assert.equal(legs([roll[0],[-65,3],...roll.slice(1)],oblique,rollout,measured),null,'stay on the active centreline');
assert.equal(legs([roll[0],[-70,0],[-69,1],...roll.slice(1)],oblique,rollout,measured),null,'no sharp turn within the band');
assert.equal(legs([roll[0],[-70,0],[-75,0],...roll.slice(1)],oblique,rollout,measured),null,'no reversing');
console.log('PASS straight rollout clear of an oblique threshold, no implicit taxi shortcuts');

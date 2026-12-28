import assert from 'node:assert/strict';
import { groundPage, groundField, distance } from './ground-game.mjs';
import { planArrival } from '../src/ground/arrival-path.js';
import { worldApron } from '../src/ground/world-apron.js';
import { atStand, createStandAllocator } from '../src/ground/stands.js';
import { clearTowPath } from '../src/ground/guidance.js';
import { towOptions } from '../src/ground/tow-path.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import jet from '../src/aircraft/a350/spec.js';

groundPage();
for(const [id,ident,station] of [['LTFM','36',1350],['KSFO','28L',1850]]) {
  const {field,world,airport,ends} = groundField(id);
  const apt = worldApron(field,airport,world.terrain.object,jet);
  const stop = createStandAllocator(apt.meta).reserve(jet);
  const paths = apt.taxiPaths();
  const safe = towOptions(stop,jet,paths).filter(path=>clearTowPath(apt,world,jet,path));
  const r = ends.find(r=>r.ident===ident);
  const start = {x:r.px+station*r.dx,z:r.pz+station*r.dz,h:r.course*180/Math.PI,nose:stop.nose};
  const route = planArrival(paths,start,ends,jet,safe);
  assert.ok(route,id+' '+ident+' needs a connected exit');
  assert.equal(route.end.ident,ident);
  assert.ok(distance(route.points[0],start)<.01 && distance(route.points.at(-1),stop)<.01);
  assert.ok(route.hold>60 && route.hold<route.length-60);
  const handoff = sampleLane(route.points,route.hold);
  assert.ok(Math.abs((handoff.x-r.px)*r.dz-(handoff.z-r.pz)*r.dx)>r.width/2+jet.length);
  for(let i=1;i<route.points.length;i++){
    const a=route.points[i-1],b=route.points[i];
    assert.ok(b.s>a.s && Math.abs(b.s-a.s-distance(a,b))<.001);
  }
  // The measured lead-in is the only permitted way off the network.
  for(let s=route.hold;s<route.apron;s+=5){
    const p=sampleLane(route.points,s);
    assert.ok(!world.isOnRunway(p.x,p.z),'no taxi back onto a strip');
    assert.ok(paths.some(line=>line.some((q,i)=>{
      if(!i)return false;
      const a=line[i-1],x=q.x-a.x,z=q.z-a.z;
      const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z)));
      return distance(p,{x:a.x+t*x,z:a.z+t*z})<2.9;
    })),'stay on mapped taxi lines');
  }
  assert.equal(planArrival([],start,ends,jet,safe),null);
  assert.equal(planArrival(paths,start,[],jet,safe),null);
  assert.equal(planArrival(paths,start,ends,jet,[]),null);
  assert.equal(planArrival(paths,{...start,h:start.h+60},ends,jet,safe),null,'no sideways runway start');
  const onExit=offset=>{
    const a=sampleLane(route.points,route.hold+offset),b=sampleLane(route.points,route.hold+offset+3);
    return {...a,h:Math.atan2(b.x-a.x,a.z-b.z)*180/Math.PI,nose:stop.nose};
  };
  const early=onExit(-30),tail=atStand(early,-early.nose-jet.length/2);
  assert.ok(!world.isOnRunway(early.x,early.z) && world.isOnRunway(tail.x,tail.z));
  assert.ok(!planArrival(paths,early,ends,jet,safe),'do not offer Ground with the tail still on the runway');
  const later=planArrival(paths,onExit(35),ends,jet,safe);
  assert.ok(later && !later.end && later.length<route.length,'resume from a mapped taxiway');
  console.log('PASS',id,ident,'→',stop.ref,'clear at',Math.round(route.hold),'m, total',Math.round(route.length),'m');
  field.dispose();
}

// A disconnected taxi line can be near a threshold in plan. Its only
// permitted offset join is a tangent wholly inside the active runway.
{
  const r={px:0,pz:0,dx:1,dz:0,width:45,length:3000,ident:'09',surface:'ASP'};
  const start={x:100,z:0,h:90};
  const exit={x:850,z:220,h:90}, final={exit,length:100,points:[{x:950,z:220},exit]};
  const at=(x,z)=>({x,z});
  const line=(offset=10,turn=offset)=>[at(400,offset),at(465,turn),at(550,160),at(650,220),exit];
  const solve=(paths,strip=r,nose=start)=>planArrival(paths,nose,[strip],jet,[final]);
  const route=solve([line()]);
  assert.equal(route.points[1].z,0);
  assert.ok(route.points[1].x>start.x && route.points[1].x<400);
  assert.deepEqual([route.points[2].x,route.points[2].z],[400,10]);
  assert.equal(solve([line(15)]),null,'insufficient clearance at the outer main tyres');
  assert.equal(solve([line(10,50)]),null,'exit cuts sideways across the runway');
  assert.equal(solve([line(),[at(400,10),at(380,85)]]),null,'a junction is not a tangent endpoint');
  assert.equal(solve([line()],{...r,surface:'GRASS'}),null,'unverified pavement');
  assert.equal(solve([line()],r,{...start,x:300}),null,'not enough runway to track the offset');
  console.log('PASS tangent entry on the landing strip, no off-strip connectors');
}

// Simplification can leave a *single* uninterrupted taxi segment across
// the whole runway. Verify the exact intersection, never project a nearby
// dead end onto a strip or onto an unrecorded section between two pieces.
{
  const r={px:0,pz:0,dx:1,dz:0,width:60,length:2300,ident:'09',surface:'ASP'};
  const start={x:100,z:0,h:90};
  const solve=(x,from=-80,strip=r)=>{
    const exit={x:x+95,z:260,h:90},final={exit,length:100,points:[{x:x+195,z:260},exit]};
    const line=[{x,z:from},{x,z:180},{x:x+46,z:251},exit];
    const route=planArrival([Object.freeze(line)],start,[strip],jet,[final]);
    assert.equal(line.length,4,'never edit the shared survey');
    return route;
  };
  const lane=solve(400);
  assert.deepEqual(lane.points[1],{x:400,z:0,s:300});
  assert.ok(lane.hold>300 && lane.legs[0].phase==='vacate');
  assert.equal(solve(400,31),null,'no connector to a dead end');
  assert.equal(solve(400,-15),null,'require a full crossing');
  assert.equal(solve(2290),null,'insufficient room ahead');
  assert.equal(solve(132),null,'insufficient room to turn');
  assert.equal(solve(400,-80,{...r,surface:'WATER'}),null,'unverified surface');
  console.log('PASS preserve the exact runway crossing inside a simplified taxi line');
}

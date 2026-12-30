// Sweep close vehicle meshes through real apron bends and interrupted
// departures, including a manual handover in front of the equipment bay.
import assert from 'node:assert/strict';
import { Box3, Group, Matrix4, Vector3 } from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import a350 from '../src/aircraft/a350/spec.js';
import layout from '../src/aircraft/a350/layout.json' with { type: 'json' };
import neo from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import { vehicle } from '../src/ground/ramp-vehicles.js';
import { createRamp } from '../src/ground/ramp.js';
import { serviceRoads, towVehicle, station, rad } from '../src/ground/ramp-traffic.js';
import { towOptions } from '../src/ground/tow-path.js';

// Bound the actual close meshes and wheels. The empty library supplies only
// the parent of the procedural LOD. Allow 20 cm beyond the solid parts.
function body(name,aircraft) {
  const root=new Group(), library=new Group(), box=new Box3();
  library.name=name;
  const handle=vehicle(library,root,name,()=>0,null,aircraft);
  handle.move({x:0,z:0,h:0});
  root.updateMatrixWorld(true);
  for(const part of root.getObjectByName(name+'-close').children)
    if(part.name!=='tyre-contact')box.expandByObject(part,true);
  handle.dispose();
  assert.ok(!box.isEmpty());
  return box.expandByScalar(.2);
}

const tug=body('tug',neo.id), tractor=body('baggage_tractor'), cart=body('baggage_cart');
function placed(box,p) {
  const m=new Matrix4().makeRotationY(-p.h*rad).setPosition(p.x,0,p.z);
  const obb=new OBB().fromBox3(box);
  obb.center.applyMatrix4(m);
  obb.rotation.setFromMatrix4(m);
  return obb;
}
const parked=(roads,stop)=>roads.approach(stop).train(0).map((p,i)=>placed(i?cart:tractor,p));

// Extrude the low components along a straight taxi segment in the nose
// wheel frame. Include both bogies and the whole cowling and exhaust
// profile from blender/aircraft/a350/trent.py, even above the cart roof.
function sweep(nose,length) {
  const parts=[];
  function add(x,z,w,l) {
    parts.push(placed(new Box3(new Vector3(x-w,0,z-l-length),new Vector3(x+w,3,z+l)),nose));
  }
  const noseZ=a350.contacts.find(c=>c.kind==='nose').position.z;
  for(const {kind,position:p} of a350.contacts)
    add(p.x,p.z-noseZ,kind==='main'?1.3:.7,.75);
  for(const side of [-1,1])add(side*layout.engineX,layout.engineFront-layout.nose+3.4,2.05,3.5);
  return parts;
}

const stops=[{x:0,z:0,h:0},{x:-9425313.23,z:6987865.55,h:119.88},{x:741,z:-327,h:359.5}];
for(const stop of stops) {
  // Oblique taxiway behind HESN 23 in stop coordinates, rounded to 10 cm.
  // Local z14 geometry, © OpenStreetMap contributors / OpenMapTiles, ODbL.
  const line=[station(stop,-126.8,-57.1),station(stop,199.4,356)];
  const train=parked(serviceRoads(stop,a350.id),stop);
  assert.equal(train.length,3);
  // The right engine can reach the old tractor during the bend itself
  // when the pilot has stopped right of centre with a slight left yaw.
  for(const nose of [stop,station(stop,-2.5,1.79,-5.99)]) {
    const paths=towOptions(nose,a350,[line]).filter(path=>Math.sin((path.exit.h-stop.h)*rad)>0);
    assert.ok(paths.length>=2);
    for(const path of paths) {
      for(const zones of [path.points.flatMap(p=>sweep(p,0)),sweep(path.exit,110)]) {
        const hits=train.map(car=>zones.some(zone=>zone.intersectsOBB(car)));
        assert.deepEqual(hits,[false,false,false],'landing gear or engine across the train');
      }
    }
  }
}

// Stress a tight left exit at the planner's 122 degree limit. This is
// synthetic, not a recording of the LFSB departure. The old path cut
// through the baggage tractor 3.8 seconds into the return.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// Generate once at the origin. Rotating the line first can round the
// exact limit past 122 degrees and the planner correctly rejects it.
const crossing=station(stops[0],-70,0,-122);
const line=[station(crossing,-350),station(crossing,350)];
const turns=towOptions(stops[0],neo,[line]).filter(p=>p.exit.h<0);
assert.equal(turns.length,2);
for(const stop of stops) {
  const roads=serviceRoads(stop,neo.id), train=parked(roads,stop);
  for(const {exit} of turns) {
    const tow=towVehicle(roads.bays.tug);
    const guide={p:station(stop,-exit.z,exit.x,exit.h)}, dt=1/60;
    let last=tow({phase:'towing',tug:1,guide},dt);
    for(let frame=1;frame<=60*70;frame++) {
      const state=frame<=540 ? {phase:'unhook',guide,tug:1-frame/540} : null;
      const next=tow(state,dt), box=placed(tug,next.pose);
      assert.ok(!train.some(car=>box.intersectsOBB(car)),'returning tug across baggage at '+frame);
      assert.ok(distance(next.pose,last.pose)<4*dt,'continuous return');
      last=next;
      if(!next.driving)break;
    }
    assert.ok(!last.driving && distance(last.pose,roads.bays.tug)<1e-6,'back in the marked bay');
  }
}

// Final taxiway vertices behind LFSB 37 from the local z14 chart. Try
// releasing at every sampled pose, including partway round the bend.
// This tests possible interruptions, not a reconstructed flight to 15.
{
  const stop=stops[1], roads=serviceRoads(stop,neo.id);
  const line=[[24.13,87.96],[15.96,78.60],[11.15,75.59],[5.30,73.87],[.03,72.86],[-3.40,72.66]]
    .map(([x,z])=>station(stop,-z,x));
  const [path]=towOptions(stop,neo,[line]);
  assert.ok(path && Math.abs(path.exit.h-stop.h+57.96)<.1);
  const fleet=[...parked(roads,stop),placed(body('fuel_truck',neo.id),roads.bays.tanker),
    placed(body('stairs_truck',neo.id),roads.bays.stairs)];
  for(const p of path.points) {
    // Match the three-metre steering rack footprint in turnaround.
    const turn=path.parts.reduce((sum,{k,end,length})=>sum+k*Math.max(0,
      Math.min(end,p.s+1.5)-Math.max(end-length,p.s-1.5)),0);
    const tow=towVehicle(roads.bays.tug), guide={p};
    let last=tow({phase:'towing',tug:1,guide,towAngle:-Math.atan(path.base*turn/3)},.1);
    for(let i=1;i<=800;i++) {
      const next=tow({phase:i<=90?'unhook':i<=180?'starting':'route',guide,aborting:p!==path.exit,
        tug:Math.max(0,1-i/90)},.1);
      const box=placed(tug,next.pose);
      assert.ok(!fleet.some(car=>box.intersectsOBB(car)),'tug across parked fleet after '+p.s+' m');
      if(i>90)assert.ok(distance(last.pose,next.pose)<.34,'continuous return from early release');
      last=next;
      if(!next.driving)break;
    }
    assert.ok(distance(last.pose,roads.bays.tug)<1e-6,'back at bay after early release');
  }
}

// Frontage of HESH 20, also from the local z14 chart data.
// Replay only this crossing in both directions. The remote runway joins
// and the actual wait for clearance are not available in these tiles.
const wideTug=body('tug',a350.id);
for(const stop of stops)for(const reverse of [false,true]) {
  const roads=serviceRoads(stop,a350.id), bay=roads.bays.tug, tow=towVehicle(bay);
  const guide={p:station(stop,-152.96,-28.73,114.26)}, driver={travelled:0};
  const points=[[144.5,-14.35],[-.04,-17.24],[-64.68,-21.14],[-163.78,-23.02]]
    .map(([x,z])=>station(stop,-z,x));
  if(reverse)points.reverse();
  points[0].s=0;
  for(let i=1;i<points.length;i++)points[i].s=points[i-1].s+distance(points[i],points[i-1]);
  const lane={points};
  const dt=.1;
  let last=tow({phase:'towing',tug:1,guide},dt);
  function tick(state,flight,ticket) {
    const next=tow(state,dt,flight,ticket);
    assert.ok(distance(next.pose,last.pose)<.38,'tug skipped part of the return');
    last=next;
  }
  for(let i=1;i<=90;i++)tick({phase:'unhook',tug:1-i/90,guide});
  // The route is assigned after engine start. Neither a pilot delay nor
  // waiting for clearance may let the tug settle across that route.
  for(let i=0;i<900;i++)tick({phase:'start',guide});
  assert.ok(!last.driving && distance(last.pose,bay)>1,'idle before route assignment');
  for(let i=0;i<90;i++)tick({phase:'starting',guide});
  for(let i=0;i<700;i++)tick({phase:'route',guide,lane,driver});
  assert.ok(!last.driving && distance(last.pose,bay)>1,'idle before taxi clearance');
  const waiting=last.pose;
  let paused=false;
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], h=Math.atan2(b.x-a.x,a.z-b.z)/rad;
    for(let s=a.s;s<b.s;s+=.5) {
      driver.travelled=s;
      guide.p=station({...a,h},s-a.s);
      if(!paused && distance(guide.p,bay)<8) {
        paused=true;
        for(let pause=0;pause<300;pause++)tick({phase:'taxiStop',guide,lane,driver});
        assert.ok(!last.driving && distance(last.pose,waiting)<1e-6,'hold pose while stopped');
        const flight={position:station(guide.p,-29),onGround:true};
        for(let pause=0;pause<300;pause++)tick(null,flight,driver);
        assert.ok(!last.driving && distance(last.pose,waiting)<1e-6,'no automatic return on handover');
        for(let pause=0;pause<300;pause++)tick(null,flight);
        assert.ok(!last.driving && distance(last.pose,waiting)<1e-6,'off-route pilot still crossing');
      }
      tick({phase:'taxiOut',guide,lane,driver});
      const box=placed(wideTug,last.pose);
      assert.ok(!sweep(guide.p,.5).some(zone=>zone.intersectsOBB(box)),
        'tug in frontage crossing at '+s+' m');
      if(distance(guide.p,bay)<48)
        assert.ok(distance(waiting,last.pose)<1e-6,'wait for the tail to pass');
    }
  }
  assert.ok(paused,'stopped in the crossing');
  for(let i=0;i<200;i++)tick({phase:'taxiOut',guide,lane,driver});
  assert.ok(!last.driving && distance(last.pose,bay)<1e-6,'resume after crossing');
}

// Exercise the cached fleet, not just the path function. An automatic
// pause and an indefinite manual stop must not rebuild stationary meshes.
{
  const library=new Group(), tractor=new Group();
  tractor.name='tug';library.add(tractor);
  const loader={loadGLTF:async()=>({scene:library})};
  let checks=0;
  const world={getGroundHeight(){checks++;return 0;}};
  const stop=stops[0],scene=new Group(),ramp=createRamp({scene,loader,world,spec:a350},stop);
  await ramp.ready;
  const bay=serviceRoads(stop,a350.id).bays.tug;
  const guide={p:station(stop,-152.96,-28.73,114.26)},driver={travelled:0};
  const lane={points:[{x:144.5,z:-14.35,s:0},{x:-163.78,z:-23.02,s:308.4}]};
  const t={guide,driver,lane,phase:'towing',tug:1};
  const step=(trip,frame=1,flight=null,ticket=null)=>{
    for(let i=0;i<frame;i++)ramp.update(trip,flight,.1,ticket);
  };
  step(t);
  t.phase='unhook';
  for(let i=1;i<=90;i++){t.tug=1-i/90;step(t);}
  t.phase='start';step(t,600);
  t.phase='route';step(t,300);
  t.phase='taxiOut';step(t,300);
  t.phase='taxiStop';driver.travelled=160;
  const waiting=ramp.actors.tug;
  assert.ok(distance(waiting,bay)>1);
  const manual={position:{x:13,z:-18},onGround:true};
  step(t);
  checks=0;
  step(t,300);
  assert.equal(checks,0,'stationary taxi stop');
  step(null,300,manual,driver);
  assert.equal(checks,0,'manual stop');
  assert.equal(ramp.actors.tug,waiting);
  manual.position.x=-131;
  step(null,1,manual,driver);
  assert.equal(ramp.actors.tug,waiting,'do not abandon a valid departure lane');
  driver.travelled=290;
  step(null,410,manual,driver);
  assert.ok(distance(ramp.actors.tug,bay)<1e-6,'return when clear even without a taxi resume');
  ramp.dispose();
}

// A non-conflicting departure can return before taxi clearance. Manual
// handover and an interrupted hook must still get back without a route.
{
  const stop=stops[1], {tug:bay}=serviceRoads(stop,neo.id).bays;
  const exit=station(stop,-82,0,90), guide={p:exit};
  const lane={points:[{...exit,s:0},{...station(exit,380),s:380}]};
  for(const mode of ['route','cancel','hook']) {
    const tow=towVehicle(bay);
    if(mode==='hook')tow({phase:'hook',tug:.41,guide:{p:stop}},.1);
    else {
      tow({phase:'towing',tug:1,guide},.1);
      for(let i=1;i<=90;i++)tow({phase:'unhook',tug:1-i/90,guide},.1);
      for(let i=0;i<90;i++)tow({phase:'starting',guide},.1);
    }
    const t=mode==='route'?{phase:'route',guide,lane,driver:{travelled:0}}:null;
    let next;
    for(let i=0;i<600;i++)next=tow(t,.1);
    assert.ok(!next.driving && distance(next.pose,bay)<1e-6,'return after '+mode);
  }
}

// Both vehicles now share the equipment lane. While the train rolls in
// the tanker is parked, and while it refuels the train is at the hold.
for(const spec of [a350,neo,boeing]) {
  const stop=stops[0], roads=serviceRoads(stop,spec.id);
  const truck=body('fuel_truck',spec.id), bay=placed(truck,roads.bays.tanker);
  for(const d of [-2.5,2.5])for(const r of [-1.79,1.79])for(const h of [-5.99,5.99]) {
    const run=roads.approach(station(stop,d,r,h));
    const docked=run.train(1).map((p,i)=>placed(i?cart:tractor,p));
    for(let frame=0;frame<=240;frame++) {
      const k=frame/240, fuel=placed(truck,run.tanker(k));
      for(const [i,q] of run.train(k).entries()) {
        assert.ok(!bay.intersectsOBB(placed(i?cart:tractor,q)),'train across fuel bay');
        assert.ok(!fuel.intersectsOBB(docked[i]),'tanker across train at hold');
      }
    }
  }
}

// Exercise both extremes of the permitted stop error. The following
// carts must roll along their own tangents all the way to the straight.
for(const spec of [a350,neo,boeing])for(const stop of stops) {
  const roads=serviceRoads(stop,spec.id);
  for(const d of [-2.5,2.5])for(const r of [-1.79,1.79])for(const h of [-5.99,5.99]) {
    const nose=station(stop,d,r,h), run=roads.approach(nose);
    let previous=run.train(0);
    for(let frame=1;frame<=720;frame++) {
      const train=run.train(frame/720);
      for(const [i,q] of train.entries()) {
        const p=previous[i], step=distance(p,q), angle=(q.h-p.h)*rad;
        const turn=Math.atan2(Math.sin(angle),Math.cos(angle));
        const mid=p.h*rad+turn/2;
        const along=(q.x-p.x)*Math.sin(mid)-(q.z-p.z)*Math.cos(mid);
        assert.ok(step<.105 && along>=.9999*step,'cart jumped or moved sideways');
        assert.ok(Math.abs(turn)*2.2<=Math.tan(.55)*step+1e-8,'steering lock or pivot');
        if(i)assert.ok(distance(q,train[i-1])>3.6,'dollies folding together');
      }
      previous=train;
    }
    for(const [i,q] of previous.entries()) {
      assert.ok(Math.cos((q.h-nose.h)*rad)>.999999);
      assert.ok(distance(q,station(previous[1],(1-i)*3.85))<1e-6,'hitches straight at the hold');
    }
  }
}
console.log('PASS oblique departure, tug return and articulated train at stop limits');

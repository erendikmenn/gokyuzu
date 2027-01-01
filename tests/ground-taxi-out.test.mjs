import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { Scene } from 'three';
import { leverInput } from './ground-game.mjs';
import { setupPage } from './small-dom.mjs';
import { loadField, hasAirportMesh } from './ground-field.mjs';
import { Colliders } from '../src/world-sf/colliders.js';
import { createInThreadHost } from '../src/sim/host.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { loadWasmFactories } from '../src/flight/wasm-load.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { gateLoad } from '../src/ground/gate-load.js';
import { plannedDeparture } from '../src/maps/world/plan-gate.js';
import { worldGate } from '../src/maps/world/game-gate.js';
import { reserveArrival } from '../src/ground/stands.js';
import { pavement } from '../src/ground/guidance.js';
import { createGroundOps } from '../src/ground/runtime.js';
import { sampleLane } from '../src/ground/taxi-driver.js';
import { planTaxi } from '../src/ground/departure-path.js';
import { holdPosition } from '../src/ground/hold-position.js';
import jet from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const D=Math.PI/180;
const wasm=process.env.GK_FDM_WASM||new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm',import.meta.url);
const factories=[createFixedWingModel];
if(existsSync(wasm))factories.push((await loadWasmFactories(readFileSync(wasm))).fixedWing);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url)));

// Same pavement in two frames. The first ladder is on a previous lane,
// and an isolated stripe after the junction is not a hold marking.
{
  const pos=[],col=[],ix=[];
  for(const z of [18,19.5,70,87,87.6]){
    const n=pos.length/3;
    for(const [x,d] of [[-10,0],[10,0],[10,.3],[-10,.3]]){
      pos.push(x,0,z+d);col.push(.92,.55,.035);
    }
    ix.push(n,n+1,n+2,n,n+2,n+3);
  }
  const geometry={attributes:{position:{array:pos},color:{array:col}},index:{array:ix}};
  const lane={points:[0,60,140].map(s=>({x:s,z:0,s,junction:s===60})),hold:95};
  const apt={gate:{regionalPaint:{geometry,origin:[80,-55],position:p=>({x:80-p.z,z:p.x-55})}}};
  const result=holdPosition(lane,apt,jet);
  assert.equal(result.mark,87);
  assert.ok(result.hold<result.mark-17);
  const native={ground:{getObjectByName:()=>({geometry})},meta:{origin:[0,0]}};
  const straight={...lane,points:lane.points.map(p=>({...p,x:0,z:p.s}))};
  assert.equal(holdPosition(straight,native,jet).mark,87);
  const missing=holdPosition(lane,{meta:{}},jet);
  assert.equal(missing.mark,undefined);
  assert.ok(missing.hold<lane.hold-7);
}

function run(make,region,id,spec,mode='full') {
  if (!hasAirportMesh(id)) return;
  const {document}=setupPage({host:'127.0.0.1'});
  // The DOM exercises real panel buttons. Canvas layout is tested in Chrome.
  const create=document.createElement.bind(document);
  document.createElement=name=>{
    const elem=create(name);
    if(name==='canvas')elem.getContext=()=>new Proxy({},{get:()=>()=>{}});
    return elem;
  };
  const grid=regionalGrid(read('data/'+region+'/region.json'));
  const runways=read('data/'+region+'/runways.json');
  const airport=runways.airports.find(a=>a.icao===id);
  const gate=worldGate(airport,{fwd(lon,lat){const p=grid.position({lon,lat});return [p.x,-p.z];}});
  const {x,z}=airport.center;
  const loaded=loadField(region,id,{paint:true});
  const world=loaded?.world || { getGroundHeight:()=>3,isWater:()=>false,hitTest:()=>null };
  if(loaded){
    gate.paved=pavement(loaded.apt,gate.stop,260);
    gate.regionalPaint={geometry:loaded.apt.ground.getObjectByName('apt-marks')?.geometry,
      origin:loaded.apt.meta.origin,position:p=>p};
    const colliders=new Colliders();
    colliders.addAirport(reserveArrival(loaded.apt.meta,{...gate.stop,h:gate.headingDeg}),
      {terrain:{getHeight:world.getGroundHeight}});
    world.hitTest=(...args)=>colliders.hitTest(...args);
  }
  Object.assign(world,{layers:[],runways,departureRunway:plannedDeparture(airport,spec.id),terrain:{object:new Scene(),fields:[{x,z,radius:5000,gate,regional:true}]}});
  const strip=(x,z)=>airport.runways.find(({ends:[a,b],width})=>{
    const u=b.x-a.x,v=b.z-a.z,along=(x-a.x)*u+(z-a.z)*v;
    return along>=0 && along<=u*u+v*v && Math.abs((x-a.x)*v-(z-a.z)*u)<=Math.hypot(u,v)*width/2;
  });
  world.isOnRunway=(x,z)=>!!strip(x,z);
  const host=createInThreadHost({world}),f=host.attach(make(spec,{failureSeed:123}));
  const planned=['cold','fast','unlimited'].includes(mode);
  const unlimited=mode==='unlimited';
  const load=planned?gateLoad(spec,spec===jet?{fuel:91300,mass:266300}:null,unlimited):null;
  const spawn={x:gate.x,z:gate.z,heading:gate.heading,gate};
  f.setUnlimitedFuel(unlimited);
  function reset(){
    f.reset(spawn,world,load?.initial ?? {parkingBrake:true});
    if(load)load.shutDownAtGate(f);
  }
  reset();
  const input={throttle:0,brake:0,yaw:0,roll:0,pitch:0};
  for(let i=0;i<20;i++){host.step(.1,input);host.frame();}
  const state={view:f,world,def:{id:spec.id},readyAt:1,navMap:{},spawn,input,settings:{},gateLoad:load,fuelUnlimited:unlimited};
  const events=[],throttle=leverInput(input);
  let assigned,owner,message='';
  state.onDepartureRunway=r=>assigned=r;
  const ops=createGroundOps({state,scene:new Scene(),loader:{loadGLTF:async()=>({scene:new Scene()})},
    hud:{mountLayer:e=>document.body.appendChild(e),showMessage:m=>message=m},
    input:throttle,useControls:o=>owner=o,
    onService:phase=>events.push(phase),atGate:!planned});
  if(planned)ops.beginGate();
  const trip=ops.active;
  assert.ok(trip,message);
  let time=0,samples=0,peak=0,lateral=0;
  const tick=()=>{
    const phase=trip.phase;
    const delayed=phase==='taxiOut' && trip.driver.remaining<100;
    const dt=(delayed?[.22,.05,.13,.17]:[.05,.10,.125,.08])[samples++%4];
    throttle.tick(dt);
    const cmd=owner?owner.control(input,dt):input;
    const nose=trip.guide.p;
    if (phase==='taxiOut'||phase==='lineUp') {
      if(phase==='taxiOut')assert.ok(!strip(nose.x,nose.z),'no runway before permission');
      peak=Math.max(peak,f.groundSpeed);
      lateral=Math.max(lateral,distance(sampleLane(trip.lane.points,trip.driver.travelled),nose));
      if(phase==='lineUp' && strip(nose.x,nose.z))assert.ok(strip(nose.x,nose.z).ends.some(e=>e.ident===assigned.ident));
    }
    host.step(dt,cmd);
    input.throttle=cmd.throttle;
    ops.frame(host.frame(),dt);
    time+=dt;
    assert.ok(!f.crashed && !f.ditched,f.crashReason);
  };
  const until=(phase,condition=()=>true)=>{
    for(let i=0;i<20000;i++) {
      if(trip.phase===phase && condition())return;
      assert.ok(ops.active,phase+' '+message);
      tick();
    }
    assert.fail('stuck in '+trip.phase+', waiting for '+phase+' '+message);
  };
  const button=op=>[...document.querySelectorAll('button')].find(b=>b.dataset.op===op&&!b.hidden&&!b.disabled);
  const press=op=>{assert.ok(button(op),trip.phase+' / '+op+' / '+document.body.textContent);button(op).click();};
  const permit=(phase,action)=>{
    until(phase);
    const hint=()=>document.querySelector('article').querySelector('p').textContent;
    assert.equal(trip.atc?.stage,'idle');
    assert.doesNotMatch(hint(),/iznin var/i);
    if(phase==='holdShort')assert.match(hint(),/Kulenin piste giriş iznini bekle/);
    assert.ok(!button(action));
    press('atc');
    until(phase,()=>button('atc-readback'));
    if(phase==='holdShort'){
      const before={...f.position};
      for(let i=0;i<220;i++)tick();
      assert.ok(f.parkingBrake && !button(action) && distance(before,f.position)<.15,'waiting for readback');
    }
    press('atc-readback');
    until(phase,()=>button(action));
    assert.ok(f.parkingBrake && f.groundSpeed<.12);
    assert.doesNotMatch(hint(),/izin (al|iste)|teyit et/i);
    if(phase==='holdShort')assert.match(hint(),/Piste giriş iznin var.*hizalanır.*Kalkış izni yok/);
    if(phase==='ready')assert.match(hint(),/Kalkış iznin var/);
    if(phase==='route')assert.match(hint(),/Otomatik taksi.*önünde durur/);
    press(action);
  };
  if(!planned){assert.equal(trip.phase,'parked');press('next');}
  until('connect');
  assert.ok(!button('end'),'no arrival action while preparing a departure');
  if(planned){
    assert.ok(f.engines.every(e=>e.out && e.n1<.051));
    assert.equal(trip.bags,0);
    assert.equal(f.mass,load.initial.mass);
    assert.equal(f.fuel,load.initial.fuel);
    if(mode==='fast')press('skip');
    else {
      press('next');until('empty');assert.ok(!events.includes('unload'));
      press('next');until('load');
      assert.equal(Math.round(f.fuel),load.fuel);
      assert.equal(events.includes('refuel'),!unlimited);
      press('next');until('loaded');press('next');
    }
    until('push');
    assert.equal(Math.round(f.mass),load.zfw+load.fuel);
    assert.equal(trip.bags,load.count);
    if(mode!=='cold'){
      ops.reset();reset();ops.beginGate();
      assert.equal(ops.active.bags,0);
      assert.equal(f.mass,load.initial.mass);
      assert.equal(f.fuel,load.initial.fuel);
      console.log('PASS planned load, reset and',mode,id);
      host.model.dispose?.();return;
    }
  } else press('skip');
  permit('push','next');
  until('start');press('next');until('route');
  assert.ok(assigned && assigned===world.departureRunway);
  assert.equal(assigned.ident,trip.departure.ident);
  assert.ok(!planTaxi([],trip.guide.p,[trip.departure],spec));
  assert.ok(!planTaxi(gate.regionalTaxi(),trip.guide.p,[{...trip.departure,width:15}],spec));
  const taxiOn=surface=>planTaxi(gate.regionalTaxi(),trip.guide.p,[{...trip.departure,surface}],spec);
  assert.ok(taxiOn('PEM'));
  assert.ok(!taxiOn('GRASS'));
  permit('route','autoTaxi');
  const taxiStart=time;
  until('taxiOut',()=>trip.driver.travelled>55);
  const hint=()=>document.querySelector('article').querySelector('p').textContent;
  assert.match(hint(),/Dur.*park freni.*Devral.*fren sende/);
  if(mode==='full'||mode==='cold') {
    press('stop');
    assert.match(hint(),/Durunca park freni çekilir/);
    assert.ok(!button('resume') && !button('stop'));
    until('taxiStop');
    assert.ok(f.parkingBrake && !trip.driver.blocked);
    assert.match(hint(),/Park freni çekili.*Devam.*çözülür.*devral.*çekili/);
    const p={...f.position};
    for(let i=0;i<30;i++)tick();
    assert.ok(distance(f.position,p)<.15);
    press('resume');
    assert.equal(trip.phase,'taxiOut');
    until('holdShort');
    const r=trip.departure;
    const pos=trip.guide.p;
    const buffer=Math.abs((pos.x-r.px)*r.dz-(pos.z-r.pz)*r.dx);
    assert.ok(buffer>78 || distance(pos,{x:r.px,z:r.pz})>85);
    const holdTime=time-taxiStart;
    if(spec===jet && loaded) {
      // Leading paint edges measured independently in the two airport
      // binaries. D16 reaches the ILS ladder before the 18/36 marking.
      const bar=id==='LTFM'?{x:-18949.735,z:-25891.750}:{x:-450.784,z:1430.101};
      assert.ok(Number.isFinite(trip.lane.mark),'missing paint '+id);
      assert.ok(distance(sampleLane(trip.lane.points,trip.lane.mark),bar)<.5,'wrong bar '+id);
      // Project the actual A350 radome on the paint normal. In San
      // Francisco the main gear is still turning when the nose stops.
      const normal=(id==='LTFM'?87.7:297.6)*D;
      const clearance=()=>(bar.x-f.position.x-33.7*Math.sin(f.heading*D))*Math.sin(normal)-
        (bar.z-f.position.z+33.7*Math.cos(f.heading*D))*Math.cos(normal);
      for(let i=0;i<360;i++){
        tick();
        assert.ok(f.parkingBrake && trip.phase==='holdShort' && clearance()>8,'nose beyond hold bar');
      }
      console.log('PASS delayed reply',gate.id,'nose to bar m',clearance().toFixed(2));
    }
    permit('holdShort','lineUp');
    until('ready');
    assert.ok(f.parkingBrake && f.groundSpeed<.12 && world.isOnRunway(f.position.x,f.position.z));
    const hdg=Math.abs(Math.atan2(Math.sin(f.heading*D-r.course),Math.cos(f.heading*D-r.course))/D);
    assert.ok(hdg<2.1,'heading error '+hdg);
    assert.ok(Math.abs((f.position.x-r.px)*r.dz-(f.position.z-r.pz)*r.dx)<1.6);
    assert.ok(peak<6 && lateral<5,peak+' / '+lateral);
    permit('ready','depart');
    assert.ok(!owner && !ops.active && f.parkingBrake && !input.throttle);
    assert.match(message,/Kalkış iznin var.*Kontrol sende.*(X|Shift)/);
    assert.ok(!button('call'),'no ground service prompt after takeoff clearance');
    assert.ok(events.includes('taxiStop') && events.includes('holdShort') && events.includes('ready'));
    console.log('PASS',spec.id,id,gate.id,r.ident,'hold s',holdTime.toFixed(1),'max kt',(peak*1.94384).toFixed(2),
      'max nose error m',lateral.toFixed(2),'heading error deg',hdg.toFixed(2));
  } else {
    let before;
    if(mode==='manual'){
      assert.ok(input.throttle>.02);
      press('manual');
      assert.ok(input.throttle>.02,'no snap at the handover');
      assert.ok(!f.parkingBrake && f.groundSpeed>.25);
      assert.match(message,/Kontrol sende.*B ile dur/);
    }
    else if(mode==='blocked') {
      const flooded=sampleLane(trip.lane.points,trip.driver.travelled+22);
      world.isWater=(x,z)=>distance({x,z},flooded)<4;
      until('taxiStop');
      assert.ok(f.parkingBrake && trip.driver.blocked && !button('resume'));
      assert.match(hint(),/Park freni çekili/);
      press('manual');
      assert.ok(f.parkingBrake);
      assert.match(message,/Kontrol sende.*Park freni çekili/);
    } else {input[mode]=.65;before=input.throttle;assert.ok(before>.02);tick();}
    assert.ok(!owner && !ops.active);
    if(mode==='throttle')assert.equal(input.throttle,.65);
    else if(mode==='brake' || mode==='blocked')assert.equal(input.throttle,0);
    else {
      // Steering or the button hands back a lever that runs gently to idle.
      for(let i=0;input.throttle;i++){
        const was=input.throttle;
        tick();
        assert.ok(i<30 && input.throttle<was && was-input.throttle<.2*.125,mode+' '+was+' > '+input.throttle);
      }
    }
    console.log('PASS',mode,'takeover',id);
  }
  host.model.dispose?.();
}
for(const make of factories) {
  run(make,'ist','LTFM',jet,'cold');
  run(make,'sf','KSFO',jet);
}
run(createFixedWingModel,'ist','LTFM',narrow,'cold');
run(createFixedWingModel,'ist','LTFM',jet,'fast');
run(createFixedWingModel,'sf','KSFO',boeing,'unlimited');
run(createFixedWingModel,'sf','KSFO',boeing);
for(const mode of ['yaw','brake','throttle','manual','blocked'])run(createFixedWingModel,'ist','LTFM',jet,mode);

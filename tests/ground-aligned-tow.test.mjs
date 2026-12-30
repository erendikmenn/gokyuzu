// A surveyed alley ends 80 m behind the gate. The tractor needs room
// to turn the nose back toward the threshold before releasing the jet.
// No drawing or geometry is added to the actual apron.
import {existsSync,readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {createInThreadHost} from '../src/sim/host.js';
import {createFixedWingModel} from '../src/flight/fixedwing.js';
import {loadWasmFactories} from '../src/flight/wasm-load.js';
import {taxiDriver} from '../src/ground/taxi-driver.js';
import {turnaround} from '../src/ground/turnaround.js';
import assert from 'node:assert/strict';
import {worldApron} from '../src/ground/world-apron.js';
import {atStand} from '../src/ground/stands.js';
import {alignedEntries,towOptions,straightTow,wheelbase} from '../src/ground/tow-path.js';
import {clearTowPath,monitorTow,regionalPavement,PUSH} from '../src/ground/guidance.js';
import {taxiStrips} from '../src/ground/runways.js';
import {choosePushback,planTaxi} from '../src/ground/departure-path.js';
import a350 from '../src/aircraft/a350/spec.js';
import a320neo from '../src/aircraft/a320neo/spec.js';
import b737 from '../src/aircraft/b737/spec.js';

const wasm=process.env.GK_FDM_WASM||new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm',import.meta.url);
const factories=[createFixedWingModel];
if(existsSync(wasm))factories.push((await loadWasmFactories(readFileSync(wasm))).fixedWing);

const deg=Math.PI/180;
for(const spec of [a350,a320neo,b737])for(const reverse of [false,true])for(const crossing of [false,true]){
  const stop={x:714,z:-823,h:71,nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
  const point=(d,x=0)=>atStand(stop,-d,x);
  const rect=(a,b,half)=>[point(a,-half),point(a,half),point(b,half),point(b,-half)];
  const line=[point(220),point(136),point(80)];
  if(reverse)line.reverse();
  const gate={mapped:true,id:'6',icao:'TEST',...point(stop.nose),headingDeg:stop.h,heading:stop.h*deg};
  const field={x:0,z:0,gate,needsTiles:true,radius:900};
  const airport={icao:'TEST',runways:[{surface:'ASP',width:45,ends:[
    {...point(710),headingTrue:251,ident:'25'},
    {...point(3910),headingTrue:71,ident:'07'}]}]};
  const apt=worldApron(field,airport,null,spec);
  const world={getGroundHeight:()=>0,isWater:()=>false,hitTest:()=>false,isOnRunway:()=>false};
  const full=rect(-9,148,77);
  const lanes=[line,[point(220),point(720)]];
  // An accessible transverse arm can be a dead end, even if it offers
  // two distinct release headings. The alley still reaches runway 25.
  if(crossing)lanes.push([point(70,-65),point(70,65)]);
  lanes.aprons=[[full]];
  gate.chartPaths=()=>lanes;
  const paths=apt.taxiPaths(),strips=taxiStrips(airport);
  const config={spec,paths,strips,requested:'25'};
  const usable=p=>clearTowPath(apt,world,spec,p);
  const taxi=p=>planTaxi(paths,p.exit,strips,spec,'25');
  const [arrival]=alignedEntries(stop,spec,paths,apt);
  assert.ok(arrival && usable(arrival));
  assert.ok(!taxi(arrival),'backing to the tip leaves the aircraft facing the gate');
  assert.equal(taxi(straightTow(stop,wheelbase(spec),PUSH)),null);
  const plan=(p,clear=usable,opts=config)=>choosePushback(towOptions(p,spec,paths),clear,{...opts,apt,stop:p});
  let clear=usable;
  const planTow=p=>plan(p,clear);
  if(crossing && spec.id!=='a350') {
    const arms=towOptions(stop,spec,paths).filter(usable);
    assert.ok(arms.length>1 && arms.every(p=>!taxi(p)));
    for(const options of [arms,arms.slice(0,1),arms.slice(-1)]){
      const chosen=choosePushback(options,usable,{...config,apt,stop});
      assert.equal(chosen?.kind,'apronTurn',spec.id+' must pass a disconnected transverse lane');
      assert.equal(taxi(chosen)?.end.ident,'25');
    }
  }
  const turn=planTow(stop);
  assert.equal(turn?.kind,'apronTurn');
  assert.equal(taxi(turn)?.end.ident,'25');
  assert.ok(Math.hypot(turn.exit.x-point(80).x,turn.exit.z-point(80).z)<.01);
  assert.ok(turn.parts.every(section=>Math.abs(section.k)<=1/Math.max(19,.86*turn.base)));
  assert.ok(Math.cos((turn.exit.h-stop.h)*deg)<-.9999);
  // A clear conventional tow still allows manual taxi. Do not offer
  // the apron turn if its eventual taxi or hold is not permitted.
  const checkDenied=opts=>{
    const result=plan(stop,usable,{...config,...opts});
    if(crossing && spec.id!=='a350'){
      assert.equal(result?.kind,'taxi');
      assert.equal(taxi(result),null,'existing manual exit stays available');
    } else assert.ok(!result);
  };
  checkDenied({prepare:()=>null});
  checkDenied({strips:strips.map(r=>({...r,departure:false}))});
  const other={...strips[0],px:point(180).x,pz:point(180).z,departure:false};
  checkDenied({strips:[...strips,other]});
  const side=p=>(p.x-stop.x)*Math.cos(stop.h*deg)+(p.z-stop.z)*Math.sin(stop.h*deg);
  const empty=p=>clearTowPath(apt,world,spec,p,q=>side(q)<=18);
  const alternate=plan(stop,empty);
  assert.ok(alternate && alternate.points.every(p=>side(p)<=18),'use the empty half of the apron');
  assert.ok(!plan(stop,p=>clearTowPath(apt,world,spec,p,q=>Math.abs(side(q))<4)),'both sides occupied');
  const tug=turn.points.find(p=>Math.abs(side(p))>28);
  const w=atStand({...tug,h:tug.tugHeadingDeg},7.4,-1.45);
  assert.ok(!clearTowPath(apt,{...world,isWater:(x,z)=>Math.hypot(w.x-x,w.z-z)<.1},spec,turn));
  const off=p=>Math.abs(side(p));
  for (const make of factories) {
    const host=createInThreadHost({world}), f=host.attach(make(spec,{failureSeed:123}));
    f.reset({...atStand(stop,-stop.nose),heading:stop.h*Math.PI/180},world,{parkingBrake:true});
    const planDeparture=nose=>{
      const lane=planTaxi(paths,nose,strips,spec,config.requested);
      return lane && {lane,driver:taxiDriver(f,lane,world)};
    };
    const watchTow=p=>monitorTow(apt,world,spec,p,null,f);
    const t=turnaround(f,stop,{canTow:()=>false,planTow,planDeparture,watchTow});
    let worst=0,samples=0,throttle=0;
    const until=phase=>{
      for(let i=0;i<5000;i++){
        const dt=[.05,.1,.125,.08][i%4];
        const cmd=t.control({throttle,brake:0,pitch:0,roll:0,yaw:0},dt);
        host.step(dt,cmd);host.frame();throttle=cmd.throttle;
        assert.ok(!f.crashed && t.phase!=='done',t.reason||f.crashReason);
        if(t.phase==='taxiOut'){
          for(const c of spec.contacts) if(c.kind==='main'||c.kind==='nose'){
            const p=new Vector3().copy(c.position).applyQuaternion(f.quaternion).add(f.position);
            worst=Math.max(worst,off(p));
            samples++;
          }
        }
        if(t.phase===phase)return;
        if(t.driver?.blocked) assert.fail(t.driver.reason);
      }
      assert.fail('stuck in '+t.phase);
    };
    until('taxi'); t.act('next'); until('parked');t.act('next');until('connect');
    t.act('skip');until('push');
    // The opposite sweep can end at the very same heading. Changing
    // sides or turn radius still needs a new clearance before moving.
    const first=t.path;
    clear=first.points.some(p=>side(p)>18) ? empty : p=>clearTowPath(apt,world,spec,p,q=>side(q)>=-18);
    t.act('next');
    assert.ok(f.parkingBrake && t.phase==='push' && t.replanned);
    assert.notEqual(t.path.signedTurnRadius,first.signedTurnRadius);
    t.act('next');until('start');
    clear=usable;
    const end=t.path.exit;
    assert.ok(Math.cos((f.heading-end.h)*deg)>.99999);
    assert.ok(Math.hypot(t.guide.p.x-end.x,t.guide.p.z-end.z)<.18);
    assert.ok(f.parkingBrake && t.towSpeed===0 && t.tug===0);
    t.act('next');until('route');
    assert.ok(t.lane);
    t.act('autoTaxi');until('holdShort');
    assert.ok(f.parkingBrake && t.driver.parked);
    host.model.dispose?.();
    assert.ok(samples>3000 && worst<6,'the forward taxi remains on the measured lane');
  }
  // A projected regional surface can contain both a narrow apron and
  // a wide taxiway. The latter supports taxi but never a reversal.
  if(!crossing) {
    const position=p=>({x:p.x+999,z:p.z-333});
    const mesh=(name,half)=>({name,geometry:{index:{array:[0,1,2,0,2,3]},attributes:{position:{
      array:rect(-9,148,half).flatMap(p=>[p.x-stop.x,0,p.z-stop.z])
    }}}});
    const centre=position(stop);
    const mount=half=>{
      const children=[mesh('apt-apron',half),mesh('apt-taxiway',77),mesh('apt-pad',77),{...mesh('apt-apron',77),leadIn:true}];
      const source={ground:{children},meta:{origin:[centre.x,centre.z]}};
      gate.paved=regionalPavement(source,centre,260,{indexed:reverse,position});
    };
    mount(77);
    const exit=planTow(stop);
    assert.equal(exit?.kind,'apronTurn');
    const open=monitorTow(apt,world,spec,exit);
    assert.ok(open(0));
    mount(14);
    assert.ok(gate.paved(point(82,44)),'projected taxi surface still present');
    assert.ok(usable(straightTow(stop,wheelbase(spec),PUSH)),'ordinary towing can use taxi pavement');
    assert.ok(!usable(exit),'a taxiway does not widen a regional apron');
    assert.ok(!open(exit.points.find(p=>Math.abs(side(p))>28).s),'retire the old turn');
    assert.ok(!planTow(stop),'decline a turn across taxi pavement');
    gate.paved=()=>true;
    assert.ok(!planTow(stop),'generic pavement cannot certify an apron');
    delete gate.paved;
  }
  // Replacing the chart must also retire a plan which was clear at preview time.
  const cropped=[...lanes];
  cropped.aprons=[[rect(-9,148,14)]];
  gate.chartPaths=()=>cropped;
  const narrow=apt.taxiPaths();
  assert.ok(!usable(turn),'the old survey is gone');
  assert.ok(!choosePushback([],usable,{...config,apt,stop,paths:narrow}),'no turning room');
}
console.log('PASS longitudinal apron exit, swept wheels, tractor, clearance and forward taxi',factories.length,'flight model(s)');

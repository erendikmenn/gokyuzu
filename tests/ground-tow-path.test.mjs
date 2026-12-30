import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createInThreadHost} from '../src/sim/host.js';
import {createFixedWingModel} from '../src/flight/fixedwing.js';
import {loadWasmFactories} from '../src/flight/wasm-load.js';
import {regionalGrid} from '../src/maps/world/region-grid.js';
import {worldGate} from '../src/maps/world/game-gate.js';
import {taxiNetwork,towOptions,wheelbase} from '../src/ground/tow-path.js';
import {atStand,reserveArrival} from '../src/ground/stands.js';
import {Colliders} from '../src/world-sf/colliders.js';
import {clearTowPath} from '../src/ground/guidance.js';
import {turnaround} from '../src/ground/turnaround.js';
import {loadField} from './ground-field.mjs';
import {gatePositions} from '../data/world/airfield-gates.js';
import jet from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const wasm=process.env.GK_FDM_WASM||new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm',import.meta.url);
const factories=[createFixedWingModel];
if(existsSync(wasm))factories.push((await loadWasmFactories(readFileSync(wasm))).fixedWing);
const D=Math.PI/180;
for(const spec of [jet,narrow,boeing]) {
  const stop={x:0,z:0,h:0,nose:-spec.contacts[0].position.z};
  const options=towOptions(stop,spec,[[{x:-130,z:95},{x:130,z:95}]]);
  assert.ok(options.length>=2);
  for(const path of options){
    assert.ok(Math.abs(path.exit.z-95)<1e-6 && Math.abs(path.exit.axle.z-95)<1e-6);
    assert.ok(path.parts.every(p=>Math.abs(p.k)<=.06));
    assert.ok(path.parts.at(-1).k===0 && path.parts[0].k===0);
    assert.ok(Math.abs(Math.abs(path.exit.h)-90)<1e-5);
  }
  assert.deepEqual(towOptions(stop,spec,[[{x:0,z:20},{x:0,z:170}]]),[]);
  assert.deepEqual(towOptions(stop,spec,[[{x:200,z:98},{x:350,z:98}]]),[]);
  assert.deepEqual(towOptions(stop,spec,[[{x:-30,z:-60},{x:30,z:-60}]]),[]);
}

for(const [region,id] of [['ist','LTFM'],['sf','KSFO']]){
  const grid=regionalGrid(JSON.parse(readFileSync(new URL('../data/'+region+'/region.json',import.meta.url))));
  const project=(lon,lat)=>{const p=grid.position({lon,lat});return [p.x,-p.z];};
  const [ref,,lon,lat,bx,by]=gatePositions[id];
  const stop=grid.position({lon,lat}),back=grid.position({lon:bx,lat:by});
  Object.assign(stop,{h:Math.atan2(stop.x-back.x,back.z-stop.z)/D,nose:-jet.contacts[0].position.z,ref});
  const paths=taxiNetwork(id,project,stop);
  const gate=worldGate({icao:id,runways:[{width:45,ends:[atStand(stop,-1000),atStand(stop,-2800)]}]},{fwd:project});
  assert.ok(gate.mapped && gate.regionalTaxi().length>0 && gate.regionalTaxi()===gate.regionalTaxi());
  const field=loadField(region,id);
  const world=field?.world||{getGroundHeight:()=>2,isWater:()=>false,isOnRunway:()=>false,hitTest:()=>null};
  if(field){
    const colliders=new Colliders();
    colliders.addAirport(reserveArrival(field.apt.meta,stop),{terrain:{getHeight:world.getGroundHeight}});
    world.hitTest=(...args)=>colliders.hitTest(...args);
  }
  const planTow=p=>towOptions(p,jet,paths).find(path=>!field||clearTowPath(field.apt,world,jet,path));
  const initial=planTow(stop);
  assert.ok(initial && initial.length>70 && initial.length<125);
  if(field){
    assert.ok(!clearTowPath(field.apt,{...world,isWater:()=>true},jet,initial));
    assert.ok(!clearTowPath(field.apt,{...world,hitTest:()=>true},jet,initial));
    assert.ok(!clearTowPath(field.apt,world,jet,initial,p=>p.s<initial.length-4));
  }
  for(const make of factories){
    const host=createInThreadHost({world}), f=host.attach(make(jet,{failureSeed:123}));
    f.reset({...atStand(stop,-stop.nose),heading:stop.h*D},world,{parkingBrake:true});
    const t=turnaround(f,stop,{canTow:()=>false,planTow});
    const until=phase=>{
      for(let i=0;i<1600;i++){
        const dt=[.05,.1,.125,.08][i%4];
        const cmd=t.control({throttle:0,brake:0,pitch:0,roll:0,yaw:0},dt);
        host.step(dt,cmd);host.frame();
        assert.ok(!f.crashed && t.phase!=='done',t.reason||f.crashReason);
        if(t.phase===phase)return;
      }
      assert.fail('stuck in '+t.phase);
    };
    until('taxi'); t.act('next'); until('parked');t.act('next');until('connect');
    t.act('skip');until('push');t.act('next');until('start');
    const end=t.path.exit;
    assert.ok(Math.abs(Math.sin((f.heading-end.h)*D))<.002);
    assert.ok(Math.hypot(t.guide.p.x-end.x,t.guide.p.z-end.z)<.18);
    assert.ok(f.parkingBrake && t.towSpeed===0 && t.tug===0);
    assert.equal(t.path.kind,'taxi');
    assert.equal(t.path.base,wheelbase(jet));
    host.model.dispose?.();
  }
  console.log('PASS',id,ref,initial.length.toFixed(2),'m',factories.length,'flight model(s)');
}
